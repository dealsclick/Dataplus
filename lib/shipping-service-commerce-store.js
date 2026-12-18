const crypto = require('node:crypto');
const { verifiedRefund, mergeOutcome, blocksPrinting, externalVoid } = require('./shipping-label-voids');
const { defaults, normalizePolicy, priceRate } = require('./shipping-service-pricing');
const { failure, hash } = require('./shipping-services-store');
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const schema = `
CREATE TABLE IF NOT EXISTS shipping_service_price_policies (
 customer_id uuid PRIMARY KEY REFERENCES shipping_service_customers(id), policy jsonb NOT NULL, revision bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS shipping_service_ledger (
 id uuid PRIMARY KEY, customer_id uuid NOT NULL REFERENCES shipping_service_customers(id), reference text NOT NULL, kind text NOT NULL,
 amount_minor bigint NOT NULL, note text NOT NULL, actor text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(customer_id,reference));
CREATE INDEX IF NOT EXISTS shipping_service_ledger_customer_created_idx ON shipping_service_ledger(customer_id,created_at DESC);
CREATE TABLE IF NOT EXISTS shipping_service_label_purchases (
 id uuid PRIMARY KEY, customer_id uuid NOT NULL REFERENCES shipping_service_customers(id), quote_id uuid NOT NULL, rate_id uuid NOT NULL,
 request_key text NOT NULL, request_hash text NOT NULL, status text NOT NULL, reserved_minor bigint NOT NULL DEFAULT 0,
 data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(customer_id,quote_id), UNIQUE(customer_id,request_key), UNIQUE(customer_id,id));
CREATE INDEX IF NOT EXISTS shipping_service_label_purchases_customer_created_idx ON shipping_service_label_purchases(customer_id,created_at DESC);
ALTER TABLE shipping_service_ledger ADD COLUMN IF NOT EXISTS purchase_id uuid;
DO $migration$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='shipping_service_ledger_purchase_fk' AND conrelid='shipping_service_ledger'::regclass) THEN
 ALTER TABLE shipping_service_ledger ADD CONSTRAINT shipping_service_ledger_purchase_fk FOREIGN KEY(customer_id,purchase_id) REFERENCES shipping_service_label_purchases(customer_id,id) NOT VALID;
END IF;END $migration$;
CREATE TABLE IF NOT EXISTS shipping_service_label_files (
 customer_id uuid NOT NULL, purchase_id uuid NOT NULL, format text NOT NULL, content bytea NOT NULL,
 PRIMARY KEY(customer_id,purchase_id), FOREIGN KEY(customer_id,purchase_id) REFERENCES shipping_service_label_purchases(customer_id,id));
`;
function createShippingCommerceStore({ getPool, store }) {
 let ready;
 const pool = () => { const value = getPool(); if (!value) throw failure('Shipping Services requires PostgreSQL.', 503); return value; };
 async function init() {
  if (!ready) ready = (async () => { await store.init(); const client = await pool().connect(); try { await client.query('BEGIN'); await client.query("SET LOCAL statement_timeout='15s'"); await client.query("SELECT pg_advisory_xact_lock(hashtext('dataplus-shipping-commerce-v1'))"); await client.query(schema); await client.query('COMMIT'); } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); } })().catch(error => { ready = null; throw error; });
  await ready;
 }
 async function query(sql, values = []) { await init(); return pool().query(sql, values); }
 async function transaction(operation) { await init(); const client = await pool().connect(); try { await client.query('BEGIN'); const result = await operation(client); await client.query('COMMIT'); return result; } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); } }
 async function policy(customerId, client) {
  const row = (await (client || { query }).query('SELECT policy,revision FROM shipping_service_price_policies WHERE customer_id=$1', [customerId])).rows[0];
  return { policy: normalizePolicy(row?.policy || defaults()), revision: Number(row?.revision || 0) };
 }
 async function balance(customerId, client) {
  const result = await (client || { query }).query(`SELECT COALESCE((SELECT sum(amount_minor) FROM shipping_service_ledger WHERE customer_id=$1),0)::text AS balance,
   COALESCE((SELECT sum(reserved_minor) FROM shipping_service_label_purchases WHERE customer_id=$1 AND status IN ('submitting','needs_review')),0)::text AS reserved`, [customerId]);
  const row = result.rows[0]; return { balanceMinor: Number(row.balance), reservedMinor: Number(row.reserved), availableMinor: Number(row.balance) - Number(row.reserved) };
 }
 async function purchase(customerId, purchaseId) {
  if (!uuid.test(purchaseId || '')) throw failure('Label purchase not found.', 404);
  const row = (await query('SELECT * FROM shipping_service_label_purchases WHERE customer_id=$1 AND id=$2', [customerId, purchaseId])).rows[0];
  if (!row) throw failure('Label purchase not found.', 404); return row;
 }
 async function audit(client, customerId, actor, action, metadata) { await client.query('INSERT INTO shipping_service_events(customer_id,actor,action,metadata) VALUES($1,$2,$3,$4)', [customerId, actor, action, metadata]); }
 return {
  init, policy, balance, purchase,
  async findRequest(customerId, input) {
   if (!uuid.test(input.quoteId || '') || !uuid.test(input.rateId || '') || typeof input.idempotencyKey !== 'string' || !/^[a-zA-Z0-9_.:-]{12,120}$/.test(input.idempotencyKey)) throw failure('Provide valid quote, rate and purchase key.');
   const row = (await query('SELECT * FROM shipping_service_label_purchases WHERE customer_id=$1 AND (quote_id=$2 OR request_key=$3)', [customerId, input.quoteId, input.idempotencyKey])).rows[0];
   if (row && row.request_hash !== hash(JSON.stringify([input.quoteId, input.rateId]))) throw failure('This quote or purchase key was already used for a different label.', 409);
   return row || null;
  },
  async savePolicy(customerId, input, actor) {
   const next = normalizePolicy(input.policy);
   return transaction(async client => {
    await client.query('SELECT id FROM shipping_service_customers WHERE id=$1 FOR UPDATE', [customerId]);
    const previous = await policy(customerId, client);
    if (Number(input.revision) !== previous.revision) throw failure('Commercial settings changed. Reload before saving.', 409);
    if ((next.mode === 'market' && next.feesEnabled && !(previous.policy.mode === 'market' && previous.policy.feesEnabled)) || (next.labelPurchasesEnabled && !previous.policy.labelPurchasesEnabled)) {
     if (input.confirmActivation !== true) throw failure('Review and confirm enabling customer purchases or fees.');
    }
    const row = (await client.query(`INSERT INTO shipping_service_price_policies(customer_id,policy) VALUES($1,$2)
     ON CONFLICT(customer_id) DO UPDATE SET policy=excluded.policy,revision=shipping_service_price_policies.revision+1,updated_at=now() RETURNING revision`, [customerId, JSON.stringify(next)])).rows[0];
    await client.query('UPDATE shipping_service_customers SET revision=revision+1 WHERE id=$1', [customerId]);
    await audit(client, customerId, actor, 'commercial_policy_updated', { mode: next.mode, feesEnabled: next.feesEnabled, purchasesEnabled: next.labelPurchasesEnabled, revision: Number(row.revision) });
    return { policy: next, revision: Number(row.revision) };
   });
  },
  async ledger(customerId) { return (await query('SELECT id,reference,kind,amount_minor,note,actor,created_at FROM shipping_service_ledger WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 100', [customerId])).rows.map(row => ({ ...row, amountMinor: Number(row.amount_minor), amount_minor: undefined })); },
  async postCredit(customerId, input, actor) {
   if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || input.amountMinor > 100000000 || typeof input.reference !== 'string' || !/^[a-zA-Z0-9_.:-]{3,120}$/.test(input.reference) || typeof input.note !== 'string' || input.note.trim().length < 5 || input.note.length > 500) throw failure('Enter a positive credit, unique payment reference and note.');
   return transaction(async client => {
    await client.query('SELECT id FROM shipping_service_customers WHERE id=$1 FOR UPDATE', [customerId]);
    const prior = (await client.query('SELECT amount_minor,note FROM shipping_service_ledger WHERE customer_id=$1 AND reference=$2', [customerId, 'payment:' + input.reference])).rows[0];
    if (prior) { if (Number(prior.amount_minor) !== input.amountMinor || prior.note !== input.note.trim()) throw failure('This payment reference already has different details.', 409); return { credited: false, ...await balance(customerId, client) }; }
    await client.query("INSERT INTO shipping_service_ledger(id,customer_id,reference,kind,amount_minor,note,actor) VALUES($1,$2,$3,'payment',$4,$5,$6)", [crypto.randomUUID(), customerId, 'payment:' + input.reference, input.amountMinor, input.note.trim(), actor]);
    await audit(client, customerId, actor, 'customer_credit_recorded', { amountMinor: input.amountMinor, reference: input.reference });
    return { credited: true, ...await balance(customerId, client) };
   });
  },
  async listPurchases(customerId) { return (await query('SELECT * FROM shipping_service_label_purchases WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 100', [customerId])).rows; },
  async begin(customerId, input, quote, actor, accountFingerprint) {
   if (typeof input.idempotencyKey !== 'string' || !/^[a-zA-Z0-9_.:-]{12,120}$/.test(input.idempotencyKey)) throw failure('Provide a unique purchase idempotency key (12–120 characters).');
   const requestHash = hash(JSON.stringify([input.quoteId, input.rateId]));
   return transaction(async client => {
    const customer = (await client.query('SELECT active,revision FROM shipping_service_customers WHERE id=$1 FOR UPDATE', [customerId])).rows[0];
    await client.query('SELECT pg_advisory_xact_lock_shared(34019812)');
    // Share-lock the central deployment gate until the durable intent commits.
    // The deployment writer waits for this transaction before draining active purchases.
    if ((await client.query("SELECT to_regclass('state_documents') AS name")).rows[0].name) {
     const gate = (await client.query("SELECT data FROM state_documents WHERE doc_key='fulfillmentDeploymentGate' FOR SHARE")).rows[0]?.data;
     if (gate?.paused) throw failure('Label purchases are briefly paused for deployment.', 503);
    }
    const previous = (await client.query('SELECT * FROM shipping_service_label_purchases WHERE customer_id=$1 AND (request_key=$2 OR quote_id=$3)', [customerId, input.idempotencyKey, input.quoteId])).rows[0];
    if (previous) { if (previous.request_hash !== requestHash) throw failure('This quote or purchase key was already used for a different label.', 409); return { created: false, row: previous }; }
    if (!customer?.active || Number(customer.revision) !== quote.settingsRevision || Date.parse(quote.expiresAt) <= Date.now()) throw failure('The shipping quote changed or expired. Calculate new rates.', 409);
    const config = await policy(customerId, client), rate = quote.rates.find(row => row.id === input.rateId);
    if (!config.policy.labelPurchasesEnabled || config.revision !== quote.commercialRevision) throw failure('Customer label purchasing is disabled or its settings changed.', 409);
    if (!rate?.eligibleForCheckout || !config.policy.approvedProviders.includes(rate.provider) || !quote.privateRates?.[rate.id]) throw failure('This service is not enabled for label purchasing.', 409);
    const pricing = priceRate(rate.carrierAmountMinor, config.policy, rate), funds = await balance(customerId, client);
    if (config.policy.billingMode === 'prepaid' && funds.availableMinor < pricing.customerDebitMinor) throw failure('Insufficient prepaid balance. Contact DataPlus to add funds.', 409);
    if (config.policy.billingMode === 'invoice' && funds.availableMinor + config.policy.creditLimitMinor < pricing.customerDebitMinor) throw failure('This purchase exceeds the approved invoice limit.', 409);
    const purchaseId = crypto.randomUUID(), data = { actor, shipment: quote.shipment, rate, bookingRate: quote.privateRates[rate.id], pricing, commercialRevision: config.revision, connectionFingerprint: quote.connectionFingerprint, accountFingerprint, quoteId: quote.quoteId, rateId: rate.id, provider: rate.provider, accountSource: rate.accountSource, currency: 'USD', message: 'Label purchase submitted. Check this record before creating another label.' };
    const row = (await client.query(`INSERT INTO shipping_service_label_purchases(id,customer_id,quote_id,rate_id,request_key,request_hash,status,reserved_minor,data)
     VALUES($1,$2,$3,$4,$5,$6,'submitting',$7,$8) RETURNING *`, [purchaseId, customerId, quote.quoteId, rate.id, input.idempotencyKey, requestHash, pricing.customerDebitMinor, JSON.stringify(data)])).rows[0];
    await audit(client, customerId, actor, 'customer_label_submitted', { purchaseId, customerDebitMinor: pricing.customerDebitMinor });
    return { created: true, row };
   });
  },
  async postMonthlyFee(customerId, input, actor) {
   if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period || '')) throw failure('Choose a billing period (YYYY-MM).');
   if (input.period > new Date().toISOString().slice(0,7)) throw failure('Do not bill a future month.');
   return transaction(async client => {
    await client.query('SELECT id FROM shipping_service_customers WHERE id=$1 FOR UPDATE', [customerId]);
    const config = await policy(customerId, client);
    if (config.policy.mode !== 'market' || !config.policy.feesEnabled || !config.policy.monthlyFeeMinor) throw failure('Monthly fees are waived in the current configuration.', 409);
    const reference = 'subscription:' + input.period;
    const prior = (await client.query('SELECT id FROM shipping_service_ledger WHERE customer_id=$1 AND reference=$2', [customerId, reference])).rows[0];
    if (prior) return { posted: false };
    const funds = await balance(customerId, client), debit = config.policy.monthlyFeeMinor;
    if (funds.availableMinor + (config.policy.billingMode === 'invoice' ? config.policy.creditLimitMinor : 0) < debit) throw failure('The monthly fee exceeds the available balance or invoice limit.', 409);
    await client.query("INSERT INTO shipping_service_ledger(id,customer_id,reference,kind,amount_minor,note,actor) VALUES($1,$2,$3,'subscription',-$4::bigint,$5,$6)", [crypto.randomUUID(),customerId,reference,debit,'Software fee for '+input.period,actor]);
    await audit(client,customerId,actor,'subscription_posted',{period:input.period,amountMinor:debit});return {posted:true};
   });
  },
  async postAdjustment(customerId, purchaseId, input, actor) {
   if (!Number.isSafeInteger(input.amountMinor) || !input.amountMinor || Math.abs(input.amountMinor)>100000000 || typeof input.reference!=='string' || !/^[A-Za-z0-9_.:-]{3,120}$/.test(input.reference) || typeof input.note!=='string' || input.note.trim().length<10 || input.note.length>500 || input.confirmVerified!==true) throw failure('Provide a verified carrier adjustment/refund, amount, unique reference and explanation.');
   return transaction(async client=>{
    await client.query('SELECT id FROM shipping_service_customers WHERE id=$1 FOR UPDATE',[customerId]);
    const row=(await client.query('SELECT * FROM shipping_service_label_purchases WHERE customer_id=$1 AND id=$2 FOR UPDATE',[customerId,purchaseId])).rows[0];
    if(!row || row.status!=='purchased')throw failure('Choose a completed label purchase.',409);
    const reference='adjustment:'+input.reference,prior=(await client.query('SELECT amount_minor,note FROM shipping_service_ledger WHERE customer_id=$1 AND reference=$2',[customerId,reference])).rows[0];
    if(prior){if(Number(prior.amount_minor)!==input.amountMinor || prior.note!==input.note.trim())throw failure('That adjustment reference already has different details.',409);return {posted:false};}
    await client.query("INSERT INTO shipping_service_ledger(id,customer_id,reference,kind,amount_minor,note,actor,purchase_id) VALUES($1,$2,$3,'adjustment',$4,$5,$6,$7)",[crypto.randomUUID(),customerId,reference,input.amountMinor,input.note.trim(),actor,purchaseId]);
    await audit(client,customerId,actor,'carrier_adjustment_recorded',{purchaseId,amountMinor:input.amountMinor,reference:input.reference});return {posted:true};
   });
  },
  async resolveUnpurchased(customerId, purchaseId, input, actor) {
   if(!uuid.test(purchaseId || ''))throw failure('Label purchase not found.',404);
   if(input.confirmVerified!==true || typeof input.note!=='string' || input.note.trim().length<10 || input.note.length>500 || typeof input.reference!=='string' || !/^[A-Za-z0-9_.:-]{3,120}$/.test(input.reference))throw failure('Verify the original carrier account and record its reference and explanation.');
   return transaction(async client=>{
    await client.query('SELECT id FROM shipping_service_customers WHERE id=$1 FOR UPDATE',[customerId]);
    const row=(await client.query('SELECT * FROM shipping_service_label_purchases WHERE customer_id=$1 AND id=$2 FOR UPDATE',[customerId,purchaseId])).rows[0];
    if(!row || !['submitting','needs_review'].includes(row.status))throw failure('This purchase is already resolved or not found.',409);
    if(row.status==='submitting' && Date.now()-new Date(row.created_at).getTime()<120000)throw failure('The carrier request may still be running. Wait at least two minutes before recording its outcome.',409);
    const data={...row.data,message:'DataPlus verified that this label was not purchased. The reserved amount was released.',resolution:{reference:input.reference,note:input.note.trim(),actor}};
    await client.query("UPDATE shipping_service_label_purchases SET status='failed',reserved_minor=0,data=$3,updated_at=now() WHERE customer_id=$1 AND id=$2",[customerId,purchaseId,JSON.stringify(data)]);
    await audit(client,customerId,actor,'customer_label_verified_not_purchased',{purchaseId,reference:input.reference});return {resolved:true};
   });
  },
  async recordVerifiedLabel(customerId, purchaseId, input, actor) {
   if(input.confirmVerified!==true || typeof input.reference!=='string' || !/^[A-Za-z0-9_.:-]{3,120}$/.test(input.reference) || typeof input.note!=='string' || input.note.trim().length<10 || input.note.length>500 || typeof input.labelBase64!=='string' || input.labelBase64.length>4200000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(input.labelBase64) || typeof input.trackingNumber!=='string' || !/^[A-Za-z0-9 -]{5,100}$/.test(input.trackingNumber))throw failure('Provide the verified carrier label, tracking number, statement reference and explanation.');
   const row=await purchase(customerId,purchaseId);if(!['submitting','needs_review'].includes(row.status))throw failure('This purchase is already resolved.',409);
   if(row.status==='submitting' && Date.now()-new Date(row.created_at).getTime()<120000)throw failure('The carrier request may still be running. Wait at least two minutes before recording its outcome.',409);
   const content=Buffer.from(input.labelBase64,'base64'),kind=require('./standalone-labels').labelKind(content);if(!kind || content.length>3000000)throw failure('Upload a valid PDF, PNG or GIF label under 3 MB.');
   if(input.actualCarrierAmountMinor!==undefined && (!Number.isSafeInteger(input.actualCarrierAmountMinor) || input.actualCarrierAmountMinor<0 || input.actualCarrierAmountMinor>1000000000))throw failure('Enter a valid confirmed carrier charge.');
   const completed=await this.finish(customerId,purchaseId,{status:'purchased',content,format:kind.format.toLowerCase(),data:{trackingNumber:input.trackingNumber,actualCarrierAmountMinor:input.actualCarrierAmountMinor ?? null,message:'DataPlus recovered this purchased label after verifying the original carrier account.',resolution:{actor,reference:input.reference,note:input.note.trim()}}});
   if(completed.status!=='purchased')throw failure('This purchase was resolved by another operation. Reload its status.',409);
   await store.event(customerId,actor,'customer_label_verified_purchased',{purchaseId,reference:input.reference});return {resolved:true};
  },
  async finish(customerId, purchaseId, result) {
   return transaction(async client => {
    await client.query('SELECT id FROM shipping_service_customers WHERE id=$1 FOR UPDATE', [customerId]);
    const row = (await client.query('SELECT * FROM shipping_service_label_purchases WHERE customer_id=$1 AND id=$2 FOR UPDATE', [customerId, purchaseId])).rows[0];
    if (!row) throw failure('Label purchase not found.', 404);
    if (['purchased', 'failed'].includes(row.status)) return row;
    const data = { ...row.data, ...result.data }, status = result.status;
    if (!['purchased', 'needs_review', 'failed'].includes(status)) throw failure('Invalid purchase outcome.');
    if (status === 'purchased') {
     if (!Buffer.isBuffer(result.content) || result.content.length > 15000000 || !['pdf', 'png', 'gif'].includes(result.format)) throw failure('A valid printable label is required to complete the purchase.');
     await client.query('INSERT INTO shipping_service_label_files(customer_id,purchase_id,format,content) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [customerId, purchaseId, result.format, result.content]);
     await client.query("INSERT INTO shipping_service_ledger(id,customer_id,reference,kind,amount_minor,note,actor,purchase_id) VALUES($1,$2,$3,'label',-$4::bigint,$5,$6,$7) ON CONFLICT(customer_id,reference) DO NOTHING", [crypto.randomUUID(), customerId, 'label:' + purchaseId, row.reserved_minor, 'Label purchase ' + purchaseId, row.data.actor,purchaseId]);
    }
    const updated = (await client.query('UPDATE shipping_service_label_purchases SET status=$3,reserved_minor=$4,data=$5,updated_at=now() WHERE customer_id=$1 AND id=$2 RETURNING *', [customerId, purchaseId, status, status === 'needs_review' ? row.reserved_minor : 0, JSON.stringify(data)])).rows[0];
    await audit(client, customerId, row.data.actor, 'customer_label_' + status, { purchaseId }); return updated;
   });
  },
  async claimVoid(customerId,purchaseId,value,actor) { return transaction(async client=>{
   await client.query('SELECT id FROM shipping_service_customers WHERE id=$1 FOR UPDATE',[customerId]);
   const row=(await client.query("UPDATE shipping_service_label_purchases SET data=jsonb_set(data,'{void}',$3::jsonb),updated_at=now() WHERE customer_id=$1 AND id=$2 AND status='purchased' AND NOT(data ? 'void') RETURNING id",[customerId,purchaseId,JSON.stringify(value)])).rows[0];
   if(row)await audit(client,customerId,actor,'label_void_requested',{purchaseId});return Boolean(row);
  }); },
  async saveVoid(customerId,purchaseId,next) { return transaction(async client=>{
   await client.query('SELECT id FROM shipping_service_customers WHERE id=$1 FOR UPDATE',[customerId]);
   const row=(await client.query('SELECT data FROM shipping_service_label_purchases WHERE customer_id=$1 AND id=$2 FOR UPDATE',[customerId,purchaseId])).rows[0];
   if(!row)throw failure('Label purchase not found.',404);
   const value=mergeOutcome(row.data.void,next);
   await client.query("UPDATE shipping_service_label_purchases SET data=jsonb_set(data,'{void}',$3::jsonb),updated_at=now() WHERE customer_id=$1 AND id=$2",[customerId,purchaseId,JSON.stringify(value)]);
   await audit(client,customerId,next.requestedBy,'label_void_status',{purchaseId,status:value.status,refundStatus:value.refundStatus});
  }); },
  async recordRefund(customerId,purchaseId,input,actor) { return transaction(async client=>{
   await client.query('SELECT id FROM shipping_service_customers WHERE id=$1 FOR UPDATE',[customerId]);
   const row=(await client.query('SELECT status,data FROM shipping_service_label_purchases WHERE customer_id=$1 AND id=$2 FOR UPDATE',[customerId,purchaseId])).rows[0];
   if(!row)throw failure('Label purchase not found.',404);
   if(row.status!=='purchased')throw failure('Only a completed label purchase can have a carrier refund recorded.',409);
   const current=row.data.void || externalVoid(purchaseId,actor),next=verifiedRefund(current,input,row.data.actualCarrierAmountMinor ?? row.data.rate.carrierAmountMinor,actor);
   if(next===current)return next;
   const paidPostage=Math.max(0,row.data.pricing.customerDebitMinor-row.data.pricing.serviceFeeMinor);
   const alreadyCredited=Number((await client.query("SELECT COALESCE(sum(amount_minor),0)::text AS amount FROM shipping_service_ledger WHERE customer_id=$1 AND purchase_id=$2 AND kind IN ('adjustment','refund') AND amount_minor>0",[customerId,purchaseId])).rows[0].amount);
   let credit=Math.min(input.amountMinor,Math.max(0,paidPostage-alreadyCredited)),adopted=0;
   const reference='adjustment:'+input.reference;
   const previous=(await client.query('SELECT purchase_id,kind,amount_minor FROM shipping_service_ledger WHERE customer_id=$1 AND reference=$2',[customerId,reference])).rows[0];
   if(previous){
    if(previous.purchase_id!==purchaseId || previous.kind!=='adjustment' || Number(previous.amount_minor)!==input.amountMinor || input.amountMinor>paidPostage)throw failure('This carrier refund reference is already recorded for a label.',409);
    adopted=input.amountMinor;credit=0;
   }else{
    const inserted=await client.query("INSERT INTO shipping_service_ledger(id,customer_id,reference,kind,amount_minor,note,actor,purchase_id) VALUES($1,$2,$3,'refund',$4,$5,$6,$7) ON CONFLICT(customer_id,reference) DO NOTHING RETURNING id",[crypto.randomUUID(),customerId,reference,credit,input.note.trim(),actor,purchaseId]);
    if(!inserted.rowCount)throw failure('This carrier refund reference is already recorded for a label.',409);
   }
   next.customerCreditMinor=(current.customerCreditMinor || 0)+credit+adopted;
   await client.query("UPDATE shipping_service_label_purchases SET data=jsonb_set(data,'{void}',$3::jsonb),updated_at=now() WHERE customer_id=$1 AND id=$2",[customerId,purchaseId,JSON.stringify(next)]);
   await audit(client,customerId,actor,'label_refund_verified',{purchaseId,reference:input.reference,amountMinor:input.amountMinor,customerCreditMinor:credit});return next;
  }); },
  async file(customerId, purchaseId) { const bought=await purchase(customerId, purchaseId); if(blocksPrinting(bought.data.void))throw failure('This label has a void request. Do not print or use it.',409); const row = (await query('SELECT format,content FROM shipping_service_label_files WHERE customer_id=$1 AND purchase_id=$2', [customerId, purchaseId])).rows[0]; if (!row) throw failure('A printable label is not available. Review its purchase status.', 409); return row; }
 };
}
module.exports = { createShippingCommerceStore, schema };
