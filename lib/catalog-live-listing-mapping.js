const { randomUUID } = require("node:crypto");
const { LEGACY_TENANT_ID, LEGACY_COMPANY_ID } = require("./order-identity");
const { optionalNumber } = require("./product-channel-sync");

const scope = [LEGACY_TENANT_ID, LEGACY_COMPANY_ID];
const actor = "system:catalog-live-listing-mapping";
const mappingSource = "existing-live-audit";
const batchSize = 300;

const skuKey = value => String(value || "").trim().toLowerCase();
const shopifyId = value => String(value || "").split("/").pop();
const date = value => typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : "";
const packBaseSku = key => key.match(/^(.+)[-_][1-9]\d*(?:pc|pk|ct)$/)?.[1] || "";

function groupBy(rows, keyFor) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyFor(row);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

function listingIds(row) {
  const { channel, productId, variantId, listingId, sellerSkuId } = row;
  if (channel === "shopify" && /^gid:\/\/shopify\/Product\/\d+$/.test(productId) && /^gid:\/\/shopify\/ProductVariant\/\d+$/.test(variantId)) {
    return { productId, variantId };
  }
  if (channel === "ebay" && /^\d+$/.test(listingId)) return { listingId };
  if (channel === "temu" && /^\d+$/.test(productId) && /^\d+$/.test(sellerSkuId)) return { productId, sellerSkuId };
  return null;
}

function remoteKey(channel, ids, merchantSkuKey, multiVariation) {
  if (channel === "shopify") return shopifyId(ids.variantId);
  if (channel === "temu") return ids.sellerSkuId || "";
  return ids.listingId && (multiVariation ? `${ids.listingId}:${merchantSkuKey}` : ids.listingId);
}

function exactRemote(channel, expected, saved) {
  if (channel === "shopify") {
    return shopifyId(expected.variantId) === shopifyId(saved.variantId)
      && (!saved.productId || shopifyId(expected.productId) === shopifyId(saved.productId));
  }
  return Object.entries(expected).every(([key, value]) => key === "offerId" || saved[key] === value);
}

function listingObservation(row) {
  const amount = optionalNumber(row.price);
  const updatedAt = date(row.updatedAt);
  return {
    status: "active",
    checkedAt: date(row.observedAt),
    ...(row.channel === "temu" ? { listingStatusAt: updatedAt } : { updatedAt }),
    currentPrice: amount === null ? null : { amount, currency: String(row.currency || "") },
    currentQuantity: optionalNumber(row.quantity),
    ...(row.channel === "ebay" ? { multiVariation: row.multiVariation === true } : {}),
  };
}

function unitsPerPack(row) {
  if (Number.isSafeInteger(row.units) && row.units > 0) return row.units;
  const options = (row.optionLabels || []).filter(option => /^(quantity|items|pack size|pack quantity|purchase unit|selling unit)$/i.test(option.name));
  const labels = [...new Set(options.map(option => String(option.value || "").trim().toLowerCase()))];
  if (labels.length !== 1) return null;
  if (/^(each|single)$/.test(labels[0])) return 1;
  const match = labels[0].match(/^(?:(?:pack|box|case) of )?([1-9]\d*)(?:[ -](?:pack|pieces|pc|ct))?$/);
  return match && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : null;
}

