"""Canonical Python wire proof for the D12 spend claim and worker reservation."""
from __future__ import annotations

import json
import unittest
from uuid import UUID

from test_transport import ApiClient, Configuration
from agentdb_client.api.attempt_api import AttemptApi
from agentdb_client.api.pool_worker_api import PoolWorkerApi
from agentdb_client.models.claim_work_request import ClaimWorkRequest
from agentdb_client.models.reserve_model_spend_request import ReserveModelSpendRequest
from transport_fixture import ID, TOKEN, Handler, claim_payload, response, serve


class ModelSpendWireTests(unittest.TestCase):
    def setUp(self):
        self.server, self.thread, url = serve()
        self.client = ApiClient(Configuration(host=url, retries=0))

    def tearDown(self):
        self.client.rest_client.pool_manager.clear()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(2)

    def test_run_claim_keeps_pinned_decimal_balance(self):
        body = claim_payload()
        body["modelSpend"] = {
            "runId": ID, "installationId": ID, "settingsVersionId": ID,
            "settingsSha256": "b" * 64, "priceVersion": "reviewed-1", "currency": "USD",
            "cap": "1.000000000000", "spent": "0.125000000000",
            "outstanding": "0.375000000000", "available": "0.500000000000",
        }
        response(201, body)
        claim = PoolWorkerApi(self.client).claim_work(ClaimWorkRequest(pool_id=UUID(ID)))
        self.assertEqual(claim.model_spend.run_id, UUID(ID))
        self.assertEqual(claim.model_spend.settings_sha256, "b" * 64)
        self.assertEqual(claim.model_spend.outstanding, "0.375000000000")
        self.assertEqual(claim.model_spend.available, "0.500000000000")

    def test_reservation_sends_exact_attempt_fence_and_call_commitment(self):
        response(201, {
            "callId": ID, "reservedCost": "0.375000000000", "currency": "USD",
            "priceVersion": "reviewed-1",
            "balance": {
                "runId": ID, "currency": "USD", "priceVersion": "reviewed-1",
                "cap": "1.000000000000", "spent": "0.000000000000",
                "outstanding": "0.375000000000", "available": "0.625000000000",
                "settingsVersionId": ID,
            },
        })
        result = AttemptApi(self.client).reserve_model_spend(
            UUID(ID), TOKEN,
            ReserveModelSpendRequest(
                generation=2, call_id=UUID(ID), request_id="stable-call-1",
                request_sha256="c" * 64, model_key="model.test",
                price_version="reviewed-1", currency="USD",
                max_input_tokens=100000, max_output_tokens=100000,
            ),
        )
        self.assertEqual(result.reserved_cost, "0.375000000000")
        self.assertEqual(result.balance.available, "0.625000000000")
        method, path, headers, payload = Handler.requests[0]
        self.assertEqual(method, "POST")
        self.assertEqual(path, f"/v1/worker/executions/{ID}/model-spend/reservations")
        self.assertEqual(headers.get("X-AgentDb-Attempt-Token"), TOKEN)
        self.assertEqual(json.loads(payload), {
            "generation": 2, "callId": ID, "requestId": "stable-call-1",
            "requestSha256": "c" * 64, "modelKey": "model.test",
            "priceVersion": "reviewed-1", "currency": "USD",
            "maxInputTokens": 100000, "maxOutputTokens": 100000,
        })
