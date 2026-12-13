const fs = require("node:fs/promises");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { Pool } = require("pg");
const { previewLiveListings, applyLiveListings } = require("../lib/catalog-live-listing-mapping");

async function loadSnapshot(directory) {
  const summary = JSON.parse(await fs.readFile(path.join(directory, "summary.json"), "utf8"));
  const listings = [];
  for (const { channel, accountId, variants } of summary) {
    if (!["shopify", "ebay", "temu"].includes(channel) || !/^[\w-]+$/.test(accountId) || !Number.isSafeInteger(variants)) {
      throw new Error("The snapshot manifest has an invalid channel or account.");
    }
    const file = channel === "temu" ? `temu-${accountId}.ndjson` : `${channel}.ndjson`;
    const content = await fs.readFile(path.join(directory, file), "utf8");
    const rows = content.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
    if (rows.length !== variants || rows.some(row => row.channel !== channel || row.accountId !== accountId || typeof row.merchantSku !== "string")) {
      throw new Error("The listing file does not match its snapshot manifest.");
    }
    listings.push(...rows);
  }
  const priceFile = await fs.readFile(path.join(directory, "temu-prices.json"), "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
    return "[]";
  });
  const temuAccounts = new Set(listings.filter(row => row.channel === "temu").map(row => row.accountId));
  const prices = new Map(JSON.parse(priceFile).map(row => [`${row.accountId || (temuAccounts.size === 1 ? [...temuAccounts][0] : "")}:${row.goodsId}:${row.sellerSkuId}`, row]));
  for (const row of listings) {
    if (row.channel !== "temu") continue;
    const price = prices.get(`${row.accountId}:${row.productId}:${row.sellerSkuId}`);
    if (price) Object.assign(row, { price: price.price, currency: price.currency });
  }
  return listings;
}

async function main() {
  const { values } = parseArgs({ options: {
    snapshot: { type: "string" }, apply: { type: "boolean" }, "sample-per-account": { type: "string" },
  } });
  if (!values.snapshot || !process.env.DATABASE_URL) throw new Error("Set DATABASE_URL and pass --snapshot with a completed live-listing scan directory.");
  const sampleSize = values["sample-per-account"] === undefined ? null : Number(values["sample-per-account"]);
  if (sampleSize !== null && (!Number.isSafeInteger(sampleSize) || sampleSize < 1)) throw new Error("Use a positive whole number for --sample-per-account.");
  const mode = values.apply ? sampleSize ? "sample" : "apply" : "preview";
  const directory = path.resolve(values.snapshot);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, statement_timeout: 30000, max: 2 });
  try {
    const listings = await loadSnapshot(directory);
    const report = await previewLiveListings(pool, listings);
    const accounts = {};
    for (const row of report) {
      const totals = accounts[row.accountId] ??= { channel: row.channel, reasons: {} };
      totals.reasons[row.reason] = (totals.reasons[row.reason] || 0) + 1;
    }
    const reportPath = path.join(directory, `mapping-${mode}-${new Date().toISOString().replace(/:/g, "-")}.ndjson`);
    await fs.writeFile(reportPath, report.map(row => JSON.stringify(row)).join("\n") + "\n", { mode: 0o600, flag: "wx" });
    console.log(JSON.stringify({ mode, accounts, reportPath }));
    if (values.apply) {
      const sampled = new Map();
      const selected = sampleSize === null ? report : report.filter(row => {
        if (!["ready", "already_live"].includes(row.reason) || (sampled.get(row.accountId) || 0) >= sampleSize) return false;
        sampled.set(row.accountId, (sampled.get(row.accountId) || 0) + 1);
        return true;
      });
      const results = await applyLiveListings(pool, selected, totals => {
        if ((totals.ready + totals.existing) % 3000 === 0) console.log(JSON.stringify({ type: "progress", ...totals }));
      });
      console.log(JSON.stringify({ type: "applied", mode, results }));
    }
  } finally {
    await pool.end();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
