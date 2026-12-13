const test = require("node:test");
const assert = require("node:assert/strict");
const { Pool } = require("pg");
const { createCatalogMasterHttp } = require("../lib/catalog-master-http");
const { ensureProductChannelSyncSchema, recordProductChannelSync, readProductChannelSync, readTemuListingSnapshot } = require("../lib/product-channel-sync");
const {
  createCatalogMasterService,
  normalizeGtin,
  normalizeMpn,
  deriveExistingListingIdentity,
  merchantSkuExportFields,
  expandChannelAccounts,
} = require("../lib/catalog-master-products");

test("identifier normalization ignores supplier formatting without using brand", () => {
  assert.equal(normalizeGtin("030-772 082850"), "030772082850");
  assert.equal(normalizeMpn(" 08-28 / 5 "), "08285");
  assert.equal(normalizeGtin("123"), "");
});
test("existing listings keep their Merchant SKU while new listings default to the DP master SKU", () => {
  const existing = deriveExistingListingIdentity({ sku: "BUS76655RJS", ebayListing: { merchantSku: "BUS76655RJS", listingId: "123" } }, { id: "ebay", name: "eBay" }, "DP10000");
  assert.equal(existing.merchantSku, "BUS76655RJS");
  assert.equal(existing.mappingSource, "existing-detected");
  const next = deriveExistingListingIdentity({ sku: "BUS76655RJS" }, { id: "temu", name: "Temu" }, "DP10000");
  assert.equal(next.merchantSku, "DP10000");
  assert.equal(next.mappingSource, "new-master-default");
});

test("multiple Temu shops become separate accounts and retain account-specific Merchant SKUs", () => {
  const accounts = expandChannelAccounts([
    { id: "temu", name: "Temu", connected: true, status: "active", settings: { channelEnabled: true } },
  ], { temuAccounts: [
    { id: "temu-main", label: "DealsClick", mallId: "mall-1", configured: true },
    { id: "temu-second", label: "Second LLC", mallId: "mall-2", configured: true },
  ] });
  assert.deepEqual(accounts.map((account) => [account.id, account.externalAccount]), [
    ["temu-main", "DealsClick"],
    ["temu-second", "Second LLC"],
  ]);
  const product = {
    sku: "BUS76655RJS",
    temuListings: {
      "temu-main": { merchantSku: "BUS76655RJS", goodsId: "goods-1", skuId: "sku-1", status: "live" },
      "temu-second": { merchantSku: "BUS512845653RZ", goodsId: "goods-2", skuId: "sku-2", status: "live" },
    },
  };
  const main = deriveExistingListingIdentity(product, accounts[0], "DP10000");
  const second = deriveExistingListingIdentity(product, accounts[1], "DP10000");
  assert.equal(main.merchantSku, "BUS76655RJS");
  assert.equal(main.remoteIds.productId, "goods-1");
  assert.equal(second.merchantSku, "BUS512845653RZ");
  assert.equal(second.remoteIds.sellerSkuId, "sku-2");
  assert.equal(second.mappingSource, "existing-detected");
  const oneShop = {
    sku: product.sku,
    temuSku: "UNSCOPED-SKU",
    temuProductId: "unscoped-id",
    temuListing: { accountId: "temu-main", merchantSku: "MAIN-SKU", goodsId: "main-id" },
  };
  assert.equal(deriveExistingListingIdentity(oneShop, accounts[0], "DP10000").merchantSku, "MAIN-SKU");
  const other = deriveExistingListingIdentity(oneShop, accounts[1], "DP10000");
  assert.equal(other.merchantSku, "DP10000");
  assert.deepEqual(other.remoteIds, {});
  assert.equal(other.detectedExisting, false);
});

test("exports use channel Merchant SKU fields and disambiguate multiple accounts", () => {
  assert.deepEqual(merchantSkuExportFields([
    { channel: "eBay", account: "Main", merchantSku: "BUS76655RJS" },
    { channel: "Amazon", account: "Main", merchantSku: "DP10000" },
  ]), { Ebay_merchant_sku: "BUS76655RJS", Amazon_merchant_sku: "DP10000" });
  assert.deepEqual(merchantSkuExportFields([
    { channel: "Temu", account: "DealsClick", merchantSku: "BUS76655RJS" },
    { channel: "Temu", account: "Second LLC", merchantSku: "DP10000" },
  ]), { Temu_Dealsclick_merchant_sku: "BUS76655RJS", Temu_SecondLlc_merchant_sku: "DP10000" });
});

