const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  canonicalLiveSessionReference,
  liveSessionAuditUrl,
  liveSessionWithAudit,
} = require("../server.js");

assert.equal(canonicalLiveSessionReference("live 42"), "LS-42");
assert.equal(canonicalLiveSessionReference("LS-91"), "LS-91");
assert.equal(liveSessionAuditUrl({ auditNumber: "AUDIT-221", id: "uuid" }), "/warehouse/audits/A-221");
assert.equal(liveSessionAuditUrl({ auditNumber: "AUDIT-221", id: "uuid" }, true), "/warehouse/mobile/audits/A-221");

const counting = liveSessionWithAudit({
  id: "session-1",
  sessionNumber: "LIVE-101",
  status: "draft",
  channel: "",
}, {
  id: "audit-1",
  auditNumber: "AUDIT-222",
  status: "in_progress",
  lines: [{ sku: "SKU-1", countedQty: 3 }, { sku: "SKU-2", countedQty: 2 }],
  unknownBarcodes: [{ barcode: "123", count: 1 }],
});
assert.equal(counting.sessionNumber, "LS-101");
assert.equal(counting.status, "counting");
assert.equal(counting.channelLabel, "Not assigned");
assert.equal(counting.scannedSkus, 2);
assert.equal(counting.unknownBarcodes, 1);
assert.equal(counting.scannedUnits, 6);

const ready = liveSessionWithAudit({ id: "session-2", sessionNumber: "LS-102" }, {
  id: "audit-2",
  auditNumber: "A-223",
  status: "completed",
  lines: [],
  unknownBarcodes: [],
});
assert.equal(ready.status, "ready");

const live = liveSessionWithAudit({
  id: "session-3",
  sessionNumber: "LS-103",
  status: "live",
  sourceType: "extra_items",
  items: [{ sourceLineId: "line-1", sku: "SKU-1", soldQty: 2, shippedQty: 1 }],
}, {
  id: "audit-3",
  auditNumber: "A-224",
  status: "completed",
  lines: [{ id: "line-1", sku: "SKU-1", countedQty: 5 }],
  unknownBarcodes: [],
});
assert.equal(live.status, "live");
assert.equal(live.items[0].soldQty, 2);
assert.equal(live.items[0].shippedQty, 1);
assert.equal(live.items[0].remainingQty, 3);

const splitAudit = liveSessionWithAudit({
  id: "session-4",
  sessionNumber: "LS-104",
  status: "ready",
  sourceType: "warehouse_audit",
  linkedAuditId: "audit-4",
  items: [{ sourceLineId: "line-1", sku: "SKU-1", requestedQty: 3, reservedQty: 3 }],
}, {
  id: "audit-4",
  auditNumber: "A-225",
  status: "completed",
  lines: [{ id: "line-1", sku: "SKU-1", countedQty: 10 }],
  unknownBarcodes: [],
});
assert.equal(splitAudit.items[0].sourceAvailableQty, 10);
assert.equal(splitAudit.items[0].reservedQty, 3);
assert.equal(splitAudit.items[0].remainingQty, 3);

