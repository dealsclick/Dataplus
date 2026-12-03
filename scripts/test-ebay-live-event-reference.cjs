const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ebayLiveEventId } = require('../web/src/lib/ebay-live-event-reference.ts');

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
