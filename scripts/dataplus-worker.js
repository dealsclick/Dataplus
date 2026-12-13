const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const ftp = require("basic-ftp");
const ROOT = path.join(__dirname, "..");
const ENV_FILE = path.join(ROOT, ".env");
const DATA_DIR = path.join(ROOT, "data");

function loadLocalEnv() {
  if (!fs.existsSync(ENV_FILE)) return;
  const lines = fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

loadLocalEnv();

const postgres = require("../db");
const { createDataQualityEngine } = require("../lib/data-quality");
const redisCache = require("../lib/redis-cache");
const dataplus = require("../server");
const { supplierCoverageScheduleSlot } = require("../lib/supplier-coverage-schedule");

const { validateLane, supportsTask } = require('../lib/worker-lanes');
const WORKER_LANE = validateLane(process.env.DATAPLUS_WORKER_LANE || 'all');
const WORKER_ID = process.env.DATAPLUS_WORKER_ID || `dataplus-worker-${crypto.randomUUID().slice(0, 8)}`;
const POLL_MS = Math.max(1000, Number(process.env.DATAPLUS_WORKER_POLL_MS || 5000) || 5000);
const HEARTBEAT_MS = Math.max(1000, Number(process.env.DATAPLUS_WORKER_HEARTBEAT_MS || POLL_MS) || POLL_MS);
const RUN_ONCE = ["1", "true", "yes"].includes(String(process.env.DATAPLUS_WORKER_ONCE || "").toLowerCase());
const EXIT_AFTER_JOB = ["1", "true", "yes"].includes(String(process.env.DATAPLUS_WORKER_EXIT_AFTER_JOB || "").toLowerCase());
const SUPERVISED = ["1", "true", "yes"].includes(String(process.env.DATAPLUS_WORKER_SUPERVISED || "").toLowerCase());
const WORKER_RECYCLE_RSS_BYTES = Math.max(0, Number(
  process.env.DATAPLUS_WORKER_RECYCLE_RSS_MB || (WORKER_LANE === "background" ? 384 : 0)
) || 0) * 1024 * 1024;
const WORKER_POST_JOB_DRAIN_TIMEOUT_MS = Math.max(1_000, Number(
  process.env.DATAPLUS_WORKER_POST_JOB_DRAIN_TIMEOUT_MS || 15_000
) || 15_000);
const SUPPORTED_TASKS = [
  "tiktok-orders", "tiktok-order-identity-repair", "tiktok-returns", "tiktok-settlements", "tiktok-products", "tiktok-messages", "tiktok-live",
  "tiktok-analytics", "tiktok-affiliate", "tiktok-promotions", "tiktok-engagement", "tiktok-commerce", "tiktok-launch", "tiktok-inventory", "tiktok-price", "tiktok-webhook", "tiktok-webhook-setup",
  "walmart-pricing", "walmart-bulk-launch", "walmart-launch-reconcile", "walmart-existing-launch", "walmart-reconcile", "walmart-match", "walmart-orders", "walmart-returns", "walmart-webhook", "walmart-taxonomy", "walmart-launch", "walmart-feed", "walmart-preview", "walmart-update", "walmart-retire", "walmart-inventory-sync", "walmart-settlements",
  "status-inventory",
  "inactive-inventory-temu",
  "inactive-inventory-whatnot",
  "inactive-inventory-tiktok",
  "supplier-retirement",
  "supplier-dropship-conversion",
  "postgres-backup",
  "order-number-resequence",
  "data-quality-scan",
  "source-search-index",
  "source-performance-indexes",
  "source-facets-refresh",
  "supplier-coverage-refresh",
  "datawarehouse-inventory-reclassification",
  "jobs-retention-cleanup",
  "paid-order-routing",
  "fulfillment-rate-refresh",
  "fulfillment-tracking-refresh",
  "fulfillment-label-purchase",
  "shipping-dispute-quotes",
  "shipping-report-facts-refresh",
  "shipping-report-export",
  "order-export",
  "mapped-product-export",
  "category-export",
  "source-catalog-import",
  "vendor-catalog-refresh",
  "mapped-product-import",
  "shopify-status-import",
  "shopify-order-import",
  "shopify-sku-map-sync",
  "shopify-shipping-eligibility-sync",
  "shopify-variant-price-push",
  "shopify-product-create",
  "shopify-product-publication-update",
  "shopify-product-status-update",
  "category-mapping-refresh",
  "category-mapping-bulk-refresh",
  "shopify-existing-variant-link",
  "shopify-product-type-collections-sync",
  "shopify-taxonomy-push",
  "shopify-status-sync",
  "shopify-inventory-update",
  "temu-order-import",
  "temu-order-status",
  "temu-order-enrichment",
  "temu-product-launch",
  "ai-category-review",
  "ebay-category-auto-map",
  "ebay-taxonomy-sync",
  "ebay-catalog-sync",
  "ebay-account-settings-sync",
  "ebay-location-sync",
  "ebay-order-import",
  "ebay-return-import",
  "ebay-settlement-sync",
  "shopify-settlement-sync",
  "temu-settlement-report-import",
  "shopify-return-import",
  "temu-return-import",
  "ebay-price-inventory-sync",
  "ebay-listing-launch",
  "product-dump-import",
  "vendor-feed-import"
];
let lastHeartbeatAt = 0;
let laneOwnership;
let lastScheduleCheckAt = 0;
let lastSkuMapScheduleCheckAt = 0;
let lastOrderImportScheduleCheckAt = 0;
let lastEbayOrderImportScheduleCheckAt = 0;
let lastEbayReturnImportScheduleCheckAt = 0;
let lastEbayCatalogSyncScheduleCheckAt = 0;
let lastTemuOrderImportScheduleCheckAt = 0;
let lastTemuReturnImportScheduleCheckAt = 0;
let lastEbayPriceInventoryScheduleCheckAt = 0;
let lastSettlementScheduleCheckAt = 0;
let lastSupplierReminderScheduleCheckAt = 0;
let lastVendorFeedScheduleCheckAt = 0;
let lastFulfillmentRateScheduleCheckAt = 0;
let fulfillmentRateScheduleRunning = false;
let lastSupplierCoverageScheduleCheckAt = 0;
let supplierCoverageScheduleRunning = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sendSupervisorMessage(message = {}) {
  if (typeof process.send !== "function") return Promise.resolve(false);
  return new Promise((resolve) => {
    let settled = false;
    const acknowledgementType = `${String(message.type || "")}-ack`;
    const finish = (sent) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      process.off("message", onMessage);
      resolve(sent);
    };
    const onMessage = (reply = {}) => {
      if (reply.type !== acknowledgementType || String(reply.jobId || "") !== String(message.jobId || "")) return;
      finish(true);
    };
    const timeout = setTimeout(() => finish(false), 1_000);
    process.on("message", onMessage);
    try {
      process.send(message, (error) => {
        if (error) finish(false);
      });
    } catch {
      finish(false);
    }
  });
}

