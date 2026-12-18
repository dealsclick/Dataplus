import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"

export type LabelServiceOption = { key: string; title: string; type: "select" | "number" | "text"; required: boolean; values: { value: string; label: string }[]; default: string | number | null; min?: number; max?: number }
const insuranceOption = (option: LabelServiceOption) => option.key === "liability_amount" && option.type === "number"
const amount = (value: string, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(value) || 0)
export function labelOptionTitle(option: LabelServiceOption) {
 if (insuranceOption(option)) return "Insurance"
 if (option.key === "value_added_service__VAS_GROUP_ID_CONFIRMATION") return "Delivery confirmation"
 return option.title
}
export function labelOptionSummary(option: LabelServiceOption, value: string, currency: string) {
 return insuranceOption(option) ? `Insurance: ${Number(value) > 0 ? "On" : "Off"} · ${amount(value, currency)}` : `${labelOptionTitle(option)}: ${option.values.find(entry => entry.value === value)?.label || value}`
}
export function labelOptionsIncomplete(options: LabelServiceOption[], choices: Record<string, string>, insured = false) {
 return options.some(option => {
  const value = choices[option.key] ?? option.default
  if (value == null || value === "") return option.required || insuranceOption(option)
  if (insuranceOption(option) && (Number(value) < 0 || (insured && Number(value) <= 0))) return true
  return option.type === "number" && (!Number.isFinite(Number(value)) || (option.min != null && Number(value) < option.min) || (option.max != null && Number(value) > option.max))
 })
}
export function ShippingLabelOptions({ options, choices, currency, disabled, insured, onInsuranceChange, onChange }: { options: LabelServiceOption[]; choices: Record<string, string>; currency: string; disabled: boolean; insured: boolean; onInsuranceChange: (enabled: boolean) => void; onChange: (key: string, value: string) => void }) {
 return <div className="grid min-w-0 gap-4 overflow-hidden rounded-lg border p-3">
  <p className="text-sm font-medium">Options for this label</p>
  {options.map(option => {
   const id = `label-option-${option.key}`
   if (insuranceOption(option)) return <div key={option.key} className="grid min-w-0 gap-3">
    <div className="flex min-w-0 items-center justify-between gap-3"><Label htmlFor="label-insurance" className="text-sm">Insurance</Label><div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{insured ? "On" : "Off"}</span><Switch id="label-insurance" checked={insured} disabled={disabled || (option.max != null && option.max <= 0)} onCheckedChange={enabled => { onInsuranceChange(enabled); onChange(option.key, enabled ? "" : "0") }} /></div></div>
    <div className="grid min-w-0 gap-1.5"><Label htmlFor={id} className="text-xs text-muted-foreground">Insurance amount ({currency})</Label><Input id={id} className="min-w-0" type="number" inputMode="decimal" min={insured ? Math.max(0.01, option.min ?? 0) : 0} max={option.max} step="0.01" readOnly={!insured} disabled={disabled} value={insured ? choices[option.key] ?? "" : "0"} onChange={event => onChange(option.key, event.target.value)} /></div>
    <p className="text-xs text-muted-foreground">{insured ? "Enter the declared value for added insurance. Carrier limits and additional charges apply." : "No added insurance. The amount sent to the carrier is $0."}</p>
    {!insured && (option.min ?? 0) > 0 && <p className="text-xs text-amber-800 dark:text-amber-300">This service requires insurance of at least {amount(String(option.min), currency)}. Enable insurance or select another service.</p>}
   </div>
   return <div key={option.key} className="grid min-w-0 gap-1.5">
    <Label htmlFor={id} className="break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">{labelOptionTitle(option)}{option.required ? " *" : ""}</Label>
    {option.type === "select" ? <Select disabled={disabled} value={choices[option.key] || ""} onValueChange={value => onChange(option.key, value === "__omit" ? "" : value)}>
     <SelectTrigger id={id} className="w-full min-w-0 max-w-full [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:truncate"><SelectValue placeholder="Choose for this shipment" /></SelectTrigger>
     <SelectContent position="popper" align="start" className="w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-2rem)]">{!option.required && <SelectItem value="__omit">No added service</SelectItem>}{option.values.map(value => <SelectItem key={value.value} value={value.value} className="whitespace-normal break-words [overflow-wrap:anywhere]">{value.label}</SelectItem>)}</SelectContent>
    </Select> : <Input id={id} className="min-w-0" disabled={disabled} type={option.type} min={option.min} max={option.max} maxLength={160} value={choices[option.key] ?? ""} onChange={event => onChange(option.key, event.target.value)} />}
   </div>
  })}
  <p className="text-xs text-muted-foreground">These selections apply only to this label. Added services may change the final carrier charge.</p>
 </div>
}