test("Temu observations verify the exact goods and SKU even when an account has not saved the SKU ID yet", async () => {
  const goods = { goodsId: "42", goodsStatus: "ACTIVE", goodsStatusChangeTime: 1760000000000,
    skuInfoList: [{ skuId: 11, skuSn: "STORE-A-12", stock: 0, specList: [{ parentSpecName: "Quantity", specName: "Pack of 12" }] }] };
  const calls = [];
  const request = async (name, body) => {
    calls.push([name, body]);
    if (name === "temu.local.goods.list.retrieve") return { success: true, result: { goodsList: [goods] } };
    assert.equal(name, "bg.local.goods.sku.list.price.query");
    return { success: true, result: { openapiGoodsSupplierPriceDTOList: [{ goodsId: 42, openapiSkuSupplierPriceDTOList: [
      { skuId: 11, supplierPrice: { amount: "54.12", currency: "USD" } },
      { skuId: 12, supplierPrice: { amount: "99.00", currency: "USD" } },
    ] }] } };
  };
  const snapshot = await readTemuListingSnapshot(request, { goodsId: "42", merchantSku: "STORE-A-12" });
  assert.deepEqual(calls, [
    ["temu.local.goods.list.retrieve", { goodsSearchType: "ALL", outSkuSnList: ["STORE-A-12"], pageSize: 10 }],
    ["bg.local.goods.sku.list.price.query", { querySupplierPriceBaseList: [{ goodsId: 42, skuIdList: [11] }] }],
  ]);
  assert.equal(snapshot.status, "active");
  assert.equal(snapshot.currentQuantity, 0);
  assert.equal(snapshot.unitsPerPack, 12);
  assert.deepEqual(snapshot.currentPrice, { amount: 54.12, currency: "USD" });
  assert.equal(snapshot.skuId, "11");
  assert.ok(snapshot.checkedAt);
  assert.equal(snapshot.inventorySent, undefined);
  await assert.rejects(readTemuListingSnapshot(request, { goodsId: "42", skuId: "12", merchantSku: "STORE-A-12" }), /exact listing/);
});

const connectionString = process.env.CATALOG_MASTER_TEST_DATABASE_URL;

test("catalog lookup and supplier group routes load without touching channel connections", async () => {
  const scope = { tenantId: "organization-default", companyId: "linq-usa" };
  const calls = [];
  const replies = [];
  const handle = createCatalogMasterHttp({
    service: {
      lookup: async (requestScope, key) => {
        calls.push({ scope: requestScope, key });
        return key.masterSku ? { masterSku: "DP10000", primarySku: "BUS76655RJS" } : { masterSku: "DP10000" };
      },
      readSupplierGroup: async (requestScope, productId) => {
        calls.push({ scope: requestScope, key: { productId, suppliers: true } });
        return { sku: "DP10000", members: [{ supplier: "Zoro", supplierSku: "G512845653" }] };
      },
    },
    readProduct: () => assert.fail("Catalog lookup must not use the operational product resolver"),
    readConnections: () => assert.fail("Catalog lookup must not load or write channel connections"),
    sendJson: (_res, status, body) => replies.push({ status, body }),
    scope,
  });
  await handle({ method: "GET" }, {}, new URL("https://dataplus.test/api/catalog/master-products/dp10000/lookup"));
  await handle({ method: "GET" }, {}, new URL("https://dataplus.test/api/catalog/master-products/p2/identity"));
  await handle({ method: "GET" }, {}, new URL("https://dataplus.test/api/catalog/master-products/p2/suppliers"));
  assert.deepEqual(calls, [{ scope, key: { masterSku: "dp10000" } }, { scope, key: { productId: "p2" } }, { scope, key: { productId: "p2", suppliers: true } }]);
  assert.deepEqual(replies, [
    { status: 200, body: { master: { masterSku: "DP10000", primarySku: "BUS76655RJS" } } },
    { status: 200, body: { master: { masterSku: "DP10000" } } },
    { status: 200, body: { group: { sku: "DP10000", members: [{ supplier: "Zoro", supplierSku: "G512845653" }] } } },
  ]);
});