async function drainAfterJob(label, action) {
  if (typeof action !== "function") return true;
  let timeout;
  const outcome = await Promise.race([
    Promise.resolve()
      .then(action)
      .then(() => ({ status: "complete" }), (error) => ({ status: "failed", error })),
    new Promise((resolve) => {
      timeout = setTimeout(() => resolve({ status: "timeout" }), WORKER_POST_JOB_DRAIN_TIMEOUT_MS);
    })
  ]);
  if (timeout) clearTimeout(timeout);
  if (outcome.status === "complete") return true;
  if (outcome.status === "failed") {
    console.error(`[${WORKER_ID}] ${label} failed: ${outcome.error?.message || outcome.error}`);
    return false;
  }
  console.warn(`[${WORKER_ID}] ${label} exceeded ${WORKER_POST_JOB_DRAIN_TIMEOUT_MS} ms; continuing so the worker queue remains available.`);
  return false;
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function minutesSinceMidnight(date = new Date()) {
  return (date.getHours() * 60) + date.getMinutes();
}

function scheduledMinutes(value = "06:00") {
  const match = String(value || "06:00").match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return 360;
  return (Number(match[1]) * 60) + Number(match[2]);
}

function scheduleTimeValues(value = "") {
  const values = (Array.isArray(value) ? value : String(value || "").split(/[,;\s]+/))
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .filter((item) => /^([01]\d|2[0-3]):[0-5]\d$/.test(item));
  return [...new Set(values)].sort((a, b) => scheduledMinutes(a) - scheduledMinutes(b));
}

function dueChannelInventoryScheduleSlot(settings = {}, now = new Date()) {
  const nowMinutes = minutesSinceMidnight(now);
  if (String(settings.inventoryScheduleType || "times").toLowerCase() === "interval") {
    const everyHours = Math.max(1, Math.min(24, Number(settings.inventoryScheduleEveryHours || 12) || 12));
    const intervalMinutes = everyHours * 60;
    const slotStart = Math.floor(nowMinutes / intervalMinutes) * intervalMinutes;
    const hour = Math.floor(slotStart / 60);
    const minute = slotStart % 60;
    return nowMinutes >= slotStart ? `${pad2(hour)}:${pad2(minute)}` : "";
  }
  return scheduleTimeValues(settings.inventoryScheduleTimes || "03:00,13:00")
    .filter((time) => nowMinutes >= scheduledMinutes(time))
    .pop() || "";
}

function dueScheduleSlot(settings = {}, prefix = "inventorySchedule", now = new Date()) {
  const nowMinutes = minutesSinceMidnight(now);
  if (String(settings[`${prefix}Type`] || "times").toLowerCase() === "interval") {
    const everyHours = Math.max(1, Math.min(24, Number(settings[`${prefix}EveryHours`] || 12) || 12));
    const slotStart = Math.floor(nowMinutes / (everyHours * 60)) * everyHours * 60;
    return `${pad2(Math.floor(slotStart / 60))}:${pad2(slotStart % 60)}`;
  }
  return scheduleTimeValues(settings[`${prefix}Times`] || "04:00,16:00")
    .filter((time) => nowMinutes >= scheduledMinutes(time))
    .pop() || "";
}

function scheduleSlotIsFresh(settings = {}, prefix = "inventorySchedule", slot = "", now = new Date(), graceMinutes = 90) {
  if (!slot || String(settings[`${prefix}Type`] || "times").toLowerCase() === "interval") return Boolean(slot);
  const ageMinutes = minutesSinceMidnight(now) - scheduledMinutes(slot);
  return ageMinutes >= 0 && ageMinutes <= Math.max(1, Number(graceMinutes || 90));
}

async function readSchedulerState(fields = []) {
  return await postgres.readStateFields(
    [...new Set(["connections", "channels", ...fields])],
    { fallbackToLegacy: false }
  ).catch(() => ({})) || {};
}

function schedulerDb(state = {}) {
  return dataplus.normalizeDb({
    connections: Array.isArray(state.connections) ? state.connections : [],
    channels: Array.isArray(state.channels) ? state.channels : [],
    systemSettings: state.systemSettings && typeof state.systemSettings === "object" ? state.systemSettings : {}
  });
}

async function hasActiveOperationTask(tasks = []) {
  const taskList = [...new Set((Array.isArray(tasks) ? tasks : []).map(String).filter(Boolean))];
  if (!taskList.length) return false;
  const result = await postgres.getPool().query(`
    select 1
    from operations_jobs
    where lower(status) in ('queued', 'running')
      and coalesce(raw ->> 'workerTask', '') = any($1::text[])
    limit 1
  `, [taskList]);
  return result.rows.length > 0;
}

function normalizeJobPatch(job, patch = {}) {
  const now = new Date().toISOString();
  return {
    ...job,
    ...patch,
    id: job.id,
    status: patch.status || job.status || "running",
    updatedAt: now,
    raw: { ...(job.raw || {}), ...patch, updatedAt: now }
  };
}

function formatCategoryName(value = "") {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function categoryLookupKey(value = "") {
  return formatCategoryName(value).toLowerCase();
}

function buildWorkerQualityContext(stateDocs = {}) {
  const categorySettings = Array.isArray(stateDocs.categorySettings) ? stateDocs.categorySettings : [];
  const byName = new Map();
  const byId = new Map();
  for (const row of categorySettings) {
    const name = row.name || row.category || row.categoryPath || "";
    const nameKey = categoryLookupKey(name);
    if (nameKey && !byName.has(nameKey)) byName.set(nameKey, row);
    const idKey = String(row.categoryId || row.id || "").trim().toLowerCase();
    if (idKey && !byId.has(idKey)) byId.set(idKey, row);
  }
  const ebay = (Array.isArray(stateDocs.connections) ? stateDocs.connections : []).find((row) => String(row.name || "").toLowerCase() === "ebay") || {};
  return {
    ebaySettings: ebay.settings || {},
    categorySetting(product = {}) {
      const key = categoryLookupKey(product.category || product.mainCategory || "");
      return byName.get(key) || byId.get(key) || {};
    },
    categoryChannelMapping(product = {}, channel = "shopify") {
      return this.categorySetting(product)?.mappings?.[channel] || {};
    }
  };
}

function workerDataQualityEngine() {
  return createDataQualityEngine({
    productImageUrls,
    productIsCloseout,
    withShopifyStatus: (item = {}, statusMap = {}) => ({ ...item, ...(statusMap[String(item.sku || "").toLowerCase()] || {}) })
  });
}

function hasText(value, min = 1) {
  return String(value || "").replace(/<[^>]+>/g, " ").trim().length >= min;
}

function numberValue(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function firstText(...values) {
  return values.map((value) => String(value || "").trim()).find(Boolean) || "";
}

function productImageUrls(item = {}) {
  const raw = item.raw && typeof item.raw === "object" ? item.raw : {};
  const candidates = [
    item.defaultImage,
    item.image,
    item.imageUrl,
    raw.defaultImage,
    raw.image,
    raw.imageUrl,
    ...(Array.isArray(item.images) ? item.images : []),
    ...(Array.isArray(raw.images) ? raw.images : []),
    ...(Array.isArray(raw.imageUrls) ? raw.imageUrls : [])
  ];
  return [...new Set(candidates.flatMap((value) => {
    if (!value) return [];
    if (typeof value === "string") return [value];
    if (typeof value === "object") return [value.url, value.src, value.href].filter(Boolean);
    return [];
  }).map((value) => String(value || "").trim()).filter(Boolean))];
}

function productIsCloseout(item = {}) {
  const raw = item.raw && typeof item.raw === "object" ? item.raw : {};
  return item.toBeDiscontinued === true
    || raw.toBeDiscontinued === true
    || raw.to_be_discontinued === true
    || ["y", "yes", "true", "1"].includes(String(raw.toBeDiscontinued || raw.to_be_discontinued || item.to_be_discontinued || "").toLowerCase());
}

function daysSince(value = "") {
  const ms = new Date(value || 0).getTime();
  if (!Number.isFinite(ms) || !ms) return null;
  return Math.max(0, Math.floor((Date.now() - ms) / 86400000));
}

function dataQualityIssueKey(label = "") {
  return String(label || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "unknown";
}

function sourceCost(item = {}) {
  return numberValue(item.sourceCost ?? item.cost ?? item.raw?.sourceCost ?? item.raw?.cost ?? item.raw?.vendorCost, 0);
}

function sellPrice(item = {}) {
  return numberValue(item.websitePrice ?? item.shopifyPrice ?? item.price ?? item.raw?.websitePrice ?? item.raw?.shopifyPrice ?? item.raw?.price, 0);
}

function itemAvailable(item = {}) {
  const replenishable = item.replenishable === true
    || item.raw?.replenishable === true
    || ["true", "yes", "y", "1"].includes(String(item.replenishable ?? item.raw?.replenishable ?? "").trim().toLowerCase());
  if (replenishable) {
    const qty = numberValue(item.replenishableQty ?? item.raw?.replenishableQty, 0);
    return qty > 0 ? Math.max(1, Math.floor(qty)) : 1;
  }
  return numberValue(item.qty ?? item.stockQty ?? item.raw?.qty ?? item.raw?.stockQty, 0) - numberValue(item.reserved ?? item.raw?.reserved, 0);
}

function mergedShopifyStatus(item = {}, statusMap = {}) {
  const key = String(item.sku || "").toLowerCase();
  const status = statusMap[key] || {};
  return { ...item, ...(status || {}) };
}

function qualityRowForProduct(item = {}, statusMap = {}) {
  const product = mergedShopifyStatus(item, statusMap);
  const raw = product.raw && typeof product.raw === "object" ? product.raw : {};
  const title = firstText(product.marketplaceTitle, product.title, raw.marketplaceTitle, raw.title);
  const description = firstText(product.longDescription, product.shortDescription, raw.longDescription, raw.shortDescription, raw.description);
  const category = firstText(product.category, product.mainCategory, raw.category, raw.mainCategory);
  const brand = firstText(product.brand, raw.brand, product.manufacturer, raw.manufacturer);
  const vendor = firstText(product.vendor, product.supplier, raw.vendor, raw.supplier);
  const barcode = firstText(product.barcode, raw.barcode, raw.upc, raw.gtin);
  const price = sellPrice(product);
  const cost = sourceCost(product);
  const available = itemAvailable(product);
  const margin = price > 0 ? Math.round((((price - cost) / price) * 100) * 10) / 10 : 0;
  const shopifyId = firstText(product.shopifyId, raw.shopifyId);
  const shopifyStatus = firstText(product.shopifyStatus, raw.shopifyStatus);
  const shopifyPublished = product.shopifyPublished === true || raw.shopifyPublished === true;
  const shopifySyncedAt = firstText(product.shopifySyncedAt, raw.shopifySyncedAt);
  const staleDays = daysSince(shopifySyncedAt);
  const ebayListing = product.ebayListing && typeof product.ebayListing === "object" ? product.ebayListing : raw.ebayListing || {};
  const checks = [
    { type: "product", key: "title", label: "Title", ok: hasText(title, 8) },
    { type: "product", key: "description", label: "Description", ok: hasText(description, 40) },
    { type: "product", key: "image", label: "Image", ok: productImageUrls(product).length > 0 },
    { type: "category", key: "category", label: "Main category", ok: hasText(category) && product.categoryVerified !== false },
    { type: "product", key: "brand", label: "Brand", ok: hasText(brand) },
    { type: "pricing", key: "price", label: "Price", ok: price > 0 },
    { type: "pricing", key: "cost", label: "Cost", ok: cost > 0 },
    { type: "pricing", key: "margin", label: "Margin", ok: price > 0 && margin >= 10 },
    { type: "product", key: "vendor", label: "Vendor", ok: hasText(vendor) },
    { type: "inventory", key: "stock", label: "Stock", ok: available > 0 },
    { type: "product", key: "barcode", label: "UPC / barcode", ok: hasText(barcode) },
    { type: "product", key: "dimensions", label: "Weight / dimensions", ok: numberValue(product.weightOz ?? product.itemWeight ?? product.packageWeight ?? raw.weightOz ?? raw.itemWeight ?? raw.packageWeight, 0) > 0 },
    { type: "shopify", key: "shopify-gid", label: "Shopify GID", ok: hasText(shopifyId) },
    { type: "shopify", key: "shopify-status", label: "Shopify status", ok: hasText(shopifyStatus) },
    { type: "shopify", key: "shopify-published", label: "Shopify published", ok: shopifyPublished },
    { type: "freshness", key: "shopify-status-stale", label: "Shopify status freshness", ok: staleDays === null || staleDays <= 7 },
    { type: "ebay", key: "ebay-category", label: "eBay category", ok: hasText(ebayListing.categoryId || product.ebayCategoryId || raw.ebayCategoryId) },
    { type: "ebay", key: "ebay-price", label: "eBay price", ok: numberValue(ebayListing.price || product.ebayPrice || raw.ebayPrice, 0) > 0 || price > 0 },
    { type: "ebay", key: "ebay-quantity", label: "eBay quantity", ok: numberValue(ebayListing.quantity || product.ebayQuantity || raw.ebayQuantity, 0) > 0 || available > 0 }
  ];
  const productChecks = checks.filter((check) => ["product", "category", "inventory"].includes(check.type));
  const shopifyChecks = checks.filter((check) => check.type === "shopify" || check.type === "freshness");
  const ebayChecks = checks.filter((check) => check.type === "ebay");
  const scoreFor = (rows) => Math.round((rows.filter((check) => check.ok).length / Math.max(1, rows.length)) * 100);
  const failed = checks.filter((check) => !check.ok);
  const shopifyLive = hasText(shopifyId) && String(shopifyStatus || "").toLowerCase() === "active" && shopifyPublished;
  const ebayLive = hasText(ebayListing.listingId || product.ebayId || raw.ebayId);
  return {
    id: product.id || product.productId || product.sku,
    sku: product.sku || "",
    title,
    brand,
    vendor,
    category,
    productScore: scoreFor(productChecks),
    shopifyScore: scoreFor(shopifyChecks),
    ebayScore: scoreFor(ebayChecks),
    margin,
    ready: scoreFor(productChecks) >= 80,
    shopifyReady: shopifyChecks.filter((check) => !check.ok && !["shopify-gid", "shopify-status", "shopify-published", "shopify-status-stale"].includes(check.key)).length === 0,
    shopifyLive,
    ebayReady: ebayChecks.every((check) => check.ok),
    ebayLive,
    syncSource: firstText(product.shopifySyncSource, raw.shopifySyncSource, product.syncSource),
    staleDays,
    issues: [...new Set(failed.map((check) => check.label))],
    issueKeys: [...new Set(failed.map((check) => check.key || dataQualityIssueKey(check.label)))],
    issueTypes: [...new Set(failed.map((check) => check.type || "product"))],
    toBeDiscontinued: productIsCloseout(product),
    available
  };
}

function summarizeQualityRows(rows = []) {
  const issueCounts = {};
  const typeCounts = {};
  for (const row of rows) {
    for (const issue of row.issues || []) issueCounts[issue] = (issueCounts[issue] || 0) + 1;
    for (const type of row.issueTypes || []) typeCounts[type] = (typeCounts[type] || 0) + 1;
  }
  return {
    generatedAt: new Date().toISOString(),
    total: rows.length,
    productReady: rows.filter((row) => row.ready).length,
    needsWork: rows.filter((row) => !row.ready).length,
    shopifyReady: rows.filter((row) => row.shopifyReady).length,
    shopifyLive: rows.filter((row) => row.shopifyLive).length,
    ebayReady: rows.filter((row) => row.ebayReady).length,
    ebayLive: rows.filter((row) => row.ebayLive).length,
    staleShopify: rows.filter((row) => row.staleDays !== null && row.staleDays > 7).length,
    closeouts: rows.filter((row) => row.toBeDiscontinued).length,
    issueCounts: Object.fromEntries(Object.entries(issueCounts).sort((a, b) => b[1] - a[1])),
    typeCounts,
    storage: "postgres-worker"
  };
}

async function persistJob(job, patch = {}) {
  const next = normalizeJobPatch(job, {
    workerId: WORKER_ID,
    workerLane: WORKER_LANE,
    workerLastSeenAt: new Date().toISOString(),
    processRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    currentFile: patch.currentFile || job.currentFile || job.originalFileName || job.fileName || "",
    ...patch
  });
  await postgres.upsertOperationJob(next);
  return next;
}

async function writeHeartbeat(status = "idle", job = null, force = false) {
  const now = Date.now();
  if (!force && now - lastHeartbeatAt < HEARTBEAT_MS) return;
  lastHeartbeatAt = now;
  const key = WORKER_LANE === 'all' ? 'workerHeartbeat' : `workerHeartbeat.${WORKER_LANE}`;
  const heartbeat = {
      lane: WORKER_LANE,
      workerId: WORKER_ID,
      status,
      currentJobId: job?.id || "",
      currentTask: job?.workerTask || "",
      supportedTasks: SUPPORTED_TASKS.filter(task => supportsTask(WORKER_LANE, task)),
      pollMs: POLL_MS,
      heartbeatMs: HEARTBEAT_MS,
      runOnce: RUN_ONCE,
      pid: process.pid,
      processRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      lastSeenAt: new Date(now).toISOString()
  };
  await postgres.getPool().query('insert into state_documents(doc_key,data,updated_at) values($1,$2,now()) on conflict(doc_key) do update set data=excluded.data,updated_at=now()', [key, JSON.stringify(heartbeat)]);
}

function latestSuccessfulProductDumpJob(jobs = []) {
  return (jobs || [])
    .filter((job) => {
      const status = String(job.status || "").toLowerCase();
      const importType = String(job.workerPayload?.importType || "pipeline").toLowerCase();
      return status === "success"
        && importType !== "sku-creation"
        && (String(job.workerTask || "").toLowerCase() === "product-dump-import" || /product dump/i.test(`${job.operation || ""} ${job.name || ""}`));
    })
    .sort((a, b) => new Date(b.finishedAt || b.updatedAt || b.createdAt || 0) - new Date(a.finishedAt || a.updatedAt || a.createdAt || 0))[0] || null;
}

function latestProductDumpJob(jobs = []) {
  return (jobs || [])
    .filter((job) => String(job.workerPayload?.importType || "pipeline").toLowerCase() !== "sku-creation"
      && (String(job.workerTask || "").toLowerCase() === "product-dump-import"
        || /product dump|product datadump/i.test(`${job.operation || ""} ${job.name || ""}`)))
    .sort((a, b) => new Date(b.finishedAt || b.updatedAt || b.createdAt || 0) - new Date(a.finishedAt || a.updatedAt || a.createdAt || 0))[0] || null;
}

async function checkScheduledShopifyInventoryUpdate(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastScheduleCheckAt < 60000) return false;
  lastScheduleCheckAt = nowMs;
  const docs = await readSchedulerState(["systemSettings", "channelInventorySchedules"]);
  const settings = dataplus.readSystemSettingsStore(docs.systemSettings || {});
  const stateDb = schedulerDb(docs);
  const channels = Array.isArray(stateDb.connections) ? stateDb.connections : [];
  const scheduledChannels = channels.filter((channel) => {
    const channelSettings = channel.settings || {};
    if (channelSettings.channelEnabled === false) return false;
    if (channelSettings.inventoryScheduleEnabled === true || String(channelSettings.inventoryScheduleEnabled).toLowerCase() === "true") return true;
    return String(channel.name || "").toLowerCase() === "shopify" && settings.shopifyDailyInventoryUpdateEnabled;
  });
  if (!scheduledChannels.length) return false;
  const now = new Date(nowMs);
  const today = localDateKey(now);
  const jobs = await postgres.readOperationJobs(500).catch(() => []) || [];
  const latestDump = latestSuccessfulProductDumpJob(jobs);
  const latestDumpAttempt = latestProductDumpJob(jobs);
  const latestDumpFinishedAt = latestDump?.finishedAt || latestDump?.updatedAt || "";
  const scheduleState = docs.channelInventorySchedules && typeof docs.channelInventorySchedules === "object" ? docs.channelInventorySchedules : {};
  let queued = false;
  for (const channel of scheduledChannels) {
    const channelSettings = channel.settings || {};
    const isLegacyShopify = String(channel.name || "").toLowerCase() === "shopify" && !channelSettings.inventoryScheduleEnabled && settings.shopifyDailyInventoryUpdateEnabled;
    const dueSlot = isLegacyShopify
      ? (minutesSinceMidnight(now) >= scheduledMinutes(settings.shopifyDailyInventoryUpdateTime || "06:00") ? String(settings.shopifyDailyInventoryUpdateTime || "06:00") : "")
      : dueChannelInventoryScheduleSlot(channelSettings, now);
    if (!dueSlot) continue;
    const scheduleId = `${channel.id || channel.name || "channel"}:${today}:${dueSlot}`;
    const previous = scheduleState[scheduleId] || {};
    if (previous.lastRunDate === today || previous.lastQueuedDate === today) continue;
    const requireDump = isLegacyShopify ? settings.shopifyDailyInventoryRequireSuccessfulDump : channelSettings.inventoryScheduleRequireSuccessfulDump === true || String(channelSettings.inventoryScheduleRequireSuccessfulDump).toLowerCase() === "true";
    if (requireDump && !latestDump) {
      scheduleState[scheduleId] = {
        ...previous,
        lastCheckedAt: new Date(nowMs).toISOString(),
        lastSkipReason: "No successful product dump import has been found yet."
      };
      continue;
    }
    const apply = isLegacyShopify
      ? settings.shopifyDailyInventoryUpdateMode === "apply"
      : String(channelSettings.inventoryScheduleMode || "dry-run").toLowerCase() === "apply";
    const latestAttemptStatus = String(latestDumpAttempt?.status || "").toLowerCase();
    const latestAttemptAt = new Date(latestDumpAttempt?.finishedAt || latestDumpAttempt?.updatedAt || latestDumpAttempt?.createdAt || 0).getTime();
    const latestSuccessAt = new Date(latestDumpFinishedAt || 0).getTime();
    const latestAttemptIsUnusable = latestDumpAttempt
      && latestAttemptAt >= latestSuccessAt
      && latestAttemptStatus !== "success";
    if (apply && latestAttemptIsUnusable) {
      const attemptLabel = latestDumpAttempt.jobNumber ? `Job ${latestDumpAttempt.jobNumber}` : "The latest product dump";
      scheduleState[scheduleId] = {
        ...previous,
        channelId: channel.id || "",
        channelName: channel.name || "",
        time: dueSlot,
        lastCheckedAt: new Date(nowMs).toISOString(),
        lastAttemptedAt: new Date(nowMs).toISOString(),
        lastAttemptedDate: today,
        lastDumpJobId: latestDumpAttempt.id || "",
        lastDumpFinishedAt: latestDumpAttempt.finishedAt || latestDumpAttempt.updatedAt || "",
        lastSkipReason: `${attemptLabel} is ${latestAttemptStatus || "not complete"}. Automatic inventory apply is blocked to prevent stale stock from reaching Shopify.`,
        lastError: ""
      };
      console.warn(`[${WORKER_ID}] blocked scheduled ${channel.name || "channel"} inventory apply: ${scheduleState[scheduleId].lastSkipReason}`);
      continue;
    }
    try {
      const warehouseMappings = Array.isArray(channelSettings.warehouseMappings) && channelSettings.warehouseMappings.length
        ? channelSettings.warehouseMappings
        : Array.isArray(channelSettings.shopifyWarehouseMappings) && channelSettings.shopifyWarehouseMappings.length
          ? channelSettings.shopifyWarehouseMappings
        : [{
            id: "shopify-datawarehouse-zsi",
            enabled: true,
            sourceWarehouseId: "datawarehouse",
            sourceWarehouseName: "DataWarehouse",
            destinationLocationId: "gid://shopify/Location/108946260272",
            destinationLocationName: "zSi Warehouse"
          }];
      const scheduledMapping = warehouseMappings.find((row) => row?.enabled !== false && String(row?.sourceWarehouseId || "").toLowerCase() === "datawarehouse")
        || warehouseMappings.find((row) => row?.enabled !== false)
        || null;
      const result = await dataplus.queueShopifyInventoryUpdateJob(stateDb, {
        apply,
        dryRun: !apply,
        mappingId: scheduledMapping?.id || "",
        warehouseId: scheduledMapping?.sourceWarehouseId || channelSettings.shopifyInventoryWarehouseId || "",
        locationId: scheduledMapping?.destinationLocationId || channelSettings.shopifyInventoryLocationId || "",
        inventoryMode: scheduledMapping?.inventoryMode || "pooled",
        allocationPercent: Number(scheduledMapping?.allocationPercent ?? 100),
        safetyQty: Number(scheduledMapping?.safetyQty ?? channelSettings.defaultSafetyQty ?? 0),
        defaultReplenishableQty: Number(channelSettings.defaultReplenishableQty ?? 1),
        maxSellableQty: Number(scheduledMapping?.maxSellableQty ?? channelSettings.defaultMaxSellableQty ?? 0),
        fixedQty: Number(scheduledMapping?.fixedQty ?? 0)
      }, {
        scheduled: true,
        scheduleKey: scheduleId,
        operation: apply ? `Scheduled ${channel.name || "channel"} inventory update` : `Scheduled ${channel.name || "channel"} inventory dry run`
      });
      scheduleState[scheduleId] = {
        ...previous,
        channelId: channel.id || "",
        channelName: channel.name || "",
        time: dueSlot,
        lastCheckedAt: new Date(nowMs).toISOString(),
        lastQueuedAt: result.duplicate ? (previous.lastQueuedAt || "") : new Date(nowMs).toISOString(),
        lastQueuedDate: result.duplicate ? (previous.lastQueuedDate || today) : today,
        lastRunDate: today,
        lastJobId: result.job?.id || "",
        lastMode: apply ? "apply" : "dry-run",
        lastDumpJobId: latestDump?.id || "",
        lastDumpFinishedAt: latestDumpFinishedAt,
        lastSkipReason: result.duplicate ? "An inventory job is already active for this schedule." : "",
        lastError: ""
      };
      queued = !result.duplicate || queued;
      console.log(`[${WORKER_ID}] ${result.duplicate ? "skipped duplicate" : "queued"} scheduled ${channel.name || "channel"} inventory ${apply ? "update" : "dry run"} for ${dueSlot} (${result.job?.id || "duplicate"})`);
    } catch (error) {
      scheduleState[scheduleId] = {
        ...previous,
        channelId: channel.id || "",
        channelName: channel.name || "",
        time: dueSlot,
        lastCheckedAt: new Date(nowMs).toISOString(),
        lastRunDate: today,
        lastAttemptedAt: new Date(nowMs).toISOString(),
        lastAttemptedDate: today,
        lastError: error.message || "Unable to queue scheduled inventory update."
      };
      console.error(`[${WORKER_ID}] scheduled ${channel.name || "channel"} inventory check failed:`, error.message || error);
    }
  }
  await postgres.writeStateDocuments({ channelInventorySchedules: scheduleState });
  return queued;
}

function vendorFeedLocalPath(feed = {}) {
  const safeId = String(feed.id || "vendor-feed").replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "vendor-feed";
  const extension = String(feed.fileFormat || "").toLowerCase() === "csv" ? ".csv" : ".bson.gz";
  return path.join(DATA_DIR, "imports", "vendor-feeds", `${safeId}${extension}`);
}

async function checkScheduledVendorFeedImports(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastVendorFeedScheduleCheckAt < 60000) return false;
  lastVendorFeedScheduleCheckAt = nowMs;
  // Scheduler checks must not hydrate unrelated operational history. In
  // production the complete state includes expanded label batches and audit
  // payloads that are hundreds of megabytes in V8.
  const docs = await postgres.readStateFields([
    "systemSettings",
    "vendorFeedSchedules",
    "vendors"
  ], { fallbackToLegacy: false }).catch(() => ({})) || {};
  const settings = dataplus.readSystemSettingsStore(docs.systemSettings || {});
  const feeds = [
    ...(Array.isArray(settings.dataSourceFeeds) ? settings.dataSourceFeeds : []).map((feed) => ({ ...feed, dataSourceFeed: true })),
    ...(Array.isArray(settings.vendorFeedSchedules) ? settings.vendorFeedSchedules : []).filter((feed) => String(feed.id || "") !== "product-datadump").map((feed) => ({ ...feed, dataSourceFeed: false }))
  ];
  const configuredFeeds = feeds.filter((feed) => feed.transport === "ftp" && ["bson-gzip", "csv"].includes(feed.fileFormat) && feed.ftpHost && feed.ftpUsername && feed.ftpPassword && feed.ftpRemotePath && (feed.fileFormat !== "csv" || feed.mappingProfile));
  if (!configuredFeeds.length) return false;
  const now = new Date(nowMs);
  const today = localDateKey(now);
  const scheduleState = docs.vendorFeedSchedules && typeof docs.vendorFeedSchedules === "object" ? docs.vendorFeedSchedules : {};
  const jobs = await postgres.readOperationJobs(500).catch(() => []) || [];
  let queued = false;
  for (const feed of configuredFeeds) {
    const feedVendor = (docs.vendors || []).find((vendor) => String(vendor.id || "") === String(feed.vendorId || ""));
    if (feedVendor?.retirement?.retiredAt) continue;
    if (!feed.dataSourceFeed) {
      const supplierLocation = (feedVendor?.supplierLocations || []).find((location) => String(location.id || "") === String(feed.supplierLocationId || ""));
      if (!supplierLocation || String(supplierLocation.status || "active").toLowerCase() !== "active") continue;
    }
    const scheduledJobs = feed.dataSourceFeed
      ? [
          {
            key: "refresh",
            enabled: feed.refreshEnabled === undefined ? Boolean(feed.enabled) : Boolean(feed.refreshEnabled),
            label: "refresh",
            syncMode: "split",
            schedule: { scheduleType: feed.refreshScheduleType || feed.scheduleType, scheduleTimes: feed.refreshScheduleTimes || feed.scheduleTimes, scheduleEveryHours: feed.refreshScheduleEveryHours || feed.scheduleEveryHours }
          },
          {
            key: "full",
            enabled: Boolean(feed.fullImportEnabled),
            label: "full catalog import",
            syncMode: "full",
            schedule: { scheduleType: feed.fullImportScheduleType, scheduleTimes: feed.fullImportScheduleTimes, scheduleEveryHours: feed.fullImportScheduleEveryHours }
          }
        ]
      : [{ key: "import", enabled: Boolean(feed.enabled), label: "import", syncMode: feed.syncMode || "split", schedule: feed }];
    for (const scheduledJob of scheduledJobs) {
      if (!scheduledJob.enabled) continue;
      const slot = dueScheduleSlot(scheduledJob.schedule, "schedule", now);
      if (!slot) continue;
      const stateKey = `${feed.id}:${scheduledJob.key}:${today}:${slot}`;
      const previous = scheduleState[stateKey] || {};
      if (previous.lastQueuedDate === today || previous.lastSkippedDate === today) continue;
      if (!scheduleSlotIsFresh(scheduledJob.schedule, "schedule", slot, now)) {
        scheduleState[stateKey] = {
          ...previous,
          lastCheckedAt: new Date(nowMs).toISOString(),
          lastSkippedDate: today,
          lastSkipReason: `The ${slot} maintenance window expired; waiting for the next scheduled window.`
        };
        continue;
      }
      const localPath = vendorFeedLocalPath(feed);
      if (feed.dataSourceFeed && feed.fileFormat === "bson-gzip") {
        const result = await dataplus.queueProductDumpPipeline(schedulerDb(docs), {
          path: localPath,
          downloadFtp: true,
          background: true,
          syncMode: scheduledJob.syncMode,
          postImportInventoryMode: feed.postImportInventoryMode || "dry-run",
          postImportPriceMode: feed.postImportPriceMode || "dry-run"
        }, {
          scheduled: true,
          creationOperation: `Scheduled ${feed.name} missing SKU creation`,
          refreshOperation: `Scheduled ${feed.name} ${scheduledJob.label} price & inventory refresh`
        });
        const stageJobs = result.jobs || [result.job];
        scheduleState[stateKey] = {
          ...previous,
          lastCheckedAt: new Date(nowMs).toISOString(),
          lastQueuedAt: result.duplicate ? (previous.lastQueuedAt || "") : new Date(nowMs).toISOString(),
          lastQueuedDate: today,
          lastJobId: result.refreshJob?.id || result.job?.id || "",
          skuCreationJobId: result.creationJob?.id || "",
          commercialRefreshJobId: result.refreshJob?.id || "",
          lastSkipReason: result.duplicate ? "The required datadump stages are already active." : ""
        };
        jobs.push(...stageJobs.filter((row) => row && !jobs.some((job) => job.id === row.id)));
        queued = !result.duplicate || queued;
        console.log(`[${WORKER_ID}] ${result.duplicate ? "reused active" : "queued"} scheduled ${feed.name} SKU creation and commercial refresh (${stageJobs.map((row) => row.jobNumber || row.id).join(", ")})`);
        continue;
      }
      const duplicate = jobs.find((job) => ["queued", "running"].includes(String(job.status || "").toLowerCase())
        && ["product-dump-import", "vendor-feed-import"].includes(String(job.workerTask || ""))
        && String(job.workerPayload?.feedId || "") === String(feed.id || ""));
      if (duplicate) {
        scheduleState[stateKey] = { ...previous, lastCheckedAt: new Date(nowMs).toISOString(), lastQueuedDate: today, lastJobId: duplicate.id, lastSkipReason: "An import for this feed is already active." };
        continue;
      }
      const job = {
      id: crypto.randomUUID(),
      section: "Source Catalog",
      category: "Vendor feed",
      operation: `Scheduled ${feed.name} ${scheduledJob.label}`,
      direction: "import",
      status: "queued",
      fileName: path.basename(feed.ftpRemotePath || localPath),
      originalFileName: path.basename(feed.ftpRemotePath || localPath),
      totalRows: 0,
      processedRows: 0,
      progressPercent: 0,
      phase: "queued",
      workerTask: feed.fileFormat === "csv" ? "vendor-feed-import" : "product-dump-import",
      workerPayload: {
        path: localPath,
        downloadFtp: true,
        ftpHost: feed.ftpHost,
        ftpPort: Number(feed.ftpPort || 21),
        ftpUsername: feed.ftpUsername,
        ftpPassword: feed.ftpPassword,
        ftpRemotePath: feed.ftpRemotePath,
        feedId: feed.id,
        vendorId: feed.vendorId || "",
        vendorName: feed.vendorName || "",
        supplierLocationId: feed.supplierLocationId || "",
        fileFormat: feed.fileFormat,
        importTarget: feed.importTarget || "source-catalog",
        mappingProfile: feed.mappingProfile || "source-catalog-standard",
        templateId: feed.mappingProfile || "",
        postImportInventoryMode: feed.postImportInventoryMode || "dry-run",
        postImportPriceMode: feed.postImportPriceMode || "dry-run",
        syncMode: scheduledJob.syncMode,
        postgresOnly: true,
        batchSize: 5000
      },
      message: `Scheduled ${scheduledJob.label} queued for ${feed.name}.`,
      createdAt: new Date(nowMs).toISOString(),
      updatedAt: new Date(nowMs).toISOString()
      };
      await postgres.upsertOperationJob(job);
      scheduleState[stateKey] = { ...previous, lastCheckedAt: new Date(nowMs).toISOString(), lastQueuedAt: new Date(nowMs).toISOString(), lastQueuedDate: today, lastJobId: job.id, lastSkipReason: "" };
      queued = true;
      console.log(`[${WORKER_ID}] queued scheduled ${scheduledJob.label} for ${feed.name} (${job.id})`);
    }
  }
  await postgres.writeStateDocuments({ vendorFeedSchedules: scheduleState });
  return queued;
}

async function checkScheduledShopifySkuPairAudit(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastSkuMapScheduleCheckAt < 60000) return false;
  lastSkuMapScheduleCheckAt = nowMs;
  const docs = await readSchedulerState(["channelSkuMapSchedules"]);
  const stateDb = schedulerDb(docs);
  const channels = Array.isArray(stateDb.connections) ? stateDb.connections : [];
  const scheduledChannels = channels.filter((channel) => (
    String(channel.name || "").toLowerCase() === "shopify"
    && channel.settings?.channelEnabled !== false
    && (channel.settings?.shopifySkuMapScheduleEnabled === true || String(channel.settings?.shopifySkuMapScheduleEnabled).toLowerCase() === "true")
  ));
  if (!scheduledChannels.length) return false;
  const now = new Date(nowMs);
  const today = localDateKey(now);
  const scheduleState = docs.channelSkuMapSchedules && typeof docs.channelSkuMapSchedules === "object" ? docs.channelSkuMapSchedules : {};
  let queued = false;
  for (const channel of scheduledChannels) {
    const settings = channel.settings || {};
    const dueSlot = scheduleTimeValues(settings.shopifySkuMapScheduleTime || "02:00")
      .filter((time) => minutesSinceMidnight(now) >= scheduledMinutes(time))
      .pop() || "";
    if (!dueSlot) continue;
    const scheduleId = `${channel.id || channel.name || "shopify"}:${today}:${dueSlot}`;
    const previous = scheduleState[scheduleId] || {};
    if (previous.lastRunDate === today || previous.lastQueuedDate === today) continue;
    try {
      const result = await dataplus.queueShopifySkuMapSyncJob(stateDb, {}, {
        scheduled: true,
        scheduleKey: scheduleId,
        operation: "Scheduled Shopify SKU pair audit"
      });
      scheduleState[scheduleId] = {
        ...previous,
        channelId: channel.id || "",
        channelName: channel.name || "Shopify",
        time: dueSlot,
        lastCheckedAt: new Date(nowMs).toISOString(),
        lastQueuedAt: result.duplicate ? (previous.lastQueuedAt || "") : new Date(nowMs).toISOString(),
        lastQueuedDate: result.duplicate ? (previous.lastQueuedDate || today) : today,
        lastRunDate: today,
        lastJobId: result.job?.id || "",
        lastSkipReason: result.duplicate ? "A Shopify SKU pair audit is already active." : "",
        lastError: ""
      };
      queued = !result.duplicate || queued;
      console.log(`[${WORKER_ID}] ${result.duplicate ? "skipped duplicate" : "queued"} scheduled Shopify SKU pair audit for ${dueSlot} (${result.job?.id || "duplicate"})`);
    } catch (error) {
      scheduleState[scheduleId] = {
        ...previous,
        channelId: channel.id || "",
        channelName: channel.name || "Shopify",
        time: dueSlot,
        lastCheckedAt: new Date(nowMs).toISOString(),
        lastRunDate: today,
        lastAttemptedAt: new Date(nowMs).toISOString(),
        lastError: error.message || "Unable to queue scheduled Shopify SKU pair audit."
      };
      console.error(`[${WORKER_ID}] scheduled Shopify SKU pair audit failed:`, error.message || error);
    }
  }
  await postgres.writeStateDocuments({ channelSkuMapSchedules: scheduleState });
  return queued;
}

async function checkScheduledShopifyOrderImport(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastOrderImportScheduleCheckAt < 60000) return false;
  lastOrderImportScheduleCheckAt = nowMs;
  const docs = await readSchedulerState(["channelOrderImportSchedules"]);
  const stateDb = schedulerDb(docs);
  const channel = (stateDb.connections || []).find((entry) => String(entry.name || "").toLowerCase() === "shopify");
  const settings = channel?.settings || {};
  if (!channel || settings.channelEnabled === false || !settings.shopifyOrderImportEnabled || !settings.shopifyOrderImportScheduleEnabled) return false;
  const now = new Date(nowMs);
  const dueSlot = dueScheduleSlot(settings, "shopifyOrderImportSchedule", now);
  if (!dueSlot) return false;
  const today = localDateKey(now);
  const scheduleId = `${channel.id || "shopify"}:${today}:${dueSlot}`;
  const scheduleState = docs.channelOrderImportSchedules && typeof docs.channelOrderImportSchedules === "object" ? docs.channelOrderImportSchedules : {};
  const previous = scheduleState[scheduleId] || {};
  if (previous.lastRunDate === today || previous.lastAttemptedDate === today) return false;
  try {
    const result = await dataplus.queueShopifyOrderImportJob(stateDb, {
      limit: settings.shopifyOrderImportLimit,
      sources: settings.shopifyOrderImportSources || "Online Store, Shop",
      includeCanceled: Boolean(settings.shopifyOrderImportIncludeCanceled)
    }, { scheduled: true, scheduleKey: scheduleId, operation: "Scheduled Shopify order reconciliation" });
    scheduleState[scheduleId] = { ...previous, channelId: channel.id || "", channelName: channel.name || "Shopify", time: dueSlot, lastRunDate: today, lastAttemptedDate: today, lastRunAt: new Date(nowMs).toISOString(), lastJobId: result.job?.id || "", lastError: result.duplicate ? "A Shopify order import is already active." : "" };
    console.log(`[${WORKER_ID}] ${result.duplicate ? "skipped duplicate" : "queued"} scheduled Shopify order reconciliation for ${dueSlot} (${result.job?.id || "duplicate"})`);
    await postgres.writeStateDocuments({ channelOrderImportSchedules: scheduleState });
    return true;
  } catch (error) {
    scheduleState[scheduleId] = { ...previous, channelId: channel.id || "", channelName: channel.name || "Shopify", time: dueSlot, lastAttemptedDate: today, lastAttemptedAt: new Date(nowMs).toISOString(), lastError: error.message || "Unable to reconcile Shopify orders." };
    dataplus.appendChannelApiLog({ channel: "Shopify", transport: "Scheduler", method: "IMPORT", path: "shopify-orders", operation: "Scheduled Shopify order reconciliation", statusCode: 502, ok: false, message: error.message || "Unable to reconcile Shopify orders." });
    await postgres.writeStateDocuments({ channelOrderImportSchedules: scheduleState });
    console.error(`[${WORKER_ID}] scheduled Shopify order reconciliation failed:`, error.message || error);
    return false;
  }
}

