// Single maintenance process, with one committed checkpoint per bounded batch.
const { parseArgs } = require("node:util");
const { readFileSync, statfsSync } = require("node:fs");
const { createHash } = require("node:crypto");
const { setTimeout: wait } = require("node:timers/promises");
const { Pool } = require("pg");
const { createCatalogRemoteIdConversion } = require("../lib/catalog-remote-id-conversion");

function number(value, fallback, min, max = Number.MAX_SAFE_INTEGER) {
  const n = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw Error("Invalid batch, limit, offset or delay.");
  return n;
}

async function main() {
  const { values } = parseArgs({ options: {
    file: { type: "string" }, sha256: { type: "string" }, lane: { type: "string" },
    after: { type: "string" }, limit: { type: "string" }, rows: { type: "string" },
    "pause-ms": { type: "string" }, apply: { type: "boolean" }, confirm: { type: "string" },
  } });
  const { file, lane, sha256: runId, apply = false } = values;
  if (!process.env.DATABASE_URL || !file || !["upc", "mpn"].includes(lane)) throw Error("Supply DATABASE_URL, --file, --sha256 and --lane upc or mpn.");
  if (apply && values.confirm !== "RECONCILE-DP-REMOTE-IDS") throw Error("Preview first. Apply requires --confirm RECONCILE-DP-REMOTE-IDS.");
  const after = number(values.after, 0, 0), limit = number(values.limit, 0, 0);
  const maxRows = number(values.rows, 300, 120, 500);
  const delay = number(values["pause-ms"], 50, 0, 60000);
  const data = readFileSync(file);
  if (createHash("sha256").update(data).digest("hex") !== runId) throw Error("File does not match reviewed SHA-256.");
  const lines = data.toString("utf8").trimEnd().split("\n");
  if (!lines[0] || after > lines.length) throw Error("Empty file or offset beyond the end.");
  const end = limit ? Math.min(lines.length, after + limit) : lines.length;
  const pool = new Pool({connectionString: process.env.DATABASE_URL, max: 2, application_name: "catalog-remote-id-" + lane});
  const report = { mode: apply ? "apply" : "preview", lane, runId, total: lines.length, after, groups: 0, redirectedMasters: 0, movedMembers: 0, already: 0, skipped: 0 };
  const log = (type, extra = {}) => console.log(JSON.stringify({ type, time: new Date(), ...report, ...extra }));
  const conversion = createCatalogRemoteIdConversion({ pool });
  const guard = await pool.connect();
  try {
    if (apply && !(await guard.query("select pg_try_advisory_lock(hashtext('catalog-remote-id-consolidation')) as ok")).rows[0].ok) {
      throw Error("A catalog consolidation is already running.");
    }
    log("start");
    while (report.after < end) {
      const batch = [];
      let rows = 0;
      for (let i = report.after; i < end; i++) {
        const group = JSON.parse(lines[i]);
        if (rows && rows + group.members.length > maxRows) break;
        rows += group.members.length;
        batch.push(group);
      }
      if (apply) {
        const {bavail, bsize} = statfsSync(file);
        if (bavail * bsize < 6 * 1024 ** 3) throw Error("Free space below 6 GiB. Resume once capacity is restored.");
      }
      const result = await conversion.reconcileReviewed(batch, { apply, runId, lane });
      for (const k of ["groups", "redirectedMasters", "movedMembers", "already"]) report[k] += result[k];
      report.skipped += result.held.length;
      report.after += batch.length;
      log("checkpoint", { held: result.held });
      if (delay && report.after < end) await wait(delay);
    }
    log("summary");
  } finally {
    guard.release(true);
    await pool.end();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
