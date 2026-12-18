"use strict";

// Isolated integration test. No Resend connection and no real mail.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createServer } = require("node:http");
const { setTimeout: delay } = require("node:timers/promises");
const { Pool } = require("pg");
const { createBuySupplyAccounts, createBuySupplyReview } = require("../lib/buysupply-accounts");
const { createBuySupplyAccountStore } = require("../lib/buysupply-account-store");
const { createBuySupplyEmail } = require("../lib/buysupply-email");

const connectionString = process.env.BS_TEST_DATABASE_URL;
assert.ok(connectionString && new URL(connectionString).pathname === "/bs_checkout_test", "Use an isolated bs_checkout_test database");
const pool = new Pool({ connectionString });
const store = createBuySupplyAccountStore(() => pool);
const sent = [];
let clock = Date.now();
const now = () => clock;
const config = { smtpEnabled: true, smtpHost: "smtp.resend.com", smtpUsername: "resend", smtpProvider: "resend",
  smtpPassword: "", smtpFromEmail: "demo@buysupply.com" };
let reject = false;
const emailAccess = createBuySupplyEmail({ getPool: () => pool, store, now, settings: async () => config,
  async deliver(url, options) {
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(options.headers.Authorization, "Bearer re_test_only");
    sent.push(JSON.parse(options.body));
    return reject ? { ok: false, status: 403 } : { ok: true, json: async () => ({ id: randomUUID() }) };
  } });
const handler = createBuySupplyAccounts({ store, now, emailAccess });
const review = createBuySupplyReview(store, emailAccess);
const server = createServer((req,res) => req.url === "/review"
  ? review(req, res, { id: "staff", isMasterAdmin: req.headers.test === "admin" })
  : handler(req, res, new URL(req.url, "http://test")));
