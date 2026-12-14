import { useEffect, useState } from "react"
import { ExternalLink, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { api, dateLabel, numberLabel } from "../lib/client-api"

type Price = { amount: number; currency: string }
type ChannelActivity = {
  status?: string
  currentPrice?: Price | null
  currentQuantity?: number | null
  checkedAt?: string
  updatedAt?: string
  listingStatusAt?: string
  priceSent?: (Price & { at: string }) | null
  inventorySent?: Array<{ quantity: number; destination: string; at: string }>
  listingAdmin?: {
    url: string
    label: string
    lookup?: { label: string; value: string }
    account?: string
  }
}

function priceLabel(price?: Price | null) {
  return price ? [price.currency, price.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })].filter(Boolean).join(" ") : "Unavailable"
}

export function ProductChannelSync({ sku, channelId, accountId, shadowId, canCheck = false }: {
  sku: string; channelId: string; accountId?: string; shadowId?: string; canCheck?: boolean
}) {
  const query = new URLSearchParams({ channelId, ...(accountId ? { accountId } : {}), ...(shadowId ? { shadowId } : {}) })
  const endpoint = `/api/inventory/${encodeURIComponent(sku)}/channel-sync?${query}`
  const [result, setResult] = useState<{ endpoint: string; data?: ChannelActivity; error?: string }>({ endpoint: "" })
  const [check, setCheck] = useState({ endpoint: "", attempt: 0 })
  const requestKey = check.endpoint === endpoint ? `${endpoint}&refresh=1&attempt=${check.attempt}` : endpoint
  const loading = result.endpoint !== requestKey
  const activity = !loading || result.endpoint === endpoint || result.endpoint.startsWith(`${endpoint}&refresh=`) ? result.data : undefined

  useEffect(() => {
    const controller = new AbortController()
    api<ChannelActivity>(requestKey, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ endpoint: requestKey, data }) })
      .catch(error => {
        if (!controller.signal.aborted) setResult(previous => ({
          endpoint: requestKey,
          data: previous.endpoint === endpoint || previous.endpoint.startsWith(`${endpoint}&refresh=`) ? previous.data : undefined,
          error: error instanceof Error ? error.message : "Channel activity could not be loaded.",
        }))
      })
    return () => controller.abort()
  }, [endpoint, requestKey])

  const listing = activity?.listingAdmin

  return <Card className="min-w-0">
    <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 sm:flex-row">
      <CardTitle className="text-sm">Price, inventory & sync</CardTitle>
      {(listing || canCheck) && <div className="flex min-w-0 flex-wrap items-center gap-2">
        {listing && <Button size="sm" variant="outline" asChild>
          <a href={listing.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" /> {listing.label}</a>
        </Button>}
        {canCheck && <Button size="sm" variant="outline" disabled={loading} onClick={() => setCheck(prev => ({ endpoint, attempt: prev.attempt + 1 }))}><RefreshCw className="size-4" /> Check listing</Button>}
      </div>}
    </CardHeader>
    <CardContent className="pt-4 text-sm">
      {loading && <p className="text-muted-foreground" role="status">Loading channel activity…</p>}
      {!loading && result.error && <p className="mb-3 text-muted-foreground" role="status">{result.error}</p>}
      {listing?.lookup && <p className="mb-3 break-words text-xs text-muted-foreground">
        {listing.account && <>In Seller Center, select <strong className="text-foreground">{listing.account}</strong>. </>}
        Search for {listing.lookup.label} <code className="break-all text-foreground">{listing.lookup.value}</code>.
      </p>}
      {activity && <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div><dt className="text-xs text-muted-foreground">{accountId ? "Temu supplier price" : "Marketplace price"}</dt><dd>{priceLabel(activity?.currentPrice)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Marketplace stock</dt><dd>{activity?.currentQuantity == null ? "Unavailable" : numberLabel(activity.currentQuantity)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Last price sent</dt><dd>{activity?.priceSent ? <>{priceLabel(activity.priceSent)} <span className="block text-xs text-muted-foreground">{dateLabel(activity.priceSent.at)}</span></> : "No confirmed send"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Last inventory sent</dt><dd>{activity?.inventorySent?.length ? <ul className="space-y-1">{activity.inventorySent.map(row => <li key={row.destination} className="break-words">
              {numberLabel(row.quantity)}{row.destination && <span className="break-all text-xs text-muted-foreground"> · {row.destination.replace("gid://shopify/Location/", "Location ")}</span>}
              <span className="block text-xs text-muted-foreground">{dateLabel(row.at)}</span>
            </li>)}</ul> : "No confirmed send"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Last checked</dt><dd>{activity?.checkedAt ? dateLabel(activity.checkedAt) : "Unavailable"}</dd></div>
            {activity.status && <div><dt className="text-xs text-muted-foreground">Marketplace status</dt><dd className="capitalize">{activity.status.replaceAll("_", " ")}</dd></div>}
            {activity?.updatedAt && <div><dt className="text-xs text-muted-foreground">Marketplace updated</dt><dd>{dateLabel(activity.updatedAt)}</dd></div>}
            {activity?.listingStatusAt && <div><dt className="text-xs text-muted-foreground">Listing status changed</dt><dd>{dateLabel(activity.listingStatusAt)}</dd></div>}
          </dl>}
    </CardContent>
  </Card>
}
