// Resolve candidates off the database host. The write path rechecks all evidence in PostgreSQL.
const fs = require("node:fs");
const path = require("node:path");
const { createGunzip } = require("node:zlib");
const { createInterface } = require("node:readline");
const { createHash } = require("node:crypto");
const { identifiersFor, MAX_GROUP_ROWS } = require("../lib/catalog-remote-id-conversion");

const { fallbackGroups, reviewReason } = require("../lib/catalog-remote-id-screen");

function indexRows({ hold = new Set() } = {}) {
  let aliases;
  const products = new Map(), masters = new Map(), mapped = new Set(), reviewed = new Set();
  const stats = { products: 0, activeIds: 0, memberships: 0, orphanMembers: 0, validUpc: 0,
    invalidBarcode: 0, mpnOnly: 0, noKey: 0, unassigned: 0, alreadyGrouped: 0, review: {}, ready: {} };
  function add([kind, id, a, b, c, brand, manufacturer, supplier, vendorSku, uom, quantity]) {
    if (stats.finished) throw Error("Unexpected data after end of snapshot.");
    if (kind === "start") { stats.started = id; return; }
    if (kind === "registry") { aliases = new Map(); return; }
    if (kind === "alias") { aliases.set(id, a); return; }
    if (kind === "phase" || kind === "e") return;
    if (kind === "end") { stats.finished = id; return; }
    if (kind === "s") { mapped.add(id); return; }
    if (kind === "r") {
      if (b !== "approved") { reviewed.add(id); reviewed.add(a); }
      return;
    }
    if (kind === "p") {
      if (supplier === undefined) throw Error("Refresh the snapshot with brand, manufacturer and supplier data.");
      const { upc, mpn, brand: label, manufacturer: maker } = identifiersFor({barcode: b, mfr_part_number: c, brand, manufacturer}, undefined, aliases);
      stats[upc ? "validUpc" : String(b ?? "").trim() ? "invalidBarcode" : mpn ? "mpnOnly" : "noKey"]++;
      stats.products++;
      products.set(id, { id, sku: a, upc, mpn, part: c, brand: label, manufacturer: maker,
        supplier, vendorSku, uom, quantity, master: null, primary: false, flag: 0 });
    } else if (kind === "g") {
      stats.activeIds += b;
      masters.set(id, { dp: a, active: !!b, mapped: mapped.has(id), count: 0, primaries: 0 });
    } else if (kind === "m") {
      stats.memberships++;
      const master = masters.get(a), row = products.get(id);
      if (!master) throw Error("Missing Remote ID in snapshot.");
      master.count++;
      master.primaries += b;
      if (!row) { stats.orphanMembers++; return; }
      if (row.master) throw Error("Duplicate product membership in snapshot.");
      row.master = master;
      row.primary = !!b;
      row.flag = c;
    } else throw Error("Unexpected snapshot record.");
  }

  function finish(emit) {
    if (!stats.started || !stats.finished || !stats.products || products.size !== stats.products || !stats.activeIds) {
      throw Error("Incomplete catalog snapshot.");
    }
    // Store the common singleton inline. Only missing barcodes need a reverse MPN index.
    const byUpc = new Map(), fallback = new Map();
    function insert(key, row) {
      const value = byUpc.get(key);
      if (!value) byUpc.set(key, row);
      else if (Array.isArray(value)) value.push(row);
      else byUpc.set(key, [value, row]);
    }
    for (const row of products.values()) {
      if (!row.master) { stats.unassigned++; emit("unassigned", { productId: row.id, sku: row.sku }); }
      if (row.upc) insert(row.upc, row);
      else if (row.mpn) {
        if (!fallback.has(row.mpn)) fallback.set(row.mpn, []);
        fallback.get(row.mpn).push(row);
      }
    }
    for (const row of products.values()) {
      if (!row.upc || !row.mpn) continue;
      const f = fallback.get(row.mpn);
      if (f) f.push(row);
    }
    function consider(key, rows, reason = "") {
      if (rows.length < 2 && !reason) return;
      const ids = [...new Set(rows.map(r => r.master).filter(Boolean))];
      if (!reason && ids.length === 1 && rows.every(r => r.master)) { stats.alreadyGrouped++; return; }
      const linked = ids.filter(m => m.mapped);
      if (!reason) {
        if (rows.length > MAX_GROUP_ROWS) reason = "identifier-group-too-large";
        else if (rows.some(r => !r.master)) reason = "unassigned-product";
        else if (rows.some(r => r.flag || reviewed.has(r.id))) reason = "prior-review-or-manual";
        else if (ids.some(m => !m.active || m.primaries !== 1)) reason = "membership-status";
        else if (ids.reduce((n, m) => n + m.count, 0) !== rows.length) reason = "incomplete-master";
        else if (linked.length > 1) reason = "multiple-mapped-masters";
      }
      const members = rows.map(r => [r.id, r.sku, r.master?.dp || "", r.primary, r.upc, r.mpn, r.brand, r.manufacturer]);
      if (!reason) reason = hold.has(key) ? "operator-review" : reviewReason({members}, new Map(rows.map(r => [r.id, r])));
      if (reason) {
        stats.review[reason] = (stats.review[reason] || 0) + 1;
        emit("review", { key, reason, members });
        return;
      }
      const winner = linked[0] || ids.reduce((a,b) => BigInt(a.dp.slice(2)) < BigInt(b.dp.slice(2)) ? a : b);
      const lane = rows.every(r => r.upc) ? "upc" : "mpn";
      const counts = stats.ready[lane] ||= { groups: 0, redirects: 0, moves: 0, skus: 0, linked: 0 };
      counts.groups++;
      counts.redirects += ids.length - 1;
      counts.moves += rows.filter(r => r.master !== winner).length;
      counts.skus += rows.length;
      counts.linked += linked.length;
      emit(lane, { key, keep: winner.dp, members });
      return winner;
    }
    for (const [mpn, rows] of fallback) {
      if (rows.length < 2) continue;
      for (const match of fallbackGroups(mpn, rows, MAX_GROUP_ROWS)) {
        if (match.upc) for (const row of match.rows) insert(match.upc, row);
        else consider(match.key, match.rows, match.reason);
      }
    }
    for (const [upc, rows] of byUpc) {
      if (!Array.isArray(rows)) continue;
      const key = "upc:" + upc;
      // Finish the direct UPC matches independently. Project their post-merge
      // IDs into the second pass so a held MPN can never block a valid UPC.
      const direct = rows.filter(r => r.upc);
      if (direct.length < rows.length && new Set(direct.map(r => r.master)).size > 1) {
        const winner = consider(key, direct);
        if (!winner) continue;
        for (const row of direct) {
          if (row.master === winner) continue;
          row.master = winner;
          row.primary = false;
          winner.count++;
        }
      }
      consider(key, rows);
    }
    return stats;
  }
  return { add, finish };
}

