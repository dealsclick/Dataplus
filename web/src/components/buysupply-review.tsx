import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"

type Details = {
  company?: string, shippingStreet: string, shippingCity: string, shippingState: string,
  shippingZip: string, payment: string, taxChoice: string, deliveryPhone: string
}
type Order = {
  id: string, fullName: string, delivery: Details, totalCents: number, shipping: string,
  items: { sku: string, qty: number }[], submittedAt: string,
  testPayment?: string, termsVersion?: string, termsAcceptedAt?: string
}
type Customer = {
  id: string, email: string, fullName: string, status: string, profile: Details | null,
  orders: Order[], revision: number
}

const endpoint = "/api/bs/review"

type EmailTesting = {
  configured: boolean
  sender: string
  addresses: { email: string, result: string | null, lastRequest: string | null }[]
}

export default function BuySupplyReview({ canManage }: { canManage: boolean }) {
  const [accounts, setAccounts] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [testing, setTesting] = useState<EmailTesting | null>(null)
  const [email, setEmail] = useState("")
  async function changeEmail(action: "addEmail" | "removeEmail", address: string) {
    if (loading) return
    setLoading(true)
    setError("")
    setNotice("")
    try {
      const result = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, email: address.trim() })
      })
      const data = await result.json()
      if (!result.ok || !data.emailTesting) throw new Error(data.error || "Could not update the list.")
      setTesting(data.emailTesting)
      if (action === "addEmail") setEmail("")
      setNotice(action === "addEmail" ? "Address approved for email testing. No message was sent." : "Address removed. Pending PINs and links have been cancelled.")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the list.")
    } finally { setLoading(false) }
  }
  async function refresh(account?: Customer, order?: Order) {
    setLoading(true)
    setError("")
    setNotice("")
    try {
      if (account) {
        const response = await fetch(endpoint, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: account.id, revision: account.revision,
            action: order ? "approveOrder" : "approveAccount", orderId: order?.id })
        })
        if (!response.ok) throw new Error((await response.json()).error)
        setNotice(order ? "Approved demo order " + order.id : "Approved account for " + account.fullName + ". Review each order separately.")
      }
      const result = await fetch(endpoint, { cache: "no-store" })
      if (!result.ok) throw new Error((await result.json()).error)
      const data = await result.json()
      setAccounts(data.accounts)
      setTesting(data.emailTesting)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load requests. Refresh to retry.")
    } finally { setLoading(false) }
  }
  useEffect(() => { if (canManage) void refresh() }, [canManage])
  if (!canManage) return <p>Administrator access required.</p>
  return <div className="mx-auto max-w-5xl space-y-4 p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">BuySupply approvals</h1>
      <Button variant="outline" disabled={loading} onClick={() => void refresh()}>Refresh</Button>
    </div>
    {testing && <Card id="test-emails">
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Approved test emails</CardTitle>
          <Badge variant="outline">{testing.configured ? "Resend configured" : "Resend setup required"}</Badge>
        </div>
        <p className="text-sm">BuySupply sends test emails from <strong className="break-all">{testing.sender}</strong>.</p>
        <p className="text-sm text-muted-foreground">Only approved addresses can receive PINs, sign-in links and password resets. Adding an address sends nothing and keeps account and order approval separate.</p>
        <a className="w-fit text-sm font-medium underline underline-offset-4" href="/settings?tab=email">Manage shared Resend credentials</a>
      </CardHeader>
      <CardContent className="space-y-3">
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={event => { event.preventDefault(); void changeEmail("addEmail", email) }}>
          <Input aria-label="Test email address" type="email" required maxLength={254} placeholder="name@company.com" disabled={loading}
            value={email} onChange={event => setEmail(event.target.value)} />
          <Button disabled={loading || !email.trim()} type="submit">Add email</Button>
        </form>
        {!testing.addresses.length && <p className="text-sm text-muted-foreground">The list is empty. BuySupply cannot send account emails.</p>}
        {testing.addresses.map(entry => <div key={entry.email} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm">
          <div className="min-w-0 break-all">
            <p className="font-medium">{entry.email}</p>
            <p className="text-muted-foreground">{entry.result || "No email requested"}{entry.lastRequest && " · " + new Date(entry.lastRequest).toLocaleString()}</p>
          </div>
          <Button variant="outline" size="sm" disabled={loading} aria-label={"Remove " + entry.email} onClick={() => void changeEmail("removeEmail", entry.email)}>Remove</Button>
        </div>)}
        <p className="text-sm text-muted-foreground">Use <a className="font-medium underline" href="/BS/checkout.html?mode=signin&account=1" target="_blank" rel="noreferrer">BuySupply sign in</a> to request a message. Refresh here to see the latest result. Resend acceptance does not confirm inbox delivery.</p>
      </CardContent>
    </Card>}
    {notice && <p role="status" className="text-sm font-medium">{notice}</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <h2 className="text-lg font-semibold">Accounts and orders</h2>
    <p className="text-sm text-muted-foreground">Demo only. Approve each account before reviewing its orders. Approval never charges a card, grants credit or sends an order to fulfillment.</p>
    {loading && <p role="status">Updating requests...</p>}
    {!accounts.length && !loading && !error && <p>No pending requests.</p>}
    {accounts.map(customer => <Card key={customer.id}>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 break-words">
          <CardTitle>{customer.profile?.company || customer.fullName}</CardTitle>
          <p className="mt-1 text-sm">{customer.fullName} · {customer.email}</p>
          {customer.profile && <p className="text-sm text-muted-foreground">{customer.profile.shippingStreet}, {customer.profile.shippingCity}, {customer.profile.shippingState} {customer.profile.shippingZip} · {customer.profile.deliveryPhone}</p>}
        </div>
        {customer.status === "pending"
          ? <Button disabled={loading || !!error} onClick={() => void refresh(customer)}>Approve account</Button>
          : <Badge variant="secondary">Account approved</Badge>}
      </CardHeader>
      {!!customer.orders.length && <CardContent>
        {customer.orders.map(order => <div className="flex flex-wrap items-center justify-between gap-3 border-t py-4 text-sm" key={order.id}>
          <div className="min-w-0 break-words">
            <strong>{order.id} · ${(order.totalCents / 100).toFixed(2)}</strong>
            <div>{new Date(order.submittedAt).toLocaleString()} · {order.shipping}</div>
            <div>{order.fullName} · {order.delivery.company || "Individual"} · {order.delivery.shippingStreet}, {order.delivery.shippingCity}, {order.delivery.shippingState} {order.delivery.shippingZip}</div>
            <div>{order.delivery.payment === "terms" ? "Net terms requested" : order.testPayment === "test_visa" ? "Visa test payment" : order.testPayment === "test_mastercard" ? "Mastercard test payment" : "Demo card"} · Tax included</div>
            {order.termsVersion && order.termsAcceptedAt && <div>Terms <a className="underline" href="/BS/checkout-terms.html" target="_blank" rel="noopener">{order.termsVersion}</a> accepted {new Date(order.termsAcceptedAt).toLocaleString()}</div>}
            <details className="mt-1"><summary className="cursor-pointer">Items ({order.items.length})</summary>
              {order.items.map((line, index) => <p key={index}>{line.sku} × {line.qty}</p>)}
            </details>
          </div>
          <Button variant="outline" disabled={loading || !!error || customer.status !== "approved"} onClick={() => void refresh(customer, order)}>Approve order</Button>
        </div>)}
      </CardContent>}
    </Card>)}
  </div>
}
