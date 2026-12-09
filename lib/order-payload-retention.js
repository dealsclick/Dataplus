const crypto = require("crypto");
const zlib = require("zlib");
const { inferCarrierFromTracking } = require("./shipping-carriers");

const HEAVY_EXTERNAL_KEYS = new Set([
  "amount", "amountV2", "shipping", "decryptedShipping", "unshippedPackage",
  "combinedShipment", "logisticsShipmentV2", "shipmentResult", "trackingInfo",
  "labelList", "customization", "raw", "detail"
]);
const PACKAGE_KEYS = new Set([
  "packageSn", "packageSN", "package_sn", "packageNo", "packageNumber",
  "packageId", "logisticsPackageSn", "packageSnList", "packageSns"
]);
const TRACKING_KEYS = new Set([
  "trackingNumber", "trackingNo", "trackingNum", "trackingSn", "waybillNo",
  "waybillNumber", "mailNo", "shipTrackingNumber"
]);
const CARRIER_KEYS = new Set([
  "carrier", "carrierName", "shippingCarrier", "logisticsProviderName", "shippingCompanyName"
]);
const LARGE_AUDIT_KEY = /(?:raw|response|body|content|base64|labelData|documentData|fileData|payload)$/i;
const EMBEDDED_LABEL_KEY = /(?:labelContent|labelData|labelBase64|documentBase64|fileBase64|contentBase64)$/i;
const RATE_ACTIVITY_LIMIT = 20;

function scalar(value) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function collectNamedScalars(value, keys, output = new Set(), depth = 0) {
  if (!value || depth > 8) return output;
  if (Array.isArray(value)) {
    for (const entry of value) collectNamedScalars(entry, keys, output, depth + 1);
    return output;
  }
  if (typeof value !== "object") return output;
  for (const [key, entry] of Object.entries(value)) {
    if (keys.has(key)) {
      const values = Array.isArray(entry) ? entry : [entry];
      for (const value of values) {
        const text = scalar(value);
        if (text) output.add(text);
      }
    }
    if (entry && typeof entry === "object") collectNamedScalars(entry, keys, output, depth + 1);
  }
  return output;
}

function hasEmbeddedLabelPayload(value, depth = 0) {
  if (!value || depth > 8) return false;
  if (Array.isArray(value)) return value.some((entry) => hasEmbeddedLabelPayload(entry, depth + 1));
  if (typeof value !== "object") return false;
  return Object.entries(value).some(([key, entry]) => (
    EMBEDDED_LABEL_KEY.test(key) && typeof entry === "string" && entry.length > 500
  ) || hasEmbeddedLabelPayload(entry, depth + 1));
}

function makeArchive(orderId, kind, payload) {
  if (payload === undefined || payload === null) return null;
  const serialized = JSON.stringify(payload);
  if (!serialized || serialized === "{}" || serialized === "[]") return null;
  const compressed = zlib.gzipSync(Buffer.from(serialized), { level: zlib.constants.Z_BEST_SPEED });
  const sha256 = crypto.createHash("sha256").update(serialized).digest("hex");
  return {
    orderId: String(orderId || ""),
    kind,
    sha256,
    compression: "gzip",
    payload: compressed,
    originalBytes: Buffer.byteLength(serialized),
    compressedBytes: compressed.length
  };
}

function compactAuditValue(value, depth = 0) {
  if (depth > 6) return "[archived]";
  if (Array.isArray(value)) return value.slice(0, 25).map((entry) => compactAuditValue(entry, depth + 1));
  if (!value || typeof value !== "object") {
    if (typeof value === "string" && value.length > 2000) return `${value.slice(0, 500)}...[archived]`;
    return value;
  }
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
    const serializedSize = entry && typeof entry === "object" ? JSON.stringify(entry).length : String(entry || "").length;
    if (LARGE_AUDIT_KEY.test(key) && serializedSize > 1000) return [key, "[archived]"];
    return [key, compactAuditValue(entry, depth + 1)];
  }));
}

