const { normalizeTrackingNumber } = require("./shipping-carriers");

function normalizedStatusToken(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
}

function normalizeCarrierTrackingStatus(value) {
  const status = normalizedStatusToken(value)
  if (!status) return "awaiting_pickup"
  if (["void", "voided", "cancelled", "canceled"].includes(status)) return "voided"
  if (["delivered", "delivery_complete", "completed_delivery"].includes(status)) return "delivered"
  if (["out_for_delivery", "on_the_way", "in_transit", "intransit", "shipped", "fulfilled", "picked_up", "accepted", "carrier_accepted", "origin_scan", "departure_scan", "arrival_scan", "departed", "arrived"].includes(status)) return "in_transit"
  if (["delayed", "delivery_exception", "exception"].includes(status)) return "delayed"
  return "awaiting_pickup"
}

function carrierStatusConfirmsShipment(value) {
  return ["in_transit", "delivered"].includes(normalizeCarrierTrackingStatus(value))
}

function carrierDeliveryStatus(value) {
  const token = normalizedStatusToken(value);
  if (token === "out_for_delivery") return "out_for_delivery";
  if (["available_for_pickup", "delivery_attempted", "returned_to_sender", "return_to_sender"].includes(token)) {
    return token === "return_to_sender" ? "returned_to_sender" : token;
  }
  const normalized = normalizeCarrierTrackingStatus(token);
  if (normalized !== "awaiting_pickup") return normalized;
  return ["awaiting_pickup", "pre_transit", "label_created", "label_purchased", "label_created_not_yet_in_system"].includes(token)
    ? "awaiting_pickup" : "";
}

function recordCarrierDeliveryUpdate(shipment, status, receivedAt) {
  const confirmed = carrierDeliveryStatus(status);
  if (!confirmed) return;
  shipment.carrierDeliveryStatus = confirmed;
  shipment.carrierStatusReceivedAt = receivedAt;
}

function temuTrackingPackageSn(shipment = {}) {
  const tracking = normalizeTrackingNumber(shipment.trackingNumber);
  if (!tracking) return "";
  const rows = Array.isArray(shipment.packages) ? shipment.packages : [];
  const matching = rows.find((entry) => entry?.packageSn && normalizeTrackingNumber(entry.trackingNumber) === tracking);
  if (matching) return String(matching.packageSn).trim();
  const savedPackages = Array.isArray(shipment.packageSnList) ? shipment.packageSnList : [];
  const packages = [...new Set([shipment.packageSn, ...savedPackages]
    .map((value) => String(value || "").trim()).filter(Boolean))];
  return packages.length === 1 ? packages[0] : "";
}

function temuDeliveryUpdate(result = {}, shipment = {}, packageSn, receivedAt) {
  const tracking = normalizeTrackingNumber(shipment.trackingNumber);
  if (!packageSn || String(result.packageSn || "") !== packageSn
    || !tracking || normalizeTrackingNumber(result.trackingNum) !== tracking) return undefined;

  const statusAliases = new Map([
    ["last_mile_manifest", "awaiting_pickup"],
    ["shipping_label_created", "awaiting_pickup"],
    ["label_cancelled", "voided"],
    ["label_canceled", "voided"],
    ["last_mile_carrier_picked_up", "in_transit"],
    ["arrived_at_post_office", "in_transit"],
    ["attempted_delivery", "delivery_attempted"]
  ]);
  const receiptTime = Date.parse(receivedAt);
  if (!Number.isFinite(receiptTime)) return undefined;
  let latest;
  let latestTime = Date.parse(shipment.temuDeliveryUpdate?.eventAt) || 0;
  for (const event of Array.isArray(result.trackingInfo) ? result.trackingInfo : []) {
    const time = Number(event?.logisticsUpdatedAt) * 1000;
    if (!Number.isFinite(time) || time <= latestTime || time > receiptTime) continue;
    const text = normalizedStatusToken(event.statusText);
    const category = normalizedStatusToken(event.logisticsStatus);
    const status = statusAliases.get(text) || carrierDeliveryStatus(text)
      || statusAliases.get(category) || carrierDeliveryStatus(category);
    if (!status) continue;
    latestTime = time;
    latest = { status, eventAt: new Date(time).toISOString(), receivedAt };
  }
  return latest;
}

function shouldSyncRecoveredTracking(shipment = {}) {
  const syncStatus = String(shipment.channelSync?.status || "").trim().toLowerCase()
  return Boolean(String(shipment.trackingNumber || "").trim() && shipment.labelPrintedAt)
    && !["sent", "synced"].includes(syncStatus)
}

function walmartShipmentReadyForTrackingSync(shipment = {}) {
  const status = normalizedStatusToken(shipment.status)
  if (["label_purchased", "purchased", "fulfilled", "shipped", "completed", "delivered"].includes(status)) return true
  return carrierStatusConfirmsShipment(shipment.trackingStatus || shipment.carrierStatus)
}

function walmartShipmentNeedsTrackingSync(shipment = {}) {
  const trackingNumber = String(shipment.trackingNumber || "").trim()
  const syncStatus = normalizedStatusToken(shipment.channelSync?.status)
  return Boolean(trackingNumber)
    && walmartShipmentReadyForTrackingSync(shipment)
    && !["sent", "synced"].includes(syncStatus)
}

function veeqoRemoteTrackingStatus(remote = {}, fallback = "") {
  return String(
    remote.tracking_status
      || remote.trackingStatus
      || remote.carrier_status
      || remote.carrierStatus
      || remote.shipment_status
      || remote.shipmentStatus
      || remote.status
      || fallback
      || "label_purchased"
  ).trim()
}

module.exports = {
  carrierDeliveryStatus,
  recordCarrierDeliveryUpdate,
  temuTrackingPackageSn,
  temuDeliveryUpdate,
  carrierStatusConfirmsShipment,
  normalizeCarrierTrackingStatus,
  shouldSyncRecoveredTracking,
  walmartShipmentNeedsTrackingSync,
  walmartShipmentReadyForTrackingSync,
  veeqoRemoteTrackingStatus
}
