import { useEffect, useState } from "react"
import { CheckCircle2, Download, Link2, Loader2, RefreshCw, Search, X } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

type MasterMember = {
  productId: string
  existingProductSku: string
  title: string
  supplier: string
  supplierSku: string
  mfrPartNumber: string
  barcode: string
  uom: string
  uomQty: number | null
  cost: number | null
  supplierStock: number | null
  active: boolean
  matchBasis: string
  membershipStatus: string
  primary: boolean
}
type MasterCandidate = {
  reviewId: string
  status: "pending" | "approved" | "rejected"
  matchBasis: string
  candidateMasterSku: string
  sku: string
  title: string
  supplier: string
  supplierSku: string
  mfrPartNumber: string
  barcode: string
  uom: string
  uomQty: number | null
  cost: number | null
  qty: number | null
}

type MerchantSkuMapping = {
  shadowId: string
  accountId: string
  channelKey: string
  channel: string
  accountLabel: string
  accountStatus: string
  merchantSku: string
  remoteIds: Record<string, string>
  status: "draft" | "mapped" | "live" | "inactive" | "needs_review"
  mappingSource: string
  detectedExisting?: boolean
  saved: boolean
  exportField: string
  updatedAt: string
}

type MasterProductData = {
  assigned: boolean
  product: { productId: string; sku: string; supplier: string; supplierSku: string }
  master: null | { masterId: string; masterSku: string; status: string; createdAt: string }
  members: MasterMember[]
  candidates: MasterCandidate[]
  channelMappings: MerchantSkuMapping[]
  exportFields: Record<string, string>
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || "Request failed.")
  return data as T
}

function money(value: number | null) {
  return value === null || !Number.isFinite(value) ? "-" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value)
}

function quantity(value: number | null) {
  return value === null || !Number.isFinite(value) ? "-" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value)
}

function matchLabel(value: string) {
  if (value === "exact-upc") return "Exact UPC / GTIN"
  if (value === "exact-sku-alias") return "Exact SKU / alias"
  if (value === "normalized-mpn-review") return "Normalized MPN (review)"
  if (value === "original-product") return "Original catalog product"
  if (value === "backfill-original") return "Backfilled catalog product"
  return value.replace(/[-_]/g, " ")
}

function remoteIdentity(ids: Record<string, string>) {
  return Object.entries(ids || {}).filter(([, value]) => value).map(([key, value]) => `${key}: ${value}`).join(" · ") || "No remote ID detected"
}

