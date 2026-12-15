// Canonical DP identity only. Supplier relationship review uses its own rules.
const PLACEHOLDERS = new Set([
  "na", "none", "null", "unknown", "notapplicable", "tbd", "unbranded", "generic",
  "other", "various", "assorted", "notavailable", "notprovided", "nospecificbrand",
  "nobrand", "notlisted", "unspecified", "notspecified", "nomfr", "manufacturer", "brand",
]);

function maker(value) {
  const name = String(value ?? "").normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
  const test = name.replace(/[^\p{L}\p{N}]/gu, "");
  return !test || /^0+$/.test(test) || PLACEHOLDERS.has(test) ? "" : name;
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

// Hold supplier reuse of a barcode across existing IDs (often size variants).
// A supplier's separate SKUs and an independently mapped listing stay intact.
function reviewReason(group, suppliers) {
  const seen = new Map();
  for (const [id, , dp] of group.members) {
    const supplier = suppliers.get(id)?.toLowerCase().trim();
    if (!supplier) return "unknown-supplier";
    if (seen.has(supplier) && seen.get(supplier) !== dp) return "supplier-reuse";
    seen.set(supplier, dp);
  }
  return "";
}

module.exports = { maker, fallbackGroups, reviewReason };