function compactOrderForStorage(order = {}) {
  const orderId = String(order.id || order.orderId || "");
  const archives = [];
  const stored = { ...order };

  if (order.external && typeof order.external === "object" && !Array.isArray(order.external)) {
    const heavy = {};
    const compact = {};
    for (const [key, value] of Object.entries(order.external)) {
      if (HEAVY_EXTERNAL_KEYS.has(key) && value !== undefined && value !== null) heavy[key] = value;
      else compact[key] = value;
    }
    const archive = makeArchive(orderId, "provider-external", heavy);
    if (archive) {
      archives.push(archive);
      const packageSnList = [...collectNamedScalars(heavy, PACKAGE_KEYS)];
      const trackingNumbers = [...collectNamedScalars(heavy, TRACKING_KEYS)];
      const carriers = [...collectNamedScalars(heavy, CARRIER_KEYS)];
      if (packageSnList.length) compact.packageSnList = packageSnList;
      if (trackingNumbers.length) compact.providerTrackingNumbers = trackingNumbers;
      if (carriers.length) compact.providerCarriers = carriers;
      compact.payloadArchive = { kind: archive.kind, sha256: archive.sha256, originalBytes: archive.originalBytes };
    }
    stored.external = compact;
  }

  stored.shipments = (Array.isArray(order.shipments) ? order.shipments : []).map((shipment, index) => {
    if (!shipment || typeof shipment !== "object") return shipment;
    const compact = { ...shipment };
    const packageRows = Array.isArray(shipment.packages) ? shipment.packages : [];
    const rawPackages = packageRows.map((entry, packageIndex) => ({ packageIndex, raw: entry?.raw })).filter((entry) => entry.raw !== undefined);
    const cold = {
      ...(shipment.raw !== undefined ? { raw: shipment.raw } : {}),
      ...(shipment.sourceSnapshot !== undefined ? { sourceSnapshot: shipment.sourceSnapshot } : {}),
      ...(rawPackages.length ? { packages: rawPackages } : {})
    };
    const archive = makeArchive(orderId, `shipment-provider:${shipment.id || index}`, cold);
    const hasLabelDocument = (Array.isArray(shipment.documents) ? shipment.documents : []).some((entry) => entry?.documentType === "shipping_label" || entry?.documentId || entry?.url);
    const preserveEmbeddedLabel = !hasLabelDocument && hasEmbeddedLabelPayload(cold);
    if (!preserveEmbeddedLabel) delete compact.raw;
    delete compact.sourceSnapshot;
    compact.packages = packageRows.map((entry) => {
      if (!entry || typeof entry !== "object") return entry;
      const next = { ...entry };
      if (!preserveEmbeddedLabel) delete next.raw;
      return next;
    });
    const packageSnList = [...new Set([
      ...(Array.isArray(shipment.packageSnList) ? shipment.packageSnList.map(String) : []),
      ...compact.packages.map((entry) => scalar(entry?.packageSn)).filter(Boolean),
      ...collectNamedScalars(cold, PACKAGE_KEYS)
    ])];
    if (packageSnList.length) compact.packageSnList = packageSnList;
    if (archive) {
      archives.push(archive);
      compact.payloadArchive = { kind: archive.kind, sha256: archive.sha256, originalBytes: archive.originalBytes };
    }
    if (preserveEmbeddedLabel) compact.payloadRetentionPending = "Extract the embedded label to an attachment before removing this provider payload.";
    return compact;
  });

  const activity = Array.isArray(order.shippingRateActivity) ? order.shippingRateActivity : [];
  const compactActivity = activity.slice(0, RATE_ACTIVITY_LIMIT).map((entry) => compactAuditValue(entry));
  const originalSize = activity.length ? Buffer.byteLength(JSON.stringify(activity)) : 0;
  const compactSize = compactActivity.length ? Buffer.byteLength(JSON.stringify(compactActivity)) : 0;
  if (activity.length > RATE_ACTIVITY_LIMIT || originalSize > compactSize + 4096) {
    const archive = makeArchive(orderId, "shipping-rate-activity", activity);
    if (archive) {
      archives.push(archive);
      stored.shippingRateActivityArchive = { kind: archive.kind, sha256: archive.sha256, originalBytes: archive.originalBytes };
    }
  }
  stored.shippingRateActivity = compactActivity;
  return { order: stored, archives };
}

