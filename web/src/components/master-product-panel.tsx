import { useEffect, useId, useState } from "react"
import { CheckCircle2, Download, Link2, Loader2, Search, X } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export type ProductSupplierGroup = { sku: string; members: MasterMember[] }
type MasterMember = {
  productId: string
  existingProductSku: string
  title: string
  supplier: string
  supplierCode: string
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

export type MerchantSkuMapping = {
  shadowId: string
  accountId: string
  channelKey: string
  channel: string
  accountLabel: string
  accountStatus: string
  merchantSku: string
  remoteIds: Record<string, string>
  unitsPerPack?: number | null
  status: "draft" | "mapped" | "live" | "inactive" | "needs_review"
  mappingSource: string
  verifiedAt?: string
  sourceProductId?: string
  detectedExisting?: boolean
  saved: boolean
  exportField: string
  updatedAt: string
}

export type MasterProductData = {
  assigned: boolean
  product: { productId: string; sku: string; supplier: string; supplierSku: string }
  master: null | { masterId: string; masterSku: string; status: string; createdAt: string }
  members: MasterMember[]
  candidates: MasterCandidate[]
  channelMappings: MerchantSkuMapping[]
  exportFields: Record<string, string>
}

export async function requestCatalogGroup<T>(path: string, options: RequestInit = {}): Promise<T> {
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

export function MerchantSkuCard({ sku, mapping, onSaved }: { sku: string; mapping: MerchantSkuMapping; onSaved: (data: MasterProductData) => void }) {
  const inputId = useId()
  const isTemu = mapping.channelKey === "temu"
  const [merchantSku, setMerchantSku] = useState(mapping.merchantSku)
  const [status, setStatus] = useState(mapping.status)
  const [saving, setSaving] = useState(false)
  const [units, setUnits] = useState(String(mapping.unitsPerPack ?? ""))

  useEffect(() => {
    setMerchantSku(mapping.merchantSku)
    setStatus(mapping.status)
    setUnits(String(mapping.unitsPerPack ?? ""))
  }, [mapping.merchantSku, mapping.status, mapping.unitsPerPack])

  const save = async () => {
    setSaving(true)
    try {
      const result = await requestCatalogGroup<MasterProductData>(`/api/catalog/master-products/${encodeURIComponent(sku)}/merchant-skus/${encodeURIComponent(mapping.accountId)}`, {
        method: "PUT",
        body: JSON.stringify({
          shadowId: mapping.shadowId,
          merchantSku,
          status,
          remoteIds: mapping.remoteIds,
          mappingSource: merchantSku.trim() === mapping.merchantSku ? mapping.mappingSource : "manual",
          sourceProductId: mapping.sourceProductId,
          ...(isTemu ? { unitsPerPack: units } : {}),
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
        <CardTitle className="text-sm">Merchant SKU mapping</CardTitle>
        <CardDescription className="break-words">{mapping.accountLabel}</CardDescription>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge variant={mapping.accountStatus === "active" ? "success" : "outline"}>{mapping.accountStatus}</Badge>
        <Badge variant={mapping.saved ? "secondary" : mapping.detectedExisting || mapping.mappingSource === "conflicting-listings" ? "warning" : "outline"}>{mapping.saved ? "Mapped" : mapping.detectedExisting ? "Existing listing detected" : mapping.mappingSource === "conflicting-listings" ? "Multiple listings found" : "New listing default"}</Badge>
      </div>
    </CardHeader>
    <CardContent className="grid gap-4 pt-4">
      {mapping.mappingSource === "conflicting-listings" && <p className="text-sm text-muted-foreground">This account has multiple listings for this product. Verify the Merchant SKU before saving a mapping.</p>}
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_180px_auto] md:items-end">
        <div className="grid gap-1.5">
          <Label htmlFor={inputId}>Merchant SKU</Label>
          <Input id={inputId} value={merchantSku} onChange={(event) => setMerchantSku(event.target.value)} placeholder="Channel-facing SKU" />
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
      {isTemu && <div className="grid max-w-44 gap-1.5">
        <Label htmlFor={`${inputId}-units`}>Units per sale</Label>
        <Input id={`${inputId}-units`} type="number" min={1} step={1} value={units} onChange={event => setUnits(event.target.value)} />
      </div>}
      <div className="grid gap-2 rounded-md border bg-muted/20 p-3 text-xs sm:grid-cols-2">
        <div className="min-w-0"><span className="font-medium">Remote identity</span><p className="mt-1 break-all text-muted-foreground">{remoteIdentity(mapping.remoteIds)}</p></div>
        <div className="min-w-0"><span className="font-medium">Export field</span><p className="mt-1 break-all font-mono text-muted-foreground">{mapping.exportField || "Assigned after save"}</p></div>
      </div>
    </CardContent>
  </Card>
}

function AddTemuVariant({ sku, accountId, onSaved }: {
  sku: string; accountId: string; onSaved: (data: MasterProductData) => void
}) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const id = useId()

  return <Dialog open={open} onOpenChange={value => { if (!saving) setOpen(value) }}>
    <DialogTrigger asChild><Button size="sm" variant="outline">Add listing variant</Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Add a Temu listing variant</DialogTitle>
        <DialogDescription>Save the existing Temu variant to this shop in DataPlus.</DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" onSubmit={async event => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        setSaving(true)
        try {
          const mapped = await requestCatalogGroup<MasterProductData>(`/api/catalog/master-products/${encodeURIComponent(sku)}/merchant-skus/${encodeURIComponent(accountId)}`, {
            method: "PUT",
            body: JSON.stringify({
              addVariant: true,
              merchantSku: values.get("merchantSku"),
              unitsPerPack: values.get("unitsPerPack"),
              remoteIds: { productId: values.get("goodsId"), sellerSkuId: values.get("skuId") },
              status: "mapped",
            }),
          })
          onSaved(mapped)
          setOpen(false)
          toast.success("Temu listing variant saved in DataPlus.")
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Unable to save the Temu listing variant.")
        } finally {
          setSaving(false)
        }
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5"><Label htmlFor={`${id}-merchant`}>Merchant SKU</Label><Input id={`${id}-merchant`} name="merchantSku" required maxLength={160} /></div>
          <div className="grid gap-1.5"><Label htmlFor={`${id}-units`}>Units per sale</Label><Input id={`${id}-units`} name="unitsPerPack" type="number" min={1} step={1} required /></div>
          <div className="grid gap-1.5"><Label htmlFor={`${id}-goods`}>Temu goods ID</Label><Input id={`${id}-goods`} name="goodsId" inputMode="numeric" pattern="[0-9]+" maxLength={32} required /></div>
          <div className="grid gap-1.5"><Label htmlFor={`${id}-sku`}>Temu SKU ID</Label><Input id={`${id}-sku`} name="skuId" inputMode="numeric" pattern="[0-9]+" maxLength={32} required /></div>
        </div>
        <DialogFooter><Button type="submit" disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />}Save variant</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}

export function ChannelMerchantSkus({ sku, channelId, accountId, data, onSaved, canAddVariant = false }: {
  sku: string; channelId: string; accountId?: string; data: MasterProductData | null; onSaved: (data: MasterProductData) => void; canAddVariant?: boolean
}) {
  const mappings = (data?.channelMappings || []).filter((mapping) => mapping.accountId === (accountId || channelId))
  if (!mappings.length) return null
  const exportUrl = `/api/catalog/master-products/${encodeURIComponent(sku)}/merchant-skus.csv`
  return <Collapsible className="grid min-w-0 gap-3">
    <div className="flex flex-wrap items-center gap-2">
      <CollapsibleTrigger asChild><Button size="sm" variant="outline"><Link2 className="size-4" /> Manage Merchant SKU mapping</Button></CollapsibleTrigger>
      {canAddVariant && accountId && <AddTemuVariant sku={sku} accountId={accountId} onSaved={onSaved} />}
    </div>
    <CollapsibleContent className="grid gap-3 data-[state=closed]:hidden">
      {mappings.map((mapping) => <MerchantSkuCard key={`${mapping.accountId}-${mapping.shadowId}`} sku={sku} mapping={mapping} onSaved={onSaved} />)}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" asChild><a href={exportUrl}><Download className="size-4" /> Product CSV</a></Button>
        <Button size="sm" variant="outline" asChild><a href={`${exportUrl}?format=normalized`}><Download className="size-4" /> Merchant SKUs by account</a></Button>
      </div>
    </CollapsibleContent>
  </Collapsible>
}

export function GroupedSuppliers({ group, action, showSupplierCodes = false }: { group: ProductSupplierGroup; action?: React.ReactNode; showSupplierCodes?: boolean }) {
  const suppliers = new Set(group.members.map((member) => member.supplier.trim().toLowerCase()).filter(Boolean))
  const pack = (member: MasterMember) => [member.uom, member.uomQty].filter(value => value != null && value !== "").join(" · ") || "—"
  return <Card className="min-w-0">
    <CardHeader className="gap-3 border-b sm:flex-row sm:items-center sm:justify-between">
      <div><CardTitle className="text-base">Suppliers</CardTitle><CardDescription>{suppliers.size} supplier{suppliers.size === 1 ? "" : "s"}</CardDescription></div>
      {action}
    </CardHeader>
    <CardContent className="p-0">
      <ul className="divide-y md:hidden">
        {group.members.map((member) => <li key={member.productId} className="grid gap-2 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2"><span className="min-w-0 break-words text-sm font-medium">{member.supplier || "Unknown supplier"}</span>{!member.active && <Badge variant="outline">Inactive</Badge>}</div>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div><dt className="text-muted-foreground">Supplier SKU</dt><dd className="break-all font-mono">{member.supplierSku || "—"}</dd></div>
            <div><dt className="text-muted-foreground">Product SKU</dt><dd className="break-all font-mono">{member.existingProductSku || "—"}</dd></div>
            {showSupplierCodes && member.supplierCode && <div><dt className="text-muted-foreground">Supplier code</dt><dd className="break-all font-mono">{member.supplierCode}</dd></div>}
            <div><dt className="text-muted-foreground">Pack</dt><dd>{pack(member)}</dd></div>
            <div><dt className="text-muted-foreground">Supplier stock</dt><dd>{quantity(member.supplierStock)}</dd></div>
            <div><dt className="text-muted-foreground">Cost</dt><dd>{money(member.cost)}</dd></div>
          </dl>
        </li>)}
      </ul>
      <div className="hidden md:block">
        <Table>
          <TableHeader><TableRow><TableHead>Supplier</TableHead><TableHead>Supplier SKU</TableHead><TableHead>Product SKU</TableHead><TableHead>Pack</TableHead><TableHead className="text-right">Cost</TableHead><TableHead className="text-right">Supplier stock</TableHead></TableRow></TableHeader>
          <TableBody>{group.members.map((member) => <TableRow key={member.productId}>
            <TableCell className="whitespace-normal">
              <span className="font-medium">{member.supplier || "Unknown supplier"}</span>{!member.active && <Badge variant="outline" className="ml-2">Inactive</Badge>}
              {showSupplierCodes && member.supplierCode && <p className="break-all text-xs text-muted-foreground">Supplier code {member.supplierCode}</p>}
            </TableCell>
            <TableCell className="font-mono text-xs">{member.supplierSku || "—"}</TableCell>
            <TableCell className="font-mono text-xs">{member.existingProductSku || "—"}</TableCell>
            <TableCell>{pack(member)}</TableCell>
            <TableCell className="text-right tabular-nums">{money(member.cost)}</TableCell>
            <TableCell className="text-right tabular-nums">{quantity(member.supplierStock)}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </div>
    </CardContent>
  </Card>
}

export function SupplierGroupReview({ sku, onGroupChanged, sourceReview }: { sku: string; onGroupChanged: () => void; sourceReview?: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<MasterProductData | null>(null)
  const [loadError, setLoadError] = useState("")
  const [working, setWorking] = useState("")
  const endpoint = `/api/catalog/master-products/${encodeURIComponent(sku)}`

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setLoadError("")
    requestCatalogGroup<MasterProductData>(endpoint, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(error => { if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "Unable to load supplier matches.") })
    return () => controller.abort()
  }, [open, endpoint])

  const createGroup = async () => {
    setWorking("create")
    try {
      const result = await requestCatalogGroup<MasterProductData>(`${endpoint}/ensure`, { method: "POST", body: "{}" })
      setData(result)
      onGroupChanged()
      toast.success("Supplier group created.")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to create the supplier group.")
    } finally {
      setWorking("")
    }
  }

  const scan = async () => {
    setWorking("scan")
    try {
      const result = await requestCatalogGroup<MasterProductData>(`${endpoint}/candidates/scan`, { method: "POST", body: "{}" })
      setData(result)
      if (!data?.assigned && result.assigned) onGroupChanged()
      toast.success(`Found ${result.candidates.filter((candidate) => candidate.status === "pending").length} supplier matches to review.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to scan for duplicate products.")
    } finally {
      setWorking("")
    }
  }

  const review = async (candidate: MasterCandidate, status: "approved" | "rejected") => {
    if (status === "approved" && !window.confirm(`Add ${candidate.sku} from ${candidate.supplier || "this supplier"} to this product’s supplier group?`)) return
    setWorking(candidate.reviewId)
    try {
      const result = await requestCatalogGroup<MasterProductData>(`${endpoint}/candidates/${encodeURIComponent(candidate.reviewId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      })
      setData(result)
      if (status === "approved") onGroupChanged()
      toast.success(status === "approved" ? `Added ${candidate.sku} to Suppliers.` : "Supplier match dismissed.")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to review this candidate.")
    } finally {
      setWorking("")
    }
  }

  return <Collapsible open={open} onOpenChange={setOpen} className="grid min-w-0 gap-3">
    <CollapsibleTrigger asChild><Button size="sm" variant="outline" className="w-fit"><Search className="size-4" /> Review supplier matches</Button></CollapsibleTrigger>
    <CollapsibleContent className="grid min-w-0 gap-4 data-[state=closed]:hidden">
      {loadError ? <Alert variant="destructive"><AlertTitle>Supplier matches unavailable</AlertTitle><AlertDescription>{loadError}</AlertDescription></Alert> : !data ? <Skeleton className="h-20" /> : <Card className="min-w-0">
      <CardHeader className="gap-3 border-b sm:flex-row sm:items-center sm:justify-between">
        <div><CardTitle className="text-base">Possible supplier matches</CardTitle><CardDescription>Check the identifiers and selling pack before adding a supplier.</CardDescription></div>
        <div className="flex flex-wrap gap-2">
          {!data.assigned && <Button size="sm" variant="outline" onClick={() => void createGroup()} disabled={Boolean(working)}>{working === "create" && <Loader2 className="size-4 animate-spin" />} Create supplier group</Button>}
          <Button size="sm" variant="outline" onClick={() => void scan()} disabled={Boolean(working)}>{working === "scan" ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Find matching SKUs</Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Candidate SKU</TableHead><TableHead>Supplier</TableHead><TableHead>Match basis</TableHead><TableHead>MPN / UPC</TableHead><TableHead>UOM</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Review</TableHead></TableRow></TableHeader>
            <TableBody>{data.candidates.map((candidate) => <TableRow key={candidate.reviewId} className={candidate.status === "pending" ? "bg-amber-500/5" : ""}>
              <TableCell><p className="font-mono text-xs font-semibold">{candidate.sku}</p><p className="max-w-64 truncate text-xs text-muted-foreground">{candidate.title}</p></TableCell>
              <TableCell>{candidate.supplier || "-"}<p className="font-mono text-xs text-muted-foreground">{candidate.supplierSku}</p></TableCell>
              <TableCell><Badge variant={candidate.matchBasis === "normalized-mpn-review" ? "warning" : "success"}>{matchLabel(candidate.matchBasis)}</Badge></TableCell>
              <TableCell><p className="font-mono text-xs">{candidate.mfrPartNumber || "-"}</p><p className="font-mono text-xs text-muted-foreground">{candidate.barcode || "-"}</p></TableCell>
              <TableCell>{candidate.uomQty && candidate.uomQty !== 1 ? `${candidate.uomQty} ${candidate.uom || ""}` : candidate.uom || "Each"}</TableCell>
              <TableCell><Badge variant={candidate.status === "approved" ? "success" : candidate.status === "rejected" ? "outline" : "warning"}>{candidate.status}</Badge></TableCell>
              <TableCell className="text-right">{candidate.status === "pending" && <div className="flex justify-end gap-1"><Button size="icon-sm" variant="outline" aria-label={`Add supplier ${candidate.sku}`} disabled={Boolean(working)} onClick={() => void review(candidate, "approved")}><CheckCircle2 /></Button><Button size="icon-sm" variant="outline" aria-label={`Dismiss match ${candidate.sku}`} disabled={Boolean(working)} onClick={() => void review(candidate, "rejected")}><X /></Button></div>}</TableCell>
            </TableRow>)}{!data.candidates.length && <TableRow><TableCell colSpan={7} className="h-24 text-center text-muted-foreground">Run Find matching SKUs to build the review queue.</TableCell></TableRow>}</TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>}
      {open && sourceReview}
    </CollapsibleContent>
  </Collapsible>
}
