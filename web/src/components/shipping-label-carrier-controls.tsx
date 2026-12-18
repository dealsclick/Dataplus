import { useEffect, useState } from "react"
import { ChevronDown, Loader2, RefreshCw, Save, Truck } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/client-api"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"

type Service = { id: string; familyId: string; name: string; enabled: boolean; specialPurpose: boolean; providers: string[] }
type Carrier = { id: string; name: string; kind: "carrier" | "provider"; enabled: boolean; services: Service[] }
type Preferences = { revision: number; carriers: Carrier[]; persistent: boolean; canManage: boolean }
const endpoint = "/api/shipping-labels/carriers"

export function ShippingLabelCarrierControls({ active, onSaved }: { active: boolean; onSaved: () => Promise<void> }) {
 const [saved, setSaved] = useState<Preferences | null>(null)
 const [carriers, setCarriers] = useState<Carrier[]>([])
 const [query, setQuery] = useState("")
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState("")
 const [opened, setOpened] = useState<string[]>(["ups"])
 const dirty = Boolean(saved && JSON.stringify(carriers) !== JSON.stringify(saved.carriers))
 async function load() {
  setBusy(true); setError("")
  try { const result = await api<Preferences>(endpoint); setSaved(result); setCarriers(result.carriers) }
  catch (failure) { setError(failure instanceof Error ? failure.message : "Carrier preferences could not be loaded.") }
  finally { setBusy(false) }
 }
 useEffect(() => { if (active && !dirty) void load() }, [active])
 async function save() {
  if (!saved || !saved.canManage || busy) return
  setBusy(true); setError("")
  try {
   const result = await api<Preferences>(endpoint, { method: "PUT", body: JSON.stringify({ revision: saved.revision, carriers: carriers.map(carrier => ({ id: carrier.id, enabled: carrier.enabled, services: carrier.services.map(service => ({ id: service.id, enabled: service.enabled })) })) }) })
   setSaved(result); setCarriers(result.carriers); await onSaved(); toast.success("Labels carrier preferences saved.")
  } catch (failure) { setError(failure instanceof Error ? failure.message : "Carrier preferences could not be saved.") }
  finally { setBusy(false) }
 }
 const editable = Boolean(saved?.canManage && saved.persistent && !busy)
 const matches = (name: string) => name.toLowerCase().includes(query.trim().toLowerCase())
 function setCarrier(id: string, enabled: boolean) { setCarriers(rows => rows.map(carrier => carrier.id === id ? { ...carrier, enabled } : carrier)) }
 function setService(carrierId: string, id: string, enabled: boolean) { setCarriers(rows => rows.map(carrier => carrier.id === carrierId ? { ...carrier, services: carrier.services.map(service => service.id === id ? { ...service, enabled } : service) } : carrier)) }
 function serviceSwitch(carrier: Carrier, service: Service, parentEnabled = true) {
  return <div key={service.id} className="flex min-w-0 items-start justify-between gap-3 rounded-md border p-3">
   <div className="min-w-0"><Label htmlFor={`labels-service-${service.id}`} className="break-words text-sm font-normal">{service.name}</Label>{service.specialPurpose && <Badge variant="warning" className="mt-1">Special-purpose service</Badge>}</div>
   <Switch id={`labels-service-${service.id}`} aria-label={`Enable ${service.name}`} checked={service.enabled} disabled={!editable || !carrier.enabled || !parentEnabled} onCheckedChange={enabled => setService(carrier.id, service.id, enabled)} />
  </div>
 }
 return <Card className="min-w-0">
  <CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><CardTitle>Labels carriers & services</CardTitle><CardDescription className="mt-2">These choices belong to Labels. They are independent from Fulfillment settings and automatic shipping rules.</CardDescription></div><Button variant="outline" size="sm" disabled={busy} onClick={() => void load()}><RefreshCw className="size-4" />Reload saved choices</Button></div></CardHeader>
  <CardContent className="grid min-w-0 gap-4">
   {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
   {busy && !saved && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading carrier choices…</p>}
   {saved && <>
    {!saved.canManage && <p className="text-sm text-muted-foreground">Your account can view these choices. Settings edit permission is required to save changes.</p>}
    {!saved.persistent && <p className="text-sm text-muted-foreground">Saving these choices requires PostgreSQL.</p>}
    <Input aria-label="Find a carrier or service" placeholder="Find UPS Next Day Air, USPS, FedEx…" value={query} onChange={event => setQuery(event.target.value)} />
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">{carriers.filter(carrier => !query || matches(carrier.name) || carrier.services.some(service => matches(service.name))).map(carrier => {
     const groups = new Map<string, Service[]>()
     for (const service of carrier.services) groups.set(service.familyId, [...(groups.get(service.familyId) || []), service])
     return <Collapsible key={carrier.id} open={opened.includes(carrier.id) || Boolean(query)} onOpenChange={open => setOpened(current => open ? [...new Set([...current, carrier.id])] : current.filter(id => id !== carrier.id))} className="min-w-0 rounded-lg border">
      <div className="flex min-w-0 items-start justify-between gap-3 p-4"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><Truck className="size-4 shrink-0 text-muted-foreground" /><Label htmlFor={`labels-carrier-${carrier.id}`} className="break-words font-medium">{carrier.name}</Label><Badge variant={carrier.enabled ? "success" : "secondary"}>{carrier.enabled ? "On" : "Off"}</Badge></div><p className="mt-1 text-xs text-muted-foreground">{carrier.kind === "provider" ? "Rate provider" : `${carrier.services.filter(service => service.enabled).length} of ${carrier.services.length} services selected`}</p></div><Switch id={`labels-carrier-${carrier.id}`} aria-label={`Enable ${carrier.name} for Labels`} checked={carrier.enabled} disabled={!editable} onCheckedChange={enabled => setCarrier(carrier.id, enabled)} /></div>
      {carrier.services.length > 0 ? <><CollapsibleTrigger asChild><Button variant="ghost" size="sm" className="w-full justify-between rounded-t-none border-t px-4">Shipping services<ChevronDown className="size-4" /></Button></CollapsibleTrigger><CollapsibleContent className="grid min-w-0 gap-2 border-t p-3">{[...groups.entries()].filter(([, services]) => !query || matches(carrier.name) || services.some(service => matches(service.name))).map(([familyId, services]) => {
       const parent = services.find(service => service.id === familyId)
       const variants = services.filter(service => service.id !== parent?.id)
       return <div key={familyId} className="grid min-w-0 gap-2">{parent ? serviceSwitch(carrier, parent) : services.map(service => serviceSwitch(carrier, service))}{parent && variants.length > 0 && <Collapsible className="min-w-0 pl-3"><CollapsibleTrigger asChild><Button variant="ghost" size="sm" className="w-full justify-start whitespace-normal text-xs">Individual variants ({variants.length})<ChevronDown className="size-3" /></Button></CollapsibleTrigger><CollapsibleContent className="grid min-w-0 gap-2">{variants.map(service => serviceSwitch(carrier, service, parent.enabled))}</CollapsibleContent></Collapsible>}</div>
      })}</CollapsibleContent></> : <p className="border-t p-4 text-xs text-muted-foreground">{carrier.id === "veeqo" ? "Veeqo uses the delivery carriers and services selected in this workspace." : "Connected carrier access and freight requirements still apply."}</p>}
     </Collapsible>
    })}</div>
    <p className="text-xs text-muted-foreground">Get rates to discover additional services offered for your package. New standard services are included unless disabled. Special-purpose mailing services start off. Enabling a service keeps carrier eligibility and account setup checks.</p>
   </>}
  </CardContent>
  {saved?.canManage && <CardFooter className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-b-lg border-t bg-card py-4 sm:bottom-3"><p className="text-xs text-muted-foreground">{dirty ? "Unsaved Labels changes" : "Saved Labels preferences"}</p><Button disabled={!dirty || !editable} onClick={() => void save()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Save Labels preferences</Button></CardFooter>}
 </Card>
}
