const fs = require("fs");
const path = require("path");
const https = require("https");
const crypto = require("crypto");
const { Pool } = require("pg");
const { productIsMasterInactive } = require("../lib/product-selling-status");
const { productChannelInactive } = require("../lib/channel-selling-status");
const { replenishableSafeguard, resolveReplenishableInventory } = require("../lib/replenishable-inventory");
const { recordProductChannelSync } = require("../lib/product-channel-sync");

const ROOT = path.join(__dirname, "..");
const ENV_FILE = path.join(ROOT, ".env");
const OUTPUT_DIR = path.join(ROOT, "outputs", "shopify-inventory");

function loadLocalEnv() {
  if (!fs.existsSync(ENV_FILE)) return;
  for (const line of fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function argValue(name, fallback = "") {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  if (match) return match.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1] && !process.argv[index + 1].startsWith("--")) return process.argv[index + 1];
  return fallback;
}

function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

function numberValue(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function booleanValue(value) {
  return value === true || ["true", "yes", "y", "1"].includes(String(value ?? "").trim().toLowerCase());
}

function textValue(value = "") {
  return String(value ?? "").trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const graphqlRetryStats = {
  requests: 0,
  retries: 0,
  throttles: 0,
  transientErrors: 0,
  totalWaitMs: 0
};

function retryAfterMs(value = "") {
  const text = textValue(value);
  if (!text) return 0;
  const seconds = Number(text);
  if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds * 1000));
  const dateMs = new Date(text).getTime();
  return Number.isFinite(dateMs) ? Math.max(0, dateMs - Date.now()) : 0;
}

function throttleWaitMs(data = {}, attempt = 1) {
  const cost = data.extensions?.cost || {};
  const requested = Math.max(1, numberValue(cost.requestedQueryCost, 1));
  const available = Math.max(0, numberValue(cost.throttleStatus?.currentlyAvailable, 0));
  const restoreRate = Math.max(1, numberValue(cost.throttleStatus?.restoreRate, 50));
  const calculated = Math.ceil((Math.max(0, requested - available) / restoreRate) * 1000) + 250;
  return Math.max(1000, calculated, Math.min(30000, 750 * (2 ** Math.max(0, attempt - 1))));
}

