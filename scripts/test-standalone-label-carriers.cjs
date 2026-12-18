const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createLabelStore, createStandaloneLabels, normalizeShipment } = require('../lib/standalone-labels');
const { createStandaloneLabelProviders, publicProviders } = require('../lib/standalone-label-providers');
const { createStandaloneLabelsHttp } = require('../lib/standalone-labels-http');
const uspsApi = require('../lib/usps-api');
const upsApi = require('../lib/ups-rating');
const user = { id: 'carrier-operator', name: 'Carrier test' };
const day = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
function input() {
  return { from: { name: 'Shipping desk', line1: '388 South Ave', city: 'Staten Island', state: 'NEW YORK', postalCode: '10303', country: 'United States', phone: '7185550100' }, to: { name: 'Recipient', line1: '350 5th Ave', city: 'New York', state: 'NY', postalCode: '10118', country: 'USA', phone: '2125550100' }, parcel: { weight: 16, weightUnit: 'oz', length: 25.4, width: 17.78, height: 17.78, dimensionUnit: 'cm' }, shipDate: day(), reference: 'TEST - no postage' };
}
async function fixture(t, options = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'labels-carriers-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const carrierSettings = options.carrierSettings || {};
  const calls = [], config = { enabled: true, baseUrl: 'https://api.veeqo.com', apiKey: 'veeqo-fixture-secret' };
  const runtime = { ups: { clientId: 'ups-client', clientSecret: 'ups-secret', accountNumber: 'ABC123', environment: 'production' }, usps: { clientId: 'usps-client', clientSecret: 'usps-secret', environment: 'production' }, echo: { shipperUsername: 'echo-user', shipperApiKey: 'echo-secret' } };
  const request = async (url, requestOptions = {}) => {
    calls.push({ provider: 'veeqo', url, options: requestOptions });
    if (options.veeqoFailure) throw new Error('Veeqo temporarily unavailable');
    if (url.endsWith('/rates')) return { remote_shipment_id: 'remote-123', request_token: 'private-token', quotes: [{ rate_id: 'same-id', sub_carrier_id: 'USPS', service_name: 'Ground Advantage', total_charge: '6.41', currency_code: 'USD', shipping_service_options: options.serviceOptions || [] }, { rate_id: 'media', sub_carrier_id: 'USPS', service_name: options.restrictedServiceName || 'Media Mail', total_charge: '5.25', currency_code: 'USD' }], unavailable_quotes: [{ name: 'FedEx Overnight', sub_carrier_id: 'FEDEX', unavailable_reasons: [{ message: 'Not available for this package.' }] }] };
    return { successful: { 'remote-123': { tracking_number: 'TEST-USPS', total_charge: { value: '6.41', unit: 'USD' }, label_content: Buffer.from('%PDF-1.4 test').toString('base64') } } };
  };
  const ups = { config: upsApi.config, shopRates: async value => { calls.push({ provider: 'ups', action: 'quote', input: value }); return { rates: [{ id: 'same-id', serviceCode: '03', carrier: 'UPS', service: 'UPS Ground', amount: 8.5, currency: 'USD' }, { id: 'same-id', serviceCode: '01', carrier: 'UPS', service: 'UPS Next Day Air', amount: 24, currency: 'USD' }] }; }, createShipment: async value => { calls.push({ provider: 'ups', action: 'buy', input: value }); if (options.upsBuyFailure) throw new Error('Accepted, response lost'); return { content: Buffer.from('GIF89a fixture'), trackingNumber: 'TEST-UPS', amount: 8.5, currency: 'USD' }; } };
  const usps = { config: uspsApi.config, shopRates: async value => { calls.push({ provider: 'usps', action: 'quote', input: value }); return { rates: [{ id: 'same-id', carrier: 'USPS', service: 'USPS Priority Mail', amount: 4, currency: 'USD' }] }; } };
  const echo = { publicStatus: () => ({ shipperConfigured: true }), quoteLtl: async value => { calls.push({ provider: 'echosync', action: 'quote', input: value }); return { Rates: [{ CarrierName: 'Test Freight', TotalCharge: 150, CarrierTransitDays: 2 }] }; } };
  const context = async () => ({ settings: {}, config, providers: createStandaloneLabelProviders({ carrierSettings, settings: { shippingLabelAutoSelectRule: 'preferred', shippingLabelPreferredCarrier: 'FedEx', shippingRaterVeeqoEnabled: false }, config, request, ups, usps, echo, credentials: { getUps: () => runtime.ups, getUsps: () => runtime.usps, getEchoSync: () => runtime.echo }, env: { UPS_RATING_ENABLED: 'false', USPS_API_ENABLED: 'false' }, echoEnabled: options.echoEnabled !== false }) });
  const store = createLabelStore({ directory, getPool: () => null });
  const service = createStandaloneLabels({ store, context });
  return { service, store, calls, context, runtime, carrierSettings };
}
test('warehouse full state and US country names normalize without rewriting saved warehouse data', () => {
  const source = input(), normalized = normalizeShipment(source);
  assert.equal(normalized.from.state, 'NY'); assert.equal(normalized.from.country, 'US'); assert.equal(normalized.to.country, 'US');
  assert.equal(source.from.state, 'NEW YORK');
  const bad = input(); bad.from.state = 'Puerto Rico'; assert.throws(() => normalizeShipment(bad), /50 states/);
});
test('connected accounts return only enabled services while ignoring automatic carrier selection', async t => {
  const { service, calls, context } = await fixture(t);
  const quote = await service.quote(user, input());
  assert.deepEqual(new Set(quote.rates.map(r => r.provider)), new Set(['veeqo', 'ups', 'usps']));
  assert.ok(!quote.rates.some(r => r.service === 'Media Mail')); assert.ok(quote.rates.some(r => r.service === 'UPS Next Day Air'));
  assert.equal(new Set(quote.rates.map(r => r.id)).size, quote.rates.length, 'provider rate ids cannot collide');
  assert.equal(quote.providers.find(p => p.id === 'echosync').status, 'skipped');
  assert.equal(quote.unavailableRates.length, 1); // Newly returned standard services remain available for one-off labels.
  const body = calls.find(c => c.provider === 'veeqo').options.body;
  assert.equal(body.include_amazon_rates, true); assert.equal(body.include_unavailable_quotes, true); assert.equal(body.shipping_configuration_ids, undefined);
  const direct = calls.find(c => c.provider === 'ups').input;
  assert.equal(direct.package.weight, 1); assert.equal(direct.package.weightUnit, 'lb'); assert.equal(direct.package.length, 10); assert.equal(direct.residential, true);
  assert.equal(calls.find(c => c.provider === 'usps').input.includeAllServices, true);
  const visible = JSON.stringify({ quote, providers: publicProviders((await context()).providers) });
  for (const hidden of ['ups-secret', 'usps-secret', 'veeqo-fixture-secret', 'private-token', 'credentialKey', 'remote-123', 'echo-secret']) assert.ok(!visible.includes(hidden), hidden);
});
test('one provider error leaves other rates available and provider choices apply to this request only', async t => {
  const { service, calls } = await fixture(t, { veeqoFailure: true });
  const partial = await service.quote(user, input());
  assert.equal(partial.providers.find(p => p.id === 'veeqo').status, 'error'); assert.ok(partial.rates.some(r => r.provider === 'ups'));
  calls.length = 0;
  const next = await service.quote(user, { ...input(), providerIds: ['usps'] });
  assert.deepEqual(calls.map(c => c.provider), ['usps']); assert.equal(next.rates.length, 1);
  await assert.rejects(service.quote(user, { ...input(), providerIds: [] }), /at least one/);
  await assert.rejects(service.quote(user, { ...input(), providerIds: ['invented'] }), /connected shipping/);
});
test('a direct UPS rate buys only the exact saved UPS service and caches a printable image once', async t => {
  const { service, calls, store } = await fixture(t);
  const quote = await service.quote(user, input()), selected = quote.rates.find(r => r.provider === 'ups');
  const request = { quoteId: quote.quoteId, rateId: selected.id, confirmPurchase: true, provider: 'veeqo', serviceCode: '01', amount: 0 };
  await Promise.all(Array.from({ length: 8 }, () => service.buy(user, request)));
  const bought = await service.buy(user, request), bookings = calls.filter(c => c.action === 'buy');
  assert.equal(bookings.length, 1); assert.equal(bookings[0].provider, 'ups'); assert.equal(bookings[0].input.serviceCode, '03'); assert.equal(bookings[0].input.package.weight, 1);
  assert.equal(bought.status, 'purchased'); assert.equal(bought.labelFormat, 'GIF'); assert.equal(bought.trackingNumber, 'TEST-UPS');
  assert.match((await service.file(quote.quoteId, user)).toString(), /^GIF89a/);
  const http = createStandaloneLabelsHttp({ service, store, defaults: async () => ({}), parseBody: async () => ({}), can: () => true, sendJson: (_res, status, body) => assert.fail(`${status} ${JSON.stringify(body)}`) });
  const response = { writeHead(status, headers) { this.status = status; this.headers = headers; }, end(content) { this.content = content; } };
  await http({ method: 'GET' }, response, new URL(`http://localhost/api/shipping-labels/${quote.quoteId}/file?print=1`), user);
  assert.match(response.headers['Content-Type'], /text\/html/); assert.match(response.content.toString(), /size:4in 6in/); assert.match(response.headers['Content-Security-Policy'], /default-src 'none'/);
  await http({ method: 'GET' }, response, new URL(`http://localhost/api/shipping-labels/${quote.quoteId}/file?download=1`), user);
  assert.equal(response.headers['Content-Type'], 'image/gif'); assert.match(response.headers['Content-Disposition'], /attachment.*\.gif/);
  assert.equal(calls.filter(c => c.action === 'buy').length, 1);
});
test('USPS setup blocks purchasing until configured, and selected account credentials stay bound', async t => {
  const { service, runtime, calls } = await fixture(t), quote = await service.quote(user, input());
  const request = { quoteId: quote.quoteId, confirmPurchase: true };
  await assert.rejects(service.buy(user, { ...request, rateId: quote.rates.find(r => r.provider === 'usps').id }), /Finish USPS label setup/);
  runtime.ups.clientSecret = 'rotated';
  await assert.rejects(service.buy(user, { ...request, rateId: quote.rates.find(r => r.provider === 'ups').id }), /connection changed/);
  assert.equal(calls.filter(c => c.action === 'buy').length, 0);
});
test('freight quotes require explicit booking details and company access', async t => {
  const { service, calls } = await fixture(t);
  const shipment = { ...input(), providerIds: ['echosync'], freight: { class: '70', pallets: 2, residential: true } };
  const quote = await service.quote(user, shipment), rate = quote.rates[0];
  assert.equal(rate.provider, 'echosync'); assert.equal(rate.amount, 150); assert.match(rate.unavailableReason, /freight description and NMFC/);
  assert.equal(calls[0].input.PickUpDate, `${shipment.shipDate.slice(5, 7)}/${shipment.shipDate.slice(8, 10)}/${shipment.shipDate.slice(0, 4)}`); assert.equal(calls[0].input.PalletQuantity, 2); assert.equal(calls[0].input.Items[0].NmfcClass, '70'); assert.equal(calls[0].input.DestinationType, 'RESIDENTIAL');
  await assert.rejects(service.quote(user, { ...shipment, freight: { class: '', pallets: 2 } }), /freight class/);
  const denied = await fixture(t, { echoEnabled: false });
  await assert.rejects(denied.service.quote(user, shipment), /connected shipping/); assert.equal(denied.calls.length, 0);
});
test('per-label service selections are validated against the quote and never alter another shipment', async t => {
  const serviceOptions = [{ key: 'confirmation', title: 'Confirmation', type: 'select', values: [{ value: 'DELIVERY', label: 'Delivery confirmation' }, { value: 'SIGNATURE', label: 'Signature' }], default: null }];
  const { service, calls } = await fixture(t, { serviceOptions });
  const quote = await service.quote(user, input()), selected = quote.rates.find(r => r.service === 'Ground Advantage');
  assert.equal(selected.unavailableReason, '');
  const request = { quoteId: quote.quoteId, rateId: selected.id, confirmPurchase: true };
  await assert.rejects(service.buy(user, request), /Choose Confirmation/);
  await assert.rejects(service.buy(user, { ...request, serviceSelections: { confirmation: 'INVENTED' } }), /valid Confirmation/);
  await assert.rejects(service.buy(user, { ...request, serviceSelections: { rate_id: 'tampered' } }), /only options/);
  await assert.rejects(service.buy(user, { ...request, serviceSelections: { confirmation: 'SIGNATURE' } }), /final carrier charge/);
  await service.buy(user, { ...request, serviceSelections: { confirmation: 'SIGNATURE' }, confirmServiceCharges: true });
  const booking = calls.find(c => c.url?.endsWith('/shipments')).options.body.shipments[0];
  assert.equal(booking.confirmation, 'SIGNATURE'); assert.equal(booking.rate_id, 'same-id'); assert.equal(booking.remote_shipment_id, 'remote-123');
  const next = await service.quote(user, input()); assert.equal(next.rates.find(r => r.service === 'Ground Advantage').serviceOptions[0].default, null);
});
test('ambiguous direct UPS booking remains one durable attempt and requires account review', async t => {
  const { service, calls } = await fixture(t, { upsBuyFailure: true });
  const quote = await service.quote(user, input()), selected = quote.rates.find(r => r.provider === 'ups');
  const request = { quoteId: quote.quoteId, rateId: selected.id, confirmPurchase: true };
  assert.equal((await service.buy(user, request)).status, 'needs_review');
  assert.equal((await service.buy(user, request)).status, 'needs_review');
  await assert.rejects(service.recover(quote.quoteId, user), /will not purchase it again/);
  assert.equal(calls.filter(c => c.action === 'buy').length, 1);
});
test('standalone USPS asks for ALL mail classes, honors ship date, and preserves default filtering elsewhere', async t => {
  const previous = global.fetch, calls = [];
  t.after(() => { global.fetch = previous; });
  const response = { rateOptions: [{ totalPrice: 4, rates: [{ mailClass: 'MEDIA_MAIL', price: 4, description: 'Media Mail Single-piece' }] }, { totalPrice: 8, rates: [{ mailClass: 'PRIORITY_MAIL', price: 8 }] }] };
  global.fetch = async (url, options = {}) => { calls.push({ url: String(url), options }); return new Response(JSON.stringify(String(url).includes('/oauth2/') ? { access_token: 'fixture-only-token', expires_in: 3000 } : response), { status: 200, headers: { 'content-type': 'application/json' } }); };
  const shipment = normalizeShipment(input());
  const result = await uspsApi.shopRates({ from: shipment.from, to: shipment.to, package: shipment.parcel, includeAllServices: true, shipDate: day() }, {}, { clientId: 'all-services-fixture', clientSecret: 'fixture', environment: 'production' });
  assert.equal(result.rates.length, 2); assert.match(result.rates[0].service, /Media Mail/);
  const body = JSON.parse(calls.find(c => c.url.includes('/total-rates/')).options.body);
  assert.deepEqual(body.mailClasses, ['ALL']); assert.equal(body.mailingDate, day()); assert.equal(body.extraServices, undefined);
  assert.equal(uspsApi.rateRows(response).length, 1);
});

