# Shipping planning for BuySupply checkout

POST /api/shipping-services/v1/rates/plan supports both integration styles: send item data for DataPlus to plan packing, send complete prepared shipping options for comparison, or supply both. It calculates shipping only. It never buys labels, books freight or creates fulfillment orders.

## Checkout experience

Nuxt calls BuySupply's existing authenticated Django storefront endpoint. Django validates customer approval/cart ownership and resolves the trusted cart from PostgreSQL/MongoDB. It sends the shipment to DataPlus using its private checkout key. Display only shippingPrice.amountMinor divided by 100 as USD. A null shippingPrice means a custom quote is needed, never free shipping. Keep quoteId, rateId, fingerprint and expiresAt on Django for validation; do not show packing decisions or carrier errors to shoppers.

ZIP mode provides preliminary estimates from capable enabled accounts. A full destination address and a new eligible quote are required before confirming checkout. Changes to the cart, quantities, packaging, destination, origin or company settings require recalculation. Re-read GET /quotes/{quoteId} and select its saved rate ID before finalizing the server-side order total. Calculation does not lock a carrier price.

## Option A: send item data

Example values below are illustrative packed shipping units, not suggested measurements or product classifications:

```json
{
  "to":{"line1":"350 5th Ave","city":"New York","state":"NY","postalCode":"10118","country":"US"},
  "items":[{
    "sku":"your-sku", "quantity":4,
    "weight":2,"weightUnit":"lb","length":6,"width":4,"height":4,"dimensionUnit":"in",
    "canCombine":true,"shipsSeparately":false,"packingGroup":"general",
    "rotationAllowed":true,"stackable":true,
    "canPalletize":false
  }]
}
```

Omit from to use the company's configured origin. Configure actual cartons and optional pallet capacities in Shipping Services > Services & rules > Packing & comparison rules, or send a packing override in this request. Each carton needs outside length/width/height, usable inside length/width/height, empty-carton tareWeight and maximum packed maxWeight. All packing-policy measurements use inches/pounds; item/package measurements support lb/oz/kg/g and in/cm. Inner dimensions must include protective-packing allowances. No box sizes are invented when the carton list is empty.

The engine compares separate packed units, compatible units in available cartons, approved pallet groups and, when relevant, parcel-eligible units alongside oversized freight groups. It checks actual three-dimensional placement, rotation permissions, stacking permissions, compatibility groups, tare weight, carton capacity and parcel ceilings. Total volume alone is not proof that items fit. Combining, rotation, stacking and palletizing default to false; send true only when that use has been approved for the product and packaging. shipsSeparately keeps a unit out of a shared carton and gives it a separate pallet group if palletizing is explicitly allowed. Restricted/hazardous items require a custom reviewed quote.

Automatic freight requires a configured pallet, canPalletize:true and a verified freightClass string on every included item. It never guesses class from dimensions, product category or weight. Different classes/compatibility groups are rated as separate Echo groups. Pallet height, tare and load capacity are included. If a class or required accessorial is unknown, provide a reviewed prepared option or request a custom quote. Use freightAccessorials for residential pickup/delivery and pickup/delivery liftgates. Unsupported services such as inside delivery or hazmat are outside automatic planning; do not omit a known requirement to obtain a price.

## Option B: send prepared shipping options

Use this when BuySupply's backend or warehouse has already determined the packages. Each option must cover the complete cart; DataPlus cannot prove that caller-prepared packages contain all items.

```json
{
  "to":{"line1":"350 5th Ave","city":"New York","state":"NY","postalCode":"10118","country":"US"},
  "options":[
    {"shipments":[{"packages":[
      {"weight":8,"length":12,"width":10,"height":8,"weightUnit":"lb","dimensionUnit":"in"}
    ]}]},
    {"shipments":[{"packages":[
      {"weight":4,"length":8,"width":8,"height":6,"weightUnit":"lb","dimensionUnit":"in"},
      {"weight":4,"length":8,"width":8,"height":6,"weightUnit":"lb","dimensionUnit":"in"}
    ]}]}
  ]
}
```

