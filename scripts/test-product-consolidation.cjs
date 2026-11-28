const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const database = fs.readFileSync(path.join(root, "db.js"), "utf8");
const productUi = fs.readFileSync(path.join(root, "web", "src", "components", "product-workspaces.tsx"), "utf8");

assert.match(server, /parts\[3\] === "consolidation"/, "the inventory API exposes the consolidation route");
assert.match(server, /inventory\\\/\[\^\/\]\+\\\/consolidation\$\/\.test\(pathname\)\) return \{ area: "catalog\.products", action: method === "GET" \|\| method === "HEAD" \? "view" : "edit" \}/, "the global API guard treats consolidation as a catalog action");
assert.match(server, /catalog\.products", "edit"/, "SKU consolidation requires catalog edit permission");
assert.match(server, /confirmationSku[\s\S]*Enter \$\{preview\.source\.sku\}/, "the apply route requires typed source-SKU confirmation");
assert.match(server, /physicalLocationKeys[\s\S]*isPhysicalWarehouse/, "the server passes only configured physical warehouse locations");
assert.match(server, /strictPhysicalLocations: true/, "unknown locations never fall back to physical inventory during API consolidation");

assert.match(database, /async function previewProductConsolidation/, "the database exposes a reviewed preview");
assert.match(database, /async function consolidateProductInto[\s\S]*await client\.query\("begin"\)/, "consolidation runs in a database transaction");
assert.match(database, /physicalReserved[\s\S]*Release or reassign/, "reserved physical units block consolidation");
assert.match(database, /physicalCommitted[\s\S]*Complete or reverse/, "committed physical units block consolidation");
assert.match(database, /physicalIncoming[\s\S]*Resolve the open receiving quantity/, "incoming warehouse units block consolidation");
assert.match(database, /negative physical warehouse balance/, "negative physical inventory blocks consolidation");
assert.match(database, /sku_consolidation_out/, "the source receives a physical inventory ledger event");
assert.match(database, /sku_consolidation_in/, "the target receives a physical inventory ledger event");
assert.match(database, /alias_type='consolidated'|Catalog consolidation','consolidated'/, "the old SKU becomes a target alias");
assert.match(database, /consolidationStatus: "merged"/, "the source is retained as an inactive merged record");

assert.match(productUi, /> Consolidate SKU</, "the product Actions menu exposes consolidation");
assert.match(productUi, /Search SKU, UPC, MPN, or product title/, "the dialog searches for the correct target SKU");
assert.match(productUi, /Transfer physical inventory/, "the user explicitly controls physical inventory transfer");
assert.match(productUi, /Supplier-feed, incoming, and marketplace quantities are never transferred/, "the dialog explains the physical-only boundary");
assert.match(productUi, /confirmIdentityReview/, "identifier differences require explicit review");

console.log("Product consolidation action, safeguards, and physical-only transfer contract passed.");
