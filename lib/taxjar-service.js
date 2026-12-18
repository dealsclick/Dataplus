const crypto=require('node:crypto');
const {createTaxJarClient,normalizeTaxCart,normalizeTaxAddress,fail,publicTaxError}=require('./taxjar-client');
const {resolveClassification,normalizeChanges}=require('./taxjar-classification');
function createTaxJarService({store,client=createTaxJarClient()}) {
 const cache=new Map(),categoryCache=new Map();
 async function classification(workspace,owner,cart){return resolveClassification(cart,store.mappingSnapshot?await store.mappingSnapshot(workspace,owner,cart.items):{revision:0,items:[]});}
 async function classify(workspace,owner,input){return {calculationOnly:true,...(await classification(workspace,owner,normalizeTaxCart(input))).classification};}
 async function categories(workspace,owner){
  const config=await store.runtime(workspace,owner,{allowDisabled:true}),key=JSON.stringify([workspace,owner,config.environment,config.revision,config.providerRevision]);let saved=categoryCache.get(key);
  if(!saved || saved.expiresAt<=Date.now()){if(categoryCache.size>=100)categoryCache.clear();saved={promise:client.verify(config),expiresAt:Date.now()+900000,fetchedAt:new Date().toISOString()};categoryCache.set(key,saved);}
  let result;try{result=await saved.promise;}catch(error){categoryCache.delete(key);throw error;}
  const latest=await store.runtime(workspace,owner,{allowDisabled:true});if(latest.revision!==config.revision || latest.providerRevision!==config.providerRevision)throw fail('Tax settings changed. Load TaxJar categories again.',409,'tax_changed');
  return {calculationOnly:true,environment:config.environment,items:result.categories || [],fetchedAt:saved.fetchedAt};
 }
 async function saveMappings(workspace,owner,input,actor){
  const changes=normalizeChanges(input),codes=changes.upserts.filter(row=>row.treatment==='category').map(row=>row.productTaxCode);
  if(codes.length){const valid=new Set((await categories(workspace,owner)).items.map(row=>row.code));if(codes.some(code=>!valid.has(code)))throw fail('Choose a category from the current TaxJar category list.');}
  return store.saveMappings(workspace,owner,changes,actor);
 }
 async function listCategories(workspace,owner,input={}){
  if(!input || Object.keys(input).some(key=>!['search','limit','offset'].includes(key)))throw fail('Use search, limit and offset category filters only.');
  const search=input.search || '',limit=Number(input.limit ?? 50),offset=Number(input.offset ?? 0);if(typeof search!=='string' || search.length>100 || /[\x00-\x1f\x7f]/.test(search) || !Number.isInteger(limit) || limit<1 || limit>100 || !Number.isInteger(offset) || offset<0 || offset>5000)throw fail('Choose valid category filters and a page size of 1 to 100.');
  const result=await categories(workspace,owner),filtered=result.items.filter(row=>(row.code+' '+row.name+' '+row.description).toLowerCase().includes(search.toLowerCase()));
  return {...result,items:filtered.slice(offset,offset+limit),total:filtered.length,hasMore:offset+limit<filtered.length,nextOffset:offset+limit<filtered.length?offset+limit:null};
 }
 async function validateCheckout(workspace,owner,checkout){
  if(checkout?.classification && store.mappingRevision && checkout.classification.revision!==await store.mappingRevision(workspace,owner))return {...checkout,status:'review_required',checkoutReady:false,taxAmountMinor:null,totalAmountMinor:null,classification:{...checkout.classification,stale:true},error:{code:'tax_changed',message:'Product tax mappings changed. Recalculate tax for the selected shipping rate.'}};
  return checkout;
 }
 async function calculate(workspace,owner,input) {
  if(!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).some(key=>!['cart','from','to','shippingAmountMinor','estimateOnly'].includes(key)) || !Number.isSafeInteger(input.shippingAmountMinor) || input.shippingAmountMinor<0 || input.shippingAmountMinor>1000000000 || (input.estimateOnly!==undefined && typeof input.estimateOnly!=='boolean'))throw fail('Send cart, addresses, and an integer-cent shipping price only.');
  const original=normalizeTaxCart(input.cart),from=normalizeTaxAddress(original.origin || input.from),to=normalizeTaxAddress(input.to),resolved=await classification(workspace,owner,original),cart=resolved.cart;
  if(!resolved.classification.resolved)return {calculationOnly:true,status:'review_required',checkoutReady:false,estimateOnly:Boolean(input.estimateOnly),subtotalMinor:cart.subtotalMinor,shippingAmountMinor:input.shippingAmountMinor,taxAmountMinor:null,totalAmountMinor:null,currency:'USD',expiresAt:new Date(Date.now()+120000).toISOString(),classification:resolved.classification,error:{code:'tax_mapping_required',message:'Product tax mapping is needed. Review the unmapped SKU or UNSPSC codes before completing checkout.'}};
  const config=await store.runtime(workspace,owner),request={cart,from,to,shippingAmountMinor:input.shippingAmountMinor};
  const key=crypto.createHash('sha256').update(JSON.stringify([workspace,owner,config.environment,config.revision,config.providerRevision,resolved.classification.revision,request])).digest('hex');
  let cached=cache.get(key),tax;
  if(cached && cached.expiresAt>Date.now())tax=await cached.promise;
  else {
   if(cache.size>500)cache.clear();
   const promise=client.calculate(config,request);cached={promise,expiresAt:Date.now()+120000};cache.set(key,cached);
   try{tax=await promise;}catch(error){cache.delete(key);throw error;}
  }
  const latest=await store.runtime(workspace,owner);if(latest.revision!==config.revision || latest.providerRevision!==config.providerRevision)throw fail('Tax settings changed. Calculate checkout totals again.',409,'tax_changed');
  if(store.mappingRevision && await store.mappingRevision(workspace,owner)!==resolved.classification.revision)throw fail('Product tax mappings changed. Calculate checkout totals again.',409,'tax_changed');
  const estimateOnly=Boolean(input.estimateOnly || !request.to.line1 || !request.to.city || !request.to.state || !request.from.line1 || !request.from.city || !request.from.state || tax.sandbox);
  return {calculationOnly:true,status:tax.sandbox?'sandbox':estimateOnly?'estimate':'ready',checkoutReady:!estimateOnly,estimateOnly,subtotalMinor:cart.subtotalMinor,shippingAmountMinor:input.shippingAmountMinor,taxAmountMinor:tax.amountMinor,totalAmountMinor:cart.subtotalMinor+input.shippingAmountMinor+tax.amountMinor,currency:'USD',expiresAt:new Date(cached.expiresAt).toISOString(),classification:resolved.classification,tax};
 }
 async function verify(workspace,owner){const config=await store.runtime(workspace,owner,{allowDisabled:true}),result=await client.verify(config),latest=await store.runtime(workspace,owner,{allowDisabled:true});if(latest.revision!==config.revision || latest.providerRevision!==config.providerRevision)throw fail('Tax settings changed. Test the saved connection again.',409,'tax_changed');await store.verified(workspace,owner,config.revision);return result;}
 async function forQuote(customer,quote,cart,rateId) {
  const selected=rateId?quote.rates.find(rate=>rate.id===rateId):quote.rates.filter(rate=>quote.estimateOnly?rate.eligibleForEstimate:rate.eligibleForCheckout).sort((a,b)=>a.amountMinor-b.amountMinor)[0];
  if(!selected && !rateId)return {calculationOnly:true,status:'unavailable',checkoutReady:false,taxAmountMinor:null,totalAmountMinor:null,error:{code:'shipping_rate_required',message:'No enabled shipping rate is available for tax calculation.'}};
  if(!selected || !(quote.estimateOnly?selected.eligibleForEstimate:selected.eligibleForCheckout))throw fail('Choose an enabled shipping rate from this quote.',409,'shipping_rate_required');
  try {
   const result=await calculate('customer',customer.id,{cart,from:quote.shipment.from,to:quote.shipment.to,shippingAmountMinor:selected.amountMinor,estimateOnly:quote.estimateOnly});
   result.expiresAt=new Date(Math.min(Date.parse(result.expiresAt),Date.parse(quote.expiresAt))).toISOString();if(Date.parse(result.expiresAt)<=Date.now()){result.checkoutReady=false;result.status='expired';}return {...result,quoteId:quote.quoteId,rateId:selected.id};
  }catch(error){return {calculationOnly:true,status:'unavailable',checkoutReady:false,estimateOnly:Boolean(quote.estimateOnly),quoteId:quote.quoteId,rateId:selected.id,currency:'USD',taxAmountMinor:null,totalAmountMinor:null,error:publicTaxError(error)};}
 }
 return {calculate,verify,forQuote,categories,listCategories,classify,saveMappings,validateCheckout,listMappings:(workspace,owner,input)=>store.listMappings(workspace,owner,input)};
}
module.exports={createTaxJarService};
