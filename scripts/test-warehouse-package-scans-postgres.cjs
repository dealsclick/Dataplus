
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { gs1CheckDigit, warehousePackBarcodeKey } = require("../lib/barcode-identifiers");

const database = new URL(process.env.DATAPLUS_TEST_DATABASE_URL || "http://invalid");
if (database.protocol !== "postgresql:" || !["localhost", "127.0.0.1"].includes(database.hostname) || !database.pathname.endsWith("_test")) {
  throw new Error("Set DATAPLUS_TEST_DATABASE_URL to an isolated local PostgreSQL database ending in _test.");
}
process.env.DATABASE_URL = database.href;
const db = require("../db");

async function main() {
  await db.initRelationalSchema();
  const pool = db.getPool();
  const auditId = crypto.randomUUID();
  const itemId = crypto.randomUUID();
  const otherItemId = crypto.randomUUID();
  const digits = "1" + String(crypto.randomInt(1_000_000_000_000)).padStart(12, "0");
  const gtin = digits + gs1CheckDigit(digits);
  assert.equal(warehousePackBarcodeKey("]C101" + gtin), gtin);
  assert.equal(warehousePackBarcodeKey("036000291452"), "00036000291452");
  assert.equal(warehousePackBarcodeKey("036000291453"), "");

  const item = { productId: itemId, sku: "TEST-EACH", locationBin: "A1", uom: "EA", casePack: 1, barcode: "036000291452" };
  const line = { ...item, quantity: 24, user: "Fixture operator", line: item };
  const pack = { clientScanId: "case", count: 2, uom: "CS", unitsPerPack: 12, masterBarcode: gtin };
  const pick = { ...pack, clientScanId: "each", count: 3, uom: "EA", unitsPerPack: 1, masterBarcode: "" };

  try {
    await pool.query("insert into warehouse_audits (audit_id, status) values ($1, 'in_progress')", [auditId]);
    const results = await Promise.all([
      db.applyWarehouseAuditScan(auditId, { ...line, packageScan: pack }),
      db.applyWarehouseAuditScan(auditId, { ...line, packageScan: pack })
    ]);
    assert.equal(results.filter((result) => result.duplicatePackageScan).length, 1);
    const each = await db.applyWarehouseAuditScan(auditId, { ...line, quantity: 3, packageScan: pick });
    assert.equal(each.countedQty, 27);
    assert.equal(each.uom, "EA");
    assert.equal(each.lastPackageScan.uom, "EA");
    assert.deepEqual(await db.readWarehousePackBarcode(gtin), { productId: itemId, uom: "CS", unitsPerPack: 12 });

    await assert.rejects(db.applyWarehouseAuditScan(auditId, {
      ...line, productId: otherItemId, sku: "OTHER", line: { ...item, productId: otherItemId, sku: "OTHER" },
      packageScan: { ...pack, clientScanId: "conflict" }
    }), /already linked/);
    const evidence = await pool.query("select client_scan_id, evidence from warehouse_audit_package_scans where audit_id = $1 order by client_scan_id", [auditId]);
    assert.deepEqual(evidence.rows.map((row) => row.client_scan_id), ["case", "each"]);
    assert.equal(evidence.rows[0].evidence.pieces, 24);
    assert.equal(evidence.rows[0].evidence.uom, "CS");
    await pool.query("update warehouse_audits set status = 'closed' where audit_id = $1", [auditId]);
    await assert.rejects(db.applyWarehouseAuditScan(auditId, { ...line, packageScan: { ...pack, clientScanId: "closed" } }), /closed/);
    console.log("Pack and each counts, barcode reuse, concurrent retries, and rollback on a conflict passed.");
  } finally {
    await pool.query("delete from warehouse_audits where audit_id = $1", [auditId]);
    await pool.query("delete from warehouse_pack_barcodes where gtin = $1", [gtin]);
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
