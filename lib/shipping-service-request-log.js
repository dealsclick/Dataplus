const operationForTool={shipping_calculate_rates:'rates',shipping_calculate_checkout_totals:'tax',shipping_get_tax_categories:'tax',shipping_get_tax_mappings:'tax',shipping_resolve_tax_items:'tax',shipping_verify_address:'addresses',shipping_get_quote:'quotes',shipping_get_services:'services',shipping_get_documentation:'documentation'};
function taxClassification(value){
 if(!value || !Number.isSafeInteger(value.revision) || value.revision<0 || typeof value.resolved!=='boolean' || !Array.isArray(value.decisions) || value.decisions.length>100)return null;
 const decisions=value.decisions.filter(row=>row && ['sku_override','request','unspsc_mapping','taxjar_default','unmapped'].includes(row.source)).map(row=>{
  const result={source:row.source,treatment:['standard','category'].includes(row.treatment)?row.treatment:null,productTaxCode:typeof row.productTaxCode==='string' && /^\d{3,12}$/.test(row.productTaxCode)?row.productTaxCode:null};
  for(const key of ['lineId','sku','unspsc','mappingKey'])if(typeof row[key]==='string' && row[key].length<=80 && !/[\x00-\x1f\x7f]/.test(row[key]))result[key]=row[key];
  return result;
 });
 return {revision:value.revision,resolved:value.resolved,unmappedCount:decisions.filter(row=>row.source==='unmapped').length,...(value.stale?{stale:true}:{}),decisions};
}
function route(path){
 if(path==='/mcp')return {endpoint:'/mcp',operation:'other'};
 const prefix=path.startsWith('/portal/')?'/portal':'/v1';
 if(path===prefix+'/rates')return {endpoint:prefix+'/rates',operation:'rates'};
 if(/^\/(v1\/tax|portal\/taxjar)\/(categories|mappings|resolve|calculate)$/.test(path))return {endpoint:path,operation:'tax'};
 if(path===prefix+'/addresses/verify')return {endpoint:prefix+'/addresses/verify',operation:'addresses'};
 if(path.startsWith(prefix+'/quotes/'))return {endpoint:prefix+'/quotes/:quoteId',operation:'quotes'};
 if(path===prefix+'/labels')return {endpoint:prefix+'/labels',operation:'labels'};
 if(path.startsWith(prefix+'/labels/'))return {endpoint:prefix+'/labels/:purchaseId'+(path.endsWith('/file')?'/file':''),operation:'labels'};
 return {endpoint:prefix+'/unknown',operation:'other'};
}
function resultSummary(data){
 const result={},classification=taxClassification(data?.checkout?.classification || data?.classification || data);if(classification)result.taxClassification=classification;
 if(Array.isArray(data?.rates)){result.rateCount=data.rates.length;result.providers=Array.isArray(data.providers)?data.providers:[];result.outcome=!data.rates.length?'no_rates':result.providers.some(value=>['unavailable','not_configured','address_required'].includes(value.status))?'partial':'success';}
 else if(data?.status==='unavailable' || data?.status==='no_match')result.outcome='no_rates';
 else result.outcome='success';if(classification && (!classification.resolved || classification.stale))result.outcome=result.outcome==='no_rates'?'no_rates':'partial';return result;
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
module.exports={createShippingRequestLog,resultSummary,route,operationForTool,taxClassification};
