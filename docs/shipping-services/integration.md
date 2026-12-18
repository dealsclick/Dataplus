# DataPlus Shipping Services — checkout integration v1

The checkout API calculates shipping costs and returns selectable address suggestions. Rate and address requests never buy postage. A separate, opt-in customer label API is available only when DataPlus approves the customer, provider and billing limit. A saved quote is an estimate, not a purchased shipment or a carrier price guarantee. Freight bookings, pickups, orders, inventory and marketplace operations remain outside this service.

Customer portal: https://dataplusapp.duckdns.org/shipping

API base: https://dataplusapp.duckdns.org/api/shipping-services/v1

OpenAPI schema: /api/shipping-services/docs/openapi.json

## Account setup

A DataPlus master administrator creates the customer under Settings > Shipping Services, grants specific shared carrier accounts, and creates a setup link for the customer's administrator. Setup links expire after 48 hours and work once. The recipient sets their own password. Portal credentials are separate from DataPlus staff credentials and from BuySupply storefront customer/staff tokens.

The customer administrator selects shared or own credentials independently for UPS, USPS, Veeqo, Echo Freight and FedEx. Shared accounts require an explicit DataPlus grant. Own credentials are encrypted at rest; blank credential fields preserve saved values. Customer changes never alter DataPlus fulfillment preferences or another customer's configuration. A revoked grant, disabled customer or revoked API key takes effect on subsequent requests.

Direct FedEx needs its Rates and Transit Times API client ID, client secret and account number. UPS needs client ID, client secret and account number. USPS needs its consumer key/client ID and secret for Addresses and Prices API access; EPS payment enrollment is not needed for calculation. Veeqo needs an API key or supported access token. Echo needs its Shipper username and API key. Save the matching production/test environment for direct UPS, USPS and FedEx connections. Authentication alone does not establish that every rate/address scope is approved.

New API keys are encrypted for later viewing by a company administrator after current-password confirmation. Older hash-only keys cannot be recovered; replace them deliberately when necessary. Keys can be revoked. Checkout keys have only rates:read and addresses:verify scopes. Customer administrators may deliberately create a separate fulfillment key with labels:read and labels:purchase scopes; existing checkout keys never gain purchase permissions. Store a key in Django's private deployment environment as DATAPLUS_SHIPPING_API_KEY. Never place it in Nuxt public runtime configuration, browser localStorage, a URL, MongoDB product documents, or a search index. The API uses server-to-server HTTPS and deliberately does not enable browser CORS access.

## Recommended Django / Nuxt flow

Nuxt calls the existing BuySupply /api/v1/ storefront endpoints using its existing storefront authentication. Django enforces existing customer approval and cart ownership, resolves packed weights, dimensions, quantities and shipping origins from authoritative product/cart data, then calls DataPlus with its service key. Django persists the chosen quote/rate with the cart in PostgreSQL. MongoDB remains the product master; OpenSearch remains the search layer.

Create a Django POST /api/v1/checkout/shipping-quotes/ endpoint for the cart and destination, and a shipping-selection endpoint that accepts quote_id and rate_id. The browser must not provide authoritative weights, prices, discounts, origins, or customer IDs. Use the accompanying Python client in examples/dataplus_shipping.py; map your actual cart model and approved-customer permission in the Django integration example. The supplied Vue example belongs in the Nuxt storefront and calls Django, not DataPlus.

## Authentication and limits

Send Authorization: Bearer dps_live_... and Content-Type: application/json. Never forward DataPlus staff cookies or storefront JWTs to this API. Customer identity comes from the API key; no customerId or tenantId parameter is accepted. Keys cannot access the internal DataPlus Labels or fulfillment APIs. Separate purchase-enabled keys can use only the customer-owned label API documented below.

The API allows 60 requests per minute per customer, shared across keys. Portal rate calculations share a 60-per-minute customer limit; address checks are bounded separately. HTTP 429 includes Retry-After. Use bounded retries with backoff only for transport errors, 429 and 503. Do not retry invalid credentials/input indefinitely. Requests are limited to 200 KB and rate requests to 10 packed parcels.

