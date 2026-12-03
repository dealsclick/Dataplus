const test = require("node:test");
const assert = require("node:assert/strict");
const { activePurchaseRequirements, purchaseRequirementIsActionable } = require("../lib/purchasing-work");

const requirement = (overrides = {}) => ({ id: "requirement-1", orderId: "order-1", routeId: "route-1", lineIndex: 0, status: "buyer_review", ...overrides });
const order = (overrides = {}) => ({
  id: "order-1",
  status: "processing",
  items: [{ sku: "TEST-1", qty: 2, fulfilledQty: 0, remainingQty: 2 }],
  fulfillmentRoutes: [{ id: "route-1", lineIndex: 0, status: "buyer_review" }],
  ...overrides
});

test("open sourcing demand remains actionable", () => {
  assert.equal(purchaseRequirementIsActionable(requirement(), order()), true);
});

test("shipped orders and fulfilled lines leave sourcing", () => {
  assert.equal(purchaseRequirementIsActionable(requirement(), order({ status: "shipped" })), false);
  assert.equal(purchaseRequirementIsActionable(requirement(), order({ status: "ready", operationalStatus: "returned" })), false);
  assert.equal(purchaseRequirementIsActionable(requirement(), order({ status: "ready", external: { shippingStatus: "delivered" } })), false);
  assert.equal(purchaseRequirementIsActionable(requirement(), order({ items: [{ qty: 2, fulfilledQty: 2, remainingQty: 0, fulfillmentStatus: "fulfilled" }] })), false);
  assert.equal(purchaseRequirementIsActionable(requirement(), order({ fulfillmentRoutes: [{ id: "route-1", lineIndex: 0, status: "closed" }] })), false);
});

test("a reopened shipment correction keeps unresolved demand visible", () => {
  assert.equal(purchaseRequirementIsActionable(requirement(), order({ status: "shipped", shipmentCorrection: { active: true } })), true);
});

test("closed and orphaned requirements are excluded from active counts", () => {
  const result = activePurchaseRequirements([
    requirement(),
    requirement({ id: "closed", status: "converted" }),
    requirement({ id: "missing", orderId: "missing-order" })
  ], [order()]);
  assert.deepEqual(result.active.map((entry) => entry.id), ["requirement-1"]);
  assert.equal(result.suppressedCount, 1);
});
