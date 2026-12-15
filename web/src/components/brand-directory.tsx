import { useEffect, useMemo, useState, type ReactNode } from "react"
import { AlertTriangle, ChevronDown, Loader2, Merge, RefreshCw, Search, X } from "lucide-react"
import { toast } from "sonner"
import { api, numberLabel } from "../lib/client-api"
import { PageHeader } from "./app-ui"
import { Alert, AlertDescription, AlertTitle } from "./ui/alert"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card"
import { Checkbox } from "./ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu"
import { Input } from "./ui/input"
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs"

type Row = { id: string; name: string; aliases: string[]; count: number; status?: string }
type Suggestion = { first: string; second: string; reason: string; count: number }
type Directory = { rows: Row[]; suggestions: Suggestion[]; canEdit: boolean; asOf: number; pending?: boolean; refreshing?: boolean; refreshFailed?: boolean }
type Draft = { action: "merge" | "remove"; master: string; sources: string[] }
type Preview = Draft & {
  count: number; resultCount: number; asOf: number; token: string; expires: number
  saved: { name: string; status: string }[]
  affected: { name: string; count: number; existing: boolean }[]
}

const path = "/api/brands/aliases"
const size = 40
const skuCount = (count: number) => `${numberLabel(count)} ${count === 1 ? "SKU" : "SKUs"}`
const key = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase()
const message = (error: unknown) => error instanceof Error ? error.message : "Could not update brands."
const post = <T,>(operation: string, body: unknown) => api<T>(`${path}/${operation}`, { method: "POST", body: JSON.stringify(body) })
const labelStyle = "min-w-0 [overflow-wrap:anywhere]"

