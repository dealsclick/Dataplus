// These tables are part of the existing LINQ operational catalog only.
const { createHmac, randomBytes } = require("node:crypto");
const { LEGACY_TENANT_ID, LEGACY_COMPANY_ID } = require("./order-identity");
const { maker, brandKey } = require("./catalog-remote-id-screen");
const scope = [LEGACY_TENANT_ID, LEGACY_COMPANY_ID];
const previewKey = randomBytes(32);

async function ensureBrandAliases(client) {
  await client.query(`
    create table if not exists catalog_brand_aliases (
      tenant_id text not null, company_id text not null, alias_key text not null, alias_name text not null,
      master_key text not null, master_name text not null, actor text not null, updated_at timestamptz not null default now(),
      primary key (tenant_id, company_id, alias_key), check (alias_key <> master_key)
    );
    create table if not exists catalog_brand_counts (
      tenant_id text not null, company_id text not null, counts jsonb not null, counted_at timestamptz not null,
      primary key (tenant_id, company_id)
    );
    create table if not exists catalog_brand_decisions (
      id bigserial primary key, tenant_id text not null, company_id text not null, action text not null,
      actor text not null, details jsonb not null, created_at timestamptz not null default now()
    )`);
  // Use an event marker so removing this alias survives restarts.
  await client.query(`with seeded as (
    insert into catalog_brand_decisions (tenant_id, company_id, action, actor, details)
    select $1, $2, 'seed', 'system', '{"sources":["GE"],"master":"General Electric"}'::jsonb
    where not exists (select 1 from catalog_brand_decisions where tenant_id=$1 and company_id=$2 and action='seed')
    returning tenant_id, company_id
  ) insert into catalog_brand_aliases (tenant_id, company_id, alias_key, alias_name, master_key, master_name, actor)
    select tenant_id, company_id, 'ge', 'GE', 'general electric', 'General Electric', 'system' from seeded
    on conflict do nothing`, scope);
}

function registry(rows = []) {
  const names = new Map(), makers = new Map(), aliases = new Map(), families = new Map();
  for (const { alias, master } of rows) {
    const source = brandKey(alias), target = brandKey(master);
    names.set(source, master);
    names.set(target, master);
    makers.set(source, target);
    aliases.set(source, alias);
    if (!families.has(target)) families.set(target, [target]);
    families.get(target).push(source);
  }
  const resolve = value => names.get(brandKey(value)) || value;
  const expand = values => [...new Set(values.flatMap(value => {
    const key = brandKey(resolve(value));
    return families.get(key) || [key];
  }))];
  const search = text => {
    const query = brandKey(text);
    if (!query) return [];
    return expand([...names.keys()].filter(key => key.includes(query)));
  };
  return { rows, names, aliases, makers, resolve, expand, search };
}

async function readRegistry(client) {
  const result = await client.query(`select alias_name as alias, master_name as master, updated_at as "updatedAt"
    from catalog_brand_aliases where tenant_id=$1 and company_id=$2 order by alias_key`, scope);
  return registry(result.rows);
}

// Standalone snapshot/conversion tools also run on older databases and in read-only transactions.
async function matchingAliases(client) {
  const { rows } = await client.query("select to_regclass('catalog_brand_aliases') as registry");
  return rows[0]?.registry ? (await readRegistry(client)).makers : undefined;
}

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function checked(value) {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!maker(name) || name.length > 180 || /[\u0000-\u001f|]/.test(name)) fail("Choose a specific brand name of up to 180 characters.");
  return name;
}

function pairKey(a, b) {
  return JSON.stringify([brandKey(a), brandKey(b)].sort());
}

// These keys are for suggestions only. Never use them for product identity.
function suggestions(rows, rejected) {
  const buckets = new Map(), results = [], short = new Map();
  for (const row of rows) {
    const key = brandKey(row.name);
    if (!maker(key) || key.length > 180 || key.includes("|")) continue;
    const words = key.replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim()
      .replace(/(?:\s+(?:incorporated|inc|limited|ltd|llc|corp|corporation|company|co))+$/, "");
    const compact = words.replace(/\s/g, "");
    if (compact.length < 2) continue;
    if (!buckets.has(compact)) buckets.set(compact, []);
    buckets.get(compact).push(row);
    const initials = words.split(" ").map(word => word[0]).join("");
    if (buckets.get(compact).length === 1 && /^[a-z]{2,5}$/.test(initials) && words.split(" ").every(word => word.length > 1)) {
      short.set(initials, short.has(initials) ? null : row);
    }
  }
  const add = (a, b, reason) => {
    if (a && b && a !== b && !rejected.has(pairKey(a.name, b.name))) {
      results.push({ first: a.name, second: b.name, reason, count: a.count + b.count });
    }
  };
  for (const [key, group] of buckets) {
    for (const row of group.slice(1)) add(group[0], row, "Spelling or company suffix");
    if (group.length === 1 && /^[A-Z]{2,5}$/.test(group[0].name)) add(short.get(key), group[0], "Possible initials");
  }
  return results.sort((a, b) => b.count - a.count);
}

