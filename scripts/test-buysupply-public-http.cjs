"use strict";

const assert = require("node:assert/strict");
const { PassThrough } = require("node:stream");
const {
  canonicalBuySupplyLocation,
  createBuySupplyPublicHttp,
  normalizePublicQuote,
  sameOrigin
} = require("../lib/buysupply-public-http");
const { planBuySupplyShipment } = require("../lib/buysupply-shipping-planner");

function responseCapture() {
  return {
    statusCode: 0,
    headers: {},
    payload: "",
    writeHead(statusCode, headers) {
      this.statusCode = statusCode;
      this.headers = headers;
    },
    end(value = "") {
      this.payload += String(value);
    }
  };
}

async function request(handler, body, headers = {}) {
  const req = new PassThrough();
  req.method = "POST";
  req.headers = {
    host: "dataplusapp.duckdns.org",
    origin: "https://dataplusapp.duckdns.org",
    "content-type": "application/json",
    ...headers
  };
  const res = responseCapture();
  const pending = handler(req, res, new URL("https://dataplusapp.duckdns.org/api/bs/shipping/rates"));
  req.end(JSON.stringify(body));
  await pending;
  return { res, payload: JSON.parse(res.payload) };
}

async function run() {
  assert.equal(canonicalBuySupplyLocation("/BS", ""), "/BS/");
  assert.equal(canonicalBuySupplyLocation("/bs", "?demo=1"), "/BS/?demo=1");
  assert.equal(canonicalBuySupplyLocation("/bs/checkout.html", "?demo=1"), "/BS/checkout.html?demo=1");
  assert.equal(canonicalBuySupplyLocation("/BS/checkout.html", ""), "");
  assert.equal(sameOrigin({ headers: { host: "dataplusapp.duckdns.org", origin: "https://dataplusapp.duckdns.org" } }), true);
  assert.equal(sameOrigin({ headers: { host: "dataplusapp.duckdns.org", origin: "https://example.com" } }), false);

  const normalized = normalizePublicQuote({
    quoteId: "quote-1",
    expiresAt: "2030-01-01T00:00:00.000Z",
    rates: [
      { id: "ground", carrier: "UPS", provider: "ups", service: "Ground", serviceKey: "ups:ground", amountMinor: 1295, currency: "USD", eligibleForCheckout: true },
      { id: "review", carrier: "USPS", service: "Media Mail", amountMinor: 600, eligibleForCheckout: false }
    ]
  });
  assert.equal(normalized.eligibleForCheckout, true);
  assert.deepEqual(normalized.rates, [{
    id: "ground",
    provider: "UPS",
    serviceName: "Ground",
    serviceCode: "ups:ground",
    amountCents: 1295,
    currency: "USD",
    deliveryDate: "",
    transitDays: null,
    guaranteed: false
  }]);

  const ups = { carrier: "UPS", service: "UPS Ground", id: "direct", amountMinor: 12735, eligibleForCheckout: true };
  const other = { ...ups, id: "via", carrier: "ups", service: "UPS® Ground", amountMinor: 11747, deliveryEstimate: "2026-12-20" };
  const unique = normalizePublicQuote({ rates: [
    ups, other,
    { ...ups, id: "ineligible", eligibleForCheckout: false, amountMinor: 100 },
    { ...ups, id: "saver", service: "UPS Ground Saver (Tender to UPS only)", amountMinor: 11254 },
    { ...ups, id: "fedex", carrier: "FedEx", service: "Ground" },
    { ...ups, id: "saturday", service: "UPS Next Day Air® (Saturday)" },
    { ...ups, id: "normal", service: "Next Day Air" },
    { ...ups, id: "tm", service: "UPS Next Day Air™" }
  ] });
  assert.deepEqual(unique.rates.map(rate => rate.id), ["saver", "via", "fedex", "saturday", "normal"]);
  assert.equal(unique.rates[1].serviceName, "UPS Ground");
  const cheapest = normalizePublicQuote({ rates: [other, { ...ups, amountMinor: 9900 }] }).rates;
  assert.equal(cheapest.length, 1);
  assert.equal(cheapest[0].id, "direct");
  assert.equal(cheapest[0].deliveryDate, "");
  const weekend = { ...ups, service: "UPS Next Day Air® (Saturday)", deliveryEstimate: "2026-12-20T07:59:59Z" };
  const saturday = normalizePublicQuote({ rates: [weekend] }).rates[0];
  assert.equal(saturday.serviceName, "UPS Next Day Air (Saturday)");
  assert.equal(saturday.amountCents, 12735);
  assert.equal(saturday.deliveryDate, "");
  const matching = { ...weekend, id: "matching", deliveryEstimate: "2026-12-19" };
  assert.equal(normalizePublicQuote({ rates: [weekend, matching] }).rates[0].deliveryDate, "2026-12-19");
  assert.equal(normalizePublicQuote({ rates: [{ ...weekend, service: "UPS Next Day Air" }] }).rates[0].deliveryDate, weekend.deliveryEstimate);
  const parcelPlan = await planBuySupplyShipment({
    to: { line1: "350 5th Ave", city: "New York", state: "NY", postalCode: "10118", country: "US" },
    items: [{ sku: "BUS103645TRV", qty: 2 }, { sku: "BUSB3224574GEC", qty: 1 }]
  });
  assert.equal(parcelPlan.mode, "parcel");
  assert.equal(parcelPlan.request.packages.length, 2);
  assert.equal(parcelPlan.request.freight, undefined);

  const freightPlan = await planBuySupplyShipment({
    to: { line1: "350 5th Ave", city: "New York", state: "NY", postalCode: "10118", country: "US" },
    items: [{ sku: "BS-FRT-DEMO", qty: 1 }]
  });
  assert.equal(freightPlan.mode, "freight");
  assert.deepEqual(freightPlan.request.providers, ["echosync"]);
  assert.equal(freightPlan.request.freight.class, "70");

  await assert.rejects(
    () => planBuySupplyShipment({
      to: { line1: "350 5th Ave", city: "New York", state: "NY", postalCode: "10118", country: "US" },
      items: [{ sku: "UNKNOWN-SKU", qty: 1 }]
    }),
    (error) => error.statusCode === 422 && /not available/i.test(error.message)
  );

  const calls = [];
  const handler = createBuySupplyPublicHttp({
    env: { BUYSUPPLY_SHIPPING_API_KEY: "server-secret" },
    store: {
      async authenticateKey(value) {
        assert.equal(value, "server-secret");
        return { id: "key-1", scopes: ["rates:read"], customer: { id: "customer-1" } };
      },
      async limit(name, amount) {
        calls.push({ name, amount });
      }
    },
    service: {
      async calculate(customer, input, actor) {
        assert.equal(customer.id, "customer-1");
        assert.equal(actor, "buysupply-checkout");
        assert.equal(input.to.postalCode, "10303");
        assert.equal(input.packages.length, 2);
        assert.equal(input.items, undefined);
        return {
          quoteId: "quote-2",
          expiresAt: "2030-01-01T00:00:00.000Z",
          estimateOnly: false,
          rates: [{ id: "priority", carrier: "USPS", service: "Priority Mail", serviceKey: "usps:priority", amountMinor: 1040, eligibleForCheckout: true }]
        };
      }
    }
  });
  const { res, payload } = await request(handler, {
    to: { line1: "388 South Ave", city: "Staten Island", state: "NY", postalCode: "10303", country: "US" },
    items: [{ sku: "BUS103645TRV", qty: 2 }, { sku: "BUSB3224574GEC", qty: 1 }]
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Cache-Control"], "private, no-store");
  assert.equal(payload.rates[0].amountCents, 1040);
  assert.equal(payload.packages, undefined);
  assert.equal(payload.freight, undefined);
  assert.deepEqual(calls, [{ name: "buysupply-checkout:customer-1", amount: 60 }]);

  const missingKey = createBuySupplyPublicHttp({
    env: {},
    store: { authenticateKey: async () => null, limit: async () => {} },
    service: { calculate: async () => ({ rates: [] }) }
  });
  await assert.rejects(
    () => request(missingKey, {}),
    (error) => error.statusCode === 503 && /not configured/i.test(error.message)
  );

  console.log("BuySupply public hosting tests passed.");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