## Calculate shipping

POST /rates

```json
{
  "from": {"line1":"388 South Ave","city":"Staten Island","state":"NY","postalCode":"10303","country":"US"},
  "to": {"line1":"350 5th Ave","city":"New York","state":"NY","postalCode":"10118","country":"US"},
  "packages": [{"weight":1,"weightUnit":"lb","length":9.5,"width":7,"height":7,"dimensionUnit":"in"}],
  "residential":false,
  "reference":"checkout-cart-123"
}
```

Omit from to use the company's saved default origin. Names and contact details are optional for calculation. Omit providers to query all enabled accounts; supply providers such as ["ups","usps","veeqo","fedex"] to request an enabled subset. Disabled or ungranted accounts cannot be requested. Dates default to today in America/New_York and support the next seven days. Units support lb, oz, kg, g and in/cm. Only domestic US addresses in the 50 states and DC are supported in v1.

Use actual packed cartons. This service does not infer cartonization from SKU dimensions or inventory, and does not make sourcing/drop-ship decisions. Submit a separate quote per shipping origin. Direct UPS and FedEx receive all packed parcels together. USPS and Veeqo total matching services across independently rated parcels; warnings identify that calculation. Veeqo accepts one parcel per upstream rate request. A partial package result never becomes a complete quote for missing parcels.

Each result includes calculationOnly:true, quoteId, fingerprint, expiresAt, settingsRevision, rates and per-provider statuses. Rate fields include id, serviceKey, provider, carrier, service, accountSource, environment, amountMinor, purchaseAmountMinor, purchasable, purchaseMessage, currency, eligibleForCheckout, requirements, warnings and deliveryEstimate. Monetary values are integer US cents; use Decimal in Django and divide by 100 only for display/payment conversion. Only DataPlus staff set commercial pricing. Pilot mode waives DataPlus service fees even when future markup, fixed-fee or subscription values are saved. Carrier postage remains payable by the customer. Customer responses omit carrier costs, fee rules and upstream booking identities. amountMinor is the checkout shipping estimate; purchaseAmountMinor is the customer debit for an enabled label purchase. For customer-owned accounts, carrier postage is billed by that carrier and only the DataPlus fee is debited from the customer ledger.

Display rates with eligibleForCheckout:true. Restricted content/presort/destination-entry services remain visible for review, with requirements; they are not ordinary checkout choices. Test-account rates are never checkout-eligible. Return the selected carrier/service and shipping price to the customer. An estimate is not a promise of delivery; use the returned delivery information as an estimate.

Provider failures do not hide successful providers. A status of unavailable or an empty rates array means shipping could not be calculated; never interpret it as free shipping. Distinguish review_required from ready. Present a request-shipping-quote state when no checkout-eligible rate exists. Provider-specific availability and permissions still apply; Veeqo's API may omit carriers/services hidden in Veeqo itself.

Customer carrier/service settings are applied server-side. Carrier filters apply across every account, so disabling UPS also removes UPS services returned through Veeqo. Account enable/disable controls remain independent of these filters. The Services tab learns the services returned to this customer after rate calculations. Customers can allow all returned services, disable individual services, or use a selected-service allowlist. New services are excluded automatically when selected-service mode is active. Disabled direct accounts are omitted from provider results; disabled carrier services are also removed when returned through an aggregator. MCP discovery lists only enabled, granted, configured choices. The portal keeps disabled choices visible for management. Recalculate after changing preferences.

## Verify a saved quote before confirming the total

GET /quotes/{quoteId}

The API key must belong to the quote's customer. Expired quotes return 410. Changed customer/carrier settings return 409 and require recalculation. Quotes expire in 1–15 minutes, shortened to an earlier upstream carrier expiry when provided. Rate results may be reused for up to 60 seconds within the exact company, credentials, settings and shipment fingerprint.

