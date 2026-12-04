const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { publicScan, publicSession } = require('../lib/outbound-audit-store');

const session = publicSession({
  audit_id: 'audit-1', audit_number: 17, warehouse_id: 'wh-1', warehouse_name: 'Staten Island',
  status: 'open', package_count: 2, matched_count: 1, unmatched_count: 0, pending_match_count: 1, multiple_match_count: 0,
  started_at: new Date('2026-10-27T12:00:00Z')
});
assert.equal(session.auditNumber, 'OA-000017');
assert.equal(session.packageCount, 2);
assert.equal(session.pendingMatchCount, 1);

const unmatched = publicScan({
  scan_id: 'scan-1', tracking_raw: 'EXTERNAL-TRACKING-123', tracking_number: 'EXTERNAL-TRACKING-123',
  tracking_normalized: 'EXTERNALTRACKING123', match_status: 'unmatched', order_matches: [],
  scanned_by_name: 'Warehouse user', scanned_at: new Date('2026-10-27T12:01:00Z')
});
assert.equal(unmatched.matchStatus, 'unmatched');
assert.equal(unmatched.matches.length, 0);
assert.equal(unmatched.trackingNumber, 'EXTERNAL-TRACKING-123');
assert.equal(unmatched.trackingUrl, '');

const upsScan = publicScan({
  scan_id: 'scan-2', tracking_raw: '1Z999AA10123456784', tracking_number: '1Z999AA10123456784',
  tracking_normalized: '1Z999AA10123456784', carrier: 'UPS', match_status: 'matched', order_matches: []
});
assert.match(upsScan.trackingUrl, /^https:\/\/www\.ups\.com\/track/);
assert.equal(upsScan.carrier, 'UPS');

const stationScan = publicScan({
  scan_id: 'scan-station', tracking_number: '1Z999AA10123456784', station_name: 'Packing 2'
});
assert.equal(stationScan.stationName, 'Packing 2');

const groupedLiveScan = publicScan({
  scan_id: 'scan-live', tracking_number: '1Z999AA10123456784', carrier: 'UPS', match_status: 'multiple',
  order_matches: [{ orderId: 'order-1', shipmentGroupId: 'SG-1' }, { orderId: 'order-2', shipmentGroupId: 'SG-1' }],
  live_item_required: true, live_item_status: 'pending', live_item_expected_count: 3,
  live_item_scans: [{ clientScanId: 'item-1', orderId: 'order-1', listingLineIndex: 0, sku: 'DPS10001' }]
});
assert.equal(groupedLiveScan.liveItemRequired, false);
assert.equal(groupedLiveScan.liveItemExpectedCount, 3);
assert.equal(groupedLiveScan.liveItemScannedCount, 1);
assert.equal(groupedLiveScan.liveItemStatus, 'pending');

const optionalItemScan = publicScan({
  scan_id: 'scan-standard', tracking_number: '9400111899223856928499', carrier: 'USPS', match_status: 'matched',
  order_matches: [{ orderId: 'order-2', itemScanItems: [{ listingSku: 'SKU-2', qty: 1 }] }],
  live_item_required: false, live_item_status: 'pending', live_item_expected_count: 1,
  live_item_scans: [{ clientScanId: 'item-2', orderId: 'order-2', sku: 'SKU-2', verificationOnly: true, verificationMatched: true }]
});
assert.equal(optionalItemScan.liveItemRequired, false);
assert.equal(optionalItemScan.liveItemExpectedCount, 1);
assert.equal(optionalItemScan.liveItemScannedCount, 1);

const unmatchedItemScan = publicScan({
  scan_id: 'scan-unmatched-item', tracking_number: 'EXTERNAL-TRACKING-456', match_status: 'unmatched',
  order_matches: [], live_item_required: false, live_item_status: 'pending', live_item_expected_count: 0,
  live_item_scans: [{ clientScanId: 'item-3', sku: 'DPS10003', verificationOnly: true }]
});
assert.equal(unmatchedItemScan.matches.length, 0);
assert.equal(unmatchedItemScan.liveItemExpectedCount, 0);
assert.equal(unmatchedItemScan.liveItemScannedCount, 1);
assert.equal(unmatchedItemScan.liveItemStatus, 'pending');

