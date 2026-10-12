"""Installed-client coverage for managed claims and action recovery."""
from __future__ import annotations

import json
import unittest
from uuid import UUID

from test_transport import ApiClient, Configuration
from agentdb_client.api.attempt_api import AttemptApi
from agentdb_client.api.pool_worker_api import PoolWorkerApi
from agentdb_client.models.claim_work_request import ClaimWorkRequest
from agentdb_client.models.lookup_worker_action_request import LookupWorkerActionRequest
from agentdb_client.models.settle_processing_attempt_request import SettleProcessingAttemptRequest
from transport_fixture import ID, TOKEN, Handler, claim_payload, response, serve


class ProcessingContractTests(unittest.TestCase):
    def setUp(self):
        self.server, self.thread, url = serve()
        self.client = ApiClient(Configuration(host=url, retries=0))

    def tearDown(self):
        self.client.rest_client.pool_manager.clear()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(2)

    def test_processing_claim_carries_configuration_and_source(self):
        body = claim_payload()
        body["processing"] = {"processingId": ID, "namespace": "account", "contentSha256": "a" * 64,
            "configurationSha256": "b" * 64, "sourceArtifactId": ID, "attempts": 1, "maxAttempts": 3}
        response(201, body)
        claim = PoolWorkerApi(self.client).claim_work(ClaimWorkRequest(pool_id=UUID(ID)))
        self.assertEqual(claim.processing.source_artifact_id, UUID(ID))
        self.assertEqual(claim.processing.configuration_sha256, "b" * 64)

    def test_awaited_action_and_lookup_use_canonical_wire_fields(self):
        item = {"processingId": ID, "namespace": "account", "contentSha256": "a" * 64,
            "configurationSha256": "b" * 64, "sourceArtifactId": ID, "intakeId": ID, "runId": ID,
            "workItemId": ID, "dispatchId": ID, "state": "paused", "attempts": 0, "maxAttempts": 3,
            "retryDelaySeconds": 60, "version": 3, "awaitedActionId": ID}
        response(200, item)
        result = AttemptApi(self.client).settle_processing_attempt(UUID(ID), TOKEN,
            SettleProcessingAttemptRequest(generation=1, outcome="paused", reason_code="awaiting_action",
                result_artifact_id=UUID(ID), awaited_action_id=UUID(ID)))
        self.assertEqual(result.awaited_action_id, UUID(ID))
        self.assertEqual(json.loads(Handler.requests[0][3])["awaitedActionId"], ID)
        response(200, {"actionId": ID, "lifecycle": "awaiting_approval", "version": 1,
            "inputArtifacts": [], "evidenceArtifacts": []})
        action = AttemptApi(self.client).lookup_worker_action(UUID(ID), TOKEN,
            LookupWorkerActionRequest(provider="lexware", credential_account="main", operation="voucher_ingestion",
                idempotency_key="processing:stable"))
        self.assertEqual(action.lifecycle, "awaiting_approval")
        self.assertIn("/actions/lookup", Handler.requests[0][1])
