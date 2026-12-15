const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Pool } = require("pg");
const aliases = require("../lib/catalog-brand-aliases");

test("duplicate suggestions are separate from matching and ignore product titles and generic brands", () => {
  const data = [{ brand: "Example Tools", count: 4 }, { brand: "Example Tools, Inc.", count: 3 },
    { brand: "ET", count: 2 }, { brand: "Generic", count: 1 }, { brand: "generic inc", count: 4 }];
  const registry = aliases.registry();
  const rows = aliases.directory(data, [], registry);
  const matches = aliases.suggestions(rows, new Set());
  assert.deepEqual(matches.map(x => x.second), ["Example Tools, Inc.", "ET"]);
  assert.equal(registry.resolve("ET"), "ET");
  assert.throws(() => aliases.planChange({ action: "merge", master: "Test", sources: ["N/A"] }, [], [], registry));
  assert.throws(() => aliases.planChange({ action: "merge", master: "Test", sources: [" TEST "] }, [], [], registry));
});

const connectionString = process.env.BRAND_TEST_DATABASE_URL;
test("brand previews are operator-bound, flatten aliases, preserve source data and keep rejections", { skip: !connectionString }, async () => {
  const url = new URL(connectionString);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && url.pathname.endsWith("_test"));
  const schema = "brand_alias_test_" + process.pid;
  const pool = new Pool({ connectionString, options: "-c search_path=" + schema });
  await pool.query("create schema " + schema);
  try {
    await aliases.ensureBrandAliases(pool);
    await aliases.ensureBrandAliases(pool);
    await pool.query(`create table products (brand text);
      insert into products values ('GE'),('general electric'),('LBF'),('Long Brand Factory'),
        ('long brand factory'),('Sample Ltd'),('Sample'),('Sample'),('Another'),('Generic'),(null)`);
    const service = aliases.createBrandService(pool);
    const profiles = [{ name: "Long Brand Factory", id: "factory" }];
    const run = (op, body, user = "one") => service.change(op, body, profiles, user);
    const data = await service.list(profiles);
    assert.equal(data.rows.find(r => r.name === "General Electric").count, 2);
    const suggestion = data.suggestions.find(s => s.second === "Sample Ltd");
    assert.ok(suggestion);
    await run("reject", suggestion);
    assert.equal((await aliases.createBrandService(pool).list(profiles)).suggestions.some(s => s.second === "Sample Ltd"), false);
    const preview = await run("preview", { action:"merge", master:"Long Brand Factory", sources:["LBF","Future Brand"] });
    assert.equal(preview.resultCount, 3);
    assert.equal(preview.count, 1);
    await assert.rejects(run("apply", preview, "another"), { status: 409 });
    await assert.rejects(run("apply", { ...preview, sources: ["Another"] }), { status: 409 });
    await run("apply", preview);
    await assert.rejects(run("apply", preview), { status: 409 });
    await assert.rejects(run("preview", { action:"merge", master:"LBF", sources:["Long Brand Factory"] }), { status: 409 });
    const replace = await run("preview", { action:"merge", master:"Another", sources:["Long Brand Factory"] });
    assert.equal(replace.affected.length, 3);
    assert.equal(replace.resultCount, 4);
    await run("apply", replace);
    const registry = await aliases.readRegistry(pool);
    assert.equal(registry.resolve("  Lbf "), "Another");
    assert.equal(registry.resolve("Future  Brand"), "Another");
    assert.deepEqual(registry.expand(["LBF"]).sort(), ["another","future brand","lbf","long brand factory"]);
    assert.equal((await pool.query("select count(*)::int as n from products where brand='LBF'")).rows[0].n, 1);
    const remove = await run("preview", { action:"remove", master:"General Electric", sources:["GE"] });
    await run("apply", remove);
    await aliases.ensureBrandAliases(pool);
    assert.equal((await aliases.readRegistry(pool)).resolve("GE"), "GE");
    assert.equal((await pool.query("select count(*)::int as n from catalog_brand_decisions")).rows[0].n, 5);
  } finally {
    await pool.query("drop schema " + schema + " cascade");
    await pool.end();
  }
});
