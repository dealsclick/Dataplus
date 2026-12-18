import { MoreHorizontal, Plus } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export type ShippingApiKey = { revealAvailable?: boolean; id: string; name: string; prefix: string; active: boolean; created_at: string; last_used_at?: string }

export function ShippingApiKeys({ apiKeys, selected, onSelected, canManage, onCreate, onView, onRevoke }: {
 apiKeys: ShippingApiKey[]; selected: string; onSelected: (value: string) => void; canManage: boolean;
 onCreate: () => void; onView: (key: ShippingApiKey) => void; onRevoke: (key: ShippingApiKey) => void;
}) {
 const active=apiKeys.filter(key=>key.active),revoked=apiKeys.filter(key=>!key.active)
 function rows(keys: ShippingApiKey[], history: boolean) {
  return <div className="grid min-w-0 gap-3">{keys.map(key=><div key={key.id} className="flex min-w-0 items-start justify-between gap-3 rounded-lg border p-3"><div className="grid min-w-0 gap-1.5"><p className="break-words text-sm font-medium">{key.name}</p><code className="break-all text-xs text-muted-foreground">{key.prefix}…</code><div className="flex flex-wrap items-center gap-2"><Badge variant={history?"secondary":"success"}>{history?"Revoked":"Active"}</Badge><span className="text-xs text-muted-foreground">Created {new Date(key.created_at).toLocaleDateString()}</span>{key.last_used_at && <span className="text-xs text-muted-foreground">Last used {new Date(key.last_used_at).toLocaleDateString()}</span>}</div></div>{canManage && !history && <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="sm" className="shrink-0" aria-label={"Actions for key "+key.name}><MoreHorizontal className="size-4" />Actions</Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onClick={()=>onView(key)}>View API key</DropdownMenuItem><DropdownMenuItem onClick={()=>onRevoke(key)}>Revoke key</DropdownMenuItem></DropdownMenuContent></DropdownMenu>}</div>)}{!keys.length && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{history?"No revoked API keys. Removed access will appear here.":canManage?"No active API keys. Create a key to connect your checkout or MCP client.":"No active API keys. Ask your company administrator to create one."}</p>}</div>
 }
 return <Card className="min-w-0"><CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle>API keys</CardTitle><CardDescription className="mt-1">Manage current API access and review previously revoked keys.</CardDescription></div>{canManage && <Button onClick={onCreate}><Plus className="size-4" />Create API key</Button>}</div></CardHeader><CardContent className="grid min-w-0 gap-4"><Tabs value={selected} onValueChange={onSelected} className="min-w-0"><TabsList className="h-auto max-w-full flex-wrap"><TabsTrigger value="active">Active keys ({active.length})</TabsTrigger><TabsTrigger value="revoked">Revoked access ({revoked.length})</TabsTrigger></TabsList><TabsContent value="active" className="pt-3">{rows(active,false)}</TabsContent><TabsContent value="revoked" className="grid gap-3 pt-3"><p className="text-xs text-muted-foreground">Previously revoked API keys, including temporary verification keys. These keys cannot access the API or be viewed again.</p>{rows(revoked,true)}</TabsContent></Tabs></CardContent></Card>
}
