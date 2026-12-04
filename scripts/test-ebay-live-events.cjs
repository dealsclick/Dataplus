const assert = require('node:assert/strict');
const { test } = require('node:test');
const { isEbayLiveEventId, readEbayLiveEvents, readEbayLiveEventOrderPage, planEbayLiveSession } = require('../lib/ebay-live-events');

const scope = { legacy: true, tenantId: 'linq-tenant', companyId: 'linq', companyName: 'Linq' };
const event = { eventId: 'RoomA', firstOrderAt: '2026-11-15T00:00:00Z', lastOrderAt: '2026-11-16T00:00:00Z', orderCount: 12 };

test('verified imported orders create one scoped tracking session without selecting inventory', () => {
  const canceled = { id: 'earlier', sessionNumber: 'LS-108', channel: 'ebay_live', channelEventId: event.eventId, status: 'canceled' };
  const differentCase = { ...canceled, id: 'different', sessionNumber: 'LS-109', channelEventId: 'rooma', status: 'ready' };
  const next = planEbayLiveSession([canceled, differentCase], event, scope, 'Operator');
  assert.equal(next.result.created, true);
  const session = next.result.session;
  assert.equal(session.sessionNumber, 'LS-110');
  assert.equal(session.channelEventId, event.eventId);
  assert.equal(session.sourceType, 'ebay_event');
  assert.equal(session.companyId, scope.companyId);
  assert.equal(session.ebayEventOrderCount, 12);
  assert.deepEqual(session.items, []);
  assert.equal(session.linkedAuditId, undefined);
  assert.equal(session.sourcePurchaseOrderId, undefined);
  assert.equal(next.warehouseAudit, undefined);
  assert.equal(next.orders, undefined);
  const repeated = planEbayLiveSession(next.sessions, event, scope, 'Operator');
  assert.equal(repeated.result.created, false);
  assert.equal(repeated.result.session.id, session.id);
  assert.equal(repeated.sessions.length, 3);
  assert.throws(() => planEbayLiveSession([...next.sessions, { ...session, id: 'duplicate' }], event, scope, 'Operator'), { statusCode: 409 });
});

test('session creation requires exact event evidence and the legacy company', () => {
  assert.equal(isEbayLiveEventId('pdSZ6359L8nMZn5l'), true);
  assert.equal(isEbayLiveEventId('https://www.ebay.com/ebaylive/events/pdSZ6359L8nMZn5l/stream'), false);
  assert.throws(() => planEbayLiveSession([], null, scope, 'Operator'), { statusCode: 404 });
  assert.throws(() => planEbayLiveSession([], { ...event, orderCount: 0 }, scope, 'Operator'), { statusCode: 404 });
  assert.throws(() => planEbayLiveSession([], event, { ...scope, legacy: false }, 'Operator'), { statusCode: 404 });
});

test('discovery groups imported event IDs before the limit, with case-sensitive tracking queries', async () => {
  const calls = [];
  const db = { query: async query => {
    calls.push(query);
    return { rows: calls.length === 1 ? [event] : [{ order_id: 'order-1', total: 12 }] };
  } };
  assert.deepEqual(await readEbayLiveEvents(db, 'RoomA'), [event]);
  assert.match(calls[0].text, /group by event_id order by max\(order_date\) desc, event_id limit 500/);
  assert.match(calls[0].text, /and event_id = \$1/);
  assert.equal(calls[0].text.match(/limit/gi).length, 1);
  assert.deepEqual(calls[0].values, ['RoomA']);
  assert.deepEqual(await readEbayLiveEventOrderPage(db, 'RoomA', event.firstOrderAt, 5), { ids: ['order-1'], total: 12 });
  assert.deepEqual(calls[1].values, ['RoomA', event.firstOrderAt, 5]);
});