async function readCandidates(client, channel, batch) {
  const { rows } = await client.query(`
    with input as materialized (
      select * from jsonb_to_recordset($2::jsonb) as i(key text, base text, parents text[], variants text[], remote_variants text[])
    ), candidates as materialized (
      select i.key, p.product_id, 'exact-sku' as basis from input i join products p on lower(p.sku)=i.key
      union all
      select i.key, a.product_id, 'exact-alias' from input i join product_aliases a on a.active=true and lower(a.alias_sku)=i.key
      union all
      select i.key, s.product_id, 'channel-sku'
      from input i join product_shadow_skus s on s.active and lower(s.marketplace)=$3
        and i.key in (lower(s.merchant_sku),lower(s.marketplace_sku),lower(s.channel_sku),lower(s.shadow_sku))
      union all
      select i.key,s.product_id,'shopify-paired-variant' from input i
        join shopify_product_statuses s on lower(s.sku)=i.key and s.shopify_variant_id=any(i.variants)
          and (nullif(s.shopify_id,'') is null or s.shopify_id=any(i.parents))
        where $3='shopify' and s.product_id is not null
      union all
      select i.key,d.product_id,'shopify-variant-id' from input i
        join product_identifiers d on d.identifier_type='shopify_variant_gid' and lower(d.identifier_value)=any(i.remote_variants)
        where $3='shopify'
      union all
      select i.key,s.product_id,'shopify-confirmed-parent' from input i
        join shopify_product_statuses s on lower(s.sku)=i.base and s.shopify_id=any(i.parents)
        join products p on p.product_id=s.product_id and lower(p.sku)=i.base
        where $3='shopify' and i.base<>''
    ) select c.key,c.basis,p.product_id,p.sku,m.master_id,g.master_sku,
      (p.active is not false and p.to_be_discontinued is not true) as eligible,
      (m.membership_status='confirmed' and g.status='active') as confirmed,
      case when $3='ebay' then p.raw->'ebayListing' end as ebay_listing
    from candidates c join products p using(product_id)
    left join catalog_master_members m on m.tenant_id=$1 and m.product_id=p.product_id
    left join catalog_master_products g on g.tenant_id=m.tenant_id and g.master_id=m.master_id
  `, [scope[0], JSON.stringify(batch.map(row => ({
    key: row.key,
    base: row.channel === "shopify" ? packBaseSku(row.key) : "",
    parents: row.channel === "shopify" ? [row.productId, shopifyId(row.productId)] : [],
    variants: row.channel === "shopify" ? [row.variantId, shopifyId(row.variantId)] : [],
    remote_variants: row.channel === "shopify" ? [row.variantId.toLowerCase(), shopifyId(row.variantId)] : [],
  }))), channel]);
  return groupBy(rows, row => row.key);
}

function matchProduct(rows) {
  if (!rows.length) return { reason: "no_catalog_match" };
  const confirmed = rows.filter(row => row.confirmed);
  if (new Set(confirmed.map(row => row.master_id)).size > 1
      || (confirmed.length && rows.some(row => !row.confirmed))) return { reason: "conflicting_catalog_matches" };
  if (!confirmed.length) return { reason: rows.some(row => row.eligible) ? "no_confirmed_dp_id" : "catalog_inactive" };
  const eligible = confirmed.filter(row => row.eligible).sort((a, b) =>
    Number(b.basis === "exact-sku") - Number(a.basis === "exact-sku") || a.product_id.localeCompare(b.product_id));
  return eligible[0] ? { matched: eligible[0] } : { reason: "catalog_inactive" };
}

function result(row, reason, matched, saved) {
  const remoteIds = listingIds(row);
  const variants = Array.isArray(matched?.ebay_listing?.variants) ? matched.ebay_listing.variants : [];
  const offerId = [matched?.ebay_listing, ...variants].find(listing =>
    row.channel === "ebay" && listing?.offerId && String(listing.listingId) === row.listingId
    && String(listing.merchantSku || listing.sku || "") === row.merchantSku)?.offerId;
  return {
    channel: row.channel, accountId: row.accountId, merchantSku: row.merchantSku, merchantSkuKey: row.key,
    remoteIds: offerId ? { ...remoteIds, offerId: String(offerId) } : remoteIds,
    reason, basis: matched?.basis || (saved ? "saved-exact-identity" : null),
    sourceProductId: matched?.product_id || saved?.source_product_id,
    sourceSku: matched?.sku, masterId: matched?.master_id || saved?.master_id,
    masterSku: matched?.master_sku || saved?.master_sku,
    shadowId: saved?.listing_shadow_id, unitsPerPack: unitsPerPack(row), observation: listingObservation(row),
  };
}