A prepared freight group uses one total-weight package plus freight:{class:"<verified class>",pallets:<actual count>,...required accessorial flags}, using the existing freight schema. An option may contain parcel and freight groups. A missing eligible rate for any group invalidates that option's total. The selected result is the lowest returned eligible complete option, not a sum of partial results. items and options may coexist to compare DataPlus packing with BuySupply's prepared plans.

## Dimensional weight and the shared datadump

BuySupply and DataPlus may receive the same datadump, but this customer API does not read the operational LINQ catalog or another tenant's records. BuySupply resolves its own authoritative shipping facts and sends them server-to-server. Normalize supplier UOM, case quantity, sell-unit quantity, measurement units and packaging variants first. quantity counts units of the provided packed dimensions/weight. Do not multiply case-pack quantity twice. Do not use dimensional weight as physical weight or silently fill an unknown physical weight from dimensions.

The comparison reference is outside length x width x height / dimensionalDivisor, with 139 as the default reference. Reference billable weight is the larger of actual and reference dimensional weight. These figures help explain packing; actual carrier quotes, including their own account rules, rounding and applicable charges, decide the winner. Fewer boxes or lower dimensional weight is not assumed cheaper. See [UPS dimensions and weight guidance](https://www.ups.com/us/en/support/shipping-support/shipping-dimensions-weight).

This is bounded heuristic packing, not a globally optimal or certified packing solution. Verify new product packaging profiles against actual packing before relying on them at checkout. No source inventory, supplier cost, merchandise price, sourcing or drop-ship decision is made by this endpoint. Submit separate requests for different shipping origins.

## Limits and fallbacks

- Up to 100 item lines / 100 total packed units, 8 configured carton types, 3 caller-prepared options and 8 candidate options overall.
- Each parcel group supports up to 10 complete cartons. Separate-unit options beyond this limit are skipped and documented; remaining valid packed/freight options may still be compared. This does not claim the skipped option was more expensive.
- A prepared option supports up to 3 shipment groups. Automatic mixed-class freight supports up to 3 compatible class groups. Each Echo group remains within the current rate API's pallet and weight validation bounds.
- Planning allows 10 requests/minute per company, shared by portal, REST and MCP, in addition to existing API limits. Two candidate options are evaluated concurrently with a bounded carrier timeout and overall comparison budget. Partial carrier failures and time-budget omissions appear in the private request breakdown. No partial shipment price can win.
- Quote estimates may be cached for up to 60 seconds for the exact company/settings/account/shipment. The engine does not claim a global market minimum or a final freight bill.

## USPS main services and filtering

USPS settings group source-specific variants under main services such as Ground Advantage, Priority Mail and Priority Mail Express. The main switch is carrier-wide and also blocks future discovered variants in that family. Expand variants to keep individual direct-USPS/Veeqo preferences. Existing variant selections remain unchanged until deliberately saved. Carrier, account, family, individual-service and selected-service rules all apply to every calculated option and MCP discovery. Enabling never bypasses packaging/content eligibility checks.

## Private calculation breakdown

Shipping Services > Recent requests > Calculation shows which strategies were attempted, their packing decisions, item-line/unit counts, carton tare, actual/DIM/reference weights, verified freight classes, per-group selected carrier/service prices, enabled-provider outcomes, skipped reasons and selected total. DataPlus staff see the same scoped data in the customer's Recent requests. The checkout response and MCP price response contain no breakdown, addresses, credentials, raw carrier errors or private carrier cost/fee data. Request details share the 90-day request retention policy and are company-scoped.

## MCP, Swagger and Python

MCP clients use shipping_compare_options with the same PlanRequest schema. Read shipping_get_documentation with {"section":"planning"} or dataplus-shipping://docs/planning. Swagger exposes POST /rates/plan; the Postman checkout collection includes item and prepared-option examples. Python uses DataPlusShipping().plan(payload). BuySupply's Django resolver may return shipping_items and/or shipping_options, optional shipping_packing and freight_accessorials; the accompanying Django example selects planning automatically when those fields are present. Existing packages-only callers continue to use /rates.
