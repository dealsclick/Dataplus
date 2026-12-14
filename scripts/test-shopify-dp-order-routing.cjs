const assert = require("node:assert/strict");
const test = require("node:test");
const { Pool } = require("pg");
const postgres = require("../db");
const { createCatalogMasterService } = require("../lib/catalog-master-products");
const {
  applyShopifyOrderCatalogMappings, createSupplierPurchaseOrdersFromOrders, ensureProductsForImportedOrders,
  resolveOrderLineCatalogCost, routeOrderForFulfillment, shopifyOrderToDataPlusOrder,
} = require("../server");

const connectionString = process.env.CATALOG_MASTER_TEST_DATABASE_URL;
const scope = { tenantId: "organization-default", companyId: "linq-usa" };
const warehouse = { id: "wh", name: "Fixture Warehouse", isPhysical: true, status: "active" };
const connections = [{ id: "shopify-fixture", name: "Shopify", connected: true, settings: { channelEnabled: true } }];
const merchantSku = "SHOP-CATALOG-4PC";
const variantId = "gid://shopify/ProductVariant/123";
const packSize = 4;

function order(suffix = "1", lineOverrides = {}) {
  return shopifyOrderToDataPlusOrder({
    id: `gid://shopify/Order/${suffix}`, sourceName: "web", displayFinancialStatus: "PAID",
    lineItems: { edges: [{ node: {
      id: `gid://shopify/LineItem/${suffix}`, sku: merchantSku, title: "Product sold as a 4-pack",
      quantity: 1, variant: { id: variantId, sku: merchantSku }, ...lineOverrides,
    } }] },
  });
}

test("a verified Shopify DP group prices catalog cost for the complete selling unit", () => {
  const line = {
    sku: "BASE",
    originalSku: merchantSku,
    merchantSku,
    skuMappingMode: "shopify-merchant-sku",
    inventoryMultiplier: packSize,
    catalogIdentityMatch: {
      mode: "shopify-merchant-sku",
      productId: "base",
      catalogSku: "BASE",
      unitsPerSale: packSize,
    },
  };
  const product = { id: "base", sku: "BASE", cost: 2.5, uom: "EA", uomQty: 1, systemVariants: [], shadowSkus: [] };
  const result = resolveOrderLineCatalogCost({ source: "Shopify" }, line, new Map([["base", product]]));
  assert.equal(result.unitCost, 10);
  assert.equal(result.costIncludesInventoryMultiplier, true);
});

