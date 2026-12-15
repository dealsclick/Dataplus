// Only for a disposable local database. One intentionally stale test session is terminated.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { Client } = require("pg");

const connectionString = process.env.DATAPLUS_TEST_DATABASE_URL;
const url = new URL(connectionString);
assert(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && url.pathname.endsWith("_backup_guard_test") && !url.search);
process.env.DATABASE_URL = connectionString;
delete process.env.DATAPLUS_DOCKER;
const db = require("../db");
const owner = "dataplus-supplier-coverage-rebuild";

async function run() {
  const sessions = [];
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "backup-guard-"));
  async function session(application, lock = false) {
    const client = new Client({ connectionString, application_name: application });
    client.on("error", error => { client.disconnectError = error; });
    await client.connect();
    sessions.push(client);
    if (lock) await client.query("select pg_advisory_lock(hashtext($1))", [owner]);
    await client.query("begin");
    return client;
  }
  try {
    await db.initRelationalSchema();
    const backup = await session("pg_dump");
    const oldImport = await session("dataplus-import");
    const unowned = await session(owner);
    const rebuild = await session(owner, true);
    await backup.query("COPY public.supplier_coverage_link_stage TO STDOUT");
    for (const client of [oldImport, unowned, rebuild]) {
      await client.query("select 1 from public.supplier_coverage_vendor_identity_stage limit 1");
    }
    const options = { minimumAgeMinutes: 1 };
    assert.equal((await db.terminateStaleSupplierCoverageQueries(options)).terminated, 0);
    console.log("Waiting one minute to exercise the actual minimum session age.");
    await wait(61000);
    const recovery = await db.terminateStaleSupplierCoverageQueries(options);
    assert.deepEqual(recovery.pids, [rebuild.processID]);
    for (const client of [backup, oldImport, unowned]) {
      assert.equal((await client.query("select 42 as result")).rows[0].result, 42);
      await client.query("rollback");
    }
    console.log("Stale rebuild recovered. Backup, import and unowned queries survived.");
    const prior = path.join(dir, "dataplus-postgres-prior");
    await fs.mkdir(prior);
    await fs.writeFile(path.join(prior, "manifest.json"), "{}");
    await assert.rejects(db.createPostgresBackup({ outputDir: dir, isCanceled: () => true }), /canceled/);
    assert.deepEqual(await fs.readdir(dir), [path.basename(prior)]);
    const completed = await db.createPostgresBackup({ outputDir: dir });
    assert.ok(JSON.parse(await fs.readFile(completed.manifestPath, "utf8")).tables.length);
    assert.equal((await fs.readdir(dir)).length, 2);
    console.log("Canceled app backup cleaned up. Completed and prior backups retained.");
  } finally {
    await Promise.all(sessions.map(client => client.end().catch(() => {})));
    await db.closePool();
    await fs.rm(dir, { recursive: true, force: true });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
