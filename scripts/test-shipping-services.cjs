const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),http=require('node:http'),fs=require('node:fs');
const {Pool}=require('pg');
const {createShippingServiceStore,hash}=require('../lib/shipping-services-store');
const {createShippingCarriers}=require('../lib/shipping-services-carriers');
const {createShippingService,normalizeQuote}=require('../lib/shipping-services');
const {createShippingServicesHttp}=require('../lib/shipping-services-http');
const {createShippingDocuments,openapi}=require('../lib/shipping-services-docs');
const fedex=require('../lib/fedex-rates');
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/New_York'});
const origin={line1:'388 South Ave',city:'Staten Island',state:'NY',postalCode:'10303',country:'US'};
const destination={line1:'350 5th Ave',city:'New York',state:'NY',postalCode:'10118',country:'US'};
const input=()=>({from:origin,to:destination,packages:[{weight:1,length:9.5,width:7,height:7}],shipDate:today()});
test('calculation schema rejects company/price/purchase injection and incomplete parcels',()=>{
 assert.throws(()=>normalizeQuote({...input(),customerId:crypto.randomUUID()}),/Unsupported/);
 assert.throws(()=>normalizeQuote({...input(),confirmPurchase:true}),/Unsupported/);
 assert.throws(()=>normalizeQuote({...input(),packages:[{weight:1}]}),/positive package/);
 assert.throws(()=>normalizeQuote({...input(),to:{...destination,country:'CA'}}),/domestic US/);
 assert.equal(normalizeQuote(input()).packages.length,1);
 const schema=openapi('https://example.test');assert.deepEqual(Object.keys(schema.paths),['/rates','/addresses/verify','/quotes/{quoteId}','/tax/categories','/tax/mappings','/tax/resolve','/quotes/{quoteId}/tax']);
 assert.ok(!JSON.stringify(schema.paths).includes('purchase'));
});
test('FedEx uses only OAuth and rate endpoints with all cartons, no label/pickup API',async()=>{
 const calls=[],credentials={clientId:'fixture-fedex-'+crypto.randomUUID(),clientSecret:'fixture-secret',accountNumber:'111111111',environment:'test'};
 const fetchImpl=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify(url.endsWith('/oauth/token')?{access_token:'fake-token',expires_in:3600}:{output:{rateReplyDetails:[{serviceType:'FEDEX_GROUND',serviceName:'FedEx Ground',ratedShipmentDetails:[{rateType:'PAYOR_ACCOUNT_SHIPMENT',totalNetCharge:12.34,currency:'USD'}]}]}}),{headers:{'content-type':'application/json'}});};
 const shipment={from:origin,to:destination,shipDate:today(),packages:[{weight:1,length:9.5,width:7,height:7},{weight:2,length:10,width:8,height:4}]};
 const result=await fedex.quote(shipment,credentials,fetchImpl);assert.equal(result.rates[0].amount,12.34);assert.equal(calls.length,2);assert.match(calls[1].url,/apis-sandbox\.fedex\.com\/rate\/v1\/rates\/quotes$/);
 const body=JSON.parse(calls[1].options.body);assert.equal(body.requestedShipment.requestedPackageLineItems.length,2);assert.equal(body.requestedShipment.totalPackageCount,2);assert.equal(calls[1].options.redirect,'error');
});
test('customer carrier credentials never fall back to global env or another account',async()=>{
 const calls=[],store={accounts:async customerId=>customerId==='a'?[{provider:'ups',source:'own',enabled:true,revision:1,credentials:{clientId:'own-a',clientSecret:'secret-a',accountNumber:'A'}}]:[]};
 const carriers=createShippingCarriers({store,env:{UPS_CLIENT_ID:'GLOBAL-PRIVATE',UPS_CLIENT_SECRET:'GLOBAL-SECRET',UPS_ACCOUNT_NUMBER:'GLOBAL'},sharedCredentials:async()=>({ups:{clientId:'shared',clientSecret:'shared-secret',accountNumber:'S'}}),ups:{shopRates:async(_input,env,runtime)=>{calls.push({env,runtime});return{rates:[]};},config:(_env,runtime)=>({configured:Boolean(runtime.clientId)})}});
 const a={id:'a',sharedProviders:[]},b={id:'b',sharedProviders:[]};
 const account=(await carriers.accounts(a)).find(a=>a.provider==='ups');await carriers.quote(account,{...normalizeQuote(input()),reference:'fixture'});
 assert.equal(calls[0].runtime.clientId,'own-a');assert.equal(calls[0].env.UPS_CLIENT_ID,undefined);
 const other=(await carriers.accounts(b)).find(a=>a.provider==='ups');assert.equal(other.configured,false);assert.deepEqual(other.credentials,{});
 const publicAccounts=await carriers.publicAccounts(a);assert.ok(!JSON.stringify(publicAccounts).includes('secret-a'));assert.ok(!Object.hasOwn(publicAccounts[0],'credentials'));
});
test('UPS rates include every packed carton and preserve the account-specific total',async t=>{
 const previous=global.fetch,calls=[];t.after(()=>{global.fetch=previous;});
 global.fetch=async(url,options)=>{calls.push({url:String(url),options});return new Response(JSON.stringify(String(url).includes('/oauth/token')?{access_token:'fixture-token',expires_in:3600}:{RateResponse:{RatedShipment:[{Service:{Code:'03',Description:'UPS Ground'},NegotiatedRateCharges:{TotalCharge:{MonetaryValue:'11.25',CurrencyCode:'USD'}}}]}}),{headers:{'content-type':'application/json'}});};
 const first={weight:1,length:9.5,width:7,height:7,weightUnit:'lb',dimensionUnit:'in'},second={...first,weight:2,length:12};
 const result=await require('../lib/ups-rating').shopRates({from:origin,to:destination,package:first,packages:[first,second]}, {},{clientId:'multi-'+crypto.randomUUID(),clientSecret:'fixture-secret',accountNumber:'FIXTURE',environment:'production'});
 const request=calls.find(call=>call.url.includes('/api/rating/'));const packages=JSON.parse(request.options.body).RateRequest.Shipment.Package;
 assert.equal(packages.length,2);assert.equal(packages[1].PackageWeight.Weight,'2');assert.equal(packages[1].Dimensions.Length,'12');assert.equal(result.rates[0].amount,11.25);
});

