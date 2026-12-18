const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createLabelVoids,verifiedRefund,mergeOutcome,publicVoid,blocksPrinting}=require('../lib/shipping-label-voids');
const {createLabelStore,createStandaloneLabels}=require('../lib/standalone-labels');
const {createVeeqoLabelRequest,createStandaloneLabelsHttp}=require('../lib/standalone-labels-http');
const {createShippingLabelCarriers,createShippingLabels,accountKey}=require('../lib/shipping-service-labels');
const {Pool}=require('pg');
const user={id:'void-test',name:'Void operator'},confirmed={confirmVoid:true,confirmUnused:true},pdf=Buffer.from('%PDF-1.4 unused fixture');
const purchased=id=>({id,status:'purchased',userId:user.id,createdBy:user.name,createdAt:new Date().toISOString(),trackingNumber:'1Z0123456789012345',remoteShipmentId:'original-remote',credentialKey:'original-account',rate:{provider:'veeqo',carrier:'UPS',service:'UPS Next Day Air',amount:8,currency:'USD'},shipment:{from:{country:'US'},to:{name:'Fixture recipient'}},labelContent:pdf.toString('base64')});
async function native(t,pool=null,cancel=async()=>({status:'voided',refundStatus:'pending',message:'Carrier accepted.'})){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'label-void-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const store=createLabelStore({getPool:()=>pool,directory}),id=crypto.randomUUID();await store.save('purchase',purchased(id),true);
 const calls=[],provider={id:'veeqo',enabled:false,connected:true,credentialKey:'original-account',voidTransport:{cancel:async record=>{calls.push(record);return cancel(record);}}};
 const service=createStandaloneLabels({store,context:async()=>({providers:[provider]})});return {store,id,service,calls,provider};
}
test('native voids submit once despite competing requests, persist in history and block cached printing',async t=>{
 const f=await native(t);const results=await Promise.all([f.service.voidLabel(f.id,confirmed,user),f.service.voidLabel(f.id,confirmed,user)]);
 assert.equal(f.calls.length,1);assert.ok(results.some(row=>row.status==='voided'));
 const restarted=createStandaloneLabels({store:f.store,context:async()=>({providers:[f.provider]})});await restarted.voidLabel(f.id,confirmed,user);assert.equal(f.calls.length,1);
 const row=(await f.store.list()).labels[0];assert.equal(row.cancellation.status,'voided');assert.equal(row.cancellation.refundStatus,'pending');assert.equal(row.labelReady,false);assert.equal(row.labelUrl,'');assert.equal(row.canVoid,false);
 assert.ok(!JSON.stringify(row).includes('original-account'));assert.ok(!JSON.stringify(row).includes('original-remote'));
 await assert.rejects(restarted.file(f.id,user),/void request/);assert.equal((await restarted.recover(f.id,user)).labelReady,false);
});
test('an interrupted cancellation is never replayed and a rejected cancellation does not imply a refund',async t=>{
 const f=await native(t,null,async()=>{throw Error('uncertain carrier response');});assert.equal((await f.service.voidLabel(f.id,confirmed,user)).status,'unknown');
 await f.service.voidLabel(f.id,confirmed,user);await f.service.refreshVoid(f.id,user);assert.equal(f.calls.length,1);assert.equal((await f.store.get('void',f.id)).refundStatus,'unknown');
 const g=await native(t,null,async()=>{throw Object.assign(Error('refused'),{carrierRejected:true});});assert.equal((await g.service.voidLabel(g.id,confirmed,user)).status,'rejected');assert.equal((await g.store.list()).labels[0].labelReady,true);
});
test('void confirmation, original account identity and unsupported carrier checks happen before a mutation',async t=>{
 const f=await native(t);
 for(const input of [{confirmVoid:true},{...confirmed,amountMinor:800},{...confirmed,confirmUnused:false}])await assert.rejects(f.service.voidLabel(f.id,input,user));
 f.provider.credentialKey='different-account';await assert.rejects(f.service.voidLabel(f.id,confirmed,user),/connection changed/);assert.equal(await f.store.get('void',f.id),null);
 f.provider.credentialKey='original-account';delete f.provider.voidTransport;await assert.rejects(f.service.voidLabel(f.id,confirmed,user),/original carrier account/);assert.equal(f.calls.length,0);
});
test('verified refunds support partials, exact idempotency and immutable evidence without exposing carrier costs to customers',()=>{
 const initial={attemptId:'one',status:'voided',refundStatus:'pending'},input={amountMinor:300,reference:'refund-line-1',note:'Verified payment statement line',confirmVerified:true};
 for(const amount of [undefined,NaN,-1,0,1.5])assert.throws(()=>verifiedRefund(initial,input,amount,'staff'),/original carrier postage/);
 const partial=verifiedRefund(initial,input,800,'staff');assert.equal(partial.refundStatus,'partially_refunded');assert.equal(verifiedRefund(partial,input,800,'staff'),partial);
 assert.throws(()=>verifiedRefund(partial,{...input,amountMinor:301},800,'staff'),/different details/);
 const full=verifiedRefund(partial,{...input,amountMinor:500,reference:'refund-line-2'},800,'staff');assert.equal(full.refundStatus,'refunded');assert.equal(full.refundedMinor,800);
 assert.throws(()=>verifiedRefund(full,{...input,amountMinor:1,reference:'extra'},800,'staff'),/exceed/);
 assert.equal(mergeOutcome(full,{...initial,status:'unknown'}).refundStatus,'refunded');assert.equal(blocksPrinting(full),true);
 assert.ok(!Object.hasOwn(publicVoid(full),'refundedMinor'));assert.ok(!Object.hasOwn(publicVoid(full),'refunds'));assert.equal(publicVoid(full,true).refunds.length,2);
});
test('Veeqo cancellation requires its official DELETE endpoint and handles documented 204 without parsing JSON',async()=>{
 const calls=[],request=createVeeqoLabelRequest(()=>({enabled:true,baseUrl:'https://api.veeqo.com',apiKey:'private-fixture'}),async(url,options)=>{calls.push({url,options});return new Response(null,{status:204});});
 assert.deepEqual(await request('/shipping/api/v1/shipments/original-remote',{method:'DELETE'}),{cancelled:true});assert.equal(calls[0].url,'https://api.veeqo.com/shipping/api/v1/shipments/original-remote');assert.equal(calls[0].options.method,'DELETE');assert.equal(calls[0].options.redirect,'error');
 const adapter=createShippingLabelCarriers({fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(null,{status:204});}}),account={provider:'veeqo',credentials:{apiKey:'fixture'}};
 const result=await adapter.cancellation(account).cancel({remoteShipmentId:'original-remote'});assert.equal(result.refundStatus,'pending');assert.equal(result.status,'voided');
 assert.ok(calls.every(call=>call.options.method==='DELETE'));
});
test('USPS cancellation uses tracking and payment authorization, never the create or reprint endpoint',async()=>{
 const usps=require('../lib/usps-api'),runtime={environment:'production',clientId:crypto.randomUUID(),clientSecret:'fixture',crid:'12345678',mid:'123456',accountType:'EPS',accountNumber:'1234567890',lastTokenScope:'labels payments'},calls=[];
 let refund=false;const client=require('../lib/usps-labels-purchase').createUspsLabelClient({env:{USPS_API_ENABLED:'true'},runtime,api:{config:usps.config,accessToken:async()=> 'oauth-fixture'},fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify(url.includes('/payments/')?{paymentAuthorizationToken:'payment-fixture'}:refund?{disputeId:'USPS-REFUND-REVIEW'}:{trackingNumber:'9400000000000000000000',status:'CANCELED'}));}});
 const record={trackingNumber:'9400000000000000000000',shipment:{uspsOptions:{priceType:'COMMERCIAL'}}};assert.equal((await client.cancel(record)).status,'voided');refund=true;const second=await client.cancel(record);assert.equal(second.status,'pending');assert.equal(second.reference,'USPS-REFUND-REVIEW');
 const deletions=calls.filter(call=>call.options.method==='DELETE');assert.equal(deletions.length,2);assert.equal(deletions[0].url,'https://apis.usps.com/labels/v3/label/9400000000000000000000');assert.equal(deletions[0].options.body,undefined);assert.equal(deletions[0].options.headers['X-Payment-Authorization-Token'],'payment-fixture');assert.ok(!('X-Idempotency-Key' in deletions[0].options.headers));
});
test('FedEx cancellation preserves its original account and uses PUT without claiming a refund was paid',async()=>{
 const calls=[],adapter=createShippingLabelCarriers({fedex:{accessToken:async()=> 'fixture'},fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({output:{cancelledShipment:true}}));}});
 const result=await adapter.cancellation({provider:'fedex',credentials:{accountNumber:'123456789'}}).cancel({trackingNumber:'794000000001',shipment:{from:{country:'US'}}});
 assert.equal(result.status,'voided');assert.equal(result.refundStatus,'pending');assert.equal(calls[0].url,'https://apis.fedex.com/ship/v1/shipments/cancel');assert.equal(calls[0].options.method,'PUT');assert.deepEqual(JSON.parse(calls[0].options.body),{accountNumber:{value:'123456789'},trackingNumber:'794000000001',senderCountryCode:'US',deletionControl:'DELETE_ALL_PACKAGES'});
});
test('UPS validates its cancellation response and never retries the authenticated DELETE',async t=>{
 const original=global.fetch,calls=[];t.after(()=>{global.fetch=original;});global.fetch=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify(String(url).includes('/oauth/')?{access_token:'fixture',expires_in:3600}:{VoidShipmentResponse:{Response:{ResponseStatus:{Code:'1'}},SummaryResult:{Status:{Code:'1'}}}}));};
 const result=await require('../lib/ups-rating').voidShipment({trackingNumber:'1Z0123456789012345'},{UPS_RATING_ENABLED:'true'},{environment:'production',clientId:crypto.randomUUID(),clientSecret:'fixture',accountNumber:'123456'});
 assert.equal(result.status,'voided');assert.equal(result.refundStatus,'pending');const deletion=calls.filter(call=>call.options.method==='DELETE');assert.equal(deletion.length,1);assert.equal(deletion[0].url,'https://onlinetools.ups.com/api/shipments/v2409/void/cancel/1Z0123456789012345');
});
test('native cancellation HTTP checks permissions, origin and JSON before the carrier can be called',async()=>{
 let calls=0,parses=0;const id=crypto.randomUUID(),handler=createStandaloneLabelsHttp({originFor:()=> 'https://local.test',can:(user,area,action)=>area==='fulfillment'?Boolean(user.edit):action==='labels' && Boolean(user.buy),service:{voidLabel:async()=>{calls++;return {status:'voided'};},recordRefund:async()=>{calls++;return {}; }},parseBody:async()=>{parses++;return confirmed;},sendJson:(res,status,value)=>Object.assign(res,{status,value})});
 async function call(action,user,extra={}){const res={};await handler({method:'POST',headers:{origin:'https://local.test','content-type':'application/json',...extra}},res,new URL('https://local.test/api/shipping-labels/'+id+'/'+action),user);return res;}
 assert.equal((await call('void',{})).status,403);assert.equal((await call('void',{buy:true},{origin:'https://other.test'})).status,403);assert.equal((await call('void',{buy:true},{'content-type':'text/plain'})).status,415);assert.equal(parses,0);assert.equal(calls,0);
 assert.equal((await call('void',{buy:true})).status,200);assert.equal((await call('refund',{buy:true})).status,403);assert.equal((await call('refund',{edit:true})).status,200);
});

