const assert = require("node:assert/strict");
const { describe, test, after } = require("node:test");
const XLSX = require("xlsx");
const { addOutboundCarrierUpdates, createAuditRangeExportStore, dateRange, rangeCsv, rangeWorkbook, formatAuditExportTime } = require("../lib/audit-range-export");
const { publicScan } = require("../lib/outbound-audit-store");
const { LEGACY_TENANT, LEGACY_COMPANY } = require("../lib/company-workspaces");

test("rejects invalid calendar ranges and protects CSV literals", () => {
  assert.deepEqual(dateRange("2026-01-01", "2026-12-08"), { from: "2026-01-01", to: "2026-12-08" });
  assert.throws(() => dateRange("2026-02-29", "2026-03-01"));
  assert.throws(() => dateRange("2026-02-02", "2026-02-01"));
  const csv = rangeCsv({ outbound: [{ session: { id: "audit", auditNumber: "=CMD()", operatingDate: "2026-11-10" },
    scans: [{ trackingNumber: "TRACKING", matches: [], evidence: [], liveItems: [] }] }] });
  assert.match(csv, /"'=CMD\(\)"/);
});

const databaseUrl = process.env.AUDIT_EXPORT_TEST_DATABASE_URL;
test("exports one row per tracking number with references, photos, and Eastern time", () => {
  const marketplace = "3001708975196180680";
  const scannedAt = "2026-10-27T20:03:36.912Z";
  const photoLinks = ["https://example.test/first-photo", "https://example.test/second-photo"];
  const firstOrder = { orderId: "order", orderNumber: "1000", channelOrderNumber: marketplace, channel: "TikTok", shipmentId: "shipment-1" };
  const csv = rangeCsv({
    outbound: [
      { session: { auditNumber: "OA-000001", operatingDate: "2026-10-27", warehouseName: "Warehouse", status: "closed" },
        scans: [{ id: "older", trackingNumber: "tracking", scannedAt: "2026-10-27T19:03:36Z",
          evidence: [{ contentUrl: photoLinks[0] }], matches: [firstOrder], liveItems: [], matchStatus: "matched" }] },
      { session: { auditNumber: "OA-000002", operatingDate: "2026-10-27", warehouseName: "Warehouse", status: "closed",
        notes: "First line\nSecond line", closedAt: "2026-12-08T22:51:04Z" },
        scans: [{ id: "latest", trackingNumber: "TRACKING", carrier: "UPS", scannedAt, matchStatus: "multiple",
          evidence: photoLinks.map((contentUrl) => ({ status: "ready", contentUrl })),
          matches: [firstOrder, { orderId: "order-2", orderNumber: "2000", channelOrderNumber: "0001234567890123456", channel: "Temu", shipmentId: "shipment-2" }],
          liveItemScannedCount: 1, liveItemExpectedCount: 2,
          carrierUpdate: { status: "delivered", receivedAt: "2026-10-28T19:00:00Z" },
          liveItems: [{ sku: "SKU", title: "Test item", verificationOnly: true, verificationMatched: true }] },
        { id: "unmatched", trackingNumber: "UNMATCHED", scannedAt, matchStatus: "unmatched", evidence: [], matches: [], liveItems: [] }] },
    ],
    warehouse: [{ id: "warehouse-only", auditNumber: "Warehouse-only fixture" }],
  });
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length, 3);
  const cells = (line) => line.slice(1, -1).split('","');
  const headers = cells(lines[0]);
  assert.equal(headers.length, 29);
  assert.deepEqual(headers.slice(5, 14), ["Tracking number", "Carrier", "Photo URL", "Delivery status",
    "Last carrier update received (ET)", "DataPlus order numbers", "Recorded by", "Recorded at (ET)", "Marketplace order numbers"]);
  const row = Object.fromEntries(cells(lines[1]).map((value, index) => [headers[index], value]));
  assert.equal(row["Tracking number"], "TRACKING");
  assert.equal(row.Carrier, "UPS");
  assert.equal(row["Audit number"], "OA-000002");
  assert.equal(row["DataPlus order numbers"], "1000 | 2000");
  assert.equal(row["Marketplace order numbers"], `${marketplace} | 0001234567890123456`);
  assert.equal(row["Shipment ID"], "shipment-1 | shipment-2");
  assert.equal(row["Photo URL"], photoLinks.join(" | "));
  assert.equal(row["Delivery status"], "Delivered");
  assert.equal(row["Last carrier update received (ET)"], "2026-10-28 3:00:00 PM EDT");
  assert.equal(row["Photo count"], "2");
  assert.equal(row["UPCs scanned"], "1");
  assert.equal(row["UPCs expected"], "2");
  assert.equal(row["Item verification"], "Verified");
  assert.equal(row["Item title"], "Test item");
  assert.equal(row["Audit notes"], "First line Second line");
  assert.equal(row["Recorded at (ET)"], "2026-10-27 4:03:36 PM EDT");
  assert.equal(row["Closed at (ET)"], "2026-12-08 5:51:04 PM EST");
  assert.match(lines[2], /"UNMATCHED"/);
  assert.doesNotMatch(csv, /"File URL"|"Photo URLs"|"Record type"|"Handoff carrier"|Warehouse-only fixture/);
  for (const url of photoLinks) assert.equal(csv.split(url).length - 1, 1);
  assert.doesNotMatch(csv, /20:03:36\.912Z/);
  assert.equal(formatAuditExportTime("2026-12-08T22:51:04Z"), "2026-12-08 5:51:04 PM EST");
});