Django must also compare its current server-side cart version, destination, origin and packages against the snapshot saved with the quote. DataPlus cannot observe a BuySupply cart change. Choose the rate by its saved id and use the returned amountMinor, never a browser-supplied amount. Recalculate when the cart, address or packaging changes. Before payment/order confirmation, recheck the quote and require customer review if the payable total changes. Read validation checks expiry/settings; it does not contact carriers to guarantee or lock a price.

Save the selected shipping calculation on the BuySupply order after confirmation. Buying a label later is a separate, explicitly authorized workflow. Do not buy a label while obtaining checkout rates. Keep the checkout key read-only; use a distinct fulfillment key with label permissions only when needed.

## Address suggestions

POST /addresses/verify

```json
{"mode":"address","line1":"388 South Ave","city":"Staten Island","state":"NY","postalCode":"10303","country":"US"}
```

This returns UPS street candidates using the customer's enabled UPS account. It does not silently overwrite the entered address. Show candidates and let the customer select one. Preserve names, contacts and apartment/unit data when applying a candidate. A suggestion is not proof of deliverability.

```json
{"mode":"zip","postalCode":"10303","country":"US"}
```

ZIP mode asks the enabled UPS account for city/state, then falls back to the enabled USPS account. If neither is available, the result explains that manual entry is required. ZIP-only lookup does not verify a street or unit. Preserve the entered street, unit and ZIP+4 when applying city/state. Abort obsolete address requests in Nuxt and ignore stale responses.

## Echo freight calculation

Use one package representing the handling group's actual total packed weight/dimensions and provide freight.class and freight.pallets. Choose the confirmed NMFC class; there is no default class inferred from the product name or weight. Optional flags are residential, originResidential, originLiftgate and deliveryLiftgate. The current adapter sends weight, class, pallets, ZIPs, date and supported accessorials to Echo; dimensions are retained for packing/classification but are not sent in its rate payload. US ZIP+4 is normalized only for the outbound Echo rate request.

The published workflow establishes no universal minimum dimensions or 150 lb minimum. Rates remain subject to carrier coverage, packaging, commodity and account requirements. Read the [Echo prerequisites and all 18 class meanings](/api/shipping-services/docs/freight), or fetch the [structured freight reference](/api/shipping-services/docs/freight-reference.json). The current full-density scale has 13 tiers; classes 77.5, 110, 150, 200 and 500 require item-specific guidance. Density ranges apply only when the verified NMFC item uses that scale.

Store approved class, NMFC item/subitem, packed measurements and verification source/date per product or packaging variant in BuySupply's product system. Category defaults suggest a review; an approved product override takes priority. Django resolves that trusted profile before quoting. Separate mixed-class handling groups instead of averaging classes. The reference includes an illustrative metadata profile; it is not an extension of the rate request schema. MCP exposes the same information through shipping_get_documentation with section freight and dataplus-shipping://docs/freight.

No freight booking occurs. V1 does not calculate truckload, international, customs, hazardous-material or multi-origin consolidated freight. Unsupported accessorials require a reviewed custom quote.

## Integration artifacts

Download the versioned OpenAPI schema from /api/shipping-services/docs/openapi.json. Get the latest published guide/release version from /api/shipping-services/docs/integration. Source examples are included in docs/shipping-services/examples/ in the DataPlus repository. These examples require wiring to BuySupply's real cart, customer permission, database and payment provider; they do not replace its checkout.

The customer portal displays service release notes and their documentation. DataPlus master administrators manage drafts and publish new versions from Settings > Shipping Services > Releases & documentation. Published releases are preserved; documentation updates are published as a new version. API route version v1 remains distinct from release versions such as 1.0.1.

## Error handling and privacy

