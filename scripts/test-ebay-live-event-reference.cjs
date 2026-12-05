const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { ebayLiveEventId, ebayLiveEventSessionMatches } = require('../web/src/lib/ebay-live-event-reference.ts');
const { liveEventIdentity } = require('../web/src/lib/live-session-reference.ts');

test('unlinked live events have stable channel-specific references and retain them when an LS is linked', () => {
  const id = 'pdSZ6359L8nMZn5l';
  assert.deepEqual(liveEventIdentity('ebay_live', id), {
    channelLabel: 'eBay Live', eventReference: `EB-${id}`, sessionReference: `EB-${id}`
  });
  assert.deepEqual(liveEventIdentity('ebay_live', id, 'LS-110'), {
    channelLabel: 'eBay Live', eventReference: `EB-${id}`, sessionReference: 'LS-110'
  });
  assert.deepEqual(liveEventIdentity('tiktok_live', '7714070725287545613'), {
    channelLabel: 'TikTok LIVE', eventReference: 'TT-7714070725287545613', sessionReference: 'TT-7714070725287545613'
  });
  assert.equal(liveEventIdentity('tiktok_live', id).eventReference, `TT-${id}`);
  assert.equal(liveEventIdentity('tiktok_live', ' ').sessionReference, '');
});

test('eBay Live event references retain the exact platform ID', () => {
  const id = 'pdSZ6359L8nMZn5l';
  assert.equal(ebayLiveEventId(`  ${id}  `), id);
  assert.equal(ebayLiveEventId(`https://www.ebay.com/ebaylive/events/${id}/stream?tracking=1`), id);
  assert.equal(ebayLiveEventId(`https://ebay.com/ebaylive/events/${id}/`), id);
});

test('other hosts, paths, and malformed IDs do not populate the eBay event field', () => {
  for (const reference of [
    'https://ebay.com.example.org/ebaylive/events/fake/stream',
    'https://example.org/ebaylive/events/fake/stream',
    'https://www.ebay.com/itm/1234',
    'https://www.ebay.com/ebaylive/events/a%2Fb/stream',
    'https://user@www.ebay.com/ebaylive/events/fake/stream',
    'not an event'
  ]) assert.equal(ebayLiveEventId(reference), '', reference);
});

test('discovery links only exact eBay event IDs and never chooses between duplicates', () => {
  const id = 'pdSZ6359L8nMZn5l';
  const match = { channel: 'ebay_live', channelEventId: id, status: 'completed', sessionNumber: 'LS-1' };
  const other = { channel: 'ebay_live', ebayLiveEventId: id, status: 'ready', sessionNumber: 'LS-2' };
  const candidates = [
    { ...match, title: 'Same scheduled show', channelEventId: id.toLowerCase() },
    { ...match, title: 'Same scheduled show', channelEventId: '' },
    { ...match, channel: 'tiktok_live' },
    { ...match, status: 'canceled' }
  ];
  assert.deepEqual(ebayLiveEventSessionMatches(id, candidates), []);
  assert.deepEqual(ebayLiveEventSessionMatches(id, [...candidates, match]), [match]);
  assert.deepEqual(ebayLiveEventSessionMatches(id, [...candidates, match, other]), [match, other]);
});

test('discovery uses the existing page and poll, and never promotes an order to live status', () => {
  const server = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  const ui = fs.readFileSync(path.join(__dirname, '../web/src/components/live-sessions-route.tsx'), 'utf8');
  assert.match(server, /"\/api\/live-sessions\/ebay-events"[\s\S]{0,440}await readRecentEbayLiveEvents\(\)/);
  assert.match(ui, /Promise\.allSettled\(\[checkActiveBroadcasts\(false, true\), checkEbayEvents\(\)\]\)[\s\S]{0,130}30_000/);
  assert.match(ui, /const checkEbayEvents = async \(\) =>[\s\S]{0,260}"\/api\/live-sessions\/ebay-events"/);
  assert.doesNotMatch(server, /ebayEvents: await/);
  const display = ui.slice(ui.indexOf('function LiveEventsTable'), ui.indexOf('function TikTokLiveEventDetail'));
  assert.match(display, /Orders detected/);
  assert.match(display, /Broadcast status unverified/);
  assert.match(display, /Multiple sessions match/);
  assert.match(display, /const live = row\.kind === "tiktok" && row\.live/);
  assert.match(display, /liveEventIdentity\("ebay_live", ebayEventId\)/);
  assert.match(display, /ebayEvent\?\.eventId \|\| \(session\?\.channel === "ebay_live"/);
  assert.doesNotMatch(display, /setInterval|setSessions/);
});
