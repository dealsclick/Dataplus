"use strict";
const assert = require("node:assert/strict");
const http = require("node:http");
const { randomUUID } = require("node:crypto");
const { Pool } = require("pg");
const { createBuySupplyAccounts, createBuySupplyReview } = require("../lib/buysupply-accounts");
const { createBuySupplyAccountStore } = require("../lib/buysupply-account-store");

const connectionString = process.env.BS_TEST_DATABASE_URL;
assert.ok(connectionString && new URL(connectionString).pathname === "/bs_checkout_test", "Use an isolated bs_checkout_test database");
const pool = new Pool({ connectionString });
const store = createBuySupplyAccountStore(() => pool);
let now = Date.now();
const handler = createBuySupplyAccounts({ store, secure: true, now: () => now });
const review = createBuySupplyReview(store);
const server = http.createServer((req, res) => {
  if (req.url === "/review") return review(req, res, { id: "tester", isMasterAdmin: req.headers.test === "admin" });
  return handler(req, res, new URL(req.url, "http://test"));
});
async function test() {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  async function call(route, method, data, cookie = "", expected = 200, extra = {}) {
    const res = await fetch(base + (route === "/review" ? "" : "/api/bs/account") + route, {
      method, body: data && JSON.stringify(data), headers: { "content-type": "application/json", cookie, ...extra }
    });
    const result = await res.json();
    assert.equal(res.status, expected, route + " " + res.status + " " + (result.error || ""));
    assert.ok(!/"(?:digest|sessions|password|certificateNumber|cardNumber)":|secret-test/.test(JSON.stringify(result)));
    const setCookie = res.headers.get("set-cookie") || "";
    if (setCookie) assert.match(setCookie, /HttpOnly; SameSite=Strict; Max-Age=\d+; Secure/);
    return { ...result, cookie: setCookie.split(";")[0] };
  }
  const user = { email: randomUUID() + "@example.com", password: randomUUID(), fullName: "Test Customer", status: "approved" };
  const profile = { purchaserType: "business", company: "Example", businessPhone: "5550100", deliveryPhone: "5550101", payment: "card",
    shippingStreet: "100 Main", shippingCity: "New York", shippingState: "NY", shippingZip: "10118", sameAddress: true,
    taxChoice: "later", ein: "secret-test", cardNumber: "secret-test", certificateNumber: "secret-test" };
  assert.equal((await call("", "GET")).account, null);
  await call("/profile", "PUT", {}, "", 401);
  await call("/register", "POST", user, "", 403, { origin: "https://example.org" });
  const issue = email => call("/signup-pin", "POST", { email });
  const verify = (email, { challenge, demoPin }, status = 200) =>
    call("/verify-signup-pin", "POST", { email, challenge, pin: demoPin }, "", status);
  async function register(data, status) {
    const proof = await verify(data.email, await issue(data.email));
    return call("/register", "POST", { ...data, signupToken: proof.signupToken }, "", status);
  }
  await call("/register", "POST", user, "", 400);
  await call("/signup-pin", "POST", { email: "no-domain" }, "", 400);
  await call("/signup-pin", "POST", user, "", 403, { origin: "https://example.org" });
  const oldPin = await issue(user.email);
  assert.match(oldPin.demoPin, /^[0-9]{6}$/);
  assert.equal(oldPin.cookie, "");
  const fresh = await issue(user.email);
  await verify(user.email, oldPin, 400);
  await verify("other@example.com", fresh, 400);
  await verify(user.email, { ...fresh, demoPin: "000000" }, 400);
  const proof = await verify(user.email.toUpperCase(), fresh);
  assert.equal(proof.cookie, "");
  await verify(user.email, fresh, 400);
  await call("/register", "POST", { ...user, email: "other@example.com", signupToken: proof.signupToken }, "", 400);
  const registration = await call("/register", "POST", { ...user, signupToken: proof.signupToken });
  await call("/register", "POST", { ...user, signupToken: proof.signupToken }, "", 400);
  const expireEmail = "expire@example.com";
  const expired = await issue(expireEmail);
  now += 600001;
  await verify(expireEmail, expired, 400);
  const locked = await issue(expireEmail);
  for (let i = 0; i < 5; i++) await verify(expireEmail, { ...locked, demoPin: "000000" }, 400);
  await verify(expireEmail, locked, 400);
  for (let i = 0; i < 4; i++) await issue(expireEmail);
  await call("/signup-pin", "POST", { email: expireEmail }, "", 429);
  const another = { ...user, email: "timeout@example.com" };
  const timeout = await verify(another.email, await issue(another.email));
  now += 900001;
  await call("/register", "POST", { ...another, signupToken: timeout.signupToken }, "", 400);
  const { id, revision } = registration.account;
  assert.equal(registration.account.status, "pending");
  await register(user, 409);
  await call("/signin", "POST", { ...user, password: "incorrect" }, "", 401);
  const body = { id, revision, fullName: user.fullName, profile };
  const saved = await call("/profile", "PUT", body, registration.cookie);
  assert.equal(saved.account.profile.company, "Example");
  await call("/profile", "PUT", body, registration.cookie, 409);
  const order = { ...body, revision: saved.account.revision, requestId: randomUUID(), items: [{ sku: "ABC", qty: 2 }], totalCents: 3000, shipping: "Sample",
    testPayment: "test_visa", termsAccepted: true, termsVersion: "2026-12-18" };
  await call("/orders", "POST", { ...order, termsAccepted: false }, registration.cookie, 400);
  await call("/orders", "POST", { ...order, termsVersion: "old" }, registration.cookie, 400);
  await call("/orders", "POST", { ...order, testPayment: "test_decline" }, registration.cookie, 422);
  await call("/orders", "POST", { ...order, testPayment: "invalid" }, registration.cookie, 400);
  await call("/orders", "POST", { ...order, testPayment: "terms" }, registration.cookie, 400);
  const submitted = await call("/orders", "POST", order, registration.cookie);
  const replay = await call("/orders", "POST", order, registration.cookie);
  assert.equal(replay.account.orders.length, 1);
  assert.equal(submitted.account.orders[0].status, "pending");
  const second = await register({ ...user, email: randomUUID() + "@example.com" });
  await call("/profile", "PUT", body, second.cookie, 409);
  await call("/review", "GET", null, registration.cookie, 403);
  const admin = { test: "admin" };
  const queue = (await call("/review", "GET", null, "", 200, admin)).accounts;
  const target = queue.find(customer => customer.id === id);
  assert.equal(target.orders[0].testPayment, "test_visa");
  assert.equal(target.orders[0].termsVersion, order.termsVersion);
  assert.equal(target.orders[0].termsAcceptedAt, new Date(now).toISOString());
  const approval = { id, revision: target.revision, orderId: target.orders[0].id, action: "approveOrder" };
  await call("/review", "POST", approval, "", 409, admin);
  await call("/review", "POST", { ...approval, action: "approveAccount" }, "", 200, admin);
  const after = (await call("", "GET", null, registration.cookie)).account;
  assert.equal(after.status, "approved");
  assert.equal(after.orders[0].status, "pending");
  await call("/review", "POST", { ...approval, revision: after.revision }, "", 200, admin);
  await call("/logout", "POST", {}, registration.cookie);
  assert.equal((await call("", "GET", null, registration.cookie)).account, null);
  const login = await call("/signin", "POST", { ...user, email: user.email.toUpperCase() });
  assert.equal(login.account.orders[0].status, "approved");
  assert.equal(login.account.profile.shippingStreet, "100 Main");
  const secondOrder = { ...order, requestId: randomUUID(), revision: login.account.revision, testPayment: "test_mastercard" };
  const repeat = await call("/orders", "POST", secondOrder, login.cookie);
  assert.deepEqual(repeat.account.orders.map(item => item.status), ["pending", "approved"]);
  assert.equal(repeat.account.status, "approved");
  const terms = { ...order, requestId: randomUUID(), revision: repeat.account.revision, testPayment: "terms", profile: { ...profile, payment: "terms" } };
  const termsResponse = await call("/orders", "POST", terms, login.cookie);
  assert.equal(termsResponse.account.orders.length, 3);
  const raw = JSON.stringify(await store.read(await store.keyForId(id)));
  assert.ok(!raw.includes(user.password) && !raw.includes("secret-test"));
  now += 8 * 86400000;
  assert.equal((await call("", "GET", null, login.cookie)).account, null);
  console.log("BuySupply signup PIN, account, persistence, isolation, expiry and sequential approval tests passed.");
}
test().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { server.close(); await pool.end(); });
