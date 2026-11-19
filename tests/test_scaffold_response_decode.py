"""Generate real projects and exercise their CLI against loopback HTTP only."""
from __future__ import annotations

import csv
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

GENERATOR = Path(__file__).resolve().parents[1] / "scripts/scaffold_reverse_project.py"


class ResponseDecodeLoopbackTests(unittest.TestCase):
    def test_generated_projects(self):
        temporary = tempfile.TemporaryDirectory(prefix="response-decode-repair-")
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")
        evidence = {"python": sys.version, "root": str(root), "generator_sha256": hashlib.sha256(GENERATOR.read_bytes()).hexdigest(), "commands": [], "results": []}
        requests = []

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                parsed = urlsplit(self.path)
                case = parsed.path.strip("/")
                page = int(parse_qs(parsed.query)["page"][0])
                rows = [{"id": page, "name": f"项目-{page}"}, {"id": 99, "name": "shared"}]
                payloads = {
                    "records": {"data": {"list": rows}}, "empty": [],
                    "nested-empty": {"data": {"list": []}}, "scalar": None,
                    "shape": {"error": "denied"}, "mixed": {"list": [rows[0], 7]},
                    "null-list": {"data": {"list": None}},
                }
                raw = {"binary": bytes([255, 0, 128]), "opaque": b"encoded-unknown", "malformed": b"{"}.get(case)
                if raw is None:
                    raw = json.dumps(payloads[case], ensure_ascii=False).encode("utf-8")
                requests.append({"path": self.path, "page": page, "raw_hex": raw.hex()})
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()

        def run(args, cwd):
            command = [sys.executable, "-B", *map(str, args)]
            result = subprocess.run(command, cwd=cwd, env=env, text=True, capture_output=True, timeout=30)
            evidence["commands"].append({"argv": command, "cwd": str(cwd), "exit_code": result.returncode, "stdout": result.stdout, "stderr": result.stderr})
            return result

        try:
            for profile in ("generic", "public-envelope", "structured-transport", "response-decode"):
                result = run([GENERATOR, profile, "--root", root, "--profile", profile], root)
                self.assertEqual(result.returncode, 0, result.stderr)
                project = root / profile
                result = run(["-m", "unittest", "discover", "-s", "tests", "-v"], project)
                self.assertEqual(result.returncode, 0, result.stderr)
            project = root / "response-decode"
            settings = project / "collector/settings.py"
            original = settings.read_text()
            self.assertIn('response_body_kind: str = "bytes"', original)
            for entry in (["main.py"], ["-m", "collector.main"]):
                for case in ("records", "empty", "nested-empty", "binary", "opaque", "malformed", "scalar", "shape", "mixed", "null-list"):
                    with self.subTest(entry=entry, case=case):
                        settings.write_text(original.replace('list_url: str = ""', f'list_url: str = "http://127.0.0.1:{server.server_port}/{case}"').replace('sleep_seconds: float = 0.2', 'sleep_seconds: float = 0.0'))
                        label = f"{case}-{'module' if '-m' in entry else 'main'}"
                        json_path, csv_path = root / f"{label}.json", root / f"{label}.csv"
                        before = len(requests)
                        result = run([*entry, "--pages", "2", "--json", json_path, "--csv", csv_path], project)
                        observed = requests[before:]
                        success = case in ("records", "empty", "nested-empty")
                        expected = ([{"id": 1, "name": "项目-1"}, {"id": 99, "name": "shared"}, {"id": 2, "name": "项目-2"}] if case == "records" else [])
                        checks = {"exit": (result.returncode == 0) == success, "pages": [r["page"] for r in observed] == ([1, 2] if success else [1])}
                        if success:
                            actual_json = json.loads(json_path.read_text()) if json_path.exists() else None
                            with csv_path.open(encoding="utf-8-sig", newline="") as handle:
                                actual_csv = list(csv.DictReader(handle))
                            checks.update(json=actual_json == expected, csv=actual_csv == [{k: str(v) for k, v in row.items()} for row in expected])
                        else:
                            checks.update(no_outputs=not json_path.exists() and not csv_path.exists(), no_success_message="saved" not in result.stdout, diagnostic=("ResponseDecodeError" in result.stderr or "ValueError" in result.stderr))
                        evidence["results"].append({"case": label, "requests": observed, "checks": checks, "passed": all(checks.values())})
                        self.assertTrue(all(checks.values()), checks)
        finally:
            server.shutdown()
            server.server_close()
            thread.join()
            evidence["passed"] = len(evidence["results"]) == 20 and all(r["passed"] for r in evidence["results"])
            if os.environ.get("RESPONSE_DECODE_REPORT"):
                output = Path(os.environ["RESPONSE_DECODE_REPORT"])
                output.parent.mkdir(parents=True, exist_ok=True)
                output.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n")
                print(f"Evidence: {output}")


if __name__ == "__main__":
    unittest.main()
