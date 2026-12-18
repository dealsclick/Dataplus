const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {Pool}=require('pg');
const {createTaxJarClient,normalizeTaxCart,taxPayload}=require('../lib/taxjar-client');
const {createTaxJarService}=require('../lib/taxjar-service');
const {createTaxJarStore}=require('../lib/taxjar-store');
const {createNativeTaxJarHttp}=require('../lib/taxjar-http');
const cart=()=>({items:[{id:'SKU-1',quantity:2,unitAmountMinor:1500,discountMinor:200,productTaxCode:'20010'}]});
const address={country:'US',state:'NY',postalCode:'10118',city:'New York',line1:'350 5th Ave'};
const input=()=>({cart:cart(),from:address,to:address,shippingAmountMinor:800});
const token='fictional_taxjar_sandbox_key',taxResponse={tax:{amount_to_collect:2.4,taxable_amount:36,has_nexus:true,freight_taxable:true,rate:0.066666,breakdown:{shipping:{tax_collectable:0.48}}}};
test('tax carts retain price, quantity, line discounts and tax codes without accepting tokens or company/nexus overrides',()=>{
 const normalized=normalizeTaxCart(cart());assert.equal(normalized.subtotalMinor,2800);
 const payload=taxPayload({...input(),cart:normalized,nexusAddresses:[address]});assert.equal(payload.amount,28);assert.equal(payload.shipping,8);assert.equal(payload.line_items[0].discount,2);assert.equal(payload.line_items[0].unit_price,15);assert.equal(payload.line_items[0].product_tax_code,'20010');assert.equal(payload.nexus_addresses[0].zip,'10118');
 for(const item of [{...cart(),companyId:'other'},{...cart(),token},{...cart(),nexus_addresses:[]},{items:[{quantity:1,unitAmountMinor:-1}]},{items:[{quantity:1,unitAmountMinor:100,discountMinor:101}]},{items:[{quantity:1.5,unitAmountMinor:100}]}])assert.throws(()=>normalizeTaxCart(item));
});
test('TaxJar uses fixed official hosts, actual shipping and the Taxes endpoint only, with private tokens and bounded responses',async()=>{
 const calls=[],client=createTaxJarClient({fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify(taxResponse));}});
 const result=await client.calculate({environment:'sandbox',token},{...input(),cart:normalizeTaxCart(cart())});assert.equal(result.amountMinor,240);assert.equal(result.shippingTaxMinor,48);assert.equal(result.sandbox,true);assert.equal(calls[0].url,'https://api.sandbox.taxjar.com/v2/taxes');assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.method,'POST');assert.equal(JSON.parse(calls[0].options.body).shipping,8);assert.ok(!JSON.stringify(result).includes(token));
 await assert.rejects(client.calculate({environment:'https://foreign.invalid',token},{...input(),cart:normalizeTaxCart(cart())}),/Configure/);assert.equal(calls.length,1);
 const failed=createTaxJarClient({fetchImpl:async()=>new Response('private failure body',{status:401})});await assert.rejects(failed.calculate({environment:'sandbox',token},{...input(),cart:normalizeTaxCart(cart())}),error=>error.code==='tax_authentication_failed' && !error.message.includes('private failure'));
 const oversized=createTaxJarClient({fetchImpl:async()=>new Response('x'.repeat(1000001))});await assert.rejects(oversized.verify({environment:'sandbox',token}),/unreadable/);
});
test('tax cache is scoped by merchant, environment, settings and selected shipping price; sandbox and ZIP totals cannot finalize checkout',async()=>{
 let calls=0,revision=1,environment='production';const store={runtime:async(workspace,owner)=>({workspace,owner,revision,providerRevision:revision,environment,token}),verified:async()=>{}};
 const service=createTaxJarService({store,client:{calculate:async config=>{calls++;return {amountMinor:240,hasNexus:true,freightTaxable:true,sandbox:config.environment==='sandbox',environment:config.environment,source:'taxjar'};}}});
 const first=await service.calculate('customer','one',input());assert.equal(first.totalAmountMinor,3840);assert.equal(first.checkoutReady,true);await service.calculate('customer','one',input());assert.equal(calls,1);await service.calculate('customer','two',input());assert.equal(calls,2);
 await service.calculate('customer','one',{...input(),shippingAmountMinor:1000});assert.equal(calls,3);revision++;await service.calculate('customer','one',input());assert.equal(calls,4);
 const zip=await service.calculate('customer','one',{...input(),to:{country:'US',postalCode:'10118',state:'NY'}});assert.equal(zip.checkoutReady,false);environment='sandbox';const sandbox=await service.calculate('customer','one',input());assert.equal(sandbox.status,'sandbox');assert.equal(sandbox.checkoutReady,false);
 await assert.rejects(service.calculate('customer','one',{...input(),token}),/shipping price only/);
});
test('merchant tax origins stay separate from shipping and managed customer exemption references cannot cross merchants',async()=>{
 const sent=[],client=createTaxJarClient({fetchImpl:async(_url,options)=>{sent.push(JSON.parse(options.body));return new Response(JSON.stringify(taxResponse));}}),normalized=normalizeTaxCart({...cart(),customerReference:'approved-buyer',origin:{...address,state:'VA',postalCode:'23237',city:'Richmond',line1:'123 Test St'}});
 const store={runtime:async(workspace,owner)=>({workspace,owner,source:'managed',environment:'sandbox',token,revision:1,providerRevision:1})},service=createTaxJarService({store,client});
 await service.calculate('customer','merchant-a',{...input(),cart:{...cart(),customerReference:normalized.customerReference,origin:normalized.origin}});
 await service.calculate('customer','merchant-b',{...input(),cart:{...cart(),customerReference:normalized.customerReference,origin:normalized.origin}});
 assert.equal(sent[0].from_state,'VA');assert.equal(sent[0].customer_id,'dps:merchant-a:approved-buyer');assert.equal(sent[1].customer_id,'dps:merchant-b:approved-buyer');assert.equal(input().from.state,'NY');
 await client.calculate({environment:'sandbox',token,source:'own'},{...input(),cart:normalizeTaxCart({...cart(),customerReference:'own-taxjar-buyer'})});assert.equal(sent[2].customer_id,'own-taxjar-buyer');
});
test('shipping tax totals select an enabled saved rate and unavailable tax never becomes zero or a final total',async()=>{
 const calls=[],service=createTaxJarService({store:{runtime:async()=>({environment:'production',token,revision:1,providerRevision:1})},client:{calculate:async(_config,input)=>{calls.push(input);return {amountMinor:200,hasNexus:true,freightTaxable:false,sandbox:false,environment:'production'};}}});
 const quote={quoteId:crypto.randomUUID(),expiresAt:new Date(Date.now()+60000).toISOString(),shipment:{from:address,to:address},rates:[{id:'blocked',eligibleForCheckout:false,amountMinor:100},{id:'ground',eligibleForCheckout:true,amountMinor:800},{id:'air',eligibleForCheckout:true,amountMinor:1400}]},customer={id:'customer'};
 const initial=await service.forQuote(customer,quote,cart());assert.equal(initial.rateId,'ground');assert.equal(initial.shippingAmountMinor,800);const selected=await service.forQuote(customer,quote,cart(),'air');assert.equal(selected.shippingAmountMinor,1400);await assert.rejects(service.forQuote(customer,quote,cart(),'blocked'),/enabled shipping/);
 const unavailable=createTaxJarService({store:{runtime:async()=>{throw Error('private token detail');}}});const failed=await unavailable.forQuote(customer,quote,cart());assert.equal(failed.taxAmountMinor,null);assert.equal(failed.totalAmountMinor,null);assert.equal(failed.checkoutReady,false);assert.ok(!JSON.stringify(failed).includes('private token detail'));
});
test('native TaxJar HTTP requires separate integration credentials permission and same-origin writes',async()=>{
 let saved=0,calculated=0;const handler=createNativeTaxJarHttp({store:{read:async()=>({tokenConfigured:true}),save:async()=>{saved++;return {}; }},service:{calculate:async()=>{calculated++;return {}; }},can:(user,_area,action)=>action==='view'?Boolean(user.view):Boolean(user.credentials),parseBody:async()=>input(),originFor:()=> 'https://local.test',sendJson:(res,status,value)=>Object.assign(res,{status,value})});
 async function call(method,route,user,headers={}){const res={};await handler({method,headers:{origin:'https://local.test','content-type':'application/json',...headers}},res,new URL('https://local.test/api/taxjar'+route),user);return res;}
 assert.equal((await call('GET','',{view:true})).status,200);assert.equal((await call('PUT','',{view:true})).status,403);assert.equal(saved,0);assert.equal((await call('PUT','',{credentials:true},{origin:'https://foreign.invalid'})).status,403);assert.equal((await call('POST','/calculate',{view:true})).status,200);assert.equal(calculated,1);
});
test('TaxJar connection failures keep specific provider guidance across native, staff and customer routes without leaking upstream bodies',async t=>{
 const {publicTaxError}=require('../lib/taxjar-client');
 for(const [status,code] of [[401,'tax_authentication_failed'],[403,'tax_access_denied'],[429,'tax_rate_limited'],[422,'tax_request_rejected'],[500,'tax_unavailable']]){
  const client=createTaxJarClient({fetchImpl:async()=>new Response('PRIVATE upstream token detail',{status})});
  await assert.rejects(client.verify({environment:'production',token}),error=>error.code===code && publicTaxError(error).message.startsWith('TaxJar') && !JSON.stringify(publicTaxError(error)).includes('PRIVATE'));
 }
 let failure=Object.assign(Error('PRIVATE upstream token detail'),{statusCode:503,code:'tax_authentication_failed'});
 const http=require('node:http'),store={session:async()=>({customer:{id:'customer-fixture'},user:{id:'fixture-user',role:'admin'},csrfToken:'fixture-csrf'})};
 const handler=require('../lib/shipping-services-http').createShippingServicesHttp({store,taxJarStore:{},taxJar:{verify:async()=>{throw failure;}},getStaffUser:async()=>({id:'staff',isMasterAdmin:true}),env:{NODE_ENV:'test'}});
 const server=http.createServer((req,res)=>void handler(req,res,new URL(req.url,'http://'+req.headers.host)));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));const origin='http://127.0.0.1:'+server.address().port;
 for(const path of ['/admin/taxjar/test','/portal/taxjar/test']){
  const response=await fetch(origin+'/api/shipping-services'+path,{method:'POST',headers:{origin,'content-type':'application/json','x-shipping-csrf':'fixture-csrf'},body:'{}'}),value=await response.json();
  assert.equal(response.status,503);assert.equal(value.code,'tax_authentication_failed');assert.match(value.error,/TaxJar rejected the saved API token/);assert.doesNotMatch(JSON.stringify(value),/Shipping Services is temporarily unavailable|PRIVATE/);
 }
 failure=Error('PRIVATE database details');const response=await fetch(origin+'/api/shipping-services/admin/taxjar/test',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'}),value=await response.json();assert.equal(value.code,'tax_unavailable');assert.match(value.error,/^TaxJar/);assert.doesNotMatch(JSON.stringify(value),/PRIVATE/);
 const native=createNativeTaxJarHttp({store:{},service:{verify:async()=>{throw Object.assign(Error('PRIVATE'),{statusCode:503,code:'tax_access_denied'});}},can:()=>true,parseBody:async()=>({}),sendJson:(res,status,data)=>Object.assign(res,{status,data}),originFor:()=>origin}),res={};
 await native({method:'POST',headers:{origin,'content-type':'application/json'}},res,new URL(origin+'/api/taxjar/test'),{id:'staff'});assert.equal(res.status,503);assert.equal(res.data.code,'tax_access_denied');assert.match(res.data.error,/TaxJar denied API access/);assert.doesNotMatch(JSON.stringify(res.data),/PRIVATE/);
});
const connectionString=process.env.COMPANY_TEST_DATABASE_URL;
test('PostgreSQL TaxJar scopes encrypt and bind tokens, keep native/provider/customers independent and reject stale or unsafe managed settings',{skip:!connectionString},async t=>{
 const url=new URL(connectionString);assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_company_test'),'Use an isolated local _company_test database.');
 const schema='taxjar_'+crypto.randomBytes(6).toString('hex'),admin=new Pool({connectionString});await admin.query('CREATE SCHEMA '+schema);const pool=new Pool({connectionString,options:'-c search_path='+schema});t.after(async()=>{await pool.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();});
 const store=createTaxJarStore({getPool:()=>pool,env:{DATAPLUS_CREDENTIALS_ENCRYPTION_KEY:'22'.repeat(32)}}),settings={revision:0,source:'own',enabled:true,environment:'sandbox',nexusAddresses:[],token};
 assert.equal((await store.read('native','linq')).revision,0);await store.save('native','linq',settings,'staff');await store.save('provider','platform',{...settings,token:'separate_platform_test_key'},'staff');await store.save('customer','company-a',{...settings,token:'separate_company_test_key'},'admin');
 assert.equal((await store.runtime('native','linq')).token,token);assert.equal((await store.runtime('provider','platform')).token,'separate_platform_test_key');assert.equal((await store.runtime('customer','company-a')).token,'separate_company_test_key');assert.equal((await store.read('customer','company-b')).tokenConfigured,false);
 await store.save('customer','rotation-check',{...settings,environment:'production',token:'first_production_fixture_token'},'admin');await store.verified('customer','rotation-check',1);assert.ok((await store.read('customer','rotation-check')).verifiedAt);
 await store.save('customer','rotation-check',{...settings,revision:1,environment:'production',token:'replacement_production_fixture_token'},'admin');assert.equal((await store.runtime('customer','rotation-check')).token,'replacement_production_fixture_token');assert.equal((await store.read('customer','rotation-check')).verifiedAt,null);await store.verified('customer','rotation-check',2);assert.ok((await store.read('customer','rotation-check')).verifiedAt);
 const rows=(await pool.query('SELECT * FROM dataplus_taxjar_connections')).rows;assert.ok(!JSON.stringify(rows).includes(token));assert.ok(!JSON.stringify(await store.read('native','linq')).includes(token));
 await assert.rejects(store.save('native','linq',settings,'staff'),error=>error.statusCode===409);await assert.rejects(store.save('native','linq',{...settings,revision:1,token:undefined,environment:'production'},'staff'),/token/);
 await assert.rejects(store.save('customer','managed',{...settings,source:'managed',token:undefined},'admin'),/nexus/);
 await store.save('customer','managed',{...settings,source:'managed',token:undefined,nexusAddresses:[address]},'staff');const managed=await store.runtime('customer','managed');assert.equal(managed.token,'separate_platform_test_key');assert.equal(managed.nexusAddresses[0].postalCode,'10118');
 await pool.query("UPDATE dataplus_taxjar_connections SET secret=(SELECT secret FROM dataplus_taxjar_connections WHERE workspace='native' AND owner_id='linq') WHERE workspace='customer' AND owner_id='company-a'");await assert.rejects(store.runtime('customer','company-a'),/does not belong/);
 await store.save('native','linq',{...settings,revision:1,enabled:false,token:undefined},'staff');await assert.rejects(store.runtime('native','linq'),/not enabled/);assert.equal((await store.runtime('provider','platform')).environment,'sandbox');assert.equal((await store.runtime('customer','managed')).token,'separate_platform_test_key');
 const shippingStore=require('../lib/shipping-services-store').createShippingServiceStore({getPool:()=>pool,env:{DATAPLUS_CREDENTIALS_ENCRYPTION_KEY:'22'.repeat(32)}}),a=await shippingStore.createCustomer({name:'Tax merchant A',slug:'tax-a',sharedProviders:['ups']},'staff'),b=await shippingStore.createCustomer({name:'Tax merchant B',slug:'tax-b',sharedProviders:[]},'staff');
 await store.save('customer',a.id,settings,'admin');
 const account={provider:'ups',name:'UPS',source:'shared',enabled:true,allowed:true,configured:true,environment:'production',credentials:{clientId:'fixture'}},calls=[];
 const taxJar=createTaxJarService({store,client:{calculate:async(config,input)=>{calls.push({owner:config.owner,input});return {amountMinor:Math.round((input.cart.subtotalMinor+input.shippingAmountMinor)*0.08),hasNexus:true,freightTaxable:true,sandbox:config.environment==='sandbox',environment:config.environment,source:'taxjar'};},verify:async()=>({verified:true,environment:'sandbox'})}});
 const carriers={accounts:async()=>[account],quote:async()=>({rates:[{carrier:'UPS',service:'Ground',serviceCode:'03',amount:8,currency:'USD'},{carrier:'UPS',service:'Next Day Air',serviceCode:'01',amount:14,currency:'USD'}]})};
 const service=require('../lib/shipping-services').createShippingService({store:shippingStore,carriers,taxJar});
 const rateInput={from:address,to:address,packages:[{weight:1,length:9,width:7,height:7}],tax:cart()};
 const combined=await service.calculate(a,rateInput,'key:fixture');assert.equal(combined.rates.length,2);assert.equal(combined.checkout.shippingAmountMinor,800);assert.equal(combined.checkout.taxAmountMinor,288);assert.equal(combined.checkout.totalAmountMinor,3888);assert.equal(combined.checkout.checkoutReady,false);assert.equal(combined.checkout.status,'sandbox');assert.equal(calls[0].owner,a.id);assert.ok(!('taxContext' in combined));
 const saved=(await pool.query('SELECT data FROM shipping_service_quotes WHERE customer_id=$1 AND id=$2',[a.id,combined.quoteId])).rows[0].data;assert.ok(!('taxContext' in saved));assert.ok(!JSON.stringify(saved).includes('unitAmountMinor'));assert.ok(!JSON.stringify(saved).includes('discountMinor'));assert.equal(saved.checkout.classification.decisions[0].source,'request');assert.equal((await shippingStore.quote(a.id,combined.quoteId)).taxContext.items[0].unitAmountMinor,1500);
 const air=combined.rates.find(row=>row.amountMinor===1400),totals=await service.checkoutTotals(a,combined.quoteId,{rateId:air.id},'fixture');assert.equal(totals.taxAmountMinor,336);assert.equal(totals.totalAmountMinor,4536);await assert.rejects(service.checkoutTotals(b,combined.quoteId,{rateId:air.id},'other'),error=>error.statusCode===404);
 await assert.rejects(service.checkoutTotals(a,combined.quoteId,{rateId:air.id,cart:cart()},'fixture'),/saved shipping/);
 const http=require('node:http'),handler=require('../lib/shipping-services-http').createShippingServicesHttp({store:shippingStore,service,carriers,taxJarStore:store,taxJar,env:{NODE_ENV:'test'},getStaffUser:async()=>null});
 const server=http.createServer((req,res)=>void handler(req,res,new URL(req.url,'http://'+req.headers.host)));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));const origin='http://127.0.0.1:'+server.address().port,base=origin+'/api/shipping-services';
 const keyA=await shippingStore.createKey(a.id,{name:'Checkout A'},'staff'),keyB=await shippingStore.createKey(b.id,{name:'Checkout B'},'staff');
 async function post(route,data,headers={}){return fetch(base+route,{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(data)});}
 const api=await post('/v1/rates',rateInput,{authorization:'Bearer '+keyA.secret});assert.equal(api.status,200);assert.equal((await api.json()).checkout.status,'sandbox');assert.equal((await post('/v1/quotes/'+combined.quoteId+'/tax',{rateId:air.id},{authorization:'Bearer '+keyB.secret})).status,404);
 const password='TaxJar-Fixture-Only-12345';for(const role of ['admin','viewer']){const invited=await shippingStore.invite(a.id,{username:role+'@taxjar.test',role},'staff');await shippingStore.acceptInvite({token:invited.token,password});const login=await post('/portal/login',{company:'tax-a',username:role+'@taxjar.test',password});assert.equal(login.status,200);const session=await login.json(),cookie=login.headers.get('set-cookie').split(';')[0];
  const config=await fetch(base+'/portal/taxjar',{headers:{cookie}});assert.equal(config.status,200);const visible=await config.json();assert.equal(visible.canManage,role==='admin');assert.ok(!JSON.stringify(visible).includes(token));
  const change={...settings,revision:visible.revision,token:undefined,enabled:false};const update=await fetch(base+'/portal/taxjar',{method:'PUT',headers:{cookie,origin,'content-type':'application/json','x-shipping-csrf':session.csrfToken},body:JSON.stringify(change)});assert.equal(update.status,role==='admin'?200:403);
 }
 const unavailable=await service.calculate(a,rateInput,'fixture');assert.equal(unavailable.rates.length,2);assert.equal(unavailable.checkout.taxAmountMinor,null);assert.equal(unavailable.checkout.totalAmountMinor,null);assert.equal((await store.runtime('provider','platform')).token,'separate_platform_test_key');
});
