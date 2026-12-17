# Standalone shipping labels

Open **Operations > Labels** at `/shipping-labels` to compare shipping services and buy labels for a package without creating an order.

Select connected accounts for each shipment. DataPlus preferred-carrier rules, automatic service selection, rate-shopping switches and saved account filters do not limit these one-off results, and this page never updates those settings. Existing credentials, API environment and company authorization still apply.

- **Veeqo:** all returned own-account and Veeqo-negotiated services, including unavailable services and reasons. Veeqo itself excludes services hidden or disabled in its upstream account settings; DataPlus cannot override that API restriction. Purchase available services with per-label options.
- **UPS direct:** all returned UPS services on the connected account, with direct label purchase. Sender and recipient phone numbers and today's ship date are required to buy. Test-environment rates are comparison only. Package units and residential status match between rating and booking.
- **USPS direct:** request all eligible mail classes for the selected ship date. These are comparison rates; direct USPS payments/label purchasing are not integrated. Choose an available USPS service through Veeqo to purchase.
- **EchoSync:** optionally provide NMFC freight class, pallet count and residential-delivery status for negotiated LTL comparison. Company carrier access is checked. Arrange freight booking and documents with Echo.

Use domestic US addresses in the 50 states or DC. Full state names such as New York and US country aliases normalize to NY/US. Country is visible in both address forms. Territories, military and international addresses remain excluded until customs support exists. Media Mail, Library Mail and Bound Printed Matter remain visible when returned, but require explicit contents-eligibility confirmation before buying. Per-label service options must match those offered by the saved quote; changed add-ons require acknowledgement that the carrier may add charges.

Veeqo PDFs preserve carrier geometry. UPS returns GIF labels; their print view uses 4x6 inch paper. Print at actual size.

The page uses the existing LINQ company boundary and `fulfillment.shipping` permissions: `view` reads history/PDFs and `labels` quotes, purchases and recovers purchases. It skips unrelated app state and job polling. It does not create orders, change warehouse stock or notify marketplaces.

## Purchase reliability

Quotes bind the signed-in user, immutable shipment, returned rates and shipping connection and expire within 15 minutes or the provider's earlier deadline. The purchase endpoint accepts only a saved quote ID, returned rate ID and explicit confirmation. It ignores client-supplied prices and addresses. One exclusive, durable purchase intent is recorded for each quote before the carrier request. Repeated requests return that attempt, including after restart.

A timeout or unrecognized booking response produces **Check purchase**, not an automatic retry. **Check purchase status** retrieves the existing remote shipment using GET and recovers tracking/PDF access only when Veeqo confirms it was booked. Interrupted direct UPS purchases require review in the original UPS account; no automatic recovery or second booking is attempted. Check the original carrier account before starting another purchase if an attempt remains unresolved. No paid call is made by status recovery or reprinting.

PostgreSQL installations use the small dedicated `shipping_label_documents` table, created lazily, with tenant/company keys and an indexed history. Database errors never fall back to local storage. JSON development uses exclusive file claims under `data/shipping-labels/organization-default/linq-usa`. The regular database/data-volume backup must include these records. Cached PDFs remain printable if the provider is subsequently disabled; retrieving a missing PDF requires the original enabled shipping connection.

## API and verification

- `GET /api/shipping-labels?page=1`: safe defaults, connection readiness, paginated history and capabilities.
- `POST /api/shipping-labels/rates`: normalized shipment, saved quote and public rates.
- `POST /api/shipping-labels/purchase`: `{ quoteId, rateId, confirmPurchase: true, serviceSelections?, confirmServiceCharges?, confirmRestrictedContents? }`.
- `POST /api/shipping-labels/:id/recover`: retrieve an existing attempt's status without booking.
- `GET /api/shipping-labels/:id/file`: private PDF or UPS GIF; `?download=1` downloads it and `?print=1` opens the UPS 4x6 print view.

Run `node --test scripts/test-standalone-labels.cjs scripts/test-standalone-label-carriers.cjs`, the React TypeScript build and `git diff --check`. Exercise `/shipping-labels` in the React app on desktop and a narrow phone viewport. Provider calls in automated tests are fixtures; a successful test is not evidence that a live carrier purchase was made.

For production-store verification, set `LABEL_TEST_DATABASE_URL` to local PostgreSQL and run `node scripts/test-standalone-labels-postgres.cjs`. It creates only a temporary table and rolls back the transaction, checking purchase uniqueness, persistence, and tenant/company scope without changing application tables.

Implementation follows Veeqo's [standalone rates](https://developers.veeqo.com/rate-shopping-api/operations/get-rates/), [booking](https://developers.veeqo.com/rate-shopping-api/operations/book-shipment/), [shipment details](https://developers.veeqo.com/rate-shopping-api/operations/get-shipment/) and [label download](https://developers.veeqo.com/rate-shopping-api/operations/get-label/) contracts.

USPS all-service shopping follows the [Domestic Prices API](https://developers.usps.com/node) `mailClasses: ["ALL"]` contract. Existing fulfillment callers keep their normal service filtering.
