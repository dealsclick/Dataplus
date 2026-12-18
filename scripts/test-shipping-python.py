"""Offline checks for the downloadable standard-library Python client."""
import ast
import importlib.util
import io
import json
import pathlib
import sys
import unittest
from unittest.mock import Mock
from urllib.error import HTTPError

sys.dont_write_bytecode = True
root = pathlib.Path(__file__).resolve().parents[1]
file = root / "docs/shipping-services/examples/dataplus_shipping.py"
spec = importlib.util.spec_from_file_location("dataplus_shipping", file)
client_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(client_module)


class ShippingClientTests(unittest.TestCase):
    def client(self, result):
        client = client_module.DataPlusShipping(api_key="fixture-only-key")
        client.opener = Mock()
        client.opener.open.return_value = io.BytesIO(json.dumps(result).encode())
        return client

    def test_server_key_and_json_are_sent_to_fixed_calculation_path(self):
        client = self.client({"calculationOnly": True, "rates": [{"amountMinor": 850}]})
        result = client.rates({"packages": [{"weight": 1}]})
        request = client.opener.open.call_args.args[0]
        self.assertEqual(request.full_url, "https://dataplusapp.duckdns.org/api/shipping-services/v1/rates")
        self.assertEqual(request.get_header("Authorization"), "Bearer fixture-only-key")
        self.assertEqual(json.loads(request.data), {"packages": [{"weight": 1}]})
        self.assertEqual(result["rates"][0]["amountMinor"], 850)

    def test_item_and_prepared_planning_use_the_fixed_read_only_path(self):
        client = self.client({"calculationOnly": True, "shippingPrice": {"amountMinor": 900, "currency": "USD"}})
        payload = {"items": [{"quantity": 2, "weight": 1}], "options": [{"shipments": []}]}
        result = client.plan(payload)
        request = client.opener.open.call_args.args[0]
        self.assertTrue(request.full_url.endswith("/rates/plan"))
        self.assertEqual(json.loads(request.data), payload)
        self.assertEqual(result["shippingPrice"]["amountMinor"], 900)

    def test_insecure_remote_urls_and_url_credentials_are_rejected(self):
        for url in ["http://example.com/api", "https://user:secret@example.com/api", "https://example.com/api?token=secret"]:
            with self.assertRaises(ValueError):
                client_module.DataPlusShipping(api_key="fixture", base_url=url)

    def test_quote_path_cannot_be_injected(self):
        client = self.client({"calculationOnly": True})
        with self.assertRaises(ValueError):
            client.quote("../purchase")
        client.opener.open.assert_not_called()

    def test_api_error_preserves_status_and_support_id_without_leaking_key(self):
        client = self.client({})
        client.opener.open.side_effect = HTTPError("https://example.test", 429, "limited", {}, io.BytesIO(b'{"error":"Request limit reached","requestId":"support-id"}'))
        with self.assertRaises(client_module.ShippingApiError) as result:
            client.rates({})
        self.assertEqual(result.exception.status, 429)
        self.assertEqual(result.exception.request_id, "support-id")
        self.assertNotIn("fixture-only-key", str(result.exception))

    def test_redirects_cannot_forward_the_service_credential(self):
        with self.assertRaises(client_module.ShippingApiError):
            client_module.NoCredentialRedirects().redirect_request(None, None, 302, "redirect", {}, "https://other.example")

    def test_unexpected_response_is_not_treated_as_free_shipping(self):
        client = self.client({"rates": []})
        with self.assertRaises(client_module.ShippingApiError):
            client.rates({})

    def test_django_recipe_is_syntactically_valid_python(self):
        ast.parse((root / "docs/shipping-services/examples/django_checkout.py").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
