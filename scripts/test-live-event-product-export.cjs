const assert = require("node:assert/strict");
const {
  buildLiveEventProductCountRows,
  liveEventProductLookupKeys
} = require("../lib/live-event-product-export");

const orders = [
  {
    id: "order-1",
    status: "processing",
    items: [{ sku: "BUS796732TRV", upc: "045242188813", title: "Blade kit", quantity: 2 }]
  },
  {
    id: "order-2",
    status: "pending",
    items: [{ sku: "49-22-1129", mfrPartNumber: "49-22-1129", title: "Blade kit", quantity: 3 }]
  },
  {
    id: "order-3",
    status: "fully_refunded",
    items: [{ sku: "BUS796732TRV", upc: "045242188813", title: "Blade kit", quantity: 4 }]
  },
  {
    id: "order-4",
    status: "processing",
    items: [{ sku: "OTHER-SKU", title: "Other product", quantity: 1 }]
  },
  {
    id: "order-5",
    status: "processing",
    items: [{ sku: "ALT-SUPPLIER-SKU", upc: "045242188813", title: "Blade kit", quantity: 2 }]
  }
];

const products = [
  {
    id: "product-1",
    sku: "BUS796732TRV",
    title: "12PC Recip Blade Kit",
    brand: "Milwaukee",
    barcode: "045242188813",
    mfrPartNumber: "49-22-1129",
    supplier: "True Value",
    supplierSourceSkus: [{ sourceSku: "49-22-1129" }],
    warehouseStock: [
      { warehouseId: "s12", locationType: "physical", qty: 8, available: 6 },
      { warehouseId: "datawarehouse", locationType: "supplier_feed", qty: 99, available: 99 }
    ],
    stockLocationRows: [
      { warehouseId: "s12", locationBin: "A-01", locationType: "physical", qty: 8 },
      { warehouseId: "datawarehouse", locationType: "supplier_feed", qty: 99 }
    ]
  },
  {
    id: "product-1-alt",
    sku: "ALT-SUPPLIER-SKU",
    title: "12PC Recip Blade Kit",
    brand: "Milwaukee",
    barcode: "045242188813",
    mfrPartNumber: "49-22-1129",
    supplier: "RJS",
    warehouseStock: [{ warehouseId: "s12", locationType: "physical", qty: 2, available: 2 }],
    stockLocationRows: [{ warehouseId: "s12", locationBin: "B-02", locationType: "physical", qty: 2 }]
  },
  {
    id: "product-2",
    sku: "OTHER-SKU",
    title: "Other product",
    warehouseStock: []
  }
];

const rows = buildLiveEventProductCountRows({
  orders,
  products,
  warehouses: [{ id: "s12", name: "Staten Island 2", isPhysical: true, inventorySourceType: "physical" }]
});

assert.equal(rows.length, 2);
assert.match(rows[0]["DataPlus SKU"], /BUS796732TRV/);
assert.match(rows[0]["DataPlus SKU"], /ALT-SUPPLIER-SKU/);
assert.equal(rows[0]["Product count"], 7, "UPC and MPN matches should aggregate supplier-specific SKUs under one physical product");
assert.equal(rows[0]["Canceled / refunded units"], 4, "canceled demand stays visible without inflating the active count");
assert.equal(rows[0]["Order count"], 3);
assert.equal(rows[0]["Brand"], "Milwaukee");
assert.equal(rows[0]["UPC / GTIN"], "045242188813");
assert.equal(rows[0]["MPN"], "49-22-1129");
assert.equal(rows[0]["Physical on hand"], 10, "supplier-feed inventory must not count as physical stock");
assert.equal(rows[0]["Physical available"], 8);
assert.equal(rows[0]["Warehouse location"], "Staten Island 2");
assert.equal(rows[0]["Bin location"], "A-01 | B-02");
assert.match(rows[0]["Imported / channel SKUs"], /BUS796732TRV/);
assert.match(rows[0]["Imported / channel SKUs"], /49-22-1129/);
assert.equal(rows[1]["Product count"], 1, "rows should sort by product count high to low");
assert.ok(liveEventProductLookupKeys(orders).includes("045242188813"));
assert.ok(liveEventProductLookupKeys(orders).includes("49-22-1129"));

console.log("TikTok LIVE event product export aggregation passed.");
