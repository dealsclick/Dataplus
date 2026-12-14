const assert = require("node:assert/strict");
const test = require("node:test");

const {
  allocateRequestedItems,
  applyLaunchJob,
  datedLiveMerchantSku,
  itemMetrics,
  launchCounts,
  launchReadiness,
  liveRoomSessionMatch,
  matchSessionItemToOrderLine,
  reconcileLiveSessions,
  relinkSessionToPurchaseOrder,
  sessionProfitAndLoss,
  sessionTotals,
  smartPurchaseOrderAllocation,
  sourceAvailabilityItems,
} = require("../lib/live-sessions");

test("session P&L uses inherited PO cost and distinguishes free items from missing cost", () => {
  const complete = sessionProfitAndLoss({
    items: [
      { soldQty: 2, unitCost: 15, unitCostKnown: true },
      { soldQty: 1, unitCost: 0, unitCostKnown: true, isFreeItem: true },
    ],
  }, { revenue: 60, revenueSource: "tiktok_live_gmv", currency: "USD", calculatedAt: "2026-11-29T12:00:00.000Z" });

  assert.equal(complete.revenue, 60);
  assert.equal(complete.costOfGoods, 30);
  assert.equal(complete.grossProfit, 30);
  assert.equal(complete.grossMarginPercent, 50);
  assert.equal(complete.complete, true);
  assert.equal(complete.missingCostUnits, 0);

  const pending = sessionProfitAndLoss({
    items: [{ soldQty: 2, unitCost: 0, unitCostKnown: false }],
  }, { revenue: 40 });
  assert.equal(pending.costOfGoods, 0);
  assert.equal(pending.missingCostUnits, 2);
  assert.equal(pending.grossProfit, null);
  assert.equal(pending.complete, false);

  const awaitingOrders = sessionProfitAndLoss({ items: [] }, { revenue: 7142, revenueSource: "tiktok_live_gmv" });
  assert.equal(awaitingOrders.soldUnits, 0);
  assert.equal(awaitingOrders.attributionPending, true);
  assert.equal(awaitingOrders.costOfGoods, 0);
  assert.equal(awaitingOrders.grossProfit, null);
  assert.equal(awaitingOrders.grossMarginPercent, null);
  assert.equal(awaitingOrders.complete, false);
});

test("TikTok active rooms match an explicitly linked DataPlus session", () => {
  const sessions = [
    { id: "session-1", sessionNumber: "LS-101", status: "ready", channel: "tiktok_live", channelAccountId: "shop-1", tiktokCreatorId: "creator-1", channelEventId: "room-101", tiktokStudio: { liveId: "room-101", assignmentMode: "manual" } },
    { id: "session-2", sessionNumber: "LS-102", status: "ready", channel: "tiktok_live", channelAccountId: "shop-1", tiktokCreatorId: "creator-1" },
  ];
  const match = liveRoomSessionMatch(sessions, { accountId: "shop-1", creatorId: "creator-1" }, { liveId: "room-101", status: "LIVE" });
  assert.equal(match.session.id, "session-1");
  assert.equal(match.matchMode, "explicit_room");
});

test("a source-only active event remains an explicit TikTok room assignment", () => {
  const match = liveRoomSessionMatch([{
    id: "session-source-link",
    sessionNumber: "LS-104",
    status: "live",
    channel: "tiktok_live",
    channelAccountId: "shop-1",
    tiktokCreatorId: "creator-1",
    channelEventId: "room-source-link",
    tiktokStudio: { liveId: "room-source-link", assignmentMode: "live_event_source" },
    sourceReconciliation: { mode: "live_event_source", purchaseOrderNumber: "PO#141088" },
    items: []
  }], { accountId: "shop-1", creatorId: "creator-1" }, { liveId: "room-source-link", status: "LIVE" });
  assert.equal(match.session.id, "session-source-link");
  assert.equal(match.matchMode, "explicit_room");
});

test("a legacy TikTok channel event ID is not an explicit room assignment", () => {
  const match = liveRoomSessionMatch([{
    id: "session-legacy",
    sessionNumber: "LS-103",
    status: "live",
    channel: "tiktok_live",
    channelAccountId: "shop-1",
    tiktokCreatorId: "creator-1",
    channelEventId: "room-legacy",
    tiktokStudio: { liveId: "room-legacy", assignmentMode: "channel_event" }
  }], { accountId: "shop-1", creatorId: "creator-1" }, { liveId: "room-legacy", status: "LIVE" });
  assert.equal(match.session, null);
  assert.equal(match.matchMode, "unassigned");
});

test("TikTok active-room detection leaves broadcasts unassigned without an exact room link", () => {
  const sessions = [
    { id: "session-1", sessionNumber: "LS-101", status: "ready", channel: "tiktok_live", channelAccountId: "shop-1", tiktokCreatorId: "creator-1" },
    { id: "session-2", sessionNumber: "LS-102", status: "ready", channel: "tiktok_live", channelAccountId: "shop-1", tiktokCreatorId: "creator-1" },
  ];
  const match = liveRoomSessionMatch(sessions, { accountId: "shop-1", creatorId: "creator-1" }, { liveId: "room-202", status: "LIVE" });
  assert.equal(match.session, null);
  assert.equal(match.matchMode, "unassigned");
  assert.deepEqual(match.candidateSessionNumbers, ["LS-101", "LS-102"]);
});

test("TikTok active-room detection never guesses from title, schedule, or a sole candidate", () => {
  const match = liveRoomSessionMatch([{
    id: "session-1",
    sessionNumber: "LS-103",
    title: "Friday tools",
    status: "ready",
    channel: "tiktok_live",
    channelAccountId: "shop-1",
    tiktokCreatorId: "creator-1",
    scheduledStartAt: "2026-11-28T12:00:00.000Z"
  }], { accountId: "shop-1", creatorId: "creator-1" }, {
    liveId: "room-external",
    title: "Friday tools",
    status: "LIVE",
    startTime: "2026-11-28T12:00:00.000Z"
  });
  assert.equal(match.session, null);
  assert.equal(match.matchMode, "unassigned");
});

