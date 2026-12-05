const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const app = ["App.tsx", "components/fulfillment-route.tsx"].map((file) => fs.readFileSync(path.join(__dirname, "..", "web", "src", ...file.split("/")), "utf8")).join("\n");
const server = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
const database = fs.readFileSync(path.join(__dirname, "..", "db.js"), "utf8");

const tabStart = app.indexOf('<TabsContent value="purchased-labels"');
const tabEnd = app.indexOf('<TabsContent value="shipments"', tabStart);
assert.ok(tabStart >= 0 && tabEnd > tabStart, "the Purchased labels tab must remain discoverable");
const purchasedLabels = app.slice(tabStart, tabEnd);

for (const label of ["Print status", "Carrier", "Supplier", "SKU breakdown", "Channel", "Label source", "Channel update"]) {
  assert.match(purchasedLabels, new RegExp(label), `Purchased labels must retain the ${label} filter`);
}
assert.match(purchasedLabels, /Showing \{numberLabel\(displayedPurchasedLabels\.length\)\} of/, "the filter bar must show its result count");
assert.match(purchasedLabels, /clearPurchasedLabelFilters/, "the filter bar must provide a single reset action");
assert.match(app, /Number\(row\.labelPrintCount \|\| 0\) > 0 \|\| Boolean\(row\.labelPrintedAt\)/, "print filtering must honor durable print counts");

assert.match(server, /const shipmentSupplierNames = \(order, shipmentLines = \[\]\) =>/, "the fulfillment snapshot must resolve shipment suppliers");
assert.match(server, /supplierNames,\s*\n\s*supplierName: supplierNames\.join\(", "\)/, "shipment rows must expose supplier names to the filter bar");
assert.match(app, /Filter TikTok LIVE labels by session date/, "TikTok LIVE labels must be filterable by broadcast date");
assert.match(app, /toLocaleDateString\(undefined, \{ month: "short", day: "numeric", year: "numeric" \}\)/, "LIVE date choices must not display a misleading time");
assert.match(app, /params\.set\("liveSessionDate", liveSessionDateFilter\)/, "the LIVE date must remain attached to paginated fulfillment requests");
assert.match(server, /liveSessionDate: url\.searchParams\.get\("liveSessionDate"\)/, "the fulfillment API must pass the LIVE date to PostgreSQL");
assert.match(database, /coalesce\(data->>'liveSessionDate', ''\) =/, "the fulfillment projection must filter rows by LIVE date");
assert.match(database, /union all select 'sku'[\s\S]*from scoped_rows/, "SKU choices must be recomputed inside the selected LIVE date");
assert.match(database, /union all select 'liveSessionDate'[\s\S]*from source_rows/, "LIVE date choices must remain available while a date is selected");
assert.match(server, /FULFILLMENT_CONSOLE_SNAPSHOT_VERSION = 9/, "the fulfillment projection must invalidate older stored snapshots");

console.log("PASS Purchased labels exposes counted local filters and supplier provenance");
