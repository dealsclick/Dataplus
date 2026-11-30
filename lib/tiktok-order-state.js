const normalize = value => String(value || '').trim().toLowerCase();
const terminalShipmentStatuses = new Set(['fulfilled', 'shipped', 'delivered', 'completed', 'complete']);
const pendingTikTokStatuses = new Set(['on_hold', 'awaiting_shipment', 'awaiting_collection']);

function importedTikTokShipment(shipment = {}) {
  return normalize(shipment.source).includes('tiktok')
    && normalize(shipment.provider).includes('tiktok')
    && normalize(shipment.purchaseOrigin) === 'external';
}

function falsePackageShipment(shipment = {}) {
  return importedTikTokShipment(shipment)
    && terminalShipmentStatuses.has(normalize(shipment.status || shipment.fulfillmentStatus))
    && Boolean(String(shipment.packageId || '').trim())
    && !String(shipment.trackingNumber || '').trim()
    && !String(shipment.shipDate || '').trim();
}

function shouldRepairTikTokAwaitingShipment(incoming = {}, existing = {}) {
  const current = existing && typeof existing === 'object' ? existing : {};
  if (normalize(incoming.source || incoming.channelSource) !== 'tiktok shop') return false;
  const raw = incoming.external?.rawOrder || {};
  if (!pendingTikTokStatuses.has(normalize(raw.status))) return false;
  if (raw.rts_time || raw.collection_time || raw.delivery_time || raw.tracking_number) return false;
  const currentShipments = Array.isArray(current.shipments) ? current.shipments : [];
  if (!currentShipments.some(falsePackageShipment)) return false;
  if (currentShipments.some(shipment => terminalShipmentStatuses.has(normalize(shipment.status || shipment.fulfillmentStatus)) && !falsePackageShipment(shipment))) return false;
  return ['fulfilled', 'shipped', 'delivered', 'completed', 'complete', 'done'].some(status => [
    current.status,
    current.fulfillmentStatus,
    current.operationalStatus,
    current.workflowStatus
  ].some(value => normalize(value) === status));
}

function repairTikTokAwaitingShipment(order = {}, incoming = {}, existing = {}, now = new Date().toISOString()) {
  if (!shouldRepairTikTokAwaitingShipment(incoming, existing)) return false;
  order.status = incoming.status || 'processing';
  order.fulfillmentStatus = incoming.fulfillmentStatus || incoming.status || 'processing';
  order.fulfillmentStage = 'pending';
  order.operationalStatus = 'pending';
  order.workflowStatus = 'pending';
  order.routingLastResult = 'pending';
  order.routingAttemptCount = 0;
  order.routingLastAttemptAt = '';
  order.fulfilledAt = '';
  order.shippedAt = '';
  order.deliveredAt = '';
  order.completedAt = '';
  order.workflowUpdatedAt = now;
  order.updatedAt = now;
  order.tiktokShipmentStateCorrection = {
    correctedAt: now,
    reason: 'TikTok package ID existed without tracking, ship time, or carrier collection evidence.'
  };
  return true;
}

module.exports = { falsePackageShipment, repairTikTokAwaitingShipment, shouldRepairTikTokAwaitingShipment };
