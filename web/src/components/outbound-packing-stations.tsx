import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, CheckCircle2, Keyboard, Loader2, LockKeyhole, LogOut, Monitor, Plus, RefreshCw, Settings2, Trash2, UserRoundCheck, VideoOff, X } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { captureCompressedEvidence } from "@/lib/fast-barcode-scanner"
import { api } from "../lib/client-api"

const STORAGE_KEY = "dataplus.outbound.packing-stations.v1"
const MAX_STATIONS = 4

type PackingStation = {
  id: string
  name: string
  scannerPrefix: string
  cameraId: string
  captureDelayMs: number
  autoPhoto: boolean
  enabled: boolean
}

type PackingScan = {
  id: string
  trackingRaw: string
  trackingNumber: string
  carrier: string
  matchStatus: "pending" | "matched" | "multiple" | "unmatched"
  evidenceStatus: "missing" | "uploading" | "complete" | "failed"
  evidenceCount: number
  scannedByName?: string
  stationId?: string
  stationName?: string
  liveItemExpectedCount?: number
  liveItemScannedCount?: number
  liveItemStatus?: "not_required" | "pending" | "complete"
}

type PackingSession = {
  id: string
  auditNumber: string
  warehouseName: string
  packageCount: number
  pendingMatchCount: number
  carrierBreakdown: Array<{ carrier: string; count: number }>
}

type PackingScanResponse = {
  scan: PackingScan
  duplicate?: boolean
  message?: string
}

type PackingItemResponse = {
  scan: PackingScan
  duplicate?: boolean
  complete?: boolean
  message?: string
  item?: { sku?: string; verificationMatched?: boolean }
  trackingCandidate?: boolean
  notFound?: boolean
}

type StationResult = {
  kind: "idle" | "saving" | "success" | "duplicate" | "warning" | "error"
  title: string
  detail: string
  trackingNumber: string
  photoState: "none" | "queued" | "missing"
}

type CameraState = "off" | "opening" | "ready" | "error"

type OperatorSession = {
  id: string
  auditId: string
  stationId: string
  stationName: string
  operatorUserId: string
  operatorUserName: string
  assignedAt: string
  lastActivityAt: string
  idleLocksAt: string
  expiresAt: string
  lockedAt: string
  status: "active" | "locked"
}

type OperatorPolicy = { required: boolean; idleMinutes: number; maxHours: number }

function defaultStations(): PackingStation[] {
  return [
    { id: crypto.randomUUID(), name: "Packing 1", scannerPrefix: "P1|", cameraId: "", captureDelayMs: 700, autoPhoto: true, enabled: true },
    { id: crypto.randomUUID(), name: "Packing 2", scannerPrefix: "P2|", cameraId: "", captureDelayMs: 700, autoPhoto: true, enabled: true },
  ]
}

function loadStations() {
  if (typeof window === "undefined") return defaultStations()
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]")
    if (!Array.isArray(parsed) || !parsed.length) return defaultStations()
    return parsed.slice(0, MAX_STATIONS).map((row, index) => ({
      id: String(row.id || crypto.randomUUID()),
      name: String(row.name || `Packing ${index + 1}`).slice(0, 40),
      scannerPrefix: String(row.scannerPrefix || `P${index + 1}|`).slice(0, 20),
      cameraId: String(row.cameraId || ""),
      captureDelayMs: Math.max(0, Math.min(3000, Number(row.captureDelayMs ?? 700))),
      autoPhoto: row.autoPhoto !== false,
      enabled: row.enabled !== false,
    }))
  } catch {
    return defaultStations()
  }
}

function normalized(value = "") {
  return String(value).trim().toUpperCase().replace(/[^A-Z0-9]/g, "")
}

function wait(milliseconds: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds))
}

function cameraLabel(device: MediaDeviceInfo, index: number) {
  return device.label || `Camera ${index + 1}`
}

function resultStyle(kind: StationResult["kind"]) {
  if (kind === "success") return "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
  if (kind === "duplicate" || kind === "warning") return "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
  if (kind === "error") return "border-destructive/40 bg-destructive/10 text-destructive"
  if (kind === "saving") return "border-blue-500/40 bg-blue-500/10 text-blue-800 dark:text-blue-200"
  return "border-border bg-muted/20 text-muted-foreground"
}

