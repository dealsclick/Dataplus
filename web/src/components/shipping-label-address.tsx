import { useEffect, useRef, useState, type ReactNode } from "react"
import { CheckCircle2, Loader2, MapPin, Search } from "lucide-react"
import { api } from "@/lib/client-api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export type ShippingLabelAddress = { name: string; company: string; line1: string; line2: string; city: string; state: string; postalCode: string; country: string; phone: string; email: string }
type Candidate = Pick<ShippingLabelAddress, "line1" | "line2" | "city" | "state" | "postalCode" | "country">
type Assistance = { mode: "address" | "zip"; provider: string; status: string; message: string; candidates: Candidate[] }
const stateCodes = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ")
const identity = (value: ShippingLabelAddress) => JSON.stringify([value.line1, value.line2, value.city, value.state, value.postalCode, value.country])
const validZip = (zip: string) => /^\d{5}(?:-\d{4})?$/.test(zip.trim())
function Field({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <div className="grid min-w-0 gap-1.5"><Label htmlFor={id} className="text-xs text-muted-foreground">{title}</Label>{children}</div>
}

export function ShippingLabelAddressFields({ title, prefix, value, onChange, disabled = false }: { title: string; prefix: string; value: ShippingLabelAddress; onChange: (value: ShippingLabelAddress) => void; disabled?: boolean }) {
  const [result, setResult] = useState<Assistance | null>(null)
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const latest = useRef({ value, onChange }); latest.current = { value, onChange }
  const controller = useRef<AbortController | null>(null)
  const sequence = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const accepted = useRef("")
  const key = identity(value)
  const canVerify = Boolean(value.line1.trim() && (validZip(value.postalCode) || (value.city.trim() && value.state)))

  async function lookup(mode: "address" | "zip") {
    window.clearTimeout(timer.current); controller.current?.abort()
    const requestController = new AbortController(), ticket = ++sequence.current
    controller.current = requestController
    const snapshot = latest.current.value, requestedKey = identity(snapshot)
    setBusy(mode); setError(""); setResult(null); setNotice("")
    try {
      const body = mode === "zip" ? { postalCode: snapshot.postalCode, country: snapshot.country } : Object.fromEntries(["line1", "line2", "city", "state", "postalCode", "country"].map(field => [field, snapshot[field as keyof ShippingLabelAddress]]))
      const response = await api<Assistance>("/api/shipping-labels/address/" + (mode === "zip" ? "city-state" : "suggestions"), { method: "POST", body: JSON.stringify(body), signal: requestController.signal })
      if (!requestController.signal.aborted && sequence.current === ticket && identity(latest.current.value) === requestedKey) setResult(response)
    } catch (error) {
      if (!requestController.signal.aborted && sequence.current === ticket && identity(latest.current.value) === requestedKey) setError(error instanceof Error ? error.message : "Address lookup failed. Try ZIP lookup or enter the address manually.")
    } finally { if (sequence.current === ticket) setBusy("") }
  }
  useEffect(() => {
    const stop = () => { window.clearTimeout(timer.current); controller.current?.abort(); sequence.current++ }
    stop(); setBusy(""); setResult(null); setError("")
    if (accepted.current === key) return stop
    setNotice("")
    if (disabled || !canVerify) return stop
    timer.current = window.setTimeout(() => void lookup("address"), 700)
    return stop
  }, [key, disabled])

  function apply(candidate: Candidate, mode: "address" | "zip") {
    controller.current?.abort(); sequence.current++; setBusy("")
    const current = latest.current.value
    // Regional lookup never replaces the street, unit, contact, or ZIP+4.
    const next = mode === "zip" ? { ...current, city: candidate.city, state: candidate.state } : { ...current, ...candidate, line2: candidate.line2 || current.line2 }
    accepted.current = identity(next)
    setResult(null); setError(""); setNotice(mode === "zip" ? "City and state filled from ZIP. Street address still needs review." : "Using the selected UPS address suggestion. Review before buying.")
    latest.current.onChange(next)
  }
  function input(field: keyof ShippingLabelAddress, label: string, required = false, type = "text") {
    const id = prefix + "-" + field
    return <Field id={id} title={label + (required ? " *" : "")}><Input id={id} value={value[field]} required={required} type={type} maxLength={field === "postalCode" ? 10 : 160} autoComplete="off" onChange={event => onChange({ ...value, [field]: event.target.value })} /></Field>
  }
  return <Card className="min-w-0"><CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><MapPin className="size-4 text-muted-foreground" />{title}</CardTitle></CardHeader><CardContent className="grid min-w-0 gap-3">
    <div className="grid gap-3 sm:grid-cols-2">{input("name", "Name", true)}{input("company", "Company")}</div>
    {input("line1", "Street address", true)}{input("line2", "Apartment, suite, etc.")}
    <div className="grid grid-cols-[minmax(0,1fr)_76px_100px] gap-2">{input("city", "City", true)}<Field id={prefix + "-state"} title="State *"><Select value={value.state} onValueChange={state => onChange({ ...value, state })}><SelectTrigger id={prefix + "-state"} className="w-full"><SelectValue placeholder="State" /></SelectTrigger><SelectContent>{stateCodes.map(code => <SelectItem key={code} value={code}>{code}</SelectItem>)}</SelectContent></Select></Field>{input("postalCode", "ZIP code", true)}</div>
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><Button type="button" variant="outline" disabled={disabled || Boolean(busy) || !canVerify} onClick={() => void lookup("address")} className="w-full whitespace-normal">{busy === "address" ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <Search className="size-4 shrink-0" />}Verify with UPS</Button><Button type="button" variant="outline" disabled={disabled || Boolean(busy) || !validZip(value.postalCode)} onClick={() => void lookup("zip")} className="w-full whitespace-normal">{busy === "zip" ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <MapPin className="size-4 shrink-0" />}Fill city/state from ZIP</Button></div>
    {busy && <p role="status" className="text-xs text-muted-foreground">{busy === "address" ? "Checking UPS address suggestions…" : "Looking up city and state…"}</p>}
    {result && <div className="grid min-w-0 gap-2 rounded-md border p-3"><p role="status" className="break-words text-xs text-muted-foreground">{result.message}</p>{result.candidates.map((candidate, index) => <div key={index} className="grid min-w-0 gap-2 rounded-md border p-2"><p className="break-words text-sm">{result.mode === "address" && <>{candidate.line1}{candidate.line2 || value.line2 ? ", " + (candidate.line2 || value.line2) : ""}<br /></>}{candidate.city}, {candidate.state} {candidate.postalCode}</p><Button type="button" size="sm" variant="outline" className="w-full" disabled={disabled} onClick={() => apply(candidate, result.mode)}><CheckCircle2 className="size-4" />{result.mode === "zip" ? "Use city/state" : "Use suggested address"}</Button></div>)}</div>}
    {error && <p role="status" className="break-words text-xs text-amber-800 dark:text-amber-300">{error}</p>}
    {notice && <p role="status" className="break-words text-xs text-emerald-700 dark:text-emerald-300">{notice}</p>}
    <div className="grid gap-3 sm:grid-cols-2">{input("phone", "Phone", false, "tel")}{input("email", "Email", false, "email")}</div>
    <Field id={prefix + "-country"} title="Country"><Input id={prefix + "-country"} readOnly value={value.country === "US" ? "United States (US)" : value.country} /></Field><p className="text-xs text-muted-foreground">Domestic shipping · 50 states and DC</p>
  </CardContent></Card>
}
