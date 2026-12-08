const assert = require("node:assert/strict");
const { reconcileWarehouseAuditPurchaseOrderCatalog } = require("../db");

const audit = {
  id: "audit-141088",
  reason: "purchase_order_receipt",
  supplierName: "CEI",
  linkedPurchaseOrderId: "po-141088",
  purchaseOrderExpectedLines: [
    {
      id: "po-line-1",
      lineIndex: 0,
      sku: "",
      title: "Imported unresolved item",
      vendorItemNumber: "48-22-8441",
      manufacturerSku: "48-22-8441",
      upc: "045242123456",
      supplierSku: "48-22-8441",
      supplierName: "CEI",
      expectedQty: 20,
      orderedQty: 20,
      receivedQty: 0
    }
  ],
  lines: [
    {
      id: "audit-line-1",
      productId: "DPS-OLD",
      sku: "DPS-OLD",
      title: "Imported unresolved item",
      barcode: "045242123456",
      selectedSupplierSku: "48-22-8441",
      selectedVendorSku: "48-22-8441",
      countedQty: 20,
      receivingContributors: [{ user: "Luis", quantity: 20 }]
    }
  ]
};

const purchaseOrderLines = [
  {
    id: "po-line-1",
    sku: "BUS48228441CEI",
    title: "PACKOUT Single Drawer Tool Box",
    sourceItemNumber: "48-22-8441",
    vendorSku: "48-22-8441",
    mfrPartNumber: "48-22-8441",
    upc: "045242123456",
    estimatedUnitCost: 127.92,
    resolutionStatus: "resolved"
  }
];

const reconciled = reconcileWarehouseAuditPurchaseOrderCatalog(audit, purchaseOrderLines);
assert.equal(reconciled.purchaseOrderExpectedLines[0].sku, "BUS48228441CEI");
assert.equal(reconciled.purchaseOrderExpectedLines[0].supplierSku, "48-22-8441");
assert.equal(reconciled.lines[0].sku, "BUS48228441CEI");
assert.equal(reconciled.lines[0].productId, "BUS48228441CEI");
assert.equal(reconciled.lines[0].receivingOriginalSku, "DPS-OLD");
assert.equal(reconciled.lines[0].receivingPurchaseOrderLineId, "po-line-1");
assert.equal(reconciled.lines[0].receivingPurchaseOrderLineIndex, 0);
assert.equal(reconciled.lines[0].selectedSupplierSku, "48-22-8441");
assert.equal(reconciled.lines[0].countedQty, 20);
assert.equal(reconciled.lines[0].barcode, "045242123456");
assert.deepEqual(reconciled.lines[0].receivingContributors, [{ user: "Luis", quantity: 20 }]);

const substitution = reconcileWarehouseAuditPurchaseOrderCatalog({
  ...audit,
  lines: [{
    ...audit.lines[0],
    sku: "BUS-ACTUAL-SUBSTITUTE",
    receivingSubstitution: true,
    receivingPurchaseOrderLineId: "po-line-1"
  }]
}, [{ ...purchaseOrderLines[0], upc: "", catalogBarcode: "045242123456" }]);
assert.equal(substitution.lines[0].sku, "BUS-ACTUAL-SUBSTITUTE");
assert.equal(substitution.lines[0].receivingCatalogSku, "BUS48228441CEI");

const ambiguous = reconcileWarehouseAuditPurchaseOrderCatalog({
  ...audit,
  purchaseOrderExpectedLines: [
    audit.purchaseOrderExpectedLines[0],
    { ...audit.purchaseOrderExpectedLines[0], id: "po-line-2", lineIndex: 1 }
  ]
}, [purchaseOrderLines[0], { ...purchaseOrderLines[0], id: "po-line-2", sku: "BUS-SECOND" }]);
assert.equal(ambiguous.lines[0].sku, "DPS-OLD");

