# DataPlus Shipping MCP

The shipping MCP server exposes company-scoped address verification, carrier rate calculations, saved quotes, service discovery and integration documentation. It uses the same company/carrier/service controls as the REST API. It has no purchase, payment, booking, settings-write, staff-management or credential-management tools.

## Connection

Endpoint: https://dataplusapp.duckdns.org/api/shipping-services/mcp

Transport: Streamable HTTP, stateless JSON responses. Supported MCP protocol versions: 2025-11-25, 2025-06-18 and 2025-03-26. Newer clients must negotiate one of these versions. This endpoint is for an MCP client, not a browser page. GET returns 405 after authentication because no persistent SSE stream is offered.

Create a separate, read-only company API key under Shipping Services > API keys. Keep Allow label purchases off. Supply it in the Authorization header as Bearer followed by the key. Do not put keys in the URL, chat, shared configuration, browser storage, source control, tool arguments or screenshots. A key identifies exactly one shipping customer. Staff logins, customer portal cookies and BuySupply storefront JWTs are not accepted. Revoking a key or disabling the customer blocks the next MCP HTTP request; there are no long-lived MCP sessions to retain access.

For clients that support environment-backed bearer tokens, set DATAPLUS_SHIPPING_API_KEY privately in the client’s launch environment and configure the endpoint with that variable. For example, Codex config.toml:

```toml
[mcp_servers.dataplus_shipping]
url = "https://dataplusapp.duckdns.org/api/shipping-services/mcp"
bearer_token_env_var = "DATAPLUS_SHIPPING_API_KEY"
```

Clients with a custom-header setting can send Authorization: Bearer <your local secret>. Header syntax and environment-variable interpolation vary by client. Use its secret store rather than a shared file. This release uses API-key authentication; OAuth-only clients need an OAuth adapter/authorization service before they can connect. OAuth login and app-directory publication are not included.

## Tools

| Tool | Purpose | Required scope |
| --- | --- | --- |
| shipping_get_services | List only enabled, granted, configured accounts and enabled discovered services | rates:read |
| shipping_verify_address | UPS street suggestions or ZIP city/state lookup with USPS fallback | addresses:verify |
| shipping_calculate_rates | Compare estimates for packed parcels or an Echo freight handling group | rates:read |
| shipping_get_quote | Read a current quote owned by this company | rates:read |
| shipping_calculate_checkout_totals | Recalculate TaxJar for the selected rate in a saved quote | rates:read |
| shipping_get_tax_categories | Search current TaxJar category codes and descriptions | rates:read |
| shipping_get_tax_mappings | Read only this company's reviewed UNSPSC mappings / SKU overrides | rates:read |
| shipping_resolve_tax_items | Preview per-line tax classification without calling the Taxes API | rates:read |
| shipping_get_documentation | Integration, OpenAPI, MCP or section freight for class meanings and prerequisites | rates:read |

All tools are declared read-only and return calculationOnly:true. Carrier calculations contact enabled upstream services and save short-lived quotes/audit metadata. Monetary values are integer USD cents. Internal carrier costs, pricing rules, account credentials and upstream booking identities are omitted. Tools are not available without their required key scope. Documentation resources are available to authenticated calculation/address keys.

Inputs to shipping_calculate_rates and shipping_verify_address match the REST calculation OpenAPI. No customerId, tenantId, price or purchase field is accepted. Omit providers to query all enabled accounts; optional from uses the saved company origin. Use the actual packed cartons, one quote per origin. Multi-parcel and Echo freight estimates remain calculations. The MCP layer does not infer packaging from products or call operational orders.

Example request for shipping_verify_address:

```json
{"mode":"zip","postalCode":"10118","country":"US"}
```

Example request for shipping_calculate_rates:

```json
{
  "from":{"line1":"388 South Ave","city":"Staten Island","state":"NY","postalCode":"10303","country":"US"},
  "to":{"line1":"350 5th Ave","city":"New York","state":"NY","postalCode":"10118","country":"US"},
  "packages":[{"weight":1,"weightUnit":"lb","length":9.5,"width":7,"height":7,"dimensionUnit":"in"}],
  "residential":false
}
```

