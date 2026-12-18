const {fail}=require('./taxjar-client');
const {normalizeChanges}=require('./taxjar-classification');
const mappingSchema=`CREATE TABLE IF NOT EXISTS dataplus_taxjar_mapping_meta(workspace text NOT NULL,owner_id text NOT NULL,revision bigint NOT NULL DEFAULT 0,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace,owner_id));
CREATE TABLE IF NOT EXISTS dataplus_taxjar_mappings(workspace text NOT NULL,owner_id text NOT NULL,kind text NOT NULL CHECK(kind IN ('sku','unspsc')),key text NOT NULL,treatment text NOT NULL CHECK(treatment IN ('category','standard')),product_tax_code text,label text NOT NULL DEFAULT '',updated_by text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace,owner_id,kind,key),FOREIGN KEY(workspace,owner_id) REFERENCES dataplus_taxjar_mapping_meta(workspace,owner_id),CHECK((treatment='standard' AND product_tax_code IS NULL) OR (treatment='category' AND product_tax_code ~ '^\\d{3,12}$')));`;
const publicRule=row=>({kind:row.kind,key:row.key,treatment:row.treatment,productTaxCode:row.product_tax_code,label:row.label,updatedBy:row.updated_by,updatedAt:row.updated_at});
function createTaxMappingStore({init,pool,scope}){
 async function read(operation){await init();const client=await pool().connect();try{await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await client.query("SET LOCAL statement_timeout='5s'");const result=await operation(client);await client.query('COMMIT');return result;}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}}
 async function revision(workspace,owner,client){if(!client)await init();const result=await (client || pool()).query('SELECT revision::text FROM dataplus_taxjar_mapping_meta WHERE workspace=$1 AND owner_id=$2',scope(workspace,owner));return Number(result.rows[0]?.revision || 0);}
 async function list(workspace,owner,input={}){
  if(!input || Object.keys(input).some(key=>!['kind','search','limit','offset'].includes(key)))throw fail('Use kind, search, limit and offset mapping filters only.');
  const kind=input.kind || '',search=input.search || '',limit=Number(input.limit ?? 25),offset=Number(input.offset ?? 0);
  if(!['','sku','unspsc'].includes(kind) || typeof search!=='string' || search.length>100 || /[\x00-\x1f\x7f]/.test(search) || !Number.isInteger(limit) || limit<1 || limit>100 || !Number.isInteger(offset) || offset<0 || offset>10000)throw fail('Choose valid mapping filters and a page size of 1 to 100.');
  return read(async client=>{const values=[...scope(workspace,owner),kind,'%'+search+'%'],where="workspace=$1 AND owner_id=$2 AND ($3='' OR kind=$3) AND (key ILIKE $4 OR label ILIKE $4 OR product_tax_code ILIKE $4)",count=Number((await client.query('SELECT count(*)::text AS total FROM dataplus_taxjar_mappings WHERE '+where,values)).rows[0].total),rows=(await client.query('SELECT * FROM dataplus_taxjar_mappings WHERE '+where+' ORDER BY kind,key LIMIT $5 OFFSET $6',[...values,limit+1,offset])).rows;
   return {revision:await revision(workspace,owner,client),items:rows.slice(0,limit).map(publicRule),total:count,hasMore:rows.length>limit,nextOffset:rows.length>limit?offset+limit:null};});
 }
 async function snapshot(workspace,owner,items){
  const skus=[...new Set(items.map(row=>row.sku).filter(Boolean))],unspsc=[...new Set(items.map(row=>row.unspsc).filter(Boolean))];
  return read(async client=>({revision:await revision(workspace,owner,client),items:(await client.query("SELECT * FROM dataplus_taxjar_mappings WHERE workspace=$1 AND owner_id=$2 AND ((kind='sku' AND key=ANY($3::text[])) OR (kind='unspsc' AND key=ANY($4::text[])))",[...scope(workspace,owner),skus,unspsc])).rows.map(publicRule)}));
 }
 async function save(workspace,owner,input,actor){
  const changes=normalizeChanges(input),identity=scope(workspace,owner);if(typeof actor!=='string' || !actor || actor.length>160)throw fail('A signed-in mapping administrator is required.',403);
  await init();const client=await pool().connect();try{await client.query('BEGIN');await client.query("SET LOCAL statement_timeout='15s'");await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['taxjar-mappings:'+workspace+':'+owner]);await client.query('INSERT INTO dataplus_taxjar_mapping_meta(workspace,owner_id) VALUES($1,$2) ON CONFLICT DO NOTHING',identity);
   if(await revision(workspace,owner,client)!==changes.revision)throw fail('Tax mappings changed. Reload before saving.',409,'tax_changed');
   for(const row of changes.deletes)await client.query('DELETE FROM dataplus_taxjar_mappings WHERE workspace=$1 AND owner_id=$2 AND kind=$3 AND key=$4',[...identity,row.kind,row.key]);
   for(const row of changes.upserts)await client.query('INSERT INTO dataplus_taxjar_mappings(workspace,owner_id,kind,key,treatment,product_tax_code,label,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(workspace,owner_id,kind,key) DO UPDATE SET treatment=excluded.treatment,product_tax_code=excluded.product_tax_code,label=excluded.label,updated_by=excluded.updated_by,updated_at=now()',[...identity,row.kind,row.key,row.treatment,row.productTaxCode,row.label,actor]);
   const count=Number((await client.query('SELECT count(*)::text AS total FROM dataplus_taxjar_mappings WHERE workspace=$1 AND owner_id=$2',identity)).rows[0].total);if(count>10000)throw fail('A workspace can save up to 10,000 tax mappings.');
   const next=(await client.query('UPDATE dataplus_taxjar_mapping_meta SET revision=revision+1,updated_at=now() WHERE workspace=$1 AND owner_id=$2 RETURNING revision::text',identity)).rows[0];
   await client.query("INSERT INTO dataplus_taxjar_events(workspace,owner_id,actor,action,metadata) VALUES($1,$2,$3,'mappings_updated',$4)",[...identity,actor,{revision:Number(next.revision),upserts:changes.upserts,deletes:changes.deletes}]);await client.query('COMMIT');return {revision:Number(next.revision),saved:changes.upserts.length,removed:changes.deletes.length};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
 return {mappingRevision:revision,listMappings:list,mappingSnapshot:snapshot,saveMappings:save};
}
module.exports={createTaxMappingStore,mappingSchema};
