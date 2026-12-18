import { useState } from "react"
import SwaggerUI, { type SwaggerRequest } from "swagger-ui-react"
import "swagger-ui-react/swagger-ui.css"
import "./shipping-api-explorer.css"
import { ArrowLeft, Download, ExternalLink } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

// The React wrapper does not expose validatorUrl. Replacing this component keeps
// the external validator from mounting or receiving a spec URL.
const localDocumentation = () => ({ components: { OnlineValidatorBadge: () => null } })

export function shippingExplorerRequest(request: SwaggerRequest): SwaggerRequest {
 const url = new URL(request.url, window.location.origin)
 const method = (request.method || "GET").toUpperCase()
 const base = "/api/shipping-services/"
 const taxReference = [base + "v1/tax/categories", base + "v1/tax/mappings"].includes(url.pathname)
 const safeGet = taxReference || [base + "docs/openapi.json", base + "docs/labels-openapi.json", base + "v1/labels"].includes(url.pathname)
  || /^\/api\/shipping-services\/v1\/(?:quotes\/[a-f0-9-]{36}|labels\/[a-f0-9-]{36}(?:\/file)?)$/i.test(url.pathname)
 const safePost = [base + "v1/rates", base + "v1/addresses/verify", base + "v1/tax/resolve"].includes(url.pathname) || /^\/api\/shipping-services\/v1\/quotes\/[a-f0-9-]{36}\/tax$/i.test(url.pathname)
 const safeQuery = !url.search || (method === "GET" && taxReference && [...url.searchParams.keys()].every(key => ["search", "limit", "offset", ...(url.pathname.endsWith("/mappings") ? ["kind"] : [])].includes(key)))
 if (url.origin !== window.location.origin || url.username || url.password || !safeQuery || !(method === "GET" && safeGet || method === "POST" && safePost)) {
  throw new Error("Use the DataPlus calculation or saved-label endpoints shown here. Buy labels through the portal’s purchase review.")
 }
 return { ...request, url: url.toString(), credentials: "omit", redirect: "error" }
}

export function ShippingApiExplorer() {
 const [section, setSection] = useState("checkout")
 const spec = "/api/shipping-services/docs/" + (section === "checkout" ? "openapi.json" : "labels-openapi.json")
 return <main className="shipping-api-explorer mx-auto grid min-w-0 max-w-7xl gap-5 p-4 pb-10 sm:p-6">
  <div className="flex flex-wrap items-center justify-between gap-3"><Button variant="ghost" size="sm" asChild><a href="/shipping"><ArrowLeft className="size-4" />Shipping Services</a></Button><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" asChild><a href="/api/shipping-services/docs/postman.json" download><Download className="size-4" />Postman collection</a></Button><Button variant="outline" size="sm" asChild><a href="/api/shipping-services/docs/postman-environment.json" download>Postman environment</a></Button></div></div>
  <Card><CardHeader><CardTitle>Shipping API explorer</CardTitle><CardDescription>Verify addresses, compare carrier rates, and inspect API responses with Swagger.</CardDescription></CardHeader><CardContent className="grid gap-3 text-sm"><p>Create a checkout key in Shipping Services → API keys. Choose Authorize below and paste the key without “Bearer”. Authorization lasts until you leave or reload this page.</p><p className="text-muted-foreground">Connect an AI assistant from Shipping Services → MCP connection, using a separate read-only key.</p><p className="text-muted-foreground">Django calls DataPlus from your server; Nuxt calls Django. The requests here use your company’s enabled carrier accounts and services.</p></CardContent></Card>
  <Tabs value={section} onValueChange={setSection}><TabsList className="h-auto max-w-full flex-wrap"><TabsTrigger value="checkout">Checkout calculations</TabsTrigger><TabsTrigger value="labels">Labels API</TabsTrigger></TabsList></Tabs>
  {section === "labels" && <Alert><AlertTitle>Saved labels and purchase documentation</AlertTitle><AlertDescription>Use a separate label-enabled key to read history or download labels. Swagger can execute reads here. Paid purchases use the portal’s review screen or the explicitly enabled Postman request.</AlertDescription></Alert>}
  <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><p className="text-muted-foreground">{section === "checkout" ? "Try it out runs calculations only. No postage is purchased." : "Single-parcel domestic labels. Purchasing requires DataPlus approval and funds or credit."}</p><a href={spec} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline underline-offset-4">OpenAPI JSON<ExternalLink className="size-3" /></a></div>
  <section aria-label="Swagger API documentation" className="min-w-0 rounded-xl border bg-white p-2 text-slate-900 sm:p-4"><SwaggerUI key={section} url={spec} plugins={[localDocumentation]} requestInterceptor={shippingExplorerRequest} supportedSubmitMethods={section === "checkout" ? ["get", "post"] : ["get"]} persistAuthorization={false} withCredentials={false} queryConfigEnabled={false} docExpansion="list" defaultModelsExpandDepth={-1} displayRequestDuration /></section>
 </main>
}
