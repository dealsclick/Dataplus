const test = require("node:test");
const assert = require("node:assert/strict");

const { fulfillmentRateMemoryBudget } = require("../server");

test("web rate requests use the web-service memory budget", () => {
  const budget = fulfillmentRateMemoryBudget({});
  assert.equal(budget.label, "web process");
  assert.equal(budget.mb, 2400);
  assert.ok(1521 * 1024 * 1024 < budget.bytes);
});

test("carrier workers keep their lower disposable-worker budget", () => {
  const budget = fulfillmentRateMemoryBudget({ DATAPLUS_WORKER_LANE: "carrier" });
  assert.equal(budget.label, "carrier worker");
  assert.equal(budget.mb, 700);
  assert.ok(701 * 1024 * 1024 >= budget.bytes);
});

test("web and worker memory budgets can be configured independently", () => {
  assert.equal(fulfillmentRateMemoryBudget({ FULFILLMENT_WEB_SOFT_RSS_MB: "2600" }).mb, 2600);
  assert.equal(fulfillmentRateMemoryBudget({ DATAPLUS_WORKER_LANE: "carrier", FULFILLMENT_WORKER_SOFT_RSS_MB: "620" }).mb, 620);
});