function StationCamera({ station, duplicateCamera, onVideo, onState }: {
  station: PackingStation
  duplicateCamera: boolean
  onVideo: (stationId: string, video: HTMLVideoElement | null) => void
  onState: (stationId: string, state: CameraState) => void
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    const video = videoRef.current
    onVideo(station.id, video)
    if (!station.enabled || !station.cameraId || duplicateCamera || !video || !navigator.mediaDevices?.getUserMedia) {
      onState(station.id, "off")
      if (video) video.srcObject = null
      return () => onVideo(station.id, null)
    }
    let stopped = false
    let stream: MediaStream | null = null
    onState(station.id, "opening")
    void navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        deviceId: { exact: station.cameraId },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 15, max: 24 },
      },
    }).then((nextStream) => {
      if (stopped) {
        nextStream.getTracks().forEach((track) => track.stop())
        return
      }
      stream = nextStream
      video.srcObject = nextStream
      return video.play()
    }).then(() => {
      if (!stopped) onState(station.id, "ready")
    }).catch(() => {
      if (!stopped) onState(station.id, "error")
    })
    return () => {
      stopped = true
      stream?.getTracks().forEach((track) => track.stop())
      if (video.srcObject === stream) video.srcObject = null
      onVideo(station.id, null)
    }
  }, [duplicateCamera, onState, onVideo, station.cameraId, station.enabled, station.id])

  return <div className="relative aspect-video overflow-hidden rounded-md border bg-black">
    <video ref={videoRef} className="size-full object-cover" muted playsInline autoPlay />
    {!station.cameraId ? <div className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-white/70"><div><VideoOff className="mx-auto mb-2 size-6" />Select a camera for automatic photos.</div></div> : null}
    {duplicateCamera ? <div className="absolute inset-0 grid place-items-center bg-black/80 p-4 text-center text-sm text-amber-200"><div><AlertTriangle className="mx-auto mb-2 size-6" />This camera is assigned to another enabled station.</div></div> : null}
  </div>
}