test("active sessions cannot reserve the same physical source units twice", () => {
  const first = sessionTotals({
    id: "session-1",
    status: "ready",
    items: [{ sourceKey: "purchase_order:po-1:line-1", sourceAvailableQty: 10, reservedQty: 6 }],
  });
  const [second] = allocateRequestedItems([{
    sourceKey: "purchase_order:po-1:line-1",
    sourceAvailableQty: 10,
    requestedQty: 6,
  }], [first]);

  assert.equal(second.reservedQty, 4);
  assert.equal(second.shortageQty, 2);
  assert.equal(second.remainingQty, 4);
});

test("a PO can supply another session while oversold demand remains short", () => {
  const first = sessionTotals({
    id: "session-1",
    status: "live",
    items: [{ sourceKey: "purchase_order:po-1:line-1", sourceAvailableQty: 5, reservedQty: 4 }],
  });
  const plan = smartPurchaseOrderAllocation([{
    id: "po-line-1",
    sourceKey: "purchase_order:po-1:line-1",
    sku: "BUS-1",
    upc: "0045242000001",
    sourceAvailableQty: 5,
  }], [{
    id: "order-2",
    orderNumber: "93002",
    status: "paid",
    items: [{ sku: "BUS-1", upc: "0045242000001", quantity: 3 }],
  }], [first]);
  const [second] = allocateRequestedItems(plan.items, [first]);

  assert.equal(plan.summary.matchedUnits, 3);
  assert.equal(plan.summary.allocatableUnits, 1);
  assert.equal(plan.summary.shortageUnits, 2);
  assert.equal(second.reservedQty, 1);
  assert.equal(second.shortageQty, 2);
});

test("sold PO units stay consumed after a session completes while unused units return", () => {
  const completed = sessionTotals({
    id: "session-1",
    status: "completed",
    items: [{
      sourceKey: "purchase_order:po-1:line-1",
      sourceAvailableQty: 10,
      reservedQty: 10,
      soldQty: 4,
      releasedQty: 6,
    }],
  });
  const [next] = allocateRequestedItems([{
    sourceKey: "purchase_order:po-1:line-1",
    sourceAvailableQty: 10,
    requestedQty: 10,
  }], [completed]);

  assert.equal(next.reservedQty, 6);
  assert.equal(next.shortageQty, 4);
});

test("source previews expose only PO units not already reserved or sold", () => {
  const sessions = [
    sessionTotals({
      id: "active-session",
      status: "live",
      items: [{ sourceKey: "purchase_order:po-1:line-1", sourceAvailableQty: 12, reservedQty: 5, soldQty: 2 }],
    }),
    sessionTotals({
      id: "completed-session",
      status: "completed",
      items: [{ sourceKey: "purchase_order:po-1:line-1", sourceAvailableQty: 12, reservedQty: 3, soldQty: 2, releasedQty: 1 }],
    }),
  ];
  const [preview] = sourceAvailabilityItems([{
    sourceKey: "purchase_order:po-1:line-1",
    sourceAvailableQty: 12,
  }], sessions);

  assert.equal(preview.sourceCommittedQty, 7);
  assert.equal(preview.allocatableQty, 5);
  assert.equal(preview.requestedQty, 5);
  assert.equal(preview.reservedQty, 0);
});

test("live order matching uses UPC, then manufacturer part number, then supplier SKU", () => {
  const item = {
    upc: "0045242167234",
    manufacturerSku: "48-89-2801",
    supplierSku: "BUS210787TRV",
  };
  assert.equal(matchSessionItemToOrderLine(item, {
    upc: "0045242167234",
    manufacturerSku: "48-89-2801",
    supplierSku: "BUS210787TRV",
  }).mode, "upc");
  assert.equal(matchSessionItemToOrderLine(item, {
    manufacturerSku: "48-89-2801",
    supplierSku: "BUS210787TRV",
  }).mode, "manufacturer-part-number");
  assert.equal(matchSessionItemToOrderLine(item, { supplierSku: "BUS210787TRV" }).mode, "supplier-sku");
});

test("live order matching resolves a data-dump SKU through its confirmed DP Remote ID", () => {
  const plan = smartPurchaseOrderAllocation([{
    id: "po-145456-line-1",
    sourceKey: "purchase_order:po-145456:line-1",
    productId: "product-true-value",
    sku: "BUS162448TRV",
    catalogRemoteId: "DP3149080",
    catalogRemoteIds: ["DP3149080"],
    manufacturerSku: "48-11-2442",
    sourceAvailableQty: 10,
  }], [{
    id: "tiktok-live-order",
    status: "paid",
    items: [{
      productId: "product-do-it-best",
      sku: "BUS498663DIB",
      originalSku: "48-11-2442",
      catalogRemoteId: "DP3149080",
      catalogRemoteIds: ["DP3149080"],
      quantity: 2,
    }],
  }], []);

  assert.equal(plan.summary.matchedUnits, 2);
  assert.equal(plan.summary.exceptionUnits, 0);
  assert.equal(plan.items[0].sku, "BUS162448TRV");
  assert.deepEqual(plan.items[0].smartMatchModes, ["catalog-remote-id"]);
});

