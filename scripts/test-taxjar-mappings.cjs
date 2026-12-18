const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {Pool}=require('pg');
const {identifier,normalizeChanges,resolveClassification}=require('../lib/taxjar-classification');
const {normalizeTaxCart,createTaxJarClient}=require('../lib/taxjar-client');
const {createTaxJarStore}=require('../lib/taxjar-store');
const {createTaxJarService}=require('../lib/taxjar-service');
const address={country:'US',state:'NY',postalCode:'10118',city:'New York',line1:'350 5th Ave'};
const item=(extra={})=>({id:'cart-line',quantity:2,unitAmountMinor:1500,discountMinor:200,...extra});
const rule=(kind,key,productTaxCode='20010')=>({kind,key,treatment:productTaxCode?'category':'standard',productTaxCode,label:'Reviewed fixture'});
test('UNSPSC and SKU input validation preserves exact string identities and rejects unsafe mapping updates',()=>{
 assert.equal(identifier('sku','  sku-001  '),'sku-001');assert.equal(identifier('unspsc','00123456'),'00123456');
 for(const value of [14111500,'141115','141115001','1411150x'])assert.throws(()=>identifier('unspsc',value));
 for(const value of ['', 'x'.repeat(81),'sku\nnext'])assert.throws(()=>identifier('sku',value));
 const normalized=normalizeTaxCart({items:[item({sku:'Sku-A',unspsc:'14111500'})]});assert.equal(normalized.items[0].sku,'Sku-A');assert.equal(normalized.items[0].unspsc,'14111500');assert.equal(normalized.subtotalMinor,2800);
 assert.throws(()=>normalizeChanges({revision:0,upserts:[rule('sku','a')],owner:'another'}));assert.throws(()=>normalizeChanges({revision:0,upserts:[rule('sku','a'),rule('sku','a')]}));assert.throws(()=>normalizeChanges({revision:0,upserts:[rule('sku','a')],deletes:[{kind:'sku',key:'a'}]}));assert.throws(()=>normalizeChanges({revision:0,upserts:[{...rule('sku','a',null),productTaxCode:'20010'}]}));
});
test('SKU overrides beat explicit codes, explicit codes beat UNSPSC mappings, and standard treatment is deliberate',()=>{
 const snapshot={revision:7,items:[rule('sku','Specific','40030'),rule('sku','Standard',null),rule('unspsc','14111500','20010'),rule('unspsc','11160000',null)]};
 const resolve=extra=>resolveClassification(normalizeTaxCart({items:[item(extra)]}),snapshot);
 assert.equal(resolve({sku:'Specific',unspsc:'14111500',productTaxCode:'31000'}).cart.items[0].productTaxCode,'40030');
 const standard=resolve({sku:'Standard',productTaxCode:'20010'});assert.ok(!standard.cart.items[0].productTaxCode);assert.equal(standard.classification.decisions[0].treatment,'standard');
 assert.equal(resolve({unspsc:'14111500',productTaxCode:'31000'}).classification.decisions[0].source,'request');assert.equal(resolve({unspsc:'14111500'}).classification.decisions[0].source,'unspsc_mapping');
 assert.equal(resolve({unspsc:'11160000'}).classification.resolved,true);assert.equal(resolve({unspsc:'11162100'}).classification.resolved,false);assert.equal(resolve({sku:'specific'}).classification.resolved,false);assert.equal(resolve({}).classification.decisions[0].source,'taxjar_default');
});
test('unmapped items retain shipping but cannot become zero tax or final totals; mapping edits invalidate cache and saved readiness',async()=>{
 let revision=0,rows=[],calls=0;const store={runtime:async()=>({revision:1,providerRevision:1,environment:'production'}),mappingSnapshot:async()=>({revision,items:rows}),mappingRevision:async()=>revision};
 const service=createTaxJarService({store,client:{calculate:async()=>{calls++;return {amountMinor:200,sandbox:false,hasNexus:true,freightTaxable:true};}}}),input={cart:{items:[item({sku:'SKU-A',unspsc:'14111500'})]},from:address,to:address,shippingAmountMinor:800};
 const missing=await service.calculate('customer','one',input);assert.equal(missing.status,'review_required');assert.equal(missing.checkoutReady,false);assert.equal(missing.taxAmountMinor,null);assert.equal(missing.totalAmountMinor,null);assert.equal(calls,0);assert.equal(missing.classification.unmappedCount,1);
 revision=1;rows=[rule('unspsc','14111500')];const first=await service.calculate('customer','one',input);assert.equal(first.checkoutReady,true);assert.equal(first.classification.revision,1);await service.calculate('customer','one',input);assert.equal(calls,1);
 revision=2;rows=[rule('sku','SKU-A',null)];const stale=await service.validateCheckout('customer','one',first);assert.equal(stale.checkoutReady,false);assert.equal(stale.taxAmountMinor,null);assert.equal(stale.classification.stale,true);const second=await service.calculate('customer','one',input);assert.equal(calls,2);assert.equal(second.classification.decisions[0].source,'sku_override');
 const racing=createTaxJarService({store,client:{calculate:async()=>{revision++;return {amountMinor:200,sandbox:false};}}});await assert.rejects(racing.calculate('customer','one',input),error=>error.code==='tax_changed');
});
test('the full TaxJar category list is preserved and mapping targets are validated against bounded current reference data',async()=>{
 const categories=Array.from({length:350},(_,i)=>({product_tax_code:String(10000+i),name:'Category '+i,description:'TaxJar reference fixture'}));
 const client=createTaxJarClient({fetchImpl:async()=>new Response(JSON.stringify({categories}))}),config={environment:'sandbox',token:'fixture_taxjar_categories_token'};assert.equal((await client.verify(config)).categories.length,350);
 let writes=0;const store={runtime:async()=>({...config,revision:1,providerRevision:1}),saveMappings:async()=>{writes++;return {};}};const service=createTaxJarService({store,client});
 const page=await service.listCategories('customer','a',{search:'10349',limit:20});assert.equal(page.items.length,1);assert.equal(page.items[0].code,'10349');assert.equal(page.hasMore,false);await assert.rejects(service.listCategories('customer','a',{limit:500}),/1 to 100/);
 await assert.rejects(service.saveMappings('customer','a',{revision:0,upserts:[rule('unspsc','14111500','999999')]},'admin'),/current TaxJar/);assert.equal(writes,0);await service.saveMappings('customer','a',{revision:0,upserts:[rule('unspsc','14111500','10349')]},'admin');assert.equal(writes,1);
});
const connectionString=process.env.COMPANY_TEST_DATABASE_URL;
test('PostgreSQL mappings isolate native/provider/customers, protect revisions and integrate with checkout and portal permissions',{skip:!connectionString},async t=>{
 const url=new URL(connectionString);assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_company_test'),'Use an isolated local company test database.');
 const schema='tax_mapping_'+crypto.randomBytes(6).toString('hex'),admin=new Pool({connectionString});await admin.query('CREATE SCHEMA '+schema);const pool=new Pool({connectionString,options:'-c search_path='+schema});t.after(async()=>{await pool.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();});
 const env={DATAPLUS_CREDENTIALS_ENCRYPTION_KEY:'22'.repeat(32)},store=createTaxJarStore({getPool:()=>pool,env}),shippingStore=require('../lib/shipping-services-store').createShippingServiceStore({getPool:()=>pool,env});
 const a=await shippingStore.createCustomer({name:'Mapping A',slug:'mapping-a',sharedProviders:['ups']},'staff'),b=await shippingStore.createCustomer({name:'Mapping B',slug:'mapping-b',sharedProviders:[]},'staff'),settings={revision:0,source:'own',enabled:true,environment:'sandbox',nexusAddresses:[],token:'private_fixture_taxjar_token'};
 await store.save('customer',a.id,settings,'staff');await store.verified('customer',a.id,1);const before=await store.read('customer',a.id);
 const results=await Promise.allSettled([store.saveMappings('customer',a.id,{revision:0,upserts:[rule('unspsc','14111500')]},'admin'),store.saveMappings('customer',a.id,{revision:0,upserts:[rule('sku','Other')]},'admin')]);assert.equal(results.filter(row=>row.status==='fulfilled').length,1);assert.equal(results.find(row=>row.status==='rejected').reason.statusCode,409);
 const scoped=await store.listMappings('customer',a.id);assert.equal(scoped.items.length,1);assert.equal((await store.listMappings('customer',b.id)).items.length,0);assert.equal((await store.listMappings('native','organization-default/linq-usa')).items.length,0);assert.equal((await store.listMappings('provider','platform')).items.length,0);
 const after=await store.read('customer',a.id);assert.equal(after.revision,before.revision);assert.equal(String(after.verifiedAt),String(before.verifiedAt));assert.equal((await store.runtime('customer',a.id)).token,settings.token);
 await store.saveMappings('customer',a.id,{revision:1,upserts:[rule('sku','SKU-A',null),rule('unspsc','14111500')]},'admin');assert.equal((await store.listMappings('customer',a.id,{kind:'sku',search:'SKU',limit:1})).items[0].key,'SKU-A');
 let calls=0;const taxJar=createTaxJarService({store,client:{verify:async()=>({categories:[{code:'20010',name:'Clothing',description:'Fixture'}]}),calculate:async()=>{calls++;return {amountMinor:200,sandbox:true,environment:'sandbox',hasNexus:true,freightTaxable:true};}}});
 const account={provider:'ups',source:'shared',name:'UPS',enabled:true,allowed:true,configured:true,environment:'production',credentials:{clientId:'fixture'}},carriers={accounts:async()=>[account],quote:async()=>({rates:[{carrier:'UPS',service:'Ground',serviceCode:'03',amount:8,currency:'USD'}]})},service=require('../lib/shipping-services').createShippingService({store:shippingStore,carriers,taxJar});
 const request={from:address,to:address,packages:[{weight:1,length:9,width:7,height:7}],tax:{items:[item({sku:'SKU-A',unspsc:'14111500'})]}};
 const quote=await service.calculate(a,request,'fixture');assert.equal(quote.checkout.classification.decisions[0].source,'sku_override');assert.equal(quote.rates.length,1);assert.ok(!('taxContext' in quote));assert.equal(calls,1);
 await taxJar.saveMappings('customer',a.id,{revision:2,upserts:[rule('sku','SKU-A')]},'admin');const stale=await service.readQuote(a,quote.quoteId);assert.equal(stale.rates.length,1);assert.equal(stale.checkout.checkoutReady,false);assert.equal(stale.checkout.taxAmountMinor,null);assert.equal(stale.checkout.error.code,'tax_changed');
 const recalculated=await service.checkoutTotals(a,quote.quoteId,{rateId:quote.rates[0].id},'fixture');assert.equal(recalculated.classification.revision,3);assert.equal(recalculated.classification.decisions[0].productTaxCode,'20010');assert.equal(calls,2);
 const keyA=await shippingStore.createKey(a.id,{name:'Mapping A checkout'},'admin'),keyB=await shippingStore.createKey(b.id,{name:'Mapping B checkout'},'admin');
 const http=require('node:http'),handler=require('../lib/shipping-services-http').createShippingServicesHttp({store:shippingStore,service,carriers,taxJarStore:store,taxJar,env:{NODE_ENV:'test'},getStaffUser:async()=>null}),server=http.createServer((req,res)=>void handler(req,res,new URL(req.url,'http://'+req.headers.host)));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));const origin='http://127.0.0.1:'+server.address().port,base=origin+'/api/shipping-services';
 for(const [key,count] of [[keyA,2],[keyB,0]]){const response=await fetch(base+'/v1/tax/mappings',{headers:{authorization:'Bearer '+key.secret}});assert.equal(response.status,200);assert.equal((await response.json()).items.length,count);}
 const mutation=await fetch(base+'/v1/tax/mappings',{method:'PUT',headers:{authorization:'Bearer '+keyA.secret,'content-type':'application/json'},body:JSON.stringify({revision:3,deletes:[{kind:'sku',key:'SKU-A'}]})});assert.equal(mutation.status,404);assert.equal(await store.mappingRevision('customer',a.id),3);
 const foreign=await fetch(base+'/v1/tax/mappings?owner='+b.id,{headers:{authorization:'Bearer '+keyA.secret}});assert.equal(foreign.status,400);
 for(const role of ['admin','viewer']){const password='Mapping-Test-Only-12345',invite=await shippingStore.invite(a.id,{username:role+'@mapping.test',role},'staff');await shippingStore.acceptInvite({token:invite.token,password});const login=await fetch(base+'/portal/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({company:a.slug,username:role+'@mapping.test',password})}),session=await login.json(),cookie=login.headers.get('set-cookie').split(';')[0];
  const visible=await fetch(base+'/portal/taxjar/mappings',{headers:{cookie}});assert.equal((await visible.json()).canManage,role==='admin');
  const headers={origin,cookie,'x-shipping-csrf':session.csrfToken,'content-type':'application/json'},payload={revision:3,upserts:[rule('sku','SKU-B',null)]};
  const blocked=await fetch(base+'/portal/taxjar/mappings',{method:'PUT',headers:{...headers,origin:'https://foreign.invalid'},body:JSON.stringify(payload)});assert.equal(blocked.status,403);
  const saved=await fetch(base+'/portal/taxjar/mappings',{method:'PUT',headers,body:JSON.stringify(payload)});assert.equal(saved.status,role==='admin'?200:403);
  const resolved=await fetch(base+'/portal/taxjar/resolve',{method:'POST',headers,body:JSON.stringify({items:[item({sku:'SKU-A'})]})});assert.equal(resolved.status,200);assert.equal((await resolved.json()).decisions[0].source,'sku_override');
 }
 assert.equal((await store.listMappings('customer',a.id)).items.length,3);assert.equal((await store.listMappings('customer',b.id)).total,0);
 await store.save('provider','platform',settings,'staff');await store.saveMappings('provider','platform',{revision:0,upserts:[rule('sku','PROVIDER-ONLY',null)]},'staff');
 await store.save('customer',b.id,{...settings,source:'managed',token:undefined,nexusAddresses:[address]},'staff');
 const managedInput={cart:{items:[item({sku:'PROVIDER-ONLY'})]},from:address,to:address,shippingAmountMinor:800},beforeManaged=calls;
 const notInherited=await taxJar.calculate('customer',b.id,managedInput);assert.equal(notInherited.status,'review_required');assert.equal(notInherited.classification.decisions[0].source,'unmapped');assert.equal(calls,beforeManaged);
 await taxJar.saveMappings('customer',b.id,{revision:0,upserts:[rule('sku','PROVIDER-ONLY',null)]},'company-admin');const managed=await taxJar.calculate('customer',b.id,managedInput);assert.equal(managed.classification.decisions[0].source,'sku_override');assert.equal(calls,beforeManaged+1);
 assert.equal((await store.listMappings('customer',a.id,{search:'PROVIDER-ONLY'})).total,0);assert.equal((await store.listMappings('native','organization-default/linq-usa')).total,0);
 const requestId=crypto.randomUUID();await shippingStore.recordRequest({requestId,customerId:a.id,source:'api',operation:'tax',endpoint:'/v1/tax/resolve',method:'POST',statusCode:200,outcome:'success',durationMs:1,startedAt:Date.now(),taxClassification:{...recalculated.classification,token:'DO-NOT-LOG',items:[{unitAmountMinor:1500}],decisions:recalculated.classification.decisions.map(row=>({...row,token:'DO-NOT-LOG',unitAmountMinor:1500,line1:'DO-NOT-LOG'}))}});
 const report=await shippingStore.requests(a.id,new URLSearchParams()),logged=report.rows.find(row=>row.requestId===requestId);assert.equal(logged.taxClassification.decisions[0].source,'sku_override');assert.ok(!JSON.stringify(logged).includes('DO-NOT-LOG'));assert.ok(!JSON.stringify(logged).includes('unitAmountMinor'));assert.ok(!(await shippingStore.requests(b.id,new URLSearchParams())).rows.some(row=>row.requestId===requestId));
 assert.ok(report.rows.some(row=>row.endpoint==='/portal/taxjar/resolve' && row.taxClassification?.decisions[0].source==='sku_override'));
});

