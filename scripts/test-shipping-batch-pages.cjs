const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const dbSource = read("db.js");
const serverSource = read("server.js");
const appSource = read("web/src/App.tsx");
const fulfillmentSource = read("web/src/components/fulfillment-route.tsx");

const quickStart = dbSource.indexOf("async function quickSearchOperations(");
const quickEnd = dbSource.indexOf("\nfunction normalizedPurchaseOrderLookupNumber", quickStart);
assert.ok(quickStart >= 0 && quickEnd > quickStart, "quickSearchOperations must exist");

const batchQueries = [];
const quickSearchOperations = vm.runInNewContext(`(${dbSource.slice(quickStart, quickEnd)})`, {
  getPool: () => ({
    query: async (sql, params) => {
      if (sql.includes("from fulfillment_label_batches b")) {
        batchQueries.push({ sql, params });
        return { rows: [{ batch_id: "batch-1291", batch_number: "BATCH-1291", label_count: 99, warehouse_status: "open", match_label: "Shipping batch" }] };
      }
      return { rows: [] };
    }
  }),
  initRelationalSchema: async () => {},
  nullableString: (value) => String(value || "").trim() || null
});

(async () => {
  const compactResult = await quickSearchOperations("BATCH-1291", { limit: 6 });
  assert.equal(compactResult.batches[0].batch_number, "BATCH-1291");
  assert.deepEqual(Array.from(batchQueries[0].params), ["batch1291%", "batch1291", 6]);

  batchQueries.length = 0;
  await quickSearchOperations("batch 1291", { limit: 6 });
  assert.deepEqual(Array.from(batchQueries[0].params), ["batch1291%", "batch1291", 6]);

  assert.match(serverSource, /shippingBatchDetailMatch[\s\S]*readFulfillmentLabelPurchaseState\(reference\)/, "the API must load one batch by ID or batch number");
  assert.match(serverSource, /shippingBatchDetailMatch[\s\S]*batchSummary\(batch, \{ includeRates: false \}\)/, "batch detail must omit unused carrier quote arrays");
  assert.match(serverSource, /summaryOnly[\s\S]*listFulfillmentShippingBatchSummaries/, "the index API must use lightweight aggregate rows");
  assert.match(serverSource, /function batchOperationSummary[\s\S]*counts: fulfillmentBatchCounts\(rows\)/, "label purchase mutations must return compact batch progress");
  assert.match(serverSource, /rates: \[review\.selectedRate\]/, "purchase batches must persist only the selected saved quote");
  assert.match(serverSource, /requestJob[\s\S]*Reconnected to the existing label-purchase request/, "label purchase requests must be idempotent by print request ID");
  assert.match(serverSource, /type: "shipping-batch"[\s\S]*\/fulfillment\/batches\//, "search results must link to the dedicated batch page");
  assert.match(appSource, /ShippingBatchDetailPage[\s\S]*\^\\\/fulfillment\\\/batches\\\/\[\^\/\]\+/, "the React router must recognize batch detail URLs");
  assert.match(fulfillmentSource, /export function ShippingBatchDetailPage\(\)/, "the batch detail page must be exported");
  assert.match(fulfillmentSource, /<TableHead className="w-32">Qty<\/TableHead>/, "the batch index must display quantity");
  assert.match(fulfillmentSource, /Carrier breakdown/, "the batch index must display carrier breakdown");
  assert.match(fulfillmentSource, /shippingBatchCost\(batch\)/, "the batch index must display label cost");
  assert.match(fulfillmentSource, /summary: "1"/, "the batch index must request summary-only data");
  assert.match(fulfillmentSource, /async function queueLabelPurchase[\s\S]*\[502, 504\][\s\S]*reconnected: true/, "the client must reconnect after an uncertain gateway response");

  console.log("Shipping batch page and search tests passed");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
