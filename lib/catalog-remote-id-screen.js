// Only for screening existing groups before a bulk run. Never use a
// description, brand, or part fragment as a standalone product identity.
const commonWords = new Set(("for with and the pack kit case set black white red heavy duty steel size each piece poly " +
  "new long type medium large standard pkg inch pair blue gray green small safety super box").split(" "));

function words(value) {
  return (String(value || "").toLowerCase().match(/[a-z]{3,}/g) || [])
    .map(word => word.replace(/s$/, "")).filter(word => !commonWords.has(word));
}

function reviewReason(group, lane, suppliers, titles) {
  const seen = new Map();
  for (const [id, , dp] of group.members) {
    const supplier = suppliers.get(id)?.toLowerCase().trim();
    if (!supplier) continue;
    if (seen.has(supplier) && seen.get(supplier) !== dp) return "supplier-reuse";
    seen.set(supplier, dp);
  }
  if (group.members.some(m => !suppliers.get(m[0]))) return "unknown-supplier";
  if (lane !== "upc") return "";

  // Different supplier prefixes and different MPNs are expected. Flag a
  // disconnected description for review, without splitting an existing DP.
  function compatible(a, b) {
    const s = a[5], t = b[5];
    if (s && t && (s === t || (s.length >= 4 && t.endsWith(s)) || (t.length >= 4 && s.endsWith(t)))) return true;
    const other = words(titles.get(b[0]));
    return words(titles.get(a[0])).some(word => other.includes(word));
  }
  const connected = new Set([group.keep]);
  const count = new Set(group.members.map(m => m[2])).size;
  while (connected.size < count) {
    const previous = connected.size;
    for (const m of group.members) {
      if (!connected.has(m[2]) && group.members.some(n => connected.has(n[2]) && compatible(n,m))) connected.add(m[2]);
    }
    if (previous === connected.size) return "inconsistent-descriptions";
  }
  // Sign text/material variants frequently have near-identical generic titles.
  if (group.members.some(m => /\bsigns?\b/i.test(titles.get(m[0]) || "")) &&
      new Set(group.members.map(m => m[5])).size > 1 &&
      group.members.some(m => !group.members.some(n => n[2] !== m[2] && m[5].length >= 4 &&
        (m[5].endsWith(n[5]) || n[5].endsWith(m[5]))))) return "possible-sign-variants";
  return "";
}

module.exports = { reviewReason };
