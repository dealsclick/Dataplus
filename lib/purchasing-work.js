const { sourceOrderFullyShipped } = require("./source-order-completion");

const closedRequirementStatuses = new Set([
  "canceled", "cancelled", "canceled_after_submission", "closed", "converted", "deleted",
  "fulfilled", "received", "shipped", "superseded"
]);
const completeLineStatuses = new Set(["closed", "complete", "completed", "delivered", "done", "fulfilled", "shipped"]);
const completeRouteStatuses = new Set(["canceled", "cancelled", "closed", "delivered", "expired", "fulfilled", "shipped"]);
const terminalOrderStatuses = new Set([
  "archived", "canceled", "cancelled", "closed", "complete", "completed", "delivered", "deleted",
  "done", "fulfilled", "refunded", "returned", "shipped", "void", "voided"
]);

function candidatePurchaseRequirements(requirements = []) {
  return (Array.isArray(requirements) ? requirements : [])
    .filter((requirement) => !closedRequirementStatuses.has(String(requirement?.status || "").toLowerCase()));
}

function purchaseRequirementIsActionable(requirement = {}, order = null) {
  if (!order) return false;
  const external = order.external || {};
  if (!order.shipmentCorrection?.active && [
    order.status, order.fulfillmentStatus, order.operationalStatus, order.workflowStatus,
    external.orderFulfillmentStatus, external.fulfillmentStatus, external.shippingStatus
  ].some((status) => terminalOrderStatuses.has(String(status || "").toLowerCase()))) return false;
  if (sourceOrderFullyShipped(order)) return false;
  const route = (order.fulfillmentRoutes || []).find((entry) => String(entry.id || "") === String(requirement.routeId || ""));
  if (route && completeRouteStatuses.has(String(route.status || "").toLowerCase())) return false;
  const lineIndex = Number(requirement.lineIndex ?? route?.lineIndex);
  const lines = order.items || order.lineItems || order.lines || [];
  const line = Number.isInteger(lineIndex) && lineIndex >= 0 ? lines[lineIndex] : null;
  if (!line) return true;
  const orderedQty = Math.max(0, Number(line.qty ?? line.quantity ?? line.quantityOrdered ?? 0));
  const fulfilledQty = Math.max(0, Number(line.fulfilledQty ?? line.fulfilledQuantity ?? line.qtyFulfilled ?? 0));
  const explicitRemaining = Number(line.remainingQty ?? line.remainingQuantity ?? line.unfulfilledQuantity);
  if (completeLineStatuses.has(String(line.fulfillmentStatus || line.status || "").toLowerCase())) return false;
  if (Number.isFinite(explicitRemaining) && explicitRemaining <= 0) return false;
  return !(orderedQty > 0 && fulfilledQty >= orderedQty);
}

function activePurchaseRequirements(requirements = [], orders = []) {
  const candidates = candidatePurchaseRequirements(requirements);
  const orderById = new Map((orders || []).map((order) => [String(order.id || order.orderId || ""), order]));
  const active = candidates.filter((requirement) => purchaseRequirementIsActionable(requirement, orderById.get(String(requirement?.orderId || ""))));
  return { candidates, active, suppressedCount: Math.max(0, candidates.length - active.length) };
}

module.exports = { activePurchaseRequirements, candidatePurchaseRequirements, purchaseRequirementIsActionable };
