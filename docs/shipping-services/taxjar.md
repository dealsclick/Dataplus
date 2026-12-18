# TaxJar shipping and tax checkout

Shipping Services can return shipping prices and checkout tax in the same request. This is calculation only: it does not create an order, collect a payment or report a tax transaction.

## Configure independent tax accounts

- Native DataPlus: **Settings > TaxJar (DataPlus)**, `/settings?tab=taxjar`. Its account, enable switch and sandbox/production environment are separate from Shipping Services.
- DataPlus staff: **Settings > Shipping Services > TaxJar service**. Configure the platform's managed TaxJar connection, then select a shipping company to configure that company's account.
- Company users: sign in at `/shipping`, then open **TaxJar**. A company administrator can use its own TaxJar token or the platform's managed connection. Viewers can inspect settings and calculate; they cannot save credentials.

Managed companies must provide their own registered nexus addresses. These override the platform account's nexus configuration for that company's requests. Native DataPlus tax settings are never used as a Shipping Services fallback. Tokens are encrypted on the server and never returned to checkout, Postman, Nuxt or MCP. Switching environment requires a matching own-account token.

Sandbox responses validate integration and are explicitly marked `sandbox`; they cannot finalize a checkout. Use the merchant's production token/settings and complete addresses for final totals.

## UNSPSC mappings and SKU overrides

BuySupply can pass its catalog's UNSPSC directly as `tax.items[].unspsc` and its merchant SKU as `tax.items[].sku`. UNSPSC and TaxJar product tax codes are different taxonomies. DataPlus does not guess a conversion or derive exemptions from product names, freight classes or UNSPSC prefixes.

Open **Product tax mapping** in the native DataPlus TaxJar tab, the staff-selected shipping company's TaxJar settings, or the company's Shipping Console **TaxJar** tab. Add an exact eight-digit UNSPSC mapping or a case-sensitive SKU override, choose a reviewed TaxJar category from the searchable live category list, then save. An explicit **Standard taxability** rule omits a special TaxJar category; it is not an exemption. No mappings are preloaded automatically.

Each line uses this precedence:

1. This company's saved SKU override, including an explicit standard-treatment override.
2. A caller-supplied `productTaxCode` from a reviewed TaxJar classification.
3. This company's exact UNSPSC mapping.
4. With neither SKU nor UNSPSC nor an explicit code, the existing TaxJar default product treatment remains available for older integrations.

If SKU or UNSPSC is supplied and no rule or explicit code applies, tax requires review. Send UNSPSC as an **eight-digit string**, preserving leading zeros. Numbers, partial codes and prefix matches are rejected or remain unmapped. `id` remains the unique cart-line ID; it is not implicitly treated as a SKU. Surrounding whitespace is trimmed; SKU case is preserved.

Native, provider and shipping-company rules are independent. A company using the managed TaxJar connection still uses only its own mappings, never the provider's rules or another company's catalog. Saving a mapping preserves the saved token, environment, nexus and connection-verification timestamp. It increments a separate mapping revision, invalidates cached tax totals and marks older saved-quote totals for recalculation. Historical classification evidence is retained.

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
    "items":[{"id":"cart-line-1","sku":"PAPER-A4","unspsc":"14111500","quantity":2,"unitAmountMinor":1500,"discountMinor":200}]
  }
}
```

All `*Minor` values are integer US cents. `unitAmountMinor` is the price of one unit; `discountMinor` is the total discount for that line. Item IDs must be unique per cart line. The example requires a reviewed `PAPER-A4` SKU override or `14111500` mapping before its tax can be calculated. These identifiers are illustrative, not a taxability recommendation. An optional `productTaxCode` must be a TaxJar category code, never the UNSPSC value.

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
    "expiresAt":"the earlier shipping/tax deadline",
    "classification": {
      "revision":3,
      "resolved":true,
      "unmappedCount":0,
      "decisions":[{"lineId":"cart-line-1","sku":"PAPER-A4","unspsc":"14111500","source":"unspsc_mapping","mappingKey":"14111500","treatment":"standard","productTaxCode":null}]
    }
  }
}
```

