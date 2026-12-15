# Catalog master products and Merchant SKU shadows

Every managed DataPlus SKU has a DP Remote ID regardless of selling status. Product creation and catalog imports assign the ID in the same database transaction as the product. Changing selling status keeps the assigned ID.

## Identity model

- `catalog_master_products` owns the tenant-wide DP identity (`DP10000`, `DP10001`, and so on). The UUID is the immutable key; the DP number is the operator-facing master SKU.
- `catalog_master_members` links existing DataPlus product records and supplier SKUs to one master. Existing product IDs and SKUs remain unchanged and searchable.
- `catalog_master_match_reviews` holds manual review candidates and decisions. A rejected match blocks automatic grouping. The DP fallback below is the only use of brand in automatic grouping.
- `catalog_channel_accounts` represents a specific marketplace account owned by a company.
- `catalog_listing_shadows` maps one master product to the Merchant SKU and remote IDs used by a specific channel account. These rows are local projections; saving them does not call a marketplace API.

A second marketplace account is another channel account, even if it belongs to a different LLC. A different LLC is represented as a separate company. The master identity remains tenant-owned, while each company/account keeps its own Merchant SKU shadow.

## Product workflow

Search a DP SKU in **Catalog → Products** or open a supplier SKU from the catalog. Grouped items show their DP SKU as the product SKU and list the confirmed supplier records on **Overview** and **Suppliers**.

1. In **Suppliers**, open **Review supplier matches**. **Create supplier group** assigns a DP SKU to a product that needs one.
2. Run **Find matching SKUs** to build the review queue.
3. Review candidates. Approving a candidate moves its master membership under the surviving DP identity and retains the old DP identity as a merged redirect. It does not edit the candidate's existing SKU.
4. In the existing marketplace tab, use **Manage Merchant SKU mapping** for the connected account. In Temu, the shop selector determines which mapping is shown.
5. Use the product CSV or account CSV from the mapping controls.

Wide exports use names such as `Ebay_merchant_sku`, `Temu_merchant_sku`, and `Amazon_merchant_sku`. If a company has multiple accounts on the same channel, the normalized account name is included, for example `Temu_Dealsclick_merchant_sku` and `Temu_SecondLlc_merchant_sku`.

## Backfill rollout

The backfill is deliberately separate from server startup. It creates a one-to-one DP master identity for products that do not have one; it never merges products automatically.

Preview the count:

```powershell
npm run catalog:master-backfill
```

Apply in bounded batches after taking a database backup and reviewing the preview:

```powershell
npm run catalog:master-backfill -- --apply --confirm CREATE-DP-MASTERS --batch-size 500
```

Use `--limit N` for a canary batch. Re-running is idempotent because each existing product may belong to only one master.

Run the unit tests with `npm run test:catalog-master`. Set `CATALOG_MASTER_TEST_DATABASE_URL` to an isolated local database whose name ends in `_catalog_master_test` to include the transaction and constraint tests.

## Catalog Remote ID conversion

Run the grouped conversion separately from the original one-to-one backfill. It reads managed products in primary-key order. A matching check-digit-valid UPC/GTIN is sufficient, even if the MPN differs or is blank. Leading GTIN zeroes normalize consistently. The listing's selling unit stays on its marketplace mapping.

If a SKU lacks a barcode it needs an exact normalized MPN plus a matching brand or a matching manufacturer. MPN comparison ignores punctuation, spaces and case. Each maker field is compared only to the same field, ignoring case and repeated spaces. The approved alias `GE` matches `General Electric` in either field. Keep the original supplier spelling. Never infer aliases from initials or partial names. Empty values and placeholders such as "N/A", "Unknown" and "Unbranded" cannot qualify. Titles and descriptions play no role.

A missing-barcode SKU must match a member of one unambiguous UPC group directly. With no UPC, the entire group must share an MPN and the same brand or the same manufacturer. Keep distinct valid UPCs separate. Leave conflicting evidence, indirect chains and oversized sets for review. A malformed barcode cannot qualify for the missing-barcode fallback. Source identifiers remain unchanged.

The conversion reuses a confirmed DP ID already attached to a matching product. Unmatched products get their own DP ID. Groups with conflicting existing DP IDs, a rejected match, or too many records for a complete check appear in the review output. An unassigned SKU in one of those groups gets its own DP ID. The conversion touches only the master, membership and audit tables. Existing supplier records, order lines, and Merchant SKUs keep their identities.

Preview a catalog batch or an explicit SKU:

```powershell
npm run catalog:remote-id-conversion -- --limit 1000
npm run catalog:remote-id-conversion -- --sku BUS76655RJS
```

Apply the agreed scope in bounded transactions:

```powershell
npm run catalog:remote-id-conversion -- --apply --confirm CONVERT-DP-REMOTE-IDS --limit 1000
```

Each completed batch emits its last source product ID as `after` and the run's high-water mark as `through`. Pass both values as `--after` and `--through` to continue a stopped run. The `--limit` counts scanned source rows. A complete identifier group can extend past that page. Repeating a completed pass keeps the same master IDs.

After the initial pass, run a preview with `--unassigned-only` to find records added or reactivated during the conversion. The scan still checks existing supplier groups before assigning those products.

Use `--archived-only --unassigned-only` for inactive and discontinued catalog records. This mode uses the same identifier match, including active matches with existing DP IDs. Use `--active-only` to preview the original active-only matching behavior. The source product keeps its original selling status.

