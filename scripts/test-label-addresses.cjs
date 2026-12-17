const test = require('node:test');
const assert = require('node:assert/strict');
const ups = require('../lib/ups-rating');
const { createLabelAddressAssist } = require('../lib/standalone-label-addresses');
const { createStandaloneLabelsHttp } = require('../lib/standalone-labels-http');
const address = { line1: '350 5th Ave', line2: 'Suite 200', city: 'New York', state: 'NY', postalCode: '10118', country: 'US' };
const candidate = (street, unit = '', city = 'NEW YORK') => ({ AddressKeyFormat: { AddressLine: [street, unit].filter(Boolean), PoliticalDivision2: city, PoliticalDivision1: 'NY', PostcodePrimaryLow: '10118', PostcodeExtendedLow: '0110', CountryCode: 'US' } });

test('UPS street suggestions retain different units/streets sharing the same ZIP and ignore no-match indicators', () => {
  const payload = { XAVResponse: { AmbiguousAddressIndicator: '', Candidate: [candidate('350 5TH AVE', 'STE 200'), candidate('350 5TH AVE', 'STE 201'), candidate('352 5TH AVE'), candidate('350 5TH AVE', 'STE 200')] } };
  assert.equal(ups.streetAddressCandidates(payload).length, 3);
  assert.equal(ups.streetAddressCandidates(payload)[0].postalCode, '10118-0110');
  assert.equal(ups.streetAddressCandidates({ XAVResponse: { NoCandidatesIndicator: '', Candidate: payload.XAVResponse.Candidate } }).length, 0);
});

test('UPS uses street-level v2 validation and ZIP-only regional lookup, never random city ZIP selection', async t => {
  const previous = global.fetch, calls = [];
  t.after(() => { global.fetch = previous; });
  global.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    const value = String(url).includes('/oauth/token') ? { access_token: 'address-fixture-token', expires_in: 3600 } : { XAVResponse: { ValidAddressIndicator: '', Response: { ResponseStatus: { Code: '1' } }, Candidate: candidate('350 5TH AVE', 'STE 200') } };
    return new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
  };
  const runtime = { clientId: 'address-fixture-client', clientSecret: 'address-fixture-secret', accountNumber: 'FIXTURE', environment: 'production' };
  const street = await ups.validateAddress(address, {}, runtime);
  assert.equal(street.valid, true); assert.equal(street.candidates[0].line2, 'STE 200');
  const regional = await ups.cityStateLookup('10118-0110', {}, runtime);
  assert.equal(regional.candidates[0].city, 'NEW YORK');
  const requests = calls.filter(call => !call.url.includes('/oauth/token'));
  assert.equal(requests.length, 2);
  assert.match(requests[0].url, /addressvalidation\/v2\/1\?regionalrequestindicator=False/);
  assert.deepEqual(JSON.parse(requests[0].options.body).XAVRequest.AddressKeyFormat.AddressLine, ['350 5th Ave', 'Suite 200']);
  assert.equal(requests[0].options.redirect, 'error'); assert.ok(requests[0].options.signal);
  assert.match(requests[1].url, /regionalrequestindicator=True/);
  assert.deepEqual(JSON.parse(requests[1].options.body).XAVRequest.AddressKeyFormat, { CountryCode: 'US', PostcodePrimaryLow: '10118', PostcodeExtendedLow: '0110' });
});

test('Labels returns all safe UPS suggestions without selecting or changing the entered address', async () => {
  const entered = { ...address, name: 'Private name', phone: '5555555555' }, snapshots = [];
  const assist = createLabelAddressAssist({ env: { UPS_RATING_ENABLED: 'false', USPS_API_ENABLED: 'false' }, ups: { config: env => { assert.equal(env.UPS_RATING_ENABLED, 'true'); return { configured: true }; }, validateAddress: async input => { snapshots.push(input); return { candidates: [{ ...address, line2: 'STE 200' }, { ...address, line2: 'STE 201' }] }; } } });
  const result = await assist.suggest(entered);
  assert.equal(result.candidates.length, 2); assert.equal(result.status, 'suggestions'); assert.equal(entered.line2, 'Suite 200');
  assert.ok(!Object.hasOwn(snapshots[0], 'phone')); assert.ok(!Object.hasOwn(snapshots[0], 'name')); assert.ok(!Object.hasOwn(result, 'raw'));
});

test('ZIP lookup falls back to connected USPS when UPS fails and does not claim street verification', async () => {
  let fallbacks = 0;
  const assist = createLabelAddressAssist({ ups: { config: () => ({ configured: true }), cityStateLookup: async () => { throw new Error('Address API permission missing'); } }, usps: { config: () => ({ configured: true }), cityStateLookup: async zip => { fallbacks++; assert.equal(zip, '10118'); return { city: 'NEW YORK', state: 'NY', postalCode: '10118', raw: { private: 'ignored' } }; } } });
  const result = await assist.lookup({ postalCode: '10118-0110' });
  assert.equal(result.provider, 'usps'); assert.equal(fallbacks, 1); assert.match(result.message, /street address has not been verified/i);
  assert.equal(result.candidates[0].city, 'NEW YORK'); assert.ok(!Object.hasOwn(result.candidates[0], 'raw'));
});

test('ZIP mismatch, territories, invalid ZIPs and missing connections never fabricate an address', async () => {
  let queries = 0;
  const assist = createLabelAddressAssist({ ups: { config: () => ({ configured: true }), cityStateLookup: async () => { queries++; return { candidates: [{ ...address, postalCode: '99999' }, { ...address, state: 'PR' }] }; }, validateAddress: async () => ({ candidates: [{ ...address, country: 'CA' }] }) }, usps: { config: () => ({ configured: false }) } });
  await assert.rejects(assist.lookup({ postalCode: '123' }), /five-digit/);
  await assert.rejects(assist.suggest({ ...address, state: 'Puerto Rico' }), /50 US states/);
  assert.equal(queries, 0);
  assert.deepEqual((await assist.lookup({ postalCode: '10118' })).candidates, []);
  assert.equal((await assist.suggest(address)).status, 'no_match');
  const unconfigured = createLabelAddressAssist({ ups: { config: () => ({ configured: false }) }, usps: { config: () => ({ configured: false }) } });
  assert.equal((await unconfigured.lookup({ postalCode: '10118' })).status, 'unavailable');
});

test('address HTTP routes require label permission before invoking either carrier', async () => {
  let calls = 0;
  const build = allowed => createStandaloneLabelsHttp({ service: {}, store: {}, defaults: async () => ({}), parseBody: async req => req.body, can: () => allowed, sendJson: (res, status, body) => Object.assign(res, { status, body }), addressAssist: { suggest: async () => { calls++; return { candidates: [] }; }, lookup: async () => { calls++; return { candidates: [] }; } } });
  for (const action of ['suggestions', 'city-state']) {
    const denied = {}, accepted = {}, url = new URL('http://localhost/api/shipping-labels/address/' + action);
    await build(false)({ method: 'POST', body: address }, denied, url, {});
    assert.equal(denied.status, 403);
    await build(true)({ method: 'POST', body: address }, accepted, url, {});
    assert.equal(accepted.status, 200);
  }
  assert.equal(calls, 2);
});
