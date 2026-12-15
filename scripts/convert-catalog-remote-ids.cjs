const { parseArgs } = require("node:util");
const postgres = require("../db");
const { normalizeMpn } = require("../lib/catalog-master-products");
const { createCatalogRemoteIdConversion } = require("../lib/catalog-remote-id-conversion");

function numberOption(value, format) {
  if (value === undefined) return;
  if (!/^\d+$/.test(value)) throw new Error(format + " must be a positive whole number.");
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 1) throw new Error(format + " must be a positive whole number.");
  return result;
}

async function main() {
  const { values } = parseArgs({ options: {
    apply: { type: "boolean" },
    confirm: { type: "string" },
    limit: { type: "string" },
    "batch-size": { type: "string" },
    after: { type: "string" },
    through: { type: "string" },
    "archived-only": { type: "boolean" },
    "active-only": { type: "boolean" },
    "unassigned-only": { type: "boolean" },
    "reconcile-existing": { type: "boolean" },
    sku: { type: "string", multiple: true },
  } });
  if (!postgres.isPostgresEnabled()) throw new Error("DATABASE_URL is required for the DP Remote ID conversion.");
  const confirmation = values["reconcile-existing"] ? "RECONCILE-DP-REMOTE-IDS" : "CONVERT-DP-REMOTE-IDS";
  if (values.apply && values.confirm !== confirmation) {
    throw new Error(`Apply requires --confirm ${confirmation}. Run without --apply for the read-only preview.`);
  }
  const skus = [...new Set((values.sku || []).map(sku => sku.trim()).filter(Boolean))];
  if (values.sku && !skus.length) throw new Error("Enter a source SKU after --sku.");
  const conversion = createCatalogRemoteIdConversion({ pool: postgres.getPool(), normalizeMpn });
  const result = await conversion.run({
    apply: Boolean(values.apply),
    limit: numberOption(values.limit, "--limit"),
    batchSize: numberOption(values["batch-size"], "--batch-size"),
    after: values.after,
    through: values.through,
    archivedOnly: Boolean(values["archived-only"]),
    activeOnly: Boolean(values["active-only"]),
    unassignedOnly: Boolean(values["unassigned-only"]),
    reconcileExisting: Boolean(values["reconcile-existing"]),
    skus,
    onBatch: batch => console.log(JSON.stringify({ type: "batch", mode: values.apply ? "apply" : "preview", ...batch })),
  });
  console.log(JSON.stringify({ type: "summary", mode: values.apply ? "apply" : "preview", ...result }));
}

main()
  .catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => postgres.closePool());
