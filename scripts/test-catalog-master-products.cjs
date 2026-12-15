const test = require("node:test");
const assert = require("node:assert/strict");
const { Pool } = require("pg");
const { createCatalogMasterHttp } = require("../lib/catalog-master-http");
const { previewLiveListings, applyLiveListings } = require("../lib/catalog-live-listing-mapping");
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
test("DP aliases compare GE to General Electric by field without guessing other initials", () => {
  const { maker, fallbackGroups } = require("../lib/catalog-remote-id-screen");
  assert.equal(maker(" GE "), maker("General   Electric"));
  assert.notEqual(maker("GE"), maker("GE Lighting"));
  assert.notEqual(maker("GE"), maker("General Equipment"));
  assert.notEqual(maker("GE"), maker("GEH"));
  const row = (id, brand, manufacturer, upc = "") => ({id, brand: maker(brand), manufacturer: maker(manufacturer), mpn: "we11m23", upc});
  const group = (...rows) => fallbackGroups("we11m23", rows, 120);
  const a = row(1, "GE", ""), b = row(2, "GENERAL ELECTRIC", "");
  assert.equal(group(a, b)[0].basis.get(2), "mpn-brand");
  assert.equal(group(a, row(3, "", "GE")).length, 2);
  assert.equal(group(row(4, "", "GE"), row(5, "", "General Electric"))[0].basis.get(4), "mpn-manufacturer");
  assert.equal(group(a, row(6, "GE", "", "a"), row(7, "General Electric", "", "b"))[0].reason, "ambiguous-mpn");
});

