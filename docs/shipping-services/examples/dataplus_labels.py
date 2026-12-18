"""Optional server-side label client. Checkout rate keys cannot use this API.

No automatic POST retries. Preserve the same quote/rate/idempotency key after
transport errors, inspect label history, and never create another label blindly.
"""
import json
import os
import re
from urllib.error import HTTPError, URLError
from urllib.request import Request
from uuid import UUID
from dataplus_shipping import DataPlusShipping, ShippingApiError


def _uuid(value):
    try:
        return str(UUID(str(value)))
    except (ValueError, TypeError, AttributeError):
        raise ValueError("A valid shipping UUID is required.") from None


class DataPlusLabels(DataPlusShipping):
    def __init__(self, api_key=None, **kwargs):
        key = api_key or os.environ.get("DATAPLUS_LABEL_API_KEY", "")
        if not key:
            raise ValueError("Set a separate DATAPLUS_LABEL_API_KEY on the fulfillment server.")
        super().__init__(api_key=key, **kwargs)

    def _label_request(self, method, path, payload=None):
        request = Request(self.base_url + path, method=method,
                          data=None if payload is None else json.dumps(payload).encode("utf-8"),
                          headers={"Authorization": "Bearer " + self.api_key,
                                   "Content-Type": "application/json", "Accept": "application/json"})
        try:
            with self.opener.open(request, timeout=self.timeout) as response:
                data = json.load(response)
        except HTTPError as error:
            try:
                body = json.load(error)
            except (ValueError, OSError):
                body = {}
            raise ShippingApiError(body.get("error", "Label request failed."),
                                   error.code, body.get("requestId")) from None
        except (URLError, TimeoutError, ValueError, OSError):
            raise ShippingApiError("Label result is uncertain. Inspect saved purchase history before buying again.") from None
        if not isinstance(data, dict) or data.get("calculationOnly") is not False:
            raise ShippingApiError("Unexpected label API response. Inspect saved purchase history.")
        return data

    def buy_label(self, quote_id, rate_id, idempotency_key, *, confirm_purchase=False):
        if confirm_purchase is not True:
            raise ValueError("Explicit purchase confirmation is required.")
        if not isinstance(idempotency_key, str) or not re.fullmatch(r"[A-Za-z0-9_.:-]{12,120}", idempotency_key):
            raise ValueError("Preserve one purchase idempotency key (12-120 characters).")
        return self._label_request("POST", "/labels", {
            "quoteId": _uuid(quote_id), "rateId": _uuid(rate_id),
            "idempotencyKey": idempotency_key, "confirmPurchase": True,
        })

    def label_status(self, purchase_id):
        return self._label_request("GET", "/labels/" + _uuid(purchase_id))

    def label_history(self):
        return self._label_request("GET", "/labels")

    def label_file(self, purchase_id):
        request = Request(self.base_url + "/labels/" + _uuid(purchase_id) + "/file",
                          headers={"Authorization": "Bearer " + self.api_key})
        try:
            with self.opener.open(request, timeout=self.timeout) as response:
                content_type = response.headers.get("Content-Type", "").split(";")[0]
                content = response.read(15000001)
        except (HTTPError, URLError, TimeoutError, OSError):
            raise ShippingApiError("Label download failed. This does not require another label purchase.") from None
        if content_type not in {"application/pdf", "image/png", "image/gif"} or len(content) > 15000000:
            raise ShippingApiError("Unexpected printable label response.")
        return content, content_type
