const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createShippingService,normalizeSettings,enabledService}=require('../lib/shipping-services'),{serviceFamily}=require('../lib/shipping-service-families'),{packItemsInCarton}=require('../lib/shipment-consolidation'),{CALCULATION,sanitizeCalculation}=require('../lib/shipping-calculation-audit');
const from={line1:'388 South Ave',city:'Staten Island',state:'NY',postalCode:'10303'},to={line1:'350 5th Ave',city:'New York',state:'NY',postalCode:'10118'},box={id:'small',name:'Small box',length:12,width:12,height:12,innerLength:11,innerWidth:11,innerHeight:11,tareWeight:1,maxWeight:50},packing={cartons:[box],pallet:{length:48,width:40,maxHeight:72,baseHeight:6,tareWeight:40,maxWeight:2000},dimensionalDivisor:139},item={sku:'PRIVATE-SKU',quantity:2,weight:2,length:4,width:4,height:4,canCombine:true,rotationAllowed:true,stackable:true,canPalletize:true,freightClass:'85'};
function fixture(){
 const customer={id:crypto.randomUUID(),revision:1,active:true,settings:{packing}},saved=new Map(),calls=[];
 const accounts=['ups','usps','echosync'].map(provider=>({provider,name:provider,enabled:true,allowed:true,configured:true,source:'shared',environment:'production',revision:1,credentials:{}}));
 const store={customer:async()=>structuredClone(customer),saveQuote:async(_id,quote)=>saved.set(quote.quoteId,quote),quote:async(_id,id)=>saved.get(id),rememberServices:async()=>{},event:async()=>{},limit:async()=>{}};
 const state={freightPrice:50,combinedPrice:11,echoUnavailable:false};
 const carriers={accounts:async()=>accounts,quote:async(account,shipment)=>{calls.push({provider:account.provider,shipment});if(account.provider==='echosync'&&state.echoUnavailable)return {rates:[]};return {rates:[{carrier:account.provider==='usps'?'USPS':account.provider==='ups'?'UPS':'Freight partner',service:account.provider==='usps'?'USPS Ground Advantage Machinable Single-piece':account.provider==='ups'?'UPS Ground':'LTL freight',serviceCode:'ground',amount:account.provider==='echosync'?state.freightPrice:shipment.packages.length>1?20:shipment.packages[0].weight>2?state.combinedPrice:10}]};}};
 return {customer,saved,calls,accounts,state,service:createShippingService({store,carriers}),store,carriers};
}
test('USPS main service controls cover direct, aggregator and future variants without merging unrelated services',()=>{
 assert.equal(serviceFamily({carrier:'USPS',service:'USPS Ground Advantage Machinable Cubic Non-Soft Pack Tier 3'}).familyKey,'usps:ground_advantage');assert.equal(serviceFamily({carrier:'usps',service:'USPS Ground Advantage (1 - 70 lb)'}).familyKey,'usps:ground_advantage');assert.equal(serviceFamily({carrier:'USPS',service:'USPS Priority Mail Express'}).familyKey,'usps:priority_mail_express');
 const settings=normalizeSettings({disabledServiceFamilies:['usps:ground_advantage']});for(const provider of ['usps','veeqo'])assert.equal(enabledService(settings,{provider,carrier:'USPS',service:'USPS Ground Advantage Future Variant',serviceKey:provider+':'+'a'.repeat(24)}),false);assert.equal(enabledService(settings,{carrier:'USPS',service:'USPS Priority Mail',serviceKey:'usps:'+'b'.repeat(24)}),true);
 assert.throws(()=>normalizeSettings({disabledServiceFamilies:['ups:anything']}));
});
test('carton geometry respects rotations and stacking instead of relying on total volume',()=>{
 const carton={length:8,width:8,height:8,innerLength:8,innerWidth:8,innerHeight:8,tareWeight:0,maxWeight:50};
 assert.equal(packItemsInCarton([{id:'x',length:9,width:1,height:1,weight:1}],carton),null);
 const upright={id:'x',length:6,width:4,height:3,weight:1,rotationAllowed:false};assert.equal(packItemsInCarton([upright],{...carton,innerLength:4,innerWidth:6,innerHeight:3}),null);assert.ok(packItemsInCarton([{...upright,rotationAllowed:true}],{...carton,innerLength:4,innerWidth:6,innerHeight:3}));
 const units=['a','b'].map(id=>({id,length:8,width:8,height:4,weight:1,rotationAllowed:false,stackable:false}));assert.equal(packItemsInCarton(units,carton),null);assert.equal(packItemsInCarton(units.map(p=>({...p,stackable:true})),carton).placements.length,2);
});
test('item planning compares complete separate, combined and verified freight totals and saves one calculation-only quote',async()=>{
 const f=fixture(),result=await f.service.plan(f.customer,{from,to,items:[item]},'fixture'),audit=result[CALCULATION];
 assert.equal(result.shippingPrice.amountMinor,1100);assert.equal(audit.selectedOptionId,'combined-1');assert.equal(audit.unitCount,2);assert.equal(f.saved.size,1);assert.ok(f.calls.some(call=>call.provider==='echosync'));const packed=f.calls.find(call=>call.provider==='ups'&&call.shipment.packages[0].weight===5);assert.ok(packed);assert.equal(packed.shipment.packages.length,1);assert.equal(f.saved.get(result.quoteId).rates[0].purchasable,false);
 assert.ok(!JSON.stringify(result).includes('PRIVATE-SKU'));assert.ok(!JSON.stringify(result).includes('dimensionalWeight'));const clean=sanitizeCalculation(audit);assert.ok(!JSON.stringify(clean).includes('PRIVATE-SKU'));assert.ok(!JSON.stringify(clean).includes(from.line1));assert.equal(clean.options.find(row=>row.id==='combined-1').packages[0].weightLb,5);
 const current=await f.service.readQuote(f.customer,result.quoteId);assert.equal(current.rates[0].amountMinor,1100);f.customer.revision++;await assert.rejects(()=>f.service.readQuote(f.customer,result.quoteId),{statusCode:409});
});
test('fewest boxes is not assumed cheapest, freight wins only with complete live rates, and disabled USPS families stay excluded',async()=>{
 const f=fixture();f.state.combinedPrice=80;let result=await f.service.plan(f.customer,{from,to,items:[item]},'fixture');assert.equal(result[CALCULATION].selectedOptionId,'separate');assert.equal(result.shippingPrice.amountMinor,2000);
 f.customer.revision++;f.state.freightPrice=7;result=await f.service.plan(f.customer,{from,to,items:[item]},'fixture');assert.equal(result[CALCULATION].selectedOptionId,'freight');assert.equal(result.shippingPrice.amountMinor,700);
 f.customer.settings.disabledServiceFamilies=['usps:ground_advantage'];f.customer.revision++;const rate=await f.service.calculate(f.customer,{from,to,packages:[{weight:1,length:4,width:4,height:4}]},'fixture');assert.ok(!rate.rates.some(row=>row.provider==='usps'));
});
test('prepared options and item data can be submitted separately or together, and missing group rates never become partial totals',async()=>{
 const f=fixture(),options=[{shipments:[{packages:[{weight:3,length:9,width:9,height:9}]}]}];let result=await f.service.plan(f.customer,{from,to,options},'fixture');assert.equal(result.shippingPrice.amountMinor,1100);assert.equal(result[CALCULATION].inputMode,'prepared');
 result=await f.service.plan(f.customer,{from,to,items:[item],options},'fixture');assert.equal(result[CALCULATION].inputMode,'both');
 f.state.echoUnavailable=true;f.customer.revision++;result=await f.service.plan(f.customer,{from,to,options:[{shipments:[options[0].shipments[0],{packages:[{weight:100,length:48,width:40,height:40}],freight:{class:'85',pallets:1}}]}]},'fixture');assert.equal(result.shippingPrice,null);assert.equal(result.status,'unavailable');assert.equal(result[CALCULATION].options[0].status,'unavailable');
});
test('unsafe or missing packing facts fail closed and company defaults never read the operational catalog',async()=>{
 const f=fixture();await assert.rejects(()=>f.service.plan(f.customer,{from,to,items:[{...item,weight:0}]},'fixture'),{statusCode:400});await assert.rejects(()=>f.service.plan(f.customer,{from,to,items:[{...item,quantity:101}]},'fixture'),{statusCode:400});await assert.rejects(()=>f.service.plan(f.customer,{from,to,items:[{...item,restricted:true}]},'fixture'),{statusCode:422});await assert.rejects(()=>f.service.plan(f.customer,{from,to,items:[item],price:0},'fixture'),{statusCode:400});
 const result=await f.service.plan(f.customer,{from,to,items:[{...item,canCombine:false,canPalletize:false}]},'fixture');assert.equal(result.shippingPrice.amountMinor,2000);assert.ok(!f.calls.some(call=>call.provider==='echosync'));
});

