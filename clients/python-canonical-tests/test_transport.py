"""Verify generated version/auth/error behavior over real loopback HTTP."""

from __future__ import annotations

import json
import os
import sys
import unittest
from datetime import UTC, datetime
from inspect import signature
from pathlib import Path
from typing import Optional
from uuid import UUID

sys.path.insert(
    0,
    os.environ.get(
        "AGENTDB_CANONICAL_TEST_ROOT", str(Path(__file__).resolve().parents[1] / "python-canonical")
    ),
)

import agentdb_client
from agentdb_client import ApiClient, Configuration
from agentdb_client.api.attempt_api import AttemptApi
from agentdb_client.api.pool_worker_api import PoolWorkerApi
from agentdb_client.api.public_api import PublicApi
from agentdb_client.exceptions import ApiException, ConflictException, UnauthorizedException
from agentdb_client.models.claim_work_request import ClaimWorkRequest
from agentdb_client.models.claim_resource import ClaimResource
from agentdb_client.models.complete_attempt_request import CompleteAttemptRequest
from agentdb_client.models.worker_attempt_request import WorkerAttemptRequest
from agentdb_client.models.fail_attempt_request import FailAttemptRequest
from transport_fixture import ID, TOKEN, Handler, claim_payload, response, serve, version_payload


class CanonicalTransportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.server, cls.thread, cls.url = serve()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def setUp(self) -> None:
        self.client = ApiClient(
            Configuration(host=self.url, access_token="worker-token", retries=0)
        )
        self.client.set_default_header("X-AgentDb-Api-Version", "0.1.0")
        self.client.set_default_header("Idempotency-Key", "stable-request")
        response(200, {})

    def tearDown(self) -> None:
        self.client.rest_client.pool_manager.clear()

    def error(self, status: int, code: str) -> None:
        response(
            status,
            {
                "code": code,
                "message": "private-response",
                "correlationId": ID,
                "retryable": False,
                "details": {},
            },
            **{"X-AgentDb-Attempt-Token": TOKEN},
        )

    def test_version_and_package_identity(self) -> None:
        response(200, version_payload())
        version = PublicApi(self.client).get_version()
        self.assertEqual(agentdb_client.__version__, "0.3.0")
        self.assertEqual(version.api, "0.1.0")
        self.assertEqual(version.to_dict()["schema"], version_payload()["schema"])
        self.assertEqual(
            version.to_dict()["schema"],
            "20270102000400__payload_key_single_active",
        )
        self.assertEqual(version.sdk, "1/0.1.12")
        self.assertEqual(Handler.requests[0][2]["X-AgentDb-Api-Version"], "0.1.0")

    def test_rejects_the_previous_release_contract(self) -> None:
        old_release = version_payload()
        old_release["schema"] = "000211__universal_policy_release"
        old_release["sdk"] = "1/0.1.11"
        response(200, old_release)
        with self.assertRaises(ValueError):
            PublicApi(self.client).get_version()

    def test_rejects_other_timestamp_schema_heads(self) -> None:
        for schema in (
            "20270102000300__cancel_run_pg_temp_search_path",
            "20270102000200__run_cancel_lock_order",
            "20270102000100__run_cancel_settles_waits",
            "20261231000200__lease_sweep_busy_queue_row",
            "20261231000100__claim_hot_path",
            "20261223001200__tenant_module_dependencies",
            "20261220000400__recover_expired_delivery",
            "20261220000600__parented_model_spend",
            "20261220000800__unreviewed_future_head",
        ):
            with self.subTest(schema=schema):
                incompatible = version_payload()
                incompatible["schema"] = schema
                response(200, incompatible)
                with self.assertRaises(ValueError):
                    PublicApi(self.client).get_version()

    def test_pool_credential_and_error_mapping(self) -> None:
        self.error(401, "authentication_required")
        with self.assertRaises(UnauthorizedException) as raised:
            PoolWorkerApi(self.client).claim_work(ClaimWorkRequest(pool_id=UUID(ID)))
        method, path, headers, body = Handler.requests[0]
        self.assertEqual((method, path, json.loads(body)), ("POST", "/v1/worker/claims", {"poolId": ID}))
        self.assertEqual(headers["Authorization"], "Bearer worker-token")
        self.assertEqual(headers["Idempotency-Key"], "stable-request")
        self.assertEqual(raised.exception.data.code, "authentication_required")
        self.assertNotIn("private-response", str(raised.exception))
        self.assertNotIn(TOKEN, str(raised.exception))

    def test_empty_claim_is_typed_and_returns_none(self) -> None:
        self.assertEqual(signature(PoolWorkerApi.claim_work).return_annotation,
                         Optional[ClaimResource])
        response(204, {})
        self.assertIsNone(PoolWorkerApi(self.client).claim_work(ClaimWorkRequest(pool_id=UUID(ID))))

    def test_internal_failure_is_typed_sanitized_and_not_retried(self) -> None:
        self.error(500, "internal_error")
        with self.assertRaises(ApiException) as raised:
            PoolWorkerApi(self.client).claim_work(ClaimWorkRequest(pool_id=UUID(ID)))
        self.assertEqual(raised.exception.status, 500)
        self.assertEqual(raised.exception.data.code, "internal_error")
        self.assertFalse(raised.exception.data.retryable)
        self.assertNotIn("private-response", str(raised.exception))
        self.assertNotIn(TOKEN, str(raised.exception))
        self.assertEqual(len(Handler.requests), 1)

    def test_live_claim_release_matches_declared_schema_surface(self) -> None:
        manifest_path = Path(__file__).resolve().parents[2] / "docs" / "release-manifest.json"
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        schema_surface = manifest["components"]["schema"]
        response(201, claim_payload())
        claim = PoolWorkerApi(self.client).claim_work(ClaimWorkRequest(pool_id=UUID(ID)))
        self.assertEqual(claim.release.schema_surface, schema_surface)
        self.assertEqual(claim.release.sdk_surface, version_payload()["sdk"])

    def test_claim_keeps_core_and_module_capabilities_distinct(self) -> None:
        payload = claim_payload()
        payload["effectiveCapabilities"] = [
            {"name": "records.read", "scope": {}},
            {"name": "records.read", "scope": {"moduleKey": "invoice.core"}},
        ]
        response(201, payload)
        claim = PoolWorkerApi(self.client).claim_work(ClaimWorkRequest(pool_id=UUID(ID)))
        self.assertEqual(claim.principal_id, UUID(ID))
        self.assertEqual(
            claim.to_dict()["effectiveCapabilities"], payload["effectiveCapabilities"]
        )

    def test_attempt_fence_and_camelcase_payload(self) -> None:
        self.error(409, "stale_attempt")
        with self.assertRaises(ConflictException) as raised:
            AttemptApi(self.client).heartbeat_attempt(
                UUID(ID),
                TOKEN,
                WorkerAttemptRequest(generation=3),
                x_agent_db_worker_request_id=UUID(ID),
            )
        method, path, headers, body = Handler.requests[0]
        self.assertEqual(method, "POST")
        self.assertEqual(path, f"/v1/worker/attempts/{ID}/heartbeat")
        self.assertEqual(headers["X-AgentDb-Attempt-Token"], TOKEN)
        self.assertEqual(headers["X-AgentDb-Worker-Request-Id"], ID)
        self.assertEqual(json.loads(body), {"generation": 3})
        self.assertEqual(raised.exception.data.code, "stale_attempt")

    def test_failure_hint_reaches_http_without_coercion(self) -> None:
        for retryable in (False, True, None):
            Handler.requests.clear()
            response(200, {"attemptId": ID, "outcome": "retryable_failure"})
            AttemptApi(self.client).fail_attempt(
                UUID(ID), TOKEN, FailAttemptRequest(generation=3, retryable=retryable)
            )
            expected = {"generation": 3}
            if retryable is not None:
                expected["retryable"] = retryable
            self.assertEqual(json.loads(Handler.requests[0][3]), expected)
            self.assertEqual(Handler.requests[0][1], f"/v1/worker/attempts/{ID}/fail")
        with self.assertRaises(ValueError):
            FailAttemptRequest(generation=3, retryable="false")

    def test_complete_accepts_persisted_succeeded_lifecycle(self) -> None:
        response(200, {"attemptId": ID, "runId": ID, "lifecycle": "succeeded",
                       "settlementKind": "succeeded", "resultArtifactId": ID})
        result = AttemptApi(self.client).complete_attempt(
            UUID(ID), TOKEN, CompleteAttemptRequest(generation=1, result_sha256="b" * 64)
        )
        self.assertEqual(result.lifecycle, "succeeded")

    def test_rejects_unexpected_success_without_retry(self) -> None:
        response(200, claim_payload())
        with self.assertRaises(ApiException) as raised:
            PoolWorkerApi(self.client).claim_work(ClaimWorkRequest(pool_id=UUID(ID)))
        self.assertEqual(raised.exception.status, 502)
        self.assertEqual(len(Handler.requests), 1)

    def test_does_not_follow_redirect_with_credentials(self) -> None:
        response(302, b"", Location=f"{self.url}/credential-sink")
        with self.assertRaises(ApiException):
            AttemptApi(self.client).heartbeat_attempt(
                UUID(ID), TOKEN, WorkerAttemptRequest(generation=1)
            )
        self.assertEqual(len(Handler.requests), 1)

    def test_datetime_pattern_validates_wire_text_before_parsing(self) -> None:
        response(201, claim_payload())
        claim = PoolWorkerApi(self.client).claim_work(ClaimWorkRequest(pool_id=UUID(ID)))
        self.assertEqual(claim.lease_expires_at, datetime(2026, 9, 23, 12, tzinfo=UTC))
        self.assertEqual(claim.parents.to_dict()["intakeId"], UUID(ID))
        self.assertEqual(claim.to_dict()["futureAdditiveField"], "preserved")
        malformed = claim_payload()
        malformed["leaseExpiresAt"] = "2026-09-23T12:00:00+00:00"
        response(201, malformed)
        with self.assertRaises(ValueError):
            PoolWorkerApi(self.client).claim_work(ClaimWorkRequest(pool_id=UUID(ID)))


if __name__ == "__main__":
    unittest.main()