async function checkScheduledEbayOrderImport(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastEbayOrderImportScheduleCheckAt < 60000) return false;
  lastEbayOrderImportScheduleCheckAt = nowMs;
  const docs = await readSchedulerState(["channelEbayOrderImportSchedules"]);
  const stateDb = schedulerDb(docs);
  const channel = (stateDb.connections || []).find((entry) => String(entry.name || "").toLowerCase() === "ebay");
  const settings = channel?.settings || {};
  if (!channel || settings.channelEnabled === false || !settings.ebayOrderImportEnabled || !settings.ebayOrderImportScheduleEnabled) return false;
  const now = new Date(nowMs);
  const dueSlot = dueScheduleSlot(settings, "ebayOrderImportSchedule", now);
  if (!dueSlot) return false;
  const today = localDateKey(now);
  const scheduleId = `${channel.id || "ebay"}:${today}:${dueSlot}`;
  const scheduleState = docs.channelEbayOrderImportSchedules && typeof docs.channelEbayOrderImportSchedules === "object" ? docs.channelEbayOrderImportSchedules : {};
  const previous = scheduleState[scheduleId] || {};
  if (previous.lastRunDate === today || previous.lastAttemptedDate === today) return false;
  try {
    const statusCandidates = await postgres.listOpenMarketplaceOrderStatusCandidates('eBay', {
      limit: Math.min(100, Math.max(10, Number(settings.ebayOrderImportLimit || 50) || 50))
    });
    const result = await dataplus.queueEbayOrderImportJob(stateDb, {
      lookbackDays: settings.ebayOrderImportLookbackDays,
      limit: settings.ebayOrderImportLimit,
      includeCanceled: Boolean(settings.ebayOrderImportIncludeCanceled),
      statusCandidateOrderIds: statusCandidates.map((order) => order.marketplaceOrderNumber || order.marketplaceOrderId).filter(Boolean)
    }, { scheduled: true, scheduleKey: scheduleId, operation: "Scheduled eBay order import" });
    scheduleState[scheduleId] = { ...previous, channelId: channel.id || "", channelName: channel.name || "eBay", time: dueSlot, lastRunDate: today, lastAttemptedDate: today, lastRunAt: new Date(nowMs).toISOString(), lastJobId: result.job?.id || "", openStatusCandidateCount: statusCandidates.length, lastError: result.duplicate ? "An eBay order import is already active." : "" };
    console.log(`[${WORKER_ID}] ${result.duplicate ? "skipped duplicate" : "queued"} scheduled eBay order import for ${dueSlot} (${result.job?.id || "duplicate"})`);
    await postgres.writeStateDocuments({ channelEbayOrderImportSchedules: scheduleState });
    return true;
  } catch (error) {
    scheduleState[scheduleId] = { ...previous, channelId: channel.id || "", channelName: channel.name || "eBay", time: dueSlot, lastAttemptedDate: today, lastAttemptedAt: new Date(nowMs).toISOString(), lastError: error.message || "Unable to import eBay orders." };
    dataplus.appendChannelApiLog({ channel: "eBay", transport: "Scheduler", method: "IMPORT", path: "ebay-orders", operation: "Scheduled eBay order import", statusCode: 502, ok: false, message: error.message || "Unable to import eBay orders." });
    await postgres.writeStateDocuments({ channelEbayOrderImportSchedules: scheduleState });
    console.error(`[${WORKER_ID}] scheduled eBay order import failed:`, error.message || error);
    return false;
  }
}

async function checkScheduledEbayReturnImport(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastEbayReturnImportScheduleCheckAt < 60000) return false;
  lastEbayReturnImportScheduleCheckAt = nowMs;
  const docs = await readSchedulerState(["channelEbayReturnImportSchedules"]);
  const stateDb = schedulerDb(docs);
  const channel = (stateDb.connections || []).find((entry) => String(entry.name || "").toLowerCase() === "ebay");
  const settings = channel?.settings || {};
  if (!channel || settings.channelEnabled === false || !settings.ebayReturnSyncEnabled || settings.ebayReturnSyncScheduleEnabled === false) return false;
  const now = new Date(nowMs);
  const dueSlot = dueScheduleSlot(settings, "ebayReturnSyncSchedule", now);
  if (!dueSlot) return false;
  const today = localDateKey(now);
  const scheduleId = `${channel.id || "ebay"}:returns:${today}:${dueSlot}`;
  const scheduleState = docs.channelEbayReturnImportSchedules && typeof docs.channelEbayReturnImportSchedules === "object" ? docs.channelEbayReturnImportSchedules : {};
  const previous = scheduleState[scheduleId] || {};
  if (previous.lastRunDate === today) return false;
  try {
    const result = await dataplus.queueEbayReturnImportJob(stateDb, {
      lookbackDays: settings.ebayReturnSyncLookbackDays || 90,
      limit: settings.ebayReturnSyncLimit || 1000
    }, { scheduled: true, scheduleKey: scheduleId, operation: "Scheduled eBay return reconciliation" });
    if (result.duplicate) return false;
    scheduleState[scheduleId] = {
      ...previous,
      channelId: channel.id || "",
      channelName: channel.name || "eBay",
      time: dueSlot,
      lastRunDate: today,
      lastRunAt: now.toISOString(),
      lastJobId: result.job?.id || "",
      lastError: ""
    };
    await postgres.writeStateDocuments({ channelEbayReturnImportSchedules: scheduleState });
    console.log(`[${WORKER_ID}] queued scheduled eBay return reconciliation for ${dueSlot} (${result.job?.id || "unknown"})`);
    return true;
  } catch (error) {
    scheduleState[scheduleId] = {
      ...previous,
      channelId: channel.id || "",
      channelName: channel.name || "eBay",
      time: dueSlot,
      lastAttemptedAt: now.toISOString(),
      lastError: error.message || "Unable to reconcile eBay returns."
    };
    await postgres.writeStateDocuments({ channelEbayReturnImportSchedules: scheduleState });
    dataplus.appendChannelApiLog({ channel: "eBay", transport: "Scheduler", method: "IMPORT", path: "ebay-returns", operation: "Scheduled eBay return reconciliation", statusCode: 502, ok: false, message: error.message || "Unable to reconcile eBay returns." });
    console.error(`[${WORKER_ID}] scheduled eBay return reconciliation failed:`, error.message || error);
    return false;
  }
}

async function checkScheduledEbayCatalogSync(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastEbayCatalogSyncScheduleCheckAt < 60000) return false;
  lastEbayCatalogSyncScheduleCheckAt = nowMs;
  const docs = await readSchedulerState(["channelEbayCatalogSyncSchedules"]);
  const stateDb = schedulerDb(docs);
  const channel = (stateDb.connections || []).find((entry) => String(entry.name || "").toLowerCase() === "ebay");
  const settings = channel?.settings || {};
  if (!channel || settings.channelEnabled === false || settings.ebayCatalogSyncEnabled === false || !settings.ebayCatalogSyncScheduleEnabled) return false;
  const now = new Date(nowMs);
  const dueSlot = dueScheduleSlot(settings, "ebayCatalogSyncSchedule", now);
  if (!dueSlot) return false;
  const today = localDateKey(now);
  const scheduleId = `${channel.id || "ebay"}:${today}:${dueSlot}`;
  const scheduleState = docs.channelEbayCatalogSyncSchedules && typeof docs.channelEbayCatalogSyncSchedules === "object" ? docs.channelEbayCatalogSyncSchedules : {};
  const previous = scheduleState[scheduleId] || {};
  if (previous.lastRunDate === today || previous.lastAttemptedDate === today) return false;
  try {
    const result = await dataplus.queueEbayCatalogSyncJob(stateDb, {
      scheduled: true,
      scheduleKey: scheduleId,
      operation: "Scheduled eBay offers and live-status sync"
    });
    scheduleState[scheduleId] = {
      ...previous,
      channelId: channel.id || "",
      channelName: channel.name || "eBay",
      time: dueSlot,
      lastRunDate: today,
      lastAttemptedDate: today,
      lastRunAt: new Date(nowMs).toISOString(),
      lastJobId: result.job?.id || "",
      lastError: result.duplicate ? "An eBay offers and live-status sync is already active." : ""
    };
    console.log(`[${WORKER_ID}] ${result.duplicate ? "skipped duplicate" : "queued"} scheduled eBay offers and live-status sync for ${dueSlot} (${result.job?.id || "duplicate"})`);
    await postgres.writeStateDocuments({ channelEbayCatalogSyncSchedules: scheduleState });
    return !result.duplicate;
  } catch (error) {
    scheduleState[scheduleId] = {
      ...previous,
      channelId: channel.id || "",
      channelName: channel.name || "eBay",
      time: dueSlot,
      lastAttemptedDate: today,
      lastAttemptedAt: new Date(nowMs).toISOString(),
      lastError: error.message || "Unable to verify eBay active listings."
    };
    dataplus.appendChannelApiLog({ channel: "eBay", transport: "Scheduler", method: "SYNC", path: "ebay-catalog", operation: "Scheduled eBay offers and live-status sync", statusCode: 502, ok: false, message: error.message || "Unable to sync eBay offers and verify live status." });
    await postgres.writeStateDocuments({ channelEbayCatalogSyncSchedules: scheduleState });
    console.error(`[${WORKER_ID}] scheduled eBay offers and live-status sync failed:`, error.message || error);
    return false;
  }
}

async function checkScheduledTemuOrderImport(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastTemuOrderImportScheduleCheckAt < 60000) return false;
  lastTemuOrderImportScheduleCheckAt = nowMs;
  const docs = await readSchedulerState(["channelTemuOrderImportSchedules"]);
  const stateDb = schedulerDb(docs);
  const channel = (stateDb.connections || []).find(entry => String(entry.name || "").toLowerCase() === "temu");
  const settings = channel?.settings || {};
  if (!channel || settings.channelEnabled === false || settings.orderDownloadEnabled === false || !settings.temuOrderImportEnabled) return false;
  const now = new Date(nowMs), today = localDateKey(now);
  const scheduleState = docs.channelTemuOrderImportSchedules || {};
  const accounts = (dataplus.publicTemuAccounts(stateDb).accounts || []).filter(account => account.configured);
  for (const account of accounts) {
    for (const [mode, prefix] of [['intake', 'temuOrderImport'], ['status', 'temuOrderStatus'], ['enrichment', 'temuOrderEnrichment']]) {
      if (!settings[prefix + 'ScheduleEnabled']) continue;
      const dueSlot = dueScheduleSlot(settings, prefix + 'Schedule', now);
      if (!dueSlot) continue;
      const scheduleId = `${channel.id || "temu"}:${account.id}:${mode}:${today}:${dueSlot}`;
      const previous = scheduleState[scheduleId] || {};
      if (previous.lastRunDate === today || previous.lastAttemptedDate === today) continue;
      try {
        const limit = settings[prefix + 'Limit'] || 250;
        const accountOrders = mode === 'status'
          ? (await postgres.listOpenMarketplaceOrderStatusCandidates('Temu', { limit: 50000 }) || []).filter(order => String(order.channelAccountId || '') === String(account.id) || (!order.channelAccountId && account.active))
          : [];
        const queueDb = mode === 'status' ? { ...stateDb, orders: accountOrders } : stateDb;
        const offsetKey = `openStatusSweepOffset:${account.id}`;
        const sweep = mode === 'status'
          ? require('../lib/temu-order-phases').selectOpenStatusSweep(queueDb.orders || [], {
            limit,
            offset: scheduleState[offsetKey] || 0
          })
          : null;
        const result = await dataplus.queueTemuOrderImportJob(queueDb, {
          accountId: account.id,
          mode, lookbackDays: settings[prefix + 'LookbackDays'] || 7,
          limit,
          startDate: settings.temuOrderImportStartDate || "", includeCanceled: mode !== 'intake',
          ...(sweep?.parentOrderSnList.length ? { parentOrderSnList: sweep.parentOrderSnList } : {})
        }, { accountId: account.id, scheduled: true, scheduleKey: scheduleId });
        if (result.duplicate) continue;
        if (sweep) scheduleState[offsetKey] = sweep.nextOffset;
        scheduleState[scheduleId] = {
          channelId: channel.id, accountId: account.id, accountName: account.label, mode, time: dueSlot, lastRunDate: today, lastRunAt: now.toISOString(), lastJobId: result.job?.id,
          ...(sweep ? { openOrderCandidateCount: sweep.candidateCount, targetedOrderCount: sweep.parentOrderSnList.length } : {})
        };
        await postgres.writeStateDocuments({ channelTemuOrderImportSchedules: scheduleState });
        return true;
      } catch (error) {
        scheduleState[scheduleId] = { accountId: account.id, mode, lastAttemptedDate: today, lastError: error.message };
        await postgres.writeStateDocuments({ channelTemuOrderImportSchedules: scheduleState });
        dataplus.appendChannelApiLog({ channel: "Temu", transport: "Scheduler", method: "IMPORT", path: "temu-orders", operation: `Scheduled Temu ${mode} for ${account.label || account.id}`, statusCode: 502, ok: false, message: error.message });
      }
    }
  }
  return false;
}