function MergeDialog({ draft, rows, close, saved }: { draft: Draft; rows: Row[]; close: () => void; saved: () => void }) {
  const [names, setNames] = useState([draft.master, ...draft.sources].filter(Boolean))
  const [master, setMaster] = useState(draft.master)
  const [query, setQuery] = useState("")
  const [preview, setPreview] = useState<Preview>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const removing = draft.action === "remove"
  const selected = new Set(names.map(key))
  const matches = rows.filter(row => !selected.has(key(row.name)) && key(row.name).includes(key(query))).slice(0, 6)
  const add = (text: string) => {
    const name = text.trim()
    if (!name || selected.has(key(name))) return
    setNames([...names, name])
    if (!master) setMaster(name)
    setQuery("")
    setError("")
  }
  const submit = async () => {
    setBusy(true)
    setError("")
    try {
      const request = { action: draft.action, master, sources: names.filter(name => name !== master) }
      if (!preview) {
        setPreview(await post<Preview>("preview", request))
      } else {
        await post("apply", { ...request, token: preview.token, expires: preview.expires })
        toast.success(removing ? "Alias removed." : `Merged into ${preview.master}.`)
        saved()
      }
    } catch (err) {
      setPreview(undefined)
      setError(message(err))
    } finally { setBusy(false) }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) close() }}>
    <DialogContent className="flex max-h-[95dvh] flex-col gap-3 overflow-hidden p-0 max-sm:top-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-none">
      <DialogHeader className="border-b p-4 pr-10 text-left">
        <DialogTitle>{removing ? "Remove alias" : preview ? "Review brand merge" : "Merge brands"}</DialogTitle>
        <DialogDescription>{removing ? "Separate this spelling for future matching and reporting." : "Choose the name to show in the catalog and sales reports."}</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4">
        {preview ? <>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">Master brand after approval</p>
            <div className="mt-1 flex items-start justify-between gap-3 font-semibold">
              <span className={labelStyle}>{preview.master}</span><span className="shrink-0">{skuCount(preview.resultCount)}</span>
            </div>
          </div>
          <p className="font-medium">{skuCount(preview.count)} {removing ? "will separate" : "will move under this name"}</p>
          <div className="divide-y rounded-lg border">
            {preview.affected.map(row => <div key={row.name} className="flex items-start justify-between gap-2 px-3 py-2">
              <span className={labelStyle}>{row.name} {row.existing && <Badge variant="outline">Existing alias</Badge>}</span>
              <span className="shrink-0 tabular-nums">{skuCount(row.count)}</span>
            </div>)}
          </div>
          {!removing && preview.saved.some(p => key(p.name) !== key(master)) &&
            <Alert><AlertTriangle /><AlertTitle>Saved profiles</AlertTitle><AlertDescription className={labelStyle}>
              The master profile stays in use. Other profiles and policies are retained separately. {preview.saved.map(p => p.name).join(", ")}
            </AlertDescription></Alert>}
          <p className="text-xs text-muted-foreground">Counts as of {new Date(preview.asOf).toLocaleString()}. Supplier spellings, existing Remote IDs, orders and listings stay unchanged.</p>
        </> : removing ? <p className={labelStyle}>Review separating <strong>{draft.sources[0]}</strong> from <strong>{master}</strong>.</p> : <>
          <fieldset className="min-w-0 space-y-1">
            <legend className="mb-1 font-medium">Master brand</legend>
            {!names.length && <p className="text-muted-foreground">Add the names below, then select the one to keep.</p>}
            {names.map(name => <div key={name} className="flex items-center gap-2 rounded-md border px-2">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-2">
                <input type="radio" name="master" checked={master === name} onChange={() => setMaster(name)} />
                <span className={labelStyle}>{name}</span>
                {master === name && <Badge variant="outline">Keep</Badge>}
              </label>
              <Button size="icon" variant="ghost" aria-label={`Remove ${name}`} onClick={() => {
                const next = names.filter(n => n !== name)
                setNames(next)
                if (master === name) setMaster(next[0] || "")
              }}><X /></Button>
            </div>)}
          </fieldset>
          {names.length < 51 && <div className="space-y-1">
            <Input aria-label="Find or add a brand" maxLength={180} placeholder="Find a brand or enter a new spelling" value={query} onChange={event => setQuery(event.target.value)} />
            {query.trim() && !selected.has(key(query)) && !rows.some(r => key(r.name) === key(query)) &&
              <button className="block w-full rounded-md px-2 py-2 text-left text-primary hover:bg-muted [overflow-wrap:anywhere]" onClick={() => add(query)}>Add “{query.trim()}”</button>}
            {matches.map(row => <button key={row.name} className="flex w-full items-start justify-between gap-2 rounded-md px-2 py-2 text-left hover:bg-muted" onClick={() => add(row.name)}>
              <span className={labelStyle}>{row.name}</span><span className="shrink-0 text-muted-foreground">{skuCount(row.count)}</span>
            </button>)}
          </div>}
          <p className="text-xs text-muted-foreground">Choose only names for the same brand. Future imports use approved aliases when matching an MPN with a brand or manufacturer. UPC takes priority.</p>
        </>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </div>
      <DialogFooter className="mx-0 mb-0 shrink-0 flex-row justify-end border-t p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
        <Button variant="outline" disabled={busy} onClick={() => preview ? setPreview(undefined) : close()}>{preview ? "Back" : "Cancel"}</Button>
        <Button disabled={busy || names.length < 2 || !master} onClick={() => void submit()}>
          {busy && <Loader2 className="animate-spin" />}{preview ? removing ? "Remove alias" : "Approve merge" : removing ? "Preview removal" : "Preview merge"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}

export function BrandDirectory({ create, open, children }: {
  create: () => void; open: (brand: Row) => void; children: ReactNode
}) {
  const [data, setData] = useState<Directory>()
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [request, reload] = useState({ refresh: false })
  const [tab, setTab] = useState("directory")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(0)
  const [chosen, setChosen] = useState<string[]>([])
  const [draft, setDraft] = useState<Draft>()
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load(refresh: boolean, background = false) {
      if (!background) setBusy(true)
      setError("")
      try {
        const result = await api<Directory>(path + (refresh ? "?refresh=1" : ""), { signal: controller.signal })
        if (controller.signal.aborted) return
        if (result.pending) { timer = setTimeout(() => void load(false), 1800); return }
        setData(result)
        if (result.refreshing) timer = setTimeout(() => void load(false, true), 15000)
        if (result.refreshFailed) setError("Refresh failed. Showing the last completed counts.")
        setBusy(false)
      } catch (err) {
        if (!controller.signal.aborted) { setError(message(err)); setBusy(false) }
      }
    }
    void load(request.refresh)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [request])

  const filter = key(query)
  const results = useMemo(() => {
    const rows = data?.rows || []
    const aliases = rows.flatMap(row => row.aliases.map(alias => ({ name: row.name, alias })))
    const matches = (...names: string[]) => !filter || names.some(name => key(name).includes(filter))
    return {
      rows: rows.filter(r => matches(r.name, ...r.aliases)),
      aliases: aliases.filter(r => matches(r.name, r.alias)),
      suggested: (data?.suggestions || []).filter(r => matches(r.first, r.second)),
      totalAliases: aliases.length,
    }
  }, [data, filter])
  const total = tab === "aliases" ? results.aliases.length : tab === "suggested" ? results.suggested.length : results.rows.length
  const offset = Math.min(page, Math.max(0, Math.ceil(total / size) - 1)) * size
  const canEdit = data?.canEdit && !busy
  const merge = (names: string[]) => setDraft({ action: "merge", master: names[0] || "", sources: names.slice(1) })
  const reject = async (pair: Suggestion) => {
    setBusy(true)
    try {
      await post("reject", pair)
      toast.success("Suggestion rejected. Both brands stay separate.")
      reload({ refresh: false })
    } catch (err) { toast.error(message(err)); setBusy(false) }
  }
  return <div className="grid min-w-0 gap-4">
    <PageHeader eyebrow="Catalog" title="Brands" description="Manage brand names and the spellings suppliers use." action={
      <DropdownMenu><DropdownMenuTrigger asChild><Button>Actions <ChevronDown /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={!canEdit} onSelect={() => merge(chosen)}><Merge /> Merge brands</DropdownMenuItem>
          <DropdownMenuItem onSelect={create}>Create brand</DropdownMenuItem>
          <DropdownMenuItem disabled={busy || data?.refreshing} onSelect={() => reload({ refresh: true })}><RefreshCw /> Refresh counts</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    } />
    <Tabs value={tab} onValueChange={value => { setTab(value); setPage(0); setQuery(""); setChosen([]) }} className="min-w-0">
      <TabsList className="grid w-full grid-cols-2 gap-1 group-data-horizontal/tabs:h-auto sm:flex sm:w-fit">
        <TabsTrigger value="directory">All brands</TabsTrigger>
        <TabsTrigger value="suggested" className="px-1 text-xs sm:text-sm">Possible duplicates {data && numberLabel(data.suggestions.length)}</TabsTrigger>
        <TabsTrigger value="aliases">Aliases {data && numberLabel(results.totalAliases)}</TabsTrigger>
        <TabsTrigger value="performance">Performance</TabsTrigger>
      </TabsList>
    </Tabs>
    {tab === "performance" ? children : <Card className="min-w-0">
      <CardHeader className="gap-3 border-b">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle>{tab === "aliases" ? "Approved aliases" : tab === "suggested" ? "Possible duplicates" : "Brand register"}</CardTitle>
            <p className="text-xs text-muted-foreground">{tab === "aliases" ? "Supplier spelling → master brand" : tab === "suggested" ? "Review each pair before merging. Rejected pairs stay separate." :
              data ? `${numberLabel(data.rows.length)} brands · Managed SKUs as of ${new Date(data.asOf).toLocaleString()}` : "Managed catalog and saved profiles"}</p>
          </div>
          <div className="relative w-full sm:w-72"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" />
            <Input aria-label="Search brands and aliases" placeholder="Search brands and aliases" className="pl-8" value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} /></div>
        </div>
        {chosen.length > 0 && <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted p-2">
          <span className="text-sm">{chosen.length} selected</span>
          <Button variant="ghost" size="sm" onClick={() => setChosen([])}>Clear</Button>
          <Button size="sm" disabled={!canEdit} onClick={() => merge(chosen)}>Merge brands</Button>
        </div>}
      </CardHeader>
      <CardContent className="divide-y p-0 text-sm">
        {error && <div className="flex flex-wrap items-center gap-2 p-4"><p role="alert" className="text-destructive">{error}</p><Button variant="outline" size="sm" onClick={() => reload({ refresh: true })}>Retry</Button></div>}
        {busy && <div className="flex items-center gap-2 p-4 text-muted-foreground" role="status"><Loader2 className="size-4 animate-spin" />Loading brand counts…</div>}
        {!busy && data?.refreshing && <div className="flex items-center gap-2 p-4 text-muted-foreground" role="status"><Loader2 className="size-4 animate-spin" />Refreshing counts in the background…</div>}
        {tab === "directory" && results.rows.slice(offset, offset + size).map(row =>
          <div className="flex items-center gap-3 px-4 py-2" key={row.name}>
            {data?.canEdit && <Checkbox aria-label={`Select ${row.name}`} checked={chosen.includes(row.name)} disabled={busy || (chosen.length >= 51 && !chosen.includes(row.name))}
              onCheckedChange={yes => setChosen(current => yes ? [...current, row.name] : current.filter(n => n !== row.name))} />}
            <div className="min-w-0 flex-1">
              <button className="text-left font-medium text-primary hover:underline [overflow-wrap:anywhere]" onClick={() => open(row)}>{row.name}</button>
              {row.status && row.status !== "active" && <Badge variant="outline" className="ml-2">{row.status}</Badge>}
              {row.aliases.length > 0 && <p className="truncate text-xs text-muted-foreground">Also known as {row.aliases.join(", ")}</p>}
            </div>
            <span className="shrink-0 text-right tabular-nums">{skuCount(row.count)}</span>
          </div>)}
        {tab === "suggested" && results.suggested.slice(offset, offset + size).map(pair =>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" key={JSON.stringify([pair.first, pair.second])}>
            <div className="min-w-0 basis-full [overflow-wrap:anywhere] sm:flex-1">
              <div className="font-medium">{pair.first} <span className="px-1 text-muted-foreground">/</span> {pair.second}</div>
              <p className="text-xs text-muted-foreground">{pair.reason} · {numberLabel(pair.count)} SKUs combined</p>
            </div>
            {data?.canEdit && <div className="flex gap-2">
              <Button disabled={busy} variant="outline" size="sm" onClick={() => void reject(pair)}>Reject</Button>
              <Button disabled={busy} size="sm" onClick={() => merge([pair.first, pair.second])}>Review</Button>
            </div>}
          </div>)}
        {tab === "aliases" && results.aliases.slice(offset, offset + size).map(({ name, alias }) =>
          <div className="flex flex-wrap items-center gap-2 px-4 py-3" key={alias}>
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">{alias} → <strong>{name}</strong></div>
            {data?.canEdit && <Button disabled={busy} variant="outline" size="sm" onClick={() => setDraft({ action: "remove", master: name, sources: [alias] })}>Remove</Button>}
          </div>)}
        {!busy && !error && total === 0 && <p className="p-6 text-center text-muted-foreground">No matches found.</p>}
        {total > size && <div className="flex flex-wrap items-center justify-end gap-2 p-3">
          <span className="mr-auto text-xs tabular-nums">{numberLabel(offset + 1)}–{numberLabel(Math.min(offset + size, total))} of {numberLabel(total)}</span>
          <Button size="sm" variant="outline" disabled={!offset} onClick={() => setPage(offset / size - 1)}>Previous</Button>
          <Button size="sm" variant="outline" disabled={offset + size >= total} onClick={() => setPage(offset / size + 1)}>Next</Button>
        </div>}
      </CardContent>
    </Card>}
    {draft && data && <MergeDialog draft={draft} rows={data.rows} close={() => setDraft(undefined)} saved={() => {
      setDraft(undefined); setChosen([]); setQuery(""); setPage(0); setTab("aliases"); reload({ refresh: false })
    }} />}
  </div>
}