The figures above illustrate the response shape, not an applicable tax rate. `quote.status` describes shipping availability. Only `checkout.checkoutReady`, its expiration and the current cart determine whether the tax total is ready for checkout. Sandbox or ZIP-only estimates have `checkoutReady:false`.

For unmapped products the same HTTP 200 shipping response includes `checkout.status:"review_required"`, `checkout.error.code:"tax_mapping_required"`, `checkoutReady:false`, `taxAmountMinor:null`, `totalAmountMinor:null` and `classification.decisions` identifying each unresolved line. The TaxJar Taxes API is not called for that cart. Shipping rates remain available. Never interpret null as zero tax or finish payment with an unresolved classification. A changed mapping similarly returns `tax_changed` for old saved totals; recalculate the selected rate.

Keep classification details in Django's request/admin logs or the Shipping Console's request detail. The Nuxt storefront can continue showing only shipping, tax and total plus a concise review message; it does not need to display internal rule details. The response's `classification.revision` and per-line `source` explain the mapping decision without exposing credentials or carrier costs.

## Read-only mapping API

The same company key with `rates:read` can use these calculation/reference endpoints:

| Method and path under `/api/shipping-services/v1` | Result |
| --- | --- |
| `GET /tax/categories?search=clothing&limit=50&offset=0` | Current connection's TaxJar category code/name/description, cached briefly. |
| `GET /tax/mappings?kind=unspsc&search=1411&limit=25&offset=0` | Only this company's saved rules, revision and pagination. Omit `kind` for both kinds; use `sku` for overrides. |
| `POST /tax/resolve` | Accepts the same tax cart (`{"items":[...]}`), returns classification decisions without calling the TaxJar Taxes API. No addresses or shipping price needed. |

Reference responses contain `items`, `total`, `hasMore` and `nextOffset`; page sizes are 1–100. Category offsets are at most 5,000; mapping offsets are at most 10,000. Map search covers key, label and TaxJar code. Category search covers code, name and description. These references contain no tokens or raw product/catalog records. API keys and MCP cannot edit mappings.

Mapping administration uses the existing authenticated, same-origin JSON settings APIs:

| Scope | Base path | Who may save |
| --- | --- | --- |
| Native DataPlus | `/api/taxjar` | Staff with Integrations credentials permission, within the LINQ company guard. |
| Shipping provider | `/api/shipping-services/admin/taxjar` | Master DataPlus administrator. |
| Selected shipping company | `/api/shipping-services/admin/customers/SHIPPING_CUSTOMER_UUID/taxjar` | Master DataPlus administrator. |
| Signed-in Shipping Console company | `/api/shipping-services/portal/taxjar` | Company administrator with session and CSRF header. |

Each base supports `GET /mappings`, `PUT /mappings`, `GET /categories` and `POST /resolve`. Read the revision first, then send an atomic update with at most 1,000 combined upserts/deletes:

```json
{
  "revision":0,
  "upserts":[{"kind":"unspsc","key":"14111500","treatment":"standard","productTaxCode":null,"label":"Example only: merchant-reviewed paper classification"}],
  "deletes":[]
}
```

This example demonstrates the contract, not a recommended classification. A category rule instead uses `treatment:"category"` and a `productTaxCode` selected from that scope's current `/categories` response. SKU overrides use `kind:"sku"` and the exact SKU as `key`. Deletion entries contain only `kind` and `key`. Unknown codes are refused, duplicate keys in one update are refused, and stale revisions return HTTP 409 without partial writes. A workspace can hold up to 10,000 rules. Changes are audited with the administrator and revision. No owner/company ID is accepted in a customer request body.

## Recalculate after selecting another shipping option

```http
POST /api/shipping-services/v1/quotes/YOUR_SAVED_QUOTE_ID/tax
```

