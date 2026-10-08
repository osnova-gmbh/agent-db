"""Loopback HTTP fixture for the standard-generated client, without provider calls."""

from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from typing import ClassVar

ROOT = Path(__file__).resolve().parents[2]
SPEC = json.loads((ROOT / "docs/openapi.json").read_text(encoding="utf-8"))
ID = "11111111-1111-4111-8111-111111111111"
TOKEN = "a" * 64
PDF = b"%PDF-1.7\n" + bytes(range(256)) * 1024


class Handler(BaseHTTPRequestHandler):
    requests: ClassVar[list[tuple[str, str, dict[str, str], bytes]]] = []
    response: ClassVar[tuple[int, dict[str, str], bytes]] = (200, {}, b"{}")

    def log_message(self, _format: str, *args: object) -> None:
        pass

    def respond(self) -> None:
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        self.requests.append((self.command, self.path, dict(self.headers), body))
        status, headers, data = self.response
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name, value)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    do_GET = respond
    do_POST = respond
    do_PUT = respond


def response(status: int, body: object, **headers: str) -> None:
    data = body if isinstance(body, bytes) else json.dumps(body).encode()
    Handler.response = (status, {"Content-Type": "application/json", **headers}, data)
    Handler.requests.clear()


def serve() -> tuple[ThreadingHTTPServer, Thread, str]:
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread, f"http://127.0.0.1:{server.server_port}"


def version_payload() -> dict[str, object]:
    properties = SPEC["components"]["schemas"]["VersionResponse"]["properties"]
    return {
        key: value.get("enum", [value.get("const", "b" * 64)])[0]
        for key, value in properties.items()
    }


def claim_payload() -> dict[str, object]:
    commitment = {
        "artifactId": ID,
        "sha256": "b" * 64,
        "byteLength": 2,
        "mediaType": "application/json",
        "classification": "internal",
        "classificationRegistryVersion": 1,
        "delivery": {"inlineUtf8": "{}"},
    }
    version = version_payload()
    return {
        "contractVersion": "agentdb.claim-resource.v2",
        "tenantId": ID,
        "tenantDerived": True,
        "principalId": ID,
        "effectiveCapabilities": [],
        "workItemId": ID,
        "dispatchId": ID,
        "attemptId": ID,
        "generation": 1,
        "token": TOKEN,
        "leaseExpiresAt": "2026-09-23T12:00:00.000Z",
        "parentShape": "run",
        "runId": ID,
        "parents": {"parentShape": "run", "runId": ID, "intakeId": ID},
        "route": {
            **{
                k: ID
                for k in [
                    "installationId",
                    "definitionId",
                    "versionId",
                    "deploymentId",
                    "poolId",
                    "agentPrincipalId",
                ]
            },
            "executableSha256": "b" * 64,
            "manifestSha256": "b" * 64,
        },
        "input": commitment,
        "context": {
            "manifest": {
                "manifestId": ID,
                "maxClassification": "internal",
                "classificationRegistryVersion": 1,
                "itemCount": 0,
                "byteLength": 0,
                "items": [],
            },
            "snapshot": {
                **commitment,
                "snapshotId": ID,
                "manifestId": ID,
                "itemVersions": [],
                "provenance": {
                    "compilerVersion": 1,
                    "configurationDigest": "b" * 64,
                    "redactionPolicyVersion": 1,
                },
            },
        },
        "release": {
            "productVersion": version["product"],
            "apiVersion": version["api"],
            "schemaSurface": version["schema"],
            "queueSurface": version["queue"],
            "sdkSurface": version["sdk"],
            "claimPayloadVersion": 2,
        },
        "futureAdditiveField": "preserved",
    }
