const CALCULATION=Symbol.for('dataplus.shipping.calculation');
const rounded=value=>Math.round(value*1000)/1000;
function packageSummary(parcel,divisor=139){
 const factor={lb:1,oz:1/16,kg:2.20462262185,g:0.00220462262185}[parcel.weightUnit || 'lb'],scale=(parcel.dimensionUnit || 'in')==='cm'?1/2.54:1;
 const weight=Number(parcel.weight)*factor,length=Number(parcel.length)*scale,width=Number(parcel.width)*scale,height=Number(parcel.height)*scale,dimensional=length*width*height/divisor;
 return {weightLb:rounded(weight),lengthIn:rounded(length),widthIn:rounded(width),heightIn:rounded(height),dimensionalWeightLb:rounded(dimensional),comparisonBillableWeightLb:rounded(Math.max(weight,dimensional))};
}
function attachCalculation(result,calculation){Object.defineProperty(result,CALCULATION,{value:calculation});return result;}
function sanitizeCalculation(value){
 if(!value||value.version!==1)return null;
 // Only generated decisions/measurements and public shipping prices are retained.
 // No input addresses, item names/SKUs, credentials, raw errors or private costs.
 const result={version:1,inputMode:['items','prepared','both','packages'].includes(value.inputMode)?value.inputMode:'packages',lineCount:Math.max(0,Math.min(100,Number(value.lineCount)||0)),unitCount:Math.max(0,Math.min(100,Number(value.unitCount)||0)),dimensionalDivisor:Number(value.dimensionalDivisor)||139,selectionReason:String(value.selectionReason || '').slice(0,240),comparisonComplete:value.comparisonComplete===true,selectedOptionId:String(value.selectedOptionId || '').slice(0,60),options:[]};
 for(const option of (value.options || []).slice(0,8)){
  const row={id:String(option.id || '').slice(0,60),mode:['parcel','freight','mixed'].includes(option.mode)?option.mode:'parcel',status:['ready','unavailable','review','skipped'].includes(option.status)?option.status:'unavailable',reason:String(option.reason || '').slice(0,300),packageCount:Math.max(0,Math.min(100,Number(option.packageCount)||0)),packages:[],providers:[],selectedRates:[]};
  if(Number.isSafeInteger(option.amountMinor)&&option.amountMinor>=0)row.amountMinor=option.amountMinor;
  for(const parcel of (option.packages || []).slice(0,30)){
   const p={};for(const key of ['weightLb','lengthIn','widthIn','heightIn','dimensionalWeightLb','comparisonBillableWeightLb','itemWeightLb','tareWeightLb','unitCount','palletCount'])if(Number.isFinite(parcel[key])&&parcel[key]>=0)p[key]=rounded(parcel[key]);
   if(/^(50|55|60|65|70|77\.5|85|92\.5|100|110|125|150|175|200|250|300|400|500)$/.test(parcel.freightClass || ''))p.freightClass=parcel.freightClass;
   if(/^[A-Za-z0-9_-]{1,50}$/.test(parcel.cartonId || ''))p.cartonId=parcel.cartonId;
   p.lineIndices=Array.isArray(parcel.lineIndices)?parcel.lineIndices.filter(n=>Number.isInteger(n)&&n>=1&&n<=100).slice(0,100):[];
   row.packages.push(p);
  }
  for(const provider of (option.providers || []).slice(0,15))if(['ups','usps','fedex','veeqo','echosync'].includes(provider.provider))row.providers.push({provider:provider.provider,status:String(provider.status || '').replace(/[^a-z_]/g,'').slice(0,30),rateCount:Math.max(0,Math.min(10000,Number(provider.rateCount)||0))});
  for(const rate of (option.selectedRates || []).slice(0,3))if(['ups','usps','fedex','veeqo','echosync'].includes(rate.provider) && Number.isSafeInteger(rate.amountMinor) && rate.amountMinor>=0)row.selectedRates.push({provider:rate.provider,carrier:String(rate.carrier || '').slice(0,160),service:String(rate.service || '').slice(0,200),amountMinor:rate.amountMinor,...Object.fromEntries(['residential','originResidential','originLiftgate','deliveryLiftgate'].filter(key=>typeof rate[key]==='boolean').map(key=>[key,rate[key]]))});
  result.options.push(row);
 }
 if(Buffer.byteLength(JSON.stringify(result))>20000)return null;return result;
}
module.exports={CALCULATION,packageSummary,attachCalculation,sanitizeCalculation};