async function checkScheduledTemuReturnImport(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastTemuReturnImportScheduleCheckAt < 60000) return false;
  lastTemuReturnImportScheduleCheckAt = nowMs;
  const docs = await readSchedulerState(["channelTemuReturnImportSchedules"]);
  const stateDb = schedulerDb(docs);
  const channel = (stateDb.connections || []).find((entry) => String(entry.name || "").toLowerCase() === "temu");
  const settings = channel?.settings || {};
  if (!channel || settings.channelEnabled === false || !settings.temuReturnSyncEnabled || settings.temuReturnSyncScheduleEnabled === false) return false;
  const now = new Date(nowMs);
  const dueSlot = dueScheduleSlot(settings, "temuReturnSyncSchedule", now);
  if (!dueSlot) return false;
  const today = localDateKey(now);
  const scheduleState = docs.channelTemuReturnImportSchedules && typeof docs.channelTemuReturnImportSchedules === "object" ? docs.channelTemuReturnImportSchedules : {};
  const lookbackDays = Math.max(1, Math.min(365, Number(settings.temuReturnSyncLookbackDays || 30) || 30));
  const since = new Date(nowMs - lookbackDays * 86400000).toISOString().slice(0, 10);
  const accounts = (dataplus.publicTemuAccounts(stateDb).accounts || []).filter(account => account.configured);
  for (const account of accounts) {
    const scheduleId = `${channel.id || "temu"}:${account.id}:returns:${today}:${dueSlot}`;
    const previous = scheduleState[scheduleId] || {};
    if (previous.lastRunDate === today) continue;
    try {
      const result = await dataplus.queueTemuReturnImportJob(stateDb, { accountId: account.id, since, until: nowMs }, {
        accountId: account.id,
        scheduled: true,
        scheduleKey: scheduleId,
        operation: "Scheduled Temu return reconciliation"
      });
      if (result.duplicate) continue;
      scheduleState[scheduleId] = {
        ...previous,
        channelId: channel.id || "",
        channelName: channel.name || "Temu",
        accountId: account.id,
        accountName: account.label,
        time: dueSlot,
        lookbackDays,
        lastRunDate: today,
        lastRunAt: now.toISOString(),
        lastJobId: result.job?.id || "",
        lastError: ""
      };
      await postgres.writeStateDocuments({ channelTemuReturnImportSchedules: scheduleState });
      console.log(`[${WORKER_ID}] queued scheduled Temu return reconciliation for ${account.label || account.id} at ${dueSlot} (${result.job?.id || "unknown"})`);
      return true;
    } catch (error) {
      scheduleState[scheduleId] = {
        ...previous,
        channelId: channel.id || "",
        channelName: channel.name || "Temu",
        accountId: account.id,
        accountName: account.label,
        time: dueSlot,
        lastAttemptedAt: now.toISOString(),
        lastError: error.message || "Unable to reconcile Temu returns."
      };
      await postgres.writeStateDocuments({ channelTemuReturnImportSchedules: scheduleState });
      dataplus.appendChannelApiLog({ channel: "Temu", transport: "Scheduler", method: "IMPORT", path: "temu-returns", operation: `Scheduled Temu return reconciliation for ${account.label || account.id}`, statusCode: 502, ok: false, message: error.message || "Unable to reconcile Temu returns." });
      console.error(`[${WORKER_ID}] scheduled Temu return reconciliation failed:`, error.message || error);
    }
  }
  return false;
}

async function checkScheduledEbayPriceInventorySync(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastEbayPriceInventoryScheduleCheckAt < 60000) return false;
  lastEbayPriceInventoryScheduleCheckAt = nowMs;
  const docs = await readSchedulerState(["channelEbayPriceInventorySchedules"]);
  const stateDb = schedulerDb(docs);
  const channel = (stateDb.connections || []).find((entry) => String(entry.name || "").toLowerCase() === "ebay");
  const settings = channel?.settings || {};
  if (!channel || settings.channelEnabled === false || !settings.ebayPriceInventorySyncScheduleEnabled) return false;
  if (settings.ebayInventoryUpdateEnabled === false && settings.ebayPriceUpdateEnabled === false) return false;
  const now = new Date(nowMs);
  const dueSlot = dueScheduleSlot(settings, "ebayPriceInventorySyncSchedule", now);
  if (!dueSlot) return false;
  const today = localDateKey(now);
  const scheduleId = `${channel.id || "ebay"}:${today}:${dueSlot}`;
  const scheduleState = docs.channelEbayPriceInventorySchedules && typeof docs.channelEbayPriceInventorySchedules === "object" ? docs.channelEbayPriceInventorySchedules : {};
  const previous = scheduleState[scheduleId] || {};
  if (previous.lastRunDate === today || previous.lastAttemptedDate === today) return false;
  try {
    const result = await dataplus.queueEbayPriceInventorySyncJob(stateDb, {
      limit: settings.ebayPriceInventorySyncLimit,
      updateInventory: settings.ebayInventoryUpdateEnabled !== false,
      updatePrice: settings.ebayPriceUpdateEnabled !== false
    }, { scheduled: true, scheduleKey: scheduleId, operation: "Scheduled eBay price and inventory sync" });
    scheduleState[scheduleId] = { ...previous, channelId: channel.id || "", channelName: channel.name || "eBay", time: dueSlot, lastRunDate: today, lastAttemptedDate: today, lastRunAt: new Date(nowMs).toISOString(), lastJobId: result.job?.id || "", lastError: result.duplicate ? "An eBay price and inventory sync is already active." : "" };
    console.log(`[${WORKER_ID}] ${result.duplicate ? "skipped duplicate" : "queued"} scheduled eBay price and inventory sync for ${dueSlot} (${result.job?.id || "duplicate"})`);
    await postgres.writeStateDocuments({ channelEbayPriceInventorySchedules: scheduleState });
    return true;
  } catch (error) {
    scheduleState[scheduleId] = { ...previous, channelId: channel.id || "", channelName: channel.name || "eBay", time: dueSlot, lastAttemptedDate: today, lastAttemptedAt: new Date(nowMs).toISOString(), lastError: error.message || "Unable to sync eBay price and inventory." };
    dataplus.appendChannelApiLog({ channel: "eBay", transport: "Scheduler", method: "SYNC", path: "ebay-price-inventory", operation: "Scheduled eBay price and inventory sync", statusCode: 502, ok: false, message: error.message || "Unable to sync eBay price and inventory." });
    await postgres.writeStateDocuments({ channelEbayPriceInventorySchedules: scheduleState });
    console.error(`[${WORKER_ID}] scheduled eBay price and inventory sync failed:`, error.message || error);
    return false;
  }
}

async function checkScheduledChannelSettlements(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastSettlementScheduleCheckAt < 60000) return false;
  lastSettlementScheduleCheckAt = nowMs;
  const docs = await readSchedulerState(['channelSettlementSchedules']);
  const db = schedulerDb(docs), now = new Date(nowMs), today = localDateKey(now);
  const state = docs.channelSettlementSchedules && typeof docs.channelSettlementSchedules === 'object' ? docs.channelSettlementSchedules : {};
  const schedules = [
    { key: 'ebay', name: 'eBay', setting: 'ebaySettlementImportEnabled', time: '07:00', cadence: 'Daily payout discovery', queue: () => dataplus.queueEbaySettlementSyncJob(db, { scheduled: true, scheduleKey: `ebay:${today}:07:00`, lookbackDays: 45 }) },
    { key: 'shopify', name: 'Shopify', setting: 'shopifySettlementImportEnabled', time: '07:30', cadence: 'Daily Shopify Payments payout discovery', queue: () => dataplus.queueShopifySettlementSyncJob(db, { scheduled: true, scheduleKey: `shopify:${today}:07:30`, lookbackDays: 45 }) }
  ];
  let queued = false;
  for (const schedule of schedules) {
    const channel = (db.connections || []).find(row => String(row.name || '').toLowerCase() === schedule.name.toLowerCase());
    if (!channel || channel.settings?.channelEnabled === false || channel.settings?.[schedule.setting] === false) continue;
    if (!force && minutesSinceMidnight(now) < scheduledMinutes(schedule.time)) continue;
    if (!force && state[schedule.key]?.lastQueuedDate === today) continue;
    try {
      const result = await schedule.queue();
      state[schedule.key] = { ...(state[schedule.key] || {}), enabled: true, cadence: schedule.cadence, scheduleTime: schedule.time, timezone: 'America/New_York', lastCheckedAt: new Date(nowMs).toISOString(), lastQueuedAt: new Date(nowMs).toISOString(), lastQueuedDate: today, lastJobId: result.job?.id || '', lastStatus: result.duplicate ? 'active' : 'queued', lastMessage: result.duplicate ? `A ${schedule.name} payout job is already active.` : `${schedule.name} payout discovery queued.`, lastError: '' };
      queued = queued || !result.duplicate;
    } catch (error) {
      state[schedule.key] = { ...(state[schedule.key] || {}), lastCheckedAt: new Date(nowMs).toISOString(), lastQueuedDate: today, lastStatus: 'failed', lastMessage: error.message, lastError: error.message };
      console.error(`[${WORKER_ID}] scheduled ${schedule.name} payout discovery failed:`, error.message || error);
    }
  }
  await postgres.writeStateDocuments({ channelSettlementSchedules: state });
  return queued;
}

async function checkScheduledSupplierReminders(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastSupplierReminderScheduleCheckAt < 60000) return false;
  lastSupplierReminderScheduleCheckAt = nowMs;
  const docs = await postgres.readStateFields([
    "systemSettings",
    "supplierReminderSchedules"
  ], { fallbackToLegacy: false }).catch(() => ({})) || {};
  const settings = dataplus.readSystemSettingsStore(docs.systemSettings || {});
  if (!settings.smtpReminderScheduleEnabled) return false;
  const now = new Date(nowMs);
  const dueTime = scheduledMinutes(settings.smtpReminderScheduleTime || "08:00");
  if (minutesSinceMidnight(now) < dueTime) return false;
  const today = localDateKey(now);
  const scheduleState = docs.supplierReminderSchedules && typeof docs.supplierReminderSchedules === "object" ? docs.supplierReminderSchedules : {};
  if (scheduleState[today]?.lastRunDate === today) return false;
  try {
    const response = await fetch("http://dataplus:4173/api/purchase-orders/reminders/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dryRun: false, user: "System" }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Unable to run supplier reminder schedule.");
    scheduleState[today] = { lastRunDate: today, lastRunAt: new Date(nowMs).toISOString(), sent: Number(result.sent || 0), skipped: Array.isArray(result.skipped) ? result.skipped.length : 0, failed: Array.isArray(result.failed) ? result.failed.length : 0 };
    await postgres.writeStateDocuments({ supplierReminderSchedules: scheduleState });
    console.log(`[${WORKER_ID}] ran scheduled supplier reminders: ${scheduleState[today].sent} sent`);
    return true;
  } catch (error) {
    scheduleState[today] = { lastAttemptedDate: today, lastAttemptedAt: new Date(nowMs).toISOString(), lastError: error.message || "Unable to run supplier reminder schedule." };
    await postgres.writeStateDocuments({ supplierReminderSchedules: scheduleState });
    console.error(`[${WORKER_ID}] scheduled supplier reminders failed:`, error.message || error);
    return false;
  }
}

async function runBackupJob(job) {
  const payload = job.workerPayload || {};
  let current = await persistJob(job, {
    status: "running",
    phase: "starting",
    message: "Worker is creating Postgres backup...",
    startedAt: job.startedAt || new Date().toISOString()
  });
  let lastPersist = 0;
  const progress = async (patch = {}) => {
    current = normalizeJobPatch(current, {
      ...patch,
      status: "running",
      progressPercent: patch.totalRows ? Math.min(99, Math.round((Number(patch.processedRows || 0) / Number(patch.totalRows || 1)) * 100)) : current.progressPercent,
      message: patch.message || current.message
    });
    if (Date.now() - lastPersist > 1000) {
      lastPersist = Date.now();
      await postgres.upsertOperationJob(current);
    }
  };
  const backup = await postgres.createPostgresBackup({
    outputDir: path.join(DATA_DIR, "backups"),
    includeSourceCatalog: payload.includeSourceCatalog === true,
    onProgress: (patch) => {
      progress(patch).catch((error) => console.error("Unable to persist backup progress:", error.message || error));
    }
  });
  current = await persistJob(current, {
    status: "success",
    phase: "complete",
    message: `Postgres backup complete: ${Number(backup.rows || 0).toLocaleString()} rows across ${Number(backup.tables?.length || 0).toLocaleString()} tables.`,
    details: `Backup folder: ${backup.backupDir}${backup.skippedTables?.length ? `. Skipped large tables by setting: ${backup.skippedTables.join(", ")}.` : ""}`,
    totalRows: backup.totalRows || backup.rows || 0,
    processedRows: backup.rows || backup.totalRows || 0,
    changed: backup.tables?.length || 0,
    progressPercent: 100,
    estimatedSecondsRemaining: 0,
    originalFilePath: backup.manifestPath,
    originalFileName: "manifest.json",
    fileName: "manifest.json",
    finishedAt: new Date().toISOString()
  });
  await postgres.upsertOperationArtifact(current, "original");
  return current;
}

async function runDataQualityScanJob(job) {
  let current = await persistJob(job, {
    status: "running",
    phase: "starting",
    message: "Worker is scanning product data quality...",
    startedAt: job.startedAt || new Date().toISOString()
  });
  const totalRows = await postgres.countProducts();
  const statusMap = await postgres.readShopifyStatusMap().catch(() => ({})) || {};
  const stateDocs = await postgres.readStateFields([
    "connections",
    "categorySettings",
    "vendorCategoryMappings"
  ], { fallbackToLegacy: false }).catch(() => ({})) || {};
  const context = buildWorkerQualityContext(stateDocs);
  const quality = workerDataQualityEngine();
  const rows = [];
  const pageSize = Math.max(100, Math.min(5000, Number(job.workerPayload?.pageSize || 1000)));
  let lastPersist = 0;
  for (let page = 1; rows.length < totalRows || page === 1; page += 1) {
    const result = await postgres.listProducts({ page, limit: pageSize });
    const items = result?.inventory || result?.items || [];
    if (!items.length) break;
    for (const item of items) rows.push(quality.dataQualityRow(stateDocs, item, statusMap, context));
    current = normalizeJobPatch(current, {
      status: "running",
      phase: "scanning_products",
      totalRows,
      processedRows: rows.length,
      progressPercent: Math.min(99, Math.round((rows.length / Math.max(1, totalRows)) * 100)),
      message: `Scanned ${Number(rows.length).toLocaleString()} of ${Number(totalRows).toLocaleString()} products.`
    });
    if (Date.now() - lastPersist > 1000 || rows.length >= totalRows) {
      lastPersist = Date.now();
      await postgres.upsertOperationJob(current);
    }
    if (items.length < pageSize) break;
  }
  current = await persistJob(current, {
    status: "running",
    phase: "saving_snapshot",
    totalRows,
    processedRows: rows.length,
    progressPercent: 99,
    message: "Saving data quality snapshot..."
  });
  const summary = quality.summarizeQualityRows(rows, "postgres-worker");
  await postgres.replaceProductQualityRows(rows);
  await postgres.writeStateDocuments({ dataQualitySummary: summary });
  current = await persistJob(current, {
    status: "success",
    phase: "complete",
    message: `Data quality scan finished for ${Number(summary.total || 0).toLocaleString()} products.`,
    details: `${Number(summary.needsWork || 0).toLocaleString()} products need work. Worker scan used ${summary.storage}.`,
    totalRows: summary.total,
    processedRows: summary.total,
    changed: summary.needsWork,
    progressPercent: 100,
    estimatedSecondsRemaining: 0,
    finishedAt: new Date().toISOString()
  });
  return current;
}

async function runSourceSearchIndexJob(job) {
  let current = await persistJob(job, {
    status: "running",
    phase: "starting",
    message: "Worker is building source catalog keyword search index...",
    startedAt: job.startedAt || new Date().toISOString()
  });
  const status = await postgres.buildSourceCatalogSearchIndex({
    isCanceled: () => false,
    onProgress: (patch = {}) => {
      current = normalizeJobPatch(current, {
        ...patch,
        status: "running",
        message: patch.message || current.message
      });
      postgres.upsertOperationJob(current).catch((error) => console.error("Unable to persist index progress:", error.message || error));
    }
  });
  return persistJob(current, {
    status: status.ready ? "success" : "done_with_warnings",
    phase: "complete",
    message: status.ready ? "Source catalog keyword search index is ready." : "Source catalog search index finished, but Postgres did not mark it ready.",
    totalRows: status.totalRows || current.totalRows || 0,
    processedRows: status.processedRows || current.processedRows || 0,
    changed: 1,
    progressPercent: 100,
    estimatedSecondsRemaining: 0,
    details: "Built vendor_catalog_items_search_trgm_idx for broad source catalog keyword search.",
    finishedAt: new Date().toISOString()
  });
}

async function runSourcePerformanceIndexesJob(job) {
  let current = await persistJob(job, {
    status: "running",
    phase: "starting",
    message: "Worker is building source catalog performance indexes...",
    startedAt: job.startedAt || new Date().toISOString()
  });
  const result = await postgres.buildSourceCatalogPerformanceIndexes({
    isCanceled: () => false,
    onProgress: (patch = {}) => {
      current = normalizeJobPatch(current, {
        ...patch,
        status: "running",
        message: patch.message || current.message
      });
      postgres.upsertOperationJob(current).catch((error) => console.error("Unable to persist performance index progress:", error.message || error));
    }
  });
  return persistJob(current, {
    status: "success",
    phase: "complete",
    message: `Built ${result.indexes?.length || 0} source catalog performance indexes.`,
    totalRows: 7,
    processedRows: 7,
    changed: result.indexes?.length || 0,
    progressPercent: 100,
    estimatedSecondsRemaining: 0,
    finishedAt: new Date().toISOString()
  });
}

