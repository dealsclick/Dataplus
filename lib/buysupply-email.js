"use strict";

const { createHash, randomBytes, randomInt, randomUUID } = require("node:crypto");
const hash = value => createHash("sha256").update(value).digest("hex");
const random = () => randomBytes(32).toString("hex");
const base = "https://dataplusapp.duckdns.org/BS/checkout.html";
// Temporary sender for the allowlisted mockup. Operational email keeps its shared From address.
const testSender = "noreply@notify.dealsclick.com";
const subjects = {
  register: "Verify your BuySupply email",
  pin: "Your BuySupply sign-in PIN",
  link: "Sign in to BuySupply",
  reset: "Reset your BuySupply password"
};
function fail(publicStatus, message) {
  throw Object.assign(new Error(message), { publicStatus });
}
function mailbox(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || email.includes("..") || !/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)) {
    fail(400, "Enter one valid email address.");
  }
  return email;
}
function configured(settings) {
  return settings?.smtpEnabled === true && settings.smtpProvider === "resend" &&
    settings.smtpHost === "smtp.resend.com" && settings.smtpUsername === "resend" &&
    /^re_[a-zA-Z0-9_-]+$/.test(settings.smtpPassword || "");
}

// Only a server-selected, exact test mailbox can reach Resend. Credentials,
// addresses, and message content never appear in the public API or logs.
function createBuySupplyEmail({ getPool, settings, store, deliver = fetch, now = Date.now }) {
  let ready;
  async function db() {
    const pool = getPool();
    if (!pool) throw new Error("PostgreSQL required");
    ready ||= pool.query(`
      CREATE TABLE IF NOT EXISTS bs_demo_email_testers (
        email text PRIMARY KEY, grant_id uuid UNIQUE NOT NULL, added_at timestamptz DEFAULT now(),
        added_by text NOT NULL, last_result text, last_request timestamptz
      );
      CREATE TABLE IF NOT EXISTS bs_demo_email_challenges (
        handle text PRIMARY KEY, grant_id uuid NOT NULL REFERENCES bs_demo_email_testers(grant_id) ON DELETE CASCADE,
        purpose text NOT NULL, digest text NOT NULL, remaining integer NOT NULL,
        expires_at timestamptz NOT NULL, binding text NOT NULL, UNIQUE(grant_id,purpose)
      )
    `).catch(error => { ready = null; throw error; });
    await ready;
    return pool;
  }
  async function approved(email, grantId) {
    const pool = await db();
    const { rows } = await pool.query("SELECT grant_id FROM bs_demo_email_testers WHERE email=$1 AND ($2::uuid IS NULL OR grant_id=$2)", [email, grantId]);
    return rows[0]?.grant_id;
  }
  async function admin() {
    const pool = await db();
    const { rows } = await pool.query('SELECT email, last_result AS result, last_request AS "lastRequest" FROM bs_demo_email_testers ORDER BY email');
    return { configured: configured(await settings()), sender: testSender, addresses: rows };
  }
  async function edit(action, value, staff) {
    const email = mailbox(value);
    const pool = await db();
    if (action === "addEmail") {
      await pool.query("INSERT INTO bs_demo_email_testers(email,grant_id,added_by) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING", [email, randomUUID(), String(staff.id)]);
    } else if (action === "removeEmail") {
      await pool.query("DELETE FROM bs_demo_email_testers WHERE email=$1", [email]);
    } else fail(400, "Unknown email action.");
    return admin();
  }

  async function notify(grantId, id, purpose, email, secret, accountPage, stamp) {
    const pool = await db();
    let status = "Delivery failed";
    try {
      const config = await settings();
      if (!configured(config)) {
        status = "Check Resend settings";
        return;
      }
      const isPin = purpose === "pin" || purpose === "register";
      const minutes = purpose === "reset" ? 30 : 10;
      const url = base + "?mode=" + purpose + (accountPage ? "&account=1" : "") + "#bs-" + purpose + "=" + secret;
      const subject = subjects[purpose];
      const instruction = isPin ? "Enter this PIN in the browser where you requested it." :
        "Open the link and confirm your request on BuySupply.";
      const footer = "This works once and expires in " + minutes + " minutes. If you did not request this, ignore this email. Never share this " + (isPin ? "PIN." : "link.");
      const action = isPin ? '<p style="letter-spacing:6px;font-size:32px;font-weight:bold">' + secret + '</p>'
        : '<p style="margin:30px 0"><a style="background:#00b778;color:#082619;padding:13px 20px;border-radius:6px;text-decoration:none;font-weight:bold" href="' + url.replaceAll("&", "&amp;") + '">' + subject + '</a></p>';
      const html = '<div style="font:16px/1.5 Arial,sans-serif;max-width:530px;margin:auto;color:#173042"><p style="font-size:20px;font-weight:bold;color:#005876">BuySupply</p><h2>' + subject + '</h2><p>' + instruction + '</p>' + action + '<p style="color:#485c68;font-size:14px">' + footer + '</p><p>BuySupply demo</p></div>';
      if (!await approved(email, grantId)) return;
      const response = await deliver("https://api.resend.com/emails", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.smtpPassword },
        body: JSON.stringify({ from: "BuySupply <" + testSender + ">", to: [email], subject, html,
          text: [subject, instruction, isPin ? secret : url, footer, "BuySupply demo"].join("\n\n") })
      });
      if (response.ok && (await response.json()).id) status = "Accepted by Resend";
      else if (response.status === 401 || response.status === 403) status = "Check Resend key and domain";
    } catch { /* Do not log the message, address or authorization header. */ }
    finally {
      if (status !== "Accepted by Resend") await pool.query("DELETE FROM bs_demo_email_challenges WHERE handle=$1", [id]);
      await pool.query("UPDATE bs_demo_email_testers SET last_result=$2 WHERE grant_id=$1 AND last_request=$3", [grantId, status, stamp]);
    }
  }

  async function issue(purpose, value, accountPage) {
    if (!Object.hasOwn(subjects, purpose)) fail(400, "Choose a valid email action.");
    const email = mailbox(value);
    const handle = random();
    const result = { challenge: handle };
    const pool = await db();
    const grant = await approved(email);
    if (!grant) return result;
    const record = await store.read(hash(email));
    // Account existence is never disclosed in the request response.
    if (purpose !== "register" && !record) return result;
    // Keep the signup challenge separate, but tell a returning buyer it is a sign-in PIN.
    const messageType = purpose === "register" && record ? "pin" : purpose;
    const isPin = purpose === "register" || purpose === "pin";
    const secret = isPin ? String(randomInt(100000, 1000000)) : random();
    const id = hash(isPin ? handle : secret);
    const until = new Date(now() + (purpose === "reset" ? 30 : 10) * 60000);
    const stamp = new Date(now());
    const sent = await pool.query(`WITH recipient AS (
      UPDATE bs_demo_email_testers SET last_request=$2,last_result='Sending' WHERE grant_id=$1
      RETURNING grant_id
    ) INSERT INTO bs_demo_email_challenges(handle,grant_id,purpose,digest,remaining,expires_at,binding)
      SELECT $3,grant_id,$4,$5,5,$6,$7 FROM recipient
      ON CONFLICT(grant_id,purpose) DO UPDATE SET handle=$3,digest=$5,remaining=5,expires_at=$6,binding=$7`,
      [grant, stamp, id, purpose, hash(isPin ? handle + secret : secret), until, record ? hash(record.id + record.salt) : "signup"]);
    if (sent.rowCount) void notify(grant, id, messageType, email, secret, accountPage, stamp).catch(() => {});
    return result;
  }

  async function inspect({ token, purpose }) {
    if (!["link", "reset"].includes(purpose) || typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) fail(400, "Invalid link.");
    const pool = await db();
    const { rows: [item] } = await pool.query(`SELECT email FROM bs_demo_email_challenges
      JOIN bs_demo_email_testers USING(grant_id) WHERE handle=$1 AND purpose=$2 AND expires_at>$3 AND remaining>0`,
      [hash(token), purpose, new Date(now())]);
    if (!item) fail(400, "This link is invalid or expired. Request a new link.");
    return item;
  }
  async function consume(purpose, input) {
    const isPin = purpose === "register" || purpose === "pin";
    const token = isPin ? input.challenge : input.token;
    const invalid = () => fail(400, isPin ? "Incorrect or expired PIN. Use the latest PIN or request a new one." : "This link is invalid or expired. Request a new link.");
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token) ||
        (isPin && (typeof input.pin !== "string" || !/^\d{6}$/.test(input.pin)))) invalid();
    const pool = await db();
    const { rows: [item] } = await pool.query(`UPDATE bs_demo_email_challenges c
      SET remaining=CASE WHEN c.digest=$3 THEN 0 ELSE c.remaining-1 END
      FROM bs_demo_email_testers t WHERE t.grant_id=c.grant_id AND c.handle=$1 AND c.purpose=$2
      AND c.expires_at>$4 AND c.remaining>0 AND ($5::text IS NULL OR t.email=$5)
      RETURNING c.digest=$3 AS ok,t.email,t.grant_id,c.binding`,
      [hash(token), purpose, hash(isPin ? token + input.pin : token), new Date(now()), isPin ? mailbox(input.email) : null]);
    if (!item?.ok) invalid();
    const key = hash(item.email);
    if (purpose === "register" && item.binding === "signup") return { key, grant: item.grant_id };
    const account = await store.read(key);
    if (!account || item.binding !== hash(account.id + account.salt)) invalid();
    return { key, account };
  }
  return { admin, edit, approved, issue, inspect, consume };
}
module.exports = { createBuySupplyEmail };
