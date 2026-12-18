const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),http=require('node:http');
const {postmanCollection,postmanEnvironment}=require('../lib/shipping-service-postman');
const {createShippingServicesHttp}=require('../lib/shipping-services-http');
const {createShippingDocuments}=require('../lib/shipping-services-docs');
const base='https://shipping.example.test';
const collection=()=>postmanCollection(base);
const purchase=()=>collection().item[1].item.find(item=>item.request.method==='POST');
function runGuard(values={},execution=true){
 const environment=new Map(Object.entries(values)),local=new Map(),state={skipped:false,body:JSON.parse(purchase().request.body.raw)};
 const context={pm:{environment:{get:key=>environment.get(key),set:(key,value)=>environment.set(key,value)},variables:{get:key=>local.has(key)?local.get(key):environment.get(key),set:(key,value)=>local.set(key,value),replaceIn:()=> '11111111-1111-4111-8111-111111111111'},request:{body:{update:value=>{state.body=JSON.parse(value);}}},...(execution?{execution:{skipRequest:()=>{state.skipped=true;}}}:{})}};
 try{vm.runInNewContext(purchase().event.find(event=>event.listen==='prerequest').script.exec.join('\n'),context);}catch(error){state.error=error.message;}
 return {...state,environment};
}
test('Postman separates checkout and label authentication and exports empty secret values',()=>{
 const document=collection(),env=postmanEnvironment(base);
 assert.equal(document.info.schema,'https://schema.getpostman.com/json/collection/v2.1.0/collection.json');
 assert.equal(document.item[0].auth.bearer[0].value,'{{checkoutApiKey}}');assert.equal(document.item[1].auth.bearer[0].value,'{{labelApiKey}}');
 for(const key of ['checkoutApiKey','labelApiKey'])assert.deepEqual(env.values.find(value=>value.key===key),{key,value:'',type:'secret',enabled:true});
 assert.equal(env.values.find(value=>value.key==='allowPaidLabelPurchase').value,'false');
 assert.equal(JSON.parse(purchase().request.body.raw).confirmPurchase,false);
 assert.ok(document.item[0].item.every(item=>!item.request.url.includes('/labels')));
});
test('Postman paid example skips by default and remains unconfirmed without script support',()=>{
 const guarded=runGuard();assert.equal(guarded.skipped,true);assert.equal(guarded.body.confirmPurchase,false);
 const legacy=runGuard({},false);assert.equal(legacy.body.confirmPurchase,false);assert.match(legacy.error,/skipped/);
 const missing=runGuard({allowPaidLabelPurchase:'true'});assert.equal(missing.skipped,true);assert.equal(missing.body.confirmPurchase,false);
 const unsupported=runGuard({allowPaidLabelPurchase:'true'},false);assert.equal(unsupported.body.confirmPurchase,false);
});
test('explicit Postman purchase consumes opt-in and preserves idempotency for the same purchase',()=>{
 const values={allowPaidLabelPurchase:'true',quoteId:'22222222-2222-4222-8222-222222222222',rateId:'33333333-3333-4333-8333-333333333333',labelApiKey:'local-fixture-key'};
 const first=runGuard(values);assert.equal(first.error,undefined);assert.equal(first.body.confirmPurchase,true);assert.equal(first.environment.get('allowPaidLabelPurchase'),'false');
 const again=runGuard(Object.fromEntries(first.environment));assert.equal(again.skipped,true);assert.equal(again.body.confirmPurchase,false);
 const deliberate=runGuard({...Object.fromEntries(first.environment),allowPaidLabelPurchase:'true'});assert.equal(deliberate.body.idempotencyKey,first.body.idempotencyKey);
 const invalid=runGuard({...values,purchaseIdempotencyKey:'bad'});assert.equal(invalid.skipped,true);assert.equal(invalid.body.confirmPurchase,false);
});
test('public downloads require no user/key lookup and never accept credentials from query parameters',async t=>{
 const store={releases:async()=>[]},handler=createShippingServicesHttp({store,documents:createShippingDocuments(store),getStaffUser:async()=>{throw Error('No staff lookup for docs');},publicOrigin:base});
 const server=http.createServer(async(req,res)=>{if(!await handler(req,res,new URL(req.url,base))){res.writeHead(404);res.end();}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 for(const [path,filename] of [['postman.json','dataplus-shipping.postman_collection.json'],['postman-environment.json','dataplus-shipping.postman_environment.json']]){
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/shipping-services/docs/'+path+'?apiKey=DO-NOT-EXPORT');assert.equal(response.status,200);assert.ok(response.headers.get('content-disposition').includes(filename));
  const text=await response.text();assert.ok(!text.includes('DO-NOT-EXPORT'));assert.ok(text.includes(base));
 }
 const document=createShippingDocuments(store).openapi(base);assert.ok(document.paths['/rates'].post.requestBody.content['application/json'].examples.fullAddress.value.packages.length);assert.equal(Object.keys(document.paths).length,7);
 for(const path of ['/tax/categories','/tax/mappings','/tax/resolve']){const operation=document.paths[path][path.endsWith('resolve')?'post':'get'];assert.deepEqual(operation.security,[{ShippingApiKey:[]}]);assert.ok(!document.paths[path].put);}
 assert.equal(document.components.schemas.TaxCart.properties.items.items.properties.unspsc.pattern,'^\\d{8}$');assert.ok(document.components.schemas.CheckoutTotals.properties.status.enum.includes('review_required'));
 const calls=collection().item[0].item;assert.ok(calls.some(row=>row.request.url.endsWith('/tax/resolve')));assert.equal(JSON.parse(calls.find(row=>row.name==='Shipping and tax with catalog UNSPSC').request.body.raw).tax.items[0].unspsc,'14111500');
});