test("shared MPN fallback stays in review when more than one PO identity matches", () => {
  const plan = smartPurchaseOrderAllocation([{
    id: "line-one",
    sourceKey: "purchase_order:po-1:line-one",
    sku: "SUPPLIER-ONE",
    manufacturerSku: "48-11-2442",
    sourceAvailableQty: 2,
  }, {
    id: "line-two",
    sourceKey: "purchase_order:po-1:line-two",
    sku: "SUPPLIER-TWO",
    manufacturerSku: "48-11-2442",
    sourceAvailableQty: 2,
  }], [{
    id: "order-ambiguous-mpn",
    items: [{ manufacturerSkus: ["48-11-2442"], quantity: 1 }],
  }], []);

  assert.equal(plan.summary.matchedUnits, 0);
  assert.equal(plan.summary.ambiguousLines, 1);
  assert.equal(plan.ambiguous[0].matchMode, "manufacturer-part-number");
});

test("LS-105 order 97089 matches PO 141088 after catalog UPC enrichment", () => {
  const plan = smartPurchaseOrderAllocation([{
    id: "po-141088-buy06240738",
    sourceKey: "purchase_order:po-141088:buy06240738",
    sku: "BUY06240738",
    manufacturerSku: "48-32-4082",
    receivedQty: 100,
    sourceAvailableQty: 100,
  }], [{
    id: "tiktok-577722308181790789",
    orderNumber: "97089",
    status: "processing",
    salesOrigin: "tiktok_live",
    isTikTokLive: true,
    tiktokLive: { isLive: true, contentIds: ["7713683768711695134"] },
    items: [{
      sku: "BUY06240738",
      originalSku: "11",
      upc: "045242569465",
      mfrPartNumber: "48-32-4082",
      quantity: 1,
      tiktokLiveContentId: "7713683768711695134",
    }],
  }], []);

  assert.equal(plan.summary.orderCount, 1);
  assert.equal(plan.summary.matchedUnits, 1);
  assert.equal(plan.summary.exceptionUnits, 0);
  assert.equal(plan.items[0].sku, "BUY06240738");
  assert.deepEqual(plan.items[0].smartMatchModes, ["manufacturer-part-number"]);
});

test("ended LIVE orders plan received PO inventory without manual line selection", () => {
  const plan = smartPurchaseOrderAllocation([{
    id: "po-line-upc",
    sourceKey: "purchase_order:po-129492:line-upc",
    sku: "BUS-UPC",
    upc: "0045242167234",
    receivedQty: 8,
    sourceAvailableQty: 8,
  }, {
    id: "po-line-mpn",
    sourceKey: "purchase_order:po-129492:line-mpn",
    sku: "BUS-MPN",
    manufacturerSku: "48-32-4537",
    receivedQty: 5,
    sourceAvailableQty: 5,
  }], [{
    id: "order-1",
    orderNumber: "93001",
    isTikTokLive: true,
    status: "shipped",
    items: [{ upc: "0045242167234", quantity: 3 }],
  }, {
    id: "order-2",
    orderNumber: "93002",
    isTikTokLive: true,
    status: "paid",
    items: [{ manufacturerSku: "48-32-4537", quantity: 2 }],
  }, {
    id: "order-canceled",
    status: "canceled",
    items: [{ upc: "0045242167234", quantity: 20 }],
  }], [{
    id: "other-session",
    status: "live",
    items: [{ sourceKey: "purchase_order:po-129492:line-upc", sourceAvailableQty: 8, reservedQty: 2 }],
  }]);

  assert.equal(plan.summary.orderCount, 2);
  assert.equal(plan.summary.ignoredOrders, 1);
  assert.equal(plan.summary.demandUnits, 5);
  assert.equal(plan.summary.matchedUnits, 5);
  assert.equal(plan.summary.allocatableUnits, 5);
  assert.equal(plan.summary.shortageUnits, 0);
  assert.deepEqual(plan.items.map((item) => [item.sku, item.requestedQty, item.allocatableQty]), [
    ["BUS-UPC", 3, 6],
    ["BUS-MPN", 2, 5],
  ]);
});

test("post-event PO planning leaves ambiguous and missing identifiers for review", () => {
  const plan = smartPurchaseOrderAllocation([{
    id: "line-a",
    sourceKey: "purchase_order:po-1:line-a",
    sku: "SUPPLIER-A",
    upc: "0012345678905",
    receivedQty: 2,
    sourceAvailableQty: 2,
  }, {
    id: "line-b",
    sourceKey: "purchase_order:po-1:line-b",
    sku: "SUPPLIER-B",
    upc: "0012345678905",
    receivedQty: 2,
    sourceAvailableQty: 2,
  }], [{
    id: "order-ambiguous",
    items: [{ upc: "0012345678905", quantity: 1 }],
  }, {
    id: "order-missing",
    items: [{ sku: "NOT-ON-PO", quantity: 2 }],
  }]);

  assert.equal(plan.items.length, 0);
  assert.equal(plan.summary.ambiguousLines, 1);
  assert.equal(plan.summary.unmatchedLines, 1);
  assert.equal(plan.summary.exceptionUnits, 3);
  assert.deepEqual(plan.ambiguous[0].candidateSkus, ["SUPPLIER-A", "SUPPLIER-B"]);
});

test("linked PO allocation uses source priority and spills into the next PO", () => {
  const plan = smartPurchaseOrderAllocation([{
    id: "po-one-line",
    sourceKey: "purchase_order:po-1:line-1",
    sourcePurchaseOrderId: "po-1",
    sourcePriority: 0,
    sku: "CEI-TOOL",
    upc: "0045242411986",
    sourceAvailableQty: 2,
  }, {
    id: "po-two-line",
    sourceKey: "purchase_order:po-2:line-1",
    sourcePurchaseOrderId: "po-2",
    sourcePriority: 1,
    sku: "TRV-TOOL",
    upc: "0045242411986",
    sourceAvailableQty: 5,
  }], [{
    id: "live-order-1",
    orderNumber: "577675716042199081",
    status: "paid",
    items: [{ upc: "0045242411986", quantity: 4 }],
  }]);

  assert.equal(plan.summary.ambiguousLines, 0);
  assert.equal(plan.summary.matchedUnits, 4);
  assert.equal(plan.summary.allocatableUnits, 4);
  assert.deepEqual(plan.items.map((item) => [item.sourcePurchaseOrderId, item.requestedQty]), [
    ["po-1", 2],
    ["po-2", 2],
  ]);
});