To preview an existing split group, use a source SKU. The preview lists the surviving DP number, redirects, affected SKUs and review reasons.

```powershell
npm run catalog:remote-id-conversion -- --reconcile-existing --sku BUS495-49-22-1105ESB
```

After reviewing the preview, repeat the same scoped command with `--apply --confirm RECONCILE-DP-REMOTE-IDS`. Reconciliation only moves complete, confirmed groups. It preserves the sole mapped DP number or otherwise the lowest DP number, records an audit event on each affected ID, and keeps the previous numbers as redirects. It skips conflicting marketplace mappings, incomplete groups, rejections and ambiguous matches. Reconciliation creates no products, channel mappings or new DP numbers.

### Consolidating the full catalog

The maintenance scripts compare most records off the database host. They never upload products to channels and leave order lines, PO receipts, inventory, supplier SKUs, prices and marketplace SKU strings intact. One active ID survives. Old numbers stay searchable through redirects.

1. Use a consistent read-only snapshot. Run `psql -X -Atq -v ON_ERROR_STOP=1 -f scripts/catalog-remote-id-snapshot.sql` against the operational catalog, saving stdout as UTF-8 JSON Lines. A gzip stream also works. Keep identifiers under ignored, access-controlled storage. Verify the transferred bytes by checksum.
2. On a machine with adequate memory run `node --max-old-space-size=23500 scripts/plan-catalog-remote-ids.cjs catalog.jsonl outputs/plan`. Use a fresh output directory. Optional final argument `hold.json` lists operator holds as `{"hold":["upc:00000000000000"]}`. The preview covers all product statuses. Member tuples contain product ID, source SKU, current DP number, primary flag, normalized GTIN, MPN, brand and manufacturer. Missing IDs are listed separately.
3. Check `summary.json`, `upc.jsonl`, `mpn.jsonl` and `review.jsonl` when present. A single supplier may assign one MPN to several sizes. When a supplier appears under several DP numbers, check its original MPN, maker, vendor SKU and selling units together. Require the same vendor SKU, matching original MPN (ignoring case and outer whitespace), a common brand or manufacturer and no conflicting known units or quantities. Keep differing vendor SKUs and part number punctuation for review. The planner also flags missing supplier references, ambiguous identities, previous decisions and conflicting marketplace mappings. Inspect representative groups and selling units.
4. Start with a small live **preview** using the UPC file and its SHA-256. After checking the output, repeat with `--apply --confirm RECONCILE-DP-REMOTE-IDS`. Verify the pilot against the original files before continuing. Finish UPC reconciliation first. The MPN pass expects the survivors and primary flags from that pass. Preview and apply with `--lane mpn`, `outputs/plan/mpn.jsonl` and its own hash. Keep the JSON Lines log from each invocation.

```sh
node scripts/reconcile-catalog-remote-ids.cjs --file outputs/plan/upc.jsonl --sha256 "$REVIEWED_SHA256" --lane upc --limit 50
```

The maintenance process holds a single-writer advisory lock. Each transaction checks membership, the winner, the original source identifiers, previous reviews and marketplace dependencies again. It locks source rows and memberships before writing. Changed or unsafe groups are reported in `held`. Re-preview them from a fresh snapshot. One audit event per affected number records the file hash as `runId`, original master, original match basis and primary flags. No ID is deleted or reissued. Stop between checkpoints or resume with `--after N` using the last committed group count from the same file. A repeated batch skips completed groups. The file volume needs 6 GiB free for apply. Check PostgreSQL disk capacity separately if it uses a different volume. Use `--rows` (120–500) and `--pause-ms` to tune load.

PostgreSQL Datadump discovery writes Remote ID membership with each imported product, including inactive and discontinued records accepted by discovery. Existing IDs stay attached when later feeds update commercial data. See [Datadump supplier discovery](datadump-supplier-discovery.md) for the details reported by the import job.

Catalog > Products exports the source SKU and `Remote_ID` on each row. Platform fields such as `Ebay_merchant_sku` and `Temu_merchant_sku` use verified live listings from active channel accounts. With multiple listings on a platform, the CSV cell contains a JSON list of account IDs, account names, Merchant SKUs, and units per sale. The product's account-level Merchant SKU export provides dedicated account columns or one row per listing.

Sales Reports keeps both identity levels visible. The DP product-group table rolls confirmed member SKUs into their shared Remote ID, while the source-SKU table keeps individual supplier performance with MPN and UPC evidence. Selling units remain channel sale quantities; pieces apply the saved listing pack multiplier. When a line has no explicit historical cost, catalog each-cost is multiplied by that same pack quantity before profit is calculated. Historical order SKUs are read as evidence and are not rewritten.

## Safety boundaries

- PostgreSQL is required; there is no JSON fallback.
- The initial HTTP integration is restricted by the existing LINQ company boundary.
- Orders, order lines, products, aliases, supplier links, inventory, and marketplace records are not rewritten.
- No remote marketplace write is made by master creation, candidate review, Merchant SKU mapping, or backfill.
- Channel pricing and inventory settings stay in the existing channel configuration. Listing shadows store identity, not a second product copy.
- New native Shopify orders use the connected account, Merchant SKU, and exact variant ID when a verified live mapping has a known selling unit and the stock is tracked in pieces. DataPlus keeps the original Merchant SKU on the order and routes against the confirmed DP supplier group. Physical stock takes priority. If no warehouse can supply the pack, purchasing uses eligible supplier stock and configured priority. Historical orders and unverified listings keep the existing lookup path.
