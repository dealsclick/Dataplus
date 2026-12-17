// Rollback-only temporary-table verification. No application tables are changed.
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { createLabelStore, createStandaloneLabels } = require('../lib/standalone-labels');

async function main() {
  const connectionString = process.env.LABEL_TEST_DATABASE_URL;
  if (!connectionString) throw new Error('Set LABEL_TEST_DATABASE_URL to local PostgreSQL; this test uses only a rollback-only TEMP table.');
  const url = new URL(connectionString);
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname)) throw new Error('Label fixtures require local PostgreSQL.');
  const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await client.query('begin');
    await client.query(`create temporary table shipping_label_documents (
      tenant_id text not null, company_id text not null, kind text not null, id text not null,
      created_at timestamptz not null default now(), data jsonb not null,
      primary key (tenant_id, company_id, kind, id)
    ) on commit drop`);
    const store = createLabelStore({ getPool: () => client, directory: 'unused-postgres-only' });
    let bookings = 0;
    const config = { enabled: true, baseUrl: 'https://api.veeqo.com', apiKey: 'fixture' };
    const service = createStandaloneLabels({ store, context: async () => ({ config, settings: {} }), request: async (url, options) => {
      if (url.endsWith('/rates')) return { remote_shipment_id: 'pg-fixture-remote', request_token: 'fixture-token', quotes: [{ rate_id: 'pg-rate', total_charge: '7.50', currency_code: 'USD', carrier_nice_name: 'USPS', service_name: 'Ground' }] };
      assert.equal(options.method, 'POST'); bookings++;
      return { successful: { 'pg-fixture-remote': { tracking_number: 'pg-tracking', total_charge: { value: 7.5, unit: 'USD' }, label_content: Buffer.from('%PDF-1.4 fixture').toString('base64') } } };
    } });
    const address = { name: 'Fixture', line1: '350 5th Ave', city: 'New York', state: 'NY', postalCode: '10118', country: 'US', phone: '+12125551234' };
    const user = { id: 'pg-label-user', name: 'Fixture' };
    const quote = await service.quote(user, { from: address, to: address, parcel: { weight: 2, length: 12, width: 8, height: 4 }, shipDate: new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) });
    const input = { quoteId: quote.quoteId, rateId: 'pg-rate', confirmPurchase: true };
    await Promise.all(Array.from({ length: 8 }, () => service.buy(user, input)));
    assert.equal(bookings, 1);
    const purchased = await service.buy(user, input);
    assert.equal(purchased.status, 'purchased'); assert.equal(purchased.actualCost.amount, 7.5);
    const duplicateScope = { ...await store.get('purchase', quote.quoteId), id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' };
    await client.query("insert into shipping_label_documents (tenant_id,company_id,kind,id,data) values ('other-tenant','other-company','purchase',$1,$2)", [duplicateScope.id, duplicateScope]);
    assert.equal(await store.get('purchase', duplicateScope.id), null);
    const history = await store.list(1);
    assert.equal(history.labels.length, 1); assert.equal(history.labels[0].labelContent, undefined); assert.equal(history.labels[0].credentialKey, undefined);
    assert.match((await service.file(quote.quoteId)).toString(), /^%PDF-/);
    assert.equal(bookings, 1);
    console.log('PASS PostgreSQL temporary-table label quotes, exclusive purchases, persisted PDF, private history and tenant/company scope; rolled back.');
  } finally { await client.query('rollback').catch(() => {}); await client.end(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