test("the recorded import match mode preserves an original manufacturer SKU", () => {
  const match = matchSessionItemToOrderLine({ manufacturerSku: "48-32-4013" }, {
    originalSku: "48-32-4013",
    skuMappingMode: "manufacturer-part-number",
    sku: "BUS143823TRV",
  });
  assert.equal(match.mode, "manufacturer-part-number");
});

test("changing a session PO keeps the item identity when another supplier shares its MPN", () => {
  const changed = relinkSessionToPurchaseOrder({
    id: "session-104",
    sessionNumber: "LS-104",
    status: "live",
    sourceType: "purchase_order",
    sourceId: "po-test",
    sourcePurchaseOrderId: "po-test",
    sourcePurchaseOrderNumber: "PO-139008",
    items: [{
      id: "session-item-1",
      sku: "BUS796732TRV",
      supplierSku: "BUS796732TRV",
      manufacturerSku: "48-32-4537",
      sourceKey: "purchase_order:po-test:line-old",
      sourceAvailableQty: 2,
      requestedQty: 2,
      reservedQty: 2,
      launchTitle: "Live title",
    }],
  }, [{
    id: "po-line-new",
    sourceKey: "purchase_order:po-real:line-new",
    sku: "BUS368388DIB",
    supplierSku: "BUS368388DIB",
    manufacturerSku: "48-32-4537",
    sourceAvailableQty: 8,
    requestedQty: 8,
  }], [], {
    id: "po-real",
    number: "PO-140001",
    label: "Purchase order PO-140001",
    warehouseId: "warehouse-1",
    warehouseName: "Staten Island 2",
  }, { actor: "Luis", changedAt: "2026-11-27T18:00:00.000Z" });

  assert.equal(changed.sourcePurchaseOrderId, "po-real");
  assert.equal(changed.sourcePurchaseOrderNumber, "PO-140001");
  assert.equal(changed.items.length, 1);
  assert.equal(changed.items[0].id, "session-item-1");
  assert.equal(changed.items[0].sku, "BUS368388DIB");
  assert.equal(changed.items[0].sourceRelinkMatchMode, "manufacturer-part-number");
  assert.equal(changed.items[0].reservedQty, 8);
  assert.equal(changed.items[0].launchTitle, "Live title");
  assert.equal(changed.sourceHistory.at(-1).fromNumber, "PO-139008");
  assert.equal(changed.sourceHistory.at(-1).toNumber, "PO-140001");
});

test("changing a session PO matches UPC before a conflicting MPN and respects other reservations", () => {
  const changed = relinkSessionToPurchaseOrder({
    id: "session-moving",
    status: "ready",
    sourceType: "purchase_order",
    sourceId: "po-old",
    items: [{
      id: "item-upc",
      upc: "0045242167234",
      manufacturerSku: "48-89-2801",
      reservedQty: 1,
    }, {
      id: "item-mpn",
      upc: "0000000000000",
      manufacturerSku: "48-32-4537",
      reservedQty: 1,
    }],
  }, [{
    id: "new-line",
    sourceKey: "purchase_order:po-new:new-line",
    upc: "0045242167234",
    manufacturerSku: "48-32-4537",
    sourceAvailableQty: 5,
    requestedQty: 5,
  }], [{
    id: "other-session",
    status: "live",
    items: [{
      sourceKey: "purchase_order:po-new:new-line",
      sourceAvailableQty: 5,
      reservedQty: 2,
    }],
  }], { id: "po-new", number: "PO-140002" });

  assert.equal(changed.items.length, 1);
  assert.equal(changed.items[0].id, "item-upc");
  assert.equal(changed.items[0].sourceRelinkMatchMode, "upc");
  assert.equal(changed.items[0].reservedQty, 3);
  assert.equal(changed.items[0].shortageQty, 2);
});

test("changing a session PO refuses to detach an unmatched sold item", () => {
  assert.throws(() => relinkSessionToPurchaseOrder({
    id: "session-sold",
    status: "live",
    sourceType: "purchase_order",
    sourceId: "po-old",
    items: [{
      id: "sold-item",
      sku: "BUS796732TRV",
      manufacturerSku: "48-32-4537",
      reservedQty: 2,
      soldQty: 1,
    }],
  }, [{
    id: "different-line",
    sourceKey: "purchase_order:po-new:different-line",
    sku: "BUS999999DIB",
    manufacturerSku: "99-99-9999",
    sourceAvailableQty: 2,
  }], [], { id: "po-new", number: "PO-140003" }), (error) => {
    assert.equal(error.statusCode, 409);
    assert.match(error.message, /sales, shipments, or marketplace launch evidence/);
    return true;
  });
});

