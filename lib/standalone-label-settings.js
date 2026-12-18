const { labelCarriers, serviceIdentity } = require('./standalone-label-preferences');
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const schema = `CREATE TABLE IF NOT EXISTS shipping_label_preferences (
 tenant_id text NOT NULL,company_id text NOT NULL,revision bigint NOT NULL DEFAULT 0,data jsonb NOT NULL DEFAULT '{}',updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(tenant_id,company_id));
 CREATE TABLE IF NOT EXISTS shipping_label_service_catalog (
 tenant_id text NOT NULL,company_id text NOT NULL,service_id text NOT NULL,data jsonb NOT NULL,providers text[] NOT NULL DEFAULT '{}',updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(tenant_id,company_id,service_id));`;
function createLabelSettings({ getPool, tenantId = 'organization-default', companyId = 'linq-usa' }) {
 let initializing;
 const scope = [tenantId, companyId];
 async function init() {
  if (!getPool()) return;
  if (!initializing) initializing = (async () => {
   const client = await getPool().connect();
   try { await client.query('BEGIN'); await client.query("SET LOCAL statement_timeout='15s'"); await client.query("SELECT pg_advisory_xact_lock(hashtext('dataplus-label-preferences-v1'))"); await client.query(schema); await client.query('COMMIT'); }
   catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  })().catch(error => { initializing = null; throw error; });
  await initializing;
 }
 async function read(client = getPool()) {
  if (!client) return { revision: 0, carriers: labelCarriers(), persistent: false };
  await init();
  const [prefs, catalog] = await Promise.all([
   client.query('SELECT revision,data FROM shipping_label_preferences WHERE tenant_id=$1 AND company_id=$2', scope),
   client.query('SELECT data,providers FROM shipping_label_service_catalog WHERE tenant_id=$1 AND company_id=$2 ORDER BY service_id LIMIT 2000', scope)
  ]);
  const row = prefs.rows[0];
  return { revision: Number(row?.revision || 0), carriers: labelCarriers(row?.data?.carriers || [], catalog.rows.map(item => ({ ...item.data, providers: item.providers }))), persistent: true };
 }
 async function save(input) {
  if (!getPool()) throw fail('Saving Labels preferences requires PostgreSQL.', 503);
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Number.isSafeInteger(input.revision) || input.revision < 0 || !Array.isArray(input.carriers) || input.carriers.length > 200 || Object.keys(input).some(key => !['revision', 'carriers'].includes(key))) throw fail('Choose valid Labels carrier preferences.');
  await init(); const client = await getPool().connect();
  try {
   await client.query('BEGIN'); await client.query("SET LOCAL lock_timeout='5s'");
   await client.query('INSERT INTO shipping_label_preferences(tenant_id,company_id) VALUES($1,$2) ON CONFLICT DO NOTHING', scope);
   const row = (await client.query('SELECT revision FROM shipping_label_preferences WHERE tenant_id=$1 AND company_id=$2 FOR UPDATE', scope)).rows[0];
   if (Number(row.revision) !== input.revision) throw fail('Labels preferences changed. Reload the saved settings before saving again.', 409);
   const current = await read(client), seen = new Set();
   const carriers = input.carriers.map(carrier => {
    if (!carrier || typeof carrier !== 'object' || Array.isArray(carrier)) throw fail('Choose valid Labels carriers.');
    const known = current.carriers.find(row => row.id === carrier.id);
    if (!known || seen.has(carrier.id) || typeof carrier.enabled !== 'boolean' || !Array.isArray(carrier.services) || carrier.services.length > 2000 || Object.keys(carrier).some(key => !['id', 'enabled', 'services'].includes(key))) throw fail('Choose only carriers shown in Labels settings.');
    seen.add(carrier.id); const services = new Set();
    return { id: carrier.id, enabled: carrier.enabled, services: carrier.services.map(service => {
     if (!service || typeof service !== 'object' || Array.isArray(service)) throw fail('Choose valid Labels services.');
     if (!known.services.some(row => row.id === service.id) || services.has(service.id) || typeof service.enabled !== 'boolean' || Object.keys(service).some(key => !['id', 'enabled'].includes(key))) throw fail('Choose only services shown for this carrier.');
     services.add(service.id); return { id: service.id, enabled: service.enabled };
    }) };
   });
   // Merge switches with the current catalog so discovery cannot erase a saved choice.
   const merged = current.carriers.map(carrier => {
    const selected = carriers.find(row => row.id === carrier.id);
    return { id: carrier.id, enabled: selected?.enabled ?? carrier.enabled, services: carrier.services.map(service => ({ id: service.id, enabled: selected?.services.find(row => row.id === service.id)?.enabled ?? service.enabled })) };
   });
   await client.query('UPDATE shipping_label_preferences SET data=$3,revision=revision+1,updated_at=now() WHERE tenant_id=$1 AND company_id=$2', [...scope, { carriers: merged }]);
   await client.query('COMMIT'); return read();
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
 }
 async function discover(provider, rates = []) {
  if (!getPool()) return;
  const records = new Map();
  for (const rate of rates.slice(0, 1000)) { const identity = serviceIdentity(rate); if (identity) records.set(identity.id, identity); }
  if (!records.size) return; await init();
  await getPool().query(`INSERT INTO shipping_label_service_catalog(tenant_id,company_id,service_id,data,providers)
   SELECT $1,$2,item->>'id',item,ARRAY[$3]::text[] FROM jsonb_array_elements($4::jsonb) item
   ON CONFLICT(tenant_id,company_id,service_id) DO UPDATE SET data=excluded.data,providers=(SELECT array_agg(DISTINCT value) FROM unnest(shipping_label_service_catalog.providers||excluded.providers) value),updated_at=now()`, [...scope, provider, JSON.stringify([...records.values()])]);
 }
 return { init, read, save, discover };
}
module.exports = { createLabelSettings, schema };
