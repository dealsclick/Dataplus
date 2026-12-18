# Echo freight requirements and class meanings

Reviewed 2026-12-18. This guide covers calculations only. An Echo rate does not book a shipment or confirm physical acceptance by a carrier.

## What makes a quote succeed

Use the enabled company's Echo Shipper credentials and account grant, supported origin/destination ZIPs, a valid pickup date, total packed weight in pounds, a confirmed freight class, and pallet count. Select the actual residential and liftgate requirements at pickup and delivery. Echo's [Shipper workflow](https://echo-api.redocly.app/shipper-api/overview) describes rating by ZIPs, weight and class; [authentication requirements](https://echo-api.redocly.app/shipper-api/introduction) are separate from carrier availability.

The published rate workflow does not establish a universal minimum length, width, height or 150 lb minimum. Do not use class or weight alone to decide whether goods qualify for freight. Carrier lane coverage, packaging, commodity restrictions, contractual limits and accessorial requirements still apply. A 100 lb handling group returned rates during DataPlus verification; this demonstrates rating behavior, not a shipment acceptance guarantee.

DataPlus reproduced an Echo validation failure for a US destination ZIP+4. The same shipment with five ZIP digits returned rates. DataPlus now normalizes valid US ZIP+4 values to five digits only in the outbound Echo rate request, preserving the saved address. Canadian postal codes in the shared Echo transport are unchanged; this customer API still supports domestic US only.

The current adapter sends ZIPs, date, weight, class, pallet count and supported residential/liftgate flags. It retains the supplied dimensions for packing/classification but does not send dimensions in the Echo rate payload. Therefore an apparent dimension problem cannot currently be diagnosed as an Echo minimum-dimension rejection. Unusual cargo or unsupported needs such as inside delivery, limited access, appointments, hazmat or temperature control require a reviewed custom quote. Do not omit a required service to obtain a lower estimate.

DataPlus currently accepts one LTL handling group, 1-12 pallets, a valid class, positive package measurements up to 10000 per field in the chosen units, and a pickup date from today through the next seven days. These are application validation limits, not Echo contract limits. Pick an available carrier pickup day. Echo's [public instant quote page](https://www.echo.com/shippers/get-a-quote/) describes a narrower typical shipment range; it is not a universal API acceptance rule.

## What each freight class means

Class expresses transportability using density, handling, stowability and liability. It is not a merchandise category. All 18 numbers below are valid classes, but the current FCDC full-density scale has 13 tiers. The other five remain item-specific and must not be assigned a generic density range. Even a class with a density range requires confirmation that the applicable NMFC item follows that scale. See [NMFTA FCDC policies](https://nmfta.org/wp-content/media/2026/03/FCDC-Procedures-3.9.26-Final.pdf), full-density scale and classification factors, and [NMFTA's factor guidance](https://help.nmfta.org/hc/en-us/articles/38932183855387-NMFC-Changes-FAQ-How-do-you-define-no-handling-stowability-and-liability-issues-What-are-your-criteria-for-each).

| Class | Full-density reference or meaning |
| --- | --- |
| 50 | 50 or more lb/ft3 |
| 55 | 35 to under 50 lb/ft3 |
| 60 | 30 to under 35 lb/ft3 |
| 65 | 22.5 to under 30 lb/ft3 |
| 70 | 15 to under 22.5 lb/ft3 |
| 77.5 | Item-specific NMFC class; not a full-density tier |
| 85 | 12 to under 15 lb/ft3 |
| 92.5 | 10 to under 12 lb/ft3 |
| 100 | 8 to under 10 lb/ft3 |
| 110 | Item-specific NMFC class; not a full-density tier |
| 125 | 6 to under 8 lb/ft3 |
| 150 | Item-specific NMFC class; not a full-density tier |
| 175 | 4 to under 6 lb/ft3 |
| 200 | Item-specific NMFC class; not a full-density tier |
| 250 | 2 to under 4 lb/ft3 |
| 300 | 1 to under 2 lb/ft3 |
| 400 | Under 1 lb/ft3 |
| 500 | Item-specific NMFC class; not a full-density tier |

Measure the complete handling unit, including its pallet, packaging and overhang. Density in lb/ft3 equals packed weight in pounds divided by (outside length x width x height in inches / 1728). Measure each handling unit separately. See the [NMFTA measurement reference](https://nmfta.org/standards/classification/packaging/ltl-freight-density-calculator/).

For example, a finished 48 x 40 x 45 inch handling unit weighing 450 lb occupies 50 ft3 and has density 9 lb/ft3. Class 100 is the full-density reference at that density only if the commodity's verified NMFC item uses that scale and no other applicable provision changes it. This is a calculation example, not a recommendation to classify every such shipment as 100.

## Map BuySupply products and categories

Keep a shipping profile per product or packaging variant in BuySupply's authoritative product system, with freightClass as a string (including "77.5" or "92.5"), NMFC item/subitem, classification basis, packed weight/dimensions/units, verification date and source. The JSON reference contains an illustrative productProfileExample with empty values awaiting verification. Those metadata fields belong in BuySupply; do not send them as additional RateRequest fields.

A category can suggest a default for review. An approved product/packaging override takes priority. A category name, item weight or guessed density must not silently certify a class. Re-evaluate the profile after changing packaging, pallet build or commodity. Use the density scale only when its applicability has been verified.

Django should resolve an approved profile from MongoDB/cart data before calling DataPlus, construct the actual packed handling group, and supply freight:{class:"<verified class>",pallets:<actual count>,...known accessorials}. The current request has one freight.class for one group. Submit separate quotes for mixed-class groups or obtain carrier-approved grouping; never average classes or silently pick the cheapest class. Shipments from different origins also need separate quotes.

## Website checkout and MCP

Nuxt calls BuySupply's authenticated Django storefront API; Django keeps the DataPlus key private and resolves packaging/class from trusted data. ZIP mode provides preliminary USPS/Echo estimates. Require a complete address and a new eligible quote before final checkout selection. An empty result is not free shipping. Changed company settings invalidate saved quotes and require recalculation. See the [Django/Nuxt integration guide](/api/shipping-services/docs/integration) and [Swagger explorer](/shipping/api-docs).

Disabled accounts, delivery carriers and service keys are removed server-side from rates. MCP shipping_get_services returns only enabled, granted, configured choices and omits disabled services, including carrier services returned through Veeqo. The portal retains disabled choices so administrators can manage them.

MCP clients can call shipping_get_documentation with {"section":"freight"} or read dataplus-shipping://docs/freight. The same structured reference, including all class meanings and mapping guidance, is public at /api/shipping-services/docs/freight-reference.json. Calculation tools do not buy labels or book freight.

## Troubleshooting

- Authentication failure: verify the selected company's Echo Shipper credentials and API permission; credentials for a different Echo API are not interchangeable.
- Validation failure: review the displayed ZIP, pickup date, class, weight, pallet or accessorial field. Raw carrier responses and addresses are not exposed in request logs.
- No rates: verify lane coverage, pickup day, actual packaging and accessorial needs with Echo. Do not invent a street address or remove a required service.
- All services filtered: review company carrier/service preferences; the API will not fall back to a disabled option.
- Quote expired or settings changed: recalculate and have the customer review any new total. A quote is not a guaranteed final freight bill.