test("repeat reconciliation is deterministic and does not count a shipment twice", () => {
  const sessions = [{
    id: "session-1",
    status: "live",
    channel: "ebay_live",
    createdAt: "2026-11-10T12:00:00.000Z",
    items: [{
      id: "item-1",
      sourceKey: "purchase_order:po-1:line-1",
      upc: "0045242167234",
      manufacturerSku: "48-89-2801",
      reservedQty: 8,
      sourceAvailableQty: 8,
    }],
  }];
  const orders = [{
    id: "order-1",
    orderNumber: "89954",
    isEbayLive: true,
    status: "shipped",
    items: [{ upc: "0045242167234", qty: 3 }],
  }];

  const first = reconcileLiveSessions(sessions, orders);
  const second = reconcileLiveSessions(first, orders);
  assert.equal(first[0].soldUnits, 3);
  assert.equal(first[0].shippedUnits, 3);
  assert.equal(first[0].remainingUnits, 5);
  assert.equal(second[0].soldUnits, 3);
  assert.equal(second[0].shippedUnits, 3);
  assert.equal(second[0].remainingUnits, 5);
});

test("canceled LIVE orders release stale session allocations", () => {
  const sessions = [{
    id: "session-canceled-order",
    status: "completed",
    channel: "tiktok_live",
    channelAccountId: "shop-1",
    channelEventId: "room-canceled",
    tiktokStudio: { liveId: "room-canceled", assignmentMode: "manual" },
    items: [{ id: "item-1", sourceKey: "purchase_order:po-1:line-1", upc: "0045242167234", reservedQty: 2, soldQty: 1, linkedOrderIds: ["order-canceled"] }],
  }];
  const order = {
    id: "order-canceled",
    status: "canceled",
    isTikTokLive: true,
    channelAccountId: "shop-1",
    tiktokLive: { contentIds: ["room-canceled"] },
    liveSessionIds: ["session-canceled-order"],
    items: [{ upc: "0045242167234", quantity: 1, liveSessionId: "session-canceled-order", liveSessionAllocations: [{ liveSessionId: "session-canceled-order", qty: 1 }] }],
  };

  const result = reconcileLiveSessions(sessions, [order]);
  assert.equal(result[0].soldUnits, 0);
  assert.deepEqual(order.liveSessionIds, []);
  assert.deepEqual(order.items[0].liveSessionAllocations, []);
});

test("eBay event ID selects the correct session and persists the order allocation", () => {
  const sessions = [{
    id: "session-older",
    sessionNumber: "LS-201",
    status: "live",
    channel: "ebay_live",
    channelAccountId: "ebay-primary",
    createdAt: "2026-11-10T12:00:00.000Z",
    items: [{ id: "older-item", sourceType: "purchase_order", upc: "0045242167234", receivedQty: 4, reservedQty: 4 }],
  }, {
    id: "session-event",
    sessionNumber: "LS-202",
    status: "live",
    channel: "ebay_live",
    channelAccountId: "ebay-primary",
    channelEventId: "event-202",
    createdAt: "2026-11-10T13:00:00.000Z",
    items: [{ id: "event-item", sourceType: "purchase_order", sourceId: "po-202", upc: "0045242167234", receivedQty: 2, incomingQty: 1, reservedQty: 3 }],
  }];
  const order = {
    id: "order-event",
    orderNumber: "90001",
    isEbayLive: true,
    channelAccountId: "ebay-primary",
    ebayLive: { eventIds: ["event-202"] },
    items: [{ upc: "0045242167234", qty: 3, ebayLiveEventId: "event-202" }],
  };

  const result = reconcileLiveSessions(sessions, [order]);
  assert.equal(result[0].soldUnits, 0);
  assert.equal(result[1].soldUnits, 3);
  assert.deepEqual(order.liveSessionIds, ["session-event"]);
  assert.equal(order.liveSessionId, "session-event");
  assert.equal(order.items[0].liveSessionId, "session-event");
  assert.equal(order.items[0].liveSessionItemId, "event-item");
  assert.equal(order.items[0].liveSessionMatchMode, "upc");
  assert.equal(order.items[0].liveSessionAllocations[0].receivedInventoryQty, 2);
  assert.equal(order.items[0].liveSessionAllocations[0].receivedInventory, true);
});

test("TikTok room ID selects the correct session and persists the order allocation", () => {
  const sessions = [{
    id: "tiktok-other",
    sessionNumber: "LS-103",
    status: "live",
    channel: "tiktok_live",
    channelAccountId: "shop-1",
    channelEventId: "room-other",
    tiktokStudio: { liveId: "room-other", assignmentMode: "manual" },
    createdAt: "2026-11-20T12:00:00.000Z",
    items: [{ id: "other-item", upc: "0045242167234", reservedQty: 2 }],
  }, {
    id: "tiktok-room",
    sessionNumber: "LS-104",
    status: "live",
    channel: "tiktok_live",
    channelAccountId: "shop-1",
    channelEventId: "17421894150",
    tiktokStudio: { liveId: "17421894150", assignmentMode: "manual" },
    createdAt: "2026-11-20T12:00:00.000Z",
    items: [{ id: "room-item", upc: "0045242167234", reservedQty: 2 }],
  }];
  const order = {
    id: "tiktok-order-1",
    orderNumber: "TT-1001",
    isTikTokLive: true,
    channelAccountId: "shop-1",
    tiktokLive: { isLive: true, contentIds: ["17421894150"] },
    items: [{ upc: "0045242167234", quantity: 1, tiktokLiveContentId: "17421894150" }],
  };

  const result = reconcileLiveSessions(sessions, [order]);
  assert.equal(result[0].soldUnits, 0);
  assert.equal(result[1].soldUnits, 1);
  assert.equal(order.liveSessionId, "tiktok-room");
  assert.equal(order.items[0].liveSessionItemId, "room-item");
});

