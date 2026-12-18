import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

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

export default function BuySupplyReview({ canManage }: { canManage: boolean }) {
  const [accounts, setAccounts] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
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
      setAccounts((await result.json()).accounts)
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
    <p className="text-sm text-muted-foreground">Demo only. Approve each account before reviewing its orders. Approval never charges a card, grants credit or sends an order to fulfillment.</p>
    {notice && <p role="status" className="text-sm font-medium">{notice}</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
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