async function main() {
  const [snapshot, directory, decisions] = process.argv.slice(2);
  if (!snapshot || !directory) throw Error("Supply the snapshot file and a new output directory.");
  const index = indexRows({ hold: new Set(decisions ? JSON.parse(fs.readFileSync(decisions, "utf8")).hold : []) });
  const input = fs.createReadStream(snapshot, { highWaterMark: 256 * 1024 });
  const stream = snapshot.endsWith(".gz") ? input.pipe(createGunzip()) : input;
  if (stream !== input) input.on("error", error => stream.destroy(error));
  let count = 0;
  const lines = createInterface({input: stream, crlfDelay: Infinity});
  try {
    for await (const line of lines) {
      index.add(JSON.parse(line));
      if (++count % 5000000 === 0) console.error("Processed records", count);
    }
  } finally {
    lines.close();
    input.destroy();
    stream.destroy();
  }
  fs.mkdirSync(directory);
  const files = {};
  try {
    const stats = index.finish((lane, group) => {
      const file = files[lane] ||= { fd: fs.openSync(path.join(directory, lane + ".jsonl"), "wx"), hash: createHash("sha256") };
      const line = JSON.stringify(group) + "\n";
      file.hash.update(line);
      fs.writeSync(file.fd, line);
    });
    stats.sha256 = Object.fromEntries(Object.entries(files).map(([name, file]) => [name, file.hash.digest("hex")]));
    fs.writeFileSync(path.join(directory, "summary.json"), JSON.stringify(stats, null, 2) + "\n", { flag: "wx" });
    console.log(JSON.stringify(stats, null, 2));
  } finally {
    for (const file of Object.values(files)) fs.closeSync(file.fd);
  }
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { indexRows };
