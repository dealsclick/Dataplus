const upsDefault = require('./ups-rating');
const uspsDefault = require('./usps-api');
const states = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
const text = value => String(value ?? '').trim();
function invalid(message) { throw Object.assign(new Error(message), { statusCode: 400 }); }
function addressInput(body = {}) {
  const input = {};
  for (const key of ['line1', 'line2', 'city', 'state', 'postalCode', 'country']) {
    input[key] = text(body[key]);
    if (input[key].length > (key === 'postalCode' ? 10 : 160)) invalid('Address field is too long: ' + key);
  }
  input.country = upsDefault.countryCode(input.country || 'US');
  input.state = upsDefault.stateProvinceCode(input.state, input.country);
  if (input.country !== 'US' || (input.state && !states.has(input.state))) invalid('Labels support the 50 US states and DC.');
  if (input.postalCode && !/^\d{5}(?:-\d{4})?$/.test(input.postalCode)) invalid('Enter a five-digit ZIP or ZIP+4.');
  return input;
}
function safeCandidates(rows, mode, postalCode) {
  const seen = new Set();
  return (Array.isArray(rows) ? rows : []).filter(row => row && typeof row === 'object').map(row => {
    const result = Object.fromEntries(['line1', 'line2', 'city', 'state', 'postalCode', 'country'].map(key => [key, text(row[key]).slice(0, 160)]));
    result.state = upsDefault.stateProvinceCode(result.state, 'US'); result.country = upsDefault.countryCode(result.country || 'US');
    return result;
  }).filter(row => {
    if (row.country !== 'US' || !states.has(row.state) || !row.city || !/^\d{5}(?:-\d{4})?$/.test(row.postalCode) || (mode === 'address' && !row.line1) || (mode === 'zip' && row.postalCode.slice(0, 5) !== postalCode.slice(0, 5))) return false;
    const key = JSON.stringify(row).toUpperCase(); if (seen.has(key)) return false; seen.add(key); return true;
  }).slice(0, 10);
}
function createLabelAddressAssist({ ups = upsDefault, usps = uspsDefault, env = process.env, upsRuntime = () => ({}), uspsRuntime = () => ({}) } = {}) {
  // One-off Labels uses connected credentials independently of automation switches.
  const apiEnv = { ...env, UPS_RATING_ENABLED: 'true', USPS_API_ENABLED: 'true' };
  return {
    async suggest(body) {
      const input = addressInput(body);
      if (!input.line1 || !(input.postalCode || (input.city && input.state))) invalid('Enter a street address and ZIP, or city and state, to see UPS suggestions.');
      if (!ups.config(apiEnv, upsRuntime()).configured) return { mode: 'address', provider: 'ups', status: 'unavailable', candidates: [], message: 'UPS address validation is not connected. Use ZIP lookup below to fill city and state.' };
      try {
        const result = await ups.validateAddress(input, apiEnv, upsRuntime());
        const candidates = safeCandidates(result.candidates, 'address', input.postalCode);
        return { mode: 'address', provider: 'ups', status: candidates.length ? 'suggestions' : 'no_match', candidates, message: candidates.length ? 'UPS address suggestions. Select an address to use it for this label. Your unit is retained when UPS omits it.' : 'UPS returned no street address suggestions. Check the street and unit, or use ZIP lookup for city and state.' };
      } catch (error) {
        return { mode: 'address', provider: 'ups', status: 'unavailable', candidates: [], message: text(error.message).slice(0, 500) + ' You can still use ZIP lookup for city and state.' };
      }
    },
    async lookup(body) {
      const input = addressInput({ postalCode: body?.postalCode, country: body?.country || 'US' });
      if (!input.postalCode) invalid('Enter a valid five-digit ZIP Code.');
      const errors = [];
      if (ups.config(apiEnv, upsRuntime()).configured) {
        try {
          const result = await ups.cityStateLookup(input.postalCode, apiEnv, upsRuntime());
          const candidates = safeCandidates(result.candidates, 'zip', input.postalCode);
          if (candidates.length) return { mode: 'zip', provider: 'ups', status: 'suggestions', candidates, message: 'City/state from UPS ZIP lookup. The street address has not been verified.' };
          errors.push('UPS returned no match.');
        } catch { errors.push('UPS ZIP lookup is unavailable.'); }
      }
      if (usps.config(apiEnv, uspsRuntime()).configured) {
        try {
          const result = await usps.cityStateLookup(input.postalCode.slice(0, 5), apiEnv, uspsRuntime());
          const candidates = safeCandidates([result], 'zip', input.postalCode);
          if (candidates.length) return { mode: 'zip', provider: 'usps', status: 'suggestions', candidates, message: 'City/state from USPS ZIP lookup. The street address has not been verified.' };
          errors.push('USPS returned no match.');
        } catch { errors.push('USPS ZIP lookup is unavailable.'); }
      }
      return { mode: 'zip', status: 'unavailable', provider: '', candidates: [], message: (errors.join(' ') || 'No connected ZIP lookup is available.') + ' Enter city and state manually, or check Address API access in Shipping settings.' };
    }
  };
}
module.exports = { addressInput, createLabelAddressAssist, safeCandidates };
