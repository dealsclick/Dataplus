import { TaxJarMappings, TaxClassificationDetails, type TaxClassification } from "./taxjar-mappings"
import { api } from "@/lib/client-api"
import { useEffect, useId, useState } from "react"
import { CheckCircle2, Loader2, Plus, RefreshCw, Save, Trash2 } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"

export type CheckoutTotals = { status: string; checkoutReady: boolean; estimateOnly: boolean; rateId?: string; subtotalMinor?: number; shippingAmountMinor?: number; taxAmountMinor: number | null; totalAmountMinor: number | null; currency?: string; expiresAt?: string; tax?: { sandbox: boolean; hasNexus: boolean; freightTaxable: boolean; environment: string }; error?: { message: string }; classification?: TaxClassification }
type Nexus = { country: string; state: string; postalCode: string; city: string; line1: string }
type Config = { revision: number; enabled: boolean; source: string; environment: string; nexusAddresses: Nexus[]; tokenConfigured: boolean; canManage: boolean; encryptionConfigured: boolean; verifiedAt?: string | null }
type Request = <T>(path: string, method?: string, data?: unknown) => Promise<T>
type Action = "save" | "test" | "calculate" | "reload"
const money = (value?: number | null) => value == null ? "Not calculated" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value / 100)
const successStyle = "border-emerald-500/40 bg-emerald-100 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-100"

export function CheckoutTaxSummary({ value }: { value?: CheckoutTotals | null }) {
  if (!value) return null
  return <div className="grid min-w-0 gap-2 rounded-lg border p-3">
    <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium">Checkout totals</p><Badge variant={value.checkoutReady ? "success" : value.status === "unavailable" ? "destructive" : "warning"}>{value.tax?.sandbox ? "TaxJar sandbox" : value.checkoutReady ? "Calculated" : "Estimate / review"}</Badge></div>
    {value.error ? <p className="text-sm text-destructive">{value.error.message}</p> : <>
      <div className="flex justify-between gap-3 text-sm"><span>Merchandise</span><span>{money(value.subtotalMinor)}</span></div>
      <div className="flex justify-between gap-3 text-sm"><span>Selected shipping</span><span>{money(value.shippingAmountMinor)}</span></div>
      <div className="flex justify-between gap-3 text-sm"><span>Sales tax</span><span>{money(value.taxAmountMinor)}</span></div>
      <div className="flex justify-between gap-3 border-t pt-2 text-sm font-semibold"><span>Total</span><span>{money(value.totalAmountMinor)}</span></div>
    </>}
    {value.tax?.sandbox && <p className="text-xs text-muted-foreground">Sandbox validates the integration. Use a production connection and full address for final checkout tax.</p>}
    {value.estimateOnly && !value.tax?.sandbox && <p className="text-xs text-muted-foreground">Enter complete origin and destination addresses for final checkout tax.</p>}
    {value.tax && <p className="text-xs text-muted-foreground">TaxJar: {value.tax.hasNexus ? "nexus applies" : "no nexus returned"} · {value.tax.freightTaxable ? "shipping is taxable" : "shipping is not taxable"}</p>}
    <TaxClassificationDetails key={`${value.classification?.revision}:${value.classification?.resolved}`} value={value.classification} />
  </div>
}

