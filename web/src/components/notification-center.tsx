import { isValidElement, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AlertCircle, Bell, Check, CheckCheck, CircleAlert, Info, Loader2, Printer, Search } from "lucide-react"
import { useSonner } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

type NotificationSeverity = "success" | "info" | "warning" | "error"

type SystemNotification = {
  id: string
  severity: NotificationSeverity
  category: string
  title: string
  message?: string
  source?: string
  entityType?: string
  entityId?: string
  actionUrl?: string
  actorName?: string
  priority?: string
  requiresAction?: boolean
  batchNumber?: string
  printNumber?: string
  labelCount?: number
  readAt?: string
  createdAt?: string
}

type NotificationResponse = {
  notifications: SystemNotification[]
  unreadCount: number
  total: number
  hasMore: boolean
}

function warehouseAuditNotificationPresentation(title: string, message = ""): {
  title: string
  message: string
  actionUrl?: string
  entityType?: string
  entityId?: string
} {
  const normalizedTitle = String(title || "").trim()
  const posted = normalizedTitle.match(/^(?:audit[\s#_-]*|a[-_#])(\d+)\s+(?:(?:completed and\s+(?:m?rcv)-[a-z0-9-]+\s+was\s+)?posted to)\s+((?:po)?#?[a-z0-9-]+)\.?\s*(.*)$/i)
  if (posted) {
    const auditReference = `A-${posted[1]}`
    return {
      title: `${auditReference} posted to ${posted[2]}`,
      message: [posted[3], message].map((value) => String(value || "").trim()).filter(Boolean).join(" "),
      actionUrl: `/warehouse/audits/${encodeURIComponent(auditReference)}`,
      entityType: "warehouse_audit",
      entityId: auditReference,
    }
  }
  const audit = `${normalizedTitle} ${message}`.match(/\b(?:audit[\s#_-]*|a[-_#])(\d+)\b/i)
  if (!audit) return { title: normalizedTitle, message }
  const auditReference = `A-${audit[1]}`
  return {
    title: normalizedTitle.replace(/^(?:audit[\s#_-]*|a[-_#])\d+/i, auditReference),
    message,
    actionUrl: `/warehouse/audits/${encodeURIComponent(auditReference)}`,
    entityType: "warehouse_audit",
    entityId: auditReference,
  }
}

function presentSystemNotification(item: SystemNotification): SystemNotification {
  const presentation = warehouseAuditNotificationPresentation(item.title, item.message || "")
  return {
    ...item,
    ...presentation,
    actionUrl: item.actionUrl || presentation.actionUrl || "",
    entityType: item.entityType || presentation.entityType || "",
    entityId: item.entityId || presentation.entityId || "",
  }
}

function reactNodeText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node).trim()
  if (Array.isArray(node)) return node.map(reactNodeText).filter(Boolean).join(" ").trim()
  if (isValidElement<{ children?: ReactNode }>(node)) return reactNodeText(node.props.children)
  return ""
}

function captureSessionId() {
  const key = "dataplus-notification-capture-session"
  const saved = window.sessionStorage.getItem(key)
  if (saved) return saved
  const next = window.crypto.randomUUID()
  window.sessionStorage.setItem(key, next)
  return next
}

export function NotificationCapture() {
  const { toasts } = useSonner()
  const seen = useRef(new Set<string>())
  const sessionId = useRef("")

  useEffect(() => {
    sessionId.current = captureSessionId()
  }, [])

  useEffect(() => {
    if (!sessionId.current) return
    for (const item of toasts) {
      if (item.delete || item.type === "loading") continue
      const title = reactNodeText(typeof item.title === "function" ? item.title() : item.title)
      const message = reactNodeText(typeof item.description === "function" ? item.description() : item.description)
      if (!title && !message) continue
      const severity: NotificationSeverity = item.type === "error" || item.type === "warning" || item.type === "success" || item.type === "info"
        ? item.type
        : "info"
      const presentation = warehouseAuditNotificationPresentation(title, message)
      const captureKey = `${sessionId.current}:${String(item.id)}:${severity}:${presentation.title}:${presentation.message}`
      if (seen.current.has(captureKey)) continue
      seen.current.add(captureKey)
      void fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: presentation.title || "Notification",
          message: presentation.message,
          severity,
          category: "user-message",
          source: "web-toast",
          clientEventId: captureKey,
          actionUrl: presentation.actionUrl,
          entityType: presentation.entityType,
          entityId: presentation.entityId,
        }),
      }).then((response) => {
        if (response.ok) window.dispatchEvent(new CustomEvent("dataplus:notifications-changed"))
      }).catch(() => undefined)
    }
  }, [toasts])

  return null
}

function notificationDate(value = "") {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "Just now"
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(date)
}

function SeverityIcon({ severity }: { severity: NotificationSeverity }) {
  if (severity === "error") return <AlertCircle className="size-4 text-destructive" />
  if (severity === "warning") return <CircleAlert className="size-4 text-amber-500" />
  if (severity === "success") return <Check className="size-4 text-emerald-500" />
  return <Info className="size-4 text-blue-500" />
}

export function NotificationCenter() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<SystemNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [total, setTotal] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [query, setQuery] = useState("")
  const [labelsReady, setLabelsReady] = useState<SystemNotification | null>(null)

  async function load(options: { append?: boolean; quiet?: boolean } = {}) {
    if (!options.quiet) setLoading(true)
    try {
      const offset = options.append ? items.length : 0
      const params = new URLSearchParams({ limit: "50", offset: String(offset) })
      if (unreadOnly) params.set("unread", "1")
      if (query.trim()) params.set("q", query.trim())
      const [response, labelsReadyResponse] = await Promise.all([
        fetch(`/api/notifications?${params}`),
        fetch("/api/notifications?category=fulfillment-label-ready&unread=1&limit=1"),
      ])
      if (!response.ok) return
      const result = await response.json() as NotificationResponse
      const notifications = result.notifications.map(presentSystemNotification)
      setItems((current) => options.append ? [...current, ...notifications] : notifications)
      setUnreadCount(result.unreadCount || 0)
      setTotal(result.total || 0)
      setHasMore(Boolean(result.hasMore))
      if (labelsReadyResponse.ok) {
        const readyResult = await labelsReadyResponse.json() as NotificationResponse
        setLabelsReady(readyResult.notifications[0] ? presentSystemNotification(readyResult.notifications[0]) : null)
      }
    } finally {
      if (!options.quiet) setLoading(false)
    }
  }

  useEffect(() => {
    void load({ quiet: true })
    const timer = window.setInterval(() => void load({ quiet: true }), 30_000)
    const refresh = () => void load({ quiet: true })
    window.addEventListener("dataplus:notifications-changed", refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener("dataplus:notifications-changed", refresh)
    }
  }, [unreadOnly, query])

  useEffect(() => {
    if (open) void load()
  }, [open, unreadOnly, query])

  async function markRead(item: SystemNotification) {
    if (!item.readAt) {
      const response = await fetch(`/api/notifications/${encodeURIComponent(item.id)}/read`, { method: "POST" })
      if (response.ok) {
        setItems((current) => current.map((row) => row.id === item.id ? { ...row, readAt: new Date().toISOString() } : row))
        setUnreadCount((count) => Math.max(0, count - 1))
        if (labelsReady?.id === item.id) setLabelsReady(null)
      }
    }
    if (item.actionUrl) window.location.assign(item.actionUrl)
  }

  async function markAllRead() {
    const response = await fetch("/api/notifications/read-all", { method: "POST" })
    if (!response.ok) return
    const now = new Date().toISOString()
    setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt || now })))
    setUnreadCount(0)
    setLabelsReady(null)
  }

  const label = useMemo(() => unreadCount > 99 ? "99+" : String(unreadCount), [unreadCount])
  return <div className="flex items-center gap-1.5">
    {labelsReady ? <Button variant="outline" size="sm" className="animate-pulse border-emerald-500/70 bg-emerald-500/15 px-2 text-emerald-700 shadow-lg shadow-emerald-500/40 hover:bg-emerald-500/25 motion-reduce:animate-none dark:text-emerald-300" title={`${labelsReady.entityId || "Shipping batch"} is ready to print`} onClick={() => void markRead(labelsReady)}>
      <Printer className="size-4" /><span className="hidden sm:inline">Labels ready</span>
    </Button> : null}
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
      <Button variant="ghost" size="icon" className={cn("relative rounded-full transition-[color,background-color,border-color,box-shadow] sm:border sm:bg-background", labelsReady && "animate-pulse border-emerald-500 bg-emerald-500/15 text-emerald-600 shadow-lg shadow-emerald-500/40 motion-reduce:animate-none")} title={labelsReady ? "Labels ready to print" : "Notifications"} aria-label={`${unreadCount} unread notifications${labelsReady ? ", labels ready to print" : ""}`}>
        <Bell className="size-4" />
        {unreadCount > 0 ? <span className="absolute -right-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[9px] font-semibold text-destructive-foreground">{label}</span> : null}
      </Button>
      </SheetTrigger>
    <SheetContent side="right" className="flex h-[100dvh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
      <SheetHeader className="border-b px-5 py-4 text-left">
        <div className="flex items-start justify-between gap-3 pr-8">
          <div><SheetTitle>Notifications</SheetTitle><SheetDescription>Company messages and private assignments visible to your account.</SheetDescription></div>
          {unreadCount > 0 ? <Button variant="outline" size="sm" onClick={() => void markAllRead()}><CheckCheck className="size-4" /> Mark all read</Button> : null}
        </div>
        <div className="flex gap-2 pt-2">
          <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input value={query} onChange={(event) => setQuery(event.target.value)} className="pl-8" placeholder="Search messages, users, jobs..." /></div>
          <Button variant={unreadOnly ? "default" : "outline"} onClick={() => setUnreadOnly((current) => !current)}>Unread</Button>
        </div>
      </SheetHeader>
      <ScrollArea className="min-h-0 flex-1">
        <div className="divide-y">
          {items.map((item) => {
            const isLabelsReady = item.category === "fulfillment-label-ready"
            return <button key={item.id} type="button" onClick={() => void markRead(item)} className={cn("flex w-full items-start gap-3 px-5 py-4 text-left transition-colors hover:bg-muted/60", !item.readAt && "bg-primary/[0.045]", isLabelsReady && !item.readAt && "border-l-4 border-emerald-500 bg-emerald-500/10 shadow-[inset_0_0_28px_hsl(142_71%_45%/0.08)]")}>
            <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border bg-background", isLabelsReady && "border-emerald-500/50 bg-emerald-500/10 text-emerald-600")}>{isLabelsReady ? <Printer className="size-4" /> : <SeverityIcon severity={item.severity} />}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-start justify-between gap-3"><span className={cn("text-sm", !item.readAt ? "font-semibold" : "font-medium")}>{item.title}</span>{!item.readAt ? <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" /> : null}</span>
              {item.message && item.message !== item.title ? <span className="mt-1 block whitespace-pre-wrap text-sm text-muted-foreground">{item.message}</span> : null}
              {isLabelsReady && !item.readAt ? <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"><Printer className="size-3.5" /> Open batch and print</span> : null}
              <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span>{item.actorName || "DataPlus system"}</span><span aria-hidden>·</span><span>{notificationDate(item.createdAt)}</span>
                {item.source ? <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-normal">{item.source}</Badge> : null}
                {item.entityId ? <span className="font-mono">{item.entityId}</span> : null}
              </span>
            </span>
          </button>})}
          {!loading && items.length === 0 ? <div className="grid min-h-64 place-items-center px-6 text-center"><div><Bell className="mx-auto mb-3 size-8 text-muted-foreground" /><p className="font-medium">No messages found</p><p className="mt-1 text-sm text-muted-foreground">Operational alerts and user messages will appear here.</p></div></div> : null}
          {loading ? <div className="flex items-center justify-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading notification history...</div> : null}
        </div>
      </ScrollArea>
      <div className="flex items-center justify-between border-t px-5 py-3 text-xs text-muted-foreground">
        <span>Showing {items.length} of {total}</span>
        {hasMore ? <Button variant="outline" size="sm" disabled={loading} onClick={() => void load({ append: true })}>Load older</Button> : null}
      </div>
    </SheetContent>
    </Sheet>
  </div>
}
