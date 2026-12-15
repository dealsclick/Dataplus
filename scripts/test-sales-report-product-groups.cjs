const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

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
  assert.match(lineResolution, /select distinct product_id from sold_lines/, "resolve the catalog once per distinct sold product");
  assert.match(lineResolution, /select distinct cost_key, master_id from report_products/, "look up supplier coverage once per Remote ID");
  assert.match(lineResolution, /po_links as materialized[\s\S]*join purchase_order_line_items purchase_line on purchase_line.po_id = link.po_id/, "bound PO line matching to linked orders");
  assert.match(lineResolution, /jsonb_to_record\(o.raw\)/, "extract order metadata without repeatedly decompressing the marketplace payload");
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

test("slow sales requests resume the same calculation and never turn a lost result into a second query", async () => {
  const start = server.indexOf('if (req.method === "GET" && url.pathname === "/api/reports/sales" &&');
  const end = server.indexOf('if (req.method === "GET" && url.pathname === "/api/reports/sales/orders"', start);
  assert.ok(start >= 0 && end > start);
  let complete;
  let calls = 0;
  const report = new Promise(resolve => { complete = resolve; });
  const handle = vm.runInNewContext(`(async (req, res, url) => { ${server.slice(start, end)} })`, {
    postgres: { isPostgresEnabled: () => true, salesReportingSummary: () => { calls++; return report; } },
    salesReportResponseCache: new Map(), salesReportInFlight: new Map(),
    salesReportPeriodDays: () => 30, sendJson: (_, status, payload) => ({ status, payload }),
    setTimeout: fn => setTimeout(fn, 5), clearTimeout
  });
  const get = query => handle({ method: "GET" }, { setHeader() {} }, new URL("https://example.test/api/reports/sales?" + query));
  const first = await get("wait=start");
  assert.equal(first.status, 202);
  assert.equal(first.payload.pending, true);
  assert.equal((await get("wait=continue&channel=other")).status, 503);
  const next = get("wait=continue");
  const legacy = get("");
  complete({ summary: { order_count: "595" } });
  assert.equal((await next).payload.summary.order_count, 595);
  assert.equal((await legacy).status, 200);
  assert.equal((await get("wait=continue")).status, 200);
  assert.equal(calls, 1);
});

