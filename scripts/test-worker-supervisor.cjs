"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  jobMemoryBudgetMb,
  laneStartupBudgetMb,
  processTreeRssBytes,
  readChildPids,
  readProcessRssBytes,
  startupMemoryBudgetMb
} = require("./dataplus-worker-supervisor");

const workerSource = fs.readFileSync(path.join(__dirname, "dataplus-worker.js"), "utf8");
const dumpStart = workerSource.indexOf("async function runProductDumpImportJob(job)");
const dumpSpawn = workerSource.indexOf("const child = spawn(process.execPath", dumpStart);
assert.ok(dumpStart >= 0 && dumpSpawn > dumpStart, "product dump worker implementation must be present");
const dumpStartup = workerSource.slice(dumpStart, dumpSpawn);
assert.match(dumpStartup, /readStateField\("systemSettings"\)/, "product dump startup reads only its settings document");
assert.doesNotMatch(dumpStartup, /readDbFast\(/, "product dump startup must not load full application state before spawning the importer");
assert.match(dumpStartup, /DATAPLUS_WORKER_SUPERVISED[\s\S]+\? 512/, "supervised product dumps use a container-safe child heap");
assert.match(dumpStartup, /Math\.min\(requestedDumpBatchSize, profileBatchSize\)/, "legacy queued payloads cannot exceed the selected dump profile batch size");
assert.match(dumpStartup, /payload\.discoveryOnly === true[\s\S]+--discovery-only/, "corrective datadump jobs can run the bounded discovery pass without a second full scan");
const importerSource = fs.readFileSync(path.join(__dirname, "import-product-dump.js"), "utf8");
const deploymentSource = fs.readFileSync(path.join(__dirname, "deploy-production.sh"), "utf8");
const serverSource = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
const discoveryStart = importerSource.indexOf("async function discoverCatalogProducts");
const discoveryEnd = importerSource.indexOf("\nasync function main", discoveryStart);
const discoveryStartup = importerSource.slice(discoveryStart, discoveryEnd);
assert.doesNotMatch(discoveryStartup, /readDbFast\(/, "product discovery must not load application state");
assert.doesNotMatch(discoveryStartup, /require\(["']\.\.\/server["']\)/, "SKU creation must not load the full application server into the import child");
assert.doesNotMatch(discoveryStartup, /readProductDiscoveryKeys\(/, "product discovery must not load every catalog identity");
assert.match(discoveryStartup, /readProductDiscoveryMatches\(rows\)/, "product discovery resolves identities in bounded PostgreSQL batches");
assert.match(deploymentSource, /ACTIVE_PRODUCT_DUMP[\s\S]+workerTask[^\n]+product-dump-import/, "deployments detect an active product dump");
assert.match(deploymentSource, /PRESERVE_BACKGROUND_WORKER[\s\S]+DEPLOY_SERVICES\+\=\(worker-background\)/, "deployments preserve the background worker while a product dump is active");
assert.match(serverSource, /const background = body\.background === true \|\| discoveryOnly \|\| options\.scheduled === true/, "datadump SKU creation is routed to the background worker");
assert.match(serverSource, /queueProductDumpPipeline[\s\S]+importType: "sku-creation"[\s\S]+importType: "commercial-refresh"/, "datadump pipelines persist separate SKU creation and commercial refresh jobs");
assert.match(workerSource, /importType === "sku-creation"[\s\S]+discoverySummary\.scanned/, "creation-only completion uses discovery progress instead of the commercial summary");
assert.match(workerSource, /requeueProductDumpAfterTransientFailure/, "transient datadump interruptions are requeued automatically");
assert.match(
  workerSource,
  /EXIT_AFTER_JOB\s*&&\s*SUPERVISED\s*\?\s*["']restarting["']\s*:\s*["']stopped["']/,
  "supervised child recycling must keep the worker lane online during handoff"
);

const root = fs.mkdtempSync(path.join(os.tmpdir(), "dataplus-worker-proc-"));
function fakeProcess(pid, rssKb, children = []) {
  const dir = path.join(root, String(pid));
  const task = path.join(dir, "task", String(pid));
  fs.mkdirSync(task, { recursive: true });
  fs.writeFileSync(path.join(dir, "status"), `Name:\tnode\nVmRSS:\t${rssKb} kB\n`);
  fs.writeFileSync(path.join(task, "children"), children.join(" "));
}

try {
  fakeProcess(100, 1024, [101, 102]);
  fakeProcess(101, 2048, [103]);
  fakeProcess(102, 4096);
  fakeProcess(103, 8192);
  assert.strictEqual(readProcessRssBytes(100, root), 1024 * 1024);
  assert.deepStrictEqual(readChildPids(100, root), [101, 102]);
  assert.deepStrictEqual(readChildPids(102, root), []);
  assert.strictEqual(processTreeRssBytes(100, root), (1024 + 2048 + 4096 + 8192) * 1024);
  assert.strictEqual(jobMemoryBudgetMb("background", "fulfillment-rate-refresh", {}), 680);
  assert.strictEqual(jobMemoryBudgetMb("carrier", "fulfillment-rate-refresh", {}), 640);
  assert.strictEqual(laneStartupBudgetMb("carrier"), 700);
  assert.strictEqual(startupMemoryBudgetMb("carrier", {}), 700);
  assert.strictEqual(startupMemoryBudgetMb("carrier", { DATAPLUS_WORKER_STARTUP_RSS_MB: "650" }), 650);
  assert.strictEqual(jobMemoryBudgetMb("background", "product-dump-import", {}), 900);
  assert.strictEqual(jobMemoryBudgetMb("background", "product-dump-import", { DATAPLUS_PRODUCT_DUMP_JOB_RSS_MB: "880" }), 880);
  assert.strictEqual(jobMemoryBudgetMb("orders-ebay", "ebay-order-import", {}), 900);
  assert.strictEqual(jobMemoryBudgetMb("orders-ebay", "ebay-order-import", { DATAPLUS_EBAY_ORDER_JOB_RSS_MB: "840" }), 840);
  assert.strictEqual(jobMemoryBudgetMb("orders-shopify", "shopify-order-import", {}), 560);
  assert.strictEqual(jobMemoryBudgetMb("orders-shopify", "shopify-return-import", {}), 560);
  assert.strictEqual(jobMemoryBudgetMb("orders-shopify", "shopify-order-import", { DATAPLUS_MARKETPLACE_ORDER_JOB_RSS_MB: "540" }), 540);
  assert.strictEqual(jobMemoryBudgetMb("orders-ebay", "ebay-return-import", {}), 900);
  assert.strictEqual(jobMemoryBudgetMb("orders-ebay", "ebay-return-import", { DATAPLUS_EBAY_ORDER_JOB_RSS_MB: "840" }), 840);
  assert.strictEqual(jobMemoryBudgetMb("orders-temu", "temu-order-import", {}), 1200);
  assert.strictEqual(jobMemoryBudgetMb("orders-tiktok", "tiktok-orders", {}), 1200);
  assert.strictEqual(jobMemoryBudgetMb("walmart", "walmart-orders", {}), 820);
  assert.strictEqual(jobMemoryBudgetMb("walmart", "walmart-returns", { DATAPLUS_WALMART_ORDER_JOB_RSS_MB: "760" }), 760);
  assert.strictEqual(jobMemoryBudgetMb("manual", "postgres-backup", { DATAPLUS_WORKER_HEAVY_JOB_RSS_MB: "900" }), 900);
  console.log("Worker supervisor memory tests passed.");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
