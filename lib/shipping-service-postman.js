// Public examples only. Credentials and customer data are never exported.
const schema='https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
const sampleShipment={
 from:{name:'Sample sender',line1:'388 South Ave',city:'Staten Island',state:'NY',postalCode:'10303',country:'US',phone:'7185550100'},
 to:{name:'Sample recipient',line1:'350 5th Ave',city:'New York',state:'NY',postalCode:'10118',country:'US',phone:'2125550100'},
 packages:[{weight:1,weightUnit:'lb',length:9.5,width:7,height:7,dimensionUnit:'in'}],residential:false,reference:'api-test'
};
const event=(listen,source)=>({listen,script:{type:'text/javascript',exec:source.trim().split('\n')}});
const bearer=variable=>({type:'bearer',bearer:[{key:'token',value:'{{'+variable+'}}',type:'string'}]});
const request=(name,method,path,description,body,events=[])=>({name,request:{method,url:'{{baseUrl}}/api/shipping-services/v1'+path,description,header:[{key:'Accept',value:'application/json'},...(body?[{key:'Content-Type',value:'application/json'}]:[])],...(body?{body:{mode:'raw',raw:JSON.stringify(body,null,2),options:{raw:{language:'json'}}}}:{})},...(events.length?{event:events}:{})});
const purchaseGuard=`
// This collection never purchases postage by default, including in collection runs.
if (pm.variables.get('allowPaidLabelPurchase') !== 'true') {
 if (pm.execution && typeof pm.execution.skipRequest === 'function') pm.execution.skipRequest();
 throw new Error('Paid label purchase skipped. Review a single-parcel quote and opt in explicitly.');
}
if (!pm.execution || typeof pm.execution.skipRequest !== 'function') throw new Error('Use a current Postman version for the paid purchase example.');
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
if (!uuid.test(pm.variables.get('quoteId') || '') || !uuid.test(pm.variables.get('rateId') || '') || !pm.variables.get('labelApiKey')) {
 pm.execution.skipRequest();
 throw new Error('Set a current quoteId, manually selected rateId, and separate labelApiKey.');
}
let idempotencyKey=pm.environment.get('purchaseIdempotencyKey');
if (!idempotencyKey) {
 idempotencyKey=pm.variables.replaceIn('{{$guid}}');
 pm.environment.set('purchaseIdempotencyKey',idempotencyKey);
}
if (!/^[A-Za-z0-9_.:-]{12,120}$/.test(idempotencyKey)) {
 pm.execution.skipRequest();
 throw new Error('Use a stable 12-120 character purchaseIdempotencyKey.');
}
// Consume the opt-in before sending. Reuse this key to inspect/recover an ambiguous result.
pm.variables.set('allowPaidLabelPurchase','false');
pm.environment.set('allowPaidLabelPurchase','false');
pm.request.body.update(JSON.stringify({quoteId:pm.variables.get('quoteId'),rateId:pm.variables.get('rateId'),idempotencyKey,confirmPurchase:true}));
`;
function postmanCollection(origin){
 return {info:{name:'DataPlus Shipping Services',schema,version:'1.4.0',description:'Import the matching environment. Set checkoutApiKey locally for calculations; keep labelApiKey separate. API keys belong to one customer. Samples use public addresses. The purchase example is skipped by default and has confirmPurchase:false in its saved body. No automatic purchase retries. Carrier postage is real when purchasing is explicitly enabled.'},auth:bearer('checkoutApiKey'),variable:[{key:'baseUrl',value:origin,type:'string'}],item:[
  {name:'Checkout calculations',auth:bearer('checkoutApiKey'),description:'Read-only checkout integration: calculates rates and verifies addresses. Never buys labels.',item:[
   request('Calculate all enabled carriers','POST','/rates','Returns all enabled account/service estimates. Review the response and copy the chosen rate id into rateId; no rate is automatically selected.',sampleShipment,[event('test',`
pm.test('Calculation succeeded',()=>pm.response.to.have.status(200));
if (pm.response.code === 200) {
 const quote=pm.response.json();
 pm.test('Calculation only',()=>pm.expect(quote.calculationOnly).to.eql(true));
 pm.environment.set('quoteId',quote.quoteId);
 pm.environment.set('rateId','');
}`)]),
   request('Estimate by destination ZIP','POST','/rates','Preliminary cart estimate only. USPS and Echo LTL support ZIP estimates. Other providers return address_required. Recalculate with the full destination before accepting checkout shipping; never treat missing rates as free shipping.',{...sampleShipment,destinationMode:'zip',to:{postalCode:'10118',country:'US'}}),
   request('Echo LTL freight rates','POST','/rates','Echo requires a freight handling group, class and pallets. Use actual total weight and known accessorials. Calculation only; never books freight.',{...sampleShipment,providers:['echosync'],packages:[{weight:150,length:48,width:40,height:36,weightUnit:'lb',dimensionUnit:'in'}],freight:{class:'70',pallets:1,residential:false,originResidential:false,originLiftgate:false,deliveryLiftgate:false}}),
   request('UPS address suggestions','POST','/addresses/verify','Show selectable street suggestions; preserve apartment and contact fields.',{mode:'address',line1:'350 5th Ave',city:'New York',state:'NY',postalCode:'10118',country:'US'}),
   request('City and state from ZIP','POST','/addresses/verify','ZIP lookup uses enabled UPS, then USPS. This does not validate a street.',{mode:'zip',postalCode:'10118',country:'US'}),
   request('Shipping and TaxJar in one call','POST','/rates','Returns shipping prices and tax for the least expensive enabled rate. Sandbox/ZIP totals are estimates and cannot finalize checkout.',{...sampleShipment,tax:{currency:'USD',items:[{id:'cart-line-1',quantity:2,unitAmountMinor:1500,discountMinor:0}]}},[event('test',"if(pm.response.code===200){const quote=pm.response.json();pm.environment.set('quoteId',quote.quoteId);pm.environment.set('rateId',quote.checkout?.rateId || '');}")]),
   request('Shipping and tax with catalog UNSPSC','POST','/rates','Requires a reviewed company UNSPSC mapping or SKU override. Unmapped items return review_required with null tax/total, while shipping rates remain available. No classifications are guessed.',{...sampleShipment,tax:{currency:'USD',items:[{id:'cart-line-1',sku:'PAPER-A4',unspsc:'14111500',quantity:2,unitAmountMinor:1500}]}}),
   request('Search TaxJar categories','GET','/tax/categories?search=clothing&limit=50&offset=0','Read-only current TaxJar code/name/description reference. A TaxJar code is different from UNSPSC.'),
   request('Read company UNSPSC mappings','GET','/tax/mappings?kind=unspsc&limit=25&offset=0','Only this key\'s company mappings and revision. Use kind=sku for SKU overrides. Settings admins manage rules; API keys cannot write them.'),
   request('Preview product tax classification','POST','/tax/resolve','No Taxes API call. Precedence: company SKU override, explicit productTaxCode, exact company UNSPSC mapping. Inspect resolved/unmappedCount/decisions; keep details in backend diagnostics.',{items:[{id:'cart-line-1',sku:'PAPER-A4',unspsc:'14111500',quantity:2,unitAmountMinor:1500}]}),
   request('Recalculate tax for selected rate','POST','/quotes/{{quoteId}}/tax','Set rateId to an enabled rate in the same saved quote. Cart prices are bound to that quote. Updated mappings are re-read. No label or tax transaction is created.',{rateId:'{{rateId}}'}),
   request('Read saved quote','GET','/quotes/{{quoteId}}','Check expiry and settings before accepting a selected estimate. Changed settings require recalculation.')
  ]},
  {name:'Customer labels — separate permission',auth:bearer('labelApiKey'),description:'Use a separate key with labels:read and labels:purchase. Account approval, purchasing activation and funds/credit are required. Single domestic parcel only. Keep paid requests out of automated checkout tests.',item:[
   request('List purchased labels','GET','/labels','Lists only this customer’s saved purchases.'),
   request('Read purchase status','GET','/labels/{{purchaseId}}','After a timeout or needs_review result, inspect this saved purchase. Do not create a new purchase.'),
   request('Download or reprint label','GET','/labels/{{purchaseId}}/file','Downloads a previously purchased PDF/PNG/GIF. Reprinting does not buy postage.'),
   request('Purchase label — explicit paid opt-in','POST','/labels','REAL POSTAGE when enabled. Review quote and rate first, then set allowPaidLabelPurchase=true for one request. The script consumes that opt-in. Preserve purchaseIdempotencyKey for the same purchase; change it deliberately only for a new shipment. This example skips by default. Never automatically retry carrier creation.',{quoteId:'{{quoteId}}',rateId:'{{rateId}}',idempotencyKey:'{{purchaseIdempotencyKey}}',confirmPurchase:false},[
    event('prerequest',purchaseGuard),event('test',`
if (pm.response.code === 200) {
 const purchase=pm.response.json();
 if (purchase.id) pm.environment.set('purchaseId',purchase.id);
 pm.test('Saved purchase result',()=>pm.expect(['purchased','needs_review','submitting','failed']).to.include(purchase.status));
}`)
   ])
  ]}
 ]};
}
function postmanEnvironment(origin){return {name:'DataPlus Shipping Services — local credentials',values:[
 {key:'baseUrl',value:origin,type:'default',enabled:true},
 ...['checkoutApiKey','labelApiKey'].map(key=>({key,value:'',type:'secret',enabled:true})),
 ...['quoteId','rateId','purchaseId','purchaseIdempotencyKey'].map(key=>({key,value:'',type:'default',enabled:true})),
 {key:'allowPaidLabelPurchase',value:'false',type:'default',enabled:true}
],_postman_variable_scope:'environment',_exported_using:'DataPlus Shipping Services 1.4.0'};}
module.exports={postmanCollection,postmanEnvironment,sampleShipment};
