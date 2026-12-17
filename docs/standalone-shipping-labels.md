# Standalone shipping labels

Open **Operations > Labels** at `/shipping-labels` to ship a package without creating a customer order. Enter the sender, recipient, packed weight and outside dimensions, choose the ship date and optional reference, then request rates. Review the saved shipment and exact carrier rate before selecting **Buy label**. Open the purchased PDF in the browser to print, or download it. History retains the quoted and actual postage, tracking, operator and purchase status; reprinting does not purchase postage again.

Enable and connect Veeqo under **Settings > Fulfillment** first. Rates and billing use that account and its enabled carriers; DataPlus does not supply Pirate Ship rates. This version supports one domestic US parcel in the 50 states or DC. International shipments, territories and military addresses require customs support and are rejected. Services that require choices without a provider default must be configured or purchased in Veeqo. The PDF preserves the carrier's label geometry; select matching printer paper and print at actual size.

The page uses the existing LINQ company boundary and `fulfillment.shipping` permissions: `view` reads history/PDFs and `labels` quotes, purchases and recovers purchases. It skips unrelated app state and job polling. It does not create orders, change warehouse stock or notify marketplaces.

## Purchase reliability

Quotes bind the signed-in user, immutable shipment, returned rates and shipping connection and expire within 15 minutes or the provider's earlier deadline. The purchase endpoint accepts only a saved quote ID, returned rate ID and explicit confirmation. It ignores client-supplied prices and addresses. One exclusive, durable purchase intent is recorded for each quote before the carrier request. Repeated requests return that attempt, including after restart.

A timeout or unrecognized booking response produces **Check purchase**, not an automatic retry. **Check purchase status** retrieves the existing remote shipment using GET and recovers tracking/PDF access only when Veeqo confirms it was booked. Check the original account in Veeqo before starting another purchase if it remains unresolved. No paid call is made by status recovery or reprinting.

PostgreSQL installations use the small dedicated `shipping_label_documents` table, created lazily, with tenant/company keys and an indexed history. Database errors never fall back to local storage. JSON development uses exclusive file claims under `data/shipping-labels/organization-default/linq-usa`. The regular database/data-volume backup must include these records. Cached PDFs remain printable if the provider is subsequently disabled; retrieving a missing PDF requires the original enabled shipping connection.

## API and verification

- `GET /api/shipping-labels?page=1`: safe defaults, connection readiness, paginated history and capabilities.
- `POST /api/shipping-labels/rates`: normalized shipment, saved quote and public rates.
- `POST /api/shipping-labels/purchase`: `{ quoteId, rateId, confirmPurchase: true }`.
- `POST /api/shipping-labels/:id/recover`: retrieve an existing attempt's status without booking.
- `GET /api/shipping-labels/:id/file`: private printable PDF; `?download=1` downloads it.

Run `node --test scripts/test-standalone-labels.cjs`, the React TypeScript build and `git diff --check`. Exercise `/shipping-labels` in the React app on desktop and a narrow phone viewport. Provider calls in automated tests are fixtures; a successful test is not evidence that a live carrier purchase was made.

For production-store verification, set `LABEL_TEST_DATABASE_URL` to local PostgreSQL and run `node scripts/test-standalone-labels-postgres.cjs`. It creates only a temporary table and rolls back the transaction, checking purchase uniqueness, persistence, and tenant/company scope without changing application tables.

Implementation follows Veeqo's [standalone rates](https://developers.veeqo.com/rate-shopping-api/operations/get-rates/), [booking](https://developers.veeqo.com/rate-shopping-api/operations/book-shipment/), [shipment details](https://developers.veeqo.com/rate-shopping-api/operations/get-shipment/) and [label download](https://developers.veeqo.com/rate-shopping-api/operations/get-label/) contracts.
