import { useEffect, useState } from "react"
import { AlertCircle, Loader2, RefreshCw } from "lucide-react"
import { api } from "@/lib/client-api"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

type BackupRun = {
  id: string
  source: "database" | "job"
  jobNumber?: number
  status: string
  startedAt: string
  finishedAt: string | null
  bytes: number | null
  detail: string
  removed?: boolean
}
type History = { runs: BackupRun[]; warnings: string[] }

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" })
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })
const day = (time: string) => dateFormat.format(new Date(time))
const clock = (time: string) => timeFormat.format(new Date(time))

function duration(run: BackupRun) {
  if (!run.finishedAt) return ""
  const seconds = Math.max(0, Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes}m ${seconds % 60}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

function fileSize(bytes: number | null) {
  if (!bytes) return ""
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KiB`
  return bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MiB` : `${(bytes / 1024 ** 3).toFixed(2)} GiB`
}

function RunStatus({ status }: { status: string }) {
  const variant = status === "completed" ? "success" : status === "failed" ? "destructive"
    : ["queued", "running"].includes(status) ? "info" : "warning"
  return <Badge variant={variant}>{status.charAt(0).toUpperCase() + status.slice(1)}</Badge>
}

export function BackupHistory({ revision, canViewJobs }: { revision: number; canViewJobs: boolean }) {
  const [history, setHistory] = useState<History | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [limit, setLimit] = useState(8)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    api<History>("/api/system/backup-history", { signal: controller.signal, cache: "no-store" })
      .then(result => {
        if (controller.signal.aborted) return
        setHistory(result)
        setError("")
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Could not refresh backup history. Try again.")
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [revision, refresh])

  const runs = history?.runs || []
  const active = runs.some(run => ["queued", "running"].includes(run.status))
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) setRefresh(value => value + 1)
    }, active ? 30000 : 60000)
    return () => window.clearInterval(timer)
  }, [active])

  const latest = runs.find(run => run.source === "database" && run.status === "completed" && !run.removed)
  const overdue = latest?.finishedAt && Date.now() - Date.parse(latest.finishedAt) > 24 * 3600_000
  const visible = runs.slice(0, limit)
  function source(run: BackupRun) {
    if (run.source === "database") return "Full database"
    const label = run.jobNumber ? `App job #${run.jobNumber}` : "App backup"
    return canViewJobs ? <a className="text-primary hover:underline" href={`/jobs/${encodeURIComponent(run.id)}`}>{label}</a> : label
  }
  function end(run: BackupRun) {
    if (!run.finishedAt) return ""
    const date = day(run.finishedAt)
    return date === day(run.startedAt) ? clock(run.finishedAt) : `${date} · ${clock(run.finishedAt)}`
  }
  const detail = (run: BackupRun) => run.detail + (run.removed ? " · Removed by retention" : "")

  return <Card className="min-w-0">
    <CardHeader>
      <CardTitle>Backup history</CardTitle>
      <CardDescription>Daily full backup at {clock(new Date().toISOString().slice(0, 10) + "T07:15:00Z")} Eastern. The server keeps the latest three successful archives. All times shown are Eastern.</CardDescription>
      <CardAction>
        <Button variant="outline" size="sm" onClick={() => setRefresh(value => value + 1)} disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Refresh
        </Button>
      </CardAction>
    </CardHeader>
    <CardContent className="grid min-w-0 gap-3">
      {error && <Alert variant="destructive"><AlertCircle /><AlertTitle>{error}</AlertTitle>
        {history && <AlertDescription>Showing the previous results.</AlertDescription>}</Alert>}
      {history?.warnings.map(warning => <Alert key={warning}><AlertCircle /><AlertTitle>{warning}</AlertTitle></Alert>)}
      {latest?.finishedAt && <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm" aria-live="polite">
        <span className="text-muted-foreground">Last successful full backup</span>
        <strong className="font-medium">{day(latest.finishedAt)} at {clock(latest.finishedAt)}</strong>
        {overdue && <Badge variant="warning">Over 24 hours ago</Badge>}
      </div>}
      {!history && loading && <p role="status" className="text-sm text-muted-foreground">Loading backup history…</p>}
      {history && !runs.length && !history.warnings.length && <p>No backup runs recorded yet.</p>}
      {visible.length > 0 && <>
        <div className="hidden overflow-hidden rounded-md border lg:block">
          <Table aria-label="Backup history">
            <TableHeader><TableRow>
              {["Started", "Type", "Status", "Finished", "Duration", "Size", "Details"].map(title =>
                <TableHead key={title} className={["Size", "Duration"].includes(title) ? "text-right" : ""}>{title}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>{visible.map(run => <TableRow key={run.id}>
              <TableCell className="tabular-nums">{day(run.startedAt)}<div className="text-xs text-muted-foreground">{clock(run.startedAt)}</div></TableCell>
              <TableCell className="font-medium">{source(run)}</TableCell>
              <TableCell><RunStatus status={run.status} /></TableCell>
              <TableCell className="tabular-nums">{end(run) || "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{duration(run) || "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{fileSize(run.bytes) || "—"}</TableCell>
              <TableCell className="min-w-40 whitespace-normal text-xs text-muted-foreground">{detail(run)}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </div>
        <ul aria-label="Backup history" className="divide-y rounded-md border lg:hidden">
          {visible.map(run => <li key={run.id} className="grid gap-1 p-3">
            <div className="flex flex-wrap items-center justify-between gap-1"><span className="font-medium">{source(run)}</span><RunStatus status={run.status} /></div>
            <p className="text-sm tabular-nums">{day(run.startedAt)} · {clock(run.startedAt)}{run.finishedAt && ` – ${end(run)}`}</p>
            <p className="text-xs leading-5 text-muted-foreground">{[duration(run), fileSize(run.bytes), detail(run)].filter(Boolean).join(" · ")}</p>
          </li>)}
        </ul>
        {limit < runs.length && <Button variant="outline" size="sm" className="justify-self-center" onClick={() => setLimit(value => value + 10)}>Show older runs</Button>}
      </>}
    </CardContent>
  </Card>
}
