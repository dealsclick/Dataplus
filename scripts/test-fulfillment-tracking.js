const assert = require("assert")
const {
  carrierDeliveryStatus,
  recordCarrierDeliveryUpdate,
  carrierStatusConfirmsShipment,
  normalizeCarrierTrackingStatus,
  shouldSyncRecoveredTracking,
  walmartShipmentNeedsTrackingSync,
  walmartShipmentReadyForTrackingSync,
  veeqoRemoteTrackingStatus
} = require("../lib/fulfillment-tracking")

assert.equal(normalizeCarrierTrackingStatus("label_purchased"), "awaiting_pickup")
assert.equal(normalizeCarrierTrackingStatus("pre transit"), "awaiting_pickup")
assert.equal(normalizeCarrierTrackingStatus("in-transit"), "in_transit")
assert.equal(normalizeCarrierTrackingStatus("out for delivery"), "in_transit")
assert.equal(normalizeCarrierTrackingStatus("delivered"), "delivered")
assert.equal(normalizeCarrierTrackingStatus("cancelled"), "voided")
assert.equal(carrierStatusConfirmsShipment("label_purchased"), false)
assert.equal(carrierStatusConfirmsShipment("in_transit"), true)
assert.equal(carrierStatusConfirmsShipment("delivered"), true)
assert.equal(veeqoRemoteTrackingStatus({ tracking_status: "in_transit", status: "purchased" }), "in_transit")
assert.equal(carrierDeliveryStatus("out for delivery"), "out_for_delivery")
assert.equal(carrierDeliveryStatus("unknown"), "")
const delivery = {}
recordCarrierDeliveryUpdate(delivery, "Delivered", "2026-12-09T15:00:00Z")
recordCarrierDeliveryUpdate(delivery, "Unknown", "2026-12-09T16:00:00Z")
assert.deepEqual(delivery, { carrierDeliveryStatus: "delivered", carrierStatusReceivedAt: "2026-12-09T15:00:00Z" })
assert.equal(shouldSyncRecoveredTracking({ trackingNumber: "1Z999", labelPrintedAt: "2026-10-09T12:00:00Z", channelSync: { status: "failed" } }), true)
assert.equal(shouldSyncRecoveredTracking({ trackingNumber: "1Z999", labelPrintedAt: "", channelSync: { status: "failed" } }), false)
assert.equal(shouldSyncRecoveredTracking({ trackingNumber: "1Z999", labelPrintedAt: "2026-10-09T12:00:00Z", channelSync: { status: "sent" } }), false)
assert.equal(shouldSyncRecoveredTracking({ trackingNumber: "", labelPrintedAt: "2026-10-09T12:00:00Z", channelSync: { status: "failed" } }), false)
assert.equal(walmartShipmentReadyForTrackingSync({ status: "label_purchased", trackingStatus: "awaiting_pickup" }), true)
assert.equal(walmartShipmentReadyForTrackingSync({ status: "label_purchased", trackingStatus: "in_transit" }), true)
assert.equal(walmartShipmentReadyForTrackingSync({ status: "shipped", trackingStatus: "awaiting_pickup" }), true)
assert.equal(walmartShipmentNeedsTrackingSync({ status: "shipped", trackingNumber: "1Z999", channelSync: { status: "failed" } }), true)
assert.equal(walmartShipmentNeedsTrackingSync({ status: "delivered", trackingNumber: "1Z999", channelSync: { status: "failed" } }), true)
assert.equal(walmartShipmentNeedsTrackingSync({ status: "shipped", trackingNumber: "1Z999", channelSync: { status: "sent" } }), false)
assert.equal(walmartShipmentNeedsTrackingSync({ status: "label_purchased", trackingStatus: "awaiting_pickup", trackingNumber: "1Z999" }), true)

console.log("Fulfillment tracking tests passed.")
