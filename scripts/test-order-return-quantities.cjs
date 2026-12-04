const test = require("node:test");
const assert = require("node:assert/strict");
const { orderWithReturnQuantities, prepareOrderReturnRequest, returnQuantityForLine } = require("../lib/order-return-quantities");

const order = {
  id: "order-1",
  status: "fulfilled",
  items: [{ sku: "SKU-1", title: "Item", qty: 0, price: 24.5 }],
  fulfillmentLines: [{ lineIndex: 0, sku: "SKU-1", qtyFulfilled: 2 }],
  shipments: [{ status: "fulfilled", lines: [{ lineIndex: 0, sku: "SKU-1", qtyFulfilled: 2 }] }]
};

test("returnable quantity follows shipped evidence when the current line quantity is zero", () => {
  assert.deepEqual(returnQuantityForLine(order, [], 0), { shippedQty: 2, returnedQty: 0, returnableQty: 2 });
  assert.equal(orderWithReturnQuantities(order, []).items[0].returnableQty, 2);
});

test("active prior RMAs reduce the remaining returnable quantity", () => {
  const returns = [{ status: "requested", items: [{ lineIndex: 0, sku: "SKU-1", qty: 1 }] }];
  assert.deepEqual(returnQuantityForLine(order, returns, 0), { shippedQty: 2, returnedQty: 1, returnableQty: 1 });
  const request = prepareOrderReturnRequest(order, [{ lineIndex: 0, sku: "SKU-1", qty: 1 }], returns);
  assert.equal(request.error, undefined);
  assert.equal(request.amount, 24.5);
  assert.equal(request.items[0].shippedQty, 2);
});

test("canceled RMAs do not consume shipped quantity", () => {
  const returns = [{ status: "canceled", items: [{ lineIndex: 0, sku: "SKU-1", qty: 2 }] }];
  assert.equal(returnQuantityForLine(order, returns, 0).returnableQty, 2);
});

test("the server rejects quantities above shipped minus already returned", () => {
  const returns = [{ status: "received", items: [{ lineIndex: 0, sku: "SKU-1", qty: 1 }] }];
  const request = prepareOrderReturnRequest(order, [{ lineIndex: 0, sku: "SKU-1", qty: 2 }], returns);
  assert.match(request.error, /Only 1 shipped unit remains returnable/);
  assert.deepEqual(request.items, undefined);
});

test("completed orders fall back to ordered quantity when shipment lines are unavailable", () => {
  const completed = { status: "shipped", items: [{ sku: "SKU-2", qty: 3, price: 10 }], shipments: [{ status: "shipped", lines: [] }] };
  assert.equal(returnQuantityForLine(completed, [], 0).shippedQty, 3);
});

test("ordered quantity alone does not make an unshipped item returnable", () => {
  const pending = { status: "processing", items: [{ sku: "SKU-3", qty: 4, price: 10 }] };
  assert.deepEqual(returnQuantityForLine(pending, [], 0), { shippedQty: 0, returnedQty: 0, returnableQty: 0 });
});
