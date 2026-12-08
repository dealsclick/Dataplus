const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createTikTokMarketplace } = require('../lib/tiktok-marketplace');
const { applyLaunchJob } = require('../lib/live-sessions');

const product = {
  id: 'product-1',
  sku: 'DP-TOOL',
  title: 'Cordless drill',
  websitePrice: 129.99,
  available: 50,
  tiktokCategoryId: 'category-1',
  tiktokImageUris: ['image-one', 'image-two'],
  tiktokListing: { accountId: 'seller-1', productId: 'existing-shop-listing' }
};

function fixture(t, { blocked = false, candidate = product, liveCategories = [{ id: 'category-1', is_leaf: true, permission_statuses: ['AVAILABLE'] }] } = {}) {
  const artifactsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dataplus-auction-test-'));
  t.after(() => fs.rmSync(artifactsDir, { recursive: true, force: true }));
  const requests = [];
  const catalogSaves = [];
  let saved;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { pathname: endpoint, searchParams } = new URL(url);
    if (endpoint.endsWith('/categories')) {
      assert.equal(searchParams.get('is_live_quick'), 'true');
      requests.push({ endpoint });
      return Response.json({ code: 0, data: { categories: liveCategories } });
    }
    requests.push({ endpoint, body: JSON.parse(options.body) });
    const data = endpoint.endsWith('/listing_check')
      ? blocked ? { check_result: 'FAILED', fail_reasons: [{ message: 'Shop is not eligible for LIVE Temp Listings.' }] } : { check_result: 'PASS' }
      : endpoint.endsWith('/products') ? { product_id: 'new-listing' } : assert.fail(`Unexpected remote call: ${endpoint}`);
    return Response.json({ code: 0, data });
  });
  const marketplace = createTikTokMarketplace({
    artifactsDir,
    log: () => {},
    postgres: {
      getPool: () => ({ query: async () => ({ rows: [{ data: { verified: true, channelId: 'tiktok', environment: 'production', credentialKey: 'test-key' } }] }) }),
      readOperationJob: async () => saved
    },
    credentials: {
      get: () => ({ accountId: 'seller-1', shopCipher: 'test-cipher', appKey: 'test-app', appSecret: 'test-secret', accessToken: 'test-token' }),
      fingerprint: () => 'test-key'
    },
    readConnections: async () => [{ id: 'tiktok', name: 'TikTok Shop', settings: { channelEnabled: true, tiktokLaunchEnabled: true, tiktokWarehouseId: 'warehouse-1' } }],
    findActive: async () => null,
    createJob: async job => ({ ...job, id: 'job-1' }),
    persistJob: async (job, update) => (saved = { ...job, ...update }),
    readProducts: async () => [candidate],
    listTikTokProducts: async () => assert.fail('Do not expand this request to the whole catalog'),
    saveProductListing: async (...args) => catalogSaves.push(args)
  });
  return { marketplace, requests, catalogSaves, saved: () => saved };
}

const auction = {
  accountId: 'seller-1',
  sourceLiveSessionId: 'session-1',
  liveAuction: true,
  skus: [product.id],
  launchOverrides: [{ productKey: product.id, merchantSku: 'MPN-1', quantity: 1, salePrice: 1 }]
};

