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
  carrierStatusConfirmsShipment,
  normalizeCarrierTrackingStatus,
  shouldSyncRecoveredTracking,
  walmartShipmentNeedsTrackingSync,
  walmartShipmentReadyForTrackingSync,
  veeqoRemoteTrackingStatus
}
