// Canonical DP identity only. Supplier relationship review uses its own rules.
const PLACEHOLDERS = new Set([
  "na", "none", "null", "unknown", "notapplicable", "tbd", "unbranded", "generic",
  "other", "various", "assorted", "notavailable", "notprovided", "nospecificbrand",
  "nobrand", "notlisted", "unspecified", "notspecified", "nomfr", "manufacturer", "brand",
]);

// Older snapshots and uninitialized standalone converters predate the alias registry.
const DEFAULT_ALIASES = new Map([["ge", "general electric"]]);
function brandKey(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
}

function maker(value, aliases = DEFAULT_ALIASES) {
  const name = brandKey(value);
  const test = name.replace(/[^\p{L}\p{N}]/gu, "");
  if (!test || /^0+$/.test(test) || PLACEHOLDERS.has(test)) return "";
  return aliases.get(name) ?? name;
}

function qualifiers(row) {
  return [row.brand && "brand:" + row.brand, row.manufacturer && "manufacturer:" + row.manufacturer].filter(Boolean);
}

// Each input bucket has exactly one normalized MPN. Different brand and
// manufacturer names never match across fields. A chain of partial matches
// must not bridge two products without a common identifier.
function fallbackGroups(mpn, rows, maxRows) {
  const missing = rows.filter(r => !r.upc && r.mpn && (r.brand || r.manufacturer));
  if (!missing.length) return [];
  if (rows.length > maxRows) return [{ key: "mpn:" + mpn, rows: missing, reason: "identifier-group-too-large" }];
  const links = new Map();
  for (const row of rows) {
    if (row.mpn !== mpn) continue;
    for (const key of qualifiers(row)) {
      if (!links.has(key)) links.set(key, { upcs: new Set(), missing: [] });
      if (row.upc) links.get(key).upcs.add(row.upc);
      else links.get(key).missing.push(row);
    }
  }
  const remaining = new Set(missing);
  const groups = [];
  for (const seed of missing) {
    if (!remaining.delete(seed)) continue;
    const component = [seed], keys = new Set(), upcs = new Set();
    let common = qualifiers(seed);
    for (const row of component) {
      const options = qualifiers(row);
      common = common.filter(key => options.includes(key));
      for (const key of options) {
        if (keys.has(key)) continue;
        keys.add(key);
        const link = links.get(key);
        for (const value of link.upcs) upcs.add(value);
        for (const next of link.missing) if (remaining.delete(next)) component.push(next);
      }
    }
    const upc = upcs.size === 1 ? [...upcs][0] : "";
    const basis = new Map();
    for (const row of component) {
      const match = upc ? qualifiers(row).find(key => links.get(key).upcs.has(upc)) : common[0];
      if (match) basis.set(row.id, match.startsWith("brand:") ? "mpn-brand" : "mpn-manufacturer");
    }
    const reason = upcs.size > 1 || basis.size !== component.length ? "ambiguous-mpn" : "";
    const key = !reason && upc ? "upc:" + upc : "mpn:" + mpn + "|" + (common[0] || [...keys].sort()[0]);
    groups.push({ key, rows: component, upc: reason ? "" : upc, reason, basis });
  }
  return groups;
}

// One supplier's model number can cover a whole size range. A second
// source record for the same vendor SKU is stronger evidence of duplication.
function vendorConflict(rows) {
  const key = value => String(value ?? "").trim().toLowerCase();
  const vendor = key(rows[0].vendorSku);
  if (!vendor || rows.some(row => key(row.vendorSku) !== vendor)) return "supplier-sku-conflict";
  for (const field of ["uom", "quantity"]) {
    if (new Set(rows.map(row => key(row[field])).filter(Boolean)).size > 1) return "supplier-unit-conflict";
  }
  return "";
}

// A supplier may have several SKUs for one product. Compare only that
// supplier's rows when checking for identifier reuse across existing IDs.
function reviewReason(group, sources) {
  const bySupplier = new Map();
  for (const [id, sku, dp, primary, upc, mpn, brand, manufacturer] of group.members) {
    const source = sources.get(id);
    const supplier = source?.supplier?.toLowerCase().trim();
    if (!supplier) return "unknown-supplier";
    if (!bySupplier.has(supplier)) bySupplier.set(supplier, []);
    const part = String(source.part ?? "").trim().toLowerCase();
    const { vendorSku, uom, quantity } = source;
    bySupplier.get(supplier).push({ dp, part, mpn, brand, manufacturer, vendorSku, uom, quantity });
  }
  for (const rows of bySupplier.values()) {
    const [first] = rows;
    if (rows.every(r => r.dp === first.dp)) continue;
    const shared = field => first[field] && rows.every(r => r[field] === first[field]);
    if (!shared("mpn")) return "supplier-part-conflict";
    // Keep punctuation significant for reused supplier identifiers. Model
    // numbers such as 25-300-30/0-MIP and 25-300-300-MIP collapse otherwise.
    if (!shared("part")) return "supplier-format-conflict";
    if (!shared("brand") && !shared("manufacturer")) return "supplier-maker-conflict";
    const conflict = vendorConflict(rows);
    if (conflict) return conflict;
  }
  return "";
}

module.exports = { maker, brandKey, fallbackGroups, reviewReason, vendorConflict };
