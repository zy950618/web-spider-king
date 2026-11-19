"""Real loopback extension of the existing practice lab; no browser claims."""
import hashlib
import hmac
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from http.server import ThreadingHTTPServer

SCRIPTS = Path(__file__).resolve().parents[1]/'scripts'
sys.path.insert(0, str(SCRIPTS))
import practice_lab as lab
import public_proof_lab
import practice_collector

class PracticeCollectorTests(unittest.TestCase):
    def test_signed_generated_collector(self):
        public_proof_lab.self_test()
        received = []
        class Handler(lab.PracticeHandler):
            def do_POST(self):
                if self.path != '/signed/pages':
                    return super().do_POST()
                body = self.read_body()
                token = self.state.tokens.get(self.session_id() or '')
                if token is None:
                    return self.send_json(403, {'error': 'session'})
                expected = hmac.new(token.encode(), body, hashlib.sha256).hexdigest()
                if not hmac.compare_digest(expected, self.headers.get('X-Signature', '')):
                    return self.send_json(403, {'error': 'signature'})
                payload = json.loads(body)
                if abs(time.time()-payload['timestamp']) > 30:
                    return self.send_json(403, {'error': 'expired'})
                received.append(body)
                self.send_json(200, {'items': [{'id': payload['page'], 'name': 'page-'+str(payload['page'])}]})
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        server.practice_state = lab.PracticeState()
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = f'http://127.0.0.1:{server.server_port}'
        try:
            with tempfile.TemporaryDirectory() as tmp:
                subprocess.run([sys.executable, '-B', str(SCRIPTS/'scaffold_reverse_project.py'), 'sample', '--root', tmp], check=True, capture_output=True)
                code = f'import sys,json;sys.path.insert(0,{str(SCRIPTS)!r});from practice_collector import collect;print(json.dumps(collect({base!r},3)))'
                result = subprocess.run([sys.executable, '-B', '-c', code], cwd=Path(tmp)/'sample', capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(json.loads(result.stdout), [{'id': p, 'name': 'page-'+str(p)} for p in (1,2,3)])
                self.assertEqual([json.loads(b)['page'] for b in received], [1,2,3])
                self.assertTrue(all(b == json.dumps(json.loads(b), separators=(',', ':')).encode() for b in received))
            session = lab.acquire_session(base)
            # Use the lab's existing session acquisition and raw HTTP helper.
            body = json.dumps({'page': 1, 'timestamp': int(time.time())}, separators=(',', ':')).encode()
            for cookie, signature, wire in [
                (session.cookie, 'wrong', body),
                ('lab_session=wrong', practice_collector.sign(session.token, body), body),
                (session.cookie, practice_collector.sign(session.token, body), body+b' '),
            ]:
                response = lab.simple_request(base, 'POST', '/signed/pages', headers=(('Cookie', cookie), ('X-Signature', signature)), body=wire)
                self.assertEqual(response.status, 403)
            expired = b'{"page":1,"timestamp":0}'
            response = lab.simple_request(base, 'POST', '/signed/pages', headers=(('Cookie', session.cookie), ('X-Signature', practice_collector.sign(session.token, expired))), body=expired)
            self.assertEqual(response.status, 403)
        finally:
            server.shutdown()
            server.server_close()
            thread.join()
