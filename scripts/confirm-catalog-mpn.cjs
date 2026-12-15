// Read the MPN candidates separately. This pass never proposes a match from a title.
const fs = require("node:fs");
const path = require("node:path");
const { createInterface } = require("node:readline");
const { createHash } = require("node:crypto");
const { descriptionProof } = require("../lib/catalog-remote-id-conversion");

async function main() {
  const [directory, descriptions] = process.argv.slice(2);
  const candidates = fs.readFileSync(path.join(directory, "mpn.jsonl"));
  const expected = JSON.parse(fs.readFileSync(path.join(directory, "summary.json"))).sha256.mpn;
  if (createHash("sha256").update(candidates).digest("hex") !== expected) throw Error("MPN preview has changed.");
  const groups = candidates.toString("utf8").trimEnd().split("\n").map(JSON.parse);
  const evidence = new Map();
  for (const g of groups) for (const [id] of g.members) evidence.set(id, "");
  let finished = false;
  for await (const line of createInterface({input: fs.createReadStream(descriptions), crlfDelay: Infinity})) {
    const [type, id, title] = JSON.parse(line);
    if (type === "end") finished = true;
    if (type === "t" && evidence.has(id)) evidence.set(id, descriptionProof(title));
  }
  if (!finished) throw Error("Incomplete title snapshot.");
  const result = { groups: 0, moves: 0, redirects: 0, held: 0 };
  const hash = createHash("sha256");
  const out = fs.openSync(path.join(directory, "confirmed-mpn.jsonl"), "wx");
  const review = fs.openSync(path.join(directory, "review-mpn.jsonl"), "wx");
  try {
    for (const group of groups) {
      const proof = evidence.get(group.members[0][0]);
      if (!proof || group.members.some(([id]) => evidence.get(id) !== proof)) {
        result.held++;
        fs.writeSync(review, JSON.stringify({...group, reason: "unconfirmed-mpn"}) + "\n");
        continue;
      }
      const line = JSON.stringify({...group, proof}) + "\n";
      hash.update(line);
      fs.writeSync(out, line);
      result.groups++;
      result.moves += group.members.filter(m => m[2] !== group.keep).length;
      result.redirects += new Set(group.members.map(m => m[2])).size - 1;
    }
  } finally {
    fs.closeSync(out);
    fs.closeSync(review);
  }
  result.sha256 = hash.digest("hex");
  fs.writeFileSync(path.join(directory, "confirmed-mpn.json"), JSON.stringify(result, null, 2) + "\n", {flag:"wx"});
  console.log(result);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
