const crypto = require('node:crypto');
const uspsApi = require('./usps-api');

const paymentTokens = new Map();
const fail = (message, statusCode = 409, extra = {}) => Object.assign(new Error(message), { statusCode, ...extra });
const clean = value => String(value ?? '').trim();
const IMAGE_INFO = { imageType: 'PDF', labelType: '4X6LABEL', receiptOption: 'NONE', suppressPostage: false, suppressMailDate: false };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function labelReadiness(env = process.env, runtime = {}) {
  const config = uspsApi.config(env, runtime), missing = [];
  if (!config.configured) missing.push('USPS Consumer Key and Secret');
  if (!config.crid) missing.push('CRID');
  if (!config.mid) missing.push('Mailer ID');
  if (!['EPS', 'PERMIT'].includes(config.accountType)) missing.push('EPS or Permit payment account');
  else if (!config.accountNumber) missing.push(config.accountType === 'EPS' ? 'EPS payment account number' : 'permit number');
  if (config.accountType === 'PERMIT' && !/^\d{5}$/.test(config.permitZIP)) missing.push('permit ZIP Code');
  const scopes = new Set(clean(runtime.lastTokenScope).split(/\s+/));
  const missingScopes = ['labels', 'payments'].filter(scope => !scopes.has(scope));
  const message = missing.length ? `Finish USPS label setup: ${missing.join(', ')}. Link the payment account in USPS Business Portal, save it in Shipping settings, then test the connection.` : missingScopes.length ? `USPS must approve ${missingScopes.join(' and ')} API access for this app. After approval, test the USPS connection in Shipping settings.` : '';
  return { configured: missing.length === 0, ready: !missing.length && !missingScopes.length, status: missing.length ? 'needs_payment_setup' : missingScopes.length ? 'needs_api_access' : 'ready', missing, missingScopes, message };
}
function paymentRoles(config, runtime, priceType) {
  const identity = { CRID: config.crid, MID: config.mid, manifestMID: config.mid };
  const account = config.accountType === 'PERMIT' ? { accountType: 'PERMIT', permitNumber: config.accountNumber, permitZIP: clean(runtime.permitZIP) } : { accountType: 'EPS', accountNumber: config.accountNumber };
  return { roles: [{ roleName: 'PAYER', ...identity, ...account }, { roleName: 'LABEL_OWNER', ...identity }, ...(priceType === 'CONTRACT' ? [{ roleName: 'RATE_HOLDER', ...identity, ...account }] : [])] };
}
async function readBounded(response, maximum = 15_000_000) {
  if (!response.body?.getReader) {
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > maximum) throw fail('USPS returned a label response that is too large.', 502);
    return bytes;
  }
  const reader = response.body.getReader(), chunks = []; let length = 0;
  try {
    while (true) { const { done, value } = await reader.read(); if (done) break; length += value.length; if (length > maximum) throw fail('USPS returned a label response that is too large.', 502); chunks.push(Buffer.from(value)); }
  } catch (error) { await reader.cancel().catch(() => {}); throw error; }
  return Buffer.concat(chunks, length);
}
function rejectMessage(payload, status) {
  const detail = clean(payload?.error?.message || payload?.error_description || payload?.message || payload?.error || 'Request rejected.');
  if (status === 401 || status === 403) return `USPS label/payment access was rejected (HTTP ${status}). Confirm USPS Ship enrollment, the payment account authorization, and labels/payments API approval, then test the connection.`;
  return `USPS rejected this label request (HTTP ${status}): ${detail.slice(0, 500)}`;
}
function pdfFrom(value) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(clean(value).replace(/^data:application\/pdf;base64,/, ''), 'base64');
  if (bytes.length > 10_000_000 || bytes.subarray(0, 5).toString() !== '%PDF-') throw fail('USPS has not returned a printable PDF. Recover the existing purchase; do not buy another label.', 502);
  return bytes;
}
function parseLabelResponse(bytes, contentType) {
  let metadata, image;
  if (/json/i.test(contentType)) {
    const data = JSON.parse(bytes.toString('utf8'));
    metadata = data.labelMetadata || data;
    image = data.labelImage;
  } else if (/multipart\//i.test(contentType)) {
    const boundary = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
    if (!boundary) throw fail('USPS returned an unreadable label response. Recover the existing purchase.', 502);
    const marker = Buffer.from(`--${boundary[1] || boundary[2]}`);
    let at = bytes.indexOf(marker);
    while (at >= 0) {
      const next = bytes.indexOf(marker, at + marker.length); if (next < 0) break;
      const part = bytes.subarray(at + marker.length, next), split = part.indexOf(Buffer.from('\r\n\r\n'));
      if (split >= 0) {
        const headers = part.subarray(0, split).toString('utf8'), body = part.subarray(split + 4, part.length - (part.subarray(-2).toString() === '\r\n' ? 2 : 0));
        if (/name="?labelMetadata"?/i.test(headers)) metadata = JSON.parse(body.toString('utf8'));
        else if (/name="?labelImage"?/i.test(headers) || (/filename=/i.test(headers) && !/receipt|return-label/i.test(headers) && !image)) image = body.subarray(0, 5).toString() === '%PDF-' ? body : body.toString('ascii').replace(/\s+/g, '');
      }
      at = next;
    }
  } else throw fail('USPS returned an unsupported label response. Recover the existing purchase.', 502);
  if (!metadata?.trackingNumber || !image) throw fail('USPS did not return the tracking number and printable label. Recover the existing purchase; do not buy another label.', 502);
  const content = pdfFrom(image);
  const cost = Number(metadata.postage);
  const additional = [...(metadata.fees || []), ...(metadata.extraServices || [])].reduce((sum, item) => sum + (Number.isFinite(Number(item.price)) ? Number(item.price) : 0), 0);
  return { trackingNumber: clean(metadata.trackingNumber), content, metadata, amount: metadata.postage != null && Number.isFinite(cost) ? cost + additional : null, currency: 'USD' };
}
function labelAddress(address) {
  const words = clean(address.name).split(/\s+/), name = words.shift(), rest = words.join(' ');
  const result = { streetAddress: address.line1, ...(address.line2 ? { secondaryAddress: address.line2 } : {}), city: address.city, state: address.state, ZIPCode: address.postalCode.slice(0, 5), ...(address.postalCode.length > 5 ? { ZIPPlus4: address.postalCode.slice(6) } : {}), ...(rest ? { firstName: name, lastName: rest } : { firm: name }), ...(address.company ? { firm: address.company } : {}), ...(address.phone ? { phone: address.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '') } : {}), ...(address.email ? { email: address.email } : {}) };
  for (const [key, max] of [['streetAddress', 50], ['secondaryAddress', 50], ['city', 28], ['firstName', 50], ['lastName', 50], ['firm', 50]]) if ((result[key] || '').length > max) throw fail(`USPS ${key} must be ${max} characters or fewer. Edit the address and get new rates.`, 400);
  return result;
}
function recipeFromRate(rate) {
  const raw = rate.raw || rate.uspsRecipe || {};
  return { mailClass: raw.mailClass, rateIndicator: raw.rateIndicator, processingCategory: raw.processingCategory, destinationEntryFacilityType: raw.destinationEntryFacilityType };
}
const CUSTOM_INDICATORS = new Set(['SP', 'PA', 'DR', 'DN', 'OS', 'CP', 'NP']);
const PACKAGE_INDICATORS = new Set(['FE', 'FP', 'FA', 'FS', 'FB', 'PL', 'E4', 'E6']);
function ratePurchaseBlock(rate, options = {}) {
  const recipe = recipeFromRate(rate), packaging = options.packaging || 'CUSTOM';
  if (!recipe.mailClass || !recipe.rateIndicator || !recipe.processingCategory || !recipe.destinationEntryFacilityType) return 'USPS did not provide complete label pricing ingredients for this service. Refresh rates.';
  if (recipe.destinationEntryFacilityType !== 'NONE' || ['3D', '3N', '3R', '5D', 'BA', 'BB', 'DC', 'DE', 'DF', 'NN', 'PN', 'PR', 'SN', 'SR'].includes(recipe.rateIndicator)) return 'This USPS price requires presort or destination-entry arrangements. Use an authorized mailing workflow for this service.';
  if (recipe.mailClass === 'MARKETING_MAIL_PARCELS') return 'USPS Marketing Mail requires a permit mailing workflow. Select a single-package service for this label.';
  if (packaging === 'CUSTOM' && ['FLATS', 'LETTERS'].includes(recipe.processingCategory)) return 'This envelope or flat price does not match custom parcel packaging. Choose matching USPS packaging and refresh rates.';
  if (PACKAGE_INDICATORS.has(recipe.rateIndicator) && packaging !== recipe.rateIndicator) return 'Select the matching USPS packaging for this shipment, then refresh rates to buy this service.';
  if (!PACKAGE_INDICATORS.has(recipe.rateIndicator) && !CUSTOM_INDICATORS.has(recipe.rateIndicator)) return 'This USPS service requires additional mailing arrangements before label purchase.';
  if (packaging !== 'CUSTOM' && recipe.rateIndicator !== packaging) return 'This service does not match the USPS packaging selected for this shipment.';
  return '';
}
function labelPayload(input, rate, reference) {
  const block = ratePurchaseBlock(rate, input.uspsOptions); if (block) throw fail(block, 400);
  const p = input.package, recipe = recipeFromRate(rate);
  if (!Number.isFinite(p.weight) || p.weight <= 0 || p.weight > 70 || ![p.length, p.width, p.height].every(n => Number.isFinite(n) && n > 0)) throw fail('USPS requires positive package measurements and a weight of 70 lb or less.', 400);
  const dimensions = [p.length, p.width, p.height].map(n => Math.max(0.1, n)).sort((a, b) => b - a);
  return { imageInfo: { ...IMAGE_INFO, returnLabel: false, brandingImageFormat: 'NONE' }, fromAddress: labelAddress(input.from), toAddress: labelAddress(input.to), packageDescription: { ...recipe, weightUOM: 'lb', weight: Math.max(0.01, p.weight), dimensionsUOM: 'in', length: dimensions[0], width: dimensions[1], height: dimensions[2], mailingDate: input.shipDate, extraServices: [], destinationEntryFacilityType: recipe.destinationEntryFacilityType, customerReference: [{ referenceNumber: reference.slice(0, 30), printReferenceNumber: true }] } };
}
function createUspsLabelClient({ env = process.env, runtime = {}, fetchImpl = fetch, api = uspsApi, hidePostage = false } = {}) {
  runtime = { ...runtime, permitZIP: clean(runtime.permitZIP || env.USPS_PERMIT_ZIP) };
  const config = api.config(env, runtime);
  runtime.permitZIP = config.permitZIP;
  if (!['https://apis.usps.com', 'https://apis-tem.usps.com'].includes(config.baseUrl)) throw fail('USPS labels require an official USPS API connection.');
  async function call(path, body, headers = {}, maximum = 15_000_000, method = 'POST') {
    const token = await api.accessToken(config);
    const response = await fetchImpl(config.baseUrl + path, { method, redirect: 'error', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(30000) });
    const bytes = await readBounded(response, maximum);
    if (!response.ok) {
      let data; try { data = JSON.parse(bytes.toString('utf8')); } catch { data = {}; }
      throw fail(rejectMessage(data, response.status), response.status >= 500 ? 502 : 409, { carrierRejected: response.status >= 400 && response.status < 500 && ![404, 408, 409, 429].includes(response.status) });
    }
    return { bytes, contentType: response.headers.get('content-type') || '' };
  }
  async function authorization(priceType = 'COMMERCIAL') {
    const readiness = labelReadiness(env, runtime); if (!readiness.ready) throw fail(readiness.message);
    const roles = paymentRoles(config, runtime, priceType);
    const key = crypto.createHash('sha256').update(JSON.stringify([config.baseUrl, config.clientId, config.clientSecret, roles])).digest('hex');
    const cached = paymentTokens.get(key);
    if (cached?.token && cached.expiresAt > Date.now() + 60000) return cached.token;
    if (cached?.pending) return cached.pending;
    const pending = (async () => {
      const result = await call('/payments/v3/payment-authorization', roles, {}, 100000);
      const data = JSON.parse(result.bytes.toString('utf8'));
      if (!data.paymentAuthorizationToken) throw fail('USPS did not authorize this payment account. Check USPS Ship enrollment and account access.');
      // USPS tokens last eight hours; renew conservatively after seven hours.
      paymentTokens.set(key, { token: data.paymentAuthorizationToken, expiresAt: Date.now() + 7 * 3600000 });
      return data.paymentAuthorizationToken;
    })().catch(error => { paymentTokens.delete(key); throw error; });
    paymentTokens.set(key, { pending }); return pending;
  }
  async function prepare(input, rate, reference) { labelPayload(input, rate, reference); await authorization(input.uspsOptions?.priceType); }
  async function create(input, rate, reference, purchaseId) {
    if (!UUID.test(purchaseId)) throw fail('A durable purchase reference is required.', 400);
    const body = labelPayload(input, rate, reference), payment = await authorization(input.uspsOptions?.priceType);
    body.imageInfo.suppressPostage = hidePostage;
    // USPS explicitly states its create endpoint is NOT idempotent, even with this header.
    // The caller must persist its exclusive intent before this single POST and never retry it.
    const result = await call('/labels/v3/label', body, { accept: 'application/vnd.usps.labels+json', 'X-Payment-Authorization-Token': payment, 'X-Idempotency-Key': purchaseId });
    return parseLabelResponse(result.bytes, result.contentType);
  }
  async function reprint(purchaseId, priceType = 'COMMERCIAL') {
    if (!UUID.test(purchaseId)) throw fail('Invalid purchase reference.', 400);
    const payment = await authorization(priceType);
    const result = await call('/labels/v3/label-reprint', { imageInfo: { ...IMAGE_INFO, suppressPostage: hidePostage } }, { accept: 'application/vnd.usps.labels+json', 'X-Payment-Authorization-Token': payment, 'X-Idempotency-Key': purchaseId });
    return parseLabelResponse(result.bytes, result.contentType);
  }
  async function cancel(record) {
    if (!/^\d{20,34}$/.test(record.trackingNumber || '')) throw fail('The original USPS tracking number is required.', 400);
    const payment = await authorization(record.shipment?.uspsOptions?.priceType || 'COMMERCIAL');
    const result = await call('/labels/v3/label/' + record.trackingNumber, undefined, { 'X-Payment-Authorization-Token': payment }, 100000, 'DELETE');
    const data = JSON.parse(result.bytes.toString('utf8'));
    if (data.trackingNumber && data.trackingNumber !== record.trackingNumber) throw new Error('USPS returned a different label reference.');
    if (data.status === 'CANCELED') return { status: 'voided', refundStatus: 'pending', message: 'USPS confirmed cancellation. Verify any postage refund or reversal in the USPS payment account.' };
    if (data.disputeId) return { status: 'pending', refundStatus: 'pending', reference: String(data.disputeId), message: 'USPS accepted a refund request. Carrier review and payment remain pending.' };
    throw new Error('USPS did not confirm cancellation or a refund request.');
  }
  return { prepare, create, reprint, authorization, cancel };
}
module.exports = { createUspsLabelClient, labelReadiness, labelPayload, labelAddress, parseLabelResponse, paymentRoles, ratePurchaseBlock, recipeFromRate };
