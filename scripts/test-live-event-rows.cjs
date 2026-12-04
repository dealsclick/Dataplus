const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildLiveEventRows } = require('../web/src/lib/live-event-rows.ts');

const tiktok = { id: 'tiktok-1', sessionNumber: 'LS-108', channel: 'tiktok_live', reservedUnits: 66 };
const ebay = { id: 'ebay-1', sessionNumber: 'LS-109', channel: 'ebay_live', channelEventId: 'eBayEvent' };
const scheduled = { id: 'draft-1', sessionNumber: 'LS-107', channel: 'tiktok_live', status: 'ready' };

test('combines channels and places linked inventory on its event instead of adding a duplicate row', () => {
  const rows = buildLiveEventRows(
    [tiktok, ebay, scheduled],
    [{ accountId: 'shop-a', liveId: 'room-1', assigned: true, dataPlusSessionId: tiktok.id, startTime: '2026-11-30T15:00:00Z' }],
    [{ eventId: 'eBayEvent', lastOrderAt: '2026-12-03T20:00:00Z' }],
    []
  );
  assert.deepEqual(rows.map(row => [row.kind, row.session?.sessionNumber]), [
    ['ebay', 'LS-109'], ['tiktok', 'LS-108'], ['session', 'LS-107'],
  ]);
  assert.equal(rows[1].session.reservedUnits, 66);
});

test('active TikTok entries merge with saved rooms and retain active-only broadcasts', () => {
  const saved = { accountId: 'shop-a', liveId: 'room-1', status: 'ended', assigned: true, dataPlusSessionNumber: 'LS-107' };
  const active = { accountId: 'shop-a', liveId: 'room-1', matched: true, sessionId: tiktok.id };
  const otherShop = { ...saved, accountId: 'shop-b', assigned: false };
  const activeOnly = { accountId: 'shop-a', liveId: 'room-2' };
  const rows = buildLiveEventRows([tiktok, scheduled], [saved, otherShop], [], [active, active, activeOnly]);
  const activeRows = rows.filter(row => row.live);
  assert.equal(activeRows.length, 2);
  const merged = activeRows.find(row => row.broadcast.liveId === 'room-1');
  assert.equal(merged.event, saved);
  assert.equal(merged.session, tiktok);
  assert.equal(merged.sessionReference, tiktok.id, 'a stale history snapshot must not lend its LS number to a different active link');
  assert.ok(rows.some(row => row.kind === 'session' && row.session === scheduled));
  assert.ok(rows.some(row => row.event === otherShop && !row.live));
});

test('keeps unlinked and ambiguous eBay events visible without picking an inventory session', () => {
  const second = { ...ebay, id: 'ebay-2' };
  const discovery = { eventId: 'eBayEvent', lastOrderAt: '2026-12-03T20:00:00Z' };
  const rows = buildLiveEventRows([ebay, second], [], [discovery, discovery, { ...discovery, eventId: 'other' }], []);
  const detected = rows.filter(row => row.kind === 'ebay');
  assert.equal(detected.length, 2);
  assert.ok(detected.find(row => row.event === discovery).ambiguous);
  assert.ok(detected.every(row => !row.session && !row.live));
  assert.equal(rows.filter(row => row.kind === 'session').length, 2);
});
