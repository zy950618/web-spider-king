"""Independent behavioral regressions inspired by DSH; no upstream code imported.

Loopback exercises the generated ProtocolClient, then actual evidence tools.
These are client/tool integration tests, not capture-proxy or state-inference tests.
"""
from __future__ import annotations

import base64
import copy
import gzip
import hashlib
import http.client
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import HTTPCookieProcessor, ProxyHandler, build_opener

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))
import evidence_normalizer as normalizer
import transcript_diff


class WebEvidenceRegressions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="dsh-web-")
        cls.addClassCleanup(cls.temp.cleanup)
        root = Path(cls.temp.name)
        result = subprocess.run(
            [sys.executable, "-B", str(SCRIPTS / "scaffold_reverse_project.py"),
             "web-evidence", "--root", str(root), "--profile", "response-decode"],
            capture_output=True, text=True, timeout=30,
            env=dict(os.environ, PYTHONDONTWRITEBYTECODE="1"),
        )
        if result.returncode:
            raise AssertionError(result.stderr)
        project = root / "web-evidence"
        spec = importlib.util.spec_from_file_location("dsh_generated_client", project / "collector/client.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        cls.client_type = module.ProtocolClient
        cls.binary = bytes(range(256)) * 769
        cls.plain = json.dumps({"items": [{"id": 23, "text": "阶段"}]}, ensure_ascii=False).encode()
        cls.encoded = gzip.compress(cls.plain, mtime=0)

    def setUp(self):
        self.received = []
        owner = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
                owner.received.append((self.path, body))
                self.respond(body)

            def respond(self, data, *, extra=0, encoding=None, cookie=None):
                self.send_response(200)
                self.send_header("Content-Length", str(len(data) + extra))
                if encoding:
                    self.send_header("Content-Encoding", encoding)
                if cookie:
                    self.send_header("Set-Cookie", cookie)
                self.end_headers()
                self.wfile.write(data)
                self.close_connection = True

            def do_GET(self):
                owner.received.append((self.path, b""))
                if self.path == "/short":
                    self.respond(b"partial", extra=31)
                elif self.path == "/encoded":
                    self.respond(owner.encoded, encoding="gzip")
                else:
                    cookie = self.headers.get("Cookie", "")
                    if self.path == "/open":
                        self.respond(b"opened", cookie="stage=opened; Path=/")
                    elif self.path == "/advance" and "stage=opened" in cookie:
                        self.respond(b"advanced", cookie="stage=advanced; Path=/")
                    elif self.path == "/finish" and "stage=advanced" in cookie:
                        self.respond(b"done")
                    else:
                        self.respond(b"wrong-order")

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.close_server)
        self.url = f"http://127.0.0.1:{self.server.server_port}"

    def close_server(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)

    def client(self):
        client = self.client_type()
        # Explicitly disable environment proxies; retain the production cookie jar.
        client.opener = build_opener(ProxyHandler({}), HTTPCookieProcessor(client.cookie_jar))
        return client

    def package(self, data):
        return {"steps": [{"response": {"status": 200, "body": {
            "text": base64.b64encode(data).decode(), "encoding": "base64",
        }}}]}

    def normalize(self, document):
        return normalizer.normalize_document(document, hmac_key=b"local-test-key", include_raw_hashes=True)

    def test_binary_roundtrip_and_offline_input_limit_preserve_source(self):
        raw = self.client().request_bytes(self.url + "/echo", method="POST", raw_body=self.binary, timeout=3)
        self.assertEqual(raw, self.binary)
        self.assertEqual(self.received, [("/echo", self.binary)])
        document = self.package(raw)
        original = copy.deepcopy(document)
        body = self.normalize(document)["chains"][0]["steps"][0]["response"]["body"]
        self.assertEqual(body["length"], len(self.binary))
        self.assertEqual(body["sha256"], hashlib.sha256(self.binary).hexdigest())
        self.assertFalse(body["raw_included"])
        self.assertEqual(document, original)
        source = Path(self.temp.name) / "bounded-source.json"
        payload = json.dumps(document).encode()
        source.write_bytes(payload)
        with self.assertRaisesRegex(normalizer.EvidenceError, "exceeds"):
            normalizer._read_bounded_bytes(source, max_bytes=97, label="capture")
        self.assertEqual(source.read_bytes(), payload)
        self.assertEqual(raw, self.binary)
        self.assertEqual(len(self.received), 1)

    def test_short_http_entity_raises_instead_of_returning_partial_success(self):
        with self.assertRaises(http.client.IncompleteRead) as caught:
            self.client().request_bytes(self.url + "/short", timeout=3)
        self.assertEqual(caught.exception.partial, b"partial")
        self.assertEqual(caught.exception.expected, 31)
        self.assertEqual(len(self.received), 1)

    def test_content_encoding_and_evidence_base64_are_distinct_stages(self):
        raw = self.client().request_bytes(self.url + "/encoded", timeout=3)
        self.assertEqual(raw, self.encoded)
        self.assertNotEqual(raw, self.plain)
        self.assertEqual(gzip.decompress(raw), self.plain)
        document = self.package(raw)
        document["steps"][0]["response"]["headers"] = {"Content-Encoding": "gzip"}
        body = self.normalize(document)["chains"][0]["steps"][0]["response"]["body"]
        self.assertEqual(body["length"], len(raw))
        self.assertEqual(body["sha256"], hashlib.sha256(raw).hexdigest())
        self.assertNotEqual(body["sha256"], hashlib.sha256(self.plain).hexdigest())
        self.assertEqual(len(self.received), 1)

    def test_fresh_cookie_sessions_and_ordered_evidence_divergence(self):
        def trace(paths):
            client = self.client()
            steps = []
            replies = []
            for path in paths:
                raw = client.request_bytes(self.url + path, timeout=3)
                replies.append(raw)
                step = self.package(raw)["steps"][0]
                step["request"] = {"method": "GET", "url": self.url + path}
                steps.append(step)
            return self.normalize({"steps": steps})["chains"][0], replies

        good = ["/open", "/advance", "/finish"]
        reference, replies = trace(good)
        held_out, repeated = trace(good)
        bad, rejected = trace(["/open", "/finish", "/advance"])
        self.assertEqual(replies, [b"opened", b"advanced", b"done"])
        self.assertEqual(repeated, replies)
        self.assertEqual(rejected, [b"opened", b"wrong-order", b"advanced"])
        before = len(self.received)
        self.assertTrue(transcript_diff.compare_chains(reference, held_out)["equal"])
        difference = transcript_diff.compare_chains(reference, bad)
        self.assertFalse(difference["equal"])
        self.assertEqual(difference["first_divergence"]["step_index"], 1)
        self.assertEqual([step["step_index"] for step in bad["steps"]], [0, 1, 2])
        self.assertEqual(len(self.received), before)
        self.assertEqual(before, 9)


if __name__ == "__main__":
    unittest.main()
