# DataPlus Shipping Services — checkout integration v1

The checkout API calculates shipping costs and returns selectable address suggestions. Rate and address requests never buy postage. A separate, opt-in customer label API is available only when DataPlus approves the customer, provider and billing limit. A saved quote is an estimate, not a purchased shipment or a carrier price guarantee. Freight bookings, pickups, orders, inventory and marketplace operations remain outside this service.

Customer portal: https://dataplusapp.duckdns.org/shipping

API base: https://dataplusapp.duckdns.org/api/shipping-services/v1

OpenAPI schema: /api/shipping-services/docs/openapi.json

## Account setup

A DataPlus master administrator creates the customer under Settings > Shipping Services, grants specific shared carrier accounts, and creates a setup link for the customer's administrator. Setup links expire after 48 hours and work once. The recipient sets their own password. Portal credentials are separate from DataPlus staff credentials and from BuySupply storefront customer/staff tokens.

The customer administrator selects shared or own credentials independently for UPS, USPS, Veeqo, Echo Freight and FedEx. Shared accounts require an explicit DataPlus grant. Own credentials are encrypted at rest; blank credential fields preserve saved values. Customer changes never alter DataPlus fulfillment preferences or another customer's configuration. A revoked grant, disabled customer or revoked API key takes effect on subsequent requests.

Direct FedEx needs its Rates and Transit Times API client ID, client secret and account number. UPS needs client ID, client secret and account number. USPS needs its consumer key/client ID and secret for Addresses and Prices API access; EPS payment enrollment is not needed for calculation. Veeqo needs an API key or supported access token. Echo needs its Shipper username and API key. Save the matching production/test environment for direct UPS, USPS and FedEx connections. Authentication alone does not establish that every rate/address scope is approved.

API keys are shown once and can be revoked. Checkout keys have only rates:read and addresses:verify scopes. Customer administrators may deliberately create a separate fulfillment key with labels:read and labels:purchase scopes; existing checkout keys never gain purchase permissions. Store a key in Django's private deployment environment as DATAPLUS_SHIPPING_API_KEY. Never place it in Nuxt public runtime configuration, browser localStorage, a URL, MongoDB product documents, or a search index. The API uses server-to-server HTTPS and deliberately does not enable browser CORS access.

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

Customer carrier/service settings are applied server-side. Carrier filters apply across every account, so disabling UPS also removes UPS services returned through Veeqo. Account enable/disable controls remain independent of these filters. The Services tab learns the services returned to this customer after rate calculations. Customers can allow all returned services, disable individual services, or use a selected-service allowlist. New services are excluded automatically when selected-service mode is active. Missing/disabled connections are shown explicitly.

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

Add freight with class and pallets; use one package representing the total handling group's packed weight/dimensions. Optional flags: residential, originResidential, originLiftgate and deliveryLiftgate. Example: {"class":"70","pallets":1,"residential":false,"deliveryLiftgate":true}. Class must be correctly assigned by the shipper. Freight accessorials affect the estimate. No freight booking occurs. V1 does not calculate truckload, international, customs, hazardous-material or multi-origin consolidated freight.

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
