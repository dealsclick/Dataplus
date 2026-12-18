const crypto = require('node:crypto');
const { createLabelVoids, publicVoid, blocksPrinting } = require('./shipping-label-voids');
const accountKey = account => crypto.createHash('sha256').update(JSON.stringify([account.provider,account.source,account.environment,Object.entries(account.credentials || {}).sort(([a],[b])=>a.localeCompare(b))])).digest('hex');
const { createStandaloneLabelProviders, carrierInput } = require('./standalone-label-providers');
const { labelKind } = require('./standalone-labels');
const uspsLabels = require('./usps-labels-purchase');
const { normalizedPackages } = require('./shipping-services-carriers');
const { failure } = require('./shipping-services-store');
const upsDefault = require('./ups-rating'), uspsDefault = require('./usps-api'), echoDefault = require('./echo-sync'), fedexDefault = require('./fedex-rates');
const apiEnv = { UPS_RATING_ENABLED: 'true', USPS_API_ENABLED: 'true' };
function createShippingLabelCarriers({ ups = upsDefault, usps = uspsDefault, echo = echoDefault, fedex = fedexDefault, fetchImpl = fetch } = {}) {
 function block(account, shipment, rate) {
  if (!account?.enabled || !account.allowed || !account.configured) return 'The carrier account is not available.';
  if (account.environment === 'test') return 'Test accounts cannot purchase production labels.';
  if (shipment.packages.length !== 1) return 'Create a separate single-parcel quote for each label purchase.';
  if (account.provider === 'echosync') return 'Freight booking is managed separately from parcel labels.';
  if (account.provider === 'veeqo' && (rate.serviceOptions || []).some(option => option.required && (rate.services?.[option.key] == null || rate.services[option.key] === ''))) return 'This service requires additional booking options. Choose another service or contact DataPlus.';
  if (!['ups', 'usps', 'veeqo', 'fedex'].includes(account.provider)) return 'This provider does not support parcel labels.';
  if (['ups', 'fedex'].includes(account.provider) && (!shipment.from.phone || !shipment.to.phone)) return 'Sender and recipient phone numbers are required to purchase this label.';
  if (account.provider === 'ups' && shipment.shipDate !== new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })) return 'UPS label purchases require today’s ship date.';
  if (account.provider === 'usps') {
   const readiness = uspsLabels.labelReadiness(apiEnv, account.credentials);
   if (!readiness.configured) return 'USPS label purchasing needs its payment account, CRID and Mailer ID.';
   const recipeBlock = uspsLabels.ratePurchaseBlock(rate, shipment.uspsOptions);
   if (recipeBlock) return 'This USPS service requires additional mailing or packaging arrangements.';
  }
  return '';
 }
 async function veeqoRequest(account, path, options = {}) {
  if (!/^\/shipping\/api\/v1\/shipments(?:\/[A-Za-z0-9_-]{1,200}(?:\/label\.pdf)?)?$/.test(path)) throw failure('Unsupported label endpoint.');
  const credentials = account.credentials;
  const response = await fetchImpl('https://api.veeqo.com' + path, { method: options.method || 'GET', redirect: 'error', signal: AbortSignal.timeout(35000), headers: { 'content-type': 'application/json', accept: options.raw ? 'application/pdf' : 'application/json', ...(credentials.accessToken ? { authorization: 'Bearer ' + credentials.accessToken } : { 'x-api-key': credentials.apiKey }) }, ...(options.body ? { body: JSON.stringify(options.body) } : {}) });
  if (!response.ok) throw Object.assign(new Error('Veeqo did not confirm the label request.'), { carrierRejected: response.status >= 400 && response.status < 500 && ![404, 408, 409, 429].includes(response.status) });
  if (response.status === 204) return { cancelled:true };
  if (options.raw) { const content = Buffer.from(await response.arrayBuffer()); if (content.length > 15000000) throw new Error('Label response is too large.'); return content; }
  return response.json();
 }
 function providers(account) {
  return createStandaloneLabelProviders({ settings: {}, config: account.provider === 'veeqo' ? account.credentials : {}, request: (path, options) => veeqoRequest(account, path, options), ups, usps, echo, env: apiEnv, echoEnabled: false, uspsLabels: { ...uspsLabels, createUspsLabelClient: options => uspsLabels.createUspsLabelClient({ ...options, fetchImpl, hidePostage: true }) }, credentials: { getUps: () => account.provider === 'ups' ? account.credentials : {}, getUsps: () => account.provider === 'usps' ? account.credentials : {}, getEchoSync: () => ({}) } });
 }
 async function prepare(account, shipment, rate, purchaseId) {
  const reason = block(account, shipment, rate); if (reason) throw failure(reason, 409);
  if (account.provider === 'usps') {
   const verification = await usps.verifyCredentials(account.credentials, apiEnv);
   account = { ...account, credentials: { ...account.credentials, lastTokenScope: verification.scope } };
  }
  if (account.provider !== 'fedex') {
   const provider = providers(account).find(p => p.id === account.provider);
   if (!provider?.canPurchase) throw failure('This carrier is not ready for production label purchases.', 409);
   const single = { ...shipment, parcel: shipment.packages[0] };
   if (provider.preparePurchase) await provider.preparePurchase(single, rate, 'DPS-' + purchaseId, { purchaseId });
   return { account, provider, single };
  }
  return { account, single: { ...shipment, parcel: shipment.packages[0] } };
 }
 async function buy(prepared, shipment, rate, purchaseId) {
  let result;
  if (prepared.account.provider === 'fedex') {
   const credentials = prepared.account.credentials, base = credentials.environment === 'test' ? 'https://apis-sandbox.fedex.com' : 'https://apis.fedex.com';
   const token = await fedex.accessToken(credentials, fetchImpl), rateBody = fedex.requestBody({ ...shipment, packages: normalizedPackages(shipment) }, credentials);
   const contact = address => ({ personName: address.name || address.company || 'Shipping contact', companyName: address.company || '', phoneNumber: String(address.phone).replace(/\D/g, '') });
   const requestedShipment = { ...rateBody.requestedShipment, shipDatestamp: shipment.shipDate, shipper: { ...rateBody.requestedShipment.shipper, contact: contact(shipment.from) }, recipients: [{ ...rateBody.requestedShipment.recipient, contact: contact(shipment.to) }], serviceType: rate.serviceCode, shippingChargesPayment: { paymentType: 'SENDER', payor: { responsibleParty: { accountNumber: { value: credentials.accountNumber } } } }, labelSpecification: { imageType: 'PDF', labelStockType: 'PAPER_85X11_TOP_HALF_LABEL' } };
   delete requestedShipment.recipient; delete requestedShipment.shipDateStamp;
   requestedShipment.requestedPackageLineItems[0].customerReferences = [{ customerReferenceType: 'CUSTOMER_REFERENCE', value: 'DPS-' + purchaseId }];
   const response = await fetchImpl(base + '/ship/v1/shipments', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(35000), headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', 'x-customer-transaction-id': purchaseId }, body: JSON.stringify({ accountNumber: rateBody.accountNumber, labelResponseOptions: 'LABEL', requestedShipment }) });
   const data = await response.json();
   if (!response.ok) throw Object.assign(new Error('FedEx did not confirm the label request.'), { carrierRejected: response.status >= 400 && response.status < 500 && ![404, 408, 409, 429].includes(response.status) });
   const shipped = data.output?.transactionShipments?.[0], piece = shipped?.pieceResponses?.[0], document = piece?.packageDocuments?.find(d => d.encodedLabel);
   result = { shipment: { tracking_number: piece?.trackingNumber || shipped?.masterTrackingNumber, label_content: document?.encodedLabel } };
  } else result = await prepared.provider.buy(prepared.single, { ...rate, bookingRateId: rate.id }, 'DPS-' + purchaseId, rate.services || {}, { purchaseId });
  if (!result.shipment) return { status: result.status === 'failed' ? 'failed' : 'needs_review', data: { message: result.status === 'failed' ? 'The carrier rejected this label. Calculate a new quote after correcting the shipment.' : 'The carrier result is uncertain. Contact DataPlus before purchasing another label.' } };
  const record = result.shipment, content = Buffer.from(record.label_content || '', 'base64'), kind = labelKind(content);
  if (!kind || !content.length || content.length > 15000000) throw new Error('Carrier label output requires review.');
  const charge = record.total_charge || record.total_cost, actual = Number(charge?.value);
  return { status: 'purchased', content, format: kind.format.toLowerCase(), data: { remoteShipmentId: rate.remoteShipmentId || '', trackingNumber: String(record.tracking_number || '').slice(0,100), carrierShipmentId: String(record.shipment_identification_number || '').slice(0,200), actualCarrierAmountMinor: Number.isFinite(actual) && actual >= 0 && charge?.unit === 'USD' ? Math.round(actual * 100) : null, message: 'Label purchased. Download or reprint this label without buying it again.' } };
 }
 function cancellation(account) {
  if(account.provider!=='fedex')return providers(account).find(p=>p.id===account.provider)?.voidTransport;
  return { async cancel(record) {
   if(!/^[0-9]{10,34}$/.test(record.trackingNumber || ''))throw failure('The original FedEx tracking number is required.',409);
   const credentials=account.credentials,token=await fedex.accessToken(credentials,fetchImpl),base=credentials.environment==='test'?'https://apis-sandbox.fedex.com':'https://apis.fedex.com';
   const response=await fetchImpl(base+'/ship/v1/shipments/cancel',{method:'PUT',redirect:'error',signal:AbortSignal.timeout(30000),headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({accountNumber:{value:credentials.accountNumber},trackingNumber:record.trackingNumber,senderCountryCode:record.shipment.from.country || 'US',deletionControl:'DELETE_ALL_PACKAGES'})});
   if(!response.ok)throw Object.assign(new Error('FedEx rejected the cancellation.'),{carrierRejected:response.status>=400 && response.status<500 && ![404,408,409,429].includes(response.status)});
   const data=await response.json();if(data.output?.cancelledShipment!==true)throw new Error('FedEx did not confirm cancellation.');
   return {status:'voided',refundStatus:'pending',message:'FedEx confirmed cancellation. Verify any postage credit or avoided charge in FedEx billing.'};
  } };
 }
 return { block, prepare, buy, cancellation };
}
function publicPurchase(row) {
 const data = row.data;
 const labelReady=row.status==='purchased' && !blocksPrinting(data.void);
 return { calculationOnly: false, id: row.id, quoteId: row.quote_id, status: row.status, carrier: data.rate.carrier, service: data.rate.service, provider: data.provider, accountSource: data.accountSource, customerDebitMinor: data.pricing.customerDebitMinor, currency: 'USD', trackingNumber: data.trackingNumber || '', message: data.void?.message || data.message, createdAt: row.created_at, updatedAt: row.updated_at, cancellation:publicVoid(data.void),canVoid:row.status==='purchased' && !data.void,labelReady,labelUrl:labelReady?'/api/shipping-services/portal/labels/'+row.id+'/file':'' };
}
function createShippingLabels({ store, commerce, service, carriers, labelCarriers = createShippingLabelCarriers(), beforePurchase = async () => {} }) {
 function voids(customer) {
  return createLabelVoids({ purchase:async id=>{const row=await commerce.purchase(customer.id,id);return {...row,status:row.status};},read:async id=>(await commerce.purchase(customer.id,id)).data.void || null,claim:(id,value)=>commerce.claimVoid(customer.id,id,value,value.requestedBy),save:(id,value)=>commerce.saveVoid(customer.id,id,value),refund:(id,input,actor)=>commerce.recordRefund(customer.id,id,input,actor),provider:async row=>{
   const accounts=await carriers.accounts(await store.customer(customer.id)),account=accounts.find(a=>a.provider===row.data.provider);
   if(!account?.allowed || !account.configured || account.source!==row.data.accountSource || account.environment==='test')throw failure('The original production carrier account is unavailable. Contact DataPlus before cancelling.',409);
   if(row.data.accountFingerprint){if(row.data.accountFingerprint!==accountKey(account))throw failure('The carrier account changed. Review cancellation in the original account.',409);}
   else {
    let matched=false;
    if(accounts.length<=8)for(let mask=1;mask<(1<<accounts.length);mask++){const selected=accounts.filter((_account,index)=>mask & (1<<index));if(!selected.includes(account))continue;const fingerprint=crypto.createHash('sha256').update(JSON.stringify(selected.map(a=>[a.provider,a.source,a.revision,a.enabled,a.allowed,a.credentials]))).digest('hex');if(fingerprint===row.data.connectionFingerprint){matched=true;break;}}
    if(!matched)throw failure('The original carrier account cannot be verified for this older purchase. Contact DataPlus.',409);
   }
   const transport=labelCarriers.cancellation(account);
   const record={id:row.id,trackingNumber:row.data.trackingNumber,carrierShipmentId:row.data.carrierShipmentId,remoteShipmentId:row.data.remoteShipmentId || row.data.bookingRate?.remoteShipmentId,shipment:row.data.shipment};
   return transport && {prepare:transport.prepare?()=>transport.prepare(record):undefined,cancel:()=>transport.cancel(record),status:transport.status?(_bought,current)=>transport.status(record,current):undefined};
  } });
 }
 return {
  voidLabel:(customer,id,input,actor)=>voids(customer).request(id,input,actor),
  refreshVoid:(customer,id)=>voids(customer).refresh(id),
  recordRefund:(customer,id,input,actor)=>voids(customer).recordRefund(id,input,actor),
  async buy(customer, input, actor) {
   if(Object.keys(input).some(key=>!['quoteId','rateId','idempotencyKey','confirmPurchase'].includes(key)))throw failure('Send only the saved quote, rate, purchase key and confirmation.');
   if (input.confirmPurchase !== true || !/^[a-f0-9-]{36}$/i.test(input.quoteId || '') || !/^[a-f0-9-]{36}$/i.test(input.rateId || '')) throw failure('Choose a saved quote and rate, and confirm the carrier charge.');
   const existing = await commerce.findRequest(customer.id, input);
   if (existing) return publicPurchase(existing);
   await service.readQuote(customer, input.quoteId);
   const quote = await store.quote(customer.id, input.quoteId), rate = quote.rates.find(r => r.id === input.rateId), raw = quote.privateRates?.[input.rateId];
   if(quote.estimateOnly || quote.destinationMode==='zip')throw failure('ZIP estimates cannot buy labels. Enter the full destination address and request a new quote.',409);
   const policy = await commerce.policy(customer.id);
   if (!policy.policy.labelPurchasesEnabled || !policy.policy.approvedProviders.includes(rate?.provider)) throw failure('Customer label purchases are not enabled for this provider.', 409);
   const account = (await carriers.accounts(await store.customer(customer.id))).find(a => a.provider === rate?.provider);
   if (!rate?.eligibleForCheckout || !raw) throw failure('This service is calculation-only. Create a supported single-parcel quote.', 409);
   await beforePurchase();
   const prepared = await labelCarriers.prepare(account, quote.shipment, raw, crypto.randomUUID());
   const intent = await commerce.begin(customer.id, input, quote, actor, accountKey(prepared.account || account));
   if (!intent.created) return publicPurchase(intent.row);
   let result;
   try { result = await labelCarriers.buy(prepared, quote.shipment, raw, intent.row.id); }
   catch (error) { result = { status: error.carrierRejected === true ? 'failed' : 'needs_review', data: { message: error.carrierRejected === true ? 'The carrier rejected the label request. Review shipment details before requesting another quote.' : 'The carrier response was interrupted. Contact DataPlus before buying another label.' } }; }
   // A persistence error leaves a durable submitted intent and reserved balance. Never repeat the carrier POST.
   return publicPurchase(await commerce.finish(customer.id, intent.row.id, result));
  },
  async list(customer) { return (await commerce.listPurchases(customer.id)).map(publicPurchase); },
  async get(customer, id) { return publicPurchase(await commerce.purchase(customer.id, id)); },
  async file(customer, id) { return commerce.file(customer.id, id); }
 };
}
module.exports = { accountKey, createShippingLabelCarriers, createShippingLabels, publicPurchase };
