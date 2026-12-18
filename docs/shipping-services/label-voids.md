# Label voids and refund tracking

Operations > Labels > Label history and Shipping Services > Labels & billing show separate cancellation and refund statuses. Staff can manage company labels under Shipping Services > Pricing & billing > Labels. Open **Void / refund details** on a purchased label.

Confirm the label is unused and has not been handed to the carrier. Veeqo, direct UPS, direct USPS and customer FedEx accounts use the original account's cancellation API. Carrier eligibility still applies. Echo freight bookings require cancellation through the original Echo account; the application does not claim to void an LTL booking through a parcel-label API.

A durable cancellation intent is recorded before sending one carrier mutation. Duplicate requests return the existing attempt, including after a restart. Timeouts produce **Void needs review**, and refreshing never sends another cancellation. A successful void is distinct from a paid refund: the status stays **Refund pending** until payment/statement evidence is verified. USPS may return a refund-review reference instead of immediate cancellation.

Labels with submitting, uncertain, pending or confirmed cancellations cannot be downloaded or reprinted for shipping. A definite rejected void leaves the original label available. Historical purchases, prices and tracking are retained.

## Verify an actual refund

Authorized DataPlus staff can choose **Record verified refund**, enter a positive USD amount, a unique payment/statement-line reference and verification notes, and confirm the cancellation and payment were checked in the original carrier account. Partial refunds are supported. Each reference is recorded once, and cumulative refunds cannot exceed the original carrier postage. Request and verification actors/timestamps remain attached to history.

Native Labels records the evidence against its label history. Shipping Services additionally credits the customer's DataPlus balance for refunded postage the customer originally paid DataPlus. Own-account and sponsored postage never produce a duplicate customer credit. DataPlus service fees remain retained. Refund ledger entries are included in Expenses and its CSV. Merely requesting a void does not credit a balance or claim a carrier payment was received.

Staff can also record a verified external cancellation/refund when the original account was changed or the label was cancelled directly with the carrier. Existing verified positive adjustments on the same purchase reduce the remaining credit; a matching legacy adjustment reference can be linked without posting it again. Other labels' payment references cannot be reused. History identifies whether the void was requested through DataPlus or verified in the carrier account.

## API

Native authenticated Labels:

- `POST /api/shipping-labels/:id/void` with `{confirmVoid:true,confirmUnused:true,reason?}`; requires label permission and same-origin JSON.
- `POST /api/shipping-labels/:id/void-status` refreshes stored cancellation/refund status without replaying the carrier mutation.
- `POST /api/shipping-labels/:id/refund` records verified evidence; requires Fulfillment edit permission.

Shipping company portal administrators use the corresponding `/api/shipping-services/portal/labels/:id/void` and `/void-status` routes with their portal session and CSRF token. Company viewers can see history but cannot cancel or verify refunds. Only DataPlus staff can record financial refund evidence through the staff console.

Server integrations can use `POST /api/shipping-services/v1/labels/:id/void`. A company API key needs the explicitly opted-in `labels:void` scope; ordinary checkout keys and existing purchase keys do not acquire it automatically. `POST .../:id/void-status` requires `labels:read`. Read/list responses include a sanitized `cancellation` object. Private carrier costs and payment evidence are not exposed to customer APIs. Checkout calculation APIs and MCP never perform voids or refunds.

The currently connected cancellation APIs do not expose a verified refund-payment feed in this integration. **Refresh void / refund** reloads saved status; staff verification drives paid and partial-refund statuses. It never treats a 404, an accepted cancellation or an interrupted response as proof of a refund.

Contracts: [Veeqo cancellation](https://developers.veeqo.com/rate-shopping-api/operations/cancel-shipment/), [UPS Shipping specification](https://github.com/UPS-API/api-documentation/blob/main/Shipping.yaml), [USPS Domestic Labels](https://developers.usps.com/domesticlabelsv3), [FedEx Ship API](https://developer.fedex.com/api/en-us/catalog/ship/v1/docs.html).
