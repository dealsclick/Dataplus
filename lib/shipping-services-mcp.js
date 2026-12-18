const fs=require('node:fs'),path=require('node:path');
const {McpServer,fromJsonSchema}=require('@modelcontextprotocol/server');
const {NodeStreamableHTTPServerTransport}=require('@modelcontextprotocol/node');
const {openapi}=require('./shipping-services-docs');
const {failure}=require('./shipping-services-store');
const {normalizeSettings,enabledAccount,enabledService}=require('./shipping-services');
const mcpGuide=fs.readFileSync(path.join(__dirname,'../docs/shipping-services/mcp.md'),'utf8');
const freightReference=require('../docs/shipping-services/freight-reference.json');
const protocols=['2025-11-25','2025-06-18','2025-03-26'];
const empty={type:'object',properties:{},additionalProperties:false};
const json=value=>({content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value});
// The SDK caches compiled validators globally. Reuse only immutable input schemas;
// each request still creates its own server bound to the freshly authenticated key.
let inputSchemas;
function schemas(origin){
 if(inputSchemas)return inputSchemas;
 const document=openapi(origin);
 const resolve=value=>Array.isArray(value)?value.map(resolve):value && typeof value==='object'?value.$ref?resolve(document.components.schemas[value.$ref.split('/').at(-1)]):Object.fromEntries(Object.entries(value).map(([key,item])=>[key,resolve(item)])):value;
 return inputSchemas={plan:fromJsonSchema(resolve(document.components.schemas.PlanRequest)),rate:fromJsonSchema(resolve(document.components.schemas.RateRequest)),address:fromJsonSchema(resolve(document.components.schemas.AddressRequest)),empty:fromJsonSchema(empty),quote:fromJsonSchema({type:'object',additionalProperties:false,required:['quoteId'],properties:{quoteId:{type:'string',format:'uuid'}}}),docs:fromJsonSchema({type:'object',additionalProperties:false,properties:{section:{type:'string',enum:['integration','openapi','mcp','freight','planning'],default:'integration'}}})};
}
function createShippingMcpServer({key,store,service,carriers,documents,origin,observeResult}){
 const server=new McpServer({name:'dataplus-shipping',version:'1.5.0'},{supportedProtocolVersions:protocols,logger:{},maxToolInputElements:2500,instructions:'Shipping calculations only. Verify an address, inspect available services, compare rates, and read saved quotes. Prices are integer US cents. No tool buys labels, books freight, charges money, or changes settings. Never treat unavailable rates as free shipping. Keep API keys out of tool arguments.'});
 const schema=schemas(origin),actor='mcp:'+key.id;
 function register(name,title,description,inputSchema,scope,operation,external=false){
  if(!key.scopes.includes(scope))return;
  server.registerTool(name,{title,description,inputSchema,annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:!['shipping_calculate_rates','shipping_compare_options'].includes(name),openWorldHint:external}},async input=>{
   try{
    const current=await store.customer(key.customer.id);if(!current.active)throw failure('Shipping service is disabled for this customer.',403);
    const result=await operation(current,input);await store.event(current.id,actor,'mcp_tool_called',{tool:name});observeResult?.(200,result);return json(result);
   }catch(error){const status=Number(error.statusCode) || 500;observeResult?.(status,{});return {isError:true,...json({...(error.code==='full_address_required'?{code:error.code,fullAddressRequired:true}:{}),error:status<500?error.message:'Shipping calculation is temporarily unavailable. Try again shortly.',status,calculationOnly:true})};}
  });
 }
 register('shipping_calculate_rates','Compare shipping rates','Calculate shipping estimates from all enabled connected carrier accounts. Uses the company’s saved origin when from is omitted. Provide packed parcels; omit providers to query all enabled accounts. Use destinationMode zip with a US destination postalCode for preliminary USPS/Echo estimates; those rates cannot be selected at final checkout. Use full address for other carriers and final checkout. Freight estimates need providers echosync, class, pallets, total handling weight and known accessorials. Read shipping_get_documentation with section freight for all 18 class meanings, density limitations and product/category mapping guidance; never guess a class from a product name. This never buys postage.',schema.rate,'rates:read',(customer,input)=>service.calculate(customer,input,actor),true);
 register('shipping_compare_options','Compare packing and shipping options','Supply items with quantities, actual packed measurements and explicit packing restrictions for automatic planning; or send complete prepared options; or both. Compares enabled carriers/services for complete combined, separate, pallet and mixed shipment plans. Returns a compact shipping price for checkout. Read documentation section planning for schema, limits and Django/Nuxt integration. Never infers freight class, buys labels or treats partial group totals as complete shipping.',schema.plan,'rates:read',(customer,input)=>service.plan(customer,input,actor),true);
 register('shipping_verify_address','Verify a shipping address','Return selectable UPS street suggestions, or use mode zip for city/state lookup with USPS fallback. Preserve unit/contact fields when applying a suggestion. This never changes saved addresses.',schema.address,'addresses:verify',async(customer,input)=>{await store.limit('addresses:'+customer.id,120);return service.verifyAddress(customer,input,actor);},true);
 register('shipping_get_quote','Read a saved shipping quote','Read a quote belonging to this company. Expired or changed settings require recalculation. This does not lock a carrier price.',schema.quote,'rates:read',(customer,input)=>service.readQuote(customer,input.quoteId));
 register('shipping_get_services','Discover enabled carriers and services','Return only this company’s enabled carrier accounts and services. Disabled choices are omitted; manage them in the customer portal.',schema.empty,'rates:read',async customer=>{
  const settings=normalizeSettings(customer.settings);
  const accounts=(await carriers.publicAccounts(customer)).filter(account=>enabledAccount(settings,account) && account.configured).map(({provider,name,source,enabled,allowed,configured,environment})=>({provider,name,source,enabled,allowed,configured,environment}));
  const services=(await store.catalog(customer.id)).filter(row=>enabledService(settings,row) && accounts.some(account=>account.provider===row.provider)).map(({serviceKey,provider,carrier,service,familyKey,familyName})=>({serviceKey,provider,carrier,service,...(familyKey?{familyKey,familyName}:{}),enabled:true}));
  const latest=await store.customer(customer.id);if(!latest.active || latest.revision!==customer.revision)throw failure('Shipping preferences changed. Request enabled services again.',409);
  return {calculationOnly:true,accounts,serviceMode:settings.serviceMode,services};
 });
 register('shipping_get_documentation','Read shipping integration documentation','Read the Django/Nuxt guide, OpenAPI, MCP setup, or section freight for Echo prerequisites, class meanings and product/category mapping guidance. Does not return credentials or private staff pricing.',schema.docs,'rates:read',async(_customer,input)=>input.section==='planning'?{calculationOnly:true,content:fs.readFileSync(path.join(__dirname,'../docs/shipping-services/planning.md'),'utf8')}:input.section==='freight'?{calculationOnly:true,reference:freightReference}:input.section==='openapi'?{calculationOnly:true,document:documents.openapi(origin)}:input.section==='mcp'?{calculationOnly:true,version:'1.5.0',content:mcpGuide}:{calculationOnly:true,...await documents.current()});
 for(const [name,uri,title,mimeType,read] of [
  ['integration-guide','dataplus-shipping://docs/integration','Django and Nuxt shipping integration','text/markdown',async()=>(await documents.current()).documentation],
  ['calculation-openapi','dataplus-shipping://docs/openapi','Checkout calculation OpenAPI','application/json',async()=>JSON.stringify(documents.openapi(origin),null,2)],
  ['freight-reference','dataplus-shipping://docs/freight','Echo requirements and freight class meanings','application/json',async()=>JSON.stringify(freightReference,null,2)],
  ['planning-guide','dataplus-shipping://docs/planning','Item packing and prepared shipping comparisons','text/markdown',async()=>fs.readFileSync(path.join(__dirname,'../docs/shipping-services/planning.md'),'utf8')],
  ['mcp-guide','dataplus-shipping://docs/mcp','MCP connection guide','text/markdown',async()=>mcpGuide]
 ])server.registerResource(name,uri,{title,mimeType,description:'Shipping calculation documentation. Contains no API keys or customer credentials.'},async resource=>({contents:[{uri:resource.href,mimeType,text:await read()}]}));
 return server;
}
function createShippingMcpHttp({store,service,carriers,documents,readBody,originFor,env=process.env}){
 return async function handle(req,res,url,requestLog){
  const origin=originFor(req),host=String(req.headers.host || ''),local=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const configured=new URL(origin);if(env.NODE_ENV!=='production' && !['localhost','127.0.0.1','[::1]'].includes(configured.hostname))throw failure('Local MCP must use a loopback hostname.',403);
  const allowedHost=host===configured.host || local && ['127.0.0.1','localhost','[::1]'].some(value=>host===value+':'+(env.PORT || '4173'));
  if(!allowedHost || req.headers.origin && req.headers.origin!==origin || req.headers['sec-fetch-site']==='cross-site')throw failure('Use the configured Shipping Services MCP origin.',403);
  if(url.search)throw failure('Send the API key in the Authorization header, never in the MCP URL. Query parameters are not supported.');
  const bearer=String(req.headers.authorization || '').match(/^Bearer (dps_live_[A-Za-z0-9_-]{43})$/)?.[1],key=await store.authenticateKey(bearer);
  if(!key){res.setHeader('WWW-Authenticate','Bearer realm="DataPlus Shipping Services"');throw failure('A valid Shipping Services API key is required.',401);}
  requestLog?.context({customerId:key.customer.id,actorId:key.id,source:'mcp',path:'/mcp'});
  if(!key.scopes.some(scope=>['rates:read','addresses:verify'].includes(scope)))throw failure('Use a key with shipping calculation or address scope.',403);
  await store.limit('api:'+key.customer.id,60);
  if(req.method!=='POST'){res.setHeader('Allow','POST');throw failure('Use Streamable HTTP POST. This stateless server has no SSE event stream or session to delete.',405);}
  const input=await readBody(req);
  if(input.method==='tools/call')requestLog?.tool(input.params?.name);
  else if(['initialize','notifications/initialized','ping','tools/list','resources/list','resources/read'].includes(input.method))requestLog?.suppress();
  else requestLog?.tool('unknown');
  const server=createShippingMcpServer({key,store,service,carriers,documents,origin,observeResult:requestLog?.response}),transport=new NodeStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
  res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
  res.once('close',()=>{void server.close().catch(()=>{});});
  try{await server.connect(transport);await transport.handleRequest(req,res,input);}catch(error){await server.close().catch(()=>{});if(!res.headersSent)throw failure('MCP request could not be processed.',503);}
  return true;
 };
}
module.exports={createShippingMcpHttp,createShippingMcpServer,protocols};
