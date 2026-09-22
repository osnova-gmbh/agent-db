"""Behavior of the installable generated client over real HTTP."""

import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, get_type_hints

from agentdb import AgentDbClient, AgentDbError, AgentDbRequestOptions
from agentdb.generated import AgentDbProtocolError, ClaimResource, HealthResponse


class TransportTests(unittest.TestCase):
    def setUp(self) -> None:
        self.payload = b'{"status":"alive","service":"api"}'
        self.redirect = False
        self.paths: list[str] = []
        test = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_args: Any) -> None:
                pass

            def do_GET(self) -> None:
                test.paths.append(self.path)
                if test.redirect and self.path != '/credential-sink':
                    self.send_response(302)
                    self.send_header('Location', '/credential-sink')
                    self.end_headers()
                else:
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(test.payload)

        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.client = AgentDbClient(f'http://127.0.0.1:{self.server.server_port}', 0.5)

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def test_valid_response_is_typed_and_annotations_resolve(self) -> None:
        self.assertIsInstance(self.client.getHealth(), HealthResponse)
        self.assertIn('status', get_type_hints(HealthResponse))
        self.assertIn('tenantDerived', get_type_hints(ClaimResource))

    def test_invalid_responses_are_sanitized_protocol_errors(self) -> None:
        for payload in (b'', b'not-json-secret', b'\xff', b'[]', b'null', b'{}'):
            with self.subTest(payload=payload):
                self.payload = payload
                with self.assertRaises(AgentDbProtocolError) as caught:
                    self.client.getHealth()
                self.assertNotIn('secret', str(caught.exception))

    def test_redirect_cannot_forward_attempt_authority(self) -> None:
        self.redirect = True
        options = AgentDbRequestOptions(service_token='test-service', attempt_token='test-attempt')
        with self.assertRaises(AgentDbError) as caught:
            self.client.getClaimArtifactContent('attempt', 'artifact', options)
        self.assertEqual(caught.exception.status, 302)
        self.assertEqual(len(self.paths), 1)
        self.assertNotIn('/credential-sink', self.paths)
        self.assertNotIn('test-service', repr(options))
        self.assertNotIn('test-attempt', repr(options))

    def test_timeout_is_finite_positive_and_reaches_transport(self) -> None:
        for timeout in (0, -1, float('inf'), float('nan')):
            with self.assertRaises(ValueError):
                AgentDbClient('http://127.0.0.1', timeout)

        class Response:
            def __enter__(self) -> 'Response':
                return self

            def __exit__(self, *_args: Any) -> None:
                pass

            def read(self) -> bytes:
                return json.dumps({'status': 'alive', 'service': 'api'}).encode()

        def open_request(_request: Any, *, timeout: float) -> Response:
            self.assertEqual(timeout, 0.5)
            return Response()

        self.client._opener.open = open_request
        self.client.getHealth()


if __name__ == '__main__':
    unittest.main()
