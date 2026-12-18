# TaxJar shipping and tax checkout

Shipping Services can return shipping prices and checkout tax in the same request. This is calculation only: it does not create an order, collect a payment or report a tax transaction.

## Configure independent tax accounts

- Native DataPlus: **Settings > TaxJar (DataPlus)**, `/settings?tab=taxjar`. Its account, enable switch and sandbox/production environment are separate from Shipping Services.
- DataPlus staff: **Settings > Shipping Services > TaxJar service**. Configure the platform's managed TaxJar connection, then select a shipping company to configure that company's account.
- Company users: sign in at `/shipping`, then open **TaxJar**. A company administrator can use its own TaxJar token or the platform's managed connection. Viewers can inspect settings and calculate; they cannot save credentials.

Managed companies must provide their own registered nexus addresses. These override the platform account's nexus configuration for that company's requests. Native DataPlus tax settings are never used as a Shipping Services fallback. Tokens are encrypted on the server and never returned to checkout, Postman, Nuxt or MCP. Switching environment requires a matching own-account token.

The supplied sandbox token has been verified against TaxJar's sandbox. Sandbox responses validate integration and are explicitly marked `sandbox`; they cannot finalize a checkout. Use the merchant's production token/settings and complete addresses for final totals.

## One call for shipping and tax

Your Django checkout builds prices, quantities, discounts and package measurements from its approved cart/catalog data, then calls:

```http
POST /api/shipping-services/v1/rates
Authorization: Bearer YOUR_COMPANY_DATAPLUS_API_KEY
Content-Type: application/json
```

```json
{
  "from": {"line1":"388 South Ave","city":"Staten Island","state":"NY","postalCode":"10303","country":"US"},
  "to": {"line1":"350 5th Ave","city":"New York","state":"NY","postalCode":"10118","country":"US"},
  "packages": [{"weight":1,"weightUnit":"lb","length":9,"width":7,"height":7,"dimensionUnit":"in"}],
  "tax": {
    "currency":"USD",
    "items":[{"id":"cart-line-1","quantity":2,"unitAmountMinor":1500,"discountMinor":200,"productTaxCode":"20010"}]
  }
}
```

All `*Minor` values are integer US cents. `unitAmountMinor` is the price of one unit; `discountMinor` is the total discount for that line. Item IDs must be unique per cart line. `productTaxCode` is optional and must come from the merchant's TaxJar product-category mapping. The example's `20010` is TaxJar's clothing category; choose codes that match your products. Do not infer taxability from a shipping/freight category.

The response retains `rates` and adds `checkout`. The first tax calculation uses the least expensive enabled eligible shipping rate. `checkout.rateId` identifies that rate, and `shippingAmountMinor` is its actual customer-facing shipping price. TaxJar determines shipping taxability; DataPlus does not multiply a ZIP tax rate by a subtotal.

```json
{
  "quoteId":"YOUR_SAVED_QUOTE_ID",
  "rates":[{"id":"THE_SELECTED_RATE_ID","carrier":"UPS","service":"UPS Ground","amountMinor":800,"eligibleForCheckout":true}],
  "checkout": {
    "rateId":"THE_SELECTED_RATE_ID",
    "status":"ready",
    "checkoutReady":true,
    "subtotalMinor":2800,
    "shippingAmountMinor":800,
    "taxAmountMinor":288,
    "totalAmountMinor":3888,
    "currency":"USD",
    "expiresAt":"the earlier shipping/tax deadline"
  }
}
```

The figures above illustrate the response shape, not an applicable tax rate. `quote.status` describes shipping availability. Only `checkout.checkoutReady`, its expiration and the current cart determine whether the tax total is ready for checkout. Sandbox or ZIP-only estimates have `checkoutReady:false`.

## Recalculate after selecting another shipping option

```http
POST /api/shipping-services/v1/quotes/YOUR_SAVED_QUOTE_ID/tax
```

```json
{"rateId":"THE_NEW_SELECTED_RATE_ID"}
```

Use the same company API key with `rates:read`. The server retrieves the original cart, addresses and chosen shipping amount from that company's unexpired saved quote. It does not accept replacement prices or tax amounts on this endpoint. A changed cart needs a new `/rates` request. Bind saved quote IDs to the authenticated storefront customer/cart on Django as well as keeping the DataPlus company key private.

A failed tax request returns `checkout.status:"unavailable"`, `taxAmountMinor:null`, `totalAmountMinor:null` and `checkoutReady:false`, while shipping results remain available. Do not turn missing tax into $0 or submit an order using stale totals. Successful calculations are cached briefly per merchant, cart, addresses, shipping price, environment and credential revision.

## Merchant origin and approved customer exemptions

If the merchant's tax-sourcing origin differs from the carrier ship-from address, send a complete `tax.origin` address. It affects TaxJar only; carrier rating retains the original shipping origin.

An optional `tax.customerReference` identifies an existing approved customer in TaxJar. Django should populate it from its own verified customer records. Own-account connections send that TaxJar customer ID as supplied. Managed connections send `dps:SHIPPING_COMPANY_ID:CUSTOMER_REFERENCE` so merchants cannot share an exemption identity accidentally. Register that namespaced customer in the managed TaxJar account first. This integration does not create customers or approve exemption certificates.

Full shipping addresses support final calculations. `destinationMode:"zip"` continues to return preliminary estimates using supported carriers. A street-level production tax recalculation is required before completing checkout.

## Django / Nuxt integration

Use the helper [django_checkout_tax.py](examples/django_checkout_tax.py) from Django 4.1/DRF. Load cart prices and TaxJar category mappings from your authoritative PostgreSQL/MongoDB product/customer data, never from Nuxt-submitted prices. Keep the DataPlus API key in Django server settings. Nuxt 4/Vue calls your Django endpoint with the existing storefront customer authentication; no TaxJar or DataPlus token belongs in public Nuxt configuration.

The [CheckoutShippingTax.vue](examples/CheckoutShippingTax.vue) example displays only the selected shipping, tax and total. Recompute after address, cart or shipping-rate changes. Your existing checkout/order service remains responsible for payment and order creation after validating fresh production totals.

Swagger includes `tax` under `RateRequest` and the saved-quote tax endpoint. MCP's `shipping_calculate_rates` accepts the same optional cart. `shipping_calculate_checkout_totals` recalculates a selected saved rate. Both are calculation tools; MCP cannot buy, void, refund or change credentials.

Provider contracts: [TaxJar Taxes API](https://developers.taxjar.com/api/reference/), [calculation guidelines](https://developers.taxjar.com/integrations/sales-tax-calculations/), [sandbox testing](https://developers.taxjar.com/integrations/testing/), [merchant/platform account guidance](https://support.taxjar.com/article/967-taxjar-api-for-marketplaces).

## Native DataPlus API

Authenticated DataPlus staff use `GET /api/taxjar` for safe connection status, `PUT /api/taxjar` to save scoped settings, and `POST /api/taxjar/test` for connection verification. Credential writes require Integrations credentials permission and same-origin JSON. Native operations remain within the existing LINQ company boundary.

`POST /api/taxjar/calculate` accepts `{cart,from,to,shippingAmountMinor}` and returns the same checkout-total shape using only the native connection. `cart` contains the `items`, optional `customerReference` and optional tax `origin` described above. This API does not inherit a Shipping Services customer or provider token. Its calculations do not overwrite imported marketplace tax or create orders or tax reporting transactions.
