const assert = require('node:assert/strict')
const { createCompanyOperationsHandler } = require('../lib/company-operations-http')
const { LEGACY_TENANT, LEGACY_COMPANY } = require('../lib/company-workspaces')

const buy = { tenantId: LEGACY_TENANT, companyId: 'buysupply' }
const other = { tenantId: LEGACY_TENANT, companyId: 'other-company' }
const user = { id: 'operator-1', name: 'Operator One' }
const product = {
  product_id: 'product-1', source_sku: 'SRC-1', company_sku: 'BUY-1', title: 'Company item', barcode: '012345678905',
  mfr_part_number: 'MPN-1', vendor_sku: 'VENDOR-1', uom: 'EA', selected: true, company_status: 'active',
  shared_inventory_enabled: true, shared_qty: 9, shared_reserved: 1, shared_available: 8,
  shared_warehouse_stock: [{ warehouseId: 'linq-shared', warehouseName: 'LINQ shared', qty: 9, reserved: 1, available: 8 }]
}
const baseState = () => ({
  orders: [
    { id: 'order-1', orderNumber: 'BUY-ORDER-1', buyer: 'First Buyer', status: 'open', items: [{ sku: 'BUY-1', title: 'Company item', qty: 2 }] },
    { id: 'order-2', orderNumber: 'BUY-ORDER-2', buyer: 'Second Buyer', status: 'open', items: [{ sku: 'BUY-1', title: 'Company item', qty: 1 }] }
  ], orderDrafts: [], returns: [], customers: [], connections: [], inventory: [], inventoryAllocations: [], warehouseAudits: [], warehouseReceipts: [], inventoryMovements: [],
  warehouses: [
    { id: 'buy-wh', name: 'BuySupply Warehouse', code: 'BUY', status: 'active', isPhysical: true, allowReceiving: true, allowAudits: true, bins: [] },
    { id: 'buy-wh-2', name: 'BuySupply Overflow', code: 'BUY2', status: 'active', isPhysical: true, allowReceiving: true, allowAudits: true, bins: [] }
  ],
  purchaseOrders: [{ id: 'po-1', poNumber: 'BPO-1', status: 'inbound', supplier: 'Supplier One', vendorId: 'vendor-1', warehouseId: 'buy-wh', warehouseName: 'BuySupply Warehouse', items: [{ id: 'po-line-1', sku: 'BUY-1', title: 'Company item', upc: '012345678905', qty: 2, receivedQty: 0 }] }],
  suppliers: [], vendors: [], brands: [], sequence: {}, orderViews: [], quoteTerms: []
})
const states = new Map([[buy.companyId, baseState()], [other.companyId, baseState()]])
const clone = value => JSON.parse(JSON.stringify(value))
const catalogRows = query => {
  const key = String(query || '').toLowerCase()
  return !key || [product.product_id, product.source_sku, product.company_sku, product.barcode, product.mfr_part_number, product.vendor_sku].some(value => String(value).toLowerCase().includes(key)) ? [clone(product)] : []
}
const store = {
  async authorize(_user, scope) { return { id: scope.companyId, name: scope.companyId === buy.companyId ? 'BuySupply' : 'Other Company', profile: {} } },
  async operationalState(_user, scope) { return clone(states.get(scope.companyId) || baseState()) },
  async updateOperationalState(_user, scope, _action, work) {
    const state = states.get(scope.companyId) || baseState()
    const result = await work(state)
    states.set(scope.companyId, state)
    return clone(result)
  },
  async catalog(_user, _scope, query) { return { rows: catalogRows(query), hasMore: false } },
  async catalogProduct(_user, _scope, key) { return catalogRows(key)[0] || null },
  async costs() { return [] },
  async vendorAccounts() { return [{ id: 'vendor-1', name: 'Supplier One', supplier_name: 'Supplier One' }] },
  async companyCarrierAccess() { return [] },
  async companyCarrierPreference() { return { selectionMode: 'lowest_cost', rateTtlMinutes: 30 } }
}
let scope = buy
let response
const handler = createCompanyOperationsHandler({
  store,
  selection: () => scope,
  sendJson: (_res, status, data) => { response = { status, data } },
  sendHtml: () => {},
  parseBody: async req => req.body || {},
  normalizeDraft: value => value,
  buildOrder: value => value,
  exportDraft: () => {},
  sendCsv: (_res, csv, filename) => { response = { status: 200, data: { csv, filename } } },
  rowsToCsv: rows => JSON.stringify(rows),
  verifyWarehouseAuditAdmin: () => ({ user }),
  readSharedCatalogProduct: async () => null,
  readSharedCatalogSupplierCoverage: async () => null,
  readSharedQuoteSupplierOptions: async () => null
})
async function invoke(path, method = 'GET', body) {
  response = null
  const handled = await handler({ method, body }, {}, new URL(path, 'http://localhost'), user)
  return { handled, ...response }
}

