const { channelKey, productChannelInactive } = require("./channel-selling-status");
const { isDataWarehouseLocation, isPhysicalWarehouse } = require("./inventory-locations");
const { productIsMasterInactive } = require("./product-selling-status");

const LIVE_STATUS = /^(?:active|live|published|on_sale|online)$/i;
const INACTIVE_STATUS = /^(?:inactive|disabled|archived|draft|unpublished|ended|not_active|not_live|not_published|retired|deactivated|deleted|offline|off_sale|seller_deactivated|platform_deactivated|suspended)$/i;
const normalizeStatus = value => String(value || "").trim().replace(/[\s-]+/g, "_");
const checkedTime = (...values) => Math.max(0, ...values.map(value => Date.parse(value) || 0));

function inventorySearchSummary(product, warehouses) {
  const byWarehouse = new Map();
  for (const warehouse of Array.isArray(warehouses) ? warehouses : []) {
    for (const key of [warehouse.id, warehouse.code, warehouse.name]) {
      if (key) byWarehouse.set(String(key).toLowerCase(), warehouse);
    }
  }
  const rows = Array.isArray(product.warehouseStock) ? product.warehouseStock : [];
  let physical = null;
  let supplier = null;
  for (const row of rows) {
    if (!row) continue;
    const warehouse = byWarehouse.get(String(row.warehouseId || "").toLowerCase());
    const location = warehouse ? { ...row, ...warehouse } : row;
    const rawQty = row.available ?? row.qty;
    if (rawQty == null || String(rawQty).trim() === "") continue;
    const qty = Number(rawQty) - (row.available == null ? Number(row.reserved || 0) : 0);
    if (!Number.isFinite(qty)) continue;
    if (isDataWarehouseLocation(location) || location.locationType === "supplier_feed") supplier = (supplier ?? 0) + qty;
    else if (isPhysicalWarehouse(location)) physical = (physical ?? 0) + qty;
  }
  const aggregateOnHand = product.available ?? product.qty;
  const available = physical !== null || supplier !== null
    ? Math.max(0, physical ?? 0) + Math.max(0, supplier ?? 0)
    : aggregateOnHand == null || String(aggregateOnHand).trim() === ""
      ? null
      : Math.max(0, Number(aggregateOnHand) - (product.available == null ? Number(product.reserved || 0) : 0));
  return {
    available: Number.isFinite(available) ? available : null,
    physical: physical === null ? null : Math.max(0, physical),
    supplier: supplier === null ? null : Math.max(0, supplier),
  };
}

function listingChannelKey(value) {
  const name = String(value || "");
  return channelKey(name.replaceAll("_", " ")) || name.toLowerCase();
}

