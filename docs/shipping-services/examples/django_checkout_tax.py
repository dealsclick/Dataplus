"""Server-only helper for Python 3.10 / Django 4.1 storefront checkout.

Call with authoritative cart prices and catalog package measurements from Django.
Configure DATAPLUS_SHIPPING_API_KEY only on the Django server. No TaxJar token is
needed here. Use your existing DRF storefront-customer authentication and bind
saved quote IDs/rate IDs to that customer and current cart version in Django.
"""
from decimal import Decimal, ROUND_HALF_UP
from typing import Any
import requests

ORIGIN = "https://dataplusapp.duckdns.org"


def cents(value: Decimal) -> int:
    return int((value * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


class ShippingTaxClient:
    def __init__(self, api_key: str):
        self.session = requests.Session()
        self.session.headers.update({
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        })

    def _post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        response = self.session.post(
            ORIGIN + "/api/shipping-services/v1" + path,
            json=payload, timeout=(5, 60), allow_redirects=False,
        )
        if 300 <= response.status_code < 400:
            raise RuntimeError("Unexpected shipping API redirect")
        response.raise_for_status()
        return response.json()

    def rates(self, *, destination: dict, packages: list[dict], items: list[dict],
              origin: dict | None = None, customer_reference: str | None = None,
              tax_origin: dict | None = None, zip_estimate: bool = False) -> dict:
        tax: dict[str, Any] = {"currency": "USD", "items": items}
        if customer_reference:
            tax["customerReference"] = customer_reference
        if tax_origin:
            tax["origin"] = tax_origin
        payload: dict[str, Any] = {
            "to": destination, "packages": packages, "tax": tax,
            "destinationMode": "zip" if zip_estimate else "address",
        }
        if origin:
            payload["from"] = origin
        return self._post("/rates", payload)

    def select_rate(self, quote_id: str, rate_id: str) -> dict:
        # Verify these IDs belong to this storefront customer/current cart first.
        from uuid import UUID
        quote = str(UUID(quote_id))
        rate = str(UUID(rate_id))
        return self._post(f"/quotes/{quote}/tax", {"rateId": rate})


# DRF integration pattern:
# 1. Authenticate using BuySupply's existing storefront customer token.
# 2. Reload the cart and approved prices/product tax codes from your own database.
# 3. Build items with unique cart-line IDs, quantities and integer-cent prices.
#    discountMinor is the whole line discount, not a per-unit discount.
# 4. Call rates(), then store quoteId, allowed rate IDs, customer ID, cart version
#    and expiration in a server-side session/database record.
# 5. On a rate change, verify that binding and call select_rate().
# 6. Before payment/order creation, require checkoutReady=True and a fresh
#    production calculation matching the unchanged cart/address/rate.