// Only run when explicitly pointed at a local DataPlus database. Use its
// column types, but keep all samples in an isolated temporary schema.
const testUrl = process.env.SALES_REPORT_TEST_DATABASE_URL;
test("repeated sales keep their own pack, PO and missing-price status", { skip: !testUrl }, async () => {
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(testUrl).hostname));
  const client = new (require("pg").Client)({ connectionString: testUrl });
  const start = db.indexOf("function salesReportingLineSalesSelect");
  const end = db.indexOf("function salesReportingOrderScope", start);
  const lineQuery = vm.runInNewContext(`${db.slice(start, end)}; salesReportingLineSalesSelect()`);
  await client.connect();
  try {
    await client.query("begin");
    await client.query("set local statement_timeout = '8s'");
    await client.query("set local search_path = pg_temp, pg_catalog");
    for (const table of ["order_line_items", "products", "product_aliases", "catalog_listing_shadows",
      "catalog_channel_accounts", "catalog_master_products", "catalog_master_members", "product_supplier_links",
      "vendor_catalog_items", "vendors", "purchase_order_records", "purchase_order_line_items"]) {
      await client.query(`create temp table ${table} as select * from public.${table} with no data`);
    }
    await client.query(`
      create temp table sales_report_filtered_orders (
        order_id text, order_number text, source text, channel_source text,
        fulfillment_routes jsonb default '[]', po_ids jsonb default '[]', po_numbers jsonb default '[]'
      );
      insert into sales_report_filtered_orders (order_id, order_number)
        select n::text, n::text from generate_series(1, 7) n;
      insert into catalog_master_products (tenant_id, master_id, master_sku, status)
        values ('organization-default', 'g', 'DP12345', 'active');
      insert into catalog_master_products (tenant_id, master_id, master_sku, status, merged_into_master_id)
        values ('organization-default', 'old', 'DP615002', 'merged', 'g');
      insert into catalog_master_members (tenant_id, master_id, product_id, membership_status)
        values ('organization-default', 'g', 'a', 'confirmed'), ('organization-default', 'g', 'b', 'confirmed');
      insert into products (product_id, sku, supplier_code, cost, uom_qty, raw) values
        ('a', 'ABC', 'TV', 5.50, 1, '{}'), ('b', 'OTHER', 'RJS', 9, 2, '{}'),
        ('c', 'ESB-TEST', 'ESB', 99999.99, 1, '{}');
      insert into product_supplier_links (product_id, vendor_id, source_sku)
        values ('a', 'tv', 'ABC'), ('a', 'tv', 'ABC'), ('c', 'esb', 'ESB-TEST');
      insert into vendor_catalog_items (vendor_id, source_sku, cost, raw)
        values ('tv', 'ABC', 5.5, '{}'), ('esb', 'ESB-TEST', 99999.99, '{}');
      insert into order_line_items (line_id, order_id, line_index, sku, qty, price, raw) values
        ('1', '1', 0, 'ABC', 1, 10, '{"catalogIdentityMatch":{"productId":"a"}}'),
        ('2', '2', 0, 'ABC', 1, 20, '{"inventoryMultiplier":2}'),
        ('3', '3', 0, 'ABC', 1, 10, '{"purchaseOrderId":"po"}'),
        ('4', '4', 0, 'ESB-TEST', 1, 10, '{}'),
        ('5', '5', 0, 'unknown', 1, 10, '{}'),
        ('6', '6', 0, 'ABC', 1, 10, '{}'),
        ('7', '7', 0, 'DP615002', 1, 10, '{}');
      insert into purchase_order_records (po_id, po_number, status, raw)
        values ('po', 'PO-1', 'received', '{}'), ('drop', 'PO-2', 'sent', '{}');
      insert into purchase_order_line_items (po_id, line_id, sku, estimated_unit_cost, raw)
        values ('po','direct','ABC',0,'{}'), ('drop','routed','OTHER',3.25,'{"routeId":"r"}');
      update sales_report_filtered_orders set fulfillment_routes =
        '[{"id":"r","lineIndex":0,"purchaseOrderId":"drop","qty":1}]' where order_id = '6';
    `);
    const { rows } = await client.query(`select * from (${lineQuery}) report order by line_id`);
    assert.deepEqual(rows.map(row => [row.line_id, row.cost_basis, Number(row.line_cost)]), [
      ["1", "supplier_average", 5], ["2", "supplier_average", 10], ["3", "verified_po", 0],
      ["4", "supplier_cost_unavailable", 0], ["5", "missing_supplier", 0], ["6", "verified_po", 3.25],
      ["7", "supplier_average", 5]
    ]);
    assert.equal(rows[0].remote_id, "DP12345");
    assert.equal(rows[0].supplier_cost_count, 2);
    assert.equal(rows[3].average_supplier_each_cost, null);
    assert.equal(rows[6].remote_id, "DP12345");
    assert.equal(rows[6].sku, "DP615002", "keep the original order identifier");
    await client.query(`create temp table sales_report_brand_names (key text primary key, name text);
      insert into sales_report_brand_names values ('ge','General Electric'),('general electric','General Electric');
      update products set brand = case when product_id='a' then 'GE' else 'GENERAL ELECTRIC' end`);
    const branded = vm.runInNewContext(`${db.slice(start, end)}; salesReportingLineSalesSelect("sales_report_filtered_orders", true)`);
    const mapped = (await client.query(`select * from (${branded}) report order by line_id`)).rows;
    assert.deepEqual(mapped.map(row => [row.line_id, row.line_cost]), rows.map(row => [row.line_id, row.line_cost]));
    assert.equal(mapped[0].brand, "General Electric");
    assert.equal(mapped[3].brand, "General Electric");
    assert.equal(mapped[4].brand, "Unbranded");
  } finally {
    await client.query("rollback").catch(() => {});
    await client.end();
  }
});
