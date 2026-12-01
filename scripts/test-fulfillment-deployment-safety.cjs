const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const dbSource = fs.readFileSync(path.join(root, "db.js"), "utf8");
const serverSource = fs.readFileSync(path.join(root, "server.js"), "utf8");
const appSource = ["App.tsx", "components/fulfillment-route.tsx"].map((file) => fs.readFileSync(path.join(root, "web", "src", ...file.split("/")), "utf8")).join("\n");
const deploySource = fs.readFileSync(path.join(root, "scripts", "deploy-production.sh"), "utf8");
const drainSource = fs.readFileSync(path.join(root, "scripts", "wait-for-label-purchases.cjs"), "utf8");

test("fulfillment batch and print numbers use database advisory locks", () => {
  assert.match(dbSource, /async function nextFulfillmentBatchNumberAtomic/);
  assert.match(dbSource, /dataplus-\$\{sequenceKey\}/);
  assert.match(dbSource, /async function nextFulfillmentPrintNumberAtomic/);
  assert.doesNotMatch(serverSource, /state\.printQueue\.length \+ 1/);
  assert.doesNotMatch(serverSource, /batchNumber: requestedBatchNumber \|\| `\$\{batchPrefix\}-\$\{highest \+ 1\}`/);
});

test("carrier requests are checkpointed before purchase processing", () => {
  const workerStart = serverSource.indexOf("async function runFulfillmentLabelPurchaseWorkerJob");
  const processCall = serverSource.indexOf("await processFulfillmentBatchRow", workerStart);
  const checkpoint = serverSource.lastIndexOf("purchaseAttemptId = crypto.randomUUID()", processCall);
  const persisted = serverSource.lastIndexOf("await persistFulfillmentLabelPurchaseState(state)", processCall);
  assert.ok(checkpoint > workerStart && checkpoint < processCall);
  assert.ok(persisted > checkpoint && persisted < processCall);
});