function shipmentTrackingRecords(order = {}) {
  const orderId = String(order.id || order.orderId || "");
  return (Array.isArray(order.shipments) ? order.shipments : []).map((shipment, index) => {
    if (!shipment || typeof shipment !== "object") return null;
    const trackingNumber = String(shipment.trackingNumber || "").trim();
    const carrier = String(shipment.carrierName || shipment.carrier || "").trim().toLowerCase();
    const provider = String(shipment.provider || shipment.labelProvider || shipment.source || carrier || (trackingNumber ? "tracking" : "")).trim().toLowerCase();
    if (!provider) return null;
    const trackingStatus = String(shipment.trackingStatus || shipment.carrierStatus || shipment.status || "").trim().toLowerCase();
    const shipmentStatus = String(shipment.status || "").trim().toLowerCase();
    const voidStatus = String(shipment.voidStatus || "").trim().toLowerCase();
    const upsTracking = Boolean(trackingNumber && (/^1z/i.test(trackingNumber) || /\bups\b/.test(carrier) || provider === "ups" || provider === "ups_direct"));
    const uspsTracking = Boolean(trackingNumber && (inferCarrierFromTracking(trackingNumber, carrier) === "USPS" || provider === "usps" || provider === "usps_direct"));
    const checkedAt = shipment.trackingCheckedAt ? new Date(shipment.trackingCheckedAt) : null;
    const checkedMs = checkedAt && Number.isFinite(checkedAt.getTime()) ? checkedAt.getTime() : 0;
    const packageSns = [...new Set([
      ...(Array.isArray(shipment.packageSnList) ? shipment.packageSnList.map(String) : []),
      scalar(shipment.packageSn),
      ...(Array.isArray(shipment.packages) ? shipment.packages.map((entry) => scalar(entry?.packageSn)) : [])
    ].filter(Boolean))];
    const hasLabel = (Array.isArray(shipment.documents) ? shipment.documents : []).some((entry) => entry?.documentType === "shipping_label" || entry?.documentId || entry?.url);
    const complete = voidStatus === "voided" || ["delivered", "canceled", "cancelled", "void", "voided", "completed", "complete", "closed"].includes(trackingStatus)
      || ["delivered", "canceled", "cancelled", "void", "voided", "completed", "complete", "closed"].includes(shipmentStatus);
    let nextCheckAt = null;
    if (!complete && provider === "temu" && !trackingNumber && packageSns.length) {
      nextCheckAt = new Date(checkedMs + 5 * 60_000 || 0);
    } else if (!complete && (provider === "veeqo" || upsTracking || uspsTracking)) {
      nextCheckAt = new Date(checkedMs + (trackingNumber ? 3 * 60 * 60_000 : 5 * 60_000));
    } else if (!complete && provider === "temu" && packageSns.length
      && !["delivered", "voided", "returned_to_sender"].includes(shipment.temuDeliveryUpdate?.status)) {
      const shippedAt = Date.parse(shipment.shipDate || shipment.createdAt || order.createdAt);
      if (shippedAt >= Date.now() - 60 * 86_400_000) nextCheckAt = new Date(checkedMs + 24 * 60 * 60_000);
    }
    return {
      orderId,
      shipmentId: String(shipment.id || `${orderId}:shipment:${index}`),
      provider,
      shipmentStatus,
      trackingStatus,
      trackingNumber,
      trackingCheckedAt: checkedMs ? new Date(checkedMs) : null,
      trackingPendingSince: shipment.trackingPendingSince ? new Date(shipment.trackingPendingSince) : null,
      nextCheckAt,
      monitoringComplete: complete || !nextCheckAt,
      remoteShipmentId: String(shipment.remoteShipmentId || ""),
      veeqoOrderId: String(shipment.veeqoOrderId || ""),
      allocationId: String(shipment.allocationId || ""),
      veeqoShipmentId: String(shipment.veeqoShipmentId || ""),
      rateSource: String(shipment.rateSource || shipment.rawSummary?.rateSource || ""),
      voidStatus,
      packageSns,
      hasLabel
    };
  }).filter(Boolean);
}

