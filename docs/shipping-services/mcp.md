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
| shipping_get_services | List available accounts and discovered services with company filters | rates:read |
| shipping_verify_address | UPS street suggestions or ZIP city/state lookup with USPS fallback | addresses:verify |
| shipping_calculate_rates | Compare estimates for packed parcels or an Echo freight handling group | rates:read |
| shipping_get_quote | Read a current quote owned by this company | rates:read |
| shipping_get_documentation | Published integration guide, calculation OpenAPI or MCP guide | rates:read |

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

The public Swagger explorer remains at /shipping/api-docs and Postman downloads remain under /api/shipping-services/docs/. Those tools test REST calls; MCP clients initialize the MCP connection, list tools, then call them.

## Limits and errors

MCP shares the API’s per-customer 60 HTTP requests/minute across all keys, including discovery and initialization. Address calls also share the address-check limit. HTTP 429 includes Retry-After. Requests are limited to 200 KB and rate inputs to 10 packed parcels; JSON-RPC batches are unsupported. A request may call only the registered read-only tools. Cross-origin browser requests are rejected; use a trusted MCP client/server. No browser CORS access is enabled.

Expired quotes or changed customer/settings/account configuration require recalculation. Carrier failures remain visible per provider. Never interpret unavailable or empty rates as free shipping. Tool failures return isError:true; HTTP-level authentication, origin, body-size and rate-limit failures use the corresponding HTTP status. Tool audit records contain the tool name, actor and customer, not API keys or input addresses.
