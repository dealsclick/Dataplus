"use strict";

const { planBuySupplyShipment } = require("./buysupply-shipping-planner");

const { failure } = require("./shipping-services-store");

const PUBLIC_RATES_PATH = "/api/bs/shipping/rates";

function canonicalBuySupplyLocation(pathname, search = "") {
  const value = String(pathname || "");
  if (/^\/bs$/i.test(value)) return `/BS/${search}`;
  if (/^\/bs\//i.test(value) && !value.startsWith("/BS/")) return `/BS/${value.slice(4)}${search}`;
  return "";
}

function readJsonBody(req, maximum = 200_000) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json(?:;|$)/i.test(String(req.headers["content-type"] || ""))) {
      req.resume();
      reject(failure("Send Content-Type: application/json.", 415));
      return;
    }
    const chunks = [];
    let length = 0;
    let settled = false;
    req.on("data", (chunk) => {
      if (settled) return;
      length += chunk.length;
      if (length > maximum) {
        settled = true;
        reject(failure("Shipping request exceeds the allowed size.", 413));
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid body");
        resolve(value);
      } catch {
        reject(failure("Send a JSON object.", 400));
      }
    });
    req.on("error", () => {
      if (!settled) reject(failure("Shipping request could not be read.", 400));
      settled = true;
    });
    req.on("aborted", () => {
      if (!settled) reject(failure("Shipping request was interrupted.", 400));
      settled = true;
    });
  });
}

function publicRate(rate = {}) {
  return {
    id: String(rate.id || ""),
    provider: String(rate.carrier || rate.provider || "Carrier"),
    serviceName: String(rate.service || "Shipping"),
    serviceCode: String(rate.serviceKey || ""),
    amountCents: Number(rate.amountMinor || 0),
    currency: String(rate.currency || "USD"),
    deliveryDate: String(rate.deliveryEstimate || ""),
    transitDays: null,
    guaranteed: false
  };
}

function normalizePublicQuote(quote = {}) {
  const rates = (Array.isArray(quote.rates) ? quote.rates : [])
    .filter((rate) => rate?.eligibleForCheckout === true)
    .map(publicRate)
    .filter((rate) => rate.id && Number.isSafeInteger(rate.amountCents) && rate.amountCents >= 0);
  return {
    calculationOnly: true,
    quoteId: String(quote.quoteId || ""),
    expiresAt: String(quote.expiresAt || ""),
    estimateOnly: Boolean(quote.estimateOnly),
    eligibleForCheckout: !quote.estimateOnly && rates.length > 0,
    rates
  };
}

function sameOrigin(req) {
  if (["cross-site", "none"].includes(String(req.headers["sec-fetch-site"] || "").toLowerCase())) return false;
  const origin = String(req.headers.origin || "").trim();
  if (!origin) return true;
  try {
    return new URL(origin).host === String(req.headers.host || "");
  } catch {
    return false;
  }
}

function createBuySupplyPublicHttp({ store, service, readBody = readJsonBody, planner = planBuySupplyShipment, env = process.env }) {
  if (!store || !service || typeof readBody !== "function" || typeof planner !== "function") throw new Error("BuySupply public shipping dependencies are required.");
  return async function handleBuySupplyPublic(req, res, url) {
    if (url.pathname !== PUBLIC_RATES_PATH) return false;
    if (req.method !== "POST") throw failure("Method not allowed.", 405);
    if (!sameOrigin(req)) throw failure("Cross-origin shipping requests are not allowed.", 403);
    const apiKey = String(env.BUYSUPPLY_SHIPPING_API_KEY || "").trim();
    if (!apiKey) throw failure("Shipping integration is not configured.", 503);
    const key = await store.authenticateKey(apiKey);
    if (!key || !key.scopes.includes("rates:read")) throw failure("Shipping integration is not available.", 503);
    await store.limit(`buysupply-checkout:${key.customer.id}`, 60);
    const input = await readBody(req);
    const plannedShipment = await planner(input);
    const result = normalizePublicQuote(await service.calculate(key.customer, plannedShipment.request, "buysupply-checkout"));
    if (!result.rates.length) throw failure("No checkout-eligible shipping rates were returned for this shipment.", 422);
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    });
    res.end(JSON.stringify(result));
    return true;
  };
}

module.exports = { PUBLIC_RATES_PATH, canonicalBuySupplyLocation, createBuySupplyPublicHttp, normalizePublicQuote, publicRate, readJsonBody, sameOrigin };
