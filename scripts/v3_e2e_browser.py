#!/usr/bin/env python3
"""Real explicitly selected browser -> loopback fixture -> generated V2 client.

Run with Python >=3.10 and --output pointing at session scratch. No dependencies,
no production patches, no external targets. Browser identity is not inferred from UA.
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import signal
import time
import sys
import threading
import traceback
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def stop_browser(process):
    """Own the entire new session, including helpers holding inherited descriptors."""
    try:
        os.killpg(process.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    try:
        process.wait(timeout=3)
    except subprocess.TimeoutExpired:
        pass
    deadline = time.monotonic() + 3
    while True:
        try:
            os.killpg(process.pid, 0)
        except ProcessLookupError:
            process.wait(timeout=3)
            return
        if time.monotonic() >= deadline:
            break
        time.sleep(0.05)
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    process.wait(timeout=3)
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        try:
            os.killpg(process.pid, 0)
        except ProcessLookupError:
            return
        time.sleep(0.05)
    raise RuntimeError('Browser process group survived cleanup')


def browser_identity(executable, kind, env):
    if kind not in ('chrome', 'camoufox-mcp', 'patchright', 'unspecified'):
        raise ValueError('Unknown browser kind: ' + kind)
    path = Path(shutil.which(executable) or executable).resolve(strict=True)
    digest_state = hashlib.sha256()
    with path.open('rb') as binary:
        for chunk in iter(lambda: binary.read(1024 * 1024), b''):
            digest_state.update(chunk)
    digest = digest_state.hexdigest()
    process = subprocess.Popen([str(path), '--version'], stdout=subprocess.PIPE,
                               stderr=subprocess.PIPE, env=env, start_new_session=True)
    try:
        stdout, stderr = process.communicate(timeout=10)
        if process.returncode:
            raise RuntimeError('Browser version command failed: ' + stderr.decode(errors='replace'))
        version = stdout.decode().strip()
        if not version:
            raise RuntimeError('Browser version command returned no version')
    finally:
        stop_browser(process)
    return {'browser_kind': kind, 'browser_path': str(path),
            'browser_sha256': digest, 'browser_version': version,
            'browser_kind_source': 'explicit selection (unspecified if omitted), not UA inference'}


def browser_stage(command, output, env, complete, timeout=45):
    # A completed page and a CLI process exiting are different events. The
    # dump-dom prints the DOM but remains alive beyond the CLI deadline.
    with (output / 'browser.stdout.log').open('w') as stdout, \
            (output / 'browser.stderr.log').open('w') as stderr:
        process = subprocess.Popen(command, stdout=stdout, stderr=stderr, env=env,
                                   start_new_session=True)
        try:
            deadline = time.monotonic() + timeout
            while not complete.wait(0.05):
                if process.poll() is not None:
                    raise RuntimeError('Browser exited before page completion: ' + str(process.returncode))
                if time.monotonic() >= deadline:
                    raise TimeoutError('Browser page completion deadline exceeded')
            if process.poll() not in (None, 0):
                raise RuntimeError('Browser failed during page completion')
        finally:
            stop_browser(process)
    return {'page_completion': True, 'process_group_cleaned': True,
            'shutdown': 'owned process group terminated after verified page callback'}


def run(output: Path, chrome: str, browser_kind: str = 'unspecified') -> dict:
    output.mkdir(parents=True, exist_ok=False)
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1', TMPDIR=str(output),
               XDG_CACHE_HOME=str(output / 'cache'))
    events = []
    state = {'session': secrets.token_hex(16), 'token': secrets.token_hex(24),
             'nonce': secrets.token_hex(16), 'capture': None, 'accepted': 0}
    ready = threading.Event()
    complete = threading.Event()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def send(self, status, payload, *, html=False, cookie=None):
            body = payload.encode() if html else json.dumps(payload).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'text/html' if html else 'application/json')
            self.send_header('Content-Length', str(len(body)))
            if cookie:
                self.send_header('Set-Cookie', cookie)
            self.end_headers()
            self.wfile.write(body)

        def cookie(self):
            jar = SimpleCookie(self.headers.get('Cookie', ''))
            return jar['e2e_session'].value if 'e2e_session' in jar else None

        def do_GET(self):
            if self.path == '/entry':
                ua = self.headers.get('User-Agent', '')
                events.append({'route': '/entry', 'user_agent': ua})
                self.send(200, '''<!doctype html><title>V3 real browser bootstrap</title>
<body>RUNNING<script>
(async () => {
  const bootstrap = await (await fetch('/bootstrap')).json();
  const capture = {token: bootstrap.token, nonce: bootstrap.nonce,
                   cookie: document.cookie, userAgent: navigator.userAgent};
  const response = await fetch('/handoff', {method:'POST',
    headers:{'Content-Type':'application/json'}, body:JSON.stringify(capture)});
  document.body.textContent = response.ok ? 'BROWSER_HANDOFF_PASS' : 'HANDOFF_FAILED';
  if (!response.ok) throw new Error('handoff rejected');
  await fetch('/complete', {method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({token:bootstrap.token, nonce:bootstrap.nonce,
      marker:document.body.textContent,
      urlSearchParams:new URLSearchParams('a=x=y&b=a+b').toString()})});
})().catch(e => {document.body.textContent = 'ERROR: ' + e});
</script></body>''', html=True,
                          cookie='e2e_session=' + state['session'] + '; Path=/; SameSite=Strict')
            elif self.path == '/bootstrap':
                valid = self.cookie() == state['session']
                events.append({'route': '/bootstrap', 'cookie_valid': valid})
                self.send(200 if valid else 403,
                          {'token': state['token'], 'nonce': state['nonce']} if valid else {})
            else:
                self.send(404, {})

        def do_POST(self):
            body = self.rfile.read(int(self.headers.get('Content-Length', '0')))
            if self.path == '/complete':
                payload = json.loads(body)
                valid = (ready.is_set() and self.cookie() == state['session'] and
                         payload.get('token') == state['token'] and
                         payload.get('nonce') == state['nonce'] and
                         payload.get('marker') == 'BROWSER_HANDOFF_PASS' and
                         payload.get('urlSearchParams') == 'a=x%3Dy&b=a+b')
                events.append({'route': '/complete', 'valid': valid,
                               'marker': payload.get('marker'),
                               'urlSearchParams': payload.get('urlSearchParams')})
                self.send(200 if valid else 403, {'valid': valid})
                if valid:
                    complete.set()
                return
            if self.path == '/handoff':
                capture = json.loads(body)
                valid = (self.cookie() == state['session'] and
                         capture.get('token') == state['token'] and
                         capture.get('nonce') == state['nonce'] and
                         capture.get('cookie') == 'e2e_session=' + state['session'])
                events.append({'route': '/handoff', 'valid': valid})
                if valid:
                    state['capture'] = capture
                    ready.set()
                self.send(200 if valid else 403, {'valid': valid})
                return
            if self.path != '/api/exact':
                self.send(404, {})
                return
            expected_body = ('page=1&empty=&name=alpha%20beta&nonce=' + state['nonce']).encode()
            expected_sign = hmac.new(state['token'].encode(),
                                     b'POST\n/api/exact\n' + body, hashlib.sha256).hexdigest()
            checks = {'browser_handoff': complete.is_set(),
                      'cookie': self.cookie() == state['session'],
                      'exact_bytes': body == expected_body,
                      'signature': hmac.compare_digest(self.headers.get('X-Signature', ''), expected_sign),
                      'not_replayed': state['accepted'] == 0}
            accepted = all(checks.values())
            if accepted:
                state['accepted'] += 1
            status = 200 if accepted else 403
            events.append({'route': self.path, 'status': status, 'checks': checks,
                           'body_sha256': hashlib.sha256(body).hexdigest()})
            self.send(status, {'accepted': accepted, 'items': [{'id': state['nonce']}]} if accepted else {'accepted': False})

    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = 'http://127.0.0.1:' + str(server.server_port)
    try:
        identity = browser_identity(chrome, browser_kind, env)
        command = [identity['browser_path'], '--headless=new', '--no-first-run', '--no-default-browser-check',
                   '--disable-background-networking', '--disable-component-update',
                   '--disable-sync', '--disable-extensions',
                   '--user-data-dir=' + str(output / 'chrome-profile'),
                   '--disk-cache-dir=' + str(output / 'chrome-cache'),
                   base + '/entry']
        lifecycle = browser_stage(command, output, env, complete)
        assert ready.is_set() and complete.is_set(), 'Browser stages incomplete'
        capture = state['capture']
        (output / 'browser-capture.json').write_text(json.dumps(capture, indent=2))
        generator = Path(__file__).resolve().with_name('scaffold_reverse_project.py')
        generated = subprocess.run([sys.executable, str(generator), 'browser-proof',
                                    '--root', str(output), '--profile', 'generic'],
                                   capture_output=True, text=True, timeout=30, env=env)
        (output / 'generator.log').write_text(generated.stdout + generated.stderr)
        assert generated.returncode == 0, 'Public scaffold CLI failed'
        sys.path.insert(0, str(output / 'browser-proof'))
        from collector.client import ProtocolClient
        client = ProtocolClient()
        jar = SimpleCookie(capture['cookie'])
        client.seed_cookies({key: item.value for key, item in jar.items()}, url=base)
        body = ('page=1&empty=&name=alpha%20beta&nonce=' + capture['nonce']).encode()

        def request(target, data, signature=None):
            sign = signature or hmac.new(capture['token'].encode(),
                                         b'POST\n/api/exact\n' + data, hashlib.sha256).hexdigest()
            return target.request_json(base + '/api/exact', method='POST', raw_body=data,
                                       headers={'X-Signature': sign,
                                                'Content-Type': 'application/x-www-form-urlencoded'})

        def reject(target, data, signature=None):
            before = state['accepted']
            try:
                request(target, data, signature)
            except RuntimeError as exc:
                assert 'HTTP 403' in str(exc), str(exc)
            else:
                raise AssertionError('Invalid request was accepted')
            assert state['accepted'] == before, 'Rejected request mutated acceptance count'

        reject(ProtocolClient(), body)  # correct bytes/sign, missing browser cookie
        reject(client, body, '0' * 64)  # correct cookie/bytes, invalid signature
        reject(client, body.replace(b'%20', b'+'))  # freshly signed but wrong wire bytes
        result = request(client, body)
        assert result == {'accepted': True, 'items': [{'id': capture['nonce']}]}
        reject(client, body)  # exact replay must not create a second acceptance
        checks = [event for event in events if event['route'] == '/api/exact']
        assert [event['status'] for event in checks] == [403, 403, 403, 200, 403]
        assert state['accepted'] == 1
        return {'status': 'PASS', **identity, 'browser_lifecycle': lifecycle,
                'browser_command': command, 'base_url': base,
                'urlsearchparams_browser_cases': 1,
                'public_entry': 'scaffold_reverse_project.py CLI -> collector.client.ProtocolClient',
                'server_assertions': checks, 'positive_cases': 1, 'negative_controls': 4,
                'accepted_count': state['accepted'], 'result': result}
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)
        (output / 'server-events.json').write_text(json.dumps(events, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True,
                        help='New directory inside session scratch (must not exist)')
    parser.add_argument('--chrome', default='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    parser.add_argument('--browser-kind', choices=('chrome', 'camoufox-mcp', 'patchright', 'unspecified'),
                        default='unspecified', help='Explicit engine label; never inferred from User-Agent')
    args = parser.parse_args()
    sys.dont_write_bytecode = True
    output = args.output.resolve()
    if output.exists():
        parser.error('--output must be a new directory; old evidence is never overwritten')
    try:
        if not (Path(args.chrome).is_file() or shutil.which(args.chrome)):
            output.mkdir(parents=True)
            raise FileNotFoundError('No browser executable: ' + args.chrome)
        report = run(output, args.chrome, args.browser_kind)
    except Exception as exc:
        output.mkdir(parents=True, exist_ok=True)
        report = {'status': 'FAIL', 'error': str(exc), 'traceback': traceback.format_exc()}
    (output / 'report.json').write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))
    return 0 if report['status'] == 'PASS' else 1


if __name__ == '__main__':
    raise SystemExit(main())
