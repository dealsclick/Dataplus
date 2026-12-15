const { createHash } = require("node:crypto");

const RECEIVING_REASONS = ["receiving_inventory", "external_po_receipt", "purchase_order_receipt"];
const REMINDER_MINUTES = 30;
const activeReceivingStatus = (status) => ["in_progress", "pending_review"].includes(String(status || ""));
const text = (value) => String(value || "").trim();

function warehouseReceivingPlan(audit, expectedLines, openQuantity = (line) => Number(line.expectedQty || 0)) {
  const expected = (expectedLines || []).map((line, lineIndex) => {
    const index = Number.isInteger(line.lineIndex) ? line.lineIndex : lineIndex;
    return { ...line, index, sku: text(line.sku).toLowerCase(), open: Math.max(0, openQuantity(line)), pack: Number(line.inventoryMultiplier || 1) };
  }).filter((line) => line.open > 0);
  const counts = (audit.lines || []).filter((line) => Number(line.countedQty) > 0);
  const linked = audit.reason === "purchase_order_receipt";
  const remaining = new Map(expected.map((line) => [line.index, line.open]));
  const items = [];
  let needsReview = audit.status === "pending_review" || (audit.unknownBarcodes || []).some((line) => Number(line.count || 0) > 0);
  const verifiedCounts = counts.filter((line) => {
    const status = text(line.reviewStatus).toLowerCase();
    const clean = text(line.sku) && Number.isSafeInteger(Number(line.countedQty))
      && !["excluded", "needs_details", "needs_catalog_link", "recount", "damaged"].includes(status)
      && !line.pendingCatalogResolution && !line.receivingSubstitution
      && ![line.condition, line.varianceStatus, line.disposition].some((value) => /damag|quarantine|hold|return/i.test(text(value)));
    if (!clean) needsReview = true;
    return clean;
  });
  if (linked) for (const line of verifiedCounts) {
    const assignedId = text(line.receivingPurchaseOrderLineId);
    const assignedIndex = line.receivingPurchaseOrderLineIndex;
    const sameSku = expected.filter((entry) => entry.sku === text(line.sku).toLowerCase());
    const matches = sameSku.filter((entry) => assignedId ? text(entry.id || entry.lineId) === assignedId
      : Number.isInteger(assignedIndex) && assignedIndex >= 0 ? entry.index === assignedIndex : sameSku.length === 1);
    const target = matches[0];
    const pieces = Number(line.countedQty);
    if (matches.length !== 1 || target.resolutionStatus === "unresolved" || !Number.isSafeInteger(target.pack) || target.pack < 1 || pieces % target.pack !== 0 || pieces / target.pack > remaining.get(target.index)) {
      needsReview = true;
      continue;
    }
    const quantity = pieces / target.pack;
    remaining.set(target.index, remaining.get(target.index) - quantity);
    const contributors = Array.isArray(line.receivingContributors) ? line.receivingContributors : [];
    items.push({
      lineIndex: target.index, purchaseOrderLineId: text(target.id || target.lineId), sku: line.sku,
      sourceAuditLineId: line.id, qtyReceived: quantity, inventoryQtyReceived: pieces, inventoryMultiplier: target.pack,
      locationBin: text(line.locationBin), receivedBy: contributors.map((entry) => entry.user).join(", "),
      receivingContributors: contributors.map((entry) => ({ ...entry, quantity: Number(entry.quantity || 0) / target.pack }))
    });
  }
  const pieces = linked ? items.reduce((sum, row) => sum + row.inventoryQtyReceived, 0) : verifiedCounts.reduce((sum, line) => sum + Number(line.countedQty), 0);
  const remainingUnits = [...remaining.values()].reduce((sum, qty) => sum + qty, 0);
  const eligible = activeReceivingStatus(audit.status) && RECEIVING_REASONS.includes(audit.reason) && !needsReview && pieces > 0 && (!linked || Boolean(audit.linkedPurchaseOrderId));
  const version = createHash("sha256").update(JSON.stringify([
    audit.id, audit.status, audit.warehouseId, audit.linkedPurchaseOrderId, items, needsReview, remainingUnits,
    verifiedCounts.map((line) => [line.id, line.sku, line.productId, line.locationBin, line.countedQty, line.reviewStatus])
  ])).digest("hex");
  return {
    eligible, needsReview, pieces, remainingUnits, version, items,
    complete: eligible && linked && expected.length > 0 && remainingUnits === 0,
    message: needsReview ? "This receipt has exceptions. Open receipt tools to review them before posting."
      : !pieces ? "Scan verified items before posting received stock." : ""
  };
}

module.exports = { RECEIVING_REASONS, REMINDER_MINUTES, activeReceivingStatus, warehouseReceivingPlan };