;(async () => {
  let result = await invoke('/api/app/references?include=warehouses,vendors')
  assert.equal(result.status, 200)
  assert.equal(result.data.warehouses[0].id, 'buy-wh')
  assert.equal(result.data.vendors[0].id, 'vendor-1')

  result = await invoke('/api/purchasing/receiving-search?q=BPO-1')
  assert.equal(result.status, 200)
  assert.equal(result.data.purchaseOrders.length, 1)

  result = await invoke('/api/purchasing/receiving-recent?limit=10')
  assert.equal(result.status, 200)
  assert.equal(result.data.purchaseOrders[0].poNumber, 'BPO-1')

  result = await invoke('/api/warehouse-audits', 'POST', { warehouseId: 'buy-wh', reason: 'purchase_order_receipt', purchaseOrderId: 'po-1', user: user.name })
  assert.equal(result.status, 200)
  const auditId = result.data.audit.id
  assert.ok(auditId)

  result = await invoke(`/api/warehouse-audits/${auditId}/lookup`, 'POST', { barcode: '012345678905' })
  assert.equal(result.status, 200)
  assert.equal(result.data.matched, true)
  assert.equal(result.data.purchaseOrderLineMatched, true)

  result = await invoke(`/api/warehouse-audits/${auditId}/scan`, 'POST', { barcode: '012345678905', quantity: 2, locationBin: 'A1', user: user.name })
  assert.equal(result.status, 200)
  assert.equal(result.data.audit.countedQty, 2)

  result = await invoke('/api/purchase-orders/po-1/receive', 'POST', { warehouseId: 'buy-wh', sourceAuditId: auditId, sourceAuditNumber: 'CA-000001', items: [{ sku: 'BUY-1', lineIndex: 0, qtyReceived: 2 }], user: user.name })
  assert.equal(result.status, 200)
  const purchaseOrderReceiptId = result.data.receipt.id
  assert.equal(result.data.purchaseOrder.status, 'received')

  result = await invoke(`/api/warehouse-audits/${auditId}/complete`, 'POST', { user: user.name, sourceReceiptId: purchaseOrderReceiptId })
  assert.equal(result.status, 200)
  assert.equal(result.data.audit.status, 'completed')
  assert.equal(result.data.receipt.items[0].qtyReceived, 2)

  result = await invoke('/api/inventory?q=BUY-1')
  assert.equal(result.status, 200)
  assert.equal(result.data.inventory[0].inventoryScope, 'company_warehouses')
  assert.equal(result.data.inventory[0].qty, 2)
  assert.equal(result.data.inventory[0].warehouseStock[0].warehouseId, 'buy-wh')
  assert.equal(states.get(other.companyId).inventory.length, 0, 'BuySupply inventory must not write another company state')

  result = await invoke('/api/inventory/summary?q=BUY-1')
  assert.equal(result.status, 200)
  assert.equal(result.data.physicalOnHand, 2)
  assert.equal(result.data.physicalAvailable, 2)

  result = await invoke('/api/inventory/product-1/transfers', 'POST', { fromWarehouseId: 'buy-wh', toWarehouseId: 'buy-wh-2', qty: 1 })
  assert.equal(result.status, 200)
  assert.equal(result.data.item.warehouseStock.find(row => row.warehouseId === 'buy-wh').qty, 1)
  assert.equal(result.data.item.warehouseStock.find(row => row.warehouseId === 'buy-wh-2').qty, 1)

  result = await invoke('/api/warehouse-receipts', 'POST', { lookup: 'BUY-1', quantity: 2, warehouseName: 'BuySupply Overflow', note: 'Manual receipt' })
  assert.equal(result.status, 200)
  assert.equal(result.data.item.warehouseStock.find(row => row.warehouseId === 'buy-wh-2').qty, 3)
  const manualReceiptId = result.data.receipt.id

  result = await invoke('/api/warehouse-receipts')
  assert.equal(result.status, 200)
  assert.equal(result.data.receipts[0].id, manualReceiptId)

  result = await invoke('/api/inventory/product-1/adjustments', 'POST', { warehouseId: 'buy-wh-2', targetQty: 4, reason: 'cycle_count', preview: true })
  assert.equal(result.status, 200)
  assert.equal(result.data.preview.qtyBefore, 3)
  assert.equal(result.data.preview.qtyAfter, 4)

  result = await invoke('/api/inventory/product-1/adjustments', 'POST', { warehouseId: 'buy-wh-2', targetQty: 4, reason: 'cycle_count' })
  assert.equal(result.status, 200)
  assert.equal(result.data.item.warehouseStock.find(row => row.warehouseId === 'buy-wh-2').qty, 4)

  result = await invoke('/api/inventory/product-1/allocations', 'POST', { orderId: 'order-1', warehouseId: 'buy-wh-2', qty: 1 })
  assert.equal(result.status, 200)
  const allocationId = result.data.allocation.id
  assert.equal(result.data.item.warehouseStock.find(row => row.warehouseId === 'buy-wh-2').reserved, 1)

  result = await invoke(`/api/inventory/product-1/allocations/${allocationId}/reassign`, 'POST', { targetOrderId: 'order-2', warehouseId: 'buy-wh-2', qty: 1 })
  assert.equal(result.status, 200)
  assert.equal(result.data.allocation.orderId, 'order-2')

  result = await invoke(`/api/inventory/product-1/allocations/${allocationId}`, 'DELETE')
  assert.equal(result.status, 200)
  assert.equal(states.get(buy.companyId).inventoryAllocations.length, 0)
  assert.equal(states.get(buy.companyId).inventory[0].warehouseStock.find(row => row.warehouseId === 'buy-wh-2').reserved, 0)

  result = await invoke('/api/inventory/export.csv?q=BUY-1')
  assert.equal(result.status, 200)
  assert.match(result.data.filename, /buysupply-inventory\.csv$/)

  result = await invoke(`/api/warehouse-audits/${auditId}/export`)
  assert.equal(result.status, 200)
  assert.match(result.data.filename, /warehouse-audit\.csv$/)
  assert.equal(states.get(other.companyId).inventory.length, 0, 'Transfer and export must remain company scoped')

  scope = { tenantId: LEGACY_TENANT, companyId: LEGACY_COMPANY }
  result = await invoke('/api/inventory')
  assert.equal(result.handled, false, 'LINQ must continue through the legacy operational handler')

  console.log('Company-scoped BuySupply inventory, receiving, audit, and LINQ isolation checks passed.')
})().catch(error => { console.error(error); process.exitCode = 1 })