```json
{"rateId":"THE_NEW_SELECTED_RATE_ID"}
```

Use the same company API key with `rates:read`. The server retrieves the original cart, addresses and chosen shipping amount from that company's unexpired saved quote. It does not accept replacement prices or tax amounts on this endpoint. A changed cart needs a new `/rates` request. Bind saved quote IDs to the authenticated storefront customer/cart on Django as well as keeping the DataPlus company key private.

A failed tax request returns `checkout.status:"unavailable"`, `taxAmountMinor:null`, `totalAmountMinor:null` and `checkoutReady:false`, while shipping results remain available. Do not turn missing tax into $0 or submit an order using stale totals. Successful calculations are cached briefly per merchant, cart, addresses, shipping price, environment, credential revision and mapping revision.

## Merchant origin and approved customer exemptions

If the merchant's tax-sourcing origin differs from the carrier ship-from address, send a complete `tax.origin` address. It affects TaxJar only; carrier rating retains the original shipping origin.

An optional `tax.customerReference` identifies an existing approved customer in TaxJar. Django should populate it from its own verified customer records. Own-account connections send that TaxJar customer ID as supplied. Managed connections send `dps:SHIPPING_COMPANY_ID:CUSTOMER_REFERENCE` so merchants cannot share an exemption identity accidentally. Register that namespaced customer in the managed TaxJar account first. This integration does not create customers or approve exemption certificates.

Full shipping addresses support final calculations. `destinationMode:"zip"` continues to return preliminary estimates using supported carriers. A street-level production tax recalculation is required before completing checkout.

## Django / Nuxt integration

Use the helper [django_checkout_tax.py](examples/django_checkout_tax.py) from Django 4.1/DRF. Load quantities, prices, discounts, SKU and category UNSPSC from your authoritative PostgreSQL/MongoDB product/customer data, never from Nuxt-submitted prices or classifications. Keep UNSPSC as a string in that data model. Category UNSPSC can be copied to every cart line in that category; a saved SKU override handles exceptions without changing BuySupply's catalog category. Keep the DataPlus API key in Django server settings. Nuxt 4/Vue calls your Django endpoint with the existing storefront customer authentication; no TaxJar or DataPlus token belongs in public Nuxt configuration.

The [CheckoutShippingTax.vue](examples/CheckoutShippingTax.vue) example displays only the selected shipping, tax and total. Recompute after address, cart or shipping-rate changes. Your existing checkout/order service remains responsible for payment and order creation after validating fresh production totals.

Swagger and Postman include tax reference/resolve calls, `tax` under `RateRequest` and the saved-quote tax endpoint. MCP's `shipping_calculate_rates` accepts the same optional cart. `shipping_calculate_checkout_totals` recalculates a selected saved rate. `shipping_get_tax_categories`, `shipping_get_tax_mappings` and `shipping_resolve_tax_items` expose the read-only references and classification preview. MCP cannot buy, void, refund, edit mappings or change credentials.

Provider contracts: [TaxJar Taxes API](https://developers.taxjar.com/api/reference/), [calculation guidelines](https://developers.taxjar.com/integrations/sales-tax-calculations/), [sandbox testing](https://developers.taxjar.com/integrations/testing/), [merchant/platform account guidance](https://support.taxjar.com/article/967-taxjar-api-for-marketplaces).

## Native DataPlus API

Authenticated DataPlus staff use `GET /api/taxjar` for safe connection status, `PUT /api/taxjar` to save scoped settings, and `POST /api/taxjar/test` for connection verification. Credential writes require Integrations credentials permission and same-origin JSON. Native operations remain within the existing LINQ company boundary.

`POST /api/taxjar/calculate` accepts `{cart,from,to,shippingAmountMinor}` and returns the same checkout-total shape using only the native connection. `cart` contains the `items`, optional `customerReference` and optional tax `origin` described above. This API does not inherit a Shipping Services customer or provider token. Its calculations do not overwrite imported marketplace tax or create orders or tax reporting transactions.