function directory(counts, profiles, reg) {
  const rows = new Map();
  function get(name) {
    const canonical = reg.resolve(name), key = brandKey(canonical);
    if (!rows.has(key)) rows.set(key, { name: canonical, count: 0, aliases: [], id: "" });
    return rows.get(key);
  }
  for (const { brand, count } of counts) {
    if (brandKey(brand)) get(brand.trim()).count += count;
  }
  for (const { alias, master } of reg.rows) get(master).aliases.push(alias);
  for (const profile of profiles) {
    if (!brandKey(profile.name)) continue;
    const row = get(profile.name);
    if (!reg.aliases.has(brandKey(profile.name))) {
      row.id = profile.id;
      row.name = reg.resolve(profile.name);
      row.status = profile.status;
    }
  }
  return [...rows.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function planChange(input, counts, profiles, reg) {
  const remove = input.action === "remove";
  if (!remove && input.action !== "merge") fail("Choose a merge or alias removal.");
  if (!Array.isArray(input.sources) || !input.sources.length || input.sources.length > (remove ? 1 : 50)) fail("Choose up to 50 names to merge.");
  const master = checked(input.master), target = brandKey(master);
  if (reg.aliases.has(target)) fail("That master is already an alias. Choose its current master.", 409);
  const sources = input.sources.map(checked);
  const keys = new Set(sources.map(brandKey));
  if (keys.has(target) || keys.size !== sources.length) fail("Select distinct brand names.");
  for (const key of keys) {
    if (remove ? reg.makers.get(key) !== target : reg.aliases.has(key)) fail("These aliases have changed. Refresh Brands and try again.", 409);
  }
  const moved = remove ? [] : reg.rows.filter(r => keys.has(brandKey(r.master))).map(r => r.alias);
  const raw = new Map();
  for (const { brand, count } of counts) raw.set(brandKey(brand), (raw.get(brandKey(brand)) || 0) + count);
  const affected = [...sources, ...moved].map(name => ({
    name, count: raw.get(brandKey(name)) || 0, existing: reg.aliases.has(brandKey(name))
  }));
  const targetCount = reg.expand([master]).reduce((n, key) => n + (raw.get(key) || 0), 0);
  const count = affected.reduce((sum, row) => sum + row.count, 0);
  const saved = profiles.filter(p => keys.has(brandKey(p.name)) || brandKey(p.name) === target)
    .map(p => ({ name: p.name, status: p.status, updatedAt: p.updatedAt, id: p.id })).sort((a, b) => a.name.localeCompare(b.name));
  return { action: input.action, master: reg.resolve(master), sources, affected, count, saved,
    resultCount: remove ? targetCount - count : targetCount + count };
}

function createBrandService(pool) {
  // One narrow index scan shared by all operators. Never fetch product JSON to count brands.
  let snapshot, pending, lastError, checkedAt = 0;
  async function loadCounts() {
    const { rows } = await pool.query("select counts,counted_at from catalog_brand_counts where tenant_id=$1 and company_id=$2", scope);
    checkedAt = Date.now();
    if (rows.length) snapshot = { rows: rows[0].counts, asOf: rows[0].counted_at.getTime() };
  }

  async function refresh() {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("set local statement_timeout='12min'; set local max_parallel_workers_per_gather=0; set local jit=off");
      const lock = await client.query("select pg_try_advisory_xact_lock(8249329) as acquired");
      if (!lock.rows[0].acquired) {
        await client.query("rollback");
        return;
      }
      const { rows } = await client.query(`insert into catalog_brand_counts (tenant_id,company_id,counts,counted_at)
        select $1,$2,coalesce(jsonb_agg(t order by t.count desc,t.brand), '[]'::jsonb), statement_timestamp()
        from (select brand,count(*)::int as count from products where brand is not null group by brand) t
        on conflict (tenant_id,company_id) do update set counts=excluded.counts,counted_at=excluded.counted_at
        returning counts,counted_at`, scope);
      await client.query("commit");
      snapshot = { rows: rows[0].counts, asOf: rows[0].counted_at.getTime() };
      checkedAt = Date.now();
      lastError = null;
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw error;
    } finally { client.release(); }
  }

  async function counts(force = false) {
    if (!pending && Date.now() - checkedAt > (snapshot ? 60000 : 1000)) await loadCounts();
    if (!pending && (force || !snapshot || Date.now() - snapshot.asOf > 12 * 3600000)) {
      if (!force && lastError && Date.now() - lastError < 60000) {
        if (snapshot) return snapshot;
        fail("Brand counts could not load. Try Refresh again.", 503);
      }
      pending = refresh().catch(error => {
        lastError = Date.now();
        console.error("Brand count failed", error.code);
      }).finally(() => { pending = null; });
    }
    if (pending && !snapshot) await Promise.race([pending, new Promise(resolve => setTimeout(resolve, 1200))]);
    if (!snapshot && lastError && !pending) fail("Brand counts could not load. Try Refresh again.", 503);
    return snapshot;
  }

  async function list(profiles, force) {
    const data = await counts(force);
    if (!data) return { pending: true };
    const reg = await readRegistry(pool);
    const { rows: dismissed } = await pool.query(`select details from catalog_brand_decisions
      where tenant_id=$1 and company_id=$2 and action='reject'`, scope);
    const rows = directory(data.rows, profiles, reg);
    return { rows, asOf: data.asOf, refreshing: !!pending, refreshFailed: !!lastError && !pending,
      suggestions: suggestions(rows, new Set(dismissed.map(r => pairKey(...r.details.names)))) };
  }

  async function change(op, input, profiles, actor) {
    if (!actor) fail("Sign in to manage brands.", 403);
    if (!["preview", "apply", "reject"].includes(op)) fail("Unknown brand operation.");
    const data = await counts();
    if (!data) fail("Brand counts are refreshing. Preview again in a moment.", 409);
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("set local lock_timeout='3s'");
      if (op !== "preview") await client.query("select pg_advisory_xact_lock(8249328)");
      const reg = await readRegistry(client);
      const record = (action, details) => client.query(`insert into catalog_brand_decisions
        (tenant_id, company_id, action, actor, details) values ($1,$2,$3,$4,$5::jsonb)`, [...scope, action, actor, JSON.stringify(details)]);
      let result;
      if (op === "reject") {
        const names = [checked(input.first), checked(input.second)];
        if (brandKey(names[0]) === brandKey(names[1]) || names.some(n => reg.aliases.has(brandKey(n)))) fail("Refresh the suggested matches.", 409);
        await record("reject", { names });
        result = { rejected: true };
      } else {
        const plan = planChange(input, data.rows, profiles, reg);
        const expires = op === "preview" ? Date.now() + 600000 : Number(input.expires);
        const token = createHmac("sha256", previewKey).update(JSON.stringify([actor, expires, plan, reg.rows])).digest("hex");
        if (op === "preview") {
          result = { ...plan, token, expires, asOf: data.asOf };
        } else {
          if (!Number.isFinite(expires) || expires <= Date.now() || token !== input.token) fail("The preview changed or expired. Preview again before approving.", 409);
          if (plan.action === "remove") {
            await client.query("delete from catalog_brand_aliases where tenant_id=$1 and company_id=$2 and alias_key=$3",
              [...scope, brandKey(plan.sources[0])]);
          } else {
            const aliases = plan.affected.map(({ name }) => ({ key: brandKey(name), name }));
            await client.query(`insert into catalog_brand_aliases
              (tenant_id,company_id,alias_key,alias_name,master_key,master_name,actor)
              select $1,$2,a.key,a.name,$3,$4,$5 from jsonb_to_recordset($6::jsonb) as a(key text,name text)
              on conflict (tenant_id,company_id,alias_key) do update set master_key=excluded.master_key,
                master_name=excluded.master_name,actor=excluded.actor,updated_at=now()`,
              [...scope, brandKey(plan.master), plan.master, actor, JSON.stringify(aliases)]);
          }
          await record(plan.action, { ...plan, asOf: data.asOf });
          result = { applied: true };
        }
      }
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw error;
    } finally { client.release(); }
  }

  return { list, change, counts, refresh };
}

module.exports = { brandKey, ensureBrandAliases, readRegistry, registry, matchingAliases, createBrandService, suggestions, directory, planChange };
