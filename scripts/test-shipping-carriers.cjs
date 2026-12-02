const assert = require("node:assert/strict");
const {
  canonicalCarrierName,
  carrierTrackingUrl,
  inferCarrierFromTracking,
  isCarrierProviderPlaceholder,
  isLikelyTrackingNumber,
  normalizeShipmentCarrier,
  normalizeTrackingNumber,
  validateCarrierService,
  walmartCarrierName,
  walmartMethodCode
} = require("../lib/shipping-carriers");

assert.equal(inferCarrierFromTracking("1Z999AA10123456784"), "UPS");
assert.equal(inferCarrierFromTracking("T1234567890"), "UPS");
assert.equal(inferCarrierFromTracking("9400111899223856928499"), "USPS");
assert.equal(inferCarrierFromTracking("EC123456789US"), "USPS");
assert.equal(inferCarrierFromTracking("123456789012"), "FedEx");
assert.equal(inferCarrierFromTracking("12345678901234"), "FedEx");
assert.equal(inferCarrierFromTracking("9622085030000000000000385583760002"), "FedEx");
assert.equal(inferCarrierFromTracking("JD014600006281234567"), "DHL");
assert.equal(inferCarrierFromTracking("TBA123456789012"), "Amazon Shipping");
assert.equal(inferCarrierFromTracking("C12345678901234"), "OnTrac");
assert.equal(inferCarrierFromTracking("1LSD96I00100GVQ"), "OnTrac");
assert.equal(inferCarrierFromTracking("D12345678901234"), "OnTrac");
assert.equal(inferCarrierFromTracking("LS123456789012"), "OnTrac");
assert.equal(inferCarrierFromTracking("LX123456789012"), "OnTrac");
assert.equal(inferCarrierFromTracking("BN123456789012"), "OnTrac");
assert.equal(canonicalCarrierName("LaserShip"), "OnTrac");
assert.equal(inferCarrierFromTracking("GF6383377250020"), "GOFO");
assert.equal(inferCarrierFromTracking("GFUS01083339081733"), "GOFO");
assert.equal(inferCarrierFromTracking("SPXRIC011972611240042687"), "SpeedX");
assert.equal(inferCarrierFromTracking("GFUS01085514514306"), "GOFO");
assert.equal(inferCarrierFromTracking("SWX523010000247149463"), "SwiftX");
assert.equal(inferCarrierFromTracking("UUS6BW7070205227853"), "UniUni");
assert.equal(canonicalCarrierName("Uni Uni"), "UniUni");
assert.equal(inferCarrierFromTracking("062d7499d8f812bf3"), "Veho");
assert.equal(inferCarrierFromTracking("VH1234565CSK1W"), "Veho");
assert.equal(canonicalCarrierName("Ship Veho"), "Veho");
for (const sample of [
  "1Z999AA10123456784",
  "T1234567890",
  "9400111899223856928499",
  "EC123456789US",
  "9622085030000000000000385583760002",
  "JD014600006281234567",
  "C12345678901234",
  "1LSD96I00100GVQ",
  "D12345678901234",
  "LS123456789012",
  "LX123456789012",
  "BN123456789012",
  "TBA123456789012",
  "SPXRIC011972611240042687",
  "GFUS01085514514306",
  "SWX523010000247149463",
  "UUS6BW7070205227853",
  "062d7499d8f812bf3",
  "VH1234565CSK1W",
]) assert.equal(isLikelyTrackingNumber(sample), true, `${sample} must be treated as package tracking`);
assert.equal(inferCarrierFromTracking("1234567890"), "", "ambiguous numeric tracking is not guessed");
assert.equal(inferCarrierFromTracking("1234567890", "DHL eCommerce"), "DHL", "saved carrier resolves an ambiguous number");
assert.equal(inferCarrierFromTracking("LOCAL123", "Veeqo"), "", "a label provider is not treated as a carrier");
assert.match(carrierTrackingUrl("UPS", "1Z999AA10123456784"), /^https:\/\/www\.ups\.com\/track/);
assert.match(carrierTrackingUrl("", "9400111899223856928499"), /^https:\/\/tools\.usps\.com/);
assert.match(carrierTrackingUrl("", "UUS6BW7070205227853"), /^https:\/\/www\.uniuni\.com\/tracking/);
assert.equal(carrierTrackingUrl("", "062d7499d8f812bf3"), "https://track.shipveho.com/#/barcode/062D7499D8F812BF3");
assert.equal(carrierTrackingUrl("", "VH1234565CSK1W"), "https://track.shipveho.com/#/trackingid/VH1234565CSK1W");
assert.equal(carrierTrackingUrl("", "LOCAL123"), "");
assert.equal(canonicalCarrierName("fed ex"), "FedEx");
assert.equal(isCarrierProviderPlaceholder("Buy Shipping"), true);
assert.equal(isCarrierProviderPlaceholder("Marketplace shipping label"), true);
assert.equal(isCarrierProviderPlaceholder("UPS"), false);
assert.equal(isLikelyTrackingNumber("SWX523010000247149463"), true);
assert.equal(isLikelyTrackingNumber("GFUS01083339081733"), true);
assert.equal(isLikelyTrackingNumber("1Z999AA10123456784"), true);
assert.equal(isLikelyTrackingNumber("9400111899223856928499"), true);
assert.equal(isLikelyTrackingNumber("123456789012345"), true);
assert.equal(isLikelyTrackingNumber("045242551453"), false, "12-digit UPC values remain valid item scans");
assert.equal(isLikelyTrackingNumber("00012345678905"), false, "GTIN-14 values remain valid item scans");
assert.equal(normalizeTrackingNumber("1Z 999-AA"), "1Z999AA");
assert.equal(normalizeTrackingNumber("ab&12"), "AB12");
assert.deepEqual(normalizeShipmentCarrier({ carrier: "UPS", service: "ups ground", trackingNumber: "1Z999AA10123456784" }), {
  carrier: "UPS",
  carrierName: "UPS",
  service: "UPS Ground",
  trackingNumber: "1Z999AA10123456784",
  detectedCarrier: "UPS"
});
assert.equal(normalizeShipmentCarrier({ carrier: "UPS", service: "UPS Ground", trackingNumber: "1z 999-aa10123456784" }).trackingNumber, "1Z999AA10123456784");
assert.equal(normalizeShipmentCarrier({ carrier: "Other", carrierName: "Local Courier", service: "Same day", trackingNumber: "LOCAL1" }).carrier, "Other");
assert.throws(() => normalizeShipmentCarrier({ carrier: "USPS", service: "USPS Priority Mail", trackingNumber: "1Z999AA10123456784" }), /matches UPS/);
assert.deepEqual(normalizeShipmentCarrier({ carrier: "Buy Shipping", service: "FedEx Ground Economy", trackingNumber: "123456789012" }), {
  carrier: "FedEx",
  carrierName: "FedEx",
  service: "FedEx Ground Economy",
  trackingNumber: "123456789012",
  detectedCarrier: "FedEx"
});
assert.equal(validateCarrierService("FedEx", "FedEx Ground"), true);
assert.equal(validateCarrierService("FedEx", "FedEx Ground Economy"), true);
assert.equal(normalizeShipmentCarrier({ carrier: "FedEx", service: "fedex ground economy", trackingNumber: "123456789012" }).service, "FedEx Ground Economy");
assert.equal(validateCarrierService("FedEx", "UPS Ground"), false);
assert.equal(walmartCarrierName("DHL eCommerce"), "DHL");
assert.equal(walmartCarrierName("Amazon Shipping"), "");
assert.equal(walmartMethodCode("standard"), "Standard");
assert.equal(walmartMethodCode("UPS Ground"), "Standard");

console.log("Shipping carrier tests passed.");
