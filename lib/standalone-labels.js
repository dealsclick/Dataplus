const crypto = require('node:crypto');
const { createLabelVoids, publicVoid, blocksPrinting, verifiedRefund, mergeOutcome, externalVoid } = require('./shipping-label-voids');
const fs = require('node:fs/promises');
const path = require('node:path');
const { countryCode, stateProvinceCode } = require('./ups-rating');

const SCOPE = ['organization-default', 'linq-usa'];
const STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
function text(value, name, required = false, max = 160) {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || value.trim().length > max || /[\x00-\x1f]/.test(value) || (required && !value.trim())) throw fail(`Enter a valid ${name}.`);
  return value.trim();
}
function address(input = {}, name) {
  const result = Object.fromEntries(['name', 'company', 'line1', 'line2', 'city', 'state', 'postalCode', 'phone', 'email'].map(key => [key, text(input[key], `${name} ${key}`, ['name', 'line1', 'city', 'state', 'postalCode'].includes(key))]));
  result.country = countryCode(text(input.country || 'US', `${name} country`));
  result.state = stateProvinceCode(result.state, result.country);
  if (result.country !== 'US' || !STATES.has(result.state) || !/^\d{5}(-\d{4})?$/.test(result.postalCode)) throw fail(`${name} must be a domestic US address in one of the 50 states or DC. Territories and military addresses need customs support.`);
  if (result.phone && (!/^\+?[\d ().-]{10,25}$/.test(result.phone) || result.phone.replace(/\D/g, '').length < 10 || result.phone.replace(/\D/g, '').length > 15)) throw fail(`Enter a valid ${name} phone number.`);
  if (result.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) throw fail(`Enter a valid ${name} email.`);
  return result;
}
function zipDestination(input = {}) {
  const result = Object.fromEntries(['name','company','city','state','postalCode','phone','email'].map(key => [key,text(input[key], 'Ship to '+key, key==='postalCode')]));
  result.country = countryCode(text(input.country || 'US','Ship to country'));
  result.state = stateProvinceCode(result.state,result.country);
  if(result.country!=='US' || !/^\d{5}(-\d{4})?$/.test(result.postalCode) || (result.state && !STATES.has(result.state)))throw fail('Enter a ZIP in the 50 US states or DC.');
  // No invented street and no partial-address path into label normalization.
  return {...result,line1:'',line2:''};
}
function normalizeShipment(input = {}) { return normalizedShipment(input, 'address'); }
function normalizeRateShipment(input = {}, destinationMode = 'address') {
  if(!['address','zip'].includes(destinationMode))throw fail('Choose address or zip destination mode.');
  return normalizedShipment(input,destinationMode);
}
function normalizedShipment(input = {}, destinationMode) {
  const from = address(input.from, 'Ship from'), to = destinationMode==='zip' ? zipDestination(input.to) : address(input.to, 'Ship to');
  const parcel = input.parcel || {};
  const normalized = {};
  for (const key of ['weight', 'length', 'width', 'height']) {
    const value = parcel[key];
    if (!['number', 'string'].includes(typeof value) || String(value).trim() === '' || !Number.isFinite(Number(value)) || Number(value) <= 0 || Number(value) > 10000) throw fail(`Enter a positive package ${key}.`);
    normalized[key] = Number(value);
  }
  normalized.weightUnit = text(parcel.weightUnit || 'lb', 'weight unit');
  normalized.dimensionUnit = text(parcel.dimensionUnit || 'in', 'dimension unit');
  if (!['lb', 'oz', 'kg', 'g'].includes(normalized.weightUnit) || !['in', 'cm'].includes(normalized.dimensionUnit)) throw fail('Choose a supported package unit.');
  const shipDate = text(input.shipDate, 'ship date', true, 10);
  const date = new Date(`${shipDate}T12:00:00Z`);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const lastDate = new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(shipDate) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== shipDate || shipDate < today || shipDate > lastDate) throw fail('Choose a ship date from today through the next 7 days.');
  let freight;
  if (input.freight != null) {
    const classes = '50 55 60 65 70 77.5 85 92.5 100 110 125 150 175 200 250 300 400 500'.split(' ');
    const cls = text(input.freight.class, 'freight class', true), pallets = Number(input.freight.pallets);
    if (!classes.includes(cls) || !Number.isInteger(pallets) || pallets < 1 || pallets > 12) throw fail('Choose a valid freight class and 1 to 12 pallets.');
    const f = input.freight;
    const packageQuantity = Number(f.packageQuantity ?? 1);
    if (!Number.isInteger(packageQuantity) || packageQuantity < 1 || packageQuantity > 10000) throw fail('Enter a valid total freight package quantity.');
    freight = { class: cls, pallets, residential: f.residential === true, originResidential: f.originResidential === true, originLiftgate: f.originLiftgate === true, deliveryLiftgate: f.deliveryLiftgate === true,
      description: text(f.description, 'freight description', false, 140), nmfcNumber: text(f.nmfcNumber, 'NMFC item number', false, 30), packageType: text(f.packageType || 'BOXES', 'freight package type', false, 20), packageQuantity,
      deliveryDate: text(f.deliveryDate, 'freight delivery date', false, 10), pickupStart: text(f.pickupStart || '08:00', 'pickup start', false, 5), pickupEnd: text(f.pickupEnd || '17:00', 'pickup end', false, 5), deliveryStart: text(f.deliveryStart || '08:00', 'delivery start', false, 5), deliveryEnd: text(f.deliveryEnd || '17:00', 'delivery end', false, 5) };
  }
  const uspsOptions = { packaging: text(input.uspsOptions?.packaging || 'CUSTOM', 'USPS packaging', false, 10), priceType: text(input.uspsOptions?.priceType || 'COMMERCIAL', 'USPS pricing', false, 15) };
  if (!['CUSTOM', 'FE', 'FP', 'FA', 'FS', 'FB', 'PL', 'E4', 'E6'].includes(uspsOptions.packaging) || !['COMMERCIAL', 'CONTRACT'].includes(uspsOptions.priceType)) throw fail('Choose valid USPS package and pricing options.');
  return { from, to, parcel: normalized, shipDate, uspsOptions, reference: text(input.reference, 'reference', false, 80), residential: input.residential !== false, ...(freight ? { freight } : {}) };
}
function veeqoAddress(a) {
  return { name: a.name, company: a.company, line1: a.line1, line2: a.line2, town: a.city, county: a.state, postcode: a.postalCode, country_code: a.country, ...(a.phone ? { phone: a.phone } : {}), ...(a.email ? { email: a.email } : {}) };
}
function ratePayload(shipment, reference) {
  const p = shipment.parcel;
  return { from_address: veeqoAddress(shipment.from), to_address: veeqoAddress(shipment.to), parcels: [{ weight: p.weight, weight_unit: p.weightUnit, length: p.length, width: p.width, height: p.height, dimension_unit: p.dimensionUnit }], customer_reference: shipment.reference || reference, preferred_shipment_date: `${shipment.shipDate}T12:00:00Z`, is_amazon_order: false };
}
function normalizeRates(response) {
  const rows = Array.isArray(response.quotes) ? response.quotes : Array.isArray(response.available) ? response.available : [];
  return rows.map(row => {
    const total = row.total_charge;
    const amountValue = typeof total === 'object' && total !== null ? total.value : total ?? row.base_rate;
    const amount = ['string', 'number'].includes(typeof amountValue) && String(amountValue).trim() ? Number(amountValue) : NaN;
    const id = String(row.rate_id || row.id || row.name || '');
    const remoteShipmentId = String(row.remote_shipment_id || response.remote_shipment_id || '');
    const services = {}, serviceOptions = [];
    let unavailableReason = '';
    for (const option of row.shipping_service_options || []) {
      if (typeof option.key !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,159}$/.test(option.key) || ['__proto__', 'constructor', 'prototype', 'remote_shipment_id', 'rate_id', 'request_token', 'label_format'].includes(option.key) || !['select', 'number', 'text'].includes(option.type)) {
        unavailableReason = 'This service returned an unsupported booking option. Review it with Veeqo.'; continue;
      }
      const values = (Array.isArray(option.values) ? option.values : []).filter(v => ['number', 'string'].includes(typeof v.value)).map(v => ({ value: String(v.value), label: String(v.label || v.value) }));
      const insurance = option.key === 'liability_amount' && option.type === 'number';
      let selected = insurance ? 0 : option.default ?? (values.length === 1 ? values[0].value : null);
      if (option.type === 'select' && selected != null && !values.some(v => v.value === String(selected))) selected = null;
      if (selected != null) services[option.key] = selected;
      serviceOptions.push({ key: option.key, title: insurance ? 'Insurance' : String(option.label || option.title || (option.key === 'value_added_service__VAS_GROUP_ID_CONFIRMATION' ? 'Delivery confirmation' : option.key.replace(/^(?:value_added_service__|additional_input__|VAS_GROUP_ID_)/gi, '').replace(/_/g, ' ').toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase()))), type: option.type, required: option.optional !== true && option.required !== false, values, default: selected, ...(Number.isFinite(option.validation?.min) ? { min: option.validation.min } : {}), ...(Number.isFinite(option.validation?.max) ? { max: option.validation.max } : {}) });
      if (option.type === 'select' && !values.length) unavailableReason = 'This service has no valid booking options. Review it with Veeqo.';
    }
    return { id, remoteShipmentId, requestToken: String(row.request_token || response.request_token || ''), carrier: String(row.sub_carrier_id || row.service_carrier || row.carrier_nice_name || row.carrier || 'Veeqo'), service: String(row.service_name || row.title || row.name || 'Shipping'), amount, currency: String(row.currency_code || total?.unit || 'USD').toUpperCase(), deliveryEstimate: String(row.delivery_date || row.delivery_estimate || ''), ownAccount: row.own_account === true, services, serviceOptions, unavailableReason };
  }).filter(row => row.id && row.remoteShipmentId && Number.isFinite(row.amount) && row.amount >= 0 && /^[A-Z]{3}$/.test(row.currency)).sort((a, b) => a.currency.localeCompare(b.currency) || a.amount - b.amount);
}
function publicRate({ remoteShipmentId, requestToken, services, credentialKey, bookingRateId, carrierQuoteId, raw, ...rate }) { return rate; }
function publicPurchase(record) {
  const { labelContent, credentialKey, remoteShipmentId, requestToken, ...visible } = record;
  const labelReady = record.status === 'purchased' && !blocksPrinting(record.cancellation);
  return { ...visible, message:record.cancellation?.message || record.message, cancellation: publicVoid(record.cancellation, true), canVoid: record.status === 'purchased' && !record.cancellation && record.rate?.provider !== 'echosync', labelReady, labelUrl: labelReady ? `/api/shipping-labels/${record.id}/file` : '' };
}
function createLabelStore({ getPool, directory }) {
  let ready;
  async function database() {
    const pool = getPool();
    if (!pool) return null;
    if (!ready) ready = pool.query(`select pg_advisory_xact_lock(8250937);
      create table if not exists shipping_label_documents (
      tenant_id text not null, company_id text not null, kind text not null, id text not null,
      created_at timestamptz not null default now(), data jsonb not null,
      primary key (tenant_id, company_id, kind, id)
    ); create index if not exists shipping_label_documents_history_idx on shipping_label_documents (tenant_id, company_id, kind, created_at desc);`).catch(error => { ready = null; throw error; });
    await ready;
    return pool;
  }
  function filename(kind, id) {
    if (!['quote', 'purchase', 'void'].includes(kind) || !/^[\da-f-]{36}$/i.test(id)) throw fail('Invalid label reference.');
    return path.join(directory, `${kind}-${id}.json`);
  }
  async function get(kind, id) {
    const file = filename(kind, id), pool = await database();
    if (pool) {
      const value = (await pool.query('select data from shipping_label_documents where tenant_id=$1 and company_id=$2 and kind=$3 and id=$4', [...SCOPE, kind, id])).rows[0]?.data || null;
      return value && kind === 'purchase' ? { ...value, cancellation: await get('void', id) } : value;
    }
    for (let attempt = 0; attempt < 100; attempt++) {
      try { const value = JSON.parse(await fs.readFile(file, 'utf8')); return kind === 'purchase' ? { ...value, cancellation: await get('void', id) } : value; }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        const claimed = await fs.stat(`${file}.claim`).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; });
        if (!claimed) return null;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    }
    throw fail('This label record is being saved. Refresh its status shortly.', 503);
  }
  async function save(kind, record, insert = false) {
    if (kind === 'purchase') { record = { ...record }; delete record.cancellation; }
    const file = filename(kind, record.id), pool = await database();
    if (pool) {
      const query = insert ? 'insert into shipping_label_documents (tenant_id,company_id,kind,id,data) values ($1,$2,$3,$4,$5) on conflict do nothing returning id' : 'update shipping_label_documents set data=$5 where tenant_id=$1 and company_id=$2 and kind=$3 and id=$4 returning id';
      const result = await pool.query(query, [...SCOPE, kind, record.id, record]);
      if (!insert && !result.rowCount) throw fail('The label record could not be saved.', 503);
      return result.rowCount > 0;
    }
    await fs.mkdir(directory, { recursive: true });
    if (insert) {
      // mkdir provides an exclusive, durable claim on Windows as well as Linux.
      // Publish only a complete file; an abandoned claim never authorizes another purchase.
      try { await fs.mkdir(`${file}.claim`); } catch (error) { if (error.code === 'EEXIST') return false; throw error; }
      const temp = `${file}.${crypto.randomUUID()}.tmp`;
      await fs.writeFile(temp, JSON.stringify(record), { flag: 'wx' });
      await fs.rename(temp, file);
      return true;
    }
    const temp = `${file}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(temp, JSON.stringify(record), { flag: 'wx' });
    await fs.rename(temp, file);
    return true;
  }
  async function list(page = 1) {
    const pool = await database(), limit = 25;
    if (pool) {
      const rows = (await pool.query("select (p.data - 'labelContent' - 'credentialKey' - 'remoteShipmentId' - 'requestToken') || jsonb_build_object('cancellation',v.data) as data from shipping_label_documents p left join shipping_label_documents v on v.tenant_id=p.tenant_id and v.company_id=p.company_id and v.kind='void' and v.id=p.id where p.tenant_id=$1 and p.company_id=$2 and p.kind='purchase' order by p.created_at desc, p.id desc limit $3 offset $4", [...SCOPE, limit + 1, (page - 1) * limit])).rows;
      return { labels: rows.slice(0, limit).map(row => publicPurchase(row.data)), hasMore: rows.length > limit };
    }
    let names;
    try { names = await fs.readdir(directory); } catch (error) { if (error.code === 'ENOENT') return { labels: [], hasMore: false }; throw error; }
    const rows = await Promise.all(names.filter(name => /^purchase-[\da-f-]{36}\.json$/.test(name)).map(name => get('purchase', name.slice(9,-5))));
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
    return { labels: rows.slice((page - 1) * limit, page * limit).map(publicPurchase), hasMore: rows.length > page * limit };
  }
  async function saveVoid(id, next) {
    const pool = await database();
    if (!pool) {
      const lock = filename('void', id) + '.update'; let owned = false;
      for (let i=0; i<100 && !owned; i++) { try { await fs.mkdir(lock); owned=true; } catch (error) { if(error.code!=='EEXIST')throw error; await new Promise(resolve=>setTimeout(resolve,10)); } }
      if (!owned) throw fail('Cancellation status is being updated. Refresh shortly.',503);
      try { await save('void', mergeOutcome(await get('void',id),next)); } finally { await fs.rmdir(lock); }
      return;
    }
    const client = await pool.connect();
    try { await client.query('BEGIN'); const current=(await client.query("SELECT data FROM shipping_label_documents WHERE tenant_id=$1 AND company_id=$2 AND kind='void' AND id=$3 FOR UPDATE",[...SCOPE,id])).rows[0]?.data;
      await client.query("UPDATE shipping_label_documents SET data=$4 WHERE tenant_id=$1 AND company_id=$2 AND kind='void' AND id=$3",[...SCOPE,id,mergeOutcome(current,next)]); await client.query('COMMIT');
    } catch(error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  }
  async function recordRefund(id, input, actor) {
    const pool=await database(); if(!pool)throw fail('Verified refund recording requires PostgreSQL.',503);
    const client=await pool.connect();
    try { await client.query('BEGIN');
      let current=(await client.query("SELECT data FROM shipping_label_documents WHERE tenant_id=$1 AND company_id=$2 AND kind='void' AND id=$3 FOR UPDATE",[...SCOPE,id])).rows[0]?.data;
      const bought=(await client.query("SELECT data FROM shipping_label_documents WHERE tenant_id=$1 AND company_id=$2 AND kind='purchase' AND id=$3",[...SCOPE,id])).rows[0]?.data;
      if(!bought || bought.status!=='purchased')throw fail('Purchased label not found.',404);
      if(!current){await client.query("INSERT INTO shipping_label_documents(tenant_id,company_id,kind,id,data) VALUES($1,$2,'void',$3,$4) ON CONFLICT DO NOTHING",[...SCOPE,id,externalVoid(id,actor)]);current=(await client.query("SELECT data FROM shipping_label_documents WHERE tenant_id=$1 AND company_id=$2 AND kind='void' AND id=$3 FOR UPDATE",[...SCOPE,id])).rows[0].data;}
      if((bought.actualCost?.currency || bought.rate.currency)!=='USD')throw fail('Refund verification currently supports USD labels.',409);
      const next=verifiedRefund(current,input,Math.round((bought.actualCost?.amount ?? bought.rate.amount)*100),actor);
      if(next!==current){
        const referenceId=crypto.createHash('sha256').update(input.reference).digest('hex');
        const inserted=await client.query("INSERT INTO shipping_label_documents(tenant_id,company_id,kind,id,data) VALUES($1,$2,'refund-reference',$3,$4) ON CONFLICT DO NOTHING RETURNING id",[...SCOPE,referenceId,{purchaseId:id,reference:input.reference}]);
        if(!inserted.rowCount)throw fail('This carrier refund reference is already recorded for a label.',409);
        await client.query("UPDATE shipping_label_documents SET data=$4 WHERE tenant_id=$1 AND company_id=$2 AND kind='void' AND id=$3",[...SCOPE,id,next]);
      }
      await client.query('COMMIT'); return next;
    } catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  }
  return { get, save, list, saveVoid, recordRefund };
}
function createStandaloneLabels({ store, context, request, audit = () => {}, beforePurchase = async () => {}, discoverServices = async () => {} }) {
  async function connections(user) {
    const ctx = await context(user);
    // Compatibility with saved v1 quotes and small development fixtures.
    if (!ctx.providers) {
      const { createStandaloneLabelProviders } = require('./standalone-label-providers');
      ctx.providers = createStandaloneLabelProviders({ ...ctx, request,
        ups: { config: () => ({ configured: false }) }, usps: { config: () => ({ configured: false }) }, echo: { publicStatus: () => ({}) },
        credentials: { getUps: () => ({}), getUsps: () => ({}), getEchoSync: () => ({}) } });
      ctx.providers[0].enabled = ctx.config.enabled;
    }
    return ctx.providers;
  }
  async function connection(user, providerId, savedKey, cancellation = false) {
    const provider = (await connections(user)).find(p => p.id === providerId && (cancellation || p.enabled) && p.connected);
    if (!provider) throw fail('The shipping connection is unavailable. Connect an account or get new rates.', 409);
    if (provider.credentialKey !== savedKey) throw fail('The shipping connection changed. Get new rates, or review the purchase in the original carrier account.', 409);
    return provider;
  }
  async function quote(user, input) {
    const shipment = normalizeShipment(input), providers = await connections(user), id = crypto.randomUUID();
    const selected = Array.isArray(input.providerIds) ? input.providerIds : providers.filter(p => p.enabled && p.connected).map(p => p.id);
    if (selected.some(value => typeof value !== 'string' || !providers.some(p => p.id === value))) throw fail('Choose a connected shipping account.');
    const active = providers.filter(p => p.enabled && p.connected && selected.includes(p.id));
    if (!active.length) throw fail('Choose at least one connected shipping account to compare rates.', 409);
    const providerResults = await Promise.all(active.map(async provider => {
      if (provider.scope === 'freight' && !shipment.freight) return { id: provider.id, name: provider.name, status: 'skipped', message: 'Add freight class and pallets to include LTL rates.', rates: [], unavailableRates: [] };
      try {
        const result = await provider.quote(shipment, `LABEL-${id}`);
        await discoverServices(provider.id, [...(result.rates || []), ...(result.unavailableRates || [])]);
        const rates = (result.rates || []).filter(r => (!provider.rateAllowed || provider.rateAllowed(r)) && r.id && r.amount != null && Number.isFinite(r.amount) && r.amount >= 0 && /^[A-Z]{3}$/.test(r.currency)).map(rate => ({ ...rate, id: `${provider.id}:${rate.id}`, bookingRateId: rate.id, provider: provider.id, providerLabel: provider.name, restrictedService: /media[ _]mail|library[ _]mail|bound[ _]printed[ _]matter/i.test(`${rate.service} ${rate.raw?.mailClass || ''}`), credentialKey: provider.credentialKey, ...(!provider.canPurchase && !rate.unavailableReason ? { unavailableReason: 'Comparison only: this connection does not support label purchases.' } : {}) }));
        audit({ action: 'rates', provider: provider.name, id, actor: user.name || user.id, message: `${rates.length} standalone rates retrieved.` });
        return { id: provider.id, name: provider.name, status: rates.length ? 'loaded' : 'no_rates', message: rates.length ? `${rates.length} services returned.` : 'No services available for this shipment.', rates, unavailableRates: (result.unavailableRates || []).filter(rate => !provider.rateAllowed || provider.rateAllowed(rate)), expiresAt: result.expiresAt };
      } catch (error) {
        audit({ action: 'failed', provider: provider.name, id, message: 'Standalone shipping rate request failed.' });
        return { id: provider.id, name: provider.name, status: 'error', message: String(error.message || 'Rate request failed.').slice(0, 600), rates: [], unavailableRates: [] };
      }
    }));
    const rates = providerResults.flatMap(p => p.rates).sort((a, b) => a.currency.localeCompare(b.currency) || a.amount - b.amount);
    const expiresAt = new Date(Math.min(Date.now() + 15 * 60000, ...providerResults.map(p => Date.parse(p.expiresAt)).filter(Number.isFinite))).toISOString();
    const visibleProviders = providerResults.map(({ rates, unavailableRates, expiresAt, ...p }) => ({ ...p, rateCount: rates.length }));
    const unavailableRates = providerResults.flatMap(p => p.unavailableRates.map(r => ({ ...r, provider: p.id, providerLabel: p.name })));
    const record = { id, userId: user.id, shipment, rates, createdAt: new Date().toISOString(), expiresAt };
    if (!await store.save('quote', record, true)) throw fail('Unable to save the shipping quote.', 503);
    return { quoteId: id, shipment, rates: rates.map(publicRate), expiresAt, providers: visibleProviders, unavailableRates };
  }
  async function buy(user, input) {
    if (input.confirmPurchase !== true) throw fail('Review and confirm the label purchase first.');
    const quote = await store.get('quote', String(input.quoteId || ''));
    if (!quote || quote.userId !== user.id) throw fail('This shipping quote is unavailable. Get new rates.', 404);
    const existing = await store.get('purchase', quote.id);
    if (existing) return publicPurchase(existing);
    if (!Number.isFinite(Date.parse(quote.expiresAt)) || Date.parse(quote.expiresAt) <= Date.now()) throw fail('The quote expired. Get new rates.', 409);
    const rate = quote.rates.find(row => row.id === input.rateId);
    if (!rate || rate.unavailableReason) throw fail(rate?.unavailableReason || 'Choose a rate from the saved quote.');
    const provider = await connection(user, rate.provider || 'veeqo', rate.credentialKey || quote.credentialKey);
    if (!provider.canPurchase || !provider.buy) throw fail('This rate is available for comparison only.', 409);
    if (provider.rateAllowed && !provider.rateAllowed(rate)) throw fail('This carrier or service has been disabled. Refresh rates and choose an enabled service.', 409);
    if (rate.restrictedService && input.confirmRestrictedContents !== true) throw fail('Confirm that the package contents qualify for this restricted mail service.');
    normalizeShipment(quote.shipment);
    const services = serviceSelections(rate, input.serviceSelections);
    const changed = (rate.serviceOptions || []).some(o => String(services[o.key] ?? '') !== String(o.default ?? ''));
    if (changed && input.confirmServiceCharges !== true) throw fail('Confirm that your selected add-on services may change the final carrier charge.');
    if (rate.provider === 'echosync' && input.confirmFreightBooking !== true) throw fail('Confirm the freight pickup and delivery booking details before submitting.');
    if (provider.preparePurchase) await provider.preparePurchase(quote.shipment, rate, 'LABEL-' + quote.id, { purchaseId: quote.id });
    await beforePurchase(user);
    const record = { id: quote.id, userId: user.id, freightBookingConfirmed: rate.provider === 'echosync' ? true : undefined, nonHazardousFreightConfirmed: rate.provider === 'echosync' ? true : undefined, restrictedContentsConfirmed: rate.restrictedService ? true : undefined, serviceChargesConfirmed: changed ? true : undefined, createdBy: user.name || user.username || user.id, createdAt: new Date().toISOString(), shipment: quote.shipment, rate: publicRate(rate), selectedServices: services, credentialKey: rate.credentialKey || quote.credentialKey, remoteShipmentId: rate.remoteShipmentId, documentName: rate.documentName || 'Shipping label', status: 'purchasing', message: 'Purchase submitted. Check status before trying another label.' };
    if (!await store.save('purchase', record, true)) return publicPurchase(await store.get('purchase', quote.id));
    audit({ action: 'purchase_submitted', provider: provider.name, id: record.id, actor: record.createdBy, message: `Standalone ${rate.carrier} ${rate.service} label purchase submitted.` });
    try {
      const result = await provider.buy(quote.shipment, rate, `LABEL-${quote.id}`, services, { purchaseId: quote.id });
      if (result.shipment) complete(record, result.shipment);
      else { record.status = result.status || 'needs_review'; record.message = result.message || 'The carrier did not confirm the purchase. Review it before buying another label.'; }
    } catch (error) {
      record.status = error.carrierRejected === true ? 'failed' : 'needs_review';
      record.message = error.carrierRejected === true ? String(error.message).slice(0, 600) : `The ${provider.name} response was interrupted. Check purchase status and the carrier account before buying another label.`;
    }
    await store.save('purchase', record);
    audit({ action: record.status, provider: provider.name, id: record.id, actor: record.createdBy, message: record.message });
    return publicPurchase(record);
  }
  function complete(record, shipment) {
    record.status = 'purchased';
    record.trackingNumber = String(shipment.tracking_number || '');
    record.carrierShipmentId = String(shipment.shipment_identification_number || '');
    const charge = shipment.total_charge || shipment.total_cost;
    const actualAmount = Number(charge?.value);
    if (charge && ['number', 'string'].includes(typeof charge.value) && String(charge.value).trim() && Number.isFinite(actualAmount) && actualAmount >= 0) record.actualCost = { amount: actualAmount, currency: /^[A-Z]{3}$/.test(charge.unit) ? charge.unit : record.rate.currency };
    if (typeof shipment.label_content === 'string' && shipment.label_content.length < 14_000_000) {
      const content = Buffer.from(shipment.label_content, 'base64'), kind = labelKind(content);
      if (kind) { record.labelContent = shipment.label_content; record.labelFormat = kind.format; }
    }
    record.documentName = shipment.document_name || record.documentName || 'Shipping label';
    record.message = shipment.message || 'Label purchased. Open the label to print or download.';
    record.updatedAt = new Date().toISOString();
  }
  async function recover(id, user) {
    const record = await store.get('purchase', id);
    if (!record) throw fail('Label not found.', 404);
    if (record.status === 'purchased') return publicPurchase(record);
    if (record.status === 'purchasing' && Date.now() - Date.parse(record.createdAt) < 90000) throw fail('The purchase is still running. Check again shortly.', 409);
    const provider = await connection(user, record.rate.provider || 'veeqo', record.credentialKey);
    if (!provider.recover) throw fail(`Review this attempt in your ${provider.name} account. Automatic recovery is unavailable; DataPlus will not purchase it again.`, 409);
    let shipment;
    try { shipment = await provider.recover(record); }
    catch { throw fail(`${provider.name} has not confirmed this shipment. Review it in the carrier account before buying another label.`, 409); }
    if ((!shipment.tracking_number && !shipment.shipment_identification_number) || !shipment.booked_at) throw fail(`${provider.name} has not confirmed that this label was purchased. Review it in the carrier account.`, 409);
    complete(record, shipment);
    await store.save('purchase', record);
    audit({ action: 'recovered', provider: provider.name, id, method: 'GET', message: 'Standalone label recovered without another purchase.' });
    return publicPurchase(record);
  }
  async function file(id, user) {
    const record = await store.get('purchase', id);
    if (!record || record.status !== 'purchased') throw fail('A purchased label is required.', 404);
    if (blocksPrinting(record.cancellation)) throw fail('This label has a void request. Do not print or use it while cancellation is unresolved or confirmed.',409);
    if (record.labelContent) return Buffer.from(record.labelContent, 'base64');
    const provider = await connection(user, record.rate.provider || 'veeqo', record.credentialKey);
    if (!provider.file) throw fail('The label file is unavailable. Retrieve it from the original carrier account; do not purchase it again.', 409);
    const result = await provider.file(record);
    if (!result.content || result.content.length > 10_000_000 || !labelKind(result.content)) throw fail('The carrier has not returned a printable label yet. Try opening it again shortly.', 502);
    record.labelContent = result.content.toString('base64'); record.labelFormat = labelKind(result.content).format;
    await store.save('purchase', record);
    audit({ action: 'label_retrieved', provider: provider.name, id, method: 'GET', message: 'Standalone label retrieved for printing.' });
    return result.content;
  }
  function voids(user) { return createLabelVoids({ privateAmounts:true, purchase:async id=>{const row=await store.get('purchase',id);if(!row)throw fail('Label not found.',404);return row;}, read:id=>store.get('void',id), claim:(id,value)=>store.save('void',value,true), save:(id,value)=>store.saveVoid(id,value), refund:(id,input,actor)=>store.recordRefund(id,input,actor), provider:async record=>{const p=await connection(user,record.rate.provider || 'veeqo',record.credentialKey,true);return p.voidTransport;}, audit }); }
  return { quote, buy, recover, file, voidLabel:(id,input,user)=>voids(user).request(id,input,user.name || user.username || user.id), refreshVoid:(id,user)=>voids(user).refresh(id), recordRefund:(id,input,user)=>voids(user).recordRefund(id,input,user.name || user.username || user.id) };
}
function labelKind(buffer) {
  if (buffer?.subarray(0, 5).toString() === '%PDF-') return { format: 'PDF', mimeType: 'application/pdf', extension: 'pdf' };
  if (/^GIF8[79]a$/.test(buffer?.subarray(0, 6).toString() || '')) return { format: 'GIF', mimeType: 'image/gif', extension: 'gif' };
  return null;
}
function serviceSelections(rate, input) {
  const options = rate.serviceOptions || [];
  if (input != null && (typeof input !== 'object' || Array.isArray(input))) throw fail('Choose valid shipping service options.');
  if (Object.keys(input || {}).some(key => !options.some(o => o.key === key))) throw fail('Choose only options offered with this rate.');
  const result = {};
  for (const option of options) {
    const value = input?.[option.key] ?? option.default;
    if (value == null || value === '') { if (option.required) throw fail(`Choose ${option.title} for this service.`); continue; }
    if (option.key === 'liability_amount' && option.type === 'number' && (Number(value) < 0 || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(String(value)))) throw fail('Enter a valid insurance amount in dollars and cents.');
    if (option.type === 'select' && !option.values.some(v => String(v.value) === String(value))) throw fail(`Choose a valid ${option.title}.`);
    if (option.type === 'number' && (!['number', 'string'].includes(typeof value) || !Number.isFinite(Number(value)) || (option.min != null && Number(value) < option.min) || (option.max != null && Number(value) > option.max))) throw fail(`Enter a valid ${option.title}.`);
    if (option.type === 'text' && (typeof value !== 'string' || value.length > 160 || /[\x00-\x1f]/.test(value))) throw fail(`Enter a valid ${option.title}.`);
    result[option.key] = option.type === 'number' ? Number(value) : String(value);
  }
  return options.length ? result : rate.services || {};
}

module.exports = { createLabelStore, createStandaloneLabels, normalizeShipment, normalizeRateShipment, normalizeRates, ratePayload, publicPurchase, labelKind, serviceSelections };