const dbSource = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
assert.match(dbSource, /RELATIONAL_SCHEMA_VERSION = "2026-10-29-shipping-report-facts-v1"/);
assert.match(dbSource, /create table if not exists outbound_audit_sessions/);
assert.match(dbSource, /create table if not exists outbound_audit_scans/);
assert.match(dbSource, /create table if not exists outbound_audit_evidence/);
assert.match(dbSource, /storage_backend text not null default 'filesystem'/);
assert.match(dbSource, /unique \(audit_id, tracking_normalized\)/);
assert.match(dbSource, /live_item_required boolean not null default false/);
assert.match(dbSource, /live_item_expected_count integer not null default 0/);
assert.match(dbSource, /live_item_scans jsonb not null default '\[\]'::jsonb/);
assert.match(dbSource, /pending_match_count integer not null default 0/);
assert.match(dbSource, /match_status in \('pending', 'matched', 'multiple', 'unmatched'\)/);
assert.match(dbSource, /async function ensureOutboundAuditSchema\(client\)/);
assert.match(dbSource, /if \(schemaVersion\.rows\[0\]\?\.current === true\) \{[\s\S]{0,900}await ensureOutboundAuditSchema\(client\)/);
assert.match(dbSource, /cleaned_tracking_items/);
assert.match(dbSource, /saved->>'verificationOnly' = 'true'/);
assert.match(dbSource, /regexp_replace\(upper\(coalesce\(saved->>'barcode', ''\)\), '\[\^A-Z0-9\]', '', 'g'\) = scan\.tracking_normalized/);
const outboundScanCreate = dbSource.match(/create table if not exists outbound_audit_scans \([\s\S]*?\n    \);/)?.[0] || '';
assert.match(outboundScanCreate, /live_item_required boolean not null default false/);
assert.match(outboundScanCreate, /live_item_status text not null default 'not_required'/);
assert.match(outboundScanCreate, /live_item_expected_count integer not null default 0/);
assert.match(outboundScanCreate, /live_item_scans jsonb not null default '\[\]'::jsonb/);
assert.match(outboundScanCreate, /station_name text/);
assert.match(dbSource, /alter table outbound_audit_scans add column if not exists station_name text/);

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const routeStart = serverSource.indexOf('if (url.pathname === "/api/fulfillment/outbound-audits"');
const routeEnd = serverSource.indexOf('if (req.method === "GET" && url.pathname === "/api/orders/tracking-lookup"', routeStart);
assert(routeStart > 0 && routeEnd > routeStart, 'Outbound audit routes must remain isolated and discoverable.');
const routes = serverSource.slice(routeStart, routeEnd);
for (const forbidden of ['saveOrder(', 'addInventoryLedger(', 'syncOrder', 'purchaseShippingLabel']) {
  assert.equal(routes.includes(forbidden), false, `Outbound audit routes must not call ${forbidden}`);
}
assert.match(serverSource, /writeOutboundEvidenceFile/);
assert.match(serverSource, /createWriteStream/);
assert.doesNotMatch(routes, /data:image\//);
assert.match(serverSource, /readOrdersByShipmentGroupId/);
assert.match(serverSource, /recordOutboundLiveItem/);
assert.match(serverSource, /completeOutboundLiveShipmentGroup/);
assert.match(serverSource, /Live shipment items verified/);
assert.match(serverSource, /outbound_live_fulfillment/);
assert.match(serverSource, /Every expected item in this package has already been verified/);
assert.match(serverSource, /itemScanItems/);
assert.match(serverSource, /verificationOnly: true/);
assert.match(serverSource, /Unmatched package item/);
assert.match(serverSource, /Unrecognized item barcode/);
assert.match(serverSource, /recorded for this package\. Scan another item or continue to the package photo/);
assert.match(serverSource, /Reused current outbound handoff audit/);
assert.match(serverSource, /captureOutboundAuditTracking/);
assert.match(serverSource, /queueOutboundAuditMatch/);
assert.match(serverSource, /body\.deferOrderMatch === true/);
assert.match(serverSource, /await resolveOutboundAuditTracking/);
assert.match(serverSource, /if \(scan\.matchStatus === "pending"\) queueOutboundAuditMatch\(scope, auditId, scan\)/);
assert.match(serverSource, /Scan an optional product UPC while order matching finishes/);
assert.match(serverSource, /belongs to a previous operating session and closed automatically/);
assert.match(serverSource, /That is the package tracking barcode\. Scan the product UPC, or skip to the package photo/);
assert.match(serverSource, /isLikelyTrackingNumber\(barcode\)/);
assert.match(serverSource, /That looks like a new package tracking label\. Record it as the next package/);
assert.match(serverSource, /catalogBarcodeCandidate/);
assert.match(serverSource, /is the item barcode for \$\{productSku\}, not package tracking\. Scan the shipping label first/);
assert.match(serverSource, /trackingCandidate: true/);
assert.match(serverSource, /could be FedEx tracking or an unknown product barcode/);
assert.match(serverSource, /forceItem: body\.forceItem === true/);
assert.match(serverSource, /outboundAuditStore\.removeLiveItem/);
assert.match(serverSource, /reconcileOutboundAuditScansForOrders/);
assert.match(serverSource, /reconcileOutboundAuditsAfterImport\(group\.orders/);
assert.match(serverSource, /reconcileOutboundAuditsAfterImport\(importableOrders/);
assert.match(serverSource, /reconcileOutboundAuditsAfterImport\(savedPage/);
assert.match(serverSource, /reconcileOutboundAuditsAfterImport\(\[order\], \{ source: "Walmart order import" \}\)/);
assert.match(serverSource, /Removed optional outbound item scan/);
assert.match(serverSource, /req\.method !== "DELETE"/);
assert.match(routes, /action === "item-scan"/);
assert.match(routes, /action === "quick-item"/);

const scannerSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'lib', 'fast-barcode-scanner.ts'), 'utf8');
assert.match(scannerSource, /BarcodeDetector/);
assert.match(scannerSource, /width: \{ ideal: 1280/);
assert.match(scannerSource, /reader\.possibleFormats/);
assert.match(scannerSource, /\[CD\]\\d\{10,20\}\|\(\?:1LS\|LS\|LX\|BN\)\[A-Z0-9\]\{8,30\}/);
assert.match(scannerSource, /UUS\[A-Z0-9\]\{12,30\}/);
assert.match(scannerSource, /VH\[A-Z0-9\]\{12\}\|\[0-9A-F\]\{17\}/);
assert.doesNotMatch(scannerSource, /ideal: 1920, max: 1920/);

const workspaceSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'components', 'outbound-audit-workspace.tsx'), 'utf8');
const warehouseRouteSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'components', 'warehouse-route.tsx'), 'utf8');
const appSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'App.tsx'), 'utf8');
assert.match(workspaceSource, /captureCompressedEvidence/);
assert.match(workspaceSource, /savePendingOutboundEvidence/);
assert.match(workspaceSource, /DataPlus order/);
assert.match(workspaceSource, /channelOrderNumber/);
assert.match(workspaceSource, /TrackingReference/);
assert.match(workspaceSource, /trackingUrl/);
assert.match(workspaceSource, /Optional item verification/);
assert.match(workspaceSource, /Step 1 · Scan package label/);
assert.match(workspaceSource, /Step 2 · Scan product UPC/);
assert.match(workspaceSource, /Step 3 · Package photo/);
assert.match(workspaceSource, /scanType: mode === "scan" \? "tracking" : "general"/);
assert.match(workspaceSource, /else if \(itemScanAvailable\(result\.scan\)\)/);
assert.match(workspaceSource, /!result\.duplicate && itemScanAvailable\(result\.scan\) \? "items"/);
assert.match(workspaceSource, /setLastItem\(result\.item \|\| null\)[\s\S]{0,500}setMode\("items"\)/);
assert.match(workspaceSource, /function finishItemScanning\(\)[\s\S]{0,250}setMode\("photo"\)/);
assert.match(workspaceSource, /> Finish scanning</);
assert.match(workspaceSource, /Scan UPCs continuously, then tap Finish scanning/);
assert.doesNotMatch(workspaceSource, /incompleteLiveScans/);
assert.match(workspaceSource, /Use current audit/);
assert.match(workspaceSource, /Sessions follow the System Settings operating calendar/);
assert.match(workspaceSource, /Current and recent history/);
assert.match(workspaceSource, /Carrier breakdown/);
assert.match(workspaceSource, /Operating mixed-carrier session/);
assert.match(workspaceSource, /Matching order/);
assert.match(workspaceSource, /Photo missing/);
assert.doesNotMatch(workspaceSource, /Expected carrier/);
assert.match(workspaceSource, /current\.session\.id === result\.session\.id/);
assert.match(workspaceSource, /result\.rolledOverFrom/);
assert.match(workspaceSource, /isPackageTrackingBarcode/);
assert.match(workspaceSource, /That is the package tracking label\. Scan the product UPC, or skip to the package photo/);
assert.match(workspaceSource, /isLikelyPackageTrackingBarcode/);
assert.match(workspaceSource, /Continue to the optional photo or skip it before starting the next package/);
assert.match(workspaceSource, /Confirm FedEx barcode/);
assert.match(workspaceSource, /FedEx tracking or item UPC\?/);
assert.match(workspaceSource, /Start FedEx package/);
assert.match(workspaceSource, /Use as item UPC/);
assert.match(appSource, /path: "\/warehouse\/outbound"/);
assert.match(appSource, /<WarehouseWorkspace warehouses=\{state\.warehouses \|\| \[\]\} \/>/);
assert.match(warehouseRouteSource, /<TabsTrigger value="outbound">Outbound<\/TabsTrigger>/);
assert.match(warehouseRouteSource, /<OutboundAuditWorkspace warehouses=\{warehouses\} \/>/);
assert.match(workspaceSource, /Undo last item/);
assert.match(workspaceSource, /Remove \$\{item\.sku\} scan/);
assert.match(workspaceSource, /removeOptionalItem/);
assert.match(workspaceSource, /Search all audits, tracking numbers, or order numbers/);
assert.match(workspaceSource, /grid min-w-0 gap-4/);
assert.doesNotMatch(workspaceSource, /xl:grid-cols-\[18rem_minmax\(0,1fr\)\]/);

