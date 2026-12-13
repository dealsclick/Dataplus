const { randomUUID } = require("node:crypto");
const { compactBarcode, hasValidGs1CheckDigit } = require("./barcode-identifiers");
const { normalizeMpn: normalizeCatalogMpn } = require("./catalog-master-products");
const { LEGACY_TENANT_ID, LEGACY_COMPANY_ID } = require("./order-identity");

const CONVERSION_ACTOR = "system:catalog-remote-id-conversion";
const ARCHIVED_CONVERSION_ACTOR = "system:catalog-archived-remote-id-conversion";
const DATADUMP_ACTOR = "system:datadump-catalog-remote-id";
const PRODUCT_WRITE_ACTOR = "system:catalog-product-remote-id";
const EXACT_PAIR = "exact-upc-mpn";
const MAX_GROUP_ROWS = 120;
const CATALOG_SCOPE = { tenantId: LEGACY_TENANT_ID, companyId: LEGACY_COMPANY_ID };
const ELIGIBLE = "p.active is not false and p.to_be_discontinued is not true";
const SOURCE_FILTERS = { active: ELIGIBLE, archived: "not (" + ELIGIBLE + ")", all: "true" };
const PRODUCT_FIELDS = "p.product_id, p.sku, p.supplier, p.vendor_sku, p.barcode, p.mfr_part_number, p.updated_at::text as updated_at, ("
  + ELIGIBLE + ") as eligible";

function canonicalCatalogGtin(value) {
  const barcode = compactBarcode(value);
  if (!/^\d{8,14}$/.test(barcode) || /^(\d)\1+$/.test(barcode)) return "";
  const gtin = barcode.padStart(14, "0");
  return hasValidGs1CheckDigit(gtin) ? gtin : "";
}

function pairFor(row, normalizeMpn) {
  const upc = canonicalCatalogGtin(row.barcode);
  const mpn = normalizeMpn(row.mfr_part_number).toLowerCase();
  return upc && mpn ? { upc, mpn } : null;
}

function upcForms(upc) {
  return [...new Set(Array.from({ length: 7 }, (_, index) => upc.slice(index))
    .filter(form => form.padStart(14, "0") === upc))];
}

function numberOption(value, fallback, max) {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result < 0 || result > max) throw new Error("Invalid catalog conversion batch limit.");
  return result;
}

const compareId = (a, b) => a < b ? -1 : a > b ? 1 : 0;

async function checkSchema(client) {
  const { rows: [row] } = await client.query(
    "select to_regclass('catalog_master_members') as members, to_regclass('catalog_master_sku_number_seq') as sequence",
  );
  if (!row.members || !row.sequence) throw new Error("Initialize the existing DataPlus master catalog before starting conversion.");
}

async function runTransaction(client, readOnly, work) {
  await client.query(readOnly ? "begin read only" : "begin");
  try {
    await client.query("set local lock_timeout = '2000ms'");
    await client.query("set local statement_timeout = '12000ms'");
    const result = await work();
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  }
}

async function readSources(client, { after, through, limit, skus, unassignedOnly, sourceMode }) {
  const predicate = SOURCE_FILTERS[sourceMode];
  if (skus.length) {
    const result = await client.query(
      "select " + PRODUCT_FIELDS + " from products p where " + predicate
      + " and p.sku=any($1::text[]) order by p.product_id",
      [skus],
    );
    return { seeds: result.rows, sources: result.rows };
  }
  const result = await client.query(
    "select " + PRODUCT_FIELDS + " from products p where " + predicate
    + " and p.product_id>$1 and p.product_id<=$2 order by p.product_id limit $3",
    [after, through, limit],
  );
  if (!unassignedOnly || !result.rows.length) return { seeds: result.rows, sources: result.rows };
  const members = await client.query(
    "select product_id from catalog_master_members where tenant_id=$1 and product_id=any($2::text[])",
    [CATALOG_SCOPE.tenantId, result.rows.map(row => row.product_id)],
  );
  const assigned = new Set(members.rows.map(row => row.product_id));
  return { seeds: result.rows.filter(row => !assigned.has(row.product_id)), sources: result.rows };
}

async function rereadSeeds(client, productIds, sourceMode) {
  const { rows } = await client.query(
    "select " + PRODUCT_FIELDS + " from products p where " + SOURCE_FILTERS[sourceMode]
    + " and p.product_id=any($1::text[]) order by p.product_id",
    [productIds],
  );
  return rows;
}

