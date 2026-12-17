const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createLabelStore, createStandaloneLabels, normalizeShipment, normalizeRates } = require('../lib/standalone-labels');
const { createStandaloneLabelsHttp, createVeeqoLabelRequest } = require('../lib/standalone-labels-http');

const user = { id: 'operator', name: 'Label operator' };
const day = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const shipment = () => ({ from: { name: 'Sender', line1: '410 Terry Ave N', city: 'Seattle', state: 'WA', postalCode: '98109', country: 'US', phone: '+12065551234' }, to: { name: 'Recipient', line1: '350 5th Ave', city: 'New York', state: 'NY', postalCode: '10118', country: 'US', phone: '+12125551234' }, parcel: { weight: 2, length: 12, width: 8, height: 4, weightUnit: 'lb', dimensionUnit: 'in' }, shipDate: day(), reference: 'Office supplies' });
const rateResponse = () => ({ remote_shipment_id: 'remote-123', request_token: 'private-request-token', expires_at: new Date(Date.now() + 600000).toISOString(), quotes: [{ rate_id: 'rate-123', carrier: 'amazon_shipping_v2', sub_carrier_id: 'USPS', service_name: 'Ground Advantage', total_charge: '6.41', currency_code: 'USD', shipping_service_options: [{ key: 'confirmation', title: 'Confirmation', type: 'select', values: [{ value: 'DELIVERY', label: 'Delivery confirmation' }], default: 'DELIVERY' }] }] });
async function fixture(t, overrides = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dataplus-label-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const store = createLabelStore({ getPool: () => null, directory });
  const calls = [];
  const config = { enabled: true, baseUrl: 'https://api.veeqo.com', apiKey: 'test-secret', accessToken: '' };
  const service = createStandaloneLabels({ store, context: async () => ({ config, settings: {} }), request: async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/rates')) return rateResponse();
    if (url.endsWith('/shipments')) return { successful: { 'remote-123': { tracking_number: '940000000000', total_charge: { value: 6.41, unit: 'USD' }, label_content: Buffer.from('%PDF-1.4 fixture label').toString('base64') } }, failed: {} };
    return { content: Buffer.from('%PDF-1.4 retrieved fixture') };
  }, ...overrides });
  return { directory, store, calls, config, service };
}

test('validation rejects incomplete addresses, invalid dates, units, customs destinations, and nonfinite package values', () => {
  assert.equal(normalizeShipment(shipment()).parcel.weight, 2);
  const withoutPhone = shipment(); delete withoutPhone.from.phone; assert.equal(normalizeShipment(withoutPhone).from.phone, '');
  for (const edit of [s => { s.to.line1 = ''; }, s => { s.from.phone = '..........'; }, s => { s.parcel.weight = Infinity; }, s => { s.parcel.height = -1; }, s => { s.parcel.weightUnit = 'stone'; }, s => { s.shipDate = '2025-02-31'; }, s => { s.to.country = 'CA'; }, s => { s.to.state = 'PR'; }, s => { s.to.postalCode = 'wrong'; }]) {
    const input = shipment(); edit(input); assert.throws(() => normalizeShipment(input));
  }
});

test('official quotes preserve string totals, shared booking identity, zero price and offered service defaults', () => {
  const response = rateResponse();
  response.quotes.push({ ...response.quotes[0], rate_id: 'free', total_charge: '0.00' }, { ...response.quotes[0], rate_id: 'bad', total_charge: 'NaN' });
  const rows = normalizeRates(response);
  assert.deepEqual(rows.map(row => row.amount), [0, 6.41]);
  assert.equal(rows[1].remoteShipmentId, 'remote-123'); assert.equal(rows[1].requestToken, response.request_token); assert.deepEqual(rows[1].services, { confirmation: 'DELIVERY' });
  response.quotes[0].shipping_service_options[0].default = null;
  response.quotes[0].shipping_service_options[0].values.push({ value: 'SIGNATURE', label: 'Signature' });
  const custom = normalizeRates(response).find(row => row.id === 'rate-123');
  assert.equal(custom.unavailableReason, ''); assert.equal(custom.serviceOptions[0].required, true); assert.equal(custom.serviceOptions[0].default, null);
});

