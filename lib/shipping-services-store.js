const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { seal, unseal } = require('./encrypted-credentials');
const scrypt = promisify(crypto.scrypt);
const hash = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const token = () => crypto.randomBytes(32).toString('base64url');
const failure = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const providers = ['ups', 'usps', 'veeqo', 'echosync', 'fedex'];
const id = () => crypto.randomUUID();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const schema = `
CREATE TABLE IF NOT EXISTS shipping_service_customers (
 id uuid PRIMARY KEY, slug text UNIQUE NOT NULL, name text NOT NULL, active boolean NOT NULL DEFAULT true,
 shared_providers jsonb NOT NULL DEFAULT '[]', settings jsonb NOT NULL DEFAULT '{}', revision bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS shipping_service_users (
 id uuid PRIMARY KEY, customer_id uuid NOT NULL REFERENCES shipping_service_customers(id), username text NOT NULL,
 password_hash text, role text NOT NULL CHECK(role IN ('admin','viewer')), active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(customer_id,username), UNIQUE(customer_id,id));
ALTER TABLE shipping_service_users ADD COLUMN IF NOT EXISTS password_change_required boolean NOT NULL DEFAULT false;
ALTER TABLE shipping_service_users ADD COLUMN IF NOT EXISTS password_change_deadline timestamptz;
CREATE TABLE IF NOT EXISTS shipping_service_invites (
 token_hash text PRIMARY KEY, customer_id uuid NOT NULL, user_id uuid NOT NULL, expires_at timestamptz NOT NULL,
 used_at timestamptz, FOREIGN KEY(customer_id,user_id) REFERENCES shipping_service_users(customer_id,id));
CREATE TABLE IF NOT EXISTS shipping_service_sessions (
 token_hash text PRIMARY KEY, customer_id uuid NOT NULL, user_id uuid NOT NULL, expires_at timestamptz NOT NULL,
 FOREIGN KEY(customer_id,user_id) REFERENCES shipping_service_users(customer_id,id));
CREATE TABLE IF NOT EXISTS shipping_service_keys (
 id uuid PRIMARY KEY, customer_id uuid NOT NULL REFERENCES shipping_service_customers(id), name text NOT NULL,
 secret_hash text UNIQUE NOT NULL, prefix text NOT NULL, active boolean NOT NULL DEFAULT true,
 scopes jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), last_used_at timestamptz);
ALTER TABLE shipping_service_keys ADD COLUMN IF NOT EXISTS secret_encrypted jsonb;
CREATE TABLE IF NOT EXISTS shipping_service_accounts (
 customer_id uuid NOT NULL REFERENCES shipping_service_customers(id), provider text NOT NULL,
 source text NOT NULL CHECK(source IN ('shared','own')), enabled boolean NOT NULL DEFAULT true,
 credentials jsonb, revision bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(customer_id,provider));
CREATE TABLE IF NOT EXISTS shipping_service_catalog (
 customer_id uuid NOT NULL REFERENCES shipping_service_customers(id), service_key text NOT NULL,
 data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(customer_id,service_key));
CREATE TABLE IF NOT EXISTS shipping_service_quotes (
 id uuid PRIMARY KEY, customer_id uuid NOT NULL REFERENCES shipping_service_customers(id), fingerprint text NOT NULL,
 data jsonb NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(customer_id,id));
CREATE TABLE IF NOT EXISTS shipping_service_quote_details (
 customer_id uuid NOT NULL, quote_id uuid NOT NULL, data jsonb NOT NULL, PRIMARY KEY(customer_id,quote_id),
 FOREIGN KEY(customer_id,quote_id) REFERENCES shipping_service_quotes(customer_id,id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS shipping_service_quotes_customer_created_idx ON shipping_service_quotes(customer_id,created_at DESC);
CREATE TABLE IF NOT EXISTS shipping_service_events (
 id bigserial PRIMARY KEY, customer_id uuid REFERENCES shipping_service_customers(id), actor text NOT NULL,
 action text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS shipping_service_events_customer_created_idx ON shipping_service_events(customer_id,created_at DESC);
CREATE TABLE IF NOT EXISTS shipping_service_requests (
 id bigserial PRIMARY KEY,request_id uuid NOT NULL UNIQUE,customer_id uuid NOT NULL REFERENCES shipping_service_customers(id),actor_id uuid,
 source text NOT NULL,operation text NOT NULL,endpoint text NOT NULL,method text NOT NULL,status_code integer NOT NULL,error_status integer,
 outcome text NOT NULL,duration_ms integer NOT NULL CHECK(duration_ms>=0),rate_count integer,providers jsonb NOT NULL DEFAULT '[]',started_at timestamptz NOT NULL);
ALTER TABLE shipping_service_requests ADD COLUMN IF NOT EXISTS tax_classification jsonb;
CREATE INDEX IF NOT EXISTS shipping_service_requests_customer_id_idx ON shipping_service_requests(customer_id,id DESC);
CREATE INDEX IF NOT EXISTS shipping_service_requests_customer_started_idx ON shipping_service_requests(customer_id,started_at DESC);
CREATE INDEX IF NOT EXISTS shipping_service_requests_started_idx ON shipping_service_requests(started_at);
CREATE TABLE IF NOT EXISTS shipping_service_limits (bucket text PRIMARY KEY, count integer NOT NULL, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS shipping_service_releases (
 id uuid PRIMARY KEY, version text UNIQUE NOT NULL, title text NOT NULL, notes text NOT NULL, documentation text NOT NULL,
 published boolean NOT NULL DEFAULT false, revision bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), published_at timestamptz);
CREATE TABLE IF NOT EXISTS shipping_service_shared_credentials (provider text PRIMARY KEY, credentials jsonb NOT NULL);
`;
function text(value, label, max = 160) {
 if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\x00-\x1f]/.test(value)) throw failure('Enter a valid ' + label + '.');
 return value.trim();
}
function username(value) { return text(value, 'login/email', 200).toLowerCase(); }
async function passwordHash(password) {
 if (typeof password !== 'string' || password.length < 12 || password.length > 200) throw failure('Use a password with 12 to 200 characters.');
 const salt = token(), result = await scrypt(password, salt, 64);
 return salt + ':' + result.toString('hex');
}
async function passwordMatches(password, saved) {
 if (typeof password !== 'string' || password.length > 200) return false;
 const [salt, value] = String(saved || 'invalid:').split(':');
 const derived = await scrypt(password, salt, 64), expected = Buffer.from(value || '00'.repeat(64), 'hex');
 return expected.length === derived.length && crypto.timingSafeEqual(expected, derived) && Boolean(saved);
}
const publicCustomer = row => ({ id: row.id, slug: row.slug, name: row.name, active: row.active, sharedProviders: row.shared_providers, settings: row.settings, revision: Number(row.revision), createdAt: row.created_at });
function createShippingServiceStore({ getPool, env = process.env }) {
 let initializing;
 const pool = () => { const result = getPool(); if (!result) throw failure('Shipping Services requires PostgreSQL.', 503); return result; };
 async function init() {
  if(!initializing)initializing=(async()=>{
   const client=await pool().connect();
   try{await client.query('BEGIN');await client.query("SET LOCAL statement_timeout='15s'");await client.query("SELECT pg_advisory_xact_lock(hashtext('dataplus-shipping-services-schema-v1'))");await client.query(schema);await client.query('COMMIT');}
   catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  })().catch(error=>{initializing=null;throw error;});
  await initializing;
 }
 async function query(sql, values = []) { await init(); return pool().query(sql, values); }
 async function transaction(operation) {
  await init(); const client = await pool().connect();
  try { await client.query('BEGIN'); const value = await operation(client); await client.query('COMMIT'); return value; }
  catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
 }
 async function customer(customerId) {
  if (!UUID.test(customerId || '')) throw failure('Shipping customer not found.', 404);
  const row = (await query('SELECT * FROM shipping_service_customers WHERE id=$1', [customerId])).rows[0];
  if (!row) throw failure('Shipping customer not found.', 404); return publicCustomer(row);
 }
 async function event(customerId, actor, action, metadata = {}) {
  await query('INSERT INTO shipping_service_events(customer_id,actor,action,metadata) VALUES($1,$2,$3,$4)', [customerId || null, String(actor).slice(0, 200), action, metadata]);
 }
 async function limit(bucket, maximum, period = 60) {
  const window = Math.floor(Date.now() / (period * 1000));
  const row = (await query(`INSERT INTO shipping_service_limits(bucket,count,expires_at) VALUES($1,1,now()+($2 || ' seconds')::interval)
   ON CONFLICT(bucket) DO UPDATE SET count=shipping_service_limits.count+1 RETURNING count`, [hash(bucket + ':' + window), String(period * 2)])).rows[0];
  if (row.count > maximum) throw failure('Request limit reached. Try again shortly.', 429);
 }
 async function invite(customerId, input, actor) {
  await customer(customerId);if(input.role!==undefined && !['admin','viewer'].includes(input.role))throw failure('Choose administrator or viewer.'); const login = username(input.username), role = input.role === 'viewer' ? 'viewer' : 'admin', secret = token();
  const user = await transaction(async client => {
   const row = (await client.query(`INSERT INTO shipping_service_users(id,customer_id,username,role) VALUES($1,$2,$3,$4)
    ON CONFLICT(customer_id,username) DO UPDATE SET username=excluded.username RETURNING id`, [id(), customerId, login, role])).rows[0];
   await client.query('DELETE FROM shipping_service_invites WHERE customer_id=$1 AND user_id=$2 AND used_at IS NULL', [customerId, row.id]);
   await client.query("INSERT INTO shipping_service_invites(token_hash,customer_id,user_id,expires_at) VALUES($1,$2,$3,now()+interval '48 hours')", [hash(secret), customerId, row.id]);
   return row;
  });
  await event(customerId, actor, 'login_invitation_created', { userId: user.id });
  return { token: secret, username: login, expiresInHours: 48 };
 }
 const invitationSql = `SELECT i.*,c.slug AS company,c.active AS customer_active,u.username,u.active AS user_active
  FROM shipping_service_invites i JOIN shipping_service_customers c ON c.id=i.customer_id
  JOIN shipping_service_users u ON u.customer_id=i.customer_id AND u.id=i.user_id WHERE i.token_hash=$1`;
 function invitationState(row) {
  if (!row || !row.customer_active || !row.user_active) return { status: 'unavailable' };
  if (row.used_at) return { status: 'used', company: row.company };
  if (new Date(row.expires_at).getTime() <= Date.now()) return { status: 'expired' };
  return { status: 'ready', company: row.company, username: row.username };
 }
 function requireReadyInvitation(row) {
  const state = invitationState(row);
  if (state.status === 'ready') return;
  const [message, status] = state.status === 'used' ? ['This setup link has already been used. Sign in with your existing password.', 409]
   : state.status === 'expired' ? ['This setup link has expired. Ask your shipping administrator for a new link.', 410]
   : ['This setup link is invalid or is no longer active. Ask your shipping administrator for a new link.', 401];
  throw Object.assign(failure(message, status), { code: state.status === 'used' ? 'invite_used' : state.status === 'expired' ? 'invite_expired' : 'invite_unavailable' });
 }
 const reports=require('./shipping-service-reports').createShippingReports({getPool:pool,init});
 return {
  ...reports,init, customer, event, limit,
  async listCustomers() { return (await query('SELECT * FROM shipping_service_customers ORDER BY name')).rows.map(publicCustomer); },
  async createCustomer(input, actor) {
   const slug = text(input.slug, 'company login', 80).toLowerCase(); if (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(slug)) throw failure('Use letters, numbers and hyphens for the company login.');
   const allowed = (Array.isArray(input.sharedProviders) ? input.sharedProviders : []).filter(p => providers.includes(p));
   let result;
   try { result = (await query('INSERT INTO shipping_service_customers(id,slug,name,shared_providers) VALUES($1,$2,$3,$4) RETURNING *', [id(), slug, text(input.name, 'company name'), JSON.stringify(allowed)])).rows[0]; }
   catch (error) { if (error.code === '23505') throw failure('That company login already exists.', 409); throw error; }
   await event(result.id, actor, 'customer_created', { sharedProviders: allowed });
   return publicCustomer(result);
  },
  async operatorUpdate(customerId, input, actor) {
   if (!Array.isArray(input.sharedProviders) || input.sharedProviders.some(p => !providers.includes(p)) || typeof input.active !== 'boolean') throw failure('Choose valid account grants and customer status.');
   await query('UPDATE shipping_service_customers SET shared_providers=$2,active=$3,revision=revision+1 WHERE id=$1', [customerId, JSON.stringify([...new Set(input.sharedProviders)]), input.active]);
   await event(customerId, actor, 'customer_grants_updated', { active: input.active, sharedProviders: input.sharedProviders }); return customer(customerId);
  },
  invite,
  async inviteStatus(input) {
   if (typeof input.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(input.token)) return { status: 'unavailable' };
   return invitationState((await query(invitationSql, [hash(input.token)])).rows[0]);
  },
  async acceptInvite(input) {
   if (typeof input.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(input.token)) requireReadyInvitation(null);
   const tokenHash = hash(input.token), initial = (await query(invitationSql, [tokenHash])).rows[0];
   requireReadyInvitation(initial);
   const encoded = await passwordHash(input.password);
   return transaction(async client => {
    // Match user-management lock order: customer, user, then invitation. A reset,
    // revocation or competing acceptance must be rechecked before any write.
    await client.query('SELECT id FROM shipping_service_customers WHERE id=$1 FOR SHARE', [initial.customer_id]);
    await client.query('SELECT id FROM shipping_service_users WHERE customer_id=$1 AND id=$2 FOR UPDATE', [initial.customer_id, initial.user_id]);
    const row = (await client.query(invitationSql + ' FOR UPDATE OF i', [tokenHash])).rows[0];
    requireReadyInvitation(row);
    await client.query('UPDATE shipping_service_users SET password_hash=$3,password_change_required=false,password_change_deadline=NULL WHERE customer_id=$1 AND id=$2', [row.customer_id, row.user_id, encoded]);
    await client.query('UPDATE shipping_service_invites SET used_at=now() WHERE token_hash=$1', [tokenHash]);
    await client.query('DELETE FROM shipping_service_sessions WHERE customer_id=$1 AND user_id=$2', [row.customer_id, row.user_id]);
    return { configured: true };
   });
  },
  async login(input) {
   const row = (await query(`SELECT u.*,c.active AS customer_active FROM shipping_service_users u JOIN shipping_service_customers c ON c.id=u.customer_id
    WHERE c.slug=$1 AND u.username=$2`, [String(input.company || '').trim().toLowerCase().slice(0,80), String(input.username || '').trim().toLowerCase().slice(0,200)])).rows[0];
   const valid = await passwordMatches(input.password, row?.password_hash);
   if (!valid || !row?.active || !row.customer_active) throw failure('Company, login or password is incorrect.', 401);
   const secret = token(); await query("INSERT INTO shipping_service_sessions(token_hash,customer_id,user_id,expires_at) VALUES($1,$2,$3,now()+interval '8 hours')", [hash(secret), row.customer_id, row.id]);
   await event(row.customer_id, row.username, 'portal_signed_in'); return { token: secret };
  },
  async session(secret) {
   if (!/^[A-Za-z0-9_-]{43}$/.test(secret || '')) return null;
   const row = (await query(`SELECT u.id,u.customer_id,u.username,u.role,u.password_change_required,u.password_change_deadline FROM shipping_service_sessions s
    JOIN shipping_service_users u ON u.customer_id=s.customer_id AND u.id=s.user_id JOIN shipping_service_customers c ON c.id=s.customer_id
    WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active AND c.active`, [hash(secret)])).rows[0];
   return row ? { user: { id: row.id, username: row.username, role: row.role, passwordChangeRequired: row.password_change_required, passwordChangeDeadline: row.password_change_deadline }, customer: await customer(row.customer_id), csrfToken: hash('shipping-csrf:' + secret) } : null;
  },
  async logout(secret) { await query('DELETE FROM shipping_service_sessions WHERE token_hash=$1', [hash(secret)]); },
  async users(customerId) { return (await query('SELECT id,username,role,active,password_change_required,password_change_deadline,created_at FROM shipping_service_users WHERE customer_id=$1 ORDER BY username', [customerId])).rows; },
  async createUserWithPassword(customerId,input,actor){
   await customer(customerId);if(!['admin','viewer'].includes(input.role))throw failure('Choose administrator or viewer.');
   if(input.password!==input.confirmPassword)throw failure('Passwords must match.');const encoded=await passwordHash(input.password),login=username(input.username);
   return transaction(async client=>{let row;try{row=(await client.query("INSERT INTO shipping_service_users(id,customer_id,username,role,password_hash,password_change_required,password_change_deadline) VALUES($1,$2,$3,$4,$5,true,now()+interval '14 days') RETURNING id,username,role,active,password_change_required,password_change_deadline",[id(),customerId,login,input.role,encoded])).rows[0];}catch(error){if(error.code==='23505')throw failure('That company user already exists. Use Set temporary password on the existing user.',409);throw error;}
    await client.query('INSERT INTO shipping_service_events(customer_id,actor,action,metadata) VALUES($1,$2,$3,$4)',[customerId,actor,'portal_user_created_with_temporary_password',{userId:row.id}]);return {user:row};});
  },
  async setTemporaryPassword(customerId,userId,input,actor){
   if(!UUID.test(userId || ''))throw failure('Company user not found.',404);if(input.password!==input.confirmPassword)throw failure('Passwords must match.');const encoded=await passwordHash(input.password);
   return transaction(async client=>{const result=await client.query("UPDATE shipping_service_users SET password_hash=$3,password_change_required=true,password_change_deadline=now()+interval '14 days' WHERE customer_id=$1 AND id=$2 RETURNING id",[customerId,userId,encoded]);if(!result.rowCount)throw failure('Company user not found.',404);
    await client.query('DELETE FROM shipping_service_sessions WHERE customer_id=$1 AND user_id=$2',[customerId,userId]);await client.query('DELETE FROM shipping_service_invites WHERE customer_id=$1 AND user_id=$2 AND used_at IS NULL',[customerId,userId]);await client.query('INSERT INTO shipping_service_events(customer_id,actor,action,metadata) VALUES($1,$2,$3,$4)',[customerId,actor,'portal_temporary_password_set',{userId}]);return {saved:true};});
  },
  async changePassword(customerId,userId,input){
   if(input.password!==input.confirmPassword)throw failure('Passwords must match.');if(input.password===input.currentPassword)throw failure('Choose a different permanent password.');const encoded=await passwordHash(input.password);
   return transaction(async client=>{const row=(await client.query('SELECT password_hash FROM shipping_service_users WHERE customer_id=$1 AND id=$2 AND active FOR UPDATE',[customerId,userId])).rows[0];if(!row || !await passwordMatches(input.currentPassword,row.password_hash))throw failure('The current password is incorrect.',403);
    await client.query('UPDATE shipping_service_users SET password_hash=$3,password_change_required=false,password_change_deadline=NULL WHERE customer_id=$1 AND id=$2',[customerId,userId,encoded]);await client.query('DELETE FROM shipping_service_sessions WHERE customer_id=$1 AND user_id=$2',[customerId,userId]);await client.query('DELETE FROM shipping_service_invites WHERE customer_id=$1 AND user_id=$2 AND used_at IS NULL',[customerId,userId]);await client.query('INSERT INTO shipping_service_events(customer_id,actor,action,metadata) VALUES($1,$2,$3,$4)',[customerId,userId,'portal_password_changed',{userId}]);return {changed:true};});
  },
  async updateUser(customerId, userId, input, actorId) {
   if (!UUID.test(userId || '') || !['admin','viewer'].includes(input.role) || typeof input.active !== 'boolean') throw failure('Choose a valid user role and status.');
   if (userId === actorId && (!input.active || input.role !== 'admin')) throw failure('Keep your own administrator access. Another administrator can change it.');
   await query('UPDATE shipping_service_users SET role=$3,active=$4 WHERE customer_id=$1 AND id=$2', [customerId,userId,input.role,input.active]);
   await event(customerId,actorId,'portal_user_updated',{userId,role:input.role,active:input.active});
  },
  async keys(customerId) { return (await query('SELECT id,name,prefix,active,scopes,created_at,last_used_at,(secret_encrypted IS NOT NULL AND active) AS "revealAvailable" FROM shipping_service_keys WHERE customer_id=$1 ORDER BY created_at DESC', [customerId])).rows; },
  async createKey(customerId, input, actor) {
   const keyId = id(), secret = 'dps_live_' + token(), scopes = ['rates:read','addresses:verify',...((input.allowLabelPurchases===true || input.allowLabelVoids===true)?['labels:read']:[]),...(input.allowLabelPurchases===true?['labels:purchase']:[]),...(input.allowLabelVoids===true?['labels:void']:[])];
   let encrypted;try{encrypted=seal({secret},env);}catch{throw failure('Ask DataPlus to configure secure API key storage before creating a key.',503);}
   await query('INSERT INTO shipping_service_keys(id,customer_id,name,secret_hash,prefix,scopes,secret_encrypted) VALUES($1,$2,$3,$4,$5,$6,$7)', [keyId,customerId,text(input.name,'key name'),hash(secret),secret.slice(0,16),JSON.stringify(scopes),encrypted]);
   await event(customerId,actor,'api_key_created',{keyId}); return { id:keyId,secret,scopes };
  },
  async revealKey(customerId,keyId,userId,input){
   if(!UUID.test(keyId || '') || !UUID.test(userId || ''))throw failure('API key not found.',404);
   if(!input || typeof input.password!=='string' || input.password.length>200 || Object.keys(input).some(key=>key!=='password'))throw failure('Confirm your current Shipping Services password.',403);
   const user=(await query("SELECT password_hash FROM shipping_service_users WHERE customer_id=$1 AND id=$2 AND active AND role='admin'",[customerId,userId])).rows[0];
   if(!user || !await passwordMatches(input.password,user.password_hash))throw failure('Current password was not accepted.',403);
   const row=(await query("SELECT k.id,k.secret_encrypted,k.secret_hash,k.active FROM shipping_service_keys k JOIN shipping_service_users u ON u.customer_id=k.customer_id AND u.id=$3 AND u.active AND u.role='admin' AND u.password_hash=$4 JOIN shipping_service_customers c ON c.id=k.customer_id AND c.active WHERE k.customer_id=$1 AND k.id=$2",[customerId,keyId,userId,user.password_hash])).rows[0];
   if(!row)throw failure('API key not found or access changed.',404);if(!row.active)throw failure('Revoked keys cannot be viewed.',409);
   if(!row.secret_encrypted)throw failure('This older hash-only key cannot be recovered. Create and deploy a replacement, then revoke this key.',410);
   const value=unseal(row.secret_encrypted,env);if(!/^dps_live_[A-Za-z0-9_-]{43}$/.test(value?.secret || '') || hash(value.secret)!==row.secret_hash)throw failure('The saved API key could not be recovered.',503);
   await event(customerId,userId,'api_key_revealed',{keyId});return {id:keyId,secret:value.secret};
  },
  async revokeKey(customerId, keyId, actor) {
   if (!UUID.test(keyId || '')) throw failure('API key not found.',404);
   await query('UPDATE shipping_service_keys SET active=false,secret_encrypted=NULL WHERE customer_id=$1 AND id=$2',[customerId,keyId]); await event(customerId,actor,'api_key_revoked',{keyId});
  },
  async authenticateKey(secret) {
   if (!/^dps_live_[A-Za-z0-9_-]{43}$/.test(secret || '')) return null;
   const row = (await query(`SELECT k.* FROM shipping_service_keys k JOIN shipping_service_customers c ON c.id=k.customer_id
    WHERE k.secret_hash=$1 AND k.active AND c.active`,[hash(secret)])).rows[0];
   if (!row) return null;
   await query('UPDATE shipping_service_keys SET last_used_at=now() WHERE id=$1',[row.id]);
   return { id:row.id,scopes:row.scopes,customer:await customer(row.customer_id) };
  },
  async accounts(customerId, privateValues=false) {
   const rows=(await query('SELECT * FROM shipping_service_accounts WHERE customer_id=$1 ORDER BY provider',[customerId])).rows;
   return rows.map(row=>({provider:row.provider,source:row.source,enabled:row.enabled,revision:Number(row.revision),...(privateValues?{credentials:row.credentials?unseal(row.credentials,env):{}}:{hasCredentials:Boolean(row.credentials)})}));
  },
  async saveAccount(customerId, provider, input, actor) {
   if(!providers.includes(provider) || !['own','shared'].includes(input.source) || typeof input.enabled!=='boolean')throw failure('Choose a supported carrier account.');
   if(input.clearCredentials!==undefined && typeof input.clearCredentials!=='boolean')throw failure('Choose whether to replace saved credentials.');
   const company=await customer(customerId); if(input.source==='shared' && !company.sharedProviders.includes(provider))throw failure('DataPlus has not granted this shared carrier account.',403);
   const fields={ups:['clientId','clientSecret','accountNumber','environment'],usps:['clientId','clientSecret','accountNumber','accountType','crid','mid','permitZIP','environment'],veeqo:['apiKey','accessToken'],echosync:['shipperUsername','shipperApiKey'],fedex:['clientId','clientSecret','accountNumber','environment']}[provider];
   return transaction(async client=>{
    await client.query('SELECT id FROM shipping_service_customers WHERE id=$1 FOR UPDATE',[customerId]);
    const previous=(await client.query('SELECT * FROM shipping_service_accounts WHERE customer_id=$1 AND provider=$2 FOR UPDATE',[customerId,provider])).rows[0];
    if(previous && Number(input.revision)!==Number(previous.revision))throw failure('This account changed. Reload before saving.',409);
    const values=previous?.credentials && !input.clearCredentials?unseal(previous.credentials,env):{};
    if(values.clientId && input.credentials?.clientId?.trim() && input.credentials.clientId.trim()!==values.clientId && !input.credentials.clientSecret?.trim())throw failure('Changing the client ID requires its new client secret.');
    for(const [field,value] of Object.entries(input.credentials || {})){
     if(!fields.includes(field) || typeof value!=='string' || value.length>2000 || /[\x00-\x1f]/.test(value))throw failure('Invalid carrier credential field.');
     if(value.trim()) values[field]=value.trim();
    }
    if(values.environment && !['test','production'].includes(values.environment))throw failure('Choose test or production.');
    if(values.accountType && !['EPS','PERMIT'].includes(values.accountType))throw failure('Choose EPS or PERMIT.');
    const envelope=Object.keys(values).length?seal(values,env):null;
    await client.query(`INSERT INTO shipping_service_accounts(customer_id,provider,source,enabled,credentials) VALUES($1,$2,$3,$4,$5)
     ON CONFLICT(customer_id,provider) DO UPDATE SET source=excluded.source,enabled=excluded.enabled,credentials=excluded.credentials,revision=shipping_service_accounts.revision+1,updated_at=now()`,[customerId,provider,input.source,input.enabled,envelope]);
    await client.query('UPDATE shipping_service_customers SET revision=revision+1 WHERE id=$1',[customerId]);
    await client.query('INSERT INTO shipping_service_events(customer_id,actor,action,metadata) VALUES($1,$2,$3,$4)',[customerId,actor,'carrier_account_updated',{provider,source:input.source,enabled:input.enabled}]);
    return {saved:true};
   });
  },
  async saveSettings(customerId, settings, revision, actor) {
   const result=await query('UPDATE shipping_service_customers SET settings=$2,revision=revision+1 WHERE id=$1 AND revision=$3 RETURNING id',[customerId,JSON.stringify(settings),revision]);
   if(!result.rowCount)throw failure('Settings changed. Reload before saving.',409); await event(customerId,actor,'settings_updated'); return customer(customerId);
  },
  async saveQuote(customerId, data) {
   const {privateRates,taxContext,...visible}=data,pricing={};
   visible.rates=data.rates.map(({carrierAmountMinor,handlingMinor,serviceFeeMinor,...rate})=>{pricing[rate.id]={carrierAmountMinor,handlingMinor,serviceFeeMinor};return rate;});
   await transaction(async client=>{await client.query('INSERT INTO shipping_service_quotes(id,customer_id,fingerprint,data,expires_at) VALUES($1,$2,$3,$4,$5)',[data.quoteId,customerId,data.fingerprint,JSON.stringify(visible),data.expiresAt]);await client.query('INSERT INTO shipping_service_quote_details(customer_id,quote_id,data) VALUES($1,$2,$3)',[customerId,data.quoteId,JSON.stringify({privateRates:privateRates || {},pricing,taxContext})]);});
  },
  async quote(customerId, quoteId) {
   if(!UUID.test(quoteId || ''))throw failure('Quote not found.',404);
   const row=(await query('SELECT q.data,q.expires_at,d.data AS private_data FROM shipping_service_quotes q LEFT JOIN shipping_service_quote_details d ON d.customer_id=q.customer_id AND d.quote_id=q.id WHERE q.customer_id=$1 AND q.id=$2',[customerId,quoteId])).rows[0];
   if(!row)throw failure('Quote not found.',404); if(new Date(row.expires_at)<=new Date())throw failure('This quote expired. Request new rates.',410); return {...row.data,taxContext:row.private_data?.taxContext,privateRates:row.private_data?.privateRates || {},rates:row.data.rates.map(rate=>({...rate,...(row.private_data?.pricing?.[rate.id] || {})}))};
  },
  async catalog(customerId){return (await query('SELECT data FROM shipping_service_catalog WHERE customer_id=$1 ORDER BY data->>\'provider\',data->>\'service\' LIMIT 1000',[customerId])).rows.map(r=>r.data);},
  async rememberServices(customerId, rows){
   if(!rows.length)return; await query(`INSERT INTO shipping_service_catalog(customer_id,service_key,data)
    SELECT $1,x->>'serviceKey',x FROM jsonb_array_elements($2::jsonb) x
    ON CONFLICT(customer_id,service_key) DO UPDATE SET data=excluded.data,updated_at=now()`,[customerId,JSON.stringify([...new Map(rows.map(r=>[r.serviceKey,r])).values()].slice(0,1000))]);
  },
  async activity(customerId){return (await query('SELECT action,actor,metadata,created_at FROM shipping_service_events WHERE customer_id=$1 ORDER BY id DESC LIMIT 50',[customerId])).rows;},
  async usage(customerId){return (await query("SELECT action,count(*)::integer AS count FROM shipping_service_events WHERE customer_id=$1 AND created_at>now()-interval '30 days' GROUP BY action",[customerId])).rows;},
  async releases(drafts=false){return (await query('SELECT * FROM shipping_service_releases '+(drafts?'':'WHERE published ')+'ORDER BY published_at DESC NULLS FIRST,updated_at DESC LIMIT 100')).rows;},
  async saveRelease(input, actor){
   if(!/^\d+\.\d+\.\d+$/.test(input.version || ''))throw failure('Use a release version such as 1.0.1.');
   const title=text(input.title,'release title'),notes=text(input.notes,'release notes',20000),documentation=String(input.documentation || '');
   if(documentation.length<20 || documentation.length>150000)throw failure('Include integration documentation (20–150,000 characters).');
   return transaction(async client=>{
    const previous=(await client.query('SELECT * FROM shipping_service_releases WHERE version=$1 FOR UPDATE',[input.version])).rows[0];
    if(previous?.published)throw failure('Published releases are preserved. Create a new version to update the documentation.',409);
    if(previous && Number(input.revision)!==Number(previous.revision))throw failure('Release changed. Reload before saving.',409);
    const result=(await client.query(`INSERT INTO shipping_service_releases(id,version,title,notes,documentation,published,published_at) VALUES($1,$2,$3,$4,$5,$6,CASE WHEN $6 THEN now() ELSE NULL END)
     ON CONFLICT(version) DO UPDATE SET title=excluded.title,notes=excluded.notes,documentation=excluded.documentation,published=excluded.published,published_at=excluded.published_at,revision=shipping_service_releases.revision+1,updated_at=now() WHERE NOT shipping_service_releases.published AND shipping_service_releases.revision=$7 RETURNING *`,[previous?.id || id(),input.version,title,notes,documentation,input.published===true,previous?.revision || 0])).rows[0];
    if(!result)throw failure("Release changed or was published. Reload before saving.",409);
    await client.query('INSERT INTO shipping_service_events(actor,action,metadata) VALUES($1,$2,$3)',[actor,input.published?'release_published':'release_draft_saved',{version:input.version}]); return result;
   });
  },
  async sharedFedex(){const row=(await query("SELECT credentials FROM shipping_service_shared_credentials WHERE provider='fedex'")).rows[0];return row?unseal(row.credentials,env):{};},
  async saveSharedFedex(input,actor){const values={...await this.sharedFedex()};for(const field of ['clientId','clientSecret','accountNumber','environment'])if(input[field])values[field]=text(input[field],field,2000);if(!['production','test'].includes(values.environment || 'production'))throw failure('Choose production or test.');await query("INSERT INTO shipping_service_shared_credentials(provider,credentials) VALUES('fedex',$1) ON CONFLICT(provider) DO UPDATE SET credentials=excluded.credentials",[seal(values,env)]);await event(null,actor,'shared_fedex_updated');},
  async cleanup(){await query("DELETE FROM shipping_service_requests WHERE id IN (SELECT id FROM shipping_service_requests WHERE started_at<now()-interval '90 days' ORDER BY id LIMIT 5000)");await query('DELETE FROM shipping_service_limits WHERE expires_at<now()');await query("DELETE FROM shipping_service_quotes WHERE expires_at<now()-interval '7 days'");await query('DELETE FROM shipping_service_sessions WHERE expires_at<now()');}
 };
}
module.exports={createShippingServiceStore,schema,hash,passwordHash,passwordMatches,failure,providers};
