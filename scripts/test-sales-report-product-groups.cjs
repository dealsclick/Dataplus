const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const db = fs.readFileSync(path.join(root, "db.js"), "utf8");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const workspace = fs.readFileSync(path.join(root, "web", "src", "components", "catalog-workspaces.tsx"), "utf8");

test("sales reporting resolves DP product groups without rewriting historical order SKUs", () => {
  const start = db.indexOf("async function salesReportingSummary");
  const end = db.indexOf("async function salesReportingOrders", start);
  assert.ok(start >= 0 && end > start, "sales reporting summary remains available");
  const summary = db.slice(start, end);

  assert.match(summary, /await catalogMasterService\.init\(\)/, "the identity tables are initialized before reporting");
  assert.match(summary, /catalog_master_members[\s\S]*membership_status = 'confirmed'/, "only confirmed product membership rolls into a DP group");
  assert.match(summary, /catalog_master_products[\s\S]*master_sku/, "the report exposes the persistent DP Remote ID");
  assert.match(summary, /coalesce\(nullif\(p\.sku,[\s\S]*li\.original_sku[\s\S]*'Unmapped'\) as source_sku/, "source SKU reporting preserves mapped, order, and historical identities");
  assert.match(summary, /coalesce\(p\.cost, 0\) \* selling_unit\.units_per_sale/, "catalog each-cost is extended by the saved pack multiplier");
  assert.match(summary, /costIncludesInventoryMultiplier[\s\S]*selling_unit\.units_per_sale/, "older DP-routed catalog estimates are extended once when their saved cost predates the multiplier marker");
  assert.match(summary, /sum\(line_sales\.qty \* line_sales\.units_per_sale\)[\s\S]*as pieces/, "product performance reports physical pieces separately from selling units");
  assert.match(summary, /max\(line_sales\.mpn\) as mpn[\s\S]*max\(line_sales\.upc\) as upc/, "source-SKU performance carries MPN and UPC evidence");
  assert.match(summary, /skuPerformance: skuPerformanceResult\.rows/, "the API data layer returns the SKU breakdown separately from DP groups");
});

test("the React sales workspace displays and exports both identity levels", () => {
  assert.match(server, /skuPerformance: normalizeRows\(report\.skuPerformance\)/, "the HTTP response keeps the SKU breakdown");
  assert.match(server, /"selling_units", "pieces", "source_sku_count"/, "new numeric metrics are normalized for the browser");
  assert.match(server, /groupedListing[\s\S]*productEachUnitCost\(product, null\) \* groupedUnitsPerSale/, "future DP-routed orders save a complete selling-unit cost");
  assert.match(server, /line\.costIncludesInventoryMultiplier = resolved\.costIncludesInventoryMultiplier/, "persisted catalog estimates record that the pack multiplier is already included");
  assert.match(workspace, /DP product groups/, "the grouped product table is visible");
  assert.match(workspace, /SKU performance by MPN \/ UPC/, "the individual source-SKU table is visible");
  assert.match(workspace, /sales-by-dp-product-group/, "DP group exports are available");
  assert.match(workspace, /sales-by-source-sku/, "source-SKU exports are available");
});
