const invalid=message=>Object.assign(new Error(message),{statusCode:400,code:'tax_invalid'});
function identifier(kind,value){
 if(typeof value!=='string' || !['sku','unspsc'].includes(kind))throw invalid('Send SKU and UNSPSC identifiers as strings.');
 const key=value.trim();
 if(kind==='unspsc'?!/^\d{8}$/.test(key):!key || key.length>80 || /[\x00-\x1f\x7f]/.test(key))throw invalid(kind==='unspsc'?'UNSPSC must be an eight-digit string.':'Enter a SKU of 1 to 80 characters without control characters.');
 return key;
}
function normalizeChanges(input){
 if(!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).some(key=>!['revision','upserts','deletes'].includes(key)) || !Number.isSafeInteger(input.revision) || input.revision<0)throw invalid('Send the saved mapping revision and mapping changes.');
 const upserts=input.upserts ?? [],deletes=input.deletes ?? [];
 if(!Array.isArray(upserts) || !Array.isArray(deletes) || upserts.length+deletes.length<1 || upserts.length+deletes.length>1000)throw invalid('Send 1 to 1,000 mapping changes at a time.');
 const seen=new Set();
 function unique(row){const value=JSON.stringify([row.kind,row.key]);if(seen.has(value))throw invalid('Each SKU or UNSPSC may occur only once in a mapping update.');seen.add(value);return row;}
 return {revision:input.revision,upserts:upserts.map(row=>{
  if(!row || typeof row!=='object' || Array.isArray(row) || Object.keys(row).some(key=>!['kind','key','treatment','productTaxCode','label'].includes(key)) || !['standard','category'].includes(row.treatment))throw invalid('Choose an exact SKU or UNSPSC and its reviewed tax treatment.');
  const key=identifier(row.kind,row.key),label=row.label ?? '';
  if(typeof label!=='string' || label.length>160 || /[\x00-\x1f\x7f]/.test(label))throw invalid('Use a mapping label of up to 160 characters.');
  if(row.treatment==='category' && (typeof row.productTaxCode!=='string' || !/^\d{3,12}$/.test(row.productTaxCode)))throw invalid('Choose a valid TaxJar category code.');
  if(row.treatment==='standard' && row.productTaxCode!=null && row.productTaxCode!=='')throw invalid('Standard tax treatment does not use a product tax code.');
  return unique({kind:row.kind,key,treatment:row.treatment,productTaxCode:row.treatment==='category'?row.productTaxCode:null,label:label.trim()});
 }),deletes:deletes.map(row=>{if(!row || typeof row!=='object' || Array.isArray(row) || Object.keys(row).some(key=>!['kind','key'].includes(key)))throw invalid('Choose the mapping to remove.');return unique({kind:row.kind,key:identifier(row.kind,row.key)});})};
}
function resolveClassification(cart,snapshot={revision:0,items:[]}){
 const sku=new Map(),unspsc=new Map();for(const row of snapshot.items)(row.kind==='sku'?sku:unspsc).set(row.key,row);
 const decisions=[],items=cart.items.map(item=>{
  const override=item.sku && sku.get(item.sku),mapping=override || (!item.productTaxCode && item.unspsc && unspsc.get(item.unspsc));
  let source,treatment,productTaxCode=null;
  if(mapping){source=override?'sku_override':'unspsc_mapping';treatment=mapping.treatment;productTaxCode=mapping.productTaxCode;}
  else if(item.productTaxCode){source='request';treatment='category';productTaxCode=item.productTaxCode;}
  else if(item.sku || item.unspsc){source='unmapped';treatment=null;}
  else{source='taxjar_default';treatment='standard';}
  decisions.push({lineId:item.id,...(item.sku?{sku:item.sku}:{}),...(item.unspsc?{unspsc:item.unspsc}:{}),source,treatment,productTaxCode,...(mapping?{mappingKey:mapping.key,label:mapping.label}:{})});
  const {productTaxCode:original,...base}=item;return {...base,...(productTaxCode?{productTaxCode}:{})};
 });
 const unresolved=decisions.filter(row=>row.source==='unmapped');
 return {cart:{...cart,items},classification:{revision:snapshot.revision,resolved:!unresolved.length,unmappedCount:unresolved.length,decisions}};
}
module.exports={identifier,normalizeChanges,resolveClassification};
