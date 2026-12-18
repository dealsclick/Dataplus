const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto'), http = require('node:http');
const { Pool } = require('pg');
const { createShippingServiceStore, hash, failure } = require('../lib/shipping-services-store');
const { createShippingServicesHttp } = require('../lib/shipping-services-http');

test('invitation status requires a same-origin JSON POST, is rate limited, and sets no session', async t => {
 const calls = [], limits = [];
 const store = {
  limit: async (...args) => { limits.push(args); if (limits.length > 3) throw failure('Request limit reached.', 429); },
  inviteStatus: async input => { calls.push(input); return { status: 'ready', company: 'company-a', username: 'invited@example.invalid' }; },
  session: async () => null,
  acceptInvite: async () => { throw Object.assign(failure('This setup link has already been used.', 409), { code: 'invite_used' }); }
 };
 const handler = createShippingServicesHttp({ store, env: { NODE_ENV: 'test' } });
 const server = http.createServer((req, res) => handler(req, res, new URL(req.url, 'http://' + req.headers.host)));
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 t.after(() => new Promise(resolve => server.close(resolve)));
 const base = 'http://127.0.0.1:' + server.address().port;
 async function call(path, method = 'POST', body = { token: 'fixture-token' }, headers = {}) {
  return fetch(base + '/api/shipping-services/portal/' + path, { method, headers: { Origin: base, 'Content-Type': 'application/json', ...headers }, ...(method === 'GET' ? {} : { body: JSON.stringify(body) }) });
 }
 assert.equal((await call('invite-status', 'POST', {}, { Origin: 'https://other.invalid' })).status, 403);
 assert.equal((await call('invite-status', 'POST', {}, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
 assert.equal((await call('invite-status', 'POST', {}, { 'Content-Type': 'text/plain' })).status, 415);
 assert.equal((await call('invite-status?token=not-accepted', 'GET')).status, 401);
 assert.equal(calls.length, 0);
 const response = await call('invite-status');
 assert.equal(response.status, 200);
 assert.deepEqual(await response.json(), { status: 'ready', company: 'company-a', username: 'invited@example.invalid' });
 assert.equal(response.headers.get('cache-control'), 'private, no-store');
 assert.equal(response.headers.get('set-cookie'), null);
 assert.equal(calls.length, 1);
 assert.match(limits[0][0], /^invite-status:[a-f0-9]{64}$/);
 assert.equal(limits[0][1], 60);
 const used = await call('accept-invite');
 assert.equal(used.status, 409); assert.equal((await used.json()).code, 'invite_used');
 const limited = await call('invite-status');
 assert.equal(limited.status, 429); assert.equal(limited.headers.get('retry-after'), '60');
 assert.equal(calls.length, 1);
});

test('invalid invitation formats return no identity and never open storage', async () => {
 const store = createShippingServiceStore({ getPool: () => { throw new Error('Must not access storage'); } });
 for (const token of [undefined, '', 'short', [], {}, 123, 'a'.repeat(44)]) {
  assert.deepEqual(await store.inviteStatus({ token }), { status: 'unavailable' });
  await assert.rejects(store.acceptInvite({ token }), error => error.code === 'invite_unavailable' && error.statusCode === 401);
 }
});

const connectionString = process.env.COMPANY_TEST_DATABASE_URL;
test('PostgreSQL invitation identity, lifecycle, revocation, and single-use password protection', { skip: !connectionString }, async t => {
 const url = new URL(connectionString);
 assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_company_test'), 'Use isolated local _company_test PostgreSQL.');
 const schema = 'shipping_invites_' + crypto.randomBytes(6).toString('hex'), admin = new Pool({ connectionString });
 await admin.query('CREATE SCHEMA ' + schema);
 const pool = new Pool({ connectionString, options: '-c search_path=' + schema });
 t.after(async () => { await pool.end(); await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); await admin.end(); });
 const store = createShippingServiceStore({ getPool: () => pool });
 const a = await store.createCustomer({ slug: 'invite-a', name: 'Company A' }, 'fixture');
 const b = await store.createCustomer({ slug: 'invite-b', name: 'Company B' }, 'fixture');
 async function invite(name, customer = a) { return store.invite(customer.id, { username: name + '@example.invalid', role: 'viewer' }, 'fixture'); }
 async function state(invitation) { return (await pool.query('SELECT i.*,u.password_hash,u.active FROM shipping_service_invites i JOIN shipping_service_users u ON u.customer_id=i.customer_id AND u.id=i.user_id WHERE i.token_hash=$1', [hash(invitation.token)])).rows[0]; }

 await t.test('first setup returns the bound username and company without consuming the link', async () => {
  const invitation = await invite('same'), other = await invite('same', b), before = await state(invitation);
  assert.deepEqual(await store.inviteStatus({ token: invitation.token, company: b.slug, username: 'injected' }), { status: 'ready', company: a.slug, username: invitation.username });
  assert.deepEqual(await store.inviteStatus({ token: other.token }), { status: 'ready', company: b.slug, username: other.username });
  assert.deepEqual(await state(invitation), before);
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM shipping_service_sessions')).rows[0].count, 0);
  await assert.rejects(store.acceptInvite({ token: invitation.token, password: 'short' }), /12 to 200/);
  assert.deepEqual(await state(invitation), before);
 });
 await t.test('used links have a stable status, cannot change the password, and preserve existing sessions', async () => {
  const invitation = await invite('used'), password = 'Fixture-original-password-123';
  await store.acceptInvite({ token: invitation.token, password });
  const login = await store.login({ company: a.slug, username: invitation.username, password }), before = await state(invitation);
  assert.deepEqual(await store.inviteStatus({ token: invitation.token }), { status: 'used', company: a.slug });
  await assert.rejects(store.acceptInvite({ token: invitation.token, password: 'Fixture-replacement-password-123' }), e => e.code === 'invite_used' && e.statusCode === 409);
  assert.deepEqual(await state(invitation), before);
  assert.equal((await store.session(login.token)).user.username, invitation.username);
  await store.login({ company: a.slug, username: invitation.username, password });
  await assert.rejects(store.login({ company: a.slug, username: invitation.username, password: 'Fixture-replacement-password-123' }), /incorrect/);
 });
 await t.test('competing submissions accept once and return used for the losing request', async () => {
  const invitation = await invite('concurrent');
  const results = await Promise.allSettled([1, 2].map(() => store.acceptInvite({ token: invitation.token, password: 'Fixture-concurrent-password-123' })));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  const rejected = results.find(result => result.status === 'rejected').reason;
  assert.equal(rejected.code, 'invite_used'); assert.equal(rejected.statusCode, 409);
 });
 await t.test('expired and unknown links disclose no identity and cannot set a password', async () => {
  const invitation = await invite('expired');
  await pool.query("UPDATE shipping_service_invites SET expires_at=now()-interval '1 second' WHERE token_hash=$1", [hash(invitation.token)]);
  const before = await state(invitation);
  assert.deepEqual(await store.inviteStatus({ token: invitation.token }), { status: 'expired' });
  await assert.rejects(store.acceptInvite({ token: invitation.token, password: 'Fixture-expired-password-123' }), e => e.code === 'invite_expired' && e.statusCode === 410);
  assert.deepEqual(await state(invitation), before);
  const missing = crypto.randomBytes(32).toString('base64url');
  assert.deepEqual(await store.inviteStatus({ token: missing }), { status: 'unavailable' });
  await assert.rejects(store.acceptInvite({ token: missing, password: 'Fixture-missing-password-123' }), e => e.code === 'invite_unavailable');
 });
 await t.test('disabled users and customers stay disabled and disclose no identity', async () => {
  const invitation = await invite('disabled-user'), before = await state(invitation);
  await pool.query('UPDATE shipping_service_users SET active=false WHERE customer_id=$1 AND id=$2', [a.id, before.user_id]);
  assert.deepEqual(await store.inviteStatus({ token: invitation.token }), { status: 'unavailable' });
  await assert.rejects(store.acceptInvite({ token: invitation.token, password: 'Fixture-disabled-password-123' }), e => e.code === 'invite_unavailable');
  const after = await state(invitation); assert.equal(after.active, false); assert.equal(after.password_hash, null); assert.equal(after.used_at, null);
  const customerInvitation = await invite('disabled-company', b);
  await pool.query('UPDATE shipping_service_customers SET active=false WHERE id=$1', [b.id]);
  assert.deepEqual(await store.inviteStatus({ token: customerInvitation.token }), { status: 'unavailable' });
  await assert.rejects(store.acceptInvite({ token: customerInvitation.token, password: 'Fixture-disabled-password-123' }), e => e.code === 'invite_unavailable');
  assert.equal((await state(customerInvitation)).password_hash, null);
 });
 await t.test('a replacement invitation revokes the old link and binds the new one to the same user', async () => {
  const old = await invite('replaced'), fresh = await invite('replaced');
  assert.deepEqual(await store.inviteStatus({ token: old.token }), { status: 'unavailable' });
  await assert.rejects(store.acceptInvite({ token: old.token, password: 'Fixture-replaced-password-123' }), e => e.code === 'invite_unavailable');
  assert.deepEqual(await store.inviteStatus({ token: fresh.token }), { status: 'ready', company: a.slug, username: fresh.username });
 });
});