test('planned quotes remain non-purchasable even with a purchase-enabled account',async()=>{
 const {createShippingLabels}=require('../lib/shipping-service-labels'),customer={id:crypto.randomUUID()},quoteId=crypto.randomUUID(),rateId=crypto.randomUUID();let called=false;
 const labels=createShippingLabels({store:{quote:async()=>({planning:true,rates:[{id:rateId,provider:'ups',eligibleForCheckout:true}],privateRates:{[rateId]:{}}})},service:{readQuote:async()=>{}},commerce:{findRequest:async()=>null,policy:async()=>({policy:{labelPurchasesEnabled:true,approvedProviders:['ups']}})},carriers:{accounts:async()=>[]},labelCarriers:{prepare:async()=>{called=true},buy:async()=>{called=true}}});
 await assert.rejects(()=>labels.buy(customer,{quoteId,rateId,idempotencyKey:'plan-is-read-only',confirmPurchase:true},'fixture'),error=>error.statusCode===409 && /calculation-only/.test(error.message));assert.equal(called,false);
});

test('real MCP planning transport returns a price while keeping its calculation only in the scoped request log',async t=>{
 const http=require('node:http'),{createShippingServicesHttp}=require('../lib/shipping-services-http'),{createShippingDocuments}=require('../lib/shipping-services-docs'),f=fixture(),entries=[];
 f.store.authenticateKey=async()=>({id:crypto.randomUUID(),customer:f.customer,scopes:['rates:read']});f.store.cleanup=async()=>{};f.store.releases=async()=>[];f.store.recordRequest=async entry=>entries.push(entry);
 let handler;const server=http.createServer((req,res)=>void handler(req,res,new URL(req.url,'http://'+req.headers.host)));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));const origin='http://127.0.0.1:'+server.address().port;
 handler=createShippingServicesHttp({store:f.store,service:f.service,carriers:f.carriers,documents:createShippingDocuments(f.store),publicOrigin:origin,env:{NODE_ENV:'test'},getStaffUser:async()=>null});
 const response=await fetch(origin+'/api/shipping-services/mcp',{method:'POST',headers:{Authorization:'Bearer dps_live_'+'a'.repeat(43),'Content-Type':'application/json',Accept:'application/json, text/event-stream','MCP-Protocol-Version':'2025-11-25'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'shipping_compare_options',arguments:{from,to,items:[item]}}})});assert.equal(response.status,200);const body=await response.json();assert.equal(body.result.structuredContent.shippingPrice.amountMinor,1100);assert.ok(!JSON.stringify(body).includes('dimensionalWeight'));assert.ok(!JSON.stringify(body).includes('PRIVATE-SKU'));assert.equal(entries[0].customerId,f.customer.id);assert.equal(entries[0].calculation.inputMode,'items');assert.equal(entries[0].calculation.unitCount,2);
});

