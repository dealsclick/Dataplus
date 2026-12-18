const {fail,publicTaxError}=require('./taxjar-client');
function createNativeTaxJarHttp({store,service,parseBody,sendJson,can,owner='organization-default/linq-usa',originFor=req=>process.env.NODE_ENV==='production'?'https://dataplusapp.duckdns.org':'http://'+req.headers.host}) {
 return async function handle(req,res,url,user){
  if(url.pathname!=='/api/taxjar' && !url.pathname.startsWith('/api/taxjar/'))return false;
  try{
   const action=url.pathname.slice('/api/taxjar'.length),permission=req.method==='GET' || ['/calculate','/resolve'].includes(action)?'view':'credentials';
   if(!can(user,'settings.integrations',permission))throw fail('TaxJar integration permission is required.',403);
   if(req.method!=='GET'){
    if(req.headers.origin!==originFor(req) || ['cross-site','none'].includes(req.headers['sec-fetch-site']))throw fail('Manage TaxJar from this site.',403);
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))throw fail('Send Content-Type: application/json.',415);
   }
   if(!action && req.method==='GET'){sendJson(res,200,{...await store.read('native',owner),canManage:Boolean(can(user,'settings.integrations','credentials'))});return true;}
   if(!action && req.method==='PUT'){sendJson(res,200,{...await store.save('native',owner,await parseBody(req),user.id),canManage:true});return true;}
   if(action==='/test' && req.method==='POST'){await parseBody(req);sendJson(res,200,await service.verify('native',owner));return true;}
   if(action==='/categories' && req.method==='GET'){sendJson(res,200,await service.listCategories('native',owner,Object.fromEntries(url.searchParams)));return true;}
   if(action==='/mappings' && req.method==='GET'){sendJson(res,200,{...await store.listMappings('native',owner,Object.fromEntries(url.searchParams)),canManage:Boolean(can(user,'settings.integrations','credentials'))});return true;}
   if(action==='/mappings' && req.method==='PUT'){sendJson(res,200,await service.saveMappings('native',owner,await parseBody(req),user.id));return true;}
   if(action==='/resolve' && req.method==='POST'){sendJson(res,200,await service.classify('native',owner,await parseBody(req)));return true;}
   if(action==='/calculate' && req.method==='POST'){const input=await parseBody(req);if(Object.keys(input).some(key=>!['cart','from','to','shippingAmountMinor','estimateOnly'].includes(key)))throw fail('Send cart, addresses and the selected shipping price only.');sendJson(res,200,await service.calculate('native',owner,input));return true;}
   throw fail('TaxJar route not found.',404);
  }catch(error){const failure=publicTaxError(error);sendJson(res,error.statusCode || 503,{error:failure.message,code:failure.code});return true;}
 };
}
module.exports={createNativeTaxJarHttp};
