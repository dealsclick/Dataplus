"use strict";

// Dedicated to the public BuySupply prototype. No staff, order or payment records.
const { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } = require("node:crypto");
const derive = require("node:util").promisify(scrypt);
const BASE = "/api/bs/account";
const COOKIE = "bs_v3_session";
const TTL = 7 * 24 * 3600;
const hash = value => createHash("sha256").update(value).digest("hex");
const random = () => randomBytes(32).toString("hex");
const passwordHash = (password, salt) => derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });

function fail(status, message) {
  throw Object.assign(new Error(message), { publicStatus: status });
}

function text(value, name, max = 120) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max || /[\u0000-\u001f<>]/.test(value)) {
    fail(400, "Enter a valid " + name + ".");
  }
  return value.trim();
}

function validateProfile(input) {
  if (!input || !["business", "personal"].includes(input.purchaserType)) fail(400, "Choose a purchaser type.");
  const profile = { purchaserType: input.purchaserType, taxChoice: "taxable" };
  if (profile.purchaserType === "business") {
    profile.company = text(input.company, "company name");
    profile.businessPhone = text(input.businessPhone, "business phone", 32);
    if (["upload", "later"].includes(input.taxChoice)) profile.taxChoice = input.taxChoice;
  }
  profile.sameAddress = input.sameAddress === true;
  profile.residential = input.residential === true;
  profile.deliveryPhone = text(input.deliveryPhone, "delivery phone", 32);
  profile.payment = input.payment === "terms" ? "terms" : "card";
  for (const type of profile.sameAddress ? ["shipping"] : ["shipping", "billing"]) {
    for (const part of ["Street", "City", "State", "Zip"]) {
      const name = type + part;
      profile[name] = text(input[name], type + " " + part.toLowerCase());
    }
    if (!/^[A-Z]{2}$/.test(profile[type + "State"])) fail(400, "Select a valid " + type + " state.");
    if (!/^\d{5}(-\d{4})?$/.test(profile[type + "Zip"])) fail(400, "Enter a valid " + type + " ZIP code.");
  }
  return profile;
}

async function body(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] || "")) fail(415, "Send JSON.");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) fail(413, "Account request is too large.");
    chunks.push(chunk);
  }
  try {
    const input = JSON.parse(Buffer.concat(chunks).toString());
    if (input && typeof input === "object" && !Array.isArray(input)) return input;
  } catch {}
  fail(400, "Invalid account request.");
}

function makeOrder(input, now) {
  if (input.termsAccepted !== true || input.termsVersion !== "2026-12-18") {
    fail(400, "Review and accept the current checkout terms. Reload if the page is out of date.");
  }
  const delivery = validateProfile(input.profile);
  if (delivery.payment === "card" && input.testPayment === "test_decline") fail(422, "Test payment declined.");
  if (delivery.payment === "card" ? !["test_visa", "test_mastercard"].includes(input.testPayment) : input.testPayment !== "terms") {
    fail(400, "Select an available demo payment method.");
  }
  if (!/^[a-f0-9-]{36}$/.test(String(input.requestId))) fail(400, "Missing checkout reference.");
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > 100) fail(400, "Check the items in your cart.");
  const items = input.items.map(item => {
    if (!Number.isInteger(item?.qty) || item.qty < 1 || item.qty > 100000) fail(400, "Check item quantities.");
    return { sku: text(item.sku, "SKU", 80), qty: item.qty };
  });
  if (!Number.isSafeInteger(input.totalCents) || input.totalCents < 0) fail(400, "Check your total.");
  return {
    id: "BS-" + random().slice(0, 12).toUpperCase(), requestId: input.requestId,
    submittedAt: new Date(now).toISOString(), status: "pending", items,
    fullName: text(input.fullName, "full name"), delivery,
    termsVersion: input.termsVersion, termsAcceptedAt: new Date(now).toISOString(),
    testPayment: input.testPayment,
    shipping: text(input.shipping, "shipping service"), totalCents: input.totalCents
  };
}

