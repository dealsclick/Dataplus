const crypto=require('node:crypto');
const { defaults:defaultPolicy, priceRate }=require('./shipping-service-pricing');
const {normalizeRateShipment}=require('./standalone-labels');
const {safeCandidates}=require('./standalone-label-addresses');
const {serviceKey}=require('./shipping-services-carriers');
const {failure}=require('./shipping-services-store');
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/New_York'});
function object(value,label){if(!value || typeof value!=='object' || Array.isArray(value))throw failure('Enter a valid '+label+'.');return value;}
function normalizeQuote(input,settings={}){
 object(input,'quote request');
 const allowed=['from','to','packages','shipDate','reference','residential','freight','providers','uspsOptions','destinationMode'];
 if(Object.keys(input).some(k=>!allowed.includes(k)))throw failure('Unsupported quote field. Send addresses, packages and shipping options only.');
 if(!Array.isArray(input.packages) || input.packages.length<1 || input.packages.length>10)throw failure('Provide 1 to 10 packed parcels.');
 if(input.providers!==undefined && (!Array.isArray(input.providers) || !input.providers.length || input.providers.some(p=>!['ups','usps','veeqo','echosync','fedex'].includes(p))))throw failure('Choose supported rate providers.');
 const from=object(input.from || settings.defaultFrom,'ship-from address'),to=object(input.to,'ship-to address');
 const destinationMode=input.destinationMode ?? 'address';
 const normalized=input.packages.map(parcel=>normalizeRateShipment({...input,from:{...from,name:from.name || 'Shipping origin'},to:{...to,name:to.name || 'Shipping destination'},parcel,shipDate:input.shipDate || today()},destinationMode));
 if(input.freight && input.packages.length!==1)throw failure('Quote an LTL handling group separately using its total weight.');
 return {...normalized[0],destinationMode,packages:normalized.map(s=>s.parcel),...(input.providers?{providers:[...new Set(input.providers)]}:{})};
}
function normalizeSettings(input){
 object(input,'settings');
 const allowed=['defaultFrom','serviceMode','enabledServices','disabledServices','disabledCarriers','quoteTtlMinutes','handlingMinor'];
 if(Object.keys(input).some(k=>!allowed.includes(k)))throw failure('Unsupported customer setting.');
 const result={serviceMode:input.serviceMode || 'all',enabledServices:input.enabledServices || [],disabledServices:input.disabledServices || [],disabledCarriers:input.disabledCarriers || [],quoteTtlMinutes:input.quoteTtlMinutes ?? 10,handlingMinor:input.handlingMinor ?? 0};
 if(!['all','selected'].includes(result.serviceMode))throw failure('Choose all services or selected services.');
 for(const key of ['enabledServices','disabledServices'])if(!Array.isArray(result[key]) || result[key].length>1000 || result[key].some(v=>typeof v!=='string' || !/^(ups|usps|veeqo|echosync|fedex):[a-f0-9]{24}$/.test(v)))throw failure('Choose valid shipping services.');
 if(!Array.isArray(result.disabledCarriers) || result.disabledCarriers.length>500 || result.disabledCarriers.some(v=>typeof v!=='string' || !/^[a-z0-9 ._-]{1,160}$/.test(v)))throw failure('Choose valid carrier filters.');
 if(!Number.isInteger(result.quoteTtlMinutes) || result.quoteTtlMinutes<1 || result.quoteTtlMinutes>15 || !Number.isSafeInteger(result.handlingMinor) || result.handlingMinor<0 || result.handlingMinor>1000000)throw failure('Use a quote lifetime of 1–15 minutes and a valid handling amount.');
 if(input.defaultFrom && Object.values(input.defaultFrom).some(Boolean))result.defaultFrom=normalizeQuote({from:input.defaultFrom,to:input.defaultFrom,packages:[{weight:1,length:1,width:1,height:1}],shipDate:today()}).from;
 return result;
}
function eligibility(rate,shipment){
 if(rate.unavailableReason)return 'This service requires additional carrier-specific options or account review before checkout.';
 if(/media mail|library mail|bound printed|marketing mail|nonprofit|presort|DDU|DSCF|DNDC/i.test(rate.service || ''))return 'Confirm content eligibility or the required mailing arrangement before offering this service at checkout.';
 if(rate.raw?.destinationEntryFacilityType && rate.raw.destinationEntryFacilityType!=='NONE')return 'This rate requires a USPS destination-entry mailing arrangement.';
 const packaging=shipment?.uspsOptions?.packaging || 'CUSTOM',indicator=rate.raw?.rateIndicator;
 if((rate.raw?.mailClass || rate.carrier==='USPS') && /soft[- ]?pack|padded envelope/i.test(rate.service || '') && !/non[- ]?soft[- ]?pack/i.test(rate.service || ''))return 'This USPS price requires verified soft-pack or padded-envelope packaging and its separate measurements; it is not verified for this carton.';
 if(['FE','FP','FA','FS','FB','PL','E4','E6'].includes(indicator) && packaging!==indicator)return 'This USPS rate requires its matching branded flat-rate packaging.';
 if(packaging==='CUSTOM' && (['FLATS','LETTERS'].includes(rate.raw?.processingCategory) || /USPS.*flat rate/i.test(rate.service || '')))return 'This USPS service requires matching envelope, flat or branded packaging.';
 return '';
}
const connectionFingerprint=accounts=>crypto.createHash('sha256').update(JSON.stringify(accounts.map(a=>[a.provider,a.source,a.revision,a.enabled,a.allowed,a.credentials]))).digest('hex');
const publicQuote=({connectionFingerprint,privateRates,taxContext,...quote})=>({...quote,...(quote.checkout?.expiresAt && Date.parse(quote.checkout.expiresAt)<=Date.now()?{checkout:{...quote.checkout,status:'expired',checkoutReady:false}}:{}),rates:quote.rates.map(({carrierAmountMinor,handlingMinor,serviceFeeMinor,pricing,...rate})=>rate)});
function carrierKey(value){const key=String(value || '').toLowerCase().replace(/[^a-z0-9 ._-]/g,'').trim();if(/^ups\b|united parcel/.test(key))return 'ups';if(/^usps\b|united states postal/.test(key))return 'usps';if(/fedex|federal express/.test(key))return 'fedex';return key;}
function enabledAccount(settings,account){return account.enabled && account.allowed && !settings.disabledCarriers.includes(account.provider) && !settings.disabledCarriers.includes(carrierKey(account.name || account.provider));}
function enabledService(settings,rate){return !settings.disabledCarriers.includes(carrierKey(rate.carrier)) && !settings.disabledServices.includes(rate.serviceKey) && (settings.serviceMode!=='selected' || settings.enabledServices.includes(rate.serviceKey));}
function echoFailure(error){
 const fields=[...new Set((Array.isArray(error.response?.ResponseStatus?.Errors)?error.response.ResponseStatus.Errors:[]).map(row=>({OriginPostalCode:'origin ZIP',DestinationPostalCode:'destination ZIP',PickUpDate:'pickup date',NmfcClass:'freight class',Weight:'total freight weight',PalletQuantity:'pallet count',OriginAccessorials:'pickup services',DestinationAccessorials:'delivery services'})[row.FieldName]).filter(Boolean))];
 if([401,403].includes(error.statusCode))return {status:'unavailable',message:'Echo rejected this account’s API access. Ask DataPlus or the account owner to verify Echo Shipper credentials and permissions.'};
 if(error.statusCode===400)return {status:'unavailable',message:'Echo rejected '+(fields.length?fields.join(', '):'the shipment details')+'. Review the freight requirements and calculate again.'};
 if(error.statusCode===429)return {status:'unavailable',message:'Echo is limiting rate requests. Wait briefly and calculate again.'};
 return {status:'unavailable',message:'Echo could not return rates for this lane and pickup date. Review freight details, location/accessorial needs and carrier coverage, then calculate again.'};
}
function createShippingService({store,carriers,commerce,labelCarriers,taxJar,timeoutMs=20000}){
 const cache=new Map();
 async function calculate(customer,input,actor){
  const current=await store.customer(customer.id);if(!current.active)throw failure('Shipping service is disabled for this customer.',403);
  if(!input || typeof input!=='object' || Array.isArray(input))throw failure('Send a shipping calculation object.');
  const taxContext=input.tax===undefined?null:require('./taxjar-client').normalizeTaxCart(input.tax);
  const shippingInput={...input};delete shippingInput.tax;
  const settings=normalizeSettings(current.settings),shipment=normalizeQuote(shippingInput,settings),accounts=await carriers.accounts(current);
  const estimateOnly=shipment.destinationMode==='zip';
  if(estimateOnly){
   let lookup;try{lookup=await carriers.verifyAddress(current,{mode:'zip',postalCode:shipment.to.postalCode,country:'US'});}catch{}
   const destination=safeCandidates(lookup?.candidates,'zip',shipment.to.postalCode)[0];
   if(!destination)throw Object.assign(failure('ZIP lookup could not verify a supported destination. Enter the full address to calculate shipping.',422),{code:'full_address_required'});
   shipment.to={...shipment.to,city:destination.city,state:destination.state};
  }
  const commercial=commerce?await commerce.policy(current.id):{policy:defaultPolicy(),revision:0};
  const privateRates={};
  const selected=accounts.filter(a=>shipment.providers?shipment.providers.includes(a.provider):enabledAccount(settings,a));
  if(shipment.providers && selected.some(a=>!enabledAccount(settings,a)))throw failure('One or more requested carrier accounts is not enabled for your company.',403);
  const connection=connectionFingerprint(selected);
  const fingerprint=crypto.createHash('sha256').update(JSON.stringify([current.id,current.revision,shipment,connection])).digest('hex');
  const cacheKey=crypto.createHash('sha256').update(JSON.stringify([fingerprint,selected.map(a=>[a.provider,a.source,a.revision,a.credentials])])).digest('hex');
  let pending=cache.get(cacheKey);
  if(!pending || pending.expiresAt<=Date.now()){
   const promise=Promise.all(selected.map(async account=>{
    if(!account.configured)return {account,status:'not_configured',message:'Add your own credentials or request access to a connected DataPlus account.',rates:[]};
    if(account.provider==='echosync' && !shipment.freight)return {account,status:'not_applicable',message:'Provide freight class and pallet quantity to calculate Echo freight rates.',rates:[]};
    if(estimateOnly && !['usps','echosync'].includes(account.provider))return {account,status:'address_required',message:'Enter the full destination address to include this carrier. ZIP estimates use USPS and Echo freight when connected.',rates:[]};
    let timer;
    try{
     const result=await Promise.race([carriers.quote(account,shipment),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Carrier rate request timed out.')),timeoutMs);})]);
     return {account,status:result.rates.length?'ready':'no_rates',message:result.rates.length?'Rates calculated.':'No rates returned for these packages.',rates:result.rates,expiresAt:result.expiresAt,unavailableCount:result.unavailableCount};
    }catch(error){if(account.provider==='echosync')return {account,...echoFailure(error),rates:[]};return {account,status:estimateOnly?'address_required':'unavailable',message:estimateOnly?'The carrier could not estimate this ZIP shipment. Enter the full destination address.':'The carrier could not calculate rates. Check its credentials, permissions, package details and availability.',rates:[]};}
    finally{clearTimeout(timer);}
   }));
   pending={promise,expiresAt:Date.now()+60000};cache.set(cacheKey,pending);if(cache.size>500)cache.delete(cache.keys().next().value);
  }
  const results=await pending.promise,rates=[],catalog=[],providerResults=[];
  let expiresAt=Date.now()+settings.quoteTtlMinutes*60000,filteredCount=0;
  for(const result of results){
   const {account}=result;let count=0;
   if(result.expiresAt && Number.isFinite(Date.parse(result.expiresAt)))expiresAt=Math.min(expiresAt,Date.parse(result.expiresAt));
   for(const row of result.rates){
    const amount=Number(row.amount);if(!Number.isFinite(amount) || amount<0 || amount>1e7 || (row.currency || 'USD')!=='USD')continue;
    const requirement=eligibility(row,shipment),key=serviceKey(account.provider,row),summary={serviceKey:key,provider:account.provider,carrier:String(row.carrier || account.name).slice(0,160),service:String(row.service || 'Shipping').slice(0,200)};catalog.push({...summary,reviewRequired:Boolean(requirement),reviewMessage:requirement});
    if(!enabledService(settings,summary)){filteredCount++;continue;}
    const carrierAmountMinor=Math.round(amount*100);
    const rateId=crypto.randomUUID(),price=priceRate(carrierAmountMinor,commercial.policy,{...summary,accountSource:account.source});
    if(!estimateOnly && shipment.packages.length===1)privateRates[rateId]=row;
    const purchaseBlock=estimateOnly?'Enter the full destination address and calculate a new quote before purchasing.':labelCarriers?labelCarriers.block(account,shipment,row):'Customer purchasing is disabled.';
    rates.push({...summary,id:rateId,accountSource:account.source,environment:account.environment,amountMinor:price.amountMinor,carrierAmountMinor,serviceFeeMinor:price.serviceFeeMinor,purchaseAmountMinor:price.customerDebitMinor,purchasable:!requirement && !purchaseBlock && commercial.policy.labelPurchasesEnabled && commercial.policy.approvedProviders.includes(account.provider),purchaseMessage:purchaseBlock || (!commercial.policy.labelPurchasesEnabled?'Customer label purchasing is not enabled.':!commercial.policy.approvedProviders.includes(account.provider)?'This provider is not approved for customer labels.':''),currency:'USD',deliveryEstimate:String(row.deliveryEstimate || row.deliveryDate || '').slice(0,200),eligibleForEstimate:!requirement && account.environment!=='test',eligibleForCheckout:!estimateOnly && !requirement && account.environment!=='test',requirements:[...(requirement?[requirement]:[]),...(account.environment==='test'?['Test account: do not charge this rate at a live checkout.']:[])],warnings:[...(estimateOnly?['ZIP estimate only. Enter the full address and recalculate before confirming checkout.']:[]),...(account.provider==='usps' && shipment.packages.length>1?['USPS total is the sum of independently rated parcels.']:[]),...(row.warning?[String(row.warning).slice(0,300)]:[])]});count++;
   }
   providerResults.push({provider:account.provider,name:account.name,source:account.source,environment:account.environment,status:result.rates.length && !count ? 'filtered' : result.status,message:result.rates.length && !count ? 'No services are enabled for this shipment under your company preferences.' : result.message,rateCount:count,unavailableServiceCount:result.unavailableCount || 0});
  }
  if(expiresAt<=Date.now()+1000){cache.delete(cacheKey);throw failure('The carrier quote expired. Request rates again.',409);}
  rates.sort((a,b)=>a.amountMinor-b.amountMinor || a.service.localeCompare(b.service));
  const quote={apiVersion:'v1',calculationOnly:true,destinationMode:shipment.destinationMode,estimateOnly,fullAddressRequired:estimateOnly,quoteId:crypto.randomUUID(),createdAt:new Date().toISOString(),expiresAt:new Date(expiresAt).toISOString(),fingerprint,connectionFingerprint:connection,settingsRevision:current.revision,commercialRevision:commercial.revision,privateRates,currency:'USD',status:rates.some(r=>estimateOnly?r.eligibleForEstimate:r.eligibleForCheckout)?'ready':rates.length?'review_required':'unavailable',shipment:{from:shipment.from,to:shipment.to,packages:shipment.packages,shipDate:shipment.shipDate,residential:shipment.residential,reference:shipment.reference,uspsOptions:shipment.uspsOptions,...(shipment.freight?{freight:shipment.freight}:{})},rates,providers:providerResults,filteredServiceCount:filteredCount};
  if(taxContext){quote.taxContext={items:taxContext.items,currency:'USD',...(taxContext.customerReference?{customerReference:taxContext.customerReference}:{}),...(taxContext.origin?{origin:taxContext.origin}:{})};quote.checkout=taxJar?await taxJar.forQuote(current,quote,quote.taxContext):{status:'unavailable',checkoutReady:false,taxAmountMinor:null,totalAmountMinor:null,error:{code:'tax_not_configured',message:'Tax calculation is not available.'}};}
  const latest=await store.customer(current.id);if(!latest.active || latest.revision!==current.revision)throw failure('Shipping access or settings changed. Request rates again.',409);
  await store.rememberServices(current.id,catalog);await store.saveQuote(current.id,quote);await store.event(current.id,actor,'rates_calculated',{quoteId:quote.quoteId,rateCount:rates.length,status:quote.status});
  return publicQuote(quote);
 }
 async function readQuote(customer,quoteId){const quote=await store.quote(customer.id,quoteId),current=await store.customer(customer.id);if(!current.active)throw failure('Shipping service is disabled.',403);const accounts=(await carriers.accounts(current)).filter(a=>quote.providers.some(p=>p.provider===a.provider));if(quote.settingsRevision!==current.revision || (commerce && quote.commercialRevision!==(await commerce.policy(current.id)).revision) || quote.connectionFingerprint!==connectionFingerprint(accounts))throw failure('Shipping settings or accounts changed. Request new rates.',409);return publicQuote({...quote,...(taxJar?.validateCheckout && quote.checkout?{checkout:await taxJar.validateCheckout('customer',customer.id,quote.checkout)}:{})});}
 async function verifyAddress(customer,input,actor){
  object(input,'address');if(Object.keys(input).some(k=>!['mode','line1','line2','city','state','postalCode','country'].includes(k)))throw failure('Send address fields only.');
  if(input.mode && !['address','zip'].includes(input.mode))throw failure('Choose address or zip mode.');
  const result=await carriers.verifyAddress(customer,input);await store.event(customer.id,actor,'address_verified',{provider:result.provider,status:result.status});return {...result,calculationOnly:true};
 }
 async function checkoutTotals(customer,quoteId,input,actor){if(!input || Object.keys(input).some(key=>key!=='rateId') || !/^[a-f0-9-]{36}$/i.test(input.rateId || ''))throw failure('Choose a saved shipping rate.');await readQuote(customer,quoteId);const quote=await store.quote(customer.id,quoteId);if(!quote.taxContext || !taxJar)throw failure('Request shipping rates with tax cart items first.',409);const result=await taxJar.forQuote(customer,quote,quote.taxContext,input.rateId);await readQuote(customer,quoteId);await store.event(customer.id,actor,'checkout_tax_calculated',{quoteId,rateId:input.rateId,status:result.status});return result;}
 async function taxAction(customer,input,actor,kind){const current=await store.customer(customer.id);if(!current.active)throw failure('Shipping service is disabled.',403);if(!taxJar)throw failure('TaxJar is not configured.',503);const result=await taxJar[kind]('customer',current.id,input);await store.event(current.id,actor,'tax_reference_read',{kind});return {...result,calculationOnly:true};}
 return {calculate,readQuote,verifyAddress,checkoutTotals,taxCategories:(customer,input,actor)=>taxAction(customer,input,actor,'listCategories'),taxMappings:(customer,input,actor)=>taxAction(customer,input,actor,'listMappings'),resolveTaxItems:(customer,input,actor)=>taxAction(customer,input,actor,'classify')};
}
module.exports={createShippingService,normalizeQuote,normalizeSettings,eligibility,carrierKey,enabledAccount,enabledService};
