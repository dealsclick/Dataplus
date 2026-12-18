const crypto = require('node:crypto');
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const blocksPrinting = value => Boolean(value && value.status !== 'rejected');
function externalVoid(id,actor){const now=new Date().toISOString();return {id,attemptId:crypto.randomUUID(),status:'voided',refundStatus:'pending',requestedAt:now,requestedBy:actor,updatedAt:now,external:true,currency:'USD',message:'Cancellation verified in the original carrier account.'};}
function mergeOutcome(current, next) {
 if (!current || current.attemptId !== next.attemptId) throw fail('This cancellation record changed. Reload its status.', 409);
 if (current.refunds?.length) return { ...current, checkedAt: next.checkedAt || current.checkedAt };
 if (current.status === 'voided' && next.status !== 'voided') return { ...current, checkedAt: next.checkedAt || current.checkedAt };
 return next;
}
function publicVoid(value, privateAmounts = false) {
 if (!value) return null;
 const { status, refundStatus, requestedAt, requestedBy, checkedAt, updatedAt, message, reference, refundedMinor = 0, customerCreditMinor = 0, currency = 'USD' } = value;
 return { status, refundStatus, requestedAt, requestedBy, checkedAt, updatedAt, message, reference, customerCreditMinor, currency, source:value.external?'carrier_account':'dataplus', ...(privateAmounts ? { refundedMinor, refunds: value.refunds || [] } : {}) };
}
function verifiedRefund(previous, input, maximum, actor) {
 if (!previous) throw fail('Request a void before recording its carrier refund.', 409);
 if (!Number.isSafeInteger(maximum) || maximum <= 0) throw fail('The original carrier postage must be verified before recording a refund.', 409);
 if (!input || Object.keys(input).some(key => !['amountMinor','reference','note','confirmVerified'].includes(key)) || input.confirmVerified !== true || !Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || input.amountMinor > maximum || !/^[A-Za-z0-9_.:-]{3,100}$/.test(input.reference || '') || typeof input.note !== 'string' || input.note.trim().length < 10 || input.note.length > 500) throw fail('Enter the verified refund amount, unique carrier payment reference, and explanation.');
 const refunds = previous.refunds || [], prior = refunds.find(row => row.reference === input.reference);
 if (prior) { if (prior.amountMinor !== input.amountMinor || prior.note !== input.note.trim()) throw fail('This refund reference already has different details.', 409); return previous; }
 if (refunds.length >= 50 || (previous.refundedMinor || 0) + input.amountMinor > maximum) throw fail('The recorded refunds cannot exceed the original carrier postage.', 409);
 const now = new Date().toISOString(), refundedMinor = (previous.refundedMinor || 0) + input.amountMinor;
 return { ...previous, status: 'voided', refundStatus: refundedMinor === maximum ? 'refunded' : 'partially_refunded', refundedMinor, updatedAt: now, checkedAt: now,
  message: refundedMinor === maximum ? 'Carrier refund verified from its payment or statement reference.' : 'Partial carrier refund verified. The remaining postage has not been confirmed refunded.',
  refunds: [...refunds, { reference: input.reference, amountMinor: input.amountMinor, note: input.note.trim(), actor, recordedAt: now }] };
}
function createLabelVoids({ purchase, read, claim, save, provider, refund, audit = () => {}, privateAmounts = false }) {
 async function request(id, input, actor) {
  if (!input || Object.keys(input).some(key => !['confirmVoid','confirmUnused','reason'].includes(key)) || input.confirmVoid !== true || input.confirmUnused !== true || (input.reason != null && (typeof input.reason !== 'string' || input.reason.length > 500))) throw fail('Confirm that this unused label should be voided.');
  const bought = await purchase(id); if (bought.status !== 'purchased') throw fail('Only a completed label purchase can be voided.', 409);
  const previous = await read(id); if (previous) return publicVoid(previous, privateAmounts);
  const transport = await provider(bought); if (!transport?.cancel) throw fail('This booking requires cancellation in the original carrier account. Contact the carrier and have DataPlus record the verified outcome.', 409);
  if (transport.prepare) await transport.prepare(bought);
  const now = new Date().toISOString(), intent = { id, attemptId: crypto.randomUUID(), status: 'requesting', refundStatus: 'not_requested', requestedAt: now, requestedBy: actor, updatedAt: now, reason: input.reason?.trim() || '', message: 'Void request submitted. Do not use this label or submit another cancellation.', currency: 'USD' };
  if (!await claim(id, intent)) return publicVoid(await read(id), privateAmounts);
  let result;
  try { result = await transport.cancel(bought); }
  catch (error) { result = { status: error.carrierRejected === true ? 'rejected' : 'unknown', refundStatus: error.carrierRejected === true ? 'not_requested' : 'unknown', message: error.carrierRejected === true ? 'The carrier rejected the void request. Check eligibility in the original carrier account.' : 'The carrier response was interrupted. Do not use this label. Check the original carrier account; DataPlus will not repeat the cancellation automatically.' }; }
  if (!['voided','pending','rejected','unknown'].includes(result?.status) || !['pending','not_requested','unknown'].includes(result?.refundStatus)) result = { status: 'unknown', refundStatus: 'unknown', message: 'The carrier did not confirm the cancellation. Review the original carrier account before using this label.' };
  const outcome = { ...intent, status: result.status, refundStatus: result.refundStatus, reference: String(result.reference || '').slice(0,160), message: String(result.message || '').slice(0,600), updatedAt: new Date().toISOString() };
  await save(id, outcome); audit({ action: 'label_void_' + outcome.status, id, actor, message: outcome.message });
  return publicVoid(await read(id), privateAmounts);
 }
 async function refresh(id) {
  await purchase(id); const current = await read(id); if (!current) throw fail('No void request exists for this label.', 404);
  // Refresh never replays a DELETE/PUT. These adapters expose no financial polling API; verified carrier payment evidence drives refund status.
  if (current.status === 'requesting' && Date.now() - Date.parse(current.requestedAt) < 90000) return publicVoid(current, privateAmounts);
  const next = { ...current, checkedAt: new Date().toISOString() };
  if (current.status === 'requesting') { next.status = 'unknown'; next.refundStatus = 'unknown'; next.message = 'The cancellation may have completed before the connection ended. Verify the original carrier account; no cancellation is replayed.'; }
  if (!['refunded','partially_refunded'].includes(next.refundStatus)) next.message = 'Refund payment has not been verified. Check the original carrier billing account; DataPlus staff can record a confirmed payment or statement reference.';
  await save(id, next); return publicVoid(await read(id), privateAmounts);
 }
 async function recordRefund(id, input, actor) { const bought=await purchase(id); if(bought.status!=='purchased')throw fail('Only a completed label purchase can have a carrier refund recorded.',409); if (!refund) throw fail('Refund verification requires PostgreSQL.', 503); return publicVoid(await refund(id, input, actor), privateAmounts); }
 return { request, refresh, recordRefund };
}
module.exports = { createLabelVoids, verifiedRefund, publicVoid, blocksPrinting, mergeOutcome, externalVoid };