test("master membership merges safely and channel accounts retain separate Merchant SKU shadows", { skip: !connectionString }, async () => {
  const url = new URL(connectionString);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && url.pathname.endsWith("_catalog_master_test"), "Use an isolated local catalog master test database only.");
  const schema = `catalog_master_test_${process.pid}`;
  const admin = new Pool({ connectionString });
  await admin.query(`create schema ${schema}`);
  const pool = new Pool({ connectionString, options: `-c search_path=${schema}` });
  const service = createCatalogMasterService({ getPool: () => pool });
  const scope = { tenantId: "organization-default", companyId: "linq-usa" };
  const actor = "test-user";
  const first = { id: "p1", sku: "BUS76655RJS", supplier: "RJ Schinner Company", vendorSku: "BUS76655RJS", barcode: "030772082850", mfrPartNumber: "08-285", uom: "Each", uomQty: 1 };
  const second = { id: "p2", sku: "BUS512845653RZ", supplier: "ZORO", vendorSku: "BUS512845653RZ", barcode: "030772082850", mfrPartNumber: "08 285", uom: "Each", uomQty: 1 };
  const connections = [
    { id: "temu-main", name: "Temu", connected: true, settings: { accountName: "DealsClick", channelEnabled: true } },
    { id: "temu-second", name: "Temu", connected: true, settings: { accountName: "Second LLC", channelEnabled: true } },
  ];
  try {
    await pool.query(`create table products(
      product_id text primary key,sku text unique,title text,supplier text,vendor_sku text,mfr_part_number text,
      barcode text,uom text,uom_qty numeric,cost numeric,qty numeric,active boolean,to_be_discontinued boolean,raw jsonb not null default '{}',
      supplier_code text
    );
    create table product_identifiers(product_id text,identifier_type text,identifier_value text);
    create table product_aliases(product_id text,alias_sku text,active boolean);
    insert into products values
      ('p1','BUS76655RJS','Drill','RJ Schinner Company','BUS76655RJS','08-285','030772082850','Each',1,25.81,3,true,false,'{}','RJS'),
      ('p2','BUS512845653RZ','Drill','ZORO','BUS512845653RZ','08 285','030772082850','Each',1,30.69,1,true,false,'{"supplierCode":"RZ"}',null);`);
    assert.equal(await service.lookup(scope, { productId: first.id }), null);
    assert.equal(await service.readSupplierGroup(scope, first.id), null);
    const firstMaster = await service.ensure(scope, first, actor);
    const secondMaster = await service.ensure(scope, second, actor);
    assert.notEqual(firstMaster.masterSku, secondMaster.masterSku);
    const primary = { masterSku: firstMaster.masterSku, primarySku: first.sku, title: "Drill" };
    assert.deepEqual(await service.lookup(scope, { masterSku: firstMaster.masterSku.toLowerCase() }), primary);
    assert.equal(await service.lookup({ ...scope, tenantId: "other-tenant" }, { masterSku: firstMaster.masterSku }), null);
    await service.scanCandidates(scope, first, actor);
    let state = await service.read(scope, first, connections);
    const candidate = state.candidates.find((row) => row.sku === second.sku);
    assert.equal(candidate.matchBasis, "exact-upc");
    await service.reviewCandidate(scope, first, candidate.reviewId, "approved", actor);
    state = await service.read(scope, first, connections);
    assert.equal(state.members.length, 2);
    const group = await service.readSupplierGroup(scope, first.id);
    assert.deepEqual(await service.readSupplierGroup(scope, second.id), group);
    assert.equal(await service.readSupplierGroup({ ...scope, tenantId: "other-tenant" }, second.id), null);
    assert.equal(group.sku, firstMaster.masterSku);
    assert.deepEqual(group.members.map(member => [member.supplier, member.supplierCode, member.existingProductSku, member.supplierStock]), [
      ["RJ Schinner Company", "RJS", first.sku, 3],
      ["ZORO", "RZ", second.sku, 1],
    ]);
    assert.equal((await pool.query("select status,merged_into_master_id from catalog_master_products where master_id=$1", [secondMaster.masterId])).rows[0].status, "merged");
    assert.deepEqual(await service.lookup(scope, { masterSku: secondMaster.masterSku }), primary);
    assert.deepEqual(await service.lookup(scope, { productId: second.id }), { masterSku: firstMaster.masterSku });
    await pool.query("update products set raw=$2 where product_id=$1", [second.id, {
      temuListings: { "temu-main": { merchantSku: "EXISTING-TEMU-SKU", goodsId: "temu-product-1" } },
    }]);
    state = await service.read(scope, first, connections);
    const detected = state.channelMappings.find(row => row.accountId === "temu-main");
    assert.equal(detected.merchantSku, "EXISTING-TEMU-SKU");
    assert.equal(detected.sourceProductId, second.id);
    assert.equal(state.channelMappings.find(row => row.accountId === "temu-second").detectedExisting, false);
    const savedMain = await service.saveMerchantSku(scope, first, "temu-main", detected, actor);
    await assert.rejects(() => service.saveMerchantSku(scope, first, "temu-second", { ...detected, shadowId: savedMain.shadowId }, actor), { statusCode: 404 });
    await service.saveMerchantSku(scope, first, "temu-second", {
      merchantSku: "SECOND-SHOP-TEMU-SKU", status: "live", remoteIds: { productId: "temu-product-2", sellerSkuId: "temu-sku-2" }, mappingSource: "existing-verified",
    }, actor);
    state = await service.read(scope, first, connections);
    assert.equal(state.normalizedMerchantSkuRows.length, 2);
    assert.equal(state.exportFields.Temu_Dealsclick_merchant_sku, "EXISTING-TEMU-SKU");
    assert.equal(state.exportFields.Temu_SecondLlc_merchant_sku, "SECOND-SHOP-TEMU-SKU");
    assert.equal(state.channelMappings.find(row => row.accountId === "temu-main").sourceProductId, second.id);
    assert.equal(state.channelMappings.find(row => row.accountId === "temu-main").exportField, "Temu_Dealsclick_merchant_sku");
    assert.equal(state.channelMappings.find(row => row.accountId === "temu-second").exportField, "Temu_SecondLlc_merchant_sku");
    assert.deepEqual(await service.readMerchantSku(scope, first.id, "temu-main"), { merchantSku: "EXISTING-TEMU-SKU", remoteIds: { productId: "temu-product-1" } });
    assert.deepEqual(await service.readMerchantSku(scope, first.id, "temu-second"), {
      merchantSku: "SECOND-SHOP-TEMU-SKU", remoteIds: { productId: "temu-product-2", sellerSkuId: "temu-sku-2" },
    });
    const http = createCatalogMasterHttp({
      service, scope, readProduct: key => key === first.sku ? first : null, readConnections: () => [],
      sendCsv: (res, csv) => { res.csv = csv; }, sendJson: (res, status, body) => Object.assign(res, { status, body }),
    });
    const byProduct = {}, byAccount = {};
    const exportUrl = `https://dataplus.test/api/catalog/master-products/${firstMaster.masterSku}/merchant-skus.csv`;
    await http({ method: "GET" }, byProduct, new URL(exportUrl));
    await http({ method: "GET" }, byAccount, new URL(`${exportUrl}?format=normalized`));
    assert.match(byProduct.csv, /Temu_Dealsclick_merchant_sku,Temu_SecondLlc_merchant_sku\n/);
    assert.match(byProduct.csv, /,EXISTING-TEMU-SKU,SECOND-SHOP-TEMU-SKU/);
    assert.match(byAccount.csv, /DealsClick,EXISTING-TEMU-SKU,temu-main/);
    assert.match(byAccount.csv, /Second LLC,SECOND-SHOP-TEMU-SKU,temu-second/);
    const eachInput = { merchantSku: "EXISTING-TEMU-SKU", remoteIds: { productId: "101", sellerSkuId: "201" }, unitsPerPack: 1 };
    const each = await service.saveMerchantSku(scope, first, "temu-main", eachInput, actor);
    assert.equal(each.shadowId, savedMain.shadowId, "A verified variant upgrades the exact old mapping");
    const packInput = { addVariant: true, merchantSku: "EXISTING-TEMU-SKU-4PC", remoteIds: { productId: "101", sellerSkuId: "204" }, unitsPerPack: 4, status: "live" };
    const verifyCalls = [];
    const edit = createCatalogMasterHttp({
      service, scope, readProduct: () => first, readConnections: () => [],
      parseBody: req => req.body, sendJson: (res, status, body) => Object.assign(res, { status, body }),
      verifyListingVariant: async (accountId, body) => {
        verifyCalls.push({ accountId, body });
        return { ...body, status: "live", mappingSource: "existing-verified" };
      },
    });
    const added = {};
    await edit({ method: "PUT", body: packInput }, added, new URL(`https://dataplus.test/api/catalog/master-products/${first.sku}/merchant-skus/temu-main`), { id: actor });
    assert.equal(added.status, 200);
    assert.deepEqual(verifyCalls, [{ accountId: "temu-main", body: packInput }]);
    const pack = added.body.channelMappings.find(row => row.merchantSku === packInput.merchantSku);
    assert.notEqual(pack.shadowId, each.shadowId, "A second variant in the same shop gets a separate shadow");
    assert.equal((await service.saveMerchantSku(scope, first, "temu-main", packInput, actor)).shadowId, pack.shadowId);
    await assert.rejects(service.saveMerchantSku(scope, first, "temu-main", { ...packInput, unitsPerPack: 5 }, actor), { statusCode: 409 });
    await assert.rejects(service.saveMerchantSku(scope, first, "temu-main", { ...packInput, merchantSku: "DIFFERENT" }, actor), { statusCode: 409 });
    await assert.rejects(service.saveMerchantSku(scope, first, "temu-main", { merchantSku: "DRAFT" }, actor), { statusCode: 409 });
    await assert.rejects(service.saveMerchantSku(scope, first, "temu-main", { ...packInput, unitsPerPack: 1.5 }, actor), { statusCode: 400 });
    await assert.rejects(service.readMerchantSku(scope, second.id, "temu-main"), { statusCode: 409 });
    assert.deepEqual(await service.readMerchantSku(scope, second.id, "temu-main", pack.shadowId), { merchantSku: packInput.merchantSku, remoteIds: packInput.remoteIds });
    assert.equal(await service.readMerchantSku(scope, first.id, "temu-second", pack.shadowId), null);
    assert.equal(await service.readMerchantSku({ ...scope, companyId: "other-company" }, first.id, "temu-main", pack.shadowId), null);
    await http({ method: "GET" }, byProduct, new URL(exportUrl));
    await http({ method: "GET" }, byAccount, new URL(`${exportUrl}?format=normalized`));
    assert.match(byProduct.csv, /Temu_Dealsclick_Each_merchant_sku/);
    assert.match(byProduct.csv, /Temu_Dealsclick_Pack_4_merchant_sku/);
    assert.match(byAccount.csv, /DealsClick,EXISTING-TEMU-SKU,temu-main,1,101,201/);
    assert.match(byAccount.csv, /DealsClick,EXISTING-TEMU-SKU-4PC,temu-main,4,101,204/);
    await ensureProductChannelSyncSchema(pool);
    const at = "2026-12-12T12:30:00.000Z";
    const fedAt = "2026-12-12T12:35:00.000Z";
    await recordProductChannelSync(pool, "temu", "temu-main", [{ listingKey: "shared-id", price: 54.12, currency: "USD", quantity: 10, at }]);
    await recordProductChannelSync(pool, "temu", "temu-main", [{ listingKey: "shared-id", quantity: 0, at: fedAt }]);
    await recordProductChannelSync(pool, "temu", "temu-second", [{ listingKey: "shared-id", price: 62, currency: "USD", quantity: 31, at }]);
    await recordProductChannelSync(pool, "temu", "temu-main", [{ listingKey: "shared-id", quantity: 5, at }]);
    assert.deepEqual(await readProductChannelSync(pool, "temu", "temu-main", ["shared-id"]), {
      priceSent: { amount: 54.12, currency: "USD", at }, inventorySent: [{ quantity: 0, destination: "", at: fedAt }],
    });
    assert.deepEqual(await readProductChannelSync(pool, "temu", "temu-second", ["shared-id"]), {
      priceSent: { amount: 62, currency: "USD", at }, inventorySent: [{ quantity: 31, destination: "", at }],
    });
    await pool.query("insert into products values('p3','UNIQUE-SKU','Unique item','Supplier','UNIQUE-SKU','UNIQUE','000000000001','Each',1,10,5,true,false,'{}',null)");
    assert.equal((await service.backfill(scope.tenantId)).target, 1);
    assert.equal((await service.backfill(scope.tenantId, { apply: true, limit: 1, batchSize: 1 })).created, 1);
    assert.equal((await service.backfill(scope.tenantId)).remaining, 0);
  } finally {
    await pool.end();
    await admin.query(`drop schema ${schema} cascade`);
    await admin.end();
  }
});