async function runSourceFacetsRefreshJob(job) {
  let canceled = false;
  let current = await persistJob(job, {
    status: "running",
    phase: "starting",
    message: "Worker is refreshing source catalog facets...",
    startedAt: job.startedAt || new Date().toISOString()
  });
  const heartbeatTimer = setInterval(() => {
    writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh facet refresh heartbeat:", error.message || error));
  }, 10000);
  const cancellationTimer = setInterval(() => {
    postgres.readOperationJob(job.id).then((saved) => {
      canceled = saved && !["queued", "running"].includes(String(saved.status || "").toLowerCase());
    }).catch((error) => console.error("Unable to check facet refresh cancellation:", error.message || error));
  }, 1000);
  try {
    const result = await postgres.refreshVendorCatalogFacets({
      runId: String(job.id || ""),
      isCanceled: () => canceled,
      onProgress: (patch = {}) => {
        current = normalizeJobPatch(current, {
          ...patch,
          status: "running",
          message: patch.message || current.message
        });
        postgres.upsertOperationJob(current).catch((error) => console.error("Unable to persist facet refresh progress:", error.message || error));
        writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh facet refresh heartbeat:", error.message || error));
      }
    });
    return persistJob(current, {
      status: "success",
      phase: "complete",
      message: "Source catalog facets and supplier coverage refreshed.",
      totalRows: result.totalRows || current.totalRows || 5,
      processedRows: result.processedRows || result.totalRows || current.totalRows || 5,
      changed: 1,
      progressPercent: 100,
      estimatedSecondsRemaining: 0,
      finishedAt: new Date().toISOString()
    });
  } finally {
    clearInterval(heartbeatTimer);
    clearInterval(cancellationTimer);
  }
}

function workerExportPath(job, filename = "export.csv") {
  const safeName = dataplus.safeImportFileName(filename || job.fileName || "export.csv", "export.csv");
  const dir = path.join(dataplus.IMPORT_JOB_FILE_DIR, dataplus.safeImportFileName(job.id || crypto.randomUUID(), "export-job"));
  fs.mkdirSync(dir, { recursive: true });
  return { filename: safeName, filePath: path.join(dir, safeName) };
}

async function runMappedProductExportJob(job) {
  const payload = job.workerPayload || {};
  let current = await persistJob(job, {
    status: "running",
    phase: "starting",
    message: "Worker is building product export...",
    startedAt: job.startedAt || new Date().toISOString()
  });
  const db = dataplus.normalizeDb(await dataplus.readDbFast({ skipInventory: true }));
  db.exportMappings = await dataplus.readExportMappingsApiStore();
  const template = db.exportMappings.find((row) => row.id === payload.templateId) || payload.template;
  if (!template) throw new Error(`Export template not found: ${payload.templateId || "missing template id"}`);
  const filename = dataplus.mappedExportFilename(template, payload.dataFileName || payload.fileName || "");
  const target = workerExportPath(current, filename);
  let lastPersist = 0;
  const written = await dataplus.mappedProductsCsvPostgresFileAsync(db, template, target.filePath, {
    skus: Array.isArray(payload.skus) ? payload.skus : [],
    query: payload.query || "",
    filters: payload.filters || {},
    progress: (patch = {}) => {
      current = normalizeJobPatch(current, {
        ...patch,
        status: "running",
        progressPercent: patch.totalRows ? Math.min(99, Math.round((Number(patch.processedRows || 0) / Math.max(1, Number(patch.totalRows || 1))) * 100)) : current.progressPercent,
        message: patch.message || current.message || "Worker is building product export..."
      });
      if (Date.now() - lastPersist > 1000 || Number(current.progressPercent || 0) >= 99) {
        lastPersist = Date.now();
        postgres.upsertOperationJob(current).catch((error) => console.error("Unable to persist export progress:", error.message || error));
        writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh export heartbeat:", error.message || error));
      }
    },
    isCanceled: () => false
  });
  current = await persistJob(current, {
    status: "success",
    phase: "complete",
    fileName: target.filename,
    originalFileName: target.filename,
    originalFilePath: written.filePath,
    message: `${target.filename} is ready with ${Number(written.outputRows || 0).toLocaleString()} row${Number(written.outputRows || 0) === 1 ? "" : "s"}.`,
    details: `${Number(written.outputRows || 0).toLocaleString()} CSV rows exported from ${Number(written.productCount || 0).toLocaleString()} product${Number(written.productCount || 0) === 1 ? "" : "s"}.`,
    totalRows: Number(written.productCount || payload.productTotal || 0) || 0,
    processedRows: Number(written.productCount || payload.productTotal || 0) || 0,
    changed: Number(written.outputRows || 0) || 0,
    progressPercent: 100,
    estimatedSecondsRemaining: 0,
    finishedAt: new Date().toISOString()
  });
  await postgres.upsertOperationArtifact(current, "original");
  return current;
}

async function runCategoryExportJob(job) {
  const payload = job.workerPayload || {};
  let current = await persistJob(job, {
    status: "running",
    phase: "starting",
    message: "Worker is building category export...",
    startedAt: job.startedAt || new Date().toISOString()
  });
  const db = dataplus.normalizeDb(await dataplus.readDbFast({ skipInventory: true }));
  const result = await dataplus.buildCategoryExportFile(db, payload.type || "", payload.options || {}, {
    jobId: current.id,
    progress: (patch = {}) => {
      current = normalizeJobPatch(current, { ...patch, status: "running", message: patch.message || current.message });
      postgres.upsertOperationJob(current).catch((error) => console.error("Unable to persist category export progress:", error.message || error));
      writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh category export heartbeat:", error.message || error));
    },
    isCanceled: () => false
  });
  current = await persistJob(current, {
    status: "success",
    phase: "complete",
    fileName: result.filename,
    originalFileName: result.filename,
    originalFilePath: result.filePath,
    message: `${result.filename} is ready with ${Number(result.count || 0).toLocaleString()} row${Number(result.count || 0) === 1 ? "" : "s"}.`,
    totalRows: Number(result.count || 0) || 0,
    processedRows: Number(result.count || 0) || 0,
    changed: Number(result.count || 0) || 0,
    progressPercent: 100,
    estimatedSecondsRemaining: 0,
    finishedAt: new Date().toISOString()
  });
  await postgres.upsertOperationArtifact(current, "original");
  dataplus.attachExportManifestFile(current, dataplus.exportManifestPayload(current, result, {
    exportType: "category",
    categoryExportType: payload.type || "",
    options: payload.options || {}
  }));
  return current;
}

async function runJobsRetentionCleanupJob(job) {
  return dataplus.runJobsRetentionCleanupWorkerJob(job);
}

async function runMappedProductImportJob(job) {
  return dataplus.runMappedProductImportWorkerJob(job);
}

async function runSourceCatalogImportJob(job) {
  return dataplus.runSourceCatalogImportWorkerJob(job, job.workerPayload || {});
}

async function runShopifyStatusImportJob(job) {
  return dataplus.runShopifyStatusImportWorkerJob(job);
}

async function runShopifyOrderImportJob(job) {
  return dataplus.runShopifyOrderImportWorkerJob(job, job.workerPayload || {});
}

async function runShopifyStatusSyncJob(job) {
  return dataplus.runShopifyStatusSyncWorkerJob(job, job.workerPayload || {});
}

async function runShopifySkuMapSyncJob(job) {
  return dataplus.runShopifySkuMapSyncWorkerJob(job, job.workerPayload || {});
}

async function runShopifyShippingEligibilitySyncJob(job) {
  return dataplus.runShopifyShippingEligibilitySyncWorkerJob(job, job.workerPayload || {});
}

async function runShopifyVariantPricePushJob(job) {
  return dataplus.runShopifyVariantPricePushWorkerJob(job, job.workerPayload || {});
}

async function runShopifyProductCreateJob(job) {
  return dataplus.runShopifyProductCreateWorkerJob(job, job.workerPayload || {});
}

async function runShopifyProductStatusUpdateJob(job) {
  return dataplus.runShopifyProductStatusUpdateWorkerJob(job, job.workerPayload || {});
}

async function runShopifyProductPublicationJob(job) {
  return dataplus.runShopifyProductPublicationWorkerJob(job, job.workerPayload || {});
}

async function runShopifyExistingVariantLinkJob(job) {
  return dataplus.runShopifyExistingVariantLinkWorkerJob(job, job.workerPayload || {});
}

async function runShopifyProductTypeCollectionsSyncJob(job) {
  return dataplus.runShopifyProductTypeCollectionSyncWorkerJob(job, job.workerPayload || {});
}

async function runShopifyTaxonomyPushJob(job) {
  return dataplus.runShopifyTaxonomyPushWorkerJob(job, job.workerPayload || {});
}

async function runShopifyInventoryUpdateJob(job) {
  const payload = job.workerPayload || {};
  const apply = payload.apply !== false && payload.dryRun !== true;
  const args = ["scripts/shopify-inventory-update-from-dump.js"];
  const inventoryWarehouses = await postgres.readStateField("warehouses");
  const inventoryWarehouse = (inventoryWarehouses || []).find(w => w.id === payload.warehouseId);
  const supplierFeedTarget = payload.warehouseId === "datawarehouse" || inventoryWarehouse?.inventorySourceType === "supplier_feed";
  args.push(`--retirement-supplier-target=${supplierFeedTarget}`);
  if (apply) args.push("--apply");
  else args.push("--dry-run");
  if (payload.limit) args.push(`--limit=${Math.max(1, Number(payload.limit) || 1)}`);
  if (Array.isArray(payload.skus) && payload.skus.length) args.push(`--skus=${payload.skus.map((sku) => String(sku || "").trim()).filter(Boolean).join(",")}`);
  args.push(`--product-batch-size=${Math.max(1, Math.min(50, Number(payload.productBatchSize || 35) || 35))}`);
  args.push(`--batch-size=${Math.max(1, Math.min(250, Number(payload.batchSize || 100) || 100))}`);
  if (payload.locationId) args.push(`--location=${payload.locationId}`);
  if (payload.replenishableLocationId) args.push(`--replenishable-location=${payload.replenishableLocationId}`);
  if (["export", "divide"].includes(String(payload.packMode || "").toLowerCase())) args.push(`--pack-mode=${String(payload.packMode).toLowerCase()}`);
  args.push(`--inventory-mode=${String(payload.inventoryMode || "pooled")}`);
  args.push(`--allocation-percent=${Math.max(0, Math.min(100, Number(payload.allocationPercent ?? 100) || 0))}`);
  args.push(`--safety-qty=${Math.max(0, Math.floor(Number(payload.safetyQty || 0)))}`);
  args.push(`--default-replenishable-qty=${Math.max(1, Math.floor(Number(payload.defaultReplenishableQty || 1)))}`);
  args.push(`--replenishable-safeguards-enabled=${payload.replenishableSafeguardsEnabled !== false}`);
  args.push(`--replenishable-require-fresh-feed=${payload.replenishableRequireFreshVendorFeed !== false}`);
  args.push(`--replenishable-feed-max-age-hours=${Math.max(0, Number(payload.replenishableFeedMaxAgeHours || 0))}`);
  args.push(`--replenishable-block-vendor-unavailable=${payload.replenishableBlockVendorUnavailable !== false}`);
  args.push(`--replenishable-max-daily-velocity=${Math.max(0, Number(payload.replenishableMaxDailyVelocity || 0))}`);
  args.push(`--max-sellable-qty=${Math.max(0, Math.floor(Number(payload.maxSellableQty || 0)))}`);
  args.push(`--fixed-qty=${Math.max(0, Math.floor(Number(payload.fixedQty || 0)))}`);
  args.push(`--shipping-restriction-gate=${payload.shippingRestrictionGateEnabled !== false}`);
  args.push(`--shipping-restrict-ltl-inventory=${payload.shippingRestrictLtlInventory !== false}`);
  args.push(`--shipping-restrict-oversize-inventory=${payload.shippingRestrictOversizeInventory !== false}`);
  args.push(`--shipping-restrict-missing-measurements-inventory=${payload.shippingRestrictMissingMeasurementsInventory === true}`);

  let current = await persistJob(job, {
    status: "running",
    phase: apply ? "updating_shopify_inventory" : "checking_shopify_inventory",
    message: apply ? "Worker is updating Shopify inventory from the latest data dump..." : "Worker is checking Shopify inventory against the latest data dump...",
    startedAt: job.startedAt || new Date().toISOString()
  });
  dataplus.appendChannelApiLog?.({
    channel: "Shopify",
    transport: "Job",
    method: "RUN",
    path: "shopify-inventory-update",
    operation: apply ? "Inventory update started" : "Inventory dry run started",
    statusCode: 102,
    ok: true,
    jobId: current.id,
    message: `${current.message}${payload.warehouseName ? ` Warehouse ${payload.warehouseName}.` : ""}${payload.locationId ? ` Location ${payload.locationId}.` : ""}`
  });
  const stdout = [];
  const stderr = [];
  let lastPersist = 0;
  try {
    await new Promise((resolve, reject) => {
    const heartbeatTimer = setInterval(() => {
      writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh Shopify inventory heartbeat:", error.message || error));
    }, Math.max(1000, Math.min(HEARTBEAT_MS, 5000)));
    const child = spawn(process.execPath, args, {
      cwd: ROOT,
      env: process.env,
      windowsHide: true
    });
    child.stdout.on("data", (chunk) => stdout.push(chunk.toString()));
    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderr.push(text);
      const checked = text.match(/Checked\s+(\d+)\/(\d+);\s+prepared\s+(\d+)/i);
      const applied = text.match(/Applied\s+(\d+)\/(\d+)/i);
      if (checked) {
        current = normalizeJobPatch(current, {
          status: "running",
          phase: "checking_shopify_inventory",
          processedRows: Number(checked[1]) || current.processedRows,
          totalRows: Number(checked[2]) || current.totalRows,
          changed: Number(checked[3]) || current.changed,
          progressPercent: Math.min(95, Math.round((Number(checked[1]) / Math.max(1, Number(checked[2]))) * 80)),
          message: `Checked ${Number(checked[1]).toLocaleString()} of ${Number(checked[2]).toLocaleString()} linked Shopify products.`
        });
      } else if (applied) {
        current = normalizeJobPatch(current, {
          status: "running",
          phase: "applying_shopify_inventory",
          processedRows: Number(applied[1]) || current.processedRows,
          totalRows: Number(applied[2]) || current.totalRows,
          progressPercent: 80 + Math.min(19, Math.round((Number(applied[1]) / Math.max(1, Number(applied[2]))) * 19)),
          message: `Applied ${Number(applied[1]).toLocaleString()} of ${Number(applied[2]).toLocaleString()} Shopify inventory updates.`
        });
      }
      if (Date.now() - lastPersist > 1500) {
        lastPersist = Date.now();
        postgres.upsertOperationJob(current).catch((error) => console.error("Unable to persist Shopify inventory progress:", error.message || error));
        writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh Shopify inventory heartbeat:", error.message || error));
      }
    });
    child.on("error", (error) => {
      clearInterval(heartbeatTimer);
      reject(error);
    });
    child.on("close", (code) => {
      clearInterval(heartbeatTimer);
      if (code) reject(new Error(`Shopify inventory updater exited with code ${code}. ${stderr.join("").slice(-2000)}`));
      else resolve();
    });
    });
  } catch (error) {
    dataplus.appendChannelApiLog?.({
      channel: "Shopify",
      transport: "Job",
      method: "RUN",
      path: "shopify-inventory-update",
      operation: apply ? "Inventory update failed" : "Inventory dry run failed",
      statusCode: 500,
      ok: false,
      jobId: current.id,
      message: error.message || "Shopify inventory updater failed."
    });
    throw error;
  }

  const text = stdout.join("").trim();
  const report = text ? JSON.parse(text) : {};
  const reportPath = report.reportPath || "";
  current = await persistJob(current, {
    status: report.errors?.length ? "warning" : "success",
    phase: "complete",
    fileName: reportPath ? path.basename(reportPath) : "shopify-inventory-report.json",
    originalFileName: reportPath ? path.basename(reportPath) : "shopify-inventory-report.json",
    originalFilePath: reportPath,
    message: apply
      ? `Shopify inventory update applied ${Number(report.variantsApplied || 0).toLocaleString()} variant${Number(report.variantsApplied || 0) === 1 ? "" : "s"}.`
      : `Shopify inventory dry run found ${Number(report.variantsChanged || 0).toLocaleString()} variant${Number(report.variantsChanged || 0) === 1 ? "" : "s"} to update.`,
    details: `${Number(report.variantsPrepared || 0).toLocaleString()} matched variants checked at ${report.locationName || "Shopify location"}; ${Number(report.productsMissingVariants || 0).toLocaleString()} products are missing expected variant SKU matches. Shopify API recovery retried ${Number(report.shopifyRetryStats?.retries || 0).toLocaleString()} request${Number(report.shopifyRetryStats?.retries || 0) === 1 ? "" : "s"}, including ${Number(report.shopifyRetryStats?.throttles || 0).toLocaleString()} throttle response${Number(report.shopifyRetryStats?.throttles || 0) === 1 ? "" : "s"}, and waited ${Math.round(Number(report.shopifyRetryStats?.totalWaitMs || 0) / 1000).toLocaleString()} second${Math.round(Number(report.shopifyRetryStats?.totalWaitMs || 0) / 1000) === 1 ? "" : "s"}.`,
    totalRows: Number(report.productsLoaded || 0) || current.totalRows || 0,
    processedRows: Number(report.productsLoaded || 0) || current.processedRows || 0,
    changed: Number(report.variantsApplied || report.variantsChanged || 0) || 0,
    missingCount: Number(report.productsMissingVariants || 0) || 0,
    errors: Array.isArray(report.errors) ? report.errors.slice(0, 50).map((row) => typeof row === "string" ? row : JSON.stringify(row)) : [],
    progressPercent: 100,
    estimatedSecondsRemaining: 0,
    finishedAt: new Date().toISOString(),
    shopifyInventoryReport: report
  });
  dataplus.appendChannelApiLog?.({
    channel: "Shopify",
    transport: "Job",
    method: apply ? "SEND" : "CHECK",
    path: "shopify-inventory-update",
    operation: apply ? "Inventory update completed" : "Inventory dry run completed",
    statusCode: report.errors?.length ? 207 : 200,
    ok: !report.errors?.length,
    jobId: current.id,
    message: apply
      ? `Sent ${Number(report.variantsApplied || 0).toLocaleString()} Shopify inventory update${Number(report.variantsApplied || 0) === 1 ? "" : "s"} to ${report.locationName || payload.locationName || "Shopify location"}.`
      : `Prepared ${Number(report.variantsChanged || 0).toLocaleString()} Shopify inventory update${Number(report.variantsChanged || 0) === 1 ? "" : "s"} for review at ${report.locationName || payload.locationName || "Shopify location"}.`
  });
  if (reportPath && fs.existsSync(reportPath)) await postgres.upsertOperationArtifact(current, "original");
  return current;
}

async function runEbayCatalogSyncJob(job) {
  return dataplus.runEbayCatalogImportWorkerJob(job);
}

async function runEbayCategoryAutoMapJob(job) {
  return dataplus.runEbayCategoryAutoMapWorkerJob(job, job.workerPayload || {});
}