function isTransientGraphqlError(error = {}) {
  const statusCode = Number(error.statusCode || 0);
  const code = textValue(error.code).toUpperCase();
  return error.shopifyThrottle === true
    || statusCode === 429
    || [500, 502, 503, 504].includes(statusCode)
    || ["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "ECONNREFUSED"].includes(code)
    || /socket hang up|network|timed?\s*out/i.test(textValue(error.message));
}

function normalizeGid(value = "", type = "") {
  const text = textValue(value);
  if (!text) return "";
  if (text.startsWith("gid://")) return text;
  const id = text.match(/(\d+)$/)?.[1] || "";
  return id && type ? `gid://shopify/${type}/${id}` : text;
}

function productUomQty(item = {}) {
  const policy = require('../lib/vendor-selling-units').sellingUnits(item.safetyVendor || {}, item);
  if (policy.explicit) return policy.sourceQty || 1;
  const qty = numberValue(item.uom_qty ?? item.uomQty ?? item.minQuantity ?? item.quantityIncrements, 1);
  return qty > 1 ? Math.floor(qty) : 1;
}

function variantSku(baseSku = "", suffix = "EA") {
  const sku = textValue(baseSku);
  return sku && !sku.toUpperCase().endsWith(`-${suffix}`) ? `${sku}-${suffix}` : sku;
}

function channelSellableQuantity(quantity = 0, options = {}, item = {}, skipSafety = false) {
  const mode = textValue(options.inventoryMode || "pooled").toLowerCase();
  if (mode === "disabled") return 0;
  const maximum = Math.max(0, Math.floor(numberValue(options.maxSellableQty, 0)));
  if (skipSafety) {
    const target = Math.max(0, Math.floor(numberValue(quantity, 0)));
    return maximum > 0 ? Math.min(target, maximum) : target;
  }
  const safety = skipSafety ? { quantity: 0, source: 'replenishable' } : require('../lib/inventory-safety').resolveInventorySafety(item, item.safetyVendor, options.safetyQty || 0);
  if (mode === "fixed") return Math.max(0, Math.floor(numberValue(options.fixedQty, 0)) - (safety.source === 'vendor' ? safety.quantity : 0));
  const safetyQty = safety.quantity;
  const allocationPercent = Math.max(0, Math.min(100, numberValue(options.allocationPercent, 100)));
  let sellable = Math.max(0, Math.floor(numberValue(quantity, 0)) - safetyQty);
  sellable = Math.floor(sellable * (allocationPercent / 100));
  if (maximum > 0) sellable = Math.min(sellable, maximum);
  return sellable;
}

function productShippingDimensionValue(item = {}, camelKey = "", snakeKey = "") {
  return numberValue(item[camelKey] ?? item[snakeKey] ?? 0, 0);
}

function calculateDimensionalWeight(item = {}) {
  const length = productShippingDimensionValue(item, "packageLength", "package_length");
  const width = productShippingDimensionValue(item, "packageWidth", "package_width");
  const height = productShippingDimensionValue(item, "packageHeight", "package_height");
  if (!(length > 0 && width > 0 && height > 0)) return 0;
  return Math.round(((length * width * height) / 139) * 1000) / 1000;
}

function productHasShippingMeasurements(item = {}) {
  return [
    ["packageLength", "package_length"],
    ["packageWidth", "package_width"],
    ["packageHeight", "package_height"],
    ["packageWeight", "package_weight"],
    ["itemLength", "item_length"],
    ["itemWidth", "item_width"],
    ["itemHeight", "item_height"],
    ["itemWeight", "item_weight"]
  ].some(([camelKey, snakeKey]) => productShippingDimensionValue(item, camelKey, snakeKey) > 0);
}

function productShippingClassification(item = {}) {
  return require("../server").productShippingClassification(item);
}

function channelShippingRestriction(item = {}, options = {}) {
  if (options.shippingRestrictionGateEnabled === false) return { blocked: false, reason: "", shippingClass: "", dimensionalWeight: 0 };
  const classification = productShippingClassification(item);
  if (classification.shippingClass === "missing_measurements") {
    const blocked = options.shippingRestrictMissingMeasurementsInventory === true;
    return { blocked, reason: blocked ? "Shipping measurements are missing." : "", shippingClass: "missing_measurements", dimensionalWeight: 0 };
  }
  const blocked = classification.shippingClass === "ltl" && options.shippingRestrictLtlInventory !== false;
  return { ...classification, blocked, reason: blocked ? classification.shippingClassReason : "" };
}

function baseSkuCandidates(item = {}) {
  return [...new Set([item.sku, item.vendor_sku, item.vendorSku, item.mfr_part_number, item.mfrPartNumber]
    .map(textValue)
    .filter(Boolean))];
}

function parseShopifyPackVariantSku(sku = "", bases = []) {
  const text = textValue(sku);
  if (!text) return null;
  for (const base of bases) {
    const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = text.match(new RegExp(`^${escaped}-(\\d+)PC$`, "i"));
    if (match) {
      const qty = Math.floor(numberValue(match[1], 0));
      if (qty > 1) return { baseSku: base, uomQty: qty };
    }
  }
  return null;
}

function supplierUnitQuantity(row, item) {
  const { sellingUnits, permitsUnit } = require('../lib/vendor-selling-units');
  const policy = sellingUnits(item.safetyVendor || {}, { ...item, uomQty: productUomQty(item) });
  return policy.explicit && !permitsUnit(policy, row.uomQty) ? { ...row, quantity: 0, supplierUnitBlocked: true } : row;
}

function expectedVariantQuantities(item = {}, options = {}) {
  const baseSku = baseSkuCandidates(item)[0] || "";
  const shippingRestriction = channelShippingRestriction(item, options);
  const blockedByShipping = productIsMasterInactive(item) || productChannelInactive(item, 'shopify') || shippingRestriction.blocked === true || item.supplier_retired === true || booleanValue(item.to_be_discontinued ?? item.toBeDiscontinued ?? item.discontinued);
  const replenishable = resolveReplenishableInventory(item, item.safetyVendor, options.defaultReplenishableQty ?? 1, { channel: 'shopify' });
  const replenishableGuard = replenishable.enabled ? replenishableSafeguard(item, item.safetyVendor, options) : { suspended: false };
  const stock = Math.max(0, Math.floor(numberValue(item.source_qty ?? item.qty, 0)));
  const reserved = Math.max(0, Math.floor(numberValue(item.reserved, 0)));
  const availableEach = blockedByShipping || replenishableGuard.suspended ? 0 : channelSellableQuantity(replenishable.enabled ? replenishable.quantity : Math.max(0, stock - reserved), options, item, replenishable.enabled);
  const uomQty = productUomQty(item);
  if (!baseSku) return [];
  if (uomQty <= 1) return [supplierUnitQuantity({ sku: baseSku, quantity: availableEach, role: "each", uomQty: 1 }, item)];
  const packQuantity = options.packMode === "divide" ? Math.floor(availableEach / uomQty) : availableEach;
  return [
    { sku: variantSku(baseSku, `${uomQty}PC`), quantity: packQuantity, role: "pack", uomQty },
    { sku: baseSku, quantity: availableEach, role: "each", uomQty: 1 }
  ].map(row => supplierUnitQuantity(row, item));
}

function expectedVariantQuantitiesForShopify(item = {}, variants = [], options = {}) {
  const bases = baseSkuCandidates(item);
  const shippingRestriction = channelShippingRestriction(item, options);
  const blockedByShipping = productIsMasterInactive(item) || productChannelInactive(item, 'shopify') || shippingRestriction.blocked === true || item.supplier_retired === true || booleanValue(item.to_be_discontinued ?? item.toBeDiscontinued ?? item.discontinued);
  const replenishable = resolveReplenishableInventory(item, item.safetyVendor, options.defaultReplenishableQty ?? 1, { channel: 'shopify' });
  const replenishableGuard = replenishable.enabled ? replenishableSafeguard(item, item.safetyVendor, options) : { suspended: false };
  const stock = Math.max(0, Math.floor(numberValue(item.source_qty ?? item.qty, 0)));
  const reserved = Math.max(0, Math.floor(numberValue(item.reserved, 0)));
  const availableEach = blockedByShipping || replenishableGuard.suspended ? 0 : channelSellableQuantity(replenishable.enabled ? replenishable.quantity : Math.max(0, stock - reserved), options, item, replenishable.enabled);
  const bySku = new Map((variants || []).map((variant) => [textValue(variant.sku).toLowerCase(), variant]));
  const expected = expectedVariantQuantities(item, options);
  const matchedExpected = expected.filter((row) => bySku.has(textValue(row.sku).toLowerCase()));
  const expectedPackMatched = matchedExpected.some((row) => row.role === "pack");
  const shopifyPackRows = (variants || [])
    .map((variant) => ({ variant, pack: parseShopifyPackVariantSku(variant.sku, bases) }))
    .filter((row) => row.pack)
    .map((row) => {
      const packQuantity = options.packMode === "divide" ? Math.floor(availableEach / row.pack.uomQty) : availableEach;
      return {
        sku: textValue(row.variant.sku),
        quantity: packQuantity,
        role: "pack",
        uomQty: row.pack.uomQty,
        matchedFromShopify: true
      };
    });
  const rows = expectedPackMatched ? matchedExpected : [...matchedExpected, ...shopifyPackRows];
  for (const row of expected) {
    if (row.role !== "each") continue;
    if (bySku.has(textValue(row.sku).toLowerCase()) && !rows.some((existing) => textValue(existing.sku).toLowerCase() === textValue(row.sku).toLowerCase())) rows.push(row);
  }
  const seen = new Set();
  return rows.filter((row) => {
    const key = textValue(row.sku).toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(row => supplierUnitQuantity(row, item));
}

function requestJson(options, payload = null) {
  return new Promise((resolve, reject) => {
    const body = payload ? JSON.stringify(payload) : "";
    const req = https.request({
      ...options,
      headers: {
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {}),
        ...(options.headers || {})
      }
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let data = {};
        try {
          data = text ? JSON.parse(text) : {};
        } catch {
          const error = new Error(`Non-JSON response (${res.statusCode}) from ${options.path}`);
          error.statusCode = Number(res.statusCode || 0);
          error.retryAfterMs = retryAfterMs(res.headers?.["retry-after"]);
          return reject(error);
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          const error = new Error(`HTTP ${res.statusCode} from ${options.path}: ${text.slice(0, 500)}`);
          error.statusCode = Number(res.statusCode || 0);
          error.retryAfterMs = retryAfterMs(res.headers?.["retry-after"]);
          error.responseData = data;
          return reject(error);
        }
        resolve(data);
      });
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function shopifyAccessToken() {
  const shop = process.env.SHOPIFY_STORE_DOMAIN;
  const clientId = process.env.SHOPIFY_CLIENT_ID;
  const clientSecret = process.env.SHOPIFY_CLIENT_SECRET;
  if (shop && clientId && clientSecret) return shopifyToken();
  if (process.env.SHOPIFY_ADMIN_ACCESS_TOKEN) return process.env.SHOPIFY_ADMIN_ACCESS_TOKEN;
  throw new Error("Shopify credentials are not configured.");
}

function requestJsonRaw(options, body = "") {
  return new Promise((resolve, reject) => {
    const req = https.request({
      ...options,
      headers: {
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(body) } : {}),
        ...(options.headers || {})
      }
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let data = {};
        try {
          data = text ? JSON.parse(text) : {};
        } catch {
          return reject(new Error(`Non-JSON response (${res.statusCode}) from ${options.path}`));
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          return reject(new Error(`HTTP ${res.statusCode} from ${options.path}: ${text.slice(0, 500)}`));
        }
        resolve(data);
      });
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function shopifyToken() {
  const shop = process.env.SHOPIFY_STORE_DOMAIN;
  const clientId = process.env.SHOPIFY_CLIENT_ID;
  const clientSecret = process.env.SHOPIFY_CLIENT_SECRET;
  if (!shop) throw new Error("SHOPIFY_STORE_DOMAIN is not configured.");
  if (!clientId || !clientSecret) {
    if (process.env.SHOPIFY_ADMIN_ACCESS_TOKEN) return process.env.SHOPIFY_ADMIN_ACCESS_TOKEN;
    throw new Error("Shopify credentials are not configured.");
  }
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret
  }).toString();
  const data = await requestJsonRaw({
    hostname: shop,
    path: "/admin/oauth/access_token",
    method: "POST"
  }, body);
  if (!data.access_token) throw new Error("Shopify token response did not include access_token.");
  return data.access_token;
}

async function graphql(query, variables = {}, token) {
  const shop = process.env.SHOPIFY_STORE_DOMAIN;
  const version = process.env.SHOPIFY_ADMIN_API_VERSION || "2026-04";
  const maxAttempts = Math.max(1, Math.min(10, numberValue(process.env.SHOPIFY_GRAPHQL_MAX_ATTEMPTS, 6)));
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    graphqlRetryStats.requests += 1;
    try {
      const data = await requestJson({
        hostname: shop,
        path: `/admin/api/${encodeURIComponent(version)}/graphql.json`,
        method: "POST",
        headers: { "X-Shopify-Access-Token": token }
      }, { query, variables });
      if (Array.isArray(data.errors) && data.errors.length) {
        const error = new Error(`Shopify GraphQL error: ${JSON.stringify(data.errors).slice(0, 1000)}`);
        error.shopifyThrottle = data.errors.some((entry) => textValue(entry?.extensions?.code).toUpperCase() === "THROTTLED");
        error.retryAfterMs = error.shopifyThrottle ? throttleWaitMs(data, attempt) : 0;
        throw error;
      }
      return data.data || {};
    } catch (error) {
      lastError = error;
      if (!isTransientGraphqlError(error) || attempt >= maxAttempts) throw error;
      const throttled = error.shopifyThrottle === true || Number(error.statusCode || 0) === 429;
      const baseWait = Math.max(
        numberValue(error.retryAfterMs, 0),
        Math.min(30000, 750 * (2 ** Math.max(0, attempt - 1)))
      );
      const waitMs = Math.min(30000, baseWait + Math.floor(Math.random() * 250));
      graphqlRetryStats.retries += 1;
      graphqlRetryStats.totalWaitMs += waitMs;
      if (throttled) graphqlRetryStats.throttles += 1;
      else graphqlRetryStats.transientErrors += 1;
      process.stderr.write(`Shopify ${throttled ? "throttled" : "request failed"}; retry ${attempt}/${maxAttempts - 1} in ${waitMs}ms.\n`);
      await sleep(waitMs);
    }
  }
  throw lastError || new Error("Shopify GraphQL request failed.");
}

async function fetchLocations(token) {
  const query = `
    query DataPlusLocations {
      locations(first: 50) {
        nodes { id name isActive fulfillsOnlineOrders }
      }
    }
  `;
  const data = await graphql(query, {}, token);
  return data.locations?.nodes || [];
}

function availableAtLocation(variant = {}) {
  const quantities = variant.inventoryItem?.inventoryLevel?.quantities || [];
  const available = quantities.find((quantity) => quantity.name === "available");
  return numberValue(available?.quantity, 0);
}

async function fetchProductVariants(productId, locationId, token) {
  const query = `
    query DataPlusProductVariants($id: ID!, $locationId: ID!) {
      node(id: $id) {
        ... on Product {
          id
          variants(first: 100) {
            nodes {
              id
              sku
              inventoryQuantity
              inventoryItem {
                id
                tracked
                inventoryLevel(locationId: $locationId) {
                  quantities(names: ["available"]) { name quantity }
                }
              }
            }
          }
        }
      }
    }
  `;
  const data = await graphql(query, { id: productId, locationId }, token);
  return data.node?.variants?.nodes || [];
}

async function fetchProductsVariants(productIds, locationId, token) {
  const ids = [...new Set(productIds.map((id) => normalizeGid(id, "Product")).filter(Boolean))];
  if (!ids.length) return new Map();
  const query = `
    query DataPlusProductVariantsBatch($ids: [ID!]!, $locationId: ID!) {
      nodes(ids: $ids) {
        ... on Product {
          id
          variants(first: 100) {
            nodes {
              id
              sku
              inventoryQuantity
              inventoryItem {
                id
                tracked
                inventoryLevel(locationId: $locationId) {
                  quantities(names: ["available"]) { name quantity }
                }
              }
            }
          }
        }
      }
    }
  `;
  const data = await graphql(query, { ids, locationId }, token);
  const map = new Map();
  for (const node of data.nodes || []) {
    if (node?.id) map.set(node.id, node.variants?.nodes || []);
  }
  return map;
}

async function fetchProductInventoryLevels(productId, token) {
  const query = `
    query DataPlusProductInventoryLevels($id: ID!) {
      node(id: $id) {
        ... on Product {
          id
          variants(first: 100) {
            nodes {
              id
              sku
              inventoryQuantity
              inventoryItem {
                id
                tracked
                inventoryLevels(first: 100) {
                  nodes {
                    location { id name isActive fulfillsOnlineOrders }
                    quantities(names: ["available"]) { name quantity }
                  }
                }
              }
            }
          }
        }
      }
    }
  `;
  const data = await graphql(query, { id: productId }, token);
  return (data.node?.variants?.nodes || []).map((variant) => ({
    sku: textValue(variant.sku),
    variantId: variant.id || "",
    inventoryItemId: variant.inventoryItem?.id || "",
    inventoryQuantity: numberValue(variant.inventoryQuantity, 0),
    tracked: variant.inventoryItem?.tracked !== false,
    levels: (variant.inventoryItem?.inventoryLevels?.nodes || []).map((level) => ({
      locationId: level.location?.id || "",
      locationName: level.location?.name || "",
      active: level.location?.isActive !== false,
      fulfillsOnlineOrders: level.location?.fulfillsOnlineOrders === true,
      available: numberValue((level.quantities || []).find((quantity) => quantity.name === "available")?.quantity, 0)
    }))
  }));
}

async function setInventory(batch, locationId, token, reference) {
  const query = `
    mutation DataPlusInventorySet($input: InventorySetQuantitiesInput!, $idempotencyKey: String!) {
      inventorySetQuantities(input: $input) @idempotent(key: $idempotencyKey) {
        inventoryAdjustmentGroup {
          reason
          referenceDocumentUri
          changes { name delta quantityAfterChange }
        }
        userErrors { code field message }
      }
    }
  `;
  const variables = {
    input: {
      name: "available",
      reason: "correction",
      referenceDocumentUri: reference,
      quantities: batch.map((row) => ({
        inventoryItemId: row.inventoryItemId,
        locationId,
        quantity: row.quantity,
        changeFromQuantity: null
      }))
    },
    idempotencyKey: crypto.randomUUID()
  };
  const data = await graphql(query, variables, token);
  return data.inventorySetQuantities || {};
}

async function loadLinkedProducts(limit, requestedSku = "", requestedSkus = []) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const params = [];
    const requestedList = [...new Set([
      textValue(requestedSku),
      ...(Array.isArray(requestedSkus) ? requestedSkus : [])
    ].map(textValue).filter(Boolean))];
    const skuSql = requestedList.length === 1
      ? `and (
          lower(p.sku) = lower($${params.push(requestedList[0])})
          or lower(coalesce(p.vendor_sku, '')) = lower($${params.length})
        )`
      : requestedList.length > 1
        ? `and (
          lower(p.sku) = any($${params.push(requestedList.map((sku) => sku.toLowerCase()))})
          or lower(coalesce(p.vendor_sku, '')) = any($${params.length})
        )`
      : "";
    const limitSql = limit > 0 ? `limit $${params.push(limit)}` : "";
    const result = await pool.query(`
      select
        p.product_id,
        p.active,
        p.raw->>'status' as status,
        coalesce(p.raw->'channelSellingStatus', '{}'::jsonb) as "channelSellingStatus",
        p.supplier,
        p.supplier_code,
        p.raw->'supplierRetirement' as supplier_retirement,
        p.raw->>'vendorId' as primary_vendor_id,
        coalesce(p.raw->'bypassSafetyQty', 'false'::jsonb) as "bypassSafetyQty",
        p.sku,
        p.vendor_sku,
        p.mfr_part_number,
        coalesce(vci.qty, p.qty, 0) as source_qty,
        coalesce(p.raw->>'reserved', '0') as reserved,
        coalesce(p.raw->>'replenishableUseVendorRules', 'false') as replenishable_use_vendor_rules,
        coalesce(p.raw->>'replenishable', 'false') as replenishable,
        coalesce(p.raw->>'replenishableQtyUseVendorDefault', 'false') as replenishable_qty_use_vendor_default,
        coalesce(p.raw->>'replenishableQty', '0') as replenishable_qty,
        coalesce(vci.uom, p.uom, p.raw->>'uom', '') as uom,
        coalesce(vci.uom_qty::text, p.uom_qty::text, p.raw->>'uomQty', p.raw->>'uom_qty', '1') as uom_qty,
        coalesce(p.raw->>'minQuantity', p.raw->>'min_quantity', '1') as min_quantity,
        coalesce(p.raw->>'quantityIncrements', p.raw->>'quantity_increments', '1') as quantity_increments,
        coalesce(p.raw->>'shippingClass', p.raw->>'shipping_class', '') as shipping_class,
        coalesce(p.raw->>'shippingMethod', p.raw->>'shipping_method', '') as shipping_method,
        coalesce(p.raw->>'shippingClassReason', p.raw->>'shipping_class_reason', '') as shipping_class_reason,
        coalesce(p.raw->>'dimensionalWeight', p.raw->>'dimensional_weight', '0') as dimensional_weight,
        coalesce(p.raw->>'packageLength', p.raw->>'package_length', '0') as package_length,
        coalesce(p.raw->>'packageWidth', p.raw->>'package_width', '0') as package_width,
        coalesce(p.raw->>'packageHeight', p.raw->>'package_height', '0') as package_height,
        coalesce(p.raw->>'packageWeight', p.raw->>'package_weight', '0') as package_weight,
        coalesce(p.raw->>'itemLength', p.raw->>'item_length', '0') as item_length,
        coalesce(p.raw->>'itemWidth', p.raw->>'item_width', '0') as item_width,
        coalesce(p.raw->>'itemHeight', p.raw->>'item_height', '0') as item_height,
        coalesce(p.raw->>'itemWeight', p.raw->>'item_weight', '0') as item_weight,
        coalesce(sps.shopify_id, p.raw->>'shopifyId', '') as shopify_id,
        coalesce(sps.shopify_variant_id, p.raw->>'shopifyVariantId', '') as shopify_variant_id
      from products p
      left join shopify_product_statuses sps on sps.product_id = p.product_id
      left join lateral (
        select qty, uom, uom_qty
        from vendor_catalog_items
        where lower(source_sku) = lower(p.sku)
           or lower(internal_sku) = lower(p.sku)
           or lower(vendor_sku) = lower(coalesce(p.vendor_sku, p.sku))
        order by (lower(source_sku) = lower(p.sku)) desc, updated_at desc
        limit 1
      ) vci on true
      where coalesce(sps.shopify_id, p.raw->>'shopifyId', '') <> ''
      ${skuSql}
      order by p.sku
      ${limitSql}
    `, params);
    const vendors = (await pool.query("select data from entity_documents where collection='vendors'")).rows.map(r => r.data);
    const { retiredSupplier } = require('../lib/supplier-retirement');
    return result.rows.map(row => ({ ...row, safetyVendor: require('../lib/inventory-safety').safetyVendor(row, vendors), supplier_retired: !!retiredSupplier({ supplier: row.supplier, supplierCode: row.supplier_code, vendorId: row.primary_vendor_id, supplierRetirement: row.supplier_retirement }, vendors) }));
  } finally {
    await pool.end();
  }
}

async function main() {
  loadLocalEnv();
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const dryRun = hasFlag("dry-run");
  const apply = hasFlag("apply") && !dryRun;
  const limit = Math.max(0, Number(argValue("limit", "0")) || 0);
  const requestedSku = textValue(argValue("sku", ""));
  const requestedSkus = argValue("skus", "")
    .split(/[,;\s]+/)
    .map(textValue)
    .filter(Boolean);
  const requestedQuantity = argValue("quantity", "");
  const explicitQuantity = requestedQuantity === "" ? null : Math.max(0, Math.floor(numberValue(requestedQuantity, 0)));
  if (explicitQuantity !== null && !requestedSku) throw new Error("--quantity requires a targeted --sku value.");
  if (explicitQuantity !== null && requestedSkus.length > 1) throw new Error("--quantity cannot be used with --skus.");
  const explicitLocation = normalizeGid(argValue("location", ""), "Location");
  const explicitReplenishableLocation = normalizeGid(argValue("replenishable-location", ""), "Location");
  const batchSize = Math.max(1, Math.min(250, Number(argValue("batch-size", "100")) || 100));
  const packMode = ["divide", "export"].includes(argValue("pack-mode", "export")) ? argValue("pack-mode", "export") : "export";
  const quantityPolicy = {
    inventoryMode: argValue("inventory-mode", "pooled"),
    allocationPercent: numberValue(argValue("allocation-percent", "100"), 100),
    safetyQty: numberValue(argValue("safety-qty", "0"), 0),
    defaultReplenishableQty: Math.max(1, Math.floor(numberValue(argValue("default-replenishable-qty", "1"), 1))),
    replenishableSafeguardsEnabled: booleanValue(argValue("replenishable-safeguards-enabled", "true")),
    replenishableRequireFreshVendorFeed: booleanValue(argValue("replenishable-require-fresh-feed", "true")),
    replenishableFeedMaxAgeHours: Math.max(0, numberValue(argValue("replenishable-feed-max-age-hours", "36"), 36)),
    replenishableBlockVendorUnavailable: booleanValue(argValue("replenishable-block-vendor-unavailable", "true")),
    replenishableMaxDailyVelocity: Math.max(0, numberValue(argValue("replenishable-max-daily-velocity", "0"), 0)),
    maxSellableQty: numberValue(argValue("max-sellable-qty", "0"), 0),
    fixedQty: numberValue(argValue("fixed-qty", "0"), 0),
    shippingRestrictionGateEnabled: !["false", "0", "no"].includes(textValue(argValue("shipping-restriction-gate", "true")).toLowerCase()),
    shippingRestrictLtlInventory: !["false", "0", "no"].includes(textValue(argValue("shipping-restrict-ltl-inventory", "true")).toLowerCase()),
    shippingRestrictOversizeInventory: !["false", "0", "no"].includes(textValue(argValue("shipping-restrict-oversize-inventory", "true")).toLowerCase()),
    shippingRestrictMissingMeasurementsInventory: booleanValue(argValue("shipping-restrict-missing-measurements-inventory", "false"))
  };
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const reportPath = path.join(OUTPUT_DIR, `shopify-inventory-${apply ? "applied" : "dry-run"}-${timestamp}.json`);
  const token = await shopifyToken();
  const locations = await fetchLocations(token);
  const activeLocations = locations.filter((location) => location.isActive !== false);
  const locationId = explicitLocation || activeLocations[0]?.id || locations[0]?.id || "";
  if (!locationId) throw new Error("No Shopify location found for inventory update.");
  const replenishableLocationId = explicitReplenishableLocation || locationId;
  if (!locations.some((location) => location.id === replenishableLocationId && location.isActive !== false)) throw new Error("The Shopify replenishable location is missing or inactive.");

  const products = await loadLinkedProducts(limit, requestedSku, requestedSkus);
  if (explicitQuantity !== null) products.forEach((product) => { product.source_qty = explicitQuantity; });
  const report = {
    mode: apply ? "apply" : "dry-run",
    generatedAt: new Date().toISOString(),
    locationId,
    locationName: locations.find((location) => location.id === locationId)?.name || "",
    replenishableLocationId,
    replenishableLocationName: locations.find((location) => location.id === replenishableLocationId)?.name || "",
    locations: locations.map((location) => ({
      id: location.id,
      name: location.name,
      active: location.isActive !== false,
      fulfillsOnlineOrders: location.fulfillsOnlineOrders === true
    })),
    packMode,
    quantityPolicy,
    requestedSku,
    requestedSkus,
    explicitQuantity,
    productsLoaded: products.length,
    variantsPrepared: 0,
    variantsChanged: 0,
    variantsApplied: 0,
    productsMissingVariants: 0,
    productsShippingRestricted: 0,
    locationMigrationReview: 0,
    skippedUntracked: 0,
    shopifyRetryStats: graphqlRetryStats,
    errors: [],
    samples: [],
    variantInventoryLevels: []
  };

  if (requestedSku && products.length === 1) {
    try {
      report.variantInventoryLevels = await fetchProductInventoryLevels(
        normalizeGid(products[0].shopify_id, "Product"),
        token
      );
    } catch (error) {
      report.errors.push({ stage: "inventory-level-inspection", error: error.message });
    }
  }

  const updates = [];
  const missingProducts = [];
  let processed = 0;
  const productBatchSize = Math.max(1, Math.min(50, Number(argValue("product-batch-size", "35")) || 35));
  for (let productIndex = 0; productIndex < products.length; productIndex += productBatchSize) {
    const productBatch = products.slice(productIndex, productIndex + productBatchSize);
    let variantsByProduct = new Map();
    let replenishableVariantsByProduct = new Map();
    try {
      variantsByProduct = await fetchProductsVariants(productBatch.map((product) => product.shopify_id), locationId, token);
      replenishableVariantsByProduct = replenishableLocationId === locationId
        ? variantsByProduct
        : await fetchProductsVariants(productBatch.map((product) => product.shopify_id), replenishableLocationId, token);
    } catch (error) {
      report.errors.push({ batch: `${productIndex + 1}-${productIndex + productBatch.length}`, error: error.message });
      continue;
    }
    for (const product of productBatch) {
      if (!productIsMasterInactive(product) && product.supplier_retired && !booleanValue(argValue("retirement-supplier-target", "false"))) {
        report.errors.push({ sku: product.sku, error: "Retired supplier: this job is not mapped to a supplier-feed location. Physical inventory was left unchanged; review the warehouse mapping." });
        continue;
      }
      processed += 1;
      if (processed % 250 === 0) process.stderr.write(`Checked ${processed}/${products.length}; prepared ${updates.length}\r`);
      const productId = normalizeGid(product.shopify_id, "Product");
      if (!productId) continue;
      const shippingRestriction = channelShippingRestriction(product, quantityPolicy);
      if (shippingRestriction.blocked) report.productsShippingRestricted += 1;
      const replenishablePlan = resolveReplenishableInventory(product, product.safetyVendor, quantityPolicy.defaultReplenishableQty, { channel: 'shopify' });
      const productLocationId = replenishablePlan.enabled ? replenishableLocationId : locationId;
      const variants = (replenishablePlan.enabled ? replenishableVariantsByProduct : variantsByProduct).get(productId) || [];
      if (replenishableLocationId !== locationId) {
        const alternateLocationId = replenishablePlan.enabled ? locationId : replenishableLocationId;
        const alternateVariants = (replenishablePlan.enabled ? variantsByProduct : replenishableVariantsByProduct).get(productId) || [];
        if (alternateVariants.some((variant) => Math.max(0, Math.floor(availableAtLocation(variant))) > 0)) {
          report.locationMigrationReview += 1;
          report.errors.push({ sku: product.sku, locationId: alternateLocationId, error: "Inventory exists at the previous Shopify location. DataPlus did not copy or zero it automatically; review the location migration before retrying." });
          continue;
        }
      }
      const bySku = new Map(variants.map((variant) => [textValue(variant.sku).toLowerCase(), variant]));
      const expectedRows = expectedVariantQuantitiesForShopify(product, variants, { packMode, ...quantityPolicy });
      let matched = 0;
      for (const expected of expectedRows) {
        const variant = bySku.get(expected.sku.toLowerCase());
        if (!variant?.inventoryItem?.id) continue;
        matched += 1;
        if (variant.inventoryItem.tracked === false) {
          report.skippedUntracked += 1;
          if (productIsMasterInactive(product)) report.errors.push({ sku: expected.sku, error: "Master inactive: Shopify inventory tracking is disabled; zero inventory could not be applied. Enable tracking and retry." });
          continue;
        }
        const current = Math.max(0, Math.floor(availableAtLocation(variant)));
        const quantity = Math.max(0, Math.floor(numberValue(expected.quantity, 0)));
        report.variantsPrepared += 1;
        if (current === quantity) continue;
        const update = {
          sku: expected.sku,
          baseSku: product.sku,
          role: expected.role,
          uomQty: expected.uomQty,
          current,
          quantity,
          delta: quantity - current,
          shippingRestricted: shippingRestriction.blocked === true,
          shippingClass: shippingRestriction.shippingClass || product.shipping_class || "",
          shippingRestrictionReason: shippingRestriction.reason || "",
          productId,
          variantId: variant.id,
          inventoryItemId: variant.inventoryItem.id,
          locationId: productLocationId
        };
        updates.push(update);
        report.variantsChanged += 1;
        if (report.samples.length < 25) report.samples.push(update);
      }
      if (!matched) {
        report.productsMissingVariants += 1;
        missingProducts.push({
          productId: product.product_id || "",
          sku: product.sku || "",
          vendorSku: product.vendor_sku || "",
          shopifyId: productId,
          expectedSkus: expectedRows.length ? expectedRows.map((expected) => expected.sku) : expectedVariantQuantities(product, { packMode, ...quantityPolicy }).map((expected) => expected.sku),
          shopifyVariantSkus: variants.map((variant) => variant.sku).filter(Boolean)
        });
      }
    }
  }
  process.stderr.write("\n");

  if (apply && updates.length) {
    const reference = `dataplus://shopify-inventory/${new Date().toISOString().slice(0, 10)}`;
    const receiptPool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL }) : null;
    const shop = String(process.env.SHOPIFY_STORE_DOMAIN || "").trim().toLowerCase();
    const updatesByLocation = new Map();
    for (const update of updates) updatesByLocation.set(update.locationId || locationId, [...(updatesByLocation.get(update.locationId || locationId) || []), update]);
    for (const [targetLocationId, locationUpdates] of updatesByLocation) for (let index = 0; index < locationUpdates.length; index += batchSize) {
      const batch = locationUpdates.slice(index, index + batchSize);
      let result;
      try {
        result = await setInventory(batch, targetLocationId, token, reference);
      } catch (error) {
        report.errors.push({ locationId: targetLocationId, batch: `${index + 1}-${index + batch.length}`, error: error.message });
        process.stderr.write(`Inventory batch ${index + 1}-${index + batch.length} failed after retries.\n`);
        continue;
      }
      const userErrors = result.userErrors || [];
      if (userErrors.length) {
        report.errors.push(...userErrors.map((error) => ({ batch: `${index + 1}-${index + batch.length}`, error })));
      } else if (result.inventoryAdjustmentGroup) {
        report.variantsApplied += batch.length;
        const at = new Date().toISOString();
        await recordProductChannelSync(receiptPool, "shopify", shop, batch.map(row => ({
          listingKey: row.variantId, quantity: row.quantity, destination: targetLocationId, at,
        })));
      } else {
        report.errors.push({ locationId: targetLocationId, batch: `${index + 1}-${index + batch.length}`, error: "Shopify did not acknowledge the inventory update." });
      }
      process.stderr.write(`Applied ${report.variantsApplied}/${updates.length}\r`);
    }
    process.stderr.write("\n");
    await receiptPool?.end();
  }

  fs.writeFileSync(reportPath, JSON.stringify({ ...report, updates: updates.slice(0, 1000), missingProducts }, null, 2));
  console.log(JSON.stringify({ ...report, reportPath, updatesStored: Math.min(updates.length, 1000), missingProductsStored: missingProducts.length }, null, 2));
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