test('native mapping routes retain native scope, credentials permissions and same-origin protection',async()=>{
 const {createNativeTaxJarHttp}=require('../lib/taxjar-http');let result,writes=0;
 const handler=createNativeTaxJarHttp({store:{listMappings:async(workspace,owner)=>{assert.equal(workspace,'native');assert.equal(owner,'organization-default/linq-usa');return {revision:0,items:[]};}},service:{saveMappings:async(workspace,owner,input,actor)=>{assert.equal(workspace,'native');assert.equal(owner,'organization-default/linq-usa');assert.equal(actor,'staff');writes++;return {revision:1};},classify:async()=>({resolved:true})},parseBody:async()=>({revision:0,upserts:[rule('unspsc','14111500',null)]}),sendJson:(res,status,body)=>{result={status,body};},can:(user,area,permission)=>permission==='view' || user.admin,originFor:()=> 'https://dataplus.test'});
 const url=new URL('https://dataplus.test/api/taxjar/mappings'),request={method:'GET',headers:{}};
 await handler(request,{},url,{id:'viewer'});assert.equal(result.status,200);assert.equal(result.body.canManage,false);
 request.method='PUT';request.headers={origin:'https://dataplus.test','content-type':'application/json'};await handler(request,{},url,{id:'viewer'});assert.equal(result.status,403);assert.equal(writes,0);
 request.headers.origin='https://foreign.test';await handler(request,{},url,{id:'staff',admin:true});assert.equal(result.status,403);assert.equal(writes,0);
 request.headers.origin='https://dataplus.test';await handler(request,{},url,{id:'staff',admin:true});assert.equal(result.status,200);assert.equal(writes,1);
});