400 invalid input; 401 missing/invalid/revoked key; 403 disabled company/carrier access; 404 unknown or another company's quote; 409 changed settings or carrier quote already expired; 410 saved quote expired; 413 request too large; 415 wrong content type; 429 limit; 503 temporary service failure. Errors include requestId for support. Never log API keys, passwords, invite tokens or full customer addresses. Quote snapshots are customer-owned and become eligible for cleanup seven days after expiration. Cleanup runs at most hourly during authenticated service traffic; service logs record action/status metadata rather than request bodies.

Customer credentials are AES-256-GCM encrypted using the server's private DATAPLUS_CREDENTIALS_ENCRYPTION_KEY. Back up that key securely alongside the database recovery process. API keys, sessions, invitations and passwords are stored as hashes. PostgreSQL outages fail closed; the service does not write customer data to legacy app_state or local JSON stores.

Integration work should use a supported Django release; Django 4.1 is out of support. The HTTP API and Python client use standard JSON/HTTPS and are compatible with Python 3.10 syntax, DRF, drf-spectacular, Nuxt 4 and Vue 3. Storefront authentication and customer approval continue to be enforced by BuySupply's Django API.

## References

UPS Address Validation: https://github.com/UPS-API/api-documentation/blob/main/AddressValidation.yaml
USPS Addresses: https://developers.usps.com/addressesv3
USPS Prices: https://developers.usps.com/domesticpricesv3
Veeqo Rates: https://developers.veeqo.com/rate-shopping-api/operations/get-rates/
FedEx Rates: https://developer.fedex.com/api/en-us/catalog/rate/v1/docs.html
Echo Shipper: https://echo-api.redocly.app/shipper-api/introduction
DRF schema integration: https://drf-spectacular.readthedocs.io/en/stable/customization.html
Nuxt data fetching: https://nuxt.com/docs/4.x/getting-started/data-fetching


## Customer label purchases and future pricing (release 1.1.0)

DataPlus Settings > Shipping Services > Pricing & billing holds each customer’s commercial plan. Defaults are pilot mode, waived DataPlus fees, customer-paid postage, disabled label purchases, no approved purchase providers and a zero invoice limit. Staff can prepare percentage markups, per-label/minimum fees, own-account fees, monthly fees and provider/carrier/service overrides. Both market mode and enabled fees are required before any DataPlus fee applies. Saving draft prices does not post a charge.

The separate label schema is /api/shipping-services/docs/labels-openapi.json and the optional Python client is /api/shipping-services/docs/examples/labels (dataplus_labels.py, alongside dataplus_shipping.py). Supported purchases are one packed domestic parcel per quote through approved UPS, USPS, Veeqo or FedEx accounts. USPS needs completed payment enrollment, CRID/Mailer ID and approved labels/payments access. Direct UPS/FedEx require sender and recipient phones. Multiple-parcel and freight quotes remain calculation-only for customer label purchases. Restricted services or services needing additional booking options may be unavailable for purchase.

POST /labels requires quoteId, rateId, a stable idempotencyKey (12–120 letters/numbers/underscore/dot/colon/hyphen) and confirmPurchase:true. Require deliberate user confirmation or an approved server-side fulfillment action. Use a single-parcel rate with purchasable:true and review purchaseAmountMinor. The customer must have sufficient prepaid funds or an approved invoice limit. The backend saves one exclusive intent per quote and reserves its charge before contacting a carrier. Purchase responses include calculationOnly:false, id, status, customerDebitMinor, labelReady, labelUrl and trackingNumber. GET /labels lists recent history; GET /labels/{id} checks status; GET /labels/{id}/file reprints without another purchase. Each endpoint is customer-scoped.

Never automatically retry a carrier-create operation. After an interrupted API request, preserve the same quote/rate/idempotency key and inspect the saved purchase history. A duplicate request returns its original intent instead of buying again. needs_review or a stale submitting record retains its reserved balance. DataPlus staff verify the original carrier account, then recover the existing label or release the hold only after confirming that no purchase occurred. Uploading a verified label completes the original charge once; it does not call a carrier create endpoint.

