import { type FormEvent, useEffect, useState } from "react"
import { ArrowRight, CheckCircle2, RefreshCw, Truck } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Busy, Field, req } from "./shipping-services-ui"

type Identity = { company: string; username: string }
type Invitation = ({ status: "ready" } & Identity) | { status: "used"; company: string } | { status: "expired" | "unavailable" }
type Setup = Invitation | { status: "checking" | "error" } | ({ status: "complete" } & Identity)

export function ShippingLoginSetup({ token, onSignIn }: { token: string; onSignIn: (identity?: Partial<Identity>) => void }) {
 const [setup, setSetup] = useState<Setup>({ status: "checking" })
 const [attempt, setAttempt] = useState(0)
 const [password, setPassword] = useState("")
 const [confirmation, setConfirmation] = useState("")
 const [error, setError] = useState("")
 const [busy, setBusy] = useState(false)

 useEffect(() => {
  let cancelled = false
  setSetup({ status: "checking" }); setError(""); setPassword(""); setConfirmation("")
  if (!token) { setSetup({ status: "unavailable" }); return }
  void req<Invitation>("/portal/invite-status", "POST", { token })
   .then(value => { if (!cancelled) setSetup(value) })
   .catch(() => { if (!cancelled) setSetup({ status: "error" }) })
  return () => { cancelled = true }
 }, [token, attempt])

 async function submit(event: FormEvent) {
  event.preventDefault()
  if (setup.status !== "ready" || busy) return
  if (password !== confirmation) { setError("Passwords must match."); return }
  setBusy(true); setError("")
  try {
   await req("/portal/accept-invite", "POST", { token, password })
   setSetup({ status: "complete", company: setup.company, username: setup.username })
  } catch (failure) {
   const { code, status } = failure as { code?: string; status?: number }
   if (code === "invite_used") setSetup({ status: "used", company: setup.company })
   else if (code === "invite_expired") setSetup({ status: "expired" })
   else if (code === "invite_unavailable") setSetup({ status: "unavailable" })
   else {
    // A lost response can follow a successful password save. Check the link;
    // never automatically submit the password a second time.
    try {
     const current = await req<Invitation>("/portal/invite-status", "POST", { token })
     if (current.status !== "ready") setSetup(current)
     else setError(status === 400 ? "Use a password with 12 to 200 characters." : status === 429 ? "Too many setup attempts. Wait a minute, then try again." : "We couldn't confirm that your password was saved. Try again, or sign in if you already completed setup.")
    } catch { setSetup({ status: "error" }) }
   }
  } finally { setBusy(false); setPassword(""); setConfirmation("") }
 }

 const title = setup.status === "used" ? "Already set up" : setup.status === "complete" ? "Your password is saved" : setup.status === "expired" ? "This setup link has expired" : setup.status === "unavailable" ? "This setup link is unavailable" : setup.status === "error" ? "Couldn't check this setup link" : "Set up your shipping login"
 const description = setup.status === "used" ? "This setup link has already been used. Sign in with the password you chose." : setup.status === "complete" ? "Your shipping login is ready. Sign in with the company login and username shown below." : setup.status === "expired" ? "Ask your company's shipping administrator or DataPlus support for a new setup link." : setup.status === "unavailable" ? "This link is invalid or is no longer active. Ask your company's shipping administrator or DataPlus support for a new link." : setup.status === "error" ? "We couldn't verify the link right now. Try checking it again. If you already set your password, sign in." : setup.status === "checking" ? "Checking your invitation…" : "Create your own password for the invited account shown below."

 return <main className="grid min-h-screen place-items-center bg-muted/20 p-4">
  <Card className="w-full min-w-0 max-w-md">
   <CardHeader>
    <div className="mb-3 flex items-center gap-2 text-primary"><Truck className="size-6 shrink-0" /><span className="font-semibold">DataPlus Shipping Services</span></div>
    <CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription>
   </CardHeader>
   <CardContent className="grid min-w-0 gap-4" aria-live="polite">
    {setup.status === "checking" ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Busy active />Checking setup link…</p> : <>
     {(setup.status === "ready" || setup.status === "complete") && <div className="grid min-w-0 gap-4">
      <Field title="Company login" id="setup-company"><Input id="setup-company" readOnly value={setup.company} autoComplete="organization" /></Field>
      <Field title="Username / email" id="setup-username"><Input id="setup-username" readOnly value={setup.username} autoComplete="username" /></Field>
     </div>}
     {setup.status === "ready" ? <form className="grid gap-4" onSubmit={event => void submit(event)}>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <Field title="New password (12+ characters)" id="setup-password"><Input id="setup-password" required disabled={busy} type="password" minLength={12} maxLength={200} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" /></Field>
      <Field title="Confirm password" id="setup-confirm-password"><Input id="setup-confirm-password" required disabled={busy} type="password" minLength={12} maxLength={200} value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="new-password" /></Field>
      <Button type="submit" disabled={busy}><Busy active={busy} />Set password<ArrowRight className="size-4" /></Button>
     </form> : <>
      {setup.status === "complete" && <p className="flex items-center gap-2 text-sm text-green-700 dark:text-green-400"><CheckCircle2 className="size-4 shrink-0" />Account setup complete.</p>}
      {setup.status === "error" && <Button variant="outline" onClick={() => setAttempt(value => value + 1)}><RefreshCw className="size-4" />Check link again</Button>}
      <Button onClick={() => onSignIn("company" in setup ? { company: setup.company, ...("username" in setup ? { username: setup.username } : {}) } : undefined)}>Sign in<ArrowRight className="size-4" /></Button>
     </>}
     <p className="text-xs text-muted-foreground">Need access or a password reset? Ask your company's shipping administrator or DataPlus support.</p>
    </>}
    <a href="/settings?tab=shipping-services" className="text-xs text-muted-foreground underline">DataPlus operator management</a>
   </CardContent>
  </Card>
 </main>
}