test('Veeqo totals complete per-parcel services without mixing carrier account types or options',async()=>{
 const calls=[],expiry=['2027-01-01T12:15:00Z','2027-01-01T12:10:00Z'];
 const row=(service,amount,own=false,options=[])=>({rate_id:service+'-'+calls.length,remote_shipment_id:'private-'+calls.length,service_carrier:'ups',service_name:service,total_charge:{value:amount,unit:'USD'},own_account:own,shipping_service_options:options});
 const fetchImpl=async(url,options)=>{
  const body=JSON.parse(options.body);calls.push({url,body,redirect:options.redirect});const first=calls.length===1;
  const quotes=first?[row('UPS Ground',4.11),row('First parcel only',5),row('Own account only',6,true),row('Changed option',4,false,[{key:'signature',type:'select',values:[{value:'yes'}]}])]:[row('UPS Ground',6.07),row('Second parcel only',5),row('Own account only',6,false),row('Changed option',4,false,[{key:'signature',type:'select',values:[{value:'no'}]}])];
  return new Response(JSON.stringify({quotes,expires_at:expiry[first?0:1],unavailable_quotes:[{}]}));
 };
 const carriers=createShippingCarriers({store:{accounts:async()=>[]},sharedCredentials:async()=>({}),fetchImpl});
 const account={provider:'veeqo',allowed:true,configured:true,enabled:true,credentials:{apiKey:'fixture-private-key'}};
 const shipment=normalizeQuote({...input(),packages:[input().packages[0],{weight:2,length:12,width:8,height:4}]});
 const result=await carriers.quote(account,shipment);assert.equal(calls.length,2);assert.ok(calls.every(call=>call.url==='https://api.veeqo.com/shipping/api/v1/rates' && call.body.parcels.length===1 && call.redirect==='error'));
 assert.equal(calls[1].body.parcels[0].weight,2);assert.equal(result.rates.length,1);assert.equal(result.rates[0].service,'UPS Ground');assert.equal(result.rates[0].amount,10.18);assert.match(result.rates[0].warning,/independently rated/);assert.equal(result.expiresAt,new Date(expiry[1]).toISOString());assert.equal(result.unavailableCount,2);
});

