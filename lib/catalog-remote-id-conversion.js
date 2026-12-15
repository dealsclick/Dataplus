const { randomUUID } = require("node:crypto");
const { compactBarcode, hasValidGs1CheckDigit } = require("./barcode-identifiers");
const { normalizeMpn: normalizeCatalogMpn } = require("./catalog-master-products");
const { maker, fallbackGroups, reviewReason, vendorConflict } = require("./catalog-remote-id-screen");
const { matchingAliases } = require("./catalog-brand-aliases");
const { LEGACY_TENANT_ID, LEGACY_COMPANY_ID } = require("./order-identity");

const CONVERSION_ACTOR = "system:catalog-remote-id-conversion";
const ARCHIVED_CONVERSION_ACTOR = "system:catalog-archived-remote-id-conversion";
const DATADUMP_ACTOR = "system:datadump-catalog-remote-id";
const PRODUCT_WRITE_ACTOR = "system:catalog-product-remote-id";
const EXACT_UPC = "exact-upc";
const MAX_GROUP_ROWS = 120;
const CATALOG_SCOPE = { tenantId: LEGACY_TENANT_ID, companyId: LEGACY_COMPANY_ID };
const ELIGIBLE = "p.active is not false and p.to_be_discontinued is not true";
const SOURCE_FILTERS = { active: ELIGIBLE, archived: "not (" + ELIGIBLE + ")", all: "true" };
const PRODUCT_FIELDS = "p.product_id, p.sku, p.supplier, p.supplier_code, p.vendor_sku, p.uom, p.uom_qty, p.barcode, p.mfr_part_number, p.brand, p.manufacturer, p.updated_at::text as updated_at, ("
  + ELIGIBLE + ") as eligible";

// Leading zeroes are common in normalized supplier barcodes.

function canonicalCatalogGtin(value) {
  const barcode = compactBarcode(value);
  if (!/^\d{8,14}$/.test(barcode) || /^(\d)\1+$/.test(barcode)) return "";
  const gtin = barcode.padStart(14, "0");
  return hasValidGs1CheckDigit(gtin) ? gtin : "";
}

