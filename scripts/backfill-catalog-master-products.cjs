const postgres = require("../db");
const { createCatalogMasterService } = require("../lib/catalog-master-products");
const { LEGACY_TENANT } = require("../lib/company-workspaces");

function option(name, fallback = "") {
  const index = process.argv.indexOf(name);
  return index >= 0 ? String(process.argv[index + 1] || "") : fallback;
}

async function main() {
  if (!postgres.isPostgresEnabled()) throw new Error("DATABASE_URL is required. The master catalog has no JSON-file fallback.");
  const apply = process.argv.includes("--apply");
  if (apply && option("--confirm") !== "CREATE-DP-MASTERS") {
    throw new Error("Apply requires --confirm CREATE-DP-MASTERS. Run without --apply first to preview the count.");
  }
  const limit = Math.max(0, Number(option("--limit", "0")) || 0);
  const batchSize = Math.max(1, Math.min(1000, Number(option("--batch-size", "500")) || 500));
  const tenantId = LEGACY_TENANT;
  await postgres.initRelationalSchema();
  const service = createCatalogMasterService({ getPool: () => postgres.getPool() });
  const result = await service.backfill(tenantId, { apply, limit, batchSize });
  console.log(JSON.stringify({ tenantId, mode: apply ? "apply" : "preview", ...result }, null, 2));
}

main()
  .catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => postgres.closePool());