const connectionString=process.env.COMPANY_TEST_DATABASE_URL;
test('PostgreSQL native and customer voids isolate owners, preserve refunds across refreshes and post exact credits once',{skip:!connectionString},async t=>{
 const url=new URL(connectionString);assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_company_test'),'Use an isolated local _company_test database.');
 const schema='label_void_'+crypto.randomBytes(6).toString('hex'),admin=new Pool({connectionString});await admin.query('CREATE SCHEMA '+schema);const pool=new Pool({connectionString,options:'-c search_path='+schema});t.after(async()=>{await pool.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();});
 const n=await native(t,pool);await Promise.all([n.service.voidLabel(n.id,confirmed,user),n.service.voidLabel(n.id,confirmed,user)]);assert.equal(n.calls.length,1);
 const proof={amountMinor:300,reference:'native-refund-1',note:'Verified UPS payment statement',confirmVerified:true};
 await Promise.all([n.service.recordRefund(n.id,proof,user),n.service.refreshVoid(n.id,user)]);assert.equal((await n.store.get('void',n.id)).refundedMinor,300);
 await n.service.recordRefund(n.id,proof,user);assert.equal((await n.store.get('void',n.id)).refunds.length,1);
 const external=crypto.randomUUID();await n.store.save('purchase',purchased(external),true);await n.service.recordRefund(external,{...proof,reference:'external-carrier-refund'},user);assert.equal((await n.store.get('void',external)).external,true);assert.equal((await n.store.get('purchase',external)).cancellation.refundedMinor,300);
 const wrong=crypto.randomUUID();await pool.query("INSERT INTO shipping_label_documents(tenant_id,company_id,kind,id,data) VALUES('other-tenant','other-company','purchase',$1,$2)",[wrong,purchased(wrong)]);assert.equal(await n.store.get('purchase',wrong),null);
 const store=require('../lib/shipping-services-store').createShippingServiceStore({getPool:()=>pool,env:{DATAPLUS_CREDENTIALS_ENCRYPTION_KEY:'22'.repeat(32)}}),commerce=require('../lib/shipping-service-commerce-store').createShippingCommerceStore({getPool:()=>pool,store});
 const a=await store.createCustomer({name:'Refund A',slug:'refund-a',sharedProviders:['veeqo']},'staff'),b=await store.createCustomer({name:'Refund B',slug:'refund-b',sharedProviders:[]},'staff');await commerce.init();
 const account={provider:'veeqo',source:'shared',environment:'production',allowed:true,configured:true,enabled:false,credentials:{apiKey:'original-fixture'}},calls=[];
 const labels=createShippingLabels({store,commerce,carriers:{accounts:async()=>[account]},labelCarriers:{cancellation:()=>({cancel:async record=>{calls.push(record);return {status:'voided',refundStatus:'pending',message:'Carrier cancelled.'};}})}});
 async function seed(customer,source='shared',postage=800){const id=crypto.randomUUID(),data={provider:'veeqo',accountSource:source,accountFingerprint:accountKey({...account,source}),trackingNumber:'1Z0123456789012345',remoteShipmentId:'bound-'+id,shipment:{from:{country:'US'}},rate:{carrier:'UPS',service:'Ground',carrierAmountMinor:800},pricing:{customerDebitMinor:postage+200,serviceFeeMinor:200},currency:'USD'};await pool.query("INSERT INTO shipping_service_label_purchases(id,customer_id,quote_id,rate_id,request_key,request_hash,status,data) VALUES($1,$2,$3,$4,$5,'fixture','purchased',$6)",[id,customer.id,crypto.randomUUID(),crypto.randomUUID(),'seed-'+id,data]);await pool.query("INSERT INTO shipping_service_ledger(id,customer_id,reference,kind,amount_minor,note,actor,purchase_id) VALUES($1,$2,$3,'label',-$4::bigint,'fixture','staff',$5)",[crypto.randomUUID(),customer.id,'label:'+id,postage+200,id]);return id;}
 const id=await seed(a);await assert.rejects(labels.voidLabel(b,id,confirmed,'other'),error=>error.statusCode===404);assert.equal(calls.length,0);
 await Promise.all([labels.voidLabel(a,id,confirmed,'staff'),labels.voidLabel(a,id,confirmed,'staff')]);assert.equal(calls.length,1);assert.equal(calls[0].remoteShipmentId,'bound-'+id);assert.equal((await commerce.balance(a.id)).balanceMinor,-1000);
 const receipt={...proof,reference:'customer-refund-1'};await Promise.all([labels.recordRefund(a,id,receipt,'staff'),labels.refreshVoid(a,id)]);await labels.recordRefund(a,id,receipt,'staff');assert.equal((await commerce.balance(a.id)).balanceMinor,-700);
 await labels.recordRefund(a,id,{...receipt,amountMinor:500,reference:'customer-refund-2'},'staff');assert.equal((await commerce.balance(a.id)).balanceMinor,-200);const row=await labels.get(a,id);assert.equal(row.cancellation.refundStatus,'refunded');assert.equal(row.cancellation.customerCreditMinor,800);assert.ok(!Object.hasOwn(row.cancellation,'refundedMinor'));await assert.rejects(labels.file(a,id),/void request/);
 await assert.rejects(labels.recordRefund(a,id,{...receipt,amountMinor:1,reference:'over-refund'},'staff'),/exceed/);
 const unpaid=await seed(a);await pool.query("UPDATE shipping_service_label_purchases SET status='needs_review' WHERE customer_id=$1 AND id=$2",[a.id,unpaid]);const unpaidBalance=(await commerce.balance(a.id)).balanceMinor;await assert.rejects(labels.recordRefund(a,unpaid,{...receipt,reference:'not-purchased'},'staff'),/completed label purchase/);await assert.rejects(commerce.recordRefund(a.id,unpaid,{...receipt,reference:'not-purchased-direct'},'staff'),/completed label purchase/);assert.equal((await commerce.balance(a.id)).balanceMinor,unpaidBalance);
 const duplicate=await seed(a);await labels.voidLabel(a,duplicate,confirmed,'staff');await assert.rejects(labels.recordRefund(a,duplicate,receipt,'staff'),/already recorded/);
 account.source='own';const own=await seed(b,'own',0);await labels.voidLabel(b,own,confirmed,'staff');await labels.recordRefund(b,own,{...receipt,amountMinor:800},'staff');assert.equal((await commerce.balance(b.id)).balanceMinor,-200);assert.equal((await labels.get(b,own)).cancellation.customerCreditMinor,0);
 const readKey=await store.createKey(a.id,{name:'Checkout only'},'staff'),voidKey=await store.createKey(a.id,{name:'Label management',allowLabelVoids:true},'staff');assert.ok(!readKey.scopes.includes('labels:void'));assert.ok(voidKey.scopes.includes('labels:void'));assert.ok(!voidKey.scopes.includes('labels:purchase'));
 account.source='shared';const sponsored=await seed(a,'shared',0);await labels.voidLabel(a,sponsored,confirmed,'staff');const before=(await commerce.balance(a.id)).balanceMinor;await labels.recordRefund(a,sponsored,{...receipt,reference:'sponsored-refund',amountMinor:800},'staff');assert.equal((await commerce.balance(a.id)).balanceMinor,before);
 const legacy=await seed(a);await pool.query("UPDATE shipping_service_label_purchases SET data=(data - 'accountFingerprint') || jsonb_build_object('connectionFingerprint',$3::text) WHERE customer_id=$1 AND id=$2",[a.id,legacy,crypto.createHash('sha256').update(JSON.stringify([[account.provider,account.source,account.revision,account.enabled,account.allowed,account.credentials]])).digest('hex')]);await labels.voidLabel(a,legacy,confirmed,'staff');assert.equal((await labels.get(a,legacy)).cancellation.status,'voided');
 const linked=await seed(a);await commerce.postAdjustment(a.id,linked,{amountMinor:200,reference:'legacy-payment',note:'Previously verified carrier refund',confirmVerified:true},'staff');const priorBalance=(await commerce.balance(a.id)).balanceMinor;await labels.recordRefund(a,linked,{amountMinor:200,reference:'legacy-payment',note:'Reconciled legacy refund receipt',confirmVerified:true},'staff');assert.equal((await commerce.balance(a.id)).balanceMinor,priorBalance);assert.equal((await labels.get(a,linked)).cancellation.source,'carrier_account');await labels.recordRefund(a,linked,{...receipt,reference:'remaining-refund',amountMinor:600},'staff');assert.equal((await commerce.balance(a.id)).balanceMinor,priorBalance+600);
 const http=require('node:http'),handler=require('../lib/shipping-services-http').createShippingServicesHttp({store,commerce,labels,env:{NODE_ENV:'test'},getStaffUser:async req=>req.headers['x-fixture-staff']==='yes'?{id:'staff',isMasterAdmin:true}:null});
 const server=http.createServer((req,res)=>void handler(req,res,new URL(req.url,'http://'+req.headers.host)));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port,endpoint=origin+'/api/shipping-services';
 async function post(route,secret,input=confirmed,headers={}){return fetch(endpoint+route,{method:'POST',headers:{authorization:'Bearer '+secret,'content-type':'application/json',origin,...headers},body:JSON.stringify(input)});}
 const apiLabel=await seed(a);const beforeCalls=calls.length;
 assert.equal((await post('/v1/labels/'+apiLabel+'/void',readKey.secret)).status,403);assert.equal(calls.length,beforeCalls);
 const otherKey=await store.createKey(b.id,{name:'Other company void key',allowLabelVoids:true},'staff');assert.equal((await post('/v1/labels/'+apiLabel+'/void',otherKey.secret)).status,404);assert.equal(calls.length,beforeCalls);
 assert.equal((await post('/v1/labels/'+apiLabel+'/void',voidKey.secret,{...confirmed,refundStatus:'refunded'})).status,400);assert.equal(calls.length,beforeCalls);
 const response=await post('/v1/labels/'+apiLabel+'/void',voidKey.secret);assert.equal(response.status,200);assert.equal((await response.json()).cancellation.refundStatus,'pending');assert.equal(calls.length,beforeCalls+1);
 assert.equal((await post('/v1/labels/'+apiLabel+'/void',voidKey.secret)).status,200);assert.equal(calls.length,beforeCalls+1);
 assert.equal((await post('/portal/labels/'+apiLabel+'/void',voidKey.secret)).status,401);
 assert.equal((await post('/admin/customers/'+a.id+'/labels/'+apiLabel+'/refund',voidKey.secret)).status,401);
 const refundInput={...receipt,amountMinor:100,reference:'staff-verified-refund'};
 assert.equal((await post('/admin/customers/'+a.id+'/labels/'+apiLabel+'/refund','',refundInput,{'x-fixture-staff':'yes',origin:'https://foreign.invalid'})).status,403);
 const staffRefund=await post('/admin/customers/'+a.id+'/labels/'+apiLabel+'/refund','',refundInput,{'x-fixture-staff':'yes'});assert.equal(staffRefund.status,200);const verified=(await staffRefund.json()).cancellation;assert.equal(verified.customerCreditMinor,100);assert.equal(verified.refundedMinor,100);assert.equal(verified.refunds[0].reference,refundInput.reference);
});
