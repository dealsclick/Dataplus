import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AlertCircle, AlertTriangle, ArrowLeft, Boxes, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, CopyPlus, DollarSign, Download, ExternalLink, FileUp, History, ImagePlus, Link2, Loader2, MoreHorizontal, PackagePlus, Pencil, Percent, Play, RadioTower, RefreshCw, Rocket, ScanBarcode, Search, ShoppingBag, Trash2, Undo2, Warehouse, XCircle } from "lucide-react"
import { toast } from "sonner"
import { Field, MetricCard, PageHeader } from "./app-ui"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MobileTables, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Progress } from "@/components/ui/progress"
import { Textarea } from "@/components/ui/textarea"
import { api, dateLabel, moneyLabel, numberLabel } from "../lib/client-api"
import { ebayLiveEventId } from "../lib/ebay-live-event-reference"
import { buildLiveEventRows } from "../lib/live-event-rows"
import { liveEventIdentity } from "../lib/live-session-reference"
import { warehouseAuditUrl } from "../lib/warehouse-audit-url"
import { useIsMobile } from "@/hooks/use-mobile"

type WarehouseReference = { id?: string; name?: string; code?: string; isPhysical?: boolean; allowAudits?: boolean; inventorySourceType?: string }
type SourceReference = { id: string; number?: string; label: string; supplier?: string; warehouseId?: string; warehouseName?: string; status?: string; channel?: string; channelAccountId?: string; liveChannel?: string; itemCount?: number; remainingUnits?: number; orderedUnits?: number; receivedUnits?: number; priority?: number; purchaseOrders?: SourceReference[] }
type ChannelAccount = { channel: string; id: string; name: string; shopId?: string; shopCode?: string; connected?: boolean; active?: boolean }
type TikTokCreator = { id: string; label?: string; username?: string; creatorUserOpenId?: string; userType?: string; permissions?: string[]; grantedScopes?: string[]; configured?: boolean }
type ReferenceData = { scope?: { tenantId?: string; companyId?: string; companyName?: string }; warehouses?: WarehouseReference[]; purchaseOrders?: SourceReference[]; audits?: SourceReference[]; previousSessions?: SourceReference[]; channelAccounts?: ChannelAccount[]; tiktokCreators?: TikTokCreator[] }
type LiveSessionAudit = { id?: string; auditNumber?: string; status?: string; url?: string; mobileUrl?: string; lines?: Array<Record<string, unknown>>; unknownBarcodes?: Array<Record<string, unknown>> }
type LiveSessionItem = {
  id?: string; sourceLineId?: string; productId?: string; sku?: string; catalogSku?: string; merchantSku?: string; title?: string; image?: string; launchTitle?: string; launchImage?: string
  upc?: string; manufacturerSku?: string; supplierSku?: string; catalogRemoteId?: string; catalogRemoteIds?: string[]; catalogFamilyProductIds?: string[]; catalogFamilySkus?: string[]; upcs?: string[]; manufacturerSkus?: string[]; supplierSkus?: string[]; smartMatchModes?: string[]; unitCost?: number; unitCostKnown?: boolean; costSource?: string; isFreeItem?: boolean; salePrice?: number; orderedQty?: number; receivedQty?: number; incomingQty?: number; tiktokLaunchCategoryId?: string
  sourceAvailableQty?: number; requestedQty?: number; reservedQty?: number; soldQty?: number; shippedQty?: number; releasedQty?: number; remainingQty?: number
  sourceCommittedQty?: number; allocatableQty?: number; shortageQty?: number; linkedOrderIds?: string[]; lastMatchMode?: string; sourcePurchaseOrderId?: string; sourcePurchaseOrderNumber?: string
  launch?: { status?: string; channel?: string; accountId?: string; accountName?: string; shopId?: string; merchantSkuBase?: string; merchantSkuSource?: string; merchantSkuDate?: string; merchantSku?: string; title?: string; imageDataUrl?: string; categoryId?: string; categoryName?: string; imageSource?: string; quantity?: number; blockers?: string[]; sessionBlockers?: string[]; productBlockers?: string[]; error?: string; lastFailure?: { error?: string; jobId?: string; jobNumber?: number; failedAt?: string }; jobId?: string; jobNumber?: number; listingType?: "live_auction"; listingId?: string; offerId?: string; listingUrl?: string; requestId?: string; reviewedAt?: string; queuedAt?: string; updatedAt?: string }
  tiktokLiveSync?: { productId?: string; status?: string; addedStatus?: string; creatorId?: string; creatorName?: string; error?: string; syncedAt?: string }
  tiktokCsvMatch?: { status?: string; filename?: string; rowNumber?: number; matchBasis?: string; productId?: string; sellerSku?: string; importedAt?: string } | null
  oneTimeListings?: Array<{ id?: string; rowNumber?: number; productId?: string; sellerSku?: string; productName?: string; mappingMode?: string; componentSku?: string; componentTitle?: string; assignedAt?: string; assignedBy?: string }>
}
type TikTokCsvRow = { rowNumber?: number; productId?: string; sellerSku?: string; productName?: string; quantity?: number; startingBid?: number; status?: string; matchBasis?: string; duplicate?: boolean; sessionItemId?: string; sessionSku?: string; sessionTitle?: string; candidateSkus?: string[] }
type TikTokCsvReconciliation = {
  filename?: string; importedAt?: string; importedBy?: string
  summary?: { csvRows?: number; matchedRows?: number; matchedSessionItems?: number; duplicateRows?: number; ambiguousRows?: number; unmatchedRows?: number; sessionItemsMissingFromCsv?: number; truncatedRows?: number }
  rows?: TikTokCsvRow[]
  missingSessionItems?: Array<{ sessionItemId?: string; sku?: string; title?: string }>
}
type LiveSessionFinancials = {
  revenue?: number | null; revenueKnown?: boolean; revenueSource?: string; currency?: string; costOfGoods?: number; costedUnits?: number
  soldUnits?: number; missingCostUnits?: number; attributionPending?: boolean; grossProfit?: number | null; grossMarginPercent?: number | null; complete?: boolean; calculatedAt?: string
}
type LiveSessionPurchaseOrderLink = { id?: string; number?: string; label?: string; href?: string; priority?: number; availableUnits?: number; availableCost?: number; costedUnits?: number; missingCostUnits?: number }
type LiveSessionSourceException = { orderId?: string; orderNumber?: string; lineIndex?: number; sku?: string; title?: string; quantity?: number; candidateSkus?: string[]; matchMode?: string }
type LiveSession = {
  id: string; sessionNumber?: string; title?: string; status?: string; sourceType?: string; sourceId?: string; sourceNumber?: string; sourceLabel?: string
  sourcePurchaseOrderId?: string; sourcePurchaseOrderNumber?: string; parentSessionId?: string; parentSessionNumber?: string; channel?: string; channelLabel?: string
  sourcePurchaseOrders?: LiveSessionPurchaseOrderLink[]
  channelAccountId?: string; channelAccountName?: string; channelShopId?: string; companyName?: string; warehouseId?: string; warehouseName?: string; itemCount?: number
  scheduledStartAt?: string; scheduledEndAt?: string; scheduleTimeZone?: string; channelEventId?: string
  ebayEventLastOrderAt?: string; ebayEventOrderCount?: number
  receivedUnits?: number; incomingUnits?: number; availableUnits?: number; reservedUnits?: number; soldUnits?: number; shippedUnits?: number; releasedUnits?: number
  remainingUnits?: number; shortageUnits?: number; scannedSkus?: number; scannedUnits?: number; unknownBarcodes?: number; items?: LiveSessionItem[]; notes?: string
  launch?: { status?: string; readyItems?: number; blockedItems?: number; queuedItems?: number; submittedItems?: number; liveItems?: number; failedItems?: number; blockers?: string[]; jobId?: string; jobNumber?: number; jobStatus?: string; jobPhase?: string; processedItems?: number; totalItems?: number; changedItems?: number; missingItems?: number; progressPercent?: number; merchantSkuDate?: string; message?: string; reviewedAt?: string; queuedAt?: string; updatedAt?: string }
  tiktokCreatorId?: string; tiktokCreatorName?: string; tiktokLiveSync?: { status?: string; creatorId?: string; creatorName?: string; requestedCount?: number; syncedCount?: number; failedCount?: number; warning?: string; syncedAt?: string }
  tiktokStudio?: { liveId?: string; title?: string; status?: string; startTime?: string; endTime?: string; trackingStartedAt?: string; lastSeenAt?: string; matchMode?: string }
  sourceReconciliation?: { mode?: string; previousMode?: string; status?: string; reconciliationQueuedAt?: string; reconciliationError?: string; purchaseOrderId?: string; purchaseOrderNumber?: string; liveId?: string; linkedAt?: string; matchedAt?: string; orderCount?: number; matchedUnits?: number; shortageUnits?: number; exceptionUnits?: number; unmatchedLines?: number; ambiguousLines?: number; sourceAvailableUnits?: number; sourceAllocatedUnits?: number; sourceRemainingUnits?: number; sourceAvailableCost?: number; sourceCostedUnits?: number; sourceMissingCostUnits?: number; linkedPurchaseOrders?: LiveSessionPurchaseOrderLink[]; unmatched?: LiveSessionSourceException[]; ambiguous?: LiveSessionSourceException[]; financials?: LiveSessionFinancials }
  tiktokCsvReconciliation?: TikTokCsvReconciliation
  createdAt?: string; createdBy?: string; updatedAt?: string; reconciledAt?: string; audit?: LiveSessionAudit | null
}
type LiveSessionTemplate = { id: string; name: string; description?: string; listingType?: string; productCount?: number; warehouseId?: string; warehouseName?: string; quantity?: number; packageWeight?: number; packageHeight?: number; packageWidth?: number; packageLength?: number; startingBid?: number; imagePath?: string; imageUrl?: string; filename?: string }
type QuickProduct = { id?: string; sku: string; title?: string; image?: string; qty?: number; cost?: number; barcode?: string; mfrPartNumber?: string; vendorSku?: string }
type DraftItem = LiveSessionItem & { requestedQty: number; sourceAvailableQty: number; selected?: boolean; salePrice?: number }
type SourcePreviewSummary = {
  sourceUnits?: number; committedUnits?: number; availableUnits?: number; availableItems?: number; exhaustedItems?: number
  availableCost?: number; costedUnits?: number; missingCostUnits?: number
  orderCount?: number; ignoredOrders?: number; orderLineCount?: number; demandUnits?: number; matchedLines?: number; matchedUnits?: number
  allocatableUnits?: number; shortageUnits?: number; unmatchedLines?: number; ambiguousLines?: number; exceptionUnits?: number
}
type SmartSourceException = LiveSessionSourceException
type SmartSourceReconciliation = SourcePreviewSummary & { unmatched?: SmartSourceException[]; ambiguous?: SmartSourceException[] }
type EditSessionItem = { id: string; sku: string; sourceTitle: string; sourceImage: string; launchTitle: string; launchImage: string; remove: boolean; locked: boolean; changed: boolean }
type EditSession = { title: string; channel: string; channelAccountId: string; tiktokCreatorId: string; scheduledStartAt: string; scheduledEndAt: string; scheduleTimeZone: string; channelEventId: string; notes: string; items: EditSessionItem[] }
type StudioProduct = { productId?: string; title?: string; image?: string; detailUrl?: string; status?: string; pinned?: boolean; order?: number; sku?: string; merchantSku?: string; sessionItemId?: string; matchStatus?: string; matchBasis?: string; candidateSkus?: string[] }
type StudioPerformance = { productId?: string; name?: string; gmv?: number; currency?: string; skuOrders?: number; mainOrders?: number; itemsSold?: number; productImpressions?: number; productClicks?: number }
type StudioData = {
  fetchedAt?: string; cached?: boolean; tracked?: boolean; nextPollSeconds?: number; message?: string; warnings?: string[]; openUrl?: string
  capabilities?: { productTrayRead?: boolean; productTrayWrite?: boolean; state?: "token_ready" | "reauthorization_required" | "app_permission_required" }
  creator?: { id?: string; username?: string }
  room?: { liveId?: string; title?: string; status?: string; startTime?: string; endTime?: string } | null
  metrics?: { gmv?: number; currency?: string; skuOrders?: number; mainOrders?: number; itemsSold?: number; viewers?: number; views?: number; productClicks?: number; comments?: number; likes?: number; shares?: number } | null
  products?: StudioProduct[]; productPerformance?: StudioPerformance[]
}
type StudioOrder = { id?: string; orderNumber?: string; marketplaceOrderId?: string; status?: string; reviewStatus?: "allocated" | "needs_review" | "canceled" | string; reviewReason?: string; createdAt?: string; shippedAt?: string; items?: Array<{ sku?: string; importedSku?: string; catalogSku?: string; title?: string; quantity?: number; upc?: string; manufacturerSku?: string; supplierSku?: string; matchMode?: string; allocatedQty?: number; sourceSku?: string; sourcePurchaseOrderNumber?: string; reviewReason?: string }> }
type StudioOrderFacets = { statuses?: string[]; poSources?: string[] }
type SourcePreview = { source?: SourceReference & { href?: string }; summary?: SourcePreviewSummary; items?: LiveSessionItem[]; reconciliation?: SmartSourceReconciliation | null }
type StudioFinalization = { status?: string; finalizeAfter?: string; orderSyncJobId?: string; error?: string }
type ActiveBroadcast = {
  accountId?: string; accountName?: string; creatorId?: string; creatorName?: string; liveId?: string; title?: string; status?: string; startTime?: string
  endTime?: string; checkedAt?: string; openUrl?: string; matched?: boolean; matchMode?: string; sessionId?: string; sessionNumber?: string; candidateSessionNumbers?: string[]
}
type LiveDetection = { activeBroadcasts: ActiveBroadcast[]; checkedAt?: string; warnings: string[]; message?: string }
type EbayLiveDiscovery = { eventId: string; lastOrderAt: string; orderCount?: number }
type TikTokLiveEvent = {
  accountId?: string; accountName?: string; creatorId?: string; creatorName?: string; creatorUsername?: string; liveId?: string; title?: string
  status?: string; remoteStatus?: string; startTime?: string; endTime?: string; firstSeenAt?: string; lastSeenAt?: string; updatedAt?: string; openUrl?: string
  assigned?: boolean; dataPlusSessionId?: string; dataPlusSessionNumber?: string; dataPlusSessionTitle?: string
  gmv?: number; currency?: string; skuOrders?: number; mainOrders?: number; itemsSold?: number; customers?: number; productsAdded?: number; differentProductsSold?: number
  views?: number; viewers?: number; productClicks?: number; comments?: number; likes?: number; shares?: number; products?: StudioPerformance[]; trayProducts?: StudioProduct[]
}

const destinations = [
  { value: "unassigned", label: "Not assigned yet" },
  { value: "ebay_live", label: "eBay Live" },
  { value: "tiktok_live", label: "TikTok Live" },
  { value: "whatnot_live", label: "Whatnot" },
]
const sources = [
  { value: "purchase_order", label: "Purchase order" },
  { value: "warehouse_audit", label: "Warehouse audit" },
  { value: "previous_session", label: "Previous session remainder" },
  { value: "manual_skus", label: "Manual SKUs" },
  { value: "extra_items", label: "Scan extra items" },
]

function suggestedLivePrice(unitCost = 0) {
  return Math.max(1, Math.ceil((Math.max(0, Number(unitCost || 0)) / 0.8) * 100) / 100)
}

function saveCsvFile(csv = "", filename = "tiktok-live-template.csv") {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" })
  const href = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = href
  link.download = filename
  link.click()
  URL.revokeObjectURL(href)
}

function statusLabel(status = "") {
  return ({ counting: "Counting", review: "Review", ready: "Ready", live: "Live", completed: "Completed", canceled: "Canceled", draft: "Draft" } as Record<string, string>)[status] || "Draft"
}

function statusClass(status = "") {
  if (["ready", "live", "completed"].includes(status)) return "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
  if (status === "review") return "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
  if (status === "counting") return "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300"
  if (status === "canceled") return "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
  return ""
}

function launchLabel(status = "") {
  return ({ not_reviewed: "Not reviewed", blocked: "Blocked", ready: "Ready", queued: "Queued", publishing: "Publishing", scheduled: "Scheduled", submitted: "Submitted", live: "Live", complete: "Complete", failed: "Failed" } as Record<string, string>)[status] || "Not reviewed"
}

function launchClass(status = "") {
  if (["live", "complete"].includes(status)) return "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
  if (status === "ready") return "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300"
  if (["queued", "publishing", "scheduled", "submitted"].includes(status)) return "border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"
  if (status === "blocked") return "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
  if (status === "failed") return "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
  return ""
}

function launchStatusDetail(item: LiveSessionItem, launch: NonNullable<LiveSession["launch"]>) {
  const status = String(item.launch?.status || "not_reviewed")
  const tikTok = item.launch?.channel === "tiktok_live"
  if (status === "submitted" && item.launch?.listingType === "live_auction") return "Submitted for TikTok review. Add it in Live Manager once approved."
  if (item.tiktokLiveSync?.status === "synced") return `Verified in TikTok LIVE preparation for ${item.tiktokLiveSync.creatorName || "the official LIVE account"}`
  if (item.tiktokLiveSync?.status === "failed" || item.tiktokLiveSync?.status === "not_verified") return item.tiktokLiveSync.error || "TikTok did not verify this product in the LIVE preparation list"
  if (status === "queued") return `Waiting in Job #${item.launch?.jobNumber || launch.jobNumber || item.launch?.jobId || launch.jobId || "queue"}`
  if (status === "publishing" && tikTok) return "TikTok LIVE auction submission is in progress"
  if (status === "publishing") return launch.jobPhase ? `eBay is processing this SKU: ${launch.jobPhase.replace(/_/g, " ")}` : "eBay is processing this SKU"
  if (status === "scheduled") return "Listing accepted and scheduled by eBay"
  if (status === "submitted") return tikTok ? "Submitted to TikTok Shop" : "Offer submitted to eBay"
  if (status === "live") return "Listing is live on eBay"
  if (status === "ready") return "Ready to queue after review"
  if (status === "blocked") return "Action required before publishing"
  if (status === "failed") return "Launch failed and can be retried"
  return "Run readiness review"
}

function channelMerchantSkuLabel(item: LiveSessionItem) {
  const resolved = String(item.launch?.merchantSku || item.launch?.merchantSkuBase || "").trim()
  if (resolved) return resolved
  if (item.launch?.reviewedAt || ["blocked", "failed"].includes(String(item.launch?.status || ""))) return "Not resolved"
  return String(item.manufacturerSku || "").trim() || "Run readiness"
}

function productLaunchBlockers(item: LiveSessionItem) {
  if (Array.isArray(item.launch?.productBlockers)) return item.launch.productBlockers
  return (item.launch?.blockers || []).filter((blocker) => /catalog product|manufacturer sku|catalog selling status|conflicting manufacturer skus/i.test(blocker))
}

function itemActionBlockers(item: LiveSessionItem) {
  const sessionBlockers = new Set(item.launch?.sessionBlockers || ["Mark the session ready before publishing."])
  return (item.launch?.blockers || []).filter((blocker) => !sessionBlockers.has(blocker))
}

function productFixLabel(blockers: string[]) {
  if (blockers.some((blocker) => /manufacturer sku/i.test(blocker))) return "Add manufacturer SKU"
  if (blockers.some((blocker) => /catalog product not found/i.test(blocker))) return "Link catalog product"
  if (blockers.some((blocker) => /selling status/i.test(blocker))) return "Review selling status"
  return "Review product"
}

function detailKeyFromPath() {
  const match = window.location.pathname.match(/^\/live-sessions\/([^/]+)\/?$/)
  return match ? decodeURIComponent(match[1]) : ""
}

function eventDetailFromPath() {
  const match = window.location.pathname.match(/^\/live-sessions\/events\/([^/]+)\/([^/]+)\/?$/)
  return match ? { accountId: decodeURIComponent(match[1]), liveId: decodeURIComponent(match[2]) } : null
}

function liveEventUrl(event: Pick<TikTokLiveEvent, "accountId" | "liveId">) {
  return `/live-sessions/events/${encodeURIComponent(String(event.accountId || ""))}/${encodeURIComponent(String(event.liveId || ""))}`
}

function defaultsFromUrl() {
  const params = new URLSearchParams(window.location.search)
  const sourceType = String(params.get("sourceType") || "extra_items")
  return { sourceType: sources.some((option) => option.value === sourceType) ? sourceType : "extra_items", sourceId: String(params.get("sourceId") || "") }
}

function auditScanUrl(session: LiveSession) {
  if (!session.audit) return ""
  return window.matchMedia("(max-width: 767px)").matches ? String(session.audit.mobileUrl || session.audit.url || "") : String(session.audit.url || session.audit.mobileUrl || "")
}

function sourceHref(session: LiveSession) {
  if (session.sourcePurchaseOrderId || session.sourceType === "purchase_order") return `/purchase-orders/${encodeURIComponent(String(session.sourcePurchaseOrderId || session.sourceId || ""))}`
  if (session.audit?.url) return session.audit.url
  if (session.sourceType === "warehouse_audit") return `/warehouse/audits/${encodeURIComponent(String(session.sourceNumber || session.sourceId || ""))}`
  if (session.parentSessionId || session.sourceType === "previous_session") return `/live-sessions/${encodeURIComponent(String(session.parentSessionNumber || session.parentSessionId || session.sourceId || ""))}`
  return ""
}

function metric(item: LiveSessionItem, key: keyof LiveSessionItem) { return Number(item[key] || 0) }

function localDateTimeValue(value = "") {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  const offset = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

function isoDateTimeValue(value = "") {
  if (!value) return ""
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "" : date.toISOString()
}

function browserTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York"
}

function launchItemLocked(item: LiveSessionItem) {
  const status = String(item.launch?.status || "not_reviewed").toLowerCase()
  return Number(item.soldQty || 0) > 0 || Number(item.shippedQty || 0) > 0 || ["queued", "publishing", "scheduled", "submitted", "live", "complete"].includes(status)
}

function editableSessionItems(items: LiveSessionItem[] = []) {
  let anonymousTitleNumber = 0
  return items.map((item, index): EditSessionItem => {
    const sourceTitle = String(item.title || "").trim()
    const unidentified = /^unidentified product\b/i.test(sourceTitle)
    if (unidentified) anonymousTitleNumber += 1
    return {
      id: String(item.id || `${item.sku || "item"}-${index}`),
      sku: String(item.sku || item.catalogSku || "Unknown SKU"),
      sourceTitle,
      sourceImage: String(item.image || ""),
      launchTitle: String(item.launchTitle || item.launch?.title || (unidentified ? `Random live item #${anonymousTitleNumber}` : sourceTitle) || `Random live item #${anonymousTitleNumber || index + 1}`),
      launchImage: String(item.launchImage || item.launch?.imageDataUrl || ""),
      remove: false,
      locked: launchItemLocked(item),
      changed: false
    }
  })
}

function ItemIdentity({ item }: { item: LiveSessionItem }) {
  const displayTitle = item.launchTitle || item.launch?.title || item.title || "Untitled item"
  const matchMode = (item.smartMatchModes || []).includes("catalog-remote-id") ? "DP Remote ID"
    : (item.smartMatchModes || []).includes("catalog-product-id") ? "catalog product"
      : (item.smartMatchModes || []).includes("upc") ? "UPC"
        : (item.smartMatchModes || []).includes("manufacturer-part-number") ? "MPN"
          : (item.smartMatchModes || []).includes("supplier-sku") ? "supplier SKU"
            : ""
  return <div className="flex min-w-64 items-center gap-3">
    {(item.launchImage || item.launch?.imageDataUrl || item.image) ? <img src={item.launchImage || item.launch?.imageDataUrl || item.image} alt="" className="size-10 rounded border object-contain" /> : <span className="grid size-10 shrink-0 place-items-center rounded border bg-muted"><Boxes className="size-4 text-muted-foreground" /></span>}
    <div className="min-w-0">
      <a className="font-mono text-xs font-medium text-primary hover:underline" href={`/products/${encodeURIComponent(String(item.sku || ""))}`}>{item.sku || "Unknown SKU"}</a>
      <p className="max-w-80 truncate font-medium" title={displayTitle}>{displayTitle}</p>
      {displayTitle !== item.title && <p className="max-w-80 truncate text-xs text-muted-foreground" title={item.title}>Catalog: {item.title}</p>}
      <p className="text-xs text-muted-foreground">UPC {item.upc || "-"} · MPN {item.manufacturerSku || "-"}</p>
      {matchMode && <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Matched by {matchMode}</p>}
      {Boolean(item.oneTimeListings?.length) && <div className="mt-1 flex max-w-80 flex-wrap gap-1">{item.oneTimeListings?.slice(0, 2).map((listing) => <Badge key={listing.id || listing.rowNumber} variant="outline" className="max-w-full truncate">{listing.productName}{listing.mappingMode === "component_from_kit" && listing.componentSku ? ` · ${listing.componentSku}` : ""}</Badge>)}{Number(item.oneTimeListings?.length || 0) > 2 && <Badge variant="outline">+{Number(item.oneTimeListings?.length || 0) - 2}</Badge>}</div>}
    </div>
  </div>
}

type TikTokLaunchCategory = { categoryId: string; categoryPath: string }
type TikTokMappingCoverage = { accountId: string; accountName: string; syncedAt: string; refreshWarning?: string; version: string; taxonomyCount: number; availableLeaves: number; missingParents: number; mapped: number; invalid: number; protected: number; matched: number; needsReview: number; applied: number; proposals: Array<TikTokLaunchCategory & { name: string }> }

