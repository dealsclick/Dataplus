const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createWalmartClient, identifier, mapOrder, taxonomyRows, mergeOrderLines } = require('../lib/walmart-client');
const { createWalmartMarketplace, validatePayload, walmartStatusReconciliationCandidatesFromDatabase } = require('../lib/walmart-marketplace');
const { createWalmartCredentials } = require('../lib/walmart-credentials');
const { inventoryAmount, shipmentPayload } = require('../lib/walmart-operations');
const { mappingRevision } = require('../lib/walmart-category-projection');
// Pacing has its own requester tests; this suite exercises mocked marketplace workflows.
const bulkModule = require('../lib/walmart-bulk-launch');
const originalBulkRequester = bulkModule.createBulkRequester;
bulkModule.createBulkRequester = options => originalBulkRequester({ ...options, sleep: async () => {} });
const response = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
let rawOrderDate = 1700000000000;
const rawOrder = (id = '10001') => ({ purchaseOrderId: id, customerOrderId: 'customer-1', orderDate: rawOrderDate, shippingInfo: { postalAddress: { name: 'Fixture buyer', address1: '1 Test St', city: 'Test', state: 'NY', postalCode: '10001', country: 'USA' } }, orderLines: { orderLine: [{ lineNumber: '1', item: { sku: 'TEST', productName: 'Test item' }, orderLineQuantity: { amount: '2' }, charges: { charge: [{ chargeType: 'PRODUCT', chargeAmount: { amount: 20, currency: 'USD' }, tax: { taxAmount: { amount: 2 } } }, { chargeType: 'SHIPPING', chargeAmount: { amount: 5 } }] }, orderLineStatuses: { orderLineStatus: [{ status: 'Shipped', statusQuantity: { amount: '1' } }, { status: 'Acknowledged', statusQuantity: { amount: '1' } }] } }] } });

