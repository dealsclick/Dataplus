# Standalone shipping labels

Open **Operations > Labels** at `/shipping-labels` to compare shipping services and buy labels for a package without creating an order.

Open the **Carriers & services** tab directly on Labels to save its own carrier, provider and service switches. These choices apply across direct and Veeqo accounts and are independent from Fulfillment carrier preferences and automated shipping rules. UPS Ground, Next Day Air, Saver, Early, Saturday variants and other standard services are listed before requesting a quote. Additional services are discovered from returned rates and mapped to the delivery carrier, including carriers reached through Veeqo. New standard services start enabled; special-purpose mailing services start disabled. Expand service variants for individual choices. A disabled carrier or parent service hides its variants from rates and unavailable-service results. Select enabled, connected accounts that are ready to purchase labels. Existing credentials, API environment and company authorization still apply.

- **Veeqo:** enabled own-account and Veeqo-negotiated services. Veeqo itself excludes services hidden or disabled in its upstream account settings; DataPlus cannot override that API restriction. Purchase available services with per-label options.
- **UPS direct:** enabled UPS services on the connected account, with direct label purchase. Sender and recipient phone numbers and today's ship date are required to buy. Test-environment rates are comparison only. Package units and residential status match between rating and booking.
- **USPS direct:** compare returned mail classes and buy 4x6 PDF labels using the linked USPS payment account. Choose custom or matching USPS packaging and commercial/authorized contract pricing per shipment. Presort, nonprofit and destination-entry mailing workflows require their own arrangements; those prices stay out of the buyable rate list. Special-purpose services require an explicit Labels service choice and applicable mailing eligibility.
- **EchoSync:** compare and book the selected LTL carrier using its SCAC, guarantee and quoted accessorials. Enter description/NMFC number, pallet and package quantities, pickup/delivery contacts, dates/windows and liftgate/residential choices. Confirm nonhazardous freight and the booking details. Print the carrier bill of lading from history after Echo prepares it. Company carrier access is checked.

Use domestic US addresses in the 50 states or DC. Full state names such as New York and US country aliases normalize to NY/US. Country is visible in both address forms. Territories, military and international addresses remain excluded until customs support exists. Restricted services only appear when explicitly enabled in Labels carrier settings; supported restricted-content services also require contents-eligibility confirmation before buying. Per-label service options must match those offered by the saved quote; changed add-ons require acknowledgement that the carrier may add charges.

Both address forms automatically request UPS street suggestions after the street and ZIP (or city/state) are entered, including warehouse prefill. Select a suggestion to apply it; contacts remain unchanged. Verify with UPS checks again on demand. Fill city/state from ZIP uses UPS regional lookup, falling back to the connected USPS Addresses API when necessary. ZIP-only results never claim street verification and preserve the street, unit and ZIP+4. Obsolete responses are cancelled/ignored; applying a suggestion clears existing shipping quotes. These calls share the Labels permission and company boundary.

Veeqo PDFs preserve carrier geometry. UPS returns GIF labels; their print view uses 4x6 inch paper. Print at actual size.

The page uses the existing LINQ company boundary and `fulfillment.shipping` permissions: `view` reads history/PDFs and `labels` quotes, purchases and recovers purchases. Saving Labels carrier preferences requires `fulfillment.edit`, without requiring label-purchase permission. Read-only users can inspect the choices. It skips unrelated app state and job polling. It does not create orders, change warehouse stock or notify marketplaces.


