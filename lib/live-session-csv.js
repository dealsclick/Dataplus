const MAX_CSV_BYTES = 5 * 1024 * 1024;
const MAX_CSV_ROWS = 5000;
const MAX_STORED_ROWS = 2000;

const text = value => String(value ?? '').trim();
const compact = value => text(value).toLowerCase().replace(/[^a-z0-9]+/g, '');
const titleKey = value => text(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
const unique = values => [...new Set(values.map(text).filter(Boolean))];

function parseCsv(input = '') {
  const source = String(input || '').replace(/^\uFEFF/, '');
  if (!source.trim()) throw Object.assign(new Error('The CSV file is empty.'), { statusCode: 400 });
  if (Buffer.byteLength(source, 'utf8') > MAX_CSV_BYTES) throw Object.assign(new Error('Choose a CSV file no larger than 5 MB.'), { statusCode: 413 });
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else cell += character;
      continue;
    }
    if (character === '"') quoted = true;
    else if (character === ',') {
      row.push(cell);
      cell = '';
    } else if (character === '\n') {
      row.push(cell.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cell = '';
      if (rows.length > MAX_CSV_ROWS + 20) throw Object.assign(new Error(`The CSV contains more than ${MAX_CSV_ROWS.toLocaleString()} product rows.`), { statusCode: 413 });
    } else cell += character;
  }
  if (quoted) throw Object.assign(new Error('The CSV ends inside a quoted field.'), { statusCode: 400 });
  row.push(cell.replace(/\r$/, ''));
  if (row.some(value => text(value))) rows.push(row);
  return rows;
}

const HEADER_ALIASES = Object.freeze({
  productId: ['product_id', 'productid', 'tiktok_product_id', 'listing_id', 'listingid'],
  sellerSku: ['seller_sku', 'sellersku', 'merchant_sku', 'merchantsku', 'sku', 'seller_stock_keeping_unit'],
  productName: ['product_name', 'productname', 'title', 'product_title', 'producttitle', 'name'],
  quantity: ['quantity', 'qty', 'stock', 'inventory'],
  startingBid: ['starting_bid_price', 'startingbidprice', 'starting_bid', 'startingbid', 'price']
});

const knownHeaders = new Set(Object.values(HEADER_ALIASES).flat().map(compact));

function findHeaderRow(rows = []) {
  let best = { index: 0, score: -1 };
  rows.slice(0, 20).forEach((row, index) => {
    const keys = row.map(compact);
    const rawKeys = row.map(value => text(value).toLowerCase());
    const score = keys.reduce((sum, key) => sum + (knownHeaders.has(key) ? 1 : 0), 0)
      + (keys.includes('productname') ? 2 : 0)
      + (keys.includes('productid') || keys.includes('sellersku') || keys.includes('merchantsku') ? 2 : 0)
      + (rawKeys.includes('product_name') ? 8 : 0)
      + (rawKeys.includes('seller_sku') || rawKeys.includes('product_id') ? 4 : 0);
    if (score > best.score) best = { index, score };
  });
  if (best.score <= 0) throw Object.assign(new Error('DataPlus could not find a product name, product ID, or seller SKU column in this CSV.'), { statusCode: 400 });
  return best.index;
}

function fieldValue(record = {}, aliases = []) {
  for (const alias of aliases) {
    const value = record[compact(alias)];
    if (text(value)) return text(value);
  }
  return '';
}

function csvProductRows(csv = '') {
  const rows = parseCsv(csv);
  const headerIndex = findHeaderRow(rows);
  const headers = rows[headerIndex].map(compact);
  const products = [];
  for (let rowIndex = headerIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    const raw = rows[rowIndex];
    const record = Object.fromEntries(headers.map((header, index) => [header, raw[index] ?? '']));
    const productId = fieldValue(record, HEADER_ALIASES.productId);
    const sellerSku = fieldValue(record, HEADER_ALIASES.sellerSku);
    const productName = fieldValue(record, HEADER_ALIASES.productName);
    if (!productId && !sellerSku && !productName) continue;
    products.push({
      rowNumber: rowIndex + 1,
      productId,
      sellerSku,
      productName,
      quantity: Math.max(0, Number(fieldValue(record, HEADER_ALIASES.quantity).replace(/[$,]/g, '')) || 0),
      startingBid: Math.max(0, Number(fieldValue(record, HEADER_ALIASES.startingBid).replace(/[$,]/g, '')) || 0)
    });
  }
  if (!products.length) throw Object.assign(new Error('The CSV does not contain any product rows after its header.'), { statusCode: 400 });
  if (products.length > MAX_CSV_ROWS) throw Object.assign(new Error(`The CSV contains more than ${MAX_CSV_ROWS.toLocaleString()} product rows.`), { statusCode: 413 });
  return { headerIndex, products };
}