Suggested prompt: “Verify this destination, show address suggestions for my review, then compare enabled carrier services for a 1 lb 9.5 × 7 × 7 inch package. Show eligible estimates in dollars and the quote expiration. Do not buy a label.”

## Documentation resources

- dataplus-shipping://docs/integration
- dataplus-shipping://docs/openapi
- dataplus-shipping://docs/mcp
- dataplus-shipping://docs/freight

The public Swagger explorer remains at /shipping/api-docs and Postman downloads remain under /api/shipping-services/docs/. Those tools test REST calls; MCP clients initialize the MCP connection, list tools, then call them.

## Limits and errors

MCP shares the API’s per-customer 60 HTTP requests/minute across all keys, including discovery and initialization. Address calls also share the address-check limit. HTTP 429 includes Retry-After. Requests are limited to 200 KB and rate inputs to 10 packed parcels; JSON-RPC batches are unsupported. A request may call only the registered read-only tools. Cross-origin browser requests are rejected; use a trusted MCP client/server. No browser CORS access is enabled.

Expired quotes or changed customer/settings/account configuration require recalculation. Carrier failures remain visible per provider. Never interpret unavailable or empty rates as free shipping. Tool failures return isError:true; HTTP-level authentication, origin, body-size and rate-limit failures use the corresponding HTTP status. Tool audit records contain the tool name, actor and customer, not API keys or input addresses.

## Claude Code

Set DATAPLUS_SHIPPING_API_KEY privately in the environment that starts Claude Code. Merge this entry into .mcp.json, preserving other configured servers:

```json
{
  "mcpServers": {
    "dataplus_shipping": {
      "type": "http",
      "url": "https://dataplusapp.duckdns.org/api/shipping-services/mcp",
      "headers": {"Authorization": "Bearer ${DATAPLUS_SHIPPING_API_KEY}"}
    }
  }
}
```

