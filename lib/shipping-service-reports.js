const {failure}=require('./shipping-services-store');
const {sanitizeCalculation}=require('./shipping-calculation-audit');
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const operations=['rates','addresses','quotes','labels','services','documentation','discovery','other'];
const sources=['api','portal','mcp'],outcomes=['success','partial','no_rates','error'];
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/New_York'});
function date(value){if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value+'T00:00:00Z')) || new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)throw failure('Choose valid report dates.');return value;}
function range(params,requests=false){
 const allowed=requests?['from','to','cursor','source','outcome','operation']:['from','to'];
 for(const key of params.keys())if(!allowed.includes(key) || params.getAll(key).length!==1)throw failure('Unsupported or repeated report filter.');
 const to=date(params.get('to') || today()),from=date(params.get('from') || new Date(Date.parse(to+'T12:00:00Z')-29*86400000).toISOString().slice(0,10));
 const span=(Date.parse(to)-Date.parse(from))/86400000+1;if(span<1 || span>(requests?90:366))throw failure('Choose a date range of up to '+(requests?90:366)+' days.');
 const result={from,to,timeZone:'America/New_York'};
 if(requests){for(const [key,values] of [['source',sources],['outcome',outcomes],['operation',operations]]){const value=params.get(key);if(value && !values.includes(value))throw failure('Choose a valid '+key+' filter.');result[key]=value || null;}const cursor=params.get('cursor');if(cursor && (!/^\d{1,19}$/.test(cursor) || BigInt(cursor)>9223372036854775807n))throw failure('Invalid request page.');result.cursor=cursor || null;}
 return result;
}
function integer(value){const result=Number(value || 0);if(!Number.isSafeInteger(result))throw failure('This report is too large. Choose a shorter date range.',422);return result;}
function publicRow(row){return {id:row.id,reference:row.reference,kind:row.kind,createdAt:row.created_at,carrier:row.carrier,service:row.service,accountSource:row.account_source || '',expenseMinor:-integer(row.amount_minor)};}
function csvCell(value){const text=String(value ?? '');return '"'+(/^[=+@\-\t\r]/.test(text)?"'"+text:text).replaceAll('"','""')+'"';}
function expenseCsv(rows){return '\uFEFF'+[['Date (America/New_York)','Category','Carrier','Service','Account source','Expense USD','Reference'],...rows.map(row=>[new Date(row.created_at).toLocaleString('sv-SE',{timeZone:'America/New_York'}),row.kind,row.carrier,row.service,row.account_source || '',(-integer(row.amount_minor)/100).toFixed(2),row.reference])].map((row,index)=>row.map((value,column)=>index>0 && column===5?value:csvCell(value)).join(',')).join('\r\n')+'\r\n';}
const windowSql=(alias,from=2,to=3)=>`${alias}.created_at >= ($${from}::date::timestamp AT TIME ZONE 'America/New_York') AND ${alias}.created_at < (($${to}::date+1)::timestamp AT TIME ZONE 'America/New_York')`;
const expenseRows=`WITH expenses AS (
 SELECT l.id,l.reference,l.kind,l.amount_minor,l.created_at,p.id AS purchase_id,
  COALESCE(p.data#>>'{rate,carrier}','Other charges / adjustments') AS carrier,
  COALESCE(p.data#>>'{rate,service}',CASE WHEN l.kind='subscription' THEN 'Software subscription' ELSE 'Unassigned adjustment' END) AS service,
  p.data#>>'{rate,accountSource}' AS account_source
 FROM shipping_service_ledger l
 LEFT JOIN shipping_service_label_purchases p ON p.customer_id=l.customer_id AND p.id=COALESCE(l.purchase_id,CASE WHEN l.kind='label' AND l.reference ~ '^label:[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' THEN substring(l.reference from 7)::uuid ELSE NULL END)
 WHERE l.customer_id=$1 AND ${windowSql('l')} AND l.kind IN ('label','subscription','adjustment')
)`;
function createShippingReports({getPool,init}){
 async function read(operation){await init();const client=await getPool().connect();try{await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await client.query("SET LOCAL statement_timeout='8s'");const result=await operation(client);await client.query('COMMIT');return result;}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}}
 const customer=value=>{if(!UUID.test(value || ''))throw failure('Shipping customer not found.',404);return value;};
 return {
  async recordRequest(input){
   await init();const providers=Array.isArray(input.providers)?input.providers.filter(value=>['ups','usps','veeqo','fedex','echosync'].includes(value.provider)).slice(0,5).map(value=>({provider:value.provider,status:['ready','unavailable','not_configured','no_rates','not_applicable','address_required','filtered'].includes(value.status)?value.status:'unavailable',rateCount:Math.max(0,Math.min(1000000,Math.trunc(Number(value.rateCount) || 0)))})):[];
   if(!UUID.test(input.requestId || '') || !sources.includes(input.source) || !operations.includes(input.operation) || !outcomes.includes(input.outcome))throw failure('Invalid request summary.');
   await getPool().query(`INSERT INTO shipping_service_requests(request_id,customer_id,actor_id,source,operation,endpoint,method,status_code,error_status,outcome,duration_ms,rate_count,providers,started_at,calculation)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT(request_id) DO NOTHING`,[
    input.requestId,customer(input.customerId),UUID.test(input.actorId || '')?input.actorId:null,input.source,input.operation,String(input.endpoint || '').slice(0,120),/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|TRACE)$/.test(input.method)?input.method:'OTHER',Math.min(599,Math.max(100,integer(input.statusCode))),input.errorStatus>=400 && input.errorStatus<=599?input.errorStatus:null,input.outcome,Math.max(0,Math.min(3600000,Math.trunc(Number(input.durationMs) || 0))),Number.isSafeInteger(input.rateCount)?Math.max(0,input.rateCount):null,JSON.stringify(providers),new Date(input.startedAt).toISOString(),JSON.stringify(sanitizeCalculation(input.calculation))
   ]);
  },
  async requests(customerId,params){
   const filter=range(params,true),values=[customer(customerId),filter.from,filter.to,filter.source,filter.outcome,filter.operation];
   const where=`r.customer_id=$1 AND r.started_at >= ($2::date::timestamp AT TIME ZONE 'America/New_York') AND r.started_at < (($3::date+1)::timestamp AT TIME ZONE 'America/New_York') AND ($4::text IS NULL OR r.source=$4) AND ($5::text IS NULL OR r.outcome=$5) AND ($6::text IS NULL OR r.operation=$6)`;
   return read(async client=>{
    const summary=(await client.query(`SELECT count(*)::text AS count,count(*) FILTER(WHERE outcome='error')::text AS failed,count(*) FILTER(WHERE outcome IN ('partial','no_rates'))::text AS review,COALESCE(round(avg(duration_ms)),0)::text AS average_ms FROM shipping_service_requests r WHERE ${where}`,values)).rows[0];
    const result=await client.query(`SELECT r.id::text,r.request_id,r.source,r.operation,r.endpoint,r.method,r.status_code,r.error_status,r.outcome,r.duration_ms,r.rate_count,r.providers,r.started_at,(r.calculation IS NOT NULL AND r.calculation <> 'null'::jsonb) AS has_calculation,CASE WHEN r.source='portal' THEN 'Customer portal' ELSE COALESCE(k.name,'API key') END AS actor_name FROM shipping_service_requests r LEFT JOIN shipping_service_keys k ON k.customer_id=r.customer_id AND k.id=r.actor_id WHERE ${where} AND ($7::bigint IS NULL OR r.id<$7::bigint) ORDER BY r.id DESC LIMIT 51`,[...values,filter.cursor]);
    const rows=result.rows.slice(0,50);return {range:filter,retentionDays:90,summary:{count:integer(summary.count),failed:integer(summary.failed),review:integer(summary.review),averageMs:integer(summary.average_ms)},rows:rows.map(row=>({id:row.id,requestId:row.request_id,source:row.source,operation:row.operation,endpoint:row.endpoint,method:row.method,statusCode:row.status_code,errorStatus:row.error_status,outcome:row.outcome,durationMs:row.duration_ms,rateCount:row.rate_count,providers:row.providers,hasCalculation:row.has_calculation,startedAt:row.started_at,actorName:row.actor_name})),nextCursor:result.rows.length>50?rows.at(-1).id:null};
   });
  },
  async requestCalculation(customerId,requestId){
   if(!UUID.test(requestId || ''))throw failure('Request not found.',404);
   return read(async client=>{const result=await client.query("SELECT calculation FROM shipping_service_requests WHERE customer_id=$1 AND request_id=$2 AND started_at>now()-interval '90 days'",[customer(customerId),requestId]);if(!result.rows.length)throw failure('Request not found.',404);return {requestId,calculation:sanitizeCalculation(result.rows[0].calculation)};});
  },
  async expenses(customerId,params){
   const filter=range(params),values=[customer(customerId),filter.from,filter.to];
   return read(async client=>{
    const summary=(await client.query(expenseRows+` SELECT count(*)::text AS entries,count(*) FILTER(WHERE kind='label')::text AS labels,count(*) FILTER(WHERE kind='label' AND account_source='own')::text AS own_labels,COALESCE(sum(-amount_minor),0)::text AS net,COALESCE(sum(-amount_minor) FILTER(WHERE amount_minor<0),0)::text AS charges,COALESCE(sum(amount_minor) FILTER(WHERE amount_minor>0),0)::text AS refunds,COALESCE(sum(-amount_minor) FILTER(WHERE kind='label'),0)::text AS label_charges,COALESCE(sum(-amount_minor) FILTER(WHERE kind='subscription'),0)::text AS subscription,COALESCE(sum(-amount_minor) FILTER(WHERE kind='adjustment'),0)::text AS adjustments FROM expenses`,values)).rows[0];
    const daily=(await client.query(expenseRows+` SELECT to_char(created_at AT TIME ZONE 'America/New_York','YYYY-MM-DD') AS day,COALESCE(sum(-amount_minor) FILTER(WHERE amount_minor<0),0)::text AS charges,COALESCE(sum(amount_minor) FILTER(WHERE amount_minor>0),0)::text AS refunds FROM expenses GROUP BY day ORDER BY day`,values)).rows;
    const carriers=(await client.query(expenseRows+` SELECT carrier,count(*) FILTER(WHERE kind='label')::text AS labels,sum(-amount_minor)::text AS amount FROM expenses GROUP BY carrier ORDER BY sum(-amount_minor) DESC,carrier`,values)).rows;
    const services=(await client.query(expenseRows+` SELECT carrier,service,count(*) FILTER(WHERE kind='label')::text AS labels,sum(-amount_minor)::text AS amount FROM expenses GROUP BY carrier,service ORDER BY sum(-amount_minor) DESC,carrier,service`,values)).rows;
    const entries=(await client.query(expenseRows+' SELECT * FROM expenses ORDER BY created_at DESC,id DESC LIMIT 100',values)).rows;
    return {range:filter,asOf:new Date().toISOString(),currency:'USD',summary:{entries:integer(summary.entries),labels:integer(summary.labels),ownAccountLabels:integer(summary.own_labels),netExpenseMinor:integer(summary.net),grossChargesMinor:integer(summary.charges),refundsMinor:integer(summary.refunds),labelChargesMinor:integer(summary.label_charges),subscriptionMinor:integer(summary.subscription),adjustmentsMinor:integer(summary.adjustments)},daily:daily.map(row=>({day:row.day,chargesMinor:integer(row.charges),refundsMinor:integer(row.refunds)})),carriers:carriers.map(row=>({carrier:row.carrier,labels:integer(row.labels),amountMinor:integer(row.amount)})),services:services.map(row=>({carrier:row.carrier,service:row.service,labels:integer(row.labels),amountMinor:integer(row.amount)})),entries:entries.map(publicRow),entriesLimit:100,exportLimit:10000};
   });
  },
  async expenseExport(customerId,params){const filter=range(params);return read(async client=>{const rows=(await client.query(expenseRows+' SELECT * FROM expenses ORDER BY created_at DESC,id DESC LIMIT 10001',[customer(customerId),filter.from,filter.to])).rows;if(rows.length>10000)throw failure('CSV exports support 10,000 entries. Choose a shorter date range.',422);return {file:'shipping-expenses-'+filter.from+'-'+filter.to+'.csv',content:expenseCsv(rows)};});}
 };
}
module.exports={createShippingReports,range,expenseCsv,operations,sources,outcomes};