async function previewLiveListings(pool, listings) {
  const preview = [];
  for (const [accountId, accountRows] of groupBy(listings, row => row.accountId)) {
    const channel = accountRows[0].channel;
    const { rows: [account] } = await pool.query(`
      select channel_key,status from catalog_channel_accounts where tenant_id=$1 and company_id=$2 and account_id=$3
    `, [...scope, accountId]);
    if (account?.channel_key !== channel || account?.status !== "active" || accountRows.some(row => row.channel !== channel)) {
      throw new Error("The requested listing snapshot does not belong to an active channel account.");
    }
    const { rows: saved } = await pool.query(`
      select s.*,g.master_sku,g.status as master_status
      from catalog_listing_shadows s join catalog_master_products g using(tenant_id,master_id)
      where s.tenant_id=$1 and s.company_id=$2 and s.account_id=$3
    `, [...scope, accountId]);
    const priorKeys = groupBy(saved, row => row.merchant_sku_key);
    const priorRemote = groupBy(saved, row => remoteKey(channel, row.remote_ids, "", false));
    const byMerchant = groupBy(accountRows, row => skuKey(row.merchantSku));
    const prepared = accountRows.map(row => ({ ...row, key: skuKey(row.merchantSku) }));
    const byRemote = groupBy(prepared.filter(listingIds), row => remoteKey(channel, listingIds(row), row.key, row.multiVariation));
    const pending = [], resolved = new Map();
    for (const row of prepared) {
      const ids = listingIds(row);
      if (!row.key) { preview.push(result(row, "missing_merchant_sku")); continue; }
      if (row.merchantSku !== row.merchantSku.trim() || row.merchantSku.length > 160 || !ids || !date(row.observedAt)) {
        preview.push(result(row, "invalid_remote_identity")); continue;
      }
      if (byMerchant.get(row.key)?.length > 1 || byRemote.get(remoteKey(channel, ids, row.key, row.multiVariation))?.length > 1) {
        preview.push(result(row, "duplicate_live_identity")); continue;
      }
      const oldByMerchant = priorKeys.get(row.key) || [];
      const oldByRemote = priorRemote.get(remoteKey(channel, ids, "", false)) || [];
      const conflicts = [...new Set([...oldByMerchant, ...oldByRemote.filter(old => !row.multiVariation || old.merchant_sku_key === row.key)])];
      if (conflicts.length) {
        const exact = conflicts.find(old => old.merchant_sku === row.merchantSku && exactRemote(channel, ids, old.remote_ids));
        const verified = conflicts.length === 1 && exact?.status === "live" && exact.master_status === "active";
        preview.push(result(row, verified ? "already_live" : "existing_mapping_review", null, verified ? exact : null));
        continue;
      }
      pending.push(row);
    }
    for (let offset = 0; offset < pending.length; offset += batchSize) {
      const batch = pending.slice(offset, offset + batchSize);
      const candidates = await readCandidates(pool, channel, batch);
      for (const row of batch) resolved.set(row.key, matchProduct(candidates.get(row.key) || []));
    }
    for (const row of pending) {
      let { matched, reason } = resolved.get(row.key);
      if (reason === "no_catalog_match") {
        const base = packBaseSku(row.key);
        const sibling = base && byMerchant.get(base)?.length === 1 ? byMerchant.get(base)[0] : null;
        const siblingMatch = sibling && resolved.get(base)?.matched;
        const parent = row.productId || row.listingId;
        if (siblingMatch && parent === (sibling.productId || sibling.listingId)) {
          matched = { ...siblingMatch, basis: "exact-sku-sibling-of-same-listing" };
        }
      }
      preview.push(result(row, matched ? "ready" : reason, matched));
    }
  }
  return preview;
}