test('Veeqo returns no partial total when a carton has no matching service or fails',async()=>{
 let count=0,fail=false;
 const fetchImpl=async()=>{const first=count++%2===0;if(!first && fail)return new Response('{}',{status:400});return new Response(JSON.stringify({quotes:first?[{rate_id:'fixture',remote_shipment_id:'private',service_carrier:'ups',service_name:'Ground',total_charge:5}]:[]}));};
 const carriers=createShippingCarriers({store:{accounts:async()=>[]},sharedCredentials:async()=>({}),fetchImpl});
 const account={provider:'veeqo',allowed:true,configured:true,enabled:true,credentials:{apiKey:'fixture-private-key'}},shipment=normalizeQuote({...input(),packages:[input().packages[0],input().packages[0]]});
 assert.deepEqual((await carriers.quote(account,shipment)).rates,[]);fail=true;await assert.rejects(carriers.quote(account,shipment),/HTTP 400/);
});

test('Echo quote includes residential pickup and liftgate charges without booking',async()=>{
 let payload;
 const carriers=createShippingCarriers({store:{accounts:async()=>[]},sharedCredentials:async()=>({}),echo:{quoteLtl:async input=>{payload=input;return{Rates:[]};}}});
 const shipment=normalizeQuote({...input(),packages:[{weight:150,length:48,width:40,height:36}],freight:{class:'70',pallets:1,originResidential:true,originLiftgate:true,residential:false}});
 await carriers.quote({provider:'echosync',allowed:true,configured:true,enabled:true,credentials:{shipperUsername:'fixture',shipperApiKey:'fixture'}},shipment);
 assert.equal(payload.OriginType,'RESIDENTIAL');assert.equal(payload.OriginAccessorials,'RESIDENTIALPICKUP,LIFTGATEREQUIRED');assert.equal(payload.DestinationType,'BUSINESS');assert.equal(payload.DestinationAccessorials,undefined);
});
test('React portal has a separate root and DataPlus settings includes customer-user management',()=>{
 const app=fs.readFileSync(require.resolve('../web/src/App.tsx'),'utf8'),server=fs.readFileSync(require.resolve('../server.js'),'utf8'),settings=fs.readFileSync(require.resolve('../web/src/components/settings-route.tsx'),'utf8');
 assert.match(app,/shippingPath === '\/shipping'/);assert.match(app,/ShippingServicesPortal/);assert.match(settings,/ShippingServicesAdmin canManage=\{Boolean\(authUser.isMasterAdmin\)\}/);
 assert.ok(server.indexOf('if (await shippingServicesHttp(req, res, url)) return;')<server.indexOf('if (req.method === "GET" && url.pathname === "/api/auth/session")'));
});

