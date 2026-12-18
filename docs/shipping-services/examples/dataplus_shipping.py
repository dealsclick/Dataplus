"""Server-side DataPlus calculation client. Python 3.10+; standard library only."""
import json
import os
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID


class ShippingApiError(Exception):
    def __init__(self, message, status=None, request_id=None, code=None):
        super().__init__(message)
        self.status = status
        self.request_id = request_id
        self.code = code


class NoCredentialRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ShippingApiError("The shipping API redirected. Verify the configured API URL.", code)


class DataPlusShipping:
    def __init__(self, api_key=None, base_url=None, timeout=30):
        self.api_key = api_key or os.environ.get("DATAPLUS_SHIPPING_API_KEY", "")
        self.base_url = (base_url or os.environ.get(
            "DATAPLUS_SHIPPING_BASE_URL",
            "https://dataplusapp.duckdns.org/api/shipping-services/v1",
        )).rstrip("/")
        parsed = urlparse(self.base_url)
        if parsed.scheme != "https" and not (
            parsed.scheme == "http" and parsed.hostname in {"localhost", "127.0.0.1"}
        ):
            raise ValueError("Use HTTPS for DataPlus, or loopback HTTP for local testing.")
        if parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise ValueError("The API URL must not contain credentials, query or fragment.")
        if not self.api_key:
            raise ValueError("Set DATAPLUS_SHIPPING_API_KEY on the Django server.")
        self.timeout = timeout
        self.opener = build_opener(NoCredentialRedirects())

    def _request(self, method, path, payload=None):
        request = Request(
            self.base_url + path,
            data=None if payload is None else json.dumps(payload).encode("utf-8"),
            method=method,
            headers={"Authorization": "Bearer " + self.api_key,
                     "Content-Type": "application/json", "Accept": "application/json"},
        )
        try:
            with self.opener.open(request, timeout=self.timeout) as response:
                data = json.load(response)
        except HTTPError as exc:
            try:
                body = json.load(exc)
            except (ValueError, OSError):
                body = {}
            raise ShippingApiError(body.get("error", "Shipping service request failed."),
                                   exc.code, body.get("requestId"), body.get("code")) from None
        except (URLError, TimeoutError, ValueError, OSError):
            raise ShippingApiError("Shipping calculation is temporarily unavailable.") from None
        if not isinstance(data, dict) or data.get("calculationOnly") is not True:
            raise ShippingApiError("Unexpected shipping service response.")
        return data

    def rates(self, payload):
        return self._request("POST", "/rates", payload)

    def plan(self, payload):
        return self._request("POST", "/rates/plan", payload)

    def verify_address(self, payload):
        return self._request("POST", "/addresses/verify", payload)

    def quote(self, quote_id):
        try:
            normalized = str(UUID(str(quote_id)))
        except (ValueError, TypeError, AttributeError):
            raise ValueError("A valid quote UUID is required.") from None
        return self._request("GET", "/quotes/" + normalized)
