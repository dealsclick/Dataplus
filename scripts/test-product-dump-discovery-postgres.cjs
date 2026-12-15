const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { BSON } = require("bson");
const databaseUrl = process.env.DATAPLUS_TEST_DATABASE_URL;
if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith("_test") || !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Use a disposable local database ending in _test.");
}
process.env.DATABASE_URL = databaseUrl;
const db = require("../db");
async function main() {
  const original = { id: "discovery-original", sku: "DISCOVERY-TEST", title: "Keep title", supplier: "Test supplier", ebayListing: { listingId: "keep-listing" } };
  await db.upsertProductsFromState([original]);
  const result = await db.upsertProductsFromState([
    { ...original, id: "different-id", title: "Must not overwrite", ebayListing: {} },
    { id: "discovery-new", sku: "DISCOVERY-NEW", title: "New product", supplier: "Test supplier", barcode: "123456789012" }
  ], { insertOnly: true });
  assert.equal(result.products, 1);
  const rows = await db.readProductsByKeys(["DISCOVERY-TEST", "DISCOVERY-NEW"]);
  assert.equal(rows.length, 2);
  const existing = rows.find((row) => row.sku === original.sku);
  assert.equal(existing.title, "Keep title");
  assert.equal(existing.ebayListing.listingId, "keep-listing");
  assert.equal((await db.upsertProductsFromState(rows, { insertOnly: true })).products, 0);
  const identities = await db.readProductDiscoveryKeys();
  assert(identities.products.some((row) => row.sku === "DISCOVERY-NEW"));
  const matches = await db.readProductDiscoveryMatches([
    { sku: "DISCOVERY-NEW" },
    { sku: "DISCOVERY-CANDIDATE", barcode: "123456789012" }
  ]);
  assert(matches.products.some((row) => row.sku === "DISCOVERY-NEW"));
  assert.deepEqual(await db.readExistingProductSkus(["discovery-new", "missing", "DISCOVERY-NEW"]), ["discovery-new"]);

  const { createCatalogMasterService } = require("../lib/catalog-master-products");
  const scope = { tenantId: "organization-default", companyId: "linq-usa" };
  const service = createCatalogMasterService({ getPool: () => db.getPool() });
  const sourceSku = "DP-FEED-PRIMARY";
  const siblingSku = "DP-FEED-OTHER-SUPPLIER";
  const conflictAlt = "DP-FEED-REVIEW-NEW";
  const standaloneSku = "DP-FEED-SINGLETON";
  const concurrentPair = ["DP-FEED-CONCURRENT-A", "DP-FEED-CONCURRENT-B"];
  const inactiveSku = "DP-FEED-INACTIVE";
  const discontinuedSku = "DP-FEED-DISCONTINUED";
  const originalMaster = {
    id: "feed-primary-product", sku: sourceSku, title: "Keep the original title",
    barcode: "030772082850", mfrPartNumber: "08285", active: true,
    supplier: "RJ Schinner Company", ebayListing: { listingId: "keep-existing-offer" },
  };
  const conflict = [
    { id: "feed-conflict-a", sku: "DP-FEED-REVIEW-A", barcode: "039800016874", mfrPartNumber: "EN92", active: true },
    { id: "feed-conflict-b", sku: "DP-FEED-REVIEW-B", barcode: "039800016874", mfrPartNumber: "EN92", active: true },
  ];
  await db.upsertProductsFromState([originalMaster], { insertOnly: true });
  const originalIdentity = await service.ensure(scope, originalMaster, "test");
  // Preexisting conflicting memberships from before automatic assignment.
  for (const item of conflict) {
    await db.getPool().query("insert into products(product_id,sku,barcode,mfr_part_number,active) values($1,$2,$3,$4,true)",
      [item.id,item.sku,item.barcode,item.mfrPartNumber]);
    await service.ensure(scope, item, "test");
  }
  const conn = { id: "feed-ebay-test", name: "eBay", connected: true };
  await service.read(scope, originalMaster, [conn]);
  await service.saveMerchantSku(scope, originalMaster, conn.id, {
    merchantSku: "PRESERVE-THIS-SKU", status: "live", remoteIds: { listingId: "555" },
  }, "test");
  const fixture = {
    _id: sourceSku, title: "This feed must not overwrite the original title", active: true,
    barcode: "030772082850", mfr_part_number: "08285", supplier: "RJ Schinner Company", supplier_code: "RJS",
  };
  const dump = [
    fixture,
    { ...fixture, _id: siblingSku, supplier: "Zoro", supplier_code: "RZ", barcode: "0030772082850", mfr_part_number: "495-08-28 / 5", uom: "Case", uom_qty: 12 },
    { ...fixture, _id: standaloneSku, barcode: "30039800016851", mfr_part_number: "E 92" },
    { ...fixture, _id: inactiveSku, active: false },
    { ...fixture, _id: discontinuedSku, to_be_discontinued: true },
    { ...fixture, _id: conflictAlt, barcode: "039800016874", mfr_part_number: "E-N 92" },
  ];
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "dataplus-id-feed-test-"));
  const dumpFile = path.join(temp, "fixture.bson");
  const writeFixture = rows => fs.writeFileSync(dumpFile, Buffer.concat(rows.map(row => BSON.serialize(row))));
  const launchImport = (jobId, args) => {
    const result = spawnSync(process.execPath, [path.join(__dirname, "import-product-dump.js"), dumpFile, "--job-id", jobId, ...args], {
      encoding: "utf8", env: { ...process.env, PRODUCT_CATALOG_LOCAL_PATH: path.join(temp, "products.ndjson") },
    });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
  };
  const runImport = (jobId, mode, args = []) => {
    launchImport(jobId, ["--postgres-only", mode, ...args]);
    const artifact = path.join(__dirname, "..", "data", "import-jobs", jobId, "discovery.ndjson");
    const evidence = fs.readFileSync(artifact, "utf8").split("\n").filter(Boolean).map(JSON.parse);
    fs.unlinkSync(artifact);
    fs.rmdirSync(path.dirname(artifact));
    return evidence;
  };
  try {
    const jobId = "test-dp-feed-" + process.pid;
    writeFixture(dump);
    const preview = runImport(jobId + "-preview", "--discovery-only", ["--dry-run"]);
    assert.equal(preview.some(row => row.remoteId), false);
    assert.equal(await db.readProductByKey(siblingSku), null);
    const fast = runImport(jobId, "--discovery-only");
    const assignedSku = fast.find(row => row.status === "remote_id_assigned" && row.sku === siblingSku);
    assert.equal(assignedSku?.remoteId, originalIdentity.masterSku, JSON.stringify(fast));
    assert.notEqual(fast.find(row => row.sku === standaloneSku && row.remoteId)?.remoteId, originalIdentity.masterSku);
    assert.ok(fast.some(row => row.status === "remote_id_review" && row.sourceSkus.includes(conflictAlt)));
    const conflictId = fast.find(row => row.status === "remote_id_assigned" && row.sku === conflictAlt)?.remoteId;
    assert.match(conflictId, /^DP\d+$/);
    for (const item of conflict) assert.notEqual((await service.lookup(scope, { productId: item.id })).masterSku, conflictId);
    const savedGroup = await service.readSupplierGroup(scope, (await db.readProductByKey(siblingSku)).id);
    assert.ok(savedGroup.members.some(row => row.existingProductSku === siblingSku));
    for (const [sku, field, expected] of [[inactiveSku, "active", false], [discontinuedSku, "toBeDiscontinued", true]]) {
      const product = await db.readProductByKey(sku);
      assert.ok(product);
      assert.equal(product[field], expected);
      assert.deepEqual(await service.lookup(scope, { productId: product.id }), { masterSku: originalIdentity.masterSku });
    }
    const storedArchived = [
      { id: "feed-stored-inactive", sku: "DP-FEED-STORED-INACTIVE", active: false },
      { id: "feed-stored-discontinued", sku: "DP-FEED-STORED-DISCONTINUED", active: true, toBeDiscontinued: true },
    ].map(item => ({ ...originalMaster, ...item, ebayListing: undefined }));
    const archivedWrite = await db.upsertProductsFromState(storedArchived, { insertOnly: true, datadumpRemoteIds: true, jobId });
    assert.equal(archivedWrite.remoteIds.newMembers, 2);
    for (const item of storedArchived) {
      assert.deepEqual(await service.lookup(scope, { productId: item.id }), { masterSku: originalIdentity.masterSku });
      const saved = await db.readProductByKey(item.sku);
      assert.equal(saved.active, item.active);
      if (item.toBeDiscontinued) assert.equal(saved.toBeDiscontinued, true);
    }
    const nonDatadump = { id: "stored-manual-inactive", sku: "MANUAL-INACTIVE", active: false, status: "Inactive" };
    await db.upsertProductsFromState([nonDatadump]);
    const manualId = (await service.lookup(scope, { productId: nonDatadump.id })).masterSku;
    assert.match(manualId, /^DP\d+$/);
    await db.upsertProductsFromState([{ ...nonDatadump, active: true, status: "Active" }]);
    assert.deepEqual(await service.lookup(scope, { productId: nonDatadump.id }), { masterSku: manualId });
    assert.equal((await db.readProductByKey(sourceSku)).title, originalMaster.title);
    assert.deepEqual(await service.readMerchantSku(scope, originalMaster.id, conn.id), {
      merchantSku: "PRESERVE-THIS-SKU", remoteIds: { listingId: "555" },
    });
    const replay = runImport(jobId + "-retry", "--discovery-only");
    assert.equal(replay.some(row => row.status === "remote_id_assigned"), false);
    writeFixture([{ ...dump[1], _id: siblingSku + "-PIPELINE" }]);
    const pipeline = runImport(jobId + "-pipeline", "--discover-first");
    assert.equal(pipeline.find(row => row.sku === siblingSku + "-PIPELINE" && row.remoteId)?.remoteId, originalIdentity.masterSku);
    writeFixture([{ ...fixture, _id: inactiveSku }]);
    launchImport(jobId + "-reactivation", ["--inventory"]);
    const reactivated = await db.readProductByKey(inactiveSku);
    assert.equal(reactivated.active, true);
    assert.equal((await service.readSupplierGroup(scope, reactivated.id)).sku, originalIdentity.masterSku);
    await Promise.all(concurrentPair.map((sku, index) => db.upsertProductsFromState([{
      sku, id: `feed-concurrent-${index}`, active: true,
      supplier: `Parallel supplier ${index}`, barcode: "050197054058", mfrPartNumber: index ? "495-P-45" : "",
    }], { insertOnly: true, datadumpRemoteIds: true, jobId })));
    const [left, right] = await Promise.all(concurrentPair.map(async sku => {
      const product = await db.readProductByKey(sku);
      return service.readSupplierGroup(scope, product.id);
    }));
    assert.equal(left.members.length, 2);
    assert.equal(left.sku, right.sku, "concurrent Datadump inserts must reuse a single DP identity");
    const { rows: events } = await db.getPool().query("select detail from catalog_master_events where actor_id='system:datadump-catalog-remote-id'");
    assert.ok(events.some(row => row.detail.jobId === jobId));
  } finally {
    fs.unlinkSync(dumpFile);
    fs.rmdirSync(temp);
  }
  console.log("PostgreSQL discovery insert, retry, SKU conflict and listing preservation passed.");
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => db.closePool());
