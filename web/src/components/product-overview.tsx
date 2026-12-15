import type { ReactNode } from "react"
import { ArrowRight } from "lucide-react"
import type { ProductItem } from "@/App"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { dateLabel, moneyLabel, numberLabel } from "@/lib/client-api"

const quantity = (value?: number | null) => value == null || !Number.isFinite(value) ? "Not recorded" : numberLabel(value)
const money = (value?: number | null) => value == null || !Number.isFinite(value) ? "Not recorded" : moneyLabel(value)
const timestamp = (value?: string) => value ? dateLabel(value) : "Not recorded"
const measurements = (length?: number, width?: number, height?: number) =>
  length && width && height ? `${length} × ${width} × ${height} in` : "Not recorded"

function OverviewCard({ title, tab, onOpenTab, children }: {
  title: string; tab: string; onOpenTab: (tab: string) => void; children: ReactNode
}) {
  return <Card size="sm" className="min-w-0">
    <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b">
      <CardTitle>{title}</CardTitle>
      <Button type="button" variant="ghost" size="sm" className="-mr-1" aria-label={`View ${title.toLowerCase()} details`} onClick={() => onOpenTab(tab)}>
        View details <ArrowRight className="size-3.5" aria-hidden />
      </Button>
    </CardHeader>
    <CardContent>{children}</CardContent>
  </Card>
}

function OverviewFacts({ entries }: { entries: Array<[string, string | undefined]> }) {
  return <dl className="grid grid-cols-2 gap-x-3 gap-y-3">
    {entries.map(([label, value]) => <div key={label} className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words font-medium">{value || "—"}</dd>
    </div>)}
  </dl>
}

