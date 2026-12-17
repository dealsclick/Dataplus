const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const vm = require("node:vm");

const database = new URL(process.env.DATAPLUS_TEST_DATABASE_URL || "http://invalid");
if (database.protocol !== "postgresql:" || !["localhost", "127.0.0.1"].includes(database.hostname) || !database.pathname.endsWith("_test")) {
  throw new Error("Set DATAPLUS_TEST_DATABASE_URL to an isolated local PostgreSQL database ending in _test.");
}
process.env.DATABASE_URL = database.href;
const db = require("../db");

async function main() {
  await db.initRelationalSchema();
  const pool = db.getPool();
  const key = `location-test-${crypto.randomUUID()}`;
  const [east, west, feed, oldAudit, externalAudit, po] = ["east", "west", "feed", "audit", "external", "po"].map((suffix) => `${key}-${suffix}`);
  const poNumber = `PO#${key}`;
  const warehouses = [
    { id: east, name: `Linq USA ${key}`, isPhysical: true },
    { id: west, name: `West ${key}`, isPhysical: true },
    { id: feed, name: `Feed ${key}`, inventorySourceType: "supplier_feed" }
  ];
  const server = fs.readFileSync(require.resolve("../server"), "utf8");
  const { inventoryWorkspaceFilters, inventoryMetricLocationKeys, inventoryOwnershipForLocations } = vm.runInNewContext(
    server.slice(server.indexOf("function catalogFilterParams("), server.indexOf("function catalogFilterIncludesValue("))
      + "\n({inventoryWorkspaceFilters, inventoryMetricLocationKeys, inventoryOwnershipForLocations})",
    require("../lib/inventory-locations")
  );
  const productIds = ["first", "second", "wrong-warehouse", "supplier-only"].map((suffix) => `${key}-${suffix}`);
  try {
    for (const warehouse of warehouses) {
      await pool.query("insert into entity_documents (collection, entity_id, data) values ('warehouses', $1, $2)", [warehouse.id, warehouse]);
    }
    await pool.query("insert into purchase_order_records (po_id, po_number) values ($1, $2)", [po, poNumber]);
    await db.saveWarehouseAudit({ id: oldAudit, warehouseId: east, warehouseName: `Staten Island 2 ${key}`, status: "completed", reason: "cycle_count", linkedPurchaseOrderId: po });
    await db.saveWarehouseAudit({ id: externalAudit, warehouseId: `${key}-retired`, warehouseName: `Retired location ${key}`, externalPurchaseOrderNumber: `EXT-${key}` });
    const results = await db.listWarehouseAuditsPage({ warehouse: warehouses[0].name });
    assert.equal(results.total, 1);
    assert.equal(results.audits[0].warehouseName, warehouses[0].name);
    assert.equal(results.audits[0].linkedPurchaseOrderNumber, poNumber);
    assert.equal((await db.listWarehouseAuditsPage({ search: poNumber })).audits[0].id, oldAudit);
    assert.equal((await db.listWarehouseAuditsPage({ search: warehouses[0].name })).total, 1);
    assert.equal((await db.listWarehouseAuditsPage({ search: `EXT-${key}` })).audits[0].warehouseName, `Retired location ${key}`);
    assert.equal((await db.readWarehouseAudit(oldAudit)).warehouseName, warehouses[0].name);
    assert.equal((await db.readWarehouseAudits()).find((audit) => audit.id === oldAudit).warehouseName, warehouses[0].name);
    assert.equal((await pool.query("select audit_payload->>'warehouseName' as name from warehouse_audits where audit_id = $1", [oldAudit])).rows[0].name, `Staten Island 2 ${key}`);

    const assignments = [
      [[east, "A-1", 5, 2], [west, "A-1", 30, 0]],
      [[east, "B-2", 7, 0]],
      [[west, "A-1", 9, 0]],
      [[feed, "A-1", 900, 0]]
    ];
    for (const [index, id] of productIds.entries()) {
      const stock = assignments[index];
      const raw = { hazardous: index === 1, warehouseStock: stock.map(([warehouseId, locationBin]) => ({ warehouseId, locationBin })) };
      await pool.query("insert into products (product_id, sku, title, cost, raw) values ($1, $1, $1, 2, $2)", [id, raw]);
      for (const [location, , qty, reserved] of stock) {
        await pool.query("insert into inventory_levels (product_id, location_key, on_hand, available, reserved) values ($1, $2, $3, $4, $5)", [id, location, qty, qty - reserved, reserved]);
      }
    }
    const params = new URLSearchParams([["bin", `${east}:a-1`], ["bin", `${east}:B-2`]]);
    const filters = inventoryWorkspaceFilters(params, warehouses);
    const metricLocations = inventoryMetricLocationKeys(filters, warehouses);
    const locationProducts = (options = {}) => db.listProducts({ filters, fastPage: true, includeInventoryLevels: true, includeInventoryBreakdown: true, ...options });
    const first = await locationProducts({ limit: 1 });
    assert.equal(first.hasMore, true);
    assert.equal(first.inventory[0].id, productIds[0]);
    assert.deepEqual(first.inventory[0].warehouseStock.map((row) => [row.warehouseId, row.locationBin, row.qty]), [[east, "A-1", 5]]);
    const second = await locationProducts({ page: 2, limit: 1 });
    assert.equal(second.inventory[0].id, productIds[1]);
    assert.equal(second.hasMore, false);
    const { summary } = await locationProducts({ inventorySummary: true, ...metricLocations });
    assert.equal(summary.sku_count, 2);
    assert.equal(Number(summary.physical_on_hand), 12);
    assert.equal(Number(summary.physical_available), 10);
    assert.equal(Number(summary.supplier_available), 0);
    assert.equal(inventoryOwnershipForLocations(first.inventory[0], metricLocations).physicalOnHand, 5);
    assert.equal((await locationProducts({ filters: { ...filters, inventoryAvailability: "out-of-stock" } })).inventory.length, 0);
    assert.equal((await locationProducts({ filters: inventoryWorkspaceFilters(new URLSearchParams({ bin: ":A-1" }), warehouses) })).inventory.length, 2);
    assert.equal((await locationProducts({ filters: inventoryWorkspaceFilters(new URLSearchParams({ bin: `${feed}:A-1` }), warehouses) })).inventory.length, 0);
    assert.equal((await locationProducts({ filters: inventoryWorkspaceFilters(new URLSearchParams({ warehouse: west, bin: `${east}:A-1` }), warehouses) })).inventory.length, 0);
    console.log("Warehouse renames, linked and external POs, and paged physical bin inventory passed.");
  } finally {
    await pool.query("delete from warehouse_audits where audit_id = any($1)", [[oldAudit, externalAudit]]);
    // The PO delete guard also applies in the isolated test database.
    await pool.query("delete from entity_documents where collection = 'warehouses' and entity_id = any($1)", [[east, west, feed]]);
    await pool.query("delete from products where product_id = any($1)", [productIds]);
    await pool.end();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
