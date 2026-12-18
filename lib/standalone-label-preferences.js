const { normalizeCarriers } = require('./fulfillment-operations');
const { carrierDefinition } = require('./shipping-carriers');

const key = value => String(value || '').replace(/[®™]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const serviceName = (value, carrier) => {
 const normalized = key(String(value || '').replace(/\s*\((?:saturday|sunday)(?: delivery)?\)\s*$/i, ''));
 const prefix = key(carrier);
 return normalized.startsWith(prefix + ' ') ? normalized.slice(prefix.length + 1) : normalized;
};
function uspsFamily(value) {
 if (/^ground advantage\b/.test(value)) return 'ground advantage';
 if (/^priority mail express\b/.test(value)) return 'priority mail express';
 if (/^priority mail\b/.test(value)) return 'priority mail';
 return '';
}
function createLabelPreferences(settings = {}) {
 const carriers = normalizeCarriers(settings.carriers);
 const find = value => {
  const definition = carrierDefinition(value), sought = key(definition?.id || value);
  return carriers.find(carrier => key(carrier.id) === sought || key(carrier.name) === sought);
 };
 const providerEnabled = provider => {
  const configured = find(provider);
  return !configured || configured.enabled;
 };
 function rateAllowed(provider, rate = {}) {
  if (!providerEnabled(provider)) return false;
  const carrier = find(rate.carrier || rate.carrierName);
  // Echo's company grant authorizes its quoted LTL network; a separately saved
  // carrier switch still applies when there is a matching carrier record.
  if (provider === 'echosync' && !carrier) return true;
  if (!carrier?.enabled) return false;
  const service = serviceName(rate.service || rate.serviceName, carrier.name);
  const family = carrier.id === 'usps' ? uspsFamily(service) : '';
  const matches = carrier.services.filter(entry => {
   const configured = serviceName(entry.name, carrier.name);
   return configured === service || (family && configured === family);
  });
  return matches.some(entry => entry.enabled) && !matches.some(entry => !entry.enabled);
 }
 return { providerEnabled, rateAllowed };
}
module.exports = { createLabelPreferences };