test('prepared freight never silently drops unsupported requirements or truthy-string accessorials',async()=>{
 const f=fixture(),shipment={packages:[{weight:100,length:48,width:40,height:40}],freight:{class:'85',pallets:1}};
 for(const extra of [{hazmat:true},{insideDelivery:true},{residential:'true'},{class:85},{pallets:'1'}])await assert.rejects(()=>f.service.plan(f.customer,{from,to,options:[{shipments:[{...shipment,freight:{...shipment.freight,...extra}}]}]},'fixture'),{statusCode:400});
 assert.equal(f.calls.length,0);
});

test('automatic and prepared freight preserve destination residential and explicit liftgate charges',async()=>{
 const f=fixture();await f.service.plan(f.customer,{from,to,residential:true,freightAccessorials:{deliveryLiftgate:true},items:[item]},'fixture');let echo=f.calls.find(call=>call.provider==='echosync');assert.equal(echo.shipment.freight.residential,true);assert.equal(echo.shipment.freight.deliveryLiftgate,true);
 await f.service.plan(f.customer,{from,to,residential:false,items:[item]},'fixture');echo=f.calls.filter(call=>call.provider==='echosync').at(-1);assert.equal(echo.shipment.freight.residential,false);
 await f.service.plan(f.customer,{from,to,residential:true,options:[{shipments:[{packages:[{weight:100,length:48,width:40,height:40}],freight:{class:'85',pallets:1}}]}]},'fixture');echo=f.calls.filter(call=>call.provider==='echosync').at(-1);assert.equal(echo.shipment.freight.residential,true);
});
