const {CALCULATION}=require('./shipping-calculation-audit');
const operationForTool={shipping_calculate_rates:'rates',shipping_compare_options:'rates',shipping_verify_address:'addresses',shipping_get_quote:'quotes',shipping_get_services:'services',shipping_get_documentation:'documentation'};
function route(path){
 if(path==='/mcp')return {endpoint:'/mcp',operation:'other'};
 const prefix=path.startsWith('/portal/')?'/portal':'/v1';
 if(path===prefix+'/rates/plan')return {endpoint:prefix+'/rates/plan',operation:'rates'};
 if(path===prefix+'/rates')return {endpoint:prefix+'/rates',operation:'rates'};
 if(path===prefix+'/addresses/verify')return {endpoint:prefix+'/addresses/verify',operation:'addresses'};
 if(path.startsWith(prefix+'/quotes/'))return {endpoint:prefix+'/quotes/:quoteId',operation:'quotes'};
 if(path===prefix+'/labels')return {endpoint:prefix+'/labels',operation:'labels'};
 if(path.startsWith(prefix+'/labels/'))return {endpoint:prefix+'/labels/:purchaseId'+(path.endsWith('/file')?'/file':''),operation:'labels'};
 return {endpoint:prefix+'/unknown',operation:'other'};
}
function resultSummary(data){
 const result={...(data?.[CALCULATION]?{calculation:data[CALCULATION]}:{})};if(data?.shippingPrice !== undefined){result.rateCount=data.shippingPrice?1:0;result.outcome=data.shippingPrice?'success':'no_rates';}
 else if(Array.isArray(data?.rates)){result.rateCount=data.rates.length;result.providers=Array.isArray(data.providers)?data.providers:[];result.outcome=!data.rates.length?'no_rates':result.providers.some(value=>['unavailable','not_configured','address_required'].includes(value.status))?'partial':'success';}
 else if(data?.status==='unavailable' || data?.status==='no_match')result.outcome='no_rates';
 else result.outcome='success';return result;
}
function createShippingRequestLog({req,res,store,requestId,started}){
 let context=null,summary={};
 const api={
  context(value){context={...route(value.path),customerId:value.customerId,actorId:value.actorId,source:value.source};},
  suppress(){context=null;},
  response(status,data){summary={...resultSummary(data),errorStatus:status>=400?status:null};if(status>=400)summary.outcome='error';},
  tool(name){if(context)context.operation=operationForTool[name] || 'other';summary={outcome:'error',errorStatus:400};}
 };
 res.once('finish',()=>{
  if(!context || typeof store.recordRequest!=='function')return;
  const status=res.statusCode,entry={...context,...summary,requestId,method:req.method,statusCode:status,outcome:status>=400?'error':summary.outcome || 'success',errorStatus:status>=400?status:summary.errorStatus,durationMs:Date.now()-started,startedAt:started};
  void store.recordRequest(entry).catch(()=>{console.warn('Shipping request summary could not be saved',{requestId});});
 });
 return api;
}
module.exports={createShippingRequestLog,resultSummary,route,operationForTool};
