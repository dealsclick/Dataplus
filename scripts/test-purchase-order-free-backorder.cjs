const assert = require("node:assert/strict");

const {
  normalizeManualPurchaseOrderItems,
  updatePurchaseOrderLineCost,
  validatePurchaseOrderBackorders,
  applyPurchaseOrderReceiptBackorders,
  applyPurchaseOrderReceivingBalanceReview,
  applyPurchaseOrderShortBalanceToLinkedOrders,
  openPurchaseOrderExpectationsFromState,
  reserveSupplierFreeItemLots,
  releaseSupplierFreeItemLotAssignments,
  consumeSupplierFreeItemLotAssignments
} = require("../server.js");

const [normalizedFreeLine] = normalizeManualPurchaseOrderItems([{
  sku: "FREE-1",
  title: "Supplier bonus item",
  qty: 4,
  estimatedUnitCost: 19.99,
  isFreeItem: true
}]);
assert.equal(normalizedFreeLine.estimatedUnitCost, 0);
assert.equal(normalizedFreeLine.unitCost, 0);
assert.equal(normalizedFreeLine.isFreeItem, true);
assert.equal(normalizedFreeLine.costSource, "supplier_free_item");
assert.equal(normalizedFreeLine.costStatus, "confirmed");

const po = {
  id: "po-free",
  poNumber: "PO-FREE",
  status: "in_transit",
  items: [{ id: "line-free", routeId: "purchase-route", orderId: "order-free", sku: "FREE-1", title: "Supplier bonus item", qty: 4, receivedQty: 0, estimatedUnitCost: 19.99 }]
};
const order = {
  id: "order-free",
  orderNumber: "1001",
  items: [{ sku: "FREE-1", title: "Supplier bonus item", qty: 4, unitCost: 19.99 }],
  fulfillmentRoutes: [{ id: "purchase-route", lineIndex: 0, type: "purchase", sku: "FREE-1", qty: 4, purchaseOrderId: "po-free" }]
};
const freeResult = updatePurchaseOrderLineCost(po, [order], null, {
  routeId: "purchase-route",
  unitCost: 19.99,
  isFreeItem: true,
  freeItemReason: "Free after supplier minimum",
  user: "Buyer"
});
assert.equal(freeResult.line.unitCost, 0);
assert.equal(freeResult.line.isFreeItem, true);
assert.equal(order.items[0].unitCost, 0);
assert.equal(order.items[0].costSource, "supplier_free_item");
assert.equal(order.fulfillmentRoutes[0].isFreeItem, true);

const receivingPo = {
  id: "po-backorder",
  poNumber: "PO-BACKORDER",
  items: [
    { id: "line-a", routeId: "route-a", sku: "SKU-A", title: "Item A", qty: 10, receivedQty: 4 },
    { id: "line-b", routeId: "route-b", sku: "SKU-B", title: "Item B", qty: 5, receivedQty: 0 }
  ]
};
assert.equal(validatePurchaseOrderBackorders(receivingPo, [{ purchaseOrderLineId: "line-a", qtyReceived: 2 }], [{ purchaseOrderLineId: "line-a", qtyBackordered: 4 }]), "");
assert.match(validatePurchaseOrderBackorders(receivingPo, [{ purchaseOrderLineId: "line-a", qtyReceived: 2 }], [{ purchaseOrderLineId: "line-a", qtyBackordered: 5 }]), /only 4 remain/);

receivingPo.items[0].receivedQty += 2;
const receipt = { id: "receipt-1", receiptNumber: "RCV-0001" };
const backorder = applyPurchaseOrderReceiptBackorders(receivingPo, [
  { purchaseOrderLineId: "line-a", qtyBackordered: 4 },
  { purchaseOrderLineId: "line-b", qtyBackordered: 5 }
], receipt, { user: "Receiver", note: "Supplier will ship next week" });
assert.equal(backorder.totalUnits, 9);
assert.equal(receivingPo.hasBackorderedItems, true);
assert.equal(receivingPo.items[0].supplierDisposition, "backordered");
assert.equal(receipt.backorder.totalUnits, 9);

receivingPo.items[0].receivedQty = 9;
const reduced = applyPurchaseOrderReceiptBackorders(receivingPo, [], receipt, { user: "Receiver" });
assert.equal(receivingPo.items[0].backorderedQty, 1);
assert.equal(reduced.totalUnits, 6);

const futureAuditExpectations = openPurchaseOrderExpectationsFromState([receivingPo], ["SKU-A", "SKU-B"]);
assert.deepEqual(futureAuditExpectations.map((line) => [line.sku, line.remainingQty]), [["SKU-A", 1], ["SKU-B", 5]], "Backordered quantities must remain available to a later receiving audit.");
const partialWithoutBackorder = { id: "po-partial", poNumber: "PO-PARTIAL", status: "partially_received", items: [{ id: "line-c", sku: "SKU-C", qty: 10, receivedQty: 6, backorderedQty: 0 }] };
assert.equal(openPurchaseOrderExpectationsFromState([partialWithoutBackorder], ["SKU-C"])[0].remainingQty, 4, "A partial PO remains eligible for another audit without requiring a supplier-backorder flag.");
receivingPo.items[0].receivedQty = 10;
receivingPo.items[1].receivedQty = 5;
assert.equal(openPurchaseOrderExpectationsFromState([receivingPo], ["SKU-A", "SKU-B"]).length, 0, "The PO stops offering a line only after a later receipt finishes it.");