test("bulk review permits duplicate supplier records and holds conflicting models", () => {
  const {indexRows} = require("./plan-catalog-remote-ids.cjs");
  const index = indexRows();
  const products = [
    ["WE11M23", "GE", "", "RZ"], ["WE11M23", "General Electric", "", "rz "],
    ["ABC7", "X", "Maker", "GEC"], ["abc7", "Y", "Maker", "GEC"],
    ["25-300-30/0-MIP", "Noshok", "", "RZ"], ["25-300-300-MIP", "Noshok", "", "RZ"],
    ["ABC8", "North Star", "", "MAR"], ["ABC8", "North Star", "", null],
    ["ABC9", "North Star", "", "MAR"], ["ABC9", "North Star", "", "MAR"],
  ];
  index.add(["start","start"]);
  for (const [i,[part,brand,mfr,supplier]] of products.entries()) {
    const id = "prod" + i;
    index.add(["p",id,id,null,part,brand,mfr,supplier,"vendor-" + Math.floor(i/2),"EA",1]);
    index.add(["g",id,"DP" + (10000+i),1]);
    index.add(["m",id,id,1,i===9?2:0]);
  }
  index.add(["end","end"]);
  const out = [];
  const summary = index.finish((lane,g)=>out.push([lane,g.key]));
  assert.deepEqual(out.filter(([lane])=>lane==="mpn"),[
    ["mpn","mpn:we11m23|brand:general electric"], ["mpn","mpn:abc7|manufacturer:maker"],
  ]);
  assert.deepEqual(summary.review,{"supplier-format-conflict":1,"unknown-supplier":1,"prior-review-or-manual":1});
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

test("active listing backfill preserves channel and account identities, observations and existing mappings", { skip: !connectionString }, async () => {
  const url = new URL(connectionString);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && url.pathname.endsWith("_catalog_master_test"));
  const schema = `listing_mapping_test_${process.pid}`;
  const admin = new Pool({ connectionString });
  await admin.query(`create schema ${schema}`);
  const pool = new Pool({ connectionString, options: `-c search_path=${schema}` });
  const service = createCatalogMasterService({ getPool: () => pool });
  const scope = { tenantId: "organization-default", companyId: "linq-usa" };
  const connections = [
    { id: "store", name: "Shopify", connected: true },
    { id: "seller", name: "eBay", connected: true },
    { id: "mall-a", name: "Temu", connected: true, settings: { accountName: "First Shop" } },
    { id: "mall-b", name: "Temu", connected: true, settings: { accountName: "Second Shop" } },
  ];
  try {
    await pool.query(`
      create table products(product_id text primary key,sku text,title text,supplier text,vendor_sku text,mfr_part_number text,
        barcode text,uom text,uom_qty numeric,cost numeric,qty numeric,active boolean,to_be_discontinued boolean,raw jsonb,supplier_code text);
      create table product_aliases(product_id text,alias_sku text,active boolean);
      create table product_identifiers(product_id text,identifier_type text,identifier_value text);
      create table product_shadow_skus(product_id text,shadow_sku text,merchant_sku text,marketplace_sku text,channel_sku text,marketplace text,active boolean);
      create table shopify_product_statuses(product_id text,sku text,shopify_id text,shopify_variant_id text);
      insert into products(product_id,sku,active,raw) values ('p1','BASE',true,'{}'),('p2','OTHER',true,'{}'),('p3','CLOSED',false,'{}');
      insert into product_aliases values ('p1','Shared-Merchant',true),('p1','RED',true),('p1','BLUE',true);
      insert into product_identifiers values ('p2','shopify_variant_gid','gid://shopify/ProductVariant/504');
      insert into shopify_product_statuses values ('p1','base','gid://shopify/Product/400','gid://shopify/ProductVariant/509');
    `);
    const product = { id: "p1", sku: "BASE" };
    const master = await service.ensure(scope, product, "test");
    await service.ensure(scope, { id: "p2", sku: "OTHER" }, "test");
    await service.read(scope, product, connections);
    const shop = (merchantSku, productId, variantId, options = {}) => ({
      channel: "shopify", accountId: "store", merchantSku, productId: `gid://shopify/Product/${productId}`,
      variantId: `gid://shopify/ProductVariant/${variantId}`, ...options,
    });
    const ebay = (merchantSku, listingId, multiVariation = false) => ({ channel: "ebay", accountId: "seller", merchantSku, listingId, multiVariation });
    const temu = (accountId, sellerSkuId) => ({ channel: "temu", accountId, merchantSku: "Shared-Merchant", productId: "900", sellerSkuId });
    const firstShop = await service.saveMerchantSku(scope, product, "mall-a", {
      merchantSku: "Shared-Merchant", status: "live", unitsPerPack: 12, remoteIds: { productId: "900", sellerSkuId: "901" },
    }, "test");
    const listings = [
      shop("BASE", 401, 501), shop("BASE-3PC", 401, 502), shop("BASE-6PC", 400, 503, { optionLabels: [{ name: "Purchase Unit", value: "Pack of 6" }] }),
      shop("BASE-9PC", 402, 507), shop("BASE", 401, 504), shop("CLOSED", 403, 505), shop("OTHER", 404, 506),
      ebay("RED", "1", true), ebay("BLUE", "1", true), ebay("OTHER", "2"), ebay("other", "3"),
      temu("mall-a", "901"), temu("mall-b", "901"),
    ].map(row => ({ ...row, price: "12.50", currency: "USD", quantity: 0, observedAt: "2026-12-12T17:00:00Z" }));
    const preview = await previewLiveListings(pool, listings);
    const reason = (account, sku) => preview.find(row => row.accountId === account && row.merchantSku === sku)?.reason;
    assert.equal(reason("store", "BASE"), "duplicate_live_identity");
    assert.equal(reason("store", "BASE-3PC"), "no_catalog_match");
    assert.equal(reason("store", "BASE-9PC"), "no_catalog_match");
    assert.equal(reason("store", "CLOSED"), "catalog_inactive");
    assert.equal(reason("seller", "OTHER"), "duplicate_live_identity");
    assert.equal(reason("mall-a", "Shared-Merchant"), "already_live");
    assert.equal(reason("mall-b", "Shared-Merchant"), "ready");
    assert.equal(preview.find(row => row.merchantSku === "BASE-6PC").basis, "shopify-confirmed-parent");
    const applied = await applyLiveListings(pool, preview);
    assert.equal(applied.reduce((sum, row) => sum + row.added, 0), 5);
    assert.equal(applied.reduce((sum, row) => sum + row.refreshed, 0), 1);
    const replay = await applyLiveListings(pool, await previewLiveListings(pool, listings));
    assert.ok(replay.every(row => row.added === 0 && row.refreshed === 0));
    const saved = await service.read(scope, product, connections);
    assert.equal(saved.channelMappings.find(row => row.merchantSku === "BASE-6PC").unitsPerPack, 6);
    const first = saved.channelMappings.find(row => row.accountId === "mall-a" && row.saved);
    assert.equal(first.shadowId, firstShop.shadowId);
    assert.equal(first.unitsPerPack, 12);
    const second = saved.channelMappings.find(row => row.accountId === "mall-b" && row.saved);
    assert.equal(second.merchantSku, first.merchantSku);
    assert.notEqual(second.shadowId, first.shadowId);
    assert.deepEqual((await service.readMerchantSku(scope, product.id, "mall-b", second.shadowId)).observation.currentPrice, { amount: 12.5, currency: "USD" });
    assert.equal((await service.readMerchantSku(scope, product.id, "mall-b", second.shadowId)).observation.currentQuantity, 0);
    const skuFields = (await service.readExportIdentities(scope, [product.id], { merchantSkus: true })).get(product.id);
    assert.equal(skuFields.catalogRemoteId, master.masterSku);
    assert.equal(skuFields.Shopify_merchant_sku, "BASE-6PC");
    assert.deepEqual(JSON.parse(skuFields.Ebay_merchant_sku).map(row => row.merchantSku).sort(), ["BLUE", "RED"]);
    assert.deepEqual(JSON.parse(skuFields.Temu_merchant_sku).map(row => row.accountId), ["mall-a", "mall-b"]);
    assert.equal((await pool.query("select count(*)::int as total from catalog_master_events where actor_id='system:catalog-live-listing-mapping'")).rows[0].total, 5);
  } finally {
    await pool.end();
    await admin.query(`drop schema ${schema} cascade`);
    await admin.end();
  }
});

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
    await pool.query("update catalog_listing_shadows set status='live' where listing_shadow_id=$1", [savedMain.shadowId]);
    const exportRows = await service.readExportIdentities(scope, [first.id, second.id, "missing"], { merchantSkus: true });
    assert.equal(exportRows.get(first.id).catalogRemoteId, firstMaster.masterSku);
    assert.deepEqual(exportRows.get(second.id), exportRows.get(first.id));
    assert.equal(exportRows.has("missing"), false);
    assert.deepEqual(JSON.parse(exportRows.get(first.id).Temu_merchant_sku), [
      { accountId: "temu-main", account: "DealsClick", merchantSku: "EXISTING-TEMU-SKU", unitsPerSale: null },
      { accountId: "temu-second", account: "Second LLC", merchantSku: "SECOND-SHOP-TEMU-SKU", unitsPerSale: null },
    ]);
    assert.deepEqual((await service.readExportIdentities({ ...scope, companyId: "other-company" }, [first.id], { merchantSkus: true })).get(first.id),
      { catalogRemoteId: firstMaster.masterSku });
    assert.equal((await service.readExportIdentities({ ...scope, tenantId: "other-tenant" }, [first.id], { merchantSkus: true })).size, 0);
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


const { canonicalCatalogGtin, createCatalogRemoteIdConversion, assignProductRemoteIds } = require("../lib/catalog-remote-id-conversion");

test("catalog conversion compares check-digit-valid GTINs without losing package identity", () => {
  assert.equal(canonicalCatalogGtin("030-772 082850"), "00030772082850");
  assert.equal(canonicalCatalogGtin("0030772082850"), "00030772082850");
  assert.equal(canonicalCatalogGtin("30039800016851"), "30039800016851");
  assert.equal(canonicalCatalogGtin("030772082851"), "");
  assert.equal(canonicalCatalogGtin("000000000000"), "");
  assert.equal(canonicalCatalogGtin("423P12"), "");
});

test("grouped conversion previews, resumes, and preserves supplier, order and live listing identities", { skip: !connectionString }, async () => {
  const url = new URL(connectionString);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && url.pathname.endsWith("_catalog_master_test"), "Use an isolated catalog master test database.");
  const schema = "catalog_conversion_test_" + process.pid;
  const admin = new Pool({ connectionString });
  await admin.query("create schema " + schema);
  const pool = new Pool({ connectionString, options: "-c search_path=" + schema });
  const service = createCatalogMasterService({ getPool: () => pool });
  const conversion = createCatalogRemoteIdConversion({ pool, normalizeMpn });
  const scope = { tenantId: "organization-default", companyId: "linq-usa" };
  try {
    await pool.query("create table products(product_id text primary key,sku text unique,title text,supplier text,vendor_sku text,mfr_part_number text,"
      + "barcode text,uom text,uom_qty numeric,cost numeric,qty numeric,active boolean,to_be_discontinued boolean,"
      + "raw jsonb not null default '{}',supplier_code text,brand text default 'Default',manufacturer text,updated_at timestamptz not null default now())");
    await pool.query("create table order_line_items(line_id text primary key,sku text,original_sku text,quantity integer)");
    await pool.query("insert into order_line_items values ('order-line-1','ALT-DP','LEGACY-EBAY-PACK',2)");
    await service.init();

    const rows = [
      ["p01","PILOT-PRIMARY","RJ Schinner", "08285", "030772082850","CS",12,true,false],
      ["p11","PILOT-ALT","Zoro","08-28 / 5","0030772082850","PK",1,true,false],
      ["p02","SAME-UPC-OTHER-MODEL","Supplier","08285X","030772082850","EA",1,true,false],
      ["p03","PACK-DIFF","Supplier","EN91","039800011312","EA",1,true,false],
      ["p13","CARTON-DIFF","Supplier","EN91","30039800011313","CT",36,true,false],
      ["p04","ALT-DP","Vendor X","E 92","30039800016851","PK",4,true,false],
      ["p14","OTHER-SOURCE","Vendor Y","E-92","30039800016851","CT",144,true,false],
      ["p05","CONFLICT-ONE","Supplier 1","EN92","039800016874","EA",1,true,false],
      ["p15","CONFLICT-TWO","Supplier 2","EN92","039800016874","EA",1,true,false],
      ["p25","CONFLICT-THREE","Supplier 3","EN92","039800016874","EA",1,true,false],
      ["p06","REJECTED-A","Supplier 1","IT5","050197054058","EA",1,true,false],
      ["p16","REJECTED-B","Supplier 2","IT5","050197054058","EA",1,true,false],
      ["p07","UPC-MISSING","Supplier","IT5",null,"EA",1,true,false],
      ["p08","DISCONTINUED","Supplier","08285","030772082850","EA",1,true,true],
      ["p09","INACTIVE","Supplier","08285","030772082850","EA",1,false,false],
      ["p10","BAD-GTIN-A","Supplier 1","IV","111111111111","EA",1,true,false],
      ["p20","BAD-GTIN-B","Supplier 2","IV","111111111111","EA",1,true,false],
    ];
    const insert = row => pool.query(
      "insert into products(product_id,sku,supplier,vendor_sku,mfr_part_number,barcode,uom,uom_qty,active,to_be_discontinued)"
      + " values($1,$2,$3,$2,$4,$5,$6,$7,$8,$9)", row,
    );
    for (const row of rows) await insert(row);
    const existing = await service.ensure(scope, { id:"p01", sku:"PILOT-PRIMARY" }, "seed");
    await service.ensure(scope, { id:"p05", sku:"CONFLICT-ONE" }, "seed");
    await service.ensure(scope, { id:"p15", sku:"CONFLICT-TWO" }, "seed");
    await pool.query("insert into catalog_master_match_reviews(tenant_id,review_id,product_a_id,product_b_id,match_basis,status)"
      + " values($1,'prior-rejection','p06','p16','exact-upc','rejected')", [scope.tenantId]);
    await service.read(scope, { id:"p01", sku:"PILOT-PRIMARY" }, [{ id:"ebay-live", name:"eBay", connected:true }]);
    await service.saveMerchantSku(scope, { id:"p01",sku:"PILOT-PRIMARY" }, "ebay-live",
      { merchantSku:"LEGACY-EBAY-PACK",status:"live",unitsPerPack:12,remoteIds:{listingId:"123456789"} }, "seed");
    const snapshot = table => pool.query("select * from " + table + " order by 1").then(result => result.rows);
    const [sourceBefore,ordersBefore,listingsBefore] = await Promise.all(
      ["products","order_line_items","catalog_listing_shadows"].map(snapshot));
    const previewBatches = [];
    const initial = await conversion.run({ activeOnly:true,limit:1, batchSize:1, onBatch: batch => previewBatches.push(batch) });
    assert.equal(initial.scanned,1);
    assert.equal(initial.after,"p01");
    assert.equal(initial.through,"p25");
    assert.equal(initial.newMasters,0);
    assert.equal(initial.newMembers,2);
    assert.equal(previewBatches.length,1);
    assert.equal(await service.lookup(scope,{ productId:"p11" }),null);

    const first = await conversion.run({ apply:true,activeOnly:true,limit:1,batchSize:1 });
    assert.equal(first.newMembers,2);
    assert.deepEqual(await service.lookup(scope,{ productId:"p11" }),{ masterSku:existing.masterSku });
    assert.deepEqual((await service.readSupplierGroup(scope,"p11")).members.map(row => row.uomQty),[12,1,1]);
    const next = [];
    const finish = await conversion.run({ apply:true,activeOnly:true,through:first.through,after:first.after,batchSize:3,onBatch: batch => next.push(batch) });
    assert.equal(finish.complete,true);
    assert.deepEqual(new Set(next.flatMap(row => row.review.map(review => review.reason))),new Set(["multiple-existing-masters","rejected-match"]));
    assert.equal(await service.lookup(scope,{ productId:"p08" }),null);
    assert.equal(await service.lookup(scope,{ productId:"p09" }),null);
    assert.equal(await service.lookup(scope,{ productId:"p25" }),null);
    assert.equal(await service.lookup(scope,{ productId:"p16" }),null);
    assert.deepEqual(await service.lookup(scope,{productId:"p02"}),await service.lookup(scope,{productId:"p01"}));
    assert.notDeepEqual(await service.lookup(scope,{productId:"p03"}),await service.lookup(scope,{productId:"p13"}));
    assert.notDeepEqual(await service.lookup(scope,{productId:"p10"}),await service.lookup(scope,{productId:"p20"}));
    assert.deepEqual(await service.lookup(scope,{productId:"p04"}),await service.lookup(scope,{productId:"p14"}));
    assert.deepEqual(await snapshot("products"),sourceBefore);
    assert.deepEqual(await snapshot("order_line_items"),ordersBefore);
    assert.deepEqual(await snapshot("catalog_listing_shadows"),listingsBefore);
    const retry = await conversion.run({ apply:true,activeOnly:true,batchSize:4 });
    assert.equal(retry.newMembers,0);
    assert.equal(retry.newMasters,0);
    await insert(["p00","NEW-ALT","Another supplier","0/8285","030772082850","EA",1,true,false]);
    assert.equal((await conversion.run({ activeOnly:true,unassignedOnly:true,limit:1 })).newMembers,1);
    const catchUp = await conversion.run({ apply:true,activeOnly:true,unassignedOnly:true,batchSize:2 });
    assert.equal(catchUp.newMembers,1);
    assert.equal(catchUp.newMasters,0);
    assert.equal(catchUp.reviewGroups,3);
    assert.deepEqual(await service.lookup(scope,{ productId:"p00" }),{ masterSku:existing.masterSku });
    assert.equal((await conversion.run({ activeOnly:true,unassignedOnly:true })).newMembers,0);
    await assert.rejects(conversion.run({ activeOnly:true,skus:["DISCONTINUED"] }),/missing or inactive/);
    const eventCount = await pool.query("select count(*)::int as count from catalog_master_events where actor_id='system:catalog-remote-id-conversion'");
    assert.ok(eventCount.rows[0].count > 0);

    await insert(["p26","ARCHIVED-CONFLICT","Supplier 4","EN-92","039800016874","EA",1,false,false]);
    await insert(["p27","ARCHIVED-SINGLE","Supplier 5","M-17",null,"EA",1,false,true]);
    const [beforeArchived, beforeArchivedOrders, beforeArchivedListings] = await Promise.all(
      ["products","order_line_items","catalog_listing_shadows"].map(snapshot));
    const archivedPreview = await conversion.run({ archivedOnly:true,unassignedOnly:true,batchSize:2 });
    assert.equal(archivedPreview.scanned,4);
    assert.equal(archivedPreview.newMembers,4);
    assert.equal(archivedPreview.newMasters,2);
    assert.equal(archivedPreview.standaloneReviewMembers,1);
    assert.equal(await service.lookup(scope,{ productId:"p26" }),null);
    const archived = await conversion.run({ apply:true,archivedOnly:true,unassignedOnly:true,batchSize:2 });
    assert.equal(archived.newMembers,4);
    assert.equal(archived.standaloneReviewMembers,1);
    for (const id of ["p08","p09"]) {
      assert.deepEqual(await service.lookup(scope,{ productId:id }),{ masterSku:existing.masterSku });
    }
    const conflictIdentity = await service.lookup(scope,{ productId:"p26" });
    assert.ok(conflictIdentity.masterSku);
    assert.notDeepEqual(conflictIdentity,await service.lookup(scope,{ productId:"p05" }));
    assert.notDeepEqual(conflictIdentity,await service.lookup(scope,{ productId:"p15" }));
    assert.equal(await service.lookup(scope,{ productId:"p25" }),null);
    const soloIdentity = await service.lookup(scope,{ productId:"p27" });
    assert.equal((await service.lookup(scope,soloIdentity)).primarySku,"ARCHIVED-SINGLE");
    assert.equal((await service.readExportIdentities(scope,["p08","p27"])).get("p08").catalogRemoteId,existing.masterSku);
    assert.equal((await conversion.run({ apply:true,archivedOnly:true,unassignedOnly:true })).newMembers,0);
    const allStatuses = await conversion.run({ apply:true,unassignedOnly:true,batchSize:3 });
    assert.equal(allStatuses.newMembers,4);
    assert.equal(allStatuses.standaloneReviewMembers,4);
    for (const id of ["p06","p07","p16","p25"]) assert.match((await service.lookup(scope,{ productId:id })).masterSku,/^DP\d+$/);
    assert.notDeepEqual(await service.lookup(scope,{ productId:"p06" }),await service.lookup(scope,{ productId:"p16" }));
    assert.deepEqual(await snapshot("products"),beforeArchived);
    assert.deepEqual(await snapshot("order_line_items"),beforeArchivedOrders);
    assert.deepEqual(await snapshot("catalog_listing_shadows"),beforeArchivedListings);

    // Recreate a seven-member UPC group plus a singleton assigned before
    // the UPC-only rule. Reconciliation should change one membership only.
    const skus = ["BUS197386TRV","BUS004417337RZ","BUS12197DIB","BUS44314656MSC","BUS49221105MIL","BUSMIL49221105MAR","BUY06241097"];
    for (const [i, sku] of skus.entries()) {
      await insert(["u"+i,sku,"Vendor "+i,i === 2 ? null : "49-22-1105",["45242343560","045242343560","00045242343560"][i%3],"EA",1,true,false]);
    }
    const id = productId => service.lookup(scope,{productId}).then(row => row?.masterSku);
    await conversion.run({apply:true,skus:[skus[0]]});
    const survivor = await id("u0");
    for (const i of skus.keys()) assert.equal(await id("u"+i),survivor);
    const ors = "BUS495-49-22-1105ESB";
    await insert(["ors",ors,"ORS NASCO","495-49-22-1105",null,"EA",1,true,false]);
    await conversion.run({apply:true,skus:[ors]});
    const redirect = await id("ors");
    assert.notEqual(redirect,survivor);
    await pool.query("update products set barcode='45242343560' where product_id='ors'");
    const beforeMerge = await snapshot("products");
    const batches = [];
    const args = {skus:[ors],reconcileExisting:true};
    const proposed = await conversion.run({...args,onBatch:batch=>batches.push(...batch.merges)});
    assert.equal(proposed.redirectedMasters,1);
    assert.equal(proposed.movedMembers,1);
    assert.deepEqual(batches,[{upc:"00045242343560",mpn:"",keep:survivor,redirect:[redirect],movedSkus:[ors]}]);
    assert.equal(await id("ors"),redirect,"preview cannot move members");
    await pool.query("insert into catalog_master_match_reviews(tenant_id,review_id,product_a_id,product_b_id,match_basis,status) values($1,'block','ors','u4','exact-upc','rejected')",[scope.tenantId]);
    assert.equal((await conversion.run({...args,apply:true})).reviewGroups,1);
    assert.equal(await id("ors"),redirect);
    await pool.query("delete from catalog_master_match_reviews where review_id='block'");
    assert.equal((await conversion.run({...args,apply:true})).movedMembers,1);
    assert.equal((await conversion.run({...args,apply:true})).movedMembers,0);
    assert.equal(await id("ors"),survivor);
    assert.equal((await service.lookup(scope,{masterSku:redirect})).masterSku,survivor);
    const updatedGroup = await service.readSupplierGroup(scope,"ors");
    assert.equal(updatedGroup.members.length,8);
    assert.equal(updatedGroup.members.filter(m=>m.primary).length,1);
    assert.equal(updatedGroup.members.find(m=>m.productId==="ors").matchBasis,"exact-upc");
    assert.deepEqual(await snapshot("products"),beforeMerge);
    assert.deepEqual(await snapshot("order_line_items"),ordersBefore);
    assert.deepEqual(await snapshot("catalog_listing_shadows"),listingsBefore);
    assert.equal((await pool.query("select 1 from catalog_master_events where action='remote_ids_reconciled'")).rowCount,2);

    // Simulate individual feed inserts in both directions. Stored barcode
    // evidence must remain empty even when a fallback resolved to a UPC.
    const feed = async rows => {
      const client = await pool.connect();
      try {
        await client.query("begin");
        for (const [key,mpn,barcode,brand="Default",maker=null,title=null] of rows) await client.query(
          "insert into products(product_id,sku,mfr_part_number,barcode,brand,manufacturer,title) values ($1,$1,$2,$3,$4,$5,$6)",[key,mpn,barcode,brand,maker,title]);
        const report = await assignProductRemoteIds(client,rows.map(row=>row[0]),{datadump:true});
        await client.query("commit");
        return report;
      } catch (e) {
        await client.query("rollback");
        throw e;
      } finally { client.release(); }
    };
    await feed([["prefixed","NEW-49-22-1105","045242343560"],["fallback","49 22/1105","  "]]);
    assert.equal(await id("prefixed"),survivor);
    assert.equal(await id("fallback"),survivor);
    assert.deepEqual((await pool.query("select match_basis,evidence->>'upc' as upc from catalog_master_members where product_id='fallback'")).rows,
      [{match_basis:"mpn-brand",upc:""}]);
    await feed([["first","part-A1",null],["second","PART A-1",""]]);
    assert.ok(await id("first"));
    assert.equal(await id("second"),await id("first"));
    await feed([["later","PaRt/A1","036000291452"]]);
    assert.equal(await id("later"),await id("first"));
    const collision = await feed([["box","PART A1","012345678905"],["missing","part-a1",null]]);
    assert.deepEqual(collision.review.map(row=>row.reason),["ambiguous-mpn"]);
    assert.equal(new Set(await Promise.all(["later","box","missing"].map(id))).size,3);
    await pool.query("update products set mfr_part_number='new-part' where product_id in ('later','box','missing')");
    const stale = await feed([["different-upc","part-a1","4006381333931"]]);
    assert.equal(stale.reviewGroups,1);
    assert.notEqual(await id("different-upc"),await id("first"),"an MPN cannot bridge to another UPC via a prior assignment");
    await pool.query("update products set mfr_part_number='unrelated' where product_id='different-upc'");
    await feed([["direct-upc","part-a1","012345678905"]]);
    assert.equal(await id("direct-upc"),await id("box"),"a conflicting fallback must not override a known UPC");
    await feed([["na1","N/A",null],["na2","N/A",null],["no1",null,null],["no2",null,null]]);
    assert.equal(new Set(await Promise.all(["na1","na2","no1","no2"].map(id))).size,4);
    const oversized = Array.from({length:121},(_,i)=>["bulk"+i,"hot-mpn",null]);
    const held = await feed(oversized);
    assert.equal(held.standaloneReviewMembers,121);
    assert.deepEqual(held.review.map(row=>row.reason),["identifier-group-too-large"]);
    assert.equal(new Set(held.assignments.map(([,remoteId])=>remoteId)).size,121);

    // Only a like-for-like maker field may qualify a missing-barcode SKU.
    await feed([
      ["brand-a","T-02331",null,"North Star","Tool Works","Same Title 10"],
      ["brand-b","T02331",null," north   STAR ","Other maker","Different title"],
      ["other-maker","T02331",null,"West","East","Same Title 10"],
      ["crossed","T02331",null,"Tool Works","North Star","Same Title 10"],
      ["blank-1","T02331",null,null,null,"Same Title 10"],
      ["blank-2","T02331",null,"N/A","Unknown","Same Title 10"],
      ["blank-3","T02331",null,"Unbranded","Generic","Same Title 10"],
      ["mfr-a","MAKE-12",null,"Alpha","Mfg One","Paper"],
      ["mfr-b","MAKE12",null,"Beta","mfg one","Towel"],
      ["another-mpn","MAKE13",null,"Beta","mfg one","Towel"],
    ]);
    assert.equal(await id("brand-a"),await id("brand-b"));
    assert.equal(await id("mfr-a"),await id("mfr-b"));
    assert.notEqual(await id("mfr-b"),await id("another-mpn"));
    assert.equal(new Set(await Promise.all(["brand-a","other-maker","crossed","blank-1","blank-2","blank-3"].map(id))).size,6);
    assert.equal((await pool.query("select match_basis from catalog_master_members where product_id='mfr-b'")).rows[0].match_basis,"mpn-manufacturer");
    await feed([["upc-one","r-45","036000291452","Brand A","M1"],["upc-two","r-45","012345678905","Brand B","M2"]]);
    await feed([["only-one","R45",null,"Brand B","M3"]]);
    assert.equal(await id("only-one"),await id("upc-two"));
    const ambiguous = await feed([["cross-match","R45",null,"Brand A","M2"]]);
    assert.equal(ambiguous.review[0].reason,"ambiguous-mpn");
    assert.equal(new Set(await Promise.all(["upc-one","upc-two","cross-match"].map(id))).size,3);
    const bridge = await feed([["n1","chain",null,"A","X"],["n2","chain",null,"A","Y"],["n3","chain",null,"B","Y"]]);
    assert.equal(bridge.review[0].reason,"ambiguous-mpn");
    assert.equal(new Set(await Promise.all(["n1","n2","n3"].map(id))).size,3);
    await pool.query("update products set brand='Changed' where product_id='brand-b'");
    const changedMaker = await feed([["new-brand","T02331",null,"North Star",null]]);
    assert.equal(changedMaker.review[0].reason,"ambiguous-mpn");
    assert.notEqual(await id("new-brand"),await id("brand-a"));
    await feed([["ge-short","WE11M23",null,"GE","GE"]]);
    await feed([["ge-long","WE11M23",null,"GENERAL ELECTRIC","GENERAL ELECTRIC"],
      ["ge-different","WE11M24",null,"GE","GE"]]);
    assert.equal(await id("ge-short"), await id("ge-long"));
    assert.notEqual(await id("ge-long"), await id("ge-different"));
    assert.deepEqual((await pool.query("select brand,manufacturer from products where product_id='ge-short'")).rows,
      [{brand:"GE",manufacturer:"GE"}]);

    const aliasService = require("../lib/catalog-brand-aliases");
    await aliasService.ensureBrandAliases(pool);
    const brands = aliasService.createBrandService(pool);
    await feed([["acme-one","A-741",null,"Acme Tools"], ["acme-maker","A-742",null,null,"Acme Tools"]]);
    const merge = { action:"merge", sources:["ACT"], master:"Acme Tools" };
    const aliasPreview = await brands.change("preview", merge, [], "operator");
    await brands.change("apply", aliasPreview, [], "operator");
    await feed([["acme-two","A741",null,"ACT"], ["acme-company","A742",null,null,"ACT"], ["acme-unrelated","A741",null,"Other"]]);
    assert.equal(await id("acme-one"), await id("acme-two"));
    assert.equal(await id("acme-maker"), await id("acme-company"));
    assert.notEqual(await id("acme-one"), await id("acme-unrelated"));
    assert.equal((await pool.query("select brand from products where product_id='acme-two'")).rows[0].brand, "ACT");

    // Two UPC merges in one transaction, one linked higher-number ID and
    // a deferred MPN fallback. A stale manifest cannot redirect a new ID.
    const {indexRows} = require("./plan-catalog-remote-ids.cjs");
    const source = [
      ["ra", "M-A", "042100005264"], ["rb", "M-B", "42100005264"],
      ["rc", "M-C", "049000028911"], ["rd", "M-D", "049000028911"], ["re", "M-C", null],
    ];
    for (const [key] of source) await feed([[key,null,null]]);
    const originals = Object.fromEntries(await Promise.all(source.map(async ([key]) => [key,await id(key)])));
    const snapshotIndex = indexRows();
    snapshotIndex.add(["start","start"]);
    snapshotIndex.add(["s","rb"]);
    for (const [key, part, barcode] of source) {
      await pool.query("update products set barcode=$2,mfr_part_number=$3,title='Replacement cartridge 203',supplier=product_id where product_id=$1",[key,barcode,part]);
      snapshotIndex.add(["p",key,key,barcode,part,"Default",null,key]);
      snapshotIndex.add(["g",key,originals[key],1]);
      snapshotIndex.add(["m",key,key,1,0]);
    }
    snapshotIndex.add(["end","end"]);
    const files = { upc: [], mpn: [] };
    const summary = snapshotIndex.finish((lane, group) => files[lane].push(group));
    assert.equal(summary.ready.upc.redirects,2);
    assert.equal(summary.ready.mpn.redirects,1);
    assert.equal(files.upc[0].keep,originals.rb);
    const options = { lane: "upc", runId: "a".repeat(64), apply: true };
    const preview = await conversion.reconcileReviewed(files.upc,{lane:"upc"});
    assert.equal(preview.groups,1);
    assert.equal(preview.held.length,1);
    assert.equal(await id("rd"),originals.rd);
    // Mirror the mapping detected by the offline preview.
    await service.saveMerchantSku(scope, {id:"rb",sku:"rb"}, "ebay-live",
      {merchantSku:"rb",status:"live",unitsPerPack:1,remoteIds:{listingId:"456789123"}}, "seed");
    const beforeListings = await snapshot("catalog_listing_shadows");
    await pool.query("update products set supplier='ra' where product_id='rb'");
    await pool.query("update products set title='Assorted drill set' where product_id='rd'");
    const changed = await conversion.reconcileReviewed(files.upc,{lane:"upc"});
    assert.deepEqual(changed.held.map(g=>g.reason),["supplier-part-conflict"]);
    assert.equal(changed.groups,1);
    assert.equal(await id("ra"),originals.ra);
    assert.equal(await id("rd"),originals.rd);
    await pool.query("update products set supplier=product_id,title='Replacement cartridge 203' where product_id in ('rb','rd')");
    const tampered = structuredClone(files.upc);
    tampered[0].members[0][1] = "changed";
    tampered[1].members[0][5] = "changed";
    assert.equal((await conversion.reconcileReviewed(tampered,options)).held.length,2);
    await assert.rejects(conversion.reconcileReviewed([files.upc[0],files.upc[0]],options),/overlapping/);
    const result = await conversion.reconcileReviewed(files.upc,options);
    assert.equal(result.redirectedMasters,2);
    assert.equal(result.movedMembers,2);
    assert.equal(await id("ra"),originals.rb);
    assert.equal(await id("rd"),originals.rc);
    assert.equal(await id("re"),originals.re);
    assert.equal((await conversion.reconcileReviewed(files.upc,options)).already,2);
    await pool.query("update products set brand='Other' where product_id='re'");
    assert.equal((await conversion.reconcileReviewed(files.mpn,{...options,lane:"mpn"})).held.length,1);
    await pool.query("update products set brand='Default',title='Separate wording' where product_id='re'");
    assert.equal((await conversion.reconcileReviewed(files.mpn,{...options,lane:"mpn"})).redirectedMasters,1);
    assert.equal(await id("re"),originals.rc);
    assert.equal((await service.lookup(scope,{masterSku:originals.ra})).masterSku,originals.rb);
    assert.deepEqual(await snapshot("catalog_listing_shadows"),beforeListings);
    assert.equal((await pool.query("select 1 from catalog_master_events where detail->>'runId'=$1",[options.runId])).rowCount,6);

    // Existing IDs sharing a supplier require agreement with the original
    // part numbers, even if punctuation was changed after the preview.
    const aliasSnapshot = indexRows();
    aliasSnapshot.add(["start","start"]);
    const sameSupplier = [["ge-1","GE"],["ge-2","General Electric"]];
    for (const [key,brand] of sameSupplier) {
      await feed([[key,null,null,brand]]);
      await pool.query("update products set supplier='MAR',vendor_sku='AL123',mfr_part_number='AL-123',uom='EA',uom_qty=1 where product_id=$1",[key]);
      aliasSnapshot.add(["p",key,key,null,"AL-123",brand,null,"MAR","AL123","EA",1]);
      aliasSnapshot.add(["g",key,await id(key),1]);
      aliasSnapshot.add(["m",key,key,1,0]);
    }
    aliasSnapshot.add(["end","end"]);
    const aliases = [];
    aliasSnapshot.finish((lane,g)=>{assert.equal(lane,"mpn"); aliases.push(g)});
    await pool.query("update products set mfr_part_number='AL1-23' where product_id='ge-2'");
    const aliasOptions={lane:"mpn",runId:"b".repeat(64),apply:true};
    const staleMatch=await conversion.reconcileReviewed(aliases,aliasOptions);
    assert.equal(staleMatch.held[0].reason,"supplier-format-conflict");
    assert.notEqual(await id("ge-1"),await id("ge-2"));
    await pool.query("update products set mfr_part_number='AL-123',vendor_sku='AL123-XL' where product_id='ge-2'");
    assert.equal((await conversion.reconcileReviewed(aliases,aliasOptions)).held[0].reason,"supplier-sku-conflict");
    await pool.query("update products set vendor_sku='AL123',uom_qty=12 where product_id='ge-2'");
    assert.equal((await conversion.reconcileReviewed(aliases,aliasOptions)).held[0].reason,"supplier-unit-conflict");
    await pool.query("update products set uom_qty=1 where product_id='ge-2'");
    assert.equal((await conversion.reconcileReviewed(aliases,aliasOptions)).redirectedMasters,1);
    assert.equal(await id("ge-1"),await id("ge-2"));
    assert.equal((await conversion.reconcileReviewed(aliases,aliasOptions)).already,1);
    const db = await pool.connect();
    try {
      await db.query("begin");
      await db.query("insert into products(product_id,sku,supplier,vendor_sku,mfr_part_number,brand) values "
        + "('size-a','size-a','RZ','SIZE-40','B1212','Berne'),('size-b','size-b','RZ','SIZE-42','B1212','Berne')");
      const sizes=await assignProductRemoteIds(db,["size-a","size-b"],{datadump:true});
      assert.equal(sizes.review[0].reason,"supplier-sku-conflict");
      assert.equal(new Set(sizes.assignments.map(([,dp])=>dp)).size,2);
    } finally { await db.query("rollback"); db.release(); }
  } finally {
    await pool.end();
    await admin.query("drop schema " + schema + " cascade");
    await admin.end();
  }
});