test('quote, buy, durable restart, concurrent duplicate requests and reprint never create an order or book twice', async t => {
  const { service, store, calls, directory } = await fixture(t);
  const quote = await service.quote(user, shipment());
  assert.equal(quote.rates[0].amount, 6.41); assert.equal(quote.rates[0].requestToken, undefined); assert.equal(quote.rates[0].remoteShipmentId, undefined);
  assert.equal(calls[0].options.body.to_address.postcode, '10118'); assert.equal(calls[0].options.body.is_amazon_order, false); assert.equal(calls[0].options.body.channel_items, undefined);
  const input = { quoteId: quote.quoteId, rateId: 'veeqo:rate-123', confirmPurchase: true, rate: { amount: 0 }, shipment: { to: 'tampered' } };
  await Promise.all(Array.from({ length: 8 }, () => service.buy(user, input)));
  assert.equal(calls.filter(call => call.url.endsWith('/shipments')).length, 1);
  const booking = calls.find(call => call.url.endsWith('/shipments')).options.body;
  assert.deepEqual(booking.shipments, [{ confirmation: 'DELIVERY', remote_shipment_id: 'remote-123', rate_id: 'rate-123' }]);
  const label = await service.buy(user, input);
  assert.equal(label.status, 'purchased'); assert.equal(label.shipment.to.name, 'Recipient'); assert.equal(label.rate.amount, 6.41); assert.equal(label.labelContent, undefined); assert.equal(label.credentialKey, undefined);
  assert.match((await service.file(quote.quoteId)).toString(), /^%PDF-/);
  const restartedStore = createLabelStore({ getPool: () => null, directory });
  assert.equal((await restartedStore.get('purchase', quote.quoteId)).status, 'purchased');
  assert.equal((await store.list()).labels[0].labelContent, undefined);
  assert.equal(calls.length, 2, 'reprints use the saved PDF without any carrier call');
});

test('purchase requires ownership, exact rate, explicit confirmation, current credentials and an unexpired quote', async t => {
  const { service, store, calls, config } = await fixture(t);
  const quote = await service.quote(user, shipment());
  const input = { quoteId: quote.quoteId, rateId: 'veeqo:rate-123', confirmPurchase: true };
  await assert.rejects(service.buy(user, { ...input, confirmPurchase: false }), /confirm/);
  await assert.rejects(service.buy({ id: 'another-user' }, input), /unavailable/);
  await assert.rejects(service.buy(user, { ...input, rateId: 'invented' }), /saved quote/);
  config.apiKey = 'changed'; await assert.rejects(service.buy(user, input), /connection changed/); config.apiKey = 'test-secret';
  const saved = await store.get('quote', quote.quoteId); saved.expiresAt = new Date(Date.now() - 1000).toISOString(); await store.save('quote', saved);
  await assert.rejects(service.buy(user, input), /expired/);
  assert.equal(calls.length, 1);
});

test('interrupted purchase is durable, never rebooked, and recovered using GET only', async t => {
  let posts = 0, gets = 0;
  const { service } = await fixture(t, { request: async (url, options = {}) => {
    if (url.endsWith('/rates')) return rateResponse();
    if (options.method === 'POST') { posts++; throw new Error('socket lost after carrier accepted'); }
    gets++; return { tracking_number: 'recover-123', booked_at: new Date().toISOString(), total_cost: { value: '6.41', unit: 'USD' } };
  } });
  const quote = await service.quote(user, shipment());
  const input = { quoteId: quote.quoteId, rateId: 'veeqo:rate-123', confirmPurchase: true };
  assert.equal((await service.buy(user, input)).status, 'needs_review');
  assert.equal((await service.buy(user, input)).status, 'needs_review');
  assert.equal(posts, 1);
  const recovered = await service.recover(quote.quoteId);
  assert.equal(recovered.status, 'purchased'); assert.equal(recovered.trackingNumber, 'recover-123'); assert.equal(gets, 1); assert.equal(posts, 1);
});

