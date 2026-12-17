const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const crypto = require('node:crypto');
const uspsApi = require('../lib/usps-api');
const uspsLabels = require('../lib/usps-labels-purchase');
const echo = require('../lib/echo-sync');
const echoLabels = require('../lib/echo-labels-purchase');
const { createStandaloneLabelProviders } = require('../lib/standalone-label-providers');
const { createStandaloneLabels, createLabelStore, normalizeShipment } = require('../lib/standalone-labels');
const user = { id: 'direct-label-test', name: 'Carrier purchaser' };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const pdf = Buffer.from('%PDF-1.4 direct-label-fixture');
function credentials() { return { environment: 'production', clientId: crypto.randomUUID(), clientSecret: 'fixture-secret', crid: '12345678', mid: '123456', accountType: 'EPS', accountNumber: '1234567890', lastTokenScope: 'addresses domestic-prices labels payments' }; }
function shipment() { return { from: { name: 'Warehouse Contact', company: 'DataPlus fixture', line1: '388 South Ave', line2: '', city: 'Staten Island', state: 'New York', postalCode: '10303', country: 'US', phone: '7185550100', email: '' }, to: { name: 'Recipient Test', company: '', line1: '350 5th Ave', line2: '', city: 'New York', state: 'NY', postalCode: '10118', country: 'US', phone: '2125550100', email: '' }, parcel: { weight: 16, weightUnit: 'oz', length: 25.4, width: 17.78, height: 17.78, dimensionUnit: 'cm' }, shipDate: today(), uspsOptions: { packaging: 'CUSTOM', priceType: 'COMMERCIAL' }, reference: 'Fixture shipment' }; }
const uspsRate = () => ({ id: 'ground', carrier: 'USPS', service: 'USPS Ground Advantage', amount: 6.41, currency: 'USD', raw: { mailClass: 'USPS_GROUND_ADVANTAGE', rateIndicator: 'SP', processingCategory: 'MACHINABLE', destinationEntryFacilityType: 'NONE', SKU: 'TEST-GROUND' } });
function carrierInput(source) { return require('../lib/standalone-label-providers').carrierInput(normalizeShipment(source), 'Fixture'); }
function json(data, status = 200, contentType = 'application/json') { return new Response(JSON.stringify(data), { status, headers: { 'content-type': contentType } }); }
function uspsFetch(calls, overrides = {}) {
  return async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes('/payments/v3/')) return overrides.paymentResponse || json({ paymentAuthorizationToken: 'private-payment-token' });
    if (String(url).endsWith('/label') && overrides.create) return overrides.create(url, options);
    return json({ trackingNumber: '9400000000000000000000', postage: 6.41, fees: [], extraServices: [], labelImage: pdf.toString('base64') }, 200, 'application/vnd.usps.labels+json');
  };
}
const oauth = { config: uspsApi.config, accessToken: async () => 'private-access-token' };