Billing uses an append-only customer ledger. DataPlus staff record payments already received, confirmed carrier refunds/surcharges, and explicit monthly software fees. These entries do not charge a card or initiate a bank transfer. Monthly fees are rejected while in pilot mode or when fees are disabled, and a billing month can be posted only once. Original label prices remain unchanged after a policy change. Online card collection is not connected by this release; use approved invoicing or verified payments to fund prepaid balances.

Keep three amounts separate: DataPlus carrier cost (private), DataPlus’s price to the shipping customer, and the shipping customer’s own storefront delivery charge. BuySupply may offer free shipping to shoppers while still owing DataPlus for carrier postage.


## Company users and passwords

DataPlus master administrators use Settings > Shipping Services > Company users (/settings?tab=shipping-services&section=users). Select the shipping company and choose Add company user. Create a single-use setup link, or choose Set temporary password now. Existing users have Actions > Set temporary password. Resets revoke sessions and unused setup links, preserve the user’s Active status, and give 14 days to choose a permanent password. The customer chooses Actions > Change password inside /shipping; changing a password requires the current password and ends existing sessions. Expired temporary passwords allow only sign-out and password-change actions until resolved. Passwords and hashes are never returned by management APIs.


## Test with Swagger or Postman

Open /shipping/api-docs for the Swagger API explorer. The portal Documentation tab and staff Releases & documentation tab both link to it. Select Checkout calculations, choose Authorize, and paste a checkout key without the Bearer prefix. Expand POST /rates or POST /addresses/verify, choose Try it out, edit the public sample address/package, and Execute. Rate calls query this company's enabled accounts and service rules. Refreshing, leaving, or switching API tabs clears authorization; it is never saved to browser storage. Do not paste keys in URLs. Swagger runs on DataPlus with bundled assets and no external spec validator.

The Labels API tab documents purchases and can execute saved-label reads/downloads with a separate label-enabled key. Paid POST /labels is deliberately not executable in Swagger; use the portal purchase review or the Postman opt-in example. Calculation requests never purchase labels.

Download /api/shipping-services/docs/postman.json and /api/shipping-services/docs/postman-environment.json, import both into Postman, and select the environment. Set checkoutApiKey as a local secret value (or adapt authentication to your Postman Vault); do not share/export populated keys. baseUrl defaults to this DataPlus site. Checkout calculations contains rates, UPS street suggestions, ZIP lookup, and saved quotes. A successful rate call stores quoteId and clears rateId. Inspect the response and manually copy the desired eligible rate id into rateId.

Label history/status/reprints use labelApiKey. The purchase example is skipped by default; its saved JSON has confirmPurchase:false even without script support. For a deliberately reviewed real purchase, first enable the company's label access and funding, use a current single-parcel quote, set a separate authorized labelApiKey, and set allowPaidLabelPurchase=true for one request. A current Postman version is required. The pre-request script consumes that opt-in, generates a stable purchaseIdempotencyKey only if empty, and sets confirmPurchase:true. Preserve that key for the same purchase; change it deliberately only for a new shipment. After a timeout or needs_review result, inspect the purchase/status or contact DataPlus; never automatically retry carrier creation. Avoid enabling paid requests in unattended collection runs. USPS labels also require completed carrier payment enrollment.


## MCP connection for AI assistants

Shipping Services > MCP connection provides the authenticated Streamable HTTP endpoint at /api/shipping-services/mcp. It exposes address verification, rates, saved quotes, discovered services and documentation through the same company-scoped checkout key permissions. No MCP tools buy labels, charge money or modify settings. Download /api/shipping-services/docs/mcp for client setup, protocol versions and limits. Clients that require OAuth need a separate OAuth adapter; this release supports bearer API keys.


## Website checkout: ZIP estimate or full address (release 1.3.0)

Offer two choices in the cart/checkout shipping area: “Destination ZIP — estimate” and “Full shipping address — compare carriers.” The complete ship-from address and actual packed shipment always come from Django's cart resolver or the company's saved default origin. A destination ZIP alone cannot establish deliverability, residential status or every accessorial charge.