async function readExactPeers(client, anchors, sourceMode) {
  if (!anchors.length) return [];
  // Each lookup matches the existing warehouse barcode and compact MPN indexes.
  // An oversized key is reported for review instead of loading a partial group.
  const { rows } = await client.query(
    "select hit.*,q.upc,q.mpn from jsonb_to_recordset($1::jsonb) as q(upc text,mpn text,forms text[]) "
    + "cross join lateral (select " + PRODUCT_FIELDS + " from products p where " + SOURCE_FILTERS[sourceMode]
    + " and lower(regexp_replace(coalesce(p.barcode, ''), '[^0-9A-Za-z]', '', 'g'))=any(q.forms)"
    + " and regexp_replace(lower(coalesce(p.mfr_part_number, '')), '[^a-z0-9]', '', 'g')=q.mpn"
    + " order by p.product_id limit " + (MAX_GROUP_ROWS + 1) + ") hit",
    [JSON.stringify(anchors)],
  );
  return rows;
}

async function readMembers(client, productIds, lock = false) {
  const { rows } = await client.query(
    "select m.product_id,m.master_id,m.membership_status,m.is_primary,g.master_sku,g.status as master_status "
    + "from catalog_master_members m join catalog_master_products g using (tenant_id,master_id) "
    + "where m.tenant_id=$1 and m.product_id=any($2::text[]) order by m.product_id"
    + (lock ? " for update of m,g" : ""),
    [CATALOG_SCOPE.tenantId, productIds],
  );
  return new Map(rows.map(row => [row.product_id, row]));
}

async function readRejectedPairs(client, productIds) {
  const { rows } = await client.query(
    "select product_a_id,product_b_id from catalog_master_match_reviews "
    + "where tenant_id=$1 and product_a_id=any($2::text[]) and product_b_id=any($2::text[]) and status='rejected'",
    [CATALOG_SCOPE.tenantId, productIds],
  );
  return rows;
}

function hasActiveMembership(member) {
  return member?.master_status === "active" && member.membership_status === "confirmed";
}

function planGroup(tenantMembers, rejected, group, isTarget, reviewAssigned) {
  const existing = group.rows.map(row => tenantMembers.get(row.product_id)).filter(Boolean);
  const unassigned = group.rows.filter(row => !tenantMembers.has(row.product_id) && isTarget(row));
  if (!reviewAssigned && !unassigned.length) return { ...group, action: "assigned" };
  if (existing.some(member => !hasActiveMembership(member))) return { ...group, action: "review", reason: "membership-status" };
  const masterIds = new Set(existing.map(member => member.master_id));
  if (masterIds.size > 1) return { ...group, action: "review", reason: "multiple-existing-masters" };
  if (group.oversized) return { ...group, action: "review", reason: "identifier-group-too-large" };
  const ids = new Set(group.rows.map(row => row.product_id));
  if (rejected.some(row => ids.has(row.product_a_id) && ids.has(row.product_b_id))) {
    return { ...group, action: "review", reason: "rejected-match" };
  }
  if (!unassigned.length) return { ...group, action: "assigned" };
  return {
    ...group, action: existing.length ? "extend" : "create", unassigned,
    masterId: existing[0]?.master_id, masterSku: existing[0]?.master_sku,
  };
}

async function buildPlan(client, seeds, normalizeMpn, { lock = false, sourceMode = "active", onlySeeds = false } = {}) {
  const groups = new Map();
  for (const row of seeds) {
    const pair = pairFor(row, normalizeMpn);
    const key = pair ? pair.upc + ":" + pair.mpn : "sku:" + row.product_id;
    if (!groups.has(key)) groups.set(key, { key, pair, rows: [] });
    groups.get(key).rows.push(row);
  }
  const identifiers = [...groups.values()].filter(group => group.pair);
  const peers = await readExactPeers(client, identifiers.map(({ pair }) => ({ ...pair, forms: upcForms(pair.upc) })),
    sourceMode === "active" ? "active" : "all");
  const peerGroups = new Map();
  for (const row of peers) {
    const key = row.upc + ":" + row.mpn;
    if (!peerGroups.has(key)) peerGroups.set(key, []);
    peerGroups.get(key).push(row);
  }
  for (const group of identifiers) {
    const rows = peerGroups.get(group.key) || [];
    group.oversized = rows.length > MAX_GROUP_ROWS;
    const unique = new Map(group.rows.map(row => [row.product_id, row]));
    for (const row of rows) unique.set(row.product_id, row);
    group.rows = [...unique.values()].sort((a, b) => compareId(a.product_id, b.product_id));
  }
  const productIds = [...new Set([...groups.values()].flatMap(group => group.rows.map(row => row.product_id)))];
  if (!productIds.length) return [];
  const existing = await readMembers(client, productIds, lock);
  const rejected = await readRejectedPairs(client, productIds);
  const seedIds = new Set(seeds.map(row => row.product_id));
  const isTarget = row => (!onlySeeds || seedIds.has(row.product_id)) && (sourceMode !== "archived" || !row.eligible);
  const plan = [...groups.values()].map(group => planGroup(existing, rejected, group, isTarget, sourceMode === "active"));
  if (sourceMode === "active") return plan;
  const standalone = plan.filter(group => group.action === "review").flatMap(group => group.rows
    .filter(row => seedIds.has(row.product_id) && isTarget(row) && !existing.has(row.product_id))
    .map(row => ({
      key: "sku:" + row.product_id, action: "create", pair: group.pair, rows: [row], unassigned: [row],
      reviewReason: group.reason,
    })));
  return [...plan, ...standalone];
}