const currentCatalogIdentity = reconcileWarehouseAuditPurchaseOrderCatalog({
  ...audit,
  purchaseOrderExpectedLines: [{
    ...audit.purchaseOrderExpectedLines[0],
    sku: "",
    upc: "",
    vendorItemNumber: "old-import-reference",
    manufacturerSku: "old-import-reference",
    supplierSku: "old-import-reference"
  }],
  lines: [{
    ...audit.lines[0],
    sku: "BUS-OLD-SUPPLIER",
    selectedSupplierSku: "BUS-OLD-SUPPLIER",
    selectedVendorSku: "",
    barcode: "045242123456",
    pendingCatalogResolution: true,
    reviewStatus: "needs_catalog_link"
  }]
}, [{ ...purchaseOrderLines[0], upc: "", catalogBarcode: "045242123456" }]);
assert.equal(currentCatalogIdentity.lines[0].sku, "BUS48228441CEI");
assert.equal(currentCatalogIdentity.lines[0].countedQty, 20);
assert.equal(currentCatalogIdentity.lines[0].pendingCatalogResolution, false);
assert.equal(currentCatalogIdentity.lines[0].reviewStatus, "unreviewed");

const historicalUnknown = reconcileWarehouseAuditPurchaseOrderCatalog({
  ...audit,
  purchaseOrderExpectedLines: [{
    ...audit.purchaseOrderExpectedLines[0],
    sku: "",
    upc: "",
    vendorItemNumber: "old-import-reference",
    manufacturerSku: "old-import-reference",
    supplierSku: "old-import-reference"
  }],
  lines: [],
  unknownBarcodes: [{
    barcode: "045242123456",
    count: 20,
    locationBin: "SI2-COUNT",
    scannedAt: "2026-11-23T14:00:00.000Z",
    lastScannedBy: "Warehouse user",
    receivingContributors: [{ user: "Warehouse user", quantity: 20 }]
  }]
}, [{ ...purchaseOrderLines[0], upc: "", catalogBarcode: "045242123456" }]);
assert.equal(historicalUnknown.unknownBarcodes.length, 0);
assert.equal(historicalUnknown.lines.length, 1);
assert.equal(historicalUnknown.lines[0].sku, "BUS48228441CEI");
assert.equal(historicalUnknown.lines[0].countedQty, 20);
assert.equal(historicalUnknown.lines[0].receivingPurchaseOrderLineId, "po-line-1");
assert.equal(historicalUnknown.lines[0].historicalUnknownBarcodeReconciled, true);
assert.deepEqual(historicalUnknown.lines[0].receivingContributors, [{ user: "Warehouse user", quantity: 20 }]);

const unmatchedHistoricalUnknown = reconcileWarehouseAuditPurchaseOrderCatalog({
  ...audit,
  lines: [],
  unknownBarcodes: [{ barcode: "999999999999", count: 3 }]
}, purchaseOrderLines);
assert.equal(unmatchedHistoricalUnknown.lines.length, 0);
assert.equal(unmatchedHistoricalUnknown.unknownBarcodes.length, 1);

const canceledExpectedLine = reconcileWarehouseAuditPurchaseOrderCatalog({
  ...audit,
  lines: [],
  unknownBarcodes: []
}, [{
  ...purchaseOrderLines[0],
  qty: 20,
  receivedQty: 0,
  canceledQty: 20
}]);
assert.equal(canceledExpectedLine.purchaseOrderExpectedLines.length, 0, "Canceled PO lines must disappear from an active receipt audit.");

const completedExpectedLine = reconcileWarehouseAuditPurchaseOrderCatalog({
  ...audit,
  status: "completed",
  lines: [{
    id: "completed-scan",
    sku: "BUS-RESOLVED",
    receivingPurchaseOrderLineId: "po-line-1",
    receivingPurchaseOrderLineIndex: 0,
    countedQty: 20
  }],
  unknownBarcodes: []
}, [{
  ...purchaseOrderLines[0],
  qty: 20,
  receivedQty: 20
}]);
assert.equal(completedExpectedLine.purchaseOrderExpectedLines.length, 1, "Completed receipt audits retain the PO expectation recorded at receiving time.");
assert.equal(completedExpectedLine.purchaseOrderExpectedLines[0].expectedQty, 20);

