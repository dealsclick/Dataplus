const { randomUUID } = require('node:crypto');
const { sessionBelongsToScope } = require('./live-sessions');
const { LEGACY_TENANT, LEGACY_COMPANY } = require('./company-workspaces');

const eventIds = path => `(case when jsonb_typeof(raw #> '${path}') = 'array' then raw #> '${path}' else '[]'::jsonb end)`;
const orderEvents = eventIds('{ebayLive,eventIds}');
const externalEvents = eventIds('{external,ebayLive,eventIds}');
const ebayOrders = `lower(coalesce(status, '')) <> 'deleted'
  and lower(coalesce(nullif(source, ''), nullif(channel_source, ''), '')) = 'ebay'
  and coalesce(nullif(tenant_id, ''), '${LEGACY_TENANT}') = '${LEGACY_TENANT}'
  and coalesce(nullif(company_id, ''), '${LEGACY_COMPANY}') = '${LEGACY_COMPANY}'`;

function isEbayLiveEventId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(id);
}

async function readEbayLiveEvents(db, eventId = null) {
  const { rows } = await db.query({
    text: `select event_id as "eventId", min(order_date) as "firstOrderAt", max(order_date) as "lastOrderAt",
             count(distinct order_id)::int as "orderCount"
      from order_records
      cross join lateral jsonb_array_elements_text(${orderEvents} || ${externalEvents}) event(event_id)
      where order_date >= now() - interval '90 days' and ${ebayOrders}
        and (${orderEvents} <> '[]'::jsonb or ${externalEvents} <> '[]'::jsonb)
        and event_id ~ '^[A-Za-z0-9_-]{1,200}$' ${eventId ? 'and event_id = $1' : ''}
      group by event_id order by max(order_date) desc, event_id limit 500`,
    values: eventId ? [eventId] : [], query_timeout: 8_000,
  });
  return rows;
}

async function readEbayLiveEventOrderPage(db, eventId, firstOrderAt, limit) {
  const { rows } = await db.query({
    text: `select order_id, (count(*) over ())::int as total from order_records
      where order_date >= least($2::timestamptz, now() - interval '90 days') and ${ebayOrders}
        and (${orderEvents} ? $1 or ${externalEvents} ? $1)
      order by order_date desc, order_number desc limit $3`,
    values: [eventId, firstOrderAt, limit], query_timeout: 8_000,
  });
  return { ids: rows.map(row => row.order_id), total: rows[0]?.total || 0 };
}

function planEbayLiveSession(rows, event, scope, actor, now = new Date().toISOString()) {
  if (!scope.legacy || !isEbayLiveEventId(event?.eventId) || !event.orderCount || !event.firstOrderAt) {
    throw Object.assign(new Error('No imported eBay orders verify this event.'), { statusCode: 404 });
  }
  const matches = rows.filter(row => sessionBelongsToScope(row, scope) && row.channel === 'ebay_live'
    && (row.channelEventId || row.ebayLiveEventId || row.eventId) === event.eventId
    && !['canceled', 'cancelled'].includes(String(row.status).toLowerCase()));
  if (matches.length > 1) throw Object.assign(new Error('More than one session already matches this eBay event.'), { statusCode: 409 });
  if (matches.length === 1) return { sessions: rows, result: { session: matches[0], created: false } };
  const highest = Math.max(100, ...rows.map(row => Number(String(row.sessionNumber || '').replace(/\D/g, '')) || 0));
  const session = {
    id: randomUUID(), sessionNumber: `LS-${highest + 1}`, title: `eBay Live ${event.eventId}`,
    channel: 'ebay_live', channelLabel: 'eBay Live', channelEventId: event.eventId,
    status: 'completed', sourceType: 'ebay_event', sourceLabel: 'Imported eBay orders', items: [],
    ebayEventFirstOrderAt: new Date(event.firstOrderAt).toISOString(),
    ebayEventLastOrderAt: new Date(event.lastOrderAt).toISOString(), ebayEventOrderCount: event.orderCount,
    tenantId: scope.tenantId, companyId: scope.companyId, companyName: scope.companyName,
    createdAt: now, updatedAt: now, createdBy: actor,
  };
  return { sessions: [...rows, session], result: { session, created: true } };
}

module.exports = { isEbayLiveEventId, readEbayLiveEvents, readEbayLiveEventOrderPage, planEbayLiveSession };
