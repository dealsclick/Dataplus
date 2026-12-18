const fail=(message,statusCode=400,code='tax_invalid')=>Object.assign(new Error(message),{statusCode,code});
const {identifier}=require('./taxjar-classification');
const publicMessages={
 tax_authentication_failed:'TaxJar rejected the saved API token for the selected environment. Update the token and test again.',
 tax_access_denied:'TaxJar denied API access. Check that this TaxJar account has API access for the selected environment.',
 tax_rate_limited:'TaxJar is limiting requests. Wait briefly and test again.',
 tax_request_rejected:'TaxJar rejected the tax request. Review the addresses, product tax codes and amounts.',
 tax_unavailable:'TaxJar is temporarily unavailable. Test the connection again shortly.'
};
function publicTaxError(error){
 if(Object.hasOwn(publicMessages,error?.code))return {code:error.code,message:publicMessages[error.code]};
 if(['tax_invalid','tax_not_configured','tax_changed'].includes(error?.code) && error.statusCode<500)return {code:error.code,message:error.message};
 return {code:'tax_unavailable',message:publicMessages.tax_unavailable};
}
const hosts={sandbox:'https://api.sandbox.taxjar.com',production:'https://api.taxjar.com'};
const integer=(value,label,max=1000000000)=>{if(!Number.isSafeInteger(value)||value<0||value>max)throw fail('Enter a valid '+label+' in cents.');return value;};
function normalizeTaxCart(input) {
 if(!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).some(key=>!['items','currency','customerReference','origin'].includes(key)) || (input.currency && input.currency!=='USD') || !Array.isArray(input.items) || !input.items.length || input.items.length>100)throw fail('Tax calculation requires 1 to 100 USD cart items.');
 if(input.customerReference!==undefined && (typeof input.customerReference!=='string' || !/^[A-Za-z0-9_.:-]{1,80}$/.test(input.customerReference)))throw fail('Enter a valid TaxJar customer reference.');
 const ids=new Set();let subtotalMinor=0;
 const items=input.items.map((item,index)=>{
  if(!item || typeof item!=='object' || Array.isArray(item) || Object.keys(item).some(key=>!['id','quantity','unitAmountMinor','discountMinor','productTaxCode','sku','unspsc'].includes(key)))throw fail('Send only item ID, SKU, UNSPSC, quantity, price, discount and optional product tax code.');
  const id=item.id===undefined?String(index+1):item.id;
  if(typeof id!=='string' || !/^[A-Za-z0-9_.:-]{1,80}$/.test(id) || ids.has(id) || !Number.isSafeInteger(item.quantity) || item.quantity<1 || item.quantity>10000)throw fail('Use unique item IDs and positive whole item quantities.');ids.add(id);
  const unitAmountMinor=integer(item.unitAmountMinor,'item price',100000000),discountMinor=integer(item.discountMinor ?? 0,'line discount');
  const gross=integer(unitAmountMinor*item.quantity,'line amount');if(discountMinor>gross)throw fail('A line discount cannot exceed its line price.');
  if(item.productTaxCode!==undefined && (typeof item.productTaxCode!=='string' || !/^\d{3,12}$/.test(item.productTaxCode)))throw fail('Enter a valid TaxJar product tax code.');
  subtotalMinor=integer(subtotalMinor+gross-discountMinor,'cart subtotal');return {id,quantity:item.quantity,unitAmountMinor,discountMinor,...(item.sku!==undefined?{sku:identifier('sku',item.sku)}:{}),...(item.unspsc!==undefined?{unspsc:identifier('unspsc',item.unspsc)}:{}),...(item.productTaxCode?{productTaxCode:item.productTaxCode}:{})};
 });
 return {items,subtotalMinor,currency:'USD',...(input.customerReference?{customerReference:input.customerReference}:{}),...(input.origin?{origin:normalizeTaxAddress(input.origin)}:{})};
}
function taxPayload({cart,from,to,shippingAmountMinor,nexusAddresses=[],customerId}) {
 integer(shippingAmountMinor,'shipping charge');
 if(from.country!=='US' || to.country!=='US' || !/^\d{5}(?:-\d{4})?$/.test(from.postalCode || '') || !/^\d{5}(?:-\d{4})?$/.test(to.postalCode || ''))throw fail('Tax calculation currently requires US origin and destination ZIP codes.');
 const address=(prefix,row)=>Object.fromEntries(Object.entries({country:'US',zip:row.postalCode,state:row.state,city:row.city,street:[row.line1,row.line2].filter(Boolean).join(' ')}).filter(([,value])=>Boolean(value)).map(([key,value])=>[prefix+'_'+key,value]));
 return {...address('from',from),...address('to',to),amount:cart.subtotalMinor/100,shipping:shippingAmountMinor/100,...(customerId?{customer_id:customerId}:{}),line_items:cart.items.map(item=>({id:item.id,quantity:item.quantity,unit_price:item.unitAmountMinor/100,discount:item.discountMinor/100,...(item.productTaxCode?{product_tax_code:item.productTaxCode}:{})})),...(nexusAddresses.length?{nexus_addresses:nexusAddresses.map(row=>({country:'US',zip:row.postalCode,state:row.state,...(row.city?{city:row.city}:{}),...(row.line1?{street:row.line1}:{})}))}:{})};
}
function normalizeTaxAddress(value){
 if(!value || typeof value!=='object' || Array.isArray(value))throw fail('Enter a valid tax calculation address.');
 const result={country:'US'};for(const key of ['line1','line2','city','state','postalCode']){if(value[key]!=null && (typeof value[key]!=='string' || value[key].length>160 || /[\x00-\x1f]/.test(value[key])))throw fail('Enter a valid tax address '+key+'.');result[key]=String(value[key] || '').trim();}
 if((value.country && value.country!=='US') || (result.state && !/^[A-Z]{2}$/.test(result.state)) || !/^\d{5}(?:-\d{4})?$/.test(result.postalCode))throw fail('Tax addresses need a US ZIP code and a valid state when provided.');return result;
}
function createTaxJarClient({fetchImpl=fetch,timeoutMs=10000}={}) {
 async function call(config,path,payload) {
  const base=hosts[config.environment];if(!base || !/^[A-Za-z0-9_-]{16,200}$/.test(config.token || '') || !['/v2/taxes','/v2/categories'].includes(path))throw fail('Configure a TaxJar token for the selected environment.',409,'tax_not_configured');
  let response;try{response=await fetchImpl(base+path,{method:payload?'POST':'GET',redirect:'error',headers:{authorization:'Bearer '+config.token,'content-type':'application/json',accept:'application/json','user-agent':'DataPlus Tax Calculation'},...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(timeoutMs)});}catch{throw fail('TaxJar did not respond. Tax was not calculated; try again before checkout.',503,'tax_unavailable');}
  if(!response.ok){const code=response.status===401?'tax_authentication_failed':response.status===403?'tax_access_denied':response.status===429?'tax_rate_limited':[400,406,422].includes(response.status)?'tax_request_rejected':'tax_unavailable';throw fail(publicMessages[code],503,code);}
  const reader=response.body?.getReader();if(!reader)throw fail('TaxJar returned an empty response.',503,'tax_unavailable');
  const chunks=[];let size=0;try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1000000)throw Error();chunks.push(Buffer.from(value));}}catch{await reader.cancel().catch(()=>{});throw fail('TaxJar returned an unreadable response.',503,'tax_unavailable');}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail('TaxJar returned an invalid response.',503,'tax_unavailable');}
 }
 async function calculate(config,input) {
  const customerId=input.cart.customerReference?(config.workspace==='customer' && config.source==='managed'?'dps:'+config.owner+':'+input.cart.customerReference:input.cart.customerReference):undefined;
  const data=await call(config,'/v2/taxes',taxPayload({...input,nexusAddresses:config.nexusAddresses || [],customerId})),tax=data.tax;
  const cents=value=>{if(typeof value!=='number' || !Number.isFinite(value) || value<0 || value>10000000)throw fail('TaxJar did not return a valid tax amount.',503,'tax_unavailable');return Math.round((value+Number.EPSILON)*100);};
  if(!tax || typeof tax.has_nexus!=='boolean' || typeof tax.freight_taxable!=='boolean')throw fail('TaxJar did not confirm the tax calculation.',503,'tax_unavailable');
  return {amountMinor:cents(tax.amount_to_collect),taxableAmountMinor:cents(tax.taxable_amount),hasNexus:tax.has_nexus,freightTaxable:tax.freight_taxable,rate:typeof tax.rate==='number' && Number.isFinite(tax.rate)?tax.rate:null,shippingTaxMinor:typeof tax.breakdown?.shipping?.tax_collectable==='number'?cents(tax.breakdown.shipping.tax_collectable):null,taxSource:['origin','destination'].includes(tax.tax_source)?tax.tax_source:null,customerExemption:['wholesale','government','marketplace','other','non_exempt'].includes(tax.exemption_type)?tax.exemption_type:null,currency:'USD',environment:config.environment,sandbox:config.environment==='sandbox',source:'taxjar'};
 }
 async function verify(config){const data=await call(config,'/v2/categories');if(!Array.isArray(data.categories) || !data.categories.length || data.categories.length>5000 || data.categories.some(row=>!/^\d{3,12}$/.test(String(row.product_tax_code || ''))))throw fail('TaxJar did not verify this API connection.',503,'tax_unavailable');return {verified:true,environment:config.environment,sandbox:config.environment==='sandbox',categories:data.categories.map(row=>({code:String(row.product_tax_code),name:String(row.name || '').slice(0,160),description:String(row.description || '').slice(0,600)}))};}
 return {calculate,verify};
}
module.exports={createTaxJarClient,normalizeTaxCart,normalizeTaxAddress,taxPayload,fail,publicTaxError};
