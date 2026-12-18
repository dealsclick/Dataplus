const crypto=require('node:crypto');
const {failure}=require('./shipping-services-store');
const {normalizePacking,keys,positive}=require('./shipping-packing-policy');
const {packItemsInCarton}=require('./shipment-consolidation');
const {packageSummary,attachCalculation}=require('./shipping-calculation-audit');
const classes=new Set(require('../docs/shipping-services/freight-reference.json').classes.map(row=>row.value));
const MAX_UNITS=100,MAX_PACKAGES=10,MAX_OPTIONS=8;
const lb={lb:1,oz:1/16,kg:2.20462262185,g:0.00220462262185};
function parcel(unit){return {weight:unit.weight,length:unit.length,width:unit.width,height:unit.height,weightUnit:'lb',dimensionUnit:'in'};}
function measurements(value){
 const factor=lb[value.weightUnit || 'lb'],scale=(value.dimensionUnit || 'in')==='in'?1:value.dimensionUnit==='cm'?1/2.54:0;if(!factor||!scale)throw failure('Use supported package units.');
 return {weight:positive(value.weight,'actual packed weight')*factor,...Object.fromEntries(['length','width','height'].map(key=>[key,positive(value[key],key)*scale]))};
}
function parcelFits(unit){const dims=[unit.length,unit.width,unit.height].sort((a,b)=>b-a);return unit.weight<=150 && dims[0]<=108 && dims[0]+2*(dims[1]+dims[2])<=165;}
function unitsFrom(items){
 if(!Array.isArray(items)||!items.length||items.length>100)throw failure('Provide 1 to 100 item lines.');const units=[];
 for(const [index,item] of items.entries()){
  keys(item,['sku','quantity','weight','length','width','height','weightUnit','dimensionUnit','canCombine','shipsSeparately','packingGroup','rotationAllowed','stackable','restricted','canPalletize','freightClass'],'item');
  if(!Number.isInteger(item.quantity)||item.quantity<1||units.length+item.quantity>MAX_UNITS)throw failure('Provide positive integer quantities, up to 100 packed units per comparison.');
  for(const key of ['canCombine','shipsSeparately','rotationAllowed','stackable','restricted','canPalletize'])if(item[key]!==undefined && typeof item[key]!=='boolean')throw failure('Use true/false packing restrictions.');
  if(item.restricted)throw failure('Restricted items need a reviewed custom shipping quote.',422);
  if(item.freightClass!==undefined && !classes.has(item.freightClass))throw failure('Provide a confirmed freight class as a string.');
  if(item.sku!==undefined && (typeof item.sku!=='string'||item.sku.length>160))throw failure('Use a valid SKU reference.');
  const group=item.packingGroup ?? 'general';if(typeof group!=='string'||!/^[A-Za-z0-9 _.-]{1,60}$/.test(group))throw failure('Use a valid packing compatibility group.');
  const dims=measurements(item);
  for(let n=0;n<item.quantity;n++)units.push({id:'line-'+index+'-unit-'+n,line:index,...dims,canCombine:item.canCombine===true && item.shipsSeparately!==true,shipAlone:item.shipsSeparately===true,rotationAllowed:item.rotationAllowed===true,stackable:item.stackable===true,canPalletize:item.canPalletize===true,freightClass:item.freightClass,group});
 }
 return units;
}
function packGroup(units,containers,limit=MAX_PACKAGES){
 const remaining=[...units].sort((a,b)=>b.length*b.width*b.height-a.length*a.width*a.height || a.id.localeCompare(b.id)),packed=[];
 while(remaining.length){
  if(packed.length>=limit)return null;let best;
  for(const box of containers){
   const selected=[];let fitted;
   for(const unit of remaining){const candidate=packItemsInCarton([...selected,unit],box);if(candidate){selected.push(unit);fitted=candidate;}}
   if(!selected.length)continue;
   const candidate={box,selected,fitted};if(!best || selected.length>best.selected.length || selected.length===best.selected.length && box.length*box.width*box.height<best.box.length*best.box.width*best.box.height)best=candidate;
  }
  if(!best)return null;
  const weight=best.fitted.itemWeight+best.box.tareWeight,height=best.box.baseHeight===undefined?best.box.height:Math.max(...best.fitted.placements.map(p=>p.z+p.height))+best.box.baseHeight;
  packed.push({weight,cartonId:best.box.id || 'pallet',lineIndices:[...new Set(best.selected.map(unit=>unit.line+1))],length:best.box.length,width:best.box.width,height,tareWeight:best.box.tareWeight,itemWeight:best.fitted.itemWeight,units:best.selected.length,freightClass:best.selected[0].freightClass});
  const ids=new Set(best.selected.map(unit=>unit.id));for(let n=remaining.length-1;n>=0;n--)if(ids.has(remaining[n].id))remaining.splice(n,1);
 }
 return packed;
}
function containers(policy){return policy.cartons.map(box=>({...box,tareWeight:box.tareWeight,flexibleOnly:false}));}
function groupBy(units,key){const groups=new Map();for(const unit of units){const id=key(unit);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(unit);}return [...groups.values()];}
function combined(units,boxes){
 const isolated=units.filter(unit=>!unit.canCombine).map(unit=>({...unit,units:1,tareWeight:0,itemWeight:unit.weight}));
 for(const group of groupBy(units.filter(unit=>unit.canCombine),unit=>unit.group)){
  const result=packGroup(group,boxes);if(!result)return null;isolated.push(...result);
 }
 return isolated.length<=MAX_PACKAGES && isolated.every(parcelFits)?isolated:null;
}
function freightLegs(units,policy){
 if(!policy.pallet || units.some(unit=>!unit.canPalletize || !unit.freightClass))return null;
 const spec=policy.pallet,groups=groupBy(units,unit=>unit.freightClass+':'+unit.group+(unit.shipAlone?':'+unit.id:''));if(groups.length>3)return null;
 const box={length:spec.length,width:spec.width,height:spec.maxHeight,innerLength:spec.length,innerWidth:spec.width,innerHeight:spec.maxHeight-spec.baseHeight,baseHeight:spec.baseHeight,tareWeight:spec.tareWeight,maxWeight:spec.maxWeight};
 const legs=[];
 for(const group of groups){const packed=packGroup(group,[box],10);if(!packed || packed.reduce((sum,p)=>sum+p.weight,0)>10000)return null;legs.push({mode:'freight',packages:[{weight:packed.reduce((total,p)=>total+p.weight,0),length:spec.length,width:spec.width,height:Math.max(...packed.map(p=>p.height)),weightUnit:'lb',dimensionUnit:'in'}],freight:{class:group[0].freightClass,pallets:packed.length},handlingUnits:packed});}
 return legs;
}
function automaticOptions(units,policy){
 const options=[],push=(id,mode,legs,reason)=>options.push({id,mode,legs,reason});
 const separate=units.map(unit=>({...unit,units:1,itemWeight:unit.weight,tareWeight:0}));
 push('separate','parcel',separate.length<=MAX_PACKAGES && separate.every(parcelFits)?[{mode:'parcel',packages:separate.map(parcel),handlingUnits:separate}]:null,separate.length>MAX_PACKAGES?'Separate units exceed the 10-parcel comparison limit.':!separate.every(parcelFits)?'At least one packed unit exceeds the parcel weight or size ceiling.':'One existing packed unit per parcel; no consolidation.');
 const boxes=containers(policy);
 if(boxes.length){
  const choices=[boxes,...(boxes.length>1?[[...boxes].sort((a,b)=>a.length*a.width*a.height-b.length*b.width*b.height)[0]]:[])];
  for(const [index,choice] of choices.entries()){const packed=combined(units,choice);push('combined-'+(index+1),'parcel',packed?[{mode:'parcel',packages:packed.map(parcel),handlingUnits:packed}]:null,'Fits compatible units using configured inside dimensions, rotations, stacking and carton weight limits.');}
 }else push('combined','parcel',null,'No company cartons configured; no outer carton is invented.');
 const freight=freightLegs(units,policy);push('freight','freight',freight,!policy.pallet?'No company pallet capacity is configured.':units.some(unit=>!unit.canPalletize)?'At least one item is not approved for palletizing.':units.some(unit=>!unit.freightClass)?'At least one item has no verified freight class.':!freight?'The complete cart does not fit the configured pallet/group limits.':'Palletize approved units, keeping confirmed classes and compatibility groups separate.');
 const oversized=units.filter(unit=>!parcelFits(unit)),small=units.filter(parcelFits);
 if(oversized.length && small.length){const pallets=freightLegs(oversized,policy),packed=boxes.length?combined(small,boxes):small.length<=MAX_PACKAGES?small.map(unit=>({...unit,units:1,itemWeight:unit.weight,tareWeight:0})):null;push('mixed','mixed',pallets && packed?[{mode:'parcel',packages:packed.map(parcel),handlingUnits:packed},...pallets]:null,'Parcel-eligible units stay parcel; oversized units use separately classified freight groups.');}
 return options;
}
function createShippingPlanner({store,service,carriers,commerce}){
 return async function plan(customer,input,actor){
  const {normalizeQuote,normalizeSettings,enabledAccount,connectionFingerprint}=require('./shipping-services');
  keys(input,['from','to','destinationMode','shipDate','reference','residential','providers','items','options','packing','freightAccessorials'],'shipping comparison');
  if(!input.items && !input.options)throw failure('Provide item data, prepared options, or both.');
  const current=await store.customer(customer.id);if(!current.active)throw failure('Shipping service is disabled.',403);await store.limit('shipping-plans:'+current.id,10);const settings=normalizeSettings(current.settings),policy=normalizePacking(input.packing || settings.packing || {}),units=input.items?unitsFrom(input.items):[];
  const base={...Object.fromEntries(['from','to','destinationMode','shipDate','reference','residential'].filter(key=>input[key]!==undefined).map(key=>[key,input[key]]))};
  normalizeQuote({...base,packages:[{weight:1,length:1,width:1,height:1}]},settings);
  const accounts=(await carriers.accounts(current)).filter(account=>enabledAccount(settings,account)),commercial=commerce?await commerce.policy(current.id):null;
  const available=accounts.map(account=>account.provider);if(input.providers!==undefined && (!Array.isArray(input.providers)||!input.providers.length||input.providers.some(id=>!available.includes(id))))throw failure('Choose enabled connected carrier accounts.',403);
  const allowed=input.providers || available,accessorials=input.freightAccessorials || {};keys(accessorials,['residential','originResidential','originLiftgate','deliveryLiftgate'],'freight accessorial');for(const value of Object.values(accessorials))if(typeof value!=='boolean')throw failure('Use true/false accessorial choices.');
  const candidates=units.length?automaticOptions(units,policy):[];
  if(input.options){if(!Array.isArray(input.options)||!input.options.length||input.options.length>3)throw failure('Provide 1 to 3 prepared options.');for(const [index,option] of input.options.entries()){
   keys(option,['shipments'],'prepared option');if(!Array.isArray(option.shipments)||!option.shipments.length||option.shipments.length>3)throw failure('A prepared option needs 1 to 3 complete shipment groups.');
   const legs=option.shipments.map(leg=>{keys(leg,['packages','freight'],'prepared shipment');if(leg.freight!==undefined){keys(leg.freight,['class','pallets','residential','originResidential','originLiftgate','deliveryLiftgate'],'prepared freight');if(!classes.has(leg.freight.class)||!Number.isInteger(leg.freight.pallets))throw failure('Prepared freight needs a verified class string and integer pallet count.');for(const key of ['residential','originResidential','originLiftgate','deliveryLiftgate'])if(leg.freight[key]!==undefined && typeof leg.freight[key]!=='boolean')throw failure('Use true/false prepared freight accessorial choices.');}const normalized=normalizeQuote({...base,...leg},settings);if(!normalized.freight && normalized.packages.some(p=>!parcelFits(measurements(p))))throw failure('A prepared parcel exceeds the planner’s parcel ceiling; submit it as reviewed freight.');return {mode:normalized.freight?'freight':'parcel',packages:normalized.packages,...(normalized.freight?{freight:{...normalized.freight,residential:leg.freight.residential ?? base.residential ?? true}}:{}),handlingUnits:normalized.packages.map(p=>({...measurements(p),units:0}))};});
   candidates.push({id:'prepared-'+(index+1),mode:legs.every(l=>l.mode==='parcel')?'parcel':legs.every(l=>l.mode==='freight')?'freight':'mixed',legs,reason:'Uses caller-prepared complete packages without repacking.'});
  }}
  if(candidates.length>MAX_OPTIONS)throw failure('Too many candidate shipping options.');
  // Deduplicate identical packing while retaining audit reasons; never drop units.
  const seen=new Set();for(const candidate of candidates){if(!candidate.legs)continue;const signature=JSON.stringify(candidate.legs.map(({packages,freight})=>({packages,freight})));if(seen.has(signature)){candidate.legs=null;candidate.reason='Equivalent packing was already evaluated.';}else seen.add(signature);}
  const deadline=Date.now()+20000,results=new Array(candidates.length);let next=0;
  async function worker(){while(next<candidates.length){const index=next++,candidate=candidates[index];if(!candidate.legs){results[index]={...candidate,status:'skipped',reason:candidate.reason || 'The complete cart does not fit this packing strategy.'};continue;}
   if(Date.now()>=deadline){results[index]={...candidate,status:'skipped',reason:'Comparison time budget reached; this option was not rated.'};continue;}
   const quotes=await Promise.all(candidate.legs.map(async leg=>{
    const providers=leg.mode==='freight'?allowed.filter(id=>id==='echosync'):allowed.filter(id=>id!=='echosync');if(!providers.length)return null;
    const freight=leg.freight?{...leg.freight,residential:leg.freight.residential ?? base.residential ?? true,...accessorials}:undefined;
    return service.calculate(current,{...base,packages:leg.packages,providers,...(freight?{freight,residential:freight.residential ?? base.residential}:{} )},actor,{transient:true,timeoutMs:Math.max(1,Math.min(10000,deadline-Date.now()))});
   }));
   const picks=quotes.map(quote=>quote?.rates.filter(rate=>quote.estimateOnly?rate.eligibleForEstimate:rate.eligibleForCheckout).sort((a,b)=>a.amountMinor-b.amountMinor)[0]);
   const ready=picks.every(Boolean);results[index]={...candidate,quotes,picks,status:ready?'ready':'unavailable',...(ready?{amountMinor:picks.reduce((sum,rate)=>sum+rate.amountMinor,0)}:{reason:'At least one shipment group has no eligible enabled rate; no partial total is offered.'})};
  }}
  await Promise.all([worker(),worker()]);
  const latest=await store.customer(current.id);if(!latest.active||latest.revision!==current.revision)throw failure('Shipping preferences changed. Recalculate shipping.',409);
  const latestAccounts=(await carriers.accounts(latest)).filter(account=>enabledAccount(settings,account));if(connectionFingerprint(accounts)!==connectionFingerprint(latestAccounts) || commerce && commercial.revision!==(await commerce.policy(current.id)).revision)throw failure('Shipping accounts or prices changed. Recalculate shipping.',409);
  const winner=results.filter(row=>row.status==='ready').sort((a,b)=>a.amountMinor-b.amountMinor || a.id.localeCompare(b.id))[0],estimateOnly=(base.destinationMode || 'address')==='zip';
  const successful=results.flatMap(row=>row.quotes || []).filter(Boolean),expiresAt=new Date(Math.min(Date.now()+settings.quoteTtlMinutes*60000,...successful.map(quote=>Date.parse(quote.expiresAt)))).toISOString();
  const quoteId=crypto.randomUUID(),rateId=winner?crypto.randomUUID():null,fingerprint=crypto.createHash('sha256').update(JSON.stringify([current.id,current.revision,input,policy])).digest('hex');
  const providers=accounts.map(account=>({provider:account.provider,name:account.name,source:account.source,environment:account.environment,status:successful.some(quote=>quote.providers.some(p=>p.provider===account.provider&&p.rateCount))?'ready':'no_rates',message:'Compared enabled services across packing options.',rateCount:successful.reduce((sum,quote)=>sum+(quote.providers.find(p=>p.provider===account.provider)?.rateCount || 0),0)}));
  const rate=winner?{...winner.picks[0],id:rateId,amountMinor:winner.amountMinor,provider:winner.picks.length===1?winner.picks[0].provider:'mixed',carrier:winner.picks.length===1?winner.picks[0].carrier:'Multiple carriers',service:'Shipping',purchasable:false,purchaseMessage:'Planned shipping comparisons are calculation-only.',eligibleForCheckout:!estimateOnly,eligibleForEstimate:true,requirements:[],warnings:['Best returned eligible price among the evaluated packing options; physical packing must follow the approved rules.'],currency:'USD'}:null;
  if(rate){delete rate.purchaseAmountMinor;delete rate.carrierAmountMinor;delete rate.serviceFeeMinor;}
  const stored={apiVersion:'v1',calculationOnly:true,planning:true,destinationMode:base.destinationMode || 'address',estimateOnly,fullAddressRequired:estimateOnly,quoteId,createdAt:new Date().toISOString(),expiresAt,fingerprint,connectionFingerprint:connectionFingerprint(accounts),settingsRevision:current.revision,commercialRevision:commercial?.revision || 0,privateRates:{},currency:'USD',status:winner?'ready':'unavailable',shipment:winner?.quotes.find(Boolean)?.shipment || {},rates:rate?[rate]:[],providers,filteredServiceCount:successful.reduce((sum,quote)=>sum+quote.filteredServiceCount,0)};
  if(Date.parse(expiresAt)<=Date.now()+1000)throw failure('Comparison expired. Recalculate shipping.',409);
  await store.saveQuote(current.id,stored);await store.event(current.id,actor,'shipping_plan_calculated',{quoteId,options:results.length,ready:Boolean(winner)});
  const audit={version:1,inputMode:units.length?(input.options?'both':'items'):'prepared',lineCount:input.items?.length || 0,unitCount:units.length,dimensionalDivisor:policy.dimensionalDivisor,selectedOptionId:winner?.id || '',selectionReason:winner?'Lowest complete eligible carrier total among evaluated options; actual carrier quotes decide, not dimensional-weight estimates.':'No complete eligible shipping option; never treat this as free shipping.',comparisonComplete:results.every(row=>!row.quotes || row.quotes.filter(Boolean).every(quote=>quote.providers.every(p=>!['unavailable','address_required','not_configured'].includes(p.status)))) && !results.some(row=>row.reason?.includes('time budget')),options:results.map(row=>({id:row.id,mode:row.mode,status:row.status,reason:row.reason,amountMinor:row.amountMinor,packageCount:row.legs?.reduce((sum,leg)=>sum+leg.handlingUnits.length,0) || 0,packages:(row.legs || []).flatMap(leg=>leg.handlingUnits.map(p=>({...packageSummary(parcel(p),policy.dimensionalDivisor),unitCount:p.units || 0,cartonId:p.cartonId,lineIndices:p.lineIndices || (Number.isInteger(p.line)?[p.line+1]:[]),itemWeightLb:p.itemWeight || p.weight,tareWeightLb:p.tareWeight || 0,...(leg.freight?{freightClass:leg.freight.class,palletCount:leg.freight.pallets}:{})}))),selectedRates:(row.picks || []).map((rate,index)=>rate?{provider:rate.provider,carrier:rate.carrier,service:rate.service,amountMinor:rate.amountMinor,residential:row.quotes[index]?.shipment.residential===true,...Object.fromEntries(['originResidential','originLiftgate','deliveryLiftgate'].map(key=>[key,row.quotes[index]?.shipment.freight?.[key]===true]))}:null).filter(Boolean),providers:(row.quotes || []).filter(Boolean).flatMap(quote=>quote.providers)}))};
  return attachCalculation({calculationOnly:true,quoteId,rateId,fingerprint,expiresAt,settingsRevision:current.revision,status:stored.status,estimateOnly,fullAddressRequired:estimateOnly,shippingPrice:winner?{amountMinor:winner.amountMinor,currency:'USD'}:null},audit);
 };
}
module.exports={createShippingPlanner,unitsFrom,automaticOptions,packGroup,parcelFits};