async function runOrderNumberResequenceJob(job) {
  const payload = job.workerPayload || {};
  let current = await persistJob(job, {
    status: "running",
    phase: "backing_up",
    message: "Creating the required database backup before resequencing internal order numbers...",
    startedAt: job.startedAt || new Date().toISOString()
  });
  let lastPersist = 0;
  const saveProgress = async (patch = {}) => {
    current = normalizeJobPatch(current, {
      ...patch,
      status: "running",
      message: patch.message || current.message
    });
    if (Date.now() - lastPersist > 1000 || Number(patch.progressPercent) >= 100) {
      lastPersist = Date.now();
      await postgres.upsertOperationJob(current);
    }
  };
  const backup = await postgres.createPostgresBackup({
    outputDir: path.join(DATA_DIR, "backups"),
    includeSourceCatalog: false,
    onProgress: (patch) => {
      const backupProgress = Number(patch.totalRows || 0)
        ? Math.min(45, Math.round((Number(patch.processedRows || 0) / Number(patch.totalRows || 1)) * 45))
        : Math.min(40, Number(current.progressPercent || 0));
      saveProgress({
        phase: "backing_up",
        totalRows: Number(payload.orderCount || 0),
        processedRows: 0,
        progressPercent: backupProgress,
        message: patch.message || "Creating database backup before any internal numbers change."
      }).catch((error) => console.error("Unable to persist order-number backup progress:", error.message || error));
    }
  });
  current = await persistJob(current, {
    phase: "resequencing",
    progressPercent: 45,
    originalFilePath: backup.manifestPath,
    originalFileName: "manifest.json",
    fileName: "manifest.json",
    message: "Backup complete. Resequencing internal order numbers by order date..."
  });
  await postgres.upsertOperationArtifact(current, "original");
  const result = await postgres.applyInternalOrderResequence({
    runId: job.id,
    fingerprint: String(payload.fingerprint || ""),
    startNumber: Number(payload.startNumber || 1000),
    requestedBy: String(payload.requestedBy || "System"),
    backupManifestPath: backup.manifestPath,
    onProgress: (patch) => {
      const scaledProgress = 45 + Math.round(Math.max(0, Math.min(100, Number(patch.progressPercent || 0))) * 0.55);
      saveProgress({
        phase: patch.phase || "resequencing",
        totalRows: Number(patch.totalRows || payload.orderCount || 0),
        processedRows: Number(patch.processedRows || 0),
        progressPercent: scaledProgress,
        message: patch.message || "Resequencing internal order numbers."
      }).catch((error) => console.error("Unable to persist order-number resequence progress:", error.message || error));
    }
  });
  return persistJob(current, {
    status: "success",
    phase: "complete",
    message: `Resequenced ${Number(result.orderCount || 0).toLocaleString()} internal order numbers by order date.`,
    details: `${Number(result.changedCount || 0).toLocaleString()} numbers changed. Updated ${Number(result.referenceDocumentsUpdated || 0).toLocaleString()} structured reference documents. Backup manifest retained with this job.`,
    totalRows: Number(result.orderCount || payload.orderCount || 0),
    processedRows: Number(result.orderCount || payload.orderCount || 0),
    changed: Number(result.changedCount || 0),
    progressPercent: 100,
    estimatedSecondsRemaining: 0,
    finishedAt: new Date().toISOString()
  });
}

function supplierReportCsvValue(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function queueSupplierCoverageRefreshJob(sourceJob = {}, options = {}) {
  const recentJobs = await postgres.readOperationJobs(5000);
  const active = recentJobs.find((job) => String(job.workerTask || "") === "supplier-coverage-refresh"
    && ["queued", "running"].includes(String(job.status || "").toLowerCase()));
  if (active) {
    return { job: active, duplicate: true };
  }
  const status = await postgres.readSupplierIndexStatus();
  const now = new Date().toISOString();
  const trigger = String(options.trigger || "manual-full-reconciliation");
  const scheduleKey = String(options.scheduleKey || "");
  const weekly = trigger === "weekly-full-reconciliation";
  const job = {
    id: crypto.randomUUID(),
    section: "Catalog",
    category: "Catalog",
    operation: "Rebuild supplier matching index",
    direction: "maintenance",
    type: "maintenance",
    source: "supplier-matching-index",
    status: "queued",
    phase: "queued",
    message: weekly
      ? "Friday supplier matching reconciliation queued."
      : "Supplier matching index reconciliation queued.",
    details: weekly
      ? "Weekly safety pass: rebuilds exact UPC and SKU coverage in bounded batches, then stores MPN similarities for review."
      : "Builds exact UPC and SKU coverage in bounded batches, then stores MPN similarities for review.",
    fileName: "supplier-matching-report.csv",
    totalRows: Number(status.totalProducts || 0),
    processedRows: 0,
    progressPercent: 0,
    workerTask: "supplier-coverage-refresh",
    workerPayload: {
      background: true,
      scheduled: true,
      sourceJobId: String(options.sourceJobId || sourceJob.id || ""),
      trigger,
      scheduleKey
    },
    background: true,
    scheduled: true,
    createdAt: now,
    updatedAt: now
  };
  await postgres.upsertOperationJob(job);
  return { job, duplicate: false };
}

async function checkScheduledSupplierCoverageRefresh(force = false) {
  if (!["all", "background"].includes(WORKER_LANE)) return false;
  if (["0", "false", "no"].includes(String(process.env.SUPPLIER_COVERAGE_WEEKLY_ENABLED || "true").toLowerCase())) return false;
  const nowMs = Date.now();
  if (supplierCoverageScheduleRunning || (!force && nowMs - lastSupplierCoverageScheduleCheckAt < 60_000)) return false;
  lastSupplierCoverageScheduleCheckAt = nowMs;
  const slot = supplierCoverageScheduleSlot(new Date(nowMs), {
    timeZone: process.env.SUPPLIER_COVERAGE_WEEKLY_TIME_ZONE || "America/New_York",
    day: Number(process.env.SUPPLIER_COVERAGE_WEEKLY_DAY ?? 5),
    hour: Number(process.env.SUPPLIER_COVERAGE_WEEKLY_HOUR ?? 20)
  });
  if (!slot) return false;
  supplierCoverageScheduleRunning = true;
  try {
    const existing = await postgres.getPool().query(`
      select job_id
      from operations_jobs
      where raw ->> 'workerTask' = 'supplier-coverage-refresh'
        and raw -> 'workerPayload' ->> 'scheduleKey' = $1
      limit 1
    `, [slot.key]);
    if (existing.rowCount) return false;
    const queued = await queueSupplierCoverageRefreshJob({}, {
      trigger: "weekly-full-reconciliation",
      scheduleKey: slot.key,
      sourceJobId: slot.key
    });
    return !queued.duplicate;
  } finally {
    supplierCoverageScheduleRunning = false;
  }
}

async function runSupplierCoverageRefreshJob(job) {
  let current = await persistJob(job, {
    status: "running",
    phase: "starting",
    message: "Worker is rebuilding stored supplier matches...",
    startedAt: job.startedAt || new Date().toISOString()
  });
  const heartbeatTimer = setInterval(() => {
    writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh supplier index heartbeat:", error.message || error));
  }, 10000);
  try {
    const result = await postgres.refreshVendorSupplierCoverage({
      runId: String(job.workerPayload?.sourceJobId || job.id || ""),
      isCanceled: () => false,
      onProgress: (patch = {}) => {
        current = normalizeJobPatch(current, {
          ...patch,
          status: "running",
          message: patch.message || current.message
        });
        postgres.upsertOperationJob(current).catch((error) => console.error("Unable to persist supplier index progress:", error.message || error));
        writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh supplier index heartbeat:", error.message || error));
      }
    });
    await Promise.all([
      redisCache.deleteByPrefix("dataplus:audit-supplier-options:"),
      redisCache.deleteByPrefix("dataplus:supplier-coverage:"),
      redisCache.deleteByPrefix("dataplus:products:"),
      redisCache.deleteByPrefix("dataplus:product-detail:")
    ]);
    const status = await postgres.readSupplierIndexStatus();
    const labels = {
      upc: "UPC",
      "vendor-sku": "Vendor SKU",
      "source-sku": "Source SKU",
      "approved-vendor-sku": "Approved vendor SKU",
      "approved-mfr-part-number": "Approved MPN",
      "exact-sku": "Exact SKU",
      primary: "Primary supplier"
    };
    const reportRows = [
      ["Match method", "Products", "Supplier links", "Review state"],
      ...(status.methodCounts || []).map((row) => [labels[row.matchType] || row.matchType || "Unknown", row.productCount || 0, row.linkCount || 0, "Linked"]),
      ["Unmatched", status.unmatchedProducts || 0, 0, "Needs matching"],
      ["Review required", status.pendingReviews || 0, 0, "Pending approval"]
    ];
    const target = workerExportPath(current, "supplier-matching-report.csv");
    fs.writeFileSync(target.filePath, reportRows.map((row) => row.map(supplierReportCsvValue).join(",")).join("\n"), "utf8");
    const coverageWarnings = Array.isArray(result.warnings) ? result.warnings.filter(Boolean) : [];
    current = await persistJob(current, {
      status: coverageWarnings.length ? "warning" : "success",
      phase: coverageWarnings.length ? "completed_with_warning" : "complete",
      message: coverageWarnings.length
        ? `Supplier index rebuilt for ${Number(status.linkedProducts || 0).toLocaleString()} linked products; review suggestions were deferred.`
        : `Supplier index rebuilt for ${Number(status.linkedProducts || 0).toLocaleString()} linked products.`,
      details: [`${Number(status.totalLinks || 0).toLocaleString()} supplier links; ${Number(status.multiSupplierProducts || 0).toLocaleString()} multi-supplier products; ${Number(status.pendingReviews || 0).toLocaleString()} pending reviews.`, ...coverageWarnings].join(" "),
      totalRows: Number(result.totalRows || status.totalProducts || current.totalRows || 0),
      processedRows: Number(result.processedRows || result.totalRows || status.totalProducts || 0),
      changed: Number(status.totalLinks || 0),
      progressPercent: 100,
      estimatedSecondsRemaining: 0,
      fileName: target.filename,
      originalFileName: target.filename,
      originalFilePath: target.filePath,
      supplierIndexStatus: status,
      finishedAt: new Date().toISOString()
    });
    await postgres.upsertOperationArtifact(current, "original");
    return current;
  } finally {
    clearInterval(heartbeatTimer);
  }
}

async function runDataWarehouseInventoryReclassificationJob(job) {
  const payload = job.workerPayload || {};
  const dryRun = payload.dryRun === true;
  const reportDirectory = path.join(ROOT, "outputs", "jobs", String(job.id || "datawarehouse-inventory"));
  const reportPath = path.join(reportDirectory, dryRun ? "datawarehouse-inventory-review.json" : "datawarehouse-inventory-reclassification.json");
  const args = ["scripts/reclassify-datawarehouse-inventory.js"];
  if (dryRun) args.push("--dry-run");
  if (payload.sku) args.push("--sku", String(payload.sku));
  if (payload.batchSize) args.push("--batch-size", String(Math.max(100, Math.min(5000, Number(payload.batchSize) || 1000))));
  args.push("--report", reportPath);

  let current = await persistJob(job, {
    status: "running",
    phase: dryRun ? "reviewing_inventory_locations" : "reclassifying_inventory_locations",
    message: dryRun
      ? "Worker is reviewing DataWarehouse inventory location classifications..."
      : "Worker is moving imported supplier inventory into the DataWarehouse virtual location...",
    startedAt: job.startedAt || new Date().toISOString()
  });
  const stdout = [];
  const stderr = [];
  await new Promise((resolve, reject) => {
    const heartbeatTimer = setInterval(() => {
      writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh DataWarehouse reclassification heartbeat:", error.message || error));
    }, Math.max(1000, Math.min(HEARTBEAT_MS, 5000)));
    const child = spawn(process.execPath, args, { cwd: ROOT, env: process.env, windowsHide: true });
    child.stdout.on("data", (chunk) => stdout.push(chunk.toString()));
    child.stderr.on("data", (chunk) => stderr.push(chunk.toString()));
    child.on("error", (error) => {
      clearInterval(heartbeatTimer);
      reject(error);
    });
    child.on("close", (code) => {
      clearInterval(heartbeatTimer);
      if (code) reject(new Error(`DataWarehouse inventory reclassification exited with code ${code}. ${stderr.join("").slice(-2000)}`));
      else resolve();
    });
  });

  const outputText = stdout.join("").trim();
  const report = outputText ? JSON.parse(outputText) : {};
  current = await persistJob(current, {
    status: "success",
    phase: "complete",
    fileName: path.basename(report.reportPath || reportPath),
    originalFileName: path.basename(report.reportPath || reportPath),
    originalFilePath: report.reportPath || reportPath,
    message: dryRun
      ? `Reviewed ${Number(report.dataWarehouseProducts || 0).toLocaleString()} DataWarehouse product${Number(report.dataWarehouseProducts || 0) === 1 ? "" : "s"}; ${Number(report.changed || 0).toLocaleString()} need reclassification.`
      : `Reclassified ${Number(report.changed || 0).toLocaleString()} product${Number(report.changed || 0) === 1 ? "" : "s"} into the DataWarehouse supplier-feed location.`,
    details: `${Number(report.removedUnsupportedPhysicalRows || 0).toLocaleString()} unsupported physical row${Number(report.removedUnsupportedPhysicalRows || 0) === 1 ? "" : "s"} ${dryRun ? "identified" : "removed"}; ${Number(report.preservedPhysicalRows || 0).toLocaleString()} evidence-backed physical row${Number(report.preservedPhysicalRows || 0) === 1 ? "" : "s"} preserved.`,
    totalRows: Number(report.scanned || 0),
    processedRows: Number(report.scanned || 0),
    changed: Number(report.changed || 0),
    missingCount: 0,
    progressPercent: 100,
    estimatedSecondsRemaining: 0,
    finishedAt: new Date().toISOString(),
    dataWarehouseInventoryReport: report
  });
  if (fs.existsSync(report.reportPath || reportPath)) await postgres.upsertOperationArtifact(current, "original");
  return current;
}

async function runAiCategoryReviewJob(job) {
  return dataplus.runAiCategoryReviewWorkerJob(job, job.workerPayload || {});
}

async function runEbayTaxonomySyncJob(job) {
  return dataplus.runEbayTaxonomySyncWorkerJob(job, job.workerPayload || {});
}

async function runEbayAccountSettingsSyncJob(job) {
  return dataplus.runEbayAccountSettingsSyncWorkerJob(job);
}

async function runEbayLocationSyncJob(job) {
  return dataplus.runEbayLocationWorkerJob(job, job.workerPayload || {});
}

async function runEbayOrderImportJob(job) {
  return dataplus.runEbayOrderImportWorkerJob(job, job.workerPayload || {});
}

async function runEbayReturnImportJob(job) {
  return dataplus.runEbayReturnImportWorkerJob(job, job.workerPayload || {});
}

async function runTemuOrderImportJob(job) {
  return dataplus.runTemuOrderImportWorkerJob(job, job.workerPayload || {});
}

async function runEbayPriceInventorySyncJob(job) {
  return dataplus.runEbayPriceInventorySyncWorkerJob(job, job.workerPayload || {});
}

async function runEbayListingLaunchJob(job) {
  return dataplus.runEbayListingLaunchWorkerJob(job, job.workerPayload || {});
}

async function downloadVendorFeedFile(payload = {}) {
  const destination = String(payload.path || "").trim();
  if (!destination) throw new Error("Vendor feed download path is missing.");
  if (!payload.ftpHost || !payload.ftpUsername || !payload.ftpPassword || !payload.ftpRemotePath) throw new Error("Vendor feed FTP credentials or remote path are incomplete.");
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const client = new ftp.Client(30000);
  client.ftp.verbose = false;
  try {
    await client.access({
      host: String(payload.ftpHost),
      port: Number(payload.ftpPort || 21),
      user: String(payload.ftpUsername),
      password: String(payload.ftpPassword),
      secure: false
    });
    await client.downloadTo(destination, String(payload.ftpRemotePath));
  } finally {
    client.close();
  }
  return destination;
}

async function assertFeedSupplierNotRetired(job) {
  const vendorId = job.workerPayload?.vendorId;
  if (!vendorId) return;
  const vendors = await postgres.readStateField("vendors");
  if ((vendors || []).some(v => v.id === vendorId && v.retirement?.retiredAt)) throw new Error("Supplier is retired; its feed cannot run.");
}

async function runVendorFeedImportJob(job) {
  await assertFeedSupplierNotRetired(job);
  const payload = job.workerPayload || {};
  let current = await persistJob(job, {
    status: "running",
    phase: "downloading_vendor_feed",
    currentFile: String(payload.ftpRemotePath || payload.path || ""),
    message: `Downloading ${payload.vendorName || "vendor"} CSV feed from FTP...`,
    startedAt: job.startedAt || new Date().toISOString()
  });
  const downloadedPath = await downloadVendorFeedFile(payload);
  current = await persistJob(current, {
    status: "running",
    phase: "mapping_vendor_feed",
    currentFile: downloadedPath,
    message: `Downloaded ${path.basename(downloadedPath)}. Applying ${payload.mappingProfile || "saved"} mapping...`,
    originalFilePath: downloadedPath,
    workerPayload: { ...payload, originalFilePath: downloadedPath, templateId: payload.templateId || payload.mappingProfile }
  });
  return dataplus.runMappedProductImportWorkerJob(current);
}

async function runProductDumpImportJob(job) {
  await assertFeedSupplierNotRetired(job);
  const payload = job.workerPayload || {};
  const importType = ["sku-creation", "commercial-refresh", "pipeline"].includes(String(payload.importType || "").toLowerCase())
    ? String(payload.importType).toLowerCase()
    : payload.discoveryOnly === true ? "sku-creation" : payload.discoverFirst === false ? "commercial-refresh" : "pipeline";
  const prerequisiteJobId = String(payload.prerequisiteJobId || job.prerequisiteJobId || "").trim();
  if (prerequisiteJobId) {
    const prerequisite = await postgres.readOperationJob(prerequisiteJobId);
    const prerequisiteStatus = String(prerequisite?.status || "missing").toLowerCase();
    if (!["success", "warning"].includes(prerequisiteStatus)) {
      return persistJob(job, {
        status: "warning",
        phase: "prerequisite_incomplete",
        message: `Price and inventory refresh was not started because SKU creation Job ${prerequisite?.jobNumber || prerequisiteJobId} is ${prerequisiteStatus}.`,
        details: "Retry SKU creation first. The commercial refresh remains separate so a creation problem cannot be mistaken for a successful price or inventory update.",
        finishedAt: new Date().toISOString()
      });
    }
  }
  // Keep the supervisor process lean while the BSON importer runs in its own
  // child process. Loading the full application state here caused the parent
  // and child RSS to cross the catalog lane memory budget before streaming
  // began.
  const settings = dataplus.readSystemSettingsStore(await postgres.readStateField("systemSettings") || {});
  const resourceProfile = dataplus.productDumpResourceProfile(settings);
  // A supervised importer shares the worker container with this parent process.
  // Bound its V8 heap below the cgroup instead of inheriting the host-sized UI
  // profile, and do not let a legacy queued payload exceed the saved profile's
  // memory-safe batch size.
  const defaultDumpHeapMB = process.env.DATAPLUS_WORKER_SUPERVISED === "1"
    ? 512
    : Number(resourceProfile.heapMb || 1024);
  const dumpNodeHeapMB = Math.max(256, Math.min(4096, Number(process.env.PRODUCT_DUMP_NODE_MAX_OLD_SPACE_MB || defaultDumpHeapMB) || defaultDumpHeapMB));
  const requestedDumpBatchSize = Math.max(25, Math.min(1000, Number(payload.batchSize || resourceProfile.batchSize || 100) || 100));
  const profileBatchSize = Math.max(25, Math.min(1000, Number(resourceProfile.batchSize || 100) || 100));
  const dumpBatchSize = Math.min(requestedDumpBatchSize, profileBatchSize);
  const syncMode = ["full", "split", "catalog", "reconciliation"].includes(String(payload.syncMode || "").toLowerCase())
    ? String(payload.syncMode).toLowerCase()
    : "split";
  const args = ["scripts/import-product-dump.js"];
  if (payload.path) args.push(String(payload.path));
  const shouldDownloadFtp = payload.downloadFtp === true
    || (payload.downloadIfMissing === true && payload.path && !fs.existsSync(String(payload.path)));
  if (shouldDownloadFtp) args.push("--ftp");
  args.push("--job-id", String(job.id));
  if (payload.postgresOnly !== false) {
    args.push("--postgres-only");
    // PostgreSQL stores the mapped columns separately. Keeping the complete
    // normalized BSON record in every snapshot only duplicates large payloads
    // and can exhaust V8 during a multi-million-row full import.
    args.push("--lean-raw");
    if (payload.discoveryOnly === true) args.push("--discovery-only");
    else if (payload.discoverFirst !== false) args.push("--discover-first");
  }
  if (Number(payload.limit || 0) > 0) args.push("--limit", String(Number(payload.limit || 0)));
  args.push("--batch-size", String(dumpBatchSize));
  args.push("--sync-mode", syncMode);
  let current = await persistJob(job, {
    status: "running",
    phase: "importing_product_dump",
    currentFile: String(payload.path || payload.ftpRemotePath || "Product datadump"),
    message: payload.postgresOnly === false
      ? "Worker is importing the product dump..."
      : importType === "sku-creation"
        ? `Worker is scanning the datadump for missing SKUs using the ${resourceProfile.label} resource profile...`
        : importType === "commercial-refresh"
          ? `Worker is refreshing prices and inventory using the ${resourceProfile.label} resource profile...`
      : `Worker is streaming the product dump into PostgreSQL using the ${resourceProfile.label} resource profile...`,
    startedAt: job.startedAt || new Date().toISOString()
  });
  const output = [];
  let outputBytes = 0;
  const appendProcessOutput = (text = "") => {
    const value = String(text);
    output.push(value);
    outputBytes += Buffer.byteLength(value);
    while (outputBytes > 256 * 1024 && output.length > 1) {
      outputBytes -= Buffer.byteLength(output.shift() || "");
    }
  };
  const appendWorkerOutput = (stream, text = "") => {
    const timestamp = new Date().toISOString();
    const entries = String(text)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => ({ timestamp, stream, line }));
    if (!entries.length) return;
    const existing = Array.isArray(current.workerOutput) ? current.workerOutput : [];
    current = normalizeJobPatch(current, { workerOutput: [...existing, ...entries].slice(-400) });
  };
  let lastPersist = 0;
  await new Promise((resolve, reject) => {
    const heartbeatTimer = setInterval(() => {
      writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh product dump heartbeat:", error.message || error));
    }, Math.max(1000, Math.min(HEARTBEAT_MS, 5000)));
    const child = spawn(process.execPath, args, {
      cwd: ROOT,
      env: {
        ...process.env,
        ...(shouldDownloadFtp ? {
          PRODUCT_DUMP_FTP_HOST: String(payload.ftpHost || ""),
          PRODUCT_DUMP_FTP_PORT: String(payload.ftpPort || 21),
          PRODUCT_DUMP_FTP_USER: String(payload.ftpUsername || ""),
          PRODUCT_DUMP_FTP_PASSWORD: String(payload.ftpPassword || ""),
          PRODUCT_DUMP_FTP_REMOTE_PATH: String(payload.ftpRemotePath || "")
        } : {}),
        NODE_OPTIONS: `--max-old-space-size=${dumpNodeHeapMB}`
      },
      windowsHide: true
    });
    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      appendProcessOutput(text);
      appendWorkerOutput("stdout", text);
      const lastLine = text.trim().split(/\r?\n/).filter(Boolean).pop();
      if (lastLine) {
        current = normalizeJobPatch(current, { status: "running", message: lastLine });
        postgres.upsertOperationJob(current).catch((error) => console.error("Unable to persist dump progress:", error.message || error));
      }
    });
    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      appendProcessOutput(text);
      appendWorkerOutput("stderr", text);
      const discoveryLines = text.split(/\r?\n/).filter((line) => line.startsWith("DISCOVERY "));
      for (const line of discoveryLines) {
        try {
          const discovery = JSON.parse(line.slice(10));
          if (Number(discovery.added) > Number(current.discovery?.added || 0)) {
            redisCache.deleteByPrefix("dataplus:products:").catch((error) => console.error("Discovery cache refresh failed:", error.message));
          }
          current = normalizeJobPatch(current, {
            phase: "discovering_new_skus", discovery,
            processedRows: Number(discovery.scanned || 0),
            changed: Number(discovery.added || 0),
            missingCount: Number(discovery.excluded || 0),
            message: `New SKU discovery: ${Number(discovery.scanned).toLocaleString()} scanned, ${Number(discovery.added).toLocaleString()} added, ${Number(discovery.needsReview).toLocaleString()} identifier similarities flagged.`
          });
        } catch { /* A partial output line will be followed by the next cumulative update. */ }
      }
      const matches = [...text.matchAll(/Processed\s+(\d+)\s+records\s+\((\d+)\s+catalog products,\s+(\d+)\s+skipped\)/gi)];
      const match = matches[matches.length - 1];
      if (match) {
        const processedRows = Number(match[1]) || current.processedRows || 0;
        const changed = Number(match[2]) || current.changed || 0;
        const missingCount = Number(match[3]) || current.missingCount || 0;
        current = normalizeJobPatch(current, {
          status: "running",
          phase: "streaming_product_dump",
          processedRows,
          changed,
          missingCount,
          message: `Streamed ${processedRows.toLocaleString()} product dump records into PostgreSQL.`
        });
      }
      if (Date.now() - lastPersist > 1500) {
        lastPersist = Date.now();
        postgres.upsertOperationJob(current).catch((error) => console.error("Unable to persist dump progress:", error.message || error));
        writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh product dump heartbeat:", error.message || error));
      }
    });
    child.on("error", (error) => {
      clearInterval(heartbeatTimer);
      reject(error);
    });
    child.on("close", (code, signal) => {
      clearInterval(heartbeatTimer);
      if (signal || code !== 0) {
        const failure = signal
          ? `Product dump import was terminated by ${signal}. This usually indicates memory pressure; the worker heap is now limited to ${dumpNodeHeapMB} MB and uses ${dumpBatchSize}-record batches.`
          : `Product dump import exited with code ${code}. ${output.join("").slice(-2000)}`;
        reject(new Error(failure));
      }
      else resolve();
    });
  });
  const outputText = output.join("");
  const discoveryReport = path.join(DATA_DIR, "import-jobs", String(job.id), "discovery.ndjson");
  if (fs.existsSync(discoveryReport)) {
    current = await persistJob(current, { originalFilePath: discoveryReport, originalFileName: "discovery.ndjson" });
    await postgres.upsertOperationArtifact(current, "original");
  }
  const summaryMatch = outputText.match(/(?:Normalized|Imported)\s+(\d+)\s+catalog products\s+\((\d+)\s+skipped\)/i);
  const discoverySummary = current.discovery && typeof current.discovery === "object" ? current.discovery : {};
  const finalProcessedRows = importType === "sku-creation"
    ? Number(discoverySummary.scanned || current.processedRows || 0)
    : summaryMatch ? Number(summaryMatch[1]) + Number(summaryMatch[2]) : current.processedRows;
  const finalChanged = importType === "sku-creation"
    ? Number(discoverySummary.added || current.changed || 0)
    : summaryMatch ? Number(summaryMatch[1]) : current.changed;
  const finalMissing = importType === "sku-creation"
    ? Number(discoverySummary.excluded || current.missingCount || 0)
    : summaryMatch ? Number(summaryMatch[2]) : current.missingCount;
  if (finalProcessedRows <= 0) {
    return persistJob(current, {
      status: "failed",
      phase: "failed",
      message: importType === "sku-creation"
        ? "Datadump SKU creation finished without scanning any source records."
        : "Product dump import finished without processing any source records. No pricing, inventory, or source catalog products were updated.",
      details: outputText.split(/\r?\n/).filter(Boolean).slice(-8).join(" "),
      totalRows: 0,
      processedRows: 0,
      changed: 0,
      missingCount: 1,
      errors: ["The product datadump produced zero records. Check for an interrupted worker, a changed feed format, or an empty source file."],
      progressPercent: 0,
      estimatedSecondsRemaining: 0,
      finishedAt: new Date().toISOString()
    });
  }
  let analyzeResult = { tables: [] };
  let supplierCoverageJob = null;
  let supplierCoverageError = "";
  const shouldRefreshSupplierCoverage = importType !== "sku-creation"
    && payload.refreshSupplierCoverage === true;
  if (importType !== "sku-creation" && payload.postgresOnly !== false && postgres.isPostgresEnabled()) {
    const postImportHeartbeatTimer = setInterval(() => {
      writeHeartbeat("running", current).catch((error) => console.error("Unable to refresh product dump post-import heartbeat:", error.message || error));
    }, Math.max(1000, Math.min(HEARTBEAT_MS, 5000)));
    try {
      current = await persistJob(current, {
        status: "running",
        phase: "refreshing_query_statistics",
        message: "Refreshing PostgreSQL planner statistics for the source catalog..."
      });
      try {
        analyzeResult = await postgres.analyzeCatalogTables({ vendorCatalog: true });
      } catch (error) {
        analyzeResult = { tables: [], error: error.message || "Planner statistics refresh failed." };
      }
      if (shouldRefreshSupplierCoverage) {
        current = await persistJob(current, {
          status: "running",
          phase: "queueing_supplier_coverage",
          message: "Queueing the independent supplier coverage rebuild..."
        });
        try {
          supplierCoverageJob = await queueSupplierCoverageRefreshJob(current, {
            trigger: "explicit-product-dump-reconciliation",
            sourceJobId: current.id
          });
        } catch (error) {
          supplierCoverageError = error.message || "Supplier coverage job could not be queued.";
        }
      }
    } finally {
      clearInterval(postImportHeartbeatTimer);
    }
  }
  const followOn = [];
  if (Number(discoverySummary.remoteIdMembersAdded || 0) || Number(discoverySummary.remoteIdReviews || 0)) {
    followOn.push(`DP Remote IDs assigned to ${Number(discoverySummary.remoteIdMembersAdded || 0).toLocaleString()} supplier records, with ${Number(discoverySummary.remoteIdReviews || 0).toLocaleString()} groups flagged for review.`);
  }
  const discoveredProducts = Math.max(0, Number(current.discovery?.added || 0));
  if (importType !== "sku-creation" && discoveredProducts > 0) {
    const stateDb = dataplus.normalizeDb(await dataplus.readDbFast({ skipInventory: true }));
    const channelEnabled = (name) => {
      const channel = (stateDb.connections || []).find((entry) => String(entry.name || "").toLowerCase() === name.toLowerCase());
      return Boolean(channel) && channel.status !== "inactive" && channel.settings?.channelEnabled !== false;
    };
    const readinessFilters = { createdSourceJobId: current.id, vendorScope: "all" };
    if (channelEnabled("eBay")) {
      try {
        const result = await dataplus.queueEbayListingLaunchJob(stateDb, {
          allFiltered: true,
          selectionScope: true,
          selectionTotal: discoveredProducts,
          filters: { ...readinessFilters, channelStatus: "ebay-ready" },
          lifecycleAction: "review",
          background: true,
          dryRun: true,
          apply: false,
          batchSize: 1000
        }, { operation: "Post-import eBay launch preflight", background: true });
        followOn.push(result.duplicate
          ? `Post-import eBay launch preflight is covered by active Job ${result.job?.jobNumber || result.job?.id}.`
          : `Post-import eBay launch preflight queued as Job ${result.job?.jobNumber || result.job?.id}.`);
      } catch (error) { followOn.push(`Post-import eBay launch preflight needs review: ${error.message || error}`); }
    }
    if (channelEnabled("Walmart")) {
      try {
        const result = await dataplus.queueWalmartReadinessJob("system:product-dump", {
          allFiltered: true,
          query: "",
          filters: readinessFilters,
          selectionTotal: discoveredProducts,
          sourceJobId: current.id
        });
        followOn.push(result.duplicate
          ? `Post-import Walmart readiness is covered by active Job ${result.job?.jobNumber || result.job?.id}.`
          : `Post-import Walmart readiness queued as Job ${result.job?.jobNumber || result.job?.id}.`);
      } catch (error) { followOn.push(`Post-import Walmart readiness needs review: ${error.message || error}`); }
    }
    if (channelEnabled("Shopify")) {
      followOn.push(`Shopify readiness recalculated locally for ${discoveredProducts.toLocaleString()} new SKU${discoveredProducts === 1 ? "" : "s"}.`);
    }
  }
  const inventoryMode = String(payload.postImportInventoryMode || "disabled").toLowerCase();
  const priceMode = String(payload.postImportPriceMode || "disabled").toLowerCase();
  if (["dry-run", "apply"].includes(inventoryMode) || ["dry-run", "apply"].includes(priceMode)) {
    const stateDb = dataplus.normalizeDb(await dataplus.readDbFast({ skipInventory: true }));
    if (["dry-run", "apply"].includes(inventoryMode)) {
      try {
        const result = await dataplus.queueMarketplaceInventoryUpdateJobs(stateDb, { apply: inventoryMode === "apply", dryRun: inventoryMode !== "apply" }, { scheduled: true, operation: `Post-import marketplace inventory ${inventoryMode === "apply" ? "update" : "review"}`, sourceJobId: current.id, trigger: "product-dump-import" });
        followOn.push(...(result.results || []).map((entry) => entry.queued
          ? `${entry.channel} inventory ${inventoryMode === "apply" ? "update" : "dry run"} queued as Job ${entry.job?.id || entry.jobId}.`
          : `${entry.channel} inventory follow-on skipped: ${entry.reason || "not configured"}.`
        ));
      } catch (error) { followOn.push(`Marketplace inventory follow-on skipped: ${error.message || error}`); }
    }
    if (["dry-run", "apply"].includes(priceMode)) {
      try {
        const result = await dataplus.queueShopifyVariantPricePushJob(stateDb, { apply: priceMode === "apply", dryRun: priceMode !== "apply" }, { scheduled: true, operation: `Post-import Shopify price ${priceMode === "apply" ? "push" : "review"}`, sourceJobId: current.id });
        followOn.push(result.duplicate ? "Shopify price follow-on was already active." : `Shopify price ${priceMode === "apply" ? "push" : "dry run"} queued as Job ${result.job.id}.`);
      } catch (error) { followOn.push(`Shopify price follow-on skipped: ${error.message || error}`); }
    }
  }
  return persistJob(current, {
    status: supplierCoverageError ? "warning" : "success",
    phase: supplierCoverageError ? "completed_with_warning" : "complete",
    message: supplierCoverageError
      ? "Product dump import finished, but supplier coverage needs review."
      : importType === "sku-creation"
        ? `Datadump SKU creation finished: ${Number(finalProcessedRows || 0).toLocaleString()} checked and ${Number(finalChanged || 0).toLocaleString()} missing SKUs created.`
        : "Product dump price and inventory refresh finished.",
    details: [outputText.split(/\r?\n/).filter(Boolean).slice(-8).join(" "), analyzeResult.tables.length ? `Planner statistics refreshed for ${analyzeResult.tables.join(", ")}.` : "", analyzeResult.error ? `Planner statistics refresh skipped: ${analyzeResult.error}` : "", supplierCoverageJob ? supplierCoverageJob.duplicate ? `Supplier coverage is already queued or running as Job ${supplierCoverageJob.job?.jobNumber || supplierCoverageJob.job?.id}.` : `Supplier coverage queued independently as Job ${supplierCoverageJob.job?.jobNumber || supplierCoverageJob.job?.id}.` : "", !shouldRefreshSupplierCoverage ? importType === "sku-creation" ? "Commercial updates run separately; the full supplier reconciliation is scheduled for Friday evening." : "Missing UPC and MPN values were handled by the targeted fill policy; the full supplier reconciliation remains scheduled for Friday evening." : "", supplierCoverageError ? `Supplier coverage rebuild could not be queued: ${supplierCoverageError}` : "", ...followOn].filter(Boolean).join(" "),
    totalRows: finalProcessedRows || current.totalRows || 0,
    processedRows: finalProcessedRows || current.processedRows || 0,
    changed: finalChanged || current.changed || 0,
    missingCount: finalMissing || current.missingCount || 0,
    progressPercent: 100,
    estimatedSecondsRemaining: 0,
    finishedAt: new Date().toISOString()
  });
}