For a cart-page estimate, Nuxt sends this to BuySupply's Django endpoint, using its existing storefront customer token:

```json
{"cart_id":"cart-123","destination_mode":"zip","destination":{"postalCode":"10118","country":"US"}}
```

Django resolves the authorized cart, then POSTs /rates with destinationMode:"zip", to:{postalCode:"10118",country:"US"}, the full origin, and packed packages. The browser never sends DataPlus credentials or authoritative parcel prices/measurements. A configured company UPS/USPS ZIP lookup checks city/state and US coverage first; no street address is invented. If lookup cannot confirm a supported destination, the API returns HTTP 422 with code:"full_address_required" and fullAddressRequired:true. Show the full-address form and ask the shopper to calculate again.

ZIP rating is enabled for USPS Domestic Prices and Echo LTL. UPS, Veeqo and direct FedEx currently require full-address mode in this integration; their provider result is address_required rather than a zero price. BuySupply's live USPS and Echo connections returned rates without a destination street during release verification. Carrier availability, coverage, service filters and credentials still apply. Echo also needs the LTL data described below. A customer without an enabled UPS/USPS address lookup must use a full address.

A ZIP quote includes destinationMode:"zip", estimateOnly:true and fullAddressRequired:true. Display only rates with eligibleForEstimate:true, clearly labeled “Estimate.” Every ZIP rate has eligibleForCheckout:false and purchasable:false. Do not save it as the final delivery charge or buy a label from it. Rates can change after adding a street, unit, residential indicator, packed-cart changes or accessorials.

At checkout, collect the recipient's full street address, apartment/unit, city, state and ZIP. Call Django's shipping-address endpoint for UPS suggestions, or mode:"zip" to fill city/state. Display candidates for shopper selection; preserve unit, name and phone. A city/state lookup does not verify a street. If validation is unavailable, allow manual address entry and show its actual verification status.

Then send destination_mode:"address" (or omit it for existing integrations) to Django. It calls DataPlus with destinationMode:"address" and the full destination. Compare all enabled connected accounts, present rates with eligibleForCheckout:true, and save only the shopper-selected quoteId/rateId. Django reads the saved quote again, checks customer/cart ownership, destination, packed-cart revision, expiry and settings before accepting the selection. Final order confirmation must atomically check the same cart revision and saved shipping price; the example shipping-selection endpoint alone does not freeze a cart. Recalculate after any destination, cart, account, service or pricing change. Missing/failed rates are never free shipping. Show manual-quote/contact support when no valid option exists.

Use the updated downloads /api/shipping-services/docs/examples/python, /django and /nuxt. The DRF example includes ShippingQuotesView, ShippingSelectionView and ShippingAddressView, request serializers, a PostgreSQL calculation model and drf-spectacular annotations. Wire the three URL examples under BuySupply /api/v1/checkout/, retain its separate storefront authentication, add its approved-customer permission and per-user throttles, migrate the model, and implement DATAPLUS_CART_SHIPPING_RESOLVER. Nuxt's CheckoutShipping.vue provides both destination modes, estimate labels, stale-response protection and an addressRequired event for opening the surrounding address form. Its djangoBaseUrl points to BuySupply's storefront API; its only browser credential is the existing storefront token. Configure django-cors-headers for the Nuxt origin. Do not expose the DataPlus key through Nuxt public runtime config or call DataPlus directly from shoppers' browsers.

## Echo LTL freight in BuySupply

In the customer portal's Calculate rates tab choose “LTL freight · Echo.” Echo appears as not_applicable for a parcel-only calculation because freight class and pallets are required. Select an enabled Echo account under Carrier accounts and use its Shipping services tab to control which freight carriers/services may be offered.