const buyerReviewPo = {
  id: "po-review",
  poNumber: "PO-REVIEW",
  status: "partially_received",
  workflowStage: "receiving",
  items: [
    { id: "line-review-a", routeId: "route-review-a", orderId: "order-review", sku: "SKU-REVIEW-A", title: "Review A", qty: 10, receivedQty: 7 },
    { id: "line-review-b", routeId: "route-review-b", orderId: "order-review", sku: "SKU-REVIEW-B", title: "Review B", qty: 4, receivedQty: 0 }
  ]
};
const awaitingReview = applyPurchaseOrderReceivingBalanceReview(buyerReviewPo, { disposition: "awaiting_supplier", expectedAt: "2026-12-05", user: "Buyer" });
assert.equal(awaitingReview.review.status, "awaiting_supplier");
assert.equal(awaitingReview.review.openUnits, 7);
assert.equal(buyerReviewPo.status, "partially_received");
assert.equal(buyerReviewPo.items[0].backorderedQty, 0);

const confirmedBackorder = applyPurchaseOrderReceivingBalanceReview(buyerReviewPo, { disposition: "supplier_backorder", note: "Supplier confirmed", user: "Buyer" });
assert.equal(confirmedBackorder.review.status, "supplier_backordered");
assert.equal(buyerReviewPo.backorderedUnits, 7);
assert.equal(buyerReviewPo.items[1].supplierDisposition, "backordered");

const linkedBuyerOrder = {
  id: "order-review",
  orderNumber: "2001",
  status: "open",
  fulfillmentRoutes: [
    { id: "route-review-a", type: "purchase", purchaseOrderId: "po-review", sku: "SKU-REVIEW-A", qty: 10, receivedQty: 7, status: "partially_received" },
    { id: "route-review-b", type: "purchase", purchaseOrderId: "po-review", sku: "SKU-REVIEW-B", qty: 4, receivedQty: 0, status: "purchasing" }
  ]
};
const requirements = [
  { routeId: "route-review-a", status: "ordered", qty: 3 },
  { routeId: "route-review-b", status: "ordered", qty: 4 }
];
const shortReview = applyPurchaseOrderReceivingBalanceReview(buyerReviewPo, { disposition: "close_short", note: "Supplier canceled the balance", user: "Buyer" });
assert.equal(shortReview.review.status, "closed_short");
assert.equal(shortReview.shortShipment.totalUnits, 7);
assert.equal(buyerReviewPo.status, "closed");
assert.equal(buyerReviewPo.items[0].receivedQty, 7, "Closing the balance must not rewrite posted receipts.");
assert.equal(buyerReviewPo.items[0].qty, 10, "Closing the balance must not rewrite ordered quantity.");
const touchedOrders = applyPurchaseOrderShortBalanceToLinkedOrders([linkedBuyerOrder], buyerReviewPo, shortReview.shortShipment.lines, requirements);
assert.equal(touchedOrders.length, 1);
assert.equal(linkedBuyerOrder.fulfillmentRoutes[0].status, "buyer_review");
assert.equal(requirements[1].status, "buyer_review");

const product = {
  sku: "FREE-1",
  inventoryCostLots: [{
    id: "lot-free",
    receiptId: "receipt-free",
    receiptNumber: "RCV-FREE",
    warehouseId: "warehouse-1",
    quantityAvailable: 4,
    availableQty: 4,
    isFreeItem: true,
    freeItemReason: "Free after supplier minimum"
  }]
};
const reserved = reserveSupplierFreeItemLots(product, { id: "warehouse-1" }, 3, { preferredReceiptId: "receipt-free" });
assert.equal(reserved.quantity, 3);
assert.equal(reserved.assignments[0].receiptNumber, "RCV-FREE");
assert.equal(product.inventoryCostLots[0].availableQty, 1);
assert.equal(product.inventoryCostLots[0].reservedQty, 3);

const released = releaseSupplierFreeItemLotAssignments(product, reserved.assignments, 1);
assert.equal(released.quantity, 1);
assert.equal(product.inventoryCostLots[0].availableQty, 2);
assert.equal(product.inventoryCostLots[0].reservedQty, 2);
assert.equal(reserved.assignments[0].releasedQty, 1);

const consumed = consumeSupplierFreeItemLotAssignments(product, reserved.assignments, 2);
assert.equal(consumed.quantity, 2);
assert.equal(product.inventoryCostLots[0].availableQty, 2);
assert.equal(product.inventoryCostLots[0].reservedQty, 0);
assert.equal(product.inventoryCostLots[0].consumedQty, 2);
assert.equal(reserved.assignments[0].consumedQty, 2);

console.log("purchase-order free item and backorder tests passed");
