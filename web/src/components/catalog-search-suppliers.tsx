import { useEffect, useRef, useState, type PointerEvent } from "react"
import { Truck } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { api } from "../lib/client-api"
import type { ProductSupplierGroup } from "./master-product-panel"

export function CatalogSearchSuppliers({ productId, remoteId, iconOnly = false }: {
  productId: string
  remoteId: string
  iconOnly?: boolean
}) {
  const [openBy, setOpenBy] = useState<"hover" | "click" | null>(null)
  const [group, setGroup] = useState<ProductSupplierGroup | null>()
  const [failed, setFailed] = useState(false)
  const closeTimer = useRef<number | undefined>(undefined)
  const open = openBy !== null

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])
  useEffect(() => {
    if (!open || group !== undefined) return
    const controller = new AbortController()
    setFailed(false)
    api<{ group: ProductSupplierGroup | null }>(
      `/api/catalog/master-products/${encodeURIComponent(productId)}/suppliers`,
      { signal: controller.signal },
    ).then(({ group }) => {
      if (!controller.signal.aborted) setGroup(group)
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => controller.abort()
  }, [open, group, productId])

  function closeAfterHover(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== "mouse") return
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => {
      setOpenBy(value => value === "hover" ? null : value)
    }, 200)
  }

  const label = `Suppliers for ${remoteId}`

  return <Popover open={open} onOpenChange={value => {
    window.clearTimeout(closeTimer.current)
    setOpenBy(value ? "click" : null)
  }}>
    <PopoverTrigger asChild>
      <Button
        type="button"
        variant="ghost"
        size={iconOnly ? "icon-sm" : "sm"}
        className="max-md:min-h-9 max-md:min-w-9"
        aria-label={label}
        onPointerEnter={event => {
          if (event.pointerType !== "mouse") return
          window.clearTimeout(closeTimer.current)
          setOpenBy(value => value ?? "hover")
        }}
        onPointerLeave={closeAfterHover}
        onClick={event => {
          if (openBy !== "hover") return
          event.preventDefault()
          setOpenBy("click")
        }}
      >
        <Truck aria-hidden />
        {!iconOnly && "Suppliers"}
      </Button>
    </PopoverTrigger>
    <PopoverContent
      align="start"
      sideOffset={6}
      collisionPadding={12}
      aria-label={label}
      className="max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-24px)] overflow-auto p-3"
      onOpenAutoFocus={event => event.preventDefault()}
      onCloseAutoFocus={event => event.preventDefault()}
      onPointerEnter={() => window.clearTimeout(closeTimer.current)}
      onPointerLeave={closeAfterHover}
    >
      <PopoverTitle>{label}</PopoverTitle>
      {failed ? <p className="text-xs text-muted-foreground" role="status">Couldn’t load suppliers. Reopen to retry.</p>
        : group === undefined ? <p className="text-xs text-muted-foreground" role="status">Loading suppliers…</p>
        : !group?.members.length ? <p className="text-xs text-muted-foreground">No linked suppliers.</p>
        : <ul className="divide-y border-t">
          {group.members.map(member => <li key={member.productId} className="space-y-1.5 py-2 last:pb-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="min-w-0 break-words font-medium">{member.supplier || "Unknown supplier"}</span>
              {!member.active && <Badge variant="outline"><span>Inactive</span></Badge>}
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div className="min-w-0">
                <dt className="text-muted-foreground">Supplier SKU</dt>
                <dd className="break-all font-mono">{member.supplierSku || "—"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground">DataPlus SKU</dt>
                <dd className="break-all font-mono">{member.existingProductSku || "—"}</dd>
              </div>
            </dl>
          </li>)}
        </ul>}
    </PopoverContent>
  </Popover>
}
