#!/usr/bin/env node
// DataPlus-specific stdio -> Streamable HTTP bridge. Node.js 20+, no dependencies.
// stdout contains MCP messages only. No credential or payload logging.
const endpointDefault='https://dataplusapp.duckdns.org/api/shipping-services/mcp';
const versions=['2025-11-25','2025-06-18','2025-03-26'];
function configuration(env=process.env){
 const endpoint=new URL(env.DATAPLUS_SHIPPING_MCP_URL || endpointDefault),token=String(env.DATAPLUS_SHIPPING_API_KEY || '');
 const local=env.DATAPLUS_SHIPPING_MCP_TEST_LOCAL==='1' && endpoint.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname);
 if(endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname!=='/api/shipping-services/mcp' || !(local || endpoint.protocol==='https:' && endpoint.hostname==='dataplusapp.duckdns.org' && (!endpoint.port || endpoint.port==='443')))throw Error('Use the trusted DataPlus shipping MCP endpoint.');
 if(!/^dps_live_[A-Za-z0-9_-]{43}$/.test(token))throw Error('Set DATAPLUS_SHIPPING_API_KEY privately before starting the bridge.');
 return {endpoint:endpoint.toString(),token};
}
async function responseJson(response){
 if(!response.headers.get('content-type')?.includes('application/json'))throw Error('DataPlus returned an unsupported response.');
 const reader=response.body.getReader(),chunks=[];let length=0;
 for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>2000000){await reader.cancel();throw Error('MCP response exceeds the bridge limit.');}chunks.push(Buffer.from(value));}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function createBridge({env=process.env,fetchImpl=fetch,write=message=>process.stdout.write(JSON.stringify(message)+'\n'),diagnostic=message=>process.stderr.write(message+'\n')}={}){
 const config=configuration(env);let protocol;
 const error=(message,code=-32000,id=null,data)=>write({jsonrpc:'2.0',id,error:{code,message,...(data?{data}:{})}});
 async function forward(message){
  const hasId=Object.hasOwn(message || {},'id'),id=hasId?message.id:null;
  if(!message || typeof message!=='object' || Array.isArray(message) || message.jsonrpc!=='2.0' || !(typeof message.method==='string' || Object.hasOwn(message,'result') || Object.hasOwn(message,'error'))){error('Invalid MCP message.',-32600,id);return;}
  try{
   const response=await fetchImpl(config.endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(35000),headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json',Accept:'application/json, text/event-stream',...(message.method==='initialize'?{}:{'MCP-Protocol-Version':protocol || versions[0]})},body:JSON.stringify(message)});
   if(response.status===202 || response.status===204)return;
   if(!response.ok){if(hasId)error(response.status===401 || response.status===403?'DataPlus rejected the company API key or access.':'DataPlus MCP request failed (HTTP '+response.status+').',-32000,id,{status:response.status,...(response.status===429?{retryAfter:response.headers.get('retry-after') || '60'}:{})});else diagnostic('A DataPlus MCP notification was rejected.');return;}
   const value=await responseJson(response);
   if(value.jsonrpc!=='2.0' || !Object.hasOwn(value,'id') || value.id!==id || !Object.hasOwn(value,'result') && !Object.hasOwn(value,'error'))throw Error('Invalid MCP reply.');
   if(message.method==='initialize' && value.result?.protocolVersion){if(!versions.includes(value.result.protocolVersion))throw Error('Update the DataPlus bridge for this protocol version.');protocol=value.result.protocolVersion;}
   if(hasId)write(value);
  }catch{if(hasId)error('DataPlus MCP could not complete this request. Check the connection; no automatic retry was sent.',-32000,id);else diagnostic('A DataPlus MCP notification could not be delivered.');}
 }
 return {forward,error};
}
async function main(){
 const bridge=createBridge();let pending='',discard=false,queued=0,chain=Promise.resolve();
 function line(value){if(!value.trim())return;let message;try{message=JSON.parse(value);}catch{bridge.error('Invalid JSON.',-32700);return;}
  if(queued>=32){bridge.error('Too many queued MCP requests. Retry later.',-32000,message?.id ?? null);return;}
  queued++;chain=chain.then(()=>bridge.forward(message)).catch(()=>bridge.error('MCP request failed.',-32000,message?.id ?? null)).finally(()=>{queued--;});
 }
 process.stdin.setEncoding('utf8');process.stdin.on('data',chunk=>{
  const parts=chunk.split('\n');for(let i=0;i<parts.length;i++){if(!discard){pending+=parts[i];if(Buffer.byteLength(pending)>200000){bridge.error('MCP request exceeds 200 KB.',-32600);pending='';discard=true;}}
   if(i<parts.length-1){if(!discard)line(pending.replace(/\r$/,''));pending='';discard=false;}}
 });
 await new Promise(resolve=>process.stdin.once('end',resolve));if(!discard && pending.trim())line(pending);await chain;
}
if(require.main===module)main().catch(()=>{process.stderr.write('DataPlus MCP bridge could not start. Check the endpoint and private API-key environment setting.\n');process.exitCode=1;});
module.exports={createBridge,configuration};