test('carrier filters apply across accounts, partial failures stay explicit, and private account status never leaks',async()=>{
 const customer={id:crypto.randomUUID(),active:true,revision:1,settings:{disabledCarriers:['ups']}};
 const stored=[];
 const store={customer:async()=>({...customer}),rememberServices:async()=>{},saveQuote:async(_id,value)=>stored.push(value),event:async()=>{}};
 let failed=false;
 const accounts=['ups','veeqo'].map(provider=>({provider,name:provider,source:'own',enabled:true,allowed:true,configured:true,environment:'production',revision:1,credentials:{private:'hidden'}}));
 const carriers={accounts:async()=>accounts,quote:async account=>{
  if(failed && account.provider==='ups')throw new Error('PRIVATE FAILURE DO NOT EXPOSE');
  return {status:{accountEnding:'PRIVATE-ACCOUNT'},rates:account.provider==='ups'?[{carrier:'UPS',service:'UPS Ground',amount:8,currency:'USD'}]:[{carrier:'ups',service:'UPS Ground via Veeqo',amount:7,currency:'USD'},{carrier:'FedEx',service:'FedEx Ground',amount:9,currency:'USD'}]};
 }};
 const service=createShippingService({store,carriers});
 const filtered=await service.calculate(customer,input(),'fixture');assert.equal(filtered.rates.length,1);assert.equal(filtered.rates[0].carrier,'FedEx');assert.equal(filtered.filteredServiceCount,1);
 assert.ok(filtered.providers.every(p=>typeof p.status==='string'));assert.ok(!JSON.stringify(filtered).includes('PRIVATE-ACCOUNT'));assert.ok(!Object.hasOwn(filtered,'connectionFingerprint'));assert.ok(stored[0].connectionFingerprint);
 customer.settings={};customer.revision++;failed=true;
 const partial=await service.calculate(customer,input(),'fixture');assert.equal(partial.providers.find(p=>p.provider==='ups').status,'unavailable');assert.equal(partial.rates.length,2);assert.ok(!JSON.stringify(partial).includes('PRIVATE FAILURE'));
});
test('flat-rate packaging and letter-only USPS prices remain review-only for an ordinary box',()=>{
 const {eligibility}=require('../lib/shipping-services');
 const shipment=normalizeQuote(input());
 assert.match(eligibility({service:'USPS Priority Mail',raw:{rateIndicator:'FE'}},shipment),/matching branded/);
 assert.match(eligibility({service:'USPS Ground Advantage',raw:{processingCategory:'FLATS'}},shipment),/matching envelope/);
 assert.equal(eligibility({service:'USPS Priority Mail',raw:{rateIndicator:'FE'}},{...shipment,uspsOptions:{packaging:'FE'}}),'');
 assert.match(eligibility({carrier:'USPS',service:'USPS Ground Advantage Machinable Cubic Soft Pack Tier 1',raw:{mailClass:'USPS_GROUND_ADVANTAGE'}},shipment),/soft-pack/);
 assert.equal(eligibility({carrier:'USPS',service:'USPS Ground Advantage Machinable Cubic Non-Soft Pack Tier 3',raw:{mailClass:'USPS_GROUND_ADVANTAGE'}},shipment),'');
});

