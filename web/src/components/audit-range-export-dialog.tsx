import { useState } from "react"
import { Copy, FileDown, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, dateLabel } from "../lib/client-api"

const endpoint = "/api/warehouse/audit-range-exports"

type Export = { id: string; from: string; to: string; expiresAt: string; auditCount: number }
type CreatedExport = Export & { xlsxUrl: string; jsonUrl: string }

export function AuditRangeExportDialog() {
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [active, setActive] = useState<Export[]>([])
  const [created, setCreated] = useState<CreatedExport | null>(null)
  const [revoke, setRevoke] = useState<Export | null>(null)

  async function load() {
    try {
      setActive((await api<{ exports: Export[] }>(endpoint)).exports)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load audit exports.")
    }
  }

  async function create(event: React.FormEvent) {
    event.preventDefault()
    if (busy || !confirmed || !from || from > to) return
    setBusy(true)
    setError("")
    try {
      const { export: result } = await api<{ export: CreatedExport }>(endpoint, { method: "POST", body: JSON.stringify({ from, to, confirmPublic: true }) })
      setCreated(result)
      setActive((current) => [result, ...current])
      setConfirmed(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create the audit export.")
    } finally {
      setBusy(false)
    }
  }

  async function revokeExport(id: string) {
    try {
      await api(`${endpoint}/${encodeURIComponent(id)}`, { method: "DELETE" })
      setActive((current) => current.filter((record) => record.id !== id))
      setCreated((current) => current?.id === id ? null : current)
      toast.success("Report and attachment links revoked.")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to revoke this export.")
    }
  }

  return <>
    <Dialog open={open} onOpenChange={(next) => {
      if (busy) return
      setOpen(next)
      if (next) { setError(""); void load() }
    }}>
      <DialogTrigger asChild><Button variant="outline" className="w-full sm:w-auto"><FileDown className="size-4" /> Export outbound audits</Button></DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Export outbound audits by date</DialogTitle>
          <DialogDescription>The Excel workbook contains one row per tracking number, including order references, item verification, and photo links. Both dates are included.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={create}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5"><Label htmlFor="audit-export-from">From</Label><Input required id="audit-export-from" type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} /></div>
            <div className="grid gap-1.5"><Label htmlFor="audit-export-to">Through</Label><Input required id="audit-export-to" type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></div>
          </div>
          <div className="flex items-start gap-2 rounded-md border p-3">
            <Checkbox id="audit-export-public" checked={confirmed} onCheckedChange={(value) => setConfirmed(value === true)} />
            <Label className="leading-5" htmlFor="audit-export-public">Anyone with a link can open the report or a package photo for seven days.</Label>
          </div>
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          <DialogFooter><Button type="submit" disabled={busy || !confirmed || !from || !to || from > to}>{busy && <Loader2 className="size-4 animate-spin" />} Create public export</Button></DialogFooter>
        </form>
        {created && <div className="grid gap-2 rounded-md border p-3" aria-live="polite">
          <p className="text-sm font-medium">{created.auditCount} outbound audits · Expires {dateLabel(created.expiresAt)}</p>
          <Label htmlFor="audit-export-link">Public Excel link</Label>
          <Input id="audit-export-link" value={created.xlsxUrl} readOnly onFocus={(event) => event.currentTarget.select()} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" type="button" onClick={() => void navigator.clipboard.writeText(created.xlsxUrl).then(() => toast.success("Public link copied."), () => toast.error("Select the URL to copy it."))}><Copy className="size-4" /> Copy link</Button>
            <Button asChild size="sm" variant="outline"><a href={created.xlsxUrl} rel="noreferrer">Download Excel</a></Button>
            <Button asChild size="sm" variant="outline"><a href={created.jsonUrl} rel="noreferrer">Full JSON details</a></Button>
          </div>
        </div>}
        {active.length > 0 && <section className="grid gap-2">
          <h3 className="text-sm font-semibold">Active public exports</h3>
          <div className="max-h-36 divide-y overflow-y-auto rounded-md border">
            {active.map((record) => <div key={record.id} className="flex flex-wrap items-center justify-between gap-2 p-2 text-xs">
              <span>{record.from} to {record.to} · {record.auditCount} audits · Expires {dateLabel(record.expiresAt)}</span>
              <Button size="sm" variant="ghost" onClick={() => setRevoke(record)}>Revoke link</Button>
            </div>)}
          </div>
        </section>}
      </DialogContent>
    </Dialog>
    <AlertDialog open={revoke !== null} onOpenChange={(next) => { if (!next) setRevoke(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Revoke this public export?</AlertDialogTitle><AlertDialogDescription>The report and photo links will stop opening. The audit records and original photos stay in DataPlus.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => { if (revoke) void revokeExport(revoke.id) }}>Revoke links</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>
}