function MerchantSkuCard({ sku, mapping, onSaved }: { sku: string; mapping: MerchantSkuMapping; onSaved: (data: MasterProductData) => void }) {
  const [merchantSku, setMerchantSku] = useState(mapping.merchantSku)
  const [status, setStatus] = useState(mapping.status)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setMerchantSku(mapping.merchantSku)
    setStatus(mapping.status)
  }, [mapping.merchantSku, mapping.status])

  const save = async () => {
    setSaving(true)
    try {
      const result = await request<MasterProductData>(`/api/catalog/master-products/${encodeURIComponent(sku)}/merchant-skus/${encodeURIComponent(mapping.accountId)}`, {
        method: "PUT",
        body: JSON.stringify({
          shadowId: mapping.shadowId,
          merchantSku,
          status,
          remoteIds: mapping.remoteIds,
          mappingSource: mapping.mappingSource,
        }),
      })
      onSaved(result)
      toast.success(`${mapping.channel} Merchant SKU mapped locally.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save the Merchant SKU mapping.")
    } finally {
      setSaving(false)
    }
  }

  return <Card>
    <CardHeader className="gap-2 border-b pb-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <CardTitle className="text-sm">{mapping.channel}</CardTitle>
        <CardDescription className="break-words">{mapping.accountLabel}</CardDescription>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge variant={mapping.accountStatus === "active" ? "success" : "outline"}>{mapping.accountStatus}</Badge>
        <Badge variant={mapping.saved ? "secondary" : mapping.detectedExisting ? "warning" : "outline"}>{mapping.saved ? "Mapped" : mapping.detectedExisting ? "Existing listing detected" : "New listing default"}</Badge>
      </div>
    </CardHeader>
    <CardContent className="grid gap-4 pt-4">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_180px_auto] md:items-end">
        <div className="grid gap-1.5">
          <Label htmlFor={`merchant-sku-${mapping.accountId}`}>Merchant SKU</Label>
          <Input id={`merchant-sku-${mapping.accountId}`} value={merchantSku} onChange={(event) => setMerchantSku(event.target.value)} placeholder="Channel-facing SKU" />
        </div>
        <div className="grid gap-1.5">
          <Label>Mapping status</Label>
          <Select value={status} onValueChange={(value) => setStatus(value as MerchantSkuMapping["status"])}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="mapped">Mapped</SelectItem>
              <SelectItem value="live">Live</SelectItem>
              <SelectItem value="needs_review">Needs review</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button onClick={() => void save()} disabled={saving || !merchantSku.trim()}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Save mapping
        </Button>
      </div>
      <div className="grid gap-2 rounded-md border bg-muted/20 p-3 text-xs sm:grid-cols-2">
        <div className="min-w-0"><span className="font-medium">Remote identity</span><p className="mt-1 break-all text-muted-foreground">{remoteIdentity(mapping.remoteIds)}</p></div>
        <div className="min-w-0"><span className="font-medium">Export field</span><p className="mt-1 break-all font-mono text-muted-foreground">{mapping.exportField || "Assigned after save"}</p></div>
      </div>
    </CardContent>
  </Card>
}

export function MasterProductPanel({ sku, active, onMasterSkuChange }: { sku: string; active: boolean; onMasterSkuChange: (sku: string) => void }) {
  const [data, setData] = useState<MasterProductData | null>(null)
  const [loading, setLoading] = useState(false)
  const [working, setWorking] = useState("")
  const endpoint = `/api/catalog/master-products/${encodeURIComponent(sku)}`

  const load = async () => {
    setLoading(true)
    try {
      const result = await request<MasterProductData>(endpoint)
      setData(result)
      onMasterSkuChange(result.master?.masterSku || "")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load the master product identity.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (active) void load()
  }, [active, sku])

  const createMaster = async () => {
    setWorking("ensure")
    try {
      const result = await request<MasterProductData>(`${endpoint}/ensure`, { method: "POST", body: "{}" })
      setData(result)
      onMasterSkuChange(result.master?.masterSku || "")
      toast.success(`Created master SKU ${result.master?.masterSku}. Existing SKUs and orders were not changed.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to create the master identity.")
    } finally {
      setWorking("")
    }
  }

  const scan = async () => {
    setWorking("scan")
    try {
      const result = await request<MasterProductData>(`${endpoint}/candidates/scan`, { method: "POST", body: "{}" })
      setData(result)
      toast.success(`Identity scan complete. ${result.candidates.filter((candidate) => candidate.status === "pending").length} candidate(s) need review.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to scan for duplicate products.")
    } finally {
      setWorking("")
    }
  }

  const review = async (candidate: MasterCandidate, status: "approved" | "rejected") => {
    if (status === "approved" && !window.confirm(`Merge ${candidate.sku} under ${data?.master?.masterSku}? The original SKU and order history remain unchanged.`)) return
    setWorking(candidate.reviewId)
    try {
      const result = await request<MasterProductData>(`${endpoint}/candidates/${encodeURIComponent(candidate.reviewId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      })
      setData(result)
      toast.success(status === "approved" ? `${candidate.sku} is now a member of ${result.master?.masterSku}.` : `${candidate.sku} was rejected as a duplicate.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to review this candidate.")
    } finally {
      setWorking("")
    }
  }

  if (!active) return null
  if (loading && !data) return <div className="grid gap-3"><Skeleton className="h-24" /><Skeleton className="h-48" /><Skeleton className="h-48" /></div>
  if (!data) return <Alert variant="destructive"><AlertTitle>Master identity unavailable</AlertTitle><AlertDescription>Refresh the product and try again.</AlertDescription></Alert>

  if (!data.assigned) return <div className="grid gap-4">
    <Alert>
      <Link2 className="size-4" />
      <AlertTitle>No DP master identity yet</AlertTitle>
      <AlertDescription>Create an additive master ID for this product. This does not rename the existing SKU, rewrite orders, or publish anything to a marketplace.</AlertDescription>
    </Alert>
    <Card>
      <CardHeader><CardTitle className="text-sm">Current catalog identity</CardTitle><CardDescription>{data.product.sku} remains the original product SKU and supplier reference.</CardDescription></CardHeader>
      <CardContent><Button onClick={() => void createMaster()} disabled={working === "ensure"}>{working === "ensure" && <Loader2 className="size-4 animate-spin" />} Create DP master ID</Button></CardContent>
    </Card>
  </div>

  const pending = data.candidates.filter((candidate) => candidate.status === "pending")
  return <div className="grid gap-4">
    <Alert>
      <Link2 className="size-4" />
      <AlertTitle>{data.master?.masterSku} is the channel-neutral product identity</AlertTitle>
      <AlertDescription>Supplier SKUs remain searchable and order history is unchanged. Marketplace-facing Merchant SKUs are mapped per company and account below; saving here makes no remote marketplace update.</AlertDescription>
    </Alert>

    <Card>
      <CardHeader className="gap-3 border-b sm:flex-row sm:items-start sm:justify-between">
        <div><CardTitle className="text-base">Master product members</CardTitle><CardDescription>Every existing product record consolidated under this DP master SKU.</CardDescription></div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary" className="font-mono">{data.master?.masterSku}</Badge>
          <Button size="sm" variant="outline" onClick={() => void scan()} disabled={working === "scan"}>{working === "scan" ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Find matching SKUs</Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Existing product SKU</TableHead><TableHead>Supplier</TableHead><TableHead>Supplier SKU</TableHead><TableHead>MPN</TableHead><TableHead>UPC</TableHead><TableHead>Cost</TableHead><TableHead>Supplier stock</TableHead><TableHead>UOM</TableHead><TableHead>Basis</TableHead></TableRow></TableHeader>
            <TableBody>{data.members.map((member) => <TableRow key={member.productId}>
              <TableCell><span className="font-mono text-xs font-semibold">{member.existingProductSku}</span>{member.primary && <Badge variant="outline" className="ml-2">Primary</Badge>}</TableCell>
              <TableCell>{member.supplier || "-"}</TableCell>
              <TableCell className="font-mono text-xs">{member.supplierSku || "-"}</TableCell>
              <TableCell className="font-mono text-xs">{member.mfrPartNumber || "-"}</TableCell>
              <TableCell className="font-mono text-xs">{member.barcode || "-"}</TableCell>
              <TableCell>{money(member.cost)}</TableCell>
              <TableCell>{quantity(member.supplierStock)}</TableCell>
              <TableCell>{member.uomQty && member.uomQty !== 1 ? `${member.uomQty} ${member.uom || ""}` : member.uom || "Each"}</TableCell>
              <TableCell><Badge variant="outline">{matchLabel(member.matchBasis)}</Badge></TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>

    <Card>
      <CardHeader className="border-b"><CardTitle className="text-base">Merge review</CardTitle><CardDescription>UPC and exact SKU evidence are strong candidates. Formatting-normalized MPN matches always require approval; brand is never used to merge.</CardDescription></CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Candidate SKU</TableHead><TableHead>Supplier</TableHead><TableHead>Match basis</TableHead><TableHead>MPN / UPC</TableHead><TableHead>UOM</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Review</TableHead></TableRow></TableHeader>
            <TableBody>{data.candidates.map((candidate) => <TableRow key={candidate.reviewId} className={candidate.status === "pending" ? "bg-amber-500/5" : ""}>
              <TableCell><p className="font-mono text-xs font-semibold">{candidate.sku}</p><p className="max-w-64 truncate text-xs text-muted-foreground">{candidate.title}</p>{candidate.candidateMasterSku && <p className="text-xs text-muted-foreground">Current master {candidate.candidateMasterSku}</p>}</TableCell>
              <TableCell>{candidate.supplier || "-"}<p className="font-mono text-xs text-muted-foreground">{candidate.supplierSku}</p></TableCell>
              <TableCell><Badge variant={candidate.matchBasis === "normalized-mpn-review" ? "warning" : "success"}>{matchLabel(candidate.matchBasis)}</Badge></TableCell>
              <TableCell><p className="font-mono text-xs">{candidate.mfrPartNumber || "-"}</p><p className="font-mono text-xs text-muted-foreground">{candidate.barcode || "-"}</p></TableCell>
              <TableCell>{candidate.uomQty && candidate.uomQty !== 1 ? `${candidate.uomQty} ${candidate.uom || ""}` : candidate.uom || "Each"}</TableCell>
              <TableCell><Badge variant={candidate.status === "approved" ? "success" : candidate.status === "rejected" ? "outline" : "warning"}>{candidate.status}</Badge></TableCell>
              <TableCell className="text-right">{candidate.status === "pending" && <div className="flex justify-end gap-1"><Button size="icon-sm" variant="outline" title="Approve merge" disabled={working === candidate.reviewId} onClick={() => void review(candidate, "approved")}><CheckCircle2 /></Button><Button size="icon-sm" variant="outline" title="Reject match" disabled={working === candidate.reviewId} onClick={() => void review(candidate, "rejected")}><X /></Button></div>}</TableCell>
            </TableRow>)}{!data.candidates.length && <TableRow><TableCell colSpan={7} className="h-24 text-center text-muted-foreground">Run Find matching SKUs to build the review queue.</TableCell></TableRow>}</TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>

    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="font-semibold">Merchant SKU shadows</h3><p className="text-sm text-muted-foreground">One local listing identity per channel account. Multiple accounts stay separate even when they sell the same master product.</p></div>
      <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" asChild><a href={`${endpoint}/merchant-skus.csv`}><Download className="size-4" /> Wide CSV</a></Button><Button size="sm" variant="outline" asChild><a href={`${endpoint}/merchant-skus.csv?format=normalized`}><Download className="size-4" /> Multi-account CSV</a></Button><Button size="icon-sm" variant="ghost" title="Refresh mappings" onClick={() => void load()} disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw />}</Button></div>
    </div>
    <div className="grid gap-3">{data.channelMappings.map((mapping) => <MerchantSkuCard key={`${mapping.accountId}-${mapping.shadowId || "new"}`} sku={sku} mapping={mapping} onSaved={setData} />)}{!data.channelMappings.length && <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">No connected channel accounts are available to map.</p>}</div>
    {pending.length > 0 && <p className="text-xs text-muted-foreground">{pending.length} possible duplicate{pending.length === 1 ? "" : "s"} still require review.</p>}
  </div>
}