export function OutboundPackingStations({ open, onOpenChange, session, scans, pendingUploads, onScan, onItemScan, onPhoto, isTrackingBarcode }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  session: PackingSession
  scans: PackingScan[]
  pendingUploads: number
  onScan: (trackingNumber: string, options: { deferOrderMatch: true; stationId: string; stationName: string }) => Promise<PackingScanResponse>
  onItemScan: (scan: PackingScan, barcode: string, clientScanId: string) => Promise<PackingItemResponse>
  onPhoto: (scan: PackingScan, photo: { blob: Blob; width: number; height: number }) => Promise<void>
  isTrackingBarcode: (value: string) => boolean
}) {
  const [stations, setStations] = useState<PackingStation[]>(loadStations)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [configuring, setConfiguring] = useState(false)
  const [cameraPermissionError, setCameraPermissionError] = useState("")
  const [cameraStates, setCameraStates] = useState<Record<string, CameraState>>({})
  const [results, setResults] = useState<Record<string, StationResult>>({})
  const [stationCounts, setStationCounts] = useState<Record<string, number>>({})
  const [manualValues, setManualValues] = useState<Record<string, string>>({})
  const [activePackages, setActivePackages] = useState<Record<string, PackingScan | undefined>>({})
  const [operatorSessions, setOperatorSessions] = useState<Record<string, OperatorSession>>({})
  const [operatorPolicy, setOperatorPolicy] = useState<OperatorPolicy>({ required: true, idleMinutes: 30, maxHours: 12 })
  const [operatorDialog, setOperatorDialog] = useState<{ station: PackingStation; mode: "assign" | "unlock" } | null>(null)
  const [operatorUsername, setOperatorUsername] = useState("")
  const [operatorCredentialType, setOperatorCredentialType] = useState<"pin" | "password">("pin")
  const [operatorCredential, setOperatorCredential] = useState("")
  const [operatorSaving, setOperatorSaving] = useState(false)
  const videoElementsRef = useRef<Record<string, HTMLVideoElement | null>>({})
  const busyStationsRef = useRef(new Set<string>())
  const scanBufferRef = useRef({ value: "", startedAt: 0, lastAt: 0 })

  const enabledStations = useMemo(() => stations.filter((station) => station.enabled), [stations])
  const duplicateCameraIds = useMemo(() => {
    const counts = new Map<string, number>()
    enabledStations.forEach((station) => station.cameraId && counts.set(station.cameraId, (counts.get(station.cameraId) || 0) + 1))
    return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([id]) => id))
  }, [enabledStations])
  const prefixIssues = useMemo(() => {
    const prefixes = enabledStations.map((station) => station.scannerPrefix.trim().toUpperCase())
    const overlaps = prefixes.some((prefix, index) => prefixes.some((other, otherIndex) => index !== otherIndex && prefix && other.startsWith(prefix)))
    return enabledStations.length > 1 && (prefixes.some((prefix) => !prefix) || new Set(prefixes).size !== prefixes.length || overlaps)
  }, [enabledStations])

  const refreshDevices = useCallback(async (requestPermission = false) => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setCameraPermissionError("This browser does not expose camera devices.")
      return
    }
    let permissionStream: MediaStream | null = null
    try {
      if (requestPermission) permissionStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true })
      const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "videoinput" && device.deviceId)
      setDevices(cameras)
      setCameraPermissionError("")
      setStations((current) => {
        const assigned = new Set(current.map((station) => station.cameraId).filter(Boolean))
        let changed = false
        const next = current.map((station) => {
          if (station.cameraId && cameras.some((camera) => camera.deviceId === station.cameraId)) return station
          const available = cameras.find((camera) => !assigned.has(camera.deviceId))
          if (!available) {
            if (station.cameraId) changed = true
            return station.cameraId ? { ...station, cameraId: "" } : station
          }
          assigned.add(available.deviceId)
          changed = true
          return { ...station, cameraId: available.deviceId }
        })
        return changed ? next : current
      })
    } catch (error) {
      setCameraPermissionError(error instanceof Error ? error.message : "Camera permission was not granted.")
    } finally {
      permissionStream?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  useEffect(() => {
    if (!open) return
    void refreshDevices(false)
    const handler = () => void refreshDevices(false)
    navigator.mediaDevices?.addEventListener?.("devicechange", handler)
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", handler)
  }, [open, refreshDevices])

  useEffect(() => {
    if (!open) return
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stations))
  }, [open, stations])

  const loadOperatorSessions = useCallback(async () => {
    try {
      const result = await api<{ sessions?: OperatorSession[]; policy?: OperatorPolicy }>(`/api/fulfillment/outbound-audits/${encodeURIComponent(session.id)}/packing-operators`)
      setOperatorSessions(Object.fromEntries((result.sessions || []).map((row) => [row.stationId, row])))
      if (result.policy) setOperatorPolicy(result.policy)
    } catch (error) {
      setResults((current) => ({ ...current, system: { kind: "error", title: "Operator assignments unavailable", detail: error instanceof Error ? error.message : "Unable to load station operators.", trackingNumber: "", photoState: "none" } }))
    }
  }, [session.id])

  useEffect(() => {
    if (!open) return
    void loadOperatorSessions()
    const timer = window.setInterval(() => void loadOperatorSessions(), 30_000)
    return () => window.clearInterval(timer)
  }, [loadOperatorSessions, open])

  const operatorStats = useMemo(() => {
    const rows = new Map<string, { name: string; packages: number; photos: number }>()
    scans.forEach((scan) => {
      const name = scan.scannedByName || "Unknown operator"
      const row = rows.get(name) || { name, packages: 0, photos: 0 }
      row.packages += 1
      if (scan.evidenceCount > 0) row.photos += 1
      rows.set(name, row)
    })
    return [...rows.values()].sort((left, right) => right.packages - left.packages || left.name.localeCompare(right.name))
  }, [scans])

  const updateStation = useCallback((stationId: string, patch: Partial<PackingStation>) => {
    setStations((current) => current.map((station) => station.id === stationId ? { ...station, ...patch } : station))
  }, [])

  const registerVideo = useCallback((stationId: string, video: HTMLVideoElement | null) => {
    videoElementsRef.current[stationId] = video
  }, [])

  const updateCameraState = useCallback((stationId: string, state: CameraState) => {
    setCameraStates((current) => current[stationId] === state ? current : { ...current, [stationId]: state })
  }, [])

  function openOperatorDialog(station: PackingStation, mode: "assign" | "unlock") {
    setOperatorDialog({ station, mode })
    setOperatorUsername("")
    setOperatorCredentialType("pin")
    setOperatorCredential("")
  }

  async function submitOperatorCredentials() {
    if (!operatorDialog || (operatorDialog.mode === "assign" && !operatorUsername.trim()) || (operatorCredentialType === "pin" ? !/^\d{4,8}$/.test(operatorCredential) : !operatorCredential)) return
    setOperatorSaving(true)
    try {
      if (operatorDialog.mode === "assign") {
        await api(`/api/fulfillment/outbound-audits/${encodeURIComponent(session.id)}/packing-operators`, {
          method: "POST",
          body: JSON.stringify({ stationId: operatorDialog.station.id, stationName: operatorDialog.station.name, username: operatorUsername.trim(), credentialType: operatorCredentialType, credential: operatorCredential }),
        })
      } else {
        await api(`/api/fulfillment/outbound-audits/${encodeURIComponent(session.id)}/packing-operators/${encodeURIComponent(operatorDialog.station.id)}/unlock`, {
          method: "POST",
          body: JSON.stringify({ credentialType: operatorCredentialType, credential: operatorCredential }),
        })
      }
      await loadOperatorSessions()
      setOperatorDialog(null)
      setOperatorUsername("")
      setOperatorCredential("")
    } catch (error) {
      setResults((current) => ({ ...current, [operatorDialog.station.id]: { kind: "error", title: "Operator not assigned", detail: error instanceof Error ? error.message : "Username or credential was not recognized.", trackingNumber: "", photoState: "none" } }))
    } finally {
      setOperatorSaving(false)
    }
  }

  async function lockOperator(station: PackingStation) {
    try {
      await api(`/api/fulfillment/outbound-audits/${encodeURIComponent(session.id)}/packing-operators/${encodeURIComponent(station.id)}/lock`, { method: "POST", body: JSON.stringify({}) })
      await loadOperatorSessions()
    } catch (error) {
      setResults((current) => ({ ...current, [station.id]: { kind: "error", title: "Station was not locked", detail: error instanceof Error ? error.message : "Try again.", trackingNumber: "", photoState: "none" } }))
    }
  }

  async function endOperator(station: PackingStation) {
    try {
      await api(`/api/fulfillment/outbound-audits/${encodeURIComponent(session.id)}/packing-operators/${encodeURIComponent(station.id)}`, { method: "DELETE" })
      await loadOperatorSessions()
    } catch (error) {
      setResults((current) => ({ ...current, [station.id]: { kind: "error", title: "Shift was not ended", detail: error instanceof Error ? error.message : "Try again.", trackingNumber: "", photoState: "none" } }))
    }
  }

  const finishStationPackage = useCallback(async (station: PackingStation, scan: PackingScan, itemDetail = "UPC verification skipped.") => {
    let photoState: StationResult["photoState"] = "missing"
    let photoDetail = "Photo skipped or missing."
    const video = videoElementsRef.current[station.id]
    if (station.autoPhoto && video && cameraStates[station.id] === "ready" && !duplicateCameraIds.has(station.cameraId)) {
      try {
        await wait(station.captureDelayMs)
        const captured = await captureCompressedEvidence(video)
        await onPhoto(scan, captured)
        photoState = "queued"
        photoDetail = "Photo queued for background upload."
      } catch (error) {
        photoDetail = `Photo is missing: ${error instanceof Error ? error.message : "camera capture failed"}`
      }
    } else if (!station.autoPhoto) {
      photoDetail = "Automatic photo is off."
    } else if (!station.cameraId) {
      photoDetail = "No default camera is selected."
    } else {
      photoDetail = "Camera was not ready, so the photo is missing."
    }
    setActivePackages((current) => ({ ...current, [station.id]: undefined }))
    setResults((current) => ({ ...current, [station.id]: { kind: "success", title: `${scan.carrier || "Package"} recorded`, detail: `${itemDetail} ${photoDetail}`, trackingNumber: scan.trackingNumber, photoState } }))
  }, [cameraStates, duplicateCameraIds, onPhoto])

  const continueToPhoto = useCallback(async (station: PackingStation) => {
    const scan = activePackages[station.id]
    if (!scan || busyStationsRef.current.has(station.id)) return
    busyStationsRef.current.add(station.id)
    setResults((current) => ({ ...current, [station.id]: { kind: "saving", title: "Step 3 · Capturing photo", detail: "The photo is optional and uploads in the background.", trackingNumber: scan.trackingNumber, photoState: "none" } }))
    try {
      await finishStationPackage(station, scan, scan.liveItemScannedCount ? `${scan.liveItemScannedCount} product UPC${scan.liveItemScannedCount === 1 ? "" : "s"} recorded.` : "UPC verification skipped.")
    } finally {
      busyStationsRef.current.delete(station.id)
    }
  }, [activePackages, finishStationPackage])

  const processScan = useCallback(async (station: PackingStation, scannedValue: string) => {
    const operatorSession = operatorSessions[station.id]
    if (operatorPolicy.required && (!operatorSession || operatorSession.status === "locked")) {
      setResults((current) => ({ ...current, [station.id]: { kind: "error", title: operatorSession ? "Station locked" : "Assign operator", detail: operatorSession ? `Enter ${operatorSession.operatorUserName}'s PIN or password before scanning.` : "Sign in with the employee username and PIN or password before accepting packages.", trackingNumber: scannedValue, photoState: "none" } }))
      openOperatorDialog(station, operatorSession ? "unlock" : "assign")
      return
    }
    if (busyStationsRef.current.has(station.id)) {
      setResults((current) => ({ ...current, [station.id]: { kind: "warning", title: "Station busy", detail: "Wait for the current step to finish, then scan again.", trackingNumber: scannedValue, photoState: "none" } }))
      return
    }
    const trackingNumber = scannedValue.trim()
    const activePackage = activePackages[station.id]
    if (activePackage) {
      if (isTrackingBarcode(trackingNumber)) {
        setResults((current) => ({ ...current, [station.id]: { kind: "warning", title: "Finish the current package", detail: "Scan a product UPC or choose Continue to photo before scanning another label.", trackingNumber: activePackage.trackingNumber, photoState: "none" } }))
        return
      }
      busyStationsRef.current.add(station.id)
      setResults((current) => ({ ...current, [station.id]: { kind: "saving", title: "Step 2 · Verifying product", detail: "Comparing this UPC with the matched order when available.", trackingNumber, photoState: "none" } }))
      try {
        const result = await onItemScan(activePackage, trackingNumber, crypto.randomUUID())
        if (result.trackingCandidate) throw new Error(result.message || "That looks like another shipping label.")
        if (result.notFound) throw new Error(result.message || "That product barcode could not be recorded.")
        setActivePackages((current) => ({ ...current, [station.id]: result.scan }))
        const mismatch = result.item?.verificationMatched === false
        setResults((current) => ({ ...current, [station.id]: { kind: mismatch ? "warning" : "success", title: mismatch ? "UPC does not match order" : "Product UPC recorded", detail: result.message || "Scan another product UPC or continue to the optional photo.", trackingNumber: result.item?.sku || trackingNumber, photoState: "none" } }))
        await finishStationPackage(station, result.scan, result.message || "Product UPC verification complete.")
      } catch (error) {
        setResults((current) => ({ ...current, [station.id]: { kind: "error", title: "Product UPC needs attention", detail: error instanceof Error ? error.message : "The UPC could not be recorded.", trackingNumber, photoState: "none" } }))
      } finally {
        busyStationsRef.current.delete(station.id)
      }
      return
    }
    if (!isTrackingBarcode(trackingNumber)) {
      setResults((current) => ({ ...current, [station.id]: { kind: "error", title: "Not a shipping tracking barcode", detail: "The scan was ignored so a SKU, routing code, or label reference is not saved as a package.", trackingNumber, photoState: "none" } }))
      return
    }
    const trackingKey = normalized(trackingNumber)
    if (scans.some((scan) => normalized(scan.trackingNumber || scan.trackingRaw) === trackingKey)) {
      const existing = scans.find((scan) => normalized(scan.trackingNumber || scan.trackingRaw) === trackingKey)
      if (existing && !existing.evidenceCount) setActivePackages((current) => ({ ...current, [station.id]: existing }))
      setResults((current) => ({ ...current, [station.id]: { kind: "duplicate", title: "Already scanned", detail: existing?.evidenceCount ? "This package and its photo are already in today's audit." : "This package is already in today's audit. Its photo is still missing.", trackingNumber: existing?.trackingNumber || trackingNumber, photoState: existing?.evidenceCount ? "queued" : "missing" } }))
      return
    }

    busyStationsRef.current.add(station.id)
    setResults((current) => ({ ...current, [station.id]: { kind: "saving", title: "Saving package", detail: "Carrier is detected now; order matching continues in the background.", trackingNumber, photoState: "none" } }))
    try {
      const response = await onScan(trackingNumber, { deferOrderMatch: true, stationId: station.id, stationName: station.name })
      if (response.duplicate) {
        if (!response.scan.evidenceCount) setActivePackages((current) => ({ ...current, [station.id]: response.scan }))
        setResults((current) => ({ ...current, [station.id]: { kind: "duplicate", title: "Already scanned", detail: response.scan.evidenceCount ? "This package and its photo are already in today's audit." : "This package is already in today's audit. Its photo is still missing.", trackingNumber: response.scan.trackingNumber, photoState: response.scan.evidenceCount ? "queued" : "missing" } }))
        return
      }

      setStationCounts((current) => ({ ...current, [station.id]: (current[station.id] || 0) + 1 }))
      setActivePackages((current) => ({ ...current, [station.id]: response.scan }))
      setResults((current) => ({ ...current, [station.id]: { kind: "success", title: "Step 2 · Scan product UPC", detail: "UPC verification is optional. Scan one or more products, or continue to the photo.", trackingNumber: response.scan.trackingNumber, photoState: "none" } }))
    } catch (error) {
      setResults((current) => ({ ...current, [station.id]: { kind: "error", title: "Package needs attention", detail: error instanceof Error ? error.message : "The package could not be saved.", trackingNumber, photoState: "missing" } }))
      void loadOperatorSessions()
    } finally {
      busyStationsRef.current.delete(station.id)
    }
  }, [activePackages, finishStationPackage, isTrackingBarcode, loadOperatorSessions, onItemScan, onScan, operatorPolicy.required, operatorSessions, scans])

  const routeScan = useCallback((rawValue: string) => {
    const value = rawValue.trim()
    if (!value || !enabledStations.length) return
    if (prefixIssues) {
      setResults((current) => ({ ...current, [enabledStations[0].id]: { kind: "error", title: "Fix scanner prefixes", detail: "Every enabled station needs a unique prefix before multi-station scanning can start.", trackingNumber: value, photoState: "none" } }))
      return
    }
    const upper = value.toUpperCase()
    const station = enabledStations.find((candidate) => candidate.scannerPrefix && upper.startsWith(candidate.scannerPrefix.toUpperCase()))
      || (enabledStations.length === 1 ? enabledStations[0] : null)
    if (!station) {
      setResults((current) => ({ ...current, [enabledStations[0].id]: { kind: "error", title: "Unknown scanner prefix", detail: `Use ${enabledStations.map((candidate) => candidate.scannerPrefix).join(" or ")} so DataPlus knows which camera to use.`, trackingNumber: value, photoState: "none" } }))
      return
    }
    const trackingNumber = station.scannerPrefix && upper.startsWith(station.scannerPrefix.toUpperCase())
      ? value.slice(station.scannerPrefix.length).trim()
      : value
    void processScan(station, trackingNumber)
  }, [enabledStations, prefixIssues, processScan])

  useEffect(() => {
    if (!open) return
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const now = performance.now()
      if (event.key === "Enter") {
        const buffered = scanBufferRef.current.value
        scanBufferRef.current = { value: "", startedAt: 0, lastAt: 0 }
        if (buffered.length >= 3) {
          event.preventDefault()
          routeScan(buffered)
        }
        return
      }
      if (event.key.length !== 1) return
      if (!scanBufferRef.current.value || now - scanBufferRef.current.lastAt > 180) {
        scanBufferRef.current = { value: event.key, startedAt: now, lastAt: now }
      } else {
        scanBufferRef.current.value += event.key
        scanBufferRef.current.lastAt = now
      }
      event.preventDefault()
    }
    window.addEventListener("keydown", handler, true)
    return () => window.removeEventListener("keydown", handler, true)
  }, [open, routeScan])

  function addStation() {
    if (stations.length >= MAX_STATIONS) return
    const number = stations.length + 1
    setStations((current) => [...current, { id: crypto.randomUUID(), name: `Packing ${number}`, scannerPrefix: `P${number}|`, cameraId: "", captureDelayMs: 700, autoPhoto: true, enabled: true }])
    setConfiguring(true)
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:h-[calc(100dvh-2rem)] sm:w-[calc(100vw-2rem)]">
      <DialogHeader className="shrink-0 border-b px-4 py-3 pr-12 sm:px-6">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <DialogTitle className="flex items-center gap-2"><Monitor className="size-5" /> Packing stations · {session.auditNumber}</DialogTitle>
            <DialogDescription>{session.warehouseName} · label → optional product UPC → optional photo</DialogDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="secondary">{session.packageCount} packages</Badge>
            {session.carrierBreakdown.map((row) => <Badge key={row.carrier} variant="outline">{row.carrier} {row.count}</Badge>)}
            {session.pendingMatchCount ? <Badge variant="secondary"><Loader2 className="size-3 animate-spin" /> {session.pendingMatchCount} matching</Badge> : null}
            {pendingUploads ? <Badge variant="secondary"><Loader2 className="size-3 animate-spin" /> {pendingUploads} photo uploads</Badge> : null}
            <Button size="sm" variant={configuring ? "secondary" : "outline"} onClick={() => setConfiguring((value) => !value)}><Settings2 className="size-4" /> Configure</Button>
          </div>
        </div>
      </DialogHeader>

      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 p-3 sm:p-4">
        {results.system ? <div className={`mb-4 rounded-md border p-3 ${resultStyle(results.system.kind)}`}><p className="font-medium">{results.system.title}</p><p className="text-sm">{results.system.detail}</p></div> : null}
        {operatorStats.length ? <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border bg-card p-3"><span className="text-sm font-medium">Today's operator stats</span>{operatorStats.map((row) => <Badge key={row.name} variant="outline">{row.name}: {row.packages} packages · {row.photos} photos</Badge>)}</div> : null}
        {configuring ? <div className="mb-4 rounded-md border bg-card p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div><h3 className="font-semibold">Computer station setup</h3><p className="text-sm text-muted-foreground">Camera choices and scanner prefixes are saved only on this computer. Configure each USB scanner to type its prefix before the tracking number and Enter afterward.</p></div>
            <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => void refreshDevices(true)}><RefreshCw className="size-4" /> Enable / refresh cameras</Button><Button size="sm" variant="outline" disabled={stations.length >= MAX_STATIONS} onClick={addStation}><Plus className="size-4" /> Add station</Button></div>
          </div>
          {cameraPermissionError ? <p className="mt-3 text-sm text-destructive">{cameraPermissionError}</p> : null}
          {prefixIssues ? <p className="mt-3 text-sm text-amber-700 dark:text-amber-300">Every enabled station must have a unique scanner prefix.</p> : null}
        </div> : null}

        <div className="grid gap-4 xl:grid-cols-2">
          {stations.map((station) => {
            const result = results[station.id] || { kind: "idle", title: "Ready for package", detail: `Waiting for scanner ${station.scannerPrefix || "without a prefix"}`, trackingNumber: "", photoState: "none" }
            const duplicateCamera = Boolean(station.cameraId && duplicateCameraIds.has(station.cameraId))
            const cameraState = cameraStates[station.id] || "off"
            const operatorSession = operatorSessions[station.id]
            const activePackage = activePackages[station.id]
            return <Card key={station.id} className={!station.enabled ? "opacity-60" : ""}>
              <CardHeader className="border-b p-4">
                <div className="flex items-center justify-between gap-3">
                  <CardTitle className="flex min-w-0 items-center gap-2 text-base"><span className={`size-2.5 shrink-0 rounded-full ${cameraState === "ready" ? "bg-emerald-500" : cameraState === "opening" ? "animate-pulse bg-blue-500" : "bg-muted-foreground/50"}`} /><span className="truncate">{station.name}</span></CardTitle>
                  <div className="flex flex-wrap items-center justify-end gap-2"><Badge variant="outline">{stationCounts[station.id] || 0} this run</Badge><Badge variant="secondary" className="font-mono">{station.scannerPrefix || "No prefix"}</Badge></div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">{operatorSession ? <><UserRoundCheck className={`size-4 shrink-0 ${operatorSession.status === "locked" ? "text-amber-500" : "text-emerald-500"}`} /><div className="min-w-0"><p className="truncate text-sm font-medium">{operatorSession.operatorUserName}</p><p className="text-xs text-muted-foreground">{operatorSession.status === "locked" ? "Locked · PIN or password required" : `Active · locks after ${operatorPolicy.idleMinutes} min idle`}</p></div></> : <><LockKeyhole className="size-4 shrink-0 text-amber-500" /><div><p className="text-sm font-medium">No operator assigned</p><p className="text-xs text-muted-foreground">Username and PIN or password required</p></div></>}</div>
                  <div className="flex flex-wrap gap-2">{operatorSession ? <>{operatorSession.status === "locked" ? <Button size="sm" onClick={() => openOperatorDialog(station, "unlock")}><LockKeyhole className="size-4" /> Unlock</Button> : <Button size="sm" variant="outline" onClick={() => void lockOperator(station)}><LockKeyhole className="size-4" /> Lock</Button>}<Button size="sm" variant="outline" onClick={() => openOperatorDialog(station, "assign")}><UserRoundCheck className="size-4" /> Change</Button><Button size="sm" variant="ghost" onClick={() => void endOperator(station)}><LogOut className="size-4" /> End shift</Button></> : <Button size="sm" onClick={() => openOperatorDialog(station, "assign")}><UserRoundCheck className="size-4" /> Assign operator</Button>}</div>
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 p-4">
                {configuring ? <div className="grid gap-3 rounded-md border bg-muted/20 p-3 sm:grid-cols-2">
                  <div className="grid gap-1.5"><Label>Station name</Label><Input value={station.name} onChange={(event) => updateStation(station.id, { name: event.target.value })} /></div>
                  <div className="grid gap-1.5"><Label>Scanner prefix</Label><Input className="font-mono" value={station.scannerPrefix} onChange={(event) => updateStation(station.id, { scannerPrefix: event.target.value.toUpperCase() })} placeholder="P1|" /></div>
                  <div className="grid gap-1.5 sm:col-span-2"><Label>Default webcam</Label><Select value={station.cameraId || "none"} onValueChange={(cameraId) => updateStation(station.id, { cameraId: cameraId === "none" ? "" : cameraId })}><SelectTrigger><SelectValue placeholder="Choose camera" /></SelectTrigger><SelectContent><SelectItem value="none">No camera</SelectItem>{devices.map((device, index) => <SelectItem key={device.deviceId || index} value={device.deviceId}>{cameraLabel(device, index)}</SelectItem>)}</SelectContent></Select></div>
                  <div className="grid gap-1.5"><Label>Photo delay</Label><Select value={String(station.captureDelayMs)} onValueChange={(value) => updateStation(station.id, { captureDelayMs: Number(value) })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="0">Immediately</SelectItem><SelectItem value="350">0.35 seconds</SelectItem><SelectItem value="700">0.7 seconds</SelectItem><SelectItem value="1200">1.2 seconds</SelectItem><SelectItem value="2000">2 seconds</SelectItem></SelectContent></Select></div>
                  <div className="flex items-end justify-between gap-3 rounded-md border px-3 py-2"><div><Label>Automatic photo</Label><p className="text-xs text-muted-foreground">Capture after UPC step</p></div><Switch checked={station.autoPhoto} onCheckedChange={(autoPhoto) => updateStation(station.id, { autoPhoto })} /></div>
                  <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2"><div><Label>Station enabled</Label><p className="text-xs text-muted-foreground">Accept scanner input</p></div><Switch checked={station.enabled} onCheckedChange={(enabled) => updateStation(station.id, { enabled })} /></div>
                  <Button variant="outline" className="text-destructive" disabled={stations.length === 1} onClick={() => setStations((current) => current.filter((candidate) => candidate.id !== station.id))}><Trash2 className="size-4" /> Remove station</Button>
                </div> : null}

                <StationCamera station={station} duplicateCamera={duplicateCamera} onVideo={registerVideo} onState={updateCameraState} />
                <div className={`rounded-md border p-3 ${resultStyle(result.kind)}`}>
                  <div className="flex items-start gap-2">
                    {result.kind === "saving" ? <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin" /> : result.kind === "success" ? <CheckCircle2 className="mt-0.5 size-5 shrink-0" /> : result.kind === "duplicate" || result.kind === "warning" || result.kind === "error" ? <AlertTriangle className="mt-0.5 size-5 shrink-0" /> : <Keyboard className="mt-0.5 size-5 shrink-0" />}
                    <div className="min-w-0"><p className="font-medium">{result.title}</p><p className="mt-0.5 text-xs opacity-80">{result.detail}</p>{result.trackingNumber ? <p className="mt-1 break-all font-mono text-xs">{result.trackingNumber}</p> : null}</div>
                  </div>
                </div>
                {activePackage ? <Button onClick={() => void continueToPhoto(station)} disabled={!station.enabled || busyStationsRef.current.has(station.id)}><CheckCircle2 className="size-4" /> Continue to optional photo</Button> : null}
                <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); const value = manualValues[station.id] || ""; if (value.trim()) { void processScan(station, value); setManualValues((current) => ({ ...current, [station.id]: "" })) } }}>
                  <Input value={manualValues[station.id] || ""} onChange={(event) => setManualValues((current) => ({ ...current, [station.id]: event.target.value }))} placeholder={activePackage ? "Scan or type product UPC" : "Scan or type package tracking"} className="font-mono" disabled={!station.enabled} />
                  <Button type="submit" variant="outline" disabled={!station.enabled || !manualValues[station.id]?.trim()}>Record</Button>
                </form>
              </CardContent>
            </Card>
          })}
        </div>
      </div>
      <div className="flex shrink-0 flex-col gap-2 border-t bg-background px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>Keep this window active. Each scanner must send its station prefix and finish with Enter/CR.</p>
        <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}><X className="size-4" /> Exit packing stations</Button>
      </div>
      <Dialog open={Boolean(operatorDialog)} onOpenChange={(next) => { if (!next) setOperatorDialog(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{operatorDialog?.mode === "unlock" ? "Unlock packing station" : "Assign packing-station operator"}</DialogTitle><DialogDescription>{operatorDialog?.station.name || "Packing station"} · {operatorDialog?.mode === "unlock" ? `${operatorSessions[operatorDialog?.station.id || ""]?.operatorUserName || "Operator"} signs back in.` : "Use the employee username with either their warehouse PIN or normal password."}</DialogDescription></DialogHeader>
          <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); void submitOperatorCredentials() }}>
            {operatorDialog?.mode === "assign" ? <div className="grid gap-1.5"><Label>Username</Label><Input value={operatorUsername} onChange={(event) => setOperatorUsername(event.target.value)} placeholder="Employee username" autoFocus autoComplete="username" /></div> : null}
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-1">
              <Button type="button" size="sm" variant={operatorCredentialType === "pin" ? "default" : "ghost"} onClick={() => { setOperatorCredentialType("pin"); setOperatorCredential("") }}>Warehouse PIN</Button>
              <Button type="button" size="sm" variant={operatorCredentialType === "password" ? "default" : "ghost"} onClick={() => { setOperatorCredentialType("password"); setOperatorCredential("") }}>Password</Button>
            </div>
            <div className="grid gap-1.5"><Label>{operatorCredentialType === "pin" ? "Warehouse PIN" : "Password"}</Label><Input type="password" inputMode={operatorCredentialType === "pin" ? "numeric" : undefined} pattern={operatorCredentialType === "pin" ? "[0-9]*" : undefined} minLength={operatorCredentialType === "pin" ? 4 : undefined} maxLength={operatorCredentialType === "pin" ? 8 : undefined} value={operatorCredential} onChange={(event) => setOperatorCredential(operatorCredentialType === "pin" ? event.target.value.replace(/\D/g, "").slice(0, 8) : event.target.value)} placeholder={operatorCredentialType === "pin" ? "4 to 8 digits" : "Account password"} autoFocus={operatorDialog?.mode === "unlock"} autoComplete="off" /></div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={() => setOperatorDialog(null)}>Cancel</Button><Button type="submit" disabled={operatorSaving || (operatorDialog?.mode === "assign" && !operatorUsername.trim()) || (operatorCredentialType === "pin" ? !/^\d{4,8}$/.test(operatorCredential) : !operatorCredential)}>{operatorSaving ? <Loader2 className="size-4 animate-spin" /> : <UserRoundCheck className="size-4" />} {operatorDialog?.mode === "unlock" ? "Unlock station" : "Assign operator"}</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </DialogContent>
  </Dialog>
}