async function runVendorCatalogRefresh(job) {
  const { sourceKeys, assertEligible, refreshStoredSupplier } = require('../lib/vendor-catalog-refresh');
  const db = dataplus.normalizeDb(await dataplus.readDbFast({ skipInventory: true }));
  const vendor = db.vendors.find(row => row.id === job.workerPayload?.vendorId);
  const settings = dataplus.readSystemSettingsStore(db.systemSettings || {});
  assertEligible(vendor, settings);
  const keys = sourceKeys(vendor);
  const summary = await postgres.storedVendorCatalogSummary(keys);
  const filePath = path.join(dataplus.IMPORT_JOB_FILE_DIR, job.id, 'supplier-catalog-refresh.ndjson');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const writer = fs.createWriteStream(filePath);
  const done = require('stream/promises').finished(writer);
  // Attach a rejection handler immediately; await it after closing below.
  done.catch(() => {});
  let current = await persistJob(job, { status: 'running', phase: 'discovering_stored_supplier', totalRows: summary.total,
    startedAt: job.startedAt || new Date().toISOString(), originalFileName: 'supplier-catalog-refresh.ndjson', originalFilePath: filePath,
    artifacts: [{ kind: 'original', fileName: 'supplier-catalog-refresh.ndjson', filePath, contentType: 'application/x-ndjson' }] });
  const heartbeat = setInterval(() => writeHeartbeat('running', current).catch(() => {}), 5000);
  const check = async () => {
    const saved = await postgres.readOperationJob(job.id);
    if (!saved || ['stopped', 'canceled', 'cancelled'].includes(saved.status)) throw new Error('Supplier catalog refresh stopped.');
    const other = await postgres.getPool().query(`select job_id from operations_jobs
      where job_id<>$1 and status='running' and raw->>'workerTask'=any($2::text[]) limit 1`,
      [job.id, ['product-dump-import', 'vendor-feed-import', 'vendor-catalog-refresh']]);
    if (other.rows.length) throw new Error('Another source import is running; retry after it finishes.');
    const vendors = await postgres.readStateField('vendors') || [];
    const latest = vendors.find(row => row.id === vendor.id);
    assertEligible(latest, dataplus.readSystemSettingsStore(await postgres.readStateField('systemSettings') || {}));
    if (JSON.stringify(sourceKeys(latest).sort()) !== JSON.stringify([...keys].sort())) throw new Error('Supplier source mapping changed; retry with the current mapping.');
  };
  try {
    const counts = await refreshStoredSupplier({ vendor, settings, identities: await postgres.readProductDiscoveryKeys(), check,
      readBatch: cursor => postgres.storedVendorCatalogBatch(keys, cursor),
      normalize: row => {
        const item = dataplus.upsertInventoryProductFromCatalog({ ...db, inventory: [] }, row, { createdBy: job.workerPayload.requestedBy || 'DataPlus', createdMethod: 'Stored supplier catalog refresh', createdSource: 'Internal universal datadump', createdSourceDetail: `${vendor.name}; Job ${job.jobNumber || job.id}` }).item;
        if (item) { dataplus.applyProductShippingClassification(item); item.price = item.websitePrice = dataplus.websitePriceFromRule(item, null, undefined, {}, db); }
        return item;
      },
      save: async rows => { await check(); return postgres.upsertProductsFromState(rows, { insertOnly: true }); },
      report: async row => { if (!writer.write(JSON.stringify(row) + '\n')) await require('events').once(writer, 'drain'); },
      progress: async counts => {
        current = await persistJob(current, { processedRows: counts.scanned, changed: counts.added, discovery: counts,
          progressPercent: Math.min(99, Math.round(counts.scanned / Math.max(1, summary.total) * 100)),
          message: `${counts.added} added; ${counts.existing} existing; ${counts.needsReview} identifier similarities flagged; ${counts.excluded} excluded.` });
      }
    });
    current = await persistJob(current, {
      phase: 'refreshing_supplier_links',
      message: `${vendor.name}: rebuilding exact UPC and approved supplier links after stored-record discovery.`
    });
    const supplierCoverage = await postgres.refreshVendorExactSupplierLinks(keys);
    writer.end(); await done;
    current = await persistJob(current, { status: 'success', phase: 'complete', progressPercent: 100,
      processedRows: counts.scanned, totalRows: counts.scanned, changed: counts.added, discovery: counts, finishedAt: new Date().toISOString(),
      message: `${vendor.name}: ${counts.added} added, ${counts.existing} already in catalog, ${counts.needsReview} identifier similarities flagged, ${counts.excluded} excluded.`,
      details: `Read stored source records only. Existing catalog products and marketplace listings were not updated. Refreshed ${Number(supplierCoverage.supplierLinks || 0).toLocaleString()} supplier-scoped exact UPC/SKU links; identifier similarities are informational and do not block SKU creation.` });
  } catch (error) {
    writer.end(); await done.catch(() => {});
    current = await persistJob(current, { status: /stopped/i.test(error.message) ? 'stopped' : 'failed', phase: 'stopped_or_failed', message: error.message, errors: [error.message], finishedAt: new Date().toISOString() });
  } finally {
    clearInterval(heartbeat);
    await Promise.all(['dataplus:products:', 'dataplus:product-detail:', 'dataplus:vendor-marketplace-summary:'].map(prefix => redisCache.deleteByPrefix(prefix)));
  }
  return current;
}

