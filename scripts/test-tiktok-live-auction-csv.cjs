const assert = require('node:assert/strict');

const {
  AS_SEEN_ON_SCREEN_TEMPLATE,
  TEMPLATE_ROWS,
  buildAsSeenOnScreenTemplateCsv,
  buildTikTokLiveAuctionCsv,
  dimensionInCentimeters,
  listTikTokLiveTemplates,
  weightInGrams
} = require('../lib/tiktok-live-auction-csv');
const { csvProductRows } = require('../lib/live-session-csv');

assert.equal(TEMPLATE_ROWS.length, 5);
assert.equal(TEMPLATE_ROWS[0][0], 'Product name');
assert.equal(TEMPLATE_ROWS[4][0], 'product_name');
assert.equal(TEMPLATE_ROWS[4][14], '__product_batch_required_properties=[104355]');
assert.equal(weightInGrams({ packageWeight: 2 }), 908);
assert.equal(weightInGrams({ packageWeight: 500, packageWeightUnit: 'g' }), 500);
assert.equal(dimensionInCentimeters(10), 26);
assert.equal(dimensionInCentimeters(250, 'mm'), 25);

const templates = listTikTokLiveTemplates({ publicBaseUrl: 'https://dataplusapp.duckdns.org/' });
assert.equal(templates.length, 1);
assert.equal(templates[0].name, 'As Seen on Screen template');
assert.equal(templates[0].imageUrl, 'https://dataplusapp.duckdns.org/tiktok/as-seen-on-screen.png');
assert.equal(AS_SEEN_ON_SCREEN_TEMPLATE.listingType, 'one_time');
const oneTimeTemplate = buildAsSeenOnScreenTemplateCsv({ publicBaseUrl: 'https://dataplusapp.duckdns.org' });
assert.equal(oneTimeTemplate.productCount, 100);
assert.equal(oneTimeTemplate.rows[0][0], 'As Seen on Screen 1');
assert.equal(oneTimeTemplate.rows[99][0], 'As Seen on Screen 100');
assert.equal(oneTimeTemplate.rows[0][4], '1');
assert.equal(oneTimeTemplate.rows[0][5], '1361');
assert.equal(oneTimeTemplate.rows[0][6], '13');
assert.equal(oneTimeTemplate.rows[0][7], '26');
assert.equal(oneTimeTemplate.rows[0][8], '18');
assert.equal(oneTimeTemplate.rows[0][11], '7');
assert.equal(oneTimeTemplate.rows[1][11], '10');
assert.equal(oneTimeTemplate.rows[0][13], 'https://dataplusapp.duckdns.org/tiktok/as-seen-on-screen.png');
assert.match(oneTimeTemplate.csv, /"As Seen on Screen 100"/);
const parsedOneTimeTemplate = csvProductRows(oneTimeTemplate.csv);
assert.equal(parsedOneTimeTemplate.headerIndex, 4);
assert.equal(parsedOneTimeTemplate.products.length, 100);
assert.equal(parsedOneTimeTemplate.products[0].productName, 'As Seen on Screen 1');
assert.equal(oneTimeTemplate.rows.every(row => [row[6], row[7], row[8]].every(value => /^\d+$/.test(value) && Number(value) > 0)), true);

const result = buildTikTokLiveAuctionCsv({
  session: { id: 'session-1', sessionNumber: 'LS-101' },
  items: [
    { id: 'item-1', productId: 'product-1', sku: 'BUS-1', title: 'Catalog title', launchTitle: 'Reviewed title', remainingQty: 2, salePrice: 1 },
    { id: 'item-2', productId: 'product-1', sku: 'BUS-1', title: 'Catalog title', remainingQty: 3, salePrice: 3.1 },
    { id: 'item-3', productId: 'product-2', sku: 'BUS-2', title: 'Missing package data', remainingQty: 1, salePrice: 1 },
    { id: 'item-4', productId: 'product-3', sku: 'BUS-3', title: 'Missing product photo', remainingQty: 1, salePrice: 1,
      tiktokLaunchCategoryId: 'combo-kit', launch: { categoryId: 'combo-kit', categoryName: 'Tools & Hardware > Combo Kits' } }
  ],
  products: [
    {
      id: 'product-1', sku: 'BUS-1', packageWeight: 2, packageLength: 10, packageWidth: 5, packageHeight: 4,
      defaultImage: 'https://example.com/product.jpg', tiktokWarehouseId: 'warehouse-1',
      tiktokCategory: { categoryId: 'category-1', categoryPath: ['Tools & Hardware', 'Hand Tools'] }
    },
    { id: 'product-2', sku: 'BUS-2', packageWeight: 0 },
    { id: 'product-3', sku: 'BUS-3', packageWeight: 3, packageLength: 7, packageWidth: 5, packageHeight: 5,
      tiktokWarehouseId: 'warehouse-1', tiktokCategory: { categoryId: 'category-1', categoryPath: ['Tools & Hardware', 'Hand Tools'] } }
  ],
  warehouses: [{ id: 'warehouse-1', name: 'U.S Pickup Warehouse' }],
  defaults: { publicBaseUrl: 'https://dataplusapp.duckdns.org' }
});

assert.equal(result.productCount, 2);
assert.equal(result.skippedCount, 1);
assert.equal(result.rows[0][0], 'Reviewed title');
assert.equal(result.rows[0][1], 'Tools & Hardware - Hand Tools (ID: category-1)');
assert.equal(result.rows[0][3], 'U.S Pickup Warehouse (ID: warehouse-1)');
assert.equal(result.rows[0][4], '5');
assert.equal(result.rows[0][5], '908');
assert.equal(result.rows[0][6], '11');
assert.equal(result.rows[0][7], '13');
assert.equal(result.rows[0][8], '26');
assert.equal(result.rows[0][9], '4');
assert.equal(result.rows[1][1], 'Tools & Hardware - Combo Kits (ID: combo-kit)');
assert.equal(result.rows[1][13], 'https://dataplusapp.duckdns.org/tiktok/generic-tools-product.png');
assert.match(result.csv, /"product_name","category","compliance_prop_104355"/);
assert.match(result.csv, /"Reviewed title","Tools & Hardware - Hand Tools \(ID: category-1\)"/);
assert.deepEqual(result.rejected[0], {
  sku: 'BUS-2',
  issues: ['package weight is missing', 'complete package dimensions are missing']
});

console.log('TikTok LIVE auction CSV tests passed.');
