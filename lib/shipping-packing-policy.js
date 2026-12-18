const {failure}=require('./shipping-services-store');
const positive=(value,label,max=10000)=>{if(typeof value!=='number'||!Number.isFinite(value)||value<=0||value>max)throw failure('Enter a positive '+label+' within the supported limit.');return value;};
function keys(value,allowed,label){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!allowed.includes(key)))throw failure('Provide supported '+label+' fields only.');}
function normalizePacking(input={}){
 keys(input,['cartons','pallet','dimensionalDivisor'],'packing');
 const dimensionalDivisor=input.dimensionalDivisor===undefined?139:positive(input.dimensionalDivisor,'comparison dimensional divisor',1000);
 const cartons=input.cartons || [];if(!Array.isArray(cartons)||cartons.length>8)throw failure('Configure up to 8 cartons.');
 const ids=new Set();const normalized=cartons.map((box,index)=>{
  keys(box,['id','name','length','width','height','innerLength','innerWidth','innerHeight','tareWeight','maxWeight'],'carton');
  const id=String(box.id || 'carton-'+(index+1));if(!/^[A-Za-z0-9_-]{1,50}$/.test(id)||ids.has(id))throw failure('Carton IDs must be unique.');ids.add(id);
  const result={id,name:String(box.name || id).slice(0,80),length:positive(box.length,'outside length',108),width:positive(box.width,'outside width',108),height:positive(box.height,'outside height',108),tareWeight:box.tareWeight===undefined?0:box.tareWeight,maxWeight:box.maxWeight===undefined?150:positive(box.maxWeight,'carton weight limit',150)};
  if(typeof result.tareWeight!=='number'||!Number.isFinite(result.tareWeight)||result.tareWeight<0||result.tareWeight>=result.maxWeight)throw failure('Carton tare weight must be nonnegative and below its weight limit.');
  for(const axis of ['Length','Width','Height']){const key='inner'+axis;result[key]=positive(box[key],'inside '+axis.toLowerCase(),result[axis.toLowerCase()]);}
  const dims=[result.length,result.width,result.height].sort((a,b)=>b-a);if(dims[0]+2*(dims[1]+dims[2])>165)throw failure('Cartons must stay within the planner’s 165-inch length-plus-girth ceiling.');return result;
 });
 let pallet;
 if(input.pallet){keys(input.pallet,['length','width','maxHeight','baseHeight','tareWeight','maxWeight'],'pallet');pallet={};for(const key of ['length','width','maxHeight','baseHeight','tareWeight','maxWeight'])pallet[key]=positive(input.pallet[key],'pallet '+key,key==='maxWeight'?10000:1000);if(pallet.baseHeight>=pallet.maxHeight||pallet.tareWeight>=pallet.maxWeight)throw failure('Pallet base/tare must be below its height/weight capacity.');}
 return {dimensionalDivisor,cartons:normalized,...(pallet?{pallet}:{})};
}
module.exports={normalizePacking,keys,positive};