test('LIVE worker sends only a $1.00 starting bid and leaves the ordinary listing alone', async t => {
  const { marketplace, requests, catalogSaves, saved } = fixture(t);
  const { job } = await marketplace.queue('launch', auction);
  await marketplace.run(job);
  assert.deepEqual(requests.map(r => r.endpoint), ['/product/202309/categories', '/product/202309/products/listing_check', '/product/202309/products']);
  for (const { body } of requests.slice(1)) {
    assert.equal(body.is_live_quick, true);
    assert.equal(body.main_images.length, 1);
    assert.match(body.external_product_id, /^live-/);
    assert.equal(Object.hasOwn(body, 'selling_format'), false);
    assert.equal(body.skus[0].starting_bid_price, '1.00');
    assert.equal(Object.hasOwn(body.skus[0], 'price'), false);
    assert.deepEqual(body.skus[0].inventory, [{ warehouse_id: 'warehouse-1', quantity: 1 }]);
    assert.equal(body.skus[0].seller_sku, 'MPN-1');
  }
  assert.equal(catalogSaves.length, 0);
  assert.equal(saved().status, 'success');
  const reconciled = applyLaunchJob({
    id: 'session-1', channel: 'tiktok_live', items: [{ sku: product.sku, launch: { jobId: job.id, merchantSku: 'MPN-1' } }]
  }, saved());
  assert.equal(reconciled.items[0].launch.status, 'submitted');
  assert.equal(reconciled.items[0].launch.listingId, 'new-listing');
  assert.equal(reconciled.items[0].launch.listingType, 'live_auction');
});

test('a rejected auction check does not create a product or retry as fixed price', async t => {
  const { marketplace, requests, catalogSaves, saved } = fixture(t, { blocked: true });
  const { job } = await marketplace.queue('launch', auction);
  await marketplace.run(job);
  assert.deepEqual(requests.map(r => r.endpoint), ['/product/202309/categories', '/product/202309/products/listing_check']);
  assert.equal(catalogSaves.length, 0);
  assert.match(saved().liveSessionLaunchResults[0].error, /not eligible.*Auction upload CSV/);
});

test('a category that is absent or unavailable for temporary listings stops before listing validation', async t => {
  for (const liveCategories of [
    [{ id: 'different-category', is_leaf: true, permission_statuses: ['AVAILABLE'] }],
    [{ id: 'category-1', is_leaf: true, permission_statuses: ['INVITE_ONLY'] }]
  ]) {
    await t.test(`category set ${JSON.stringify(liveCategories)}`, async st => {
      const { marketplace, requests, catalogSaves, saved } = fixture(st, { liveCategories });
      const { job } = await marketplace.queue('launch', auction);
      await marketplace.run(job);
      assert.deepEqual(requests.map(r => r.endpoint), ['/product/202309/categories']);
      assert.equal(catalogSaves.length, 0);
      assert.match(saved().liveSessionLaunchResults[0].error, /category-1 as available for LIVE temporary listings/);
      assert.equal(saved().changed, 0);
    });
  }
});

test('stale LIVE jobs and auction jobs without a reviewed bid or quantity make no product call', async t => {
  const { marketplace, requests, saved } = fixture(t);
  const { job } = await marketplace.queue('launch', auction);
  const { liveAuction: _, ...legacy } = job.workerPayload;
  await marketplace.run({ ...job, workerPayload: legacy });
  assert.equal(saved().status, 'failed');
  assert.match(saved().message, /not queued as a reviewed auction/);
  await marketplace.run({ ...job, workerPayload: { ...job.workerPayload, launchOverrides: [] } });
  const [result] = saved().liveSessionLaunchResults;
  assert.match(result.reason, /starting bid/);
  assert.match(result.reason, /reserved quantity/);
  assert.deepEqual(requests, []);
});

test('ordinary TikTok catalog launch still uses its buy-now price and saves the catalog link', async t => {
  const { marketplace, requests, catalogSaves } = fixture(t, {
    candidate: { ...product, tiktokListing: undefined }
  });
  const { job } = await marketplace.queue('launch', { accountId: 'seller-1', skus: [product.id] });
  await marketplace.run(job);
  assert.equal(requests.length, 2);
  const { body } = requests[1];
  assert.deepEqual(body.skus[0].price, { amount: '129.99', currency: 'USD' });
  assert.equal(Object.hasOwn(body.skus[0], 'starting_bid_price'), false);
  assert.equal(Object.hasOwn(body, 'is_live_quick'), false);
  assert.equal(catalogSaves.length, 1);
});