const recoveredCompletedExpectedLine = reconcileWarehouseAuditPurchaseOrderCatalog({
  id: "completed-audit-with-stripped-expectation",
  reason: "purchase_order_receipt",
  status: "completed",
  linkedPurchaseOrderNumber: "PO#143696",
  supplierName: "True Value",
  purchaseOrderExpectedLines: [],
  lines: [{
    id: "completed-scan-with-assignment",
    sku: "BUS210787TRV",
    barcode: "045242167234",
    selectedSupplierSku: "210787",
    receivingPurchaseOrderLineId: "po-line-received",
    receivingPurchaseOrderLineIndex: 0,
    countedQty: 30
  }, {
    id: "completed-scan-same-line-second-bin",
    sku: "BUS210787TRV",
    barcode: "045242167234",
    receivingPurchaseOrderLineId: "po-line-received",
    receivingPurchaseOrderLineIndex: 0,
    countedQty: 1,
    locationBin: "B-2"
  }],
  unknownBarcodes: []
}, [{
  id: "po-line-received",
  lineIndex: 0,
  sku: "BUS210787TRV",
  title: "21PC BLK Oxide Bit Set",
  sourceItemNumber: "210787",
  upc: "45242167234",
  qty: 30,
  receivedQty: 30,
  resolutionStatus: "resolved"
}]);
assert.equal(recoveredCompletedExpectedLine.purchaseOrderExpectedLines.length, 1, "completed audits recover expected rows previously stripped after posting");
assert.equal(recoveredCompletedExpectedLine.purchaseOrderExpectedLines[0].expectedQty, 30);
assert.equal(recoveredCompletedExpectedLine.purchaseOrderExpectedLines[0].supplierSku, "210787");
assert.equal(recoveredCompletedExpectedLine.purchaseOrderExpectedLines[0].recoveredFromCompletedScan, true);

const shortenedUpcScans = reconcileWarehouseAuditPurchaseOrderCatalog({
  id: "audit-211",
  reason: "purchase_order_receipt",
  supplierName: "CEI",
  purchaseOrderExpectedLines: [{
    id: "po-line-upc",
    lineIndex: 0,
    sku: "BUS439632DIB",
    title: "PO item",
    upc: "00045242468850",
    expectedQty: 22
  }],
  lines: [{
    id: "scan-main",
    sku: "BUS439632DIB",
    receivingCatalogSku: "BUS439632DIB",
    receivingPurchaseOrderLineId: "po-line-upc",
    receivingPurchaseOrderLineIndex: 0,
    barcode: "045242468850",
    catalogBarcode: "00045242468850",
    countedQty: 19,
    firstScannedAt: "2026-11-20T10:00:00.000Z",
    lastScannedAt: "2026-11-20T10:10:00.000Z",
    receivingContributors: [{ user: "Luis", quantity: 19, firstScannedAt: "2026-11-20T10:00:00.000Z", lastScannedAt: "2026-11-20T10:10:00.000Z" }]
  }],
  unknownBarcodes: [{
    id: "scan-short-11",
    barcode: "04524246885",
    count: 1,
    scannedAt: "2026-11-20T10:11:00.000Z",
    receivingContributors: [{ user: "Luis", quantity: 1, firstScannedAt: "2026-11-20T10:11:00.000Z", lastScannedAt: "2026-11-20T10:11:00.000Z" }]
  }, {
    id: "scan-short-10",
    barcode: "4524246885",
    count: 1,
    scannedAt: "2026-11-20T10:12:00.000Z",
    receivingContributors: [{ user: "Ana", quantity: 1, firstScannedAt: "2026-11-20T10:12:00.000Z", lastScannedAt: "2026-11-20T10:12:00.000Z" }]
  }]
}, [{
  id: "po-line-upc",
  sku: "BUS439632DIB",
  productId: "catalog-bus439632dib",
  title: "PO item",
  upc: "00045242468850",
  qty: 22,
  receivedQty: 0,
  resolutionStatus: "resolved"
}]);
assert.equal(shortenedUpcScans.unknownBarcodes.length, 0, "short UPC scans are absorbed into their exact PO line");
assert.equal(shortenedUpcScans.lines.length, 1, "the same PO line is displayed once after reconciliation");
assert.equal(shortenedUpcScans.lines[0].countedQty, 21, "all physical scans remain counted");
assert.deepEqual(shortenedUpcScans.lines[0].mergedRawBarcodes.sort(), ["04524246885", "045242468850", "4524246885"].sort());
assert.equal(shortenedUpcScans.lines[0].receivingContributors.reduce((sum, entry) => sum + Number(entry.quantity || 0), 0), 21, "scan attribution is preserved while rows merge");