export function ProductOverview({ product, displaySku, grouped, productType, suppliers, onOpenTab }: {
  product: ProductItem
  displaySku: string
  grouped: boolean
  productType: ReactNode
  suppliers: ReactNode
  onOpenTab: (tab: string) => void
}) {
  const physical = (product.warehouseStock || [])
    .filter(row => row.isPhysical !== false && row.aggregate !== true && row.inventorySourceType !== "supplier_feed" && row.locationType !== "supplier_feed")
    .map(row => ({ ...row, available: Math.max(0, row.available ?? ((row.qty ?? 0) - (row.reserved ?? 0))) }))
  const available = physical.length ? physical.reduce((total, row) => total + row.available, 0) : null
  const onHand = physical.length ? physical.reduce((total, row) => total + (row.qty ?? 0), 0) : null
  const reserved = physical.length ? physical.reduce((total, row) => total + (row.reserved ?? 0), 0) : null
  const pricing = product.pricingCalculation
  const cost = pricing?.primarySellUnitCost ?? product.sellUnitCost ?? product.cost
  const price = product.websitePrice ?? product.price
  const profit = price != null && cost != null ? price - cost : null
  const margin = price && profit != null ? `${(profit / price * 100).toFixed(1)}%` : "Not recorded"
  const priceSources: Record<string, string> = {
    "vendor-website-price": "Supplier website price",
    "minimum-allowed-price": "Minimum allowed price floor",
    "cost-markup": "Cost plus markup",
  }
  const vendorCategory = product.vendorCategory?.trim() || product.sourceCategory?.trim()
  const replenishable = product.replenishableEffective ?? product.replenishable

  return <>
    <div className="grid min-w-0 gap-4 xl:grid-cols-3">
      <OverviewCard title="Product identity" tab="identifiers" onOpenTab={onOpenTab}>
        <dl className="mb-3 grid grid-cols-2 gap-3 border-b pb-3">
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Product type</dt>
            <dd className="mt-0.5">{productType}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Vendor category</dt>
            <dd className="mt-0.5 [overflow-wrap:anywhere] font-medium">{vendorCategory || "Not recorded"}</dd>
          </div>
        </dl>
        <OverviewFacts entries={[
          [grouped ? "DP Remote ID" : "SKU", displaySku],
          ["Manufacturer part number", product.mfrPartNumber], ["UPC / barcode", product.barcode],
          ["Brand", product.displayBrand || product.brand], ["Manufacturer", product.manufacturer], ["Condition", product.condition],
          ...(product.displayBrand && product.displayBrand !== product.brand ? [["Supplier brand", product.brand] as [string, string | undefined]] : []),
          ["Purchasing UOM", product.uomDisplay || product.uom],
          ["UOM source", product.purchasingUomOverride?.locked ? `Manual override by ${product.purchasingUomOverride.updatedBy || "DataPlus buyer"}` : "Supplier data"],
          ["UNSPSC", String(product.unspsc || "")],
        ]} />
      </OverviewCard>
      <OverviewCard title="Inventory" tab="inventory" onOpenTab={onOpenTab}>
        {grouped && <p className="mb-3 break-words text-xs text-muted-foreground">Warehouse inventory for <span className="font-mono">{product.sku}</span></p>}
        {physical.length > 0 && <dl className="mb-3 divide-y rounded-md border px-2">
          {physical.map((row, index) => <div key={`${row.warehouseId || "warehouse"}-${index}`} className="flex items-start justify-between gap-3 py-1.5">
            <dt className="min-w-0 break-words">{row.warehouseName || row.warehouse || row.warehouseCode || row.warehouseId || "Warehouse"}{row.locationBin ? ` · ${row.locationBin}` : ""}</dt>
            <dd className="shrink-0 tabular-nums">{quantity(row.available)} available</dd>
          </div>)}
        </dl>}
        <OverviewFacts entries={[
          ["Physical available", quantity(available)], ["Physical reserved", quantity(reserved)],
          ["Physical on hand", quantity(onHand)],
          ["Reorder point", quantity(product.reorderPoint)], ["Stock status", product.stockStatus],
          ["Replenishable", replenishable ? "Enabled" : "Off"], ["Replenishable qty", quantity(product.effectiveReplenishableQty)],
          ["Stock updated", timestamp(product.stockUpdatedAt)],
        ]} />
      </OverviewCard>
      <OverviewCard title="Pricing" tab="pricing" onOpenTab={onOpenTab}>
        <OverviewFacts entries={[
          ["Website price", price != null && pricing?.sellUnit ? `${money(price)} / ${pricing.sellUnit}` : money(price)],
          ["Sell-unit cost", money(cost)], ["Gross profit", money(profit)], ["Gross margin", margin], ["List / MSRP", money(product.listPrice ?? product.msrp)],
          ["Pricing source", priceSources[pricing?.priceSource || ""]], ["Price updated", timestamp(product.lastPricesUpdateAt)], ["Updated by", product.lastPricesUpdateBy],
        ]} />
      </OverviewCard>
    </div>

    {suppliers || <OverviewCard title="Suppliers" tab="suppliers" onOpenTab={onOpenTab}>
      <OverviewFacts entries={[["Supplier", product.supplier || product.vendor], ["Supplier SKU", product.vendorSku]]} />
    </OverviewCard>}

    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <OverviewCard title="Shipping & compliance" tab="shipping" onOpenTab={onOpenTab}>
        <OverviewFacts entries={[
          ["Shipping method", product.shippingMethod || product.shippingClass],
          ["Item dimensions", measurements(product.itemLength, product.itemWidth, product.itemHeight)],
          ["Item weight", product.itemWeight ? `${product.itemWeight} lb` : undefined],
          ["Package dimensions", measurements(product.packageLength, product.packageWidth, product.packageHeight)],
          ["Package weight", product.packageWeight ? `${product.packageWeight} lb` : undefined],
          ["Dimensional weight", product.dimensionalWeight ? `${product.dimensionalWeight} lb` : undefined],
          ["Country of origin", product.countryOfOrigin], ["Hazardous", product.hazardous ? "Yes" : "No"],
        ]} />
      </OverviewCard>
      <OverviewCard title="Source & history" tab="source" onOpenTab={onOpenTab}>
        <OverviewFacts entries={[
          ["Creation source", product.createdSource], ["Creation method", product.createdMethod],
          ["Created", timestamp(product.createdAt)], ["Created by", product.createdBy], ["Last record update", timestamp(product.updatedAt)],
          ["Source detail", product.createdSourceDetail],
        ]} />
      </OverviewCard>
    </div>

    <OverviewCard title="Content" tab="content" onOpenTab={onOpenTab}>
      <dl className="grid min-w-0 gap-4 xl:grid-cols-2">
        <div className="min-w-0">
          <dt className="mb-1 text-xs text-muted-foreground">Short description</dt>
          <dd className="whitespace-pre-wrap break-words">{product.shortDescription || "No short description."}</dd>
        </div>
        <div className="min-w-0">
          <dt className="mb-1 text-xs text-muted-foreground">Long description</dt>
          <dd className="line-clamp-4 whitespace-pre-wrap break-words">{product.longDescription || "No long description."}</dd>
        </div>
      </dl>
    </OverviewCard>
  </>
}
