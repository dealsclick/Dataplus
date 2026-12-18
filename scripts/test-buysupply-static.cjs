"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../web/public/BS");
const textExtensions = new Set([".html", ".css", ".js", ".json", ".md", ".txt", ".csv", ".yaml", ".yml", ".svg"]);
const assetExtensions = "html|css|js|json|md|txt|csv|ya?ml|svg|png|jpe?g|webp|gif|webmanifest";

function filesIn(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? filesIn(file) : [file];
  });
}

function localReference(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.includes("${") || /^(?:https?:|data:|mailto:|tel:|javascript:|#|\/\/)/i.test(raw)) return "";
  const clean = raw.split("#")[0].split("?")[0];
  if (!clean || clean.startsWith("/api/")) return "";
  if (!new RegExp(`\\.(?:${assetExtensions})$`, "i").test(clean)) return "";
  return clean;
}

const files = filesIn(root);
const relativeFiles = files.map((file) => path.relative(root, file).replaceAll("\\", "/"));
const exactFiles = new Set(relativeFiles);
const lowerFiles = new Map(relativeFiles.map((file) => [file.toLowerCase(), file]));
const failures = [];

assert.ok(exactFiles.has("index.html"), "BuySupply homepage is missing.");
assert.ok(relativeFiles.filter((file) => file.endsWith(".html")).length >= 50, "Expected the complete Mockup V3 page set.");
for (const excluded of ["shipping-server.js", "package.json", "README.md", ".env", ".env.example"]) {
  assert.equal(exactFiles.has(excluded), false, `${excluded} must not be published.`);
}
assert.equal(relativeFiles.some((file) => file.startsWith("assets/qa/")), false, "QA screenshots must not be published.");

for (const file of files.filter((entry) => textExtensions.has(path.extname(entry).toLowerCase()))) {
  const content = fs.readFileSync(file, "utf8");
  const relativeSource = path.relative(root, file).replaceAll("\\", "/");
  if (/dps_live_[A-Za-z0-9_-]+/.test(content)) failures.push(`${relativeSource}: contains a shipping API key`);
  if (/127\.0\.0\.1|localhost|file:\/\/\/|C:\\Users/i.test(content)) failures.push(`${relativeSource}: contains a local-only path`);
  if (content.includes("\u2014")) failures.push(`${relativeSource}: contains a disallowed em dash`);
  const matches = [
    ...content.matchAll(/(?:src|href)=["']([^"']+)["']/gi),
    ...content.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi),
    ...content.matchAll(new RegExp(`["']((?:assets|vendor)\\/[^"']+\\.(?:${assetExtensions})(?:[?#][^"']*)?)["']`, "gi"))
  ];
  for (const match of matches) {
    const reference = localReference(match[1]);
    if (!reference) continue;
    const expected = reference.startsWith("/BS/")
      ? reference.slice(4)
      : path.posix.normalize(path.posix.join(path.posix.dirname(relativeSource), reference));
    if (expected.startsWith("../") || expected.startsWith("/")) {
      failures.push(`${relativeSource}: path escapes /BS/: ${reference}`);
      continue;
    }
    const actual = lowerFiles.get(expected.toLowerCase());
    if (!actual) failures.push(`${relativeSource}: missing ${expected}`);
    else if (actual !== expected) failures.push(`${relativeSource}: case mismatch ${expected} -> ${actual}`);
  }
}

const checkoutScript = fs.readFileSync(path.join(root, "v3-checkout.js"), "utf8");
const checkoutPage = fs.readFileSync(path.join(root, "checkout.html"), "utf8");
assert.match(checkoutScript, /fetch\("\/api\/bs\/shipping\/rates"/);
assert.doesNotMatch(checkoutScript, /fetch\("\/api\/shipping\/rates"/);
assert.match(checkoutScript, /items: cart\.map/);
assert.doesNotMatch(checkoutScript, /packageWeight|packageLength|packageWidth|packageHeight|dimensionUnit|weightUnit/);
assert.doesNotMatch(checkoutPage, /packageWeight|packageLength|packageWidth|packageHeight|dimensionUnit|weightUnit/);
assert.deepEqual(failures, []);
console.log(`BuySupply static tests passed for ${files.length} published files.`);
