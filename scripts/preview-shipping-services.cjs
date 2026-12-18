// Isolated local browser verification. Requires a disposable local test database.
// No live carrier or production credentials are used by this fixture.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {Pool}=require('pg');
const {createShippingServiceStore}=require('../lib/shipping-services-store');
const {createShippingCommerceStore}=require('../lib/shipping-service-commerce-store');
const {createShippingLabels}=require('../lib/shipping-service-labels');
const {createShippingCarriers}=require('../lib/shipping-services-carriers');
const {createShippingService,normalizeSettings}=require('../lib/shipping-services');
const {createShippingDocuments}=require('../lib/shipping-services-docs');
const {createShippingServicesHttp}=require('../lib/shipping-services-http');
async function main(){
 const url=new URL(process.env.COMPANY_TEST_DATABASE_URL || '');
 if(!['localhost','127.0.0.1','postgres','dataplus-postgres'].includes(url.hostname) || !url.pathname.endsWith('_company_test'))throw new Error('Use a local _company_test database.');
 const schema='shipping_preview_'+Date.now(),admin=new Pool({connectionString:url.toString()});await admin.query('CREATE SCHEMA '+schema);
 const pool=new Pool({connectionString:url.toString(),options:'-c search_path='+schema});
 const store=createShippingServiceStore({getPool:()=>pool,env:{DATAPLUS_CREDENTIALS_ENCRYPTION_KEY:'22'.repeat(32)}});
 const from={name:'Preview shipping desk',line1:'388 South Ave',line2:'',city:'Staten Island',state:'NY',postalCode:'10303',country:'US',phone:'7185550100'};
 const customer=await store.createCustomer({name:'BuySupply preview',slug:'buysupply',sharedProviders:['ups','usps','veeqo','echosync','fedex']},'fixture-operator');
 await store.createCustomer({name:'Other company preview',slug:'other-company',sharedProviders:[]},'fixture-operator');
 await store.saveSettings(customer.id,normalizeSettings({defaultFrom:from}),customer.revision,'fixture-operator');
 const invitation=await store.invite(customer.id,{username:'preview@buysupply.test',role:'admin'},'fixture-operator');await store.acceptInvite({token:invitation.token,password:'Shipping-Preview-Only-123'});
 // Setup fixtures are created only inside this script's isolated local schema.
 const setupInvitation=await store.invite(customer.id,{username:'new-user@buysupply.test',role:'viewer'},'fixture-operator');
 const expiredInvitation=await store.invite(customer.id,{username:'expired-user@buysupply.test',role:'viewer'},'fixture-operator');
 await pool.query("UPDATE shipping_service_invites SET expires_at=now()-interval '1 hour' WHERE token_hash=$1",[require('../lib/shipping-services-store').hash(expiredInvitation.token)]);
 await store.saveAccount(customer.id,'ups',{source:'shared',enabled:true,credentials:{clientId:'own-preview',clientSecret:'own-preview-secret',accountNumber:'OWN123'},revision:0},'fixture-operator');
 const shared={ups:{clientId:'shared-preview',clientSecret:'fixture',accountNumber:'SHARED'},usps:{clientId:'fixture',clientSecret:'fixture'},veeqo:{apiKey:'fixture'},echosync:{shipperUsername:'fixture',shipperApiKey:'fixture'},fedex:{clientId:'fixture',clientSecret:'fixture',accountNumber:'123456789'}};
 const ups={config:(_env,runtime)=>({configured:Boolean(runtime.clientId && runtime.clientSecret && runtime.accountNumber)}),shopRates:async(input,_env,runtime)=>({rates:[{carrier:'UPS',service:'UPS Ground',serviceCode:'03',amount:runtime.clientId.startsWith('own')?7.2:8.5,currency:'USD'},{carrier:'UPS',service:'UPS 2nd Day Air',serviceCode:'02',amount:15.2,currency:'USD'}]}),validateAddress:async a=>({candidates:[{...a,line1:a.line1.toUpperCase(),city:a.postalCode.startsWith('10303')?'STATEN ISLAND':'NEW YORK',state:'NY',country:'US'}]}),cityStateLookup:async zip=>({candidates:[{line1:'',line2:'',city:zip.startsWith('10303')?'STATEN ISLAND':'NEW YORK',state:'NY',postalCode:zip.slice(0,5),country:'US'}]})};
 const usps={config:(_env,runtime)=>({configured:Boolean(runtime.clientId && runtime.clientSecret)}),shopRates:async()=>({rates:[{carrier:'USPS',service:'USPS Ground Advantage',amount:6.1,currency:'USD'},{carrier:'USPS',service:'USPS Media Mail',amount:4,currency:'USD'},{carrier:'USPS',service:'USPS Marketing Mail Heavy Printed Matter Commercial Machinable DDU Presort',amount:2.5,currency:'USD'},...Array.from({length:12},(_,i)=>({carrier:'USPS',service:'USPS Priority Mail sample '+(i+1),amount:9+i/2,currency:'USD'}))]})};
 const fetchImpl=async url=>{if(url!=='https://api.veeqo.com/shipping/api/v1/rates')throw new Error('Fixture refuses unexpected endpoint.');return new Response(JSON.stringify({quotes:[{rate_id:'fixture-vq',remote_shipment_id:'fixture',carrier:'FedEx',service_name:'FedEx Ground via Veeqo',total_charge:{value:7.5,unit:'USD'}},{rate_id:'fixture-vq-usps',remote_shipment_id:'fixture-usps',carrier:'USPS',service_name:'USPS Ground Advantage via Veeqo',total_charge:{value:5.75,unit:'USD'}},{rate_id:'fixture-vq-ups',remote_shipment_id:'fixture-ups',carrier:'UPS',service_name:'UPS Ground via Veeqo',total_charge:{value:7,unit:'USD'}}]}),{headers:{'content-type':'application/json'}});};
 const carriers=createShippingCarriers({store,sharedCredentials:async()=>shared,ups,usps,fetchImpl,echo:{quoteLtl:async()=>({Rates:[{CarrierName:'Preview freight',CarrierSCAC:'PREV',TotalCharge:150,CarrierTransitDays:2}]})},fedex:{quote:async()=>({rates:[{carrier:'FedEx',service:'FedEx Ground',serviceCode:'FEDEX_GROUND',amount:9.11,currency:'USD'}]})}});
 const commerce=createShippingCommerceStore({getPool:()=>pool,store});
 const taxJarStore=require('../lib/taxjar-store').createTaxJarStore({getPool:()=>pool,env:{DATAPLUS_CREDENTIALS_ENCRYPTION_KEY:'22'.repeat(32)}});
 const taxJar=require('../lib/taxjar-service').createTaxJarService({store:taxJarStore,client:{verify:async config=>({verified:true,environment:config.environment,categories:[{code:'20010',name:'Clothing',description:'Preview category fixture; not a classification recommendation.'},{code:'40030',name:'Food and groceries',description:'Preview category fixture.'}]}),calculate:async(config,input)=>({source:'taxjar',amountMinor:Math.round((input.cart.subtotalMinor+input.shippingAmountMinor)*0.08),taxableAmountMinor:input.cart.subtotalMinor+input.shippingAmountMinor,rate:0.08,hasNexus:true,freightTaxable:true,shippingTaxMinor:Math.round(input.shippingAmountMinor*0.08),sandbox:config.environment==='sandbox',environment:config.environment})}});
 for(const [workspace,owner,token] of [['native','organization-default/linq-usa','native_preview_token'],['provider','platform','platform_preview_token'],['customer',customer.id,'company_preview_token']])await taxJarStore.save(workspace,owner,{revision:0,source:'own',enabled:true,environment:'sandbox',nexusAddresses:[],token},'fixture-operator');
 const initial=await commerce.policy(customer.id);await commerce.savePolicy(customer.id,{revision:initial.revision,policy:{...initial.policy,labelPurchasesEnabled:true,approvedProviders:['ups'],creditLimitMinor:10000,defaultRule:{markupBps:2000,feeMinor:50}},confirmActivation:true},'fixture-operator');
 const labelCarriers={cancellation:()=>({cancel:async()=>({status:'voided',refundStatus:'pending',message:'Local fixture cancelled. No carrier was contacted.'})}),block:account=>account.provider==='echosync'?'Freight remains calculation-only.':'',prepare:async()=>({}),buy:async()=>({status:'purchased',content:Buffer.from('%PDF-1.4\nLOCAL FAKE LABEL ONLY\n%%EOF'),format:'pdf',data:{trackingNumber:'LOCAL-FAKE-TRACKING',actualCarrierAmountMinor:850,message:'Local fixture only. No carrier was contacted.'}})};
 const service=createShippingService({store,carriers,commerce,labelCarriers,taxJar}),labels=createShippingLabels({store,commerce,service,carriers,labelCarriers}),documents=createShippingDocuments(store),operator={id:'fixture-operator',name:'Shipping service preview operator',username:'preview.operator',isMasterAdmin:true,status:'active'};
 // Seed only fake local data for the controls/report preview. No live provider calls.
 const fakeKey=await store.createKey(customer.id,{name:'Local checkout example'},'fixture-operator');
 const previousKey=await store.createKey(customer.id,{name:'Temporary verification example'},'fixture-operator');await store.revokeKey(customer.id,previousKey.id,'fixture-operator');
 const destination={name:'Preview destination',line1:'350 5th Ave',city:'New York',state:'NY',postalCode:'10118',country:'US',phone:'2125550100'};
 const quote=await service.calculate(await store.customer(customer.id),{from,to:destination,packages:[{weight:1,length:9.5,width:7,height:7}],providers:['ups','usps','fedex','veeqo']},'fixture-operator');
 await service.calculate(await store.customer(customer.id),{from,to:destination,packages:[{weight:150,length:48,width:40,height:36}],providers:['echosync'],freight:{class:'70',pallets:1}},'fixture-operator');
 const purchase=await labels.buy(customer,{quoteId:quote.quoteId,rateId:quote.rates.find(row=>row.provider==='ups' && row.eligibleForCheckout).id,idempotencyKey:'local-fake-report-label',confirmPurchase:true},'fixture-operator');
 await commerce.postAdjustment(customer.id,purchase.id,{amountMinor:200,reference:'local-fake-refund',note:'Verified local fixture refund only',confirmVerified:true},'fixture-operator');
 for(const [i,source] of ['api','portal','mcp'].entries())await store.recordRequest({requestId:require('node:crypto').randomUUID(),customerId:customer.id,actorId:fakeKey.id,source,operation:'rates',endpoint:source==='mcp'?'/mcp':'/'+(source==='portal'?'portal':'v1')+'/rates',method:'POST',statusCode:i===2?400:200,outcome:i===2?'error':'success',durationMs:1250+i*400,rateCount:i===2?0:17,providers:[{provider:'ups',status:'ready',rateCount:2}],startedAt:Date.now()-i*60000});
 const handler=createShippingServicesHttp({store,service,carriers,commerce,labels,documents,taxJarStore,taxJar,env:{NODE_ENV:'test'},getStaffUser:async()=>operator});
 // Operations > Labels uses fake carriers and the same isolated local schema.
 const {createLabelStore,createStandaloneLabels}=require('../lib/standalone-labels');
 const {createStandaloneLabelProviders,publicProviders}=require('../lib/standalone-label-providers');
 const {createStandaloneLabelsHttp}=require('../lib/standalone-labels-http');
 const labelStore=createLabelStore({getPool:()=>pool,directory:path.join('/tmp',schema,'labels')});
 const labelPreferences=require('../lib/standalone-label-settings').createLabelSettings({getPool:()=>pool});
 const standaloneRequest=async(endpoint,options={})=>{
  if(options.method==='DELETE' && endpoint==='/shipping/api/v1/shipments/local-label-fixture')return {cancelled:true};
  if(endpoint==='/shipping/api/v1/rates')return {remote_shipment_id:'local-label-fixture',quotes:[{rate_id:'local-ground',sub_carrier_id:'USPS',service_name:'USPS Ground Advantage (1 - 70 lb)',total_charge:'6.35',currency_code:'USD',shipping_service_options:[{key:'value_added_service__VAS_GROUP_ID_CONFIRMATION',label:'Delivery confirmation',type:'select',default:'NO_CONFIRMATION',values:[{value:'NO_CONFIRMATION',label:'No confirmation'},{value:'SIGNATURE',label:'Signature confirmation with a deliberately long description to check narrow dropdown layouts'}]},{key:'liability_amount',label:'Insurance',type:'number',validation:{min:0,max:5000}}]},{rate_id:'local-disabled',sub_carrier_id:'UPS',service_name:'UPS Next Day Air® (Saturday)',total_charge:'55.60',currency_code:'USD'},{rate_id:'local-marketing',sub_carrier_id:'USPS',service_name:'USPS Marketing Mail Heavy Printed Matter Commercial Machinable Nonpresorted',total_charge:'3.72',currency_code:'USD'}],unavailable_quotes:[]};
  if(endpoint==='/shipping/api/v1/shipments')return {successful:{'local-label-fixture':{tracking_number:'LOCAL-FAKE-LABEL',label_content:Buffer.from('%PDF-1.4\nFAKE LOCAL PREVIEW\n%%EOF').toString('base64')}}};
  throw Error('Local Labels preview refuses unexpected provider calls.');
 };
 const labelContext=async()=>({providers:createStandaloneLabelProviders({settings:{},carrierSettings:await labelPreferences.read(),config:{apiKey:'local-fake-key'},request:standaloneRequest,ups:{...ups,config:()=>({configured:true,environment:'production',baseUrl:'https://fake.invalid',clientId:'fake',clientSecret:'fake',accountNumber:'FAKE'}),createShipment:async()=>({trackingNumber:'LOCAL-FAKE-UPS',content:Buffer.from('GIF89a fake fixture')})},usps,echo:{publicStatus:()=>({shipperConfigured:false})},credentials:{getUps:()=>shared.ups,getUsps:()=>shared.usps,getEchoSync:()=>({})},env:{}})});
 const standalone=createStandaloneLabels({store:labelStore,context:labelContext,discoverServices:(provider,rates)=>labelPreferences.discover(provider,rates)});
 const labelsHandler=createStandaloneLabelsHttp({service:standalone,store:labelStore,carrierSettings:labelPreferences,originFor:req=>'http://'+req.headers.host,can:()=>true,parseBody:req=>require('../lib/shipping-services-http').body(req),sendJson:(res,code,value)=>send(res,code,value),addressAssist:{suggest:async()=>({candidates:[],message:'Local fixture only.'}),lookup:async()=>({candidates:[],message:'Local fixture only.'})},defaults:async()=>({providers:publicProviders((await labelContext()).providers),from,warehouses:[{id:'local-warehouse',name:'LINQ preview',address:from}],packagePresets:[{id:'local-box',name:'Local 1 lb test box',weight:1,length:9,width:7,height:7,weightUnit:'lb',dimensionUnit:'in'}],defaultWeightUnit:'lb',defaultDimensionUnit:'in'})});
 const nativeFixtureId=require('node:crypto').randomUUID(),nativeProvider=(await labelContext()).providers.find(row=>row.id==='veeqo');
 await labelStore.save('purchase',{id:nativeFixtureId,userId:operator.id,createdBy:operator.name,createdAt:new Date().toISOString(),status:'purchased',message:'Local fixture label only.',shipment:{from,to:destination,parcel:{weight:1,length:9,width:7,height:7,weightUnit:'lb',dimensionUnit:'in'},shipDate:new Date().toISOString().slice(0,10)},rate:{id:'local-ground',provider:'veeqo',providerLabel:'Veeqo',carrier:'UPS',service:'UPS Next Day Air (Saturday)',amount:8,currency:'USD'},trackingNumber:'LOCAL-FAKE-LABEL',remoteShipmentId:'local-label-fixture',credentialKey:nativeProvider.credentialKey,labelContent:Buffer.from('%PDF-1.4 LOCAL FAKE LABEL ONLY').toString('base64'),labelFormat:'PDF'},true);
 const taxHandler=require('../lib/taxjar-http').createNativeTaxJarHttp({store:taxJarStore,service:taxJar,can:()=>true,originFor:req=>'http://'+req.headers.host,parseBody:req=>require('../lib/shipping-services-http').body(req),sendJson:(res,code,value)=>send(res,code,value)});
 const root=path.resolve(__dirname,'../web/dist');
 const send=(res,code,value)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
 const projection={version:'shipping-preview',versions:{systemSettings:'1'},vendors:[],vendorDetails:[],brands:[],warehouses:[],connections:[],systemSettings:{organizationName:'DataPlus preview',systemUsers:[operator]},connectorState:{}};
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://'+req.headers.host);
  try{
   if(await labelsHandler(req,res,url,operator))return;
   if(await taxHandler(req,res,url,operator))return;
   if(await handler(req,res,url))return;
   if(url.pathname==='/api/auth/session')return send(res,200,{authenticated:true,user:operator,permissionAreas:[]});
   if(url.pathname==='/api/organization')return send(res,200,{initialized:false,tenants:[],companies:[],selection:null});
   if(url.pathname.startsWith('/api/app/'))return send(res,200,{...projection,workerStatus:{online:false},summary:{}});
   if(url.pathname==='/api/mentions')return send(res,200,{mentions:[],unreadCount:0});
   if(url.pathname==='/api/notifications')return send(res,200,{notifications:[],unreadCount:0});
   if(url.pathname.startsWith('/api/'))return send(res,req.method==='GET'?404:200,{error:'Not used in isolated preview'});
   const filename=url.pathname.startsWith('/assets/')?path.join(root,'assets',path.basename(url.pathname)):path.join(root,'index.html');
   res.writeHead(200,{'Content-Type':filename.endsWith('.js')?'text/javascript':filename.endsWith('.css')?'text/css':filename.endsWith('.woff2')?'font/woff2':'text/html'});fs.createReadStream(filename).pipe(res);
  }catch(error){send(res,500,{error:error.message});}
 });
 await new Promise(resolve=>server.listen(5199,'0.0.0.0',resolve));
 for(const [status,link] of [['ready',setupInvitation],['used',invitation],['expired',expiredInvitation]])console.log('Local fixture '+status+': http://localhost:5199/shipping/setup#token='+link.token+'&company=other-company&username=untrusted-url-hint');
 console.log('Isolated Shipping Services preview: http://localhost:5199/shipping');console.log('Fixture login: buysupply / preview@buysupply.test / Shipping-Preview-Only-123');
 const stop=()=>server.close(async()=>{await pool.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();process.exit(0);});process.on('SIGTERM',stop);process.on('SIGINT',stop);
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