async function writeBatch(pool, accountId, batch) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("set local lock_timeout='5s'; set local statement_timeout='30s'");
    const account = await client.query(`
      select 1 from catalog_channel_accounts
      where tenant_id=$1 and company_id=$2 and account_id=$3 and status='active' and channel_key=$4 for update
    `, [...scope, accountId, batch[0].channel]);
    if (!account.rowCount) throw new Error("The account is no longer active. Re-run listing verification.");
    const entries = batch.map(row => ({
      shadow_id: row.shadowId || randomUUID(), master_id: row.masterId, source_product_id: row.sourceProductId,
      merchant_sku: row.merchantSku, merchant_sku_key: row.merchantSkuKey, ids: row.remoteIds, basis: row.basis,
      is_new: row.reason === "ready", observation: row.observation, units: row.unitsPerPack,
      remote_key: row.observation.multiVariation ? null : remoteKey(row.channel, row.remoteIds, "", false),
    }));
    const { rows: [counts] } = await client.query(`
      with i as materialized (
        select * from jsonb_to_recordset($5::jsonb) as r(shadow_id text,master_id text,source_product_id text,
          merchant_sku text,merchant_sku_key text,ids jsonb,basis text,is_new boolean,observation jsonb,units integer,remote_key text)
      ), existing as materialized (
        select s.merchant_sku_key, case $4
          when 'shopify' then regexp_replace(s.remote_ids->>'variantId','^.*/','')
          when 'temu' then s.remote_ids->>'sellerSkuId'
          when 'ebay' then s.remote_ids->>'listingId'
        end as remote_key
        from catalog_listing_shadows s where s.tenant_id=$1 and s.company_id=$2 and s.account_id=$3
      ), valid as materialized (
        select i.* from i
        join catalog_master_members m on m.tenant_id=$1 and m.master_id=i.master_id and m.product_id=i.source_product_id
        join catalog_master_products g on g.tenant_id=m.tenant_id and g.master_id=m.master_id
        join products p on p.product_id=m.product_id
        where i.is_new and m.membership_status='confirmed' and g.status='active'
          and p.active is not false and p.to_be_discontinued is not true
        order by m.master_id,m.product_id for share of m,g,p
      ), added as (
        insert into catalog_listing_shadows
          (tenant_id,company_id,listing_shadow_id,account_id,master_id,source_product_id,merchant_sku,merchant_sku_key,
          remote_ids,status,mapping_source,settings,created_by,updated_by)
        select $1,$2,v.shadow_id,$3,v.master_id,v.source_product_id,v.merchant_sku,v.merchant_sku_key,
          v.ids,'live',$7,jsonb_strip_nulls(jsonb_build_object('unitsPerPack',v.units))
            || jsonb_build_object('observation',v.observation),$6,$6
        from valid v
        where not exists (select 1 from existing e where e.merchant_sku_key=v.merchant_sku_key)
          and not exists (select 1 from existing e where e.remote_key=v.remote_key)
        on conflict do nothing returning listing_shadow_id, master_id, merchant_sku
      ), refreshed as (
        update catalog_listing_shadows s
        set settings=s.settings
          || case when coalesce(s.settings->>'unitsPerPack','')='' and i.units is not null
            then jsonb_build_object('unitsPerPack',i.units) else '{}'::jsonb end
          || case when coalesce(s.settings->'observation'->>'checkedAt','') < i.observation->>'checkedAt'
            then jsonb_build_object('observation',i.observation) else '{}'::jsonb end
        from i
        where not i.is_new and s.tenant_id=$1 and s.company_id=$2 and s.account_id=$3
          and s.listing_shadow_id=i.shadow_id and s.master_id=i.master_id and s.status='live' and s.merchant_sku=i.merchant_sku
          and ((s.remote_ids @> i.ids) or ($4='shopify'
            and regexp_replace(s.remote_ids->>'variantId','^.*/','')=regexp_replace(i.ids->>'variantId','^.*/','')
            and (nullif(s.remote_ids->>'productId','') is null
              or regexp_replace(s.remote_ids->>'productId','^.*/','')=regexp_replace(i.ids->>'productId','^.*/',''))))
          and (coalesce(s.settings->'observation'->>'checkedAt','') < i.observation->>'checkedAt'
            or (coalesce(s.settings->>'unitsPerPack','')='' and i.units is not null))
        returning s.listing_shadow_id
      ), audit as (
        insert into catalog_master_events(tenant_id,company_id,master_id,actor_id,action,detail)
        select $1,$2,a.master_id,$6,'merchant_sku_mapped',
          jsonb_build_object('accountId',$3::text,'shadowId',a.listing_shadow_id,'merchantSku',a.merchant_sku,
            'mappingSource',$7::text,'matchBasis',i.basis)
        from added a join i on i.shadow_id=a.listing_shadow_id returning 1
      )
      select (select count(*)::int from added) as added,(select count(*)::int from refreshed) as refreshed
    `, [...scope, accountId, batch[0].channel, JSON.stringify(entries), actor, mappingSource]);
    await client.query("commit");
    return counts;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function applyLiveListings(pool, preview, onBatch = () => {}) {
  const results = [];
  for (const [accountId, rows] of groupBy(preview.filter(row => ["ready", "already_live"].includes(row.reason)), row => row.accountId)) {
    const total = { channel: rows[0].channel, accountId, added: 0, refreshed: 0, ready: 0, existing: 0 };
    for (let offset = 0; offset < rows.length; offset += batchSize) {
      const batch = rows.slice(offset, offset + batchSize);
      const { added, refreshed } = await writeBatch(pool, accountId, batch);
      total.added += added;
      total.refreshed += refreshed;
      total.ready += batch.filter(row => row.reason === "ready").length;
      total.existing += batch.filter(row => row.reason === "already_live").length;
      onBatch({ ...total });
    }
    results.push(total);
  }
  return results;
}

module.exports = { previewLiveListings, applyLiveListings };
