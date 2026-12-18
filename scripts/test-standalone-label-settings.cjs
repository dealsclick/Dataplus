const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs');
const {Pool}=require('pg');
const {createLabelSettings}=require('../lib/standalone-label-settings');
const {createLabelPreferences,labelCarriers,serviceIdentity}=require('../lib/standalone-label-preferences');
const {createStandaloneLabelsHttp}=require('../lib/standalone-labels-http');

test('Labels starts with Next Day Air, Saver, Early and Saturday services independently of Fulfillment',()=>{
 const ups=labelCarriers().find(carrier=>carrier.id==='ups');
 for(const name of ['UPS Next Day Air','UPS Next Day Air Saver','UPS Next Day Air Early','UPS Next Day Air (Saturday)'])assert.equal(ups.services.find(service=>service.name===name)?.enabled,true,name);
 const source=fs.readFileSync(require.resolve('../server'),'utf8'),start=source.indexOf('async function standaloneLabelContext('),end=source.indexOf('\nconst standaloneLabels',start);
 const context=source.slice(start,end);assert.match(context,/standaloneLabelSettings.read/);assert.ok(!context.includes('fulfillmentOperationsSettings'));
 assert.equal(createLabelPreferences({fulfillmentOperationsSettings:{carriers:[{id:'ups',enabled:false}]}}).rateAllowed('veeqo',{carrier:'UPS',service:'UPS Next Day Air'}),true);
 assert.equal(serviceIdentity({carrier:'ups direct',service:'Next Day Air®'}).id,serviceIdentity({carrier:'UPS',service:'UPS Next Day Air'}).id);
});

test('Labels carrier switches cover all sources and a service family suppresses its variants',()=>{
 const choices={carriers:[{id:'ups',services:[{name:'UPS Next Day Air',enabled:false}]}]};
 for(const provider of ['ups','veeqo'])assert.equal(createLabelPreferences(choices).rateAllowed(provider,{carrier:'UPS',service:'UPS Next Day Air® (Saturday)'}),false);
 assert.equal(createLabelPreferences(choices).rateAllowed('ups',{carrier:'UPS',service:'UPS Next Day Air Saver'}),true);
 assert.equal(createLabelPreferences({carriers:[{id:'veeqo',enabled:false}]}).rateAllowed('veeqo',{carrier:'UPS',service:'UPS Ground'}),false);
 assert.equal(createLabelPreferences({}).rateAllowed('usps',{carrier:'USPS',service:'USPS Marketing Mail Commercial Presorted'}),false);
 assert.equal(createLabelPreferences({carriers:[{id:'usps',services:[{name:'USPS Library Mail',enabled:true}]}]}).rateAllowed('veeqo',{carrier:'USPS',service:'USPS Library Mail'}),true);
});

test('Labels carrier API protects settings edits, origin, JSON type, and does not require label purchasing permission',async()=>{
 let reads=0,writes=0,parses=0;
 const handler=createStandaloneLabelsHttp({carrierSettings:{read:async()=>{reads++;return {revision:0,carriers:[],persistent:true};},save:async input=>{writes++;return {...input,revision:1,persistent:true};}},originFor:()=> 'http://local.test',can:(user,area,action)=>area==='fulfillment' ? user.edit && action==='edit' : user.view && action==='view',parseBody:async()=>{parses++;return {revision:0,carriers:[]};},sendJson:(res,status,body)=>Object.assign(res,{status,body})});
 async function call(method,user,headers={}){const res={};await handler({method,headers:{host:'local.test',origin:'http://local.test','content-type':'application/json',...headers}},res,new URL('http://local.test/api/shipping-labels/carriers'),user);return res;}
 const view=await call('GET',{view:true});assert.equal(view.status,200);assert.equal(view.body.canManage,false);
 assert.equal((await call('PUT',{view:true})).status,403);assert.equal(writes,0);assert.equal(parses,0);
 assert.equal((await call('PUT',{edit:true},{origin:'https://foreign.invalid'})).status,403);
 assert.equal((await call('PUT',{edit:true},{'sec-fetch-site':'cross-site'})).status,403);
 assert.equal((await call('PUT',{edit:true},{'content-type':'text/plain'})).status,415);
 const saved=await call('PUT',{edit:true});assert.equal(saved.status,200);assert.equal(saved.body.canManage,true);assert.equal(writes,1);assert.equal(reads,1);
});