async function test() {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port;
  const admin = { test: "admin" };
  async function call(path, data, status=200, headers={}) {
    const response = await fetch(url + (path === "/review" ? path : "/api/bs/account" + path), {
      method: data ? "POST" : "GET", body: data && JSON.stringify(data), headers: { "Content-Type": "application/json", ...headers }
    });
    const reply = await response.json();
    assert.equal(response.status, status, path + " " + JSON.stringify(reply.error));
    assert.doesNotMatch(JSON.stringify(reply), /re_test_only|smtpPassword|demoPin|digest|#bs-|sessions/);
    return { ...reply, cookie: (response.headers.get("set-cookie") || "").split(";")[0] };
  }
  const email = randomUUID()+"@example.com";
  const other = "other-"+email;
  const body = { action: "addEmail", email: email.toUpperCase() };
  const remove = { action: "removeEmail", email };
  const getAdmin = async () => (await call("/review", null, 200, admin)).emailTesting;
  const inspect = async () => (await getAdmin()).addresses.find(a => a.email === email);
  async function waitForStatus(expected) {
    for (let i=0; i<50; i++) {
      if ((await inspect())?.result === expected) return;
      await delay(20);
    }
    assert.equal((await inspect())?.result, expected);
  }
  await call("/review", body, 403);
  await call("/review", body, 403, { ...admin, origin: "https://example.org" });
  for (const invalid of ["*@example.com", "bad", "to@example.com,extra@example.com", "test@example.com\r\nBcc:other@example.com"]) {
    await call("/review", { ...body, email: invalid }, 400, admin);
  }
  assert.equal((await getAdmin()).configured, false);
  await call("/review", body, 200, admin);
  assert.equal((await inspect()).email, email);
  await call("/signup-pin", {email});
  await waitForStatus("Check Resend settings");
  config.smtpPassword = "re_test_only";
  assert.equal((await getAdmin()).configured, true);
  assert.equal((await getAdmin()).sender, "noreply@notify.dealsclick.com");
  const blocked = await call("/signup-pin", {email: other});
  await call("/verify-signup-pin",{email: other, challenge:blocked.challenge, pin:"123456"},400);
  for (const purpose of ["link","pin","reset"]) await call("/email", {email:other,purpose});
  await call("/email",{email,purpose:"link"});
  assert.equal(sent.length,0);
  async function issue(purpose) {
    clock+=610000;
    const count = sent.length;
    const result = await call(purpose === "register" ? "/signup-pin" : "/email", { email, purpose, accountPage:true });
    assert.deepEqual(Object.keys(result).sort(), ["challenge","cookie","emailTesting"]);
    await waitForStatus(reject ? "Check Resend key and domain" : "Accepted by Resend");
    assert.equal(sent.length,count+1);
    const mail = sent.at(-1);
    assert.equal(mail.from, "BuySupply <noreply@notify.dealsclick.com>");
    assert.equal(config.smtpFromEmail, "demo@buysupply.com");
    assert.deepEqual(mail.to, [email]);
    const pin = mail.text.match(/^\d{6}$/m)?.[0];
    const token = mail.text.match(/#bs-(?:reset|link)=([0-9a-f]{64})/)?.[1];
    assert.ok(pin || token);
    if (token) assert.match(mail.text, /https:\/\/dataplusapp\.duckdns\.org\/BS\/checkout.html/);
    return pin ? { email, challenge:result.challenge, pin } : { token };
  }
  const user = { email, password:randomUUID(), fullName:"Testing only" };
  await call("/register",user,400);
  const first = await issue("register");
  const valid = await issue("register");
  await call("/verify-signup-pin",first,400);
  await call("/email-pin",valid,400);
  const {signupToken} = await call("/verify-signup-pin",valid);
  await call("/verify-signup-pin",valid,400);
  await call("/review",remove,200,admin);
  await call("/review",body,200,admin);
  await call("/register",{...user,signupToken},400);
  const proof = await call("/verify-signup-pin",await issue("register"));
  const registered = await call("/register",{...user,signupToken:proof.signupToken});
  assert.equal(registered.account.status,"pending");
  const check = async credentials => {
    assert.equal(credentials.account.id,registered.account.id);
    assert.equal((await call("",null,200,{cookie:credentials.cookie})).account.fullName,user.fullName);
  };
  // Returning buyers sometimes choose Create account. Only a verified account-bound
  // PIN may sign them in, without creating credentials or replacing their saved profile.
  const earlier = await issue("register");
  const returningPin = await issue("register");
  assert.equal(sent.at(-1).subject, "Your BuySupply sign-in PIN");
  await call("/verify-signup-pin", earlier, 400);
  await call("/verify-signup-pin", { ...returningPin, email:other }, 400);
  await call("/email-pin", returningPin, 400);
  const returning = await call("/verify-signup-pin", returningPin);
  assert.equal(returning.signupToken, undefined);
  await check(returning);
  await call("/verify-signup-pin", returningPin, 400);
  const wrong = await issue("pin");
  for(let i=0;i<5;i++) await call("/email-pin",{...wrong,pin:"000000"},400);
  await call("/email-pin",wrong,400);
  const login = await issue("pin");
  await call("/email-pin",{...login,email:other},400);
  await check(await call("/email-pin",login));
  await call("/email-pin",login,400);
  const link = await issue("link");
  assert.equal((await call("/inspect-link",{...link,purpose:"link"})).email,email);
  await call("/reset",{...link,password:randomUUID()},400);
  const attempts = await Promise.all([1,2].map(async () => {
    const r = await fetch(url+"/api/bs/account/email-link",{ method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(link)});
    return r.status;
  }));
  assert.deepEqual(attempts.sort(),[200,400]);
  const expired = await issue("link");
  clock += 610000;
  await call("/email-link",expired,400);
  const revoked = await issue("link");
  await call("/review",remove,200,admin);
  await call("/review",body,200,admin);
  await call("/email-link",revoked,400);
  reject = true;
  await call("/email-link",await issue("link"),400);
  reject = false;
  await check(await call("/email-link",await issue("link")));
  const stalePin = await issue("register");
  const reset = await issue("reset");
  await call("/email-link",reset,400);
  const password = randomUUID();
  await call("/reset",{ ...reset,password });
  await call("/reset",{ ...reset,password },400);
  await call("/verify-signup-pin",stalePin,400);
  assert.equal((await call("",null,200,{cookie:registered.cookie})).account,null);
  await call("/signin",user,401);
  await check(await call("/signin",{email,password}));
  await call("/review",remove,200,admin);
  console.log("BuySupply email: dedicated test sender, allowlist, simulated Resend, PINs, link replay, revocation, failure, returning buyer signup PIN, saved account access and reset passed.");
}
test().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{server.close();await pool.end();});
