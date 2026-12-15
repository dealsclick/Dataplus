// Flag possible barcode reuse before a bulk consolidation. A title or part
// fragment is never a join key. Only the planner can propose memberships.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { createInterface } = require("node:readline");

const { reviewReason } = require("../lib/catalog-remote-id-screen");

async function project(filename, type, ids) {
  const map = new Map();
  let finished = false;
  for await (const line of createInterface({input: fs.createReadStream(filename, {highWaterMark: 262144}), crlfDelay: Infinity})) {
    const [kind, id, value] = JSON.parse(line);
    if (kind === type && ids.has(id)) map.set(id, value);
    if (kind === "end") finished = true;
  }
  if (!finished || !map.size) throw Error("Incomplete or incorrect projection " + filename);
  return map;
}

function mainFile(directory, name, expected) {
  const bytes = fs.readFileSync(path.join(directory, name + ".jsonl"));
  if (createHash("sha256").update(bytes).digest("hex") !== expected) throw Error("Unexpected input hash for " + name);
  return bytes.length ? bytes.toString("utf8").trimEnd().split("\n").map(JSON.parse) : [];
}

async function main() {
  const [directory, descriptions, supplierCodes, out, decisionsFile] = process.argv.slice(2);
  if (!out) throw Error("Supply the plan directory, title and supplier projections and a new output directory.");
  const json = file => JSON.parse(fs.readFileSync(file, "utf8"));
  const summary = json(path.join(directory, "summary.json"));
  const confirmation = path.join(directory, "confirmed-mpn.json");
  const inputs = {
    upc: summary.sha256.upc ? mainFile(directory, "upc", summary.sha256.upc) : [],
    mpn: fs.existsSync(confirmation) ? mainFile(directory, "confirmed-mpn", json(confirmation).sha256) : [],
  };
  const ids = new Set();
  for (const groups of Object.values(inputs)) for (const g of groups) for (const [id] of g.members) ids.add(id);
  const suppliers = await project(supplierCodes, "s", ids);
  const titles = await project(descriptions, "t", ids);
  const decisions = decisionsFile ? json(decisionsFile) : {};
  const hold = new Set(decisions.hold || []), completed = new Set(decisions.completedUpcs || []);
  const output = {};
  fs.mkdirSync(out);
  for (const [lane, input] of Object.entries(inputs)) {
    const ready = [], review = [];
    for (const group of input) {
      const reason = hold.has(group.key) ? "operator-review" : reviewReason(group, lane, suppliers, titles);
      if (reason) {
        hold.add(group.key);
        review.push({...group, reason});
      } else if (lane !== "upc" || !completed.has(group.key)) ready.push(group);
    }
    for (const [name, groups] of [[lane,ready],[lane+"-review",review]]) {
      const bytes = groups.map(group => JSON.stringify(group) + "\n").join("");
      fs.writeFileSync(path.join(out, name + ".jsonl"), bytes, {flag:"wx"});
      output[name] = {groups:groups.length, sha256:createHash("sha256").update(bytes).digest("hex")};
    }
  }
  fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(output, null, 2) + "\n", {flag:"wx"});
  console.log(output);
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