function EbayLiveEventField({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [events, setEvents] = useState<EbayLiveDiscovery[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    api<{ events: EbayLiveDiscovery[] }>("/api/live-sessions/ebay-events", { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setEvents(result.events || []) })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [])
  const matched = events?.some((event) => event.eventId === value)
  return <Field label="eBay Live event ID">
    <Input aria-label="eBay Live event ID or URL" value={value} maxLength={750} placeholder="Paste a stream URL or event ID"
      aria-invalid={Boolean(value.trim() && !ebayLiveEventId(value))}
      onChange={(event) => onChange(event.target.value)}
      onPaste={(event) => {
        const id = ebayLiveEventId(event.clipboardData.getData("text"))
        if (id) { event.preventDefault(); onChange(id) }
      }}
      onBlur={() => { const id = ebayLiveEventId(value); if (id && id !== value) onChange(id) }} />
    {events?.length ? <Select value={matched ? value : ""} onValueChange={onChange}>
      <SelectTrigger className="w-full" aria-label="Recent eBay Live events"><SelectValue placeholder="Select from recent eBay Live orders" /></SelectTrigger>
      <SelectContent>{events.map((event) => <SelectItem key={event.eventId} value={event.eventId}>{event.eventId} · {dateLabel(event.lastOrderAt)}</SelectItem>)}</SelectContent>
    </Select> : <p role="status" className="text-xs text-muted-foreground">{error ? "Recent eBay events unavailable" : events ? "No recent eBay Live orders with an event ID" : "Loading recent eBay events..."}</p>}
  </Field>
}

function TikTokLaunchItemDialog({ item, session, busy, onClose, onSave }: {
  item: LiveSessionItem; session: LiveSession; busy: boolean; onClose: () => void;
  onSave: (edits: { launchTitle: string; launchImage: string; salePrice: number; tiktokLaunchCategoryId?: string }) => void;
}) {
  const accountId = session.channelAccountId || ""
  const [title, setTitle] = useState(item.launchTitle || item.title || "")
  const [price, setPrice] = useState(String(item.salePrice ?? ""))
  const [photo, setPhoto] = useState(item.launchImage || "")
  const [photoLoading, setPhotoLoading] = useState(false)
  const [category, setCategory] = useState<TikTokLaunchCategory | null>(item.tiktokLaunchCategoryId
    ? { categoryId: item.tiktokLaunchCategoryId, categoryPath: item.launch?.categoryName || item.tiktokLaunchCategoryId } : null)
  const [query, setQuery] = useState("")
  const [matches, setMatches] = useState<TikTokLaunchCategory[]>([])
  const [searchStatus, setSearchStatus] = useState("")
  useEffect(() => {
    if (!accountId || query.trim().length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const result = await api<{ categories: TikTokLaunchCategory[] }>(`/api/channel-taxonomies/tiktok/categories?${new URLSearchParams({ accountId, q: query.trim() })}`, { signal: controller.signal })
        if (!controller.signal.aborted) {
          setMatches(result.categories || [])
          setSearchStatus(result.categories?.length ? "" : "No available categories matched.")
        }
      } catch (error) {
        if (!controller.signal.aborted) setSearchStatus(error instanceof Error ? error.message : "Category search unavailable.")
      }
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [accountId, query])
  const priceAmount = Number(price)
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
    <DialogContent className="flex max-h-[100dvh] flex-col overflow-hidden sm:max-h-[90dvh] sm:max-w-lg">
      <DialogHeader><DialogTitle>Edit TikTok listing</DialogTitle><DialogDescription>{item.sku} · Changes apply only to this session.</DialogDescription></DialogHeader>
      <div className="grid min-h-0 gap-4 overflow-y-auto py-1">
        <label className="grid gap-1.5 text-sm">Listing title<Input maxLength={255} value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label className="grid gap-1.5 text-sm">Starting bid (USD)<Input type="number" min="0.01" step="0.01" value={price} onChange={event => setPrice(event.target.value)} /></label>
        <div className="grid gap-2">
          <Label htmlFor="live-launch-category-search">TikTok category</Label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 break-words text-sm">{category?.categoryPath || (!item.tiktokLaunchCategoryId && item.launch?.categoryName) || "Use product-type mapping if available"}</p>
            {category && <Button size="sm" variant="ghost" onClick={() => setCategory(null)}>Use mapping</Button>}
          </div>
          <Input id="live-launch-category-search" placeholder="Search available categories" value={query} disabled={!accountId} onChange={event => {
            setQuery(event.target.value); setMatches([]); setSearchStatus(event.target.value.trim().length >= 2 ? "Searching categories..." : "")
          }} />
          {!accountId && <p className="text-sm text-muted-foreground">Select a TikTok shop first.</p>}
          {searchStatus && <p role="status" className="text-sm text-muted-foreground">{searchStatus}</p>}
          {matches.length > 0 && <div className="max-h-44 overflow-y-auto rounded-md border">{matches.map(match =>
            <Button key={match.categoryId} variant="ghost" className="h-auto w-full justify-start whitespace-normal px-3 py-2 text-left" onClick={() => { setCategory(match); setQuery(""); setMatches([]); setSearchStatus("") }}>{match.categoryPath}</Button>)}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {(photo || item.launch?.imageSource === "Generic fallback") && <img className="size-12 rounded border object-contain" alt={photo ? "Session product photo" : "Generic tools fallback"} src={photo || "/tiktok/generic-tools-product.png"} />}
          <label className="grid gap-1 text-sm">Product photo<Input type="file" accept="image/png,image/jpeg" onChange={event => {
            const file = event.target.files?.[0]
            event.currentTarget.value = ""
            if (!file) return
            if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 5 * 1024 * 1024) { toast.error("Choose a PNG or JPEG up to 5 MB."); return }
            const reader = new FileReader()
            setPhotoLoading(true)
            reader.onload = () => setPhoto(String(reader.result || ""))
            reader.onerror = () => toast.error("Could not read this photo.")
            reader.onloadend = () => setPhotoLoading(false)
            reader.readAsDataURL(file)
          }} /></label>
          {photo ? <Button size="sm" variant="ghost" onClick={() => setPhoto("")}>Use default photo</Button> : <span className="text-xs text-muted-foreground">{item.launch?.imageSource || "TikTok photo or generic fallback"}</span>}
        </div>
      </div>
      <DialogFooter className="shrink-0">
        <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button disabled={busy || photoLoading || !title.trim() || !(priceAmount >= 0.01) || Math.round(priceAmount * 100) / 100 !== priceAmount} onClick={() => onSave({
          launchTitle: title.trim(), launchImage: photo, salePrice: priceAmount,
          ...(accountId && (category?.categoryId || item.tiktokLaunchCategoryId) ? { tiktokLaunchCategoryId: category?.categoryId || "" } : {})
        })}>{busy && <Loader2 className="size-4 animate-spin" />} Save and recheck</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}

function TikTokMappingDialog({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const [coverage, setCoverage] = useState<TikTokMappingCoverage | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const check = useCallback(async (options: Record<string, unknown> = {}) => {
    setBusy(true); setError("")
    try { setCoverage(await api<TikTokMappingCoverage>("/api/categories/tiktok-mapping-coverage", { method: "POST", body: JSON.stringify({ accountId, ...options }) })) }
    catch (err) { setError(err instanceof Error ? err.message : "Could not check TikTok mappings.") }
    finally { setBusy(false) }
  }, [accountId])
  useEffect(() => { void check() }, [check])
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}><DialogContent className="flex max-h-[100dvh] flex-col overflow-hidden sm:max-h-[90dvh] sm:max-w-xl">
    <DialogHeader><DialogTitle>TikTok category coverage</DialogTitle><DialogDescription>{coverage ? `${coverage.accountName} · ${coverage.version} · ${dateLabel(coverage.syncedAt)}` : "Connected shop taxonomy and DataPlus product types"}</DialogDescription></DialogHeader>
    <div className="min-h-0 space-y-3 overflow-y-auto">
      {busy && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Checking categories and mappings...</p>}
      {(error || coverage?.refreshWarning) && <p role="alert" className="text-sm text-destructive">{error || `Refresh failed; showing cached taxonomy. ${coverage?.refreshWarning}`}</p>}
      {coverage && <>
        <p className="text-sm">{numberLabel(coverage.taxonomyCount)} TikTok categories · {numberLabel(coverage.availableLeaves)} available leaves</p>
        {coverage.missingParents > 0 && <p className="text-sm text-destructive">{coverage.missingParents} taxonomy nodes are missing a parent.</p>}
        <p className="text-sm">{coverage.mapped} mapped · {coverage.invalid} unavailable mappings · {coverage.protected} protected · {coverage.needsReview} need review</p>
        {coverage.applied > 0 && <p role="status" className="text-sm">{coverage.applied} exact mappings saved. Refresh coverage to see remaining matches.</p>}
        {coverage.proposals.length > 0 && <ul className="space-y-2 rounded-md border p-3 text-sm">{coverage.proposals.map(row => <li className="break-words" key={row.name}><strong>{row.name}</strong><br /><span className="text-muted-foreground">{row.categoryPath}</span></li>)}</ul>}
      </>}
    </div>
    <DialogFooter><Button variant="outline" disabled={busy} onClick={() => void check({ refresh: true })}><RefreshCw className="size-4" /> Refresh taxonomy</Button>
      <Button disabled={busy || !coverage?.proposals.length || Boolean(coverage?.applied || coverage?.refreshWarning || coverage?.missingParents)} onClick={() => coverage && void check({ accountId: coverage.accountId, syncedAt: coverage.syncedAt, proposals: coverage.proposals })}>Save {coverage?.proposals.length || 0} exact matches</Button></DialogFooter>
  </DialogContent></Dialog>
}

function LiveEventsTable({ rows, loading, ebayStatus, trackingEventId, onAssign, onCreateBroadcast, onCreateTikTok, onCreateEbay, onTrackEbay }: {
  rows: ReturnType<typeof buildLiveEventRows<LiveSession, TikTokLiveEvent, ActiveBroadcast>>
  loading: boolean; ebayStatus: string; trackingEventId: string; onAssign: (broadcast: ActiveBroadcast) => void
  onCreateBroadcast: (broadcast: ActiveBroadcast) => void; onCreateTikTok: (event: TikTokLiveEvent) => void; onCreateEbay: (eventId: string) => void
  onTrackEbay: (eventId: string) => void
}) {
  const [filters, setFilters] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    return { q: params.get("q") || "", channel: params.get("channel") || "all", status: params.get("status") || "all", session: params.get("session") || "all" }
  })
  const applyFilters = (next: typeof filters) => {
    setFilters(next)
    const url = new URL(window.location.href)
    for (const [key, value] of Object.entries(next)) {
      if (value && value !== "all") url.searchParams.set(key, value)
      else url.searchParams.delete(key)
    }
    window.history.replaceState(window.history.state, "", url)
  }
  const query = filters.q.trim().toLowerCase()
  const visibleRows = rows.filter(row => {
    const { session } = row
    const event = row.kind === "tiktok" ? row.event : undefined
    const broadcast = row.kind === "tiktok" ? row.broadcast : undefined
    const channel = row.kind === "tiktok" ? "tiktok_live" : row.kind === "ebay" ? "ebay_live" : session?.channel || "unassigned"
    const status = row.kind === "tiktok" ? (row.live ? "live" : event?.status === "ended" ? "ended" : "unverified")
      : row.kind === "ebay" || (channel === "ebay_live" && session?.channelEventId) ? "unverified" : "no_broadcast"
    const linked = Boolean(session || (row.kind === "tiktok" && row.sessionReference))
    if (filters.channel !== "all" && channel !== filters.channel) return false
    if (filters.status !== "all" && status !== filters.status) return false
    if (filters.session !== "all" && linked !== (filters.session === "linked")) return false
    const eventId = row.kind === "ebay" ? row.event.eventId : event?.liveId || broadcast?.liveId || session?.channelEventId
    const eventReference = channel === "tiktok_live" || channel === "ebay_live" ? liveEventIdentity(channel, eventId).eventReference : ""
    return !query || [session?.sessionNumber, session?.title, session?.sourceLabel, session?.channelAccountName, event?.title, event?.accountName,
      event?.creatorName, event?.creatorUsername, broadcast?.title, broadcast?.accountName, broadcast?.creatorName,
      row.kind === "tiktok" && row.sessionReference, eventId, eventReference,
    ].some(value => String(value || "").toLowerCase().includes(query))
  })
  return <Card aria-label="Live Events">
    <CardHeader className="border-b">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">Live Events</CardTitle>
        <div className="flex flex-wrap items-center gap-2">{ebayStatus && <span role="status" className="text-xs text-muted-foreground">{ebayStatus}</span>}<Badge variant="outline">{numberLabel(visibleRows.length)} of {numberLabel(rows.length)} records</Badge></div>
      </div>
      <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2 lg:grid-cols-[minmax(12rem,1fr)_auto_auto_auto_auto]">
        <div className="relative min-w-0"><Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input className="pl-9" aria-label="Search live events" placeholder="Event, session ID, or PO" value={filters.q} onChange={event => applyFilters({ ...filters, q: event.target.value })} /></div>
        <Select value={filters.channel} onValueChange={channel => applyFilters({ ...filters, channel })}><SelectTrigger aria-label="Filter by channel" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All channels</SelectItem>{destinations.map(channel => <SelectItem key={channel.value} value={channel.value}>{channel.label}</SelectItem>)}</SelectContent></Select>
        <Select value={filters.status} onValueChange={status => applyFilters({ ...filters, status })}><SelectTrigger aria-label="Filter by broadcast status" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All broadcast statuses</SelectItem><SelectItem value="live">Live now</SelectItem><SelectItem value="ended">Ended</SelectItem><SelectItem value="unverified">Unverified</SelectItem><SelectItem value="no_broadcast">No broadcast linked</SelectItem></SelectContent></Select>
        <Select value={filters.session} onValueChange={session => applyFilters({ ...filters, session })}><SelectTrigger aria-label="Filter by DataPlus session" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Any DataPlus session</SelectItem><SelectItem value="linked">Has session</SelectItem><SelectItem value="unlinked">No session</SelectItem></SelectContent></Select>
        <Button variant="ghost" disabled={!query && filters.channel === "all" && filters.status === "all" && filters.session === "all"} onClick={() => applyFilters({ q: "", channel: "all", status: "all", session: "all" })}>Clear filters</Button>
      </div>
    </CardHeader>
    <CardContent className="p-0">
      {loading ? <div role="status" className="flex min-h-36 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading live events...</div>
      : visibleRows.length ? <MobileTables><Table>
        <TableHeader><TableRow><TableHead>Live event</TableHead><TableHead>Channel / shop</TableHead><TableHead className="text-right">GMV</TableHead><TableHead className="text-right">Orders</TableHead><TableHead>DataPlus inventory session</TableHead><TableHead>Broadcast status</TableHead><TableHead>Activity</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader>
        <TableBody>{visibleRows.map(row => {
          const { session } = row
          const event = row.kind === "tiktok" ? row.event : undefined
          const broadcast = row.kind === "tiktok" ? row.broadcast : undefined
          const ebayEvent = row.kind === "ebay" ? row.event : undefined
          const ebayEventId = ebayEvent?.eventId || (session?.channel === "ebay_live" ? ebayLiveEventId(session.channelEventId || "") : "")
          const live = row.kind === "tiktok" && row.live
          const sessionRef = session?.sessionNumber || session?.id || (row.kind === "tiktok" ? row.sessionReference : "")
          const sessionHref = sessionRef ? `/live-sessions/${encodeURIComponent(sessionRef)}${row.kind === "tiktok" ? "#tiktok-performance" : ""}` : ""
          const identity = row.kind === "tiktok" ? liveEventIdentity("tiktok_live", event?.liveId || broadcast?.liveId)
            : ebayEventId ? liveEventIdentity("ebay_live", ebayEventId) : undefined
          const title = broadcast?.title || event?.title || session?.title || identity?.channelLabel || "Live inventory"
          const eventHref = ebayEventId ? `https://www.ebay.com/ebaylive/events/${encodeURIComponent(ebayEventId)}/stream`
            : sessionHref || (event ? liveEventUrl(event) : broadcast ? liveEventUrl(broadcast) : "")
          const creator = broadcast?.creatorName || event?.creatorName || event?.creatorUsername
          const shop = [broadcast?.accountName || event?.accountName || session?.channelAccountName, creator && `@${creator}`].filter(Boolean).join(" · ")
          const ambiguous = row.kind === "ebay" && row.ambiguous
          const canCreate = row.kind !== "session" && !sessionRef && !ambiguous
          const trackOnly = session?.sourceType === "ebay_event"
          const orderCount = event?.mainOrders ?? ebayEvent?.orderCount ?? session?.ebayEventOrderCount
          const tracking = Boolean(ebayEventId && trackingEventId === ebayEventId)
          const openTikTokUrl = broadcast?.openUrl || event?.openUrl
          const activityLabel = ebayEvent || session?.ebayEventLastOrderAt ? "Last order"
            : row.kind === "session" ? (session?.scheduledStartAt ? "Scheduled" : "Updated") : (broadcast?.startTime || event?.startTime ? "Started" : "Seen")
          const titleClass = "break-words font-medium text-primary hover:underline [overflow-wrap:anywhere]"
          return <TableRow key={row.key} id={ebayEvent ? identity?.eventReference : undefined} className={live ? "bg-emerald-500/5" : ""}>
            <TableCell>
              {eventHref ? <a className={titleClass} href={eventHref} target={ebayEventId ? "_blank" : undefined} rel={ebayEventId ? "noreferrer" : undefined}>{title}{ebayEventId && <ExternalLink className="ml-1 inline size-3" />}</a> : <p className="font-medium [overflow-wrap:anywhere]">{title}</p>}
              {identity?.eventReference && <p className="break-all font-mono text-xs text-muted-foreground">{identity.eventReference}</p>}
            </TableCell>
            <TableCell><Badge variant="outline" className="whitespace-normal">{identity?.channelLabel || session?.channelLabel || "Not assigned"}</Badge>{shop && <p className="mt-1 break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">{shop}</p>}</TableCell>
            <TableCell className="text-right tabular-nums">{event?.gmv == null ? "—" : moneyLabel(event.gmv)}</TableCell>
            <TableCell className="text-right tabular-nums">{orderCount == null ? "—" : numberLabel(orderCount)}</TableCell>
            <TableCell>
              {sessionRef ? <div className="grid justify-items-start gap-1 whitespace-normal">
                <div className="flex flex-wrap items-center gap-2"><a className="break-all font-mono font-medium text-primary hover:underline" href={sessionHref}>{sessionRef}</a>{trackOnly ? <Badge variant="outline">Orders only</Badge> : session?.status && <Badge variant="outline" className={statusClass(session.status)}>{statusLabel(session.status)}</Badge>}</div>
                {session && !trackOnly && <><p className="break-words text-xs [overflow-wrap:anywhere]">{[session.sourceLabel || "Live inventory", session.warehouseName].filter(Boolean).join(" · ")}</p>
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-xs tabular-nums text-muted-foreground"><span>{numberLabel(session.reservedUnits ?? session.scannedUnits)} reserved</span><span>{numberLabel(session.soldUnits)} sold</span><span>{numberLabel(session.shippedUnits)} shipped</span><span>{numberLabel(session.remainingUnits)} remaining</span>{Number(session.shortageUnits || 0) > 0 && <span className="text-amber-700 dark:text-amber-300">{numberLabel(session.shortageUnits)} short</span>}</div></>}
              </div> : <Badge variant="warning" className="whitespace-normal">{ambiguous ? "Multiple sessions match" : "Inventory unlinked"}</Badge>}
            </TableCell>
            <TableCell>
              {live ? <Badge variant="success"><RadioTower className="mr-1 size-3 animate-pulse" /> Live now</Badge>
              : ebayEventId ? <>{(ebayEvent || trackOnly) && <Badge variant="outline">Orders detected</Badge>}<p className="mt-1 whitespace-normal text-xs text-muted-foreground">Broadcast status unverified</p></>
              : event?.status === "ended" ? <Badge variant="outline"><History className="mr-1 size-3" /> Ended</Badge>
              : <span className="whitespace-normal text-sm text-muted-foreground">{row.kind === "session" ? "No broadcast linked" : "Status pending"}</span>}
            </TableCell>
            <TableCell className="whitespace-normal"><p className="text-xs text-muted-foreground">{row.activityAt ? activityLabel : "—"}</p>{row.activityAt && <p className="text-sm">{dateLabel(row.activityAt)}</p>}</TableCell>
            <TableCell className="text-right">
              {(canCreate || openTikTokUrl) ? <DropdownMenu>
                <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="size-8" disabled={tracking} title="Event actions" aria-label={`Actions for ${identity?.eventReference || sessionRef || title}`}>{tracking ? <Loader2 className="size-4 animate-spin" /> : <MoreHorizontal className="size-4" />}</Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canCreate && broadcast && <DropdownMenuItem onSelect={() => onAssign(broadcast)}><Link2 className="size-4" /> Assign session</DropdownMenuItem>}
                  {canCreate && ebayEvent && <DropdownMenuItem disabled={Boolean(trackingEventId)} onSelect={() => onTrackEbay(ebayEvent.eventId)}><ShoppingBag className="size-4" /> Create order tracking session</DropdownMenuItem>}
                  {canCreate && <DropdownMenuItem onSelect={() => { if (ebayEvent) onCreateEbay(ebayEvent.eventId); else if (broadcast) onCreateBroadcast(broadcast); else if (event) onCreateTikTok(event) }}><PackagePlus className="size-4" /> {ebayEvent ? "Create inventory session" : !broadcast && event?.status === "ended" ? "Link PO from orders" : "Create session"}</DropdownMenuItem>}
                  {openTikTokUrl && <DropdownMenuItem asChild><a href={openTikTokUrl} target="_blank" rel="noreferrer"><ExternalLink className="size-4" /> Open TikTok</a></DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu> : <span className="text-muted-foreground">—</span>}
            </TableCell>
          </TableRow>
        })}</TableBody>
      </Table></MobileTables> : <div className="px-5 py-12 text-center text-sm text-muted-foreground">{rows.length ? "No live events match these filters." : "No live events or inventory sessions yet."}</div>}
    </CardContent>
  </Card>
}

function TikTokLiveEventDetail({ event, dataPlusSession, orders, orderTotal, loading, error, onCreate }: { event: TikTokLiveEvent | null; dataPlusSession: LiveSession | null; orders: StudioOrder[]; orderTotal: number; loading: boolean; error: string; onCreate: (event: TikTokLiveEvent) => void }) {
  if (loading) return <div className="flex min-h-72 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading TikTok LIVE event...</div>
  if (error || !event) return <div className="grid gap-4"><Button asChild variant="outline" className="w-fit"><a href="/live-sessions"><ArrowLeft className="size-4" /> Live sessions</a></Button><Alert variant="destructive"><AlertCircle className="size-4" /><AlertTitle>TikTok LIVE event could not load</AlertTitle><AlertDescription>{error || "The saved LIVE event was not found."}</AlertDescription></Alert></div>
  const liveNow = event.status === "live"
  const products = event.products || []
  const identity = liveEventIdentity("tiktok_live", event.liveId, dataPlusSession?.sessionNumber || (event.assigned ? event.dataPlusSessionNumber : undefined))
  return <div className="grid gap-5">
    <PageHeader eyebrow="Live Sessions / TikTok event" title={event.title || "TikTok LIVE"} description={`${event.accountName || "TikTok Shop"} · @${event.creatorName || "official account"} · Room ${event.liveId || "-"}`} action={<div className="flex flex-wrap gap-2"><Button asChild variant="outline"><a href="/live-sessions"><ArrowLeft className="size-4" /> Sessions</a></Button>{!event.assigned && <Button onClick={() => onCreate(event)}>{event.status === "ended" ? <Link2 className="size-4" /> : <PackagePlus className="size-4" />} {event.status === "ended" ? "Link PO from orders" : "Create session"}</Button>}{event.openUrl && <Button asChild variant="outline"><a href={event.openUrl} target="_blank" rel="noreferrer">Open TikTok<ExternalLink className="size-3.5" /></a></Button>}</div>} />
    <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{identity.channelLabel}</Badge>{identity.sessionReference && <span className="break-all font-mono text-sm font-medium">{identity.sessionReference}</span>}{liveNow ? <Badge variant="success"><RadioTower className="mr-1 size-3 animate-pulse" /> LIVE now</Badge> : event.status === "ended" ? <Badge variant="outline"><History className="mr-1 size-3" /> Ended</Badge> : <Badge variant="outline">Status pending</Badge>}{event.startTime && <Badge variant="outline">Started {dateLabel(event.startTime)}</Badge>}{event.endTime && <Badge variant="outline">Ended {dateLabel(event.endTime)}</Badge>}</div>
    {event.assigned && dataPlusSession ? <Alert className="border-blue-500/30 bg-blue-500/5"><Link2 className="size-4" /><AlertTitle>Assigned to {event.dataPlusSessionNumber || dataPlusSession.sessionNumber || "DataPlus session"}</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{event.dataPlusSessionTitle || dataPlusSession.title || "Reserved inventory session"}. Orders are reconciled against that session by this exact TikTok room ID.</span><Button asChild size="sm" variant="outline"><a href={`/live-sessions/${encodeURIComponent(String(event.dataPlusSessionNumber || dataPlusSession.sessionNumber || dataPlusSession.id))}`}>Open DataPlus session</a></Button></AlertDescription></Alert> : <Alert className="border-amber-500/40 bg-amber-500/5"><AlertTriangle className="size-4" /><AlertTitle>No DataPlus session assigned</AlertTitle><AlertDescription>This TikTok LIVE event and its orders remain visible for history and reporting. No reserved inventory is claimed until an operator explicitly assigns or creates a DataPlus session.</AlertDescription></Alert>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6"><MetricCard label="GMV" value={moneyLabel(Number(event.gmv || 0))} icon={ShoppingBag} /><MetricCard label="Orders" value={numberLabel(event.mainOrders || orderTotal)} icon={ClipboardCheck} /><MetricCard label="Items sold" value={numberLabel(event.itemsSold)} icon={Boxes} /><MetricCard label="Viewers" value={numberLabel(event.viewers)} icon={RadioTower} /><MetricCard label="Views" value={numberLabel(event.views)} icon={Play} /><MetricCard label="Product clicks" value={numberLabel(event.productClicks)} icon={Rocket} /></div>
    <Card><CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="text-base">Event orders</CardTitle><CardDescription>Orders are grouped by TikTok's exact LIVE room attribution, whether or not a DataPlus inventory session is assigned.</CardDescription></div><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{numberLabel(orderTotal)} order{orderTotal === 1 ? "" : "s"}</Badge><Button asChild size="sm" variant="outline"><a href={`/api/live-sessions/events/${encodeURIComponent(String(event.accountId || ""))}/${encodeURIComponent(String(event.liveId || ""))}/products.csv`}><Download className="size-4" /> Download product counts</a></Button></div></div></CardHeader><CardContent className="p-0">{orders.length ? <MobileTables><Table><TableHeader><TableRow><TableHead>DataPlus</TableHead><TableHead>TikTok order</TableHead><TableHead>Status</TableHead><TableHead>Items</TableHead><TableHead>Created</TableHead></TableRow></TableHeader><TableBody>{orders.map((order) => <TableRow key={String(order.id || order.orderNumber || order.marketplaceOrderId)}><TableCell><a className="font-medium text-primary hover:underline" href={`/orders/${encodeURIComponent(String(order.id || order.orderNumber || ""))}`}>{order.orderNumber || order.id || "Order"}</a></TableCell><TableCell className="font-mono text-xs">{order.marketplaceOrderId || "-"}</TableCell><TableCell><Badge variant="outline" className="capitalize">{String(order.status || "unknown").replace(/_/g, " ")}</Badge></TableCell><TableCell><div className="grid gap-1">{(order.items || []).map((item, index) => <p key={`${item.sku || item.importedSku}-${index}`} className="text-sm"><span className="font-mono text-xs text-primary">{item.catalogSku || item.sku || item.importedSku || "Unknown SKU"}</span> ×{numberLabel(item.quantity)}{item.title ? <span className="ml-2 text-muted-foreground">{item.title}</span> : null}</p>)}</div></TableCell><TableCell>{dateLabel(order.createdAt)}</TableCell></TableRow>)}</TableBody></Table></MobileTables> : <div className="flex min-h-40 flex-col items-center justify-center gap-2 px-5 py-8 text-center"><ShoppingBag className="size-7 text-muted-foreground" /><p className="font-medium">No attributed orders yet</p><p className="max-w-lg text-sm text-muted-foreground">Orders will appear after TikTok returns LIVE attribution for this room and the order import saves it in DataPlus.</p></div>}</CardContent></Card>
    <Card><CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="text-base">Product performance</CardTitle><CardDescription>TikTok analytics retained for this LIVE event.</CardDescription></div><Badge variant="outline">{numberLabel(products.length)} product{products.length === 1 ? "" : "s"}</Badge></div></CardHeader><CardContent className="p-0">{products.length ? <MobileTables><Table><TableHeader><TableRow><TableHead>Product</TableHead><TableHead className="text-right">GMV</TableHead><TableHead className="text-right">Orders</TableHead><TableHead className="text-right">Sold</TableHead><TableHead className="text-right">Clicks</TableHead></TableRow></TableHeader><TableBody>{products.map((product, index) => <TableRow key={String(product.productId || index)}><TableCell><p className="font-medium">{product.name || "TikTok product"}</p><p className="font-mono text-xs text-muted-foreground">{product.productId || "No product ID"}</p></TableCell><TableCell className="text-right">{moneyLabel(Number(product.gmv || 0))}</TableCell><TableCell className="text-right">{numberLabel(product.mainOrders || product.skuOrders)}</TableCell><TableCell className="text-right">{numberLabel(product.itemsSold)}</TableCell><TableCell className="text-right">{numberLabel(product.productClicks)}</TableCell></TableRow>)}</TableBody></Table></MobileTables> : <div className="flex min-h-32 flex-col items-center justify-center gap-2 px-5 py-8 text-center"><Boxes className="size-7 text-muted-foreground" /><p className="font-medium">Product analytics not available yet</p><p className="text-sm text-muted-foreground">The event remains in history even when TikTok has not returned per-product analytics.</p></div>}</CardContent></Card>
  </div>
}

function EbayLiveOrderSession({ session, orders, total }: { session: LiveSession; orders: StudioOrder[]; total: number }) {
  const ebayUrl = `https://www.ebay.com/ebaylive/events/${encodeURIComponent(session.channelEventId || "")}/stream`
  return <div className="grid gap-4">
    <PageHeader eyebrow="Live sessions" title={`${session.sessionNumber} · eBay Live`} description={`Event ${session.channelEventId} · Orders only`} action={<div className="flex flex-wrap gap-2">
      <Button asChild variant="outline"><a href="/live-sessions"><ArrowLeft className="size-4" /> Back to sessions</a></Button>
      <Button asChild variant="outline"><a href={ebayUrl} target="_blank" rel="noreferrer">Open eBay event <ExternalLink className="size-4" /></a></Button>
    </div>} />
    <Card><CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b"><CardTitle>Imported orders</CardTitle><Badge variant="outline">{numberLabel(total)} orders</Badge></CardHeader><CardContent className="p-0">
      {orders.length ? <MobileTables><Table><TableHeader><TableRow><TableHead>DataPlus order</TableHead><TableHead>eBay order</TableHead><TableHead>Status</TableHead><TableHead>Created</TableHead></TableRow></TableHeader><TableBody>{orders.map(order => <TableRow key={order.id || order.marketplaceOrderId}><TableCell><a className="font-medium text-primary hover:underline" href={`/orders/${encodeURIComponent(String(order.id || order.orderNumber || ""))}`}>{order.orderNumber || order.id}</a></TableCell><TableCell className="font-mono text-xs">{order.marketplaceOrderId || "-"}</TableCell><TableCell className="capitalize">{String(order.status || "Imported").replace(/_/g, " ")}</TableCell><TableCell>{dateLabel(order.createdAt)}</TableCell></TableRow>)}</TableBody></Table></MobileTables>
        : <p className="px-5 py-8 text-center text-sm text-muted-foreground">No imported orders found.</p>}
      {total > orders.length && <p className="px-5 py-3 text-sm text-muted-foreground">Showing the newest {numberLabel(orders.length)} orders.</p>}
    </CardContent></Card>
  </div>
}

function SessionDetail({ session, loading, error, references, initialOrders, initialOrderTotal, onReload }: { session: LiveSession | null; loading: boolean; error: string; references: ReferenceData; initialOrders: StudioOrder[]; initialOrderTotal: number; onReload: (options?: { quiet?: boolean; summary?: boolean }) => Promise<void> }) {
  const isMobile = useIsMobile()
  const [working, setWorking] = useState("")
  const [confirmAction, setConfirmAction] = useState<"complete" | "cancel" | "">("")
  const [editOpen, setEditOpen] = useState(false)
  const [listingItem, setListingItem] = useState<LiveSessionItem | null>(null)
  const [mappingOpen, setMappingOpen] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [studioOpen, setStudioOpen] = useState(() => window.location.hash === "#tiktok-performance")
  const [studioLoading, setStudioLoading] = useState(false)
  const [studioError, setStudioError] = useState("")
  const [studio, setStudio] = useState<StudioData | null>(null)
  const [studioOrders, setStudioOrders] = useState<StudioOrder[]>(initialOrders)
  const [studioOrderTotal, setStudioOrderTotal] = useState(initialOrderTotal)
  const [studioFinalization, setStudioFinalization] = useState<StudioFinalization | null>(null)
  const [csvUploading, setCsvUploading] = useState(false)
  const [assignCsvRow, setAssignCsvRow] = useState<TikTokCsvRow | null>(null)
  const [assignSessionItemId, setAssignSessionItemId] = useState("")
  const [assignMappingMode, setAssignMappingMode] = useState("whole_item")
  const [assignComponentSku, setAssignComponentSku] = useState("")
  const [assignComponentTitle, setAssignComponentTitle] = useState("")
  const [removeItem, setRemoveItem] = useState<LiveSessionItem | null>(null)
  const [sourceOpen, setSourceOpen] = useState(false)
  const [sourceInput, setSourceInput] = useState("")
  const [sourcePreview, setSourcePreview] = useState<SourcePreview | null>(null)
  const [sourceError, setSourceError] = useState("")
  const [workspaceTab, setWorkspaceTab] = useState("orders")
  const [mobileProductLimit, setMobileProductLimit] = useState(8)
  const [orderSearchInput, setOrderSearchInput] = useState("")
  const [orderSearch, setOrderSearch] = useState("")
  const [orderStatusFilter, setOrderStatusFilter] = useState("all")
  const [orderReviewFilter, setOrderReviewFilter] = useState("all")
  const [orderPoFilter, setOrderPoFilter] = useState("all")
  const [ordersPage, setOrdersPage] = useState(1)
  const [ordersPageSize, setOrdersPageSize] = useState(isMobile ? 10 : 25)
  const [ordersPageCount, setOrdersPageCount] = useState(1)
  const [ordersFilteredTotal, setOrdersFilteredTotal] = useState(initialOrderTotal)
  const [orderFacets, setOrderFacets] = useState<StudioOrderFacets>({})
  const [ordersLoading, setOrdersLoading] = useState(false)
  const csvInputRef = useRef<HTMLInputElement>(null)
  const studioLoadedForRef = useRef("")
  const studioRequestInFlightRef = useRef(false)
  const ordersRequestRef = useRef(0)
  const studioSessionStatusRef = useRef(session?.status || "")
  const performanceLandingRef = useRef("")
  const [edit, setEdit] = useState<EditSession>({ title: "", channel: "unassigned", channelAccountId: "", tiktokCreatorId: "", scheduledStartAt: "", scheduledEndAt: "", scheduleTimeZone: browserTimeZone(), channelEventId: "", notes: "", items: [] })

  useEffect(() => {
    if (session) {
      studioSessionStatusRef.current = session.status || ""
      setEdit({ title: session.title || "", channel: session.channel || "unassigned", channelAccountId: session.channelAccountId || "", tiktokCreatorId: session.tiktokCreatorId || "", scheduledStartAt: localDateTimeValue(session.scheduledStartAt), scheduledEndAt: localDateTimeValue(session.scheduledEndAt), scheduleTimeZone: session.scheduleTimeZone || browserTimeZone(), channelEventId: session.channelEventId || "", notes: session.notes || "", items: editableSessionItems(session.items || []) })
      setSourceInput(session.sourcePurchaseOrderNumber || (session.sourceType === "purchase_order" ? session.sourceNumber || "" : ""))
    }
  }, [session])

  useEffect(() => {
    setStudioOrderTotal(initialOrderTotal)
  }, [initialOrderTotal])

  useEffect(() => {
    const requestedTab = new URLSearchParams(window.location.search).get("tab")
    setWorkspaceTab(requestedTab && ["orders", "inventory", "launch", "product-tray", "sources"].includes(requestedTab)
      ? requestedTab : session?.channel === "tiktok_live" && !session.channelEventId && ["draft", "ready", "review"].includes(session.status || "") ? "launch" : "orders")
    setMobileProductLimit(8)
    setOrderSearchInput("")
    setOrderSearch("")
    setOrderStatusFilter("all")
    setOrderReviewFilter("all")
    setOrderPoFilter("all")
    setOrdersPage(1)
  }, [session?.id])

  useEffect(() => {
    const timer = window.setTimeout(() => setOrderSearch(orderSearchInput.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [orderSearchInput])

  useEffect(() => {
    setOrdersPage(1)
  }, [orderPoFilter, orderReviewFilter, orderSearch, orderStatusFilter, ordersPageSize])

  useEffect(() => {
    if (!session?.id || !studio?.room || session.channel !== "tiktok_live" || window.location.hash !== "#tiktok-performance" || performanceLandingRef.current === session.id) return
    const timer = window.setTimeout(() => {
      performanceLandingRef.current = session.id
      document.getElementById("tiktok-performance")?.scrollIntoView({ block: "start" })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [session?.channel, session?.id, studio?.room?.liveId])

  const loadOrders = useCallback(async (quiet = false) => {
    if (!session?.id || session.channel !== "tiktok_live") return
    const requestId = ++ordersRequestRef.current
    if (!quiet) setOrdersLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(ordersPage),
        pageSize: String(ordersPageSize),
        search: orderSearch,
        orderStatus: orderStatusFilter,
        reviewStatus: orderReviewFilter,
        poSource: orderPoFilter,
      })
      const result = await api<{ orders?: StudioOrder[]; total?: number; unfilteredTotal?: number; page?: number; pageCount?: number; facets?: StudioOrderFacets }>(`/api/live-sessions/${encodeURIComponent(session.id)}/orders?${params.toString()}`)
      if (requestId !== ordersRequestRef.current) return
      setStudioOrders(result.orders || [])
      setStudioOrderTotal(Number(result.unfilteredTotal || 0))
      setOrdersFilteredTotal(Number(result.total || 0))
      setOrdersPageCount(Math.max(1, Number(result.pageCount || 1)))
      setOrderFacets(result.facets || {})
      if (Number(result.page || 1) !== ordersPage) setOrdersPage(Math.max(1, Number(result.page || 1)))
    } catch (ordersError) {
      if (requestId !== ordersRequestRef.current) return
      if (!quiet) toast.error(ordersError instanceof Error ? ordersError.message : "Session orders could not be loaded.")
    } finally {
      if (requestId === ordersRequestRef.current) setOrdersLoading(false)
    }
  }, [orderPoFilter, orderReviewFilter, orderSearch, orderStatusFilter, ordersPage, ordersPageSize, session?.channel, session?.id])

  useEffect(() => {
    void loadOrders()
  }, [loadOrders])

  useEffect(() => {
    if (!session?.id || session.sourceReconciliation?.status !== "reconciliation_queued") return
    let inFlight = false
    const refresh = async () => {
      if (inFlight || document.visibilityState !== "visible") return
      inFlight = true
      try { await onReload({ quiet: true, summary: true }) } finally { inFlight = false }
    }
    const timer = window.setInterval(() => void refresh(), 3_000)
    return () => window.clearInterval(timer)
  }, [onReload, session?.id, session?.sourceReconciliation?.status])

  const loadStudio = useCallback(async (refresh = false, quiet = false) => {
    if (!session?.id || session.channel !== "tiktok_live" || studioRequestInFlightRef.current) return
    studioRequestInFlightRef.current = true
    if (!quiet) setStudioLoading(true)
    try {
      const result = await api<{ studio?: StudioData; session?: LiveSession; orderFeed?: StudioOrder[]; orderFeedTotal?: number; finalization?: StudioFinalization | null }>(`/api/live-sessions/${encodeURIComponent(session.id)}/studio${refresh ? "?refresh=1" : ""}`)
      setStudio(result.studio || null)
      setStudioOrderTotal(Number(result.orderFeedTotal || 0))
      setStudioFinalization(result.finalization || null)
      setStudioError("")
      void loadOrders(true)
      if (result.session?.status && result.session.status !== studioSessionStatusRef.current) {
        studioSessionStatusRef.current = result.session.status
        await onReload()
      }
    } catch (studioRequestError) {
      const message = studioRequestError instanceof Error ? studioRequestError.message : "DataPlus Studio could not reach TikTok LIVE."
      setStudioError(message)
      if (!quiet) toast.error(message)
    } finally {
      studioRequestInFlightRef.current = false
      if (!quiet) setStudioLoading(false)
    }
  }, [loadOrders, onReload, session?.channel, session?.id])

  useEffect(() => {
    if (!session?.id || session.channel !== "tiktok_live" || studioLoadedForRef.current === session.id) return
    studioLoadedForRef.current = session.id
    void loadStudio(false, true)
  }, [loadStudio, session?.channel, session?.id])

  useEffect(() => {
    if (!studioOpen || !session?.id || session.channel !== "tiktok_live") return
    let stopped = false
    let refreshing = false
    const poll = async () => {
      if (stopped || refreshing || document.visibilityState !== "visible") return
      refreshing = true
      try { await loadStudio(false, true) } finally { refreshing = false }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 30_000)
    const visibility = () => { if (document.visibilityState === "visible") void poll() }
    document.addEventListener("visibilitychange", visibility)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", visibility)
    }
  }, [loadStudio, session?.channel, session?.id, studioOpen])

  const pollingLaunch = Boolean(session?.launch?.jobId) && ["queued", "publishing", "running", "starting"].includes(String(session?.launch?.status || session?.launch?.jobStatus || "").toLowerCase())
  useEffect(() => {
    if (!session?.id || !session.launch?.jobId || !pollingLaunch) return
    let refreshing = false
    const timer = window.setInterval(async () => {
      if (refreshing) return
      refreshing = true
      try {
        await api(`/api/live-sessions/${encodeURIComponent(session.id)}/launch/status`, { method: "POST", body: "{}" })
        await onReload()
      } catch {
        // The manual refresh control remains available if a transient poll fails.
      } finally { refreshing = false }
    }, 8000)
    return () => window.clearInterval(timer)
  }, [onReload, pollingLaunch, session?.id, session?.launch?.jobId])

  if (loading) return <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading live session...</div>
  if (!session || error) return <Alert variant="destructive"><AlertCircle className="size-4" /><AlertTitle>Live session not found</AlertTitle><AlertDescription>{error || "This session could not be loaded."}</AlertDescription></Alert>

  const runAction = async (action: "ready" | "start" | "reconcile" | "accept_available" | "complete" | "cancel") => {
    if (working) return
    setWorking(action)
    try {
      const result = await api<{ message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}/actions`, { method: "POST", body: JSON.stringify({ action }) })
      toast.success(result.message || "Live session updated.")
      await onReload()
      if (action === "reconcile") await loadOrders(true)
    } catch (actionError) { toast.error(actionError instanceof Error ? actionError.message : "Unable to update the live session.") }
    finally { setWorking(""); setConfirmAction("") }
  }

  const saveEdit = async () => {
    if (working) return
    setWorking("save")
    try {
      const result = await api<{ message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}`, { method: "PATCH", body: JSON.stringify({ ...edit, channelEventId: edit.channel === "ebay_live" ? ebayLiveEventId(edit.channelEventId) || edit.channelEventId : edit.channelEventId, channel: edit.channel === "unassigned" ? "" : edit.channel, scheduledStartAt: isoDateTimeValue(edit.scheduledStartAt), scheduledEndAt: isoDateTimeValue(edit.scheduledEndAt), items: edit.items.filter((item) => !item.locked && item.changed).map((item) => ({ id: item.id, launchTitle: item.launchTitle, launchImage: item.launchImage, remove: item.remove })) }) })
      toast.success(result.message || "Live session updated.")
      setEditOpen(false)
      await onReload()
    } catch (editError) { toast.error(editError instanceof Error ? editError.message : "Unable to update the live session.") }
    finally { setWorking("") }
  }

  const reviewSourcePurchaseOrder = async () => {
    const sourceId = sourceInput.trim()
    if (!sourceId || working) return
    setWorking("source-preview")
    setSourceError("")
    setSourcePreview(null)
    try {
      const result = await api<SourcePreview>(`/api/live-sessions/source-preview?sourceType=purchase_order&sourceId=${encodeURIComponent(sourceId)}`)
      setSourcePreview(result)
    } catch (previewError) {
      setSourceError(previewError instanceof Error ? previewError.message : "The purchase order could not be reviewed.")
    } finally { setWorking("") }
  }

  const relinkSourcePurchaseOrder = async () => {
    if (!session?.id || !sourcePreview?.source?.id || working) return
    const addingSource = session.sourceReconciliation?.mode === "live_event_source" || session.sourceReconciliation?.previousMode === "live_event_source"
    setWorking("source-relink")
    try {
      const result = await api<{ session?: LiveSession; orderFeedTotal?: number; reconciliationQueued?: boolean; message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}/source`, {
        method: "POST",
        body: JSON.stringify({ sourceId: sourcePreview.source.id, mode: addingSource ? "add" : "replace" }),
      })
      toast.success(result.message || "The live session inventory source was updated.")
      if (result.orderFeedTotal !== undefined) setStudioOrderTotal(Number(result.orderFeedTotal || 0))
      setSourceOpen(false)
      setSourcePreview(null)
      setWorking("")
      void Promise.allSettled([onReload({ quiet: true, summary: true }), loadOrders(true)])
    } catch (relinkError) {
      toast.error(relinkError instanceof Error ? relinkError.message : "The purchase order could not be linked to this session.", { duration: 12000 })
    } finally { setWorking("") }
  }

  const updateEditItem = (itemId: string, changes: Partial<EditSessionItem>) => {
    setEdit((current) => ({ ...current, items: current.items.map((item) => item.id === itemId ? { ...item, ...changes, changed: true } : item) }))
  }

  const uploadEditItemImage = (itemId: string, file?: File) => {
    if (!file) return
    if (!["image/png", "image/jpeg"].includes(file.type)) return toast.error("Choose a PNG or JPEG product photo.")
    if (file.size > 5 * 1024 * 1024) return toast.error("Product photos must be 5 MB or smaller.")
    const reader = new FileReader()
    reader.onload = () => updateEditItem(itemId, { launchImage: String(reader.result || "") })
    reader.onerror = () => toast.error("The product photo could not be read.")
    reader.readAsDataURL(file)
  }

  const reviewLaunch = async () => {
    if (working) return
    setWorking("launch-review")
    try {
      const result = await api<{ message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}/launch/readiness`, { method: "POST", body: "{}" })
      toast.success(result.message || "Channel readiness reviewed.")
      await onReload({ quiet: true })
    } catch (launchError) { toast.error(launchError instanceof Error ? launchError.message : "Unable to review channel readiness.") }
    finally { setWorking("") }
  }

  const saveListingItem = async (edits: { launchTitle: string; launchImage: string; salePrice: number; tiktokLaunchCategoryId?: string }) => {
    if (working || !listingItem?.id) return
    setWorking("listing-edit")
    const path = `/api/live-sessions/${encodeURIComponent(session.id)}`
    try {
      await api(path, { method: "PATCH", body: JSON.stringify({ items: [{ id: listingItem.id, ...edits }] }) })
      setListingItem(null)
      try {
        const result = await api<{ message?: string }>(`${path}/launch/readiness`, { method: "POST", body: "{}" })
        toast.success(result.message || "Listing saved and rechecked.")
      } catch {
        toast.warning("Listing saved. Run readiness again to check the changes.")
      }
      await onReload({ quiet: true })
    } catch (err) { toast.error(err instanceof Error ? err.message : "Could not save the listing.") }
    finally { setWorking("") }
  }

  const publishLaunch = async (itemIds: string[] = [], retryFailed = false) => {
    if (working) return
    if (retryFailed && session.channel === "tiktok_live") {
      setWorkspaceTab("launch")
      await reviewLaunch()
      return
    }
    setWorking(retryFailed ? "launch-retry" : "launch-publish")
    try {
      const result = await api<{ message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}/launch`, { method: "POST", body: JSON.stringify({ itemIds, retryFailed, confirmLiveAuction: session.channel === "tiktok_live" }) })
      toast.success(result.message || "Channel launch queued.")
      setPublishOpen(false)
      await onReload()
    } catch (launchError) { toast.error(launchError instanceof Error ? launchError.message : "Unable to publish session inventory.") }
    finally { setWorking("") }
  }

  const refreshLaunch = async () => {
    if (working) return
    setWorking("launch-refresh")
    try {
      const result = await api<{ message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}/launch/status`, { method: "POST", body: "{}" })
      toast.success(result.message || "Launch results refreshed.")
      await onReload()
    } catch (launchError) { toast.error(launchError instanceof Error ? launchError.message : "Unable to refresh launch results.") }
    finally { setWorking("") }
  }

  const downloadTikTokAuctionCsv = async () => {
    if (working) return
    setWorking("tiktok-auction-export")
    try {
      const result = await api<{ csv?: string; filename?: string; productCount?: number; skippedCount?: number; warning?: string; message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}/tiktok-auction/export`, { method: "POST", body: "{}" })
      saveCsvFile(result.csv || "", result.filename || `${session.sessionNumber || "live-session"}-tiktok-live-auctions.csv`)
      if (result.skippedCount) toast.warning(`${result.message || "TikTok LIVE auction file created"} ${result.warning || "Some products still need catalog data."}`, { duration: 12000 })
      else toast.success(result.message || `Exported ${numberLabel(result.productCount)} TikTok LIVE auction products.`)
    } catch (exportError) { toast.error(exportError instanceof Error ? exportError.message : "Unable to create the TikTok LIVE auction upload file.") }
    finally { setWorking("") }
  }

  const downloadAsSeenTemplate = async () => {
    if (working) return
    setWorking("as-seen-template")
    try {
      const result = await api<{ csv?: string; filename?: string; productCount?: number; message?: string }>("/api/live-sessions/templates/as-seen-on-screen/export", { method: "POST", body: "{}" })
      saveCsvFile(result.csv || "", result.filename || "TikTok_As_Seen_on_Screen_1_to_100_3lb_5x10x7in.csv")
      toast.success(result.message || `Downloaded ${numberLabel(result.productCount)} one-time listing slots.`)
    } catch (downloadError) {
      toast.error(downloadError instanceof Error ? downloadError.message : "Unable to download the As Seen on Screen template.")
    } finally { setWorking("") }
  }

  const syncTikTokLive = async () => {
    if (working) return
    setWorking("tiktok-live-sync")
    try {
      const result = await api<{ message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}/tiktok-live/sync`, { method: "POST", body: JSON.stringify({ creatorId: edit.tiktokCreatorId || session.tiktokCreatorId || "" }) })
      toast.success(result.message || "TikTok LIVE products synchronized.")
      await onReload()
    } catch (syncError) { toast.error(syncError instanceof Error ? syncError.message : "Unable to synchronize TikTok LIVE products.") }
    finally { setWorking("") }
  }

  const controlStudioProduct = async (action: "pin" | "unpin" | "top" | "remove", productId = "") => {
    if (!session?.id || !studio?.room?.liveId || !productId || working) return
    setWorking(`studio-${action}-${productId}`)
    try {
      const result = await api<{ message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}/studio/products`, {
        method: "POST",
        body: JSON.stringify({ action, productId, liveId: studio.room.liveId }),
      })
      toast.success(result.message || "TikTok LIVE product updated.")
      await loadStudio(true)
    } catch (controlError) { toast.error(controlError instanceof Error ? controlError.message : "Unable to update the TikTok LIVE product.") }
    finally { setWorking("") }
  }

  const finalizeStudio = async () => {
    if (!session?.id || working) return
    setWorking("studio-finalize")
    try {
      const result = await api<{ message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}/studio/finalize`, { method: "POST", body: "{}" })
      toast.success(result.message || "Final TikTok order sync queued.")
      await loadStudio(true)
    } catch (finalizeError) { toast.error(finalizeError instanceof Error ? finalizeError.message : "Unable to finalize this LIVE session.") }
    finally { setWorking("") }
  }

  const uploadTikTokCsv = async (file?: File) => {
    if (!file || !session?.id || csvUploading) return
    if (!file.name.toLowerCase().endsWith(".csv") && file.type !== "text/csv") return toast.error("Choose a CSV file exported for this TikTok LIVE session.")
    if (file.size > 5 * 1024 * 1024) return toast.error("Choose a CSV file no larger than 5 MB.")
    setCsvUploading(true)
    try {
      const result = await api<{ message?: string; reconciliation?: TikTokCsvReconciliation }>(`/api/live-sessions/${encodeURIComponent(session.id)}/tiktok-csv/reconcile`, {
        method: "POST",
        body: JSON.stringify({ filename: file.name, csv: await file.text() }),
      })
      const summary = result.reconciliation?.summary
      if (Number(summary?.ambiguousRows || 0) || Number(summary?.unmatchedRows || 0)) toast.warning(result.message || "The CSV was matched with some rows requiring review.", { duration: 12000 })
      else toast.success(result.message || "The TikTok CSV was matched to this session.")
      await onReload()
    } catch (uploadError) {
      toast.error(uploadError instanceof Error ? uploadError.message : "DataPlus could not match this TikTok CSV.")
    } finally {
      setCsvUploading(false)
      if (csvInputRef.current) csvInputRef.current.value = ""
    }
  }

  const openOneTimeAssignment = (row: TikTokCsvRow) => {
    setAssignCsvRow(row)
    setAssignSessionItemId("")
    setAssignMappingMode("whole_item")
    setAssignComponentSku("")
    setAssignComponentTitle("")
  }

  const assignOneTimeListing = async () => {
    if (!assignCsvRow?.rowNumber || !assignSessionItemId || working) return
    setWorking("one-time-listing")
    try {
      const result = await api<{ message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}/one-time-listings/assign`, {
        method: "POST",
        body: JSON.stringify({
          rowNumber: assignCsvRow.rowNumber,
          sessionItemId: assignSessionItemId,
          mappingMode: assignMappingMode,
          componentSku: assignMappingMode === "component_from_kit" ? assignComponentSku : "",
          componentTitle: assignMappingMode === "component_from_kit" ? assignComponentTitle : ""
        })
      })
      toast.success(result.message || "One-time listing mapped to session inventory.")
      setAssignCsvRow(null)
      await onReload()
    } catch (assignError) {
      toast.error(assignError instanceof Error ? assignError.message : "Unable to map this one-time listing.")
    } finally { setWorking("") }
  }

  const removeSessionItem = async () => {
    if (!session?.id || !removeItem?.id || working) return
    setWorking(`remove-${removeItem.id}`)
    try {
      const result = await api<{ message?: string }>(`/api/live-sessions/${encodeURIComponent(session.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ items: [{ id: removeItem.id, remove: true }] }),
      })
      toast.success(result.message || `${removeItem.sku || "Product"} was removed from the session and its unused inventory was released.`)
      setRemoveItem(null)
      await onReload()
      if (studio) await loadStudio(true, true)
    } catch (removeError) {
      toast.error(removeError instanceof Error ? removeError.message : "This product could not be removed from the session.")
    } finally { setWorking("") }
  }

  const items = session.items || []
  const active = !["completed", "canceled"].includes(String(session.status || ""))
  const accounts = (references.channelAccounts || []).filter((account) => account.channel === edit.channel)
  const tiktokCreators = references.tiktokCreators || []
  const scanUrl = auditScanUrl(session)
  const sourceLink = sourceHref(session)
  const launch = session.launch || {}
  const readyLaunchItems = items.filter((item) => item.launch?.status === "ready")
  const failedLaunchItems = items.filter((item) => item.launch?.status === "failed")
  const launchRunning = ["queued", "publishing", "running"].includes(String(launch.status || launch.jobStatus || ""))
  const canMarkReady = ["draft", "counting", "review"].includes(String(session.status || "").toLowerCase())
  const sessionLaunchBlockers = Array.isArray(launch.blockers) && launch.blockers.length
    ? launch.blockers
    : canMarkReady ? ["Mark the session ready before publishing."] : []
  const studioStatus = String(studio?.room?.status || "OFFLINE").toUpperCase()
  const studioLive = ["LIVE", "ONGOING", "STARTED"].includes(studioStatus)
  const studioTrayControlsReady = studio?.capabilities?.productTrayWrite === true
  const studioPerformance = new Map((studio?.productPerformance || []).map((product) => [String(product.productId || ""), product]))
  const csvReconciliation = session.tiktokCsvReconciliation
  const awaitingEventAllocation = session.sourceReconciliation?.mode === "live_event_source"
  const sourceReconciliationPending = session.sourceReconciliation?.status === "reconciliation_queued"
  const sourceReconciliationFailed = session.sourceReconciliation?.status === "reconciliation_failed"
  const completedEventAllocation = session.sourceReconciliation?.previousMode === "live_event_source" && session.sourceReconciliation?.mode === "post_event_orders"
  const canAddSourcePurchaseOrders = awaitingEventAllocation || completedEventAllocation
  const financials = session.sourceReconciliation?.financials
  const hasAttributedOrders = Number(session.sourceReconciliation?.orderCount || 0) > 0
    || Number(session.sourceReconciliation?.matchedUnits || 0) > 0
    || Number(financials?.soldUnits || 0) > 0
  const sourcePurchaseOrders = session.sourcePurchaseOrders?.length ? session.sourcePurchaseOrders : session.sourcePurchaseOrderId || session.sourcePurchaseOrderNumber ? [{ id: session.sourcePurchaseOrderId, number: session.sourcePurchaseOrderNumber, label: session.sourceLabel, href: sourceLink }] : []
  const linkedSourceKeys = new Set(sourcePurchaseOrders.flatMap((purchaseOrder) => [purchaseOrder.id, purchaseOrder.number].map((value) => String(value || "").toLowerCase()).filter(Boolean)))
  const visibleSessionItems = items.slice(0, isMobile ? mobileProductLimit : Math.max(25, mobileProductLimit))
  const tiktokRoomId = String(studio?.room?.liveId || session.tiktokStudio?.liveId || session.channelEventId || "").trim()
  const tiktokOverviewUrl = tiktokRoomId ? `https://shop.tiktok.com/workbench/live/overview?room_id=${encodeURIComponent(tiktokRoomId)}&region=US` : ""
  const studioMetric = (value: number | undefined, format: "number" | "money" = "number") => studio?.metrics ? format === "money" ? moneyLabel(Number(value || 0)) : numberLabel(value) : "—"
  const showEventFinancials = awaitingEventAllocation || completedEventAllocation
  const liveRevenue = financials?.revenueKnown
    ? Number(financials.revenue || 0)
    : typeof studio?.metrics?.gmv === "number" ? Number(studio.metrics.gmv) : null
  const liveRevenueKnown = liveRevenue !== null
  const financialAttributionPending = Boolean(financials?.attributionPending || (liveRevenueKnown && Number(liveRevenue) > 0 && !hasAttributedOrders))
  const financialsComplete = Boolean(financials?.complete && !financialAttributionPending)
  const csvSummary = csvReconciliation?.summary || {}
  const csvReviewRows = (csvReconciliation?.rows || []).filter((row) => row.status !== "matched").slice(0, 25)
  const csvMatchedItemIds = new Set((csvReconciliation?.rows || []).filter((row) => row.status === "matched" && row.sessionItemId).map((row) => String(row.sessionItemId)))
  const csvMissingItemIds = new Set((csvReconciliation?.missingSessionItems || []).map((item) => String(item.sessionItemId || "")).filter(Boolean))
  const studioProductsBySessionItem = new Map((studio?.products || []).filter((product) => product.sessionItemId).map((product) => [String(product.sessionItemId), product]))
  const trayStatusForItem = (item: LiveSessionItem) => {
    if (session.channel !== "tiktok_live") return { status: "not_applicable", label: "Not applicable", removable: false }
    const itemId = String(item.id || item.sourceLineId || item.productId || item.sku || "")
    const locked = launchItemLocked(item)
    if (studio?.capabilities?.productTrayRead === true) {
      if (studioProductsBySessionItem.has(itemId)) return { status: "listed", label: "In product tray", removable: false }
      const hasTikTokIdentity = Boolean(item.tiktokLiveSync?.productId || item.launch?.listingId || item.launch?.offerId)
      if (!hasTikTokIdentity) return { status: "unknown", label: "Could not verify", removable: false }
      return { status: "missing", label: "Not in product tray", removable: !locked }
    }
    if (csvReconciliation) {
      if (csvMatchedItemIds.has(itemId)) return { status: "csv_listed", label: "In uploaded CSV", removable: false }
      if (csvMissingItemIds.has(itemId)) return { status: "csv_missing", label: "Not in uploaded CSV", removable: !locked }
      return { status: "unknown", label: "CSV needs review", removable: false }
    }
    if (studio) return { status: "unavailable", label: "Tray access unavailable", removable: false }
    return { status: "unknown", label: "Tray not checked", removable: false }
  }
  return <div className="live-session-detail grid gap-3 md:gap-5">
    <PageHeader eyebrow="Live sessions" title={`${session.sessionNumber || "Session"} · ${session.title || "Live inventory"}`} description={`${session.channelLabel || "Channel not assigned"} · ${session.companyName || references.scope?.companyName || "Company"} · ${session.sourceLabel || "Live inventory"} · ${session.warehouseName || "Warehouse"}`} action={<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => window.location.assign("/live-sessions")}><ArrowLeft className="size-4" /> Sessions</Button>{scanUrl && <Button onClick={() => window.location.assign(scanUrl)}><ScanBarcode className="size-4" /> Scan items</Button>}<DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline"><MoreHorizontal className="size-4" /> Actions</Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onClick={() => setEditOpen(true)} disabled={!active}>Edit session</DropdownMenuItem>{canMarkReady && <DropdownMenuItem onClick={() => void runAction("ready")}><CheckCircle2 className="size-4" /> Mark ready</DropdownMenuItem>}{readyLaunchItems.length > 0 && <DropdownMenuItem disabled={Boolean(working) || launchRunning} onClick={() => setPublishOpen(true)}><Rocket className="size-4" /> {session.channel === "tiktok_live" ? `Submit auctions (${readyLaunchItems.length})` : `Publish ready products (${readyLaunchItems.length})`}</DropdownMenuItem>}{["draft", "ready"].includes(String(session.status)) && session.channel !== "tiktok_live" && <DropdownMenuItem onClick={() => void runAction("start")}><Play className="size-4" /> Start session</DropdownMenuItem>}{session.channel === "tiktok_live" && <><DropdownMenuItem onClick={() => setWorkspaceTab("product-tray")}><Boxes className="size-4" /> Product tray setup</DropdownMenuItem><DropdownMenuItem onClick={() => setStudioOpen(true)}><RadioTower className="size-4" /> Open DataPlus Studio</DropdownMenuItem></>}<DropdownMenuItem onClick={() => void runAction("reconcile")} disabled={!session.channel}><RefreshCw className="size-4" /> Reconcile sales</DropdownMenuItem>{Number(session.remainingUnits || 0) > 0 && <DropdownMenuItem onClick={() => window.location.assign(`/live-sessions?sourceType=previous_session&sourceId=${encodeURIComponent(session.id)}`)}><CopyPlus className="size-4" /> Session from remaining</DropdownMenuItem>}{active && <><DropdownMenuSeparator /><DropdownMenuItem onClick={() => setConfirmAction("complete")}><ClipboardCheck className="size-4" /> Complete and release</DropdownMenuItem><DropdownMenuItem className="text-destructive" onClick={() => setConfirmAction("cancel")}><XCircle className="size-4" /> Cancel and release</DropdownMenuItem></>}</DropdownMenuContent></DropdownMenu></div>} />
    {(working === "launch-publish" || working === "launch-retry" || launchRunning) && <Alert className="border-blue-500/40 bg-blue-500/5"><Loader2 className="size-4 animate-spin" /><AlertTitle>Preparing {session.channel === "tiktok_live" ? "TikTok" : "channel"} launch</AlertTitle><AlertDescription>{session.channel === "tiktok_live" ? "DataPlus is resolving the current category and warehouse, uploading the product photo, validating package measurements, and preparing the TikTok listing." : "DataPlus is validating the selected products and preparing the marketplace listing job."} You can remain on this page while progress updates automatically.</AlertDescription></Alert>}
    {session.channel === "tiktok_live" && !session.channelEventId && workspaceTab !== "launch" && active && !launchRunning && <Button size="sm" variant="outline" className="w-fit" onClick={() => setWorkspaceTab("launch")}><Rocket className="size-4" /> Open launch review</Button>}
    {awaitingEventAllocation && <Alert className="border-emerald-500/40 bg-emerald-500/5">{sourceReconciliationPending ? <Loader2 className="size-4 animate-spin" /> : <RadioTower className="size-4" />}<AlertTitle>{sourceReconciliationPending ? "PO linked; matching orders" : `${sourcePurchaseOrders.length} PO source${sourcePurchaseOrders.length === 1 ? "" : "s"} linked`}</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{sourceReconciliationPending ? "The PO relationship is saved. DataPlus is matching this room's imported orders in the background, so you can keep working while allocation finishes." : `As orders for room ${session.channelEventId || session.tiktokStudio?.liveId || "ID"} import, DataPlus immediately allocates matching received inventory from the linked POs in priority order using the confirmed DP Remote ID first, then UPC, MPN, and supplier SKU. The final sync catches late orders after TikTok ends.`}</span><Button size="sm" variant="outline" onClick={() => { setSourcePreview(null); setSourceError(""); setSourceInput(""); setSourceOpen(true) }}><PackagePlus className="size-4" /> Add another PO</Button></AlertDescription></Alert>}
    {sourceReconciliationFailed && <Alert variant="destructive"><AlertCircle className="size-4" /><AlertTitle>PO linked; order matching needs a retry</AlertTitle><AlertDescription>{session.sourceReconciliation?.reconciliationError || "The background order match did not finish."} The PO relationship is safe. Use Actions, Reconcile sales to retry the exact-room allocation.</AlertDescription></Alert>}
    {completedEventAllocation && (hasAttributedOrders ? <Alert className="border-blue-500/30 bg-blue-500/5"><CheckCircle2 className="size-4" /><AlertTitle>LIVE inventory reconciled</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{numberLabel(session.sourceReconciliation?.sourceAllocatedUnits)} sold unit(s) were allocated to this event; {numberLabel(session.sourceReconciliation?.sourceRemainingUnits)} received, unreserved unit(s) remain on {session.sourcePurchaseOrderNumber || "the source PO"}.{Number(session.sourceReconciliation?.exceptionUnits || 0) > 0 ? ` ${numberLabel(session.sourceReconciliation?.exceptionUnits)} unit(s) still need identifier review.` : ""}</span>{sourceLink && <Button size="sm" variant="outline" asChild><a href={sourceLink}>Open source PO</a></Button>}</AlertDescription></Alert> : <Alert className="border-amber-500/40 bg-amber-500/5"><AlertTriangle className="size-4" /><AlertTitle>Order attribution still pending</AlertTitle><AlertDescription>TikTok reported LIVE revenue, but no imported order carries this exact room ID yet. DataPlus left the linked PO inventory untouched; run TikTok LIVE/order sync again after attribution becomes available.</AlertDescription></Alert>)}
    {showEventFinancials && <Card><CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2 text-base"><DollarSign className="size-4" /> Session P&amp;L</CardTitle><CardDescription>{awaitingEventAllocation ? "Revenue and matched PO costs update as attributed orders import. The final sync catches late orders before the result is finalized." : `Revenue is retained from TikTok LIVE GMV or imported order lines. COGS uses the exact unit cost inherited from the linked purchase orders.`}</CardDescription></div><Badge variant={completedEventAllocation && financialsComplete ? "success" : "outline"}>{completedEventAllocation && financialsComplete ? "Finalized" : financialAttributionPending ? "Waiting on orders" : "Live estimate"}</Badge></div></CardHeader><CardContent className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-5"><MetricCard label="Revenue" value={liveRevenueKnown ? moneyLabel(liveRevenue) : "Pending"} icon={ShoppingBag} /><MetricCard label="Eligible PO pool cost" value={moneyLabel(Number(session.sourceReconciliation?.sourceAvailableCost || 0))} icon={Warehouse} /><MetricCard label="Actual COGS" value={financials && !financialAttributionPending ? moneyLabel(Number(financials.costOfGoods || 0)) : "Pending"} icon={Boxes} /><MetricCard label="Gross profit" value={financialsComplete ? moneyLabel(Number(financials?.grossProfit || 0)) : "Pending"} icon={DollarSign} /><MetricCard label="Gross margin" value={financialsComplete ? `${numberLabel(financials?.grossMarginPercent)}%` : "Pending"} icon={Percent} />{awaitingEventAllocation && <Alert className="sm:col-span-2 xl:col-span-5 border-blue-500/30 bg-blue-500/5"><History className="size-4" /><AlertTitle>Live allocation is active</AlertTitle><AlertDescription>The eligible pool cost is reference value, not session COGS. Actual COGS includes only sold units already matched to linked PO inventory and may increase as more orders import.</AlertDescription></Alert>}{financialAttributionPending && <Alert className="sm:col-span-2 xl:col-span-5 border-amber-500/40 bg-amber-500/5"><AlertTriangle className="size-4" /><AlertTitle>Cost and margin are waiting on order attribution</AlertTitle><AlertDescription>Revenue alone cannot determine which PO units were sold. COGS, gross profit, and margin remain pending until exact-room TikTok order lines import.</AlertDescription></Alert>}{Number(financials?.missingCostUnits || session.sourceReconciliation?.sourceMissingCostUnits || 0) > 0 && <Alert className="sm:col-span-2 xl:col-span-5 border-amber-500/40 bg-amber-500/5"><AlertTriangle className="size-4" /><AlertTitle>Cost review required</AlertTitle><AlertDescription>{financials?.missingCostUnits ? `${numberLabel(financials.missingCostUnits)} sold unit(s) do not have a confirmed PO cost, so gross profit and margin remain pending.` : `${numberLabel(session.sourceReconciliation?.sourceMissingCostUnits)} eligible PO unit(s) do not have a confirmed unit cost.`} A valid zero-cost free item is treated as confirmed cost, not missing data.</AlertDescription></Alert>}</CardContent></Card>}
    {Number(session.sourceReconciliation?.exceptionUnits || 0) > 0 && <Alert className="border-amber-500/40 bg-amber-500/5"><AlertTriangle className="size-4" /><AlertTitle>{numberLabel(session.sourceReconciliation?.exceptionUnits)} sold unit(s) need PO review</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>DataPlus left unmatched or ambiguous units unallocated. Filter the session orders to see each affected order and the specific reason.</span><Button size="sm" variant="outline" onClick={() => { setWorkspaceTab("orders"); setOrderReviewFilter("needs_review"); setOrdersPage(1); window.setTimeout(() => document.getElementById("session-orders")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50) }}>Review affected orders</Button></AlertDescription></Alert>}
    {Number(session.sourceReconciliation?.shortageUnits || 0) > 0 && <Alert className="border-amber-500/40 bg-amber-500/5"><AlertTriangle className="size-4" /><AlertTitle>{numberLabel(session.sourceReconciliation?.shortageUnits)} sold unit(s) exceed linked PO inventory</AlertTitle><AlertDescription>The same PO can supply multiple live sessions. DataPlus assigned each received physical unit only once and left the excess demand visible as Short. Add another PO or receive more inventory to cover it.</AlertDescription></Alert>}
    {Number(session.shortageUnits || 0) > 0 && Number(session.sourceReconciliation?.shortageUnits || 0) <= 0 && <Alert className="border-amber-500/40 bg-amber-500/5"><AlertTriangle className="size-4" /><AlertTitle>{numberLabel(session.shortageUnits)} shortage unit(s)</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>Every unreserved unit from the original source was used first. Replenish that source or continue with only the units DataPlus reserved.</span><span className="flex flex-wrap gap-2">{sourceLink && <Button size="sm" variant="outline" asChild><a href={sourceLink}>Open original source</a></Button>}<Button size="sm" variant="outline" disabled={Boolean(working)} onClick={() => void runAction("accept_available")}>Use reserved quantities</Button></span></AlertDescription></Alert>}
    {session.channel === "tiktok_live" ? <Card><CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2 text-base"><RadioTower className="size-4" /> TikTok LIVE performance</CardTitle><CardDescription>{tiktokRoomId ? `Room ${tiktokRoomId}. These figures come from the linked TikTok broadcast, not the purchase-order inventory pool.` : "Waiting for the linked TikTok room."}</CardDescription></div><div className="flex flex-wrap items-center gap-2"><Badge variant={studioLive ? "success" : "outline"}>{studio?.room ? studioLive ? "LIVE" : studioStatus.replaceAll("_", " ") : statusLabel(session.status)}</Badge>{tiktokOverviewUrl && <Button size="sm" variant="outline" asChild><a href={tiktokOverviewUrl} target="_blank" rel="noreferrer">Open TikTok overview<ExternalLink className="size-3.5" /></a></Button>}<Button size="icon" variant="ghost" title="Refresh TikTok performance" disabled={studioLoading} onClick={() => void loadStudio(true)}>{studioLoading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}</Button></div></div></CardHeader><CardContent className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-6"><MetricCard label="GMV" value={studioMetric(studio?.metrics?.gmv, "money")} icon={ShoppingBag} /><MetricCard label="Orders" value={studioMetric(studio?.metrics?.mainOrders ?? studio?.metrics?.skuOrders)} icon={ClipboardCheck} /><MetricCard label="Units sold" value={studioMetric(studio?.metrics?.itemsSold)} icon={Boxes} /><MetricCard label="Viewers" value={studioMetric(studio?.metrics?.viewers)} icon={RadioTower} /><MetricCard label="Views" value={studioMetric(studio?.metrics?.views)} icon={Play} /><MetricCard label="Product clicks" value={studioMetric(studio?.metrics?.productClicks)} icon={Search} /></CardContent></Card> : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6"><MetricCard label="Allocated to session" value={numberLabel(session.reservedUnits)} icon={Boxes} /><MetricCard label="Sold from session" value={numberLabel(session.soldUnits)} icon={ShoppingBag} /><MetricCard label="Shipped from session" value={numberLabel(session.shippedUnits)} icon={ScanBarcode} /><MetricCard label="Released" value={numberLabel(session.releasedUnits)} icon={Undo2} /><MetricCard label="Session remaining" value={numberLabel(session.remainingUnits)} icon={RadioTower} /><MetricCard label="Status" value={statusLabel(session.status)} icon={CheckCircle2} /></div>}
    {session.channel === "tiktok_live" && studioError && <Alert className="border-amber-500/40 bg-amber-500/5"><AlertTriangle className="size-4" /><AlertTitle>TikTok performance is temporarily unavailable</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{studioError}</span>{tiktokOverviewUrl && <Button size="sm" variant="outline" asChild><a href={tiktokOverviewUrl} target="_blank" rel="noreferrer">Open TikTok overview<ExternalLink className="size-3.5" /></a></Button>}</AlertDescription></Alert>}
    <Tabs value={workspaceTab} onValueChange={(value) => {
      setWorkspaceTab(value)
      const url = new URL(window.location.href)
      url.searchParams.set("tab", value)
      window.history.replaceState(window.history.state, "", url)
    }} className="min-w-0">
      <div className="sticky top-2 z-20 max-w-full overflow-x-auto rounded-lg border bg-background/95 p-1 shadow-sm backdrop-blur md:static">
        <TabsList className="flex h-auto min-w-max gap-1 bg-transparent p-0">
          <TabsTrigger value="orders" className="h-10 gap-2 px-3"><ShoppingBag className="size-4" /> Orders <span className="tabular-nums text-muted-foreground">{numberLabel(studioOrderTotal || studioOrders.length)}</span></TabsTrigger>
          <TabsTrigger value="inventory" className="h-10 gap-2 px-3"><Boxes className="size-4" /> Session inventory <span className="tabular-nums text-muted-foreground">{numberLabel(items.length)}</span></TabsTrigger>
          <TabsTrigger value="launch" className="h-10 gap-2 px-3"><Rocket className="size-4" /> Launch products</TabsTrigger>
          <TabsTrigger value="product-tray" className="h-10 gap-2 px-3"><Rocket className="size-4" /> Product tray status <span className="tabular-nums text-muted-foreground">{numberLabel(items.length)}</span></TabsTrigger>
          <TabsTrigger value="sources" className="h-10 gap-2 px-3"><Link2 className="size-4" /> Source POs <span className="tabular-nums text-muted-foreground">{numberLabel(sourcePurchaseOrders.length)}</span></TabsTrigger>
        </TabsList>
      </div>
      {workspaceTab === "product-tray" && <div className="mt-4 grid gap-4">
    {session.channel === "tiktok_live" && <Card>
      <CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2 text-base"><RadioTower className="size-4" /> TikTok LIVE preparation</CardTitle><CardDescription>Add approved LIVE auctions in TikTok Live Manager. Standard TikTok listings can still be synced here.</CardDescription></div>{session.tiktokLiveSync?.status && <Badge variant={session.tiktokLiveSync.status === "synced" ? "success" : "warning"}>{session.tiktokLiveSync.status === "synced" ? "Synced" : "Needs review"}</Badge>}</div></CardHeader>
      <CardContent className="grid gap-4 p-5 sm:grid-cols-[minmax(16rem,28rem)_auto] sm:items-end">
        <Field label="Official TikTok LIVE account"><Select value={edit.tiktokCreatorId || "unassigned"} onValueChange={(tiktokCreatorId) => setEdit((current) => ({ ...current, tiktokCreatorId: tiktokCreatorId === "unassigned" ? "" : tiktokCreatorId }))}><SelectTrigger><SelectValue placeholder="Choose the shop's LIVE account" /></SelectTrigger><SelectContent><SelectItem value="unassigned">Choose official LIVE account</SelectItem>{tiktokCreators.map((creator) => <SelectItem key={creator.id} value={creator.id}>{creator.username ? `@${creator.username}` : creator.label || creator.id}</SelectItem>)}</SelectContent></Select></Field>
        <Button className="sm:justify-self-start" disabled={Boolean(working) || !(edit.tiktokCreatorId || session.tiktokCreatorId) || !items.some((item) => item.launch?.listingId && item.launch.listingType !== "live_auction")} onClick={() => void syncTikTokLive()}>{working === "tiktok-live-sync" ? <Loader2 className="size-4 animate-spin" /> : <RadioTower className="size-4" />} Sync products to TikTok LIVE</Button>
        {!tiktokCreators.length && <Alert className="sm:col-span-2"><AlertTriangle className="size-4" /><AlertTitle>Authorize the official LIVE account for automation</AlertTitle><AlertDescription>Your seller connection, products, orders, inventory, and session tracking still work without this optional authorization. Open Channels, TikTok Shop, Connection only when DataPlus should control the LIVE product list.</AlertDescription></Alert>}
        {session.tiktokLiveSync?.syncedAt && <p className="text-xs text-muted-foreground sm:col-span-2">{numberLabel(session.tiktokLiveSync.syncedCount)} of {numberLabel(session.tiktokLiveSync.requestedCount)} verified for {session.tiktokLiveSync.creatorName || "the official LIVE account"} on {dateLabel(session.tiktokLiveSync.syncedAt)}.{session.tiktokLiveSync.warning ? ` ${session.tiktokLiveSync.warning}` : ""}</p>}
      </CardContent>
    </Card>}
    {session.channel === "tiktok_live" && <Card>
      <CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2 text-base"><FileUp className="size-4" /> TikTok CSV reconciliation</CardTitle><CardDescription>Upload the product file used for this LIVE. DataPlus matches product ID first, seller SKU second, and exact product title third without changing inventory or sales.</CardDescription></div><div className="flex flex-wrap gap-2"><input ref={csvInputRef} className="sr-only" type="file" accept=".csv,text/csv" onChange={(event) => void uploadTikTokCsv(event.target.files?.[0])} /><Button size="sm" variant="outline" disabled={csvUploading} onClick={() => csvInputRef.current?.click()}>{csvUploading ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />} Upload CSV</Button></div></div></CardHeader>
      <CardContent className="grid gap-4 p-5">
        {csvReconciliation ? <>
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{csvReconciliation.filename || "TikTok LIVE products.csv"}</p><p className="text-xs text-muted-foreground">Matched {dateLabel(csvReconciliation.importedAt)} by {csvReconciliation.importedBy || "DataPlus user"}</p></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><MetricCard label="CSV rows" value={numberLabel(csvSummary.csvRows)} icon={FileUp} /><MetricCard label="Matched" value={numberLabel(csvSummary.matchedRows)} icon={CheckCircle2} /><MetricCard label="Ambiguous" value={numberLabel(csvSummary.ambiguousRows)} icon={AlertTriangle} /><MetricCard label="Unmatched" value={numberLabel(csvSummary.unmatchedRows)} icon={AlertCircle} /><MetricCard label="Session items missing" value={numberLabel(csvSummary.sessionItemsMissingFromCsv)} icon={Search} /></div>
          {(csvReviewRows.length > 0 || (csvReconciliation.missingSessionItems || []).length > 0) && <div className="grid gap-3 rounded-md border p-4"><div><h3 className="text-sm font-semibold">Rows requiring review</h3><p className="text-xs text-muted-foreground">Generic one-time titles are never assigned automatically. Map each slot to the physical session SKU it represents.</p></div>{csvReviewRows.map((row) => <div key={`${row.rowNumber}-${row.productId}-${row.sellerSku}`} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm"><div className="min-w-0"><p className="font-medium">{row.productName || row.sellerSku || row.productId || `CSV row ${row.rowNumber}`}</p><p className="font-mono text-xs text-muted-foreground">Row {row.rowNumber}{row.sellerSku ? ` · ${row.sellerSku}` : ""}{row.productId ? ` · ${row.productId}` : ""}</p></div><div className="flex items-center gap-2"><Badge variant={row.status === "ambiguous" ? "warning" : "destructive"}>{row.status === "ambiguous" ? "Ambiguous" : "No session match"}</Badge><Button size="sm" variant="outline" onClick={() => openOneTimeAssignment(row)}><Link2 className="size-3.5" /> Map inventory</Button></div></div>)}{(csvReconciliation.missingSessionItems || []).slice(0, 25).map((item) => <div key={String(item.sessionItemId || item.sku)} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm"><div className="min-w-0"><p className="font-medium">{item.title || item.sku || "Session product"}</p><p className="font-mono text-xs text-muted-foreground">{item.sku || item.sessionItemId}</p></div><Badge variant="outline">Missing from CSV</Badge></div>)}</div>}
          {Number(csvSummary.truncatedRows || 0) > 0 && <p className="text-xs text-muted-foreground">{numberLabel(csvSummary.truncatedRows)} additional CSV rows were summarized but not retained in the page detail.</p>}
        </> : <div className="rounded-md border border-dashed px-5 py-8 text-center"><FileUp className="mx-auto size-7 text-muted-foreground" /><p className="mt-3 font-medium">No TikTok product CSV has been matched yet</p><p className="mt-1 text-sm text-muted-foreground">Use this for a file another operator uploaded directly to TikTok.</p></div>}
      </CardContent>
    </Card>}
    {session.channel === "tiktok_live" && <Card id="tiktok-performance" className="scroll-mt-4">
      <CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2 text-base"><RadioTower className="size-4" /> DataPlus Studio controls</CardTitle><CardDescription>Review product-level analytics and control the product tray for the exact TikTok room linked to this session.</CardDescription></div><div className="flex flex-wrap items-center gap-2">{studio && <Badge variant={studioLive ? "success" : "outline"}>{studioLive ? "LIVE" : studioStatus.replaceAll("_", " ")}</Badge>}<Button size="sm" variant={studioOpen ? "outline" : "default"} disabled={studioLoading} onClick={() => { const next = !studioOpen; setStudioOpen(next); if (next && !studio) void loadStudio() }}>{studioLoading ? <Loader2 className="size-4 animate-spin" /> : <RadioTower className="size-4" />}{studioOpen ? "Hide controls" : "Open controls"}</Button></div></div></CardHeader>
      {studioOpen && <CardContent className="grid gap-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{studio?.creator?.username ? `@${studio.creator.username}` : session.tiktokCreatorName || "Official LIVE account"}</Badge>{studio?.room?.liveId && <Badge variant="outline">Room {studio.room.liveId}</Badge>}{studio?.room?.title && <span className="text-sm font-medium">{studio.room.title}</span>}</div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={studioLoading} onClick={() => void loadStudio(true)}>{studioLoading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Refresh now</Button><Button size="sm" variant="outline" asChild><a href={`/api/live-sessions/${encodeURIComponent(session.id)}/studio/products.csv`}><Download className="size-3.5" /> Download loaded products</a></Button><Button size="sm" variant="outline" asChild><a href={`/api/live-sessions/${encodeURIComponent(session.id)}/studio/report.csv`}><Download className="size-3.5" /> Report</a></Button>{studio?.openUrl && <Button size="sm" variant="outline" asChild><a href={studio.openUrl} target="_blank" rel="noreferrer">Open on TikTok<ExternalLink className="size-3.5" /></a></Button>}</div></div>
        {studioError && <Alert variant="destructive"><AlertCircle className="size-4" /><AlertTitle>Studio connection needs attention</AlertTitle><AlertDescription>{studioError}</AlertDescription></Alert>}
        {studioFinalization?.status === "syncing_orders" && <Alert className="border-blue-500/30 bg-blue-500/5"><RefreshCw className="size-4 animate-spin" /><AlertTitle>Final order reconciliation in progress</AlertTitle><AlertDescription>DataPlus is allowing late TikTok orders to import before unused inventory is released.{studioFinalization.finalizeAfter ? ` Final check after ${dateLabel(studioFinalization.finalizeAfter)}.` : ""}{studioFinalization.error ? ` ${studioFinalization.error}` : ""}</AlertDescription></Alert>}
        {studio?.room && !studio.tracked && <Alert><History className="size-4" /><AlertTitle>Historical TikTok room, not linked</AlertTitle><AlertDescription>This is the latest finished broadcast returned by TikTok. DataPlus will not attach its orders, close this session, or release inventory. Start a new broadcast to begin tracking this session.</AlertDescription></Alert>}
        {!studioLoading && !studioError && !studio?.room && <Alert><RadioTower className="size-4" /><AlertTitle>No LIVE room detected yet</AlertTitle><AlertDescription>Start the broadcast with this official account in TikTok. This panel checks every 30 seconds only while it is open and this browser tab is visible.</AlertDescription></Alert>}
        {studio?.room && <>
          <div className="grid gap-3 sm:grid-cols-3">
            <MetricCard label="Likes" value={numberLabel(studio.metrics?.likes)} icon={CheckCircle2} />
            <MetricCard label="Comments" value={numberLabel(studio.metrics?.comments)} icon={AlertCircle} />
            <MetricCard label="Shares" value={numberLabel(studio.metrics?.shares)} icon={CopyPlus} />
          </div>
          {(studio.warnings || []).length > 0 && <Alert className="border-amber-500/40 bg-amber-500/5"><AlertTriangle className="size-4" /><AlertTitle>{studio.capabilities?.state === "app_permission_required" ? "TikTok LIVE product controls need app approval" : "Some TikTok data is unavailable"}</AlertTitle><AlertDescription>{studio.warnings?.join(" ")}</AlertDescription></Alert>}
          <section className="grid gap-3"><div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-sm font-semibold">LIVE product tray</h3><p className="text-xs text-muted-foreground">Pin the active product or move a product to the top of the host's tray.</p></div><span className="text-xs text-muted-foreground">{studio.fetchedAt ? `Checked ${dateLabel(studio.fetchedAt)}${studio.cached ? " · cached" : ""}` : ""}</span></div>
            {(studio.products || []).length > 0 ? <MobileTables><Table><TableHeader><TableRow><TableHead>Product</TableHead><TableHead>DataPlus match</TableHead><TableHead>Status</TableHead><TableHead className="text-right">GMV</TableHead><TableHead className="text-right">Orders</TableHead><TableHead className="text-right">Units</TableHead><TableHead className="text-right">Clicks</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>{(studio.products || []).map((product) => { const performance = studioPerformance.get(String(product.productId || "")); return <TableRow key={String(product.productId)}><TableCell><div className="flex min-w-56 items-center gap-3">{product.image ? <img src={product.image} alt="" className="size-10 rounded border object-contain" /> : <span className="grid size-10 place-items-center rounded border bg-muted"><Boxes className="size-4 text-muted-foreground" /></span>}<div className="min-w-0"><p className="max-w-72 truncate font-medium">{product.title || performance?.name || `TikTok product ${product.productId}`}</p><p className="font-mono text-xs text-muted-foreground">{product.productId}</p></div></div></TableCell><TableCell><div className="grid gap-1"><Badge variant={product.matchStatus === "matched" ? "success" : "warning"}>{product.matchStatus === "matched" ? "Session matched" : "SKU needs review"}</Badge><p className="font-mono text-xs">{product.sku || "No DataPlus SKU"}</p>{product.merchantSku && product.merchantSku !== product.sku && <p className="font-mono text-[11px] text-muted-foreground">Merchant {product.merchantSku}</p>}</div></TableCell><TableCell><Badge variant={product.pinned ? "success" : "outline"}>{product.pinned ? "Pinned" : product.status || "In tray"}</Badge></TableCell><TableCell className="text-right">{moneyLabel(Number(performance?.gmv || 0))}</TableCell><TableCell className="text-right">{numberLabel(performance?.mainOrders || performance?.skuOrders)}</TableCell><TableCell className="text-right">{numberLabel(performance?.itemsSold)}</TableCell><TableCell className="text-right">{numberLabel(performance?.productClicks)}</TableCell><TableCell><div className="flex justify-end gap-1">{product.detailUrl && <Button size="icon" variant="ghost" asChild title="Open TikTok product"><a href={product.detailUrl} target="_blank" rel="noreferrer"><ExternalLink className="size-4" /></a></Button>}<Button size="sm" variant="outline" disabled={Boolean(working) || !studioLive || !studioTrayControlsReady} onClick={() => void controlStudioProduct(product.pinned ? "unpin" : "pin", String(product.productId || ""))}>{product.pinned ? "Unpin" : "Pin"}</Button><Button size="sm" variant="ghost" disabled={Boolean(working) || !studioLive || !studioTrayControlsReady} onClick={() => void controlStudioProduct("top", String(product.productId || ""))}>Move to top</Button><Button size="icon" variant="ghost" title={studioTrayControlsReady ? "Remove from LIVE tray" : "TikTok app approval is required for LIVE product controls"} disabled={Boolean(working) || !studioLive || !studioTrayControlsReady} onClick={() => void controlStudioProduct("remove", String(product.productId || ""))}><Trash2 className="size-4" /></Button></div></TableCell></TableRow> })}</TableBody></Table></MobileTables> : <div className="rounded-md border px-4 py-8 text-center text-sm text-muted-foreground">{studio.capabilities?.state === "app_permission_required" ? "TikTok has not granted DataPlus access to read this LIVE product tray. LIVE room and analytics tracking remain available." : "TikTok has not returned products for this LIVE room yet."}</div>}
          </section>
        </>}
        <p className="text-xs text-muted-foreground">Studio polling stops when this panel closes, this tab is hidden, or you leave the page. Normal live-session pages and background workers do not poll TikTok.</p>
      </CardContent>}
    </Card>}
      </div>}
      <TabsContent value="orders" className="mt-4 grid gap-4">
    {session.channel === "tiktok_live" && <Card id="session-orders" className="scroll-mt-4">
      <CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2 text-base"><ShoppingBag className="size-4" /> Session orders</CardTitle><CardDescription>Orders attributed to TikTok room {tiktokRoomId || "pending"}. PO allocation is shown per SKU with an explicit review reason when DataPlus cannot safely assign inventory.</CardDescription></div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={Boolean(working) || ordersLoading} onClick={() => void runAction("reconcile")}>{working === "reconcile" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Reconcile orders</Button>{studio?.tracked && !studioLive && !["completed", "canceled"].includes(String(session.status || "")) && <Button size="sm" variant="outline" disabled={Boolean(working)} onClick={() => void finalizeStudio()}>{working === "studio-finalize" ? <Loader2 className="size-4 animate-spin" /> : <ClipboardCheck className="size-4" />} Final sync and close</Button>}</div></div></CardHeader>
      <CardContent className="grid gap-3 border-b p-4 lg:grid-cols-[minmax(16rem,1fr)_repeat(3,minmax(10rem,auto))_auto]">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={orderSearchInput} onChange={(event) => setOrderSearchInput(event.target.value)} className="pl-9" placeholder="Search order, SKU, UPC, MPN, or PO" aria-label="Search session orders" /></div>
        <Select value={orderStatusFilter} onValueChange={setOrderStatusFilter}><SelectTrigger aria-label="Order status"><SelectValue placeholder="All order statuses" /></SelectTrigger><SelectContent><SelectItem value="all">All order statuses</SelectItem>{(orderFacets.statuses || []).map((status) => <SelectItem key={status} value={status}>{status.replace(/_/g, " ")}</SelectItem>)}</SelectContent></Select>
        <Select value={orderReviewFilter} onValueChange={setOrderReviewFilter}><SelectTrigger aria-label="Allocation review"><SelectValue placeholder="All allocation statuses" /></SelectTrigger><SelectContent><SelectItem value="all">All allocation statuses</SelectItem><SelectItem value="needs_review">Needs review</SelectItem><SelectItem value="allocated">Allocated</SelectItem><SelectItem value="canceled">Canceled</SelectItem></SelectContent></Select>
        <Select value={orderPoFilter} onValueChange={setOrderPoFilter}><SelectTrigger aria-label="PO source"><SelectValue placeholder="All PO sources" /></SelectTrigger><SelectContent><SelectItem value="all">All PO sources</SelectItem><SelectItem value="none">No PO source</SelectItem>{(orderFacets.poSources || []).map((po) => <SelectItem key={po} value={po.toLowerCase()}>{po}</SelectItem>)}</SelectContent></Select>
        <Button variant="ghost" disabled={!orderSearchInput && orderStatusFilter === "all" && orderReviewFilter === "all" && orderPoFilter === "all"} onClick={() => { setOrderSearchInput(""); setOrderSearch(""); setOrderStatusFilter("all"); setOrderReviewFilter("all"); setOrderPoFilter("all") }}>Clear</Button>
      </CardContent>
      <CardContent className="p-0">{ordersLoading && !studioOrders.length ? <div className="flex min-h-36 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading session orders...</div> : studioOrders.length ? <MobileTables><Table><TableHeader><TableRow><TableHead>DataPlus</TableHead><TableHead>TikTok order</TableHead><TableHead>Order status</TableHead><TableHead>Resolved items</TableHead><TableHead>PO source</TableHead><TableHead>Allocation status</TableHead><TableHead>Created</TableHead></TableRow></TableHeader><TableBody>{studioOrders.map((order) => <TableRow key={String(order.id || order.marketplaceOrderId)} className={order.reviewStatus === "needs_review" ? "bg-amber-500/5" : ""}><TableCell><a className="font-medium text-primary hover:underline" href={`/orders/${encodeURIComponent(String(order.id || order.orderNumber || ""))}`}>{order.orderNumber || order.id}</a></TableCell><TableCell className="font-mono text-xs">{order.marketplaceOrderId || "-"}</TableCell><TableCell><Badge variant="outline" className="capitalize">{String(order.status || "Imported").replace(/_/g, " ")}</Badge></TableCell><TableCell><div className="grid min-w-72 gap-2">{(order.items || []).map((item, index) => { const catalogSku = item.catalogSku || item.sku || ""; const importedSku = item.importedSku || item.sku || ""; return <div key={`${catalogSku}-${index}`} className="grid gap-0.5"><div className="flex flex-wrap items-center gap-2"><a className="font-mono text-xs font-medium text-primary hover:underline" href={`/products/${encodeURIComponent(catalogSku)}`}>{catalogSku || item.title || "Item"}</a><span className="text-xs">x{numberLabel(item.quantity)}</span>{item.matchMode && <Badge variant={item.matchMode === "upc" ? "success" : "outline"}>{item.matchMode === "manufacturer-part-number" ? "MPN match" : item.matchMode === "supplier-sku" ? "Supplier SKU match" : item.matchMode.replace(/-/g, " ")}</Badge>}</div>{importedSku && importedSku !== catalogSku && <p className="font-mono text-[11px] text-muted-foreground">Imported {importedSku}</p>}<p className="text-[11px] text-muted-foreground">UPC {item.upc || "-"} · MPN {item.manufacturerSku || "-"}</p></div> })}</div></TableCell><TableCell><div className="grid min-w-48 gap-2">{(order.items || []).map((item, index) => <div key={`${item.sourcePurchaseOrderNumber || "none"}-${item.sourceSku || item.catalogSku}-${index}`} className="grid gap-0.5"><p className="text-xs font-medium">{item.sourcePurchaseOrderNumber || "No PO source"}</p><p className="font-mono text-[11px] text-muted-foreground">{item.sourceSku || item.catalogSku || item.sku || "Unresolved SKU"} · {numberLabel(item.allocatedQty)} of {numberLabel(item.quantity)} allocated</p></div>)}</div></TableCell><TableCell><div className="grid min-w-52 gap-1">{order.reviewStatus === "needs_review" ? <Badge variant="warning" className="w-fit">Needs review</Badge> : order.reviewStatus === "canceled" ? <Badge variant="outline" className="w-fit">Canceled</Badge> : <Badge variant="success" className="w-fit">Allocated</Badge>}<p className="text-xs text-muted-foreground">{order.reviewReason || (order.reviewStatus === "canceled" ? "Canceled orders do not consume PO inventory." : "All units are assigned to linked PO inventory.")}</p></div></TableCell><TableCell>{dateLabel(order.createdAt)}</TableCell></TableRow>)}</TableBody></Table></MobileTables> : <div className="flex min-h-36 flex-col items-center justify-center gap-2 px-5 py-8 text-center"><ShoppingBag className="size-7 text-muted-foreground" /><p className="font-medium">{studioOrderTotal ? "No orders match these filters" : "No imported orders are attributed to this session yet"}</p><p className="text-sm text-muted-foreground">{studioOrderTotal ? "Clear or change the filters to review other session orders." : "New TikTok LIVE orders are linked automatically by room ID during order, webhook, and LIVE synchronization."}</p></div>}</CardContent>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t p-4 text-sm"><p className="text-muted-foreground">{ordersFilteredTotal ? `Showing ${(ordersPage - 1) * ordersPageSize + 1}-${Math.min(ordersPage * ordersPageSize, ordersFilteredTotal)} of ${ordersFilteredTotal}` : "0 orders"}{ordersFilteredTotal !== studioOrderTotal ? ` · ${studioOrderTotal} total in session` : ""}</p><div className="flex flex-wrap items-center gap-2"><Select value={String(ordersPageSize)} onValueChange={(value) => setOrdersPageSize(Number(value))}><SelectTrigger className="w-[7.5rem]" aria-label="Orders per page"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="10">10 per page</SelectItem><SelectItem value="25">25 per page</SelectItem><SelectItem value="50">50 per page</SelectItem><SelectItem value="100">100 per page</SelectItem></SelectContent></Select><span className="min-w-24 text-center text-muted-foreground">Page {ordersPage} of {ordersPageCount}</span><Button size="icon" variant="outline" title="Previous page" disabled={ordersPage <= 1 || ordersLoading} onClick={() => setOrdersPage((page) => Math.max(1, page - 1))}><ChevronLeft className="size-4" /></Button><Button size="icon" variant="outline" title="Next page" disabled={ordersPage >= ordersPageCount || ordersLoading} onClick={() => setOrdersPage((page) => Math.min(ordersPageCount, page + 1))}><ChevronRight className="size-4" /></Button></div></CardContent>
    </Card>}
      </TabsContent>
      <TabsContent value="product-tray" className="mt-4 grid gap-4">
    {session.channel === "tiktok_live" && <Card>
      <CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="text-base">Product tray status</CardTitle><CardDescription>Compare session products with TikTok's current LIVE tray or the uploaded CSV. Tray status is reference only: any unused product can be removed from DataPlus even when TikTok tray access is unavailable.</CardDescription></div><Button size="sm" variant="outline" disabled={studioLoading} onClick={() => void loadStudio(true)}>{studioLoading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Refresh tray</Button></div></CardHeader>
      <CardContent className="p-0"><MobileTables><Table><TableHeader><TableRow><TableHead>Session product</TableHead><TableHead>TikTok product ID</TableHead><TableHead>Tray status</TableHead><TableHead className="text-right">Action</TableHead></TableRow></TableHeader><TableBody>{visibleSessionItems.map((item, index) => { const tray = trayStatusForItem(item); const missing = ["missing", "csv_missing"].includes(tray.status); const listed = ["listed", "csv_listed"].includes(tray.status); const locked = launchItemLocked(item); const canRemove = active && !locked; return <TableRow key={String(item.id || `${item.sku}-${index}`)} className={missing ? "bg-amber-500/5" : ""}><TableCell><ItemIdentity item={item} /></TableCell><TableCell className="font-mono text-xs">{item.tiktokLiveSync?.productId || item.launch?.listingId || item.launch?.offerId || "Not mapped"}</TableCell><TableCell><div className="grid gap-1"><Badge variant={listed ? "success" : missing ? "warning" : "outline"}>{tray.label}</Badge>{locked && <p className="text-xs text-muted-foreground">Protected by launch, sale, or shipment evidence</p>}</div></TableCell><TableCell><div className="flex justify-end">{canRemove ? <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={Boolean(working)} title="Remove product from DataPlus session" onClick={() => setRemoveItem(item)}><Trash2 className="size-4" /> Remove</Button> : <span className="text-xs text-muted-foreground">{active ? "Protected" : "Session closed"}</span>}</div></TableCell></TableRow> })}</TableBody></Table></MobileTables></CardContent>
    </Card>}
    {visibleSessionItems.length < items.length && <Button variant="outline" className="w-full" onClick={() => setMobileProductLimit((current) => Math.min(Math.max(current, isMobile ? 0 : 25) + (isMobile ? 8 : 25), items.length))}>Show {Math.min(isMobile ? 8 : 25, items.length - visibleSessionItems.length)} more products <ChevronDown className="size-4" /></Button>}
      </TabsContent>
      <TabsContent value="launch" className="mt-4 grid min-w-0 gap-4">
        {session.channel === "tiktok_live" && <Card className="order-last">
          <CardHeader className="border-b"><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="text-base">Product readiness</CardTitle><Button size="sm" variant="outline" disabled={!session.channelAccountId || Boolean(working)} onClick={() => setMappingOpen(true)}>Category coverage</Button></div></CardHeader>
          <CardContent className="divide-y p-0">
            {[...items].sort((a, b) => Number(!["blocked", "failed"].includes(a.launch?.status || "")) - Number(!["blocked", "failed"].includes(b.launch?.status || ""))).slice(0, Math.max(25, mobileProductLimit)).map((item, index) => {
              const status = item.launch?.status || "not_reviewed"
              const blockers = itemActionBlockers(item)
              const waitingOnSession = status === "blocked" && blockers.length === 0 && Boolean(item.launch?.sessionBlockers?.length)
              return <div key={item.id || index} className="grid min-w-0 gap-2 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-start">
                <div className="min-w-0"><ItemIdentity item={item} /><p className="mt-1 text-xs text-muted-foreground">{numberLabel(item.remainingQty)} allocated · {item.salePrice === undefined ? "No starting bid" : `${moneyLabel(item.salePrice)} starting bid`}</p></div>
                <div className="grid min-w-0 justify-items-start gap-1 text-xs">
                  <Badge variant="outline" className={launchClass(waitingOnSession ? "ready" : status)}>{waitingOnSession ? "Product ready" : launchLabel(status)}</Badge>
                  {!!blockers.length && <ul className="list-disc space-y-1 break-words pl-4 text-amber-700 dark:text-amber-300">{blockers.map(reason => <li key={reason}>{reason}</li>)}</ul>}
                  {item.launch?.error && <p className="break-all text-destructive">{item.launch.error}</p>}
                  <p className="break-words text-muted-foreground">{item.launch?.categoryName || (item.launch?.reviewedAt ? "Category not verified" : "")}</p>
                  {item.launch?.imageSource && <p className="text-muted-foreground">{item.launch.imageSource}</p>}
                </div>
                {active && item.id && !launchItemLocked(item) && <Button size="sm" variant="outline" className="w-fit" disabled={Boolean(working)} onClick={() => setListingItem(item)}><Pencil className="size-4" /> Edit listing</Button>}
              </div>
            })}
            {!items.length && <p className="p-4 text-sm text-muted-foreground">No products allocated to this session.</p>}
            {items.length > Math.max(25, mobileProductLimit) && <Button variant="ghost" className="w-full" onClick={() => setMobileProductLimit(current => Math.max(25, current) + 25)}>Show more products <ChevronDown className="size-4" /></Button>}
          </CardContent>
        </Card>}
      <Card><CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2 text-base"><Rocket className="size-4" /> Channel launch</CardTitle><CardDescription>{session.channel === "tiktok_live" ? "TikTok LIVE auctions use starting bids and the remaining reserved inventory." : "eBay Live merchant SKUs use MPN-LV-MM-DD-YY when an MPN exists, otherwise DataPlus SKU-LV-MM-DD-YY. Published quantity is limited to remaining reserved inventory for this session."}</CardDescription></div><div className="flex flex-wrap gap-2">{canMarkReady && <Button size="sm" disabled={Boolean(working)} onClick={() => void runAction("ready")}>{working === "ready" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Mark session ready</Button>}{session.channel === "tiktok_live" && <><Button size="sm" variant="outline" disabled={Boolean(working) || !["ready", "live"].includes(String(session.status || "").toLowerCase())} onClick={() => void downloadTikTokAuctionCsv()}>{working === "tiktok-auction-export" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Auction upload CSV</Button><Button size="sm" variant="outline" disabled={Boolean(working)} onClick={() => void downloadAsSeenTemplate()}>{working === "as-seen-template" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} As Seen on Screen</Button></>}<Button size="sm" variant="outline" disabled={Boolean(working) || launchRunning} onClick={() => void reviewLaunch()}>{working === "launch-review" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Review readiness</Button>{launch.jobId && <Button size="sm" variant="outline" disabled={Boolean(working)} onClick={() => void refreshLaunch()}>{working === "launch-refresh" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Refresh results</Button>}<Button size="sm" disabled={Boolean(working) || launchRunning || !readyLaunchItems.length} onClick={() => setPublishOpen(true)}><Rocket className="size-4" /> {session.channel === "tiktok_live" ? `Submit auctions (${readyLaunchItems.length})` : `Publish ready (${readyLaunchItems.length})`}</Button></div></div></CardHeader><CardContent className="grid gap-4 p-5"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{session.channelLabel || "Channel not selected"}</Badge><Badge variant="outline">{session.channelAccountName || "Shop not selected"}{session.channelShopId ? ` (${session.channelShopId})` : ""}</Badge>{session.scheduledStartAt && <Badge variant="outline">Starts {dateLabel(session.scheduledStartAt)}</Badge>}{session.scheduledEndAt && <Badge variant="outline">Ends {dateLabel(session.scheduledEndAt)}</Badge>}{session.channelEventId && <Badge variant="outline">Event {session.channelEventId}</Badge>}{launch.merchantSkuDate && <Badge variant="outline">SKU date {launch.merchantSkuDate}</Badge>}<Badge variant="outline" className={launchClass(String(launch.status || "not_reviewed"))}>{launchLabel(String(launch.status || "not_reviewed"))}</Badge>{pollingLaunch && <Badge variant="outline" className="border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"><RefreshCw className="mr-1 size-3 animate-spin" /> Auto-refreshing</Badge>}{launch.jobId && <Button asChild size="sm" variant="ghost"><a href={`/jobs/${encodeURIComponent(String(launch.jobId))}`}>Job #{launch.jobNumber || launch.jobId}<ExternalLink className="size-3.5" /></a></Button>}</div>{session.channel === "tiktok_live" && <Alert><Download className="size-4" /><AlertTitle>Manual TikTok upload fallback</AlertTitle><AlertDescription>If the shop does not have API access for LIVE Temp Listings, use Auction upload CSV in TikTok Live Manager. As Seen on Screen is the API-independent one-time-item template; upload it back here after TikTok creates the products so each slot can be mapped to session inventory.</AlertDescription></Alert>}<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6"><MetricCard label="Ready" value={numberLabel(launch.readyItems ?? readyLaunchItems.length)} icon={CheckCircle2} /><MetricCard label="Blocked" value={numberLabel(launch.blockedItems)} icon={AlertTriangle} /><MetricCard label="Queued" value={numberLabel(launch.queuedItems)} icon={Loader2} /><MetricCard label="Submitted" value={numberLabel(launch.submittedItems)} icon={Rocket} /><MetricCard label="Live" value={numberLabel(launch.liveItems)} icon={RadioTower} /><MetricCard label="Failed" value={numberLabel(launch.failedItems ?? failedLaunchItems.length)} icon={AlertCircle} /></div>{sessionLaunchBlockers.length > 0 && <Alert className="border-amber-500/40 bg-amber-500/5"><AlertTriangle className="size-4" /><AlertTitle>Session action required</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{sessionLaunchBlockers.join(" ")}</span>{canMarkReady && <Button size="sm" disabled={Boolean(working)} onClick={() => void runAction("ready")}>{working === "ready" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Mark session ready</Button>}</AlertDescription></Alert>}{launch.jobId && <div className="grid gap-2 rounded-md border bg-muted/20 p-3"><div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-medium">{launch.jobPhase ? launch.jobPhase.replace(/_/g, " ") : launchLabel(String(launch.jobStatus || launch.status || "queued"))}</span><span className="text-muted-foreground">{numberLabel(launch.processedItems)} of {numberLabel(launch.totalItems)} processed{launch.updatedAt ? ` · Checked ${dateLabel(launch.updatedAt)}` : ""}</span></div><Progress value={Number(launch.progressPercent || 0)} className="h-2" />{launch.message && <p className="text-sm text-muted-foreground">{launch.message}</p>}</div>}{!session.channel && <Alert><AlertTriangle className="size-4" /><AlertTitle>Choose a live channel</AlertTitle><AlertDescription>Edit this session and select eBay Live or TikTok Live before reviewing launch readiness.</AlertDescription></Alert>}{session.channel === "whatnot_live" && <Alert><AlertTriangle className="size-4" /><AlertTitle>Whatnot publishing is not connected</AlertTitle><AlertDescription>The session inventory remains reserved and traceable, but DataPlus will not claim that these products were published.</AlertDescription></Alert>}{!launch.jobId && launch.message && <p className="text-sm text-muted-foreground">{launch.message}</p>}</CardContent></Card>
      </TabsContent>
      <TabsContent value="inventory" className="mt-4 grid gap-4">
    <Card><CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="text-base">Session inventory</CardTitle><CardDescription>Only quantities allocated to this live session are treated as session inventory. Physical receipts remain on their source PO.</CardDescription></div><div className="flex flex-wrap gap-2"><Badge variant="outline" className={statusClass(session.status)}>{statusLabel(session.status)}</Badge>{sourceLink && <Button asChild size="sm" variant="outline"><a href={sourceLink}>Open source</a></Button>}</div></div></CardHeader><CardContent className="p-0">{items.length ? <MobileTables><Table><TableHeader><TableRow><TableHead>Item</TableHead><TableHead>PO source</TableHead><TableHead>Merchant SKU</TableHead><TableHead className="text-right">Cost</TableHead><TableHead className="text-right">{session.channel === "tiktok_live" ? "Starting bid" : "Sale price"}</TableHead><TableHead className="text-right">Physically received</TableHead><TableHead className="text-right">Session demand</TableHead><TableHead className="text-right">Allocated</TableHead><TableHead className="text-right">Short</TableHead><TableHead className="text-right">Sold</TableHead><TableHead className="text-right">Shipped</TableHead><TableHead className="text-right">Released</TableHead><TableHead className="text-right">Remaining</TableHead><TableHead>Inventory status</TableHead><TableHead>Channel launch</TableHead></TableRow></TableHeader><TableBody>{visibleSessionItems.map((item, index) => { const productBlockers = productLaunchBlockers(item); const actionBlockers = itemActionBlockers(item); return <TableRow key={String(item.id || `${item.sku}-${index}`)} className={metric(item, "shortageQty") > 0 ? "bg-amber-500/5" : ""}><TableCell><ItemIdentity item={item} /></TableCell><TableCell><div className="grid min-w-36 gap-0.5"><p className="text-xs font-medium">{item.sourcePurchaseOrderNumber || session.sourcePurchaseOrderNumber || "No PO source"}</p><p className="font-mono text-[11px] text-muted-foreground">{item.supplierSku || item.manufacturerSku || item.sku || "-"}</p></div></TableCell><TableCell><p className="font-mono text-xs font-medium">{channelMerchantSkuLabel(item)}</p>{item.launch?.merchantSkuBase && item.launch.merchantSkuBase !== item.launch.merchantSku && <p className="mt-1 text-xs text-muted-foreground">{item.launch.merchantSkuSource === "dataplus_sku" ? "DataPlus SKU" : "MPN"} {item.launch.merchantSkuBase}</p>}</TableCell><TableCell className="text-right">{moneyLabel(Number(item.unitCost || 0))}</TableCell><TableCell className="text-right font-medium">{moneyLabel(Number(item.salePrice || 1))}</TableCell><TableCell className="text-right">{numberLabel(item.receivedQty)}</TableCell><TableCell className="text-right">{numberLabel(item.requestedQty)}</TableCell><TableCell className="text-right font-medium">{numberLabel(item.reservedQty)}</TableCell><TableCell className="text-right text-amber-700 dark:text-amber-300">{numberLabel(item.shortageQty)}</TableCell><TableCell className="text-right">{numberLabel(item.soldQty)}</TableCell><TableCell className="text-right">{numberLabel(item.shippedQty)}</TableCell><TableCell className="text-right">{numberLabel(item.releasedQty)}</TableCell><TableCell className="text-right font-medium">{numberLabel(item.remainingQty)}</TableCell><TableCell>{metric(item, "shortageQty") > 0 ? <Badge variant="warning">Short {numberLabel(item.shortageQty)}</Badge> : metric(item, "remainingQty") > 0 ? <Badge variant="success">Available</Badge> : <Badge variant="outline">Allocated</Badge>}</TableCell><TableCell><div className="grid min-w-56 gap-1.5"><span><Badge variant="outline" className={launchClass(String(item.launch?.status || "not_reviewed"))}>{launchLabel(String(item.launch?.status || "not_reviewed"))}</Badge>{Number(item.launch?.quantity || 0) > 0 && <span className="ml-2 text-xs text-muted-foreground">{numberLabel(item.launch?.quantity)} unit(s)</span>}</span><p className="max-w-80 text-xs text-muted-foreground">{launchStatusDetail(item, launch)}</p>{actionBlockers.map((blocker) => <p key={blocker} className="max-w-80 text-xs text-amber-700 dark:text-amber-300">{blocker}</p>)}{item.launch?.error && <p className="max-w-80 text-xs text-destructive" title={item.launch.error}>{item.launch.error}</p>}{(item.launch?.listingId || item.launch?.offerId) && <p className="max-w-80 truncate font-mono text-[11px] text-muted-foreground" title={[item.launch.listingId, item.launch.offerId].filter(Boolean).join(" · ")}>{item.launch.listingId ? `Listing ${item.launch.listingId}` : ""}{item.launch.listingId && item.launch.offerId ? " · " : ""}{item.launch.offerId ? `Offer ${item.launch.offerId}` : ""}</p>}{item.launch?.updatedAt && <p className="text-[11px] text-muted-foreground">Updated {dateLabel(item.launch.updatedAt)}</p>}<span className="flex flex-wrap gap-1">{item.launch?.listingUrl && <Button asChild size="sm" variant="ghost"><a href={item.launch.listingUrl} target="_blank" rel="noreferrer">Open listing<ExternalLink className="size-3.5" /></a></Button>}{item.launch?.status === "blocked" && productBlockers.length > 0 && <Button asChild size="sm" variant="outline"><a href={`/products/${encodeURIComponent(String(item.sku || ""))}`}>{productFixLabel(productBlockers)}</a></Button>}{item.launch?.status === "failed" && <Button size="sm" variant="outline" disabled={Boolean(working)} onClick={() => void publishLaunch([String(item.id || "")], true)}><RefreshCw className="size-3.5" /> Retry</Button>}</span></div></TableCell></TableRow> })}</TableBody></Table></MobileTables> : <div className="flex min-h-48 flex-col items-center justify-center gap-3 px-5 py-10 text-center"><ScanBarcode className="size-8 text-muted-foreground" /><div><p className="font-medium">No session items yet</p><p className="mt-1 text-sm text-muted-foreground">Scan the linked audit or add inventory from a source.</p></div>{scanUrl && <Button onClick={() => window.location.assign(scanUrl)}>Start scanning</Button>}</div>}</CardContent></Card>
    {visibleSessionItems.length < items.length && <Button variant="outline" className="w-full" onClick={() => setMobileProductLimit((current) => Math.min(Math.max(current, isMobile ? 0 : 25) + (isMobile ? 8 : 25), items.length))}>Show {Math.min(isMobile ? 8 : 25, items.length - visibleSessionItems.length)} more products <ChevronDown className="size-4" /></Button>}
    {session.notes && <Card><CardHeader><CardTitle className="text-sm">Session notes</CardTitle><CardDescription className="whitespace-pre-wrap">{session.notes}</CardDescription></CardHeader></Card>}
      </TabsContent>
      <TabsContent value="sources" className="mt-4 grid gap-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-4 border-b">
            <div><CardTitle className="flex items-center gap-2 text-base"><Link2 className="size-4" /> Inventory source POs</CardTitle><CardDescription>{session.sourceLabel || "No source selected"}{session.warehouseName ? ` · ${session.warehouseName}` : ""}</CardDescription></div>
            <Button size="sm" variant="outline" disabled={!active && !completedEventAllocation} onClick={() => { setSourcePreview(null); setSourceError(""); setSourceInput(canAddSourcePurchaseOrders ? "" : session.sourcePurchaseOrderNumber || (session.sourceType === "purchase_order" ? session.sourceNumber || "" : "")); setSourceOpen(true) }}>{canAddSourcePurchaseOrders ? <PackagePlus className="size-4" /> : <Link2 className="size-4" />} {canAddSourcePurchaseOrders ? "Manage source POs" : "Change source PO"}</Button>
          </CardHeader>
          <CardContent className="grid gap-3 p-4 text-sm">{sourcePurchaseOrders.length ? sourcePurchaseOrders.map((purchaseOrder, index) => <div key={purchaseOrder.id || purchaseOrder.number || index} className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2"><span><span className="font-medium">{purchaseOrder.number || purchaseOrder.label || "Purchase order"}</span><span className="ml-2 text-xs text-muted-foreground">Priority {index + 1}{purchaseOrder.availableUnits !== undefined ? ` · ${numberLabel(purchaseOrder.availableUnits)} available` : ""}{purchaseOrder.availableCost !== undefined ? ` · ${moneyLabel(Number(purchaseOrder.availableCost))}` : ""}</span></span>{(purchaseOrder.href || purchaseOrder.id) && <Button size="sm" variant="ghost" asChild><a href={purchaseOrder.href || `/purchase-orders/${encodeURIComponent(String(purchaseOrder.id))}`}>Open PO<ExternalLink className="size-3.5" /></a></Button>}</div>) : <span>No purchase order is linked.</span>}{canAddSourcePurchaseOrders && <p className="text-xs text-muted-foreground">Orders consume the first linked PO that has a matching SKU and available received inventory, then continue to the next PO. A PO can supply multiple sessions; demand above its remaining received inventory stays visible as Short instead of blocking the session or double-assigning stock.</p>}</CardContent>
        </Card>
      </TabsContent>
    </Tabs>
    {listingItem && <TikTokLaunchItemDialog item={listingItem} session={session} busy={working === "listing-edit"} onClose={() => setListingItem(null)} onSave={edits => void saveListingItem(edits)} />}
    {mappingOpen && session.channelAccountId && <TikTokMappingDialog accountId={session.channelAccountId} onClose={() => setMappingOpen(false)} />}
    <Dialog open={editOpen} onOpenChange={setEditOpen}>
      <DialogContent className="flex h-[100dvh] w-screen max-w-none flex-col gap-0 overflow-hidden p-0 sm:h-auto sm:max-h-[92vh] sm:max-w-5xl">
        <DialogHeader className="shrink-0 border-b px-5 py-4 sm:px-6">
          <DialogTitle>Edit live session</DialogTitle>
          <DialogDescription>Update the destination and the exact product titles and photos TikTok will receive. Removing an unlaunched product releases its reserved units.</DialogDescription>
        </DialogHeader>
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Session name"><Input value={edit.title} onChange={(event) => setEdit((current) => ({ ...current, title: event.target.value }))} /></Field>
            <Field label="Live channel"><Select value={edit.channel} onValueChange={(channel) => setEdit((current) => ({ ...current, channel, channelAccountId: "", channelEventId: "" }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{destinations.map((destination) => <SelectItem key={destination.value} value={destination.value}>{destination.label}</SelectItem>)}</SelectContent></Select></Field>
            <Field label="Seller account / shop"><Select value={edit.channelAccountId || "unassigned"} onValueChange={(channelAccountId) => setEdit((current) => ({ ...current, channelAccountId: channelAccountId === "unassigned" ? "" : channelAccountId }))}><SelectTrigger><SelectValue placeholder="Choose a connected shop" /></SelectTrigger><SelectContent><SelectItem value="unassigned">No shop selected</SelectItem>{accounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.name}{account.shopId ? ` (${account.shopId})` : ""}</SelectItem>)}</SelectContent></Select></Field>
            <Field label="Time zone"><Input value={edit.scheduleTimeZone} onChange={(event) => setEdit((current) => ({ ...current, scheduleTimeZone: event.target.value }))} placeholder="America/New_York" /></Field>
            <Field label="Scheduled start"><Input type="datetime-local" value={edit.scheduledStartAt} onChange={(event) => setEdit((current) => ({ ...current, scheduledStartAt: event.target.value }))} /></Field>
            <Field label="Scheduled end"><Input type="datetime-local" value={edit.scheduledEndAt} onChange={(event) => setEdit((current) => ({ ...current, scheduledEndAt: event.target.value }))} /></Field>
            {edit.channel === "ebay_live" && <div className="sm:col-span-2"><EbayLiveEventField value={edit.channelEventId} onChange={(channelEventId) => setEdit((current) => ({ ...current, channelEventId }))} /></div>}
            <div className="sm:col-span-2"><Field label="Notes"><Textarea value={edit.notes} onChange={(event) => setEdit((current) => ({ ...current, notes: event.target.value }))} /></Field></div>
          </div>
          <section className="space-y-3">
            <div><h3 className="text-sm font-semibold">Session products</h3><p className="text-xs text-muted-foreground">Unidentified audit products receive numbered live titles automatically. You can replace any title or upload a session-specific TikTok photo.</p></div>
            <div className="overflow-hidden rounded-md border">
              {edit.items.map((item) => <div key={item.id} className={`grid gap-3 border-b p-3 last:border-b-0 sm:grid-cols-[64px_minmax(0,1fr)_auto] ${item.remove ? "bg-destructive/5 opacity-70" : ""}`}>
                <div className="relative size-16 overflow-hidden rounded-md border bg-muted">
                  {(item.launchImage || item.sourceImage) ? <img src={item.launchImage || item.sourceImage} alt="" className="size-full object-contain" /> : <span className="grid size-full place-items-center"><ImagePlus className="size-5 text-muted-foreground" /></span>}
                </div>
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs font-medium text-primary">{item.sku}</span>{item.locked && <Badge variant="outline">Launch locked</Badge>}{item.remove && <Badge variant="destructive">Will be removed</Badge>}</div>
                  {!item.remove && <Input value={item.launchTitle} maxLength={255} disabled={item.locked} aria-label={`Launch title for ${item.sku}`} onChange={(event) => updateEditItem(item.id, { launchTitle: event.target.value })} />}
                  {item.sourceTitle && item.sourceTitle !== item.launchTitle && <p className="truncate text-xs text-muted-foreground" title={item.sourceTitle}>Catalog title: {item.sourceTitle}</p>}
                  {!item.remove && !item.locked && <div className="flex flex-wrap items-center gap-2"><label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted"><ImagePlus className="size-3.5" /> Upload photo<input className="sr-only" type="file" accept="image/png,image/jpeg" onChange={(event) => { uploadEditItemImage(item.id, event.target.files?.[0]); event.currentTarget.value = "" }} /></label>{item.launchImage && <Button type="button" size="sm" variant="ghost" onClick={() => updateEditItem(item.id, { launchImage: "" })}>Use catalog photo</Button>}<span className="text-xs text-muted-foreground">PNG or JPEG, up to 5 MB</span></div>}
                </div>
                <div className="flex items-start justify-end">
                  {item.remove ? <Button type="button" size="sm" variant="outline" onClick={() => updateEditItem(item.id, { remove: false })}><Undo2 className="size-4" /> Undo</Button> : <Button type="button" size="icon" variant="ghost" title={item.locked ? "This product has launch or sales evidence and cannot be removed" : "Remove product from session"} disabled={item.locked} onClick={() => updateEditItem(item.id, { remove: true })}><Trash2 className="size-4 text-destructive" /></Button>}
                </div>
              </div>)}
              {!edit.items.length && <p className="p-6 text-center text-sm text-muted-foreground">No products are assigned to this session.</p>}
            </div>
          </section>
        </div>
        <DialogFooter className="shrink-0 border-t bg-background px-5 py-4 sm:px-6">
          <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
          <Button onClick={() => void saveEdit()} disabled={working === "save" || edit.items.some((item) => !item.remove && !item.locked && !item.launchTitle.trim())}>{working === "save" && <Loader2 className="size-4 animate-spin" />} Save session</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={sourceOpen} onOpenChange={(open) => { setSourceOpen(open); if (!open) { setSourcePreview(null); setSourceError("") } }}>
      <DialogContent className="flex h-[100dvh] w-screen max-w-none flex-col gap-0 overflow-hidden p-0 sm:h-auto sm:max-h-[90vh] sm:max-w-3xl">
        <DialogHeader className="shrink-0 border-b px-5 py-4 sm:px-6">
          <DialogTitle>{canAddSourcePurchaseOrders ? "Manage source purchase orders" : "Change source purchase order"}</DialogTitle>
          <DialogDescription>{canAddSourcePurchaseOrders ? `Add another received PO to ${session.sessionNumber || "this session"}. Existing linked POs remain in priority order, and imported orders are checked against the added inventory immediately.` : `The TikTok room and imported orders stay on ${session.sessionNumber || "this session"}. DataPlus replaces its inventory source and reconciles confirmed catalog families first, then UPC, MPN, and supplier SKU.`}</DialogDescription>
        </DialogHeader>
        <div className="grid flex-1 gap-5 overflow-y-auto px-5 py-5 sm:px-6">
          <Alert><Link2 className="size-4" /><AlertTitle>{canAddSourcePurchaseOrders ? `${sourcePurchaseOrders.length} linked PO${sourcePurchaseOrders.length === 1 ? "" : "s"}` : "Current source"}</AlertTitle><AlertDescription>{canAddSourcePurchaseOrders ? sourcePurchaseOrders.map((purchaseOrder) => purchaseOrder.number || purchaseOrder.label).filter(Boolean).join(" · ") : session.sourceLabel || "No purchase order linked"}{session.warehouseName ? ` · ${session.warehouseName}` : ""}</AlertDescription></Alert>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <Field label={canAddSourcePurchaseOrders ? "Additional PO number or ID" : "Replacement PO number or ID"}><Input list="live-session-purchase-orders" value={sourceInput} onChange={(event) => { setSourceInput(event.target.value); setSourcePreview(null); setSourceError("") }} placeholder="PO-123456" onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void reviewSourcePurchaseOrder() } }} /><datalist id="live-session-purchase-orders">{(references.purchaseOrders || []).map((po) => <option key={po.id} value={po.number || po.id}>{po.label}</option>)}</datalist></Field>
            <Button variant="outline" disabled={!sourceInput.trim() || Boolean(working)} onClick={() => void reviewSourcePurchaseOrder()}>{working === "source-preview" ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Review PO</Button>
          </div>
          {sourceError && <Alert variant="destructive"><AlertCircle className="size-4" /><AlertTitle>Purchase order unavailable</AlertTitle><AlertDescription>{sourceError}</AlertDescription></Alert>}
          {sourcePreview?.source && <Card className="overflow-hidden"><CardHeader className="border-b"><CardTitle className="text-base">{sourcePreview.source.label}</CardTitle><CardDescription>{sourcePreview.source.warehouseName || "Warehouse not assigned"}</CardDescription></CardHeader><CardContent className="grid gap-4 p-4"><div className="grid gap-3 sm:grid-cols-4"><MetricCard label="PO units" value={numberLabel(sourcePreview.summary?.sourceUnits)} icon={Boxes} /><MetricCard label="Already reserved" value={numberLabel(sourcePreview.summary?.committedUnits)} icon={ClipboardCheck} /><MetricCard label="Available" value={numberLabel(sourcePreview.summary?.availableUnits)} icon={CheckCircle2} /><MetricCard label="Available SKUs" value={numberLabel(sourcePreview.summary?.availableItems)} icon={PackagePlus} /></div><Alert className={canAddSourcePurchaseOrders ? "border-blue-500/30 bg-blue-500/5" : "border-amber-500/40 bg-amber-500/5"}>{canAddSourcePurchaseOrders ? <PackagePlus className="size-4" /> : <AlertTriangle className="size-4" />}<AlertTitle>{canAddSourcePurchaseOrders ? "PO will be added to the source pool" : "Allocation will be recalculated"}</AlertTitle><AlertDescription>{canAddSourcePurchaseOrders ? "Current PO links remain intact. Future and already imported unmatched orders will be checked against this PO immediately after it is linked." : "Unlaunched test items that are not on this PO will be released. Any unmatched item with sales, shipments, or marketplace launch evidence blocks the change so history cannot be disconnected."}</AlertDescription></Alert></CardContent></Card>}
        </div>
        <DialogFooter className="shrink-0 border-t bg-background px-5 py-4 sm:px-6"><Button variant="outline" onClick={() => setSourceOpen(false)}>Cancel</Button><Button disabled={!sourcePreview?.source?.id || Boolean(working) || linkedSourceKeys.has(String(sourcePreview?.source?.id || "").toLowerCase()) || linkedSourceKeys.has(String(sourcePreview?.source?.number || "").toLowerCase())} onClick={() => void relinkSourcePurchaseOrder()}>{working === "source-relink" ? <Loader2 className="size-4 animate-spin" /> : canAddSourcePurchaseOrders ? <PackagePlus className="size-4" /> : <Link2 className="size-4" />} {canAddSourcePurchaseOrders ? "Add PO to source pool" : "Link PO and reallocate"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(assignCsvRow)} onOpenChange={(open) => { if (!open && working !== "one-time-listing") setAssignCsvRow(null) }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Map one-time TikTok listing</DialogTitle>
          <DialogDescription>{assignCsvRow?.productName || `CSV row ${assignCsvRow?.rowNumber || ""}`} is only a storefront slot. Link it to the physical SKU reserved in this session so imported orders consume the correct inventory.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <Field label="Session inventory SKU">
            <Select value={assignSessionItemId} onValueChange={setAssignSessionItemId}>
              <SelectTrigger><SelectValue placeholder="Choose the physical item" /></SelectTrigger>
              <SelectContent>{items.filter((item) => Number(item.remainingQty ?? item.reservedQty ?? 0) > 0).map((item) => {
                const itemId = String(item.id || item.sourceLineId || item.productId || item.sku || "")
                return <SelectItem key={itemId} value={itemId}>{item.sku || item.catalogSku || "SKU"} · {item.title || item.launchTitle || "Session item"} · {numberLabel(item.remainingQty ?? item.reservedQty)} available</SelectItem>
              })}</SelectContent>
            </Select>
          </Field>
          <Field label="Inventory relationship">
            <Select value={assignMappingMode} onValueChange={setAssignMappingMode}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="whole_item">Whole item</SelectItem><SelectItem value="component_from_kit">Component removed from a kit</SelectItem></SelectContent>
            </Select>
          </Field>
          {assignMappingMode === "component_from_kit" && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Component SKU / identifier"><Input value={assignComponentSku} onChange={(event) => setAssignComponentSku(event.target.value)} placeholder="Component SKU or MPN" /></Field>
            <Field label="Component name"><Input value={assignComponentTitle} onChange={(event) => setAssignComponentTitle(event.target.value)} placeholder="Item sold from the kit" /></Field>
          </div>}
          <Alert><Boxes className="size-4" /><AlertTitle>Inventory remains traceable</AlertTitle><AlertDescription>The TikTok slot does not create stock. A sale is allocated to the selected reserved item. For a broken kit, DataPlus also retains the component identifier and name with the parent SKU.</AlertDescription></Alert>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setAssignCsvRow(null)} disabled={working === "one-time-listing"}>Cancel</Button><Button onClick={() => void assignOneTimeListing()} disabled={!assignSessionItemId || (assignMappingMode === "component_from_kit" && !assignComponentSku.trim()) || working === "one-time-listing"}>{working === "one-time-listing" ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Link listing</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <AlertDialog open={Boolean(removeItem)} onOpenChange={(open) => !open && setRemoveItem(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove {removeItem?.sku || "this product"} from the session?</AlertDialogTitle><AlertDialogDescription>DataPlus will release {numberLabel(removeItem?.remainingQty ?? removeItem?.reservedQty)} unused reserved unit(s) back to the source inventory and keep the removal in the activity history. This does not remove the product from TikTok's LIVE tray or delete its marketplace listing. Products with launch, sale, or shipment evidence cannot be removed.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep product</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={Boolean(working)} onClick={() => void removeSessionItem()}>{working.startsWith("remove-") && <Loader2 className="size-4 animate-spin" />} Remove from session</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={publishOpen} onOpenChange={(open) => { if (working !== "launch-publish") setPublishOpen(open) }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{session.channel === "tiktok_live" ? "Submit TikTok LIVE auctions?" : `Publish ${readyLaunchItems.length} ready item(s)?`}</AlertDialogTitle><AlertDialogDescription>{session.channel === "tiktok_live"
      ? `${readyLaunchItems.length} ready item(s) will be sent to ${session.channelAccountName || "the selected TikTok shop"} with their starting bids and remaining reserved quantities. No buy-now price is sent. After TikTok approves the listings, add them to your auction in Live Manager.`
      : "DataPlus will publish only the remaining reserved quantity to the selected eBay account."}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={working === "launch-publish"}>Cancel</AlertDialogCancel><AlertDialogAction onClick={(event) => { event.preventDefault(); void publishLaunch() }} disabled={working === "launch-publish"}>{working === "launch-publish" && <Loader2 className="size-4 animate-spin" />} {working === "launch-publish" ? "Preparing launch..." : session.channel === "tiktok_live" ? "Submit auctions" : "Publish ready items"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={Boolean(confirmAction)} onOpenChange={(open) => !open && setConfirmAction("")}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{confirmAction === "cancel" ? "Cancel this live session?" : "Complete this live session?"}</AlertDialogTitle><AlertDialogDescription>Unused reserved quantities will be released for another session. Sold and shipped evidence remains attached for reporting.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep open</AlertDialogCancel><AlertDialogAction onClick={() => void runAction(confirmAction || "complete")} className={confirmAction === "cancel" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}>{confirmAction === "cancel" ? "Cancel session" : "Complete session"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>
}

export function LiveSessionsRoute({ warehouses = [], operatorName = "Warehouse user" }: { warehouses?: WarehouseReference[]; operatorName?: string }) {
  const detailKey = detailKeyFromPath()
  const eventDetail = useMemo(eventDetailFromPath, [])
  const urlDefaults = useMemo(defaultsFromUrl, [])
  const [sessions, setSessions] = useState<LiveSession[]>([])
  const [events, setEvents] = useState<TikTokLiveEvent[]>([])
  const [ebayEvents, setEbayEvents] = useState<EbayLiveDiscovery[] | null>(null)
  const [ebayEventsUnavailable, setEbayEventsUnavailable] = useState(false)
  const [trackingEbayEventId, setTrackingEbayEventId] = useState("")
  const [templates, setTemplates] = useState<LiveSessionTemplate[]>([])
  const [templateDownloading, setTemplateDownloading] = useState("")
  const [selectedSession, setSelectedSession] = useState<LiveSession | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<TikTokLiveEvent | null>(null)
  const [selectedEventSession, setSelectedEventSession] = useState<LiveSession | null>(null)
  const [selectedOrders, setSelectedOrders] = useState<StudioOrder[]>([])
  const [selectedOrderTotal, setSelectedOrderTotal] = useState(0)
  const [references, setReferences] = useState<ReferenceData>({})
  const [referencesLoading, setReferencesLoading] = useState(false)
  const [referencesLoaded, setReferencesLoaded] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [checkingLive, setCheckingLive] = useState(false)
  const [liveDetection, setLiveDetection] = useState<LiveDetection>({ activeBroadcasts: [], warnings: [] })
  const [assignBroadcast, setAssignBroadcast] = useState<ActiveBroadcast | null>(null)
  const [assignSessionId, setAssignSessionId] = useState("")
  const [assigningBroadcast, setAssigningBroadcast] = useState(false)
  const [createOpen, setCreateOpen] = useState(Boolean(urlDefaults.sourceId))
  const [creating, setCreating] = useState(false)
  const [loadingSource, setLoadingSource] = useState(false)
  const [sourceError, setSourceError] = useState("")
  const [draftItems, setDraftItems] = useState<DraftItem[]>([])
  const [manualQuery, setManualQuery] = useState("")
  const [manualResults, setManualResults] = useState<QuickProduct[]>([])
  const [manualSearching, setManualSearching] = useState(false)
  const [sourceSummary, setSourceSummary] = useState<SourcePreviewSummary | null>(null)
  const [sourceReconciliation, setSourceReconciliation] = useState<SmartSourceReconciliation | null>(null)
  const [eventAllocationMode, setEventAllocationMode] = useState<"" | "live_event_source" | "post_event_orders">("")
  const [draft, setDraft] = useState({ title: "", sourceType: urlDefaults.sourceType, sourceId: urlDefaults.sourceId, sourceIds: urlDefaults.sourceId ? [urlDefaults.sourceId] : [], warehouseId: "", channel: "unassigned", channelAccountId: "", tiktokCreatorId: "", scheduledStartAt: "", scheduledEndAt: "", scheduleTimeZone: browserTimeZone(), channelEventId: "", notes: "" })
  const sourceRequestRef = useRef<AbortController | null>(null)
  const referenceWarehouses = references.warehouses || warehouses
  const physicalWarehouses = useMemo(() => referenceWarehouses.filter((warehouse) => warehouse.isPhysical !== false && warehouse.inventorySourceType !== "supplier_feed" && warehouse.allowAudits !== false), [referenceWarehouses])

  const loadReferences = async () => {
    if (referencesLoaded || referencesLoading) return
    setReferencesLoading(true)
    try {
      const referenceParams = new URLSearchParams()
      if (urlDefaults.sourceId) referenceParams.set("sourceId", urlDefaults.sourceId)
      if (urlDefaults.sourceType) referenceParams.set("sourceType", urlDefaults.sourceType)
      const refs = await api<ReferenceData>(`/api/live-sessions/references${referenceParams.size ? `?${referenceParams}` : ""}`)
      setReferences(refs)
      setReferencesLoaded(true)
    } catch (loadError) {
      toast.error(loadError instanceof Error ? loadError.message : "Unable to load live-session setup options.")
    } finally { setReferencesLoading(false) }
  }

  const load = async (options: { quiet?: boolean; summary?: boolean } = {}) => {
    if (!options.quiet) {
      setLoading(true)
      setError("")
    }
    try {
      if (eventDetail) {
        const result = await api<{ event?: TikTokLiveEvent; dataPlusSession?: LiveSession | null; orderFeed?: StudioOrder[]; orderFeedTotal?: number }>(`/api/live-sessions/events/${encodeURIComponent(eventDetail.accountId)}/${encodeURIComponent(eventDetail.liveId)}`)
        const linkedSessionReference = String(result.event?.dataPlusSessionNumber || result.dataPlusSession?.sessionNumber || result.event?.dataPlusSessionId || result.dataPlusSession?.id || "").trim()
        if (result.event?.assigned && linkedSessionReference) {
          window.location.replace(`/live-sessions/${encodeURIComponent(linkedSessionReference)}#tiktok-performance`)
          return
        }
        setSelectedEvent(result.event || null)
        setSelectedEventSession(result.dataPlusSession || null)
        setSelectedOrders(result.orderFeed || [])
        setSelectedOrderTotal(Number(result.orderFeedTotal || 0))
      } else if (detailKey) {
        const result = await api<{ session?: LiveSession; orderFeed?: StudioOrder[]; orderFeedTotal?: number }>(`/api/live-sessions/${encodeURIComponent(detailKey)}${options.summary ? "?summary=1" : ""}`)
        setSelectedSession(result.session || null)
        if (!options.summary) {
          setSelectedOrders(result.orderFeed || [])
          setSelectedOrderTotal(Number(result.orderFeedTotal || 0))
        }
      } else {
        const result = await api<{ sessions?: LiveSession[]; events?: TikTokLiveEvent[]; templates?: LiveSessionTemplate[] }>("/api/live-sessions")
        setSessions(result.sessions || [])
        setEvents(result.events || [])
        setTemplates(result.templates || [])
      }
    } catch (loadError) {
      if (options.quiet) console.warn("Unable to refresh live session status:", loadError)
      else setError(loadError instanceof Error ? loadError.message : "Unable to load live sessions.")
    }
    finally { if (!options.quiet) setLoading(false) }
  }

  const downloadTemplate = async (template: LiveSessionTemplate) => {
    if (templateDownloading) return
    setTemplateDownloading(template.id)
    try {
      const result = await api<{ csv?: string; filename?: string; productCount?: number; message?: string }>(`/api/live-sessions/templates/${encodeURIComponent(template.id)}/export`, { method: "POST", body: "{}" })
      saveCsvFile(result.csv || "", result.filename || template.filename || "tiktok-live-template.csv")
      toast.success(result.message || `Downloaded ${numberLabel(result.productCount)} TikTok listing slots.`)
    } catch (downloadError) {
      toast.error(downloadError instanceof Error ? downloadError.message : "Unable to download this TikTok template.")
    } finally { setTemplateDownloading("") }
  }

  const checkActiveBroadcasts = useCallback(async (refresh = false, quiet = false) => {
    if (detailKey || eventDetail) return
    if (!quiet) setCheckingLive(true)
    try {
      const result = await api<{ sessions?: LiveSession[]; events?: TikTokLiveEvent[]; activeBroadcasts?: ActiveBroadcast[]; checkedAt?: string; warnings?: string[]; message?: string }>(`/api/live-sessions/detect-active${refresh ? "?refresh=1" : ""}`, { method: "POST", body: "{}" })
      setSessions(result.sessions || [])
      setEvents(result.events || [])
      setLiveDetection({ activeBroadcasts: result.activeBroadcasts || [], checkedAt: result.checkedAt, warnings: result.warnings || [], message: result.message })
      if (!quiet) toast.success(result.message || "TikTok LIVE status checked.")
    } catch (liveError) {
      if (!quiet) toast.error(liveError instanceof Error ? liveError.message : "TikTok LIVE status could not be checked.")
    } finally {
      if (!quiet) setCheckingLive(false)
    }
  }, [detailKey, eventDetail])

  const openBroadcastAssignment = (broadcast: ActiveBroadcast) => {
    setAssignBroadcast(broadcast)
    setAssignSessionId("")
  }

  const createFromBroadcast = (broadcast: ActiveBroadcast) => {
    const ended = Boolean(broadcast.endTime) || ["ended", "finished", "completed", "closed"].includes(String(broadcast.status || "").toLowerCase())
    setAssignBroadcast(null)
    setEventAllocationMode(ended ? "post_event_orders" : "live_event_source")
    setDraftItems([])
    setSourceSummary(null)
    setSourceReconciliation(null)
    setDraft((current) => ({
      ...current,
      title: broadcast.title || "TikTok LIVE",
      sourceType: "purchase_order",
      sourceId: "",
      sourceIds: [],
      channel: "tiktok_live",
      channelAccountId: String(broadcast.accountId || ""),
      tiktokCreatorId: String(broadcast.creatorId || ""),
      scheduledStartAt: localDateTimeValue(String(broadcast.startTime || "")),
      scheduledEndAt: localDateTimeValue(String(broadcast.endTime || "")),
      channelEventId: String(broadcast.liveId || ""),
      notes: `Created for TikTok LIVE room ${broadcast.liveId || "detected outside DataPlus"}.`
    }))
    setCreateOpen(true)
  }

  const createFromEvent = (event: TikTokLiveEvent) => createFromBroadcast({
    accountId: event.accountId,
    accountName: event.accountName,
    creatorId: event.creatorId,
    creatorName: event.creatorName || event.creatorUsername,
    liveId: event.liveId,
    title: event.title,
    status: event.remoteStatus || event.status,
    startTime: event.startTime,
    endTime: event.endTime,
    openUrl: event.openUrl,
    matched: Boolean(event.assigned),
    sessionId: event.dataPlusSessionId,
    sessionNumber: event.dataPlusSessionNumber
  })

  const assignExistingSession = async () => {
    if (!assignBroadcast?.liveId || !assignSessionId || assigningBroadcast) return
    setAssigningBroadcast(true)
    try {
      const result = await api<{ message?: string }>("/api/live-sessions/assign-broadcast", {
        method: "POST",
        body: JSON.stringify({
          sessionId: assignSessionId,
          liveId: assignBroadcast.liveId,
          accountId: assignBroadcast.accountId,
          creatorId: assignBroadcast.creatorId
        })
      })
      toast.success(result.message || "TikTok LIVE broadcast assigned.")
      setAssignBroadcast(null)
      setAssignSessionId("")
      await checkActiveBroadcasts(true, true)
    } catch (assignError) {
      toast.error(assignError instanceof Error ? assignError.message : "Unable to assign the TikTok LIVE broadcast.")
    } finally { setAssigningBroadcast(false) }
  }

  useEffect(() => { void load() }, [detailKey, eventDetail?.accountId, eventDetail?.liveId])
  useEffect(() => {
    if (detailKey || eventDetail || loading) return
    const controller = new AbortController()
    let stopped = false
    let inFlight = false
    const checkEbayEvents = async () => {
      try {
        const { events: detected } = await api<{ events: EbayLiveDiscovery[] }>("/api/live-sessions/ebay-events", { signal: controller.signal })
        if (!stopped) { setEbayEvents(detected); setEbayEventsUnavailable(false) }
      } catch {
        if (!stopped) setEbayEventsUnavailable(true)
      }
    }
    const poll = async () => {
      if (stopped || inFlight || document.visibilityState !== "visible") return
      inFlight = true
      try { await Promise.allSettled([checkActiveBroadcasts(false, true), checkEbayEvents()]) } finally { inFlight = false }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 30_000)
    const visibility = () => { if (document.visibilityState === "visible") void poll() }
    document.addEventListener("visibilitychange", visibility)
    return () => {
      stopped = true
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", visibility)
    }
  }, [checkActiveBroadcasts, detailKey, eventDetail, loading])
  useEffect(() => { if (detailKey || eventDetail || createOpen) void loadReferences() }, [detailKey, eventDetail, createOpen, referencesLoaded])
  useEffect(() => { if (!draft.warehouseId && physicalWarehouses[0]?.id) setDraft((current) => ({ ...current, warehouseId: String(physicalWarehouses[0]?.id || "") })) }, [physicalWarehouses, draft.warehouseId])
  useEffect(() => {
    setSourceSummary(null)
    setSourceReconciliation(null)
    setSourceError("")
    if (draft.sourceType !== "purchase_order" && draft.sourceIds.length) {
      setDraft((current) => ({ ...current, sourceIds: current.sourceId ? [current.sourceId] : [] }))
    }
  }, [draft.sourceType])
  useEffect(() => {
    if (createOpen) return
    sourceRequestRef.current?.abort()
    sourceRequestRef.current = null
    setLoadingSource(false)
  }, [createOpen])
  useEffect(() => () => sourceRequestRef.current?.abort(), [])

  const sourceReferences = draft.sourceType === "purchase_order" ? references.purchaseOrders || [] : draft.sourceType === "warehouse_audit" ? references.audits || [] : draft.sourceType === "previous_session" ? references.previousSessions || [] : []
  const selectedAccounts = (references.channelAccounts || []).filter((account) => account.channel === draft.channel)
  const tiktokCreators = references.tiktokCreators || []
  const postEventAllocation = Boolean(eventAllocationMode === "post_event_orders" && draft.sourceType === "purchase_order" && draft.channel === "tiktok_live" && draft.channelEventId)
  const activeEventSourceLink = Boolean(eventAllocationMode === "live_event_source" && draft.sourceType === "purchase_order" && draft.channel === "tiktok_live" && draft.channelEventId)
  useEffect(() => {
    if (selectedAccounts.length === 1 && !draft.channelAccountId) setDraft((current) => ({ ...current, channelAccountId: selectedAccounts[0].id }))
    if (draft.channel === "tiktok_live" && tiktokCreators.length === 1 && !draft.tiktokCreatorId) setDraft((current) => ({ ...current, tiktokCreatorId: tiktokCreators[0].id }))
  }, [draft.channel, draft.channelAccountId, draft.tiktokCreatorId, selectedAccounts.length, selectedAccounts[0]?.id, tiktokCreators.length, tiktokCreators[0]?.id])

  const selectSource = async (sourceValue: string | string[], sourceType = draft.sourceType) => {
    const sourceIds = [...new Set((Array.isArray(sourceValue) ? sourceValue : [sourceValue]).map((value) => String(value || "").trim()).filter(Boolean))]
    const sourceId = sourceIds[0] || ""
    sourceRequestRef.current?.abort()
    setDraft((current) => ({ ...current, sourceId, sourceIds: sourceType === "purchase_order" ? sourceIds : sourceId ? [sourceId] : [] })); setDraftItems([]); setSourceSummary(null); setSourceReconciliation(null)
    setSourceError("")
    if (!sourceId || !["purchase_order", "warehouse_audit", "previous_session"].includes(sourceType)) { setLoadingSource(false); return }
    const controller = new AbortController()
    sourceRequestRef.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 30_000)
    setLoadingSource(true)
    try {
      const params = new URLSearchParams({ sourceType })
      sourceIds.forEach((id) => params.append("sourceId", id))
      if (postEventAllocation && sourceType === "purchase_order") {
        params.set("allocationMode", "post_event_orders")
        params.set("accountId", String(selectedEvent?.accountId || draft.channelAccountId || ""))
        params.set("liveId", String(selectedEvent?.liveId || draft.channelEventId || ""))
      } else if (activeEventSourceLink && sourceType === "purchase_order") {
        params.set("allocationMode", "live_event_source")
        params.set("accountId", String(selectedEvent?.accountId || draft.channelAccountId || ""))
        params.set("liveId", String(selectedEvent?.liveId || draft.channelEventId || ""))
      }
      const result = await api<SourcePreview>(`/api/live-sessions/source-preview?${params}`, { signal: controller.signal })
      if (sourceRequestRef.current !== controller) return
      const source: Partial<SourceReference> = result.source || {}
      setDraftItems(activeEventSourceLink ? [] : (result.items || []).filter((item) => postEventAllocation ? Number(item.requestedQty || 0) > 0 : Number(item.allocatableQty || 0) > 0).map((item) => ({
        ...item,
        selected: postEventAllocation,
        sourceAvailableQty: Number(item.sourceAvailableQty ?? item.allocatableQty ?? 0),
        requestedQty: postEventAllocation ? Number(item.requestedQty || 0) : 0,
        salePrice: Number(item.salePrice || 1)
      })))
      setSourceSummary(result.summary || null)
      setSourceReconciliation(result.reconciliation || null)
      setDraft((current) => {
        const channel = String(source.channel || current.channel || "unassigned") || "unassigned"
        return {
          ...current,
          warehouseId: String(source.warehouseId || current.warehouseId),
          channel,
          channelAccountId: String(source.channelAccountId || (channel === current.channel ? current.channelAccountId : "") || "")
        }
      })
    } catch (requestError) {
      if (sourceRequestRef.current !== controller) return
      const message = controller.signal.aborted
        ? postEventAllocation && sourceType === "purchase_order"
          ? "Matching this PO to the TikTok event took too long. Try again."
          : "Loading this inventory source took too long. Try again."
        : requestError instanceof Error ? requestError.message : "Unable to load the inventory source."
      setSourceError(message)
      toast.error(message)
    } finally {
      window.clearTimeout(timeout)
      if (sourceRequestRef.current === controller) {
        sourceRequestRef.current = null
        setLoadingSource(false)
      }
    }
  }

  useEffect(() => { if (urlDefaults.sourceId && draft.sourceId === urlDefaults.sourceId && !draftItems.length) void selectSource(urlDefaults.sourceId, draft.sourceType) }, [references.purchaseOrders?.length, references.audits?.length, references.previousSessions?.length])
  useEffect(() => {
    if (draft.sourceType !== "manual_skus" || manualQuery.trim().length < 2) { setManualResults([]); return }
    const controller = new AbortController(); const timer = window.setTimeout(async () => {
      setManualSearching(true)
      try { const result = await api<{ products?: QuickProduct[] }>(`/api/quick-search/products?q=${encodeURIComponent(manualQuery.trim())}&limit=10`, { signal: controller.signal }); setManualResults(result.products || []) }
      catch (searchError) { if (!controller.signal.aborted) toast.error(searchError instanceof Error ? searchError.message : "Unable to search products.") }
      finally { if (!controller.signal.aborted) setManualSearching(false) }
    }, 250)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [manualQuery, draft.sourceType])

  const addManualProduct = (product: QuickProduct) => {
    if (draftItems.some((item) => item.sku === product.sku)) return
    const available = Math.max(0, Number(product.qty || 0))
    setDraftItems((current) => [...current, { id: product.id || product.sku, productId: product.id, sku: product.sku, title: product.title || product.sku, image: product.image, upc: product.barcode, manufacturerSku: product.mfrPartNumber, supplierSku: product.vendorSku, unitCost: product.cost, sourceAvailableQty: available, selected: true, requestedQty: Math.min(1, available), salePrice: 1 }])
    setManualQuery(""); setManualResults([])
  }

  const create = async (): Promise<void> => {
    if (creating) return
    if (["purchase_order", "warehouse_audit", "previous_session"].includes(draft.sourceType) && !draft.sourceId) { toast.error("Choose an inventory source."); return }
    if (!activeEventSourceLink && ["purchase_order", "warehouse_audit", "previous_session"].includes(draft.sourceType) && !draftItems.length) { toast.error("This source has no unreserved inventory left for another session."); return }
    if (draft.sourceType === "manual_skus" && !draftItems.length) { toast.error("Add at least one SKU."); return }
    if (!activeEventSourceLink && draft.sourceType !== "extra_items" && !draftItems.some((item) => item.selected !== false && item.requestedQty > 0)) { toast.error("Select at least one item and enter the quantity to reserve."); return }
    if (["extra_items", "manual_skus"].includes(draft.sourceType) && !draft.warehouseId) { toast.error("Choose a warehouse."); return }
    setCreating(true)
    try {
      const result = await api<{ message?: string; auditUrl?: string; mobileAuditUrl?: string; sessionUrl?: string }>("/api/live-sessions", { method: "POST", body: JSON.stringify({ ...draft, inventoryUseType: draft.sourceType === "purchase_order" ? "strict_purchase_orders" : "", channelEventId: draft.channel === "ebay_live" ? ebayLiveEventId(draft.channelEventId) || draft.channelEventId : draft.channelEventId, allocationMode: activeEventSourceLink ? "live_event_source" : postEventAllocation ? "post_event_orders" : "", channel: draft.channel === "unassigned" ? "" : draft.channel, scheduledStartAt: isoDateTimeValue(draft.scheduledStartAt), scheduledEndAt: isoDateTimeValue(draft.scheduledEndAt), user: operatorName, items: activeEventSourceLink ? [] : draftItems.filter((item) => item.selected !== false && item.requestedQty > 0).map((item) => ({ id: item.id, sourceLineId: item.sourceLineId, productId: item.productId, sku: item.sku, requestedQty: item.requestedQty, salePrice: Math.max(0.01, Number(item.salePrice || 1)) })) }) })
      toast.success(result.message || "Live session created.")
      const scannerUrl = window.matchMedia("(max-width: 767px)").matches ? result.mobileAuditUrl : result.auditUrl
      window.location.assign(scannerUrl || result.sessionUrl || "/live-sessions")
    } catch (createError) { toast.error(createError instanceof Error ? createError.message : "Unable to create the live session.") }
    finally { setCreating(false) }
  }

  const createDialog = <CreateDialog open={createOpen} onOpenChange={setCreateOpen} draft={draft} setDraft={setDraft} sourceReferences={sourceReferences} selectSource={selectSource} physicalWarehouses={physicalWarehouses} selectedAccounts={selectedAccounts} loadingReferences={referencesLoading || !referencesLoaded} loadingSource={loadingSource} sourceError={sourceError} sourceSummary={sourceSummary} sourceReconciliation={sourceReconciliation} postEventAllocation={postEventAllocation} activeEventSourceLink={activeEventSourceLink} draftItems={draftItems} setDraftItems={setDraftItems} manualQuery={manualQuery} setManualQuery={setManualQuery} manualResults={manualResults} manualSearching={manualSearching} addManualProduct={addManualProduct} references={references} creating={creating} create={create} />
  const openPlannedSession = () => {
    setEventAllocationMode("")
    setDraftItems([])
    setSourceSummary(null)
    setSourceReconciliation(null)
    setDraft((current) => ({ ...current, sourceId: "", sourceIds: [], channelEventId: "", scheduledEndAt: "" }))
    setCreateOpen(true)
  }
  const createFromEbayEvent = (eventId: string) => {
    openPlannedSession()
    setDraft((current) => ({
      ...current, title: `eBay Live ${eventId}`, sourceType: "purchase_order",
      channel: "ebay_live", channelAccountId: "", channelEventId: eventId,
      tiktokCreatorId: "", scheduledStartAt: "", notes: ""
    }))
  }
  const trackEbayEvent = async (eventId: string) => {
    if (trackingEbayEventId) return
    setTrackingEbayEventId(eventId)
    try {
      const { session, created } = await api<{ session: LiveSession; created: boolean }>("/api/live-sessions/ebay-events", { method: "POST", body: JSON.stringify({ eventId }) })
      setSessions(current => [...current.filter(row => row.id !== session.id), session])
      toast.success(created ? `${session.sessionNumber} created from imported eBay orders.` : `${session.sessionNumber} already tracks this event.`)
    } catch (trackError) {
      toast.error(trackError instanceof Error ? trackError.message : "The eBay order tracking session could not be created.")
    } finally { setTrackingEbayEventId("") }
  }

  if (eventDetail) return <><TikTokLiveEventDetail event={selectedEvent} dataPlusSession={selectedEventSession} orders={selectedOrders} orderTotal={selectedOrderTotal} loading={loading} error={error} onCreate={createFromEvent} />{createDialog}</>
  if (detailKey && !loading && !error && selectedSession?.sourceType === "ebay_event") return <EbayLiveOrderSession session={selectedSession} orders={selectedOrders} total={selectedOrderTotal} />
  if (detailKey) return <SessionDetail session={selectedSession} loading={loading} error={error} references={references} initialOrders={selectedOrders} initialOrderTotal={selectedOrderTotal} onReload={load} />
  const openSessions = sessions.filter((session) => !["completed", "canceled"].includes(String(session.status))).length
  const activeBroadcasts = liveDetection.activeBroadcasts || []
  const liveRows = buildLiveEventRows(sessions, events, ebayEvents || [], activeBroadcasts)
  const assignableSessions = sessions.filter((session) => {
    if (["completed", "canceled"].includes(String(session.status || "").toLowerCase())) return false
    if (Number(session.reservedUnits || session.scannedUnits || 0) <= 0) return false
    if (session.channel && session.channel !== "tiktok_live") return false
    if (assignBroadcast?.accountId && session.channelAccountId && session.channelAccountId !== assignBroadcast.accountId) return false
    if (assignBroadcast?.creatorId && session.tiktokCreatorId && session.tiktokCreatorId !== assignBroadcast.creatorId) return false
    return true
  })
  const reserved = sessions.reduce((sum, session) => sum + Number(session.reservedUnits || session.scannedUnits || 0), 0)
  const sold = sessions.reduce((sum, session) => sum + Number(session.soldUnits || 0), 0)
  const shortages = sessions.reduce((sum, session) => sum + Number(session.shortageUnits || 0), 0)

  return <div className="grid gap-5">
    <PageHeader eyebrow="Warehouse / Live sessions" title="Live Sessions" description="Reserve inventory once, split a PO across multiple launches, and reconcile sold and shipped quantities without deducting physical stock twice." action={<div className="flex flex-wrap gap-2"><Button variant="outline" disabled={checkingLive} onClick={() => void checkActiveBroadcasts(true)}>{checkingLive ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Check TikTok LIVE</Button><Button onClick={openPlannedSession}><PackagePlus className="size-4" /> Create session</Button></div>} />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6"><MetricCard label="Open sessions" value={openSessions} icon={RadioTower} /><MetricCard label="TikTok LIVE now" value={liveRows.filter(row => row.kind === "tiktok" && row.live).length} icon={RadioTower} /><MetricCard label="Broadcasts tracked" value={liveRows.filter(row => row.kind !== "session").length} icon={History} /><MetricCard label="Reserved units" value={reserved} icon={Boxes} /><MetricCard label="Sold units" value={sold} icon={ShoppingBag} /><MetricCard label="Shortage units" value={shortages} icon={AlertTriangle} /></div>
    {liveDetection.warnings.length > 0 && <Alert className="border-amber-500/40 bg-amber-500/5"><AlertTriangle className="size-4" /><AlertTitle>TikTok LIVE detection needs attention</AlertTitle><AlertDescription>{liveDetection.warnings.join(" ")}</AlertDescription></Alert>}
    {error && <Alert variant="destructive"><AlertCircle className="size-4" /><AlertTitle>Live sessions could not load</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
    <LiveEventsTable rows={liveRows} loading={loading} ebayStatus={ebayEventsUnavailable ? "eBay refresh unavailable" : !loading && !ebayEvents ? "Checking eBay orders..." : ""} trackingEventId={trackingEbayEventId} onAssign={openBroadcastAssignment} onCreateBroadcast={createFromBroadcast} onCreateTikTok={createFromEvent} onCreateEbay={createFromEbayEvent} onTrackEbay={trackEbayEvent} />
    <Card>
      <CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="text-base">Templates</CardTitle><CardDescription>Manual TikTok upload files for one-time warehouse items and API fallback workflows.</CardDescription></div><Badge variant="outline">{numberLabel(templates.length)} saved</Badge></div></CardHeader>
      <CardContent className="p-0">{templates.length ? templates.map((template) => <div key={template.id} className="grid gap-4 border-b p-4 last:border-b-0 sm:grid-cols-[5rem_minmax(0,1fr)_auto] sm:items-center">
        <a href={template.imageUrl || template.imagePath} target="_blank" rel="noreferrer" className="block size-20 overflow-hidden rounded-md border bg-white"><img src={template.imageUrl || template.imagePath} alt="As Seen on Screen listing" className="size-full object-cover" loading="lazy" /></a>
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{template.name}</p><Badge variant="outline">One-time listings</Badge></div><p className="mt-1 text-sm text-muted-foreground">{template.description}</p><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"><span>{numberLabel(template.productCount)} slots</span><span>{moneyLabel(template.startingBid || 1)} starting bid</span><span>{template.packageWeight} g</span><span>{template.packageLength} × {template.packageWidth} × {template.packageHeight} cm</span><span>{template.warehouseName}</span></div></div>
        <Button variant="outline" disabled={Boolean(templateDownloading)} onClick={() => void downloadTemplate(template)}>{templateDownloading === template.id ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Download CSV</Button>
      </div>) : <div className="px-5 py-8 text-center text-sm text-muted-foreground">No live-selling templates are configured.</div>}</CardContent>
    </Card>
    <Dialog open={Boolean(assignBroadcast)} onOpenChange={(open) => { if (!open && !assigningBroadcast) { setAssignBroadcast(null); setAssignSessionId("") } }}><DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>Assign TikTok LIVE session</DialogTitle><DialogDescription>Choose the DataPlus session whose reserved inventory belongs to this broadcast. DataPlus will link orders by the exact TikTok room ID.</DialogDescription></DialogHeader><div className="grid gap-4 py-2"><Alert className="border-emerald-500/40 bg-emerald-500/5"><RadioTower className="size-4" /><AlertTitle>{assignBroadcast?.title || "TikTok LIVE"}</AlertTitle><AlertDescription>{assignBroadcast?.accountName || "TikTok Shop"} · @{assignBroadcast?.creatorName || "official account"}<br />Room {assignBroadcast?.liveId || "-"}</AlertDescription></Alert><Field label="DataPlus session"><Select value={assignSessionId} onValueChange={setAssignSessionId}><SelectTrigger><SelectValue placeholder="Choose session" /></SelectTrigger><SelectContent>{assignableSessions.length ? assignableSessions.map((session) => <SelectItem key={session.id} value={session.id}>{session.sessionNumber || session.id} · {session.title || session.sourceLabel || "Live inventory"} · {numberLabel(session.remainingUnits)} remaining</SelectItem>) : <SelectItem value="none" disabled>No reserved TikTok sessions are available</SelectItem>}</SelectContent></Select></Field><p className="text-xs text-muted-foreground">A room created outside DataPlus is never assigned automatically. Existing orders for this exact room are reconciled after you confirm.</p></div><DialogFooter><Button variant="outline" onClick={() => { setAssignBroadcast(null); setAssignSessionId("") }} disabled={assigningBroadcast}>Cancel</Button><Button variant="outline" onClick={() => assignBroadcast && createFromBroadcast(assignBroadcast)} disabled={assigningBroadcast}><PackagePlus className="size-4" /> Create new</Button><Button onClick={() => void assignExistingSession()} disabled={!assignSessionId || assigningBroadcast}>{assigningBroadcast ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Assign session</Button></DialogFooter></DialogContent></Dialog>
    {createDialog}
  </div>
}

type DraftState = { title: string; sourceType: string; sourceId: string; sourceIds: string[]; warehouseId: string; channel: string; channelAccountId: string; tiktokCreatorId: string; scheduledStartAt: string; scheduledEndAt: string; scheduleTimeZone: string; channelEventId: string; notes: string }
function CreateDialog(props: {
  open: boolean; onOpenChange: (open: boolean) => void; draft: DraftState; setDraft: React.Dispatch<React.SetStateAction<DraftState>>; sourceReferences: SourceReference[]
  selectSource: (sourceId: string | string[]) => Promise<void>; physicalWarehouses: WarehouseReference[]; selectedAccounts: ChannelAccount[]; loadingReferences: boolean; loadingSource: boolean; sourceError: string; sourceSummary: SourcePreviewSummary | null
  sourceReconciliation: SmartSourceReconciliation | null; postEventAllocation: boolean; activeEventSourceLink: boolean
  draftItems: DraftItem[]; setDraftItems: React.Dispatch<React.SetStateAction<DraftItem[]>>; manualQuery: string; setManualQuery: (value: string) => void
  manualResults: QuickProduct[]; manualSearching: boolean; addManualProduct: (product: QuickProduct) => void; references: ReferenceData; creating: boolean; create: () => Promise<void>
}) {
  const { draft, setDraft } = props
  const [poPickerOpen, setPoPickerOpen] = useState(false)
  const [poQuery, setPoQuery] = useState("")
  const [poSearchResults, setPoSearchResults] = useState<SourceReference[]>([])
  const [poSearching, setPoSearching] = useState(false)
  const [poSearchError, setPoSearchError] = useState("")
  const [selectedPoReferences, setSelectedPoReferences] = useState<SourceReference[]>([])
  useEffect(() => {
    if (draft.sourceType !== "purchase_order" || !draft.sourceIds.length) {
      setSelectedPoReferences([])
      return
    }
    setSelectedPoReferences((current) => draft.sourceIds.flatMap((id) => {
      const known = current.find((source) => source.id === id) || props.sourceReferences.find((source) => source.id === id)
      return known ? [known] : []
    }))
  }, [draft.sourceIds, draft.sourceType, props.sourceReferences])
  useEffect(() => {
    const normalizedQuery = poQuery.trim()
    const compactQuery = normalizedQuery.toLowerCase().replace(/[^a-z0-9]+/g, "")
    if (!poPickerOpen || draft.sourceType !== "purchase_order" || normalizedQuery.length < 2 || compactQuery.length < 2) {
      setPoSearchResults([])
      setPoSearching(false)
      setPoSearchError("")
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setPoSearching(true)
      setPoSearchError("")
      try {
        const result = await api<{ purchaseOrders?: SourceReference[] }>(`/api/live-sessions/purchase-order-search?${new URLSearchParams({ q: normalizedQuery })}`, { signal: controller.signal })
        if (!controller.signal.aborted) setPoSearchResults(result.purchaseOrders || [])
      } catch (searchError) {
        if (!controller.signal.aborted) {
          setPoSearchResults([])
          setPoSearchError(searchError instanceof Error ? searchError.message : "Unable to search purchase orders.")
        }
      } finally {
        if (!controller.signal.aborted) setPoSearching(false)
      }
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [draft.sourceType, poPickerOpen, poQuery])
  const selectPurchaseOrder = (source: SourceReference) => {
    if (selectedPoReferences.some((selected) => selected.id === source.id)) return
    const next = [...selectedPoReferences, source]
    setSelectedPoReferences(next)
    setPoQuery("")
    setPoSearchResults([])
    void props.selectSource(next.map((selected) => selected.id))
  }
  const removePurchaseOrder = (sourceId: string) => {
    const next = selectedPoReferences.filter((source) => source.id !== sourceId)
    setSelectedPoReferences(next)
    void props.selectSource(next.map((source) => source.id))
  }
  const selectedSource = draft.sourceType === "purchase_order"
    ? selectedPoReferences[0] || props.sourceReferences.find((source) => source.id === draft.sourceId)
    : props.sourceReferences.find((source) => source.id === draft.sourceId)
  const selectedAuditUrl = draft.sourceType === "warehouse_audit" && selectedSource
    ? warehouseAuditUrl(selectedSource.number, selectedSource.id)
    : ""
  const missingSource = ["purchase_order", "warehouse_audit", "previous_session"].includes(draft.sourceType) && !draft.sourceId
  const missingItems = draft.sourceType !== "extra_items" && !props.activeEventSourceLink && !props.draftItems.some(item => item.selected !== false && item.requestedQty > 0)
  return <Dialog open={props.open} onOpenChange={props.onOpenChange}><DialogContent className="flex h-[min(92vh,900px)] max-w-[calc(100vw-1rem)] flex-col overflow-hidden p-0 sm:max-w-6xl"><DialogHeader className="border-b px-6 py-5"><DialogTitle>{props.activeEventSourceLink ? "Link inventory to active TikTok LIVE" : "Create live session"}</DialogTitle><DialogDescription>{props.references.scope?.companyName || "Selected company"} · {props.activeEventSourceLink ? "Choose the POs supplying this broadcast. Exact SKU quantities will come from attributed TikTok orders after the LIVE ends." : "Choose the physical source first, then reserve only the units planned for this launch."}</DialogDescription>{draft.sourceType === "purchase_order" && selectedPoReferences.length > 0 && <div className="flex flex-wrap gap-2 pt-2" aria-label="Selected purchase orders">{selectedPoReferences.map((source, index) => <div key={source.id} className="flex min-w-0 items-center gap-1 rounded-md border bg-muted/40 py-1 pl-2 pr-1 text-xs"><span className="shrink-0 text-muted-foreground">{index + 1}</span><span className="max-w-56 truncate font-medium">{source.number || source.label}</span><Button type="button" size="icon" variant="ghost" className="size-6" onClick={() => removePurchaseOrder(source.id)} disabled={props.loadingSource} aria-label={`Remove ${source.number || source.label}`}><XCircle className="size-3.5" /></Button></div>)}</div>}</DialogHeader><div className="min-h-0 flex-1 overflow-y-auto px-6 py-5"><div className="grid gap-5">
    {props.loadingReferences ? <div className="flex min-h-32 items-center justify-center gap-2 rounded-md border bg-muted/20 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading setup options...</div> : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4"><Field label="Inventory source"><Select value={draft.sourceType} onValueChange={(sourceType) => { setDraft((current) => ({ ...current, sourceType, sourceId: "" })); props.setDraftItems([]) }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{sources.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></Field>{["purchase_order", "warehouse_audit", "previous_session"].includes(draft.sourceType) && <Field label={draft.sourceType === "purchase_order" ? "Purchase order" : sources.find((option) => option.value === draft.sourceType)?.label || "Source"}><div className="flex min-w-0 gap-2">{draft.sourceType === "purchase_order" ? <Popover open={poPickerOpen} onOpenChange={(open) => { setPoPickerOpen(open); if (!open) setPoQuery("") }}><PopoverTrigger asChild><Button type="button" variant="outline" role="combobox" aria-expanded={poPickerOpen} className="h-auto min-h-10 min-w-0 flex-1 justify-between gap-2 px-3 py-2 text-left font-normal"><span className="min-w-0 flex-1 truncate">{selectedSource?.label || "Choose or search a PO"}</span>{props.loadingSource ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" /> : <ChevronDown className="size-4 shrink-0 text-muted-foreground" />}</Button></PopoverTrigger><PopoverContent align="start" className="w-[min(38rem,calc(100vw-2rem))] p-0"><Command shouldFilter={false}><CommandInput value={poQuery} onValueChange={setPoQuery} placeholder="Search any PO number, CTech ID, supplier, SKU..." /><CommandList className="max-h-[min(60vh,24rem)]">{poSearching ? <div className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Searching all purchase orders...</div> : poSearchError ? <div className="px-3 py-4 text-sm text-destructive">{poSearchError}</div> : <><CommandEmpty>{poQuery.trim().length >= 2 ? "No eligible purchase order matched." : "No eligible POs were created in the past 7 days."}</CommandEmpty><CommandGroup heading={poQuery.trim().length >= 2 ? "Search results" : "Past 7 days"}>{(poQuery.trim().length >= 2 ? poSearchResults : props.sourceReferences).map((source) => <CommandItem key={source.id} value={source.id} onSelect={() => selectPurchaseOrder(source)} className="items-start gap-3 py-3"><CheckCircle2 className={`mt-0.5 size-4 shrink-0 ${draft.sourceId === source.id ? "text-primary" : "text-transparent"}`} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{source.label}</span><span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{source.status ? <span className="capitalize">{source.status.replace(/_/g, " ")}</span> : null}{source.warehouseName ? <span>{source.warehouseName}</span> : null}</span></span></CommandItem>)}</CommandGroup></>}</CommandList></Command></PopoverContent></Popover> : <Select value={draft.sourceId} onValueChange={(sourceId) => void props.selectSource(sourceId)}><SelectTrigger className="min-w-0 flex-1"><SelectValue placeholder="Choose source" /></SelectTrigger><SelectContent>{props.sourceReferences.length ? props.sourceReferences.map((source) => <SelectItem key={source.id} value={source.id}>{source.label}{source.remainingUnits ? ` · ${numberLabel(source.remainingUnits)} left` : ""}</SelectItem>) : <SelectItem value="no-sources" disabled>No sources found</SelectItem>}</SelectContent></Select>}{selectedAuditUrl && <Button asChild type="button" size="icon" variant="outline" title="Open warehouse audit"><a href={selectedAuditUrl} target="_blank" rel="noreferrer" aria-label="Open selected warehouse audit"><ExternalLink className="size-4" /></a></Button>}</div>{draft.sourceType === "purchase_order" && <p className="mt-1.5 text-xs text-muted-foreground">Recent POs appear first. Type to search the full purchase-order history.</p>}</Field>}{["extra_items", "manual_skus"].includes(draft.sourceType) && <Field label="Warehouse"><Select value={draft.warehouseId} onValueChange={(warehouseId) => setDraft((current) => ({ ...current, warehouseId }))}><SelectTrigger><SelectValue placeholder="Select warehouse" /></SelectTrigger><SelectContent>{props.physicalWarehouses.map((warehouse) => <SelectItem key={String(warehouse.id || warehouse.name)} value={String(warehouse.id || "")}>{String(warehouse.name || "Warehouse")}{warehouse.code ? ` (${warehouse.code})` : ""}</SelectItem>)}</SelectContent></Select></Field>}<Field label="Session name"><Input value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} placeholder="Friday tool launch" /></Field><Field label="Live channel"><Select value={draft.channel} onValueChange={(channel) => setDraft((current) => ({ ...current, channel, channelAccountId: "", channelEventId: "", tiktokCreatorId: channel === "tiktok_live" && (props.references.tiktokCreators || []).length === 1 ? String(props.references.tiktokCreators?.[0]?.id || "") : "" }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{destinations.map((destination) => <SelectItem key={destination.value} value={destination.value}>{destination.label}</SelectItem>)}</SelectContent></Select></Field><Field label="Seller account / shop"><Select value={draft.channelAccountId || "unassigned"} onValueChange={(channelAccountId) => setDraft((current) => ({ ...current, channelAccountId: channelAccountId === "unassigned" ? "" : channelAccountId }))}><SelectTrigger><SelectValue placeholder="Choose shop" /></SelectTrigger><SelectContent><SelectItem value="unassigned">Select later</SelectItem>{props.selectedAccounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.name}</SelectItem>)}</SelectContent></Select></Field>{draft.channel === "tiktok_live" && <Field label="Streamer showcase"><Select value={draft.tiktokCreatorId || "unassigned"} onValueChange={(tiktokCreatorId) => setDraft((current) => ({ ...current, tiktokCreatorId: tiktokCreatorId === "unassigned" ? "" : tiktokCreatorId }))}><SelectTrigger><SelectValue placeholder="Choose official account" /></SelectTrigger><SelectContent><SelectItem value="unassigned">Select later</SelectItem>{(props.references.tiktokCreators || []).map((creator) => <SelectItem key={creator.id} value={creator.id}>{creator.username ? `@${creator.username}` : creator.label || creator.id}</SelectItem>)}</SelectContent></Select></Field>}<Field label="Scheduled start"><Input type="datetime-local" value={draft.scheduledStartAt} onChange={(event) => setDraft((current) => ({ ...current, scheduledStartAt: event.target.value }))} /></Field><Field label="Scheduled end"><Input type="datetime-local" value={draft.scheduledEndAt} onChange={(event) => setDraft((current) => ({ ...current, scheduledEndAt: event.target.value }))} /></Field><Field label="Time zone"><Input value={draft.scheduleTimeZone} onChange={(event) => setDraft((current) => ({ ...current, scheduleTimeZone: event.target.value }))} placeholder="America/New_York" /></Field>{draft.channel === "ebay_live" && <EbayLiveEventField value={draft.channelEventId} onChange={(channelEventId) => setDraft((current) => ({ ...current, channelEventId }))} />}</div>}
    {draft.channel === "tiktok_live" && draft.channelEventId && <Alert className="border-emerald-500/40 bg-emerald-500/5"><Link2 className="size-4" /><AlertTitle>{props.activeEventSourceLink ? "Link this PO to the broadcast" : "TikTok LIVE will be linked"}</AlertTitle><AlertDescription>Room {draft.channelEventId} will be the exact session identity. {props.activeEventSourceLink ? "No SKU quantities are required now. DataPlus will sync the event's orders, resolve their data-dump SKUs to the confirmed DP Remote ID first, then fall back to UPC, MPN, and supplier SKU. Uncertain lines stay in review." : "DataPlus will not use the title, schedule, or shop alone to assign this broadcast."}</AlertDescription></Alert>}
    {draft.sourceType === "extra_items" && <Alert className="border-blue-500/30 bg-blue-500/5"><ScanBarcode className="size-4" /><AlertTitle>A linked audit will open</AlertTitle><AlertDescription>Creating the session does not add physical inventory; posting the audit remains the stock event.</AlertDescription></Alert>}
    {props.sourceSummary && ["purchase_order", "warehouse_audit", "previous_session"].includes(draft.sourceType) && (props.postEventAllocation ? <Alert className={Number(props.sourceSummary.allocatableUnits || 0) > 0 ? "border-emerald-500/40 bg-emerald-500/5" : "border-amber-500/40 bg-amber-500/5"}><Link2 className="size-4" /><AlertTitle>{numberLabel(props.sourceSummary.allocatableUnits)} of {numberLabel(props.sourceSummary.demandUnits)} sold unit(s) can be allocated automatically</AlertTitle><AlertDescription>DataPlus compared {numberLabel(props.sourceSummary.orderCount)} attributed TikTok order(s) with received, unreserved PO inventory using the confirmed DP Remote ID first, then UPC, MPN, and supplier SKU.{Number(props.sourceSummary.shortageUnits || 0) > 0 ? ` ${numberLabel(props.sourceSummary.shortageUnits)} matched unit(s) are short.` : ""}{Number(props.sourceSummary.exceptionUnits || 0) > 0 ? ` ${numberLabel(props.sourceSummary.exceptionUnits)} unit(s) need identifier review.` : ""}</AlertDescription></Alert> : <Alert className={Number(props.sourceSummary.availableUnits || 0) > 0 ? "border-blue-500/30 bg-blue-500/5" : "border-amber-500/40 bg-amber-500/5"}><Boxes className="size-4" /><AlertTitle>{numberLabel(props.sourceSummary.availableUnits)} unreserved unit(s) available</AlertTitle><AlertDescription>{props.activeEventSourceLink ? `This PO is eligible as the source pool with ${moneyLabel(Number(props.sourceSummary.availableCost || 0))} in inherited PO cost. DataPlus will not reserve all ${numberLabel(props.sourceSummary.availableUnits)} units or ask you to guess quantities while the broadcast is live.${Number(props.sourceSummary.missingCostUnits || 0) > 0 ? ` ${numberLabel(props.sourceSummary.missingCostUnits)} unit(s) are missing a confirmed PO cost.` : ""}` : `${numberLabel(props.sourceSummary.sourceUnits)} source unit(s) were found; ${numberLabel(props.sourceSummary.committedUnits)} are already reserved or sold through other sessions.${Number(props.sourceSummary.exhaustedItems || 0) > 0 ? ` ${numberLabel(props.sourceSummary.exhaustedItems)} fully assigned SKU(s) are omitted below.` : ""}`}</AlertDescription></Alert>)}
    {!props.loadingSource && props.postEventAllocation && (props.draftItems.length > 0 || Boolean(props.sourceReconciliation)) && <Card><CardHeader className="border-b"><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="text-sm">Automatic post-event allocation</CardTitle><CardDescription>These quantities come from the event's imported TikTok orders. They are recalculated from the server when you confirm, so no manual PO line selection is required.</CardDescription></div><Badge variant="outline">{numberLabel(props.sourceSummary?.matchedUnits)} matched</Badge></div></CardHeader><CardContent className="p-0">{props.draftItems.length > 0 ? <MobileTables><Table><TableHeader><TableRow><TableHead>PO item</TableHead><TableHead className="text-right">Sold</TableHead><TableHead className="text-right">Received available</TableHead><TableHead className="text-right">Will allocate</TableHead><TableHead>Status</TableHead></TableRow></TableHeader><TableBody>{props.draftItems.map((item, index) => { const requested = Number(item.requestedQty || 0); const available = Number(item.allocatableQty || 0); const allocated = Math.min(requested, available); const shortage = Math.max(0, requested - allocated); return <TableRow key={String(item.id || `${item.sku}-${index}`)}><TableCell><ItemIdentity item={item} /></TableCell><TableCell className="text-right font-medium tabular-nums">{numberLabel(requested)}</TableCell><TableCell className="text-right tabular-nums">{numberLabel(available)}</TableCell><TableCell className="text-right font-medium tabular-nums">{numberLabel(allocated)}</TableCell><TableCell>{shortage > 0 ? <Badge variant="warning">Short {numberLabel(shortage)}</Badge> : <Badge variant="success">Matched</Badge>}</TableCell></TableRow> })}</TableBody></Table></MobileTables> : <div className="px-5 py-8 text-center text-sm text-muted-foreground">No event order lines matched a received SKU on this PO.</div>}{props.sourceReconciliation && (Number(props.sourceReconciliation.unmatchedLines || 0) > 0 || Number(props.sourceReconciliation.ambiguousLines || 0) > 0) && <div className="grid gap-3 border-t p-4"><div><p className="text-sm font-medium">Needs review after linking</p><p className="text-xs text-muted-foreground">Exceptions stay unallocated; they do not get forced onto the wrong PO SKU.</p></div>{[...(props.sourceReconciliation.unmatched || []), ...(props.sourceReconciliation.ambiguous || [])].slice(0, 20).map((row, index) => <div key={`${row.orderId}-${row.lineIndex}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"><span><span className="font-mono text-xs text-primary">{row.sku || "Unknown SKU"}</span>{row.title ? ` · ${row.title}` : ""}</span><span className="flex items-center gap-2"><Badge variant="warning">{row.candidateSkus?.length ? "Ambiguous" : "No PO match"}</Badge><span className="tabular-nums">x{numberLabel(row.quantity)}</span></span></div>)}</div>}</CardContent></Card>}
    {draft.sourceType === "manual_skus" && <div className="grid gap-2"><Label htmlFor="live-manual-search">Add catalog SKUs</Label><div className="relative"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input id="live-manual-search" className="pl-9" value={props.manualQuery} onChange={(event) => props.setManualQuery(event.target.value)} placeholder="Search SKU, UPC, MPN, or title" />{props.manualSearching && <Loader2 className="absolute right-3 top-2.5 size-4 animate-spin text-muted-foreground" />}</div>{props.manualResults.length > 0 && <div className="divide-y rounded-md border">{props.manualResults.map((product) => <button type="button" key={product.id || product.sku} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted" onClick={() => props.addManualProduct(product)}>{product.image ? <img src={product.image} alt="" className="size-9 rounded border object-contain" /> : <span className="grid size-9 place-items-center rounded border bg-muted"><Boxes className="size-4" /></span>}<span className="min-w-0 flex-1"><span className="block font-mono text-xs text-primary">{product.sku}</span><span className="block truncate text-sm font-medium">{product.title || product.sku}</span></span><Badge variant="outline">{numberLabel(product.qty)} available</Badge></button>)}</div>}</div>}
    {props.loadingSource && <div className="flex min-h-32 items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {props.postEventAllocation ? "Matching TikTok event orders to this PO..." : "Loading source inventory..."}</div>}
    {!props.loadingSource && props.sourceError && <Alert variant="destructive"><AlertCircle className="size-4" /><AlertTitle>{draft.sourceType === "purchase_order" ? "PO matching did not finish" : "Inventory source did not load"}</AlertTitle><AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"><span>{props.sourceError}</span><Button type="button" size="sm" variant="outline" disabled={!draft.sourceId} onClick={() => void props.selectSource(draft.sourceType === "purchase_order" ? draft.sourceIds : draft.sourceId)}><RefreshCw className="size-4" /> Retry</Button></AlertDescription></Alert>}
    {!props.loadingSource && !props.postEventAllocation && !props.activeEventSourceLink && props.draftItems.length > 0 && <Card><CardHeader className="border-b"><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle className="text-sm">Inventory allocation</CardTitle><CardDescription>Quantities are rechecked when the session is saved.</CardDescription></div><div className="flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" onClick={() => props.setDraftItems((current) => current.map((item) => ({ ...item, selected: true, requestedQty: item.requestedQty > 0 ? item.requestedQty : Number(item.allocatableQty ?? item.sourceAvailableQty ?? 0) })))}>Select all</Button><Button size="sm" variant="ghost" onClick={() => props.setDraftItems((current) => current.map((item) => ({ ...item, selected: false, requestedQty: 0 })))}>Clear</Button><Badge variant="outline">{numberLabel(props.draftItems.filter((item) => item.selected !== false).reduce((sum, item) => sum + Number(item.requestedQty || 0), 0))} requested</Badge></div></div></CardHeader><CardContent className="p-0"><MobileTables><Table><TableHeader><TableRow><TableHead className="w-12">Use</TableHead><TableHead>Item</TableHead><TableHead className="text-right">Source</TableHead><TableHead className="text-right">In sessions</TableHead><TableHead className="text-right">Available</TableHead><TableHead className="w-28">Reserve</TableHead><TableHead className="text-right">Cost</TableHead><TableHead className="text-right">Suggested</TableHead><TableHead className="w-32">{draft.channel === "tiktok_live" ? "Starting bid" : "Sale price"}</TableHead>{draft.sourceType === "manual_skus" && <TableHead className="w-14" />}</TableRow></TableHeader><TableBody>{props.draftItems.map((item, index) => { const selected = item.selected !== false; const suggested = suggestedLivePrice(item.unitCost); return <TableRow key={String(item.id || `${item.sku}-${index}`)} className={selected ? "bg-blue-500/5" : "opacity-70"}><TableCell><Checkbox checked={selected} onCheckedChange={(checked) => props.setDraftItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, selected: checked === true, requestedQty: checked === true ? (row.requestedQty > 0 ? row.requestedQty : Number(row.allocatableQty ?? row.sourceAvailableQty ?? 0)) : 0 } : row))} aria-label={`Use ${item.sku || item.title || "item"}`} /></TableCell><TableCell><ItemIdentity item={item} /></TableCell><TableCell className="text-right tabular-nums">{numberLabel(item.sourceAvailableQty)}</TableCell><TableCell className="text-right tabular-nums text-muted-foreground">{numberLabel(item.sourceCommittedQty)}</TableCell><TableCell className="text-right font-medium tabular-nums">{numberLabel(item.allocatableQty ?? item.sourceAvailableQty)}</TableCell><TableCell><Input type="number" min={0} max={Number(item.allocatableQty ?? item.sourceAvailableQty ?? 0)} step={1} value={item.requestedQty} disabled={!selected} onChange={(event) => props.setDraftItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, requestedQty: Math.max(0, Math.min(Number(row.allocatableQty ?? row.sourceAvailableQty ?? 0), Number(event.target.value || 0))) } : row))} /></TableCell><TableCell className="text-right font-medium">{moneyLabel(Number(item.unitCost || 0))}</TableCell><TableCell className="text-right"><button type="button" className="font-medium text-emerald-700 hover:underline dark:text-emerald-300" onClick={() => props.setDraftItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, salePrice: suggested } : row))} title="Use suggested price">{moneyLabel(suggested)}</button><p className="text-[11px] text-muted-foreground">20%+ markup</p></TableCell><TableCell><Input type="number" min={0.01} step={0.01} value={Number(item.salePrice || 1)} disabled={!selected} onChange={(event) => props.setDraftItems((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, salePrice: Math.max(0.01, Number(event.target.value || 1)) } : row))} /></TableCell>{draft.sourceType === "manual_skus" && <TableCell><Button size="icon" variant="ghost" onClick={() => props.setDraftItems((current) => current.filter((_, rowIndex) => rowIndex !== index))} aria-label={`Remove ${item.sku}`}><Trash2 className="size-4" /></Button></TableCell>}</TableRow> })}</TableBody></Table></MobileTables></CardContent></Card>}
    <Field label="Notes"><Textarea value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional launch, handling, or sourcing notes" /></Field>
  </div></div><DialogFooter className="border-t px-6 py-4"><Button variant="outline" disabled={props.creating} onClick={() => props.onOpenChange(false)}>Cancel</Button><Button disabled={props.creating || props.loadingReferences || props.loadingSource || missingSource || missingItems} onClick={() => void props.create()}>{props.creating ? <Loader2 className="size-4 animate-spin" /> : draft.sourceType === "extra_items" ? <ScanBarcode className="size-4" /> : props.postEventAllocation || props.activeEventSourceLink ? <Link2 className="size-4" /> : <PackagePlus className="size-4" />} {draft.sourceType === "extra_items" ? "Create and scan" : props.activeEventSourceLink ? "Link PO to live" : props.postEventAllocation ? "Link PO and reconcile" : draft.channel === "tiktok_live" ? "Create and review products" : "Create session"}</Button></DialogFooter></DialogContent></Dialog>
}
