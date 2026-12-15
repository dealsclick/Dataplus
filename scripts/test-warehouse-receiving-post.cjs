const assert = require("node:assert/strict");
const { warehouseReceivingPlan } = require("../lib/warehouse-receiving-post");

const poId = "verified-receiving-po";
const productId = "verified-receiving-product";
const sku = "VERIFIED-RECEIVING";
const warehouseId = "verified-receiving-warehouse";
const expected = [{ id: "case-line", lineIndex: 0, sku, expectedQty: 3, inventoryMultiplier: 6 }];
const line = { id: "scan", sku, productId, receivingPurchaseOrderLineId: "case-line", countedQty: 12 };
const audit = {
  id: "verified-receiving-audit", auditNumber: "AUDIT-900001", reason: "purchase_order_receipt",
  linkedPurchaseOrderId: poId, linkedPurchaseOrderNumber: "PO-900001", warehouseId,
  warehouseName: "Receiving test warehouse", status: "in_progress", lines: [line], purchaseOrderExpectedLines: expected
};

const partial = warehouseReceivingPlan(audit, expected);
assert.equal(partial.eligible, true);
assert.equal(partial.complete, false);
assert.equal(partial.pieces, 12);
assert.equal(partial.items[0].qtyReceived, 2);
assert.equal(partial.remainingUnits, 1);
const completedCount = warehouseReceivingPlan({ ...audit, lines: [{ ...line, countedQty: 18 }] }, expected);
assert.equal(completedCount.complete, true);
assert.notEqual(completedCount.version, partial.version);
for (const problem of [
  { lines: [{ ...line, countedQty: 13 }] },
  { lines: [{ ...line, countedQty: 24 }] },
  { lines: [{ ...line, reviewStatus: "needs_catalog_link" }] },
  { lines: [{ ...line, condition: "damaged" }] },
  { lines: [{ ...line, receivingPurchaseOrderLineId: "different" }] },
  { unknownBarcodes: [{ count: 1 }] },
  { status: "pending_review" }
]) {
  assert.equal(warehouseReceivingPlan({ ...audit, ...problem }, expected).eligible, false);
}
console.log("Verified receipt plan handles partial cases, completeness, and exceptions.");

async function postgresTest() {
  const url = new URL(process.env.RECEIVING_POST_TEST_DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname.endsWith("_test"), "Use an isolated local PostgreSQL test database");
  process.env.DATABASE_URL = url.toString();
  const db = require("../db");
  const pool = db.getPool();
  try {
    const warehouseStock = [{ warehouseId, warehouseName: audit.warehouseName, qty: 12, reserved: 0 }];
    const baseProduct = { id: productId, sku, title: "Test item", active: true, qty: 0 };
    await db.upsertProductsFromState([baseProduct]);
    const po = { id: poId, poNumber: "PO-900001", warehouseId, status: "ordered", items: [{ id: "case-line", sku, qty: 3, receivedQty: 0 }] };
    await db.savePurchaseOrder(po);
    await db.saveWarehouseAudit(audit);
    await pool.query("update warehouse_audit_lines set updated_at = now() - interval '31 minutes' where audit_id = $1", [audit.id]);
    const scope = { tenantId: "test-tenant", companyId: "test-company" };
    const queue = await db.listUnpostedWarehouseReceiving();
    assert.deepEqual(queue.receipts.map(({ id, pieces, overdue }) => ({ id, pieces, overdue })), [{ id: audit.id, pieces: 12, overdue: true }]);
    const reminder = { ...scope, title: "Test reminder", dedupeKey: "receiving-unposted:" + audit.id, once: true };
    assert.ok(await db.createSystemNotification(reminder));
    assert.equal(await db.createSystemNotification(reminder), null);
    assert.equal((await db.listUnpostedWarehouseReceiving({ reminderScope: scope })).total, 0);

    const keys = [sku, productId];
    const revision = await db.warehouseReceivingWriteRevision({ auditId: audit.id, poId, keys });
    const receipt = { id: "receipt-1", sourceAuditId: audit.id, items: partial.items };
    const posting = {
      audit: { ...audit, status: "completed" },
      purchaseOrder: { ...po, status: "partially_received", receivedUnits: 2, receipts: [receipt], items: [{ ...po.items[0], receivedQty: 2, remainingQty: 1 }] },
      products: [{ ...baseProduct, qty: 12, warehouseStock }],
      ledger: [{ id: "ledger-1", sku, quantityChange: 12 }], revision, keys
    };
    const results = await Promise.allSettled([db.commitVerifiedWarehouseReceiving(posting), db.commitVerifiedWarehouseReceiving(posting)]);
    assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
    assert.equal(results.find(({ status }) => status === "rejected").reason.statusCode, 409);
    const savedPo = await db.readPurchaseOrderByKey(poId);
    assert.equal(savedPo.status, "partially_received");
    assert.equal(savedPo.items[0].qty - savedPo.items[0].receivedQty, 1);
    assert.equal(savedPo.receipts.length, 1);
    assert.equal((await db.readProductByKey(sku)).qty, 12);
    assert.equal((await db.readStateField("inventoryLedger")).filter(({ id }) => id === "ledger-1").length, 1);
    assert.equal((await db.readWarehouseAudit(audit.id)).status, "completed");
    assert.equal((await db.listUnpostedWarehouseReceiving()).total, 0);

    const manual = { ...audit, id: "manual-audit", auditNumber: "AUDIT-900002", reason: "external_po_receipt",
      linkedPurchaseOrderId: "", linkedPurchaseOrderNumber: "", purchaseOrderExpectedLines: [] };
    await db.saveWarehouseAudit(manual);
    const manualRevision = await db.warehouseReceivingWriteRevision({ auditId: manual.id, keys });
    const manualReceipt = { id: "manual-receipt", sourceAuditId: manual.id };
    await db.commitVerifiedWarehouseReceiving({
      audit: { ...manual, status: "completed", disposition: {} }, revision: manualRevision, keys,
      products: [{ ...baseProduct, qty: 24, warehouseStock: [{ ...warehouseStock[0], qty: 24 }] }],
      ledger: [{ id: "ledger-2", sku, quantityChange: 12 }], manualReceipt
    });
    assert.equal((await db.readWarehouseAudit(manual.id)).disposition.receiptNumber, "MRCV-1001");
    assert.equal((await db.readStateField("manualWarehouseReceipts"))[0].id, manualReceipt.id);
    console.log("PostgreSQL posting updates physical stock, receipt, ledger, and audit together, rejects duplicate concurrent writes, and clears the lead queue.");
  } finally {
    await pool.end();
  }
}

if (process.env.RECEIVING_POST_TEST_DATABASE_URL) postgresTest().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
