// Explicit operator provisioning for the first, affiliated calculation-only client.
// Creates no user/password/key and never provisions legacy operational companies.
const path=require('node:path');
const db=require('../db');
const {createShippingServiceStore}=require('../lib/shipping-services-store');
const {createShippingDocuments}=require('../lib/shipping-services-docs');
const {createCarrierCredentials}=require('../lib/carrier-credentials');
const {ready}=require('../lib/shipping-services-carriers');
async function main(){
 const apply=process.argv.includes('--apply'),pool=db.getPool();if(!pool)throw new Error('PostgreSQL is required.');
 const store=createShippingServiceStore({getPool:()=>pool}),credentials=createCarrierCredentials({directory:path.join(__dirname,'../data')});
 const settings=(await pool.query("SELECT data FROM state_documents WHERE doc_key='systemSettings'")).rows[0]?.data || {};
 const accounts={ups:credentials.getUps(),usps:credentials.getUsps(),echosync:credentials.getEchoSync(),veeqo:{apiKey:settings.veeqoApiKey || process.env.VEEQO_API_KEY,accessToken:settings.veeqoAccessToken || process.env.VEEQO_ACCESS_TOKEN}};
 const sharedProviders=Object.keys(accounts).filter(provider=>ready(provider,accounts[provider]));
 if(!apply){console.log(JSON.stringify({dryRun:true,name:'BuySupply',slug:'buysupply',sharedProviders,usersCreated:0,keysCreated:0}));await pool.end();return;}
 const existing=(await store.listCustomers()).find(c=>c.slug==='buysupply');
 const customer=existing || await store.createCustomer({name:'BuySupply',slug:'buysupply',sharedProviders},'deployment');
 const docs=createShippingDocuments(store),releases=await store.releases(true);
 if(!releases.some(r=>r.version==='1.0.0'))await store.saveRelease({version:'1.0.0',title:'Shipping calculations and customer portal',notes:'Separate customer logins; shared or customer-owned carrier accounts; carrier/service preferences; address suggestions and ZIP lookup; company-scoped calculation API; revocable keys; Django/Nuxt integration examples. No label, postage, pickup or freight purchases.',documentation:docs.guide,published:true},'deployment');
 console.log(JSON.stringify({created:!existing,customer:{id:customer.id,name:customer.name,slug:customer.slug,sharedProviders:customer.sharedProviders},usersCreated:0,keysCreated:0,portal:'/shipping',management:'/settings?tab=shipping-services',calculationOnly:true}));
 await pool.end();
}
main().catch(error=>{console.error(error.code || error.message);process.exitCode=1;});
