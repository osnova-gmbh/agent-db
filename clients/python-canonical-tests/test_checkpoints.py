"""Checkpoint maps must preserve the exact canonical continuation body."""
from __future__ import annotations

import json
import unittest
from uuid import UUID

from test_transport import ApiClient, Configuration
from agentdb_client import (
    CreateCheckpointRequest, CreateCheckpointRequestPayload,
    CreateCheckpointRequestPayloadOneOf, CreateCheckpointRequestPayloadOneOf1,
)
from agentdb_client.api.attempt_api import AttemptApi
from transport_fixture import ID, TOKEN, Handler, response, serve


def payload() -> dict:
    return {
        "format": "agentdb.checkpoint.v2",
        "resumeFormat": "agentdb.checkpoint.v2",
        "cursor": {"kind": "cogit.runtime.continuation.v1", "value": "0"},
        "completedActions": [], "pendingWaits": [], "pendingActions": [],
        "runtime": {"execution_id": ID, "state": {"turn": 0, "pending": None},
                    "model_slots": [], "tool_slots": []},
    }


def request(body: dict) -> CreateCheckpointRequest:
    branch = CreateCheckpointRequestPayloadOneOf1.from_dict(body)
    return CreateCheckpointRequest(
        generation=1, payload=CreateCheckpointRequestPayload(actual_instance=branch),
    )


class CanonicalCheckpointTests(unittest.TestCase):
    def test_v2_nested_runtime_map_round_trips_exactly(self) -> None:
        body = payload()
        self.assertEqual(request(body).to_dict(), {"generation": 1, "payload": body})

    def test_v1_dynamic_state_map_round_trips_exactly(self) -> None:
        body = {"format": "agentdb.checkpoint.v1", "state": {"cursor": "next", "count": 0}}
        branch = CreateCheckpointRequestPayloadOneOf.from_dict(body)
        self.assertEqual(branch.to_dict(), body)

    def test_closed_cursor_does_not_acquire_arbitrary_fields(self) -> None:
        body = payload()
        body["cursor"]["injected"] = "not permitted"
        with self.assertRaises(ValueError):
            request(body)

    def test_checkpoint_http_replay_keeps_exact_body_and_key(self) -> None:
        server, thread, url = serve()
        client = ApiClient(Configuration(host=url, retries=0))
        try:
            response(201, {"checkpointId": ID, "executionId": ID,
                           "format": "agentdb.checkpoint.v2"})
            body = payload()
            wire = request(body)
            api = AttemptApi(client)
            for _ in range(2):
                api.create_checkpoint(UUID(ID), TOKEN, wire,
                                      _headers={"Idempotency-Key": "same-checkpoint"})
            self.assertEqual(len(Handler.requests), 2)
            for _, _, headers, raw in Handler.requests:
                self.assertEqual(json.loads(raw), {"generation": 1, "payload": body})
                self.assertEqual(headers["Idempotency-Key"], "same-checkpoint")
            self.assertEqual(Handler.requests[0][3], Handler.requests[1][3])
        finally:
            client.rest_client.pool_manager.clear()
            server.shutdown()
            server.server_close()
            thread.join(2)


if __name__ == "__main__":
    unittest.main()
