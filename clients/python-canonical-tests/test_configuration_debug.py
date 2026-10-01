"""Real HTTP diagnostics must remain local and contain no credential data."""
import contextlib
import http.client
import io
import logging
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import unittest

from agentdb_client.configuration import Configuration
from agentdb_client.rest import RESTClientObject


class DebugIsolationTest(unittest.TestCase):
    def test_concurrent_clients_redact_credentials_without_global_mutation(self) -> None:
        marker = "synthetic-private-canary"
        received: list[str | None] = []

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                received.append(self.headers.get("Authorization"))
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(marker.encode())

            def log_message(self, format: str, *args: object) -> None:
                pass

        global_debug = http.client.HTTPConnection.debuglevel
        global_level = logging.getLogger("urllib3").level
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        wire = io.StringIO()
        diagnostics = io.StringIO()
        debug = Configuration(debug=True)
        quiet = Configuration(debug=False)
        debug.logger["package_logger"].addHandler(logging.StreamHandler(diagnostics))
        self.assertIsNot(debug.logger["package_logger"], quiet.logger["package_logger"])
        quiet_client = RESTClientObject(quiet)
        debug_client = RESTClientObject(debug)

        def request(client: RESTClientObject) -> None:
            response = client.request(
                "GET", f"http://127.0.0.1:{server.server_port}/{marker}",
                headers={"Authorization": f"Bearer {marker}", "X-AgentDb-Attempt-Token": marker},
            )
            self.assertEqual(response.read(), marker.encode())

        try:
            with contextlib.redirect_stdout(wire), ThreadPoolExecutor(max_workers=2) as pool:
                list(pool.map(request, [debug_client, quiet_client]))
            self.assertEqual(received, [f"Bearer {marker}"] * 2)
            self.assertIn("method=GET status=200", diagnostics.getvalue())
            self.assertNotIn(marker, diagnostics.getvalue() + wire.getvalue())
            self.assertEqual(wire.getvalue(), "")
            self.assertFalse(quiet.debug)
            self.assertEqual(quiet.logger["package_logger"].level, logging.WARNING)
            debug.debug = False
            self.assertEqual(http.client.HTTPConnection.debuglevel, global_debug)
            self.assertEqual(logging.getLogger("urllib3").level, global_level)
        finally:
            debug_client.pool_manager.clear()
            quiet_client.pool_manager.clear()
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)


if __name__ == "__main__":
    unittest.main()
