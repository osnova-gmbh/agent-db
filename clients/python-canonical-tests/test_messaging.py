"""Messaging wire compatibility against a loopback fixture; no real AgentDB calls."""
from __future__ import annotations

import json
import unittest
from datetime import UTC, datetime
from urllib.parse import parse_qs, urlsplit
from uuid import UUID

from test_transport import ApiClient, Configuration
from agentdb_client.api.client_api import ClientApi
from agentdb_client.models.cancel_message_request import CancelMessageRequest
from agentdb_client.models.message_intent import MessageIntent
from pydantic import ValidationError
from transport_fixture import ID, Handler, response, serve


def task(state: str = "completed") -> dict[str, object]:
    return {"taskId": ID, "contextId": "context-1", "state": state, "version": 2,
            "result": {"nested": {"currency": "EUR", "count": 3}}}


class MessagingWireTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.server, cls.thread, cls.url = serve()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(2)

    def setUp(self) -> None:
        self.client = ApiClient(Configuration(host=self.url, access_token="synthetic-peer", retries=0))
        self.api = ClientApi(self.client)
        response(200, {})

    def tearDown(self) -> None:
        self.client.rest_client.pool_manager.clear()

    def test_plaintext_is_refused_before_network_io(self) -> None:
        with self.assertRaises(ValidationError):
            MessageIntent(recipient_id="lab", message_id="message-1", operation="inspect",
                          input={"text": "private"}, expires_at=datetime(2030, 1, 1, tzinfo=UTC))
        self.assertEqual(len(Handler.requests), 0)

    def test_submit_preserves_sealed_wire_fields_and_scoped_auth(self) -> None:
        # Serializer-only fixture. The endpoint test exercises real key pairs and decryption.
        sealed = {"suite": "agentdb-message-v1/X25519MLKEM768/ML-DSA-65/ChaCha20-Poly1305",
                  "kem": "A" * 1494, "recipientKey": "A" * 43, "ciphertext": "AQ",
                  "tag": "A" * 22, "signature": "A" * 4412}
        response(202, task("queued"))
        result = self.api.accept_message("submit-1", MessageIntent(
            recipient_id="lab", message_id="message-1", operation="lab.synthetic-invoice-summary.v1",
            input=sealed, expires_at=datetime(2030, 1, 1, tzinfo=UTC)))
        method, path, headers, body = Handler.requests[0]
        payload = json.loads(body)
        self.assertEqual((method, path), ("POST", "/v1/messages"))
        self.assertEqual(headers["Authorization"], "Bearer synthetic-peer")
        self.assertEqual(headers["Idempotency-Key"], "submit-1")
        self.assertEqual(payload["recipientId"], "lab")
        self.assertEqual(payload["input"], sealed)
        self.assertNotIn("tenantId", payload)
        self.assertNotIn("taskId", payload)
        self.assertEqual(result.task_id, ID)
        self.assertEqual(result.result, task()["result"])

    def test_get_sends_required_recipient_selector(self) -> None:
        response(200, task())
        result = self.api.get_message(UUID(ID), recipient_id="lab")
        method, path, _, _ = Handler.requests[0]
        self.assertEqual((method, urlsplit(path).path), ("GET", f"/v1/messages/{ID}"))
        self.assertEqual(parse_qs(urlsplit(path).query), {"recipientId": ["lab"]})
        self.assertEqual(result.result, task()["result"])

    def test_list_sends_recipient_and_pagination(self) -> None:
        response(200, {"tasks": [task()], "totalSize": 2, "nextCursor": ID})
        page = self.api.list_messages(recipient_id="lab", limit=1, after=UUID(ID))
        method, path, _, _ = Handler.requests[0]
        self.assertEqual((method, urlsplit(path).path), ("GET", "/v1/messages"))
        self.assertEqual(parse_qs(urlsplit(path).query),
                         {"recipientId": ["lab"], "limit": ["1"], "after": [ID]})
        self.assertEqual(page.total_size, 2)
        self.assertEqual(page.next_cursor, ID)
        self.assertEqual(page.tasks[0].result, task()["result"])

    def test_cancel_serializes_native_identity_and_idempotency(self) -> None:
        response(200, task("cancelled"))
        result = self.api.cancel_message(UUID(ID), "cancel-1",
                                        CancelMessageRequest(recipient_id="lab", message_id="cancel-1"))
        method, path, headers, body = Handler.requests[0]
        self.assertEqual((method, path), ("POST", f"/v1/messages/{ID}/cancel"))
        self.assertEqual(headers["Idempotency-Key"], "cancel-1")
        self.assertEqual(json.loads(body), {"recipientId": "lab", "messageId": "cancel-1"})
        self.assertEqual(result.state, "cancelled")

    def test_client_rejects_caller_supplied_authority(self) -> None:
        with self.assertRaises(ValidationError):
            MessageIntent.model_validate({"recipientId": "lab", "messageId": "m1",
                "operation": "lab.synthetic-invoice-summary.v1", "input": {},
                "expiresAt": "2030-01-01T00:00:00Z", "tenantId": ID})
        self.assertEqual(Handler.requests, [])