const connectionString=process.env.COMPANY_TEST_DATABASE_URL;
test('PostgreSQL Labels preferences persist, isolate companies, reject stale saves and never alter Fulfillment',{skip:!connectionString},async t=>{
 const url=new URL(connectionString);assert.ok(['127.0.0.1','localhost'].includes(url.hostname)&&url.pathname.endsWith('_company_test'),'Use an isolated local _company_test database.');
 const schema='label_settings_'+crypto.randomBytes(6).toString('hex'),admin=new Pool({connectionString});await admin.query('CREATE SCHEMA '+schema);
 const pool=new Pool({connectionString,options:'-c search_path='+schema});t.after(async()=>{await pool.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();});
 await pool.query('CREATE TABLE state_documents(doc_key text PRIMARY KEY,data jsonb)');
 const fulfillment={carriers:[{id:'ups',enabled:false,services:[{name:'UPS Next Day Air',enabled:false}]}],rules:[{id:'preserve-automatic-rule'}],defaultPrintSize:'4x6'};
 await pool.query('INSERT INTO state_documents VALUES($1,$2)',['fulfillmentOperationsSettings',fulfillment]);
 const a=createLabelSettings({getPool:()=>pool}),b=createLabelSettings({getPool:()=>pool,tenantId:'test-tenant',companyId:'other-company'});
 const initial=await a.read();assert.equal(initial.revision,0);assert.equal(initial.carriers.find(carrier=>carrier.id==='ups').enabled,true);
 assert.equal((await pool.query('SELECT count(*)::int AS count FROM shipping_label_preferences')).rows[0].count,0,'Reading does not create customer preference rows.');
 const nextDay=initial.carriers.find(carrier=>carrier.id==='ups').services.find(service=>service.name==='UPS Next Day Air');
 const saved=await a.save({revision:0,carriers:[{id:'ups',enabled:true,services:[{id:nextDay.id,enabled:false}]}]});
 assert.equal(saved.revision,1);assert.equal(saved.carriers.find(carrier=>carrier.id==='ups').services.find(service=>service.id===nextDay.id).enabled,false);
 assert.equal((await b.read()).carriers.find(carrier=>carrier.id==='ups').services.find(service=>service.id===nextDay.id).enabled,true);
 assert.equal((await createLabelSettings({getPool:()=>pool}).read()).revision,1);
 await assert.rejects(a.save({revision:0,carriers:[]}),error=>error.statusCode===409);
 for(const carriers of [[null],[{id:'injected',enabled:true,services:[]}],[{id:'ups',enabled:true,services:[{id:nextDay.id,enabled:true,price:0}]}]])await assert.rejects(a.save({revision:1,carriers}),error=>error.statusCode===400);
 assert.equal((await a.read()).revision,1);
 await a.discover('veeqo',[{carrier:'UPS',service:'UPS Next Day Air® (Saturday)',remoteShipmentId:'PRIVATE',amount:123},{carrier:'Regional Preview',service:'Regional Express'}]);
 await a.discover('ups',[{carrier:'UPS',service:'UPS Next Day Air (Saturday)'}]);
 const discovered=await a.read(),saturday=discovered.carriers.find(carrier=>carrier.id==='ups').services.find(service=>service.name==='UPS Next Day Air (Saturday)');
 assert.deepEqual(saturday.providers.sort(),['ups','veeqo']);assert.equal(createLabelPreferences(discovered).rateAllowed('veeqo',{carrier:'UPS',service:saturday.name}),false);
 assert.ok(discovered.carriers.some(carrier=>carrier.name==='Regional Preview'));assert.ok(!(await b.read()).carriers.some(carrier=>carrier.name==='Regional Preview'));
 assert.ok(!JSON.stringify(discovered).includes('PRIVATE'));assert.ok(!JSON.stringify(discovered).includes('"amount":'));
 const attempts=await Promise.allSettled([a.save({revision:1,carriers:[{id:'ups',enabled:false,services:[]}]}),a.save({revision:1,carriers:[{id:'usps',enabled:false,services:[]}]})]);
 assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1);assert.equal(attempts.find(result=>result.status==='rejected').reason.statusCode,409);
 assert.deepEqual((await pool.query('SELECT data FROM state_documents WHERE doc_key=$1',['fulfillmentOperationsSettings'])).rows[0].data,fulfillment);
});