Claude Code supports environment-variable expansion in HTTP headers. See its [MCP configuration documentation](https://code.claude.com/docs/en/mcp). The configuration above contains a variable reference, never an actual key.

## Claude Desktop

Download /api/shipping-services/docs/examples/claude and save dataplus_shipping_mcp.cjs locally. It uses Node.js 20+ with no external dependencies, communicates with Claude over stdio, and forwards requests only to the trusted DataPlus HTTPS endpoint. It does not automatically retry requests or log keys/payloads. Set DATAPLUS_SHIPPING_API_KEY in the private environment inherited by Claude Desktop; do not put it in chat or a shared config file.

In Claude Desktop, open Developer > Edit Config. Merge this entry into the existing mcpServers object, preserving other servers, and replace the path with the actual absolute path to the downloaded script:

```json
{
  "mcpServers": {
    "dataplus_shipping": {
      "command": "node",
      "args": ["C:\\DataPlus\\dataplus_shipping_mcp.cjs"]
    }
  }
}
```

On macOS/Linux, use the script’s absolute local path in args and the absolute Node executable path if Node is not on the application’s PATH. Fully quit and reopen Claude Desktop after changing its config or environment. If it cannot start the bridge, confirm Node and the private environment setting; diagnostics never print the key. Do not add the script’s parent directory as a filesystem tool: the bridge exposes shipping calculations only. See [local MCP configuration](https://modelcontextprotocol.io/docs/develop/connect-local-servers).

This bridge is for the Desktop stdio configuration. OAuth-only claude.ai web connectors still require an OAuth authorization adapter; API-key authentication is not an OAuth login.

## Viewing a company API key again

Company administrators can open Shipping Services > API keys > Actions > View API key and confirm their current Shipping Services password. Newly created keys are encrypted on the server for recovery, and each reveal is scoped, rate-limited and audited. The reveal is held in page memory only and automatically hides after one minute. Revoked keys cannot be viewed. Older keys that were stored only as hashes cannot be recovered; create a replacement, update its integrations, then revoke the old key. No keys are automatically rotated or revoked by deployment.


## ZIP estimates and Echo LTL

shipping_calculate_rates accepts destinationMode:"zip" with to:{postalCode:"10118",country:"US"}. These preliminary estimates use connected USPS or Echo LTL; other providers return address_required. ZIP lookup must verify a supported US destination. A full_address_required tool error means the shopper must enter the full address. ZIP quotes are estimateOnly and never eligibleForCheckout or purchasable. Use full destination addresses for final checkout comparison. Echo additionally requires providers:["echosync"], freight class, pallets, actual total handling weight/dimensions and residential/liftgate choices. These tools never book freight. See the integration guide for the Django/Nuxt website flow.

## Freight class reference and mapping

Call shipping_get_documentation with {"section":"freight"}, or read dataplus-shipping://docs/freight. This structured reference lists all 18 class numbers, the 13 full-density tiers, the five item-specific classes, Echo prerequisites, measurement rules and product/category mapping guidance. It includes a merchant-side productProfileExample awaiting verification; do not pass those metadata fields directly to the rates API. The [human-readable freight guide](/api/shipping-services/docs/freight) and [reference JSON](/api/shipping-services/docs/freight-reference.json) are also available.

Never guess an NMFC class from a category, product name or merchandise weight. Confirm the item, packaging and applicable contract; density is relevant only when that item follows the scale. Use approved product profiles before category suggestions. Split mixed-class handling groups instead of averaging classes. The published Echo workflow establishes no universal minimum dimensions or 150 lb minimum. The current adapter sends weight/class/pallets/accessorials, not dimensions. A successful quote is not physical carrier acceptance.

shipping_get_services omits disabled carriers and services. Rates apply the same preferences across direct accounts and aggregators. Changing preferences invalidates saved quotes; obtain a new quote rather than reuse a disabled selection.

## UNSPSC product tax classification

Read `shipping_get_documentation` with `{"section":"taxjar"}` for the complete Django/Nuxt checkout contract. `shipping_calculate_rates` accepts `tax.items` containing exact case-sensitive `sku` strings and eight-digit `unspsc` strings, in addition to unique line IDs, quantities and integer-cent prices. Do not put UNSPSC into `productTaxCode`: TaxJar uses a separate taxonomy.

Use `shipping_get_tax_mappings` with optional `kind:"unspsc"` or `kind:"sku"`, `search`, `limit` (1–100) and `offset` to inspect reviewed company rules. `shipping_get_tax_categories` uses the same pagination except `kind`; it reads the connected TaxJar account's category reference, never a guessed UNSPSC crosswalk. These tools cannot save rules. Administrators manage **Product tax mapping** in their own TaxJar settings. A managed TaxJar connection shares credentials only; provider mappings are not inherited by customers.

Preview a cart using `shipping_resolve_tax_items`:

```json
{"items":[{"id":"cart-line-1","sku":"PAPER-A4","unspsc":"14111500","quantity":2,"unitAmountMinor":1500}]}
```

The response contains `revision`, `resolved`, `unmappedCount` and `decisions`. Rule order is saved company SKU override, explicit request `productTaxCode`, then exact company UNSPSC mapping. A standard-treatment rule omits a special TaxJar category and does not grant an exemption. No rules are seeded automatically. Cart lines without any classification identifiers keep the legacy TaxJar default. Do not strip supplied identifiers to bypass an unmapped result.

Unmapped supplied identifiers produce `resolved:false`. Combined shipping/tax quotes then retain shipping rates but return `checkout.status:"review_required"`, `tax_mapping_required`, null tax/total and `checkoutReady:false`. Never substitute zero tax or claim a final checkout total. Ask the administrator to review the classification. Mapping changes invalidate cached totals; use `shipping_calculate_checkout_totals` for a fresh selected-rate calculation. Per-line source and mapping revision belong in backend diagnostics; the storefront only needs the prices and a concise review state. These tools remain read-only on both the HTTP MCP endpoint and the Claude Desktop bridge.