test('restricted-content services require explicit qualification before booking', async t => {
  const {service,calls}=await fixture(t,{restrictedServiceName:'Library Mail',carrierSettings:{carriers:[{id:'usps',services:[{name:'USPS Library Mail',enabled:true}]}]}}), quote=await service.quote(user,input()), rate=quote.rates.find(r=>r.service==='Library Mail');
  const request={quoteId:quote.quoteId,rateId:rate.id,confirmPurchase:true};
  await assert.rejects(service.buy(user,request),/contents qualify/);
  assert.equal(calls.some(c=>c.url?.endsWith('/shipments')),false);
  assert.equal((await service.buy(user,{...request,confirmRestrictedContents:true})).status,'purchased');
});
test('the shared deployment gate blocks new bookings before creating a paid intent', async t => {
  const {store,context,calls}=await fixture(t);
  const service=createStandaloneLabels({store,context,beforePurchase:async()=>{throw new Error('Deployment paused');}});
  const quote=await service.quote(user,input()),rate=quote.rates.find(r=>r.provider==='ups');
  await assert.rejects(service.buy(user,{quoteId:quote.quoteId,rateId:rate.id,confirmPurchase:true}),/Deployment paused/);
  assert.equal(await store.get('purchase',quote.quoteId),null);
  assert.equal(calls.some(c=>c.action==='buy'),false);
});
test('direct UPS uses the same residential address and units for rating and booking', async t => {
  const previous=global.fetch, calls=[];t.after(()=>{global.fetch=previous;});
  global.fetch=async(url,options={})=>{calls.push({url:String(url),options});
    const result=String(url).includes('/oauth/token')?{access_token:'fixture-token',expires_in:3000}:String(url).includes('/rating/')?{RateResponse:{RatedShipment:{Service:{Code:'03'},TotalCharges:{CurrencyCode:'USD',MonetaryValue:'8.50'}}}}:{ShipmentResponse:{ShipmentResults:{NegotiatedRateCharges:{TotalCharge:{CurrencyCode:'USD',MonetaryValue:'8.50'}},PackageResults:{TrackingNumber:'TEST',ShippingLabel:{GraphicImage:Buffer.from('GIF89a test').toString('base64')}}}}};
    return new Response(JSON.stringify(result),{status:200,headers:{'content-type':'application/json'}});
  };
  const shipment=normalizeShipment(input()),{carrierInput}=require('../lib/standalone-label-providers'),request=carrierInput(shipment,'TEST');
  const runtime={environment:'production',clientId:'residential-fixture',clientSecret:'fixture',accountNumber:'ABC123'};
  await upsApi.shopRates(request,{},runtime);await upsApi.createShipment({...request,serviceCode:'03'},{},runtime);
  const rating=JSON.parse(calls.find(c=>c.url.includes('/rating/')).options.body).RateRequest.Shipment;
  const booking=JSON.parse(calls.find(c=>c.url.includes('/shipments/')).options.body).ShipmentRequest.Shipment;
  assert.deepEqual(rating.ShipTo.Address,booking.ShipTo.Address);assert.equal(booking.ShipTo.Address.ResidentialAddressIndicator,'');
  assert.equal(rating.Package[0].PackageWeight.Weight,booking.Package.PackageWeight.Weight);
});

