"""Explicit practice-only adapter for a generated collector; not a third-party signer."""
import hashlib
import hmac
import json
import time
from urllib.parse import urlsplit


def sign(token, body):
    return hmac.new(token.encode(), body, hashlib.sha256).hexdigest()


def collect(base_url, pages):
    """Run inside a generated project's import path against the practice lab extension."""
    from collector import main
    from collector.settings import Settings
    from unittest.mock import patch
    if urlsplit(base_url).hostname != '127.0.0.1':
        raise ValueError('practice adapter requires IPv4 loopback')
    # RFC 4231 test case 2, independent known expected value.
    assert sign('Jefe', b'what do ya want for nothing?') == '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'
    settings = Settings(list_url=base_url+'/signed/pages', sleep_seconds=0)
    state = {}
    def bootstrap(client, settings):
        client.request_json(base_url+'/session/entry')
        state.update(client.request_json(base_url+'/session/bootstrap'))
        return state
    def fetch(client, settings, page_index, *, bootstrap_state):
        body = json.dumps({'page': page_index, 'timestamp': int(time.time())}, separators=(',', ':')).encode()
        response = client.request_json(settings.list_url, method='POST', raw_body=body,
            headers={'X-Signature': sign(bootstrap_state['token'], body), 'Content-Type': 'application/json'})
        return main.extract_items(response)
    with patch.object(main, 'bootstrap_session', bootstrap), patch.object(main, 'fetch_page', fetch):
        return main.collect_items(settings, pages)
