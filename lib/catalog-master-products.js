const crypto = require("node:crypto");

function fail(message, statusCode = 400) {
  throw Object.assign(new Error(message), { statusCode });
}

function cleanText(value, label, max = 200) {
  const text = String(value || "").trim();
  if (!text || text.length > max) fail(`Enter a valid ${label}.`);
  return text;
}

function normalizeGtin(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 14 ? digits : "";
}

function normalizeMpn(value) {
  return String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function channelKey(value) {
  return String(value || "channel").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "channel";
}

function exportSegment(value) {
  const key = channelKey(value);
  if (key === "ebay") return "Ebay";
  if (key === "tiktok_shop") return "TikTokShop";
  return key.split("_").filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("") || "Channel";
}

function firstText(...values) {
  for (const value of values) {
    const text = String(value || "").trim();
    if (text) return text;
  }
  return "";
}

function publicRemoteIds(value = {}) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const result = {};
  for (const key of ["productId", "variantId", "listingId", "offerId", "itemId", "sellerSkuId"]) {
    const text = String(input[key] || "").trim();
    if (text) result[key] = text.slice(0, 300);
  }
  return result;
}

function accountLabel(connection = {}) {
  const settings = connection.settings || {};
  return firstText(
    connection.externalAccount,
    settings.accountName,
    settings.shopName,
    settings.storeName,
    settings.businessName,
    settings.temuMallName,
    settings.temuMallId,
    connection.name,
  );
}

function expandChannelAccounts(connections = [], { temuAccounts = [] } = {}) {
  const rows = [];
  for (const connection of Array.isArray(connections) ? connections : []) {
    if (channelKey(connection?.name) !== "temu" || !Array.isArray(temuAccounts) || !temuAccounts.length) {
      rows.push(connection);
      continue;
    }
    for (const account of temuAccounts) {
      const id = firstText(account?.id, account?.accountId);
      if (!id) continue;
      const label = firstText(account.mallName, account.label, account.mallId, id);
      rows.push({
        ...connection,
        id,
        multipleTemuAccounts: temuAccounts.length > 1,
        externalAccount: label,
        connected: connection.connected !== false && account.configured !== false,
        status: account.configured === false ? "inactive" : connection.status,
        settings: {
          ...(connection.settings || {}),
          accountName: label,
          temuMallId: firstText(account.mallId),
        },
      });
    }
  }
  return rows;
}

function deriveExistingListingIdentity(product = {}, connection = {}, masterSku = "") {
  const key = channelKey(connection.name);
  const generic = (Array.isArray(product.shadowSkus) ? product.shadowSkus : [])
    .find((row) => channelKey(row.marketplace || row.company) === key) || {};
  let merchantSku = "";
  let status = "draft";
  let remoteIds = {};

  if (key === "ebay") {
    const listing = product.ebayListing || {};
    merchantSku = firstText(listing.merchantSku, product.ebayMerchantSku, generic.shadowSku);
    status = firstText(listing.status, listing.ebayStatus, generic.status, "draft").toLowerCase();
    remoteIds = publicRemoteIds({ listingId: listing.listingId || product.ebayId, offerId: listing.offerId });
  } else if (key === "shopify") {
    merchantSku = firstText(product.shopifyLiveVariantSku, product.shopifyVariantSku, generic.shadowSku);
    status = firstText(product.shopifyStatus, generic.status, "draft").toLowerCase();
    remoteIds = publicRemoteIds({ productId: product.shopifyId || product.shopifyProductId, variantId: product.shopifyVariantId });
  } else if (key === "temu") {
    const accountId = String(connection.id || "");
    const accountListings = product.temuListings && typeof product.temuListings === "object" ? product.temuListings : {};
    const legacyListing = product.temuListing || {};
    const legacyAccount = String(legacyListing.accountId || "");
    const unscoped = !connection.multipleTemuAccounts && (!legacyAccount || legacyAccount === accountId);
    const listing = accountListings[accountId] || (legacyAccount === accountId || (unscoped && !legacyAccount) ? legacyListing : {});
    merchantSku = firstText(listing.merchantSku, listing.sku, unscoped ? product.temuSku : "", unscoped ? generic.shadowSku : "");
    status = firstText(listing.status, unscoped ? product.channelStatuses?.Temu?.status : "", unscoped ? generic.status : "", "draft").toLowerCase();
    remoteIds = publicRemoteIds({
      productId: listing.productId || listing.goodsId || (unscoped && (product.temuProductId || product.temuId)),
      listingId: listing.listingId || listing.externalGoodsId || (unscoped && product.temuListingId),
      offerId: listing.offerId || (unscoped && product.temuOfferId),
      sellerSkuId: listing.sellerSkuId || listing.skuId,
    });
  } else if (key === "walmart") {
    const listing = product.walmartListing || {};
    merchantSku = firstText(listing.merchantSku, listing.sku, generic.shadowSku);
    status = firstText(listing.lifecycleStatus, listing.publishedStatus, generic.status, "draft").toLowerCase();
    remoteIds = publicRemoteIds({ itemId: listing.itemId, productId: listing.productId, sellerSkuId: listing.sellerSkuId });
  } else {
    const listing = product[`${key}Listing`] || {};
    merchantSku = firstText(listing.merchantSku, listing.sku, product[`${key}MerchantSku`], generic.shadowSku);
    status = firstText(listing.status, generic.status, "draft").toLowerCase();
    remoteIds = publicRemoteIds(listing);
  }

  const hasRemoteIdentity = Object.keys(remoteIds).length > 0;
  if (!merchantSku && hasRemoteIdentity) merchantSku = firstText(product.sku);
  return {
    merchantSku: merchantSku || masterSku,
    status: ["draft", "mapped", "live", "inactive", "needs_review"].includes(status) ? status : (hasRemoteIdentity ? "mapped" : "draft"),
    remoteIds,
    mappingSource: hasRemoteIdentity ? "existing-detected" : "new-master-default",
    detectedExisting: hasRemoteIdentity,
  };
}

function merchantSkuExportColumns(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = channelKey(row.channel || row.channelKey);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const columns = new Map();
  for (const [key, entries] of groups) {
    const channel = exportSegment(entries[0]?.channel || key);
    const accountCounts = new Map();
    for (const row of entries) {
      const account = row.accountId || row.account || row.accountLabel;
      accountCounts.set(account, (accountCounts.get(account) || 0) + 1);
    }
    entries.forEach((row, index) => {
      const account = exportSegment(row.account || row.accountLabel || `Account${index + 1}`);
      const sameAccount = accountCounts.get(row.accountId || row.account || row.accountLabel) > 1;
      const unit = row.unitsPerPack === 1 ? "Each" : row.unitsPerPack > 1 ? `Pack_${row.unitsPerPack}` : "Variant";
      const prefix = entries.length === 1 ? channel : [channel, account, ...(sameAccount ? [unit] : [])].join("_");
      let field = `${prefix}_merchant_sku`;
      for (let suffix = 2; columns.has(field); suffix++) field = `${prefix}_${suffix}_merchant_sku`;
      columns.set(field, row);
    });
  }
  return columns;
}

