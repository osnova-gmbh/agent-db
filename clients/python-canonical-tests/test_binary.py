"""Verify binary API operations do not JSON/base64 encode artifact bytes."""

from __future__ import annotations

import hashlib
import json
import os
import sys
import unittest
from pathlib import Path
from uuid import UUID

sys.path.insert(
    0,
    os.environ.get(
        "AGENTDB_CANONICAL_TEST_ROOT", str(Path(__file__).resolve().parents[1] / "python-canonical")
    ),
)

from agentdb_client import ApiClient, Configuration
from agentdb_client.api.attempt_api import AttemptApi
from agentdb_client.api.client_api import ClientApi
from agentdb_client.exceptions import ConflictException, ServiceException
from agentdb_client.models.allocate_execution_artifact_upload_request import (
    AllocateExecutionArtifactUploadRequest,
)
from agentdb_client.models.finalize_execution_artifact_upload_request import (
    FinalizeExecutionArtifactUploadRequest,
)
from transport_fixture import ID, PDF, TOKEN, Handler, response, serve

DIGEST = hashlib.sha256(PDF).hexdigest()


class CanonicalBinaryTests(unittest.TestCase):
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
            Configuration(host=self.url, access_token="fixture-token", retries=0)
        )
        self.worker = AttemptApi(self.client)

    def tearDown(self) -> None:
        self.client.rest_client.pool_manager.clear()

    def test_allocate_upload_finalize_serializes_exact_commitment(self) -> None:
        response(201, {"uploadId": ID, "generation": 2, "expiresAt": "2026-09-23T12:00:00Z"})
        upload = self.worker.allocate_execution_artifact_upload(
            UUID(ID),
            TOKEN,
            AllocateExecutionArtifactUploadRequest(
                generation=2, media_type="application/pdf", sha256=DIGEST, byte_length=len(PDF)
            ),
        )
        self.assertEqual(upload.upload_id, UUID(ID))
        self.assertEqual(
            json.loads(Handler.requests[0][3]),
            {
                "generation": 2,
                "mediaType": "application/pdf",
                "sha256": DIGEST,
                "byteLength": len(PDF),
            },
        )
        response(200, {"uploadId": ID, "sha256": DIGEST, "size": len(PDF)})
        uploaded = self.worker.put_execution_artifact_upload_content(
            UUID(ID), upload.upload_id, TOKEN, PDF
        )
        method, path, headers, body = Handler.requests[0]
        self.assertEqual((method, body), ("PUT", PDF))
        self.assertEqual(path, f"/v1/worker/executions/{ID}/artifact-uploads/{ID}/content")
        self.assertEqual(headers["Content-Type"], "application/octet-stream")
        self.assertEqual(headers["X-AgentDb-Attempt-Token"], TOKEN)
        self.assertEqual(uploaded.sha256, hashlib.sha256(body).hexdigest())
        response(
            201,
            {
                "artifactId": ID,
                "sha256": DIGEST,
                "byteLength": len(PDF),
                "mediaType": "application/pdf",
                "classification": "internal",
            },
        )
        finalized = self.worker.finalize_execution_artifact_upload(
            UUID(ID),
            upload.upload_id,
            TOKEN,
            FinalizeExecutionArtifactUploadRequest(
                generation=2, sha256=DIGEST, byte_length=len(PDF)
            ),
        )
        self.assertEqual(finalized.artifact_id, UUID(ID))
        self.assertEqual(finalized.byte_length, len(PDF))
        self.assertEqual(json.loads(Handler.requests[0][3])["sha256"], DIGEST)

    def test_worker_and_host_get_return_identical_raw_bytes(self) -> None:
        response(200, PDF, **{"Content-Type": "application/octet-stream"})
        loaded = self.worker.get_claim_artifact_bytes(UUID(ID), UUID(ID), TOKEN)
        self.assertIsInstance(loaded, bytes)
        self.assertEqual(loaded, PDF)
        self.assertGreater(len(loaded), 65_536)
        self.assertEqual(Handler.requests[0][1], f"/v1/worker/attempts/{ID}/artifacts/{ID}/bytes")
        response(200, PDF, **{"Content-Type": "application/octet-stream"})
        self.assertEqual(ClientApi(self.client).get_artifact_bytes(UUID(ID)), PDF)
        self.assertEqual(Handler.requests[0][1], f"/v1/artifacts/{ID}/bytes")
        self.assertEqual(Handler.requests[0][2]["Authorization"], "Bearer fixture-token")

    def test_binary_endpoint_errors_remain_typed_json(self) -> None:
        response(
            409,
            {
                "code": "stale_attempt",
                "message": "expired",
                "correlationId": ID,
                "retryable": False,
                "details": {},
            },
        )
        with self.assertRaises(ConflictException) as raised:
            self.worker.get_claim_artifact_bytes(UUID(ID), UUID(ID), TOKEN)
        self.assertEqual(raised.exception.data.code, "stale_attempt")
        self.assertEqual(len(Handler.requests), 1)

    def test_streaming_download_allows_bounded_reads(self) -> None:
        response(200, PDF, **{"Content-Type": "application/octet-stream"})
        streamed = self.worker.get_claim_artifact_bytes_without_preload_content(
            UUID(ID), UUID(ID), TOKEN
        )
        try:
            self.assertEqual(streamed.tell(), 0)
            self.assertEqual(streamed.read(amt=1025), PDF[:1025])
            self.assertEqual(streamed.tell(), 1025)
            self.assertEqual(streamed.length_remaining, len(PDF) - 1025)
        finally:
            streamed.close()
            streamed.release_conn()

    def test_default_retry_policy_does_not_resend_upload_on_server_error(self) -> None:
        default_client = ApiClient(Configuration(host=self.url, access_token="fixture-token"))
        response(
            503,
            {
                "code": "validation_failed",
                "message": "fixture unavailable",
                "correlationId": ID,
                "retryable": True,
                "details": {},
            },
        )
        try:
            with self.assertRaises(ServiceException):
                AttemptApi(default_client).put_execution_artifact_upload_content(
                    UUID(ID), UUID(ID), TOKEN, PDF
                )
            self.assertEqual(len(Handler.requests), 1)
        finally:
            default_client.rest_client.pool_manager.clear()


if __name__ == "__main__":
    unittest.main()
