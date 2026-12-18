const {seal,unseal,encryptionKey}=require('./encrypted-credentials');
const {fail}=require('./taxjar-client');
const {createTaxMappingStore,mappingSchema}=require('./taxjar-mapping-store');
const schema=`CREATE TABLE IF NOT EXISTS dataplus_taxjar_connections(workspace text NOT NULL,owner_id text NOT NULL,revision bigint NOT NULL DEFAULT 1,settings jsonb NOT NULL,secret jsonb,verified_at timestamptz,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace,owner_id));
CREATE TABLE IF NOT EXISTS dataplus_taxjar_events(id bigserial PRIMARY KEY,workspace text NOT NULL,owner_id text NOT NULL,actor text NOT NULL,action text NOT NULL,metadata jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now());`+mappingSchema;
const states=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
function scope(workspace,owner){if(!['native','provider','customer'].includes(workspace) || typeof owner!=='string' || !/^[A-Za-z0-9_:/-]{1,120}$/.test(owner))throw fail('Invalid tax workspace.');return [workspace,owner];}
function createTaxJarStore({getPool,env=process.env}) {
 let ready;const pool=()=>{const value=getPool();if(!value)throw fail('TaxJar settings require PostgreSQL.',503);return value;};
 async function init(){if(!ready)ready=(async()=>{const client=await pool().connect();try{await client.query('BEGIN');await client.query("SET LOCAL statement_timeout='15s'");await client.query("SELECT pg_advisory_xact_lock(hashtext('dataplus-taxjar-v1'))");await client.query(schema);await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}})().catch(error=>{ready=null;throw error;});await ready;}
 async function row(workspace,owner,client){await init();return (await (client || pool()).query('SELECT * FROM dataplus_taxjar_connections WHERE workspace=$1 AND owner_id=$2',scope(workspace,owner))).rows[0] || null;}
 const visible=value=>({enabled:false,source:'own',environment:'sandbox',nexusAddresses:[],...(value?.settings || {}),revision:Number(value?.revision || 0),tokenConfigured:Boolean(value?.secret),verifiedAt:value?.verified_at || null,encryptionConfigured:Boolean(encryptionKey(env))});
 async function read(workspace,owner){return visible(await row(workspace,owner));}
 async function save(workspace,owner,input,actor){
  scope(workspace,owner);if(!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).some(key=>!['revision','enabled','source','environment','token','clearToken','nexusAddresses'].includes(key)) || !Number.isSafeInteger(input.revision) || input.revision<0 || typeof input.enabled!=='boolean' || !['sandbox','production'].includes(input.environment) || !['own','managed'].includes(input.source) || (workspace!=='customer' && input.source!=='own') || !Array.isArray(input.nexusAddresses) || input.nexusAddresses.length>50)throw fail('Choose valid TaxJar connection settings.');
  if((input.token!==undefined && typeof input.token!=='string') || (input.token && !/^[A-Za-z0-9_-]{16,200}$/.test(input.token)) || (input.clearToken!==undefined && typeof input.clearToken!=='boolean'))throw fail('Enter a valid TaxJar API token and removal choice.');
  const nexusAddresses=input.nexusAddresses.map(address=>{if(!address || Object.keys(address).some(key=>!['country','state','postalCode','city','line1'].includes(key)) || (address.country && address.country!=='US') || !states.has(address.state) || !/^\d{5}(?:-\d{4})?$/.test(address.postalCode || '') || ['city','line1'].some(key=>address[key]!==undefined && (typeof address[key]!=='string' || address[key].length>160)))throw fail('Nexus addresses require a US state and ZIP.');return {country:'US',state:address.state,postalCode:address.postalCode,city:address.city || '',line1:address.line1 || ''};});
  if(input.source==='managed' && (input.token || (input.enabled && !nexusAddresses.length)))throw fail('Managed tax calculation needs this company’s explicit nexus addresses; do not enter a shared token here.');
  await init();const client=await pool().connect();
  try{await client.query('BEGIN');await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",['taxjar:'+workspace+':'+owner]);const current=await row(workspace,owner,client);
   if(Number(current?.revision || 0)!==input.revision)throw fail('Tax settings changed. Reload before saving.',409);
   let secret=input.source==='own' && !input.clearToken?current?.secret || null:null;
   if(current?.settings.environment!==input.environment || current?.settings.source!==input.source)secret=null;
   if(input.token)secret=seal({workspace,owner,environment:input.environment,token:input.token},env);
   if(input.enabled && input.source==='own' && !secret)throw fail('Save a token for this environment before enabling TaxJar.');
   const settings={enabled:input.enabled,source:input.source,environment:input.environment,nexusAddresses};
   await client.query('INSERT INTO dataplus_taxjar_connections(workspace,owner_id,settings,secret) VALUES($1,$2,$3,$4) ON CONFLICT(workspace,owner_id) DO UPDATE SET settings=excluded.settings,secret=excluded.secret,revision=dataplus_taxjar_connections.revision+1,verified_at=NULL,updated_at=now()',[workspace,owner,settings,secret]);
   await client.query("INSERT INTO dataplus_taxjar_events(workspace,owner_id,actor,action,metadata) VALUES($1,$2,$3,'connection_saved',$4)",[workspace,owner,actor,{environment:input.environment,enabled:input.enabled,source:input.source}]);await client.query('COMMIT');return read(workspace,owner);
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
 async function runtime(workspace,owner,{allowDisabled=false}={}){
  const value=await row(workspace,owner);if(!value || (!allowDisabled && !value.settings.enabled))throw fail('TaxJar is not enabled for this workspace.',409,'tax_not_configured');
  let selected=value,selectedScope=scope(workspace,owner);
  if(value.settings.source==='managed'){if(!value.settings.nexusAddresses.length)throw fail('Configure this company’s nexus addresses for managed tax calculation.',409,'tax_not_configured');selected=await row('provider','platform');selectedScope=['provider','platform'];if(!selected?.settings.enabled || selected.settings.environment!==value.settings.environment)throw fail('The managed TaxJar connection is unavailable for this environment.',409,'tax_not_configured');}
  const privateValue=unseal(selected.secret,env);if(!privateValue || privateValue.workspace!==selectedScope[0] || privateValue.owner!==selectedScope[1] || privateValue.environment!==selected.settings.environment)throw fail('This TaxJar credential does not belong to the selected workspace.',409,'tax_not_configured');
  return {...value.settings,token:privateValue.token,revision:Number(value.revision),providerRevision:Number(selected.revision),workspace,owner};
 }
 async function verified(workspace,owner,revision){await init();await pool().query('UPDATE dataplus_taxjar_connections SET verified_at=now() WHERE workspace=$1 AND owner_id=$2 AND revision=$3',[...scope(workspace,owner),revision]);}
 return {init,read,save,runtime,verified,...createTaxMappingStore({init,pool,scope})};
}
module.exports={createTaxJarStore,schema};