function planToken(plan) {
  return JSON.stringify(plan.map(({ key, action, reason, reviewReason, masterId, rows, unassigned }) => ({
    key, action, reason, reviewReason, masterId, ids: rows.map(row => row.product_id).sort(),
    unassigned: unassigned?.map(row => row.product_id).sort(),
    products: rows.map(row => [row.product_id, row.sku, row.updated_at, row.eligible]).sort(([a], [b]) => compareId(a, b)),
  })));
}

async function lockSources(client, productIds) {
  const prefix = "catalog-master:" + CATALOG_SCOPE.tenantId + ":";
  // Acquire the same ordered product locks as the manual Ensure flow, then
  // hold the source rows while rechecking catalog status and identifiers.
  await client.query("select pg_advisory_xact_lock(hashtext($1 || id)) from unnest($2::text[]) id order by id", [prefix, productIds]);
  await client.query("select product_id from products where product_id=any($1::text[]) order by product_id for share", [productIds]);
}

async function lockIdentifierPairs(client, seeds, normalizeMpn) {
  const keys = seeds.map(row => pairFor(row, normalizeMpn)).filter(Boolean)
    .map(({ upc, mpn }) => `catalog-remote-id-pair:${CATALOG_SCOPE.tenantId}:${upc}:${mpn}`);
  if (!keys.length) return;
  // Two feed transactions can insert different source rows for the same pair.
  // Serialize on the pair before reading its peers, including across files.
  await client.query(`
    select pg_advisory_xact_lock(key) from (
      select distinct hashtextextended(pair,0) as key from unnest($1::text[]) as pair
    ) as keys order by key
  `, [keys]);
}

function summarize(plan) {
  const result = { newMasters: 0, newMembers: 0, existingGroups: 0, reviewGroups: 0, standaloneReviewMembers: 0, review: [] };
  for (const group of plan) {
    if (group.action === "review") {
      result.reviewGroups += 1;
      result.review.push({ reason: group.reason, upc: group.pair?.upc ?? "", mpn: group.pair?.mpn ?? "",
        sourceSkus: group.rows.map(row => row.sku) });
    } else if (group.action === "assigned") {
      result.existingGroups += 1;
    } else {
      result.newMasters += Number(group.action === "create");
      result.newMembers += group.unassigned.length;
      if (group.reviewReason) result.standaloneReviewMembers += group.unassigned.length;
    }
  }
  return result;
}

