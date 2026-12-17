import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react"
import { ArrowRight, CheckCircle2, Download, ExternalLink, Loader2, MapPin, MoreHorizontal, Package, Plus, Printer, RefreshCw, Settings, Truck } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/client-api"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

type Address = { name: string; company: string; line1: string; line2: string; city: string; state: string; postalCode: string; country: string; phone: string; email: string }
type Parcel = { weight: string | number; length: string | number; width: string | number; height: string | number; weightUnit: string; dimensionUnit: string }
type Shipment = { from: Address; to: Address; parcel: Parcel; shipDate: string; reference: string }
type Rate = { id: string; carrier: string; service: string; amount: number; currency: string; deliveryEstimate: string; unavailableReason: string }
type Quote = { quoteId: string; shipment: Shipment; rates: Rate[]; expiresAt: string }
type ShippingLabel = { id: string; shipment: Shipment; rate: Rate; status: string; message: string; createdAt: string; createdBy: string; trackingNumber?: string; actualCost?: { amount: number; currency: string }; labelUrl: string; labelReady: boolean }
type Preset = { id: string; name: string; weight?: number; length?: number; width?: number; height?: number; weightUnit?: string; dimensionUnit?: string }
type Workspace = { provider: { name: string; enabled: boolean; connected: boolean; settingsUrl: string }; from: Address; warehouses: { id: string; name: string; address: Address }[]; packagePresets: Preset[]; defaultWeightUnit: string; defaultDimensionUnit: string; canPurchase: boolean; labels: ShippingLabel[]; hasMore: boolean; page: number }

const emptyAddress = (): Address => ({ name: "", company: "", line1: "", line2: "", city: "", state: "", postalCode: "", country: "US", phone: "", email: "" })
const emptyParcel = (): Parcel => ({ weight: "", length: "", width: "", height: "", weightUnit: "lb", dimensionUnit: "in" })
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" })
const price = (amount: number, currency = "USD") => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount)
const message = (error: unknown) => error instanceof Error ? error.message : "The shipping label request failed."
function request<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  return api<T>(url, { method: body === undefined ? "GET" : "POST", ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal })
}