const dbSource = fs.readFileSync(path.join(__dirname, "..", "db.js"), "utf8");
const serverSource = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
const uiSource = fs.readFileSync(path.join(__dirname, "..", "web", "src", "components", "live-sessions-route.tsx"), "utf8");
assert.match(dbSource, /async function createLiveSessionWithAudit[\s\S]*await client\.query\("begin"\)[\s\S]*replaceWarehouseAudits[\s\S]*insert into entity_documents[\s\S]*await client\.query\("commit"\)/);
assert.match(dbSource, /outcome\?\.warehouseAudit[\s\S]*replaceWarehouseAudits\(\[outcome\.warehouseAudit\]/);
assert.match(dbSource, /const ENTITY_DOCUMENT_COLLECTIONS = new Set\(\[[\s\S]*"liveSessions"/);
assert.match(serverSource, /sourceType === "purchase_order"/);
assert.match(serverSource, /sourceType === "warehouse_audit"/);
assert.match(serverSource, /sourceType === "previous_session"/);
assert.match(serverSource, /sourceType === "manual_skus"/);
assert.match(serverSource, /\/api\/live-sessions\/source-preview/);
assert.match(serverSource, /url\.searchParams\.getAll\("sourceId"\)/);
assert.match(serverSource, /selectedPurchaseOrders = await Promise\.all\(requestedSourceIds\.map/);
assert.match(serverSource, /Strict PO sourcing requires every selected purchase order to use the same receiving warehouse/);
assert.match(serverSource, /inventoryUseType: sourceType === "purchase_order" \? "strict_purchase_orders"/);
assert.match(serverSource, /const exactKeys = \[item\.sourceLineId, item\.id\]/);
assert.match(serverSource, /liveSessionLinks:/);
assert.match(serverSource, /liveSessionId: sessionId/);
assert.match(serverSource, /mutateLiveSessionsAtomically/);
assert.match(serverSource, /parts\[3\] === "launch" && parts\[4\] === "readiness"/);
const launchContextSource = serverSource.slice(serverSource.indexOf("async function liveSessionLaunchContext"), serverSource.indexOf("function liveSessionWithoutEmbeddedAudit"));
assert.match(launchContextSource, /readProductsByKeys\(productKeys, \{ includeMarketplaceIds: true, includeInventoryLevels: true \}\)/);
assert.doesNotMatch(launchContextSource, /directProductIds:\s*true/);
assert.match(serverSource, /sourceLiveSessionId: plan\.session\.id/);
assert.match(serverSource, /getTikTokMarketplace\(\)\.queue\("launch"/);
assert.match(uiSource, /Session from remaining/);
assert.match(uiSource, /Create and scan/);
assert.match(uiSource, /Review readiness/);
assert.match(uiSource, /function channelMerchantSkuLabel/);
assert.match(uiSource, /return "Not resolved"/);
assert.match(uiSource, /Publish ready/);
assert.match(uiSource, /Submit auctions \(\$\{readyLaunchItems\.length\}\)/);
assert.match(uiSource, /Preparing \{session\.channel === "tiktok_live" \? "TikTok" : "channel"\} launch/);
assert.match(uiSource, /Preparing launch\.\.\./);
assert.match(uiSource, /Product tray setup/);
assert.match(uiSource, /Launch products/);
assert.match(uiSource, /Save and recheck/);
assert.match(uiSource, /Starting bid \(USD\)/);
assert.match(uiSource, /No buy-now price is sent/);
assert.match(serverSource, /channel === "tiktok_live" && body\.confirmLiveAuction !== true/);
assert.match(uiSource, /Whatnot publishing is not connected/);
assert.match(uiSource, /Inventory allocation/);
assert.match(uiSource, /aria-label="Selected purchase orders"/);
assert.match(uiSource, /removePurchaseOrder\(source\.id\)/);
assert.match(uiSource, /sourceIds\.forEach\(\(id\) => params\.append\("sourceId", id\)\)/);
assert.match(uiSource, /20%\+ markup/);
assert.match(serverSource, /requestedLiveSessionSalePrice/);
assert.match(serverSource, /price: group\.salePrice/);
assert.match(serverSource, /\/api\/live-sessions\/references[\s\S]*listWarehouseAuditsPage\(\{ page: 1, pageSize: 100, sort: "newest" \}\)/);
assert.match(serverSource, /const audit = session\.linkedAuditId \? await postgres\.readWarehouseAudit\(session\.linkedAuditId\) : null/);
assert.match(serverSource, /const \{ items, audit, \.\.\.summary \} = liveSessionLedger\.sessionTotals\(session\)/);
assert.doesNotMatch(uiSource, /const refsPromise =/);
assert.match(uiSource, /if \(detailKey \|\| eventDetail \|\| createOpen\) void loadReferences\(\)/);
assert.match(uiSource, /window\.location\.replace\(`\/live-sessions\/\$\{encodeURIComponent\(linkedSessionReference\)\}#tiktok-performance`\)/);
assert.match(uiSource, /function LiveEventsTable\(/);
assert.match(uiSource, /<TableHead>DataPlus inventory session<\/TableHead>/);
assert.match(uiSource, /document\.getElementById\("tiktok-performance"\)\?\.scrollIntoView/);
assert.match(uiSource, /TikTok LIVE performance/);
assert.match(uiSource, /These figures come from the linked TikTok broadcast, not the purchase-order inventory pool/);
assert.match(uiSource, /Review product-level analytics and control the product tray/);
assert.match(uiSource, /Automatic post-event allocation/);
assert.match(uiSource, /Link PO and reconcile/);
assert.match(uiSource, /Link PO to live/);
assert.match(uiSource, /activeEventSourceLink/);
assert.match(uiSource, /DataPlus immediately allocates matching received inventory from the linked POs in priority order/);
assert.match(uiSource, /received, unreserved unit\(s\) remain on/);
assert.match(serverSource, /enrichLiveAllocationIdentities\(receivedSourceItems, eventOrders\)/);
assert.match(serverSource, /smartPurchaseOrderAllocation\(allocationInput\.sourceItems, allocationInput\.orders, scopedSessions\)/);
assert.match(serverSource, /Automatic PO allocation is available after the TikTok LIVE event ends/);
assert.match(serverSource, /allocationMode === "live_event_source"/);
assert.match(serverSource, /sourceReconciliation:\s*postEventPlan[\s\S]*mode: "live_event_source"/);
assert.match(serverSource, /String\(target\.sourceReconciliation\?\.mode \|\| ""\) === "live_event_source"/);
assert.match(serverSource, /operation: "manual-session-reconcile"/);
assert.match(serverSource, /sessionId: existing\.id/);
assert.match(serverSource, /function queueTikTokLiveSessionReconciliation/);
assert.match(serverSource, /status: "reconciliation_queued"/);
assert.match(serverSource, /queueTikTokLiveSessionReconciliation\(\{[\s\S]*operation: "source-relink"[\s\S]*queuedAt: changedAt/);
assert.match(serverSource, /queueTikTokLiveSessionReconciliation\(\{[\s\S]*operation: "live-source-link"[\s\S]*queuedAt: now/);
const sourceRelinkRoute = serverSource.slice(serverSource.indexOf('parts[3] === "source"'), serverSource.indexOf('req.method === "PATCH" && parts[0] === "api" && parts[1] === "live-sessions"'));
assert.doesNotMatch(sourceRelinkRoute, /await reconcileTikTokLiveSessionsFromOrders/);
assert.doesNotMatch(sourceRelinkRoute, /await liveSessionOrderFeed/);
assert.match(uiSource, /PO linked; matching orders/);
assert.match(serverSource, /url\.searchParams\.get\("summary"\) === "1"/);
assert.match(uiSource, /onReload\(\{ quiet: true, summary: true \}\)/);
assert.match(uiSource, /order matching needs a retry/);
assert.equal((serverSource.match(/liveSessionRowsForScope\(allSessions, \{\s*tenantId: LEGACY_TENANT,\s*companyId: LEGACY_COMPANY,\s*legacy: true\s*\}\)/g) || []).length, 2);
assert.match(serverSource, /const requestedEventOrders = requestedSessionId && scopedSessions\.length === 1[\s\S]*relatedLiveSessionOrders\(scopedSessions\[0\], \{ readLimit: 50000 \}\)/);
assert.match(serverSource, /if \(!liveOrders\) \{[\s\S]*postgres\.listOrders\(\{ channel: "tiktok_live"/);
assert.match(serverSource, /if \(!requestedEventOrders\) await enrichLiveOrderCatalogIdentities\(liveOrders, "tiktok_live"\)/);
assert.match(serverSource, /session\.scheduledEndAt \|\| session\.updatedAt \|\| session\.createdAt/);
assert.match(serverSource, /exact-room TikTok order\(s\) checked; \$\{allocatedUnits\} unit\(s\) were allocated/);
assert.match(serverSource, /smartPurchaseOrderAllocation\(liveSourceInput\.items, liveSourceInput\.orders/);
assert.match(serverSource, /catalogMasterService\.readSearchIdentities[\s\S]*catalogRemoteIds: remoteIds/);
assert.match(serverSource, /sourceRemainingUnits: Math\.max\(0, sourceAvailableUnits - sourceAllocatedUnits\)/);
assert.match(serverSource, /sessionProfitAndLoss\(\s*nextTarget/);
assert.match(serverSource, /sourceAvailableCost: liveSourceCost\.cost/);
assert.match(serverSource, /const currentTarget = liveSessionRecordForKey\(sessions, scope, target\.id\)/);
assert.doesNotMatch(serverSource, /mutateLiveSessionsAtomically\(\(sessions\) => \{\s*let nextTarget = target;/);
assert.match(uiSource, /Session P&amp;L/);
assert.match(uiSource, /COGS uses the exact unit cost inherited from/);
assert.match(serverSource, /Matching received inventory will be allocated as attributed TikTok orders import/);
assert.match(serverSource, /sourcePurchaseOrders/);
assert.match(serverSource, /live-session-po-allocation/);
assert.match(uiSource, /Add another PO/);
assert.match(uiSource, /No PO source/);
assert.match(uiSource, /Needs review/);
assert.match(serverSource, /readOrdersByLiveEventIds\(\[\.\.\.eventIds\]/);
assert.match(dbSource, /const liveEventIds = Array\.isArray\(options\.liveEventIds\)/);
assert.match(dbSource, /async function readOrdersByLiveEventIds\(eventIds = \[\], options = \{\}\)/);
assert.match(dbSource, /with candidate_orders as materialized/);
assert.match(dbSource, /\?\| \$1::text\[\]/);
assert.match(dbSource, /tiktokLiveContentId/);
assert.equal(serverSource.includes('await enrichLiveOrderCatalogIdentities(eventOrders, "tiktok_live");'), false);
assert.equal(serverSource.includes('await enrichLiveOrderCatalogIdentities(postEventOrders, "tiktok_live");'), false);
assert.match(uiSource, /Matching TikTok event orders to this PO/);
assert.match(uiSource, /Matching this PO to the TikTok event took too long\. Try again\./);
assert.match(uiSource, /sourceRequestRef\.current\?\.abort\(\)/);
assert.match(uiSource, /warehouseAuditUrl\(selectedSource\.number, selectedSource\.id\)/);
assert.match(uiSource, /aria-label="Open selected warehouse audit"/);
assert.match(serverSource, /listPurchaseOrders\(\{ limit: 250, createdWithinDays: 7, includeLines: false/);
assert.match(serverSource, /label: `\$\{po\.poNumber \|\| po\.id\} · \$\{shortDate\} · \$\{po\.supplier \|\| "Supplier"\}`/);
assert.match(serverSource, /\/api\/live-sessions\/purchase-order-search/);
assert.match(serverSource, /query,[\s\S]*limit: 75,[\s\S]*includeLines: false,[\s\S]*excludeStatuses/);
assert.match(uiSource, /Search any PO number, CTech ID, supplier, SKU/);
assert.match(uiSource, /Recent POs appear first\. Type to search the full purchase-order history\./);
assert.match(uiSource, /referenceParams\.set\("sourceType", urlDefaults\.sourceType\)/);
const warehouseUiSource = fs.readFileSync(path.join(__dirname, "..", "web", "src", "components", "warehouse-route.tsx"), "utf8");
assert.match(warehouseUiSource, /\/live-sessions\?sourceType=warehouse_audit&sourceId=/);
assert.match(warehouseUiSource, /> Create live session<\/a>/);

console.log("Live session audit-link regression tests passed.");