async function runJob(job) {
  if (job.workerTask === "category-mapping-refresh") {
    const payload = job.workerPayload || {};
    return dataplus.runChannelCategoryMappingJob(job.id, payload.sourceId, payload.scope || "main", payload.channel || "ebay", payload);
  }
  if (job.workerTask === "category-mapping-bulk-refresh") return dataplus.runBulkCategoryMappingRefreshJob(job.id, job.workerPayload || {});
  if (job.workerTask === 'vendor-catalog-refresh') return runVendorCatalogRefresh(job);
  const task = String(job.workerTask || "").trim();
  const channelName = task.startsWith("shopify-") ? "Shopify" : task.startsWith("ebay-") ? "eBay" : task.startsWith("temu-") ? "Temu" : "";
  if (channelName) {
    const stateDb = dataplus.normalizeDb(await dataplus.readDbFast({ skipInventory: true }));
    const channel = (stateDb.connections || []).find((entry) => String(entry?.name || "").trim().toLowerCase() === channelName.toLowerCase());
    if (channel?.settings?.channelEnabled === false) {
      return persistJob(job, {
        status: "stopped",
        phase: "stopped",
        message: `${channelName} is disabled. The queued ${task} job was stopped before it ran.`,
        details: "Re-enable the channel in Channel Settings before retrying this job.",
        finishedAt: new Date().toISOString()
      });
    }
  }
  if (task === "postgres-backup") return runBackupJob(job);
  if (task === "order-number-resequence") return runOrderNumberResequenceJob(job);
  if (task === "data-quality-scan") return runDataQualityScanJob(job);
  if (task === "source-search-index") return runSourceSearchIndexJob(job);
  if (task === "datawarehouse-inventory-reclassification") return runDataWarehouseInventoryReclassificationJob(job);
  if (task === "source-performance-indexes") return runSourcePerformanceIndexesJob(job);
  if (task === "source-facets-refresh") return runSourceFacetsRefreshJob(job);
  if (task === "supplier-coverage-refresh") return runSupplierCoverageRefreshJob(job);
  if (task === "jobs-retention-cleanup") return runJobsRetentionCleanupJob(job);
  if (task === "paid-order-routing") return dataplus.runPaidOrderRoutingWorkerJob(job);
  if (task === "fulfillment-rate-refresh") return dataplus.runFulfillmentRateRefreshWorkerJob(job);
  if (task === "fulfillment-tracking-refresh") return dataplus.runFulfillmentTrackingRefreshWorkerJob(job);
  if (task === "fulfillment-label-purchase") return dataplus.runFulfillmentLabelPurchaseWorkerJob(job);
  if (task === "shipping-dispute-quotes") return dataplus.runShippingDisputeQuoteWorkerJob(job);
  if (task === "shipping-report-facts-refresh") return dataplus.runShippingReportFactsRefreshWorkerJob(job);
  if (task === "shipping-report-export") return dataplus.runShippingReportExportWorkerJob(job);
  if (task === "order-export") return dataplus.runOrderExportWorkerJob(job);
  if (task === "mapped-product-export") return runMappedProductExportJob(job);
  if (task === "category-export") return runCategoryExportJob(job);
  if (task === "source-catalog-import") return runSourceCatalogImportJob(job);
  if (task === "mapped-product-import") return runMappedProductImportJob(job);
  if (task === "shopify-status-import") return runShopifyStatusImportJob(job);
  if (task === "shopify-order-import") return runShopifyOrderImportJob(job);
  if (task === "shopify-sku-map-sync") return runShopifySkuMapSyncJob(job);
  if (task === "shopify-shipping-eligibility-sync") return runShopifyShippingEligibilitySyncJob(job);
  if (task === "shopify-variant-price-push") return runShopifyVariantPricePushJob(job);
  if (task === "shopify-product-create") return runShopifyProductCreateJob(job);
  if (task === "shopify-product-publication-update") return runShopifyProductPublicationJob(job);
  if (task === "supplier-retirement") return dataplus.runSupplierRetirementWorkerJob(job);
  if (task === "supplier-dropship-conversion") return dataplus.runSupplierDropshipConversionWorkerJob(job);
  if (task === "status-inventory") return dataplus.runStatusInventoryJob(job);
  if (task === "shopify-product-status-update") return runShopifyProductStatusUpdateJob(job);
  if (task === "shopify-existing-variant-link") return runShopifyExistingVariantLinkJob(job);
  if (task === "shopify-product-type-collections-sync") return runShopifyProductTypeCollectionsSyncJob(job);
  if (task === "shopify-taxonomy-push") return runShopifyTaxonomyPushJob(job);
  if (task === "shopify-status-sync") return runShopifyStatusSyncJob(job);
  if (task === "shopify-inventory-update") return runShopifyInventoryUpdateJob(job);
  if (task.startsWith("walmart-")) return dataplus.runWalmartWorkerJob(job);
  if (task.startsWith("tiktok-")) return dataplus.runTikTokWorkerJob(job);
  if (["inactive-inventory-temu", "inactive-inventory-whatnot", "inactive-inventory-tiktok"].includes(task)) return dataplus.runInactiveChannelInventoryJob(job);
  if (task === "ai-category-review") return runAiCategoryReviewJob(job);
  if (task === "ebay-category-auto-map") return runEbayCategoryAutoMapJob(job);
  if (task === "ebay-taxonomy-sync") return runEbayTaxonomySyncJob(job);
  if (task === "ebay-catalog-sync") return runEbayCatalogSyncJob(job);
  if (task === "ebay-account-settings-sync") return runEbayAccountSettingsSyncJob(job);
  if (task === "ebay-location-sync") return runEbayLocationSyncJob(job);
  if (task === "ebay-order-import") return runEbayOrderImportJob(job);
  if (task === "ebay-return-import") return runEbayReturnImportJob(job);
  if (task === "ebay-settlement-sync") return dataplus.runEbaySettlementSyncWorkerJob(job);
  if (task === "shopify-settlement-sync") return dataplus.runShopifySettlementSyncWorkerJob(job);
  if (task === "temu-settlement-report-import") return dataplus.runTemuSettlementReportImportWorkerJob(job);
  if (task === "shopify-return-import") return dataplus.runShopifyReturnImportWorkerJob(job);
  if (task === "temu-return-import") return dataplus.runTemuReturnImportWorkerJob(job);
  if (["temu-order-import", "temu-order-status", "temu-order-enrichment"].includes(task)) return runTemuOrderImportJob(job);
  if (task === "temu-product-launch") return dataplus.runTemuProductLaunchWorkerJob(job);
  if (task === "ebay-price-inventory-sync") return runEbayPriceInventorySyncJob(job);
  if (task === "ebay-listing-launch") return runEbayListingLaunchJob(job);
  if (task === "vendor-feed-import") return runVendorFeedImportJob(job);
  if (task === "product-dump-import") return runProductDumpImportJob(job);
  await persistJob(job, {
    status: "failed",
    phase: "failed",
    message: `No worker handler is registered for ${task || "unknown task"}.`,
    missingCount: 1,
    errors: [`No worker handler is registered for ${task || "unknown task"}.`],
    finishedAt: new Date().toISOString()
  });
  return null;
}

function retryableProductDumpFailure(error) {
  return /memory|heap|sig(?:abrt|kill|term)|terminated|worker process|process exited|econn|etimedout|socket|ftp|network|temporar|heartbeat/i.test(String(error?.message || error || ""));
}

async function requeueProductDumpAfterTransientFailure(job, error) {
  const latest = await postgres.readOperationJob(job.id).catch(() => null) || job;
  const payload = latest.workerPayload || job.workerPayload || {};
  await postgres.getPool().query(`
    update vendor_feed_runs
    set status = 'interrupted', finished_at = now(), updated_at = now(),
        raw = raw || $2::jsonb
    where job_id = $1 and lower(status) = 'running'
  `, [String(job.id), JSON.stringify({ interruption: String(error?.message || error || "Datadump worker interruption") })]).catch(() => {});
  const retryCount = Math.max(0, Number(payload.automaticRetryCount || 0)) + 1;
  const delayMinutes = [5, 15, 30, 60, 120][Math.min(retryCount - 1, 4)];
  const scheduledFor = new Date(Date.now() + delayMinutes * 60_000).toISOString();
  return persistJob(latest, {
    status: "queued",
    phase: "retry_scheduled",
    scheduledFor,
    workerId: "",
    workerLastSeenAt: "",
    finishedAt: "",
    workerPayload: { ...payload, automaticRetryCount: retryCount },
    message: `Datadump ${payload.importType === "sku-creation" ? "SKU creation" : "price and inventory refresh"} was interrupted and will retry automatically at ${scheduledFor}.`,
    details: `Automatic retry ${retryCount}. Completed inserts and source updates are retained; the next pass safely skips existing SKUs and unchanged rows. Last interruption: ${error?.message || error}`,
    errors: [String(error?.message || error || "Datadump worker interruption")]
  });
}

async function tick() {
  await writeHeartbeat("idle");
  let job = await postgres.claimQueuedOperationJob({ workerId: WORKER_ID, tasks: SUPPORTED_TASKS, lane: WORKER_LANE });
  if (!job) {
    if (['all', 'background'].includes(WORKER_LANE)) {
      await checkScheduledSupplierCoverageRefresh().catch((error) => console.error("Supplier coverage schedule check failed:", error.message || error));
      await checkScheduledVendorFeedImports();
      await dataplus.checkWalmartOrderSchedule().catch(error => console.error(error.message));
      await dataplus.checkTikTokSchedule().catch(error => console.error(error.message));
      await checkScheduledShopifyInventoryUpdate();
      await checkScheduledShopifySkuPairAudit();
      await checkScheduledEbayCatalogSync();
      await checkScheduledEbayPriceInventorySync();
      await checkScheduledChannelSettlements();
      await checkScheduledSupplierReminders();
    }
    if (['all', 'orders-shopify'].includes(WORKER_LANE)) await checkScheduledShopifyOrderImport();
    if (['all', 'orders-ebay'].includes(WORKER_LANE)) {
      await checkScheduledEbayOrderImport();
      await checkScheduledEbayReturnImport();
    }
    if (['all', 'orders-temu'].includes(WORKER_LANE)) {
      await checkScheduledTemuOrderImport();
      await checkScheduledTemuReturnImport();
    }
    if (['all', 'orders-tiktok'].includes(WORKER_LANE)) await dataplus.checkTikTokSchedule().catch(error => console.error(error.message));
    job = await postgres.claimQueuedOperationJob({ workerId: WORKER_ID, tasks: SUPPORTED_TASKS, lane: WORKER_LANE });
  }
  if (!job) return false;
  await writeHeartbeat("running", job, true);
  console.log(`[${WORKER_ID}] claimed ${job.id} (${job.workerTask})`);
  process.send?.({ type: "dataplus-worker-claimed", jobId: job.id, task: job.workerTask, workerId: WORKER_ID, lane: WORKER_LANE });
  const timer = setInterval(() => writeHeartbeat('running', job).catch(error => console.error(error.message)), HEARTBEAT_MS);
  try {
    await runJob(job);
    console.log(`[${WORKER_ID}] finished ${job.id}`);
  } catch (error) {
    console.error(`[${WORKER_ID}] failed ${job.id}:`, error.message || error);
    if (job.workerTask === "product-dump-import" && retryableProductDumpFailure(error)) {
      await requeueProductDumpAfterTransientFailure(job, error);
    } else if (['tiktok-orders', 'tiktok-webhook'].includes(job.workerTask)) {
      const latest = await postgres.readOperationJob(job.id).catch(() => null);
      if (latest?.autoRecoveryRequested === true) {
        const retryCount = Math.max(0, Number(latest.workerPayload?.automaticRetryCount || 0)) + 1;
        const scheduledFor = new Date(Date.now() + Math.min(5, retryCount) * 30_000).toISOString();
        await persistJob(latest, {
          status: 'queued',
          phase: 'retry_scheduled',
          scheduledFor,
          workerId: '',
          workerLane: '',
          workerLastSeenAt: '',
          finishedAt: '',
          autoRecoveryRequested: false,
          workerPayload: { ...(latest.workerPayload || {}), automaticRetryCount: retryCount },
          message: `TikTok intake watchdog retry ${retryCount} is scheduled for ${scheduledFor}. The original account and date range were retained.`,
          errors: [String(error.message || error || 'TikTok intake stalled.')]
        });
      } else {
        await persistJob(job, {
          status: /canceled|cancelled|stopped/i.test(String(error.message || "")) ? "stopped" : "failed",
          phase: "failed",
          message: error.message || "Worker job failed.",
          missingCount: 1,
          errors: [error.message || "Worker job failed."],
          finishedAt: new Date().toISOString()
        });
      }
    } else {
      await persistJob(job, {
        status: /canceled|cancelled|stopped/i.test(String(error.message || "")) ? "stopped" : "failed",
        phase: "failed",
        message: error.message || "Worker job failed.",
        missingCount: 1,
        errors: [error.message || "Worker job failed."],
        finishedAt: new Date().toISOString()
      });
    }
  }
  const supervisorNotified = await sendSupervisorMessage({ type: "dataplus-worker-job-finished", jobId: job.id, task: job.workerTask, workerId: WORKER_ID, lane: WORKER_LANE });
  if (supervisorNotified || !EXIT_AFTER_JOB) {
    await drainAfterJob("fulfillment projection drain", dataplus.drainFulfillmentConsoleProjectionPatches);
    await drainAfterJob("channel activity log drain", dataplus.drainChannelApiLogWrites);
  } else {
    console.warn(`[${WORKER_ID}] supervisor completion acknowledgement timed out; skipping deferred drains before disposable child exit.`);
  }
  clearInterval(timer);
  const completedMemory = process.memoryUsage();
  if (WORKER_RECYCLE_RSS_BYTES > 0 && completedMemory.rss >= WORKER_RECYCLE_RSS_BYTES) {
    console.warn(`[${WORKER_ID}] recycling after ${job.id}: RSS ${Math.round(completedMemory.rss / 1024 / 1024)} MB exceeded the ${Math.round(WORKER_RECYCLE_RSS_BYTES / 1024 / 1024)} MB post-job budget.`);
    await writeHeartbeat("restarting", null, true).catch(() => {});
    laneOwnership?.release(true);
    await postgres.closePool().catch(() => {});
    process.exit(0);
  }
  await writeHeartbeat("idle", null, true);
  process.send?.({ type: "dataplus-worker-completed", jobId: job.id, task: job.workerTask, workerId: WORKER_ID, lane: WORKER_LANE });
  return true;
}

async function checkScheduledFulfillmentRateRefresh() {
  if (!['all', 'background'].includes(WORKER_LANE)) return;
  if (fulfillmentRateScheduleRunning || Date.now() - lastFulfillmentRateScheduleCheckAt < 60_000) return;
  lastFulfillmentRateScheduleCheckAt = Date.now();
  fulfillmentRateScheduleRunning = true;
  try {
    await dataplus.queueScheduledFulfillmentRateRefreshJob();
  } catch (error) {
    console.error(error.message);
  } finally {
    fulfillmentRateScheduleRunning = false;
  }
}

async function main() {
  if (!postgres.isPostgresEnabled()) throw new Error("DATABASE_URL is required for the worker.");
  const laneLock = await postgres.getPool().connect();
  laneOwnership = laneLock;
  laneLock.on('error', error => { console.error('Worker ownership lost', error.message); process.exit(1); });
  const owned = await laneLock.query('select pg_try_advisory_lock(hashtext($1)) as owned', ['dataplus-worker-lane:' + WORKER_LANE]);
  if (!owned.rows[0].owned) throw new Error('A worker already owns lane ' + WORKER_LANE);
  const modeLock = WORKER_LANE === 'all' ? 'pg_try_advisory_lock' : 'pg_try_advisory_lock_shared';
  const modeOwned = await laneLock.query(`select ${modeLock}(hashtext($1)) as owned`, ['dataplus-worker-mode']);
  if (!modeOwned.rows[0].owned) throw new Error('Cannot mix legacy and split workers');
  const recovery = (WORKER_LANE.startsWith('orders-') || WORKER_LANE === 'background') ? {terminated: 0} : await postgres.terminateStaleSupplierCoverageQueries({ minimumAgeMinutes: 10 });
  if (recovery.terminated) {
    console.warn(`[${WORKER_ID}] terminated ${recovery.terminated} stale supplier-index session(s): ${recovery.pids.join(", ")}`);
  }
  await postgres.initDatabase();
  if (["all", "orders-tiktok", "orders-tiktok-returns", "orders-tiktok-webhook"].includes(WORKER_LANE)) {
    const workerTasks = WORKER_LANE === 'orders-tiktok-webhook'
      ? ['tiktok-webhook']
      : WORKER_LANE === 'orders-tiktok-returns'
        ? ['tiktok-returns']
        : ['tiktok-orders', 'tiktok-order-identity-repair'];
    const recovered = await postgres.recoverInterruptedTikTokOrderJobs({ workerId: WORKER_ID, workerTasks });
    for (const job of recovered) {
      console.warn(`[${WORKER_ID}] requeued interrupted TikTok order job ${job.jobId} from ${job.previousWorkerId || "the previous worker"} (recovery ${job.recoveryCount}).`);
    }
    if (["all", "orders-tiktok", "orders-tiktok-webhook"].includes(WORKER_LANE)) {
      const compacted = await postgres.compactQueuedTikTokOrderJobs();
      for (const group of compacted.filter((entry) => entry.duplicateJobIds.length)) {
        const scope = group.workerTask === 'tiktok-webhook'
          ? 'pending webhook events'
          : `${group.historicalBackfill ? "historical" : "current"} range ${group.startDate} through ${group.endDate}`;
        console.warn(`[${WORKER_ID}] consolidated ${group.duplicateJobIds.length + 1} TikTok sync jobs into ${group.keeperJobId}; ${scope}.`);
      }
    }
  }
  await writeHeartbeat("starting", null, true);
  console.log(`[${WORKER_ID}] started. Supported tasks: ${SUPPORTED_TASKS.join(", ")}`);
  await checkScheduledFulfillmentRateRefresh();
  await checkScheduledSupplierCoverageRefresh(true).catch((error) => console.error("Supplier coverage schedule check failed:", error.message || error));
  if (!RUN_ONCE && ['all', 'background'].includes(WORKER_LANE)) {
    const fulfillmentRateScheduleTimer = setInterval(() => void checkScheduledFulfillmentRateRefresh(), 60_000);
    fulfillmentRateScheduleTimer.unref?.();
    const supplierCoverageScheduleTimer = setInterval(() => {
      void checkScheduledSupplierCoverageRefresh().catch((error) => console.error("Supplier coverage schedule check failed:", error.message || error));
    }, 60_000);
    supplierCoverageScheduleTimer.unref?.();
  }
  do {
    const worked = await tick();
    if (RUN_ONCE || (EXIT_AFTER_JOB && worked)) break;
    if (!worked) await sleep(POLL_MS);
  } while (true);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    if (RUN_ONCE || EXIT_AFTER_JOB) {
      // The supervisor immediately replaces disposable children after each job.
      // Keep the lane online during that handoff so health checks do not report a
      // false outage between the old child's exit and the new child's startup.
      await writeHeartbeat(EXIT_AFTER_JOB && SUPERVISED ? "restarting" : "stopped", null, true).catch(() => {});
      laneOwnership?.release(true);
      await postgres.closePool();
    }
  });