const consolidatedAuditSku = reconcileWarehouseAuditPurchaseOrderCatalog({
  id: "audit-211-consolidated",
  reason: "purchase_order_receipt",
  purchaseOrderExpectedLines: [{
    id: "po-line-unresolved",
    lineIndex: 0,
    sku: "",
    vendorItemNumber: "48-22-2940",
    manufacturerSku: "48-22-2940",
    expectedQty: 10
  }],
  lines: [{
    id: "audit-line-consolidated",
    productId: "catalog-bus48222940",
    sku: "BUS48222940",
    receivingCatalogSku: "BUS48222940",
    receivingOriginalSku: "DPS10267",
    catalogIdentityResolvedFromAlias: true,
    manufacturerSku: "48-22-2940",
    catalogBarcode: "045242953264",
    countedQty: 10
  }],
  unknownBarcodes: []
}, [{
  id: "po-line-unresolved",
  lineIndex: 0,
  sku: "",
  sourceItemNumber: "48-22-2940",
  manufacturerSku: "48-22-2940",
  qty: 10,
  receivedQty: 0,
  resolutionStatus: "unresolved"
}]);
assert.equal(consolidatedAuditSku.purchaseOrderExpectedLines[0].sku, "BUS48222940", "a unique consolidated audit SKU resolves the matching unresolved PO line");
assert.equal(consolidatedAuditSku.purchaseOrderExpectedLines[0].catalogIdentityResolvedFromAudit, true);
assert.equal(consolidatedAuditSku.lines[0].receivingPurchaseOrderLineId, "po-line-unresolved");
assert.equal(consolidatedAuditSku.lines[0].receivingOriginalSku, "DPS10267");
assert.equal(consolidatedAuditSku.lines[0].countedQty, 10);

const sharedUpcStillAmbiguous = reconcileWarehouseAuditPurchaseOrderCatalog({
  id: "audit-shared-upc",
  reason: "purchase_order_receipt",
  purchaseOrderExpectedLines: [{ id: "shared-a", lineIndex: 0, sku: "SUPPLIER-A", upc: "045242468850", expectedQty: 1 }, { id: "shared-b", lineIndex: 1, sku: "SUPPLIER-B", upc: "00045242468850", expectedQty: 1 }],
  lines: [],
  unknownBarcodes: [{ id: "unassigned-shared", barcode: "4524246885", count: 1 }]
}, [{ id: "shared-a", sku: "SUPPLIER-A", upc: "045242468850", qty: 1, resolutionStatus: "resolved" }, { id: "shared-b", sku: "SUPPLIER-B", upc: "00045242468850", qty: 1, resolutionStatus: "resolved" }]);
assert.equal(sharedUpcStillAmbiguous.lines.length, 0, "a shared UPC is not assigned without unique PO-line evidence");
assert.equal(sharedUpcStillAmbiguous.unknownBarcodes.length, 1, "ambiguous shared-UPC evidence remains visible for review");

console.log("PO audit catalog identity synchronization tests passed");
