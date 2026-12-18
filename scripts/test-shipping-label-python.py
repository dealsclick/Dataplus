import io
import json
import sys
import unittest
from pathlib import Path
from urllib.error import URLError
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "docs/shipping-services/examples"))
from dataplus_labels import DataPlusLabels, ShippingApiError


class Reply(io.BytesIO):
    headers = {"Content-Type": "application/json"}


class Opener:
    def __init__(self, payload=None, failure=None):
        self.payload = payload or {"calculationOnly": False, "status": "purchased"}
        self.failure = failure
        self.calls = []

    def open(self, request, timeout):
        self.calls.append(request)
        if self.failure:
            raise self.failure
        return Reply(json.dumps(self.payload).encode())


class LabelClientTests(unittest.TestCase):
    def setUp(self):
        self.client = DataPlusLabels(api_key="fixture", base_url="http://localhost:4173/api/shipping-services/v1")
        self.client.opener = Opener()
        self.ids = [str(uuid4()), str(uuid4()), str(uuid4())]

    def test_purchase_requires_explicit_confirmation(self):
        with self.assertRaises(ValueError):
            self.client.buy_label(*self.ids)
        self.assertEqual(self.client.opener.calls, [])

    def test_purchase_preserves_its_key_and_has_no_price_override(self):
        result = self.client.buy_label(*self.ids, confirm_purchase=True)
        self.assertEqual(result["status"], "purchased")
        self.assertEqual(len(self.client.opener.calls), 1)
        body = json.loads(self.client.opener.calls[0].data)
        self.assertEqual(body["idempotencyKey"], self.ids[2])
        self.assertEqual(set(body), {"quoteId", "rateId", "idempotencyKey", "confirmPurchase"})

    def test_uncertain_transport_does_not_retry(self):
        self.client.opener = Opener(failure=URLError("fixture timeout"))
        with self.assertRaisesRegex(ShippingApiError, "uncertain"):
            self.client.buy_label(*self.ids, confirm_purchase=True)
        self.assertEqual(len(self.client.opener.calls), 1)

    def test_uuid_and_purchase_key_injection_are_rejected(self):
        with self.assertRaises(ValueError):
            self.client.label_status("../other-company")
        with self.assertRaises(ValueError):
            self.client.buy_label(self.ids[0], self.ids[1], "../bad-key", confirm_purchase=True)
        self.assertEqual(self.client.opener.calls, [])

    def test_calculation_response_is_not_accepted_as_purchase(self):
        self.client.opener = Opener({"calculationOnly": True})
        with self.assertRaises(ShippingApiError):
            self.client.label_history()

    def test_remote_plaintext_endpoint_is_rejected(self):
        with self.assertRaises(ValueError):
            DataPlusLabels(api_key="fixture", base_url="http://example.com/api/shipping-services/v1")


if __name__ == "__main__":
    unittest.main()
