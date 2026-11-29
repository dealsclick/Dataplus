const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const database = fs.readFileSync(path.join(root, "db.js"), "utf8");
const productUi = fs.readFileSync(path.join(root, "web", "src", "components", "product-workspaces.tsx"), "utf8");
const purchasingUi = fs.readFileSync(path.join(root, "web", "src", "components", "purchasing-workspaces.tsx"), "utf8");
const { productConsolidationPreviewPayload, replacePurchaseOrderLineSku } = require(path.join(root, "db.js"));

assert.match(server, /parts\[3\] === "consolidation"/, "the inventory API exposes the consolidation route");
assert.match(server, /inventory\\\/\[\^\/\]\+\\\/consolidation\$\/\.test\(pathname\)\) return \{ area: "catalog\.products", action: method === "GET" \|\| method === "HEAD" \? "view" : "edit" \}/, "the global API guard treats consolidation as a catalog action");
assert.match(server, /catalog\.products", "edit"/, "SKU consolidation requires catalog edit permission");
assert.match(server, /confirmationSku[\s\S]*Enter \$\{preview\.source\.sku\}/, "the apply route requires typed source-SKU confirmation");
assert.match(server, /physicalLocationKeys[\s\S]*isPhysicalWarehouse/, "the server passes only configured physical warehouse locations");
assert.match(server, /strictPhysicalLocations: true/, "unknown locations never fall back to physical inventory during API consolidation");

assert.match(database, /async function previewProductConsolidation/, "the database exposes a reviewed preview");
assert.match(database, /async function consolidateProductInto[\s\S]*await client\.query\("begin"\)/, "consolidation runs in a database transaction");
assert.doesNotMatch(database, /physicalReserved[\s\S]{0,300}Release or reassign/, "reserved physical units no longer block an identity replacement");
assert.doesNotMatch(database, /physicalCommitted[\s\S]{0,300}Complete or reverse/, "committed physical units no longer block an identity replacement");
assert.match(database, /physicalIncoming[\s\S]*Resolve the open receiving quantity/, "incoming warehouse units block consolidation");
assert.match(database, /negative physical warehouse balance/, "negative physical inventory blocks consolidation");
assert.match(database, /available = inventory_levels\.available \+ excluded\.available/, "available physical quantity transfers without being recalculated");
assert.match(database, /reserved = inventory_levels\.reserved \+ excluded\.reserved/, "reservations transfer to the replacement SKU");
assert.match(database, /committed = inventory_levels\.committed \+ excluded\.committed/, "commitments transfer to the replacement SKU");
assert.match(database, /set on_hand = 0, available = 0, reserved = 0, committed = 0/, "the replaced SKU clears every transferred physical counter");
assert.match(database, /sku_consolidation_out/, "the source receives a physical inventory ledger event");
assert.match(database, /sku_consolidation_in/, "the target receives a physical inventory ledger event");
assert.match(database, /alias_type='consolidated'|Catalog consolidation','consolidated'/, "the old SKU becomes a target alias");
assert.match(database, /consolidationStatus: "merged"/, "the source is retained as an inactive merged record");
assert.match(database, /replacePurchaseOrderSkuReferences/, "consolidation updates purchase-order SKU references in the same transaction");
assert.match(database, /purchase_order_line_items set sku=\$2, raw=\$3::jsonb/, "the normalized PO line and its raw snapshot use the target SKU");
assert.match(database, /PO SKU replaced/, "PO history records the SKU replacement");
assert.match(database, /Quantities, cost, receipts, and supplier identifiers were preserved/, "the PO replacement preserves operational line evidence");
assert.match(database, /default_image = case when \$4::text <> '' then \$4 else default_image end/, "an image-less target receives the source catalog image");
assert.match(database, /mediaCopiedByConsolidation/, "copied media retains replacement provenance");
const replacementHelper = database.slice(database.indexOf("async function replacePurchaseOrderSkuReferences"), database.indexOf("async function previewProductConsolidation"));
assert.match(replacementHelper, /from purchase_order_records po[\s\S]*const poIds[\s\S]*select line_id, po_id, line_index, raw/, "PO consolidation locks the parent record before its lines to match the normal PO save order");

assert.match(productUi, /> Consolidate SKU</, "the product Actions menu exposes the SKU replacement workflow");
assert.match(productUi, /Search SKU, UPC, MPN, or product title/, "the dialog searches for the correct target SKU");
assert.match(productUi, /Transfer physical inventory state/, "the user explicitly controls physical inventory-state transfer");
assert.match(productUi, /Supplier-feed, incoming, and marketplace quantities are never transferred/, "the dialog explains the physical-only boundary");
assert.match(productUi, /reserved units reserved and committed units committed/, "the dialog explains allocation preservation");
assert.match(productUi, /confirmIdentityReview/, "identifier differences require explicit review");
assert.match(purchasingUi, /function PurchaseOrderSkuLink/, "PO line views share the replacement indicator");
assert.match(purchasingUi, /was replaced by .* during SKU consolidation/, "the replacement indicator explains the old and new SKU");

const originalPoLine = {
  sku: "DPS10267",
  mappedSku: "DPS10267",
  vendorSku: "48-22-2940",
  qty: 20,
  receivedQty: 12,
  estimatedUnitCost: 16,
  receivingContributors: [{ user: "Receiver" }]
};
const replacement = { id: "consolidation-1", fromSku: "DPS10267", toSku: "BUS48222940", replacedAt: "2026-11-28T12:00:00.000Z", replacedBy: "Buyer" };
const replacedPoLine = replacePurchaseOrderLineSku(originalPoLine, "DPS10267", "BUS48222940", replacement);
assert.equal(replacedPoLine.sku, "BUS48222940", "the PO line uses the target SKU");
assert.equal(replacedPoLine.mappedSku, "BUS48222940", "catalog mappings use the target SKU");
assert.equal(replacedPoLine.consolidatedFromSku, "DPS10267", "the source SKU remains visible as replacement provenance");
assert.equal(replacedPoLine.vendorSku, originalPoLine.vendorSku, "the supplier SKU is preserved");
assert.equal(replacedPoLine.qty, originalPoLine.qty, "ordered quantity is preserved");
assert.equal(replacedPoLine.receivedQty, originalPoLine.receivedQty, "received quantity is preserved");
assert.equal(replacedPoLine.estimatedUnitCost, originalPoLine.estimatedUnitCost, "cost is preserved");
assert.deepEqual(replacedPoLine.receivingContributors, originalPoLine.receivingContributors, "receiving evidence is preserved");
assert.deepEqual(replacedPoLine.skuReplacementHistory, [replacement], "the replacement is retained in line history");

const sourceProduct = {
  product_id: "temporary-product",
  sku: "DPS10267",
  active: true,
  to_be_discontinued: false,
  barcode: "045242953264",
  uom: "EA",
  uom_qty: 1,
  default_image: "/api/warehouse-audits/a-230/lines/line-1/image",
  raw: {
    status: "Active",
    defaultImage: "/api/warehouse-audits/a-230/lines/line-1/image",
    images: [
      "/api/warehouse-audits/a-230/lines/line-1/image",
      "/api/warehouse-audits/a-230/lines/line-1/image?key=image-2"
    ]
  }
};
const inactiveTarget = {
  product_id: "correct-product",
  sku: "BUS48222940",
  active: false,
  to_be_discontinued: false,
  barcode: "045242953264",
  uom: "EA",
  uom_qty: 1,
  raw: { status: "Inactive" }
};
const inventoryLevels = [
  { product_id: "temporary-product", location_key: "warehouse-1", on_hand: 4, available: 10, reserved: 1, committed: 2, incoming: 0 },
  { product_id: "correct-product", location_key: "warehouse-1", on_hand: 3, available: 2, reserved: 1, committed: 0, incoming: 0 }
];
const replacementPreview = productConsolidationPreviewPayload(
  sourceProduct,
  inactiveTarget,
  inventoryLevels,
  { physicalLocationKeys: ["warehouse-1"], strictPhysicalLocations: true },
  {}
);
assert.deepEqual(replacementPreview.blockers, [], "an ordinary inactive target and active allocations do not block replacement");
assert.equal(replacementPreview.targetWillReactivate, true, "an inactive target inherits the active source state");
assert.equal(replacementPreview.requiresPhysicalTransfer, true, "physical counters require atomic transfer");
assert.match(replacementPreview.warnings.join(" "), /remain reserved under the target SKU/, "the preview explains reservation preservation");
assert.match(replacementPreview.warnings.join(" "), /remain committed under the target SKU/, "the preview explains commitment preservation");
assert.equal(replacementPreview.media.copyToTarget, true, "warehouse photos copy when the target has no image");
assert.equal(replacementPreview.media.copiedImageCount, 2, "all source product photos are included in the copy plan");
assert.equal(replacementPreview.target.image, "", "the preview accurately shows that the target starts without an image");
assert.match(replacementPreview.warnings.join(" "), /will be copied because the target SKU has no images/, "the preview explains the conditional photo copy");

const targetWithImagePreview = productConsolidationPreviewPayload(
  sourceProduct,
  { ...inactiveTarget, default_image: "https://example.com/target.jpg", raw: { status: "Inactive", defaultImage: "https://example.com/target.jpg" } },
  inventoryLevels,
  { physicalLocationKeys: ["warehouse-1"], strictPhysicalLocations: true },
  {}
);
assert.equal(targetWithImagePreview.media.copyToTarget, false, "an existing target image is never overwritten");
assert.equal(targetWithImagePreview.media.copiedImageCount, 0, "no source media is copied when the target already has an image");

const retiredPreview = productConsolidationPreviewPayload(
  sourceProduct,
  { ...inactiveTarget, raw: { status: "Retired" } },
  inventoryLevels,
  { physicalLocationKeys: ["warehouse-1"], strictPhysicalLocations: true },
  {}
);
assert.match(retiredPreview.blockers.join(" "), /retired, discontinued, deleted, or already merged/, "a genuinely retired target remains blocked");

const incomingPreview = productConsolidationPreviewPayload(
  sourceProduct,
  inactiveTarget,
  inventoryLevels.map((row) => row.product_id === sourceProduct.product_id ? { ...row, incoming: 3 } : row),
  { physicalLocationKeys: ["warehouse-1"], strictPhysicalLocations: true },
  {}
);
assert.match(incomingPreview.blockers.join(" "), /still incoming/, "incoming physical stock remains blocked");

console.log("Product replacement safeguards, allocation preservation, and physical-only transfer contract passed.");
