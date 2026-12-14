import { useState } from "react"
import { Boxes } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { numberLabel } from "../lib/client-api"

export type ProductSearchSummary = {
  sku: string
  remoteId: string
  name: string
  image: string
  mfrPartNumber: string
  barcode: string
  catalogStatus: string
  inventory: { available: number | null; physical: number | null; supplier: number | null }
  channels: Array<{ key: string; name: string; paused: boolean }>
  href: string
}

export function ProductSearchIdentifiers({ product }: { product: Pick<ProductSearchSummary, "mfrPartNumber" | "barcode"> }) {
  return <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
    <span className="min-w-0 break-all">Mfr SKU <span className="font-mono text-foreground">{product.mfrPartNumber || "—"}</span></span>
    <span className="min-w-0 break-all">UPC <span className="font-mono text-foreground">{product.barcode || "—"}</span></span>
  </span>
}

export function ProductSearchInventory({ product }: { product: ProductSearchSummary }) {
  const { available, physical, supplier } = product.inventory
  const hasBreakdown = physical !== null || supplier !== null
  return <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
    <Badge variant={available != null && available > 0 ? "success" : "outline"} className="px-1.5 py-0">
      {available === null ? "Stock unknown" : available === 0 ? "Out of stock" : `${numberLabel(available)} available`}
    </Badge>
    {hasBreakdown && <span className="text-muted-foreground">
      {physical !== null ? `Physical ${numberLabel(physical)}` : ""}
      {physical !== null && supplier !== null ? " · " : ""}
      {supplier !== null ? `Supplier ${numberLabel(supplier)}` : ""}
    </span>}
  </span>
}

export function ProductSearchChannels({ product }: { product: ProductSearchSummary }) {
  if (!product.channels.length) return <span className="text-xs text-muted-foreground">No verified live channels</span>
  return <span className="flex min-w-0 flex-wrap gap-1" aria-label="Marketplace listings">
    {product.channels.map(channel => <Badge key={channel.key} variant={channel.paused ? "outline" : "success"} className="px-1.5 py-0 text-[11px]">
      {channel.name}{channel.paused ? " · Paused in DataPlus" : ""}
    </Badge>)}
  </span>
}

export function ProductSearchThumbnail({ image }: { image?: string }) {
  const [failedSrc, setFailedSrc] = useState("")
  return <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-md border bg-muted/40">
    {image && failedSrc !== image
      ? <img src={image} alt="" data-product-search-photo loading="lazy" className="size-full object-contain" onError={() => setFailedSrc(image)} />
      : <Boxes className="size-5 text-muted-foreground" aria-hidden />}
  </span>
}

export function ProductSearchResult({ product, matchLabel }: { product: ProductSearchSummary; matchLabel?: string }) {
  return <span className="flex min-w-0 flex-1 items-start gap-3 text-left">
    <ProductSearchThumbnail image={product.image} />
    <span className="grid min-w-0 flex-1 gap-1">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="break-all font-mono text-xs font-semibold text-primary">{product.remoteId || product.sku}</span>
        {product.remoteId && <span className="break-all font-mono text-xs text-muted-foreground">SKU {product.sku}</span>}
        {product.catalogStatus && <Badge variant="outline" className="px-1.5 py-0"><span>{product.catalogStatus}</span></Badge>}
        {matchLabel === "Alias" && <Badge variant="outline" className="px-1.5 py-0">Alias match</Badge>}
      </span>
      <span className="line-clamp-2 text-sm font-medium leading-tight" title={product.name}>{product.name}</span>
      <ProductSearchIdentifiers product={product} />
      <ProductSearchInventory product={product} />
      <ProductSearchChannels product={product} />
    </span>
  </span>
}