test("a new Shopify pack resolves the verified DP group and routes physical stock before the preferred supplier", { skip: !connectionString }, async (t) => {
  const url = new URL(connectionString);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && url.pathname.endsWith("_catalog_master_test"));
  const admin = new Pool({ connectionString });
  const schema = `shopify_dp_routing_${process.pid}`;
  await admin.query(`create schema ${schema}`);
  const pool = new Pool({ connectionString, options: `-c search_path=${schema}` });
  t.after(async () => {
    await pool.end();
    await admin.query(`drop schema ${schema} cascade`);
    await admin.end();
  });
  t.mock.method(postgres, "getPool", () => pool);
  t.mock.method(postgres, "isPostgresEnabled", () => true);
  const service = createCatalogMasterService({ getPool: () => pool });
  await pool.query(`
    create table products(product_id text primary key,sku text,title text,supplier text,vendor_sku text,mfr_part_number text,
      barcode text,uom text,uom_qty numeric,cost numeric,qty numeric,active boolean,to_be_discontinued boolean,raw jsonb,supplier_code text);
    insert into products(product_id,sku,active,uom,raw) values
      ('base','BASE',true,'EA','{}'),('alternate','ALT',true,'EA','{}'),('same-upc-other-group','WRONG',true,'EA','{}');
  `);
  const master = await service.ensure(scope, { id: "base", sku: "BASE" }, "fixture");
  await pool.query(`insert into catalog_master_members(tenant_id,master_id,product_id,source_sku,match_basis)
    values ($1,$2,'alternate','ALT','approved')`, [scope.tenantId, master.masterId]);
  for (const id of ["shopify-fixture", "other-shopify", "ebay-account"]) {
    const channel = id === "ebay-account" ? "ebay" : "shopify";
    await pool.query(`insert into catalog_channel_accounts(tenant_id,company_id,account_id,channel_key,channel_name,account_key,account_label,source_connection_id)
      values ($1,$2,$3,$4,$4,$3,$3,$3)`, [scope.tenantId, scope.companyId, id, channel]);
    await pool.query(`insert into catalog_listing_shadows(tenant_id,company_id,account_id,master_id,listing_shadow_id,source_product_id,merchant_sku,merchant_sku_key,
      remote_ids,status,settings,created_by,updated_by) values ($1,$2,$3,$4,$3,'base',$5,lower($5),jsonb_build_object('variantId',$6::text),'live',
      '{"unitsPerPack":4,"observation":{"status":"active","checkedAt":"2026-12-14T00:00:00Z"}}','fixture','fixture')`,
      [scope.tenantId, scope.companyId, id, master.masterId, merchantSku, id === "shopify-fixture" ? variantId : "gid://shopify/ProductVariant/789"]);
  }
  const vendor = (id, priority) => ({ id, name: id, active: true, status: "active", purchaseOrderRules: { sourcingPriority: priority } });
  const fixtureState = () => ({
    connections, warehouses: [warehouse], vendors: [vendor("preferred", 10), vendor("alternate", 20)],
    systemSettings: { inventoryDefaultSafetyStock: 0 }, inventoryLedger: [], purchaseRequirements: [], purchaseOrders: [],
  });
  const workflowSettings = { automation: { routePaidOrders: true }, allocationPolicy: {}, purchasePooling: { autoCreateDraftsAtCutoff: false } };
  const product = (id, sku, supplier, qty, stockQty) => ({
    id, sku, supplier, vendorSku: `${sku}-SUPPLIER`, cost: supplier === "preferred" ? 10 : 5, qty, stockQty,
    uom: "EA", uomQty: 4, active: true, warehouseStock: [{ warehouseId: "wh", qty, reserved: 0, available: qty }],
  });
  let stock = packSize;
  let preferredSupply = 12;
  t.mock.method(postgres, "readProductsByKeys", async (ids, options) => {
    assert.equal(options.directProductIds, true);
    assert.deepEqual([...ids].sort(), ["alternate", "base"]);
    return [product("base", "BASE", "preferred", 0, preferredSupply), product("alternate", "ALT", "alternate", stock, 12)];
  });
  t.mock.method(postgres, "readProductsForOrderSkus", async () => assert.fail("a verified Shopify listing bypasses fuzzy SKU lookup"));
  t.mock.method(postgres, "upsertProductsFromState", async () => assert.fail("the test cannot write catalog products"));
  t.mock.method(postgres, "saveOrder", async () => assert.fail("the test cannot write orders"));
  const create = async (sample, state = fixtureState()) => {
    await applyShopifyOrderCatalogMappings(state, [sample]);
    await ensureProductsForImportedOrders(state, [sample], { channel: "Shopify", createMissingOrderSkus: false });
    return state;
  };
  const physical = order();
  const stocked = await create(physical);
  assert.deepEqual(
    [physical.items[0].originalSku, physical.items[0].channelVariantId, physical.items[0].sku,
      physical.items[0].catalogIdentityMatch.remoteId, physical.items[0].inventoryMultiplier],
    [merchantSku, variantId, "BASE", master.masterSku, packSize],
  );
  const warehouseRoute = (await routeOrderForFulfillment(stocked, physical, { workflowSettings })).routes[0];
  assert.deepEqual([warehouseRoute.type, warehouseRoute.inventorySku, warehouseRoute.productId, warehouseRoute.inventoryQty],
    ["warehouse", "ALT", "alternate", packSize]);
  assert.equal(stocked.purchaseRequirements.length, 0);

  stock = packSize - 1;
  const purchase = order("2");
  const noPack = await create(purchase);
  const purchaseRoute = (await routeOrderForFulfillment(noPack, purchase, { workflowSettings })).routes[0];
  assert.deepEqual([purchaseRoute.type, purchaseRoute.vendorId, purchaseRoute.qty, purchaseRoute.inventoryQty, purchaseRoute.purchaseUnitsPerSale],
    ["purchase", "preferred", 1, packSize, packSize]);
  assert.equal(noPack.purchaseRequirements[0].vendorSku, "BASE-SUPPLIER");
  assert.equal(noPack.inventoryLedger.length, 0);
  noPack.orders = [purchase];
  const poDraft = createSupplierPurchaseOrdersFromOrders(noPack, [purchase.id]).purchaseOrders[0];
  assert.deepEqual([poDraft.items[0].sku, poDraft.items[0].qty, poDraft.items[0].uomQty, poDraft.items[0].inventoryQuantityMode],
    ["BASE", packSize, 1, "pieces"]);

  preferredSupply = packSize - 1;
  const shortSupplier = order("3");
  const alternateSupplier = await create(shortSupplier);
  const alternative = (await routeOrderForFulfillment(alternateSupplier, shortSupplier, { workflowSettings })).routes[0];
  assert.deepEqual([alternative.vendorId, alternative.supplierManagedSku, alternative.inventoryQty], ["alternate", "ALT", packSize]);

  const stale = order("4", { variant: { id: "gid://shopify/ProductVariant/789", sku: merchantSku } });
  await applyShopifyOrderCatalogMappings(fixtureState(), [stale]);
  assert.equal(stale.items[0].catalogIdentityMatch, undefined, "the other account or variant must not resolve this line");
  await pool.query("update products set uom='CS' where product_id='base'");
  const unknownInventoryUnit = order("6");
  await applyShopifyOrderCatalogMappings(fixtureState(), [unknownInventoryUnit]);
  assert.equal(unknownInventoryUnit.items[0].catalogIdentityMatch, undefined, "keep existing handling for inventory without a known piece basis");
  const refresh = order("1", { sku: "CHANGED-AFTER-SALE" });
  await applyShopifyOrderCatalogMappings(fixtureState(), [refresh], new Map([[physical.id, physical]]));
  assert.equal(refresh.items[0].catalogIdentityMatch.matchedAt, physical.items[0].catalogIdentityMatch.matchedAt);
  assert.equal(refresh.items[0].originalSku, merchantSku);
  assert.equal(refresh.items[0].inventoryMultiplier, packSize);
  const existing = order("5");
  await applyShopifyOrderCatalogMappings(fixtureState(), [existing], new Map([[existing.id, structuredClone(existing)]]));
  assert.equal(existing.items[0].catalogIdentityMatch, undefined, "existing unmapped lines keep the legacy path");
});
