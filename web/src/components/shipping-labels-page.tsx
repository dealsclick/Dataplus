import { ShippingLabelCarrierControls } from "./shipping-label-carrier-controls"
import { ShippingLabelOptions, labelOptionsIncomplete, labelOptionSummary, type LabelServiceOption } from "./shipping-label-options"
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react"
import { ArrowRight, CheckCircle2, Download, ExternalLink, Loader2, MoreHorizontal, Package, Plus, Printer, RefreshCw, Settings, Truck } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/client-api"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import { ShippingLabelAddressFields as AddressFields, type ShippingLabelAddress as Address } from "@/components/shipping-label-address"

type Parcel = { weight: string | number; length: string | number; width: string | number; height: string | number; weightUnit: string; dimensionUnit: string }
type Shipment = { from: Address; to: Address; parcel: Parcel; shipDate: string; reference: string; residential?: boolean; uspsOptions?: UspsOptions; freight?: Freight }
type ServiceOption = LabelServiceOption
type Rate = { provider: string; providerLabel: string; restrictedService?: boolean; documentName?: string; purchaseAction?: string; accountLabel?: string; warning?: string; serviceOptions?: ServiceOption[]; id: string; carrier: string; service: string; amount: number; currency: string; deliveryEstimate: string; unavailableReason: string }
type Quote = { quoteId: string; shipment: Shipment; rates: Rate[]; expiresAt: string; providers: { id: string; name: string; status: string; message: string; rateCount: number }[]; unavailableRates: { id: string; carrier: string; service: string; providerLabel: string; reason: string }[] }
type ShippingLabel = { id: string; shipment: Shipment; rate: Rate; status: string; message: string; createdAt: string; createdBy: string; trackingNumber?: string; carrierShipmentId?: string; documentName?: string; actualCost?: { amount: number; currency: string }; labelUrl: string; labelReady: boolean; labelFormat?: string }
type Preset = { id: string; name: string; weight?: number; length?: number; width?: number; height?: number; weightUnit?: string; dimensionUnit?: string }
type Provider = { id: string; name: string; enabled: boolean; connected: boolean; canPurchase: boolean; environment?: string; scope?: string; note: string; purchaseSupported?: boolean; setupRequired?: string; settingsUrl?: string }
type Workspace = { providers: Provider[]; from: Address; warehouses: { id: string; name: string; address: Address }[]; packagePresets: Preset[]; defaultWeightUnit: string; defaultDimensionUnit: string; canPurchase: boolean; labels: ShippingLabel[]; hasMore: boolean; page: number }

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
type Freight = { class: string; pallets: number; residential: boolean; originResidential: boolean; originLiftgate: boolean; deliveryLiftgate: boolean; description: string; nmfcNumber: string; packageType: string; packageQuantity: number; deliveryDate: string; pickupStart: string; pickupEnd: string; deliveryStart: string; deliveryEnd: string }
type UspsOptions = { packaging: string; priceType: string }
const emptyFreight = (): Freight => ({ class: "", pallets: 1, residential: false, originResidential: false, originLiftgate: false, deliveryLiftgate: false, description: "", nmfcNumber: "", packageType: "BOXES", packageQuantity: 1, deliveryDate: "", pickupStart: "08:00", pickupEnd: "17:00", deliveryStart: "08:00", deliveryEnd: "17:00" })
const emptyUspsOptions = (): UspsOptions => ({ packaging: "CUSTOM", priceType: "COMMERCIAL" })
const uspsPackaging = [["CUSTOM", "Custom packaging"], ["FE", "USPS Flat Rate Envelope"], ["FP", "USPS Padded Flat Rate Envelope"], ["FA", "USPS Legal Flat Rate Envelope"], ["FS", "USPS Small Flat Rate Box"], ["FB", "USPS Medium Flat Rate Box"], ["PL", "USPS Large Flat Rate Box"], ["E4", "USPS Express Flat Rate Envelope"], ["E6", "USPS Express Legal Flat Rate Envelope"]]
const freightPackageTypes = [["BOXES", "Boxes"], ["CARTONS", "Cartons"], ["CASE", "Cases"], ["CRATE", "Crates"], ["PALLETS", "Pallets"], ["BAG", "Bags"], ["BUNDLES", "Bundles"], ["CANS", "Cans"], ["DRUMS", "Drums"], ["FIBERDRUMS", "Fiber drums"], ["FLATRACK", "Flat rack"], ["KEGS", "Kegs"], ["PAILS", "Pails"], ["PIECES", "Pieces"], ["REELS", "Reels"], ["ROLLS", "Rolls"], ["TOTE", "Totes"], ["TUBES", "Tubes"], ["EA", "Each"], ["OTHER", "Other"]]
function UspsFields({ value, onChange }: { value: UspsOptions; onChange: (value: UspsOptions) => void }) {
  return <div className="grid gap-3 rounded-lg border p-3"><p className="text-sm font-medium">USPS options for this label</p><div className="grid gap-3 sm:grid-cols-2">
    <Field id="label-usps-packaging" title="USPS packaging"><Select value={value.packaging} onValueChange={packaging => onChange({ ...value, packaging })}><SelectTrigger id="label-usps-packaging" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{uspsPackaging.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent></Select></Field>
    <Field id="label-usps-pricing" title="USPS pricing"><Select value={value.priceType} onValueChange={priceType => onChange({ ...value, priceType })}><SelectTrigger id="label-usps-pricing" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="COMMERCIAL">Commercial rates</SelectItem><SelectItem value="CONTRACT">Authorized contract rates</SelectItem></SelectContent></Select></Field>
  </div><p className="text-xs text-muted-foreground">Use the matching USPS packaging for flat-rate services. Contract pricing requires USPS authorization. These choices apply only to this shipment.</p></div>
}
function FreightFields({ value, shipDate, onChange }: { value: Freight; shipDate: string; onChange: (value: Freight) => void }) {
  function field(key: "description" | "nmfcNumber" | "deliveryDate" | "pickupStart" | "pickupEnd" | "deliveryStart" | "deliveryEnd", title: string, type = "text") {
    return <Field id={`label-freight-${key}`} title={title}><Input id={`label-freight-${key}`} type={type} value={value[key]} min={key === "deliveryDate" ? shipDate : undefined} maxLength={key === "description" ? 140 : 30} onChange={event => onChange({ ...value, [key]: event.target.value })} /></Field>
  }
  function checkbox(key: "residential" | "originResidential" | "originLiftgate" | "deliveryLiftgate", title: string) {
    return <label className="flex items-center gap-2 text-sm"><Checkbox checked={value[key]} onCheckedChange={checked => onChange({ ...value, [key]: checked === true })} />{title}</label>
  }
  return <div className="grid gap-4"><p className="text-xs text-muted-foreground">Quote by freight class and pallets. To book, complete the shipment details, contact phone numbers, and availability. This flow supports palletized, nonhazardous freight.</p>
    <div className="grid grid-cols-2 gap-3"><Field id="label-freight-class" title="NMFC freight class *"><Select value={value.class} onValueChange={cls => onChange({ ...value, class: cls })}><SelectTrigger id="label-freight-class" className="w-full"><SelectValue placeholder="Choose class" /></SelectTrigger><SelectContent>{"50 55 60 65 70 77.5 85 92.5 100 110 125 150 175 200 250 300 400 500".split(" ").map(cls => <SelectItem key={cls} value={cls}>{cls}</SelectItem>)}</SelectContent></Select></Field><Field id="label-pallets" title="Pallets *"><Input id="label-pallets" type="number" min="1" max="12" required value={value.pallets} onChange={event => onChange({ ...value, pallets: Number(event.target.value) })} /></Field></div>
    {field("description", "Freight description")}
    <div className="grid gap-3 sm:grid-cols-2">{field("nmfcNumber", "NMFC item number")}<Field id="label-freight-packageType" title="Package type"><Select value={value.packageType} onValueChange={packageType => onChange({ ...value, packageType })}><SelectTrigger id="label-freight-packageType" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{freightPackageTypes.map(([id, title]) => <SelectItem key={id} value={id}>{title}</SelectItem>)}</SelectContent></Select></Field></div>
    <div className="grid gap-3 sm:grid-cols-2"><Field id="label-freight-packageQuantity" title="Total packages across all pallets"><Input id="label-freight-packageQuantity" type="number" min="1" max="10000" value={value.packageQuantity} onChange={event => onChange({ ...value, packageQuantity: Number(event.target.value) })} /></Field>{field("deliveryDate", "Delivery availability date", "date")}</div>
    <div className="grid gap-3 sm:grid-cols-2">{field("pickupStart", "Pickup available from", "time")}{field("pickupEnd", "Pickup available until", "time")}{field("deliveryStart", "Delivery available from", "time")}{field("deliveryEnd", "Delivery available until", "time")}</div>
    <div className="grid gap-3 sm:grid-cols-2">{checkbox("originResidential", "Residential pickup")}{checkbox("residential", "Residential delivery")}{checkbox("originLiftgate", "Liftgate at pickup")}{checkbox("deliveryLiftgate", "Liftgate at delivery")}</div>
    <p className="text-xs text-muted-foreground">Use the total packed weight, including all pallets. Pickup uses the ship date above. Echo returns a bill of lading for printing.</p>
  </div>
}

function AddressSummary({ title, address }: { title: string; address: Address }) {
  return <div className="min-w-0 text-sm"><p className="mb-1 text-xs font-medium text-muted-foreground">{title}</p><p className="break-words font-medium">{address.name}</p>{address.company && <p className="break-words">{address.company}</p>}<p className="break-words">{address.line1}{address.line2 ? `, ${address.line2}` : ""}</p><p>{address.city}, {address.state} {address.postalCode}</p>{address.phone && <p className="mt-1 break-words text-muted-foreground">Phone: {address.phone}</p>}</div>
}
function LabelStatus({ status }: { status: string }) {
  return <Badge variant={status === "purchased" ? "success" : status === "failed" ? "destructive" : "warning"}>{({ purchased: "Purchased", purchasing: "Purchasing", needs_review: "Check purchase", failed: "Failed" } as Record<string, string>)[status] || status}</Badge>
}

export function ShippingLabelsPage() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [tab, setTab] = useState(() => { const selected = new URLSearchParams(window.location.search).get("tab"); return selected === "carriers" || selected === "history" ? selected : "create" })
  const [draft, setDraft] = useState<Shipment>({ from: emptyAddress(), to: emptyAddress(), parcel: emptyParcel(), shipDate: today(), reference: "", uspsOptions: emptyUspsOptions() })
  const [presetId, setPresetId] = useState("custom")
  const [warehouseId, setWarehouseId] = useState("custom")
  const [quote, setQuote] = useState<Quote | null>(null)
  const [selectedRateId, setSelectedRateId] = useState("")
  const [providerIds, setProviderIds] = useState<string[]>([])
  const [serviceChoices, setServiceChoices] = useState<Record<string, string>>({})
  const [insuranceEnabled, setInsuranceEnabled] = useState(false)
  const [confirmServiceCharges, setConfirmServiceCharges] = useState(false)
  const [confirmRestrictedContents, setConfirmRestrictedContents] = useState(false)
  const [confirmFreightBooking, setConfirmFreightBooking] = useState(false)
  const [busy, setBusy] = useState("")
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [activeLabel, setActiveLabel] = useState<ShippingLabel | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [clock, setClock] = useState(Date.now())
  const initialized = useRef(false)
  const loadController = useRef<AbortController | null>(null)
  const quoteController = useRef<AbortController | null>(null)
  const rate = quote?.rates.find(row => row.id === selectedRateId)
  const connected = workspace?.providers.some(provider => provider.enabled && provider.connected && provider.canPurchase && providerIds.includes(provider.id))
  const missingOptions = labelOptionsIncomplete(rate?.serviceOptions || [], serviceChoices, insuranceEnabled)
  const purchasableRates = quote?.rates.filter(row => !row.unavailableReason) || []
  const unavailableRates = [...(quote?.unavailableRates || []), ...(quote?.rates.filter(row => row.unavailableReason).map(row => ({ id: row.id, carrier: row.carrier, service: row.service, providerLabel: row.providerLabel, reason: row.unavailableReason })) || [])]
  const availableProviders = workspace?.providers.filter(provider => provider.enabled && provider.connected && provider.canPurchase) || []
  const changedOptions = rate?.serviceOptions?.some(option => String(serviceChoices[option.key] ?? "") !== String(option.key === "liability_amount" && option.type === "number" ? 0 : option.default ?? ""))
  const showFreight = workspace?.providers.some(provider => provider.id === "echosync" && provider.enabled && provider.connected && providerIds.includes(provider.id))
  const showUsps = workspace?.providers.some(provider => provider.id === "usps" && provider.connected && providerIds.includes(provider.id))
  const uspsSetup = workspace?.providers.find(provider => provider.id === "usps" && provider.enabled && provider.connected && provider.setupRequired)
  const freightSelected = rate?.provider === "echosync"
  const expired = Boolean(quote && Date.parse(quote.expiresAt) <= clock)

  async function load(page = 1) {
    loadController.current?.abort()
    const controller = new AbortController()
    loadController.current = controller
    setLoading(true)
    try {
      const result = await request<Workspace>(`/api/shipping-labels?page=${page}`, undefined, controller.signal)
      setWorkspace(result); setError(""); quoteController.current?.abort(); setQuote(null); setSelectedRateId(""); setBusy(current => current === "rates" ? "" : current)
      if (initialized.current) setProviderIds(current => current.filter(id => result.providers.some(provider => provider.id === id && provider.enabled && provider.connected && provider.canPurchase)))
      if (!initialized.current) {
        setDraft(current => ({ ...current, from: result.from, parcel: { ...current.parcel, weightUnit: result.defaultWeightUnit, dimensionUnit: result.defaultDimensionUnit } }))
        setProviderIds(result.providers.filter(provider => provider.enabled && provider.connected && provider.canPurchase).map(provider => provider.id))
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

  useEffect(() => { setPreviewOpen(false) }, [activeLabel?.id])
  function chooseRate(selected?: Rate) {
    setSelectedRateId(selected?.id || ""); setInsuranceEnabled(false); setServiceChoices(Object.fromEntries((selected?.serviceOptions || []).map(option => [option.key, String(option.default ?? "")]))); setConfirmServiceCharges(false); setConfirmRestrictedContents(false); setConfirmFreightBooking(false)
  }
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
      const result = await request<Quote>("/api/shipping-labels/rates", { ...draft, providerIds }, controller.signal)
      setQuote(result); chooseRate(result.rates.find(row => !row.unavailableReason && !row.restrictedService)); setDraft(current => ({ ...current, from: result.shipment.from, to: result.shipment.to })); setClock(Date.now())
    } catch (error) { if (!controller.signal.aborted) setError(message(error)) }
    finally { if (!controller.signal.aborted) setBusy("") }
  }
  async function purchase() {
    if (!quote || !rate || busy || expired) return
    setBusy("purchase"); setError("")
    try {
      const { label } = await request<{ label: ShippingLabel }>("/api/shipping-labels/purchase", { quoteId: quote.quoteId, rateId: rate.id, confirmPurchase: true, serviceSelections: serviceChoices, confirmServiceCharges, confirmRestrictedContents, confirmFreightBooking })
      setConfirmOpen(false); setQuote(null); setActiveLabel(label); setTab("history")
      if (label.status === "purchased") toast.success(rate.provider === "echosync" ? "Freight booking submitted." : "Shipping label purchased.")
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
    change({ from: draft.from, to: emptyAddress(), parcel: emptyParcel(), shipDate: today(), reference: "", uspsOptions: emptyUspsOptions() }); setPresetId("custom"); setActiveLabel(null); setTab("create")
  }
  function rowActions(label: ShippingLabel) {
    return <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`Actions for ${label.shipment.reference || label.shipment.to.name}`}><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
      <DropdownMenuItem onClick={() => setActiveLabel(label)}><Package className="size-4" />Label details</DropdownMenuItem>
      {label.labelReady ? <><DropdownMenuItem asChild><a href={label.labelFormat === "GIF" ? `${label.labelUrl}?print=1` : label.labelUrl} target="_blank" rel="noreferrer"><Printer className="size-4" />Open document / print</a></DropdownMenuItem><DropdownMenuItem asChild><a href={`${label.labelUrl}?download=1`}><Download className="size-4" />Download {label.labelFormat || "PDF"}</a></DropdownMenuItem></> : workspace?.canPurchase && <DropdownMenuItem disabled={Boolean(busy)} onClick={() => void recover(label)}><RefreshCw className="size-4" />Check purchase status</DropdownMenuItem>}
    </DropdownMenuContent></DropdownMenu>
  }

  return <div className="mx-auto grid w-full max-w-7xl min-w-0 gap-5">
    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">Operations</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">Shipping labels</h1><p className="mt-1 text-sm text-muted-foreground">Ship any package. No order required.</p></div>
      <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" disabled={Boolean(busy)}><MoreHorizontal className="size-4" />Actions</Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onClick={newLabel}><Plus className="size-4" />New label</DropdownMenuItem><DropdownMenuItem onClick={() => void load(workspace?.page)}><RefreshCw className="size-4" />Refresh history</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem asChild><a href="/settings?tab=shipping"><Settings className="size-4" />Shipping settings</a></DropdownMenuItem><DropdownMenuItem onClick={() => setTab("carriers")}><Truck className="size-4" />Carriers and services</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
    </div>
    {error && <Alert variant="destructive" role="alert"><AlertTitle>Shipping label request needs attention</AlertTitle><AlertDescription className="break-words">{error}</AlertDescription></Alert>}
    {workspace && !connected && <Alert><Truck className="size-4" /><AlertTitle>Connect your shipping account</AlertTitle><AlertDescription>Enable a shipping account that is ready to buy labels, then select it below. <a className="font-medium underline" href="/settings?tab=shipping">Manage connections</a></AlertDescription></Alert>}
    {uspsSetup && <Alert><Truck className="size-4" /><AlertTitle>Finish USPS label purchasing setup</AlertTitle><AlertDescription><p className="break-words">{uspsSetup.setupRequired}</p><p>Complete USPS Ship payment enrollment and authorize the app for Labels and Payments. Save the payment account in DataPlus and verify the connection.</p><div className="flex flex-wrap gap-3 pt-1"><a className="font-medium underline" href="https://cop.usps.com/" target="_blank" rel="noreferrer">USPS Business Portal</a><a className="font-medium underline" href="/settings?tab=shipping">Configure USPS account</a></div></AlertDescription></Alert>}
    {workspace && !workspace.canPurchase && <Alert><AlertTitle>Label history access</AlertTitle><AlertDescription>Your account can view and reprint labels. Shipping and labels permission is required to purchase.</AlertDescription></Alert>}
    {loading && !workspace ? <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading shipping labels…</div> : workspace && <Tabs value={tab} onValueChange={setTab} className="min-w-0">
      <div className="min-w-0 overflow-x-auto pb-1"><TabsList className="w-max"><TabsTrigger value="create"><Plus className="size-4" />Create label</TabsTrigger><TabsTrigger value="history"><Printer className="size-4" />Label history</TabsTrigger><TabsTrigger value="carriers"><Truck className="size-4" />Carriers & services</TabsTrigger></TabsList></div>
      <TabsContent value="carriers" forceMount className="mt-4 min-w-0 data-[state=inactive]:hidden"><ShippingLabelCarrierControls active={tab === "carriers"} onSaved={() => load(workspace.page)} /></TabsContent>
      <TabsContent value="create" className="mt-4 min-w-0">
        <form onSubmit={event => void getRates(event)} className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_350px]">
          <fieldset disabled={Boolean(busy) || !workspace.canPurchase} className="grid min-w-0 gap-4">
            <Card className="min-w-0"><CardHeader className="pb-3"><CardTitle className="text-base">Shipping accounts for this label</CardTitle><CardDescription>Choose accounts for this shipment. Only services enabled in this Labels workspace are shown. Fulfillment settings do not limit these choices.</CardDescription></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2">{!availableProviders.length && <p className="text-sm text-muted-foreground sm:col-span-2">No enabled accounts are ready to buy labels. Finish account setup or enable a carrier in the Carriers & services tab.</p>}{availableProviders.map(provider => <label key={provider.id} className={`flex min-w-0 items-start gap-3 rounded-lg border p-3 ${!provider.connected || !provider.enabled ? "opacity-60" : "cursor-pointer"}`}><Checkbox checked={providerIds.includes(provider.id)} disabled={!provider.connected || !provider.enabled} onCheckedChange={checked => { setProviderIds(current => checked ? [...current, provider.id] : current.filter(id => id !== provider.id)); change(draft) }} className="mt-0.5" /><span className="grid min-w-0 gap-1"><span className="flex flex-wrap items-center gap-2 text-sm font-medium">{provider.name}<Badge variant={!provider.connected || !provider.enabled ? "secondary" : provider.canPurchase ? "success" : "outline"}>{!provider.connected ? "Not connected" : !provider.enabled ? "No company access" : provider.environment === "test" ? "Test account" : provider.canPurchase ? provider.scope === "freight" ? "Rates + booking" : "Rates + labels" : provider.purchaseSupported ? "Setup required" : "Rates only"}</Badge></span><span className="break-words text-xs text-muted-foreground">{provider.note}</span></span></label>)}</CardContent></Card>
            {workspace.warehouses.length > 0 && <Field id="label-warehouse" title="Start with a warehouse address"><Select value={warehouseId} onValueChange={id => { setWarehouseId(id); const warehouse = workspace.warehouses.find(row => row.id === id); if (warehouse) change({ ...draft, from: warehouse.address }) }}><SelectTrigger id="label-warehouse" className="w-full sm:max-w-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="custom">Custom ship-from address</SelectItem>{workspace.warehouses.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}</SelectContent></Select></Field>}
            <div className="grid min-w-0 gap-4 lg:grid-cols-2"><AddressFields disabled={Boolean(busy) || !workspace.canPurchase} title="Ship from" prefix="label-from" value={draft.from} onChange={from => { setWarehouseId("custom"); change({ ...draft, from }) }} /><div className="grid min-w-0 gap-2"><AddressFields disabled={Boolean(busy) || !workspace.canPurchase} title="Ship to" prefix="label-to" value={draft.to} onChange={to => change({ ...draft, to })} /><label className="flex items-center gap-2 text-sm"><Checkbox checked={draft.residential !== false} onCheckedChange={checked => change({ ...draft, residential: checked === true })} />Residential destination for direct UPS</label></div></div>
            <Card className="min-w-0"><CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><Package className="size-4 text-muted-foreground" />Package</CardTitle><CardDescription>Use the packed weight and the outside dimensions.</CardDescription></CardHeader><CardContent className="grid gap-4">
              <Field id="label-preset" title="Package preset"><Select value={presetId} onValueChange={id => { setPresetId(id); const preset = workspace.packagePresets.find(row => row.id === id); if (preset) change({ ...draft, parcel: { weight: preset.weight || "", length: preset.length || "", width: preset.width || "", height: preset.height || "", weightUnit: preset.weightUnit || "lb", dimensionUnit: preset.dimensionUnit || "in" } }) }}><SelectTrigger id="label-preset" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="custom">Custom package</SelectItem>{workspace.packagePresets.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}</SelectContent></Select></Field>
              <div className="grid gap-3 sm:grid-cols-2"><Field id="label-weight" title="Weight *"><Input id="label-weight" type="number" min="0.01" max="10000" step="any" required value={draft.parcel.weight} onChange={event => { setPresetId("custom"); change({ ...draft, parcel: { ...draft.parcel, weight: event.target.value } }) }} /></Field><Field id="label-weight-unit" title="Weight unit"><Select value={draft.parcel.weightUnit} onValueChange={weightUnit => change({ ...draft, parcel: { ...draft.parcel, weightUnit } })}><SelectTrigger id="label-weight-unit" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{[["lb", "Pounds (lb)"], ["oz", "Ounces (oz)"], ["kg", "Kilograms (kg)"], ["g", "Grams (g)"]].map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></Field></div>
              <div className="grid grid-cols-3 gap-3">{(["length", "width", "height"] as const).map(key => <Field key={key} id={`label-${key}`} title={`${key[0].toUpperCase()}${key.slice(1)} *`}><Input id={`label-${key}`} type="number" min="0.01" max="10000" step="any" required value={draft.parcel[key]} onChange={event => { setPresetId("custom"); change({ ...draft, parcel: { ...draft.parcel, [key]: event.target.value } }) }} /></Field>)}</div>
              <div className="grid gap-3 sm:grid-cols-2"><Field id="label-dimension-unit" title="Dimension unit"><Select value={draft.parcel.dimensionUnit} onValueChange={dimensionUnit => change({ ...draft, parcel: { ...draft.parcel, dimensionUnit } })}><SelectTrigger id="label-dimension-unit" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="in">Inches (in)</SelectItem><SelectItem value="cm">Centimeters (cm)</SelectItem></SelectContent></Select></Field><Field id="label-ship-date" title="Ship date *"><Input id="label-ship-date" type="date" min={today()} max={new Date(Date.now() + 7 * 86400000).toLocaleDateString("en-CA", { timeZone: "America/New_York" })} required value={draft.shipDate} onChange={event => change({ ...draft, shipDate: event.target.value })} /></Field></div>
              {showUsps && <UspsFields value={draft.uspsOptions || emptyUspsOptions()} onChange={uspsOptions => change({ ...draft, uspsOptions })} />}
              {showFreight && <div className="grid gap-3 rounded-lg border p-3"><label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={Boolean(draft.freight)} onCheckedChange={checked => change({ ...draft, freight: checked ? emptyFreight() : undefined })} />Include EchoSync LTL freight</label>{draft.freight && <FreightFields value={draft.freight} shipDate={draft.shipDate} onChange={freight => change({ ...draft, freight })} />}</div>}
              <Field id="label-reference" title="Reference / purpose (optional)"><Input id="label-reference" maxLength={80} placeholder="Sample, office shipment, supplier return…" value={draft.reference} onChange={event => change({ ...draft, reference: event.target.value })} /></Field>
            </CardContent></Card>
          </fieldset>
          <Card className="min-w-0 xl:sticky xl:top-24"><CardHeader><CardTitle className="text-base">Compare shipping rates</CardTitle><CardDescription>Enabled services available to buy from your selected accounts, sorted by price.</CardDescription></CardHeader><CardContent className="grid min-w-0 gap-4">
            <Button type="submit" disabled={!connected || !workspace.canPurchase || Boolean(busy)} className="w-full">{busy === "rates" ? <Loader2 className="size-4 animate-spin" /> : <Truck className="size-4" />}{quote ? "Refresh rates" : "Get rates"}</Button>
            {!quote && <div className="rounded-lg border border-dashed px-5 py-8 text-center text-sm text-muted-foreground"><Package className="mx-auto mb-3 size-7 opacity-50" />Enter both addresses and your package details to see prices.</div>}
            {quote && <><div className="grid gap-2" aria-label="Shipping account results">{quote.providers.map(provider => { const count = purchasableRates.filter(row => row.provider === provider.id).length; const reason = quote.rates.find(row => row.provider === provider.id && row.unavailableReason)?.unavailableReason; return <div key={provider.id} className="rounded-md border p-2 text-xs"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{provider.name}</span><Badge variant={count ? "success" : provider.status === "error" ? "warning" : "secondary"}>{count} services</Badge></div><p className="mt-1 break-words text-muted-foreground">{count ? count + " enabled services ready to buy." : reason || provider.message}</p></div> })}</div><p className="text-xs text-muted-foreground">{expired ? "Rates expired. Refresh rates to continue." : `Quote valid until ${new Date(quote.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`} Changing shipment details clears these rates.</p>
              <ScrollArea className={purchasableRates.length > 4 ? "h-[min(55dvh,30rem)]" : ""}><div className="grid gap-2 pr-2" role="radiogroup" aria-label="Shipping rates">{purchasableRates.map(row => <label key={row.id} className={`flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-3 ${selectedRateId === row.id ? "border-primary bg-primary/5" : ""} ${row.unavailableReason || expired ? "cursor-default opacity-60" : ""}`}><input type="radio" name="shipping-rate" value={row.id} checked={selectedRateId === row.id} disabled={Boolean(row.unavailableReason) || expired || Boolean(busy)} onChange={() => chooseRate(row)} className="mt-1 shrink-0 accent-blue-600" /><span className="grid min-w-0 flex-1 gap-1"><span className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{row.carrier}</span><span className="font-semibold tabular-nums">{price(row.amount, row.currency)}</span></span><span className="break-words text-sm">{row.service}</span><span className="break-words text-xs text-muted-foreground">{row.providerLabel}{row.accountLabel ? ` · ${row.accountLabel}` : ""}</span>{/media mail|library mail|bound printed matter/i.test(row.service) && <span className="text-xs text-amber-800 dark:text-amber-300">Restricted contents: confirm this shipment qualifies for the selected service.</span>}{row.warning && <span className="break-words text-xs text-muted-foreground">{row.warning}</span>}{row.deliveryEstimate && <span className="text-xs text-muted-foreground">Estimated delivery: {Number.isFinite(Date.parse(row.deliveryEstimate)) ? new Date(row.deliveryEstimate).toLocaleDateString() : row.deliveryEstimate}</span>}{row.id === quote.rates.find(item => !item.unavailableReason && item.currency === row.currency)?.id && !row.unavailableReason && <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Lowest label purchase rate</span>}{row.unavailableReason && <span className="text-xs text-amber-800 dark:text-amber-300">{row.unavailableReason}</span>}</span></label>)}</div></ScrollArea>
              {!purchasableRates.length && <p role="status" className="text-sm text-muted-foreground">No enabled services are ready to buy for this package. Check shipment details, carrier settings, and unavailable-service reasons.</p>}
              {unavailableRates.length > 0 && <Collapsible><CollapsibleTrigger asChild><Button type="button" variant="outline" className="w-full whitespace-normal">Unavailable services ({unavailableRates.length})</Button></CollapsibleTrigger><CollapsibleContent className="mt-2 grid gap-2">{unavailableRates.map(row => <div key={row.id} className="rounded-md border p-3 text-xs"><p className="font-medium">{row.carrier} · {row.service}</p><p className="mt-1 text-muted-foreground">{row.providerLabel}</p><p className="mt-1 break-words text-amber-800 dark:text-amber-300">{row.reason}</p></div>)}</CollapsibleContent></Collapsible>}
              {rate && Boolean(rate.serviceOptions?.length) && <ShippingLabelOptions key={rate.id} options={rate.serviceOptions || []} choices={serviceChoices} currency={rate.currency} disabled={Boolean(busy)} insured={insuranceEnabled} onInsuranceChange={setInsuranceEnabled} onChange={(key,value) => { setServiceChoices(current => ({ ...current, [key]: value })); setConfirmServiceCharges(false) }} />}
              {rate && <Button type="button" className="w-full" disabled={expired || Boolean(busy) || Boolean(rate.unavailableReason) || missingOptions} onClick={() => setConfirmOpen(true)}>{freightSelected ? "Review freight booking" : "Review purchase"} · {price(rate.amount, rate.currency)}<ArrowRight className="size-4" /></Button>}
            </>}
            <p className="text-xs text-muted-foreground">Domestic US packages. Postage is charged to your connected shipping account after you confirm.</p>
          </CardContent></Card>
        </form>
      </TabsContent>
      <TabsContent value="history" className="mt-4 min-w-0"><Card className="min-w-0"><CardHeader><CardTitle className="text-base">Label history</CardTitle><CardDescription>Purchased labels, tracking, and purchase attempts. Open a saved label to print another copy.</CardDescription></CardHeader><CardContent className="min-w-0">
        {!workspace.labels.length ? <div className="grid justify-items-center gap-2 py-12 text-center"><Printer className="size-8 text-muted-foreground" /><p className="font-medium">No shipping labels yet</p><p className="text-sm text-muted-foreground">Your labels will appear here after your first purchase.</p></div> : <>
          <div className="grid gap-3 md:hidden">{workspace.labels.map(label => <div key={label.id} className="min-w-0 rounded-lg border p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="break-words font-medium">{label.shipment.to.name}</p><p className="break-words text-xs text-muted-foreground">{label.shipment.reference || label.id.slice(0, 8)}</p></div>{rowActions(label)}</div><div className="my-2 flex flex-wrap items-center justify-between gap-2"><LabelStatus status={label.status} /><span className="text-sm font-medium">{price(label.actualCost?.amount ?? label.rate.amount, label.actualCost?.currency || label.rate.currency)}</span></div><p className="break-words text-sm">{label.rate.carrier} · {label.rate.service}</p><p className="mt-1 break-all text-xs text-muted-foreground">{label.trackingNumber || label.message}</p><p className="mt-2 text-xs text-muted-foreground">{new Date(label.createdAt).toLocaleString()} · {label.createdBy}</p></div>)}</div>
          <div className="hidden overflow-x-auto md:block"><Table><TableHeader><TableRow><TableHead>Created / reference</TableHead><TableHead>Ship to</TableHead><TableHead>Carrier / service</TableHead><TableHead>Status</TableHead><TableHead>Cost</TableHead><TableHead>Tracking / reference</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader><TableBody>{workspace.labels.map(label => <TableRow key={label.id}><TableCell><p>{new Date(label.createdAt).toLocaleDateString()}</p><p className="max-w-40 truncate text-xs text-muted-foreground" title={label.shipment.reference}>{label.shipment.reference || label.id.slice(0, 8)}</p></TableCell><TableCell><p className="max-w-44 truncate">{label.shipment.to.name}</p><p className="text-xs text-muted-foreground">{label.shipment.to.city}, {label.shipment.to.state}</p></TableCell><TableCell><p>{label.rate.carrier}</p><p className="max-w-48 truncate text-xs text-muted-foreground" title={label.rate.service}>{label.rate.service}</p></TableCell><TableCell><LabelStatus status={label.status} /></TableCell><TableCell className="tabular-nums">{price(label.actualCost?.amount ?? label.rate.amount, label.actualCost?.currency || label.rate.currency)}</TableCell><TableCell className="max-w-48 break-all text-xs">{label.trackingNumber || label.carrierShipmentId || "—"}</TableCell><TableCell>{rowActions(label)}</TableCell></TableRow>)}</TableBody></Table></div>
        </>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>Page {workspace.page}{loading ? " · Refreshing…" : ""}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={workspace.page <= 1 || loading} onClick={() => void load(workspace.page - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={!workspace.hasMore || loading} onClick={() => void load(workspace.page + 1)}>Next</Button></div></div>
      </CardContent></Card></TabsContent>
    </Tabs>}

    <Dialog open={confirmOpen} onOpenChange={open => { if (busy !== "purchase") setConfirmOpen(open) }}><DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-xl" showCloseButton={busy !== "purchase"}><DialogHeader><DialogTitle>{freightSelected ? "Review freight booking" : "Review label purchase"}</DialogTitle><DialogDescription>{freightSelected ? "Confirm the carrier, contacts, availability, and quoted freight charge before booking." : "Confirm the addresses, package, and postage before buying."}</DialogDescription></DialogHeader>{quote && rate && <><div className="grid min-h-0 gap-4 overflow-y-auto pr-1"><div className="grid gap-4 sm:grid-cols-2"><AddressSummary title="Ship from" address={quote.shipment.from} /><AddressSummary title="Ship to" address={quote.shipment.to} /></div><div className="rounded-lg border p-3 text-sm"><p className="font-medium">{rate.carrier} · {rate.service}</p><p className="text-xs text-muted-foreground">{rate.providerLabel} · {rate.accountLabel}</p>{rate.serviceOptions?.filter(option => serviceChoices[option.key]).map(option => <p key={option.key} className="mt-1 break-words text-xs text-muted-foreground">{labelOptionSummary(option, serviceChoices[option.key], rate.currency)}</p>)}<p className="mt-1 text-muted-foreground">{quote.shipment.parcel.weight} {quote.shipment.parcel.weightUnit} · {quote.shipment.parcel.length} × {quote.shipment.parcel.width} × {quote.shipment.parcel.height} {quote.shipment.parcel.dimensionUnit}</p><p className="text-muted-foreground">Ship date: {quote.shipment.shipDate}</p>{quote.shipment.reference && <p className="break-words text-muted-foreground">Reference: {quote.shipment.reference}</p>}<div className="mt-3 flex items-center justify-between border-t pt-3 font-semibold"><span>{freightSelected ? "Quoted freight charge" : changedOptions ? "Quoted postage" : "Postage"}</span><span className="text-xl tabular-nums">{price(rate.amount, rate.currency)}</span></div></div><p className="text-xs text-muted-foreground">{freightSelected ? "This submits a freight booking to Echo using the selected quote. Freight is billed to your connected Echo account; the bill of lading is available for printing after Echo prepares it." : <>This purchases one shipping label using the saved quote. Payment is handled by your {rate.providerLabel} account.</>}</p>{freightSelected && quote.shipment.freight && <div className="grid gap-1 rounded-lg border p-3 text-sm"><p className="font-medium">Freight booking details</p><p className="break-words">{quote.shipment.freight.description}</p><p>Class {quote.shipment.freight.class} · NMFC {quote.shipment.freight.nmfcNumber}</p><p>{quote.shipment.freight.pallets} pallets · {quote.shipment.freight.packageQuantity} {quote.shipment.freight.packageType.toLowerCase()}</p><p>Pickup: {quote.shipment.shipDate}, {quote.shipment.freight.pickupStart}–{quote.shipment.freight.pickupEnd}</p><p>Delivery availability: {quote.shipment.freight.deliveryDate}, {quote.shipment.freight.deliveryStart}–{quote.shipment.freight.deliveryEnd}</p><p className="break-words text-xs text-muted-foreground">{quote.shipment.freight.originResidential ? "Residential pickup. " : "Business pickup. "}{quote.shipment.freight.residential ? "Residential delivery. " : "Business delivery. "}{quote.shipment.freight.originLiftgate ? "Pickup liftgate included. " : ""}{quote.shipment.freight.deliveryLiftgate ? "Delivery liftgate included." : ""}</p></div>}
            {freightSelected && <label className="flex items-start gap-2 rounded-lg border p-3 text-sm"><Checkbox checked={confirmFreightBooking} onCheckedChange={checked => setConfirmFreightBooking(checked === true)} className="mt-0.5" /><span>I confirm the nonhazardous contents, pickup/delivery contacts and availability shown. Submit this freight booking to Echo.</span></label>}{rate.restrictedService && <label className="flex items-start gap-2 rounded-lg border p-3 text-sm"><Checkbox checked={confirmRestrictedContents} onCheckedChange={checked => setConfirmRestrictedContents(checked === true)} className="mt-0.5" /><span>I confirm the package contents qualify for {rate.service} under the carrier's rules.</span></label>}{changedOptions && <label className="flex items-start gap-2 rounded-lg border p-3 text-sm"><Checkbox checked={confirmServiceCharges} onCheckedChange={checked => setConfirmServiceCharges(checked === true)} className="mt-0.5" /><span>I confirm the selected add-on services. Their charges may be added to the quoted postage by the carrier.</span></label>}{expired && <p className="text-sm text-destructive">This quote expired. Close this review and refresh rates.</p>}</div><DialogFooter className="border-t pt-3 pb-[env(safe-area-inset-bottom)]"><Button variant="outline" disabled={busy === "purchase"} onClick={() => setConfirmOpen(false)}>Back</Button><Button disabled={Boolean(busy) || expired || missingOptions || Boolean(changedOptions && !confirmServiceCharges) || Boolean(rate.restrictedService && !confirmRestrictedContents) || Boolean(freightSelected && !confirmFreightBooking)} onClick={() => void purchase()}>{busy === "purchase" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}{freightSelected ? "Book freight" : "Buy label"} · {price(rate.amount, rate.currency)}</Button></DialogFooter></>}</DialogContent></Dialog>

    <Dialog open={Boolean(activeLabel)} onOpenChange={open => { if (!open) setActiveLabel(null) }}><DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-3xl"><DialogHeader><DialogTitle>{activeLabel?.labelReady ? activeLabel.documentName || "Your shipping label" : "Purchase status"}</DialogTitle><DialogDescription>{activeLabel?.message}</DialogDescription></DialogHeader>{activeLabel && <><div className="grid min-h-0 gap-4 overflow-y-auto pr-1"><div className="flex flex-wrap items-center justify-between gap-2"><LabelStatus status={activeLabel.status} /><span className="text-sm font-semibold">{price(activeLabel.actualCost?.amount ?? activeLabel.rate.amount, activeLabel.actualCost?.currency || activeLabel.rate.currency)}</span></div><div className="grid gap-4 sm:grid-cols-2"><AddressSummary title="Ship from" address={activeLabel.shipment.from} /><AddressSummary title="Ship to" address={activeLabel.shipment.to} /></div><p className="break-words text-sm">{activeLabel.rate.carrier} · {activeLabel.rate.service}</p>{activeLabel.carrierShipmentId && activeLabel.rate.provider === "echosync" && <p className="break-all text-sm"><span className="text-muted-foreground">Echo shipment ID: </span>{activeLabel.carrierShipmentId}</p>}{activeLabel.trackingNumber && <p className="break-all text-sm"><span className="text-muted-foreground">Tracking: </span>{activeLabel.trackingNumber}</p>}{activeLabel.labelReady && <>{!previewOpen ? <Button type="button" variant="outline" onClick={() => setPreviewOpen(true)}>Preview {activeLabel.documentName?.toLowerCase() || "label"}</Button> : activeLabel.labelFormat === "GIF" ? <img src={activeLabel.labelUrl} alt="Shipping label preview" className="mx-auto max-h-[40dvh] max-w-full border bg-white object-contain" /> : <iframe key={activeLabel.id} title="Shipping label PDF preview" src={`${activeLabel.labelUrl}#view=FitH`} className="hidden h-[40dvh] w-full rounded-lg border bg-white sm:block" />}<p className="text-xs text-muted-foreground">{activeLabel.rate.provider === "echosync" ? "Print the bill of lading at its original paper size. Document availability depends on Echo preparing the BOL." : "Print at actual size / 100% scale on matching label paper, with page headers and footers disabled."}</p></>}</div><DialogFooter className="flex-wrap border-t pt-3 pb-[env(safe-area-inset-bottom)]">{activeLabel.labelReady ? <><Button variant="outline" asChild><a href={`${activeLabel.labelUrl}?download=1`}><Download className="size-4" />Download {activeLabel.labelFormat || "PDF"}</a></Button><Button asChild><a href={activeLabel.labelFormat === "GIF" ? `${activeLabel.labelUrl}?print=1` : activeLabel.labelUrl} target="_blank" rel="noreferrer"><Printer className="size-4" />Open document / print<ExternalLink className="size-3" /></a></Button></> : workspace?.canPurchase && <Button disabled={Boolean(busy)} onClick={() => void recover(activeLabel)}>{busy === activeLabel.id ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}Check purchase status</Button>}</DialogFooter></>}</DialogContent></Dialog>
  </div>
}