test('Labels maps USPS variants to enabled families and excludes unconfigured mailing services', () => {
 const {createLabelPreferences}=require('../lib/standalone-label-preferences');
 const preferences=createLabelPreferences({});
 for(const service of ['USPS Ground Advantage (1 - 70 lb)','USPS Ground Advantage Machinable Cubic Soft Pack Tier 1','USPS Priority Mail Cubic®','USPS Priority Mail Express Flat Rate Envelope'])assert.equal(preferences.rateAllowed('usps',{carrier:'USPS',service}),true,service);
 for(const service of ['USPS Marketing Mail Heavy Printed Matter Commercial Machinable Nonpresorted','USPS Library Mail','USPS Media Mail'])assert.equal(preferences.rateAllowed('usps',{carrier:'USPS',service}),false,service);
 assert.equal(preferences.rateAllowed('veeqo',{carrier:'New connected carrier',service:'Ground'}),true);
 const limited=createLabelPreferences({carriers:[{id:'usps',services:[{name:'USPS Ground Advantage',enabled:false},{name:'USPS Priority Mail',enabled:false}]}]});
 assert.equal(limited.rateAllowed('veeqo',{carrier:'usps',service:'USPS Ground Advantage (1 - 70 lb)'}),false);
 assert.equal(limited.rateAllowed('usps',{carrier:'USPS',service:'USPS Priority Mail Cubic'}),false);
 assert.equal(limited.rateAllowed('usps',{carrier:'USPS',service:'USPS Priority Mail Express'}),true);
});