async function main() {
  const { applyWalmartSettings } = require('../lib/walmart-settings');
  const { walmartLaunchShippingReview } = require('../lib/walmart-launch-shipping');
  const marketplaceSource = fs.readFileSync(path.join(__dirname, '../lib/walmart-marketplace.js'), 'utf8');
  assert.match(marketplaceSource, /inventoryFreshness/, 'scheduled Walmart inventory checks the latest universal datadump attempt');
  const enabledSettings = applyWalmartSettings({ channelEnabled: false, walmartEnvironment: 'production' }, { settings: { channelEnabled: true, walmartLaunchEnabled: true, walmartOrderLookbackDays: 45, clientSecret: 'must-not-save' } });
  assert.equal(enabledSettings.channelEnabled, true);
  assert.equal(enabledSettings.walmartLaunchEnabled, true);
  const parcel = { packageLength: 20, packageWidth: 12, packageHeight: 8, packageWeight: 10 };
  assert.equal(walmartLaunchShippingReview(parcel).blocked, false);
  assert.equal(walmartLaunchShippingReview({ ...parcel, supplierFreightRequired: true }).code, 'freight_or_ltl');
  assert.equal(walmartLaunchShippingReview({ packageLength: 20, packageWeight: 10 }).code, 'shipping_measurements_required');
  assert.equal(walmartLaunchShippingReview({ packageLength: 40, packageWidth: 3, packageHeight: 3, packageWeight: 8 }).code, 'long_narrow_package_review');
  assert.equal(walmartLaunchShippingReview({ packageLength: 39.99, packageWidth: 3, packageHeight: 3, packageWeight: 8 }).blocked, false);
  assert.equal(walmartLaunchShippingReview({ packageLength: 40, packageWidth: 7, packageHeight: 3, packageWeight: 8 }).blocked, false);
  const eachFromCase = { packageLength: 48, packageWidth: 40, packageHeight: 40, packageWeight: 2304, itemLength: 20, itemWidth: 12, itemHeight: 2, itemWeight: 48 };
  assert.equal(walmartLaunchShippingReview(eachFromCase, { sellingUnitQty: 1, sourcePackQty: 48 }).blocked, false);
  assert.equal(walmartLaunchShippingReview(eachFromCase, { sellingUnitQty: 48, sourcePackQty: 48 }).code, 'freight_or_ltl');
  const poleCase = { packageLength: 73, packageWidth: 4.5, packageHeight: 3, packageWeight: 18, itemLength: 72, itemWidth: 1.31, itemHeight: 1.31, itemWeight: 4.5 };
  assert.equal(walmartLaunchShippingReview(poleCase, { sellingUnitQty: 1, sourcePackQty: 4 }).code, 'long_narrow_package_review');
  assert.equal(enabledSettings.walmartOrderLookbackDays, 45);
  assert.equal(enabledSettings.clientSecret, undefined);
  assert.equal(applyWalmartSettings(enabledSettings, { settings: { channelEnabled: false } }).channelEnabled, false);
  const settlementOnlySettings = applyWalmartSettings({
    ...enabledSettings,
    walmartOrdersEnabled: true,
    walmartOrderScheduleEnabled: true,
    walmartReturnsEnabled: true,
    walmartReturnScheduleEnabled: true,
    walmartInventoryEnabled: true,
    walmartInventoryScheduleEnabled: true,
    walmartPriceEnabled: true,
    walmartOrderUpdatesEnabled: true,
    walmartWebhooksEnabled: true,
    walmartFeedPollingEnabled: true,
    createMissingOrderSkusFromSource: true
  }, { settings: { walmartOperatingMode: 'settlements_only' } });
  assert.equal(settlementOnlySettings.channelEnabled, true);
  assert.equal(settlementOnlySettings.walmartSettlementImportEnabled, true);
  for (const field of ['walmartOrdersEnabled', 'walmartOrderScheduleEnabled', 'walmartReturnsEnabled', 'walmartReturnScheduleEnabled', 'walmartInventoryEnabled', 'walmartInventoryScheduleEnabled', 'walmartPriceEnabled', 'walmartOrderUpdatesEnabled', 'walmartWebhooksEnabled', 'walmartFeedPollingEnabled', 'createMissingOrderSkusFromSource']) assert.equal(settlementOnlySettings[field], false, `${field} is off in settlements-only mode`);
  assert.throws(() => applyWalmartSettings({}, { settings: { walmartMinMarginPercent: 100 } }), /Invalid/);
  assert.throws(() => applyWalmartSettings({}, { settings: { walmartEnvironment: 'global' } }), /Invalid/);
  assert.throws(() => applyWalmartSettings({}, { settings: { walmartOperatingMode: 'inventory_only' } }), /Invalid/);

  let candidateQuery = '';
  const candidateIds = await walmartStatusReconciliationCandidatesFromDatabase({
    query: async (sql, values) => {
      candidateQuery = sql;
      assert.deepEqual(values, [90]);
      return { rows: [{ purchase_order_id: 'PO-TRACKING-MISSING' }, { purchase_order_id: 'PO-ACTIVE' }] };
    }
  });
  assert.deepEqual(candidateIds, ['PO-TRACKING-MISSING', 'PO-ACTIVE']);
  assert.match(candidateQuery, /order_shipment_tracking/, 'status reconciliation uses the indexed tracking table');
  assert.doesNotMatch(candidateQuery, /select\s+\*/i, 'status reconciliation does not load complete order documents');

  assert.equal(identifier({ upc: '036000291452' }).value, '036000291452');
  assert.throws(() => identifier({ upc: '036000291453' }), /check digit/);
  assert.deepEqual(identifier({ upc: '36000291452' }), { kind: 'upc', value: '036000291452', productIdType: 'UPC' });
  assert.equal(identifier({ barcode: 36000291452 }).value, '036000291452');
  assert.equal(identifier({ upc: ' 36000291452 ' }).value, '036000291452');
  assert.equal(identifier({ upc: '0036000291452' }).value, '0036000291452');
  assert.equal(identifier({ gtin: '00036000291452' }).value, '00036000291452');
  assert.throws(() => identifier({ upc: '36000291453' }), /check digit/);
  for (const value of ['3600029145', '03600029145X', '3.6000291452e10', '00000000000', '000000000000']) assert.throws(() => identifier({ upc: value }));
  const order = mapOrder(rawOrder());
  assert.equal(order.id, 'walmart-10001'); assert.equal(order.total, 27); assert.equal(order.items[0].price, 10);
  assert.equal(order.external.purchaseOrderId, '10001'); assert.equal(order.external.customerOrderId, 'customer-1');
  assert.equal(order.marketplaceReferences.find(reference => reference.type === 'purchaseOrderId')?.value, '10001');
  assert.equal(order.marketplaceReferences.find(reference => reference.type === 'customerOrderId')?.value, 'customer-1');
  assert.equal(order.items[0].remainingQty, 1); assert.equal(order.status, 'processing'); assert.equal(order.productCost, null);
  assert.equal(order.financialStatus, 'Authorized'); assert.equal(order.paidAmount, null);
  const externallyShipped = rawOrder('external-shipment');
  externallyShipped.orderLines.orderLine[0].orderLineStatuses.orderLineStatus = [{ status: 'Shipped', statusQuantity: { amount: '2' }, trackingInfo: { shipDateTime: 1700100000000, carrierName: { carrier: 'FEDEX' }, methodCode: 'GROUND', trackingNumber: 'TRACK-EXTERNAL', trackingURL: 'https://www.walmart.com/tracking?tracking_id=TRACK-EXTERNAL' } }];
  const importedShipment = mapOrder(externallyShipped);
  assert.equal(importedShipment.status, 'fulfilled');
  assert.equal(importedShipment.trackingNumber, 'TRACK-EXTERNAL');
  assert.equal(importedShipment.shippingCarrier, 'FEDEX');
  assert.equal(importedShipment.shippingService, 'GROUND');
  assert.equal(importedShipment.shipments[0].trackingUrl, 'https://www.walmart.com/tracking?tracking_id=TRACK-EXTERNAL');
  assert.equal(importedShipment.shipments[0].channelSync.status, 'synced');
  const mapped = mergeOrderLines(order.items, [{ sourceLineId: '1', sku: 'INTERNAL-SKU', skuMappedAt: '2026-01-01', cost: 7 }]);
  assert.equal(mapped[0].sku, 'INTERNAL-SKU'); assert.equal(mapped[0].cost, 7); assert.equal(mapped[0].remainingQty, 1);
  const inventoryDb = { warehouses: [{ id: 'physical', isPhysical: true }], vendors: [] };
  const inventoryRules = { walmartWarehouseId: 'physical', walmartSafetyQty: 1, walmartMaxQuantity: 3 };
  const inventoryProduct = { active: true, warehouseStock: [{ warehouseId: 'physical', qty: 24, reserved: 4 }, { warehouseId: 'virtual', qty: 10000 }] };
  assert.equal(inventoryAmount(inventoryProduct, inventoryDb, inventoryRules, 4), 3);
  assert.equal(inventoryAmount(
    { active: true, warehouseStock: [{ warehouseId: 'datawarehouse', qty: 40, reserved: 2, inventorySourceType: 'supplier_feed' }] },
    { warehouses: [{ id: 'datawarehouse', inventorySourceType: 'supplier_feed', isPhysical: false }], vendors: [] },
    { walmartWarehouseId: 'datawarehouse', walmartSafetyQty: 3, walmartMaxQuantity: 0 },
    1
  ), 35, 'Walmart uses the current persisted supplier-feed quantity without a datadump job gate');
  assert.equal(inventoryAmount({ ...inventoryProduct, active: false }, inventoryDb, inventoryRules, 4), 0);
  assert.throws(() => inventoryAmount(inventoryProduct, { warehouses: [{ id: 'physical', isPhysical: false }] }, inventoryRules, 4), /physical/);
  const shippingOrder = mapOrder(rawOrder());
  shippingOrder.shipments = [{ id: 'shipment', status: 'shipped', trackingNumber: 'TRACKING', carrier: 'UPS', service: 'Standard', shipDate: '2024-01-01', lines: [{ lineIndex: 0, qtyFulfilled: 1 }] }];
  const walmartShipment = shipmentPayload(shippingOrder, rawOrder(), 'shipment').orderShipment.orderLines.orderLine[0];
  assert.equal(walmartShipment.lineNumber, '1');
  assert.equal(walmartShipment.orderLineStatuses.orderLineStatus[0].trackingInfo.carrierName.carrier, 'UPS');
  assert.equal(walmartShipment.orderLineStatuses.orderLineStatus[0].trackingInfo.methodCode, 'Standard');
  shippingOrder.shipments[0].status = 'label_purchased';
  shippingOrder.shipments[0].trackingStatus = 'awaiting_pickup';
  assert.equal(shipmentPayload(shippingOrder, rawOrder(), 'shipment').orderShipment.orderLines.orderLine[0].lineNumber, '1');
  shippingOrder.shipments[0].trackingStatus = 'in_transit';
  assert.equal(shipmentPayload(shippingOrder, rawOrder(), 'shipment').orderShipment.orderLines.orderLine[0].lineNumber, '1');
  shippingOrder.shipments[0].status = 'delivered';
  shippingOrder.shipments[0].trackingStatus = 'delivered';
  assert.equal(shipmentPayload(shippingOrder, rawOrder(), 'shipment').orderShipment.orderLines.orderLine[0].lineNumber, '1');
  shippingOrder.shipments[0].status = 'shipped';
  shippingOrder.shipments[0].carrier = 'Amazon Shipping';
  assert.throws(() => shipmentPayload(shippingOrder, rawOrder(), 'shipment'), /not supported by Walmart/);
  shippingOrder.shipments[0].carrier = 'UPS';
  shippingOrder.shipments[0].shipDate = new Date(shippingOrder.orderDate).toISOString().slice(0, 10);
  const normalizedShipTime = shipmentPayload(shippingOrder, rawOrder(), 'shipment').orderShipment.orderLines.orderLine[0].orderLineStatuses.orderLineStatus[0].trackingInfo.shipDateTime;
  assert.equal(typeof normalizedShipTime, 'number', 'Walmart receives shipment time as epoch milliseconds');
  assert.ok(normalizedShipTime > new Date(shippingOrder.orderDate).getTime(), 'same-day shipment time is later than the order timestamp');
  assert.equal(new Date(normalizedShipTime).toISOString().slice(0, 10), new Date(shippingOrder.orderDate).toISOString().slice(0, 10));
  shippingOrder.shipments[0].lines[0].qtyFulfilled = 2;
  assert.throws(() => shipmentPayload(shippingOrder, rawOrder(), 'shipment'), /insufficient/);
  const canceled = rawOrder(); canceled.orderLines.orderLine[0].orderLineStatuses.orderLineStatus = [{ status: 'Cancelled', statusQuantity: { amount: '2' } }];
  assert.equal(mapOrder(canceled).status, 'canceled');
  assert.equal(taxonomyRows({ itemTaxonomy: [{ category: 'Tools', productTypeGroup: [{ productTypeGroupName: 'Hand tools', productType: [{ productTypeName: 'Hammers' }] }] }] })[0].path, 'Tools > Hand tools > Hammers');
  const schema = { type: 'object', required: ['warranty'], properties: { warranty: { enum: ['Yes','No'] }, url: { type: 'string', format: 'uri' } }, if: { properties: { warranty: { const: 'Yes' } } }, then: { required: ['url'] } };
  assert.ok(validatePayload(schema, { warranty: 'Yes' }).some(e => e.field.includes('url')));
  assert.equal(validatePayload(schema, { warranty: 'No' }).length, 0);

  let enabled = false, calls = [];
  const client = createWalmartClient({ channel: async () => ({ settings: { channelEnabled: enabled } }), env: { WALMART_CLIENT_ID: 'test', WALMART_CLIENT_SECRET: 'secret' }, fetchImpl: async (url, options) => { calls.push([url, options]); return url.endsWith('/token') ? response({ access_token: 'token', expires_in: 900 }) : response({ ok: true }); } });
  await assert.rejects(client.request('/v3/orders'), /Enable Walmart/); assert.equal(calls.length, 0);
  enabled = true; await client.request('/v3/orders'); await client.request('/v3/items');
  assert.equal(calls.filter(([url]) => url.endsWith('/token')).length, 1);
  assert.equal(calls[0][0], 'https://marketplace.walmartapis.com/v3/token');
  assert.equal(calls[0][1].body, 'grant_type=client_credentials');
  for (const [url, options] of calls) {
    assert.equal(new URL(url).origin, 'https://marketplace.walmartapis.com');
    assert.equal(options.headers['WM_MARKET'], 'us');
  }
  assert.equal(calls[1][1].headers['WM_SEC.ACCESS_TOKEN'], 'token'); assert.equal(calls[1][1].redirect, 'error');
  await assert.rejects(client.request('https://attacker.test'), /Invalid/);
  let writes = 0;
  const noRetry = createWalmartClient({ channel: async () => ({ settings: { channelEnabled: true } }), env: { WALMART_CLIENT_ID: 'x', WALMART_CLIENT_SECRET: 'y' }, fetchImpl: async url => { if (url.endsWith('/token')) return response({ access_token: 't' }); writes++; return response({}, 503); } });
  await assert.rejects(noRetry.request('/v3/feeds', { method: 'POST', body: {} }), /503/); assert.equal(writes, 1);

  const documents = new Map(), jobs = new Map(), orders = new Map();
  let channel = { id: 'walmart-test', name: 'Walmart', settings: { channelEnabled: true, walmartOrdersEnabled: true, walmartLaunchEnabled: true, walmartEnvironment: 'production' } };
  let product = { id: 'product-test', sku: 'TEST', upc: '036000291452', active: true, title: 'Test item', packageLength: 12, packageWidth: 8, packageHeight: 4, packageWeight: 1 };
  let bulkProducts = null, matchSelectionKeys = ['TEST'], forcedStopJobId = '', failListingSave = false, feedSizes = [], feedBodies = [], sellingUnitPolicy = null;
  let sellerResult = [], sellerStatus = 200, failFeed = false, throttleFeed = false, lagCalls = 0, lagValue = 0;
  let feedCheckResponse = null, feedCheckStatus = 200;
  let submits = 0, pages = 0, statusRefreshCalls = 0, cancelFirstOrder = false, specSearchCalls = 0, defaultSearchCalls = 0, zeroWrites = [], reactivateOnZero = false, trackingPosts = 0, acknowledgementPosts = 0, retireDeletes = 0, readDbCalls = 0;
  let trackingRemote = rawOrder('tracking-order');
  trackingRemote.orderLines.orderLine[0].orderLineStatuses.orderLineStatus = [{ status: 'Created', statusQuantity: { amount: '2' } }];
  let nodesResponse = [{ shipNode: '90071992547409931', shipNodeName: 'Main warehouse', status: 'ACTIVE', nodeType: 'PHYSICAL' }];
  let taxonomyResponse = { version: '5.0', itemTaxonomy: [{ category: 'Home', productTypeGroup: [{ productTypeGroupName: 'Tools', productType: [{ productTypeName: 'Hammers' }] }] }] };
  const query = async (sql, args = []) => {
    if (sql.includes("doc_key like 'walmart.category-review.%'")) return { rows: [...documents.entries()].filter(([key, data]) => key.startsWith('walmart.category-review.') && args[0].includes(data.category.toLowerCase())).map(([, data]) => ({ data: structuredClone(data) })) };
    if (sql.includes("doc_key like 'walmart.mapping.%'")) return { rows: [...documents.entries()].filter(([key]) => key.startsWith('walmart.mapping.')).map(([, data]) => ({ data: structuredClone(data) })) };
    if (sql.startsWith('select data')) return { rows: documents.has(args[0]) ? [{ data: structuredClone(documents.get(args[0])) }] : [] };
    if (sql.startsWith('insert into walmart_documents')) {
      if (failListingSave && args[0].startsWith('walmart.listing.')) { failListingSave = false; throw new Error('Simulated restart after feed acceptance'); }
      if (sql.includes('returning doc_key') && documents.has(args[0]) && mappingRevision(documents.get(args[0])) !== mappingRevision(JSON.parse(args[2]))) return { rows: [] };
      documents.set(args[0], JSON.parse(args[1]));
      if (sql.includes('returning doc_key')) return { rows: [{ doc_key: args[0] }] };
    }
    if (sql.includes('from order_records orders') && sql.includes('order_shipment_tracking')) {
      return { rows: [...orders.values()].map(order => ({ purchase_order_id: order.marketplaceOrderId || order.external?.purchaseOrderId })).filter(row => row.purchase_order_id) };
    }
    return { rows: [] };
  };
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dataplus-walmart-test-'));
  const credentials = createWalmartCredentials({ directory: dir, env: {} });
  credentials.save('production', { clientId: 'fixture', clientSecret: 'secret-one', channelType: 'assigned', channelTypeId: 'walmart-test-channel' });
  assert.equal(credentials.status('production').secretConfigured, true);
  assert.equal(JSON.stringify(credentials.status('production')).includes('secret-one'), false);
  credentials.save('production', { clientId: 'fixture', clientSecret: '', channelType: 'direct' });
  assert.equal(credentials.get('production').clientSecret, 'secret-one');
  assert.equal(credentials.get('production').channelTypeId, '');
  assert.throws(() => credentials.save('production', { clientId: 'other', channelType: 'direct' }), /matching client secret/);
  credentials.save('sandbox', { clientId: 'sandbox-fixture', clientSecret: 'sandbox-secret', channelType: 'direct' });
  assert.equal(credentials.get('production').clientSecret, 'secret-one');
  assert.equal(createWalmartCredentials({ directory: dir, env: {} }).get('sandbox').clientId, 'sandbox-fixture', 'separate processes read saved credentials');
  process.env.WALMART_CLIENT_ID = 'fixture'; process.env.WALMART_CLIENT_SECRET = 'fixture';
  process.env.WALMART_SANDBOX_CLIENT_ID = 'fixture'; process.env.WALMART_SANDBOX_CLIENT_SECRET = 'fixture';
  let matchResponse = null, readinessPackSize = 1;
  let catalogResponse = { items: [{ itemId: '5599914216' }] };
  let connectionReads = 0, operationalContextReads = 0;
  let inventoryFreshness = { safe: true };
  const service = createWalmartMarketplace({ readinessRemoteLimit: 1, readConnections: async () => { connectionReads++; return [channel]; }, readOperationalContext: async () => { operationalContextReads++; return { vendors: [], warehouses: [{ id: 'physical', isPhysical: true }] }; }, inventoryFreshness: async () => inventoryFreshness, packSize: () => readinessPackSize, sourcePackSize: p => Number(p.uomQty || 1), sellingUnits: () => sellingUnitPolicy, matchSelectionPage: async (_payload, page) => ({ keys: page === 1 ? matchSelectionKeys : [], hasMore: false }), listWalmartPublishedProductKeys: async () => ({ keys: [], hasMore: false }), credentials, postgres: { isPostgresEnabled: () => true, getPool: () => pool, readStateField: async () => { throw new Error('Relational channel lookup should be used.'); }, readChannelOrderForReturn: async (source, reference) => { assert.equal(source, 'Walmart'); assert.equal(reference.existsOnly, true); return orders.has(`walmart-${reference.orderId}`); }, readOrderByKey: async key => orders.get(key), readProductByKey: async key => bulkProducts?.get(key) || product, readOperationJob: async id => forcedStopJobId === id ? { ...jobs.get(id), status: 'stopping' } : jobs.get(id) }, readDb: async () => { readDbCalls++; return { vendors: [], orders: [...orders.values()] }; }, log() {}, createJob: async attrs => { const job = { id: `job-${jobs.size}`, ...attrs }; jobs.set(job.id, job); return job; }, persistJob: async (job, patch) => Object.assign(job, patch), findActive: async task => [...jobs.values()].find(j => j.workerTask === task && ['queued','running'].includes(j.status)), artifactsDir: dir, saveOrder: async order => { const existing = orders.get(order.id); orders.set(order.id, existing?.notes ? { ...order, notes: existing.notes } : order); }, saveListing: async (productId, listing) => { if (listing.publishedStatus === 'RETIRED') { const target = bulkProducts?.get(productId) || product; target.walmartListing = { ...(target.walmartListing || {}), ...listing }; } }, priceFor: (_product, _db, _settings, quantity = 1) => 25 * quantity, shippingRestriction: () => ({ blocked: false }), fetchImpl: async (url, options) => {
    if (url.endsWith('/token')) return response({ access_token: 'fixture' });
    if (url.endsWith('/settings/shipping/shipnodes')) return response(nodesResponse);
    if (url.includes('/items/taxonomy?')) { assert.equal(new URL(url).searchParams.get('version'), '5.0'); return response(taxonomyResponse); }
    if (url.includes('/inventories/')) return response({ sku: product.walmartListing?.sku || 'TEST', nodes: [{ shipNode: 'a' }, { shipNode: 'b' }] });
    if (url.includes('/inventory?') && options.method === 'PUT') { zeroWrites.push(JSON.parse(options.body)); if (reactivateOnZero) product.active = true; return response({ sku: JSON.parse(options.body).sku, quantity: { amount: 0 } }); }
    if (url.includes('/orders?')) { pages++; const row = rawOrder(url.includes('page=2') ? '2' : '1'); if (cancelFirstOrder && row.purchaseOrderId === '1') row.orderLines.orderLine[0].orderLineStatuses.orderLineStatus = [{ status: 'Cancelled', statusQuantity: { amount: '2' } }]; return response({ list: { meta: { nextCursor: url.includes('page=2') ? null : '?page=2' }, elements: { order: [row] } } }); }
    if (/\/orders\/(1|2)$/.test(new URL(url).pathname)) { statusRefreshCalls++; return response({ order: rawOrder(new URL(url).pathname.split('/').pop()) }); }
    if (url.endsWith('/orders/tracking-order/acknowledge') && options.method === 'POST') { acknowledgementPosts++; trackingRemote.orderLines.orderLine[0].orderLineStatuses.orderLineStatus = [{ status: 'Acknowledged', statusQuantity: { amount: '2' } }]; return response({ order: trackingRemote }); }
    if (url.endsWith('/orders/tracking-order/shipping') && options.method === 'POST') { trackingPosts++; return response({ order: trackingRemote }); }
    if (url.endsWith('/orders/tracking-order')) return response({ order: trackingRemote });
    if (url.includes('/walmart/search') && new URL(url).searchParams.get('responseFormat') === 'DEFAULT') { defaultSearchCalls++; return response(catalogResponse); }
    if (url.includes('/walmart/search')) specSearchCalls++;
    if (url.includes('/walmart/search') && matchResponse !== null) return response(matchResponse);
    if (url.includes('/walmart/search')) return response({ items: [{ feedType: 'MP_ITEM_MATCH', version: '4.2', itemSpecPayload: { MPItemFeedHeader: { version: '4.2', locale: 'en', sellingChannel: 'mpsetupbymatch' }, MPItem: [{ Item: {} }] } }] });
    if (url.includes('/feeds/') && options.method === 'GET' && feedCheckResponse !== null) return response(feedCheckResponse, feedCheckStatus);
    if (/\/items\/[^/?]+$/.test(new URL(url).pathname) && options.method === 'DELETE') { retireDeletes++; return response({ message: 'Item retirement accepted.' }); }
    if (url.includes('/items?nextCursor=')) return response({ ItemResponse: sellerResult }, sellerStatus);
    if (url.includes('/items/') && url.includes('?productIdType=SKU')) return response({ ItemResponse: sellerResult }, sellerStatus);
    if (url.includes('/lagtime?')) { lagCalls++; return response({ sku: 'TEST', fulfillmentLagTime: lagValue }); }
    if (url.endsWith('/items/spec')) return response({ schema: { type: 'object', required: ['MPItem'], properties: { MPItem: { type: 'array', minItems: 1, items: { type: 'object', properties: { Item: { type: 'object', required: ['sku','productIdentifiers','price','ShippingWeight'] } } } } } } });
    if (url.includes('/feeds?') && options.method === 'POST') { const body = JSON.parse(options.body); submits++; feedBodies.push(body); feedSizes.push(body.MPItem.length); if (failFeed) throw new Error('timeout'); if (throttleFeed) { throttleFeed = false; return response({ error: 'rate limit' }, 429); } return response({ feedId: 'feed-1' }); }
    throw new Error(`Unexpected fixture endpoint ${url}`);
  } });
  const route = async (path, method = 'GET', body = {}) => {
    let output;
    await service.handle({ method }, {}, new URL(`http://test/api/walmart/${path}`), 'user', (res, code, data) => { output = { code, data }; }, async () => body);
    return output;
  };
  assert.equal(connectionReads, 0);
  channel.settings.walmartOrderUpdatesEnabled = true;
  const trackingOrder = mapOrder(trackingRemote);
  trackingOrder.shipments = [{ id: 'supplier-shipment', status: 'fulfilled', trackingNumber: '1ZTRACKING', carrier: 'UPS', service: 'Ground', shipDate: '2024-01-02', lines: [{ lineIndex: 0, qtyFulfilled: 2 }] }];
  orders.set(trackingOrder.id, trackingOrder);
  await service.syncTracking(trackingOrder.id, 'supplier-shipment');
  assert.equal(acknowledgementPosts, 1, 'automatic dropship tracking acknowledges an open Walmart order first');
  assert.equal(trackingPosts, 1, 'automatic dropship tracking sends the shipment after acknowledgement');
  trackingRemote.orderLines.orderLine[0].orderLineStatuses.orderLineStatus = [{ status: 'Shipped', statusQuantity: { amount: '2' }, trackingInfo: { shipDateTime: 1700100000000, carrierName: { carrier: 'UPS' }, methodCode: 'GROUND', trackingNumber: '1Z-REMOTE', trackingURL: 'https://www.walmart.com/tracking?tracking_id=1Z-REMOTE' } }];
  const refreshedOrder = await route(`orders/${encodeURIComponent(trackingOrder.id)}/refresh`, 'POST');
  assert.equal(refreshedOrder.code, 200);
  assert.equal(refreshedOrder.data.order.trackingNumber, '1Z-REMOTE', 'targeted refresh imports tracking added directly in Walmart');
  assert.equal(refreshedOrder.data.order.shipments[0].channelSync.status, 'synced');
  orders.delete(trackingOrder.id);
  let nodes = await route('ship-nodes/refresh', 'POST');
  assert.equal(nodes.code, 200); assert.equal(nodes.data.rows[0].id, '90071992547409931', 'ship node IDs retain precision');
  nodesResponse = { error: 'malformed' };
  assert.equal((await route('ship-nodes/refresh', 'POST')).code, 400);
  assert.equal((await route('ship-nodes')).data.rows.length, 1, 'invalid downloads preserve cache');
  channel.settings.channelEnabled = false;
  assert.equal((await route('ship-nodes/refresh', 'POST')).code, 409);
  channel.settings.channelEnabled = true;
  channel.settings.walmartEnvironment = 'sandbox';
  assert.equal((await route('ship-nodes')).data.rows.length, 0, 'nodes never cross environments');
  channel.settings.walmartEnvironment = 'production';
  const taxonomyJob = (await service.queue('taxonomy', {})).job;
  await service.run(taxonomyJob);
  assert.equal(taxonomyJob.status, 'success');
  const feedStatusJob = (await service.queue('feed', { feedId: 'existing-feed' })).job;
  assert.equal(feedStatusJob.operation, 'Walmart feed status check');
  assert.equal(feedStatusJob.message, 'Walmart feed status check queued.');
  Object.assign(feedStatusJob, { status: 'success', phase: 'complete' });
  const trackerKey = feedId => `walmart.pendingFeed.${crypto.createHash('sha256').update(JSON.stringify(['production', feedId])).digest('hex')}`;
  documents.set(trackerKey('processed-feed'), { feedId: 'processed-feed', environment: 'production', complete: false, attempts: 2 });
  feedCheckResponse = { feedStatus: 'PROCESSED', itemsReceived: 1, itemsSucceeded: 1, itemsFailed: 0, itemsProcessing: 3, itemDetails: { itemIngestionStatus: [{ sku: 'TEST', ingestionStatus: 'SUCCESS' }] } };
  const processedFeedJob = (await service.queue('feed', { feedId: 'processed-feed' })).job;
  await service.run(processedFeedJob);
  assert.equal(processedFeedJob.status, 'success');
  assert.equal(documents.get(trackerKey('processed-feed')).complete, true, 'terminal feed status closes a tracker even when Walmart leaves itemsProcessing non-zero');
  assert.equal(documents.get(trackerKey('processed-feed')).terminalStatus, 'PROCESSED');
  assert.equal(documents.get(trackerKey('processed-feed')).nextCheckAt, null);
  documents.set(trackerKey('expired-feed'), { feedId: 'expired-feed', environment: 'production', complete: false, attempts: 19 });
  feedCheckResponse = { errors: [{ code: 'CONTENT_NOT_FOUND.GMP_DATA_STATUS_API', description: 'No data exists for this feed ID.' }] };
  feedCheckStatus = 404;
  const expiredFeedJob = (await service.queue('feed', { feedId: 'expired-feed' })).job;
  await service.run(expiredFeedJob);
  assert.equal(expiredFeedJob.status, 'warning');
  assert.equal(expiredFeedJob.phase, 'complete');
  assert.equal(documents.get(trackerKey('expired-feed')).complete, true, 'permanently missing feed status is retired instead of retried');
  assert.equal(documents.get(trackerKey('expired-feed')).terminalStatus, 'NOT_FOUND');
  assert.equal(documents.get(trackerKey('expired-feed')).nextCheckAt, null);
  feedCheckResponse = null; feedCheckStatus = 200;
  assert.equal((await route('taxonomy?q=hammer')).data.rows[0].productType, 'Hammers');
  taxonomyResponse.itemTaxonomy = [];
  await service.run((await service.queue('taxonomy', {})).job);
  assert.equal((await route('taxonomy')).data.total, 1, 'empty taxonomy refresh preserves saved tree');
  const categoryRows = [{ id: 'cat-1', name: 'Tools > Hammers', productCount: 3, mappings: { ebay: { categoryId: '123', categoryPath: 'Tools' } } }, { id: 'cat-2', name: 'Tools > Saws', productCount: 2, mappings: {} }];
  const savedMapping = await route('mapping', 'POST', { category: 'Tools > Hammers', revision: mappingRevision(null), productType: 'Hammers', orderable: { condition: 'New' }, visible: {} });
  assert.equal(savedMapping.code, 200);
  assert.equal((await route('mappings')).data.mappings[0].productType, 'Hammers');
  assert.equal((await route('mapping?category=Tools%20%3E%20Hammers')).data.mapping.orderable.condition, 'New');
  const reloadedMapping = (await route('mapping?category=Tools%20%3E%20Hammers')).data;
  assert.equal(reloadedMapping.revision, savedMapping.data.revision, 'revision survives JSON/SQL round trip');
  assert.equal((await route('mapping', 'POST', { category: 'Tools > Hammers', revision: mappingRevision(null), productType: 'Hammers' })).code, 409, 'stale saves rejected');
  documents.set('walmart.category-review.fixture', { category: 'Tools > Mallets', suggestion: { categoryId: 'Hammers', categoryPath: 'Home > Tools > Hammers' }, status: 'needs_review', confidence: 0.39 });
  const suggestion = (await route('mapping?category=Tools%20%3E%20Mallets')).data.suggestion;
  assert.equal((await route('mapping/approve', 'POST', { category: 'Tools > Mallets', approvalToken: 'stale' })).code, 409);
  const approved = await route('mapping/approve', 'POST', { category: 'Tools > Mallets', approvalToken: suggestion.approvalToken });
  assert.equal(approved.code, 200);
  const approvedReload = (await route('mapping?category=Tools%20%3E%20Mallets')).data;
  assert.equal(approvedReload.mapping.productType, 'Hammers');
  assert.equal(approvedReload.mapping.locked, true);
  assert.equal(approvedReload.suggestion, null, 'approved proposal is not shown again');
  assert.equal((await route('mapping/approve', 'POST', { category: 'Tools > Mallets', approvalToken: suggestion.approvalToken })).code, 409, 'duplicate approval cannot overwrite');
  assert.equal(submits, 0, 'category approvals never launch feeds');
  const projected = await service.projectCategories(categoryRows);
  assert.equal(projected[0].mappings.walmart.categoryId, 'Hammers');
  assert.equal(projected[0].mappings.ebay.categoryId, '123', 'eBay mapping stays unchanged');
  assert.equal(categoryRows[0].mappings.walmart, undefined, 'projection must not mutate the shared category cache');
  const serverSource = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  const appSource = fs.readFileSync(path.join(__dirname, '../web/src/components/order-workspaces.tsx'), 'utf8');
  assert.match(serverSource, /workerPayload,feedId.*product-datadump/s, 'datadump freshness is scoped to the universal DataWarehouse feed');
  assert.match(serverSource, /matchSelectionPage[\s\S]{0,900}keysOnly:\s*true/, 'bulk launch selection must not project complete catalog records');
  assert.match(marketplaceSource, /saveIncomingOrder\(mapOrder\(raw\), \{ existingRefresh: true \}\)/, 'targeted and scheduled status refreshes use the bounded existing-order save path');
  assert.match(serverSource, /existingRefresh \|\| historicalBackfill \? null : await readDbFast/, 'existing and historical Walmart imports do not load the full operational state');
  assert.match(appSource, /seller\.walmart\.com\/orders\/manage-orders\?orderGroups=All&poNumber=\$\{encodeURIComponent\(orderNumber\)\}/, 'Walmart order links search Seller Center by purchase order ID');
  const listFunctions = serverSource.slice(serverSource.indexOf('function categoryMappingListState('), serverSource.indexOf('function categoryReviewChannel('));
  const context = { publicCategoriesFast: async () => ({ categories: categoryRows }), getWalmartMarketplace: () => service };
  require('vm').createContext(context);
  require('vm').runInContext(listFunctions, context);
  const mappedPage = await context.publicCategoriesPage({ channel: 'walmart', mapping: 'mapped', scope: 'main' });
  assert.equal(mappedPage.total, 1); assert.equal(mappedPage.summary.walmart.mapped, 1); assert.equal(mappedPage.categories[0].name, 'Tools > Hammers');
  assert.equal((await context.publicCategoriesPage({ channel: 'walmart', mapping: 'missing', scope: 'main' })).total, 1);
  assert.equal((await context.publicCategoriesPage({ channel: 'ebay', mapping: 'mapped', scope: 'main' })).total, 1);
  assert.equal((await context.publicCategoriesPage({ channel: 'walmart', mapping: 'mapped', scope: 'source' })).total, 0, 'source categories never inherit main-category Walmart mappings');
  const queue = await service.queue('orders', { startDate: '2024-01-01T00:00:00Z', endDate: '2024-01-03T00:00:00Z' });
  assert.equal((await service.queue('orders', {})).duplicate, true);
  await service.run(queue.job); assert.equal(queue.job.status, 'success'); assert.equal(pages, 2); assert.equal(orders.size, 2);
  orders.get('walmart-1').notes = 'Preserve operator work';
  cancelFirstOrder = true;
  const repeated = (await service.queue('orders', {})).job;
  await service.run(repeated); assert.equal(orders.size, 2, 'reimport must be idempotent');
  assert.equal(repeated.created, 0); assert.match(repeated.message, /2 existing orders refreshed/);
  assert.equal(orders.get('walmart-1').notes, 'Preserve operator work');
  assert.equal(orders.get('walmart-1').status, 'canceled', 'existing Walmart cancellations are reconciled');
  assert(repeated.lastProgressAt, 'Per-order progress is persisted');
  orders.get('walmart-2').orderDate = new Date().toISOString();
  orders.get('walmart-2').status = 'fulfilled';
  rawOrderDate = Date.now();
  const scheduledIntake = (await service.queue('orders', { scheduled: true, startDate: '2024-01-01T00:00:00Z', endDate: '2024-01-03T00:00:00Z' })).job;
  scheduledIntake.workerPayload.reconcileExisting = true;
  await service.run(scheduledIntake);
  assert(statusRefreshCalls > 0, 'scheduled Walmart reconciliation rechecks recent orders after shipment');
  const intakeCheckpoint = [...documents.entries()].find(([key]) => key.startsWith('walmart.orderIntake.'));
  assert.equal(intakeCheckpoint[1].completedThrough, '2024-01-03T00:00:00Z');
  if (process.argv.includes('--orders-only')) {
    fs.rmSync(dir, { recursive: true });
    console.log('PASS Walmart intake, existing-order refresh, local edit preservation, per-order progress, and scheduled status sweep.');
    return;
  }
  await assert.rejects(service.prepare('TEST', {}, 'user'), /Verify the Walmart connection/);
  let verification;
  await service.handle({ method: 'POST' }, {}, new URL('http://test/api/walmart/connection/verify'), 'user', (res, code, data) => { assert.equal(code, 200); verification = data; }, async () => ({}));
  assert.equal(verification.connection.verified, true);
  // UPC lookup is independent of launch permissions and never submits or links a listing.
  channel.settings.walmartLaunchEnabled = false;
  assert.equal((await route('match', 'POST', { skus: [] })).code, 400);
  const largeMatch = await route('match', 'POST', { skus: Array.from({ length: 205 }, (_, i) => `S${i}`) });
  assert.equal(largeMatch.code, 202); await service.run(largeMatch.data.job);
  assert.equal((await route(`match?jobId=${largeMatch.data.job.id}`)).data.rows.length, 100);
  assert.equal((await route(`match?jobId=${largeMatch.data.job.id}&offset=200`)).data.rows.length, 5);
  const filteredMatch = await route('match', 'POST', { allFiltered: true, query: 'test', filters: { category: 'Tools' } });
  assert.equal(filteredMatch.code, 202); await service.run(filteredMatch.data.job); assert.equal((await route(`match?jobId=${filteredMatch.data.job.id}`)).data.processed, 1);
  let matchJob = (await route('match', 'POST', { skus: ['TEST'] })).data.job;
  const jobsBeforeSingle = jobs.size;
  const directMatch = await route('match/single', 'POST', { sku: 'TEST' });
  assert.equal(directMatch.code, 200); assert.equal(directMatch.data.rows[0].status, 'matched');
  assert.equal(directMatch.data.complete, true); assert.equal(jobs.size, jobsBeforeSingle, 'single lookup bypasses even an active bulk queue');
  assert.equal(directMatch.data.job, undefined); assert.equal(submits, 0);
  assert.equal(directMatch.data.rows[0].itemId, '5599914216');
  assert.equal(directMatch.data.rows[0].productUrl, 'https://www.walmart.com/ip/5599914216');
  assert.equal(product.walmartListing, undefined, 'catalog evidence does not create a seller link');
  assert.equal((await route('catalog-match?sku=TEST')).data.itemId, '5599914216');
  const savedIdentifier = product.upc; product.upc = '071485109979';
  assert.equal((await route('catalog-match?sku=TEST')).data.stale, true);
  assert.equal((await route('catalog-match?sku=TEST')).data.productUrl, '');
  product.upc = savedIdentifier;
  for (const value of ['javascript:alert(1)', '0', 9007199254740992]) {
    catalogResponse = { items: [{ itemId: value }] };
    const missing = (await route('match/single', 'POST', { sku: 'TEST' })).data.rows[0];
    assert.equal(missing.status, 'matched'); assert.equal(missing.itemId, ''); assert.equal(missing.productUrl, '');
  }
  catalogResponse = { items: [{ itemId: '1' }, { itemId: '2' }] };
  const ambiguous = (await route('match/single', 'POST', { sku: 'TEST' })).data.rows[0];
  assert.equal(ambiguous.status, 'ambiguous'); assert.equal(ambiguous.referenceStatus, 'ambiguous'); assert.equal(ambiguous.itemId, '');
  assert.equal(ambiguous.candidates.length, 2); assert.equal(ambiguous.candidates[0].productUrl, 'https://www.walmart.com/ip/1');
  catalogResponse = { items: [{ itemId: '5599914216' }] };

  assert.equal((await route('match/single', 'POST', { sku: '' })).code, 400);
  channel.settings.channelEnabled = false;
  assert.equal((await route('match/single', 'POST', { sku: 'TEST' })).code, 409);
  channel.settings.channelEnabled = true;

  assert.equal((await route('match', 'POST', { skus: ['DIFFERENT'] })).code, 409, 'never reuse another selection');
  await service.run(matchJob);
  let matches = (await route(`match?jobId=${matchJob.id}`)).data;
  assert.equal(matches.rows[0].status, 'matched'); assert.equal(matches.rows[0].identifier.value, '036000291452'); assert.equal(submits, 0);
  let foreignCode;
  await service.handle({ method: 'GET' }, {}, new URL(`http://test/api/walmart/match?jobId=${matchJob.id}`), 'another-user', (res, code) => { foreignCode = code; }, async () => ({}));
  assert.equal(foreignCode, 404, 'match results belong to the requesting user');
  for (const [reply, expected] of [[{}, 'not_found'], [{ items: [{ feedType: 'MP_ITEM', productType: 'Sinks' }] }, 'full_setup'], [{ items: 'bad' }, 'error']]) {
    matchResponse = reply;
    matchJob = (await route('match', 'POST', { skus: ['TEST'] })).data.job; await service.run(matchJob);
    assert.equal((await route(`match?jobId=${matchJob.id}`)).data.rows[0].status, expected);
  }
  matchResponse = null;
  const originalUpc = product.upc; product.upc = 'bad';
  matchJob = (await route('match', 'POST', { skus: ['TEST'] })).data.job; await service.run(matchJob);
  assert.equal((await route(`match?jobId=${matchJob.id}`)).data.rows[0].status, 'error'); product.upc = originalUpc;
  channel.settings.channelEnabled = false; assert.equal((await route('match', 'POST', { skus: ['TEST'] })).code, 409); channel.settings.channelEnabled = true;
  channel.settings.walmartLaunchEnabled = true;
  matchResponse = { items: [{ feedType: 'MP_ITEM_MATCH', version: '4.2', itemSpecPayload: { MPItemFeedHeader: { locale: 'en', sellingChannel: 'mpsetupbymatch', version: '4.2' }, MPItem: [{ Item: {} }] } }] };
  const unmappedOffer = await route('launch/preview', 'POST', { sku: 'TEST' });
  assert.equal(unmappedOffer.code, 200);
  assert.equal(unmappedOffer.data.feedType, 'MP_ITEM_MATCH');
  assert.equal(unmappedOffer.data.errors.length, 0, 'existing catalog offers do not require a local category mapping');
  // Dual-route assessment does not create submission tokens or write seller links.
  const categoryBeforeReadiness = product.category;
  product.category = 'Readiness fixture';
  const readinessMappingKey = 'walmart.mapping.' + crypto.createHash('sha256').update(JSON.stringify(product.category.toLowerCase())).digest('hex');
  channel.settings.walmartSpecVersion = '5.0';
  documents.set(readinessMappingKey, { category: product.category, productType: 'ReadinessTools', version: '5.0', visible: {} });
  const specKey = 'walmart.spec.' + crypto.createHash('sha256').update(JSON.stringify(['MP_ITEM','5.0','ReadinessTools'])).digest('hex');
  documents.set(specKey, { schema: { type: 'object', properties: { MPItem: { type: 'array', items: { type: 'object', properties: { Visible: { type: 'object', properties: { ReadinessTools: { type: 'object', required: ['material'], properties: { material: { type: 'string', minLength: 1 } } } } } } } } } } });
  const matchItem = { feedType: 'MP_ITEM_MATCH', version: '4.2', itemSpecPayload: { MPItemFeedHeader: { locale: 'en', sellingChannel: 'mpsetupbymatch', version: '4.2' }, MPItem: [{ Item: {} }] } };
  matchResponse = { items: [structuredClone(matchItem), structuredClone(matchItem)] };
  catalogResponse = { items: [{ itemId: '101', productName: 'First candidate', brand: 'One' }, { itemId: '202', productName: 'Correct candidate', brand: 'Two' }] };
  let assessment = (await route('match/single', 'POST', { sku: 'TEST', readiness: true })).data.rows[0];
  assert.equal(assessment.status, 'ambiguous'); assert.equal(assessment.existingOffer.status, 'needs_selection');
  let savedCandidates = await route('catalog-match?sku=TEST');
  assert.equal(savedCandidates.data.candidates.length, 2); assert.equal(savedCandidates.data.selectedCandidate, null);
  const selected = await route('catalog-match/select', 'POST', { sku: 'TEST', candidateKey: 'item:202' });
  assert.equal(selected.code, 200); assert.equal(selected.data.candidate.itemId, '202');
  assert.equal(selected.data.readiness.status, 'matched'); assert.equal(selected.data.readiness.existingOffer.status, 'ready');
  savedCandidates = await route('catalog-match?sku=TEST');
  assert.equal(savedCandidates.data.selectedCandidate.itemId, '202'); assert.equal(savedCandidates.data.productUrl, 'https://www.walmart.com/ip/202');
  matchResponse = { items: [structuredClone(matchItem)] };
  const selectedPreview = await route('launch/preview', 'POST', { sku: 'TEST' });
  assert.equal(selectedPreview.code, 200); assert.equal(selectedPreview.data.feedType, 'MP_ITEM_MATCH');
  catalogResponse = { items: [{ itemId: '101', productName: 'First candidate', brand: 'One' }] };
  assert.equal((await route('launch/preview', 'POST', { sku: 'TEST' })).code, 409, 'launch revalidates that the selected candidate is still returned');
  const previewsAfterSelectedLaunch = [...documents.keys()].filter(key => key.startsWith('walmart.preview.')).length;
  documents.delete('walmart.catalog-selection.' + product.id);
  matchResponse = null; catalogResponse = { items: [{ itemId: '5599914216' }] };
  assessment = (await route('match/single', 'POST', { sku: 'TEST', readiness: true })).data.rows[0];
  assert.equal(assessment.existingOffer.status, 'ready');
  assert.equal(assessment.newItem.status, 'blocked');
  assert.ok(assessment.newItem.errors.some(error => error.field.includes('material')));
  documents.get(readinessMappingKey).visible.material = 'Steel';
  assert.equal((await route('readiness?sku=TEST')).data.stale, true, 'mapping edits invalidate the saved assessment');
  assessment = (await route('match/single', 'POST', { sku: 'TEST', readiness: true })).data.rows[0];
  assert.equal(assessment.newItem.status, 'ready');
  assert.equal((await route('readiness?sku=TEST')).data.stale, false);
  readinessPackSize = 4;
  assessment = (await route('match/single', 'POST', { sku: 'TEST', readiness: true })).data.rows[0];
  assert.equal(assessment.existingOffer.status, 'blocked'); assert.equal(assessment.newItem.status, 'blocked');
  assert.ok(assessment.existingOffer.errors.some(error => error.field === '/sellingPack'));
  readinessPackSize = 1;

  product.title += ' changed';
  assert.equal((await route('readiness?sku=TEST')).data.stale, true, 'product edits invalidate readiness');
  product.title = 'Test item';
  matchResponse = {}; // Walmart documents omitted items as a valid no-match response.
  assessment = (await route('match/single', 'POST', { sku: 'TEST', readiness: true })).data.rows[0];
  assert.equal(assessment.existingOffer.status, 'not_found'); assert.equal(assessment.newItem.status, 'ready');
  matchResponse = { items: 'bad' };
  assessment = (await route('match/single', 'POST', { sku: 'TEST', readiness: true })).data.rows[0];
  assert.equal(assessment.existingOffer.status, 'error', 'lookup failure is not a negative match');
  assert.equal(assessment.newItem.status, 'ready', 'new item assessment checks local defaults independently');
  product.walmartListing = { sku: 'TEST' };
  assessment = (await route('match/single', 'POST', { sku: 'TEST', readiness: true })).data.rows[0];
  assert.equal(assessment.newItem.status, 'blocked', 'linked products cannot be marked ready to launch again');
  delete product.walmartListing;
  matchResponse = null;
  const readinessJob = (await route('match', 'POST', { skus: ['TEST'], readiness: true })).data.job;
  assert.equal((await route('match', 'POST', { skus: ['TEST'] })).code, 409, 'lookup and readiness jobs are different requests');
  await service.run(readinessJob);
  assert.equal((await route(`match?jobId=${readinessJob.id}`)).data.rows[0].existingOffer.status, 'ready');
  assert.equal(submits, 0);
  assert.equal([...documents.keys()].filter(key => key.startsWith('walmart.preview.')).length, previewsAfterSelectedLaunch);
  const readinessProduct = (sku, id, identifierFields = {}) => ({ ...product, id, sku, ...identifierFields, category: 'Readiness fixture', walmartListing: undefined });
  const duplicateA = readinessProduct('DUP-A', 'product-dup-a', { upc: '012345678905', gtin: undefined });
  const duplicateB = readinessProduct('DUP-B', 'product-dup-b', { upc: '012345678905', gtin: undefined });
  bulkProducts = new Map([[duplicateA.sku, duplicateA], [duplicateA.id, duplicateA], [duplicateB.sku, duplicateB], [duplicateB.id, duplicateB]]);
  let specBefore = specSearchCalls, defaultBefore = defaultSearchCalls;
  const duplicateJob = (await route('match', 'POST', { skus: ['DUP-A', 'DUP-B'], readiness: true })).data.job;
  await service.run(duplicateJob);
  assert.equal(specSearchCalls - specBefore, 1, 'concurrent duplicate identifiers share one SPEC lookup');
  assert.equal(defaultSearchCalls - defaultBefore, 1, 'concurrent duplicate identifiers share one catalog-reference lookup');
  assert.equal((await route(`match?jobId=${duplicateJob.id}`)).data.remoteChecked, 1);
  const blockedProduct = readinessProduct('BLOCKED', 'product-blocked', { upc: '725272730706', gtin: undefined, active: false });
  bulkProducts = new Map([[blockedProduct.sku, blockedProduct], [blockedProduct.id, blockedProduct]]);
  specBefore = specSearchCalls; defaultBefore = defaultSearchCalls;
  const blockedJob = (await route('match', 'POST', { skus: ['BLOCKED'], readiness: true })).data.job;
  await service.run(blockedJob);
  const blockedResult = (await route(`match?jobId=${blockedJob.id}`)).data.rows[0];
  assert.equal(blockedResult.status, 'blocked'); assert.equal(blockedResult.localOnly, true);
  assert.equal(specSearchCalls, specBefore, 'local blockers do not call Walmart SPEC search');
  assert.equal(defaultSearchCalls, defaultBefore, 'local blockers do not call Walmart catalog-reference search');
  const capA = readinessProduct('CAP-A', 'product-cap-a', { upc: '725272730706', gtin: undefined });
  const capB = readinessProduct('CAP-B', 'product-cap-b', { upc: undefined, gtin: '00036000291452' });
  bulkProducts = new Map([[capA.sku, capA], [capA.id, capA], [capB.sku, capB], [capB.id, capB]]);
  matchSelectionKeys = ['CAP-A', 'CAP-B']; specBefore = specSearchCalls;
  const cappedJob = (await route('match', 'POST', { allFiltered: true, filters: {}, readiness: true })).data.job;
  await service.run(cappedJob);
  const cappedResult = await route(`match?jobId=${cappedJob.id}`);
  assert.equal(specSearchCalls - specBefore, 1, `all-filtered readiness obeys the exact new-lookup ceiling: ${JSON.stringify(cappedResult.data)}`);
  assert.equal(cappedResult.data.remoteChecked, 1); assert.equal(cappedResult.data.remotePending, 1);
  assert.equal(cappedJob.status, 'warning');
  assert.ok(cappedResult.data.rows.some(row => row.status === 'remote_pending'));
  const stoppedJob = (await route('match', 'POST', { skus: ['CAP-A'], readiness: true })).data.job;
  forcedStopJobId = stoppedJob.id; await service.run(stoppedJob); forcedStopJobId = '';
  assert.equal(stoppedJob.status, 'stopped'); assert.equal(stoppedJob.phase, 'stopped');
  assert.equal(stoppedJob.message, 'Job stopped by an operator.');
  bulkProducts = null; matchSelectionKeys = ['TEST'];
  documents.get('walmart.readiness.' + product.id).expiresAt = 0;
  assert.equal((await route('readiness?sku=TEST')).data.stale, true);
  product.category = categoryBeforeReadiness;
  const legacyForm = await route('launch/form', 'POST', { sku: 'TEST' });
  assert.equal(legacyForm.code, 200); assert.equal(legacyForm.data.version, '4.2'); assert.equal(legacyForm.data.errors.length, 0);
  assert.equal(validatePayload({ type: 'number', multipleOf: 0.01 }, 18.63).length, 0);
  assert.ok(validatePayload({ type: 'number', multipleOf: 0.01 }, 18.631).length > 0);
  const legacySchema = require('../lib/walmart-match-schema');
  const invalidLegacy = structuredClone(legacyForm.data.payload); delete invalidLegacy.MPItem[0].Item.ShippingWeight;
  assert.ok(validatePayload(legacySchema, invalidLegacy).some(error => error.field.includes('ShippingWeight')));
  matchResponse = null;
  const previewsBeforeForm = [...documents.keys()].filter(key => key.startsWith('walmart.preview.')).length;
  const launchForm = await route('launch/form', 'POST', { sku: 'TEST' });
  assert.equal(launchForm.code, 200); assert.ok(launchForm.data.schema); assert.equal(launchForm.data.minimumPrice, 25);
  assert.equal(launchForm.data.token, undefined); assert.equal([...documents.keys()].filter(key => key.startsWith('walmart.preview.')).length, previewsBeforeForm);
  product.qty = 0; product.stockQty = 0; product.stockStatus = 'out-of-stock';
  const zeroStockForm = await route('launch/form', 'POST', { sku: 'TEST' });
  assert.equal(zeroStockForm.code, 200, 'zero stock does not block Walmart offer creation');
  assert.equal(zeroStockForm.data.errors.length, 0);
  assert.equal(zeroStockForm.data.payload.MPItem[0].Item.quantity, undefined);
  assert.equal(zeroStockForm.data.payload.MPItem[0].Item.inventory, undefined);
  delete product.qty; delete product.stockQty; delete product.stockStatus;
  await assert.rejects(service.prepare('TEST', { price: 24 }, 'user'), /Price must be at least/);
  const customPrice = await service.prepare('TEST', { price: 30, orderable: { sku: 'OTHER' } }, 'user');
  assert.equal(customPrice.price, 30); assert.equal(customPrice.payload.MPItem[0].Item.price, 30); assert.equal(customPrice.sku, 'TEST');
  const preview = await service.prepare('TEST', { orderable: { sku: 'BAD', price: 1 } }, 'user');
  assert.equal(preview.errors.length, 0); assert.equal(preview.payload.MPItem[0].Item.sku, 'TEST'); assert.equal(preview.price, 25);
  const launch = (await service.queue('launch', { token: preview.token })).job;
  await assert.rejects(service.queue('launch', { token: 'another-preview' }), /Another Walmart launch/);
  assert.equal((await service.queue('launch', { token: preview.token })).duplicate, true);
  await service.run(launch); assert.equal(submits, 1); assert.equal(launch.status, 'success');
  await service.run(launch); assert.equal(submits, 1, 'retry cannot replay submitted feed'); assert.equal(launch.status, 'warning');
  const stale = await service.prepare('TEST', {}, 'user'); product.title = 'Changed';
  await service.run((await service.queue('launch', { token: stale.token })).job); assert.equal(submits, 1);
  const originalProduct = structuredClone(product), initialSubmits = submits;
  product.id = 'auto-launch-test';
  const finishBulk = async job => { const real = Date.now; let clock = real(); Date.now = () => clock; try { for (let i=0; i<50; i++) { await service.run(job); if (job.status !== 'queued') return; clock += 300000; } throw new Error('Bulk job did not settle'); } finally { Date.now = real; } };
  const autoRun = async () => { const queued = await route('launch/existing', 'POST', { skus: ['TEST'] }); assert.equal(queued.code, 202); await finishBulk(queued.data.job); return (await route(`launch/existing?jobId=${queued.data.job.id}`, 'GET')).data; };
  catalogResponse = { items: [] };
  let autoResult = await autoRun(); assert.equal(autoResult.rows[0].status, 'not_found'); assert.equal(submits, initialSubmits);
  catalogResponse = { items: [{ itemId: '5599914216' }] };
  for (const key of documents.keys()) if (key.startsWith('walmart.bulk.match.')) documents.delete(key);
  const contextCallsBeforeBulkOffer = operationalContextReads;
  autoResult = await autoRun(); assert.equal(autoResult.rows[0].status, 'submitted'); assert.equal(submits, initialSubmits + 1);
  assert.equal(operationalContextReads - contextCallsBeforeBulkOffer, 1, 'one bulk processing pass shares one bounded operational snapshot');
  autoResult = await autoRun(); assert.equal(autoResult.rows[0].status, 'skipped'); assert.equal(submits, initialSubmits + 1);
  product.id = 'remote-existing'; sellerResult = [{ sku: 'TEST' }];
  autoResult = await autoRun(); assert.equal(autoResult.rows[0].status, 'skipped'); assert.equal(submits, initialSubmits + 1);
  sellerResult = []; sellerStatus = 403;
  autoResult = await autoRun(); assert.equal(autoResult.status, 'failed'); assert.equal(submits, initialSubmits + 1);
  sellerStatus = 200; product.active = false;
  autoResult = await autoRun(); assert.equal(autoResult.rows[0].status, 'blocked'); assert.equal(submits, initialSubmits + 1);
  product.active = true;
  Object.assign(product, { packageLength: 40, packageWidth: 3, packageHeight: 3, packageWeight: 8 });
  autoResult = await autoRun(); assert.equal(autoResult.rows[0].status, 'blocked'); assert.match(autoResult.rows[0].error, /Long, narrow package/); assert.equal(submits, initialSubmits + 1);
  Object.assign(product, { packageLength: 12, packageWidth: 8, packageHeight: 4, packageWeight: 1 });
  readinessPackSize = 2;
  autoResult = await autoRun(); assert.equal(autoResult.rows[0].status, 'blocked'); assert.equal(submits, initialSubmits + 1);
  readinessPackSize = 1;
  product = { ...originalProduct, id: 'supplier-pack', sku: 'PACK-6', uomQty: 6 };
  sellingUnitPolicy = { mode: 'supplier-uom', sourceQty: 6, supplierMinimumQuantity: 6, individual: false, cases: true, explicit: true };
  const packResult = await autoRun();
  assert.equal(packResult.rows[0].status, 'submitted', JSON.stringify(packResult.rows[0]));
  const packOffer = feedBodies.at(-1).MPItem[0].Item;
  assert.equal(packOffer.multipackQuantity, undefined, 'MP_ITEM_MATCH keeps unsupported multipack fields out of Walmart payloads');
  assert.equal(packOffer.price, 150, 'Walmart price covers the complete supplier pack');
  const afterPackSubmits = submits;
  product = { ...originalProduct, id: 'remote-existing', active: true }; sellingUnitPolicy = null;
  failFeed = true;
  autoResult = await autoRun(); assert.equal(autoResult.rows[0].status, 'needs_reconciliation'); assert.equal(submits, afterPackSubmits + 1);
  failFeed = false;
  autoResult = await autoRun(); assert.equal(autoResult.rows[0].status, 'needs_reconciliation'); assert.equal(submits, afterPackSubmits + 1, 'unknown acceptance cannot be resubmitted by another job');
  const largeQueue = await route('launch/existing', 'POST', { skus: Array.from({ length: 121 }, (_, i) => `SELECTED-${i}`) });
  assert.equal(largeQueue.code, 202); await finishBulk(largeQueue.data.job);
  const largeResults = (await route(`launch/existing?jobId=${largeQueue.data.job.id}&offset=100`, 'GET')).data;
  assert.equal(largeResults.total, 121); assert.equal(largeResults.rows.length, 21); assert.equal(submits, afterPackSubmits + 1);
  const filteredQueue = await route('launch/existing', 'POST', { allFiltered: true, filters: { channel: 'walmart-not-listed' } });
  assert.equal(filteredQueue.code, 202); await finishBulk(filteredQueue.data.job); assert.equal(filteredQueue.data.job.processedRows, 1);
  bulkProducts = new Map(); sellerResult = [];
  const bulkSkus = Array.from({ length: 1201 }, (_, i) => `BULK-${i}`);
  for (const sku of bulkSkus) { const p = { ...originalProduct, id: `product-${sku}`, sku }; bulkProducts.set(sku, p); bulkProducts.set(p.id, p); }
  const beforeBulk = submits;
  const grouped = await route('launch/existing', 'POST', { skus: bulkSkus });
  await finishBulk(grouped.data.job);
  assert.equal(grouped.data.job.status, 'success'); assert.equal(grouped.data.job.processedRows, 1201);
  assert.equal(submits - beforeBulk, 2, '1201 offers use two feeds instead of 1201 requests');
  assert.deepEqual(feedSizes.slice(-2), [1000,201]);
  const restartProduct = { ...originalProduct, id: 'restart-after-acceptance', sku: 'RESTART' };
  bulkProducts.set('RESTART', restartProduct); bulkProducts.set(restartProduct.id, restartProduct);
  const restarting = await route('launch/existing', 'POST', { skus: ['RESTART'] });
  failListingSave = true; await finishBulk(restarting.data.job); assert.equal(restarting.data.job.status, 'failed');
  const afterAccepted = submits;
  await finishBulk(restarting.data.job); assert.equal(restarting.data.job.status, 'success'); assert.equal(submits, afterAccepted, 'restart after acceptance only finishes local persistence');
  const limited = { ...originalProduct, id: 'known-429', sku: 'LIMITED' };
  bulkProducts.set(limited.sku, limited); bulkProducts.set(limited.id, limited);
  const limitedJob = await route('launch/existing', 'POST', { skus: [limited.sku] });
  assert.equal(limitedJob.data.job.workerTask, 'walmart-bulk-launch', 'old workers cannot claim the new bulk task');
  const before429 = submits; throttleFeed = true; await finishBulk(limitedJob.data.job);
  assert.equal(limitedJob.data.job.status, 'success'); assert.equal(submits, before429 + 2, 'known rejected 429 resumes safely');
  bulkProducts = null;
  product = originalProduct;
  sellerResult = [{ sku: 'TEST', upc: '036000291452', wpid: 'ABC', publishedStatus: 'UNPUBLISHED', availability: 'Out_of_stock', price: { amount: 0, currency: 'USD' }, unpublishedReasons: { reason: ['Pricing rule'] } }];
  const listing = await route('listing/verify', 'POST', { sku: 'TEST' });
  assert.equal(listing.code, 200); assert.equal(listing.data.itemId, '5599914216'); assert.equal(listing.data.price.amount, 0); assert.equal(listing.data.fulfillmentLagTime, 0); assert.equal(listing.data.credentialKey, undefined);
  assert.deepEqual(listing.data.unpublishedReasons, ['Pricing rule']);
  await route('listing/verify', 'POST', { sku: 'TEST' }); assert.equal(lagCalls, 1, 'lag time is cached independently');
  const pricingPayload = { channelId: channel.id, environment: 'production', credentialKey: credentials.fingerprint('production') };
  documents.set(require('../lib/walmart-pricing').rowKey(pricingPayload, 'TEST'), { sku: 'TEST', buyBoxTotalPrice: 18.5, competitorPrice: 0, checkedAt: new Date().toISOString() });
  const enrichedStatus = await route('listing/details?sku=TEST');
  assert.equal(enrichedStatus.data.pricingInsights.buyBoxTotalPrice, 18.5);
  assert.equal(enrichedStatus.data.pricingInsights.competitorPrice, 0);
  assert.ok([...jobs.values()].some(job => job.workerTask === 'walmart-pricing'), 'listing refresh queues pricing independently');
  const savedStatus = await route('listing/details?sku=TEST'); assert.equal(savedStatus.data.publishedStatus, 'UNPUBLISHED');
  for (const [key, value] of documents) if (key.startsWith('walmart.listing-status.')) value.fulfillmentCheckedAt = '2020-01-01';
  lagValue = -1;
  const unknownLag = await route('listing/verify', 'POST', { sku: 'TEST' }); assert.equal(unknownLag.data.fulfillmentLagTime, null, 'negative lag is unknown, not a delivery promise');
  const batchRetirementProducts = new Map([
    ['BATCH-1', { ...originalProduct, id: 'product-batch-1', sku: 'BATCH-1', walmartListing: { sku: 'BATCH-1' } }],
    ['BATCH-2', { ...originalProduct, id: 'product-batch-2', sku: 'BATCH-2', walmartListing: { sku: 'BATCH-2' } }]
  ]);
  for (const row of [...batchRetirementProducts.values()]) batchRetirementProducts.set(row.id, row);
  bulkProducts = batchRetirementProducts;
  sellerResult = [{ sku: 'BATCH-1', lifecycleStatus: 'ACTIVE' }, { sku: 'BATCH-2', lifecycleStatus: 'ACTIVE' }];
  const batchRetirement = await service.queue('retire', { items: [{ key: 'BATCH-1', sku: 'BATCH-1', sellerSku: 'BATCH-1' }, { key: 'BATCH-2', sku: 'BATCH-2', sellerSku: 'BATCH-2' }], reason: 'Discontinued by supplier', actor: 'user', approvedAt: new Date().toISOString(), source: 'file' });
  assert.equal(batchRetirement.job.operation, 'Walmart bulk item retirement');
  await service.run(batchRetirement.job);
  assert.equal(batchRetirement.job.status, 'success'); assert.equal(batchRetirement.job.processedRows, 2);
  assert.ok(batchRetirementProducts.get('BATCH-1').walmartListing.retiredAt); assert.ok(batchRetirementProducts.get('BATCH-2').walmartListing.retiredAt);
  bulkProducts = null;
  sellerResult = [{ sku: 'TEST', lifecycleStatus: 'ACTIVE' }];
  product.walmartListing = { ...(product.walmartListing || {}), sku: 'TEST' };
  const invalidRetirement = await route('operations/preview', 'POST', { kind: 'retire', key: 'TEST', reason: 'Discontinued by supplier', confirmSku: 'WRONG' });
  assert.equal(invalidRetirement.code, 400, 'permanent retirement requires the exact linked seller SKU');
  const retirementPreview = await route('operations/preview', 'POST', { kind: 'retire', key: 'TEST', reason: 'Discontinued by supplier', confirmSku: 'TEST' });
  assert.equal(retirementPreview.code, 200); assert.equal(retirementPreview.data.method, 'DELETE');
  const retirementQueued = await route('operations/apply', 'POST', { token: retirementPreview.data.token });
  assert.equal(retirementQueued.code, 202); assert.equal(retirementQueued.data.job.workerTask, 'walmart-retire');
  await service.run(retirementQueued.data.job);
  assert.equal(retireDeletes, 3); assert.equal(retirementQueued.data.job.status, 'success');
  assert.equal(product.walmartListing.publishedStatus, 'RETIRED'); assert.equal(product.walmartListing.sku, 'TEST', 'retirement preserves the seller SKU link');
  assert.equal(product.walmartListing.retireReason, 'Discontinued by supplier');
  const retiredStatus = await route('listing/details?sku=TEST');
  assert.equal(retiredStatus.data.lifecycleStatus, 'RETIRED'); assert.equal(retiredStatus.data.retireReason, 'Discontinued by supplier');
  sellerResult = [];

  product.active = false; await assert.rejects(service.prepare('TEST', {}, 'user'), /Inactive/); product.active = true;
  channel.settings.walmartInventoryEnabled = true; product.walmartListing = { sku: 'TEST' }; product.active = false;
  await service.zeroInactive('TEST', 'protection-job'); assert.equal(zeroWrites.length, 2); assert.ok(zeroWrites.every(row => row.quantity.amount === 0));
  product.walmartListing = { sku: 'REMOTE-SKU', productId: product.id, channelId: channel.id, environment: 'production', credentialKey: credentials.fingerprint('production'), reconciled: true, matchMethod: 'upc' };
  zeroWrites = []; await service.zeroInactive('TEST', 'protection-job'); assert.ok(zeroWrites.every(row => row.sku === 'REMOTE-SKU'), 'zero linked seller SKU, not local SKU');
  product.walmartListing.credentialKey = 'stale'; await assert.rejects(service.zeroInactive('TEST', 'protection-job'), /different account/);
  product.walmartListing = { sku: 'TEST' };
  zeroWrites = []; reactivateOnZero = true; product.active = false;
  await assert.rejects(service.zeroInactive('TEST', 'protection-job'), /reactivated/); assert.equal(zeroWrites.length, 1, 'recheck before each ship node');
  reactivateOnZero = false; product.active = false; product.walmartListing = { sku: 'TEST' };
  channel.settings.walmartWarehouseId = 'physical'; channel.settings.walmartShipNode = 'a'; sellerResult = [{ sku: 'TEST', lifecycleStatus: 'ACTIVE' }];
  product.active = true;
  const resumedInventoryJob = {
    id: 'inventory-resume', workerTask: 'walmart-inventory-sync', status: 'running',
    workerPayload: {
      channelId: channel.id,
      environment: 'production',
      credentialKey: credentials.fingerprint('production'),
      keys: ['already-sent', 'remaining'],
      inventoryKeyOffset: 1,
      inventoryAccepted: 1,
      inventoryBlocked: 0
    }
  };
  jobs.set(resumedInventoryJob.id, resumedInventoryJob);
  await service.run(resumedInventoryJob);
  const resumedInventoryRows = fs.readFileSync(path.join(dir, `${resumedInventoryJob.id}-walmart.ndjson`), 'utf8').trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(resumedInventoryJob.status, 'success', JSON.stringify({ message: resumedInventoryJob.message, rows: resumedInventoryRows }));
  assert.equal(resumedInventoryJob.processedRows, 2, 'inventory retry retains prior completed counts');
  assert.equal(resumedInventoryJob.workerPayload.inventoryAccepted, 2);
  assert.equal(resumedInventoryJob.workerPayload.inventoryBlocked, 0);
  assert.equal(resumedInventoryJob.workerPayload.inventoryKeyOffset, 2, 'inventory retry checkpoints the next targeted key');
  assert.equal(resumedInventoryJob.workerPayload.inventoryComplete, true);
  channel.settings.walmartEnvironment = 'sandbox'; const count = orders.size;
  await service.run((await service.queue('orders', {})).job); assert.equal(orders.size, count, 'sandbox must not import operational orders');
  const pendingCredentialsJob = (await service.queue('orders', {})).job;
  credentials.save('sandbox', { clientId: 'sandbox-fixture', clientSecret: 'rotated-secret', channelType: 'direct' });
  await service.run(pendingCredentialsJob); assert.equal(pendingCredentialsJob.status, 'failed'); assert.match(pendingCredentialsJob.message, /credentials changed/);
  channel.settings.channelEnabled = false; await assert.rejects(service.queue('orders', {}), /Enable Walmart/);
  channel.settings.channelEnabled = true;
  const pendingModeJob = (await service.queue('orders', {})).job;
  channel.settings = applyWalmartSettings(channel.settings, { settings: { walmartOperatingMode: 'settlements_only' } });
  await service.run(pendingModeJob);
  assert.equal(pendingModeJob.status, 'failed');
  assert.match(pendingModeJob.message, /Settlements only mode/);
  await assert.rejects(service.queue('pricing', {}), /Settlements only mode/);
  await assert.rejects(service.queue('feed', { feedId: 'old-feed' }), /Settlements only mode/);
  const settlementModeJob = (await service.queue('settlements', {})).job;
  assert.equal(settlementModeJob.workerTask, 'walmart-settlements');
  settlementModeJob.status = 'success';
  channel.settings = applyWalmartSettings(channel.settings, { settings: { walmartOperatingMode: 'active', channelEnabled: true, walmartOrdersEnabled: true, walmartFeedPollingEnabled: false } });
  // Automatic linking is independent of orders, account-bound, daily and default-off.
  assert.equal(applyWalmartSettings({}, {settings:{walmartLinkExistingEnabled:'true'}}).walmartLinkExistingEnabled, true);
  assert.throws(() => applyWalmartSettings({}, {settings:{walmartLinkExistingEnabled:'yes'}}), /Invalid/);
  const realNow = Date.now; let clock = realNow(); Date.now = () => clock;
  const tick = async () => { clock += 61000; await service.schedule(); };
  const links = () => [...jobs.values()].filter(j => j.workerTask === 'walmart-reconcile');
  try {
    channel.settings.channelEnabled = true; channel.settings.walmartEnvironment = 'production';
    channel.settings.walmartOrdersEnabled = false; channel.settings.walmartFeedPollingEnabled = false;
    await tick(); assert.equal(links().length, 0, 'linking defaults off');
    await assert.rejects(service.queue('reconcile', {}), /Enable/);
    channel.settings.walmartLinkExistingEnabled = true;
    await tick(); assert.equal(links().length, 1, 'enabled linking queues without order scheduling');
    const linkingJob = links()[0];
    await tick(); assert.equal(links().length, 1, 'daily schedule does not duplicate pending work');
    channel.settings.walmartLinkExistingEnabled = false;
    await service.run(linkingJob); assert.equal(linkingJob.status, 'failed'); assert.match(linkingJob.message, /Enable/);
    clock += 86400000; await tick(); assert.equal(links().length, 1, 'disabled schedule stays off');
    channel.settings.walmartLinkExistingEnabled = true; channel.settings.walmartEnvironment = 'sandbox';
    await tick(); assert.equal(links().length, 1, 'sandbox does not link');
    channel.settings.walmartEnvironment = 'production'; channel.settings.channelEnabled = false;
    await tick(); assert.equal(links().length, 1, 'master disable wins');
    channel.settings.channelEnabled = true; await tick(); assert.equal(links().length, 2, 'next daily run queues');
    channel.settings.walmartInventoryEnabled = true;
    channel.settings.walmartInventoryScheduleEnabled = true;
    channel.settings.walmartInventoryScheduleHours = 12;
    for (const prior of jobs.values()) if (prior.workerTask === 'walmart-inventory-sync') prior.status = 'success';
    const incompleteInventoryJob = { id: 'inventory-warning', workerTask: 'walmart-inventory-sync', status: 'warning' };
    jobs.set(incompleteInventoryJob.id, incompleteInventoryJob);
    documents.set('walmart.inventorySchedule', { queuedAt: new Date(clock).toISOString(), jobId: incompleteInventoryJob.id, intervalHours: 12 });
    const inventoryJobsBeforeSchedule = [...jobs.values()].filter(job => job.workerTask === 'walmart-inventory-sync').length;
    inventoryFreshness = { safe: false, jobId: 'dump-failed', jobNumber: 99, status: 'warning' };
    await tick();
    assert.equal([...jobs.values()].filter(job => job.workerTask === 'walmart-inventory-sync').length, inventoryJobsBeforeSchedule, 'an incomplete latest datadump blocks automatic Walmart inventory');
    assert.match(documents.get('walmart.inventorySchedule').lastSkipReason, /Job 99 is warning/);
    inventoryFreshness = { safe: true, jobId: 'dump-complete', jobNumber: 100, status: 'success' };
    await tick();
    assert.equal([...jobs.values()].filter(job => job.workerTask === 'walmart-inventory-sync').length, inventoryJobsBeforeSchedule + 1, 'an incomplete inventory run retries as soon as the latest datadump completes');
    assert.ok(connectionReads > 0, 'Walmart settings use the dedicated relational channel lookup');
    assert.ok(operationalContextReads > 0, 'Walmart operations use the bounded vendor and warehouse context');
  } finally { Date.now = realNow; }
  // Only remove the disposable directory created above, never repository or user data.
  fs.rmSync(dir, { recursive: true });
  console.log('PASS Walmart identifiers, partial/canceled orders, schemas, gates, auth caching, pagination, idempotence, preview binding, no write replay, and sandbox isolation.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
