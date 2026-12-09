const assert = require("assert")
const {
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

const temuShipment = {
  trackingNumber: "SPX-TEST-3333",
  packageSnList: ["other", "matched"],
  packages: [{ trackingNumber: "SPXTEST3333", packageSn: "matched" }]
}
assert.equal(temuTrackingPackageSn(temuShipment), "matched")
assert.equal(temuTrackingPackageSn({ ...temuShipment, packages: [] }), "")
const receipt = "2026-12-09T19:00:00.000Z"
const event = (statusText, logisticsStatus, date) => ({
  statusText, logisticsStatus, logisticsUpdatedAt: String(Date.parse(date) / 1000)
})
const response = { trackingNum: "spxtest3333", packageSn: "matched", trackingInfo: [
  event("Delivered", "Delivered", "2026-12-09T16:00:00Z"),
  event("Processing at Origin Facility", "Last Mile Carrier Picked up", "2026-12-08T19:00:00Z"),
  event("Out for Delivery", "Out for Delivery", "2026-12-10T19:00:00Z")
] }
const update = temuDeliveryUpdate(response, temuShipment, "matched", receipt)
assert.deepEqual(update, { status: "delivered", eventAt: "2026-12-09T16:00:00.000Z", receivedAt: receipt })
assert.equal(temuDeliveryUpdate(response, { ...temuShipment, temuDeliveryUpdate: update }, "matched", receipt), undefined)
assert.equal(temuDeliveryUpdate(response, temuShipment, "other", receipt), undefined)
assert.equal(temuDeliveryUpdate({ ...response, trackingNum: "different" }, temuShipment, "matched", receipt), undefined)
assert.equal(temuDeliveryUpdate({ ...response, trackingInfo: [
  event("Label Cancelled", "Last-Mile Manifest", "2026-12-09T17:00:00Z")
] }, temuShipment, "matched", receipt).status, "voided")

console.log("Fulfillment tracking tests passed.")
