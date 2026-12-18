const crypto = require('node:crypto');
const fail = message => Object.assign(new Error(message), { statusCode: 400 });
const PROVIDERS = ['ups', 'usps', 'veeqo', 'fedex', 'echosync'];
const defaults = () => ({ mode: 'pilot', feesEnabled: false, labelPurchasesEnabled: false, postageMode: 'customer', billingMode: 'invoice', creditLimitMinor: 0, monthlyFeeMinor: 0, approvedProviders: [], defaultRule: { markupBps: 0, feeMinor: 0, minimumFeeMinor: 0, ownAccountFeeMinor: 0 }, rules: [] });
function integer(value, label, maximum = 100000000) {
 if (!Number.isSafeInteger(value) || value < 0 || value > maximum) throw fail('Enter a valid ' + label + '.');
 return value;
}
function strictObject(value, keys, label) {
 if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) throw fail('Invalid ' + label + '.');
}
function rule(input, selector = false) {
 strictObject(input, ['markupBps', 'feeMinor', 'minimumFeeMinor', 'ownAccountFeeMinor', ...(selector ? ['id', 'provider', 'carrier', 'serviceKey', 'accountSource'] : [])], 'pricing rule');
 const value = { markupBps: integer(input.markupBps ?? 0, 'markup percentage', 100000), feeMinor: integer(input.feeMinor ?? 0, 'label fee'), minimumFeeMinor: integer(input.minimumFeeMinor ?? 0, 'minimum fee'), ownAccountFeeMinor: integer(input.ownAccountFeeMinor ?? 0, 'own-account fee') };
 if (selector) {
  value.id = typeof input.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(input.id) ? input.id : crypto.randomUUID();
  if (input.provider && !PROVIDERS.includes(input.provider)) throw fail('Choose a valid rate provider.');
  if (input.accountSource && !['shared', 'own'].includes(input.accountSource)) throw fail('Choose an account source.');
  if (input.carrier && (typeof input.carrier !== 'string' || !/^[a-z0-9 ._-]{1,160}$/.test(input.carrier))) throw fail('Enter a valid carrier filter.');
  if (input.serviceKey && (typeof input.serviceKey !== 'string' || !/^(ups|usps|veeqo|fedex|echosync):[a-f0-9]{24}$/.test(input.serviceKey))) throw fail('Choose a discovered service.');
  for (const field of ['provider', 'carrier', 'serviceKey', 'accountSource']) if (input[field]) value[field] = input[field];
  if (!value.provider && !value.carrier && !value.serviceKey && !value.accountSource) throw fail('Choose at least one condition for each pricing override.');
 }
 return value;
}
function normalizePolicy(input = {}) {
 strictObject(input, Object.keys(defaults()), 'commercial policy');
 const policy = { ...defaults(), ...input };
 if (!['pilot', 'market'].includes(policy.mode) || !['customer', 'sponsored'].includes(policy.postageMode) || !['invoice', 'prepaid'].includes(policy.billingMode)) throw fail('Choose valid launch and billing modes.');
 for (const key of ['feesEnabled', 'labelPurchasesEnabled']) if (typeof policy[key] !== 'boolean') throw fail('Choose a valid launch switch.');
 for (const key of ['creditLimitMinor', 'monthlyFeeMinor']) integer(policy[key], key);
 if (!Array.isArray(policy.approvedProviders) || policy.approvedProviders.some(p => !PROVIDERS.includes(p))) throw fail('Choose approved providers.');
 policy.approvedProviders = [...new Set(policy.approvedProviders)];
 policy.defaultRule = rule(policy.defaultRule);
 if (!Array.isArray(policy.rules) || policy.rules.length > 100) throw fail('Use at most 100 pricing overrides.');
 policy.rules = policy.rules.map(value => rule(value, true));
 if (new Set(policy.rules.map(r => r.id)).size !== policy.rules.length) throw fail('Pricing override IDs must be unique.');
 const conditions = policy.rules.map(r => JSON.stringify([r.provider, r.carrier, r.serviceKey, r.accountSource]));
 if (new Set(conditions).size !== conditions.length) throw fail('Use one override per combination of conditions.');
 return policy;
}
function carrierKey(value) {
 const name = String(value || '').toLowerCase().replace(/[^a-z0-9 ._-]/g, '').trim();
 return /^ups\b|united parcel/.test(name) ? 'ups' : /^usps\b|united states postal/.test(name) ? 'usps' : /fedex|federal express/.test(name) ? 'fedex' : name;
}
function priceRate(costMinor, policyInput, rate, preview = false) {
 integer(costMinor, 'carrier cost', 1000000000);
 const policy = normalizePolicy(policyInput);
 const applicable = policy.rules.filter(rule => (!rule.provider || rule.provider === rate.provider) && (!rule.carrier || rule.carrier === carrierKey(rate.carrier)) && (!rule.serviceKey || rule.serviceKey === rate.serviceKey) && (!rule.accountSource || rule.accountSource === rate.accountSource));
 // Specific services outrank carrier, provider and account-source rules. Ties use saved order.
 const score = rule => (rule.serviceKey ? 16 : 0) + (rule.carrier ? 8 : 0) + (rule.provider ? 4 : 0) + (rule.accountSource ? 2 : 0);
 applicable.sort((a, b) => score(b) - score(a));
 const selected = applicable[0] || policy.defaultRule, enabled = preview || (policy.mode === 'market' && policy.feesEnabled);
 const feeMinor = enabled ? rate.accountSource === 'own' ? selected.ownAccountFeeMinor : Math.max(selected.minimumFeeMinor, Math.round(costMinor * selected.markupBps / 10000) + selected.feeMinor) : 0;
 const amountMinor = integer(costMinor + feeMinor, 'customer price', 2000000000);
 const postageMinor = rate.accountSource === 'own' || policy.postageMode === 'sponsored' ? 0 : costMinor;
 return { amountMinor, carrierAmountMinor: costMinor, serviceFeeMinor: feeMinor, customerDebitMinor: postageMinor + feeMinor, sponsoredPostageMinor: policy.postageMode === 'sponsored' && rate.accountSource !== 'own' ? costMinor : 0, feesApplied: enabled, ruleId: selected.id || 'default' };
}
const publicPolicy = value => ({ mode: value.policy.mode, feesApplied: value.policy.mode === 'market' && value.policy.feesEnabled, labelPurchasesEnabled: value.policy.labelPurchasesEnabled, postageMode: value.policy.postageMode, billingMode: value.policy.billingMode, revision: value.revision });
module.exports = { defaults, normalizePolicy, priceRate, publicPolicy, carrierKey, PROVIDERS };