test("TikTok orders with a room ID remain unassigned until that exact room is linked", () => {
  const order = {
    id: "tiktok-order-unassigned",
    isTikTokLive: true,
    channelAccountId: "shop-1",
    createdAt: "2026-11-28T12:05:00.000Z",
    tiktokLive: { isLive: true, contentIds: ["external-room"] },
    items: [{ upc: "0045242167234", quantity: 1, tiktokLiveContentId: "external-room" }]
  };
  const result = reconcileLiveSessions([{
    id: "test-session",
    sessionNumber: "LS-103",
    status: "live",
    channel: "tiktok_live",
    channelAccountId: "shop-1",
    createdAt: "2026-11-28T12:00:00.000Z",
    items: [{ id: "test-item", upc: "0045242167234", reservedQty: 2 }]
  }], [order]);

  assert.equal(result[0].soldUnits, 0);
  assert.deepEqual(order.liveSessionIds, []);
  assert.deepEqual(order.items[0].liveSessionAllocations, []);
});

test("scheduled sessions do not claim earlier orders without an exact event ID", () => {
  const order = {
    id: "order-before",
    isEbayLive: true,
    channelAccountId: "ebay-primary",
    createdAt: "2026-11-10T12:00:00.000Z",
    items: [{ upc: "0045242167234", qty: 1 }],
  };
  const result = reconcileLiveSessions([{
    id: "scheduled-session",
    status: "ready",
    channel: "ebay_live",
    channelAccountId: "ebay-primary",
    scheduledStartAt: "2026-11-10T13:00:00.000Z",
    items: [{ sourceType: "purchase_order", upc: "0045242167234", receivedQty: 1, reservedQty: 1 }],
  }], [order]);

  assert.equal(result[0].soldUnits, 0);
  assert.deepEqual(order.liveSessionIds, []);
  assert.deepEqual(order.items[0].liveSessionAllocations, []);
});

test("a completed session does not absorb orders placed after it ended", () => {
  const result = reconcileLiveSessions([{
    id: "session-1",
    status: "completed",
    channel: "ebay_live",
    startedAt: "2026-11-10T12:00:00.000Z",
    completedAt: "2026-11-10T13:00:00.000Z",
    items: [{ upc: "0045242167234", reservedQty: 5, releasedQty: 5, sourceAvailableQty: 5 }],
  }], [{
    id: "order-after-session",
    isEbayLive: true,
    createdAt: "2026-11-10T14:00:00.000Z",
    items: [{ upc: "0045242167234", qty: 1 }],
  }]);

  assert.equal(result[0].soldUnits, 0);
  assert.equal(result[0].remainingUnits, 0);
});

test("released units leave the active session without changing source inventory", () => {
  const item = itemMetrics({ reservedQty: 10, soldQty: 3, shippedQty: 2, releasedQty: 4 });
  assert.equal(item.remainingQty, 3);
  assert.equal(item.sourceAvailableQty, 0);
});

test("live launch uses manufacturer SKU and remaining reserved quantity", () => {
  const review = launchReadiness({
    id: "session-1",
    status: "ready",
    channel: "tiktok_live",
    channelAccountId: "shop-1",
    channelAccountName: "Island Supply",
    items: [{
      id: "item-1",
      productId: "product-1",
      sku: "BUS210787TRV",
      supplierSku: "210787",
      manufacturerSku: "48-89-2801",
      launchImage: "data:image/png;base64,AAAA",
      salePrice: 24.99,
      reservedQty: 8,
      soldQty: 3,
      releasedQty: 1,
    }],
  }, [{ id: "product-1", sku: "BUS210787TRV", status: "active" }]);

  assert.equal(review.session.items[0].launch.status, "ready");
  assert.equal(review.session.items[0].launch.merchantSku, "48-89-2801");
  assert.equal(review.session.items[0].launch.quantity, 4);
  assert.equal(review.groups[0].merchantSku, "48-89-2801");
  assert.equal(review.groups[0].quantity, 4);
  assert.equal(review.groups[0].salePrice, 24.99);
});

test("live launch inherits the manufacturer SKU from a catalog product matched by session SKU", () => {
  const review = launchReadiness({
    id: "session-sku-only",
    status: "ready",
    channel: "tiktok_live",
    channelAccountId: "shop-1",
    items: [{
      id: "item-1",
      sku: "BUS495-3494-23RESB",
      supplierSku: "3494-23R",
      launchImage: "data:image/png;base64,AAAA",
      reservedQty: 1,
      salePrice: 1,
    }],
  }, [{
    id: "5a6db201-d5a7-4103-80d5-e3e9157cb1c5",
    sku: "BUS495-3494-23RESB",
    mfrPartNumber: "495-3494-23R",
    status: "active",
  }]);

  assert.equal(review.session.items[0].launch.status, "ready");
  assert.equal(review.session.items[0].launch.merchantSku, "495-3494-23R");
  assert.deepEqual(review.session.items[0].launch.productBlockers, []);
});

test("eBay Live appends a stable launch date to the manufacturer SKU", () => {
  const review = launchReadiness({
    id: "session-ebay",
    status: "ready",
    channel: "ebay_live",
    channelAccountId: "ebay-primary",
    scheduleTimeZone: "America/New_York",
    items: [{ id: "item-1", productId: "product-1", manufacturerSku: "48-89-2801", reservedQty: 2 }],
  }, [{ id: "product-1", sku: "BUS210787TRV", status: "active" }], { reviewedAt: "2026-11-18T15:00:00.000Z" });

  assert.equal(review.session.items[0].launch.merchantSkuBase, "48-89-2801");
  assert.equal(review.session.items[0].launch.merchantSku, "48-89-2801-LV-11-18-26");
  assert.equal(review.session.launch.merchantSkuDate, "11-18-26");
  assert.equal(review.groups[0].merchantSku, "48-89-2801-LV-11-18-26");
  assert.equal(datedLiveMerchantSku("A".repeat(60), "11-18-26").length, 50);
});