const outboundStoreSource = fs.readFileSync(path.join(__dirname, '..', 'lib', 'outbound-audit-store.js'), 'utf8');
assert.match(outboundStoreSource, /async function closeExpiredSessions/);
assert.match(outboundStoreSource, /Automatically closed at the configured outbound session rollover/);
assert.match(outboundStoreSource, /outboundOperatingDate/);
assert.match(outboundStoreSource, /DataPlus operating calendar/);
assert.match(outboundStoreSource, /requestedOperatingDate !== currentOperatingDate/);
assert.match(outboundStoreSource, /effectiveAuditId/);
assert.match(outboundStoreSource, /rolledOverFrom/);
assert.match(outboundStoreSource, /carrierBreakdownFromScans/);
assert.match(outboundStoreSource, /group by coalesce\(nullif\(carrier, ''\), 'Other'\)/);
assert.match(outboundStoreSource, /pg_advisory_xact_lock/);
assert.match(outboundStoreSource, /when scan\.live_item_expected_count > 0 and jsonb_array_length\(scan\.live_item_scans\) \+ 1 >= scan\.live_item_expected_count then 'complete'/);
assert.doesNotMatch(outboundStoreSource, /scan\.live_item_required = true or scan\.live_item_expected_count > 0/);
assert.doesNotMatch(outboundStoreSource, /scan\.live_item_status <> 'complete'/);
assert.match(serverSource, /if \(!target && !scan\.liveItemRequired\)/);
assert.doesNotMatch(outboundStoreSource, /Scan every item for \$\{incompleteLiveScans\.length\}/);
assert.match(serverSource, /liveItemRequired: false/);
assert.match(serverSource, /reconcileOutboundVerificationItems/);
assert.match(outboundStoreSource, /async function removeLiveItem/);
assert.match(outboundStoreSource, /async function listUnmatched/);
assert.match(outboundStoreSource, /scan\.match_status in \('pending', 'unmatched'\)/);
assert.match(outboundStoreSource, /removedItem\.verificationOnly !== true/);
assert.match(outboundStoreSource, /Inventory-assigned Live item scans require an audited stock reversal/);
assert.match(outboundStoreSource, /jsonb_array_elements\(coalesce\(scan\.order_matches/);
assert.match(outboundStoreSource, /scan\.tracking_number ilike/);
assert.match(outboundStoreSource, /matched_order_number/);
assert.match(serverSource, /query: url\.searchParams\.get\("q"\)/);
assert.match(serverSource, /outboundAuditStore\.readOrderScans/);
assert.match(serverSource, /outboundAuditScans/);
assert.match(serverSource, /const \[products, linkedPurchaseOrders, financialSummary, outboundAuditScans\] = await Promise\.all/);
assert.match(serverSource, /const outboundEvidence = \(outboundAuditScans \|\| \[\]\)\.flatMap/);
assert.match(outboundStoreSource, /async function readOrderScans/);
assert.match(outboundStoreSource, /scan\.tracking_normalized = any\(\$3::text\[\]\)/);
assert.match(outboundStoreSource, /scan\.order_matches @> \$\$\{index \+ 4\}::jsonb/);
assert.match(outboundStoreSource, /photoMissing: !Array\.isArray\(row\.evidence\)/);

const orderDetailSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'components', 'order-detail-route.tsx'), 'utf8');
assert.match(orderDetailSource, /Outbound scans/);
assert.match(orderDetailSource, /Outbound scanned/);
assert.match(orderDetailSource, /Photo missing/);
assert.match(orderDetailSource, /View package photo/);

const warehouseMobileSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'components', 'warehouse-mobile.tsx'), 'utf8');
assert.match(warehouseMobileSource, /id: "outbound"/);
assert.match(warehouseMobileSource, /section === "outbound"/);

assert.match(warehouseRouteSource, /OutboundAuditWorkspace/);
assert.match(warehouseRouteSource, /startFastBarcodeScanner/);
assert.match(warehouseRouteSource, /compressEvidenceImage/);
assert.match(warehouseRouteSource, /capture="environment"/);
assert.match(warehouseRouteSource, /Quick create/);
assert.match(warehouseRouteSource, /Full create/);
assert.match(warehouseRouteSource, /reopenUnknownSku\(item, "quick"\)/);
assert.match(warehouseRouteSource, /scannerEngine/);
assert.match(warehouseRouteSource, /h-28 rounded-md border-2/);
assert.match(warehouseRouteSource, /Align one barcode inside the frame/);

const trackingLookupSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'components', 'tracking-camera-lookup.tsx'), 'utf8');
assert.match(trackingLookupSource, /startFastBarcodeScanner/);
assert.match(trackingLookupSource, /torchAvailable/);
assert.doesNotMatch(trackingLookupSource, /BrowserMultiFormatReader|decodeFromConstraints/);

const cameraScannerSources = fs.readdirSync(path.join(__dirname, '..', 'web', 'src', 'components'))
  .filter(file => file.endsWith('.tsx'))
  .map(file => fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'components', file), 'utf8'))
  .join('\n');
assert.doesNotMatch(cameraScannerSources, /BrowserMultiFormatReader|decodeFromConstraints/);

assert.match(serverSource, /parts\[3\] === "quick-item"/);
assert.match(serverSource, /warehouse-audit-quick-create/);
assert.match(serverSource, /needsProductDetails: true/);

console.log('outbound audit safety tests passed');