For an LTL shipment group, Django obtains the actual freight class, pallet count, total handling weight, handling dimensions and pickup/delivery accessorials from approved shipping data. Never infer a freight class or accept browser-supplied carrier prices. Quote different origins/handling groups separately. Use providers:["echosync"] so parcel carriers do not quote pallet freight as an ordinary box. The current Echo rating request uses ZIPs, total pounds, class, pallets, pickup date and the selected residential/liftgate accessorials; dimensions remain part of the validated shipment record. Freight costs can change after carrier review, dimensions, class verification or additional accessorials.

```json
{
  "destinationMode":"zip",
  "from":{"line1":"388 South Ave","city":"Staten Island","state":"NY","postalCode":"10303","country":"US"},
  "to":{"postalCode":"10118","country":"US"},
  "providers":["echosync"],
  "packages":[{"weight":150,"weightUnit":"lb","length":48,"width":40,"height":36,"dimensionUnit":"in"}],
  "freight":{"class":"70","pallets":1,"originResidential":false,"residential":false,"originLiftgate":false,"deliveryLiftgate":false}
}
```

These example values must be replaced with actual shipment data. For final checkout use the full destination and destinationMode:"address". The API calculates freight costs only; it does not book a truck, schedule a pickup or print a bill of lading.

## Carrier service controls, recent requests and expense reports

Customer administrators open /shipping?tab=accounts, choose Carrier settings, then Shipping services. Each carrier's discovered services have individual enable/disable switches, search, enable/disable shown and a “Disable special-purpose” draft preset. Save services applies the changes to this company only. The preset covers Media/Library Mail, marketing/nonprofit/printed matter, presort and destination-entry services such as DDU/DSCF/DNDC. Enabling these services never bypasses content, branded-packaging, carrier-contract or mailing-arrangement checks. Run representative parcel/freight calculations to discover additional services; the API does not promise an exhaustive static service list independent of shipment/account eligibility. The Account connection tab chooses DataPlus versus customer-owned credentials and the carrier account switch. Existing global selected-services mode is preserved; explicitly disabled services always stay excluded. Old quotes become stale after a settings change.

DataPlus master staff manage the same company preferences at /settings?tab=shipping-services&section=carriers. Recent requests and Expenses have dedicated staff sections and customer tabs (/shipping?tab=requests and /shipping?tab=expenses). Staff select a company; portal reports always use the signed-in company. Checkout API keys and MCP tools do not grant access to financial reports, user management or API key recovery.

Recent requests retains up to 90 days of rate/address/quote/label and business MCP tool summaries: request ID, time, source, operation, status, duration, rate count and safe provider statuses. Filter by date, source, operation and result. Pagination is 50 rows. Address payloads, passwords, API keys, raw carrier replies and private pricing are excluded. MCP initialization/discovery and report viewing do not clutter business request history. Metadata recording is best-effort after response completion; billing records remain transactional.

Expenses reports posted DataPlus label charges, software fees and signed adjustments over the selected period (up to 366 days), with daily charges/refunds and carrier/service breakdowns. It excludes rate estimates, purchase reservations and payments that fund the account. Customer-owned carrier postage is billed by that carrier; only any actual DataPlus fees appear in this ledger. Historical refunds lacking a saved purchase link remain in Other charges / adjustments. Totals cover the complete date range even when the entry table shows only its latest 100 rows. CSV exports include up to 10,000 entries; choose a shorter range above that limit. Dates use America/New_York with inclusive start/end days. Refunds are negative expenses. Pilot DataPlus fees stay waived and customer purchases stay disabled until deliberately approved; no card processor is activated by this release.

## View a previously created API key

Company administrators use /shipping?tab=keys, Actions > View API key, then confirm their current Shipping Services password. New keys have encrypted recovery storage, are audited when revealed, are never returned in workspace/list responses, and hide after one minute in the reveal dialog. Revocation deletes the encrypted recovery copy and immediately blocks authentication. Passwords are not logged. Existing hash-only keys cannot be reconstructed: create a replacement, update Django/MCP privately, verify the new key, then revoke the old key. Deployment never rotates keys automatically.

## Claude clients

