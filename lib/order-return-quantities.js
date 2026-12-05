const COMPLETE_STATUSES = new Set(["complete", "completed", "delivered", "done", "fulfilled", "shipped"]);
const CANCELED_RETURN_STATUSES = new Set(["canceled", "cancelled", "denied", "rejected", "void", "voided"]);

const list = (value) => Array.isArray(value) ? value : [];
const normalize = (value) => String(value || "").trim().toLowerCase();
const quantity = (value) => Math.max(0, Math.floor(Number(value) || 0));

function orderReturnLines(order = {}) {
  const lines = list(order.items || order.lineItems || order.lines);
  if (lines.length) return lines;
  return order.sku ? [{ sku: order.sku, title: order.title, qty: order.qty, price: order.total }] : [];
}

function lineMatches(row = {}, line = {}, lineIndex = 0) {
  const rowIndex = Number(row.lineIndex);
  if (Number.isInteger(rowIndex) && rowIndex >= 0) return rowIndex === lineIndex;
  return Boolean(normalize(row.sku) && normalize(row.sku) === normalize(line.sku));
}

function rowQuantity(row = {}) {
  return quantity(row.qtyFulfilled ?? row.fulfilledQty ?? row.fulfilledQuantity ?? row.shippedQty ?? row.shippedQuantity ?? row.deliveredQty ?? row.deliveredQuantity ?? row.qtyAllocated ?? row.qty ?? row.quantity);
}

function directShippedQuantity(line = {}) {
  return quantity(line.qtyFulfilled ?? line.fulfilledQty ?? line.fulfilledQuantity ?? line.shippedQty ?? line.shippedQuantity ?? line.deliveredQty ?? line.deliveredQuantity);
}

function shippedQuantityForLine(order = {}, line = {}, lineIndex = 0) {
  const ordered = quantity(line.qty ?? line.quantity ?? line.quantityOrdered);
  const direct = directShippedQuantity(line);
  const fulfillment = list(order.fulfillmentLines).filter((row) => lineMatches(row, line, lineIndex)).reduce((sum, row) => sum + rowQuantity(row), 0);
  const shipments = list(order.shipments)
    .filter((shipment) => !["canceled", "cancelled", "unshipped", "void", "voided"].includes(normalize(shipment.status)))
    .flatMap((shipment) => list(shipment.lines))
    .filter((row) => lineMatches(row, line, lineIndex))
    .reduce((sum, row) => sum + rowQuantity(row), 0);
  const orderLines = orderReturnLines(order);
  const completedFallback = COMPLETE_STATUSES.has(normalize(line.fulfillmentStatus || line.status))
    || COMPLETE_STATUSES.has(normalize(order.fulfillmentStatus || order.status))
    || (orderLines.length === 1 && list(order.shipments).some((shipment) => COMPLETE_STATUSES.has(normalize(shipment.status))));
  const fallback = completedFallback ? Math.max(ordered, orderLines.length === 1 ? quantity(order.qty) : 0) : 0;
  const shipped = Math.max(direct, fulfillment, shipments, fallback);
  return ordered > 0 ? Math.min(ordered, shipped) : shipped;
}

function returnedQuantityForLine(returns = [], line = {}, lineIndex = 0) {
  return list(returns).reduce((total, record) => {
    if (CANCELED_RETURN_STATUSES.has(normalize(record.status))) return total;
    const items = list(record.items);
    if (items.length) return total + items.filter((item) => lineMatches(item, line, lineIndex)).reduce((sum, item) => sum + quantity(item.qty ?? item.quantity), 0);
    return total + (lineMatches(record, line, lineIndex) ? quantity(record.qty ?? record.quantity) : 0);
  }, 0);
}

function returnQuantityForLine(order = {}, returns = [], lineIndex = 0) {
  const line = orderReturnLines(order)[lineIndex] || {};
  const shippedQty = shippedQuantityForLine(order, line, lineIndex);
  const returnedQty = returnedQuantityForLine(returns, line, lineIndex);
  return { shippedQty, returnedQty, returnableQty: Math.max(0, shippedQty - returnedQty) };
}

function orderWithReturnQuantities(order = {}, returns = []) {
  const lines = orderReturnLines(order);
  return { ...order, items: lines.map((line, lineIndex) => ({ ...line, ...returnQuantityForLine(order, returns, lineIndex) })) };
}

function lineUnitPrice(order = {}, line = {}, lineCount = 0) {
  const price = Number(line.price ?? line.unitPrice ?? line.salePrice ?? 0);
  if (Number.isFinite(price) && price > 0) return price;
  const fallbackQty = quantity(line.qty ?? line.quantity) || (lineCount === 1 ? quantity(order.qty) : 0);
  const orderTotal = Number(order.total || 0);
  return lineCount === 1 && orderTotal > 0 && fallbackQty > 0 ? orderTotal / fallbackQty : 0;
}

function prepareOrderReturnRequest(order = {}, requestedItems = [], existingReturns = []) {
  const lines = orderReturnLines(order);
  const requestedByLine = new Map();
  for (const [requestIndex, item] of list(requestedItems).entries()) {
    const requestedQty = quantity(item.qty ?? item.qtySelected ?? item.quantity);
    if (!requestedQty) continue;
    const suppliedIndex = Number(item.lineIndex);
    let lineIndex = Number.isInteger(suppliedIndex) && suppliedIndex >= 0 && suppliedIndex < lines.length ? suppliedIndex : -1;
    if (lineIndex < 0) {
      const matches = lines.map((line, index) => normalize(line.sku) === normalize(item.sku) ? index : -1).filter((index) => index >= 0);
      if (matches.length === 1) lineIndex = matches[0];
      else if (requestIndex < lines.length) lineIndex = requestIndex;
    }
    if (lineIndex < 0 || !lines[lineIndex]) return { error: `Unable to match returned SKU ${String(item.sku || "").trim() || "unknown"} to this order.` };
    requestedByLine.set(lineIndex, quantity(requestedByLine.get(lineIndex)) + requestedQty);
  }

  const items = [];
  for (const [lineIndex, requestedQty] of requestedByLine) {
    const line = lines[lineIndex];
    const summary = returnQuantityForLine(order, existingReturns, lineIndex);
    if (requestedQty > summary.returnableQty) {
      return { error: `Only ${summary.returnableQty} shipped unit${summary.returnableQty === 1 ? "" : "s"} ${summary.returnableQty === 1 ? "remains" : "remain"} returnable for ${String(line.sku || line.title || `line ${lineIndex + 1}`)}.` };
    }
    items.push({
      sku: String(line.sku || "").trim(),
      title: String(line.title || line.name || line.sku || "").trim(),
      qty: requestedQty,
      price: lineUnitPrice(order, line, lines.length),
      cost: Number(line.unitCost ?? line.cost ?? 0),
      lineIndex,
      shippedQty: summary.shippedQty,
      previouslyReturnedQty: summary.returnedQty
    });
  }
  const validItems = items.filter((item) => item.sku && item.qty > 0);
  return { items: validItems, amount: validItems.reduce((sum, item) => sum + item.qty * item.price, 0) };
}

module.exports = { orderReturnLines, orderWithReturnQuantities, prepareOrderReturnRequest, returnQuantityForLine, returnedQuantityForLine, shippedQuantityForLine };
