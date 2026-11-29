const assert = require("node:assert/strict");

const {
  assignOneTimeListing,
  csvProductRows,
  reconcileLiveSessionCsv,
  studioProductsWithSessionSkus,
} = require("../lib/live-session-csv");
const { matchSessionItemToOrderLine } = require("../lib/live-sessions");

const session = {
  id: "session-104",
  sessionNumber: "LS-104",
  items: [{
    id: "item-1",
    sku: "BUS210787TRV",
    manufacturerSku: "48-89-2801",
    launchTitle: "THUNDERBOLT Black Oxide Drill Bit Set",
    reservedQty: 20,
    remainingQty: 20,
    launch: { listingId: "tiktok-product-1", merchantSku: "48-89-2801" },
  }, {
    id: "item-2",
    sku: "BUS142523TRV",
    manufacturerSku: "48-89-4670",
    launchTitle: "SHOCKWAVE Impact Duty Red Helix Set",
    reservedQty: 20,
    remainingQty: 20,
  }],
};

const auctionCsv = [
  "TikTok LIVE auction upload template",
  "Do not remove required columns",
  'Product Name,Seller SKU,Product ID,Quantity,Starting Bid Price',
  '"THUNDERBOLT Black Oxide Drill Bit Set","wrong-sku","tiktok-product-1",20,31.81',
  '"SHOCKWAVE Impact Duty Red Helix Set","48-89-4670",,20,31.81',
  '"Unknown product","missing-sku",,1,5.00',
].join("\r\n");

const parsed = csvProductRows(auctionCsv);
assert.equal(parsed.headerIndex, 2);
assert.equal(parsed.products.length, 3);

const reconciliation = reconcileLiveSessionCsv({ session, csv: auctionCsv, filename: "live.csv", actor: "Test user" });
assert.equal(reconciliation.summary.csvRows, 3);
assert.equal(reconciliation.summary.matchedRows, 2);
assert.equal(reconciliation.summary.unmatchedRows, 1);
assert.equal(reconciliation.summary.sessionItemsMissingFromCsv, 0);
assert.equal(reconciliation.rows[0].matchBasis, "product_id", "TikTok product ID must outrank an incorrect seller SKU");
assert.equal(reconciliation.rows[1].matchBasis, "seller_sku");

const titleOnly = reconcileLiveSessionCsv({
  session,
  csv: "Product Name,Quantity\nSHOCKWAVE Impact Duty Red Helix Set,20",
});
assert.equal(titleOnly.rows[0].status, "matched");
assert.equal(titleOnly.rows[0].matchBasis, "product_name");
assert.equal(titleOnly.summary.sessionItemsMissingFromCsv, 1);
assert.equal(titleOnly.missingSessionItems[0].sessionItemId, "item-1");

const ambiguous = reconcileLiveSessionCsv({
  session: { items: [...session.items, { id: "item-3", sku: "ANOTHER", launchTitle: "SHOCKWAVE Impact Duty Red Helix Set" }] },
  csv: "Product Name\nSHOCKWAVE Impact Duty Red Helix Set",
});
assert.equal(ambiguous.rows[0].status, "ambiguous");
assert.deepEqual(ambiguous.rows[0].candidateSkus.sort(), ["ANOTHER", "BUS142523TRV"]);

const tray = studioProductsWithSessionSkus(session, [{ productId: "tiktok-product-1", title: "TikTok title" }, { productId: "not-mapped", title: "Other" }]);
assert.equal(tray[0].sku, "BUS210787TRV");
assert.equal(tray[0].merchantSku, "48-89-2801");
assert.equal(tray[0].matchStatus, "matched");
assert.equal(tray[1].matchStatus, "unmatched");

const oneTimeCsv = reconcileLiveSessionCsv({
  session,
  csv: "Product Name,Quantity\nAs Seen on Screen 17,1",
  filename: "as-seen.csv",
});
assert.equal(oneTimeCsv.rows[0].status, "unmatched");
const assigned = assignOneTimeListing({
  session: { ...session, tiktokCsvReconciliation: oneTimeCsv },
  rowNumber: oneTimeCsv.rows[0].rowNumber,
  sessionItemId: "item-2",
  mappingMode: "component_from_kit",
  componentSku: "48-89-4670-DRILL-BIT",
  componentTitle: "Single drill bit",
  actor: "Test user",
});
assert.equal(assigned.reconciliation.rows[0].status, "matched");
assert.equal(assigned.reconciliation.rows[0].matchBasis, "manual_one_time_listing");
assert.equal(assigned.items[1].oneTimeListings[0].mappingMode, "component_from_kit");
assert.equal(assigned.items[1].oneTimeListings[0].componentSku, "48-89-4670-DRILL-BIT");
assert.equal(matchSessionItemToOrderLine(assigned.items[1], { title: "As Seen on Screen 17" }).mode, "one-time-product-title");
assert.equal(matchSessionItemToOrderLine(assigned.items[1], { sku: "48-89-4670-DRILL-BIT" }).mode, "supplier-sku");
assert.throws(() => assignOneTimeListing({
  session: { ...session, tiktokCsvReconciliation: oneTimeCsv },
  rowNumber: oneTimeCsv.rows[0].rowNumber,
  sessionItemId: "item-2",
  mappingMode: "component_from_kit",
}), /component SKU or identifier/i);
assert.throws(() => assignOneTimeListing({
  session: { ...session, items: [{ ...session.items[0], remainingQty: 0, reservedQty: 0 }], tiktokCsvReconciliation: oneTimeCsv },
  rowNumber: oneTimeCsv.rows[0].rowNumber,
  sessionItemId: "item-1",
}), /no remaining reserved inventory/i);

console.log("Live-session TikTok CSV matching checks passed.");
