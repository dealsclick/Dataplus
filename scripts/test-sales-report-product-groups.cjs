const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const db = fs.readFileSync(path.join(root, "db.js"), "utf8");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const workspace = fs.readFileSync(path.join(root, "web", "src", "components", "catalog-workspaces.tsx"), "utf8");

test("sales reporting resolves DP product groups without rewriting historical order SKUs", () => {
  const helperStart = db.indexOf("function salesReportingLineSalesSelect");
  const start = db.indexOf("async function salesReportingSummary");
  const end = db.indexOf("async function salesReportingOrders", start);
  assert.ok(helperStart >= 0 && start > helperStart && end > start, "sales reporting cost resolution and summary remain available");
  const lineResolution = db.slice(helperStart, start);
  const summary = db.slice(start, end);

  assert.match(summary, /await catalogMasterService\.init\(\)/, "the identity tables are initialized before reporting");
  assert.match(lineResolution, /catalog_master_members[\s\S]*membership_status = 'confirmed'/, "only confirmed product membership rolls into a DP group");
  assert.match(lineResolution, /catalog_master_products[\s\S]*master_sku/, "the report exposes the persistent DP Remote ID");
  assert.match(lineResolution, /coalesce\(nullif\(p\.sku,[\s\S]*li\.original_sku[\s\S]*'Unmapped'\) as source_sku/, "source SKU reporting preserves mapped, order, and historical identities");
  assert.match(lineResolution, /when verified_po\.unit_cost is not null then verified_po\.unit_cost[\s\S]*when supplier_cost\.average_each_unit_cost is not null/, "PO cost has priority over supplier-average cost");
  assert.match(lineResolution, /avg\(each_unit_cost\)[\s\S]*as average_each_unit_cost/, "unlinked sales average normalized costs by supplier");
  assert.match(lineResolution, /then cost \/ greatest\(supplier_uom_qty, 1\)/, "sell-unit supplier prices are normalized to an each-unit cost before averaging");
  assert.match(lineResolution, /supplier_average[\s\S]*supplier_cost_unavailable[\s\S]*missing_supplier/, "estimated, unpriced-supplier, and no-supplier states stay distinct");
  assert.doesNotMatch(lineResolution, /when nullif\(li\.cost, 0\)/, "an unverified imported line cost no longer overrides COGS");
  assert.match(summary, /sum\(line_sales\.qty \* line_sales\.units_per_sale\)[\s\S]*as pieces/, "product performance reports physical pieces separately from selling units");
  assert.match(summary, /max\(line_sales\.mpn\) as mpn[\s\S]*max\(line_sales\.upc\) as upc/, "source-SKU performance carries MPN and UPC evidence");
  assert.match(summary, /product_cost_basis/, "product and order reporting exposes verified versus estimated COGS");
  assert.match(summary, /skuPerformance: skuPerformanceResult\.rows/, "the API data layer returns the SKU breakdown separately from DP groups");
});

test("sales reporting materializes expensive inputs once and uses indexed identity lookups", () => {
  const helperStart = db.indexOf("function salesReportingLineSalesSelect");
  const start = db.indexOf("async function salesReportingSummary");
  const end = db.indexOf("async function salesReportingOrders", start);
  const lineResolution = db.slice(helperStart, start);
  const summary = db.slice(start, end);

  assert.equal((summary.match(/\$\{filteredOrders\}/g) || []).length, 1, "shipment and settlement enrichment is materialized once per report");
  assert.match(summary, /create temp table sales_report_filtered_orders[\s\S]*select \* from filtered_orders/, "the filtered order population is reused by line and order scopes");
  assert.match(summary, /sales_report_filtered_orders_order_idx/, "the reusable order scope has an indexed join key");
  assert.match(summary, /sales_report_lines_order_idx/, "line-to-order report joins use a temporary index");
  assert.match(summary, /sales_report_scope_order_idx/, "breakdown queries join the final scope through an indexed order key");
  assert.match(lineResolution, /fallback_master\.master_sku = upper\(coalesce\(/, "DP Remote ID fallback uses the catalog master unique index");
  assert.doesNotMatch(lineResolution, /lower\(fallback_master\.master_sku\)/, "DP Remote ID fallback never scans masters through an unindexed lowercase expression");
});

test("sales order drill-down uses the same verified and supplier-average COGS resolver", () => {
  const start = db.indexOf("async function salesReportingOrders");
  const end = db.indexOf("function shippingReportingLabelSourceExpression", start);
  const orders = db.slice(start, end);

  assert.match(orders, /await catalogMasterService\.init\(\)/, "order drill-down initializes the DP identity tables");
  assert.match(orders, /salesReportingLineSalesSelect\("base_orders"\)/, "order drill-down shares the summary cost resolver");
  assert.match(orders, /verified_product_cost_line_count[\s\S]*supplier_estimated_product_cost_line_count/, "order rows expose verified and averaged line counts");
  assert.match(orders, /product_cost_basis/, "order rows return the product COGS basis");
});

test("the React sales workspace displays and exports both identity levels", () => {
  assert.match(server, /skuPerformance: normalizeRows\(report\.skuPerformance\)/, "the HTTP response keeps the SKU breakdown");
  assert.match(server, /"average_supplier_each_cost"[\s\S]*"verified_product_cost_line_count"/, "supplier-average and verification metrics are normalized for the browser");
  assert.match(server, /groupedListing[\s\S]*productEachUnitCost\(product, null\) \* groupedUnitsPerSale/, "future DP-routed orders save a complete selling-unit cost");
  assert.match(server, /line\.costIncludesInventoryMultiplier = resolved\.costIncludesInventoryMultiplier/, "persisted catalog estimates record that the pack multiplier is already included");
  assert.match(workspace, /DP product groups/, "the grouped product table is visible");
  assert.match(workspace, /SKU performance by MPN \/ UPC/, "the individual source-SKU table is visible");
  assert.match(workspace, /sales-by-dp-product-group/, "DP group exports are available");
  assert.match(workspace, /sales-by-source-sku/, "source-SKU exports are available");
  assert.match(workspace, /PO-verified cost lines/, "the report surfaces verified cost coverage");
  assert.match(workspace, /Avg\. supplier each/, "the report displays the normalized average supplier cost");
  assert.match(workspace, /a \$10 sale with \$5 COGS has \$5 profit, a 50% gross margin, and a 100% markup on cost/, "metric notes distinguish margin from markup");
});