function createBuySupplyAccounts({ store, secure = true, now = Date.now, emailAccess = null }) {
  const attempts = new Map();
  // Signup proofs only. The local demo inbox can never grant a saved login.
  const signups = new Map();
  let active = 0;
  function throttle(key, limit) {
    const time = now();
    if (attempts.size > 2000) {
      for (const [id, entry] of attempts) if (entry.until <= time) attempts.delete(id);
      if (attempts.size > 2000) fail(429, "Please try again later.");
    }
    const entry = attempts.get(key);
    if (!entry || entry.until <= time) attempts.set(key, { count: 1, until: time + 10 * 60000 });
    else if (++entry.count > limit) fail(429, "Too many attempts. Please try again in 10 minutes.");
  }

  return async function accountHttp(req, res, url) {
    const route = req.method + " " + url.pathname.slice(BASE.length);
    const send = (status, data) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin"
      });
      res.end(JSON.stringify({ ...data, emailTesting: Boolean(emailAccess) }));
    };
    const cookie = value => res.setHeader("Set-Cookie", COOKIE + "=" + value + "; Path=" + BASE +
      "; HttpOnly; SameSite=Strict; Max-Age=" + (value ? TTL : 0) + (secure ? "; Secure" : ""));
    const respond = record => {
      if (!record) return send(200, { account: null });
      const { id, email, fullName, status, profile, revision } = record;
      const orders = record.orders.map(({ id, requestId, submittedAt, status, totalCents }) => ({ id, requestId, submittedAt, status, totalCents }));
      return send(200, { account: { id, email, fullName, status, profile, revision, orders } });
    };
    const signIn = async (key, account) => {
      const token = random();
      account.sessions = account.sessions.filter(session => session.until > now()).slice(-4);
      account.sessions.push({ hash: hash(token), until: now() + TTL * 1000 });
      await store.write(key, account);
      cookie(key + "." + token);
      return respond(account);
    };
    try {
      const origin = req.headers.origin;
      if ((origin && origin !== (secure ? "https://" : "http://") + req.headers.host) ||
          (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) {
        fail(403, "Open BuySupply to manage your account.");
      }
      const access = ["POST /signin", "POST /register", "POST /signup-pin", "POST /verify-signup-pin"].includes(route);
      const emailAction = emailAccess && ["POST /email", "POST /email-pin", "POST /inspect-link", "POST /email-link", "POST /reset"].includes(route);
      if (!access && !emailAction && !["GET ", "POST /logout", "PUT /profile", "POST /orders"].includes(route)) fail(404, "Unknown account action.");
      const match = (req.headers.cookie || "").match(/(?:^|;\s*)bs_v3_session=([a-f0-9]{64})\.([a-f0-9]{64})(?:;|$)/);
      const input = req.method === "GET" ? {} : await body(req);
      const ip = (req.headers["x-forwarded-for"] || "").split(",").pop().trim() || req.socket.remoteAddress;
      if (emailAction) {
        if (route === "POST /email") {
          if (!["pin", "link", "reset"].includes(input.purpose)) fail(400, "Select an email action.");
          throttle("issue:" + ip, 40);
          throttle("email:" + hash(text(input.email, "email", 254).toLowerCase()), 5);
          return send(200, await emailAccess.issue(input.purpose, input.email, input.accountPage === true));
        }
        throttle("check:" + ip, 100);
        if (route === "POST /inspect-link") return send(200, await emailAccess.inspect(input));
        if (route === "POST /reset") {
          if (typeof input.password !== "string" || !input.password.trim() || input.password.length < 8 || input.password.length > 256) fail(400, "Use 8 to 256 characters.");
          if (active >= 4) fail(429, "Try again shortly.");
          active++;
          try {
            const { key, account } = await emailAccess.consume("reset", input);
            account.salt = random();
            account.digest = (await passwordHash(input.password, account.salt)).toString("hex");
            account.sessions = [];
            await store.write(key, account);
            if (match?.[1] === key) cookie("");
            return send(200, { changed: true });
          } finally { active--; }
        }
        const { key, account } = await emailAccess.consume(route === "POST /email-pin" ? "pin" : "link", input);
        return await signIn(key, account);
      }
      if (access) {
        const register = route === "POST /register";
        const email = text(input.email, "email", 254).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, "Enter a valid email address.");
        const key = hash(email);
        if (route === "POST /signup-pin") {
          throttle("issue:" + ip, 40);
          throttle("email:" + key, 5);
          for (const [id, item] of signups) if (item.until <= now()) signups.delete(id);
          if (signups.size >= 2000 && !signups.has(key)) fail(429, "Please try again later.");
          if (emailAccess) return send(200, await emailAccess.issue("register", email, input.accountPage === true));
          const demoPin = String(randomInt(100000, 1000000));
          const challenge = random();
          signups.set(key, { challenge, code: hash(challenge + demoPin), remaining: 5, until: now() + 600000 });
          return send(200, { challenge, demoPin });
        }
        if (route === "POST /verify-signup-pin") {
          throttle("check:" + ip, 100);
          if (emailAccess) {
            const { grant, account } = await emailAccess.consume("register", input);
            // A returning buyer verified an account-bound PIN. Never grant registration for it.
            if (account) return await signIn(key, account);
            const signupToken = random();
            signups.set(key, { grant, proof: hash(signupToken), until: now() + 900000 });
            return send(200, { signupToken });
          }
          const item = signups.get(key);
          if (!item?.challenge || item.challenge !== input.challenge || item.until <= now()) {
            fail(400, "This PIN is no longer valid. Request a new PIN.");
          }
          if (typeof input.pin !== "string" || !/^\d{6}$/.test(input.pin) || hash(item.challenge + input.pin) !== item.code) {
            if (--item.remaining === 0) {
              signups.delete(key);
              fail(400, "Too many incorrect attempts. Request a new PIN.");
            }
            fail(400, "That PIN doesn't match. Check the latest demo email.");
          }
          const signupToken = random();
          signups.set(key, { proof: hash(signupToken), until: now() + 900000 });
          return send(200, { signupToken });
        }
        const password = input.password;
        if (typeof password !== "string" || !password.trim() || password.length > 256) fail(400, "Enter your password.");
        if (register && password.length < 8) fail(400, "Use at least 8 characters for a saved account.");
        const fullName = register ? text(input.fullName, "full name") : "";
        throttle(route + ":ip:" + ip, 60);
        throttle(route + ":" + key, 12);
        if (active >= 4) fail(429, "Please try again in a moment.");
        if (register) {
          const item = signups.get(key);
          if (!item?.proof || item.until <= now() || typeof input.signupToken !== "string" || hash(input.signupToken) !== item.proof) {
            fail(400, "Start again with your email address and a new PIN.");
          }
          signups.delete(key);
          if (emailAccess && (!item.grant || !await emailAccess.approved(email, item.grant))) fail(400, "Request a new verification PIN.");
        }
        active++;
        try {
          const existing = await store.read(key);
          const salt = existing?.salt || random();
          const digest = await passwordHash(password, salt);
          if (register && existing) fail(409, "This email is already registered. Sign in to continue.");
          if (!register && (!existing || !timingSafeEqual(digest, Buffer.from(existing.digest, "hex")))) {
            fail(401, "Check your email and password or create an account.");
          }
          const account = existing || {
            id: random(), email, fullName, salt, digest: digest.toString("hex"),
            status: "pending", profile: null, revision: 0, sessions: [], orders: []
          };
          return await signIn(key, account);
        } finally { active--; }
      }
      const record = match && await store.read(match[1]);
      const session = record?.sessions.find(item => item.hash === hash(match[2]) && item.until > now());
      if (route === "POST /logout") {
        if (session) {
          record.sessions = record.sessions.filter(item => item !== session);
          await store.write(match[1], record);
        }
        cookie("");
        return respond(null);
      }
      if (!session) {
        if (route === "GET ") return respond(null);
        fail(401, "Your session has expired. Sign in again.");
      }
      if (route === "POST /orders" && input.id === record.id && record.orders.some(order => order.requestId === input.requestId)) {
        return respond(record);
      }
      if (route !== "GET " && (input.id !== record.id || input.revision !== record.revision)) {
        fail(409, "Your account changed. Reload before continuing.");
      }
      if (route === "POST /orders") {
        if (record.orders.length >= 25) fail(409, "This account has reached the demo order limit.");
        record.orders.unshift(makeOrder(input, now()));
        record.revision++;
        await store.write(match[1], record);
      }
      if (route === "PUT /profile") {
        record.profile = validateProfile(input.profile);
        record.fullName = text(input.fullName, "full name");
        record.revision++;
        await store.write(match[1], record);
      }
      return respond(record);
    } catch (error) {
      if (error.publicStatus) return send(error.publicStatus, { error: error.message });
      if (error.code === "CONFLICT") return send(409, { error: "Account changed. Reload and try again." });
      send(503, { error: "Saved accounts are temporarily unavailable. Try again shortly." });
    }
  };
}