function Field({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <div className="grid min-w-0 gap-1.5"><Label htmlFor={id} className="text-xs text-muted-foreground">{title}</Label>{children}</div>
}
function AddressFields({ title, prefix, value, onChange }: { title: string; prefix: string; value: Address; onChange: (value: Address) => void }) {
  function input(key: keyof Address, label: string, required = false, type = "text") {
    const id = `${prefix}-${key}`
    return <Field id={id} title={`${label}${required ? " *" : ""}`}><Input id={id} value={value[key]} required={required} type={type} maxLength={key === "state" ? 2 : key === "postalCode" ? 10 : 160} autoComplete="off" onChange={event => onChange({ ...value, [key]: key === "state" ? event.target.value.toUpperCase() : event.target.value })} /></Field>
  }
  return <Card className="min-w-0"><CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><MapPin className="size-4 text-muted-foreground" />{title}</CardTitle></CardHeader><CardContent className="grid gap-3">
    <div className="grid gap-3 sm:grid-cols-2">{input("name", "Name", true)}{input("company", "Company")}</div>
    {input("line1", "Street address", true)}{input("line2", "Apartment, suite, etc.")}
    <div className="grid grid-cols-[minmax(0,1fr)_76px_100px] gap-2">{input("city", "City", true)}{input("state", "State", true)}{input("postalCode", "ZIP code", true)}</div>
    <div className="grid gap-3 sm:grid-cols-2">{input("phone", "Phone", false, "tel")}{input("email", "Email", false, "email")}</div>
    <p className="text-xs text-muted-foreground">United States · 50 states and DC</p>
  </CardContent></Card>
}
function AddressSummary({ title, address }: { title: string; address: Address }) {
  return <div className="min-w-0 text-sm"><p className="mb-1 text-xs font-medium text-muted-foreground">{title}</p><p className="break-words font-medium">{address.name}</p>{address.company && <p className="break-words">{address.company}</p>}<p className="break-words">{address.line1}{address.line2 ? `, ${address.line2}` : ""}</p><p>{address.city}, {address.state} {address.postalCode}</p></div>
}
function LabelStatus({ status }: { status: string }) {
  return <Badge variant={status === "purchased" ? "success" : status === "failed" ? "destructive" : "warning"}>{({ purchased: "Purchased", purchasing: "Purchasing", needs_review: "Check purchase", failed: "Failed" } as Record<string, string>)[status] || status}</Badge>
}

export function ShippingLabelsPage() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [tab, setTab] = useState("create")
  const [draft, setDraft] = useState<Shipment>({ from: emptyAddress(), to: emptyAddress(), parcel: emptyParcel(), shipDate: today(), reference: "" })
  const [presetId, setPresetId] = useState("custom")
  const [warehouseId, setWarehouseId] = useState("custom")
  const [quote, setQuote] = useState<Quote | null>(null)
  const [selectedRateId, setSelectedRateId] = useState("")
  const [busy, setBusy] = useState("")
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [activeLabel, setActiveLabel] = useState<ShippingLabel | null>(null)
  const [clock, setClock] = useState(Date.now())
  const initialized = useRef(false)
  const loadController = useRef<AbortController | null>(null)
  const quoteController = useRef<AbortController | null>(null)
  const rate = quote?.rates.find(row => row.id === selectedRateId)
  const connected = workspace?.provider.enabled && workspace?.provider.connected
  const expired = Boolean(quote && Date.parse(quote.expiresAt) <= clock)

  async function load(page = 1) {
    loadController.current?.abort()
    const controller = new AbortController()
    loadController.current = controller
    setLoading(true)
    try {
      const result = await request<Workspace>(`/api/shipping-labels?page=${page}`, undefined, controller.signal)
      setWorkspace(result); setError("")
      if (!initialized.current) {
        setDraft(current => ({ ...current, from: result.from, parcel: { ...current.parcel, weightUnit: result.defaultWeightUnit, dimensionUnit: result.defaultDimensionUnit } }))
        initialized.current = true
      }
    } catch (error) { if (!controller.signal.aborted) setError(message(error)) }
    finally { if (!controller.signal.aborted) setLoading(false) }
  }
  useEffect(() => {
    void load()
    const refresh = () => { void load() }
    window.addEventListener("shipping-labels-refresh", refresh)
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => { loadController.current?.abort(); quoteController.current?.abort(); window.clearInterval(timer); window.removeEventListener("shipping-labels-refresh", refresh) }
  }, [])

  function change(next: Shipment) {
    quoteController.current?.abort(); setQuote(null); setSelectedRateId(""); setError(""); setDraft(next)
  }
  async function getRates(event: FormEvent) {
    event.preventDefault()
    if (!connected || !workspace?.canPurchase || busy) return
    quoteController.current?.abort()
    const controller = new AbortController(); quoteController.current = controller
    setBusy("rates"); setQuote(null); setSelectedRateId(""); setError("")
    try {
      const result = await request<Quote>("/api/shipping-labels/rates", draft, controller.signal)
      setQuote(result); setSelectedRateId(result.rates.find(row => !row.unavailableReason)?.id || ""); setClock(Date.now())
    } catch (error) { if (!controller.signal.aborted) setError(message(error)) }
    finally { if (!controller.signal.aborted) setBusy("") }
  }
  async function purchase() {
    if (!quote || !rate || busy || expired) return
    setBusy("purchase"); setError("")
    try {
      const { label } = await request<{ label: ShippingLabel }>("/api/shipping-labels/purchase", { quoteId: quote.quoteId, rateId: rate.id, confirmPurchase: true })
      setConfirmOpen(false); setQuote(null); setActiveLabel(label); setTab("history")
      if (label.status === "purchased") toast.success("Shipping label purchased.")
      await load()
    } catch (error) {
      const failureMessage = `${message(error)} Check label history before starting another purchase.`
      setConfirmOpen(false); await load(); setError(failureMessage)
    } finally { setBusy("") }
  }
  async function recover(label: ShippingLabel) {
    if (busy) return
    setBusy(label.id)
    try {
      const result = await request<{ label: ShippingLabel }>(`/api/shipping-labels/${label.id}/recover`, {})
      setActiveLabel(result.label); await load(workspace?.page)
      toast.success(result.label.message)
    } catch (error) { toast.error(message(error)) }
    finally { setBusy("") }
  }
  function newLabel() {
    change({ from: draft.from, to: emptyAddress(), parcel: emptyParcel(), shipDate: today(), reference: "" }); setPresetId("custom"); setActiveLabel(null); setTab("create")
  }
  function rowActions(label: ShippingLabel) {
    return <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`Actions for ${label.shipment.reference || label.shipment.to.name}`}><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
      <DropdownMenuItem onClick={() => setActiveLabel(label)}><Package className="size-4" />Label details</DropdownMenuItem>
      {label.labelReady ? <><DropdownMenuItem asChild><a href={label.labelUrl} target="_blank" rel="noreferrer"><Printer className="size-4" />Open PDF / print</a></DropdownMenuItem><DropdownMenuItem asChild><a href={`${label.labelUrl}?download=1`}><Download className="size-4" />Download PDF</a></DropdownMenuItem></> : workspace?.canPurchase && <DropdownMenuItem disabled={Boolean(busy)} onClick={() => void recover(label)}><RefreshCw className="size-4" />Check purchase status</DropdownMenuItem>}
    </DropdownMenuContent></DropdownMenu>
  }

  return <div className="mx-auto grid w-full max-w-7xl min-w-0 gap-5">
    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">Operations</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">Shipping labels</h1><p className="mt-1 text-sm text-muted-foreground">Ship any package. No order required.</p></div>
      <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" disabled={Boolean(busy)}><MoreHorizontal className="size-4" />Actions</Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onClick={newLabel}><Plus className="size-4" />New label</DropdownMenuItem><DropdownMenuItem onClick={() => void load(workspace?.page)}><RefreshCw className="size-4" />Refresh history</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem asChild><a href="/settings?tab=fulfillment"><Settings className="size-4" />Shipping settings</a></DropdownMenuItem></DropdownMenuContent></DropdownMenu>
    </div>
    {error && <Alert variant="destructive" role="alert"><AlertTitle>Shipping label request needs attention</AlertTitle><AlertDescription className="break-words">{error}</AlertDescription></Alert>}
    {workspace && !connected && <Alert><Truck className="size-4" /><AlertTitle>Connect your shipping account</AlertTitle><AlertDescription>Enable Veeqo and connect your account to compare live carrier rates and buy postage. <a className="font-medium underline" href={workspace.provider.settingsUrl}>Open shipping settings</a></AlertDescription></Alert>}
    {workspace && !workspace.canPurchase && <Alert><AlertTitle>Label history access</AlertTitle><AlertDescription>Your account can view and reprint labels. Shipping and labels permission is required to purchase.</AlertDescription></Alert>}
    {loading && !workspace ? <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading shipping labels…</div> : workspace && <Tabs value={tab} onValueChange={setTab} className="min-w-0">
      <TabsList><TabsTrigger value="create"><Plus className="size-4" />Create label</TabsTrigger><TabsTrigger value="history"><Printer className="size-4" />Label history</TabsTrigger></TabsList>
      <TabsContent value="create" className="mt-4 min-w-0">
        <form onSubmit={event => void getRates(event)} className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_350px]">
          <fieldset disabled={Boolean(busy) || !workspace.canPurchase} className="grid min-w-0 gap-4">
            {workspace.warehouses.length > 0 && <Field id="label-warehouse" title="Start with a warehouse address"><Select value={warehouseId} onValueChange={id => { setWarehouseId(id); const warehouse = workspace.warehouses.find(row => row.id === id); if (warehouse) change({ ...draft, from: warehouse.address }) }}><SelectTrigger id="label-warehouse" className="w-full sm:max-w-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="custom">Custom ship-from address</SelectItem>{workspace.warehouses.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}</SelectContent></Select></Field>}
            <div className="grid min-w-0 gap-4 lg:grid-cols-2"><AddressFields title="Ship from" prefix="label-from" value={draft.from} onChange={from => { setWarehouseId("custom"); change({ ...draft, from }) }} /><AddressFields title="Ship to" prefix="label-to" value={draft.to} onChange={to => change({ ...draft, to })} /></div>
            <Card className="min-w-0"><CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><Package className="size-4 text-muted-foreground" />Package</CardTitle><CardDescription>Use the packed weight and the outside dimensions.</CardDescription></CardHeader><CardContent className="grid gap-4">
              <Field id="label-preset" title="Package preset"><Select value={presetId} onValueChange={id => { setPresetId(id); const preset = workspace.packagePresets.find(row => row.id === id); if (preset) change({ ...draft, parcel: { weight: preset.weight || "", length: preset.length || "", width: preset.width || "", height: preset.height || "", weightUnit: preset.weightUnit || "lb", dimensionUnit: preset.dimensionUnit || "in" } }) }}><SelectTrigger id="label-preset" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="custom">Custom package</SelectItem>{workspace.packagePresets.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}</SelectContent></Select></Field>
              <div className="grid gap-3 sm:grid-cols-2"><Field id="label-weight" title="Weight *"><Input id="label-weight" type="number" min="0.01" max="10000" step="any" required value={draft.parcel.weight} onChange={event => { setPresetId("custom"); change({ ...draft, parcel: { ...draft.parcel, weight: event.target.value } }) }} /></Field><Field id="label-weight-unit" title="Weight unit"><Select value={draft.parcel.weightUnit} onValueChange={weightUnit => change({ ...draft, parcel: { ...draft.parcel, weightUnit } })}><SelectTrigger id="label-weight-unit" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{[["lb", "Pounds (lb)"], ["oz", "Ounces (oz)"], ["kg", "Kilograms (kg)"], ["g", "Grams (g)"]].map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></Field></div>
              <div className="grid grid-cols-3 gap-3">{(["length", "width", "height"] as const).map(key => <Field key={key} id={`label-${key}`} title={`${key[0].toUpperCase()}${key.slice(1)} *`}><Input id={`label-${key}`} type="number" min="0.01" max="10000" step="any" required value={draft.parcel[key]} onChange={event => { setPresetId("custom"); change({ ...draft, parcel: { ...draft.parcel, [key]: event.target.value } }) }} /></Field>)}</div>
              <div className="grid gap-3 sm:grid-cols-2"><Field id="label-dimension-unit" title="Dimension unit"><Select value={draft.parcel.dimensionUnit} onValueChange={dimensionUnit => change({ ...draft, parcel: { ...draft.parcel, dimensionUnit } })}><SelectTrigger id="label-dimension-unit" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="in">Inches (in)</SelectItem><SelectItem value="cm">Centimeters (cm)</SelectItem></SelectContent></Select></Field><Field id="label-ship-date" title="Ship date *"><Input id="label-ship-date" type="date" min={today()} max={new Date(Date.now() + 7 * 86400000).toLocaleDateString("en-CA", { timeZone: "America/New_York" })} required value={draft.shipDate} onChange={event => change({ ...draft, shipDate: event.target.value })} /></Field></div>
              <Field id="label-reference" title="Reference / purpose (optional)"><Input id="label-reference" maxLength={80} placeholder="Sample, office shipment, supplier return…" value={draft.reference} onChange={event => change({ ...draft, reference: event.target.value })} /></Field>
            </CardContent></Card>
          </fieldset>
          <Card className="min-w-0 xl:sticky xl:top-24"><CardHeader><CardTitle className="text-base">Compare shipping rates</CardTitle><CardDescription>Live rates from the carriers available in your Veeqo account.</CardDescription></CardHeader><CardContent className="grid min-w-0 gap-4">
            <Button type="submit" disabled={!connected || !workspace.canPurchase || Boolean(busy)} className="w-full">{busy === "rates" ? <Loader2 className="size-4 animate-spin" /> : <Truck className="size-4" />}{quote ? "Refresh rates" : "Get rates"}</Button>
            {!quote && <div className="rounded-lg border border-dashed px-5 py-8 text-center text-sm text-muted-foreground"><Package className="mx-auto mb-3 size-7 opacity-50" />Enter both addresses and your package details to see prices.</div>}
            {quote && <><p className="text-xs text-muted-foreground">{expired ? "Rates expired. Refresh rates to continue." : `Quote valid until ${new Date(quote.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`} Changing shipment details clears these rates.</p>
              <div className="grid gap-2" role="radiogroup" aria-label="Shipping rates">{quote.rates.map((row, index) => <label key={row.id} className={`flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-3 ${selectedRateId === row.id ? "border-primary bg-primary/5" : ""} ${row.unavailableReason || expired ? "cursor-default opacity-60" : ""}`}><input type="radio" name="shipping-rate" value={row.id} checked={selectedRateId === row.id} disabled={Boolean(row.unavailableReason) || expired || Boolean(busy)} onChange={() => setSelectedRateId(row.id)} className="mt-1 shrink-0 accent-blue-600" /><span className="grid min-w-0 flex-1 gap-1"><span className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{row.carrier}</span><span className="font-semibold tabular-nums">{price(row.amount, row.currency)}</span></span><span className="break-words text-sm">{row.service}</span>{row.deliveryEstimate && <span className="text-xs text-muted-foreground">Estimated delivery: {Number.isFinite(Date.parse(row.deliveryEstimate)) ? new Date(row.deliveryEstimate).toLocaleDateString() : row.deliveryEstimate}</span>}{index === 0 && !row.unavailableReason && <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Lowest returned rate</span>}{row.unavailableReason && <span className="text-xs text-amber-800 dark:text-amber-300">{row.unavailableReason}</span>}</span></label>)}</div>
              {!quote.rates.length && <p role="status" className="text-sm text-muted-foreground">No rates were returned for this package. Check your shipment details and enabled services in Veeqo.</p>}
              {rate && <Button type="button" className="w-full" disabled={expired || Boolean(busy) || Boolean(rate.unavailableReason)} onClick={() => setConfirmOpen(true)}>Review purchase · {price(rate.amount, rate.currency)}<ArrowRight className="size-4" /></Button>}
            </>}
            <p className="text-xs text-muted-foreground">Domestic US packages. Postage is charged to your connected shipping account after you confirm.</p>
          </CardContent></Card>
        </form>
      </TabsContent>
      <TabsContent value="history" className="mt-4 min-w-0"><Card className="min-w-0"><CardHeader><CardTitle className="text-base">Label history</CardTitle><CardDescription>Purchased labels, tracking, and purchase attempts. Open a saved PDF to print another copy.</CardDescription></CardHeader><CardContent className="min-w-0">
        {!workspace.labels.length ? <div className="grid justify-items-center gap-2 py-12 text-center"><Printer className="size-8 text-muted-foreground" /><p className="font-medium">No shipping labels yet</p><p className="text-sm text-muted-foreground">Your labels will appear here after your first purchase.</p></div> : <>
          <div className="grid gap-3 md:hidden">{workspace.labels.map(label => <div key={label.id} className="min-w-0 rounded-lg border p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="break-words font-medium">{label.shipment.to.name}</p><p className="break-words text-xs text-muted-foreground">{label.shipment.reference || label.id.slice(0, 8)}</p></div>{rowActions(label)}</div><div className="my-2 flex flex-wrap items-center justify-between gap-2"><LabelStatus status={label.status} /><span className="text-sm font-medium">{price(label.actualCost?.amount ?? label.rate.amount, label.actualCost?.currency || label.rate.currency)}</span></div><p className="break-words text-sm">{label.rate.carrier} · {label.rate.service}</p><p className="mt-1 break-all text-xs text-muted-foreground">{label.trackingNumber || label.message}</p><p className="mt-2 text-xs text-muted-foreground">{new Date(label.createdAt).toLocaleString()} · {label.createdBy}</p></div>)}</div>
          <div className="hidden overflow-x-auto md:block"><Table><TableHeader><TableRow><TableHead>Created / reference</TableHead><TableHead>Ship to</TableHead><TableHead>Carrier / service</TableHead><TableHead>Status</TableHead><TableHead>Cost</TableHead><TableHead>Tracking</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader><TableBody>{workspace.labels.map(label => <TableRow key={label.id}><TableCell><p>{new Date(label.createdAt).toLocaleDateString()}</p><p className="max-w-40 truncate text-xs text-muted-foreground" title={label.shipment.reference}>{label.shipment.reference || label.id.slice(0, 8)}</p></TableCell><TableCell><p className="max-w-44 truncate">{label.shipment.to.name}</p><p className="text-xs text-muted-foreground">{label.shipment.to.city}, {label.shipment.to.state}</p></TableCell><TableCell><p>{label.rate.carrier}</p><p className="max-w-48 truncate text-xs text-muted-foreground" title={label.rate.service}>{label.rate.service}</p></TableCell><TableCell><LabelStatus status={label.status} /></TableCell><TableCell className="tabular-nums">{price(label.actualCost?.amount ?? label.rate.amount, label.actualCost?.currency || label.rate.currency)}</TableCell><TableCell className="max-w-48 break-all text-xs">{label.trackingNumber || "—"}</TableCell><TableCell>{rowActions(label)}</TableCell></TableRow>)}</TableBody></Table></div>
        </>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>Page {workspace.page}{loading ? " · Refreshing…" : ""}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={workspace.page <= 1 || loading} onClick={() => void load(workspace.page - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={!workspace.hasMore || loading} onClick={() => void load(workspace.page + 1)}>Next</Button></div></div>
      </CardContent></Card></TabsContent>
    </Tabs>}

    <Dialog open={confirmOpen} onOpenChange={open => { if (busy !== "purchase") setConfirmOpen(open) }}><DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-xl" showCloseButton={busy !== "purchase"}><DialogHeader><DialogTitle>Review label purchase</DialogTitle><DialogDescription>Confirm the addresses, package, and postage before buying.</DialogDescription></DialogHeader>{quote && rate && <><div className="grid min-h-0 gap-4 overflow-y-auto pr-1"><div className="grid gap-4 sm:grid-cols-2"><AddressSummary title="Ship from" address={quote.shipment.from} /><AddressSummary title="Ship to" address={quote.shipment.to} /></div><div className="rounded-lg border p-3 text-sm"><p className="font-medium">{rate.carrier} · {rate.service}</p><p className="mt-1 text-muted-foreground">{quote.shipment.parcel.weight} {quote.shipment.parcel.weightUnit} · {quote.shipment.parcel.length} × {quote.shipment.parcel.width} × {quote.shipment.parcel.height} {quote.shipment.parcel.dimensionUnit}</p><p className="text-muted-foreground">Ship date: {quote.shipment.shipDate}</p>{quote.shipment.reference && <p className="break-words text-muted-foreground">Reference: {quote.shipment.reference}</p>}<div className="mt-3 flex items-center justify-between border-t pt-3 font-semibold"><span>Postage</span><span className="text-xl tabular-nums">{price(rate.amount, rate.currency)}</span></div></div><p className="text-xs text-muted-foreground">This purchases one PDF shipping label using the saved quote. Payment is handled by your Veeqo account.</p>{expired && <p className="text-sm text-destructive">This quote expired. Close this review and refresh rates.</p>}</div><DialogFooter className="border-t pt-3 pb-[env(safe-area-inset-bottom)]"><Button variant="outline" disabled={busy === "purchase"} onClick={() => setConfirmOpen(false)}>Back</Button><Button disabled={Boolean(busy) || expired} onClick={() => void purchase()}>{busy === "purchase" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}Buy label · {price(rate.amount, rate.currency)}</Button></DialogFooter></>}</DialogContent></Dialog>

    <Dialog open={Boolean(activeLabel)} onOpenChange={open => { if (!open) setActiveLabel(null) }}><DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-3xl"><DialogHeader><DialogTitle>{activeLabel?.labelReady ? "Your shipping label" : "Label purchase status"}</DialogTitle><DialogDescription>{activeLabel?.message}</DialogDescription></DialogHeader>{activeLabel && <><div className="grid min-h-0 gap-4 overflow-y-auto pr-1"><div className="flex flex-wrap items-center justify-between gap-2"><LabelStatus status={activeLabel.status} /><span className="text-sm font-semibold">{price(activeLabel.actualCost?.amount ?? activeLabel.rate.amount, activeLabel.actualCost?.currency || activeLabel.rate.currency)}</span></div><div className="grid gap-4 sm:grid-cols-2"><AddressSummary title="Ship from" address={activeLabel.shipment.from} /><AddressSummary title="Ship to" address={activeLabel.shipment.to} /></div><p className="break-words text-sm">{activeLabel.rate.carrier} · {activeLabel.rate.service}</p>{activeLabel.trackingNumber && <p className="break-all text-sm"><span className="text-muted-foreground">Tracking: </span>{activeLabel.trackingNumber}</p>}{activeLabel.labelReady && <><iframe key={activeLabel.id} title="Shipping label PDF preview" src={`${activeLabel.labelUrl}#view=FitH`} className="hidden h-[40dvh] w-full rounded-lg border bg-white sm:block" /><p className="text-xs text-muted-foreground">Open the PDF to print. Match your printer paper size to the label, use actual size / 100% scale, and disable page headers and footers.</p></>}</div><DialogFooter className="flex-wrap border-t pt-3 pb-[env(safe-area-inset-bottom)]">{activeLabel.labelReady ? <><Button variant="outline" asChild><a href={`${activeLabel.labelUrl}?download=1`}><Download className="size-4" />Download PDF</a></Button><Button asChild><a href={activeLabel.labelUrl} target="_blank" rel="noreferrer"><Printer className="size-4" />Open PDF / print<ExternalLink className="size-3" /></a></Button></> : workspace?.canPurchase && <Button disabled={Boolean(busy)} onClick={() => void recover(activeLabel)}>{busy === activeLabel.id ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}Check purchase status</Button>}</DialogFooter></>}</DialogContent></Dialog>
  </div>
}