test("reports detected package carriers independently of the handoff session", () => {
  const speedxTracking = "SPXFFC000000000000000001";
  const packages = [
    { trackingNumber: speedxTracking, carrier: "Any carrier" },
    { trackingNumber: "SAMPLE-UNIUNI-01", carrier: "UniUni" },
    { trackingNumber: "SAMPLE-UNRECOGNIZED", carrier: "Other" },
  ].map((scan) => ({ ...scan, matches: [], evidence: [], liveItems: [] }));
  const csv = rangeCsv({ outbound: [{ session: { auditNumber: "OA-000001", carrier: "Any carrier" }, scans: packages }] });
  assert.match(csv, new RegExp(`"${speedxTracking}","SpeedX".*"https://tracking.speedx.io/\\?trackingNumber=${speedxTracking}"`));
  assert.match(csv, /"SAMPLE-UNIUNI-01","UniUni"/);
  assert.match(csv, /"SAMPLE-UNRECOGNIZED","Unknown"/);
  assert.doesNotMatch(csv, /Any carrier|Handoff carrier/);
});

test("Excel preserves full tracking and order IDs as text and links to public photos", () => {
  const tracking = "9400100000000000000123";
  const marketplace = "0001234567890123456";
  const photo = "https://example.test/public-photo";
  const book = XLSX.read(rangeWorkbook({ outbound: [{
    session: { operatingDate: "2026-10-27", notes: "=CMD()" },
    scans: [{ trackingNumber: tracking, scannedAt: "2026-10-27T20:03:36.912Z", carrier: "USPS",
      matches: [{ orderNumber: "0001000", channelOrderNumber: marketplace }],
      liveItems: [], evidence: [{ contentUrl: photo }], carrierUpdate: { status: "out_for_delivery", receivedAt: "2026-10-28T13:00:00Z" } }],
  }] }), { type: "buffer", cellNF: true });
  assert.deepEqual(book.SheetNames, ["Outbound Packages"]);
  const sheet = book.Sheets["Outbound Packages"];
  assert.equal(sheet["!ref"], "A1:AC2");
  assert.equal(sheet["!autofilter"].ref, sheet["!ref"]);
  assert.equal(sheet.F1.v, "Tracking number");
  assert.equal(sheet.G1.v, "Carrier");
  for (const [column, value] of [["F", tracking], ["K", "0001000"], ["N", marketplace]]) {
    const cell = sheet[`${column}2`];
    assert.equal(cell.t, "s");
    assert.equal(cell.v, value);
    assert.equal(cell.z, "@");
  }
  assert.equal(sheet.G2.v, "USPS");
  assert.equal(sheet.H2.l.Target, photo);
  assert.equal(sheet.I2.v, "Out for delivery");
  assert.equal(sheet.J2.t, "n");
  assert.equal(sheet.J2.w, "2026-10-28 9:00:00 AM EDT");
  assert.equal(sheet.M2.w, "2026-10-27 4:03:36 PM EDT");
  assert.equal(sheet.Z2.t, "s");
  assert.equal(sheet.Z2.v, "=CMD()");
  assert.equal(sheet.Z2.f, undefined);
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
  const scope = { tenantId: LEGACY_TENANT, companyId: LEGACY_COMPANY };
  const pool = db.getPool();
  const store = createAuditRangeExportStore(() => pool, db.initRelationalSchema, scope);
  after(() => pool.end());

  test("exports outbound only, isolates tenants, and preserves existing outbound photo links", async () => {
    await db.initRelationalSchema();
    await pool.query(`insert into outbound_audit_sessions (audit_id,tenant_id,company_id,warehouse_id,started_at) values
      ('out',$1,$2,'wh','2026-12-06T12:00:00Z'),
      ('different-company',$1,'other','wh','2026-12-07T12:00:00Z'),
      ('later',$1,$2,'wh','2026-12-09T12:00:00Z')`, [scope.tenantId, scope.companyId]);
    await pool.query(`insert into outbound_audit_scans (scan_id,audit_id,client_scan_id,tracking_raw,tracking_number,tracking_normalized) values
      ('scan','out','client','1Z1111111111111111','1Z1111111111111111','1Z1111111111111111')`);
    await pool.query(`insert into outbound_audit_evidence (evidence_id,audit_id,scan_id,tenant_id,company_id,status,storage_key) values
      ('photo','out','scan',$1,$2,'ready','out/scan/photo.jpg')`, [scope.tenantId, scope.companyId]);
    const shipments = [
      { order_id: "carrier-verified", company: scope.companyId, tracking: "1Z1111111111111111",
        shipment: { id: "shipment", carrierDeliveryStatus: "delivered", carrierStatusReceivedAt: "2026-12-08T22:51:04Z",
          trackingStatus: "delivered", trackingRefreshError: "Later check failed" } },
      { order_id: "carrier-cross-company", company: "other", tracking: "1Z1111111111111111",
        shipment: { id: "shipment", carrierDeliveryStatus: "out_for_delivery", carrierStatusReceivedAt: "2026-12-09T22:51:04Z" } },
      { order_id: "carrier-legacy", company: scope.companyId, tracking: "1Z2222222222222222",
        shipment: { id: "shipment", carrierTrackingSource: "ups_api", carrierStatus: "Out for delivery", trackingStatus: "in_transit" } },
      { order_id: "carrier-legacy-failure", company: scope.companyId, tracking: "1Z3333333333333333",
        shipment: { id: "shipment", carrierTrackingSource: "ups_api", trackingStatus: "in_transit", trackingRefreshError: "Check failed" } },
      { order_id: "marketplace-only", company: scope.companyId, tracking: "1Z4444444444444444",
        shipment: { id: "shipment", trackingStatus: "delivered" } },
      { order_id: "temu-delivery", company: scope.companyId, tracking: "SPXFFC000000000000001", provider: "temu",
        shipment: { id: "shipment", trackingNumber: "SPXFFC000000000000001", trackingStatus: "awaiting_pickup" } },
    ];
    await pool.query(`insert into order_records (order_id, tenant_id, company_id, raw)
      select item.order_id, $2, item.company, jsonb_build_object('shipments', jsonb_build_array(item.shipment))
      from jsonb_to_recordset($1::jsonb) as item(order_id text, company text, shipment jsonb)`, [JSON.stringify(shipments), scope.tenantId]);
    await pool.query(`insert into order_shipment_tracking (order_id, shipment_id, tracking_number, tracking_checked_at, provider)
      select item.order_id, 'shipment', item.tracking, '2026-12-09T15:00:00Z', coalesce(item.provider, 'ups')
      from jsonb_to_recordset($1::jsonb) as item(order_id text, tracking text, provider text)`, [JSON.stringify(shipments)]);
    const temuTracking = shipments.at(-1).tracking;
    const temuUpdate = { status: "delivered", eventAt: "2026-12-08T14:10:00Z", receivedAt: "2026-12-09T18:00:00Z" };
    assert.equal(await db.saveTemuShipmentDeliveryUpdate("temu-delivery", "shipment", temuTracking, temuUpdate.receivedAt, temuUpdate), true);
    assert.equal(await db.saveTemuShipmentDeliveryUpdate("temu-delivery", "shipment", "different", "2026-12-09T19:00:00Z",
      { ...temuUpdate, status: "in_transit", eventAt: "2026-12-09T14:10:00Z" }), false);
    assert.equal(await db.saveTemuShipmentDeliveryUpdate("temu-delivery", "shipment", temuTracking, "2026-12-09T19:00:00Z",
      { ...temuUpdate, status: "in_transit", eventAt: "2026-12-07T14:10:00Z" }), false);
    const preview = { outbound: [{ scans: shipments.slice(2).map(({ tracking }) => ({ trackingNumber: tracking })) }] };
    await addOutboundCarrierUpdates(pool, preview, scope);
    assert.deepEqual(preview.outbound[0].scans.map(({ carrierUpdate }) => carrierUpdate), [
      { status: "out_for_delivery", receivedAt: "2026-12-09T15:00:00.000Z" },
      { status: "in_transit", receivedAt: "" },
      undefined,
      { status: "delivered", receivedAt: "2026-12-09T18:00:00Z", source: "Temu" },
    ]);
    await pool.query(`insert into warehouse_audits (audit_id,created_at,audit_payload) values
      ('in','2026-12-08T04:59:59Z','{"reason":"purchase_order_receipt","receivingDocuments":[{"id":"document","storageKey":"test.pdf","mimeType":"application/pdf"}]}'),
      ('prior','2026-12-07T04:59:59Z','{}'),('next','2026-12-08T05:00:00Z','{}')`);
    await pool.query(`insert into warehouse_audit_lines (audit_id,line_id,sku,line_payload) values ('in','line','SKU-1','{"countedQty":0}')`);
    await pool.query(`insert into warehouse_audit_media (audit_id,line_id,encoded_content) values ('in','line','ZmFrZQ==')`);
    const input = { from: "2026-12-07", to: "2026-12-07" };
    const settings = { origin: "https://example.test", actor: "Test" };
    await assert.rejects(() => store.create({ ...scope, companyId: "other" }, input, settings), { statusCode: 403 });
    const shared = await store.create(scope, input, settings);
    assert.equal(shared.auditCount, 1);
    assert.equal((await store.list(scope)).length, 1);
    const csvToken = new URL(shared.csvUrl).pathname.split("/").at(-2);
    const report = await store.report(csvToken);
    assert.deepEqual(report.outbound.map((audit) => audit.session.id), ["out"]);
    assert.equal(report.warehouse, undefined);
    assert.deepEqual(report.outbound[0].scans[0].carrierUpdate, { status: "delivered", receivedAt: "2026-12-08T22:51:04.000Z" });
    const stored = (await pool.query("select audit_count, payload from audit_range_exports where export_id=$1", [shared.id])).rows[0];
    assert.equal(stored.audit_count, 1);
    assert.equal(stored.payload.warehouse, undefined);
    const photo = report.outbound[0].scans[0].evidence[0].contentUrl;
    const photoToken = new URL(photo).pathname.split("/").at(-1);
    assert.equal(await store.report(photoToken), null);
    assert.equal(await store.asset(csvToken), null);
    assert.equal((await store.asset(photoToken)).kind, "outbound");
    assert.equal((await pool.query("select count(*)::int as count from audit_range_export_assets where export_id=$1", [shared.id])).rows[0].count, 1);

    await pool.query("update audit_range_exports set audit_count=2, payload=$2::jsonb where export_id=$1",
      [shared.id, JSON.stringify({ ...stored.payload, timeZones: { ...stored.payload.timeZones, warehouse: "America/New_York" }, warehouse: [{ id: "in" }] })]);
    assert.equal((await store.list(scope))[0].auditCount, 1);
    assert.deepEqual(await store.report(csvToken), report);
    assert.equal((await store.asset(photoToken)).kind, "outbound");
    if (process.env.AUDIT_EXPORT_FIXTURE_ORIGIN) {
      const origin = process.env.AUDIT_EXPORT_FIXTURE_ORIGIN;
      const response = await fetch(`${origin}${new URL(shared.jsonUrl).pathname}`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control"), /no-store/);
      assert.deepEqual(await response.json(), report);
      const csvResponse = await fetch(`${origin}${new URL(shared.csvUrl).pathname}`);
      assert.match(csvResponse.headers.get("content-disposition"), /outbound-audits-/);
      assert.equal((await csvResponse.text()).split(photo).length - 1, 1);
      const xlsxPath = `${origin}${new URL(shared.xlsxUrl).pathname}`;
      const xlsxResponse = await fetch(xlsxPath);
      assert.equal(xlsxResponse.status, 200);
      assert.match(xlsxResponse.headers.get("content-type"), /spreadsheetml/);
      assert.match(xlsxResponse.headers.get("content-disposition"), /outbound-audits-.*\.xlsx/);
      const downloaded = XLSX.read(Buffer.from(await xlsxResponse.arrayBuffer()), { type: "buffer" }).Sheets["Outbound Packages"];
      assert.equal(downloaded.F2.v, "1Z1111111111111111");
      assert.equal(downloaded.H2.l.Target, photo);
      assert.equal(downloaded.I2.v, "Delivered");
      assert.equal(downloaded.J2.w, "2026-12-08 5:51:04 PM EST");
      const xlsxHead = await fetch(xlsxPath, { method: "HEAD" });
      assert.equal(xlsxHead.status, 200);
      assert.equal((await xlsxHead.arrayBuffer()).byteLength, 0);
      const imageResponse = await fetch(`${origin}${new URL(photo).pathname}`);
      assert.equal(imageResponse.status, 200);
      assert.equal(await imageResponse.text(), "fake");
      assert.equal((await fetch(`${origin}/api/warehouse/audit-range-exports`)).status, 401);
    }
    await pool.query("update audit_range_exports set expires_at=now() where export_id=$1", [shared.id]);
    assert.equal(await store.report(csvToken), null);
    assert.equal(await store.asset(photoToken), null);
    assert.equal(await store.revoke(scope, shared.id), true);
    assert.equal((await pool.query("select count(*)::int as count from audit_range_export_assets where export_id=$1", [shared.id])).rows[0].count, 0);
  });
});
