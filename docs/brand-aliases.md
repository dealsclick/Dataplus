# Brand aliases

Go to **Catalog → Brands** in the LINQ workspace. Users with brand profile edit access can select up to 51 names across searches and choose **Merge brands**. The Actions menu also opens this dialog to add a spelling before it appears in a feed. Select the master name, review the affected managed SKU counts and approve. The preview expires after ten minutes. A change to the reviewed mapping requires a new preview.

**Possible duplicates** suggests spelling, punctuation, company suffix and possible initials matches. Suggestions never change data. Rejecting a pair hides that suggestion. An operator can still select both names manually. Check **Aliases** to see approved names or preview removing one.

## What changes

The catalog and sales reports resolve approved names to a common display name. Moving an existing master also moves its incoming aliases. Source product fields and saved profiles stay intact. The master profile is shown when opening a merged brand. Review any differences in supplier preferences and pricing policies separately. The tool makes no marketplace, order, inventory or pricing writes.

Future DP assignment still prioritizes a valid UPC. When the UPC is missing, approved aliases normalize names for MPN with brand and MPN with manufacturer, comparing each field separately. Product titles and suggested abbreviations never authorize grouping. Supplier relationship review remains separate. Existing DP memberships stay intact. Review any historic consolidation using a fresh Remote ID snapshot. Removing an alias does not split product groups.

## Operations

The registry, count snapshot and decision history live in PostgreSQL under the existing operational tenant and company. GE is seeded once. The count snapshot covers managed products by original spelling. The register shows its timestamp and refreshes on demand after twelve hours. **Actions → Refresh counts** starts an earlier refresh. The previous completed counts remain visible during refresh. Alias resolution runs independently of this snapshot.

Run `node --test scripts/test-catalog-brand-aliases.cjs` with `BRAND_TEST_DATABASE_URL` pointing to an isolated local PostgreSQL database ending in `_test`. The conversion, catalog filter and sales-report fixture suites also cover alias handling.