function shipmentFinancialRecords(order = {}) {
  const orderId = String(order.id || order.orderId || "").trim();
  if (!orderId) return [];
  const shipments = Array.isArray(order.shipments) ? order.shipments : [];
  const address = order.address || order.shippingAddress || order.shipping_address || {};
  const finiteNumber = (...values) => {
    for (const value of values) {
      if (value === null || value === undefined || value === "") continue;
      const number = Number(value);
      if (Number.isFinite(number)) return number;
    }
    return null;
  };
  const timestamp = (...values) => {
    for (const value of values) {
      if (value === null || value === undefined || value === "") continue;
      const numeric = typeof value === "number" || /^\d{10,13}$/.test(String(value).trim()) ? Number(value) : NaN;
      const date = Number.isFinite(numeric)
        ? new Date(String(Math.trunc(numeric)).length <= 10 ? numeric * 1000 : numeric)
        : new Date(value);
      if (Number.isFinite(date.getTime())) return date.toISOString();
    }
    return null;
  };
  const rateActivityPackages = (Array.isArray(order.shippingRateActivity) ? order.shippingRateActivity : []).map((entry, index) => {
    const packageData = entry?.details?.package || entry?.package;
    if (!packageData || typeof packageData !== "object" || Array.isArray(packageData)) return null;
    const occurredAt = timestamp(entry.createdAt, entry.recordedAt, entry.timestamp, entry.at);
    return { packageData, occurredAt, index };
  }).filter(Boolean);
  const ratePackageForShipment = (shipment = {}) => {
    if (!rateActivityPackages.length) return null;
    const purchasedAt = timestamp(shipment.purchasedAt, shipment.labelPurchasedAt, shipment.createdAt);
    const purchasedMs = purchasedAt ? new Date(purchasedAt).getTime() : 0;
    return [...rateActivityPackages].sort((left, right) => {
      if (!purchasedMs) return left.index - right.index;
      const leftMs = left.occurredAt ? new Date(left.occurredAt).getTime() : 0;
      const rightMs = right.occurredAt ? new Date(right.occurredAt).getTime() : 0;
      const leftFuture = leftMs > purchasedMs ? 1 : 0;
      const rightFuture = rightMs > purchasedMs ? 1 : 0;
      return leftFuture - rightFuture || Math.abs(purchasedMs - leftMs) - Math.abs(purchasedMs - rightMs) || left.index - right.index;
    })[0]?.packageData || null;
  };
  const fallbackCost = shipments.length === 1 ? finiteNumber(order.shippingCost) : null;
  return shipments.map((shipment, index) => {
    if (!shipment || typeof shipment !== "object") return null;
    const shipmentId = String(shipment.id || `${orderId}:shipment:${index}`).trim();
    const selectedRate = shipment.selectedRate || shipment.rate || shipment.rawSummary?.selectedRate || {};
    const provider = String(shipment.provider || shipment.labelProvider || shipment.source || "").trim();
    const labelSource = String(provider.toLowerCase() === "temu"
      ? "temu"
      : shipment.labelSource || shipment.rateSource || shipment.rawSummary?.rateSource || provider || "").trim();
    const explicitPurchaseOrigin = String(shipment.purchaseOrigin || shipment.purchase_origin || shipment.rawSummary?.purchaseOrigin || "").trim().toLowerCase();
    const channelSource = String(order.channelSource || order.salesChannel || order.sourceChannel || order.source || "").trim();
    const localLabelSource = ["dataplus", "data plus", "local", "veeqo", "veeqo allocation", "rate shopping"]
      .includes(labelSource.toLowerCase()) || ["dataplus", "veeqo"].includes(provider.toLowerCase());
    const externalLabelSource = ["ebay", "temu", "walmart", "shopify", "outsourced", "marketplace", "channel import", "channel_import", "imported", "shipment history", "shipment_history"]
      .includes(labelSource.toLowerCase()) || ["ebay", "temu", "walmart", "shopify"].includes(provider.toLowerCase());
    const purchaseOrigin = ["dataplus", "external"].includes(explicitPurchaseOrigin)
      ? explicitPurchaseOrigin
      : localLabelSource
        ? "dataplus"
        : externalLabelSource
          ? "external"
          : "unknown";
    const importedPackageSource = channelSource || ["ebay", "temu", "walmart", "shopify"].includes(labelSource.toLowerCase());
    const defaultPackageSource = localLabelSource ? "dataplus_saved_package" : importedPackageSource ? "channel_import" : "legacy_unknown";
    const normalizePackageSource = (value, fallback) => {
      const source = String(value || "").trim().toLowerCase();
      if (!source) return fallback;
      if (source === "manual") return "dataplus_manual";
      if (source.includes("rate")) return "dataplus_rate_request";
      if (source.includes("import") || source.includes("marketplace") || source.includes("shipment_history") || source.includes("channel")) return "channel_import";
      if (source === "missing" || source.includes("incomplete")) return source;
      return "dataplus_fulfillment";
    };
    const estimatedCandidate = finiteNumber(shipment.shippingCost, shipment.labelCost, shipment.purchaseCost, shipment.cost, fallbackCost);
    const quotedCandidate = finiteNumber(shipment.quotedCost, shipment.quoteAmount, selectedRate.amount, selectedRate.cost);
    const refundedCandidate = finiteNumber(shipment.labelRefundAmount, shipment.refundedCost, 0);
    const ratePackage = ratePackageForShipment(shipment);
    const packageSources = [
      { data: shipment.package, source: normalizePackageSource(shipment.packageMeasurementSource || shipment.package?.measurementSource, defaultPackageSource) },
      { data: shipment.packageDetails, source: normalizePackageSource(shipment.packageMeasurementSource || shipment.packageDetails?.measurementSource, defaultPackageSource) },
      { data: Array.isArray(shipment.packages) ? shipment.packages[0] : null, source: normalizePackageSource(shipment.packageMeasurementSource || shipment.packages?.[0]?.measurementSource, defaultPackageSource) },
      { data: shipment, source: normalizePackageSource(shipment.packageMeasurementSource || shipment.packageSource, defaultPackageSource) },
      { data: ratePackage, source: "dataplus_rate_request" },
      { data: order.package, source: normalizePackageSource(order.packageMeasurementSource || order.package?.measurementSource, defaultPackageSource) },
      { data: order.packageDetails, source: normalizePackageSource(order.packageMeasurementSource || order.packageDetails?.measurementSource, defaultPackageSource) }
    ].filter((entry) => entry.data && typeof entry.data === "object");
    const packageValue = (entry, ...keys) => {
      for (const key of keys) {
        if (entry.data[key] === null || entry.data[key] === undefined || entry.data[key] === "") continue;
        const number = Number(entry.data[key]);
        if (Number.isFinite(number) && number > 0) return number;
      }
      return null;
    };
    const packageNumber = (...keys) => {
      for (const entry of packageSources) {
        const number = packageValue(entry, ...keys);
        if (number !== null) return number;
      }
      return null;
    };
    const completeDimensionSource = packageSources.find((entry) =>
      packageValue(entry, "length", "packageLength", "lengthInches") !== null
      && packageValue(entry, "width", "packageWidth", "widthInches") !== null
      && packageValue(entry, "height", "packageHeight", "heightInches") !== null);
    const packageDimension = (...keys) => completeDimensionSource
      ? packageValue(completeDimensionSource, ...keys)
      : packageNumber(...keys);
    return {
      orderId,
      shipmentId,
      orderNumber: String(order.orderNumber || order.displayOrderNumber || order.internalOrderNumber || ""),
      trackingNumber: String(shipment.trackingNumber || order.trackingNumber || "").trim(),
      provider,
      labelSource,
      purchaseOrigin,
      carrier: String(shipment.carrierName || shipment.carrier || order.shippingCarrier || "").trim(),
      service: String(shipment.serviceName || shipment.service || shipment.shippingService || "").trim(),
      currency: String(shipment.currency || selectedRate.currency || order.currency || "USD").trim().toUpperCase() || "USD",
      channelSource,
      destinationCity: String(address.city || address.town || "").trim(),
      destinationState: String(address.state || address.province || address.provinceCode || order.shippingState || "").trim(),
      destinationPostalCode: String(address.postalCode || address.zip || address.postcode || "").trim(),
      destinationCountry: String(address.country || address.countryCode || "US").trim().toUpperCase() || "US",
      quotedCost: quotedCandidate ?? null,
      estimatedShippingCost: estimatedCandidate ?? null,
      refundedCost: Number.isFinite(refundedCandidate) ? refundedCandidate : 0,
      billingStatus: String(shipment.billingStatus || "awaiting_invoice").trim().toLowerCase(),
      batchId: String(shipment.fulfillmentBatchId || shipment.batchId || shipment.fulfillmentBatchNumber || shipment.batchNumber || order.fulfillmentBatchId || order.batchId || "").trim(),
      printJobId: String(shipment.printJobId || shipment.printQueueId || "").trim(),
      shipmentGroupId: String(shipment.shipmentGroupId || order.shipmentGroupId || "").trim(),
      masterOrderId: String(shipment.masterOrderId || "").trim(),
      masterShipmentId: String(shipment.masterShipmentId || "").trim(),
      sharedLabel: shipment.sharedLabel === true,
      warehouseId: String(shipment.warehouseId || order.fulfillmentWarehouseId || "").trim(),
      packageWeight: packageNumber("weight", "packageWeight", "weightPounds"),
      packageLength: packageDimension("length", "packageLength", "lengthInches"),
      packageWidth: packageDimension("width", "packageWidth", "widthInches"),
      packageHeight: packageDimension("height", "packageHeight", "heightInches"),
      packageMeasurementSource: completeDimensionSource?.source || "",
      purchasedAt: timestamp(shipment.purchasedAt, shipment.labelPurchasedAt, shipment.createdAt),
      shippedAt: timestamp(shipment.shippedAt, shipment.shipDate, order.shippedAt, order.shipDate),
      voidStatus: String(shipment.voidStatus || "").trim().toLowerCase(),
      raw: shipment
    };
  }).filter(Boolean);
}

