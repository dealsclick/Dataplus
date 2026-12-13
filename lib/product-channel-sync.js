const { LEGACY_TENANT_ID, LEGACY_COMPANY_ID } = require('./order-identity');

async function ensureProductChannelSyncSchema(client) {
  await client.query(`
    create table if not exists product_channel_sync (
      tenant_id text not null,
      company_id text not null,
      channel text not null,
      account_key text not null,
      listing_key text not null,
      metric text not null check (metric in ('price','inventory')),
      destination text not null default '',
      amount numeric not null,
      currency text not null default '',
      sent_at timestamptz not null,
      primary key (tenant_id,company_id,channel,account_key,listing_key,metric,destination)
    )
  `);
}

function optionalNumber(value) {
  if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

async function recordProductChannelSync(client, channel, accountKey, entries) {
  const rows = new Map();
  for (const { listingKey, price, quantity, currency = '', destination = '', at } of entries) {
    if (!listingKey || !at) continue;
    for (const [metric, value, location] of [['price', price, ''], ['inventory', quantity, destination]]) {
      const amount = optionalNumber(value);
      if (amount === null) continue;
      const key = JSON.stringify([listingKey, metric, location]);
      if (!rows.has(key) || Date.parse(rows.get(key).sent_at) <= Date.parse(at)) {
        rows.set(key, { listing_key: String(listingKey), metric, destination: location, amount, currency: metric === 'price' ? currency : '', sent_at: at });
      }
    }
  }
  if (!client || !accountKey || !rows.size) return;
  try {
    await client.query(`
      insert into product_channel_sync(tenant_id,company_id,channel,account_key,listing_key,metric,destination,amount,currency,sent_at)
      select $1,$2,$3,$4,listing_key,metric,destination,amount,currency,sent_at
      from jsonb_to_recordset($5::jsonb) as value(listing_key text, metric text, destination text, amount numeric, currency text, sent_at timestamptz)
      on conflict (tenant_id,company_id,channel,account_key,listing_key,metric,destination)
      do update set amount=excluded.amount,currency=excluded.currency,sent_at=excluded.sent_at
      where product_channel_sync.sent_at <= excluded.sent_at
    `, [LEGACY_TENANT_ID, LEGACY_COMPANY_ID, channel, String(accountKey), JSON.stringify([...rows.values()])]);
  } catch (error) {
    // The marketplace already accepted this update. Do not retry it on a receipt-storage failure.
    console.warn(`Could not record the accepted ${channel} product update: ${error.message}`);
  }
}

async function readProductChannelSync(client, channel, accountKey, listingKeys) {
  if (!client || !accountKey || !listingKeys.length) return { priceSent: null, inventorySent: [] };
  const { rows } = await client.query(`
    select distinct on (metric,destination) metric,destination,amount,currency,sent_at
    from product_channel_sync
    where tenant_id=$1 and company_id=$2 and channel=$3 and account_key=$4 and listing_key=any($5)
    order by metric,destination,sent_at desc
  `, [LEGACY_TENANT_ID, LEGACY_COMPANY_ID, channel, String(accountKey), listingKeys.map(String)]);
  const price = rows.find(row => row.metric === 'price');
  return {
    priceSent: price ? { amount: Number(price.amount), currency: price.currency, at: price.sent_at.toISOString() } : null,
    inventorySent: rows.filter(row => row.metric === 'inventory').map(row => ({
      quantity: Number(row.amount), destination: row.destination, at: row.sent_at.toISOString(),
    })),
  };
}

async function readTemuListingSnapshot(request, { goodsId, skuId, merchantSku }) {
  const id = Number(goodsId);
  const variantId = Number(skuId);
  if (!Number.isSafeInteger(id) || id <= 0 || !merchantSku || (skuId && (!Number.isSafeInteger(variantId) || variantId <= 0))) {
    throw new Error('The Temu listing needs its goods ID and Merchant SKU.');
  }
  const lookup = request('temu.local.goods.list.retrieve', { goodsSearchType: 'ALL', outSkuSnList: [merchantSku], pageSize: 10 });
  const priceFor = variant => Promise.resolve().then(() => request('bg.local.goods.sku.list.price.query', {
    querySupplierPriceBaseList: [{ goodsId: id, skuIdList: [variant] }],
  })).catch(() => null);
  const [product, pricing] = await Promise.allSettled([
    lookup, skuId ? priceFor(variantId) : null,
  ]);
  const goods = product.value?.result?.goodsList?.find(row => String(row.goodsId) === String(goodsId));
  const variants = goods?.skuInfoList?.filter(row => (!skuId || String(row.skuId) === String(skuId)) && row.skuSn === merchantSku) || [];
  const variant = variants.length === 1 ? variants[0] : null;
  if (product.value?.success !== true || !variant) throw new Error('Temu did not verify this exact listing on the selected shop.');
  const priceResult = skuId ? pricing.value : await priceFor(Number(variant.skuId));
  const priceRow = priceResult?.success === true
    ? priceResult.result?.openapiGoodsSupplierPriceDTOList?.find(row => String(row.goodsId) === String(goodsId))
      ?.openapiSkuSupplierPriceDTOList?.find(row => String(row.skuId) === String(variant.skuId))
    : null;
  const price = optionalNumber(priceRow?.supplierPrice?.amount);
  const updated = new Date(goods.goodsStatusChangeTime || 0);
  return {
    goodsId: String(goodsId), skuId: String(variant.skuId), merchantSku, status: String(goods.goodsStatus || '').toLowerCase(),
    unitsPerPack: temuListingUnits(variant),
    currentPrice: price === null ? null : { amount: price, currency: String(priceRow.supplierPrice.currency || '') },
    currentQuantity: optionalNumber(variant.stock),
    listingStatusAt: updated.getTime() > 0 ? updated.toISOString() : '',
    checkedAt: new Date().toISOString(),
  };
}

function temuListingUnits(variant) {
  const quantities = (variant.specList || [])
    .filter(spec => /^(quantity|items)$/i.test(String(spec.parentSpecName || "").trim()))
    .map(spec => {
      const label = String(spec.specName || "").trim();
      if (/^each$/i.test(label)) return 1;
      const match = label.match(/^(?:(?:pack|box|case|carton) of )?([1-9]\d*)$/i);
      return match ? Number(match[1]) : null;
    }).filter(value => Number.isSafeInteger(value));
  return quantities.length && quantities.every(value => value === quantities[0]) ? quantities[0] : null;
}

module.exports = { ensureProductChannelSyncSchema, optionalNumber, recordProductChannelSync, readProductChannelSync, readTemuListingSnapshot };
