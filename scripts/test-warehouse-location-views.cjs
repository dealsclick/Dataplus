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
  const receiptEventIds = [];
  try {
    for (const warehouse of warehouses) {
      await pool.query("insert into entity_documents (collection, entity_id, data) values ('warehouses', $1, $2)", [warehouse.id, warehouse]);
    }
    const receipts = [{ id: "other", items: [{ qtyReceived: 3, locationBin: "WRONG" }] }, { id: "posted", items: [
      { qtyReceived: 5, locationBin: "a1b" }, { qtyReceived: 2, locationBin: "B-2" }, { qtyReceived: 0, locationBin: "EMPTY" }
    ] }];
    await pool.query("insert into purchase_order_records (po_id, po_number, raw) values ($1, $2, $3)", [po, poNumber, { receipts }]);
    await db.saveWarehouseAudit({ id: oldAudit, warehouseId: east, warehouseName: `Staten Island 2 ${key}`, status: "completed", reason: "purchase_order_receipt", linkedPurchaseOrderId: po, disposition: { receiptId: "posted" }, lines: [{ locationBin: "STAGING", countedQty: 7 }] });
    await db.saveWarehouseAudit({ id: externalAudit, warehouseId: `${key}-retired`, warehouseName: `Retired location ${key}`, externalPurchaseOrderNumber: `EXT-${key}`, lines: [
      { locationBin: "a1b", countedQty: 1 }, { locationBin: " A1B ", countedQty: 2 },
      { locationBin: " C-3 ", countedQty: "3" }, { locationBin: "EMPTY", countedQty: 0 },
      { locationBin: "SKIPPED", countedQty: 2, reviewStatus: "excluded" }, { countedQty: 2 }
    ] });
    const results = await db.listWarehouseAuditsPage({ warehouse: warehouses[0].name });
    assert.equal(results.total, 1);
    assert.equal(results.audits[0].warehouseName, warehouses[0].name);
    assert.equal(results.audits[0].linkedPurchaseOrderNumber, poNumber);
    assert.equal(results.audits[0].lineCount, 1);
    assert.deepEqual(results.audits[0].receivedBins, ["A1B", "B-2"]);
    assert.equal((await db.listWarehouseAuditsPage({ search: poNumber })).audits[0].id, oldAudit);
    assert.equal((await db.listWarehouseAuditsPage({ search: warehouses[0].name })).total, 1);
    const external = (await db.listWarehouseAuditsPage({ search: `EXT-${key}` })).audits[0];
    assert.equal(external.warehouseName, `Retired location ${key}`);
    assert.equal(external.lineCount, 6);
    assert.deepEqual(external.receivedBins, ["A1B", "C-3"]);
    assert.equal((await db.readWarehouseAudit(oldAudit)).warehouseName, warehouses[0].name);
    assert.equal((await db.readWarehouseAudits()).find((audit) => audit.id === oldAudit).warehouseName, warehouses[0].name);
    assert.equal((await pool.query("select audit_payload->>'warehouseName' as name from warehouse_audits where audit_id = $1", [oldAudit])).rows[0].name, `Staten Island 2 ${key}`);

    const assignments = [
      [[east, "A1B", 5, 2], [west, "A1B", 30, 0]],
      [[east, "B-2", 7, 0]],
      [[west, "A1B", 9, 0]],
      [[feed, "A1B", 900, 0]]
    ];
    for (const [index, id] of productIds.entries()) {
      const stock = assignments[index];
      const raw = { hazardous: index === 1, warehouseStock: stock.map(([warehouseId, locationBin]) => ({ warehouseId, locationBin })) };
      await pool.query("insert into products (product_id, sku, title, cost, raw) values ($1, $1, $1, 2, $2)", [id, raw]);
      for (const [location, , qty, reserved] of stock) {
        await pool.query("insert into inventory_levels (product_id, location_key, on_hand, available, reserved) values ($1, $2, $3, $4, $5)", [id, location, qty, qty - reserved, reserved]);
      }
    }
    const validDate = "2026-10-01T10:00:00.000Z";
    for (const [warehouseId, locationBin, type, quantityChange, createdAt] of [
      [east, "a1b", "po_receipt", 5, validDate],
      [west, "A1B", "po_receipt", 30, "2026-11-02T10:00:00.000Z"],
      [east, "WRONG", "manual_receipt", 1, "2026-11-03T10:00:00.000Z"],
      [east, "A1B", "warehouse_audit", 7, "2026-11-04T10:00:00.000Z"],
      [east, "A1B", "manual_receipt", -5, "2026-11-05T10:00:00.000Z"]
    ]) {
      const id = crypto.randomUUID();
      receiptEventIds.push(id);
      await pool.query("insert into entity_documents (collection, entity_id, data) values ('inventoryLedger', $1, $2)", [id, { sku: productIds[0], warehouseId, locationBin, type, quantityChange, createdAt }]);
    }
    const params = new URLSearchParams([["bin", `${east}:a1b`], ["bin", `${east}:B-2`]]);
    const filters = inventoryWorkspaceFilters(params, warehouses);
    const metricLocations = inventoryMetricLocationKeys(filters, warehouses);
    const locationProducts = (options = {}) => db.listProducts({ filters, fastPage: true, includeInventoryLevels: true, includeInventoryBreakdown: true, includeLastReceived: true, ...options });
    const first = await locationProducts({ limit: 1 });
    assert.equal(first.hasMore, true);
    assert.equal(first.inventory[0].id, productIds[0]);
    assert.deepEqual(first.inventory[0].warehouseStock.map((row) => [row.warehouseId, row.locationBin, row.qty]), [[east, "A1B", 5]]);
    assert.equal(first.inventory[0].lastReceivedAt, validDate);
    const second = await locationProducts({ page: 2, limit: 1 });
    assert.equal(second.inventory[0].id, productIds[1]);
    assert.equal(second.inventory[0].lastReceivedAt, "");
    assert.equal(second.hasMore, false);
    const { summary } = await locationProducts({ inventorySummary: true, ...metricLocations });
    assert.equal(summary.sku_count, 2);
    assert.equal(Number(summary.physical_on_hand), 12);
    assert.equal(Number(summary.physical_available), 10);
    assert.equal(Number(summary.supplier_available), 0);
    assert.equal(inventoryOwnershipForLocations(first.inventory[0], metricLocations).physicalOnHand, 5);
    assert.equal((await locationProducts({ filters: { ...filters, inventoryAvailability: "out-of-stock" } })).inventory.length, 0);
    assert.equal((await locationProducts({ filters: inventoryWorkspaceFilters(new URLSearchParams({ bin: ":A1B" }), warehouses) })).inventory.length, 2);
    assert.equal((await locationProducts({ filters: inventoryWorkspaceFilters(new URLSearchParams({ bin: `${feed}:A1B` }), warehouses) })).inventory.length, 0);
    assert.equal((await locationProducts({ filters: inventoryWorkspaceFilters(new URLSearchParams({ warehouse: west, bin: `${east}:A1B` }), warehouses) })).inventory.length, 0);
    console.log("Warehouse renames, received bins, linked and external POs, and paged physical bin inventory with receipt history passed.");
  } finally {
    await pool.query("delete from warehouse_audits where audit_id = any($1)", [[oldAudit, externalAudit]]);
    // The PO delete guard also applies in the isolated test database.
    await pool.query("delete from entity_documents where collection = 'warehouses' and entity_id = any($1)", [[east, west, feed]]);
    await pool.query("delete from entity_documents where collection = 'inventoryLedger' and entity_id = any($1)", [receiptEventIds]);
    await pool.query("delete from products where product_id = any($1)", [productIds]);
    await pool.end();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