async function applyPlan(client, plan, { actorId = CONVERSION_ACTOR, jobId = "" } = {}) {
  const changes = plan.filter(group => ["create", "extend"].includes(group.action));
  if (!changes.length) return [];
  const newGroups = changes.filter(group => group.action === "create");
  const { rows: numbers } = await client.query(
    "select nextval('catalog_master_sku_number_seq')::text as number from generate_series(1,$1::int)", [newGroups.length],
  );
  const masters = newGroups.map((group, index) => ({
    key: group.key, master_id: randomUUID(), master_number: numbers[index].number,
    master_sku: "DP" + numbers[index].number,
    product_id: (group.unassigned.find(row => row.eligible) || group.unassigned[0]).product_id,
  }));
  const mastersByKey = new Map(masters.map(row => [row.key, row]));
  if (masters.length) {
    await client.query(
      "insert into catalog_master_products(tenant_id,master_id,master_number,master_sku,created_from_product_id,created_by) "
      + "select $1,master_id,master_number,master_sku,product_id,$2 from jsonb_to_recordset($3::jsonb) "
      + "as r(master_id text,master_number bigint,master_sku text,product_id text)",
      [CATALOG_SCOPE.tenantId, actorId, JSON.stringify(masters)],
    );
  }

  const members = changes.flatMap(group => {
    const master = mastersByKey.get(group.key);
    return group.unassigned.map(row => ({
      master_id: master?.master_id ?? group.masterId,
      product_id: row.product_id, sku: row.sku, supplier: row.supplier || null, supplier_sku: row.vendor_sku || row.sku,
      is_primary: master?.product_id === row.product_id,
      match_basis: group.rows.length > 1 ? EXACT_PAIR : "backfill-original",
      evidence: { originalSku: row.sku, upc: group.pair?.upc || "", mpn: row.mfr_part_number || "",
        ...(group.reviewReason ? { reviewReason: group.reviewReason } : {}) },
    }));
  });
  await client.query(
    "insert into catalog_master_members(tenant_id,master_id,product_id,source_sku,supplier_name,supplier_sku,match_basis,is_primary,evidence,approved_by,approved_at) "
    + "select $1,master_id,product_id,sku,supplier,supplier_sku,match_basis,is_primary,evidence,$2,now() "
    + "from jsonb_to_recordset($3::jsonb) as r(master_id text,product_id text,sku text,supplier text,supplier_sku text,match_basis text,is_primary boolean,evidence jsonb)",
    [CATALOG_SCOPE.tenantId, actorId, JSON.stringify(members)],
  );
  const groupedEvents = changes.map(group => ({
    master_id: mastersByKey.get(group.key)?.master_id ?? group.masterId,
    action: group.action === "create" ? "master_created" : "supplier_members_added",
    detail: { mode: "remote-id-conversion", masterSku: mastersByKey.get(group.key)?.master_sku || group.masterSku,
      ...(jobId ? { jobId } : {}),
      ...(group.reviewReason ? { reviewReason: group.reviewReason } : {}),
      upc: group.pair?.upc ?? "", normalizedMpn: group.pair?.mpn ?? "",
      members: group.unassigned.map(row => ({ productId: row.product_id, sku: row.sku })) },
  }));
  await client.query(
    "insert into catalog_master_events(tenant_id,company_id,master_id,actor_id,action,detail) "
    + "select $1,$2,master_id,$3,action,detail from jsonb_to_recordset($4::jsonb) as r(master_id text, action text,detail jsonb)",
    [CATALOG_SCOPE.tenantId, CATALOG_SCOPE.companyId, actorId, JSON.stringify(groupedEvents)],
  );
  return changes.flatMap(group => group.unassigned.map(row => [row.product_id, mastersByKey.get(group.key)?.master_sku || group.masterSku]));
}

async function applySeedGroups(client, seeds, normalizeMpn, { sourceMode = "active", onlySeeds = false, ...options } = {}) {
  await lockIdentifierPairs(client, seeds, normalizeMpn);
  const plan = await buildPlan(client, seeds, normalizeMpn, { sourceMode, onlySeeds });
  const actionable = plan.filter(group => ["create", "extend"].includes(group.action));
  const affected = [...new Set(plan.flatMap(group => group.rows.map(row => row.product_id)))].sort();
  if (!actionable.length) return { plan, assignments: [] };
  await lockSources(client, affected);
  const refreshed = await rereadSeeds(client, seeds.map(row => row.product_id), sourceMode);
  const checked = await buildPlan(client, refreshed, normalizeMpn, { lock: true, sourceMode, onlySeeds });
  if (planToken(checked) !== planToken(plan)) {
    throw Object.assign(new Error("Catalog membership changed. Resume at the last completed batch."), { code: "40001" });
  }
  return { plan, assignments: await applyPlan(client, checked, options) };
}

async function runApplyBatch(client, apply, work) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await runTransaction(client, !apply, work);
    } catch (error) {
      if (!apply || attempt >= 4 || !["40001", "40P01", "55P03"].includes(error.code)) throw error;
      await new Promise(resolve => setTimeout(resolve, 150 * attempt));
    }
  }
}

async function lockUnassignedCatalogProducts(client, products) {
  if (!products.length) return new Set();
  const { rows } = await client.query(`
    select incoming.product_id from unnest($2::text[]) as incoming(product_id)
    where not exists (
      select 1 from catalog_master_members m where m.tenant_id=$1 and m.product_id=incoming.product_id
    )
  `, [CATALOG_SCOPE.tenantId, products.map(row => row.product_id)]);
  const unassigned = new Set(rows.map(row => row.product_id));
  // Match the batch converter's lock order before taking product row locks.
  await lockIdentifierPairs(client, products.filter(row => unassigned.has(row.product_id)), normalizeCatalogMpn);
  return unassigned;
}

