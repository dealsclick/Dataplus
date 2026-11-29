const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { barcodeIdentityKeys } = require("../lib/barcode-identifiers");

const server = fs.readFileSync(path.resolve(__dirname, "..", "server.js"), "utf8");

function functionSource(name) {
  const functionStart = server.indexOf(`function ${name}(`);
  const asyncStart = server.indexOf(`async function ${name}(`);
  const start = asyncStart >= 0 && (functionStart < 0 || asyncStart < functionStart) ? asyncStart : functionStart;
  assert.notEqual(start, -1, `${name} exists`);
  const bodyStart = server.indexOf(") {", start) + 2;
  let depth = 0;
  for (let index = bodyStart; index < server.length; index += 1) {
    if (server[index] === "{") depth += 1;
    if (server[index] === "}") depth -= 1;
    if (depth === 0) return server.slice(start, index + 1);
  }
  throw new Error(`Unable to extract ${name}`);
}

const product = {
  id: "catalog-bus48222940",
  sku: "BUS48222940",
  title: "2PC MULTI-BIT DRIVER SET",
  barcode: "045242953264",
  mfrPartNumber: "48-22-2940"
};
const context = {
  Set,
  barcodeIdentityKeys,
  postgres: {
    readProductByKey: async (sku) => String(sku).toLowerCase() === product.sku.toLowerCase() ? product : null
  }
};
vm.createContext(context);
vm.runInContext([
  functionSource("externalOperationalPoIdentifierKey"),
  functionSource("externalOperationalPoIdentifierKeys"),
  functionSource("externalOperationalBarcodeKeys"),
  functionSource("purchaseOrderAuditExpectedLine"),
  functionSource("purchaseOrderLineNeedsCatalogResolution"),
  functionSource("findPurchaseOrderReceiptLine"),
  functionSource("resolvePurchaseOrderReceiptCatalogLines")
].join("\n"), context);

(async () => {
  const po = { items: [{ id: "po-line-2940", sku: "", title: "Imported line", manufacturerSku: "48-22-2940", resolutionStatus: "unresolved", qty: 10 }] };
  const audit = {
    id: "audit-211",
    auditNumber: "A-211",
    reason: "purchase_order_receipt",
    purchaseOrderExpectedLines: [{ id: "po-line-2940", lineIndex: 0, sku: "BUS48222940", manufacturerSku: "48-22-2940", upc: "045242953264" }],
    lines: [{ id: "audit-line-2940", sku: "BUS48222940", receivingCatalogSku: "BUS48222940", receivingOriginalSku: "DPS10267", receivingPurchaseOrderLineId: "po-line-2940", receivingPurchaseOrderLineIndex: 0, manufacturerSku: "48-22-2940", catalogBarcode: "045242953264", countedQty: 10 }]
  };
  const receiptLines = [{ purchaseOrderLineId: "po-line-2940", lineIndex: 0, sku: "BUS48222940", sourceAuditLineId: "audit-line-2940", qtyReceived: 10 }];
  const resolutions = await context.resolvePurchaseOrderReceiptCatalogLines(po, audit, receiptLines, "Luis");
  assert.equal(resolutions.length, 1);
  assert.equal(po.items[0].sku, "BUS48222940");
  assert.equal(po.items[0].productId, "catalog-bus48222940");
  assert.equal(po.items[0].resolutionStatus, "resolved");
  assert.equal(po.items[0].resolvedFromWarehouseAudit.auditNumber, "A-211");
  assert.equal(receiptLines[0].orderedSku, "BUS48222940");

  const rejectedPo = { items: [{ id: "po-line-other", sku: "", manufacturerSku: "DIFFERENT", resolutionStatus: "unresolved", qty: 1 }] };
  const rejected = await context.resolvePurchaseOrderReceiptCatalogLines(rejectedPo, {
    ...audit,
    purchaseOrderExpectedLines: [{ id: "po-line-other", lineIndex: 0, manufacturerSku: "DIFFERENT", upc: "999999999999" }],
    lines: [{ ...audit.lines[0], receivingPurchaseOrderLineId: "po-line-other", receivingPurchaseOrderLineIndex: 0 }]
  }, [{ purchaseOrderLineId: "po-line-other", lineIndex: 0, sku: "BUS48222940", sourceAuditLineId: "audit-line-2940", qtyReceived: 1 }], "Luis");
  assert.equal(rejected.length, 0, "a stable assignment cannot bypass an identifier mismatch");
  assert.equal(rejectedPo.items[0].resolutionStatus, "unresolved");

  console.log("PO receipts resolve only audit-confirmed canonical catalog lines.");
})().catch((error) => {
  console.error(error.stack || error.message || String(error));
  process.exitCode = 1;
});