test('failed carrier response is visible and cannot be silently purchased again', async t => {
  const { service } = await fixture(t, { request: async url => url.endsWith('/rates') ? rateResponse() : { successful: {}, failed: { 'remote-123': { error_messages: ['Rate expired at carrier.'] } } } });
  const quote = await service.quote(user, shipment());
  const result = await service.buy(user, { quoteId: quote.quoteId, rateId: 'veeqo:rate-123', confirmPurchase: true });
  assert.equal(result.status, 'failed'); assert.match(result.message, /Rate expired/); assert.equal(result.labelReady, false);
});

test('a persistence failure after booking retains the original intent and cannot trigger a second charge', async t => {
  const { service, store, calls } = await fixture(t);
  const quote = await service.quote(user, shipment());
  const save = store.save;
  store.save = async (kind, record, insert) => {
    if (kind === 'purchase' && !insert) throw new Error('database lost after booking');
    return save(kind, record, insert);
  };
  const input = { quoteId: quote.quoteId, rateId: 'veeqo:rate-123', confirmPurchase: true };
  await assert.rejects(service.buy(user, input), /database lost/);
  store.save = save;
  assert.equal((await service.buy(user, input)).status, 'purchasing');
  assert.equal(calls.filter(call => call.url.endsWith('/shipments')).length, 1);
});

test('database failures cannot fall back to a local purchase store', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dataplus-label-db-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const store = createLabelStore({ directory, getPool: () => ({ query: async () => { throw new Error('database unavailable'); } }) });
  await assert.rejects(store.list(), /database unavailable/);
  assert.deepEqual(await fs.readdir(directory), []);
});

test('HTTP handler enforces label permissions and serves a cached PDF with private headers', async t => {
  const { service, store } = await fixture(t);
  const route = createStandaloneLabelsHttp({ service, store, defaults: async () => ({}), parseBody: async req => req.body, sendJson: (res, status, body) => Object.assign(res, { status, body }), can: (_user, _area, action) => action === 'view' });
  const res = {};
  await route({ method: 'POST', body: shipment() }, res, new URL('http://localhost/api/shipping-labels/rates'), user);
  assert.equal(res.status, 403);
  const quote = await service.quote(user, shipment()); await service.buy(user, { quoteId: quote.quoteId, rateId: 'veeqo:rate-123', confirmPurchase: true });
  const response = { writeHead(status, headers) { this.status = status; this.headers = headers; }, end(buffer) { this.buffer = buffer; } };
  await route({ method: 'GET' }, response, new URL(`http://localhost/api/shipping-labels/${quote.quoteId}/file`), user);
  assert.equal(response.status, 200); assert.equal(response.headers['Cache-Control'], 'private, no-store'); assert.equal(response.headers['Content-Type'], 'application/pdf'); assert.match(response.buffer.toString(), /^%PDF-/);
});

test('Veeqo transport restricts credentials to the official host, uses timeouts and refuses redirects', async () => {
  const seen = [];
  const config = { enabled: true, apiKey: 'private-key', baseUrl: 'https://api.veeqo.com' };
  const request = createVeeqoLabelRequest(() => config, async (url, options) => { seen.push({ url, options }); return { ok: true, json: async () => ({ quotes: [] }) }; });
  await request('/shipping/api/v1/rates', { method: 'POST', body: {} }, {});
  assert.equal(seen[0].options.redirect, 'error'); assert.ok(seen[0].options.signal); assert.equal(seen[0].options.headers['x-api-key'], 'private-key');
  config.baseUrl = 'https://unrelated.example'; await assert.rejects(request('/shipping/api/v1/rates', {}, {}), /official/);
  assert.equal(seen.length, 1);
});

test('new UI route and API stay inside the existing company boundary', async () => {
  const server = await fs.readFile(path.join(__dirname, '../server.js'), 'utf8');
  const app = await fs.readFile(path.join(__dirname, '../web/src/App.tsx'), 'utf8');
  assert.ok(server.indexOf('await companyStore.legacyAccess(authUser, companySelection(req))') < server.indexOf('await standaloneLabelsHttp(req, res, url, authUser)'));
  assert.match(server, /shipping-labels\(\?:.*fulfillment\.shipping/);
  assert.match(app, /path === "\/shipping-labels"\) return "shipping-labels"/);
  assert.match(app, /view === "shipping-labels" && <ShippingLabelsPage/);
});
