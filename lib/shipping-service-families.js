// Service families are carrier-wide controls; individual service keys remain source-specific.
const uspsFamilies=[
 ['returns','USPS Returns','return'],
 ['priority_mail_express','Priority Mail Express','priority[ _-]*mail[ _-]*express|express[ _-]*mail'],
 ['ground_advantage','Ground Advantage','ground[ _-]*advantage'],
 ['priority_mail','Priority Mail','priority[ _-]*mail'],
 ['media_mail','Media Mail','media[ _-]*mail'],
 ['library_mail','Library Mail','library[ _-]*mail'],
 ['marketing_mail','Marketing Mail','marketing[ _-]*mail'],
 ['bound_printed_matter','Bound Printed Matter','bound[ _-]*printed|heavy[ _-]*printed'],
 ['parcel_select','Parcel Select','parcel[ _-]*select'],
 ['connect_local','USPS Connect Local','connect[ _-]*local'],
 ['connect_regional','USPS Connect Regional','connect[ _-]*regional'],
 ['connect_mail','USPS Connect Mail','connect[ _-]*mail'],
 ['first_class','First-Class Mail','first[ _-]*class'],
 ['retail_ground','Retail Ground','retail[ _-]*ground'],
 ['other','Other USPS services','.']
];
function serviceFamily(row){
 if(!/^(usps\b|united states postal)/i.test(String(row.carrier || '').trim()))return null;
 const value=String(row.service || row.raw?.mailClass || 'Other');
 const [id,name]=uspsFamilies.find(([, ,pattern])=>new RegExp(pattern,'i').test(value)) || uspsFamilies.at(-1);
 return {familyKey:'usps:'+id,familyName:name};
}
function withFamily(row){return {...row,...serviceFamily(row)};}
const familyKeys=uspsFamilies.map(([id])=>'usps:'+id);
module.exports={serviceFamily,withFamily,familyKeys};