test('disabled carriers and services are removed from quotes across sources, including unavailable rows',async t=>{
 const {service,calls,carrierSettings}=await fixture(t,{carrierSettings:{carriers:[{id:'usps',enabled:false},{id:'ups',services:[{name:'UPS Next Day Air',enabled:false}]}]}});
 const quote=await service.quote(user,{...input(),carrierSettings:{carriers:[{id:'usps',enabled:true}]}});
 assert.ok(quote.rates.length>0);assert.ok(quote.rates.every(rate=>rate.carrier==='UPS' && rate.service==='UPS Ground'));
 assert.equal(calls.some(call=>call.provider==='usps'),false);
 assert.ok(quote.unavailableRates.every(rate=>rate.carrier!=='USPS'));
 assert.equal(carrierSettings.carriers[0].enabled,false);
 const {createLabelPreferences}=require('../lib/standalone-label-preferences');
 const preferences=createLabelPreferences(carrierSettings);
 assert.equal(preferences.rateAllowed('veeqo',{carrier:'UPS',service:'UPS Next Day Air® (Saturday)'}),false);
 assert.equal(preferences.rateAllowed('veeqo',{carrier:'UPS',service:'UPS Ground'}),true);
});

test('disabling a saved rate blocks purchase before creating an intent while existing cached labels still print',async t=>{
 const {service,calls,store,carrierSettings}=await fixture(t,{carrierSettings:{carriers:[]}});
 const quote=await service.quote(user,input()),selected=quote.rates.find(rate=>rate.provider==='ups' && rate.service==='UPS Ground');
 carrierSettings.carriers=[{id:'ups',services:[{name:'UPS Ground',enabled:false}]}];
 await assert.rejects(service.buy(user,{quoteId:quote.quoteId,rateId:selected.id,confirmPurchase:true}),/has been disabled/);
 assert.equal(await store.get('purchase',quote.quoteId),null);assert.equal(calls.some(call=>call.action==='buy'),false);
 carrierSettings.carriers=[];
 assert.equal((await service.buy(user,{quoteId:quote.quoteId,rateId:selected.id,confirmPurchase:true})).status,'purchased');
 carrierSettings.carriers=[{id:'ups',enabled:false}];
 assert.match((await service.file(quote.quoteId,user)).toString(),/^GIF89a/);
 assert.equal(calls.filter(call=>call.action==='buy').length,1);
});