function identifiersFor(row, normalizeMpn = normalizeCatalogMpn, aliases) {
  const upc = canonicalCatalogGtin(row.barcode);
  // A malformed barcode is evidence that needs correction. Only a genuinely
  // absent barcode may match by MPN, and placeholders are never identities.
  const missing = !String(row.barcode ?? "").trim();
  const part = normalizeMpn(row.mfr_part_number).toLowerCase();
  const mpn = (upc || missing) && !/^(?:0+|na|none|null|unknown|notapplicable|tbd)$/.test(part) ? part : "";
  return { upc, mpn, brand: maker(row.brand, aliases), manufacturer: maker(row.manufacturer, aliases) };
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

async function readPeers(client, keys, byUpc, sourceMode) {
  const peers = new Map();
  if (!keys.size) return peers;
  // Separate predicates use the existing barcode and compact MPN indexes.
  // Limit before sorting so even an extremely common MPN is bounded.
  const predicate = byUpc
    ? "lower(regexp_replace(coalesce(p.barcode, ''), '[^0-9A-Za-z]', '', 'g'))=any(q.forms)"
    : "regexp_replace(lower(coalesce(p.mfr_part_number, '')), '[^a-z0-9]', '', 'g')=q.key";
  const { rows } = await client.query(
    "select hit.*,q.key from jsonb_to_recordset($1::jsonb) as q(key text,forms text[]) "
    + "cross join lateral (select " + PRODUCT_FIELDS + " from products p where " + SOURCE_FILTERS[sourceMode]
    + " and " + predicate + " limit " + (MAX_GROUP_ROWS + 1) + ") hit",
    [JSON.stringify([...keys].map(key => ({ key, forms: byUpc ? upcForms(key) : undefined })))],
  );
  for (const row of rows) {
    if (!peers.has(row.key)) peers.set(row.key, []);
    peers.get(row.key).push(row);
  }
  return peers;
}

async function readMembers(client, productIds, lock = false) {
  const { rows } = await client.query(
    "select m.product_id,m.master_id,m.membership_status,m.is_primary,m.match_basis,m.approved_by,m.evidence->>'reviewReason' as review_reason,"
    + "g.master_sku,g.master_number,g.status as master_status "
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

function matchBasis(group, row) {
  if (canonicalCatalogGtin(row.barcode) && group.rows.some(other =>
    other.product_id !== row.product_id && canonicalCatalogGtin(other.barcode) === group.upc
  )) return EXACT_UPC;
  const basis = group.basis?.get(row.product_id) || group.basis?.values().next().value;
  if (!basis) throw Error("No verified UPC, MPN and brand, or MPN and manufacturer match.");
  return basis;
}

function supplierSource(row) {
  return {
    supplier: row.supplier_code?.trim() || row.supplier?.trim(), part: row.mfr_part_number,
    vendorSku: row.vendor_sku, uom: row.uom, quantity: row.uom_qty,
  };
}

function planGroup(tenantMembers, rejected, group, isTarget, reviewAssigned) {
  const existing = group.rows.map(row => tenantMembers.get(row.product_id)).filter(Boolean);
  const unassigned = group.rows.filter(row => !tenantMembers.has(row.product_id) && isTarget(row));
  if (!reviewAssigned && !unassigned.length) return { ...group, action: "assigned" };
  if (group.reason) return { ...group, action: "review" };
  if (existing.some(member => !hasActiveMembership(member))) return { ...group, action: "review", reason: "membership-status" };
  if (group.oversized) return { ...group, action: "review", reason: "identifier-group-too-large" };
  const ids = new Set(group.rows.map(row => row.product_id));
  if (rejected.some(row => ids.has(row.product_a_id) && ids.has(row.product_b_id))) {
    return { ...group, action: "review", reason: "rejected-match" };
  }
  const masterIds = new Set(existing.map(member => member.master_id));
  if (masterIds.size > 1) return { ...group, action: "review", reason: "multiple-existing-masters" };
  if (!unassigned.length) return { ...group, action: "assigned" };
  // Do not use an MPN fallback to link different variants of one supplier.
  // An unambiguous direct UPC remains sufficient for an incoming SKU.
  for (const row of unassigned) {
    if (group.upc && canonicalCatalogGtin(row.barcode) === group.upc &&
        group.rows.some(other => other !== row && canonicalCatalogGtin(other.barcode) === group.upc)) continue;
    const supplier = supplierSource(row).supplier?.toLowerCase();
    if (!supplier) continue;
    const peers = group.rows.map(supplierSource).filter(r => r.supplier?.toLowerCase() === supplier);
    const reason = peers.length > 1 && vendorConflict(peers);
    if (reason) return { ...group, action: "review", reason };
  }
  return {
    ...group, action: existing.length ? "extend" : "create", unassigned,
    masterId: existing[0]?.master_id, masterSku: existing[0]?.master_sku,
  };
}

async function identifierGroups(client, seeds, normalizeMpn, sourceMode, upcOnly, aliases) {
  const describe = row => ({ row, id: row.product_id, ...identifiersFor(row, normalizeMpn, aliases) });
  const anchors = seeds.map(describe);
  const mpns = new Set(upcOnly ? [] : anchors.filter(a => a.brand || a.manufacturer).map(a => a.mpn).filter(Boolean));
  const byMpn = await readPeers(client, mpns, false, sourceMode);
  const matches = [], missing = new Map();
  for (const [mpn, rows] of byMpn) {
    for (const part of fallbackGroups(mpn, rows.map(describe), MAX_GROUP_ROWS)) {
      matches.push(part);
      for (const peer of part.rows) missing.set(peer.id, part);
    }
  }
  const groups = new Map(), upcs = new Set();
  for (const { row, id, upc: own, mpn, brand, manufacturer } of anchors) {
    const match = missing.get(id);
    const upc = own || match?.upc || "";
    const capped = !own && (brand || manufacturer) && byMpn.get(mpn)?.length > MAX_GROUP_ROWS;
    const key = upc ? "upc:" + upc : capped ? "mpn:" + mpn : match?.key || "sku:" + id;
    if (upc) upcs.add(upc);
    const reason = capped ? "identifier-group-too-large" : match?.reason;
    if (!groups.has(key)) groups.set(key, { key, upc, mpn, rows: [], reason, basis: new Map() });
    groups.get(key).rows.push(row);
  }
  for (const match of matches) {
    const group = groups.get(match.key);
    if (!group || group.reason) continue;
    for (const peer of match.rows) {
      group.rows.push(peer.row);
      group.basis.set(peer.id, match.basis.get(peer.id));
    }
  }
  const byUpc = await readPeers(client, upcs, true, sourceMode);
  for (const group of groups.values()) {
    const unique = new Map(group.rows.map(row => [row.product_id, row]));
    for (const row of byUpc.get(group.upc) || []) unique.set(row.product_id, row);
    group.rows = [...unique.values()].sort((a, b) => compareId(a.product_id, b.product_id));
    group.oversized = group.rows.length > MAX_GROUP_ROWS;
    if (group.rows.some(row => normalizeMpn(row.mfr_part_number).toLowerCase() !== group.mpn)) group.mpn = "";
  }
  return [...groups.values()];
}

// Only an explicit reconciliation can redirect an existing DP ID. Inspect
// whole memberships so a matching SKU cannot bring unrelated rows with it.
async function reconcilePlan(client, plan, existing) {
  const conflicts = plan.filter(group => group.reason === "multiple-existing-masters");
  if (!conflicts.length) return plan;
  const masters = new Set(conflicts.flatMap(group => group.rows.map(row => existing.get(row.product_id)?.master_id).filter(Boolean)));
  const { rows } = await client.query(`
    select m.master_id, count(*)::int as total,
      exists(select 1 from catalog_listing_shadows s where s.tenant_id=$1 and s.master_id=m.master_id) as mapped
    from catalog_master_members m where m.tenant_id=$1 and m.master_id=any($2::text[]) group by m.master_id
  `, [CATALOG_SCOPE.tenantId, [...masters]]);
  const facts = new Map(rows.map(row => [row.master_id, row]));
  const automatic = new Set([CONVERSION_ACTOR, ARCHIVED_CONVERSION_ACTOR, DATADUMP_ACTOR, PRODUCT_WRITE_ACTOR]);
  return plan.map(group => {
    if (group.reason !== "multiple-existing-masters") return group;
    const members = group.rows.map(row => existing.get(row.product_id));
    if (members.some(m => !m || !automatic.has(m.approved_by) || m.review_reason)) {
      return { ...group, reason: "prior-review-or-unassigned" };
    }
    const distinct = new Map(members.map(member => [member.master_id, member]));
    const candidates = [...distinct.values()];
    for (const candidate of candidates) {
      const included = members.filter(member => member.master_id === candidate.master_id);
      if (included.length !== facts.get(candidate.master_id)?.total || included.filter(m => m.is_primary).length !== 1) {
        return { ...group, reason: "incomplete-master" };
      }
    }
    // Keep the mapped ID, otherwise keep the oldest DP number. Never edit
    // channel mappings or combine two IDs with marketplace dependencies.
    const mapped = candidates.filter(m => facts.get(m.master_id).mapped);
    if (mapped.length > 1) return { ...group, reason: "multiple-mapped-masters" };
    candidates.sort((a, b) => compareId(BigInt(a.master_number), BigInt(b.master_number)));
    const winner = mapped[0] || candidates[0];
    const donors = candidates.filter(m => m.master_id !== winner.master_id);
    const moves = group.rows.filter(row => existing.get(row.product_id).master_id !== winner.master_id).map(row => ({
      productId: row.product_id, sku: row.sku, from: existing.get(row.product_id).master_id,
      previousBasis: existing.get(row.product_id).match_basis, wasPrimary: existing.get(row.product_id).is_primary,
      basis: matchBasis(group, row),
    }));
    return { ...group, action: "merge", reason: undefined, masterId: winner.master_id, masterSku: winner.master_sku,
      redirects: donors.map(m => ({ masterId: m.master_id, masterSku: m.master_sku })), moves };
  });
}

async function buildPlan(client, seeds, normalizeMpn, {
  lock = false, sourceMode = "active", onlySeeds = false, reconcileExisting = false, reviewed = false, upcOnly = false,
} = {}) {
  if (!seeds.length) return [];
  const aliases = await matchingAliases(client);
  const groups = await identifierGroups(client, seeds, normalizeMpn, sourceMode === "active" ? "active" : "all", upcOnly, aliases);
  const productIds = [...new Set(groups.flatMap(group => group.rows.map(row => row.product_id)))];
  if (!productIds.length) return [];
  const existing = await readMembers(client, productIds, lock);
  const rejected = await readRejectedPairs(client, productIds);
  const seedIds = new Set(seeds.map(row => row.product_id));
  const isTarget = row => (!onlySeeds || seedIds.has(row.product_id)) && (sourceMode !== "archived" || !row.eligible);
  const plan = [];
  for (const group of groups) {
    if (!reconcileExisting && group.upc && !group.oversized) {
      const direct = group.rows.filter(row => canonicalCatalogGtin(row.barcode) === group.upc);
      const owner = direct.map(row => existing.get(row.product_id)).find(Boolean);
      const missing = group.rows.filter(row => !String(row.barcode ?? "").trim());
      // A weaker MPN link to a separate DP must never veto a direct UPC match.
      if (owner && missing.some(row => existing.has(row.product_id) && existing.get(row.product_id).master_id !== owner.master_id)) {
        if (missing.some(row => !existing.has(row.product_id) && isTarget(row))) {
          plan.push({ ...group, key: "review:" + group.key, rows: missing, action: "review", reason: "multiple-existing-masters" });
        }
        group.rows = direct;
      }
    }
    plan.push(planGroup(existing, rejected, group, isTarget, reconcileExisting || sourceMode === "active"));
  }
  if (reconcileExisting) {
    const result = await reconcilePlan(client, plan.map(group => group.unassigned?.length
      ? { ...group, action: "review", reason: "unassigned-product" } : group), existing);
    if (reviewed) {
      for (const group of result) {
        group.members = group.rows.map(row => {
          const member = existing.get(row.product_id);
          const {upc, mpn, brand, manufacturer} = identifiersFor(row, normalizeMpn, aliases);
          return [row.product_id, row.sku, member?.master_sku || "", !!member?.is_primary, upc, mpn, brand, manufacturer];
        });
      }
    }
    return result;
  }
  // A peer's MPN or maker may have changed since it joined a master. An
  // indirect match cannot pull a new SKU into an unrelated existing group.
  const fallbackExtensions = plan.filter(group => group.action === "extend" &&
    (!group.upc || !group.rows.some(row => existing.has(row.product_id) && canonicalCatalogGtin(row.barcode) === group.upc)));
  if (fallbackExtensions.length) {
    const { rows } = await client.query(`
      select master_id,product_id from catalog_master_members
      where tenant_id=$1 and master_id=any($2::text[]) and membership_status='confirmed'
    `, [CATALOG_SCOPE.tenantId, fallbackExtensions.map(group => group.masterId)]);
    for (const group of fallbackExtensions) {
      const included = new Set(group.rows.map(row => row.product_id));
      if (rows.some(row => row.master_id === group.masterId && !included.has(row.product_id)) ||
        fallbackExtensions.some(other => other.masterId === group.masterId && other.key !== group.key)) {
        group.action = "review";
        group.reason = "ambiguous-mpn";
      }
    }
  }
  if (sourceMode === "active") return plan;
  const standalone = plan.filter(group => group.action === "review").flatMap(group => group.rows
    .filter(row => seedIds.has(row.product_id) && isTarget(row) && !existing.has(row.product_id))
    .map(row => ({
      key: "sku:" + row.product_id, action: "create", ...identifiersFor(row, normalizeMpn, aliases), rows: [row], unassigned: [row],
      reviewReason: group.reason,
    })));
  return [...plan, ...standalone];
}

function planToken(plan) {
  return JSON.stringify(plan.map(({ key, action, reason, reviewReason, masterId, redirects, moves, rows, unassigned }) => ({
    key, action, reason, reviewReason, masterId, redirects, moves,
    unassigned: unassigned?.map(row => row.product_id).sort(),
    products: rows.map(row => [row.product_id, row.sku, row.updated_at, row.eligible, row.barcode, row.mfr_part_number, row.brand, row.manufacturer]).sort(([a], [b]) => compareId(a, b)),
  })));
}

async function lockSources(client, productIds) {
  const prefix = "catalog-master:" + CATALOG_SCOPE.tenantId + ":";
  // Acquire the same ordered product locks as the manual Ensure flow, then
  // hold the source rows while rechecking catalog status and identifiers.
  await client.query("select pg_advisory_xact_lock(hashtext($1 || id)) from unnest($2::text[]) id order by id", [prefix, productIds]);
  await client.query("select product_id from products where product_id=any($1::text[]) order by product_id for share", [productIds]);
}

async function lockIdentifiers(client, seeds, normalizeMpn) {
  const keys = [];
  for (const row of seeds) {
    const { upc, mpn } = identifiersFor(row, normalizeMpn);
    if (upc) keys.push(`catalog-remote-id:${CATALOG_SCOPE.tenantId}:upc:${upc}`);
    if (mpn) keys.push(`catalog-remote-id:${CATALOG_SCOPE.tenantId}:mpn:${mpn}`);
  }
  if (!keys.length) return;
  // Concurrent feeds may share only the UPC, or only a fallback MPN.
  await client.query(`
    select pg_advisory_xact_lock(key) from (
      select distinct hashtextextended(identifier,0) as key from unnest($1::text[]) as identifier
    ) as keys order by key
  `, [keys]);
}

function summarize(plan) {
  const result = { newMasters: 0, newMembers: 0, existingGroups: 0, reviewGroups: 0, standaloneReviewMembers: 0,
    redirectedMasters: 0, movedMembers: 0, review: [], merges: [] };
  for (const group of plan) {
    if (group.action === "merge") {
      result.redirectedMasters += group.redirects.length;
      result.movedMembers += group.moves.length;
      result.merges.push({ upc: group.upc, mpn: group.mpn, keep: group.masterSku,
        redirect: group.redirects.map(r => r.masterSku), movedSkus: group.moves.map(m => m.sku) });
    } else if (group.action === "review") {
      result.reviewGroups += 1;
      result.review.push({ reason: group.reason, upc: group.upc, mpn: group.mpn,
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
      match_basis: group.rows.length > 1 ? matchBasis(group, row) : "backfill-original",
      evidence: { originalSku: row.sku, upc: canonicalCatalogGtin(row.barcode), mpn: row.mfr_part_number || "",
        brand: row.brand || "", manufacturer: row.manufacturer || "",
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
      upc: group.upc, normalizedMpn: group.mpn,
      members: group.unassigned.map(row => ({ productId: row.product_id, sku: row.sku })) },
  }));
  await client.query(
    "insert into catalog_master_events(tenant_id,company_id,master_id,actor_id,action,detail) "
    + "select $1,$2,master_id,$3,action,detail from jsonb_to_recordset($4::jsonb) as r(master_id text, action text,detail jsonb)",
    [CATALOG_SCOPE.tenantId, CATALOG_SCOPE.companyId, actorId, JSON.stringify(groupedEvents)],
  );
  return changes.flatMap(group => group.unassigned.map(row => [row.product_id, mastersByKey.get(group.key)?.master_sku || group.masterSku]));
}

async function applyRedirects(client, plan, actorId, runId = "") {
  const merges = plan.filter(group => group.action === "merge");
  if (!merges.length) return;
  const moves = [], redirects = [], audit = [];
  for (const group of merges) {
    for (const row of group.moves) moves.push({ id: row.productId, src: row.from, dst: group.masterId, basis: row.basis });
    for (const row of group.redirects) redirects.push({ src: row.masterId, dst: group.masterId });
    audit.push({
      ids: [group.masterId, ...group.redirects.map(r => r.masterId)],
      detail: { ...(runId ? { runId } : {}), masterSku: group.masterSku, upc: group.upc,
        normalizedMpn: group.mpn, redirects: group.redirects, moves: group.moves },
    });
  }
  const { tenantId, companyId } = CATALOG_SCOPE;
  const moved = await client.query(`
    update catalog_master_members m set master_id=r.dst,is_primary=false,match_basis=r.basis,
      evidence=m.evidence || jsonb_build_object('previousMasterId',m.master_id,'previousBasis',m.match_basis),updated_at=now()
    from jsonb_to_recordset($2::jsonb) as r(id text,src text,dst text,basis text)
    where m.tenant_id=$1 and m.master_id=r.src and m.product_id=r.id and m.membership_status='confirmed'
  `, [tenantId, JSON.stringify(moves)]);
  const redirected = await client.query(`
    update catalog_master_products g set status='merged',merged_into_master_id=r.dst,updated_at=now()
    from jsonb_to_recordset($2::jsonb) as r(src text,dst text)
    where g.tenant_id=$1 and g.master_id=r.src and g.status='active'
      and not exists(select 1 from catalog_master_members m where m.tenant_id=$1 and m.master_id=g.master_id)
      and not exists(select 1 from catalog_listing_shadows s where s.tenant_id=$1 and s.master_id=g.master_id)
  `, [tenantId, JSON.stringify(redirects)]);
  if (moved.rowCount !== moves.length || redirected.rowCount !== redirects.length) {
    throw new Error("Membership or listing changed during reconciliation. Preview again.");
  }
  await client.query(`
    insert into catalog_master_events(tenant_id,company_id,master_id,actor_id,action,detail)
    select $1,$2,id,$3,'remote_ids_reconciled',r.detail
    from jsonb_to_recordset($4::jsonb) as r(ids text[],detail jsonb) cross join lateral unnest(r.ids) as id
  `, [tenantId, companyId, actorId, JSON.stringify(audit)]);
}

async function applySeedGroups(client, seeds, normalizeMpn, { sourceMode = "active", onlySeeds = false, reconcileExisting = false, ...options } = {}) {
  await lockIdentifiers(client, seeds, normalizeMpn);
  const planOptions = { sourceMode, onlySeeds, reconcileExisting };
  const plan = await buildPlan(client, seeds, normalizeMpn, planOptions);
  const actionable = plan.filter(group => ["create", "extend", "merge"].includes(group.action));
  const affected = [...new Set(plan.flatMap(group => group.rows.map(row => row.product_id)))].sort();
  if (!actionable.length) return { plan, assignments: [] };
  await lockSources(client, affected);
  const refreshed = await rereadSeeds(client, seeds.map(row => row.product_id), sourceMode);
  const checked = await buildPlan(client, refreshed, normalizeMpn, { ...planOptions, lock: true });
  if (planToken(checked) !== planToken(plan)) {
    throw Object.assign(new Error("Catalog membership changed. Resume at the last completed batch."), { code: "40001" });
  }
  if (reconcileExisting) {
    await applyRedirects(client, checked, options.actorId);
    return { plan, assignments: [] };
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
  await lockIdentifiers(client, products.filter(row => unassigned.has(row.product_id)), normalizeCatalogMpn);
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
    unassignedOnly = false, reconcileExisting = false, onBatch = () => {} } = {}) {
    const max = numberOption(limit, 0, Number.MAX_SAFE_INTEGER);
    const size = numberOption(batchSize, 120, 1000);
    if (size === 0) throw new Error("Batch size must be at least 1.");
    if (skus.length && (after || through || max || unassignedOnly)) throw new Error("Use explicit SKU targets or catalog scan options, not both.");
    if (skus.length > 120) throw new Error("Select at most 120 explicit source SKUs per run.");
    if (activeOnly && archivedOnly) throw new Error("Choose one catalog status scope.");
    if (reconcileExisting && (unassignedOnly || activeOnly || archivedOnly)) throw new Error("Reconciliation requires the complete identifier group.");
    const client = await pool.connect();
    const sourceMode = archivedOnly ? "archived" : activeOnly ? "active" : "all";
    const actorId = archivedOnly ? ARCHIVED_CONVERSION_ACTOR : CONVERSION_ACTOR;
    const counts = { newMasters: 0, newMembers: 0, existingGroups: 0, reviewGroups: 0, standaloneReviewMembers: 0,
      redirectedMasters: 0, movedMembers: 0 };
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
            const { plan } = await applySeedGroups(client, seeds, normalizeMpn, { sourceMode, actorId, reconcileExisting });
            return { sources, plan };
          }
          const initial = await buildPlan(client, seeds, normalizeMpn, { sourceMode, reconcileExisting });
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

  // A reviewed file is a list of expected states, never a list of SQL changes.
  // Rebuild each group from the live catalog, then compare every original member.
  async function reconcileReviewed(groups, { apply = false, runId, lane }) {
    if (!["upc", "mpn"].includes(lane) || (apply && !/^[a-f0-9]{64}$/.test(runId || ""))) {
      throw Error("Specify the reviewed pass and its SHA-256.");
    }
    const ids = groups.flatMap(g => g.members.map(m => m[0])).sort();
    if (!ids.length || ids.length > 500 || new Set(ids).size !== ids.length ||
        new Set(groups.map(g => g.key)).size !== groups.length ||
        groups.some(g => !g.keep || g.reason || g.members.length < 2 || g.members.length > MAX_GROUP_ROWS ||
          (lane === "upc") !== g.members.every(m => !!m[4]))) throw Error("Invalid or overlapping reviewed groups.");
    const client = await pool.connect();
    try {
      return await runApplyBatch(client, apply, async () => {
        let rows = await rereadSeeds(client, ids, "all");
        if (apply) {
          await lockIdentifiers(client, rows, normalizeMpn);
          await lockSources(client, ids);
          rows = await rereadSeeds(client, ids, "all");
        }
        const current = await buildPlan(client, rows, normalizeMpn, {
          lock: apply, sourceMode: "all", reconcileExisting: true, reviewed: true, upcOnly: lane === "upc",
        });
        const checked = new Map(current.map(group => [group.key, group]));
        const pending = await client.query(
          "select product_a_id,product_b_id from catalog_master_match_reviews where tenant_id=$1 and status<>'approved' "
          + "and (product_a_id=any($2::text[]) or product_b_id=any($2::text[]))",
          [CATALOG_SCOPE.tenantId, ids],
        );
        const blocked = new Set(pending.rows.flatMap(r => [r.product_a_id,r.product_b_id]));
        const sources = new Map(rows.map(row => [row.product_id, supplierSource(row)]));
        const ready = [], held = [];
        let already = 0;
        for (const expected of groups) {
          const actual = checked.get(expected.key);
          const concern = reviewReason(expected, sources);
          const original = new Map(expected.members.map(m => [m[0],m]));
          const sameRows = actual && actual.members.length === original.size && actual.members.every(m => original.has(m[0]));
          if (sameRows && actual.action === "assigned" && actual.members.every(m => m[2] === expected.keep)) {
            already++;
          } else if (concern) {
            held.push({key: expected.key, reason: concern});
          } else if (sameRows && actual.action === "merge" && actual.masterSku === expected.keep &&
              actual.members.every(m => !blocked.has(m[0]) && JSON.stringify(m) === JSON.stringify(original.get(m[0])))) {
            ready.push(actual);
          } else {
            held.push({ key: expected.key, reason: actual?.reason || "changed-since-preview" });
          }
        }
        if (apply) await applyRedirects(client, ready, CONVERSION_ACTOR, runId);
        const { redirectedMasters, movedMembers } = summarize(ready);
        return { groups: ready.length, redirectedMasters, movedMembers, already, held };
      });
    } finally {
      client.release();
    }
  }

  return { run, reconcileReviewed };
}

module.exports = { canonicalCatalogGtin, identifiersFor, MAX_GROUP_ROWS, createCatalogRemoteIdConversion, lockUnassignedCatalogProducts, assignProductRemoteIds };
