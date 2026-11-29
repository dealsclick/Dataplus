const assert = require("node:assert/strict");
const { barcodeIdentityKeys, barcodeLookupForms, hasValidGs1CheckDigit } = require("../lib/barcode-identifiers");

const gtin14 = "00045242468850";
const upc12 = "045242468850";
const missingCheckDigit = "04524246885";
const missingLeadingZeroAndCheckDigit = "4524246885";

assert.equal(hasValidGs1CheckDigit(upc12), true);
for (const value of [gtin14, upc12, missingCheckDigit, missingLeadingZeroAndCheckDigit]) {
  const keys = new Set(barcodeIdentityKeys(value));
  assert.equal(keys.has(upc12), true, `${value} resolves to the canonical UPC-A`);
  assert.equal(keys.has(gtin14), true, `${value} resolves to the canonical GTIN-14`);
}
assert.deepEqual(barcodeLookupForms("BUS-123"), ["BUS123"], "non-numeric SKU lookup remains exact after punctuation normalization");
assert.equal(barcodeIdentityKeys("1234567890").includes("012345678905"), true, "a ten-digit UPC body receives its leading zero and check digit");

console.log("Barcode identifier normalization tests passed");