test('Labels uses readable provider labels and insurance defaults to a numeric zero at booking',async t=>{
 const {service,calls}=await fixture(t,{serviceOptions:[{key:'value_added_service__VAS_GROUP_ID_CONFIRMATION',label:'Delivery confirmation',type:'select',values:[{value:'NO_CONFIRMATION',label:'No confirmation'}]},{key:'liability_amount',label:'Insurance',type:'number',default:null,validation:{min:0,max:1000}}]});
 const quote=await service.quote(user,input()),selected=quote.rates.find(rate=>rate.service==='Ground Advantage');
 assert.equal(selected.serviceOptions[0].title,'Delivery confirmation');assert.equal(selected.serviceOptions[1].title,'Insurance');assert.equal(selected.serviceOptions[1].default,0);
 const request={quoteId:quote.quoteId,rateId:selected.id,confirmPurchase:true};
 const label=await service.buy(user,request);assert.equal(label.status,'purchased');
 const booking=calls.find(call=>call.url?.endsWith('/shipments')).options.body.shipments[0];
 assert.equal(booking.liability_amount,0);assert.equal(booking.value_added_service__VAS_GROUP_ID_CONFIRMATION,'NO_CONFIRMATION');
});

test('insurance keeps carrier limits, rejects invalid amounts, and requires acknowledgement for added charges',async t=>{
 const {service,calls}=await fixture(t,{serviceOptions:[{key:'liability_amount',type:'number',validation:{min:0,max:100}}]});
 const quote=await service.quote(user,input()),selected=quote.rates.find(rate=>rate.service==='Ground Advantage');
 const request={quoteId:quote.quoteId,rateId:selected.id,confirmPurchase:true,confirmServiceCharges:true};
 for(const value of [-1,101,'1e2','NaN','1.001'])await assert.rejects(service.buy(user,{...request,serviceSelections:{liability_amount:value}}),/valid (?:Insurance|insurance)/);
 await assert.rejects(service.buy(user,{...request,serviceSelections:{liability_amount:50},confirmServiceCharges:false}),/final carrier charge/);
 assert.equal(calls.some(call=>call.url?.endsWith('/shipments')),false);
 await service.buy(user,{...request,serviceSelections:{liability_amount:'50.25'}});
 assert.equal(calls.find(call=>call.url?.endsWith('/shipments')).options.body.shipments[0].liability_amount,50.25);
});