test("launch counters are derived from the current SKU statuses", () => {
  assert.deepEqual(launchCounts([
    { launch: { status: "ready" } },
    { launch: { status: "queued" } },
    { launch: { status: "publishing" } },
    { launch: { status: "scheduled" } },
    { launch: { status: "live" } },
    { launch: { status: "failed" } },
    { launch: { status: "blocked" } },
  ]), { readyItems: 1, blockedItems: 1, queuedItems: 2, submittedItems: 1, liveItems: 1, failedItems: 1 });
});

test("eBay Live falls back to the DataPlus SKU when the manufacturer SKU is missing", () => {
  const review = launchReadiness({
    id: "session-1",
    status: "ready",
    channel: "ebay_live",
    channelAccountId: "ebay-primary",
    items: [{ id: "item-1", productId: "product-1", sku: "DPS10221", supplierSku: "210787", reservedQty: 2 }],
  }, [{ id: "product-1", sku: "DPS10221", status: "active" }]);

  assert.equal(review.session.items[0].launch.status, "ready");
  assert.equal(review.session.items[0].launch.merchantSkuBase, "DPS10221");
  assert.equal(review.session.items[0].launch.merchantSkuSource, "dataplus_sku");
  assert.match(review.session.items[0].launch.merchantSku, /^DPS10221-LV-/);
  assert.equal(review.groups.length, 1);
});

test("TikTok Live uses a generated DataPlus SKU for audit-discovered inventory without an MPN", () => {
  const review = launchReadiness({
    id: "session-1",
    status: "ready",
    channel: "tiktok_live",
    channelAccountId: "tiktok-primary",
    items: [{ id: "item-1", productId: "product-1", sku: "DPS10221", launchImage: "data:image/png;base64,AAAA", reservedQty: 2, salePrice: 1 }],
  }, [{ id: "product-1", sku: "DPS10221", status: "active" }]);

  assert.equal(review.session.items[0].launch.status, "ready");
  assert.equal(review.session.items[0].launch.merchantSku, "DPS10221");
  assert.equal(review.session.items[0].launch.merchantSkuSource, "dataplus_sku");
  assert.deepEqual(review.session.items[0].launch.sessionBlockers, []);
  assert.deepEqual(review.session.items[0].launch.productBlockers, []);
  assert.equal(review.groups.length, 1);
});

test("TikTok Live gives unidentified audit products stable editable launch titles and photos", () => {
  const review = launchReadiness({
    id: "session-anonymous",
    status: "ready",
    channel: "tiktok_live",
    channelAccountId: "tiktok-primary",
    items: [
      { id: "item-1", productId: "product-1", sku: "DPS10299", title: "Unidentified product 8055443167126", launchImage: "data:image/png;base64,AAAA", reservedQty: 1, salePrice: 1 },
      { id: "item-2", productId: "product-2", sku: "DPS10301", title: "Unidentified product 10078555825918", launchTitle: "Warehouse live special", reservedQty: 1, salePrice: 1 }
    ]
  }, [
    { id: "product-1", sku: "DPS10299", title: "Unidentified product 8055443167126", status: "active" },
    { id: "product-2", sku: "DPS10301", title: "Unidentified product 10078555825918", status: "active" }
  ]);

  assert.equal(review.session.items[0].launch.title, "Random live item #1");
  assert.equal(review.session.items[1].launch.title, "Warehouse live special");
  assert.equal(review.groups[0].title, "Random live item #1");
  assert.equal(review.groups[0].imageDataUrl, "data:image/png;base64,AAAA");
});

test("session readiness blockers stay separate from product corrections", () => {
  const review = launchReadiness({
    id: "session-draft",
    status: "draft",
    channel: "tiktok_live",
    channelAccountId: "tiktok-primary",
    items: [
      { id: "valid-item", productId: "valid-product", sku: "BUS119976TRV", manufacturerSku: "820RL-L", launchImage: "data:image/png;base64,AAAA", reservedQty: 6, salePrice: 1 },
      { id: "missing-mpn", productId: "draft-product", sku: "TEMP10299", launchImage: "data:image/png;base64,AAAA", reservedQty: 1, salePrice: 1 },
    ],
  }, [
    { id: "valid-product", sku: "BUS119976TRV", status: "active" },
    { id: "draft-product", sku: "TEMP10299", status: "active" },
  ]);

  assert.deepEqual(review.summary.blockers, ["Mark the session ready before publishing."]);
  assert.deepEqual(review.session.items[0].launch.productBlockers, []);
  assert.deepEqual(review.session.items[1].launch.productBlockers, ["A manufacturer SKU or generated DataPlus DPS SKU is required as the channel merchant SKU."]);
  assert.ok(review.session.items.every((item) => item.launch.sessionBlockers.includes("Mark the session ready before publishing.")));
});

test("TikTok readiness uses the generic launch image and retires stale failure text", () => {
  const ready = launchReadiness({
    id: "session-photo",
    status: "ready",
    channel: "tiktok_live",
    channelAccountId: "shop-1",
    items: [{
      id: "item-1",
      productId: "product-1",
      manufacturerSku: "495-3494-23R",
      reservedQty: 1,
      salePrice: 1,
      launch: {
        status: "failed",
        error: "TikTok-hosted product image URI is missing.",
        jobId: "job-old",
        jobNumber: 77,
        updatedAt: "2026-11-30T23:28:00.000Z"
      }
    }]
  }, [{ id: "product-1", sku: "BUS495-3494-23RESB", status: "active" }], {
    reviewedAt: "2026-12-02T22:30:00.000Z"
  });

  assert.equal(ready.session.items[0].launch.status, "ready");
  assert.equal(ready.session.items[0].launch.error, "");
  assert.deepEqual(ready.session.items[0].launch.productBlockers, []);
  assert.equal(ready.session.items[0].launch.lastFailure.error, "TikTok-hosted product image URI is missing.");
  assert.equal(ready.session.items[0].launch.lastFailure.jobId, "job-old");
  assert.equal(ready.session.items[0].launch.updatedAt, "2026-12-02T22:30:00.000Z");
});

