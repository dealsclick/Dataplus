const crypto=require('node:crypto');
const upsDefault=require('./ups-rating'),uspsDefault=require('./usps-api'),echoDefault=require('./echo-sync'),fedexDefault=require('./fedex-rates');
const {normalizeRates,ratePayload}=require('./standalone-labels');
const {createLabelAddressAssist}=require('./standalone-label-addresses');
const clean=value=>String(value ?? '').trim();
const fields={ups:['clientId','clientSecret','accountNumber'],usps:['clientId','clientSecret'],veeqo:['apiKey','accessToken'],echosync:['shipperUsername','shipperApiKey'],fedex:['clientId','clientSecret','accountNumber']};
const providerNames={ups:'UPS',usps:'USPS',veeqo:'Veeqo',echosync:'Echo Freight',fedex:'FedEx'};
function ready(provider,credentials={}){return provider==='veeqo'?Boolean(credentials.apiKey || credentials.accessToken):fields[provider].every(k=>Boolean(credentials[k]));}
function serviceKey(provider,rate){
 const recipe=provider==='usps'?[rate.raw?.mailClass,rate.raw?.processingCategory,rate.raw?.destinationEntryFacilityType,rate.raw?.rateIndicator,rate.raw?.priceType]:[];
 return provider+':'+crypto.createHash('sha256').update(JSON.stringify([String(rate.carrier || provider).toLowerCase(),rate.serviceCode || rate.service,...recipe])).digest('hex').slice(0,24);
}
function normalizedPackages(shipment){return shipment.packages.map(p=>({weight:p.weight*({lb:1,oz:1/16,kg:2.20462262185,g:0.00220462262185}[p.weightUnit]),weightUnit:'lb',dimensionUnit:'in',...Object.fromEntries(['length','width','height'].map(k=>[k,p[k]/(p.dimensionUnit==='cm'?2.54:1)]))}));}
async function veeqo(path,credentials,options={},fetchImpl=fetch){
 if(!['/shipping/api/v1/rates','/current_user'].includes(path))throw new Error('Only rate calculation and connection verification are available.');
 const response=await fetchImpl('https://api.veeqo.com'+path,{method:options.body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(18000),headers:{'content-type':'application/json',accept:'application/json',...(credentials.accessToken?{authorization:'Bearer '+credentials.accessToken}:{'x-api-key':credentials.apiKey})},...(options.body?{body:JSON.stringify(options.body)}:{})});
 if(!response.ok)throw new Error('Veeqo rate access failed (HTTP '+response.status+'). Check the account connection.');return response.json();
}
function createShippingCarriers({store,sharedCredentials,env=process.env,ups=upsDefault,usps=uspsDefault,echo=echoDefault,fedex=fedexDefault,fetchImpl=fetch}){
 // Never allow carrier libraries to fall back to a different customer's/global env credentials.
 const apiEnv={UPS_RATING_ENABLED:'true',USPS_API_ENABLED:'true'};
 async function accounts(customer){
  const saved=await store.accounts(customer.id,true),shared=await sharedCredentials();
  return Object.keys(providerNames).map(provider=>{
   const value=saved.find(a=>a.provider===provider),source=value?.source || (customer.sharedProviders.includes(provider)?'shared':'own');
   const allowed=source==='own' || customer.sharedProviders.includes(provider),credentials=source==='own'?value?.credentials || {}:shared[provider] || {};
   return {provider,name:providerNames[provider],source,enabled:value?.enabled ?? customer.sharedProviders.includes(provider),allowed,configured:allowed && ready(provider,credentials),sharedAvailable:customer.sharedProviders.includes(provider) && ready(provider,shared[provider]),revision:value?.revision || 0,environment:credentials.environment || 'production',credentials};
  });
 }
 async function publicAccounts(customer){return (await accounts(customer)).map(({credentials,...account})=>({...account,configuredFields:Object.fromEntries((fields[account.provider] || []).map(field=>[field,account.source==='own' && Boolean(credentials[field])]))}));}
 async function sharedStatus(){const shared=await sharedCredentials();return Object.keys(providerNames).map(provider=>({provider,name:providerNames[provider],configured:ready(provider,shared[provider] || {}),environment:shared[provider]?.environment || 'production'}));}
 async function quote(account,shipment){
  if(!account.allowed || !account.enabled || !account.configured)throw new Error('This carrier account is disabled, unavailable, or not configured.');
  const packages=normalizedPackages(shipment),credentials=account.credentials,base={...shipment,package:packages[0],packages};let result;
  if(account.provider==='ups')result=await ups.shopRates(base,apiEnv,credentials);
  if(account.provider==='fedex')result=await fedex.quote({...shipment,packages},credentials,fetchImpl);
  if(account.provider==='veeqo'){
   // Veeqo's standalone rates endpoint accepts one parcel per request.
   // Rate every carton and offer only complete, matching service totals.
   const responses=await Promise.all(shipment.packages.map(parcel=>veeqo('/shipping/api/v1/rates',credentials,{body:{...ratePayload({...shipment,parcel},shipment.reference),include_unavailable_quotes:true,include_amazon_rates:true}},fetchImpl)));
   const rows=responses.map(normalizeRates),identity=rate=>JSON.stringify([String(rate.carrier).toLowerCase(),rate.service,rate.currency,rate.ownAccount,Object.entries(rate.services || {}).sort(([a],[b])=>a.localeCompare(b))]);
   const maps=rows.map(rates=>{const map=new Map();for(const rate of rates){const key=identity(rate);if(!map.has(key) || rate.amount<map.get(key).amount)map.set(key,rate);}return map;});
   const rates=rows.length===1?rows[0]:[...maps[0].values()].filter(rate=>maps.every(map=>map.has(identity(rate)))).map(rate=>{
    const matches=maps.map(map=>map.get(identity(rate))),estimates=[...new Set(matches.map(r=>r.deliveryEstimate))];
    return {...rate,amount:matches.reduce((total,row)=>total+Math.round(row.amount*100),0)/100,deliveryEstimate:estimates.length===1?estimates[0]:'Delivery estimates vary by parcel.',unavailableReason:matches.find(row=>row.unavailableReason)?.unavailableReason || '',warning:'Veeqo total is the sum of independently rated parcels.'};
   });
   const expiries=responses.map(data=>data.expires_at).filter(value=>value && Number.isFinite(Date.parse(value)));
   result={rates,expiresAt:expiries.length?new Date(Math.min(...expiries.map(Date.parse))).toISOString():undefined,unavailableCount:responses.reduce((total,data)=>total+(Array.isArray(data.unavailable_quotes)?data.unavailable_quotes.length:0),0)};
  }
  if(account.provider==='usps'){
   const rows=await Promise.all(packages.map(parcel=>usps.shopRates({...base,package:parcel,includeAllServices:true,priceType:shipment.uspsOptions?.priceType || 'COMMERCIAL'},apiEnv,credentials)));
   const maps=rows.map(r=>new Map(r.rates.map(rate=>[serviceKey('usps',rate),rate])));
   result={rates:rows[0].rates.filter(rate=>maps.every(m=>m.has(serviceKey('usps',rate)))).map(rate=>({...rate,amount:maps.reduce((total,m)=>total+Number(m.get(serviceKey('usps',rate)).amount),0)}))};
  }
  if(account.provider==='echosync'){
   if(!shipment.freight)throw new Error('Freight quotes require freight class and pallet quantity.');
   if(packages.length!==1)throw new Error('Quote freight as one handling group using its total weight and pallet details.');
   const f=shipment.freight,extras=(origin)=>[(origin?f.originResidential:f.residential)?(origin?'RESIDENTIALPICKUP':'RESIDENTIALDELIVERY'):'',(origin?f.originLiftgate:f.deliveryLiftgate)?'LIFTGATEREQUIRED':''].filter(Boolean);
   const data=await echo.quoteLtl({OriginPostalCode:shipment.from.postalCode,OriginCountryCode:'US',OriginType:f.originResidential?'RESIDENTIAL':'BUSINESS',...(extras(true).length?{OriginAccessorials:extras(true).join(',')}:{}),DestinationPostalCode:shipment.to.postalCode,DestinationCountryCode:'US',DestinationType:f.residential?'RESIDENTIAL':'BUSINESS',...(extras(false).length?{DestinationAccessorials:extras(false).join(',')}:{}),PickUpDate:shipment.shipDate.slice(5,7)+'/'+shipment.shipDate.slice(8,10)+'/'+shipment.shipDate.slice(0,4),PalletQuantity:f.pallets,UnitOfWeight:'LB',Items:[{NmfcClass:f.class,Weight:Math.ceil(packages[0].weight)}]},credentials);
   result={rates:(data.Rates || []).map((r,i)=>({id:'echo-'+i,carrier:r.CarrierName || 'Echo carrier',service:'LTL freight'+(r.CarrierGuarantee?' · '+r.CarrierGuarantee:''),serviceCode:r.CarrierSCAC+':'+(r.CarrierGuarantee || ''),amount:Number(r.TotalCharge),currency:'USD',deliveryEstimate:r.CarrierTransitDays?r.CarrierTransitDays+' business days':''}))};
  }
  return result || {rates:[]};
 }
 async function verifyAddress(customer,input){
  const available=await accounts(customer),byId=provider=>available.find(a=>a.provider===provider && a.enabled && a.allowed && a.configured)?.credentials || {};
  const assist=createLabelAddressAssist({ups,usps,env:apiEnv,upsRuntime:()=>byId('ups'),uspsRuntime:()=>byId('usps')});
  if(input.mode==='zip')return assist.lookup({postalCode:input.postalCode,country:input.country || 'US'});
  return assist.suggest(input);
 }
 return {accounts,publicAccounts,sharedStatus,quote,verifyAddress};
}
module.exports={createShippingCarriers,providerNames,serviceKey,ready,normalizedPackages,veeqo};
