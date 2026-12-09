const assert = require("node:assert/strict");
const { describe, test, after } = require("node:test");
const { createAuditRangeExportStore, dateRange, rangeCsv, formatAuditExportTime } = require("../lib/audit-range-export");
const { publicScan } = require("../lib/outbound-audit-store");

test("rejects invalid calendar ranges and protects CSV literals", () => {
  assert.deepEqual(dateRange("2026-01-01", "2026-12-08"), { from: "2026-01-01", to: "2026-12-08" });
  assert.throws(() => dateRange("2026-02-29", "2026-03-01"));
  assert.throws(() => dateRange("2026-02-02", "2026-02-01"));
  const csv = rangeCsv({ outbound: [], warehouse: [{ id: "audit", auditNumber: "=CMD()", auditDate: "2026-11-10", lines: [], receivingDocuments: [] }] });
  assert.match(csv, /"'=CMD\(\)"/);
});

const databaseUrl = process.env.AUDIT_EXPORT_TEST_DATABASE_URL;
test("exports separate marketplace order references, detailed scan rows, and Eastern time", () => {
  const marketplace = "3001708975196180680";
  const scannedAt = "2026-10-27T20:03:36.912Z";
  const csv = rangeCsv({
    outbound: [{
      session: { auditNumber: "OA-000001", operatingDate: "2026-10-27", warehouseName: "Warehouse", status: "closed" },
      scans: [{ id: "scan", trackingNumber: "TRACKING", carrier: "UPS", scannedAt, evidence: [],
        matches: [{ orderId: "order", orderNumber: "1000", channelOrderNumber: marketplace, channel: "TikTok" }],
        liveItems: [{ clientScanId: "item", sku: "SKU", barcode: "001234567890", scannedAt, verificationOnly: true, verificationMatched: true }] }],
    }],
    warehouse: [],
  });
  assert.match(csv, /"DataPlus order numbers".*"Marketplace order numbers"/);
  assert.match(csv, /"Package","scan","TRACKING","UPS","1000".*"2026-10-27 4:03:36 PM EDT".*"3001708975196180680","TikTok"/);
  assert.match(csv, /"Order match","order","TRACKING","UPS","1000"/);
  assert.match(csv, /"Scanned UPC","item","TRACKING","UPS","","SKU","001234567890".*"Verified"/);
  assert.doesNotMatch(csv, /20:03:36\.912Z/);
  assert.equal(formatAuditExportTime("2026-12-08T22:51:04Z"), "2026-12-08 5:51:04 PM EST");
});

test("package reads preserve marketplace references in current and historical matches", () => {
  const matches = publicScan({ order_matches: [
    { orderNumber: "1000", channelOrderNumber: "1000", marketplaceOrderId: "unused" },
    { orderNumber: "2000", marketplaceOrderNumber: "0001234567890123456" },
    { orderNumber: "3000", marketplaceOrderId: "0002234567890123456" },
    { orderNumber: "4000" },
  ] }).matches;
  assert.deepEqual(matches.map((match) => match.channelOrderNumber), ["1000", "0001234567890123456", "0002234567890123456", ""]);
});