function orderShippingRevenueRecord(order = {}) {
  const orderId = String(order.id || order.orderId || "").trim();
  if (!orderId) return null;
  const finiteNumber = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };
  const explicitFields = [
    ["shippingPaid", order.shippingPaid],
    ["shippingCollected", order.shippingCollected],
    ["customerShipping", order.customerShipping],
    ["customerShippingPaid", order.customerShippingPaid]
  ];
  const explicit = explicitFields.find(([, value]) => finiteNumber(value) !== null);
  const shippingLines = Array.isArray(order.shippingLines) ? order.shippingLines : [];
  const lineAmounts = shippingLines.map((line) => finiteNumber(line?.price ?? line?.amount ?? line?.originalPrice)).filter((value) => value !== null);
  const customerShippingPaid = explicit ? finiteNumber(explicit[1]) : lineAmounts.length ? lineAmounts.reduce((sum, value) => sum + value, 0) : null;
  return {
    orderId,
    orderNumber: String(order.orderNumber || order.displayOrderNumber || order.internalOrderNumber || ""),
    channelSource: String(order.channelSource || order.salesChannel || order.sourceChannel || order.source || "").trim(),
    currency: String(order.currency || "USD").trim().toUpperCase() || "USD",
    customerShippingPaid,
    sourceField: explicit?.[0] || (lineAmounts.length ? "shippingLines" : ""),
    collectedAt: order.orderDate || order.orderedAt || order.createdAt || null,
    raw: explicit ? { field: explicit[0], value: explicit[1] } : { shippingLines }
  };
}

module.exports = { RATE_ACTIVITY_LIMIT, compactOrderForStorage, shipmentTrackingRecords, shipmentFinancialRecords, orderShippingRevenueRecord };
