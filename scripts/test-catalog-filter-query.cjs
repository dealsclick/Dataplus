const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { Client } = require('pg');

async function main() {
  const { boundedCatalogCount, catalogCountTimeoutMs } = require('../lib/catalog-count');
  const three = { supplier: 'True Value', channelStatus: 'ebay-ready', hasStock: true };
  const four = { ...three, hasImage: true };
  const five = { ...four, shippingClass: 'parcel' };
  const six = { ...five, active: false };
  assert.equal(catalogCountTimeoutMs({}), 8000);
  assert.equal(catalogCountTimeoutMs(three), 8000);
  assert.equal(catalogCountTimeoutMs(four), 20000);
  assert.equal(catalogCountTimeoutMs(five), 20000);
  assert.equal(catalogCountTimeoutMs(six), 30000);
  assert.equal(catalogCountTimeoutMs({ ...three, hasImage: '', active: [], shippingClass: ' | ' }), 8000);
  assert.equal(catalogCountTimeoutMs({ ...three, includedSuppliers: ['a','b'], shippingRules: {}, unknown: 'x' }), 8000);
  assert.equal(catalogCountTimeoutMs({ ...three, channelStatusAll: 'ebay-missing' }), 8000);
  assert.equal(catalogCountTimeoutMs({ ...three, createdFrom: '2026-09-01', createdTo: '2026-09-18' }), 20000);
  assert.equal(catalogCountTimeoutMs({ ...three, stockQty: 0 }), 20000);
  for (const fail of [false, true]) {
    const calls = []; let released = false;
    const pool = { connect: async () => ({ query: async sql => {
      calls.push(sql);
      if (sql === 'count') { if (fail) throw Object.assign(new Error('timeout'), { code: '57014' }); return { rows: [{ total: 4 }] }; }
      return { rows: [] };
    }, release: () => { released = true; } }) };
    const result = await boundedCatalogCount(pool, 'count', [], { preferBitmap: true });
    assert(calls.includes('set local enable_indexscan = off'));
    assert.equal(released, true);
    assert(calls.includes(fail ? 'rollback' : 'commit'));
    assert.equal(result.timedOut === true, fail);
  }
  for (const filters of [three, four, five, six]) {
    const calls = [];
    let released = false;
    const pool = { connect: async () => ({ query: async sql => {
      calls.push(sql);
      if (sql === 'count') return { rows: [{ total: 100 }] };
      return { rows: [] };
    }, release: () => { released = true; } }) };
    await boundedCatalogCount(pool, 'count', [], { filters });
    assert(calls.includes(`set local statement_timeout = '${catalogCountTimeoutMs(filters)}ms'`));
    assert(calls.includes('commit'));
    assert(released);
  }
  const connectionString = process.env.CATALOG_FILTER_TEST_DATABASE_URL;
  if (connectionString) {
    const url = new URL(connectionString);
    assert(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.pathname.endsWith('_test'),
      'CATALOG_FILTER_TEST_DATABASE_URL must use an isolated local _test database');
  }
  const client = new Client(connectionString ? { connectionString } : { host: '127.0.0.1', user: 'postgres', database: 'postgres', port: 5432 });
  await client.connect();
  const source = fs.readFileSync(path.join(__dirname, '../db.js'), 'utf8');
  const queries = [];
  const { createCatalogMasterService } = require('../lib/catalog-master-products');
  const { catalogSearchSummary } = require('../lib/catalog-search-summary');
  const scope = { tenantId: 'search-tenant', companyId: 'search-company' };
  const catalogMasterService = createCatalogMasterService({ getPool: () => client });
  const context = {
    brandAliases: require('../lib/catalog-brand-aliases'),
    CATALOG_IDENTITY_SCOPE: scope, catalogMasterService,
    EBAY_LAUNCH_READINESS_VERSION: '2026-09-24-v2',
    readStateField: async () => ({}),
    parseSearchTerms: require('../lib/multi-search').parseSearchTerms,
    shippingClassSql: require('../lib/shipping-filter-sql').shippingClassSql,
    process, getPool: () => ({ query: (sql, args) => { queries.push(sql); return client.query(sql, args); } }),
    initRelationalSchema: async () => {}, nullableString: value => value == null ? null : String(value).trim() || null,
    splitFilterValues: value => (Array.isArray(value) ? value : String(value || '').split('|')).filter(Boolean),
    parseFilterBoolean: value => ['true', '1'].includes(String(value)), productRowToState: row => ({ ...row, id: row.product_id }),
    hydrateProductsWithShopifyStatuses: async rows => rows, hydrateProductsWithVendorOffers: async rows => rows,
    hydrateProductsWithInventoryLevels: async rows => rows
  };
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('function vendorCatalogWhere('), source.indexOf('async function terminateStaleSupplierCoverageQueries(')), context);
  const defaultSourceHazardFilter = context.vendorCatalogWhere({ filters: {} });
  assert.match(defaultSourceHazardFilter.whereSql, /raw ->> 'hazardous'/);
  assert.deepEqual([...defaultSourceHazardFilter.params], [false]);
  assert.deepEqual([...context.vendorCatalogWhere({ filters: { hazardous: 'true' } }).params], [true]);
  assert.doesNotMatch(context.vendorCatalogWhere({ filters: { hazardous: 'true|false' } }).whereSql, /raw ->> 'hazardous'/);
  vm.runInContext(source.slice(source.indexOf('const PRODUCT_SEARCH_IDENTIFIERS'), source.indexOf('async function quickSearchOperations(')), context);
  vm.runInContext(source.slice(source.indexOf('async function listProducts('), source.indexOf('async function inventoryReportingSummary(')), context);
  try {
    await client.query('begin');
    await client.query('create schema catalog_query_fixture');
    await client.query('set local search_path to catalog_query_fixture');
    await context.brandAliases.ensureBrandAliases(client);
    await client.query(`create table products(product_id text primary key,sku text,title text,marketplace_title text,brand text,
      manufacturer text,mfr_part_number text,vendor_sku text,barcode text,category text,main_category text,source_category text,
      supplier text,supplier_code text,active boolean,to_be_discontinued boolean,uom text,uom_qty numeric,cost numeric,price numeric,
      qty numeric,default_image text,raw jsonb,created_at timestamptz,updated_at timestamptz);
      create table product_aliases(product_id text,alias_sku text,active boolean);
      create table inventory_levels(product_id text,location_key text,on_hand numeric,available numeric,reserved numeric,committed numeric,incoming numeric,updated_at timestamptz);
      create table walmart_documents(doc_key text primary key,data jsonb,updated_at timestamptz);
      create table vendors(name text, code text);
      create table category_channel_mappings(channel text,category_name text,channel_category_id text,status text);`);
    await client.query(require('../lib/shipping-filter-sql').shippingFunctionSql());
    const ready = { createdSource: 'Internal universal datadump', images: ['https://example.com/image.jpg'], ebayListing: { categoryId: '1', merchantLocationKey: 'loc', paymentPolicyId: 'pay', returnPolicyId: 'return', fulfillmentPolicyId: 'ship', launchReadiness: { status: 'ready', validatorVersion: '2026-09-24-v2', checkedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86400000).toISOString() } } };
    for (const [id, raw, date] of [['A', ready, '2026-09-08T23:59:59Z'], ['B', { ...ready, ebayListing: { offerId: 'offer' } }, '2026-09-08'], ['C', { ebayListing: { listingId: 'live' } }, '2026-09-09'], ['D', {}, '2026-09-07']]) {
      await client.query(`insert into products(product_id,sku,title,price,qty,raw,created_at) values($1,$1,'same',10,5,$2,$3)`, [id, JSON.stringify(raw), date]);
    }
    await client.query(`insert into inventory_levels(product_id,location_key,on_hand,available,reserved,committed,incoming,updated_at) values
      ('A','warehouse-a',3,2,1,0,0,now()),
      ('A','datawarehouse',20,20,0,0,0,now()),
      ('B','warehouse-a',0,0,0,0,0,now())`);
    await client.query(fs.readFileSync(path.join(__dirname, 'catalog-filter-indexes.sql'), 'utf8').replaceAll('CONCURRENTLY ', ''));
    const run = filters => context.listProducts({ fastPage: true, includeTotal: true, limit: 1, filters });
    await client.query("update products set brand=case sku when 'A' then 'GE' when 'B' then 'GENERAL ELECTRIC' end");
    assert.equal((await run({ brand: 'General Electric' })).total, 2);
    assert.equal((await run({ brand: 'GE' })).total, 2);
    const byName = await context.listProducts({ q: 'General Electric', fastPage: true, limit: 10 });
    assert.deepEqual([...byName.inventory].map(r => r.sku).sort(), ['A', 'B']);
    const supplier = context.vendorCatalogWhere({ filters: { brand: 'General Electric' }, brandRegistry: await context.brandAliases.readRegistry(client) });
    assert.deepEqual([...supplier.params[0]].sort(), ['ge', 'general electric']);
    await client.query("update products set brand=null");
    const missing = await run({ channelStatus: 'ebay-missing' });
    assert.equal(missing.total, 2); assert.equal(missing.inventory[0].sku, 'A'); assert.equal(missing.hasMore, true);
    const offer = await run({ channelStatus: 'ebay-offer' });
    assert.equal(offer.total, 1); assert.equal(offer.inventory[0].sku, 'B');
    const readyRows = await run({ channelStatus: 'ebay-offer|ebay-ready' });
    assert.equal(readyRows.total, 2);
    const physicalStock = await context.listProducts({ fastPage: true, includeTotal: true, limit: 100, filters: { inventoryLocationKeys: 'warehouse-a', inventoryAvailability: 'in-stock' } });
    assert.equal(physicalStock.total, 1); assert.equal(physicalStock.inventory[0].sku, 'A'); assert.equal(physicalStock.totalQty, 3);
    const physicalLocations = await context.listProducts({ fastPage: true, includeTotal: true, limit: 100, filters: { inventoryLocationKeys: 'warehouse-a' } });
    assert.equal(physicalLocations.total, 2); assert.equal(physicalLocations.totalQty, 3);
    const supplierStock = await context.listProducts({ fastPage: true, includeTotal: true, limit: 100, filters: { inventoryLocationKeys: 'datawarehouse', inventoryAvailability: 'in-stock' } });
    assert.equal(supplierStock.total, 1); assert.equal(supplierStock.inventory[0].sku, 'A'); assert.equal(supplierStock.totalQty, 20);
    const scoped = await context.listProducts({ fastPage: true, includeTotal: true, limit: 100, productIds: ['B'], filters: { channelStatus: 'ebay-ready' } });
    assert.equal(scoped.total, 0, 'selected IDs must not expand to other matching catalog products');
    await client.query("update products set active=false where product_id='A'");
    assert.equal((await run({ channelStatus: 'ebay-ready' })).total, 0);
    await client.query("update products set active=true,raw=raw || '{\"packageLength\":120,\"packageWidth\":2,\"packageHeight\":2,\"packageWeight\":20}'::jsonb where product_id='A'");
    assert.equal((await run({ channelStatus: 'ebay-ready' })).total, 0, 'LTL is not a launch candidate when blocked');
    await client.query("update products set raw=$1 where product_id='A'", [JSON.stringify(ready)]);
    const validatedReady = await run({ channelStatus: 'ebay-validated-ready' });
    assert.equal(validatedReady.total, 1); assert.equal(validatedReady.inventory[0].sku, 'A');
    await client.query("insert into products(product_id,sku,title,price,qty,raw,created_at) values('HAZ','HAZ','hazardous item',10,5,'{\"hazardous\":true}',now())");
    assert.equal((await run({})).total, 4, 'hazardous products are hidden by default');
    const hazardous = await run({ hazardous: 'true' });
    assert.equal(hazardous.total, 1); assert.equal(hazardous.inventory[0].sku, 'HAZ');
    assert.equal((await run({ hazardous: 'false' })).total, 4);
    assert.equal((await run({ hazardous: 'true|false' })).total, 5, 'explicitly selecting both states includes hazardous products');
    const dated = await run({ createdFrom: '2026-09-08', createdTo: '2026-09-08', creationSource: 'internal universal datadump' });
    assert.equal(dated.total, 2);
    await client.query("update products set raw=raw || '{\"createdSourceDetail\":\"Job import-a\"}'::jsonb where product_id='A'");
    await client.query("update products set raw=raw || '{\"createdSourceDetail\":\"Job import-b\"}'::jsonb where product_id='B'");
    const importScoped = await run({ createdSourceJobId: 'import-a' });
    assert.equal(importScoped.total, 1); assert.equal(importScoped.inventory[0].sku, 'A');
    const page2 = await context.listProducts({ fastPage: true, limit: 1, page: 2, sort: 'title', filters: { channelStatus: 'ebay-missing' } });
    assert.equal(page2.inventory[0].sku, 'D'); assert.equal(page2.hasMore, false);
    assert(queries.some(sql => /with catalog_page as materialized/.test(sql)));
    assert.equal(missing.inventory[0].raw.images, undefined);
    assert.equal(missing.inventory[0].default_image, '__dataplus_catalog_image__');
    const { classifyShipping } = require('../lib/shipping-classification');
    const { shippingClassSql } = require('../lib/shipping-filter-sql');
    const box = { packageLength: 10, packageWidth: 10, packageHeight: 10, packageWeight: 10 };
    const cases = [box, {}, { ...box, shippingClass: 'ltl' }, { ...box, packageWeight: 150 },
      { ...box, packageWeight: 151 }, { ...box, packageLength: 108, packageWidth: 10, packageHeight: 10 },
      { ...box, packageLength: 109 }, { ...box, packageLength: 65, packageWidth: 25, packageHeight: 25 },
      { ...box, packageLength: 66, packageWidth: 25, packageHeight: 25 },
      { ...box, shippingClassOverride: 'ltl' }, { ...box, shipMode: ['parcel', 'freight'] },
      { ...box, supplierFreightRequired: true }, { ...box, shippingClassOverride: 'parcel', packageWeight: 151 },
      { packageLength: 10, itemLength: 10, itemWidth: 10, itemHeight: 10, itemWeight: 2 },
      { original: { item_length: '5', item_width: '6', item_height: '7', item_weight: '1' } },
      { raw: box }, { ...box, packageWeight: 'bad' }, { ...box, shipMode: 'not freight' }];
    for (const rules of [{}, { shippingParcelMaxWeight: 5 }, { shippingHonorSupplierFreight: false }]) {
      for (const item of cases) {
        const result = await client.query(`select ${shippingClassSql('$1::jsonb', rules)} as value`, [JSON.stringify(item)]);
        assert.equal(result.rows[0].value, classifyShipping(item, rules).shippingClass, JSON.stringify({ item, rules }));
      }
    }
    await client.query("update products set raw = raw || $1::jsonb where sku = 'A'", [JSON.stringify(box)]);
    await client.query("update products set raw = raw || $1::jsonb where sku = 'B'", [JSON.stringify({ ...box, packageWeight: 151 })]);
    await client.query(fs.readFileSync(path.join(__dirname, 'catalog-shipping-index.sql'), 'utf8').replaceAll('CONCURRENTLY ', ''));
    const ground = await run({ shippingClass: 'parcel' });
    assert.equal(ground.total, 1); assert.equal(ground.inventory[0].sku, 'A');
    const freight = await run({ shippingClass: 'ltl' });
    assert.equal(freight.total, 1); assert.equal(freight.inventory[0].sku, 'B');
    const review = await run({ shippingClass: 'missing_measurements' });
    assert.equal(review.total, 2);
    const combined = await run({ shippingClass: 'parcel|ltl' });
    assert.equal(combined.total, 2); assert.equal(combined.hasMore, true);
    const combinedNext = await context.listProducts({ fastPage: true, limit: 1, page: 2, filters: { shippingClass: 'parcel|ltl' } });
    assert.equal(combinedNext.inventory[0].sku, 'B');
    assert.equal((await run({ shippingClass: 'parcel', channelStatus: 'ebay-offer' })).total, 0);
    assert.equal((await run({ shippingClass: 'parcel', shippingRules: { shippingParcelMaxWeight: 5 } })).total, 0);
    await client.query("insert into walmart_documents values('walmart.mapping.test', '{\"category\":\"Tools\",\"productType\":\"Hammers\"}',now())");
    const walmartBase = { upc:'71485109977', packageWeight:1, images:['https://example.com/item.jpg'] };
    const fixture = [
      ['WM-READY',walmartBase,true],
      ['WM-BADUPC',{...walmartBase,upc:'71485109978'},true],
      ['WM-INACTIVE',walmartBase,false],
      ['WM-LIVE',{walmartListing:{sku:'seller-live',publishedStatus:'PUBLISHED'}},true],
      ['WM-RETIRED',{walmartListing:{sku:'seller-retired',publishedStatus:'PUBLISHED',lifecycleStatus:'RETIRED'}},true],
      ['WM-SUBMITTED',{walmartListing:{sku:'seller-pending',feedId:'feed',ingestionStatus:'SUCCESS'}},true],
      ['WM-ERROR',{walmartListing:{sku:'seller-error',feedId:'feed',ingestionStatus:'DATA_ERROR'}},true],
      ['WM-APPROVAL',{walmartListing:{sku:'seller-approval',feedId:'feed',ingestionStatus:'DATA_ERROR',ingestionErrors:[{code:'X',message:'Health & Compliance approval required'}]}},true],
      ['WM-RETRY',{walmartListing:{sku:'seller-retry',feedId:'feed',ingestionStatus:'SYSTEM_ERROR',ingestionErrors:[{code:'ERR_INT_SYS_01010010',message:'Try again'}]}},true],
      ['WM-RELINK',{walmartListing:{sku:'seller-relink',feedId:'feed',ingestionStatus:'DATA_ERROR',ingestionErrors:[{code:'EXT_DATA_ERROR_57055656036668',message:'SKU and Product ID combination already exists'}]}},true],
      ['WM-CONDITION',{walmartListing:{sku:'seller-condition',feedId:'feed',ingestionStatus:'DATA_ERROR',ingestionErrors:[{code:'EXT_DATA_ERROR_59747109670058',message:'Product condition mismatch'}]}},true],
      ['WM-NULL',null,true]
    ];
    for (const [id,raw,active] of fixture) await client.query("insert into products(product_id,sku,title,price,category,active,raw) values($1,$1,'Walmart item',10,'Tools',$2,$3)",[id,active,raw]);
    const wm = async value => (await context.listProducts({fastPage:true,includeTotal:true,limit:100,filters:{channelStatus:value}}));
    assert.equal((await wm('walmart-live')).total,1);
    assert.equal((await wm('walmart-live')).inventory[0].sku,'WM-LIVE');
    assert.equal((await wm('walmart-detected')).total,8);
    assert.equal((await wm('walmart-not-live')).total,7);
    assert.equal((await wm('walmart-submitted')).total,1,'ingestion success is not live publication');
    assert.equal((await wm('walmart-error')).total,5);
    assert.equal((await wm('walmart-launch-exception')).total,6);
    assert.equal((await wm('walmart-accepted-not-live')).total,1);
    assert.equal((await wm('walmart-approval-required')).total,1);
    assert.equal((await wm('walmart-retryable-system')).total,1);
    assert.equal((await wm('walmart-needs-relink')).total,1);
    assert.equal((await wm('walmart-condition-mismatch')).total,1);
    assert.equal((await wm('walmart-other-rejection')).total,1);
    assert.equal((await wm('walmart-ready')).total,1);
    assert.equal((await wm('walmart-ready')).inventory[0].sku,'WM-READY','valid missing-zero UPC is eligible');
    assert.equal((await wm('walmart-not-ready')).total,7,'invalid UPC, inactive and missing fields are incomplete');
    assert.equal((await wm('walmart-missing')).total,8);
    assert.equal((await wm('walmart-live|walmart-error')).total,6);
    assert.equal((await context.listProducts({fastPage:true,includeTotal:true,limit:1,filters:{channelStatusAll:'walmart-detected|walmart-not-live'}})).total,7);
    await client.query("update products set updated_at=now()-interval '1 minute' where sku like 'WM-%'");
    await client.query("insert into walmart_documents values ('walmart.readiness.WM-READY', $1, now())", [JSON.stringify({existingOffer:{status:'ready'},newItem:{status:'blocked'}})]);
    assert.equal((await wm('walmart-offer-ready')).total,1);
    assert.equal((await wm('walmart-launch-ready')).total,1,'existing offer readiness ignores new-item blockers');
    assert.equal((await wm('walmart-launch-blocked')).total,0);
    await client.query("update products set category='Unmapped' where sku='WM-READY'");
    assert.ok(!(await wm('walmart-not-ready')).inventory.some(row=>row.sku==='WM-READY'),'missing local category is not an offer blocker');
    await client.query("update walmart_documents set data=$1 where doc_key='walmart.readiness.WM-READY'", [JSON.stringify({existingOffer:{status:'error'},newItem:{status:'ready'}})]);
    assert.equal((await wm('walmart-launch-ready')).total,0,'failed lookup cannot choose a new-item launch route');
    assert.equal((await wm('walmart-launch-blocked')).total,1);
    await client.query("update walmart_documents set data=$1 where doc_key='walmart.readiness.WM-READY'", [JSON.stringify({existingOffer:{status:'not_found'},newItem:{status:'ready'}})]);
    assert.equal((await wm('walmart-launch-ready')).total,1,'new item is eligible when offer lookup found no match');
    await client.query("update walmart_documents set data=$1 where doc_key='walmart.readiness.WM-READY'", [JSON.stringify({existingOffer:{status:'ready'},newItem:{status:'blocked'}})]);

    assert.equal((await wm('walmart-new-ready')).total,0);
    assert.equal((await wm('walmart-new-blocked')).total,1);
    assert.equal((await wm('walmart-offer-ready|walmart-new-blocked')).total,1);
    await client.query("update products set updated_at=now()+interval '1 minute' where sku='WM-READY'");
    assert.equal((await wm('walmart-offer-ready')).total,0,'edited products require a recheck');
    await client.query("update products set updated_at=now()-interval '2 days' where sku='WM-READY'");
    await client.query("update walmart_documents set updated_at=now()-interval '25 hours' where doc_key='walmart.readiness.WM-READY'");
    assert.equal((await wm('walmart-offer-ready')).total,0,'old assessments expire');
    await client.query("insert into vendors values ('D&H', 'DH'), ('Other alias','DH'), ('Uncoded',null)");
    await client.query("update products set supplier='D&H',supplier_code='DH' where sku='A'");
    await client.query("update products set supplier='Feed label',supplier_code='DH' where sku='B'");
    await client.query("update products set supplier='Uncoded',supplier_code=null where sku='C'");
    assert.equal((await run({ supplier: 'd&h' })).total, 2);
    assert.equal((await run({ supplier: 'DH' })).total, 2);
    assert.equal((await run({ supplier: 'Other alias', shippingClass: 'parcel' })).total, 1);
    assert.equal((await run({ supplier: 'd&h', shippingClass: 'ltl', channelStatus: 'ebay-offer' })).total, 1);
    assert.equal((await run({ supplier: 'd&h|Uncoded' })).total, 3);
    assert.equal((await run({ supplier: 'unknown' })).total, 0);
    assert.equal((await run({ supplier: 'Uncoded' })).total, 1);
    await catalogMasterService.init();
    await client.query(`insert into catalog_master_products(tenant_id,master_id,master_number,master_sku,status,merged_into_master_id,created_by) values
      ('search-tenant','match',10016,'DP10016','active',null,'fixture'),
      ('search-tenant','merged',10017,'DP10017','merged','match','fixture');
      insert into catalog_master_members(tenant_id,master_id,product_id,source_sku,match_basis,is_primary) values
      ('search-tenant','match','HAZ','HAZ','original-product',true),
      ('search-tenant','match','A','A','approved-match',false);
      insert into product_aliases values('A','BUS-ALIAS',true),('D','BUS-OLD-ALIAS',false);
      update products set mfr_part_number='08285',barcode='030772082850',raw=raw || '{"image":"","originalImage":"https://example.com/dawn.png"}'::jsonb where sku='HAZ';
      insert into catalog_channel_accounts(tenant_id,company_id,account_id,channel_key,channel_name,account_key,account_label,source_connection_id,status) values
      ('search-tenant','search-company','shop-one','temu','Temu','one','Shop one','temu','active'),
      ('search-tenant','search-company','shop-two','temu','Temu','two','Shop two','temu','active'),
      ('search-tenant','search-company','shop-disabled','whatnot','Whatnot','disabled','Disabled','whatnot','inactive'),
      ('search-tenant','different-company','shop-other','walmart','Walmart','other','Other company','walmart','active');
      insert into catalog_listing_shadows(tenant_id,company_id,account_id,listing_shadow_id,master_id,merchant_sku,merchant_sku_key,remote_ids,status,settings,created_by,updated_by)
      values ('search-tenant','search-company','shop-one','listing-live','match','temu-1','temu-1','{"productId":"919"}','live','{"observation":{"checkedAt":"2026-12-09T00:00:00Z"}}','fixture','fixture'),
      ('search-tenant','search-company','shop-two','listing-inactive','match','temu-2','temu-2','{"productId":"919"}','inactive','{}','fixture','fixture'),
      ('search-tenant','search-company','shop-disabled','listing-disabled','match','disabled','disabled','{"listingId":"911"}','live','{}','fixture','fixture'),
      ('search-tenant','different-company','shop-other','listing-other','match','other','other','{"itemId":"912"}','live','{}','fixture','fixture');`);
    const search = (q, filters = {}) => context.listProducts({ q, fastPage: true, includeSearchTotal: true, limit: 5, filters });
    const dp = await search('dp-10016');
    assert.equal(dp.total, 1, 'DP searches return a single primary row with a known total');
    assert.equal(dp.inventory[0].sku, 'HAZ');
    assert.equal(dp.inventory[0].matchLabel, 'DP Remote ID');
    assert.equal(dp.inventory[0].default_image, '__dataplus_catalog_image__');
    assert.equal((await search('dp10017')).inventory[0].sku, 'HAZ', 'merged IDs resolve to the surviving identity');
    assert.equal((await search('a')).inventory[0].sku, 'A', 'the supplier SKU opens its own source row');
    assert.equal((await search('DP10016', { hazardous: 'false' })).total, 0, 'explicit filters still apply');
    assert.equal((await search('DP99999')).total, 0);
    assert.equal((await context.quickSearchProducts('a'))[0].match_label, 'SKU');
    assert.equal((await context.quickSearchProducts('DP10016'))[0].match_label, 'DP Remote ID');
    assert.equal((await context.quickSearchProducts('030772082850'))[0].match_label, 'UPC');
    assert.equal((await context.quickSearchProducts('BUS-ALIAS'))[0].sku, 'A');
    assert.equal((await context.quickSearchProducts('BUS-OLD-ALIAS')).length, 0);
    assert.equal((await context.quickSearchProducts('hazardous item'))[0].sku, 'HAZ');
    assert.equal((await context.quickSearchProducts('haz%')).length, 0);
    const identities = await catalogMasterService.readSearchIdentities(scope, ['HAZ', 'A', 'D']);
    assert.equal(identities.get('A').remoteId, 'DP10016');
    assert.equal(identities.has('D'), false);
    assert.deepEqual(identities.get('HAZ').listings.map(row => row.accountId), ['shop-one']);
    const product = { sku: 'HAZ', shortTitle: 'Dish soap', mfrPartNumber: '08285', barcode: '030772082850', matchLabel: 'DP Remote ID',
      warehouseStock: [{ warehouseId: 'warehouse-a', qty: 3, reserved: 1 }, { warehouseId: 'datawarehouse', available: 20 }],
      shopifyId: 'gid://shopify/Product/123', shopifyPublished: true, shopifyStatus: 'ACTIVE',
      ebayListing: { listingId: 'ebay-one', ebayStatus: 'Active', liveState: 'live', liveVerifiedAt: '2026-12-10' },
      temuListings: { 'shop-two': { productId: '919', status: 'inactive', checkedAt: '2026-12-12' } },
      channelSellingStatus: { ebay: { status: 'inactive' } } };
    const summary = catalogSearchSummary(product, identities.get('HAZ'), { image: '/fixture.jpg' });
    assert.equal(summary.name, 'Dish soap');
    assert.equal(summary.href, '/products/master/DP10016');
    assert.equal(summary.image, '/fixture.jpg');
    assert.equal(summary.barcode, '030772082850');
    assert.deepEqual(summary.inventory, { available: 22, physical: 2, supplier: 20 });
    assert.deepEqual(summary.channels, [
      { key: 'ebay', name: 'eBay', paused: true },
      { key: 'shopify', name: 'Shopify', paused: false },
      { key: 'temu', name: 'Temu', paused: false },
    ]);
    const ended = { ...product, temuListings: { 'shop-one': { goodsId: '919', status: 'off_sale', updatedAt: '2026-12-11' } } };
    assert.equal(catalogSearchSummary(ended, identities.get('HAZ')).channels.some(row => row.key === 'temu'), false);
    assert.deepEqual(catalogSearchSummary({ warehouseStock: [{ warehouseId: 'datawarehouse', available: 0 }], ebayListing: { offerId: 'draft' } }).inventory,
      { available: 0, physical: null, supplier: 0 });
    assert.equal(catalogSearchSummary({ warehouseStock: [{ qty: '' }], qty: '' }).inventory.available, null);
    await client.query("delete from products where product_id='HAZ'");
    assert.equal((await search('DP10016')).inventory[0].sku, 'A', 'a surviving confirmed supplier is still searchable');
    assert.equal((await catalogMasterService.lookup(scope, { masterSku: 'DP10016' })).primarySku, 'A');
    console.log('Catalog query tests passed with indexed DP ID and SKU search, channel evidence, inventory, filters and pagination.');
  } finally { await client.query('rollback'); await client.end(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