describe("isolated PostgreSQL audit export", { skip: !databaseUrl }, () => {
  const database = new URL(databaseUrl);
  assert.ok(["127.0.0.1", "localhost"].includes(database.hostname) && database.pathname.endsWith("_audit_export_test"));
  process.env.DATABASE_URL = databaseUrl;
  const db = require("../db");
  const scope = { tenantId: "demo-tenant", companyId: "demo-company" };
  const pool = db.getPool();
  const store = createAuditRangeExportStore(() => pool, db.initRelationalSchema, scope);
  after(() => pool.end());

  test("includes date boundaries, isolate tenants, protect individual images, and revoke all links", async () => {
    await db.initRelationalSchema();
    await pool.query(`insert into outbound_audit_sessions (audit_id,tenant_id,company_id,warehouse_id,started_at) values
      ('out','demo-tenant','demo-company','wh','2026-12-06T12:00:00Z'),
      ('different-company','demo-tenant','other','wh','2026-12-07T12:00:00Z'),
      ('later','demo-tenant','demo-company','wh','2026-12-09T12:00:00Z')`);
    await pool.query(`insert into outbound_audit_scans (scan_id,audit_id,client_scan_id,tracking_raw,tracking_number,tracking_normalized) values
      ('scan','out','client','1Z1111111111111111','1Z1111111111111111','1Z1111111111111111')`);
    await pool.query(`insert into outbound_audit_evidence (evidence_id,audit_id,scan_id,tenant_id,company_id,status,storage_key) values
      ('photo','out','scan','demo-tenant','demo-company','ready','out/scan/photo.jpg')`);
    await pool.query(`insert into warehouse_audits (audit_id,created_at,audit_payload) values
      ('in','2026-12-08T04:59:59Z','{"reason":"purchase_order_receipt","receivingDocuments":[{"id":"document","storageKey":"test.pdf","mimeType":"application/pdf"}]}'),
      ('prior','2026-12-07T04:59:59Z','{}'),('next','2026-12-08T05:00:00Z','{}')`);
    await pool.query(`insert into warehouse_audit_lines (audit_id,line_id,sku,line_payload) values ('in','line','SKU-1','{"countedQty":0}')`);
    await pool.query(`insert into warehouse_audit_media (audit_id,line_id,encoded_content) values ('in','line','ZmFrZQ==')`);
    const input = { from: "2026-12-07", to: "2026-12-07" };
    const settings = { origin: "https://example.test", actor: "Test" };
    await assert.rejects(() => store.create({ ...scope, companyId: "other" }, input, settings), { statusCode: 403 });
    const shared = await store.create(scope, input, settings);
    assert.equal(shared.auditCount, 2);
    assert.equal((await store.list(scope)).length, 1);
    const csvToken = new URL(shared.csvUrl).pathname.split("/").at(-2);
    const report = await store.report(csvToken);
    assert.deepEqual(report.outbound.map((audit) => audit.session.id), ["out"]);
    assert.deepEqual(report.warehouse.map((audit) => audit.id), ["in"]);
    assert.equal(report.warehouse[0].auditDate, "2026-12-07");
    assert.equal(report.warehouse[0].lines[0].countedQty, 0);
    const document = report.warehouse[0].receivingDocuments[0];
    assert.equal(document.storageKey, undefined);
    const photos = [report.outbound[0].scans[0].evidence[0].contentUrl, report.warehouse[0].lines[0].photos[0].url, document.url];
    const photoTokens = photos.map((photo) => new URL(photo).pathname.split("/").at(-1));
    assert.equal(new Set(photoTokens).size, 3);
    assert.equal(await store.report(photoTokens[0]), null);
    assert.equal(await store.asset(csvToken), null);
    assert.equal((await store.asset(photoTokens[0])).kind, "outbound");
    assert.equal((await store.asset(photoTokens[1])).kind, "warehouse");
    assert.equal((await store.asset(photoTokens[2])).kind, "attachment");
    assert.match(rangeCsv(report), /SKU-1/);
    assert.match(rangeCsv(report), /Receiving document/);
    if (process.env.AUDIT_EXPORT_FIXTURE_ORIGIN) {
      const origin = process.env.AUDIT_EXPORT_FIXTURE_ORIGIN;
      const response = await fetch(`${origin}${new URL(shared.jsonUrl).pathname}`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control"), /no-store/);
      assert.equal((await response.json()).warehouse[0].id, "in");
      const imageResponse = await fetch(`${origin}${new URL(photos[1]).pathname}`);
      assert.equal(imageResponse.status, 200);
      assert.equal(await imageResponse.text(), "fake");
      assert.equal((await fetch(`${origin}/api/warehouse/audit-range-exports`)).status, 401);
    }
    await pool.query("update audit_range_exports set expires_at=now() where export_id=$1", [shared.id]);
    assert.equal(await store.report(csvToken), null);
    assert.equal(await store.asset(photoTokens[0]), null);
    assert.equal(await store.revoke(scope, shared.id), true);
    assert.equal((await pool.query("select count(*)::int as count from audit_range_export_assets where export_id=$1", [shared.id])).rows[0].count, 0);
  });
});