test("TikTok listing review blocks category and price gaps, then carries session corrections into the launch plan", () => {
  const product = { id: "product-1", sku: "DPS10221", status: "active" };
  const item = { id: "unit-1", productId: product.id, sku: product.sku, reservedQty: 1, title: "Tool kit" };
  const session = { id: "session-1", status: "ready", channel: "tiktok_live", channelAccountId: "shop-1", items: [item] };
  const options = { tiktokProductCheck: row => row.tiktokLaunchCategoryId
    ? { categoryId: row.tiktokLaunchCategoryId, categoryName: "Tools > Combo Kits", imageSource: "Generic fallback" }
    : { issues: ["Choose a TikTok category."] } };
  const blocked = launchReadiness(session, [product], options);
  assert.deepEqual(blocked.session.items[0].launch.productBlockers, ["Choose a TikTok category.", "Enter a positive TikTok starting bid with up to two decimal places."]);
  assert.equal(blocked.groups.length, 0);
  const corrected = { ...item, salePrice: 1, tiktokLaunchCategoryId: "kit-leaf" };
  const ready = launchReadiness({ ...session, items: [corrected] }, [product], options);
  assert.equal(ready.session.items[0].launch.status, "ready");
  assert.equal(ready.session.items[0].launch.imageSource, "Generic fallback");
  assert.equal(ready.groups[0].salePrice, 1);
  assert.equal(ready.groups[0].categoryId, "kit-leaf");
  const conflict = launchReadiness({ ...session, items: [corrected, { ...corrected, id: "unit-2", salePrice: 2 }] }, [product], options);
  assert.equal(conflict.groups.length, 0);
  assert.equal(conflict.summary.blockedItems, 2);
});

test("channel job results persist listing identity and failed rows remain retryable", () => {
  const reviewed = launchReadiness({
    id: "session-1",
    status: "ready",
    channel: "ebay_live",
    channelAccountId: "ebay-primary",
    items: [
      { id: "item-live", productId: "product-1", manufacturerSku: "48-89-2801", reservedQty: 2 },
      { id: "item-failed", productId: "product-2", manufacturerSku: "48-32-4013", reservedQty: 1 },
    ],
  }, [
    { id: "product-1", sku: "BUS210787TRV", status: "active" },
    { id: "product-2", sku: "BUS143823TRV", status: "active" },
  ], { reviewedAt: "2026-11-18T15:00:00.000Z" }).session;
  reviewed.items = reviewed.items.map((item) => ({ ...item, launch: { ...item.launch, status: "queued", jobId: "job-1" } }));
  const applied = applyLaunchJob(reviewed, {
    id: "job-1",
    jobNumber: 42,
    status: "warning",
    phase: "publish_offers",
    processedRows: 2,
    totalRows: 2,
    progressPercent: 100,
    message: "One item needs review.",
    liveSessionLaunchResults: [
      { merchantSku: "48-89-2801-LV-11-18-26", status: "live", listingId: "listing-1", listingUrl: "https://example.test/listing-1" },
      { merchantSku: "48-32-4013-LV-11-18-26", status: "failed", error: "Category mapping is missing." },
    ],
  });

  assert.equal(applied.items[0].launch.status, "live");
  assert.equal(applied.items[0].launch.listingId, "listing-1");
  assert.equal(applied.items[1].launch.status, "failed");
  assert.match(applied.items[1].launch.error, /Category mapping/);
  assert.equal(applied.launch.liveItems, 1);
  assert.equal(applied.launch.failedItems, 1);
  assert.equal(applied.launch.jobPhase, "publish_offers");
  assert.equal(applied.launch.processedItems, 2);
  assert.equal(applied.launch.totalItems, 2);
  assert.equal(applied.launch.progressPercent, 100);
});

test("readiness review does not queue an already submitted merchant SKU again", () => {
  const review = launchReadiness({
    id: "session-1",
    status: "ready",
    channel: "tiktok_live",
    channelAccountId: "shop-1",
    items: [{
      id: "item-1",
      productId: "product-1",
      manufacturerSku: "48-89-2801",
      reservedQty: 2,
      launch: { status: "submitted", listingId: "listing-1" },
    }],
  }, [{ id: "product-1", sku: "BUS210787TRV", status: "active" }]);

  assert.equal(review.session.items[0].launch.status, "submitted");
  assert.equal(review.session.items[0].launch.listingId, "listing-1");
  assert.equal(review.groups.length, 0);
  assert.equal(review.summary.status, "complete");
});

test("a future eBay offer remains scheduled instead of being reported live", () => {
  const reviewed = launchReadiness({
    id: "scheduled-session",
    status: "ready",
    channel: "ebay_live",
    channelAccountId: "ebay-primary",
    items: [{ id: "scheduled-item", productId: "product-1", manufacturerSku: "48-89-2801", reservedQty: 1 }],
  }, [{ id: "product-1", sku: "BUS210787TRV", status: "active" }], { reviewedAt: "2026-11-18T15:00:00.000Z" }).session;
  reviewed.items[0].launch = { ...reviewed.items[0].launch, status: "queued", jobId: "job-scheduled" };
  const applied = applyLaunchJob(reviewed, {
    id: "job-scheduled",
    status: "success",
    liveSessionLaunchResults: [{ merchantSku: "48-89-2801-LV-11-18-26", status: "scheduled", listingId: "listing-future" }],
  });

  assert.equal(applied.items[0].launch.status, "scheduled");
  assert.equal(applied.launch.submittedItems, 1);
  assert.equal(applied.launch.liveItems, 0);
});