Carrier option labels use the readable label returned by Veeqo. Insurance has an explicit on/off switch, starts off with $0, and sends numeric `liability_amount: 0` when off. Enabling it requires a positive amount within the returned carrier limits; additional charges still require acknowledgement. The booking request retains the exact carrier-provided option keys. See the [Veeqo rate schema](https://developers.veeqo.com/rate-shopping-api/operations/get-rates/) and [documented declared-value behavior](https://developers.veeqo.com/api/operations/purchase-shipping-labels/). Carrier/service choices are checked again before creating a purchase intent, so a previously quoted service cannot be bought after it is disabled. Cached purchased labels remain printable.

## Finish USPS label enrollment

The connected USPS login must have a linked EPS payment account or authorized Permit, CRID/MID, and approved `labels` and `payments` API access. Complete USPS Ship enrollment in the [USPS Business Portal](https://cop.usps.com/), enter the payment account in Settings > Shipping > USPS, and verify/save the connection after API access is approved. Permit payments also need the permit ZIP Code. Account identifiers and authorization tokens remain server-only. An incomplete USPS connection is excluded from the label account selector while its setup banner explains what is missing. Comparison-only or otherwise blocked enabled rates stay under Unavailable services.

USPS payment authorization is non-purchasing and happens before saving the paid intent. Tokens are cached conservatively for seven hours (USPS documents eight-hour validity). The label request uses the saved mail class, rate indicator, processing category, facility type, ship date, measurements and packaging. It never silently buys an incompatible flat-rate or destination-entry service.

## Purchase reliability

Quotes bind the signed-in user, immutable shipment, returned rates and shipping connection and expire within 15 minutes or the provider's earlier deadline. The purchase endpoint accepts a saved quote ID, returned rate ID, validated offered options and explicit purchase/freight confirmation. It ignores client-supplied prices and addresses. One exclusive, durable purchase intent is recorded for each quote before the carrier request. Repeated requests return that attempt, including after restart.

A timeout or unrecognized booking response produces **Check purchase**, not an automatic retry. **Check purchase status** retrieves the existing remote shipment using GET and recovers tracking/PDF access only when Veeqo confirms it was booked. Interrupted direct UPS purchases require review in the original UPS account; no automatic recovery or second booking is attempted. Check the original carrier account before starting another purchase if an attempt remains unresolved. USPS recovers via its label-reprint endpoint with the saved UUID; Echo uses unique BOL-reference query plus verified GET shipment details. No new label/shipment create call is made by recovery or reprinting. USPS explicitly states its create endpoint is not idempotent even when the UUID header is reused.

PostgreSQL installations use the small dedicated `shipping_label_documents` table, created lazily, with tenant/company keys and an indexed history. Database errors never fall back to local storage. JSON development uses exclusive file claims under `data/shipping-labels/organization-default/linq-usa`. The separate `shipping_label_preferences` and `shipping_label_service_catalog` tables retain tenant/company-scoped switches and discovered service metadata. Preference writes use a checked-out PostgreSQL transaction and a revision to reject stale saves. Discovery stores service names and provider identifiers, never prices, addresses or credentials. Fulfillment preferences and customer-portal settings are not copied or modified. These settings require PostgreSQL; JSON development is read-only. The regular database/data-volume backup must include these records and both settings tables. Cached PDFs remain printable if the provider is subsequently disabled; retrieving a missing PDF requires the original enabled shipping connection.

## API and verification

- `GET /api/shipping-labels?page=1`: safe defaults, connection readiness, paginated history and capabilities.
- `GET /api/shipping-labels/carriers`: saved Labels carrier/service choices, current revision and edit capability.
- `PUT /api/shipping-labels/carriers`: same-origin JSON `{ revision, carriers: [{ id, enabled, services: [{ id, enabled }] }] }`; requires `fulfillment.edit`, rejects unknown IDs and stale revisions with 409.
- `POST /api/shipping-labels/rates`: normalized shipment, saved quote and public rates.
- `POST /api/shipping-labels/purchase`: `{ quoteId, rateId, confirmPurchase: true, serviceSelections?, confirmServiceCharges?, confirmRestrictedContents?, confirmFreightBooking? }`.
- `POST /api/shipping-labels/:id/recover`: retrieve an existing attempt's status without booking.
- `GET /api/shipping-labels/:id/file`: private PDF or UPS GIF; `?download=1` downloads it and `?print=1` opens the UPS 4x6 print view.

Run `node --test scripts/test-standalone-labels.cjs scripts/test-standalone-label-carriers.cjs scripts/test-direct-label-purchases.cjs`, the React TypeScript build and `git diff --check`. Also run `node --test scripts/test-standalone-label-settings.cjs` with `COMPANY_TEST_DATABASE_URL` pointing to an isolated local database ending in `_company_test` to verify persistence, company isolation, concurrency, API permissions and unchanged Fulfillment settings. Exercise `/shipping-labels` in the React app on desktop and a narrow phone viewport. Provider calls in automated tests are fixtures; a successful test is not evidence that a live carrier purchase was made.

For production-store verification, set `LABEL_TEST_DATABASE_URL` to local PostgreSQL and run `node scripts/test-standalone-labels-postgres.cjs`. It creates only a temporary table and rolls back the transaction, checking purchase uniqueness, persistence, and tenant/company scope without changing application tables.

Implementation follows Veeqo's [standalone rates](https://developers.veeqo.com/rate-shopping-api/operations/get-rates/), [booking](https://developers.veeqo.com/rate-shopping-api/operations/book-shipment/), [shipment details](https://developers.veeqo.com/rate-shopping-api/operations/get-shipment/) and [label download](https://developers.veeqo.com/rate-shopping-api/operations/get-label/) contracts.

USPS all-service shopping follows the [Domestic Prices API](https://developers.usps.com/node) `mailClasses: ["ALL"]` contract. Existing fulfillment callers keep their normal service filtering.

Address suggestions follow the [UPS Address Validation v2 specification](https://github.com/UPS-API/api-documentation/blob/main/AddressValidation.yaml), with [USPS Addresses city/state](https://developers.usps.com/addressesv3) as the connected ZIP lookup fallback.

Direct purchases follow USPS [Payments](https://developers.usps.com/paymentsv3), [Domestic Labels and reprint](https://developers.usps.com/domesticlabelsv3), and Echo [Shipper API](https://echo-api.redocly.app/shipper-api/introduction) contracts. Carrier purchases/bookings in automated tests are fixtures; no paid production label or freight shipment is created for verification.

Address assistance: POST `/api/shipping-labels/address/suggestions` with street/location fields, or POST `/api/shipping-labels/address/city-state` with `postalCode`. Both return selectable candidates and their source without returning raw carrier payloads. Run `node --test scripts/test-label-addresses.cjs` for API and fallback verification.


## Voids and refunds

Open Void / refund details from label history or the purchased-label dialog. Confirm unused labels before cancellation. Request/void status and verified refund status stay separate. The original purchase and tracking remain in history; pending/uncertain/voided labels cannot be reprinted. Authorized staff can record verified partial/full refunds with unique payment references. See [label voids and refund tracking](shipping-services/label-voids.md). No live label is voided automatically by deployment or verification.
