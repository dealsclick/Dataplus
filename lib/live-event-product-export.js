const CANCELED_ORDER_STATUSES = new Set([
  "canceled",
  "cancelled",
  "rejected",
  "void",
  "voided",
  "refunded",
  "fully_refunded"
]);

const LIVE_EVENT_PRODUCT_EXPORT_COLUMNS = Object.freeze([
  "Rank",
  "Product count",
  "Canceled / refunded units",
  "Order count",
  "DataPlus SKU",
  "Imported / channel SKUs",
  "Product title",
  "Brand",
  "UPC / GTIN",
  "MPN",
  "Supplier",
  "Physical on hand",
  "Physical available",
  "Warehouse location",
  "Bin location",
  "Order statuses",
  "Catalog match"
]);

const FULFILLMENT_BATCH_PRODUCT_EXPORT_COLUMNS = Object.freeze([
  "Rank",
  "Product count",
  "Order count",
  "DataPlus SKU",
  "Batch / channel SKUs",
  "Product title",
  "Brand",
  "UPC / GTIN",
  "MPN",
  "Supplier",
  "Physical on hand",
  "Physical available",
  "Warehouse location",
  "Bin location",
  "Catalog match"
]);

function text(value) {
  return String(value ?? "").trim();
}

function identity(value) {
  return text(value).toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function normalizedStatus(value) {
  return text(value).toLowerCase().replace(/[\s-]+/g, "_") || "unknown";
}

function firstValue(values = []) {
  return values.map(text).find(Boolean) || "";
}

function uniqueValues(values = []) {
  return [...new Set(values.map(text).filter(Boolean))];
}

function orderItems(order = {}) {
  if (Array.isArray(order.items)) return order.items;
  if (Array.isArray(order.lineItems)) return order.lineItems;
  return [];
}

function lineSkuValues(line = {}) {
  return uniqueValues([
    line.catalogIdentityMatch?.catalogSku,
    line.catalogSku,
    line.productSku,
    line.mappedSku,
    line.manualSku,
    line.sku,
    line.originalSku,
    line.marketplaceSku,
    line.channelSku,
    line.merchantSku,
    line.variantSku,
    line.supplierSku,
    line.vendorSku,
    line.sourceSku
  ]);
}

function lineUpcValues(line = {}) {
  return uniqueValues([
    line.upc,
    line.upcCode,
    line.barcode,
    line.gtin,
    line.catalogIdentityMatch?.upc
  ]);
}

function lineMpnValues(line = {}) {
  return uniqueValues([
    line.mfrPartNumber,
    line.manufacturerPartNumber,
    line.mpn,
    line.manufacturerSku,
    line.catalogIdentityMatch?.manufacturerSku
  ]);
}

function productSkuValues(product = {}) {
  return uniqueValues([
    product.id,
    product.sku,
    product.vendorSku,
    product.sourceSku,
    ...(Array.isArray(product.aliases) ? product.aliases.flatMap((row) => [row.aliasSku, row.sku]) : []),
    ...(Array.isArray(product.supplierSourceSkus) ? product.supplierSourceSkus.flatMap((row) => [row.sourceSku]) : []),
    ...(Array.isArray(product.shopifyVariantSkus) ? product.shopifyVariantSkus : []),
    ...(Array.isArray(product.shadowSkus) ? product.shadowSkus.flatMap((row) => [row.shadowSku, row.merchantSku, row.marketplaceSku, row.channelSku]) : [])
  ]);
}

function productIdentifierValues(product = {}, types = []) {
  const allowed = new Set(types.map((value) => text(value).toLowerCase()));
  return uniqueValues([
    ...(Array.isArray(product.identifiers) ? product.identifiers : []),
    ...(Array.isArray(product.orderIdentifiers) ? product.orderIdentifiers : [])
  ].filter((row) => allowed.has(text(row?.type).toLowerCase())).map((row) => row?.value));
}

function productUpcValues(product = {}) {
  return uniqueValues([
    product.upc,
    product.upcCode,
    product.barcode,
    product.gtin,
    ...productIdentifierValues(product, ["upc", "gtin", "barcode", "ean"])
  ]);
}

function productMpnValues(product = {}) {
  return uniqueValues([
    product.mfrPartNumber,
    product.manufacturerPartNumber,
    product.mpn,
    product.manufacturerSku,
    ...productIdentifierValues(product, ["mpn", "manufacturer_part_number"])
  ]);
}

function addIndexValue(index, value, product) {
  const key = identity(value);
  if (!key) return;
  const candidates = index.get(key) || new Map();
  candidates.set(text(product.id || product.sku), product);
  index.set(key, candidates);
}

function buildProductIndexes(products = []) {
  const sku = new Map();
  const upc = new Map();
  const mpn = new Map();
  for (const product of products) {
    for (const value of productSkuValues(product)) addIndexValue(sku, value, product);
    for (const value of productUpcValues(product)) addIndexValue(upc, value, product);
    for (const value of productMpnValues(product)) addIndexValue(mpn, value, product);
  }
  return { sku, upc, mpn };
}

function uniqueIndexedProduct(index, values = []) {
  const matches = new Map();
  for (const value of values) {
    for (const [key, product] of index.get(identity(value)) || []) matches.set(key, product);
  }
  return matches.size === 1 ? [...matches.values()][0] : null;
}

function resolveLineProduct(line = {}, indexes = {}) {
  const explicitCatalogValues = uniqueValues([line.catalogIdentityMatch?.catalogSku, line.catalogSku]);
  return uniqueIndexedProduct(indexes.sku, explicitCatalogValues)
    || uniqueIndexedProduct(indexes.upc, lineUpcValues(line))
    || uniqueIndexedProduct(indexes.mpn, lineMpnValues(line))
    || uniqueIndexedProduct(indexes.sku, lineSkuValues(line));
}

function liveEventProductLookupKeys(orders = []) {
  return uniqueValues((Array.isArray(orders) ? orders : []).flatMap((order) => orderItems(order).flatMap((line) => [
    ...lineSkuValues(line),
    ...lineUpcValues(line),
    ...lineMpnValues(line)
  ])));
}

function orderItemsWithIndexes(order = {}) {
  return orderItems(order).map((line, index) => ({ line, index: Number(line?.lineIndex ?? index) }));
}

function fulfillmentBatchProductLines({ batchRows = [], orders = [] } = {}) {
  const orderById = new Map();
  for (const order of Array.isArray(orders) ? orders : []) {
    for (const value of [order.id, order.orderNumber, order.channelOrderNumber, order.marketplaceOrderId]) {
      const key = text(value);
      if (key) orderById.set(key, order);
    }
  }
  const seenRoutes = new Set();
  const result = [];
  for (const batchRow of Array.isArray(batchRows) ? batchRows : []) {
    const order = orderById.get(text(batchRow.orderId)) || orderById.get(text(batchRow.orderNumber));
    if (!order) continue;
    const orderKey = text(order.id || order.orderNumber || batchRow.orderId || batchRow.orderNumber);
    const indexedItems = orderItemsWithIndexes(order);
    const itemByIndex = new Map(indexedItems.map(({ line, index }) => [index, line]));
    const requestedRouteIds = new Set(uniqueValues([...(Array.isArray(batchRow.routeIds) ? batchRow.routeIds : []), batchRow.routeId]));
    const requestedSkus = new Set(uniqueValues(batchRow.skus || []).map(identity));
    const allRoutes = Array.isArray(order.fulfillmentRoutes) ? order.fulfillmentRoutes : [];
    let routes = requestedRouteIds.size
      ? allRoutes.filter((route) => requestedRouteIds.has(text(route.id)))
      : [];
    if (!routes.length && requestedSkus.size) routes = allRoutes.filter((route) => requestedSkus.has(identity(route.sku)));
    if (routes.length) {
      for (const route of routes) {
        const routeKey = `${orderKey}:${text(route.id) || identity(route.sku)}:${Number(route.lineIndex ?? -1)}`;
        if (seenRoutes.has(routeKey)) continue;
        seenRoutes.add(routeKey);
        const sourceLine = itemByIndex.get(Number(route.lineIndex)) || {};
        result.push({
          ...sourceLine,
          ...route,
          quantity: Math.max(0, Number(route.qty ?? route.quantity ?? sourceLine.quantity ?? sourceLine.qty ?? 0)),
          orderId: orderKey,
          orderNumber: text(order.orderNumber || batchRow.orderNumber),
          batchRowStatus: normalizedStatus(batchRow.status)
        });
      }
      continue;
    }
    const fallbackItems = requestedSkus.size
      ? indexedItems.filter(({ line }) => lineSkuValues(line).some((value) => requestedSkus.has(identity(value))))
      : indexedItems;
    for (const { line, index } of fallbackItems) {
      const fallbackKey = `${orderKey}:line:${index}`;
      if (seenRoutes.has(fallbackKey)) continue;
      seenRoutes.add(fallbackKey);
      result.push({
        ...line,
        quantity: Math.max(0, Number(line.quantity ?? line.qty ?? 0)),
        orderId: orderKey,
        orderNumber: text(order.orderNumber || batchRow.orderNumber),
        batchRowStatus: normalizedStatus(batchRow.status)
      });
    }
  }
  return result.filter((line) => Number(line.quantity || 0) > 0);
}

function fulfillmentBatchProductLookupKeys(lines = []) {
  return uniqueValues((Array.isArray(lines) ? lines : []).flatMap((line) => [
    ...lineSkuValues(line),
    ...lineUpcValues(line),
    ...lineMpnValues(line)
  ]));
}

function fulfillmentBatchPrimaryProductLookupKeys(lines = []) {
  return uniqueValues((Array.isArray(lines) ? lines : []).flatMap((line) => lineSkuValues(line)));
}

function fulfillmentBatchUnresolvedProductLookupKeys(lines = [], products = []) {
  const indexes = buildProductIndexes(products);
  return fulfillmentBatchProductLookupKeys((Array.isArray(lines) ? lines : []).filter((line) => !resolveLineProduct(line, indexes)));
}

function warehouseIndexes(warehouses = []) {
  const indexes = new Map();
  for (const warehouse of Array.isArray(warehouses) ? warehouses : []) {
    for (const value of [warehouse.id, warehouse.name, warehouse.code]) {
      const key = text(value).toLowerCase();
      if (key) indexes.set(key, warehouse);
    }
  }
  return indexes;
}

function resolvedWarehouse(row = {}, indexes = new Map()) {
  return indexes.get(text(row.warehouseId).toLowerCase())
    || indexes.get(text(row.warehouseName || row.warehouse).toLowerCase())
    || null;
}

function isPhysicalStockRow(row = {}, warehouse = null) {
  const sourceType = text(row.locationType || row.inventorySourceType || warehouse?.inventorySourceType).toLowerCase();
  const location = text(row.warehouseId || row.warehouseName || row.warehouse).toLowerCase();
  if (sourceType === "supplier_feed" || sourceType === "supplier" || /datawarehouse|supplier[ _-]?feed/.test(location)) return false;
  if (row.isPhysical === false || warehouse?.isPhysical === false) return false;
  return row.isPhysical === true || warehouse?.isPhysical === true || sourceType === "physical" || Boolean(location);
}

function physicalStockSummary(product = {}, warehouses = []) {
  const indexes = warehouseIndexes(warehouses);
  const inventoryRows = Array.isArray(product.warehouseStock) ? product.warehouseStock : [];
  const locationRows = Array.isArray(product.stockLocationRows) && product.stockLocationRows.length
    ? product.stockLocationRows
    : inventoryRows;
  const physicalInventory = inventoryRows.filter((row) => isPhysicalStockRow(row, resolvedWarehouse(row, indexes)));
  const physicalLocations = locationRows.filter((row) => isPhysicalStockRow(row, resolvedWarehouse(row, indexes)));
  const warehouseNames = uniqueValues(physicalLocations.map((row) => {
    const warehouse = resolvedWarehouse(row, indexes);
    return warehouse?.name || row.warehouseName || row.warehouse || row.warehouseId;
  }));
  const bins = uniqueValues(physicalLocations.map((row) => row.locationBin || row.bin || row.binLocation));
  return {
    onHand: physicalInventory.reduce((sum, row) => sum + Math.max(0, Number(row.qty ?? row.onHand ?? 0)), 0),
    available: physicalInventory.reduce((sum, row) => sum + Math.max(0, Number(row.available ?? (Number(row.qty || 0) - Number(row.reserved || 0)))), 0),
    warehouses: warehouseNames,
    bins
  };
}

function unresolvedGroupKey(line = {}) {
  const upc = lineUpcValues(line)[0];
  if (upc) return `upc:${identity(upc)}`;
  const mpn = lineMpnValues(line)[0];
  if (mpn) return `mpn:${identity(mpn)}`;
  const sku = lineSkuValues(line)[0];
  if (sku) return `sku:${identity(sku)}:${identity(line.title)}`;
  return `title:${identity(line.title) || "unknown-product"}`;
}

function resolvedGroupKey(product = {}, line = {}) {
  const upc = firstValue([...productUpcValues(product), ...lineUpcValues(line)]);
  if (upc) return `upc:${identity(upc)}`;
  const mpn = firstValue([...productMpnValues(product), ...lineMpnValues(line)]);
  if (mpn) return `mpn:${identity(mpn)}`;
  return `product:${identity(product.id || product.sku)}`;
}

function buildLiveEventProductCountRows({ orders = [], products = [], warehouses = [] } = {}) {
  const indexes = buildProductIndexes(products);
  const groups = new Map();
  for (const order of Array.isArray(orders) ? orders : []) {
    const status = normalizedStatus(order.status || order.fulfillmentStatus || order.orderStatus);
    const canceled = CANCELED_ORDER_STATUSES.has(status);
    const orderKey = text(order.id || order.orderNumber || order.marketplaceOrderId || order.externalOrderId);
    for (const line of orderItems(order)) {
      const quantity = Math.max(0, Number(line.quantity ?? line.qty ?? 0));
      if (!(quantity > 0)) continue;
      const product = resolveLineProduct(line, indexes);
      const key = product ? resolvedGroupKey(product, line) : `unresolved:${unresolvedGroupKey(line)}`;
      const current = groups.get(key) || {
        products: new Map(),
        title: text(line.title),
        activeUnits: 0,
        canceledUnits: 0,
        orderIds: new Set(),
        importedSkus: new Set(),
        statuses: new Map(),
        lineUpcs: new Set(),
        lineMpns: new Set(),
        lineWarehouses: new Set(),
        lineBins: new Set()
      };
      if (product) current.products.set(text(product.id || product.sku), product);
      if (canceled) current.canceledUnits += quantity;
      else {
        current.activeUnits += quantity;
        if (orderKey) current.orderIds.add(orderKey);
      }
      current.statuses.set(status, Number(current.statuses.get(status) || 0) + quantity);
      for (const value of lineSkuValues(line)) current.importedSkus.add(value);
      for (const value of lineUpcValues(line)) current.lineUpcs.add(value);
      for (const value of lineMpnValues(line)) current.lineMpns.add(value);
      for (const value of uniqueValues([line.warehouseName, line.fulfillmentWarehouseName, line.warehouse])) current.lineWarehouses.add(value);
      for (const value of uniqueValues([line.locationBin, line.bin, line.binLocation])) current.lineBins.add(value);
      if (!current.title && line.title) current.title = text(line.title);
      groups.set(key, current);
    }
  }

  const sorted = [...groups.values()].sort((left, right) => (
    right.activeUnits - left.activeUnits
    || right.orderIds.size - left.orderIds.size
    || text([...left.products.values()][0]?.title || left.title).localeCompare(text([...right.products.values()][0]?.title || right.title))
  ));

  return sorted.map((group, index) => {
    const products = [...group.products.values()];
    const product = products[0] || {};
    const stockRows = products.map((candidate) => physicalStockSummary(candidate, warehouses));
    const stock = {
      onHand: stockRows.reduce((sum, row) => sum + row.onHand, 0),
      available: stockRows.reduce((sum, row) => sum + row.available, 0),
      warehouses: uniqueValues(stockRows.flatMap((row) => row.warehouses)),
      bins: uniqueValues(stockRows.flatMap((row) => row.bins))
    };
    return {
      "Rank": index + 1,
      "Product count": group.activeUnits,
      "Canceled / refunded units": group.canceledUnits,
      "Order count": group.orderIds.size,
      "DataPlus SKU": uniqueValues(products.map((candidate) => candidate.sku)).sort().join(" | "),
      "Imported / channel SKUs": [...group.importedSkus].sort().join(" | "),
      "Product title": firstValue([product.title, product.marketplaceTitle, group.title]),
      "Brand": firstValue([product.brand, product.manufacturer]),
      "UPC / GTIN": firstValue([...productUpcValues(product), ...group.lineUpcs]),
      "MPN": firstValue([...productMpnValues(product), ...group.lineMpns]),
      "Supplier": uniqueValues(products.map((candidate) => candidate.supplier)).sort().join(" | "),
      "Physical on hand": stock.onHand,
      "Physical available": stock.available,
      "Warehouse location": uniqueValues([...stock.warehouses, ...group.lineWarehouses]).join(" | "),
      "Bin location": uniqueValues([...stock.bins, ...group.lineBins]).join(" | "),
      "Order statuses": [...group.statuses.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([status, units]) => `${status}: ${units}`).join(" | "),
      "Catalog match": products.length ? "Matched" : "Unresolved"
    };
  });
}

function emptyLiveEventProductCountRow() {
  return Object.fromEntries(LIVE_EVENT_PRODUCT_EXPORT_COLUMNS.map((column) => [column, ""]));
}

function buildFulfillmentBatchProductCountRows({ lines = [], products = [], warehouses = [] } = {}) {
  const orders = [...new Set((Array.isArray(lines) ? lines : []).map((line) => text(line.orderId || line.orderNumber)).filter(Boolean))]
    .map((orderId) => ({
      id: orderId,
      status: "included_in_batch",
      items: lines.filter((line) => text(line.orderId || line.orderNumber) === orderId)
    }));
  return buildLiveEventProductCountRows({ orders, products, warehouses }).map((row) => ({
    "Rank": row["Rank"],
    "Product count": row["Product count"],
    "Order count": row["Order count"],
    "DataPlus SKU": row["DataPlus SKU"],
    "Batch / channel SKUs": row["Imported / channel SKUs"],
    "Product title": row["Product title"],
    "Brand": row["Brand"],
    "UPC / GTIN": row["UPC / GTIN"],
    "MPN": row["MPN"],
    "Supplier": row["Supplier"],
    "Physical on hand": row["Physical on hand"],
    "Physical available": row["Physical available"],
    "Warehouse location": row["Warehouse location"],
    "Bin location": row["Bin location"],
    "Catalog match": row["Catalog match"]
  }));
}

function emptyFulfillmentBatchProductCountRow() {
  return Object.fromEntries(FULFILLMENT_BATCH_PRODUCT_EXPORT_COLUMNS.map((column) => [column, ""]));
}

module.exports = {
  FULFILLMENT_BATCH_PRODUCT_EXPORT_COLUMNS,
  LIVE_EVENT_PRODUCT_EXPORT_COLUMNS,
  buildFulfillmentBatchProductCountRows,
  buildLiveEventProductCountRows,
  emptyFulfillmentBatchProductCountRow,
  emptyLiveEventProductCountRow,
  fulfillmentBatchProductLines,
  fulfillmentBatchProductLookupKeys,
  fulfillmentBatchPrimaryProductLookupKeys,
  fulfillmentBatchUnresolvedProductLookupKeys,
  liveEventProductLookupKeys
};