const connectionString=process.env.COMPANY_TEST_DATABASE_URL;
test('PostgreSQL shipping customers, logins, own/shared accounts, API keys, quotes, revocation, CSRF and release isolation',{skip:!connectionString},async t=>{
 const url=new URL(connectionString);assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_company_test'),'Use an isolated local _company_test database.');
 const schema='shipping_test_'+process.pid+'_'+Date.now(),admin=new Pool({connectionString});await admin.query('CREATE SCHEMA '+schema);
 const pool=new Pool({connectionString,options:'-c search_path='+schema}),env={DATAPLUS_CREDENTIALS_ENCRYPTION_KEY:'a1'.repeat(32),NODE_ENV:'test'},store=createShippingServiceStore({getPool:()=>pool,env});
 t.after(async()=>{await pool.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();});
 await Promise.all([store.init(),createShippingServiceStore({getPool:()=>pool,env}).init()]);
 const a=await store.createCustomer({name:'BuySupply fixture',slug:'buysupply-fixture',sharedProviders:['ups','usps']},'operator'),b=await store.createCustomer({name:'Other fixture',slug:'other-fixture',sharedProviders:[]},'operator');
 const inviteA=await store.invite(a.id,{username:'same@example.invalid',role:'admin'},'operator'),inviteB=await store.invite(b.id,{username:'same@example.invalid',role:'admin'},'operator');
 const passwords=['Fixture-password-a-123','Fixture-password-b-123'];
 const accepts=await Promise.allSettled([store.acceptInvite({token:inviteA.token,password:passwords[0]}),store.acceptInvite({token:inviteA.token,password:passwords[0]})]);assert.equal(accepts.filter(r=>r.status==='fulfilled').length,1);
 await store.acceptInvite({token:inviteB.token,password:passwords[1]});
 await assert.rejects(store.login({company:a.slug,username:inviteA.username,password:passwords[1]}),/incorrect/);
 const login=await store.login({company:a.slug,username:inviteA.username,password:passwords[0]}),session=await store.session(login.token);assert.equal(session.customer.id,a.id);
 const keyA=await store.createKey(a.id,{name:'Checkout'},'operator'),keyB=await store.createKey(b.id,{name:'Checkout'},'operator');
 const dbKey=(await pool.query('SELECT secret_hash FROM shipping_service_keys WHERE id=$1',[keyA.id])).rows[0];assert.equal(dbKey.secret_hash,hash(keyA.secret));assert.ok(!JSON.stringify(await store.keys(a.id)).includes(keyA.secret));
 await store.saveAccount(a.id,'ups',{source:'own',enabled:true,credentials:{clientId:'private-a',clientSecret:'private-secret-a',accountNumber:'A'},revision:0},session.user.id);
 await store.saveAccount(b.id,'ups',{source:'own',enabled:true,credentials:{clientId:'private-b',clientSecret:'private-secret-b',accountNumber:'B'},revision:0},'operator');
 const encrypted=(await pool.query('SELECT credentials FROM shipping_service_accounts WHERE customer_id=$1',[a.id])).rows[0].credentials;assert.ok(encrypted.ciphertext);assert.ok(!JSON.stringify(encrypted).includes('private-secret-a'));
 assert.equal((await store.accounts(a.id,true))[0].credentials.clientId,'private-a');assert.equal((await store.accounts(b.id,true))[0].credentials.clientId,'private-b');assert.ok(!JSON.stringify(await store.accounts(a.id)).includes('private-secret-a'));
 await assert.rejects(store.saveAccount(b.id,'usps',{source:'shared',enabled:true,revision:0},'operator'),/not granted/);
 const seen=[];
 const carriers=createShippingCarriers({store,env,sharedCredentials:async()=>({ups:{clientId:'shared-ups',clientSecret:'shared-secret',accountNumber:'S'},usps:{clientId:'shared-usps',clientSecret:'shared-secret'}}),ups:{shopRates:async(_input,_env,runtime)=>{seen.push(runtime.clientId);return{rates:[{id:'upstream-private',carrier:'UPS',service:'UPS Ground',serviceCode:'03',amount:8.5,currency:'USD',raw:{secret:'NEVER-EXPOSE'}}]};},config:(_env,runtime)=>({configured:Boolean(runtime.clientId)}),validateAddress:async()=>({candidates:[destination]}),cityStateLookup:async()=>({candidates:[destination]})},usps:{shopRates:async()=>({rates:[{carrier:'USPS',service:'USPS Ground Advantage',amount:6.2,currency:'USD'},{carrier:'USPS',service:'USPS Media Mail',amount:4,currency:'USD'}]}),config:(_env,runtime)=>({configured:Boolean(runtime.clientId)})}});
 const service=createShippingService({store,carriers}),documents=createShippingDocuments(store),handler=createShippingServicesHttp({store,service,carriers,documents,env,getStaffUser:async req=>req.headers['x-fixture-operator']==='yes'?{id:'operator',isMasterAdmin:true}:null});
 const server=http.createServer(async(req,res)=>{if(!await handler(req,res,new URL(req.url,'http://'+req.headers.host))){res.writeHead(401);res.end('{}');}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 async function call(path,method='GET',payload,headers={}){const response=await fetch(base+'/api/shipping-services'+path,{method,headers:{'Content-Type':'application/json',...headers},...(payload===undefined?{}:{body:JSON.stringify(payload)})});return {status:response.status,body:await response.json(),headers:response.headers};}
 const authA={Authorization:'Bearer '+keyA.secret},authB={Authorization:'Bearer '+keyB.secret};
 const first=await call('/v1/rates','POST',input(),authA);assert.equal(first.status,200);assert.equal(first.body.calculationOnly,true);assert.equal(first.body.rates.length,3);assert.ok(seen.includes('private-a'));assert.ok(!JSON.stringify(first.body).includes('NEVER-EXPOSE'));assert.ok(!JSON.stringify(first.body).includes('upstream-private'));
 assert.equal(first.body.rates.find(r=>r.service==='USPS Media Mail').eligibleForCheckout,false);
 const Ajv=require('ajv/dist/2020'),addFormats=require('ajv-formats');const validator=new Ajv({strict:false});addFormats(validator);
 const spec=openapi('https://example.test'),validate=validator.compile({...spec,$ref:'#/components/schemas/Quote'});assert.ok(validate(first.body),JSON.stringify(validate.errors));
 assert.equal(first.body.rates.find(r=>r.service==='USPS Ground Advantage').eligibleForCheckout,true,'USPS calculation does not require payment enrollment');
 const viewerInvite=await store.invite(a.id,{username:'viewer@example.invalid',role:'viewer'},'operator');await store.acceptInvite({token:viewerInvite.token,password:'Fixture-viewer-password-123'});
 const viewerLogin=await store.login({company:a.slug,username:viewerInvite.username,password:'Fixture-viewer-password-123'}),viewer=await store.session(viewerLogin.token);
 const viewerHeaders={Origin:base,Cookie:'dataplus_shipping_session='+viewerLogin.token,'X-Shipping-CSRF':viewer.csrfToken};
 assert.equal((await call('/portal/keys','POST',{name:'forbidden'},viewerHeaders)).status,403);
 assert.equal((await call('/portal/workspace','GET',undefined,viewerHeaders)).status,200);

 assert.equal((await call('/v1/quotes/'+first.body.quoteId,'GET',undefined,authB)).status,404);
 await call('/v1/rates','POST',input(),authB);assert.ok(seen.includes('private-b'));
 const foreignHeaders={Origin:'https://evil.example',Cookie:'dataplus_shipping_session='+login.token,'X-Shipping-CSRF':session.csrfToken};
 assert.equal((await call('/portal/keys','POST',{name:'evil'},foreignHeaders)).status,403);
 const portalHeaders={Origin:base,Cookie:'dataplus_shipping_session='+login.token};
 assert.equal((await call('/portal/keys','POST',{name:'missing csrf'},portalHeaders)).status,403);
 assert.equal((await call('/admin/customers','GET',undefined,authA)).status,401);
 for(const path of ['/v1/purchase','/v1/labels','/v1/book','/v1/pickups'])assert.equal((await call(path,'POST',{},authA)).status,404);
 const restricted=(await call('/portal/workspace','GET',undefined,portalHeaders)).body;assert.ok(!JSON.stringify(restricted).includes('private-secret-a'));assert.ok(!JSON.stringify(restricted).includes(keyA.secret));
 const serviceKey=first.body.rates.find(r=>r.provider==='ups').serviceKey,current=await store.customer(a.id);
 await store.saveSettings(a.id,{serviceMode:'selected',enabledServices:[serviceKey],disabledServices:[],quoteTtlMinutes:5,handlingMinor:25},current.revision,session.user.id);
 assert.equal((await call('/v1/quotes/'+first.body.quoteId,'GET',undefined,authA)).status,409);
 const second=await call('/v1/rates','POST',input(),authA);assert.equal(second.body.rates.length,1);assert.equal(second.body.rates[0].amountMinor,850);
 await pool.query("UPDATE shipping_service_quotes SET expires_at=now()-interval '1 second' WHERE customer_id=$1 AND id=$2",[a.id,second.body.quoteId]);assert.equal((await call('/v1/quotes/'+second.body.quoteId,'GET',undefined,authA)).status,410);
 await store.revokeKey(a.id,keyB.id,'operator');assert.ok(await store.authenticateKey(keyB.secret));await store.revokeKey(a.id,keyA.id,'operator');assert.equal((await call('/v1/rates','POST',input(),authA)).status,401);
 const otherUser=(await store.users(b.id))[0];await store.updateUser(a.id,otherUser.id,{role:'viewer',active:false},session.user.id);assert.equal((await store.users(b.id))[0].active,true);
 const draft=await store.saveRelease({version:'1.0.0',title:'Test release',notes:'First service release',documentation:documents.guide,published:false},'operator');await store.saveRelease({...draft,published:true},'operator');await assert.rejects(store.saveRelease({...draft,published:false},'operator'),/preserved/);
 assert.equal((await documents.current()).version,'1.0.0');assert.equal((await call('/docs/openapi.json')).status,200);
 await store.operatorUpdate(a.id,{active:false,sharedProviders:[]},'operator');assert.equal(await store.session(login.token),null);
 assert.equal((await pool.query("SELECT count(*)::integer AS count FROM information_schema.tables WHERE table_schema=$1 AND table_name IN ('app_state','orders','operations_jobs')",[schema])).rows[0].count,0);
 await store.limit('fixture-limit',1);await assert.rejects(store.limit('fixture-limit',1),error=>error.statusCode===429);
 const unavailable=createShippingServiceStore({getPool:()=>null,env});await assert.rejects(unavailable.customer(a.id),error=>error.statusCode===503);
});
