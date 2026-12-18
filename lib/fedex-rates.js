const crypto=require('node:crypto');
const tokens=new Map();
const clean=value=>String(value ?? '').trim();
function configured(credentials={}){return Boolean(credentials.clientId && credentials.clientSecret && credentials.accountNumber);}
function base(credentials){return credentials.environment==='test'?'https://apis-sandbox.fedex.com':'https://apis.fedex.com';}
async function accessToken(credentials,fetchImpl=fetch){
 if(!configured(credentials))throw new Error('FedEx requires a client ID, client secret and account number.');
 const key=crypto.createHash('sha256').update(JSON.stringify([base(credentials),credentials.clientId,credentials.clientSecret])).digest('hex'),cached=tokens.get(key);
 if(cached?.expiresAt>Date.now()+60000)return cached.token;
 if(cached?.pending)return cached.pending;
 const pending=(async()=>{
  const response=await fetchImpl(base(credentials)+'/oauth/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:credentials.clientId,client_secret:credentials.clientSecret}).toString()});
  const data=await response.json();if(!response.ok || !data.access_token)throw new Error('FedEx authentication failed. Check the credentials and environment.');
  tokens.set(key,{token:data.access_token,expiresAt:Date.now()+Math.min(Number(data.expires_in)||3600,3600)*1000});return data.access_token;
 })().catch(error=>{tokens.delete(key);throw error;});tokens.set(key,{pending});return pending;
}
function requestBody(shipment,credentials){
 const address=a=>({streetLines:[a.line1,a.line2].filter(Boolean),city:a.city,stateOrProvinceCode:a.state,postalCode:a.postalCode,countryCode:a.country});
 const p=shipment.packages;
 return {accountNumber:{value:clean(credentials.accountNumber)},rateRequestControlParameters:{returnTransitTimes:true},requestedShipment:{shipper:{address:address(shipment.from)},recipient:{address:{...address(shipment.to),residential:shipment.residential!==false}},shipDateStamp:shipment.shipDate,pickupType:'DROPOFF_AT_FEDEX_LOCATION',packagingType:'YOUR_PACKAGING',rateRequestType:['ACCOUNT'],totalPackageCount:p.length,requestedPackageLineItems:p.map((parcel,index)=>({sequenceNumber:index+1,groupPackageCount:1,weight:{units:'LB',value:parcel.weight},dimensions:{length:Math.ceil(parcel.length),width:Math.ceil(parcel.width),height:Math.ceil(parcel.height),units:'IN'}}))}};
}
async function quote(shipment,credentials,fetchImpl=fetch){
 const token=await accessToken(credentials,fetchImpl);
 const response=await fetchImpl(base(credentials)+'/rate/v1/rates/quotes',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{authorization:'Bearer '+token,'content-type':'application/json','x-locale':'en_US'},body:JSON.stringify(requestBody(shipment,credentials))});
 const data=await response.json();if(!response.ok)throw new Error('FedEx rates failed: '+(data.errors || []).map(e=>clean(e.message || e.code)).join('; ').slice(0,300));
 return {rates:(data.output?.rateReplyDetails || []).flatMap(row=>{
  const rated=row.ratedShipmentDetails || [],account=rated.filter(r=>/^ACCOUNT|^PAYOR_ACCOUNT|^RATED_ACCOUNT/.test(r.rateType || '')),chosen=account.length?account:rated;
  return chosen.map((r,index)=>({id:row.serviceType+':'+index,carrier:'FedEx',service:row.serviceName || row.serviceDescription?.description || row.serviceType,serviceCode:row.serviceType,amount:Number(r.totalNetCharge ?? r.totalNetFedExCharge),currency:r.currency || 'USD',deliveryEstimate:row.commit?.dateDetail?.dayFormat || row.operationalDetail?.transitTime || '',warning:account.length?'':'FedEx returned a published rate; account pricing was not identified.'}));
 })};
}
module.exports={configured,accessToken,requestBody,quote};