function itemIdentity(item = {}) {
  const oneTimeListings = Array.isArray(item.oneTimeListings) ? item.oneTimeListings : [];
  return {
    item,
    productIds: unique([
      item.tiktokLiveSync?.productId,
      item.launch?.listingId,
      item.launch?.productId,
      item.launch?.offerId,
      item.tiktokProductId,
      ...oneTimeListings.map(listing => listing.productId)
    ]).map(compact),
    skus: unique([
      item.launch?.merchantSku,
      item.merchantSku,
      item.sku,
      item.catalogSku,
      item.manufacturerSku,
      item.manufacturerPartNumber,
      item.mfrPartNumber,
      item.supplierSku,
      ...oneTimeListings.flatMap(listing => [listing.sellerSku, listing.componentSku])
    ]).map(compact),
    titles: unique([item.launchTitle, item.launch?.title, item.title, ...oneTimeListings.map(listing => listing.productName)]).map(titleKey)
  };
}

function reconciliationSummary(rows = [], identities = []) {
  const matchedRows = rows.filter(row => row.status === 'matched');
  const matchedItemIds = new Set(matchedRows.map(row => text(row.sessionItemId)).filter(Boolean));
  const missingSessionItems = identities
    .filter(identity => !matchedItemIds.has(text(identity.item.id || identity.item.sourceLineId || identity.item.productId || identity.item.sku)))
    .map(identity => ({
      sessionItemId: text(identity.item.id || identity.item.sourceLineId || identity.item.productId || identity.item.sku),
      sku: text(identity.item.sku || identity.item.catalogSku),
      title: text(identity.item.launchTitle || identity.item.launch?.title || identity.item.title)
    }));
  return {
    matchedItemIds,
    missingSessionItems,
    summary: {
      csvRows: rows.length,
      matchedRows: matchedRows.length,
      matchedSessionItems: matchedItemIds.size,
      duplicateRows: matchedRows.filter(row => row.duplicate).length,
      ambiguousRows: rows.filter(row => row.status === 'ambiguous').length,
      unmatchedRows: rows.filter(row => row.status === 'unmatched').length,
      sessionItemsMissingFromCsv: missingSessionItems.length,
      storedRows: Math.min(rows.length, MAX_STORED_ROWS),
      truncatedRows: Math.max(0, rows.length - MAX_STORED_ROWS)
    }
  };
}

function rowCandidates(row = {}, identities = []) {
  const productId = compact(row.productId);
  if (productId) {
    const candidates = identities.filter(identity => identity.productIds.includes(productId));
    if (candidates.length) return { candidates, basis: 'product_id' };
  }
  const sellerSku = compact(row.sellerSku);
  if (sellerSku) {
    const candidates = identities.filter(identity => identity.skus.includes(sellerSku));
    if (candidates.length) return { candidates, basis: 'seller_sku' };
  }
  const productName = titleKey(row.productName);
  if (productName) {
    const candidates = identities.filter(identity => identity.titles.includes(productName));
    if (candidates.length) return { candidates, basis: 'product_name' };
  }
  return { candidates: [], basis: '' };
}

function reconcileLiveSessionCsv({ session = {}, csv = '', filename = '', actor = '' } = {}) {
  const { products } = csvProductRows(csv);
  const identities = (Array.isArray(session.items) ? session.items : []).map(itemIdentity);
  const seenItemIds = new Set();
  const rows = products.map(row => {
    const { candidates, basis } = rowCandidates(row, identities);
    if (candidates.length !== 1) {
      return {
        ...row,
        status: candidates.length ? 'ambiguous' : 'unmatched',
        matchBasis: basis,
        candidateSkus: candidates.map(candidate => text(candidate.item.sku || candidate.item.catalogSku)).filter(Boolean)
      };
    }
    const item = candidates[0].item;
    const sessionItemId = text(item.id || item.sourceLineId || item.productId || item.sku);
    const duplicate = seenItemIds.has(sessionItemId);
    seenItemIds.add(sessionItemId);
    return {
      ...row,
      status: 'matched',
      matchBasis: basis,
      duplicate,
      sessionItemId,
      sessionSku: text(item.sku || item.catalogSku),
      sessionTitle: text(item.launchTitle || item.launch?.title || item.title)
    };
  });
  const result = reconciliationSummary(rows, identities);
  const importedAt = new Date().toISOString();
  return {
    filename: text(filename).slice(0, 240) || 'tiktok-live-products.csv',
    importedAt,
    importedBy: text(actor).slice(0, 160) || 'DataPlus user',
    summary: result.summary,
    rows: rows.slice(0, MAX_STORED_ROWS),
    missingSessionItems: result.missingSessionItems.slice(0, MAX_STORED_ROWS)
  };
}

