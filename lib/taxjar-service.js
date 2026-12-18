const crypto=require('node:crypto');
const {createTaxJarClient,normalizeTaxCart,normalizeTaxAddress,fail}=require('./taxjar-client');
function createTaxJarService({store,client=createTaxJarClient()}) {
 const cache=new Map();
 async function calculate(workspace,owner,input) {
  if(!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).some(key=>!['cart','from','to','shippingAmountMinor','estimateOnly'].includes(key)) || !Number.isSafeInteger(input.shippingAmountMinor) || input.shippingAmountMinor<0 || input.shippingAmountMinor>1000000000 || (input.estimateOnly!==undefined && typeof input.estimateOnly!=='boolean'))throw fail('Send cart, addresses, and an integer-cent shipping price only.');
  const cart=normalizeTaxCart(input.cart),config=await store.runtime(workspace,owner);
  const request={cart,from:normalizeTaxAddress(cart.origin || input.from),to:normalizeTaxAddress(input.to),shippingAmountMinor:input.shippingAmountMinor};
  const key=crypto.createHash('sha256').update(JSON.stringify([workspace,owner,config.environment,config.revision,config.providerRevision,request])).digest('hex');
  let cached=cache.get(key),tax;
  if(cached && cached.expiresAt>Date.now())tax=await cached.promise;
  else {
   if(cache.size>500)cache.clear();
   const promise=client.calculate(config,request);cached={promise,expiresAt:Date.now()+120000};cache.set(key,cached);
   try{tax=await promise;}catch(error){cache.delete(key);throw error;}
  }
  const latest=await store.runtime(workspace,owner);if(latest.revision!==config.revision || latest.providerRevision!==config.providerRevision)throw fail('Tax settings changed. Calculate checkout totals again.',409,'tax_changed');
  const estimateOnly=Boolean(input.estimateOnly || !request.to.line1 || !request.to.city || !request.to.state || !request.from.line1 || !request.from.city || !request.from.state || tax.sandbox);
  return {calculationOnly:true,status:tax.sandbox?'sandbox':estimateOnly?'estimate':'ready',checkoutReady:!estimateOnly,estimateOnly,subtotalMinor:cart.subtotalMinor,shippingAmountMinor:input.shippingAmountMinor,taxAmountMinor:tax.amountMinor,totalAmountMinor:cart.subtotalMinor+input.shippingAmountMinor+tax.amountMinor,currency:'USD',expiresAt:new Date(cached.expiresAt).toISOString(),tax};
 }
 async function verify(workspace,owner){const config=await store.runtime(workspace,owner,{allowDisabled:true}),result=await client.verify(config),latest=await store.runtime(workspace,owner,{allowDisabled:true});if(latest.revision!==config.revision || latest.providerRevision!==config.providerRevision)throw fail('Tax settings changed. Test the saved connection again.',409,'tax_changed');await store.verified(workspace,owner,config.revision);return result;}
 async function forQuote(customer,quote,cart,rateId) {
  const selected=rateId?quote.rates.find(rate=>rate.id===rateId):quote.rates.filter(rate=>quote.estimateOnly?rate.eligibleForEstimate:rate.eligibleForCheckout).sort((a,b)=>a.amountMinor-b.amountMinor)[0];
  if(!selected && !rateId)return {calculationOnly:true,status:'unavailable',checkoutReady:false,taxAmountMinor:null,totalAmountMinor:null,error:{code:'shipping_rate_required',message:'No enabled shipping rate is available for tax calculation.'}};
  if(!selected || !(quote.estimateOnly?selected.eligibleForEstimate:selected.eligibleForCheckout))throw fail('Choose an enabled shipping rate from this quote.',409,'shipping_rate_required');
  try {
   const result=await calculate('customer',customer.id,{cart,from:quote.shipment.from,to:quote.shipment.to,shippingAmountMinor:selected.amountMinor,estimateOnly:quote.estimateOnly});
   result.expiresAt=new Date(Math.min(Date.parse(result.expiresAt),Date.parse(quote.expiresAt))).toISOString();if(Date.parse(result.expiresAt)<=Date.now()){result.checkoutReady=false;result.status='expired';}return {...result,quoteId:quote.quoteId,rateId:selected.id};
  }catch(error){return {calculationOnly:true,status:'unavailable',checkoutReady:false,estimateOnly:Boolean(quote.estimateOnly),quoteId:quote.quoteId,rateId:selected.id,currency:'USD',taxAmountMinor:null,totalAmountMinor:null,error:{code:['tax_not_configured','tax_changed'].includes(error.code)?error.code:'tax_unavailable',message:error.code==='tax_not_configured'?'TaxJar is not configured for this company and environment.':error.message && error.statusCode<500?error.message:'Tax calculation is unavailable. Retry before completing checkout.'}};}
 }
 return {calculate,verify,forQuote};
}
module.exports={createTaxJarService};