// Mounted only behind the existing DataPlus staff authentication check.
function createBuySupplyReview(store, emailAccess = null) {
  return async function review(req, res, staff) {
    const send = (status, data) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "private, no-store" });
      res.end(JSON.stringify(data));
    };
    try {
      if (!staff?.isMasterAdmin || staff.passwordChangeRequired || (staff.mustChangePassword && Date.parse(staff.passwordChangeDueAt) <= Date.now())) {
        fail(403, "Administrator access required.");
      }
      if (req.method === "GET") return send(200, { accounts: await store.pending(), emailTesting: emailAccess ? await emailAccess.admin() : null });
      if (req.method !== "POST") fail(405, "Unsupported action.");
      if (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin") fail(403, "Use the DataPlus review page.");
      if (req.headers.origin && !["https://", "http://"].some(protocol => req.headers.origin === protocol + req.headers.host)) fail(403, "Invalid origin.");
      const { id, revision, action, orderId, email } = await body(req);
      if (emailAccess && ["addEmail", "removeEmail"].includes(action)) {
        return send(200, { emailTesting: await emailAccess.edit(action, email, staff) });
      }
      if (!/^[a-f0-9]{64}$/.test(id)) fail(400, "Choose an account.");
      const key = await store.keyForId(id);
      const record = key && await store.read(key);
      if (!record || record.id !== id || revision !== record.revision) fail(409, "Refresh and review the latest details first.");
      let target;
      if (action === "approveAccount") {
        target = record;
      } else if (action === "approveOrder") {
        if (record.status !== "approved") fail(409, "Approve the account first.");
        target = record.orders.find(order => order.id === orderId);
      }
      if (target?.status !== "pending") fail(409, "This request is no longer pending.");
      target.status = "approved";
      target.approvedAt = new Date().toISOString();
      target.approvedBy = staff.id;
      record.revision++;
      await store.write(key, record);
      send(200, { approved: true });
    } catch (error) {
      if (error.code === "CONFLICT") return send(409, { error: "Refresh and review this request again." });
      send(error.publicStatus || 503, { error: error.publicStatus ? error.message : "Review unavailable. Refresh and retry." });
    }
  };
}

module.exports = { createBuySupplyAccounts, createBuySupplyReview };
