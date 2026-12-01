const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const serverSource = fs.readFileSync(path.join(root, "server.js"), "utf8");
const notificationSource = fs.readFileSync(path.join(root, "web", "src", "components", "notification-center.tsx"), "utf8");

assert.match(serverSource, /function fulfillmentPrintPacketReadyNotification[\s\S]*documentManifestFinalized !== true[\s\S]*documentIds\.length/,
  "notifications must wait until the complete print manifest is finalized");
assert.match(serverSource, /category: "fulfillment-label-ready"[\s\S]*actionUrl: `\/fulfillment\/batches\//,
  "labels-ready notifications must deep-link to the shipping batch");
assert.match(serverSource, /dedupeKey: `fulfillment-print-ready:\$\{printJobId\}`/,
  "worker retries must not create duplicate labels-ready notifications");
assert.match(serverSource, /labelPurchaseRequestedByUserId[\s\S]*requestedByUserId: authUser\?\.id/,
  "the notification must follow the user who started the purchase");
assert.match(serverSource, /persistFulfillmentLabelPurchaseState\(state, \{ includePrintQueue: true \}\);[\s\S]*notifyFulfillmentPrintPacketReady\(batch, printJob\)/,
  "background jobs must persist the printable packet before notifying the buyer");
assert.match(serverSource, /recoveryBatch && recoveryPrintJob \? notifyFulfillmentPrintPacketReady\(recoveryBatch, recoveryPrintJob\)/,
  "late marketplace labels must also produce a durable ready notification");

assert.match(notificationSource, /labelsReady[\s\S]*Labels ready[\s\S]*animate-pulse[\s\S]*shadow-emerald-500\/40/,
  "the top bar must prominently glow while a printable batch is waiting");
assert.match(notificationSource, /fulfillment-label-ready[\s\S]*Open batch and print/,
  "the notification drawer must give the user a direct print action");

console.log("Fulfillment labels-ready notification tests passed.");