test('USPS readiness distinguishes payment setup, API approval, and production readiness', () => {
  const ready = credentials();
  assert.equal(uspsLabels.labelReadiness({}, ready).ready, true);
  assert.match(uspsLabels.labelReadiness({}, { ...ready, accountNumber: '' }).message, /EPS payment account/);
  assert.match(uspsLabels.labelReadiness({}, { ...ready, lastTokenScope: 'addresses domestic-prices' }).message, /labels and payments/);
  const permit = { ...ready, accountType: 'PERMIT', permitZIP: '10303' };
  const roles = uspsLabels.paymentRoles(uspsApi.config({}, permit), permit, 'CONTRACT').roles;
  assert.equal(roles[0].permitZIP, '10303'); assert.equal(roles[0].permitNumber, ready.accountNumber); assert.equal(roles[0].accountNumber, undefined); assert.equal(roles[2].roleName, 'RATE_HOLDER');
});
test('USPS authorizes payment once and creates the exact quoted label with a recoverable reference', async () => {
  const runtime = credentials(), calls = [], client = uspsLabels.createUspsLabelClient({ env: {}, runtime, api: oauth, fetchImpl: uspsFetch(calls) });
  const input = carrierInput(shipment()), id = crypto.randomUUID();
  await Promise.all([client.prepare(input, uspsRate(), 'Fixture'), client.prepare(input, uspsRate(), 'Fixture')]);
  const result = await client.create(input, uspsRate(), 'LABEL-' + id, id);
  assert.equal(calls.filter(c => c.url.includes('/payment-authorization')).length, 1);
  const payment = JSON.parse(calls[0].options.body); assert.equal(payment.roles[0].roleName, 'PAYER'); assert.equal(payment.roles[0].accountNumber, runtime.accountNumber); assert.equal(payment.roles[1].roleName, 'LABEL_OWNER'); assert.equal(payment.roles.length, 2);
  const purchase = calls.find(c => c.url.endsWith('/label')), body = JSON.parse(purchase.options.body);
  assert.equal(purchase.options.redirect, 'error'); assert.equal(purchase.options.headers['X-Idempotency-Key'], id); assert.equal(purchase.options.headers['X-Payment-Authorization-Token'], 'private-payment-token');
  assert.equal(body.packageDescription.mailClass, 'USPS_GROUND_ADVANTAGE'); assert.equal(body.packageDescription.rateIndicator, 'SP'); assert.equal(body.packageDescription.processingCategory, 'MACHINABLE'); assert.equal(body.packageDescription.destinationEntryFacilityType, 'NONE'); assert.equal(body.packageDescription.weight, 1); assert.equal(body.packageDescription.length, 10);
  assert.equal(body.imageInfo.imageType, 'PDF'); assert.equal(body.imageInfo.labelType, '4X6LABEL'); assert.deepEqual(body.packageDescription.extraServices, []); assert.ok(body.packageDescription.customerReference[0].referenceNumber.length <= 30);
  assert.equal(result.trackingNumber, '9400000000000000000000'); assert.deepEqual(result.content, pdf);
  await client.reprint(id);
  assert.equal(calls.filter(c => c.url.endsWith('/label')).length, 1); assert.equal(calls.filter(c => c.url.endsWith('/label-reprint')).length, 1);
});
test('USPS supports its multipart PDF response without treating receipt images as labels', () => {
  const boundary = 'usps-fixture-boundary';
  const body = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="labelMetadata"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({ trackingNumber: 'TRACKING', postage: 6, fees: [{ price: 0.5 }], extraServices: [{ price: 4 }] })}\r\n--${boundary}\r\nContent-Disposition: attachment; name="labelImage"; filename="label.pdf"\r\nContent-Type: application/pdf\r\nContent-Transfer-Encoding: base64\r\n\r\n${pdf.toString('base64')}\r\n--${boundary}\r\nContent-Disposition: attachment; name="receiptImage"; filename="receipt.pdf"\r\nContent-Type: application/pdf\r\n\r\n${Buffer.from('%PDF-receipt').toString('base64')}\r\n--${boundary}--\r\n`);
  const parsed = uspsLabels.parseLabelResponse(body, `multipart/form-data; boundary="${boundary}"`);
  assert.deepEqual(parsed.content, pdf); assert.equal(parsed.amount, 10.5);
  assert.throws(() => uspsLabels.parseLabelResponse(Buffer.from(JSON.stringify({ trackingNumber: 'X', labelImage: Buffer.from('<html>bad</html>').toString('base64') })), 'application/json'), /printable PDF/);
});
test('USPS rejects mismatched packaging, destination-entry rates, and incomplete pricing recipes', () => {
  const base = uspsRate();
  assert.equal(uspsLabels.ratePurchaseBlock(base, { packaging: 'CUSTOM' }), '');
  assert.match(uspsLabels.ratePurchaseBlock({ ...base, raw: { ...base.raw, rateIndicator: 'FB' } }, { packaging: 'CUSTOM' }), /matching USPS packaging/);
  assert.match(uspsLabels.ratePurchaseBlock({ ...base, raw: { ...base.raw, destinationEntryFacilityType: 'DESTINATION_DELIVERY_UNIT' } }), /destination-entry/);
  assert.match(uspsLabels.ratePurchaseBlock({ ...base, raw: {} }), /complete label pricing/);
  const tooLong = carrierInput(shipment()); tooLong.to.line1 = 'A'.repeat(51); assert.throws(() => uspsLabels.labelPayload(tooLong, base, 'Fixture'), /50 characters/);
});
test('USPS explicit rejections are distinguishable from ambiguous server errors and never auto retry', async () => {
  for (const [status, rejected] of [[400, true], [403, true], [429, false], [500, false]]) {
    const calls = [], client = uspsLabels.createUspsLabelClient({ env: {}, runtime: credentials(), api: oauth, fetchImpl: uspsFetch(calls, { create: async () => json({ error: { message: 'Fixture rejection' } }, status) }) });
    await assert.rejects(client.create(carrierInput(shipment()), uspsRate(), 'Fixture', crypto.randomUUID()), e => e.carrierRejected === rejected);
    assert.equal(calls.filter(c => c.url.endsWith('/label')).length, 1);
  }
});
async function serviceFixture(t, options = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'direct-label-service-')); t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const store = createLabelStore({ directory, getPool: () => null }), calls = [], runtime = credentials();
  const echoCredentials = { shipperUsername: 'fixture-account', shipperApiKey: 'fixture-secret' };
  const echoApi = { publicStatus: () => ({ shipperConfigured: true }), quoteLtl: async () => ({ Rates: [{ CarrierName: 'Fixture Freight', CarrierSCAC: 'TEST', CarrierGuarantee: 'GN', TotalCharge: 150, Accessorials: [] }] }), createLtlShipment: async body => { calls.push({ kind: 'echo-create', body }); if (options.echoAmbiguous) throw new Error('Response lost'); return { ShipmentId: 12345678, ShipmentMode: 'LTL' }; }, findShipments: async body => { calls.push({ kind: 'echo-query', body }); return { ShipmentsSummary: [{ ShipmentId: 12345678 }] }; }, getShipment: async () => ({ ShipmentId: 12345678, ShipmentMode: 'LTL', BolNumber: options.recordId ? echoLabels.bolReference(options.recordId) : calls.find(c => c.kind === 'echo-create').body.BolNumber, Stops: [{ StopType: 'PICK', PostalCode: '10303', StateProvince: 'NY' }, { StopType: 'DROP', PostalCode: '10118', StateProvince: 'NY' }] }), shipmentDocuments: async () => ({ Documents: [{ Type: 'BOL', Href: 'https://untrusted.invalid/secret' }] }), shipmentDocument: async (id, type, format) => { calls.push({ kind: 'echo-document', id, type, format }); return { content: pdf }; } };
  const api = { ...oauth, shopRates: async () => ({ rates: [uspsRate()] }) };
  const labels = { ...uspsLabels, createUspsLabelClient: args => uspsLabels.createUspsLabelClient({ ...args, fetchImpl: uspsFetch(calls, options.uspsAmbiguous ? { create: async () => { throw new Error('Accepted; response interrupted'); } } : {}) }) };
  const context = async () => ({ providers: createStandaloneLabelProviders({ settings: {}, config: {}, request: async () => ({}), ups: { config: () => ({ configured: false }) }, usps: api, echo: echoApi, credentials: { getUps: () => ({}), getUsps: () => runtime, getEchoSync: () => echoCredentials }, env: {}, uspsLabels: labels }) });
  return { service: createStandaloneLabels({ store, context }), store, calls, runtime, context };
}
test('direct USPS purchase persists once, prints a cached PDF, and ignores client price/provider tampering', async t => {
  const { service, calls, runtime } = await serviceFixture(t), q = await service.quote(user, { ...shipment(), providerIds: ['usps'] });
  assert.equal(q.rates[0].unavailableReason, '');
  const request = { quoteId: q.quoteId, rateId: q.rates[0].id, confirmPurchase: true, provider: 'ups', amount: 0, raw: { mailClass: 'MEDIA_MAIL' } };
  await Promise.all(Array.from({ length: 8 }, () => service.buy(user, request)));
  const label = await service.buy(user, request); assert.equal(label.status, 'purchased'); assert.equal(label.labelFormat, 'PDF'); assert.equal(label.rate.provider, 'usps');
  assert.equal(calls.filter(c => c.url?.endsWith('/label')).length, 1);
  runtime.accountNumber = 'changed'; assert.deepEqual(await service.file(q.quoteId, user), pdf, 'cached label prints without account access or a new purchase');
  assert.equal(calls.filter(c => c.url?.endsWith('/label')).length, 1);
});
test('ambiguous USPS purchase recovers through reprint only and never calls create twice', async t => {
  const { service, calls } = await serviceFixture(t, { uspsAmbiguous: true }), q = await service.quote(user, { ...shipment(), providerIds: ['usps'] });
  const request = { quoteId: q.quoteId, rateId: q.rates[0].id, confirmPurchase: true };
  assert.equal((await service.buy(user, request)).status, 'needs_review'); assert.equal((await service.buy(user, request)).status, 'needs_review');
  const recovered = await service.recover(q.quoteId, user); assert.equal(recovered.status, 'purchased'); assert.deepEqual(await service.file(q.quoteId, user), pdf);
  assert.equal(calls.filter(c => c.url?.endsWith('/label')).length, 1); assert.equal(calls.filter(c => c.url?.endsWith('/label-reprint')).length, 1);
});
function freightShipment() { const s = shipment(); s.parcel = { weight: 150, weightUnit: 'lb', length: 48, width: 40, height: 36, dimensionUnit: 'in' }; s.providerIds = ['echosync']; s.freight = { class: '70', pallets: 2, residential: false, description: 'Nonhazardous boxed supplies', nmfcNumber: '123456', packageType: 'BOXES', packageQuantity: 8, deliveryDate: today(), pickupStart: '08:00', pickupEnd: '17:00', deliveryStart: '09:00', deliveryEnd: '17:00' }; return s; }
test('Echo books the exact selected carrier after explicit freight review and prints its BOL without a second booking', async t => {
  const { service, calls } = await serviceFixture(t), s = freightShipment(), q = await service.quote(user, s);
  assert.equal(q.rates[0].unavailableReason, '');
  const request = { quoteId: q.quoteId, rateId: q.rates[0].id, confirmPurchase: true };
  await assert.rejects(service.buy(user, request), /freight pickup and delivery/);
  await Promise.all(Array.from({ length: 8 }, () => service.buy(user, { ...request, confirmFreightBooking: true })));
  const booked = await service.buy(user, { ...request, confirmFreightBooking: true }); assert.equal(booked.status, 'purchased'); assert.equal(booked.carrierShipmentId, '12345678'); assert.equal(booked.documentName, 'Bill of lading');
  const body = calls.find(c => c.kind === 'echo-create').body; assert.equal(body.CarrierSCAC, 'TEST'); assert.equal(body.CarrierGuarantee, 'GN'); assert.equal(body.BolNumber, echoLabels.bolReference(q.quoteId)); assert.equal(body.Items[0].HandlingUnitQuantity, 2); assert.equal(body.Items[0].PackageQuantity, 8); assert.equal(body.Items[0].NmfcNumber, '123456'); assert.equal(body.Items[0].Weight, 150); assert.equal(body.Origin.ContactPhone, s.from.phone);
  assert.deepEqual(await service.file(q.quoteId, user), pdf); assert.deepEqual(await service.file(q.quoteId, user), pdf);
  assert.equal(calls.filter(c => c.kind === 'echo-create').length, 1); assert.equal(calls.filter(c => c.kind === 'echo-document').length, 1);
});
test('ambiguous Echo booking uses reference lookup plus GET to recover, never a second create', async t => {
  const { service, calls } = await serviceFixture(t, { echoAmbiguous: true }), q = await service.quote(user, freightShipment());
  const request = { quoteId: q.quoteId, rateId: q.rates[0].id, confirmPurchase: true, confirmFreightBooking: true };
  assert.equal((await service.buy(user, request)).status, 'needs_review');
  assert.equal((await service.recover(q.quoteId, user)).carrierShipmentId, '12345678');
  assert.equal((await service.buy(user, request)).status, 'purchased');
  assert.equal(calls.filter(c => c.kind === 'echo-create').length, 1); assert.equal(calls.find(c => c.kind === 'echo-query').body.BolNumber, echoLabels.bolReference(q.quoteId));
});
test('Echo rejects missing quoted accessorials and downloads only its fixed document path', async () => {
  assert.match(echoLabels.accessorialBlock({ Accessorials: [] }, { residential: true }), /did not confirm/);
  assert.equal(echoLabels.accessorialBlock({ Accessorials: [{ Type: 'RESIDENTIALDELIVERYFEE' }, { Type: 'LIFTGATEDELIVERYREQUIRED' }] }, { residential: true, deliveryLiftgate: true }), '');
  const calls = [], credentials = { shipperUsername: 'fixture', shipperApiKey: 'secret' };
  const result = await echo.shipmentDocument('12345678', 'BOL', 'pdf', credentials, { rateLimitMs: 0, fetchImpl: async (url, options) => { calls.push({ url: String(url), options }); return new Response(pdf, { status: 200, headers: { 'content-type': 'application/pdf' } }); } });
  assert.equal(calls[0].options.redirect, 'error'); assert.equal(calls[0].url, 'https://restapi.echo.com/v2/shipments/12345678/document?type=bol&format=pdf'); assert.deepEqual(result.content, pdf);
  await assert.rejects(echo.shipmentDocument('https://untrusted.invalid', 'BOL', 'pdf', credentials), /Invalid Echo/);
});