function merchantSkuExportFields(rows = []) {
  return Object.fromEntries([...merchantSkuExportColumns(rows)].map(([field, row]) => [field, row.merchantSku || ""]));
}

const CATALOG_MERCHANT_SKU_FIELDS = new Set([
  "Amazon_merchant_sku", "Ebay_merchant_sku", "Shopify_merchant_sku",
  "Temu_merchant_sku", "TikTokShop_merchant_sku", "Walmart_merchant_sku",
]);

function productIdentity(product = {}) {
  return {
    productId: firstText(product.id, product.productId),
    sku: firstText(product.sku),
    supplier: firstText(product.supplier, product.vendor),
    supplierSku: firstText(product.vendorSku, product.sku),
  };
}

function createCatalogMasterService({ getPool }) {
  let ready;
  const pool = () => getPool() || fail("Master catalog identities require PostgreSQL.", 503);

  async function init() {
    if (!ready) ready = pool().query(`
      select pg_advisory_xact_lock(8250935);
      create sequence if not exists catalog_master_sku_number_seq start with 10000;
      create table if not exists catalog_master_products (
        tenant_id text not null,
        master_id text not null,
        master_number bigint not null,
        master_sku text not null,
        status text not null default 'active' check (status in ('active','merged','inactive')),
        merged_into_master_id text,
        created_from_product_id text,
        created_by text not null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (tenant_id, master_id),
        unique (tenant_id, master_number),
        unique (tenant_id, master_sku)
      );
      create table if not exists catalog_master_members (
        tenant_id text not null,
        master_id text not null,
        product_id text not null,
        source_sku text not null,
        supplier_name text,
        supplier_sku text,
        match_basis text not null,
        membership_status text not null default 'confirmed' check (membership_status in ('confirmed','review','inactive')),
        is_primary boolean not null default false,
        evidence jsonb not null default '{}'::jsonb,
        approved_by text,
        approved_at timestamptz,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (tenant_id, master_id, product_id),
        unique (tenant_id, product_id),
        foreign key (tenant_id, master_id) references catalog_master_products(tenant_id, master_id)
      );
      create index if not exists catalog_master_members_master_idx on catalog_master_members(tenant_id, master_id, created_at);
      create table if not exists catalog_master_match_reviews (
        tenant_id text not null,
        review_id text not null,
        product_a_id text not null,
        product_b_id text not null,
        match_basis text not null,
        evidence jsonb not null default '{}'::jsonb,
        status text not null default 'pending' check (status in ('pending','approved','rejected')),
        reviewed_by text,
        reviewed_at timestamptz,
        created_at timestamptz not null default now(),
        last_seen_at timestamptz not null default now(),
        primary key (tenant_id, review_id),
        unique (tenant_id, product_a_id, product_b_id)
      );
      create index if not exists catalog_master_match_reviews_product_a_idx on catalog_master_match_reviews(tenant_id, product_a_id, status);
      create index if not exists catalog_master_match_reviews_product_b_idx on catalog_master_match_reviews(tenant_id, product_b_id, status);
      create table if not exists catalog_channel_accounts (
        tenant_id text not null,
        company_id text not null,
        account_id text not null,
        channel_key text not null,
        channel_name text not null,
        account_key text not null,
        account_label text not null,
        source_connection_id text not null,
        status text not null default 'active',
        metadata jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (tenant_id, company_id, account_id),
        unique (tenant_id, company_id, channel_key, account_key)
      );
      create table if not exists catalog_listing_shadows (
        tenant_id text not null,
        company_id text not null,
        listing_shadow_id text not null,
        account_id text not null,
        master_id text not null,
        source_product_id text,
        merchant_sku text not null,
        merchant_sku_key text not null,
        remote_ids jsonb not null default '{}'::jsonb,
        status text not null default 'mapped' check (status in ('draft','mapped','live','inactive','needs_review')),
        mapping_source text not null default 'manual',
        settings jsonb not null default '{}'::jsonb,
        created_by text not null,
        created_at timestamptz not null default now(),
        updated_by text not null,
        updated_at timestamptz not null default now(),
        primary key (tenant_id, company_id, listing_shadow_id),
        foreign key (tenant_id, company_id, account_id) references catalog_channel_accounts(tenant_id, company_id, account_id),
        foreign key (tenant_id, master_id) references catalog_master_products(tenant_id, master_id)
      );
      create unique index if not exists catalog_listing_shadows_merchant_sku_idx
        on catalog_listing_shadows(tenant_id, company_id, account_id, merchant_sku_key)
        where status <> 'inactive';
      create index if not exists catalog_listing_shadows_master_idx on catalog_listing_shadows(tenant_id, master_id, updated_at desc);
      create table if not exists catalog_master_events (
        event_id bigserial primary key,
        tenant_id text not null,
        company_id text,
        master_id text not null,
        actor_id text not null,
        action text not null,
        detail jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now()
      );
      create index if not exists catalog_master_events_master_idx on catalog_master_events(tenant_id, master_id, created_at desc);
    `).catch((error) => { ready = null; throw error; });
    await ready;
  }

  async function transaction(work) {
    await init();
    const client = await pool().connect();
    try {
      await client.query("begin");
      const result = await work(client);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  async function event(client, scope, masterId, actorId, action, detail = {}) {
    await client.query(
      "insert into catalog_master_events(tenant_id,company_id,master_id,actor_id,action,detail) values($1,$2,$3,$4,$5,$6::jsonb)",
      [scope.tenantId, scope.companyId || null, masterId, actorId, action, JSON.stringify(detail)],
    );
  }

  async function syncAccounts(client, scope, connections = []) {
    for (const connection of Array.isArray(connections) ? connections : []) {
      const id = String(connection?.id || "").trim().slice(0, 200);
      const name = String(connection?.name || "").trim().slice(0, 120);
      if (!id || !name) continue;
      const key = channelKey(name);
      const label = accountLabel(connection).slice(0, 160) || name;
      const enabled = connection.settings?.channelEnabled !== false && String(connection.status || "").toLowerCase() !== "inactive";
      await client.query(`insert into catalog_channel_accounts(
          tenant_id,company_id,account_id,channel_key,channel_name,account_key,account_label,source_connection_id,status,metadata
        ) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
        on conflict(tenant_id,company_id,account_id) do update set
          channel_key=excluded.channel_key,channel_name=excluded.channel_name,account_key=excluded.account_key,
          account_label=excluded.account_label,source_connection_id=excluded.source_connection_id,status=excluded.status,
          metadata=excluded.metadata,updated_at=now()`, [
        scope.tenantId, scope.companyId, id, key, name, id, label, id, enabled ? "active" : "inactive",
        JSON.stringify({ connected: connection.connected === true, status: String(connection.status || "") }),
      ]);
    }
  }

  async function memberForProduct(client, tenantId, productId, lock = false) {
    const result = await client.query(`select m.*,p.master_sku,p.status as master_status,p.merged_into_master_id
      from catalog_master_members m join catalog_master_products p on p.tenant_id=m.tenant_id and p.master_id=m.master_id
      where m.tenant_id=$1 and m.product_id=$2 ${lock ? "for update of m,p" : ""}`, [tenantId, productId]);
    return result.rows[0] || null;
  }

  async function lookup(scope, { productId, masterSku } = {}) {
    const client = getPool();
    if (!client) return null;
    const key = String(masterSku || "").trim().toUpperCase();
    if (!productId && !/^DP[1-9]\d{4,}$/.test(key)) return null;

    try {
      if (productId) {
        const member = await memberForProduct(client, scope.tenantId, productId);
        return member?.master_status === "active" && member.membership_status === "confirmed"
          ? { masterSku: member.master_sku } : null;
      }

      const { rows: [master] } = await client.query(`
        with recursive linked_masters as (
          select master_id,master_sku,status,merged_into_master_id
          from catalog_master_products where tenant_id=$1 and master_sku=$2
          union
          select p.master_id,p.master_sku,p.status,p.merged_into_master_id
          from catalog_master_products p join linked_masters previous on previous.merged_into_master_id=p.master_id
          where p.tenant_id=$1 and previous.status='merged'
        )
        select m.master_sku as "masterSku",p.sku as "primarySku",p.title
        from linked_masters m
        join catalog_master_members mm on mm.tenant_id=$1 and mm.master_id=m.master_id and mm.membership_status='confirmed'
        join products p on p.product_id=mm.product_id
        where m.status='active'
        order by mm.is_primary desc,mm.created_at,mm.product_id
        limit 1`, [scope.tenantId, key]);
      return master || null;
    } catch (error) {
      if (error.code === "42P01") return null; // An installation can have no master catalog yet.
      throw error;
    }
  }

  async function readSearchProductIds(scope, remoteIds) {
    const client = getPool();
    if (!client || !remoteIds.length) return [];
    try {
      const { rows } = await client.query(`
        with recursive linked_masters as (
          select master_id,status,merged_into_master_id
          from catalog_master_products where tenant_id=$1 and master_sku=any($2::text[])
          union
          select p.master_id,p.status,p.merged_into_master_id
          from catalog_master_products p join linked_masters previous on previous.merged_into_master_id=p.master_id
          where p.tenant_id=$1 and previous.status='merged'
        )
        select distinct hit.product_id
        from linked_masters g
        cross join lateral (
          select m.product_id
          from catalog_master_members m join products p on p.product_id=m.product_id
          where m.tenant_id=$1 and m.master_id=g.master_id and m.membership_status='confirmed'
          order by m.is_primary desc,m.created_at,m.product_id
          limit 1
        ) hit
        where g.status='active'
      `, [scope.tenantId, remoteIds]);
      return rows.map(row => row.product_id);
    } catch (error) {
      if (error.code === "42P01") return [];
      throw error;
    }
  }

  async function readSearchIdentities(scope, productIds) {
    const client = getPool();
    if (!client || !productIds.length) return new Map();
    try {
      const { rows } = await client.query(`
        with identities as materialized (
          select m.product_id,m.master_id,g.master_sku
          from catalog_master_members m join catalog_master_products g using(tenant_id,master_id)
          where m.tenant_id=$1 and m.product_id=any($3::text[])
            and m.membership_status='confirmed' and g.status='active'
        ), live_listings as (
          select s.master_id,jsonb_agg(jsonb_build_object(
            'key',a.channel_key,'name',a.channel_name,'accountId',a.account_id,
            'remoteIds',s.remote_ids,'checkedAt',coalesce(s.settings->'observation'->>'checkedAt',s.updated_at::text)
          )) as listings
          from (select distinct master_id from identities) g
          join catalog_listing_shadows s on s.tenant_id=$1 and s.company_id=$2 and s.master_id=g.master_id
          join catalog_channel_accounts a using(tenant_id,company_id,account_id)
          where s.status='live' and a.status='active'
          group by s.master_id
        )
        select i.product_id,i.master_sku,l.listings
        from identities i left join live_listings l using(master_id)
      `, [scope.tenantId, scope.companyId, productIds]);
      return new Map(rows.map(row => [row.product_id, { remoteId: row.master_sku, listings: row.listings || [] }]));
    } catch (error) {
      if (error.code === "42P01") return new Map();
      throw error;
    }
  }

  async function ensure(scope, product, actorId) {
    const identity = productIdentity(product);
    if (!identity.productId || !identity.sku) fail("The catalog product has no stable identity.", 409);
    return transaction(async (client) => {
      await client.query("select pg_advisory_xact_lock(hashtext($1))", [`catalog-master:${scope.tenantId}:${identity.productId}`]);
      const existing = await memberForProduct(client, scope.tenantId, identity.productId, true);
      if (existing) return { masterId: existing.master_id, masterSku: existing.master_sku, created: false };
      const number = Number((await client.query("select nextval('catalog_master_sku_number_seq') as number")).rows[0].number);
      const masterId = crypto.randomUUID();
      const masterSku = `DP${number}`;
      await client.query(`insert into catalog_master_products(
        tenant_id,master_id,master_number,master_sku,created_from_product_id,created_by
      ) values($1,$2,$3,$4,$5,$6)`, [scope.tenantId, masterId, number, masterSku, identity.productId, actorId]);
      await client.query(`insert into catalog_master_members(
        tenant_id,master_id,product_id,source_sku,supplier_name,supplier_sku,match_basis,is_primary,evidence,approved_by,approved_at
      ) values($1,$2,$3,$4,$5,$6,'original-product',true,$7::jsonb,$8,now())`, [
        scope.tenantId, masterId, identity.productId, identity.sku, identity.supplier || null, identity.supplierSku || null,
        JSON.stringify({ originalSku: identity.sku }), actorId,
      ]);
      await event(client, scope, masterId, actorId, "master_created", { masterSku, productId: identity.productId, existingSku: identity.sku });
      return { masterId, masterSku, created: true };
    });
  }

  async function candidateRows(client, scope, productId) {
    const result = await client.query(`select r.*,
        case when r.product_a_id=$2 then r.product_b_id else r.product_a_id end as candidate_product_id,
        p.sku,p.title,p.supplier,p.vendor_sku,p.mfr_part_number,p.barcode,p.uom,p.uom_qty,p.cost,p.qty,
        m.master_id as candidate_master_id,mp.master_sku as candidate_master_sku
      from catalog_master_match_reviews r
      join products p on p.product_id=case when r.product_a_id=$2 then r.product_b_id else r.product_a_id end
      left join catalog_master_members m on m.tenant_id=r.tenant_id and m.product_id=p.product_id
      left join catalog_master_products mp on mp.tenant_id=m.tenant_id and mp.master_id=m.master_id
      where r.tenant_id=$1 and (r.product_a_id=$2 or r.product_b_id=$2)
      order by case r.status when 'pending' then 0 when 'approved' then 1 else 2 end,r.last_seen_at desc`, [scope.tenantId, productId]);
    return result.rows.map((row) => ({
      reviewId: row.review_id,
      status: row.status,
      matchBasis: row.match_basis,
      evidence: row.evidence || {},
      candidateProductId: row.candidate_product_id,
      candidateMasterId: row.candidate_master_id || "",
      candidateMasterSku: row.candidate_master_sku || "",
      sku: row.sku || "",
      title: row.title || "",
      supplier: row.supplier || "",
      supplierSku: row.vendor_sku || row.sku || "",
      mfrPartNumber: row.mfr_part_number || "",
      barcode: row.barcode || "",
      uom: row.uom || "",
      uomQty: row.uom_qty === null ? null : Number(row.uom_qty),
      cost: row.cost === null ? null : Number(row.cost),
      qty: row.qty === null ? null : Number(row.qty),
      reviewedAt: row.reviewed_at?.toISOString?.() || "",
    }));
  }

  async function readMembers(client, tenantId, masterId) {
    return (await client.query(`select m.*,p.sku,p.title,p.supplier,p.vendor_sku,p.mfr_part_number,p.barcode,p.uom,p.uom_qty,p.cost,p.qty,p.active,p.to_be_discontinued,
      coalesce(nullif(trim(p.supplier_code),''),p.raw->>'supplierCode') as supplier_code
      from catalog_master_members m left join products p on p.product_id=m.product_id
      where m.tenant_id=$1 and m.master_id=$2 order by m.is_primary desc,m.created_at,p.sku`, [tenantId, masterId])).rows.map((row) => ({
      productId: row.product_id,
      existingProductSku: row.sku || row.source_sku,
      title: row.title || "",
      supplier: row.supplier_name || row.supplier || "",
      supplierCode: firstText(row.supplier_code),
      supplierSku: row.supplier_sku || row.vendor_sku || row.source_sku,
      mfrPartNumber: row.mfr_part_number || "",
      barcode: row.barcode || "",
      uom: row.uom || "",
      uomQty: row.uom_qty === null ? null : Number(row.uom_qty),
      cost: row.cost === null ? null : Number(row.cost),
      supplierStock: row.qty === null ? null : Number(row.qty),
      active: Boolean(row.sku) && row.active !== false && row.to_be_discontinued !== true,
      matchBasis: row.match_basis,
      membershipStatus: row.membership_status,
      primary: row.is_primary,
    }));
  }

  async function readSupplierGroup(scope, productId) {
    const client = getPool();
    if (!client) return null;
    try {
      const member = await memberForProduct(client, scope.tenantId, productId);
      if (member?.master_status !== "active" || member.membership_status !== "confirmed") return null;
      const members = await readMembers(client, scope.tenantId, member.master_id);
      return { sku: member.master_sku, members: members.filter((row) => row.membershipStatus === "confirmed") };
    } catch (error) {
      if (error.code === "42P01") return null;
      throw error;
    }
  }

  async function readExportIdentities(scope, productIds, { merchantSkus = false } = {}) {
    const client = getPool();
    if (!client || !productIds.length) return new Map();
    try {
      const { rows } = await client.query(`
        select m.product_id,m.master_id,g.master_sku
        from catalog_master_members m join catalog_master_products g using(tenant_id,master_id)
        where m.tenant_id=$1 and m.product_id=any($2::text[])
          and m.membership_status='confirmed' and g.status='active'
      `, [scope.tenantId, productIds]);
      const fieldsByMaster = new Map();
      if (merchantSkus && rows.length) {
        const { rows: listings } = await client.query(`
          select s.master_id,s.account_id,s.merchant_sku,s.settings->'unitsPerPack' as units_per_sale,
            a.channel_key,a.account_label
          from catalog_listing_shadows s join catalog_channel_accounts a using(tenant_id,company_id,account_id)
          where s.tenant_id=$1 and s.company_id=$2 and s.master_id=any($3::text[])
            and s.status='live' and a.status='active'
          order by a.channel_key,a.account_label,s.account_id,s.created_at,s.listing_shadow_id
        `, [scope.tenantId, scope.companyId, [...new Set(rows.map(row => row.master_id))]]);
        for (const listing of listings) {
          const field = `${exportSegment(listing.channel_key)}_merchant_sku`;
          if (!CATALOG_MERCHANT_SKU_FIELDS.has(field)) continue;
          if (!fieldsByMaster.has(listing.master_id)) fieldsByMaster.set(listing.master_id, new Map());
          const fields = fieldsByMaster.get(listing.master_id);
          if (!fields.has(field)) fields.set(field, []);
          fields.get(field).push({
            accountId: listing.account_id,
            account: listing.account_label,
            merchantSku: listing.merchant_sku,
            unitsPerSale: listing.units_per_sale,
          });
        }
      }
      return new Map(rows.map(({ product_id, master_id, master_sku }) => {
        const fields = { catalogRemoteId: master_sku };
        for (const [field, listings] of fieldsByMaster.get(master_id) || []) {
          // A CSV row represents a source product. Keep all account and variant
          // identities in the channel cell when that product has several listings.
          fields[field] = listings.length === 1 ? listings[0].merchantSku : JSON.stringify(listings);
        }
        return [product_id, fields];
      }));
    } catch (error) {
      if (error.code === "42P01") return new Map();
      throw error;
    }
  }

  async function readShopifyOrderListings(scope, accountId, merchantSkus) {
    const client = getPool();
    if (!client || !accountId || !merchantSkus.length) return new Map();
    const keys = [...new Set(merchantSkus.map(sku => sku.toLowerCase()).filter(Boolean))];
    try {
      const { rows } = await client.query(`
        select s.merchant_sku_key as key,s.merchant_sku as "merchantSku",s.remote_ids->>'variantId' as "variantId",
          s.settings->'unitsPerPack' as "unitsPerSale",g.master_sku as "remoteId",p.product_id as "productId",p.sku as "catalogSku"
        from catalog_listing_shadows s
        join catalog_channel_accounts a using(tenant_id,company_id,account_id)
        join catalog_master_products g using(tenant_id,master_id)
        join catalog_master_members m on m.tenant_id=s.tenant_id and m.master_id=s.master_id and m.product_id=s.source_product_id
        join products p on p.product_id=m.product_id
        where s.tenant_id=$1 and s.company_id=$2 and s.account_id=$3 and s.merchant_sku_key=any($4::text[])
          and a.channel_key='shopify' and a.status='active' and s.status='live' and g.status='active'
          and m.membership_status='confirmed' and p.active is not false and p.to_be_discontinued is not true
          and (p.uom ~* '^(EA|EACH|PC|PCS)$' or lower(coalesce(nullif(p.raw->>'inventoryTrackingMode',''),p.raw->>'inventoryBaseUnit')) in ('piece','pieces','each','ea'))
          and not (coalesce(p.raw->>'systemCreatedFromOrderImport','')='true' and coalesce(p.raw->>'catalogAttentionRequired','')='true')
          and s.settings->'observation'->>'status'='active' and nullif(s.settings->'observation'->>'checkedAt','') is not null
      `, [scope.tenantId, scope.companyId, accountId, keys]);
      return new Map(rows.map(row => [row.key, { ...row, accountId }]));
    } catch (error) {
      if (error.code === "42P01") return new Map();
      throw error;
    }
  }

  async function readMerchantSku(scope, productId, accountId, shadowId = "") {
    await init();
    const { rows } = await pool().query(`
      select s.merchant_sku,s.remote_ids,a.channel_key,s.settings->'observation' as observation
      from catalog_master_members m
      join catalog_listing_shadows s on s.tenant_id=m.tenant_id and s.master_id=m.master_id
      join catalog_channel_accounts a on a.tenant_id=s.tenant_id and a.company_id=s.company_id and a.account_id=s.account_id
      where m.tenant_id=$1 and s.company_id=$2 and m.product_id=$3 and s.account_id=$4
        and m.membership_status='confirmed' and ($5='' or s.listing_shadow_id=$5)
      order by (s.status='live') desc,s.created_at,s.listing_shadow_id limit 2
    `, [scope.tenantId, scope.companyId, productId, accountId, shadowId]);
    if (rows.length > 1 && rows[0].channel_key === "temu") fail("Choose a Temu listing variant to see its activity.", 409);
    if (!rows[0]) return null;
    const { merchant_sku: merchantSku, remote_ids: remoteIds, observation } = rows[0];
    return { merchantSku, remoteIds, ...(observation ? { observation } : {}) };
  }

  async function read(scope, product, connections = []) {
    await init();
    const identity = productIdentity(product);
    if (!identity.productId) fail("Catalog product not found.", 404);
    await syncAccounts(pool(), scope, connections);
    const member = await memberForProduct(pool(), scope.tenantId, identity.productId);
    const accounts = (await pool().query(`select account_id,channel_key,channel_name,account_label,status
      from catalog_channel_accounts where tenant_id=$1 and company_id=$2 order by channel_name,account_label`, [scope.tenantId, scope.companyId])).rows.map((row) => ({
      accountId: row.account_id, channelKey: row.channel_key, channel: row.channel_name, accountLabel: row.account_label, status: row.status,
    }));
    if (!member) {
      return { assigned: false, product: identity, master: null, members: [], candidates: [], channelAccounts: accounts, channelMappings: [], exportFields: {}, normalizedMerchantSkuRows: [] };
    }
    const masterId = member.master_status === "merged" && member.merged_into_master_id ? member.merged_into_master_id : member.master_id;
    const master = (await pool().query("select * from catalog_master_products where tenant_id=$1 and master_id=$2", [scope.tenantId, masterId])).rows[0];
    if (!master) fail("The product's master identity is unavailable.", 409);
    const members = await readMembers(pool(), scope.tenantId, masterId);
    const shadows = (await pool().query(`select s.*,a.channel_key,a.channel_name,a.account_label,a.status as account_status
      from catalog_listing_shadows s join catalog_channel_accounts a
        on a.tenant_id=s.tenant_id and a.company_id=s.company_id and a.account_id=s.account_id
      where s.tenant_id=$1 and s.company_id=$2 and s.master_id=$3
      order by a.channel_name,a.account_label,a.account_id,s.created_at,s.listing_shadow_id`, [scope.tenantId, scope.companyId, masterId])).rows.map((row) => ({
      shadowId: row.listing_shadow_id,
      accountId: row.account_id,
      channelKey: row.channel_key,
      channel: row.channel_name,
      accountLabel: row.account_label,
      accountStatus: row.account_status,
      merchantSku: row.merchant_sku,
      remoteIds: row.remote_ids || {},
      unitsPerPack: row.settings?.unitsPerPack ?? null,
      status: row.status,
      mappingSource: row.mapping_source,
      verifiedAt: row.settings?.observation?.checkedAt || "",
      sourceProductId: row.source_product_id || "",
      saved: true,
      updatedAt: row.updated_at?.toISOString?.() || "",
    }));
    const byAccount = new Map(shadows.map((row) => [row.accountId, true]));
    const connectionById = new Map((Array.isArray(connections) ? connections : []).map((row) => [String(row.id || ""), row]));
    const missingAccounts = accounts.filter(account => !byAccount.has(account.accountId));
    const relatedIds = members.filter(row => row.membershipStatus === "confirmed" && row.productId !== identity.productId).map(row => row.productId);
    const relatedProducts = missingAccounts.length && relatedIds.length ? (await pool().query(
      "select product_id,sku,raw from products where product_id=any($1::text[]) order by product_id", [relatedIds],
    )).rows.map(row => ({ ...row.raw, id: row.product_id, sku: row.sku })) : [];
    const suggestions = missingAccounts.map((account) => {
      const connection = connectionById.get(account.accountId) || { id: account.accountId, name: account.channel };
      const current = deriveExistingListingIdentity(product, connection, master.master_sku);
      const matches = [product, ...relatedProducts].map(row => ({
        ...deriveExistingListingIdentity(row, connection, master.master_sku),
        sourceProductId: productIdentity(row).productId,
      })).filter(row => row.detectedExisting);
      const unique = new Map(matches.map(row => [JSON.stringify([row.merchantSku, row.remoteIds]), row]));
      const match = unique.size === 1 ? unique.values().next().value : null;
      return {
        ...account,
        accountStatus: account.status,
        ...(match || current),
        ...(unique.size > 1 ? { merchantSku: "", remoteIds: {}, status: "needs_review", detectedExisting: false, mappingSource: "conflicting-listings" } : {}),
        shadowId: "",
        sourceProductId: match?.sourceProductId || identity.productId,
        saved: false,
        updatedAt: "",
      };
    });
    const channelMappings = [...shadows, ...suggestions];
    const exportFields = {};
    for (const [field, row] of merchantSkuExportColumns(shadows)) {
      row.exportField = field;
      exportFields[field] = row.merchantSku;
    }
    return {
      assigned: true,
      product: identity,
      master: {
        masterId: master.master_id,
        masterSku: master.master_sku,
        status: master.status,
        createdAt: master.created_at?.toISOString?.() || "",
      },
      members,
      candidates: await candidateRows(pool(), scope, identity.productId),
      channelAccounts: accounts,
      channelMappings,
      exportFields,
      normalizedMerchantSkuRows: shadows.map((row) => ({
        companyId: scope.companyId, channel: row.channel, channelKey: row.channelKey,
        account: row.accountLabel, accountId: row.accountId, accountStatus: row.accountStatus, shadowId: row.shadowId,
        status: row.status, merchantSku: row.merchantSku, masterSku: master.master_sku, unitsPerPack: row.unitsPerPack, remoteIds: row.remoteIds,
      })),
    };
  }

  async function scanCandidates(scope, product, actorId) {
    const identity = productIdentity(product);
    await ensure(scope, product, actorId);
    await init();
    const [identifiers, aliases] = await Promise.all([
      pool().query("select identifier_type,identifier_value from product_identifiers where product_id=$1", [identity.productId]),
      pool().query("select alias_sku from product_aliases where product_id=$1 and active=true", [identity.productId]),
    ]);
    const gtins = [...new Set([
      normalizeGtin(product.barcode),
      ...identifiers.rows.filter((row) => /upc|gtin|ean|barcode/i.test(row.identifier_type)).map((row) => normalizeGtin(row.identifier_value)),
    ].filter(Boolean))];
    const mpns = [...new Set([
      normalizeMpn(product.mfrPartNumber || product.mfr_part_number),
      ...identifiers.rows.filter((row) => /mpn|manufacturer.*part/i.test(row.identifier_type)).map((row) => normalizeMpn(row.identifier_value)),
    ].filter(Boolean))];
    const skuKeys = [...new Set([identity.sku, identity.supplierSku, ...aliases.rows.map((row) => row.alias_sku)].map((value) => String(value || "").trim().toLowerCase()).filter(Boolean))];
    if (!gtins.length && !mpns.length && !skuKeys.length) return { scanned: 0, candidates: [] };
    const candidates = (await pool().query(`with candidates as (
        select p.*,
          regexp_replace(coalesce(p.barcode,p.raw->>'upc',p.raw->>'gtin',p.raw->>'upcCode',''),'[^0-9]','','g') as normalized_gtin,
          upper(regexp_replace(coalesce(p.mfr_part_number,p.raw->>'mfrPartNumber',p.raw->>'mpn',''),'[^A-Za-z0-9]','','g')) as normalized_mpn
        from products p where p.product_id<>$1
      ) select c.*,
        (c.normalized_gtin<>'' and c.normalized_gtin=any($2::text[])) as upc_match,
        (c.normalized_mpn<>'' and c.normalized_mpn=any($3::text[])) as mpn_match,
        (lower(c.sku)=any($4::text[]) or lower(coalesce(c.vendor_sku,''))=any($4::text[])
          or exists(select 1 from product_aliases pa where pa.product_id=c.product_id and pa.active=true and lower(pa.alias_sku)=any($4::text[]))) as sku_match
      from candidates c where
        (c.normalized_gtin<>'' and c.normalized_gtin=any($2::text[]))
        or (c.normalized_mpn<>'' and c.normalized_mpn=any($3::text[]))
        or lower(c.sku)=any($4::text[])
        or lower(coalesce(c.vendor_sku,''))=any($4::text[])
        or exists(select 1 from product_aliases pa where pa.product_id=c.product_id and pa.active=true and lower(pa.alias_sku)=any($4::text[]))
      order by upc_match desc,sku_match desc,mpn_match desc,c.sku limit 100`, [identity.productId, gtins, mpns, skuKeys])).rows;
    await transaction(async (client) => {
      const currentMember = await memberForProduct(client, scope.tenantId, identity.productId);
      for (const candidate of candidates) {
        const basis = candidate.upc_match ? "exact-upc" : candidate.sku_match ? "exact-sku-alias" : "normalized-mpn-review";
        const pair = [identity.productId, candidate.product_id].sort();
        const evidence = {
          source: { sku: identity.sku, upc: product.barcode || "", mpn: product.mfrPartNumber || product.mfr_part_number || "", uom: product.uom || "", uomQty: product.uomQty || product.uom_qty || null },
          candidate: { sku: candidate.sku, upc: candidate.barcode || "", mpn: candidate.mfr_part_number || "", uom: candidate.uom || "", uomQty: candidate.uom_qty || null },
          brandIgnored: true,
        };
        await client.query(`insert into catalog_master_match_reviews(
            tenant_id,review_id,product_a_id,product_b_id,match_basis,evidence
          ) values($1,$2,$3,$4,$5,$6::jsonb)
          on conflict(tenant_id,product_a_id,product_b_id) do update set
            match_basis=case
              when catalog_master_match_reviews.match_basis='exact-upc' then catalog_master_match_reviews.match_basis
              when excluded.match_basis='exact-upc' then excluded.match_basis
              when catalog_master_match_reviews.match_basis='exact-sku-alias' then catalog_master_match_reviews.match_basis
              else excluded.match_basis end,
            evidence=excluded.evidence,last_seen_at=now()`, [scope.tenantId, crypto.randomUUID(), pair[0], pair[1], basis, JSON.stringify(evidence)]);
      }
      if (currentMember) await event(client, scope, currentMember.master_id, actorId, "candidate_scan", { productId: identity.productId, candidates: candidates.length });
    });
    return { scanned: candidates.length };
  }

  async function reviewCandidate(scope, product, reviewId, status, actorId) {
    if (!["approved", "rejected"].includes(status)) fail("Choose approved or rejected.");
    const identity = productIdentity(product);
    await ensure(scope, product, actorId);
    return transaction(async (client) => {
      const review = (await client.query("select * from catalog_master_match_reviews where tenant_id=$1 and review_id=$2 for update", [scope.tenantId, reviewId])).rows[0];
      if (!review || ![review.product_a_id, review.product_b_id].includes(identity.productId)) fail("Master match candidate not found.", 404);
      const current = await memberForProduct(client, scope.tenantId, identity.productId, true);
      const candidateProductId = review.product_a_id === identity.productId ? review.product_b_id : review.product_a_id;
      if (status === "rejected") {
        await client.query("update catalog_master_match_reviews set status='rejected',reviewed_by=$3,reviewed_at=now() where tenant_id=$1 and review_id=$2", [scope.tenantId, reviewId, actorId]);
        await event(client, scope, current.master_id, actorId, "candidate_rejected", { reviewId, candidateProductId, matchBasis: review.match_basis });
        return { status };
      }
      const candidate = (await client.query("select * from products where product_id=$1", [candidateProductId])).rows[0];
      if (!candidate) fail("Candidate product no longer exists.", 409);
      const candidateMember = await memberForProduct(client, scope.tenantId, candidateProductId, true);
      let mergedMasterSku = "";
      if (!candidateMember) {
        await client.query(`insert into catalog_master_members(
          tenant_id,master_id,product_id,source_sku,supplier_name,supplier_sku,match_basis,is_primary,evidence,approved_by,approved_at
        ) values($1,$2,$3,$4,$5,$6,$7,false,$8::jsonb,$9,now())`, [
          scope.tenantId, current.master_id, candidate.product_id, candidate.sku, candidate.supplier || null, candidate.vendor_sku || candidate.sku,
          review.match_basis, JSON.stringify(review.evidence || {}), actorId,
        ]);
      } else if (candidateMember.master_id !== current.master_id) {
        const loser = candidateMember.master_id;
        const loserMaster = (await client.query("select * from catalog_master_products where tenant_id=$1 and master_id=$2 for update", [scope.tenantId, loser])).rows[0];
        if (!loserMaster || loserMaster.status !== "active") fail("The candidate master identity changed. Refresh and review again.", 409);
        await client.query("update catalog_master_members set master_id=$3,is_primary=false,updated_at=now() where tenant_id=$1 and master_id=$2", [scope.tenantId, loser, current.master_id]);
        await client.query("update catalog_listing_shadows set master_id=$3,updated_at=now(),updated_by=$4 where tenant_id=$1 and master_id=$2", [scope.tenantId, loser, current.master_id, actorId]);
        await client.query("update catalog_master_products set status='merged',merged_into_master_id=$3,updated_at=now() where tenant_id=$1 and master_id=$2", [scope.tenantId, loser, current.master_id]);
        mergedMasterSku = loserMaster.master_sku;
      }
      await client.query("update catalog_master_match_reviews set status='approved',reviewed_by=$3,reviewed_at=now() where tenant_id=$1 and review_id=$2", [scope.tenantId, reviewId, actorId]);
      await event(client, scope, current.master_id, actorId, "candidate_approved", { reviewId, candidateProductId, matchBasis: review.match_basis, mergedMasterSku });
      return { status, mergedMasterSku };
    });
  }

  async function saveMerchantSku(scope, product, accountId, input, actorId) {
    const identity = productIdentity(product);
    const merchantSku = cleanText(input.merchantSku, "Merchant SKU", 160);
    const status = ["draft", "mapped", "live", "inactive", "needs_review"].includes(input.status) ? input.status : "mapped";
    const mappingSource = firstText(input.mappingSource, "manual").slice(0, 80);
    const remoteIds = publicRemoteIds(input.remoteIds);
    const unitsPerPack = input.unitsPerPack == null || input.unitsPerPack === "" ? null : Number(input.unitsPerPack);
    if (unitsPerPack !== null && (!["string", "number"].includes(typeof input.unitsPerPack) || !Number.isSafeInteger(unitsPerPack) || unitsPerPack < 1)) {
      fail("Units per sale must be a positive whole number.");
    }
    if (input.addVariant === true && (input.shadowId || !/^[1-9]\d*$/.test(remoteIds.productId || "") ||
      !/^[1-9]\d*$/.test(remoteIds.sellerSkuId || "") || unitsPerPack === null)) {
      fail("Enter the Temu goods ID, SKU ID, and units per sale.");
    }
    const ensured = await ensure(scope, product, actorId);
    try {
      return await transaction(async (client) => {
        const account = (await client.query("select * from catalog_channel_accounts where tenant_id=$1 and company_id=$2 and account_id=$3 for update", [scope.tenantId, scope.companyId, accountId])).rows[0];
        if (!account) fail("Channel account not found. Refresh the product and try again.", 404);
        if (input.addVariant === true && account.channel_key !== "temu") fail("Adding variants is available for Temu shops.");
        const member = await memberForProduct(client, scope.tenantId, identity.productId, true);
        if (!member || member.master_id !== ensured.masterId || member.master_status !== "active" || member.membership_status !== "confirmed") {
          fail("The product group changed. Refresh before saving this mapping.", 409);
        }
        let existing = null;
        if (input.shadowId) {
          existing = (await client.query("select * from catalog_listing_shadows where tenant_id=$1 and company_id=$2 and listing_shadow_id=$3 and master_id=$4 and account_id=$5 for update", [scope.tenantId, scope.companyId, input.shadowId, ensured.masterId, accountId])).rows[0];
          if (!existing) fail("Merchant SKU mapping not found.", 404);
        } else if (account.channel_key === "temu" && remoteIds.sellerSkuId) {
          existing = (await client.query(`select * from catalog_listing_shadows
            where tenant_id=$1 and company_id=$2 and account_id=$3 and master_id=$4
              and (remote_ids->>'sellerSkuId'=$5 or (merchant_sku_key=$6 and nullif(remote_ids->>'sellerSkuId','') is null))
            order by (remote_ids->>'sellerSkuId'=$5) desc nulls last,created_at,listing_shadow_id limit 1 for update`,
          [scope.tenantId, scope.companyId, accountId, ensured.masterId, remoteIds.sellerSkuId, merchantSku.toLowerCase()])).rows[0];
        } else {
          const { rows } = await client.query("select * from catalog_listing_shadows where tenant_id=$1 and company_id=$2 and account_id=$3 and master_id=$4 order by created_at,listing_shadow_id limit 2 for update", [scope.tenantId, scope.companyId, accountId, ensured.masterId]);
          if (account.channel_key === "temu" && rows.length > 1) fail("Select the saved Temu variant or supply its SKU ID.", 409);
          existing = rows[0];
        }
        if (input.addVariant === true && existing) {
          if (existing.merchant_sku === merchantSku && existing.remote_ids?.productId === remoteIds.productId &&
            existing.remote_ids?.sellerSkuId === remoteIds.sellerSkuId && existing.settings?.unitsPerPack === unitsPerPack) {
            return { shadowId: existing.listing_shadow_id, merchantSku, status: existing.status };
          }
          fail("This Temu variant already has a mapping. Open its existing mapping to edit it.", 409);
        }
        const settings = { ...(existing?.settings || {}) };
        const previousRemoteIds = existing?.remote_ids || {};
        if (existing?.merchant_sku !== merchantSku || Object.keys(previousRemoteIds).length !== Object.keys(remoteIds).length
          || Object.entries(remoteIds).some(([key, value]) => previousRemoteIds[key] !== value)) {
          delete settings.observation;
        }
        if (unitsPerPack !== null) settings.unitsPerPack = unitsPerPack;
        if (account.channel_key === "temu" && !input.shadowId && !remoteIds.sellerSkuId && existing?.remote_ids?.sellerSkuId) fail("Select the saved Temu variant or supply its SKU ID.", 409);
        if (account.channel_key === "temu" && remoteIds.sellerSkuId) {
          if (!remoteIds.productId) fail("Enter the Temu goods ID for this variant.");
          const duplicate = (await client.query(`select 1 from catalog_listing_shadows
            where tenant_id=$1 and company_id=$2 and account_id=$3 and (remote_ids->>'sellerSkuId'=$4 or merchant_sku_key=$5)
              and listing_shadow_id<>$6 limit 1`,
          [scope.tenantId, scope.companyId, accountId, remoteIds.sellerSkuId, merchantSku.toLowerCase(), existing?.listing_shadow_id || ""])).rowCount;
          if (duplicate) fail("That Temu variant already has a mapping in this shop.", 409);
        }
        let sourceProductId = existing?.source_product_id || identity.productId;
        if (input.sourceProductId && input.sourceProductId !== sourceProductId) {
          const validSource = (await client.query(`select 1 from catalog_master_members
            where tenant_id=$1 and master_id=$2 and product_id=$3 and membership_status='confirmed'`,
          [scope.tenantId, ensured.masterId, input.sourceProductId])).rowCount;
          if (!validSource) fail("The listing's supplier record is no longer in this product group.", 409);
          sourceProductId = input.sourceProductId;
        }
        const shadowId = existing?.listing_shadow_id || crypto.randomUUID();
        if (existing) {
          await client.query(`update catalog_listing_shadows set merchant_sku=$5,merchant_sku_key=$6,remote_ids=$7::jsonb,status=$8,
            mapping_source=$9,source_product_id=$10,updated_by=$11,settings=$12::jsonb,updated_at=now()
            where tenant_id=$1 and company_id=$2 and listing_shadow_id=$3 and master_id=$4`, [
            scope.tenantId, scope.companyId, shadowId, ensured.masterId, merchantSku, merchantSku.toLowerCase(), JSON.stringify(remoteIds), status,
            mappingSource, sourceProductId, actorId, JSON.stringify(settings),
          ]);
        } else {
          await client.query(`insert into catalog_listing_shadows(
            tenant_id,company_id,listing_shadow_id,account_id,master_id,source_product_id,merchant_sku,merchant_sku_key,
            remote_ids,status,mapping_source,created_by,updated_by,settings
          ) values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$12,$13::jsonb)`, [
            scope.tenantId, scope.companyId, shadowId, accountId, ensured.masterId, sourceProductId, merchantSku, merchantSku.toLowerCase(),
            JSON.stringify(remoteIds), status, mappingSource, actorId, JSON.stringify(settings),
          ]);
        }
        await event(client, scope, ensured.masterId, actorId, "merchant_sku_mapped", { shadowId, accountId, channel: account.channel_name, merchantSku, remoteIds, status, mappingSource, unitsPerPack: settings.unitsPerPack ?? null });
        return { shadowId, merchantSku, status };
      });
    } catch (error) {
      if (error.code === "23505" && String(error.constraint || "").includes("merchant_sku")) fail("That Merchant SKU is already mapped to another master product in this channel account.", 409);
      throw error;
    }
  }

  async function backfill(tenantId, { apply = false, limit = 0, batchSize = 500, actorId = "system:catalog-master-backfill" } = {}) {
    await init();
    const remaining = Number((await pool().query(`select count(*) as count from products p where not exists(
      select 1 from catalog_master_members m where m.tenant_id=$1 and m.product_id=p.product_id
    )`, [tenantId])).rows[0].count || 0);
    const target = limit > 0 ? Math.min(remaining, limit) : remaining;
    if (!apply || !target) return { apply: false, remaining, target, created: 0 };
    let created = 0;
    while (created < target) {
      const take = Math.min(Math.max(1, Math.min(1000, batchSize)), target - created);
      const batch = (await pool().query(`select p.product_id,p.sku,p.supplier,p.vendor_sku from products p where not exists(
        select 1 from catalog_master_members m where m.tenant_id=$1 and m.product_id=p.product_id
      ) order by p.product_id limit $2`, [tenantId, take])).rows;
      if (!batch.length) break;
      const batchCreated = await transaction(async (client) => {
        let inserted = 0;
        for (const product of batch) {
          const number = Number((await client.query("select nextval('catalog_master_sku_number_seq') as number")).rows[0].number);
          const masterId = crypto.randomUUID();
          const masterSku = `DP${number}`;
          await client.query("insert into catalog_master_products(tenant_id,master_id,master_number,master_sku,created_from_product_id,created_by) values($1,$2,$3,$4,$5,$6)", [tenantId, masterId, number, masterSku, product.product_id, actorId]);
          const member = await client.query(`insert into catalog_master_members(
            tenant_id,master_id,product_id,source_sku,supplier_name,supplier_sku,match_basis,is_primary,evidence,approved_by,approved_at
          ) values($1,$2,$3,$4,$5,$6,'backfill-original',true,$7::jsonb,$8,now()) on conflict(tenant_id,product_id) do nothing returning product_id`, [
            tenantId, masterId, product.product_id, product.sku, product.supplier || null, product.vendor_sku || product.sku,
            JSON.stringify({ originalSku: product.sku }), actorId,
          ]);
          if (member.rowCount) inserted += 1;
          else await client.query("delete from catalog_master_products where tenant_id=$1 and master_id=$2", [tenantId, masterId]);
        }
        return inserted;
      });
      created += batchCreated;
      if (!batchCreated) break;
    }
    return { apply: true, remaining, target, created };
  }

  return { init, lookup, readSupplierGroup, readSearchProductIds, readSearchIdentities, readExportIdentities, readShopifyOrderListings, readMerchantSku, read, ensure, scanCandidates, reviewCandidate, saveMerchantSku, backfill };
}

module.exports = {
  createCatalogMasterService,
  normalizeGtin,
  normalizeMpn,
  deriveExistingListingIdentity,
  merchantSkuExportFields,
  expandChannelAccounts,
  CATALOG_MERCHANT_SKU_FIELDS,
};
