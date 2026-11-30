const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  buildFulfillmentBatchProductCountRows,
  fulfillmentBatchProductLines,
  fulfillmentBatchProductLookupKeys,
  fulfillmentBatchPrimaryProductLookupKeys,
  fulfillmentBatchUnresolvedProductLookupKeys
} = require("../lib/live-event-product-export");

const orders = [
  {
    id: "order-1",
    orderNumber: "1001",
    items: [
      { lineIndex: 0, sku: "BUS796732TRV", upc: "045242188813", mfrPartNumber: "49-22-1129", title: "Blade kit", quantity: 2 },
      { lineIndex: 1, sku: "NOT-IN-BATCH", title: "Excluded item", quantity: 99 }
    ],
    fulfillmentRoutes: [
      { id: "route-1", lineIndex: 0, sku: "BUS796732TRV", title: "Blade kit", qty: 2 },
      { id: "route-2", lineIndex: 1, sku: "NOT-IN-BATCH", title: "Excluded item", qty: 99 }
    ]
  },
  {
    id: "order-2",
    orderNumber: "1002",
    items: [{ lineIndex: 0, sku: "49-22-1129", mfrPartNumber: "49-22-1129", title: "Blade kit", quantity: 3 }],
    fulfillmentRoutes: [{ id: "route-3", lineIndex: 0, sku: "49-22-1129", title: "Blade kit", qty: 3 }]
  },
  {
    id: "order-3",
    orderNumber: "1003",
    items: [{ lineIndex: 0, sku: "OTHER-SKU", title: "Other item", quantity: 1, fulfillmentWarehouseName: "Overflow shelf", locationBin: "Z-09" }],
    fulfillmentRoutes: []
  }
];

const batchRows = [
  { orderId: "order-1", orderNumber: "1001", routeIds: ["route-1"], skus: ["BUS796732TRV"], status: "purchased" },
  { orderId: "order-2", orderNumber: "1002", routeIds: ["route-3"], skus: ["49-22-1129"], status: "purchased" },
  { orderId: "order-3", orderNumber: "1003", skus: ["OTHER-SKU"], status: "purchased" }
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
    warehouseStock: [{ warehouseId: "s12", locationType: "physical", qty: 8, available: 6 }],
    stockLocationRows: [{ warehouseId: "s12", locationBin: "A-01", locationType: "physical", qty: 8 }]
  },
  { id: "product-2", sku: "OTHER-SKU", title: "Other item", warehouseStock: [] }
];

const lines = fulfillmentBatchProductLines({ batchRows, orders });
assert.equal(lines.length, 3, "only exact batch routes and guarded historical SKU fallbacks should be counted");
assert.equal(lines.reduce((sum, line) => sum + line.quantity, 0), 6, "unrelated order lines must not inflate a batch export");
assert.equal(lines.some((line) => line.sku === "NOT-IN-BATCH"), false);
assert.ok(fulfillmentBatchProductLookupKeys(lines).includes("045242188813"));
assert.ok(fulfillmentBatchProductLookupKeys(lines).includes("49-22-1129"));
assert.ok(fulfillmentBatchPrimaryProductLookupKeys(lines).includes("BUS796732TRV"));
assert.deepEqual(fulfillmentBatchUnresolvedProductLookupKeys(lines, products), [], "UPC and MPN fallback queries should be skipped when batch SKUs already resolve every line");

const rows = buildFulfillmentBatchProductCountRows({
  lines,
  products,
  warehouses: [{ id: "s12", name: "Staten Island 2", isPhysical: true, inventorySourceType: "physical" }]
});

assert.equal(rows.length, 2);
assert.equal(rows[0]["Product count"], 5, "supplier SKU and MPN routes should aggregate under the same physical product");
assert.equal(rows[0]["Order count"], 2);
assert.equal(rows[0]["Brand"], "Milwaukee");
assert.equal(rows[0]["UPC / GTIN"], "045242188813");
assert.equal(rows[0]["MPN"], "49-22-1129");
assert.equal(rows[0]["Physical on hand"], 8);
assert.equal(rows[0]["Physical available"], 6);
assert.equal(rows[0]["Warehouse location"], "Staten Island 2");
assert.equal(rows[0]["Bin location"], "A-01");
assert.match(rows[0]["Batch / channel SKUs"], /BUS796732TRV/);
assert.match(rows[0]["Batch / channel SKUs"], /49-22-1129/);
assert.equal(rows[1]["Product count"], 1, "rows must sort by batch quantity high to low");
assert.equal(rows[1]["Warehouse location"], "Overflow shelf", "historical batch routes should retain their saved stock location");
assert.equal(rows[1]["Bin location"], "Z-09");

const serverSource = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
const appSource = fs.readFileSync(path.join(__dirname, "..", "web", "src", "components", "fulfillment-route.tsx"), "utf8");
assert.match(serverSource, /label-batches[\s\S]*products\.csv[\s\S]*fulfillmentBatchProductLines/, "the batch CSV endpoint must use exact stored batch routes");
assert.match(appSource, /products\.csv[\s\S]*Products CSV/, "Batch History must expose the product-count CSV action");

console.log("Fulfillment batch product export aggregation passed.");