The MCP connection tab contains Claude Code, Claude Desktop and Codex setup. Claude Code uses authenticated Streamable HTTP and a private environment-variable header. Claude Desktop can use the downloadable dependency-free Node.js 20+ stdio bridge at /api/shipping-services/docs/examples/claude. Configure its absolute file path and inherit DATAPLUS_SHIPPING_API_KEY from the desktop application's private environment, then restart the application. See /api/shipping-services/docs/mcp for the exact configuration, protocol support and five calculation-only tools. OAuth-only web connectors need a separate OAuth adapter; this release does not advertise that adapter.


## Services mapped to their carrier (release 1.3.1)

Open Services & rules and click any carrier, such as USPS, UPS or FedEx, to open its service popup. Every discovered carrier is included, including freight carriers returned by Echo. Services from Veeqo are mapped to their actual delivery carrier rather than mixed into a flat list. Each service shows its connection and an On/Off switch. Save services applies the preferences to this company only. The carrier-wide switch controls that carrier across connected accounts. Carrier accounts also have clickable names; Veeqo/Echo connections first show their returned carriers, then that carrier's own services. Connection-specific service changes preserve the other accounts' preferences. Existing service identifiers, eligibility rules, pricing and purchase permissions are unchanged.

API keys opens on Active keys. Revoked access contains all previously revoked keys, including temporary verification entries, with creation/last-use metadata. Revoked secrets remain unavailable; this view preserves audit history without cluttering current API access.

## Why USPS direct and Veeqo service lists differ

The direct USPS Prices API exposes detailed rate/packaging variants, including cubic tiers, soft packs, single-piece and special-purpose mail. These are not all separate delivery services suitable for an ordinary checkout parcel. Veeqo uses its own service identifiers and may return one USPS Ground Advantage (1-70 lb) offering for the same package. Its API also excludes carriers/services hidden in Veeqo's Shipping settings. DataPlus cannot enable an offering that Veeqo does not return.

Service switches remain source-specific: disabling one direct-USPS variant does not disable the Veeqo offering. Disable the USPS carrier to exclude USPS across all connected accounts. Discovered lists accumulate from actual quote results; their counts do not represent the complete carrier catalog or a count of unique mail classes. Keep packaging/content eligibility checks in place even for enabled options. Soft-pack rates require packaging measurements that a generic carton does not establish and remain review-only.

References: [Veeqo rate API and its filtering rules](https://developers.veeqo.com/rate-shopping-api/operations/get-rates/), [USPS Domestic Prices API](https://developers.usps.com/domesticpricesv3), and [USPS Ground Advantage pricing and packaging standards](https://pe.usps.com/text/dmm300/283.htm).

## Item packing and prepared comparisons (release 1.5.0)

POST /rates/plan accepts items for automatic packing, options for complete caller-prepared shipments, or both. Company-specific cartons/pallet limits live in Services & rules > Packing & comparison rules. It compares complete eligible carrier prices for separate units, compatible combined cartons, approved freight groups and supported mixed plans. Actual weight, UOM/quantity conversions, stacking/rotation permissions and verified freight classes must come from BuySupply's trusted product/cart data. DIM weight is a comparison reference, never an invented physical weight or a replacement for carrier quotes. Read the [packing and checkout guide](/api/shipping-services/docs/planning) for input/output examples and limits.

The Django resolver can return shipping_items and/or shipping_options. The example supports both and returns a compact shipping price; the Nuxt example displays that price and saves its opaque selection on Django. Detailed packing/rating decisions are available only in scoped Recent requests > Calculation. MCP uses shipping_compare_options and the planning documentation resource. Planned quotes are calculation-only and cannot be used to buy labels. Existing /rates continues to accept up to 10 packed parcels.

USPS main-service switches apply across direct USPS/Veeqo and future variants in that family. Expand each main service to fine-tune its source-specific variants. All account/carrier/family/variant restrictions apply on REST and MCP. Saving existing preferences never silently enables previously disabled variants.