function assignOneTimeListing({ session = {}, rowNumber = 0, sessionItemId = '', mappingMode = 'whole_item', componentSku = '', componentTitle = '', actor = '' } = {}) {
  const reconciliation = session.tiktokCsvReconciliation && typeof session.tiktokCsvReconciliation === 'object'
    ? session.tiktokCsvReconciliation
    : null;
  if (!reconciliation) throw Object.assign(new Error('Upload the TikTok template before assigning one-time listing slots.'), { statusCode: 409 });
  const selectedRow = (reconciliation.rows || []).find(row => Number(row.rowNumber) === Number(rowNumber));
  if (!selectedRow) throw Object.assign(new Error('The selected TikTok CSV row is no longer available.'), { statusCode: 404 });
  const items = (Array.isArray(session.items) ? session.items : []).map(item => ({
    ...item,
    oneTimeListings: (Array.isArray(item.oneTimeListings) ? item.oneTimeListings : []).filter(listing => Number(listing.rowNumber) !== Number(rowNumber))
  }));
  const selectedIndex = items.findIndex(item => text(item.id || item.sourceLineId || item.productId || item.sku) === text(sessionItemId));
  if (selectedIndex < 0) throw Object.assign(new Error('Choose an inventory item from this live session.'), { statusCode: 400 });
  const selectedItem = items[selectedIndex];
  const mode = mappingMode === 'component_from_kit' ? 'component_from_kit' : 'whole_item';
  if (mode === 'component_from_kit' && !text(componentSku)) {
    throw Object.assign(new Error('Enter the component SKU or identifier before linking a kit component.'), { statusCode: 400 });
  }
  const remainingQty = Number(selectedItem.remainingQty ?? selectedItem.reservedQty ?? 0);
  if (!Number.isFinite(remainingQty) || remainingQty <= 0) {
    throw Object.assign(new Error('The selected session item has no remaining reserved inventory.'), { statusCode: 409 });
  }
  const now = new Date().toISOString();
  const listing = {
    id: `csv-row-${Number(rowNumber)}`,
    rowNumber: Number(rowNumber),
    productId: text(selectedRow.productId),
    sellerSku: text(selectedRow.sellerSku),
    productName: text(selectedRow.productName),
    mappingMode: mode,
    componentSku: text(componentSku).slice(0, 160),
    componentTitle: text(componentTitle).slice(0, 255),
    quantityPerSale: 1,
    assignedAt: now,
    assignedBy: text(actor).slice(0, 160) || 'DataPlus user'
  };
  selectedItem.oneTimeListings = [...selectedItem.oneTimeListings, listing];

  const selectedId = text(selectedItem.id || selectedItem.sourceLineId || selectedItem.productId || selectedItem.sku);
  const rows = (reconciliation.rows || []).map(row => Number(row.rowNumber) === Number(rowNumber) ? {
    ...row,
    status: 'matched',
    matchBasis: 'manual_one_time_listing',
    duplicate: false,
    sessionItemId: selectedId,
    sessionSku: text(selectedItem.sku || selectedItem.catalogSku),
    sessionTitle: text(selectedItem.launchTitle || selectedItem.launch?.title || selectedItem.title),
    candidateSkus: []
  } : { ...row });
  const seen = new Set();
  rows.forEach(row => {
    if (row.status !== 'matched' || !row.sessionItemId) return;
    row.duplicate = seen.has(text(row.sessionItemId));
    seen.add(text(row.sessionItemId));
  });
  const identities = items.map(itemIdentity);
  const result = reconciliationSummary(rows, identities);
  return {
    items,
    reconciliation: {
      ...reconciliation,
      rows: rows.slice(0, MAX_STORED_ROWS),
      summary: result.summary,
      missingSessionItems: result.missingSessionItems.slice(0, MAX_STORED_ROWS),
      updatedAt: now,
      updatedBy: listing.assignedBy
    },
    listing
  };
}

function studioProductsWithSessionSkus(session = {}, products = []) {
  const identities = (Array.isArray(session.items) ? session.items : []).map(itemIdentity);
  return (Array.isArray(products) ? products : []).map(product => {
    const row = { productId: text(product.productId || product.id), productName: text(product.title || product.name), sellerSku: '' };
    const { candidates, basis } = rowCandidates(row, identities);
    const matched = candidates.length === 1 ? candidates[0].item : null;
    return {
      ...product,
      sku: matched ? text(matched.sku || matched.catalogSku) : '',
      merchantSku: matched ? text(matched.launch?.merchantSku || matched.merchantSku || matched.manufacturerSku || matched.sku) : '',
      sessionItemId: matched ? text(matched.id || matched.sourceLineId || matched.productId || matched.sku) : '',
      matchStatus: matched ? 'matched' : candidates.length ? 'ambiguous' : 'unmatched',
      matchBasis: matched ? basis : '',
      candidateSkus: candidates.map(candidate => text(candidate.item.sku || candidate.item.catalogSku)).filter(Boolean)
    };
  });
}

module.exports = {
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  assignOneTimeListing,
  csvProductRows,
  parseCsv,
  reconcileLiveSessionCsv,
  studioProductsWithSessionSkus
};
