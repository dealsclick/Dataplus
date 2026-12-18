const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path');
const {createRequire}=require('node:module');
const {createShippingServicesHttp}=require('../lib/shipping-services-http');
const {createShippingDocuments}=require('../lib/shipping-services-docs');
const {failure}=require('../lib/shipping-services-store');
const token='dps_live_'+'a'.repeat(43),otherToken='dps_live_'+'b'.repeat(43),addressToken='dps_live_'+'c'.repeat(43);
const quoteA='11111111-1111-4111-8111-111111111111',quoteB='22222222-2222-4222-8222-222222222222';
async function fixture(t){
 const customers={a:{id:'a',active:true,settings:{disabledCarriers:['ups']}},b:{id:'b',active:true,settings:{}}},keys=new Map([[token,{id:'key-a',customer:customers.a,scopes:['rates:read','addresses:verify']}],[otherToken,{id:'key-b',customer:customers.b,scopes:['rates:read','addresses:verify']}],[addressToken,{id:'key-address',customer:customers.a,scopes:['addresses:verify']}]]),events=[],calls=[],limits=[];
 const store={cleanup:async()=>{},authenticateKey:async value=>keys.get(value) || null,customer:async id=>customers[id],limit:async(bucket,maximum)=>limits.push({bucket,maximum}),event:async(customer,actor,action,metadata)=>events.push({customer,actor,action,metadata}),catalog:async id=>[{serviceKey:'ups:'+'a'.repeat(24),provider:'ups',carrier:'UPS',service:'UPS Ground',internalCost:'DO-NOT-EXPOSE-'+id}],releases:async()=>[]};
 const service={checkoutTotals:async(customer,quoteId,input,actor)=>{if(quoteId!==(customer.id==='a'?quoteA:quoteB))throw Object.assign(new Error('Quote not found.'),{statusCode:404});calls.push({operation:'tax',customer:customer.id,input,actor});return {calculationOnly:true,quoteId,rateId:input.rateId,status:'sandbox',checkoutReady:false,taxAmountMinor:200,totalAmountMinor:2000};},calculate:async(customer,input,actor)=>{calls.push({operation:'rates',customer:customer.id,input,actor});return {calculationOnly:true,quoteId:customer.id==='a'?quoteA:quoteB,rates:[{amountMinor:850,carrier:'UPS',service:'Ground'}]};},verifyAddress:async(customer,input,actor)=>{calls.push({operation:'address',customer:customer.id,input,actor});return{calculationOnly:true,mode:input.mode,provider:'ups',candidates:[{city:'New York',state:'NY'}]};},readQuote:async(customer,id)=>{if(id!==(customer.id==='a'?quoteA:quoteB))throw failure('Quote not found.',404);return{calculationOnly:true,quoteId:id,rates:[]};}};
 Object.assign(service,{
  taxCategories:async(customer,input,actor)=>{calls.push({operation:'categories',customer:customer.id,input,actor});return {calculationOnly:true,items:[{code:'20010',name:'Clothing',description:'TaxJar fixture'}],total:1,hasMore:false,nextOffset:null};},
  taxMappings:async(customer,input,actor)=>{calls.push({operation:'mappings',customer:customer.id,input,actor});return {calculationOnly:true,revision:1,items:customer.id==='a'?[{kind:'unspsc',key:'14111500',treatment:'standard',productTaxCode:null}]:[],total:customer.id==='a'?1:0,hasMore:false,nextOffset:null};},
  resolveTaxItems:async(customer,input,actor)=>{calls.push({operation:'resolve',customer:customer.id,input,actor});return {calculationOnly:true,...require('../lib/taxjar-classification').resolveClassification(require('../lib/taxjar-client').normalizeTaxCart(input),{revision:1,items:customer.id==='a'?[{kind:'unspsc',key:'14111500',treatment:'standard',productTaxCode:null}]:[]}).classification};}
 });
 const carriers={publicAccounts:async()=>[{provider:'ups',name:'UPS',source:'shared',enabled:true,allowed:true,configured:true,environment:'production',credentials:{secret:'DO-NOT-EXPOSE-ACCOUNT'}}]};
 let handler;
 const server=http.createServer((req,res)=>{void handler(req,res,new URL(req.url,'http://'+req.headers.host));});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port;handler=createShippingServicesHttp({store,service,carriers,documents:createShippingDocuments(store),getStaffUser:async()=>null,publicOrigin:origin,env:{NODE_ENV:'test'}});
 async function send(payload,options={}){const response=await fetch(origin+'/api/shipping-services/mcp'+(options.query || ''),{method:options.method || 'POST',headers:{Authorization:'Bearer '+(options.token || token),Accept:'application/json, text/event-stream','Content-Type':'application/json','MCP-Protocol-Version':'2025-11-25',...(options.headers || {})},...((options.method || 'POST')==='POST'?{body:typeof payload==='string'?payload:JSON.stringify(payload)}:{})});const text=await response.text();return {status:response.status,body:text?JSON.parse(text):null,headers:response.headers};}
 let id=0;const rpc=(method,params={},options)=>send({jsonrpc:'2.0',id:++id,method,params},options);
 return {origin,store,customers,keys,events,calls,limits,send,rpc};
}
test('MCP initializes the official stateless transport and exposes only calculation tools/resources',async t=>{
 const f=await fixture(t),init=await f.rpc('initialize',{protocolVersion:'2026-07-28',capabilities:{},clientInfo:{name:'fixture',version:'1'}});assert.equal(init.status,200);assert.equal(init.body.result.protocolVersion,'2025-11-25');assert.equal(init.headers.get('mcp-session-id'),null);assert.match(init.headers.get('cache-control'),/no-store/);
 const list=await f.rpc('tools/list');assert.equal(list.status,200);assert.deepEqual(list.body.result.tools.map(value=>value.name).sort(),['shipping_calculate_checkout_totals','shipping_calculate_rates','shipping_get_documentation','shipping_get_quote','shipping_get_services','shipping_get_tax_categories','shipping_get_tax_mappings','shipping_resolve_tax_items','shipping_verify_address']);for(const tool of list.body.result.tools){assert.equal(tool.annotations.readOnlyHint,true);assert.equal(tool.annotations.destructiveHint,false);assert.ok(!/purchase|payment|booking|set_password/.test(tool.name));}
 const resources=await f.rpc('resources/list');assert.equal(resources.body.result.resources.length,4);
 const read=await f.rpc('resources/read',{uri:'dataplus-shipping://docs/mcp'});assert.ok(read.body.result.contents[0].text.includes('bearer_token_env_var'));
 const injected=await f.rpc('resources/read',{uri:'file:///etc/passwd'});assert.ok(injected.body.error);
});
test('MCP authenticates every request, isolates customers and enforces key revocation/scopes',async t=>{
 const f=await fixture(t);
 const anonymous=await f.rpc('tools/list',{}, {token:'invalid'});assert.equal(anonymous.status,401);assert.match(anonymous.headers.get('www-authenticate'),/Bearer/);
 const scopes=await f.rpc('tools/list',{}, {token:addressToken});assert.deepEqual(scopes.body.result.tools.map(value=>value.name),['shipping_verify_address']);
 const denied=await f.rpc('tools/call',{name:'shipping_calculate_rates',arguments:{}},{token:addressToken});assert.ok(denied.body.error || denied.body.result.isError);
 const own=await f.rpc('tools/call',{name:'shipping_get_quote',arguments:{quoteId:quoteA}});assert.equal(own.body.result.structuredContent.quoteId,quoteA);
 const cross=await f.rpc('tools/call',{name:'shipping_get_quote',arguments:{quoteId:quoteA}},{token:otherToken});assert.equal(cross.body.result.isError,true);assert.equal(cross.body.result.structuredContent.status,404);
 f.keys.delete(token);assert.equal((await f.rpc('tools/list')).status,401);
});
test('MCP applies existing request schemas and binds rates/address/service calls to the authenticated company',async t=>{
 const f=await fixture(t),rate={to:{line1:'350 5th Ave',city:'New York',state:'NY',postalCode:'10118',country:'US'},packages:[{weight:1,length:9.5,width:7,height:7}]};
 const result=await f.rpc('tools/call',{name:'shipping_calculate_rates',arguments:rate});assert.equal(result.body.result.structuredContent.calculationOnly,true);assert.equal(f.calls[0].customer,'a');assert.equal(f.calls[0].actor,'mcp:key-a');
 for(const extra of [{customerId:'b'},{confirmPurchase:true},{packages:Array.from({length:11},()=>rate.packages[0])}]){const bad=await f.rpc('tools/call',{name:'shipping_calculate_rates',arguments:{...rate,...extra}});assert.ok(bad.body.error || bad.body.result.isError);}
 assert.equal(f.calls.length,1);
 const address=await f.rpc('tools/call',{name:'shipping_verify_address',arguments:{mode:'zip',postalCode:'10118',country:'US'}});assert.equal(address.body.result.structuredContent.candidates[0].state,'NY');assert.ok(f.limits.some(value=>value.bucket==='addresses:a' && value.maximum===120));
 const services=await f.rpc('tools/call',{name:'shipping_get_services',arguments:{}});assert.equal(services.body.result.structuredContent.services.length,0);assert.ok(!JSON.stringify(services.body).includes('DO-NOT-EXPOSE'));
 f.customers.a.settings={serviceMode:'selected',enabledServices:['ups:'+'a'.repeat(24)],disabledServices:['ups:'+'a'.repeat(24)]};const excluded=await f.rpc('tools/call',{name:'shipping_get_services',arguments:{}});assert.equal(excluded.body.result.structuredContent.services.length,0);
 f.customers.a.settings={};const enabled=await f.rpc('tools/call',{name:'shipping_get_services',arguments:{}});assert.equal(enabled.body.result.structuredContent.services[0].enabled,true);
 const unknown=await f.rpc('tools/call',{name:'purchase_label',arguments:{}});assert.ok(unknown.body.error || unknown.body.result.isError);
 assert.ok(f.limits.every(value=>value.bucket==='api:a' || value.bucket==='addresses:a'));assert.ok(!JSON.stringify(f.events).includes('10118'));assert.ok(f.events.every(value=>value.actor==='mcp:key-a'));
});
test('MCP rejects foreign origins, URL credentials, body abuse and unsupported stream methods',async t=>{
 const f=await fixture(t);
 assert.equal((await f.rpc('tools/list',{}, {headers:{Origin:'https://untrusted.example'}})).status,403);
 const foreignHost=await new Promise((resolve,reject)=>{const request=http.request(f.origin+'/api/shipping-services/mcp',{method:'POST',headers:{Host:'untrusted.example',Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json, text/event-stream'}},response=>{response.resume();response.on('end',()=>resolve(response.statusCode));});request.on('error',reject);request.end(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'}));});assert.equal(foreignHost,403);
 assert.equal((await f.rpc('tools/list',{}, {query:'?apiKey=do-not-use-url-keys'})).status,400);
 const stream=await f.send(undefined,{method:'GET'});assert.equal(stream.status,405);assert.equal(stream.headers.get('allow'),'POST');
 assert.equal((await f.send([])).status,400);assert.equal((await f.send('{not valid json')).status,400);assert.equal((await f.send(JSON.stringify({jsonrpc:'2.0',id:1,method:'ping',padding:'x'.repeat(210000)}))).status,413);
 assert.equal((await f.rpc('ping',{}, {headers:{Accept:'application/json'}})).status,406);
 f.store.limit=async()=>{throw failure('Rate limit reached.',429);};const limited=await f.rpc('tools/list');assert.equal(limited.status,429);assert.equal(limited.headers.get('retry-after'),'60');
});
test('MCP accepts tax cart items and recalculates only the authenticated merchant saved quote',async t=>{
 const f=await fixture(t),rateId=crypto.randomUUID();
 const result=await f.rpc('tools/call',{name:'shipping_calculate_rates',arguments:{to:{line1:'350 5th Ave',city:'New York',state:'NY',postalCode:'10118',country:'US'},packages:[{weight:1,length:9,width:7,height:7}],tax:{items:[{id:'sku-1',quantity:2,unitAmountMinor:1500}]}}});assert.ok(!result.body.result.isError);assert.equal(f.calls[0].input.tax.items[0].unitAmountMinor,1500);
 const totals=await f.rpc('tools/call',{name:'shipping_calculate_checkout_totals',arguments:{quoteId:quoteA,rateId}});assert.equal(totals.body.result.structuredContent.checkoutReady,false);assert.equal(totals.body.result.structuredContent.taxAmountMinor,200);assert.equal(f.calls[1].customer,'a');
 const cross=await f.rpc('tools/call',{name:'shipping_calculate_checkout_totals',arguments:{quoteId:quoteA,rateId}},{token:otherToken});assert.equal(cross.body.result.isError,true);assert.equal(cross.body.result.structuredContent.status,404);
});
test('MCP tax references and UNSPSC resolution bind to the key company and reject owner overrides and numeric codes',async t=>{
 const f=await fixture(t),items=[{id:'cart-1',sku:'PAPER-A4',unspsc:'14111500',quantity:1,unitAmountMinor:1000}];
 const categories=await f.rpc('tools/call',{name:'shipping_get_tax_categories',arguments:{search:'clothing',limit:20}});assert.equal(categories.body.result.structuredContent.items[0].code,'20010');
 const own=await f.rpc('tools/call',{name:'shipping_get_tax_mappings',arguments:{kind:'unspsc'}});assert.equal(own.body.result.structuredContent.items.length,1);
 const other=await f.rpc('tools/call',{name:'shipping_get_tax_mappings',arguments:{}},{token:otherToken});assert.equal(other.body.result.structuredContent.items.length,0);
 const resolved=await f.rpc('tools/call',{name:'shipping_resolve_tax_items',arguments:{items}});assert.equal(resolved.body.result.structuredContent.decisions[0].source,'unspsc_mapping');assert.equal(resolved.body.result.structuredContent.resolved,true);
 const missing=await f.rpc('tools/call',{name:'shipping_resolve_tax_items',arguments:{items}},{token:otherToken});assert.equal(missing.body.result.structuredContent.resolved,false);assert.equal(missing.body.result.structuredContent.unmappedCount,1);
 const count=f.calls.length;for(const args of [{items:[{...items[0],unspsc:14111500}]},{items,customerId:'b'}]){const denied=await f.rpc('tools/call',{name:'shipping_resolve_tax_items',arguments:args});assert.ok(denied.body.error || denied.body.result.isError);}assert.equal(f.calls.length,count);
 assert.ok(f.calls.every(row=>row.actor==='mcp:key-'+row.customer));
});
test('official MCP client can discover tools and execute a ZIP lookup over Streamable HTTP',async t=>{
 let Client,StreamableHTTPClientTransport;try{const sdk=createRequire(path.resolve(__dirname,'../web/package.json'));({Client}=sdk('@modelcontextprotocol/sdk/client/index.js'));({StreamableHTTPClientTransport}=sdk('@modelcontextprotocol/sdk/client/streamableHttp.js'));}catch{return t.skip('Optional official compatibility client is not installed with web dependencies.');}
 const f=await fixture(t),client=new Client({name:'dataplus-compatibility-test',version:'1.0.0'});t.after(()=>client.close());await client.connect(new StreamableHTTPClientTransport(new URL(f.origin+'/api/shipping-services/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}}));
 assert.equal((await client.listTools()).tools.length,9);const result=await client.callTool({name:'shipping_verify_address',arguments:{mode:'zip',postalCode:'10118',country:'US'}});assert.equal(result.structuredContent.calculationOnly,true);assert.equal(result.structuredContent.candidates[0].state,'NY');
 const tax=await client.callTool({name:'shipping_resolve_tax_items',arguments:{items:[{unspsc:'14111500',quantity:1,unitAmountMinor:100}]}});assert.equal(tax.structuredContent.decisions[0].source,'unspsc_mapping');
});
