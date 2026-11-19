"""Regressions against freshly generated collectors, never checked-in copies."""
import importlib.util
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

GENERATOR = Path(__file__).resolve().parents[1] / 'scripts/scaffold_reverse_project.py'

class GeneratedCollectorRegressions(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        subprocess.run([sys.executable, '-B', str(GENERATOR), 'sample', '--root', str(self.root)], check=True, capture_output=True)
        self.project = self.root / 'sample'

    def test_pipeline_typed_keys(self):
        spec = importlib.util.spec_from_file_location('generated_pipeline', self.project / 'collector/pipeline.py')
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        rows = [{'id': 1}, {'id': '1'}, {'id': None, 'name': 'a'}, {'id': None, 'name': 'b'}]
        self.assertEqual(module.normalize_items(rows + rows), rows)
        self.assertEqual(module.stable_key({'a': 1, 'b': 2}), module.stable_key({'b': 2, 'a': 1}))

    def test_query_precedes_fragment_on_wire(self):
        import threading
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
        from urllib.parse import parse_qs, urlsplit
        observed = []
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass
            def do_GET(self):
                observed.append(self.path)
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'ok')
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            spec = importlib.util.spec_from_file_location('generated_client', self.project / 'collector/client.py')
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            client = module.ProtocolClient()
            for suffix in ('#fragment', '?old=kept#fragment'):
                self.assertEqual(client.request_bytes(f'http://127.0.0.1:{server.server_port}/items{suffix}', params={'page': 2}), b'ok')
            self.assertEqual(parse_qs(urlsplit(observed[0]).query), {'page': ['2']})
            self.assertEqual(parse_qs(urlsplit(observed[1]).query), {'old': ['kept'], 'page': ['2']})
            self.assertTrue(all('#' not in p for p in observed))
        finally:
            server.shutdown()
            server.server_close()
            thread.join()

    def test_invalid_pages_before_side_effects(self):
        for pages in ('0', '-1'):
            for entry in (['main.py'], ['-m', 'collector.main']):
                for existing in (False, True):
                    output = self.root / 'result.json'
                    csv = self.root / 'result.csv'
                    for p in (output, csv):
                        p.unlink(missing_ok=True)
                        if existing:
                            p.write_bytes(b'preserve')
                    result = subprocess.run([sys.executable, '-B', *entry, '--pages', pages, '--json', str(output), '--csv', str(csv)], cwd=self.project, capture_output=True, text=True)
                    self.assertNotEqual(result.returncode, 0)
                    self.assertIn('positive integer', result.stderr)
                    self.assertNotIn('saved', result.stdout)
                    for p in (output, csv):
                        self.assertEqual(p.read_bytes() if p.exists() else None, b'preserve' if existing else None)
        code = '''from collector import main
from unittest.mock import patch
for pages in (0, -1, True, 1.5):
    with patch.object(main, "ProtocolClient") as client, patch.object(main, "bootstrap_session") as bootstrap:
        try:
            main.collect_items(main.Settings(list_url="http://127.0.0.1:1"), pages)
        except ValueError:
            pass
        else:
            raise AssertionError("invalid pages accepted")
        client.assert_not_called()
        bootstrap.assert_not_called()
'''
        result = subprocess.run([sys.executable, '-B', '-c', code], cwd=self.project, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
