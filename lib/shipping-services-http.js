const crypto=require('node:crypto');
const {failure,hash}=require('./shipping-services-store');
const {normalizeSettings}=require('./shipping-services');
const {priceRate,publicPolicy}=require('./shipping-service-pricing');
const {publicPurchase}=require('./shipping-service-labels');
const {createShippingRequestLog}=require('./shipping-service-request-log');
const PREFIX='/api/shipping-services';
const COOKIE='dataplus_shipping_session';
const UUID=/^[a-f0-9-]{36}$/i;
function cookie(req){const match=String(req.headers.cookie || '').split(';').map(p=>p.trim()).find(p=>p.startsWith(COOKIE+'='));return match?match.slice(COOKIE.length+1):'';}
function setCookie(res,value,secure){res.setHeader('Set-Cookie',COOKIE+'='+value+'; Path='+PREFIX+'/portal; HttpOnly; SameSite=Strict; Max-Age='+(value?28800:0)+(secure?'; Secure':''));}
function body(req,maximum=200000){return new Promise((resolve,reject)=>{
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')){req.resume();reject(failure('Send Content-Type: application/json.',415));return;}
 let chunks=[],length=0,done=false;
 req.on('data',chunk=>{if(done)return;length+=Buffer.byteLength(chunk);if(length>maximum){done=true;chunks=[];reject(failure('Request body exceeds the allowed size.',413));return;}chunks.push(Buffer.from(chunk));});
 req.on('end',()=>{if(done)return;done=true;try{const parsed=JSON.parse(Buffer.concat(chunks).toString() || '{}');if(!parsed || typeof parsed!=='object' || Array.isArray(parsed))throw new Error();resolve(parsed);}catch{reject(failure('Send a JSON object.',400));}});
 req.on('error',()=>{if(!done){done=true;reject(failure('Request body could not be read.',400));}});
 req.on('aborted',()=>{if(!done){done=true;reject(failure('Request was interrupted.',400));}});
});}
function sameOrigin(req,origin){if(req.headers.origin!==origin || ['cross-site','none'].includes(req.headers['sec-fetch-site']))throw failure('Use the Shipping Services portal on this site.',403);}
function csrf(req,session){const sent=Buffer.from(String(req.headers['x-shipping-csrf'] || '')),expected=Buffer.from(session.csrfToken);if(sent.length!==expected.length || !crypto.timingSafeEqual(sent,expected))throw failure('Reload the portal and try again.',403);}
function createShippingServicesHttp({store,service,carriers,getStaffUser,documents,commerce,labels,taxJarStore,taxJar,env=process.env,publicOrigin}){
 const originFor=req=>publicOrigin || (env.NODE_ENV==='production'?'https://dataplusapp.duckdns.org':'http://'+req.headers.host);
 let mcp;
 let nextCleanup=0;
 function maintain(){if(Date.now()<nextCleanup)return;nextCleanup=Date.now()+3600000;void store.cleanup().catch(()=>{nextCleanup=Date.now()+60000;});}
 return async function handle(req,res,url){
  if(url.pathname!==PREFIX && !url.pathname.startsWith(PREFIX+'/'))return false;
  const requestId=crypto.randomUUID(),started=Date.now();
  const requestLog=createShippingRequestLog({req,res,store,requestId,started});res.setHeader('X-Request-Id',requestId);
  async function sendReport(customerId,kind,csv){
   if(kind==='requests'){if(csv)throw failure('Request export is not available.',404);send(200,await store.requests(customerId,url.searchParams));return;}
   if(!commerce)throw failure('Shipping expense reporting requires billing storage.',503);await commerce.init();
   if(csv){const file=await store.expenseExport(customerId,url.searchParams);res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="'+file.file+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(file.content);return;}
   send(200,await store.expenses(customerId,url.searchParams));
  }
  function send(status,data){requestLog.response(status,data);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Request-Id':requestId,...(status===429?{'Retry-After':'60'}:{})});res.end(JSON.stringify(data));}
  try{
   const path=url.pathname.slice(PREFIX.length),method=req.method || 'GET';
   if(path==='/mcp'){
    mcp ||= require('./shipping-services-mcp').createShippingMcpHttp({store,service,carriers,documents,readBody:body,originFor,env});
    await mcp(req,res,url,requestLog);maintain();return true;
   }
   if(path==='/docs/freight-reference.json' && method==='GET'){send(200,require('../docs/shipping-services/freight-reference.json'));return true;}
   if(path==='/docs/freight' && method==='GET'){res.writeHead(200,{'Content-Type':'text/markdown; charset=utf-8','Content-Disposition':'attachment; filename="dataplus-shipping-freight.md"','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'});res.end(require('node:fs').readFileSync(require('node:path').join(__dirname,'../docs/shipping-services/freight.md'),'utf8'));return true;}
   if(path==='/docs/mcp' && method==='GET'){res.writeHead(200,{'Content-Type':'text/markdown; charset=utf-8','Content-Disposition':'attachment; filename="dataplus-shipping-mcp.md"','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'});res.end(require('node:fs').readFileSync(require('node:path').join(__dirname,'../docs/shipping-services/mcp.md'),'utf8'));return true;}
   if(['/docs/postman.json','/docs/postman-environment.json'].includes(path) && method==='GET'){
    const tools=require('./shipping-service-postman'),environment=path.endsWith('postman-environment.json');
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="dataplus-shipping.postman_'+(environment?'environment':'collection')+'.json"','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'});
    res.end(JSON.stringify(environment?tools.postmanEnvironment(originFor(req)):tools.postmanCollection(originFor(req)),null,2));return true;
   }
   if(path==='/docs/labels-openapi.json' && method==='GET'){send(200,require('./shipping-service-label-docs').labelOpenapi(originFor(req)));return true;}
   if(path==='/docs/openapi.json' && method==='GET'){send(200,documents.openapi(originFor(req)));return true;}
   const example=path.match(/^\/docs\/examples\/(python|django|nuxt|labels|claude|taxjar-django|taxjar-nuxt)$/);
   if(example && method==='GET'){const artifact=documents.examples[example[1]];res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="'+artifact.file+'"','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'});res.end(artifact.content);return true;}
   if(path==='/docs/taxjar' && method==='GET'){send(200,{version:'1.0.0',calculationOnly:true,documentation:documents.taxJarGuide});return true;}
   if(path==='/docs/label-voids' && method==='GET'){send(200,{version:'1.0.0',documentation:documents.voidGuide});return true;}
   if(path==='/docs/integration' && method==='GET'){send(200,await documents.current());return true;}
   if(path.startsWith('/admin')){
    const staff=await getStaffUser(req);if(!staff)throw failure('Sign in to DataPlus to manage Shipping Services.',401);if(!staff.isMasterAdmin)throw failure('DataPlus master administrator access is required.',403);
    if(!['GET','POST','PUT','PATCH'].includes(method))throw failure('Method not allowed.',405);
    if(method!=='GET')sameOrigin(req,originFor(req));
    const parts=path.split('/').filter(Boolean);
    if(path==='/admin/customers' && method==='GET'){send(200,{customers:await store.listCustomers(),sharedAccounts:await carriers.sharedStatus()});return true;}
    if(path==='/admin/customers' && method==='POST'){send(201,{customer:await store.createCustomer(await body(req),staff.id)});return true;}
    if(parts[1]==='customers' && UUID.test(parts[2] || '')){
     const customerId=parts[2];
     if(parts.length===3 && method==='GET'){send(200,{customer:await store.customer(customerId),users:await store.users(customerId),accounts:await carriers.publicAccounts(await store.customer(customerId)),services:await store.catalog(customerId)});return true;}
     if(parts[3]==='settings' && parts.length===4 && method==='PUT'){const input=await body(req);if(input.settings?.handlingMinor)throw failure('Use the staff pricing plan to set fees.');send(200,{customer:await store.saveSettings(customerId,normalizeSettings(input.settings),Number(input.revision),staff.id)});return true;}
     if(parts[3]==='reports' && parts.length===5 && method==='GET' && /^(requests|expenses)(\.csv)?$/.test(parts[4])){await store.customer(customerId);const [kind]=parts[4].split('.');await sendReport(customerId,kind,parts[4].endsWith('.csv'));return true;}
     if(parts.length===3 && method==='PATCH'){send(200,{customer:await store.operatorUpdate(customerId,await body(req),staff.id)});return true;}
     if(parts[3]==='users' && parts.length===4 && method==='POST'){await store.limit('staff-password:'+staff.id,30);send(201,await store.createUserWithPassword(customerId,await body(req),staff.id));return true;}
     if(parts[3]==='users' && UUID.test(parts[4] || '') && parts[5]==='password' && parts.length===6 && method==='PUT'){await store.limit('staff-password:'+staff.id,30);send(200,await store.setTemporaryPassword(customerId,parts[4],await body(req),staff.id));return true;}
     if(parts[3]==='invites' && parts.length===4 && method==='POST'){send(201,await store.invite(customerId,await body(req),staff.id));return true;}
     if(parts[3]==='users' && UUID.test(parts[4] || '') && parts.length===5 && method==='PATCH'){await store.updateUser(customerId,parts[4],await body(req),staff.id);send(200,{saved:true});return true;}
    }
    const commercial=path.match(/^\/admin\/customers\/([a-f0-9-]{36})\/commercial(?:\/(preview|credits|monthly-fee|adjustments|reconcile|labels\/([a-f0-9-]{36})\/file))?$/i);
    if(commercial && commerce){
     const customerId=commercial[1],action=commercial[2];await store.customer(customerId);
     if(!action && method==='GET'){const config=await commerce.policy(customerId);send(200,{...config,balance:await commerce.balance(customerId),ledger:await commerce.ledger(customerId),services:await store.catalog(customerId),purchases:(await commerce.listPurchases(customerId)).map(row=>({...publicPurchase(row),cancellation:require('./shipping-label-voids').publicVoid(row.data.void,true),carrierAmountMinor:row.data.rate.carrierAmountMinor,actualCarrierAmountMinor:row.data.actualCarrierAmountMinor,serviceFeeMinor:row.data.pricing.serviceFeeMinor}))});return true;}
     if(!action && method==='PUT'){send(200,await commerce.savePolicy(customerId,await body(req),staff.id));return true;}
     if(action==='preview' && method==='POST'){const input=await body(req);send(200,{live:priceRate(input.costMinor,input.policy,input.rate),market:priceRate(input.costMinor,input.policy,input.rate,true)});return true;}
     if(action==='reconcile' && method==='POST'){const input=await body(req,4500000);if(input.resolution==='not_purchased')send(200,await commerce.resolveUnpurchased(customerId,input.purchaseId,input,staff.id));else if(input.resolution==='purchased')send(200,await commerce.recordVerifiedLabel(customerId,input.purchaseId,input,staff.id));else throw failure('Choose the verified carrier outcome.');return true;}
     if(action==='credits' && method==='POST'){send(200,await commerce.postCredit(customerId,await body(req),staff.id));return true;}
     if(action==='monthly-fee' && method==='POST'){send(200,await commerce.postMonthlyFee(customerId,await body(req),staff.id));return true;}
     if(action==='adjustments' && method==='POST'){const input=await body(req);send(200,await commerce.postAdjustment(customerId,input.purchaseId,input,staff.id));return true;}
     if(action?.endsWith('/file') && method==='GET'){const file=await commerce.file(customerId,commercial[3]);res.writeHead(200,{'Content-Type':file.format==='pdf'?'application/pdf':'image/'+file.format,'Content-Disposition':'inline; filename="shipping-label.'+file.format+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(file.content);return true;}
    }
    const labelAction=path.match(/^\/admin\/customers\/([a-f0-9-]{36})\/labels\/([a-f0-9-]{36})\/(void|void-status|refund)$/i);
    if(labels && labelAction && method==='POST'){
     const customer=await store.customer(labelAction[1]);await store.limit('label-voids:'+customer.id,30);
     const input=await body(req),id=labelAction[2],action=labelAction[3];
     const outcome=action==='void'?await labels.voidLabel(customer,id,input,staff.id):action==='refund'?await labels.recordRefund(customer,id,input,staff.id):await labels.refreshVoid(customer,id);
     send(200,{cancellation:commerce?require('./shipping-label-voids').publicVoid((await commerce.purchase(customer.id,id)).data.void,true):outcome});return true;
    }
    const taxAdmin=path.match(/^\/admin\/(?:customers\/([a-f0-9-]{36})\/)?taxjar(?:\/(test|calculate|categories|mappings|resolve))?$/i);
    if(taxAdmin && taxJarStore && taxJar){const workspace=taxAdmin[1]?'customer':'provider',owner=taxAdmin[1] || 'platform';if(taxAdmin[1])await store.customer(owner);const action=taxAdmin[2];
     if(!action && method==='GET'){send(200,{...await taxJarStore.read(workspace,owner),canManage:true});return true;}
     if(!action && method==='PUT'){send(200,{...await taxJarStore.save(workspace,owner,await body(req),staff.id),canManage:true});return true;}
     if(action==='test' && method==='POST'){await body(req);send(200,await taxJar.verify(workspace,owner));return true;}
     if(action==='calculate' && method==='POST'){send(200,await taxJar.calculate(workspace,owner,await body(req)));return true;}
     if(action==='categories' && method==='GET'){send(200,await taxJar.listCategories(workspace,owner,Object.fromEntries(url.searchParams)));return true;}
     if(action==='mappings' && method==='GET'){send(200,{...await taxJarStore.listMappings(workspace,owner,Object.fromEntries(url.searchParams)),canManage:true});return true;}
     if(action==='mappings' && method==='PUT'){send(200,await taxJar.saveMappings(workspace,owner,await body(req,1000000),staff.id));return true;}
     if(action==='resolve' && method==='POST'){send(200,await taxJar.classify(workspace,owner,await body(req)));return true;}
    }
    if(path==='/admin/releases' && method==='GET'){send(200,{releases:await store.releases(true),template:documents.guide});return true;}
    if(path==='/admin/releases' && method==='POST'){send(200,{release:await store.saveRelease(await body(req),staff.id)});return true;}
    if(path==='/admin/shared/fedex' && method==='PUT'){await store.saveSharedFedex(await body(req),staff.id);send(200,{saved:true});return true;}
    throw failure('Shipping Services management route not found.',404);
   }
   if(path.startsWith('/portal/')){
    if(!['GET','POST','PUT','PATCH','DELETE'].includes(method))throw failure('Method not allowed.',405);
    if(method!=='GET')sameOrigin(req,originFor(req));
    if(path==='/portal/login' && method==='POST'){
     const input=await body(req);await store.limit('login:'+hash(req.socket?.remoteAddress || 'local'),30);await store.limit('login-user:'+String(input.company)+':'+String(input.username).toLowerCase(),10,300);
     const result=await store.login(input);setCookie(res,result.token,env.NODE_ENV==='production');send(200,await store.session(result.token));return true;
    }
    if(path==='/portal/invite-status' && method==='POST'){await store.limit('invite-status:'+hash(req.socket?.remoteAddress || 'local'),60);send(200,await store.inviteStatus(await body(req)));return true;}
    if(path==='/portal/accept-invite' && method==='POST'){await store.limit('invite:'+hash(req.socket?.remoteAddress || 'local'),15);send(200,await store.acceptInvite(await body(req)));return true;}
    const session=await store.session(cookie(req));if(!session)throw failure('Sign in to your shipping customer account.',401);
    if(path==='/portal/session' && method==='GET'){send(200,session);return true;}
    if(method!=='GET')csrf(req,session);
    const customer=session.customer,actor=session.user.id;
    if(path==='/portal/logout' && method==='POST'){await store.logout(cookie(req));setCookie(res,'',env.NODE_ENV==='production');send(200,{signedOut:true});return true;}
    if(path==='/portal/password' && method==='PUT'){await store.limit('portal-password:'+customer.id+':'+actor,10,300);const changed=await store.changePassword(customer.id,actor,await body(req));setCookie(res,'',env.NODE_ENV==='production');send(200,changed);return true;}
    if(session.user.passwordChangeRequired && session.user.passwordChangeDeadline && Date.parse(session.user.passwordChangeDeadline)<=Date.now())throw failure('Choose a permanent password to continue using Shipping Services.',403);
    if(path==='/portal/workspace' && method==='GET'){maintain();send(200,{customer,user:session.user,accounts:await carriers.publicAccounts(customer),keys:await store.keys(customer.id),services:await store.catalog(customer.id),usage:await store.usage(customer.id),activity:await store.activity(customer.id),releases:await store.releases(),documentation:await documents.current(),...(commerce?{commerce:{configuration:publicPolicy(await commerce.policy(customer.id)),balance:await commerce.balance(customer.id),ledger:await commerce.ledger(customer.id)}}:{})});return true;}
    const report=path.match(/^\/portal\/reports\/(requests|expenses)(\.csv)?$/);if(report && method==='GET'){await sendReport(customer.id,report[1],Boolean(report[2]));return true;}
    if(['/portal/rates','/portal/addresses/verify','/portal/labels'].includes(path) || path.startsWith('/portal/labels/') || path.startsWith('/portal/quotes/') || (method==='POST' && ['/portal/taxjar/calculate','/portal/taxjar/resolve'].includes(path)))requestLog.context({customerId:customer.id,actorId:actor,source:'portal',path});
    if(path==='/portal/taxjar' && method==='GET' && taxJarStore){send(200,{...await taxJarStore.read('customer',customer.id),canManage:session.user.role==='admin'});return true;}
    if(path==='/portal/taxjar/categories' && method==='GET' && taxJar){await store.limit('tax-categories:'+customer.id,60);send(200,await taxJar.listCategories('customer',customer.id,Object.fromEntries(url.searchParams)));return true;}
    if(path==='/portal/taxjar/mappings' && method==='GET' && taxJarStore){send(200,{...await taxJarStore.listMappings('customer',customer.id,Object.fromEntries(url.searchParams)),canManage:session.user.role==='admin'});return true;}
    if(path==='/portal/taxjar/resolve' && method==='POST' && taxJar){await store.limit('tax:'+customer.id,60);send(200,await taxJar.classify('customer',customer.id,await body(req)));return true;}
    const portalTax=path.match(/^\/portal\/quotes\/([a-f0-9-]{36})\/tax$/i);if(portalTax && method==='POST'){await store.limit('tax:'+customer.id,60);send(200,await service.checkoutTotals(customer,portalTax[1],await body(req),actor));return true;}
    if(path==='/portal/taxjar/calculate' && method==='POST' && taxJar){await store.limit('tax:'+customer.id,60);send(200,await taxJar.calculate('customer',customer.id,await body(req)));return true;}
    if(path==='/portal/rates' && method==='POST'){await store.limit('rates:'+customer.id,60);send(200,await service.calculate(customer,await body(req),actor));return true;}
    if(path==='/portal/addresses/verify' && method==='POST'){await store.limit('addresses:'+customer.id,120);send(200,await service.verifyAddress(customer,await body(req),actor));return true;}
    if(labels && path==='/portal/labels' && method==='GET'){send(200,{labels:await labels.list(customer)});return true;}
    const portalLabel=path.match(/^\/portal\/labels\/([a-f0-9-]{36})(\/file)?$/i);
    if(labels && portalLabel && method==='GET'){if(portalLabel[2]){const file=await labels.file(customer,portalLabel[1]);res.writeHead(200,{'Content-Type':file.format==='pdf'?'application/pdf':'image/'+file.format,'Content-Disposition':'inline; filename="shipping-label.'+file.format+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(file.content);}else send(200,await labels.get(customer,portalLabel[1]));return true;}
    if(session.user.role!=='admin')throw failure('Customer administrator access is required.',403);
    if(path==='/portal/taxjar' && method==='PUT' && taxJarStore){send(200,{...await taxJarStore.save('customer',customer.id,await body(req),actor),canManage:true});return true;}
    if(path==='/portal/taxjar/test' && method==='POST' && taxJar){await body(req);send(200,await taxJar.verify('customer',customer.id));return true;}
    if(path==='/portal/taxjar/mappings' && method==='PUT' && taxJar){await store.limit('tax-mappings:'+customer.id,30);send(200,await taxJar.saveMappings('customer',customer.id,await body(req,1000000),actor));return true;}
    const portalVoid=path.match(/^\/portal\/labels\/([a-f0-9-]{36})\/(void|void-status)$/i);
    if(labels && portalVoid && method==='POST'){await store.limit('label-voids:'+customer.id,30);const input=await body(req);send(200,{cancellation:portalVoid[2]==='void'?await labels.voidLabel(customer,portalVoid[1],input,actor):await labels.refreshVoid(customer,portalVoid[1])});return true;}
    if(labels && path==='/portal/labels' && method==='POST'){await store.limit('label-purchases:'+customer.id,20);send(200,await labels.buy(customer,await body(req),actor));return true;}
    if(path==='/portal/settings' && method==='PUT'){const input=await body(req);if(input.settings?.handlingMinor)throw failure('DataPlus staff manage service pricing.');send(200,{customer:await store.saveSettings(customer.id,normalizeSettings(input.settings),Number(input.revision),actor)});return true;}
    const account=path.match(/^\/portal\/accounts\/(ups|usps|veeqo|echosync|fedex)$/);
    if(account && method==='PUT'){send(200,await store.saveAccount(customer.id,account[1],await body(req),actor));return true;}
    if(path==='/portal/keys' && method==='POST'){send(201,await store.createKey(customer.id,await body(req),actor));return true;}
    const reveal=path.match(/^\/portal\/keys\/([a-f0-9-]{36})\/reveal$/i);if(reveal && method==='POST'){await store.limit('key-reveal:'+customer.id+':'+actor,10,300);send(200,await store.revealKey(customer.id,reveal[1],actor,await body(req)));return true;}
    const key=path.match(/^\/portal\/keys\/([a-f0-9-]{36})$/i);
    if(key && method==='DELETE'){await store.revokeKey(customer.id,key[1],actor);send(200,{revoked:true});return true;}
    if(path==='/portal/users' && method==='GET'){send(200,{users:await store.users(customer.id)});return true;}
    if(path==='/portal/invites' && method==='POST'){send(201,await store.invite(customer.id,await body(req),actor));return true;}
    const user=path.match(/^\/portal\/users\/([a-f0-9-]{36})$/i);
    if(user && method==='PATCH'){await store.updateUser(customer.id,user[1],await body(req),actor);send(200,{saved:true});return true;}
    throw failure('Shipping customer route not found.',404);
   }
   if(path.startsWith('/v1/')){
    const bearer=String(req.headers.authorization || '').match(/^Bearer (dps_live_[A-Za-z0-9_-]{43})$/)?.[1];
    const key=await store.authenticateKey(bearer);if(!key)throw failure('A valid Shipping Services API key is required.',401);
    requestLog.context({customerId:key.customer.id,actorId:key.id,source:'api',path});
    const labelPath=labels?path.match(/^\/v1\/labels(?:\/([a-f0-9-]{36})(\/(?:file|void|void-status))?)?$/i):null;
    const scope=labelPath?(labelPath[2]==='/void'?'labels:void':labelPath[2]==='/void-status'?'labels:read':method==='POST'?'labels:purchase':'labels:read'):path==='/v1/addresses/verify'?'addresses:verify':'rates:read';if(!key.scopes.includes(scope))throw failure('This key does not have the required shipping scope.',403);
    await store.limit('api:'+key.customer.id,60);maintain();
    if(path==='/v1/tax/categories' && method==='GET' && taxJar){send(200,await taxJar.listCategories('customer',key.customer.id,Object.fromEntries(url.searchParams)));return true;}
    if(path==='/v1/tax/mappings' && method==='GET' && taxJarStore){send(200,await taxJarStore.listMappings('customer',key.customer.id,Object.fromEntries(url.searchParams)));return true;}
    if(path==='/v1/tax/resolve' && method==='POST' && taxJar){send(200,await taxJar.classify('customer',key.customer.id,await body(req)));return true;}
    if(labels && labelPath){
     if(['/void','/void-status'].includes(labelPath[2])){if(method!=='POST')throw failure('Use POST for label void actions.',405);await store.limit('label-voids:'+key.customer.id,30);const input=await body(req);send(200,{cancellation:labelPath[2]==='/void'?await labels.voidLabel(key.customer,labelPath[1],input,'key:'+key.id):await labels.refreshVoid(key.customer,labelPath[1])});return true;}
     if(!labelPath[1] && method==='POST'){await store.limit('label-purchases:'+key.customer.id,20);const purchased=await labels.buy(key.customer,await body(req),'key:'+key.id);send(200,{...purchased,labelUrl:purchased.labelReady?PREFIX+'/v1/labels/'+purchased.id+'/file':''});return true;}
     if(!labelPath[1] && method==='GET'){send(200,{calculationOnly:false,labels:(await labels.list(key.customer)).map(item=>({...item,labelUrl:item.labelReady?PREFIX+'/v1/labels/'+item.id+'/file':''}))});return true;}
     if(labelPath[1] && method==='GET'){if(labelPath[2]){const file=await labels.file(key.customer,labelPath[1]);res.writeHead(200,{'Content-Type':file.format==='pdf'?'application/pdf':'image/'+file.format,'Content-Disposition':'inline; filename="shipping-label.'+file.format+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(file.content);}else {const purchase=await labels.get(key.customer,labelPath[1]);send(200,{...purchase,labelUrl:purchase.labelReady?PREFIX+'/v1/labels/'+purchase.id+'/file':''});}return true;}
    }
    const apiTax=path.match(/^\/v1\/quotes\/([a-f0-9-]{36})\/tax$/i);if(apiTax && method==='POST'){await store.limit('tax:'+key.customer.id,60);send(200,await service.checkoutTotals(key.customer,apiTax[1],await body(req),'key:'+key.id));return true;}
    if(path==='/v1/rates' && method==='POST'){await store.limit('rates:'+key.customer.id,60);send(200,await service.calculate(key.customer,await body(req),'key:'+key.id));return true;}
    if(path==='/v1/addresses/verify' && method==='POST'){await store.limit('addresses:'+key.customer.id,120);send(200,await service.verifyAddress(key.customer,await body(req),'key:'+key.id));return true;}
    const quote=path.match(/^\/v1\/quotes\/([a-f0-9-]{36})$/i);
    if(quote && method==='GET'){send(200,await service.readQuote(key.customer,quote[1]));return true;}
    throw failure('This API supports shipping calculations and address verification only.',404);
   }
   throw failure('Shipping Services route not found.',404);
  }catch(error){
   const status=error.statusCode || 503;
   const taxFailure=/^tax_/.test(error.code || '') || (status>=500 && /\/(?:taxjar(?:\/|$)|v1\/tax\/|quotes\/[a-f0-9-]{36}\/tax$)/i.test(url.pathname))?require('./taxjar-client').publicTaxError(error):null;
   if(status>=500)console.error(taxFailure?'TaxJar request failed':'Shipping Services request failed',{requestId,status,durationMs:Date.now()-started,code:error.code || 'service_error'});
   send(status,{...(['invite_used','invite_expired','invite_unavailable'].includes(error.code)?{code:error.code}:{}),...(error.code==='full_address_required'?{code:error.code,fullAddressRequired:true}:{}),...(taxFailure?{code:taxFailure.code}:{}),error:taxFailure?taxFailure.message:status>=500?'Shipping Services is temporarily unavailable. Try again shortly.':error.message,requestId,calculationOnly:!url.pathname.includes('/labels')});
  }
  return true;
 };
}
module.exports={createShippingServicesHttp,body,cookie,csrf,sameOrigin};
