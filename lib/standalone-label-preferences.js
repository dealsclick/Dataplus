const crypto = require('node:crypto');
const { CARRIERS, carrierDefinition } = require('./shipping-carriers');
const key = value => String(value || '').replace(/[®™]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const idFor = (carrier, service) => 'svc_' + crypto.createHash('sha256').update(JSON.stringify([carrier, key(service)])).digest('hex');
const specialPurpose = value => /marketing|presort|nonprofit|printed matter|media mail|library mail/i.test(value);
const extras = ['UPS Next Day Air Early', 'UPS Next Day Air (Saturday)', 'UPS Next Day Air Saver (Saturday)', 'UPS 2nd Day Air A.M.'];
function serviceIdentity(rate = {}) {
 const supplied = String(rate.carrier || rate.carrierName || '').trim().slice(0, 160);
 const definition = carrierDefinition(supplied);
 const carrierId = definition?.id || key(supplied).replace(/ /g, '-');
 const carrier = definition?.name || supplied;
 let service = String(rate.service || rate.serviceName || '').trim().replace(/\s+/g, ' ').slice(0, 240);
 if (!carrierId || !service) return null;
 const prefix = key(carrier) + ' ';
 const bare = key(service).startsWith(prefix) ? key(service).slice(prefix.length) : key(service);
 let family = bare;
 if (carrierId === 'usps') {
  if (/^ground advantage\b/.test(bare)) family = 'ground advantage';
  else if (/^priority mail express\b/.test(bare)) family = 'priority mail express';
  else if (/^priority mail\b/.test(bare)) family = 'priority mail';
 } else family = key(String(service).replace(/\s*\((?:saturday|sunday)(?: delivery)?\)\s*$/i, ''));
 if (family.startsWith(prefix)) family = family.slice(prefix.length);
 if (!key(service).startsWith(prefix)) service = carrier + ' ' + service;
 return { carrierId, carrier, id: idFor(carrierId, bare), name: service, familyId: idFor(carrierId, family), specialPurpose: specialPurpose(service) };
}
function labelCarriers(saved = [], catalog = []) {
 const definitions = new Map();
 function addCarrier(id, name, kind = 'carrier') { if (!definitions.has(id)) definitions.set(id, { id, name, kind, services: [] }); return definitions.get(id); }
 function addService(rate, providers = []) {
  const item = serviceIdentity(rate); if (!item) return;
  const carrier = addCarrier(item.carrierId, item.carrier);
  const existing = carrier.services.find(service => service.id === item.id);
  if (existing) existing.providers = [...new Set([...existing.providers, ...providers])];
  else carrier.services.push({ ...item, providers: [...new Set(providers)] });
 }
 addCarrier('veeqo', 'Veeqo', 'provider');
 for (const carrier of CARRIERS) { addCarrier(carrier.id, carrier.name); for (const service of carrier.services) addService({ carrier: carrier.name, service }); }
 for (const service of extras) addService({ carrier: 'UPS', service });
 addCarrier('echosync', 'Echo Freight', 'provider');
 for (const row of catalog) addService({ carrier: row.carrier, service: row.name || row.service }, row.providers || []);
 // Existing label-owned names are supported by small development fixtures.
 for (const row of saved) if (row?.name || definitions.has(row?.id)) {
  const carrier = addCarrier(String(row.id || key(row.name).replace(/ /g, '-')), String(row.name || definitions.get(row.id)?.name));
  for (const service of row.services || []) if (service.name) addService({ carrier: carrier.name, service: service.name });
 }
 return [...definitions.values()].map(carrier => {
  const config = saved.find(row => row.id === carrier.id || key(row.name) === key(carrier.name)) || {};
  return { ...carrier, enabled: config.enabled !== false, services: carrier.services.map(service => {
   const choice = (config.services || []).find(row => row.id === service.id || (row.name && serviceIdentity({ carrier: carrier.name, service: row.name })?.id === service.id));
   return { ...service, enabled: choice?.enabled ?? !service.specialPurpose };
  }) };
 });
}
function createLabelPreferences(settings = {}) {
 const carriers = labelCarriers(settings.carriers || [], settings.catalog || []);
 const find = value => { const definition = carrierDefinition(value); return carriers.find(carrier => carrier.id === (definition?.id || key(value).replace(/ /g, '-')) || key(carrier.name) === key(value)); };
 const providerEnabled = provider => find(provider)?.enabled !== false;
 function rateAllowed(provider, rate = {}) {
  if (!providerEnabled(provider)) return false;
  const identity = serviceIdentity(rate); if (!identity) return false;
  const carrier = find(identity.carrierId); if (carrier?.enabled === false) return false;
  const matches = carrier?.services.filter(service => service.id === identity.id || service.id === identity.familyId) || [];
  if (matches.some(service => !service.enabled)) return false;
  return matches.some(service => service.enabled) || !identity.specialPurpose;
 }
 return { providerEnabled, rateAllowed };
}
module.exports = { createLabelPreferences, labelCarriers, serviceIdentity };