export function TaxJarSettings({ endpoint, request, title = "TaxJar", company = false }: { endpoint: string; request: Request; title?: string; company?: boolean }) {
  const id = useId()
  const [saved, setSaved] = useState<Config | null>(null), [draft, setDraft] = useState<Config | null>(null), [token, setToken] = useState("")
  const [action, setAction] = useState<Action | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState("")
  const [fromZip, setFromZip] = useState(""), [fromState, setFromState] = useState(""), [toZip, setToZip] = useState(""), [toState, setToState] = useState("")
  const [street, setStreet] = useState(""), [city, setCity] = useState(""), [subtotal, setSubtotal] = useState(""), [shipping, setShipping] = useState("0"), [taxCode, setTaxCode] = useState("")
  const [sku, setSku] = useState(""), [unspsc, setUnspsc] = useState("")
  const [totals, setTotals] = useState<CheckoutTotals | null>(null)
  const busy = action !== null
  const dirty = Boolean(saved && draft && (JSON.stringify(saved) !== JSON.stringify(draft) || token.trim()))
  const editable = Boolean(draft?.canManage && !busy)
  const savedTokenMatches = Boolean(saved?.tokenConfigured && saved.environment === draft?.environment && saved.source === draft?.source)
  const replacingToken = Boolean(savedTokenMatches && token.trim())

  function accept(result: Config) { setSaved(result); setDraft(result); setToken("") }
  useEffect(() => {
    let active = true
    setSaved(null); setDraft(null); setToken(""); setError(""); setNotice("")
    void request<Config>(endpoint).then(result => { if (active) accept(result) }).catch(value => { if (active) setError(value instanceof Error ? value.message : "TaxJar settings could not be loaded.") })
    return () => { active = false }
  }, [endpoint])
  useEffect(() => { setTotals(null) }, [endpoint, saved?.revision, fromZip, fromState, toZip, toState, street, city, subtotal, shipping, taxCode, sku, unspsc])

  async function perform(next: Action, work: () => Promise<void>) {
    setAction(next); setError(""); setNotice("")
    try { await work() } catch (value) { setError(value instanceof Error ? value.message : "TaxJar request failed.") } finally { setAction(null) }
  }
  async function save() {
    if (!draft) return
    await perform("save", async () => {
      const result = await request<Config>(endpoint, "PUT", { revision: draft.revision, enabled: draft.enabled, source: draft.source, environment: draft.environment, nexusAddresses: draft.nexusAddresses, ...(token.trim() ? { token: token.trim() } : {}) })
      accept(result)
      setNotice(replacingToken ? "API token updated. Test the saved TaxJar connection." : "TaxJar settings saved. Test the saved connection.")
    })
  }
  async function test() {
    await perform("test", async () => {
      await request(endpoint + "/test", "POST", {})
      accept(await request<Config>(endpoint))
    })
  }
  async function reload() { await perform("reload", async () => accept(await request<Config>(endpoint))) }

  return <div className="grid min-w-0 gap-4">
    {error && <Alert variant="destructive"><AlertTitle>TaxJar request needs attention</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
    {notice && <Alert role="status" className={successStyle}><CheckCircle2 /><AlertDescription className="text-inherit">{notice}</AlertDescription></Alert>}
    <Card className="min-w-0">
      <CardHeader><CardTitle>{title}</CardTitle><CardDescription>{company ? "This company's tax settings are independent from native DataPlus and other shipping customers." : "This connection is independent from other DataPlus and Shipping Services tax accounts."}</CardDescription></CardHeader>
      {!draft ? <CardContent>{error ? <Button variant="outline" onClick={() => void reload()} disabled={busy}>Retry TaxJar settings</Button> : "Loading TaxJar settings…"}</CardContent> : <CardContent className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <section aria-labelledby={id + "-nexus-title"} className="order-last grid min-w-0 gap-3 rounded-lg border p-3 lg:order-first">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 id={id + "-nexus-title"} className="text-sm font-medium">{draft.source === "managed" ? "Company nexus addresses (required)" : "Nexus address overrides (optional)"}</h3><Button type="button" variant="outline" size="sm" disabled={!editable || draft.nexusAddresses.length >= 50} onClick={() => setDraft({ ...draft, nexusAddresses: [...draft.nexusAddresses, { country: "US", state: "", postalCode: "", city: "", line1: "" }] })}><Plus className="size-4" />Add address</Button></div>
          <p className="text-xs text-muted-foreground">Use the merchant's registered tax locations. {draft.source === "managed" ? "Managed companies must supply their own nexus addresses." : "Leave empty to use this TaxJar account's state settings."}</p>
          {!draft.nexusAddresses.length && <p className="rounded-md bg-muted/40 p-3 text-xs text-muted-foreground">{draft.source === "managed" ? "Add this company's nexus addresses before enabling managed tax calculation." : "No address overrides. TaxJar account settings apply."}</p>}
          {draft.nexusAddresses.map((address, index) => <div key={index} className="grid min-w-0 gap-3 rounded-md border p-3 sm:grid-cols-2">
            {([["state", "State"], ["postalCode", "ZIP code"], ["city", "City (optional)"], ["line1", "Street (optional)"]] as const).map(([key, label]) => <div key={key} className="grid min-w-0 gap-1"><Label htmlFor={`${id}-nexus-${index}-${key}`}>{label}</Label><Input id={`${id}-nexus-${index}-${key}`} value={address[key]} disabled={!editable} maxLength={key === "state" ? 2 : key === "postalCode" ? 10 : 160} onChange={event => setDraft({ ...draft, nexusAddresses: draft.nexusAddresses.map((row, i) => i === index ? { ...row, [key]: key === "state" ? event.target.value.toUpperCase() : event.target.value } : row) })} /></div>)}
            <Button type="button" variant="ghost" size="sm" className="justify-self-start" disabled={!editable} onClick={() => setDraft({ ...draft, nexusAddresses: draft.nexusAddresses.filter((_, i) => i !== index) })}><Trash2 className="size-4" />Remove address</Button>
          </div>)}
        </section>
        <section aria-labelledby={id + "-api-title"} className="order-first grid min-w-0 gap-4 rounded-lg border p-3 lg:order-last">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 id={id + "-api-title"} className="text-sm font-medium">API settings</h3><div className="flex items-center gap-2"><Label htmlFor={id + "-enabled"}>Enable tax calculations</Label><Switch id={id + "-enabled"} checked={draft.enabled} disabled={!editable} onCheckedChange={enabled => setDraft({ ...draft, enabled })} /></div></div>
          {!draft.canManage && <p className="text-xs text-muted-foreground">A company administrator can update this connection.</p>}
          {!draft.encryptionConfigured && <p className="text-sm text-destructive">Server credential encryption must be configured before saving a token.</p>}
          {company && <div className="grid gap-2"><Label htmlFor={id + "-account"}>TaxJar account</Label><Select value={draft.source} disabled={!editable} onValueChange={source => { setDraft({ ...draft, source }); setToken(""); setNotice("") }}><SelectTrigger id={id + "-account"} className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="own">Company's own TaxJar account</SelectItem><SelectItem value="managed">DataPlus managed TaxJar</SelectItem></SelectContent></Select></div>}
          <div className="grid gap-2"><Label htmlFor={id + "-environment"}>Environment</Label><Select value={draft.environment} disabled={!editable} onValueChange={environment => { setDraft({ ...draft, environment }); setToken(""); setNotice("") }}><SelectTrigger id={id + "-environment"} className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="sandbox">Sandbox</SelectItem><SelectItem value="production">Production</SelectItem></SelectContent></Select></div>
          {draft.source === "own" && <div className="grid gap-2"><Label htmlFor={id + "-token"}>{savedTokenMatches ? "Replace API token" : "API token"}</Label><Input id={id + "-token"} type="password" autoComplete="new-password" maxLength={200} value={token} disabled={!editable} onChange={event => { setToken(event.target.value); setNotice("") }} placeholder={savedTokenMatches ? "Enter a new token to replace the saved token" : "Enter this environment's TaxJar token"} /><p className="text-xs text-muted-foreground">{savedTokenMatches ? "A token is saved for this environment. Leave blank to keep it." : "Save a matching token for the selected environment."}</p></div>}
          <div className="grid gap-2 border-t pt-3">
            <div className="flex flex-wrap gap-2"><Button type="button" disabled={!editable || !dirty} onClick={() => void save()}>{action === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}{action === "save" ? "Saving…" : replacingToken ? "Update API token" : "Save API settings"}</Button><Button type="button" variant="outline" disabled={!editable || dirty || (draft.source === "own" && !savedTokenMatches)} onClick={() => void test()}>{action === "test" && <Loader2 className="size-4 animate-spin" />}{action === "test" ? "Testing TaxJar…" : "Test connection"}</Button><Button type="button" variant="ghost" size="icon" aria-label="Reload saved TaxJar settings" title="Reload saved TaxJar settings" disabled={busy} onClick={() => void reload()}><RefreshCw className="size-4" /></Button></div>
            {dirty && <p className="text-xs text-muted-foreground">Unsaved changes. Save before testing the connection.</p>}
          </div>
          {saved?.verifiedAt && !dirty && !error ? <Alert role="status" className={successStyle}><CheckCircle2 /><AlertTitle>TaxJar connection verified · {saved.environment === "production" ? "Production" : "Sandbox"}</AlertTitle><AlertDescription className="text-inherit">Last successful connection: <time dateTime={saved.verifiedAt}>{new Date(saved.verifiedAt).toLocaleString()}</time></AlertDescription></Alert> : <p className="text-xs text-muted-foreground">Last successful connection: {saved?.verifiedAt ? <time dateTime={saved.verifiedAt}>{new Date(saved.verifiedAt).toLocaleString()}</time> : "Not tested for the saved settings"}</p>}
        </section>
      </CardContent>}
    </Card>
    <TaxJarMappings endpoint={endpoint} request={request} onChanged={() => setTotals(null)} />
    <Card className="min-w-0"><CardHeader><CardTitle>Test tax calculation</CardTitle><CardDescription>Calculate a merchandise subtotal with a selected shipping charge. Checkout integrations can send individual cart items and product tax codes.</CardDescription></CardHeader><CardContent className="grid min-w-0 gap-4"><div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {([["From ZIP", fromZip, setFromZip], ["From state", fromState, setFromState], ["Destination ZIP", toZip, setToZip], ["Destination state", toState, setToState], ["Destination street (optional)", street, setStreet], ["Destination city (optional)", city, setCity], ["Merchandise subtotal ($)", subtotal, setSubtotal], ["Selected shipping ($)", shipping, setShipping], ["TaxJar product tax code (optional)", taxCode, setTaxCode], ["SKU (optional)", sku, setSku], ["UNSPSC (optional)", unspsc, setUnspsc]] as const).map(([label, value, set], index) => <div key={label} className="grid min-w-0 gap-1"><Label htmlFor={`${id}-test-${index}`}>{label}</Label><Input id={`${id}-test-${index}`} value={value} disabled={busy} onChange={event => set(label.toLowerCase().includes("state") ? event.target.value.toUpperCase() : event.target.value)} /></div>)}
    </div><Button type="button" className="justify-self-start" disabled={busy || !saved?.enabled || dirty || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(subtotal) || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(shipping)} onClick={() => void perform("calculate", async () => {
      setTotals(await request<CheckoutTotals>(endpoint + "/calculate", "POST", { cart: { items: [{ id: "test-item", quantity: 1, unitAmountMinor: Math.round(Number(subtotal) * 100), ...(sku.trim() ? { sku: sku.trim() } : {}), ...(unspsc.trim() ? { unspsc: unspsc.trim() } : {}), ...(taxCode ? { productTaxCode: taxCode } : {}) }] }, from: { country: "US", state: fromState, postalCode: fromZip }, to: { country: "US", state: toState, postalCode: toZip, line1: street, city }, shippingAmountMinor: Math.round(Number(shipping) * 100) }))
    })}>{action === "calculate" && <Loader2 className="size-4 animate-spin" />}Calculate tax</Button><CheckoutTaxSummary value={totals} /></CardContent></Card>
  </div>
}

export function NativeTaxJarSettings() { return <TaxJarSettings endpoint="/api/taxjar" title="DataPlus TaxJar" request={(path, method = "GET", data) => api(path, { method, ...(data === undefined ? {} : { body: JSON.stringify(data) }) })} /> }
