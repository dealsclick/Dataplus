# Datadump supplier discovery

PostgreSQL datadump jobs with discovery enabled create every valid source SKU as an independent managed product, regardless of whether its supplier profile is enabled, disabled, inactive, or newly discovered. At the end of the scan, missing supplier profiles are registered with catalog participation disabled. Existing profiles, inactive/retired status, catalog settings and operational records are preserved.

The job's `discovery.ndjson` includes supplier row counts, example SKUs and newly registered profiles. Dry runs report profiles that would be registered without saving them. Supplier participation still controls sourcing and marketplace workflows, but it does not control product identity creation. Similar UPC, MPN, or vendor identifiers add an attention flag while retaining each source SKU independently. This does not publish marketplace listings.

Full and SKU-creation-only PostgreSQL discovery assign a DP Remote ID in the same database transaction as each newly created product, including inactive and discontinued products accepted by discovery. A valid UPC/GTIN match reuses the confirmed group regardless of the manufacturer part number. When a barcode is missing, an exact normalized MPN needs a matching brand or a matching manufacturer. Titles and descriptions never qualify a match. Ambiguous matches stay separate. See [Remote ID conversion](catalog-master-products.md#catalog-remote-id-conversion).

An unmatched product receives a new DP ID. Conflicting DP IDs, ambiguous MPNs, previously rejected matches and oversized groups are recorded for review. Each newly assigned SKU in such a group receives a separate DP ID. Reimports of the same source SKU reuse its existing identity. The separate PostgreSQL inventory import follows the same rules for product rows it writes. Commercial refreshes preserve the saved DP identity and continue using the feed SKU for prices, inventory, and supplier records.

The import job reports assignment totals. Its discovery artifact includes `remote_id_assigned` entries for new source SKUs and `remote_id_review` entries for conflicts. Dry runs save neither products nor Remote IDs.

To investigate a missing supplier, audit the exact file used by the relevant job. A MongoDB document does not prove that the downloaded export contains that document.

```powershell
node scripts/audit-datadump-suppliers.cjs --source data/imports/products.bson.gz --output outputs/datadump-supplier-audit.json --sku BUS00667C2GDH
```

The audit reads the entire file without database access or FTP downloads. Its report includes file size/modification time, supplier counts and exact SKU matches. Check the job download time and export freshness if the supplier or SKU is absent. Compare against the deployed file; a workstation copy may be stale.

Vendor profile > Actions > Refresh catalog from stored records previews the number of saved supplier source rows and queues a `vendor-catalog-refresh` worker job. It reads that supplier's indexed records in 500-row keyset batches, inserts only missing eligible catalog identities and leaves existing catalog content and live channels unchanged. The supplier must be active, not retired, and catalog-enabled; new-SKU creation must also be enabled. Stop/retry and per-SKU NDJSON review results are available in Jobs. Source mappings and supplier eligibility are rechecked while running.

Older lean source rows may lack the original `active` flag. These are review results, not assumed active. New imports retain that flag. A missing-status row cannot be safely activated from the saved evidence alone. The action does not rerun the global supplier-coverage rebuild.

Validation:

```powershell
node scripts/test-datadump-suppliers.cjs
node scripts/test-product-dump-discovery.cjs
node scripts/test-vendor-catalog-refresh.cjs
# DATAPLUS_TEST_DATABASE_URL must identify an isolated local database ending in _test.
node scripts/test-datadump-suppliers-postgres.cjs
node scripts/test-vendor-catalog-refresh-postgres.cjs
```