async function assignProductRemoteIds(client, productIds, { datadump = false, jobId = "" } = {}) {
  if (!productIds.length) return { ...summarize([]), assignments: [] };
  let seeds = await rereadSeeds(client, productIds, "all");
  if (seeds.length) {
    const existing = await readMembers(client, seeds.map(row => row.product_id));
    seeds = seeds.filter(row => !existing.has(row.product_id));
  }
  const { plan, assignments } = await applySeedGroups(client, seeds, normalizeCatalogMpn, {
    sourceMode: "all", onlySeeds: true, actorId: datadump ? DATADUMP_ACTOR : PRODUCT_WRITE_ACTOR, jobId,
  });
  return { ...summarize(plan), assignments };
}

function createCatalogRemoteIdConversion({ pool, normalizeMpn = normalizeCatalogMpn }) {
  async function run({ apply = false, limit, batchSize, after = "", through = "", skus = [], archivedOnly = false, activeOnly = false,
    unassignedOnly = false, onBatch = () => {} } = {}) {
    const max = numberOption(limit, 0, Number.MAX_SAFE_INTEGER);
    const size = numberOption(batchSize, 120, 1000);
    if (size === 0) throw new Error("Batch size must be at least 1.");
    if (skus.length && (after || through || max || unassignedOnly)) throw new Error("Use explicit SKU targets or catalog scan options, not both.");
    if (skus.length > 120) throw new Error("Select at most 120 explicit source SKUs per run.");
    if (activeOnly && archivedOnly) throw new Error("Choose one catalog status scope.");
    const client = await pool.connect();
    const sourceMode = archivedOnly ? "archived" : activeOnly ? "active" : "all";
    const actorId = archivedOnly ? ARCHIVED_CONVERSION_ACTOR : CONVERSION_ACTOR;
    const counts = { newMasters: 0, newMembers: 0, existingGroups: 0, reviewGroups: 0, standaloneReviewMembers: 0 };
    let scanned = 0;
    let cursor = after;
    let highWaterMark = through;
    let complete = false;
    try {
      await checkSchema(client);
      if (!highWaterMark && !skus.length) {
        highWaterMark = (await client.query("select coalesce(max(product_id),'') as id from products")).rows[0].id;
      }
      while (true) {
        const take = max ? Math.min(size, max - scanned) : size;
        if (!take) break;
        const args = { after: cursor, through: highWaterMark, limit: take, skus, unassignedOnly, sourceMode };
        const batch = await runApplyBatch(client, apply, async () => {
          const { seeds, sources } = await readSources(client, args);
          if (skus.length && seeds.length !== new Set(skus).size) {
            const found = new Set(seeds.map(row => row.sku));
            const reason = archivedOnly ? "missing or outside the inactive and discontinued scope" : activeOnly ? "missing or inactive" : "missing";
            throw new Error(`These source SKUs are ${reason}: ` + skus.filter(sku => !found.has(sku)).join(", "));
          }
          if (!seeds.length) return { sources, plan: [] };
          if (apply) {
            const { plan } = await applySeedGroups(client, seeds, normalizeMpn, { sourceMode, actorId });
            return { sources, plan };
          }
          const initial = await buildPlan(client, seeds, normalizeMpn, { sourceMode });
          // A preview walks the same source order as an apply. Report an unmapped
          // group once, when its first eligible source is reached.
          const seedIds = new Set(seeds.map(row => row.product_id));
          const plan = skus.length ? initial : initial.filter(group => {
            const candidates = unassignedOnly && group.unassigned ? group.unassigned : group.rows;
            const representative = group.oversized || (unassignedOnly && group.action === "review")
              ? candidates.find(row => seedIds.has(row.product_id))
              : candidates.find(row => compareId(row.product_id, after) > 0);
            return seedIds.has(representative?.product_id);
          });
          return { sources, plan };
        });
        if (!batch.sources.length) { complete = true; break; }
        const { sources, plan } = batch;
        cursor = sources.at(-1).product_id;
        scanned += sources.length;
        const summary = summarize(plan);
        for (const field of Object.keys(counts)) counts[field] += summary[field];
        await onBatch({ scanned, after: cursor, through: highWaterMark, ...summary });
        if (skus.length || sources.length < take || cursor === highWaterMark) { complete = true; break; }
      }
      return { apply, scanned, after: cursor, through: highWaterMark, complete, ...counts };
    } finally {
      client.release();
    }
  }

  return { run };
}

module.exports = { canonicalCatalogGtin, createCatalogRemoteIdConversion, lockUnassignedCatalogProducts, assignProductRemoteIds };