function searchChannels(product, mappings, connections) {
  const channelDirectory = new Map();
  for (const connection of connections) {
    const key = listingChannelKey(connection.name);
    if (!key) continue;
    if (!channelDirectory.has(key)) channelDirectory.set(key, { name: connection.name, accounts: new Map() });
    channelDirectory.get(key).accounts.set(String(connection.id), Boolean(connection.connected)
      && connection.settings?.channelEnabled !== false && !/^(inactive|disabled)$/i.test(connection.status || ""));
  }
  const observations = new Map();
  const listingKey = (id, accountId = "") => JSON.stringify([String(id), String(accountId || "")]);
  const native = (key, id, status, at, accountId = "") => {
    const normalized = normalizeStatus(status);
    const live = LIVE_STATUS.test(normalized);
    if (!id || (!live && !INACTIVE_STATUS.test(normalized))) return;
    if (!observations.has(key)) observations.set(key, new Map());
    const byListing = observations.get(key);
    const listing = listingKey(id, accountId);
    const time = checkedTime(at);
    const previous = byListing.get(listing);
    if (!previous || time > previous.time) byListing.set(listing, { live, time });
  };
  for (const row of [product, ...Object.values(product.shopifyVariantMatches || {})]) {
    const status = normalizeStatus(row.shopifyStatus);
    const published = row.shopifyPublished === true && (!status || LIVE_STATUS.test(status));
    native("shopify", String(row.shopifyId || row.shopifyProductId || "").split("/").pop(),
      published ? "active" : row.shopifyPublished === false || INACTIVE_STATUS.test(status) ? "inactive" : "",
      row.shopifySyncedAt || row.shopifyUpdatedAt);
  }
  const ebay = product.ebayListing || {};
  const ebayStatus = normalizeStatus(ebay.ebayStatus || ebay.status);
  native("ebay", ebay.listingId || product.ebayId,
    ebay.liveVerifiedAt && ebay.liveState === "live" && LIVE_STATUS.test(ebayStatus) ? "active"
      : ebay.liveState === "not_live" || INACTIVE_STATUS.test(ebayStatus) ? "inactive" : "", ebay.liveVerifiedAt || ebay.updatedAt);
  for (const row of Array.isArray(ebay.variants) ? ebay.variants : []) native("ebay", row.listingId, row.status, row.liveVerifiedAt || row.updatedAt);
  const temuListings = [[product.temuListing?.accountId, product.temuListing], ...Object.entries(product.temuListings || {})];
  for (const [accountId, row] of temuListings) {
    if (row) native("temu", row.goodsId || row.productId || row.listingId, row.status || row.goodsStatus, row.checkedAt || row.updatedAt, accountId);
  }
  const walmart = product.walmartListing || {};
  if (walmart.environment !== "sandbox") {
    native("walmart", walmart.itemId || walmart.sku, INACTIVE_STATUS.test(normalizeStatus(walmart.lifecycleStatus))
      || /^(DATA_ERROR|SYSTEM_ERROR)$/i.test(walmart.ingestionStatus) ? "inactive" : walmart.publishedStatus, walmart.checkedAt);
  }
  const tiktokListings = [[product.tiktokListing?.accountId, product.tiktokListing], ...Object.entries(product.tiktokListings || {})];
  for (const [accountId, row] of tiktokListings) {
    if (row && row.environment !== "sandbox") native("tiktok", row.productId || row.id, row.status, row.checkedAt || row.updatedAt, accountId);
  }
  const whatnot = product.whatnotListing || {};
  native("whatnot", whatnot.listingId || product.whatnotListingId, whatnot.status || product.whatnotStatus, whatnot.checkedAt || whatnot.updatedAt);

  const active = new Map();
  for (const [key, listings] of observations) {
    if ([...listings.values()].some(row => row.live)) active.set(key, channelDirectory.get(key)?.name || key);
  }
  for (const mapping of mappings) {
    const key = listingChannelKey(mapping.key);
    const ids = mapping.remoteIds || {};
    const remoteId = key === "ebay" ? ids.listingId : (ids.itemId || ids.productId || ids.listingId || ids.variantId);
    const id = key === "shopify" ? String(remoteId || "").split("/").pop() : remoteId;
    if (!key || !id) continue;
    const saved = observations.get(key);
    const latest = saved?.get(listingKey(id, mapping.accountId)) || saved?.get(listingKey(id));
    if (latest && !latest.live && latest.time > checkedTime(mapping.checkedAt)) continue;
    active.set(key, mapping.name || channelDirectory.get(key)?.name || key);
  }
  const catalogNames = { ebay: "eBay", shopify: "Shopify", temu: "Temu", walmart: "Walmart", tiktok: "TikTok Shop", whatnot: "Whatnot" };
  return [...active].sort((a, b) => a[1].localeCompare(b[1])).map(([key, name]) => ({
    key,
    name: catalogNames[key] || name,
    paused: productIsMasterInactive(product) || productChannelInactive(product, key)
      || (channelDirectory.has(key) && ![...channelDirectory.get(key).accounts.values()].some(Boolean)),
  }));
}

function catalogSearchSummary(product, identity = {}, { warehouses, connections = [], image = "" } = {}) {
  const sku = String(product.sku || "");
  const remoteId = identity.remoteId || "";
  return {
    sku, remoteId, image,
    name: product.shortTitle || product.title || product.marketplaceTitle || sku || "Untitled product",
    mfrPartNumber: String(product.mfrPartNumber || product.manufacturerPartNumber || product.mfr_part_number || ""),
    barcode: String(product.barcode || product.upc || product.gtin || product.upcCode || ""),
    catalogStatus: product.toBeDiscontinued === true || product.closeoutEligible === true || /^(discontinued|retired)$/i.test(product.status || "") ? "Discontinued"
      : productIsMasterInactive(product) ? "Inactive" : "",
    inventory: inventorySearchSummary(product, warehouses),
    channels: searchChannels(product, identity.listings || [], connections),
    href: product.matchLabel === "DP Remote ID" && remoteId
      ? `/products/master/${encodeURIComponent(remoteId)}`
      : `/products/${encodeURIComponent(sku)}`,
  };
}

module.exports = { catalogSearchSummary };
