import { ExternalLink } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function ShippingMcpConnection() {
 const endpoint = window.location.origin + "/api/shipping-services/mcp"
 const config = `[mcp_servers.dataplus_shipping]\nurl = "${endpoint}"\nbearer_token_env_var = "DATAPLUS_SHIPPING_API_KEY"`
 return <Card className="min-w-0"><CardHeader><CardTitle>MCP connection</CardTitle><CardDescription>Connect an AI assistant to your company’s shipping calculations.</CardDescription></CardHeader><CardContent className="grid min-w-0 gap-5">
  <div className="grid min-w-0 gap-2"><Label htmlFor="shipping-mcp-url">MCP endpoint · Streamable HTTP</Label><Input id="shipping-mcp-url" readOnly value={endpoint} className="min-w-0 font-mono text-xs" onFocus={event => event.target.select()} /><p className="text-xs text-muted-foreground">Add this URL in a client that supports bearer API keys. The endpoint requires a key and is not a browser page.</p></div>
  <ol className="grid list-decimal gap-2 pl-5 text-sm"><li>Create a separate checkout key in the API keys tab with label purchases off.</li><li>Store it privately as DATAPLUS_SHIPPING_API_KEY in your MCP client’s environment or secret store.</li><li>Configure the URL and bearer token, then connect and discover the shipping tools.</li></ol>
  <div className="grid min-w-0 gap-2"><h3 className="text-sm font-medium">Codex configuration</h3><pre className="max-w-full overflow-x-auto rounded-lg border bg-muted/30 p-3 text-xs"><code>{config}</code></pre><p className="text-xs text-muted-foreground">For other clients, use their Authorization header or secret setting. OAuth-only clients require an OAuth adapter.</p></div>
  <div><h3 className="mb-2 text-sm font-medium">Available tools</h3><ul className="grid gap-1 text-sm text-muted-foreground"><li>Verify addresses and look up city/state from ZIP</li><li>Compare enabled carrier and service rates</li><li>Read saved quotes and their expiration</li><li>Discover available accounts/services</li><li>Read Django/Nuxt, OpenAPI and MCP documentation</li></ul></div>
  <Alert><AlertDescription>These tools calculate shipping only. They cannot buy labels, charge money, change carrier settings or manage users. Your company’s existing account and service filters apply.</AlertDescription></Alert>
  <div className="flex flex-wrap gap-2"><Button variant="outline" asChild><a href="/api/shipping-services/docs/mcp" download>Download MCP guide</a></Button><Button variant="outline" asChild><a href="/shipping/api-docs" target="_blank" rel="noreferrer">Swagger explorer<ExternalLink className="size-4" /></a></Button></div>
 </CardContent></Card>
}