test("label purchase queue responds before marketplace or carrier work", () => {
  const routeStart = serverSource.indexOf('parts[4] === "process-jobs"');
  const routeEnd = serverSource.indexOf('parts[4] === "process"', routeStart);
  assert.ok(routeStart >= 0 && routeEnd > routeStart);
  const routeSource = serverSource.slice(routeStart, routeEnd);
  assert.match(routeSource, /queueFulfillmentLabelPurchaseJob/);
  assert.match(routeSource, /sendJson\(res, 202/);
  assert.doesNotMatch(routeSource, /marketplaceCancellationForLabelPurchase/);
  assert.doesNotMatch(routeSource, /readFulfillmentShippingContext/);
  assert.doesNotMatch(routeSource, /readOrdersByIds/);
  assert.doesNotMatch(routeSource, /temuRequest/);
});

test("background batch purchases protect Temu orders before a Veeqo carrier call", () => {
  const processStart = serverSource.indexOf("async function processFulfillmentBatchRow");
  const processEnd = serverSource.indexOf("function publicFulfillmentRate", processStart);
  assert.ok(processStart >= 0 && processEnd > processStart);
  const processSource = serverSource.slice(processStart, processEnd);
  const preflight = processSource.indexOf("await preflightTemuBeforeVeeqoLabel(order, db)");
  const carrierCall = processSource.indexOf("await attachSelectedLabel", preflight);
  assert.ok(preflight >= 0 && carrierCall > preflight);
  assert.match(processSource, /The Veeqo label was not purchased/);
});

test("production deploy drains label purchases before restarting services", () => {
  const drain = deploySource.indexOf("wait-for-label-purchases.cjs --pause");
  const restart = deploySource.indexOf("docker compose up -d");
  assert.ok(drain >= 0 && drain < restart);
  assert.match(deploySource, /wait-for-label-purchases\.cjs --resume/);
  assert.match(deploySource, /run_with_timeout/);
  assert.match(deploySource, /DATAPLUS_LABEL_GATE_TIMEOUT_SECONDS:-360/);
  assert.match(deploySource, /DATAPLUS_LABEL_DRAIN_TIMEOUT_SECONDS:-300/);
  assert.match(deploySource, /DATAPLUS_DEPLOY_STATUS_TIMEOUT_SECONDS:-90/);
  assert.match(deploySource, /DATAPLUS_RELEASE_HISTORY_TIMEOUT_SECONDS:-120/);
  assert.match(deploySource, /DATAPLUS_SERVICE_START_TIMEOUT_SECONDS:-300/);
  assert.match(deploySource, /DATAPLUS_SCHEMA_READY_TIMEOUT_SECONDS:-300/);
  const schemaReady = deploySource.indexOf("prepare-runtime-schema.cjs");
  assert.ok(schemaReady >= 0 && schemaReady < restart);
  assert.match(deploySource, /PGAPPNAME=dataplus-deploy-schema/);
  assert.match(deploySource, /runtime_schema_is_ready/);
  assert.match(deploySource, /2026-11-15-supplier-coverage-resume-v3/);
  assert.match(deploySource, /stopping blocked runtime services before the one-time preparation/);
  assert.match(deploySource, /docker compose stop dataplus worker worker-orders-shopify worker-routing worker-carrier worker-orders-ebay worker-orders-temu/);
  assert.match(deploySource, /cleanup_stale_deployment_helpers/);
  assert.match(deploySource, /com\.docker\.compose\.oneoff=True/);
  assert.match(deploySource, /prepare-runtime-schema\.cjs/);
  assert.match(deploySource, /wait_for_dataplus_api/);
  assert.match(deploySource, /DATAPLUS_API_READY_TIMEOUT_SECONDS:-90/);
  assert.match(deploySource, /api\/auth\/session/);
  assert.match(deploySource, /wait_for_carrier_worker/);
  assert.match(deploySource, /DATAPLUS_CARRIER_READY_TIMEOUT_SECONDS:-120/);
  assert.match(deploySource, /workerHeartbeat\.carrier/);
  assert.match(deploySource, /wait_for_routing_worker/);
  assert.match(deploySource, /DATAPLUS_ROUTING_READY_TIMEOUT_SECONDS:-120/);
  assert.match(deploySource, /workerHeartbeat\.routing/);
  assert.doesNotMatch(deploySource, /Running bounded post-deploy maintenance/);
  assert.match(drainSource, /from operations_jobs[\s\S]*?workerTask' = 'fulfillment-label-purchase'/);
  assert.doesNotMatch(drainSource, /readOperationJobs\(/);
  assert.doesNotMatch(drainSource, /writeStateDocuments\(/);
  assert.match(serverSource, /reason: "deployment_drain"/);
});

test("Temu label recovery uses targeted persistence and coordinated polling", () => {
  const recoveryStart = serverSource.indexOf("async function recoverTemuFulfillmentBatchUncoordinated");
  const recoveryEnd = serverSource.indexOf("function fulfillmentBatchesNeedingPrintPacketRecovery", recoveryStart);

  assert.ok(recoveryStart >= 0, "Temu recovery implementation should exist");
  assert.ok(recoveryEnd > recoveryStart, "Temu recovery scheduler should be inspectable");

  const recoverySource = serverSource.slice(recoveryStart, recoveryEnd);
  assert.match(recoverySource, /persistFulfillmentLabelPurchaseState\(state\)/);
  assert.match(recoverySource, /persistFulfillmentLabelPurchaseState\(state, \{ includePrintQueue: true \}\)/);
  assert.doesNotMatch(recoverySource, /writeStateDocuments/);
  assert.match(recoverySource, /temuLabelRecoveryInFlight/);
  assert.match(recoverySource, /temuLabelRecoveryDelayMs\(attempt\)/);
  assert.match(dbSource, /preferRecent/);
});

test("runtime schema ensures run once per durable schema version", () => {
  assert.match(dbSource, /RUNTIME_SCHEMA_ENSURES_VERSION = "2026-11-15-supplier-coverage-resume-v3"/);
  assert.match(dbSource, /runtimeEnsures\.rows\[0\]\?\.current !== true/);
  assert.match(dbSource, /\[RUNTIME_SCHEMA_ENSURES_VERSION\]/);
});

test("browser print packets use targeted state reads", () => {
  assert.match(dbSource, /async function readStateArrayItem/);
  assert.match(dbSource, /async function replaceStateArrayItem/);
  assert.match(serverSource, /async function readFulfillmentPrintPacketState/);
  const routeStart = serverSource.indexOf('parts[2] === "print-queue" && parts[3] && parts[4] === "document.pdf"');
  const routeEnd = serverSource.indexOf('parts[2] && parts[3] === "shipments"', routeStart);
  const routeSource = serverSource.slice(routeStart, routeEnd);
  assert.match(routeSource, /readFulfillmentPrintPacketState\(parts\[3\]\)/);
  assert.match(routeSource, /cachedFulfillmentPrintPacket/);
  assert.doesNotMatch(routeSource, /readFulfillmentOperationsState/);
  assert.doesNotMatch(routeSource, /writeStateDocuments/);
});

test("print packet memory is byte bounded and duplicate builds are coalesced", () => {
  assert.match(serverSource, /FULFILLMENT_PRINT_PACKET_CACHE_MAX_BYTES/);
  assert.match(serverSource, /FULFILLMENT_PRINT_PACKET_CACHE_MAX_ENTRY_BYTES/);
  assert.match(serverSource, /fulfillmentPrintPacketCacheBytes > FULFILLMENT_PRINT_PACKET_CACHE_MAX_BYTES/);
  assert.match(serverSource, /fulfillmentPrintPacketBuilds\.get\(cacheKey\)/);
  assert.match(serverSource, /serializeFulfillmentPrintPacketBuild/);
  assert.doesNotMatch(serverSource, /fulfillmentPrintPacketCache\.size > 50/);
});

test("large fulfillment state arrays use independently locked entity rows", () => {
  const writeStart = dbSource.indexOf("async function writeStateDocuments");
  const writeEnd = dbSource.indexOf("async function upsertStateEntityDocument", writeStart);
  assert.ok(writeStart >= 0 && writeEnd > writeStart);
  const stateWriteSource = dbSource.slice(writeStart, writeEnd);
  assert.match(dbSource, /"fulfillmentLabelBatches",\s*"fulfillmentPrintQueue"/);
  assert.match(stateWriteSource, /insert into entity_documents/);
  assert.match(stateWriteSource, /entity_documents\.data is distinct from excluded\.data/);
  assert.doesNotMatch(stateWriteSource, /jsonb_agg/);
});

test("large state-document writes have database resource guards", () => {
  const writeStart = dbSource.indexOf("async function writeStateDocuments");
  const writeEnd = dbSource.indexOf("async function upsertStateEntityDocument", writeStart);
  const stateWriteSource = dbSource.slice(writeStart, writeEnd);
  assert.match(stateWriteSource, /set local statement_timeout = '20s'/);
  assert.match(stateWriteSource, /set local lock_timeout = '5s'/);
  assert.match(stateWriteSource, /set local work_mem = '4MB'/);
});

test("purchased-label packets never return a partial PDF", () => {
  assert.match(serverSource, /restorePurchasedLabelReferences/);
  assert.match(serverSource, /Print packet incomplete:/);
  assert.match(serverSource, /No partial packet was returned/);
});

test("late purchased labels use immutable manifests and automatic recovery batches", () => {
  assert.match(serverSource, /documentManifestLocked: true/);
  assert.match(serverSource, /packetManifestLocked/);
  assert.match(serverSource, /async function createFulfillmentRecoveryBatch/);
  assert.match(serverSource, /await createFulfillmentRecoveryBatch\(state, batch, lateRows/);
  assert.match(serverSource, /recoveryOnly: true/);
  assert.match(serverSource, /sourceBatchNumber/);
});

test("recovery batches show their source batch in fulfillment", () => {
  assert.match(appSource, /function RecoverySourceLabel/);
  assert.match(appSource, /Recovered from \{sourceBatchNumber\}/);
  assert.match(appSource, /bg-fuchsia-500/);
  assert.match(appSource, /w-fit max-w-full self-start/);
  assert.match(appSource, /<RecoverySourceLabel record=\{job\} \/>/);
  assert.match(appSource, /sourceBatchNumber: job\.sourceBatchNumber \|\| batch\?\.sourceBatchNumber/);
});

test("Temu imports merge the latest operational order state before saving", () => {
  const flushStart = serverSource.indexOf("const flushTemuOrders = async");
  const flushEnd = serverSource.indexOf("const result = await importTemuOrders", flushStart);
  const flushSource = serverSource.slice(flushStart, flushEnd);
  assert.match(flushSource, /readOrdersByIds\(importableOrders\.map/);
  assert.match(flushSource, /preserveMarketplaceOrderOperations\(incoming, latestById\.get/);
  assert.ok(flushSource.indexOf("readOrdersByIds") < flushSource.indexOf("upsertOrdersFromState"));
});

test("fulfillment console reads an atomically published view projection", () => {
  assert.match(dbSource, /create table if not exists fulfillment_console_projection_meta/);
  assert.match(dbSource, /create table if not exists fulfillment_console_projection_rows/);
  assert.match(dbSource, /async function publishFulfillmentConsoleProjection/);
  assert.match(dbSource, /async function readFulfillmentConsoleProjection/);
  assert.match(serverSource, /readFulfillmentConsoleProjectionView\(view\)/);
  assert.match(serverSource, /publishFulfillmentConsoleProjection\(fulfillmentConsoleProjectionPayload\(snapshot\)\)/);
  assert.doesNotMatch(appSource, /load\(true, true\)/);
  assert.match(appSource, /const load = async \(fresh = false/);
});

test("ordinary fulfillment mutations patch only affected projection rows", () => {
  assert.match(dbSource, /async function patchFulfillmentConsoleProjection/);
  assert.match(dbSource, /async function readFulfillmentBatchesByOrderIds/);
  assert.match(serverSource, /async function buildFulfillmentConsoleOrderProjection/);
  assert.match(serverSource, /async function flushFulfillmentConsoleProjectionPatch/);
  assert.match(serverSource, /invalidateFulfillmentConsoleSnapshot\(orderId \? \[orderId\] : \[\]\)/);
  assert.match(serverSource, /readPurchaseOrdersByIds\(purchaseOrderIds\)/);
});

test("every operational fulfillment queue is paginated in the database projection", () => {
  assert.match(dbSource, /async function readFulfillmentConsoleProjectionPage/);
  assert.match(serverSource, /readFulfillmentConsoleProjectionPage\(view, \{/);
  assert.match(serverSource, /\["ready", "all-shipments", "purchased-labels", "shipments", "exceptions", "do-not-ship"\]\.includes\(view\)/);
  assert.match(appSource, /params\.set\("paged", "1"\)/);
  assert.match(appSource, /function FulfillmentQueuePager/);
  assert.match(appSource, /value=\"purchased-labels\"[\s\S]*FulfillmentQueuePager/);
  assert.match(appSource, /value=\"shipments\"[\s\S]*FulfillmentQueuePager/);
  assert.match(appSource, /value=\"exceptions\"[\s\S]*FulfillmentQueuePager/);
  assert.match(appSource, /value=\"do-not-ship\"[\s\S]*FulfillmentQueuePager/);
});

test("fulfillment uses the saved projection immediately and reconciles changes incrementally", () => {
  assert.match(serverSource, /async function initializeFulfillmentConsoleProjection/);
  assert.match(serverSource, /async function reconcileFulfillmentConsoleProjection/);
  assert.match(serverSource, /readOrderIdsUpdatedSince/);
  assert.match(serverSource, /setTimeout\(\(\) => void initializeFulfillmentConsoleProjection/);
  const routeStart = serverSource.indexOf('url.pathname === "/api/fulfillment/console"');
  const routeEnd = serverSource.indexOf('url.pathname === "/api/fulfillment/tracking/refresh"', routeStart);
  const routeSource = serverSource.slice(routeStart, routeEnd);
  assert.match(routeSource, /void requestFulfillmentConsoleProjectionReconciliation\(\)/);
  assert.match(routeSource, /readFulfillmentConsoleProjectionView/);
  assert.doesNotMatch(routeSource, /await refreshFulfillmentConsoleSnapshot\(\)/);
});

test("purchased PDF assembly runs in a bounded short-lived worker", () => {
  assert.match(serverSource, /buildLabelPacketIsolated/);
  assert.doesNotMatch(serverSource, /const \{ buildLabelPacket, buildPrintPreview/);
  const isolationSource = fs.readFileSync(path.join(root, "lib", "isolated-fulfillment-print.js"), "utf8");
  assert.match(isolationSource, /--max-old-space-size=/);
  assert.match(isolationSource, /DATAPLUS_PRINT_WORKER_TIMEOUT_MS/);
  assert.match(isolationSource, /finally \{[\s\S]*removeDirectory/);
});
