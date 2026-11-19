'use strict';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
const code = fs.readFileSync(new URL('../env/bom/crypto.js', import.meta.url), 'utf8');
(async () => {
  const absent = { window: {} };
  vm.runInNewContext(code, absent);
  for (const name of Object.keys(absent.window.crypto.subtle)) {
    await assert.rejects(absent.window.crypto.subtle[name](), { name: 'NotSupportedError' });
  }
  assert.throws(() => absent.window.crypto.getRandomValues(new Uint8Array(1)), { name: 'NotSupportedError' });
  assert.throws(() => absent.window.crypto.randomUUID(), { name: 'NotSupportedError' });
  const native = { window: { crypto: webcrypto } };
  vm.runInNewContext(code, native);
  assert.equal(native.window.crypto, webcrypto);
  const injected = { window: {}, __webSpiderCryptoProvider: webcrypto };
  vm.runInNewContext(code, injected);
  assert.equal(injected.window.crypto, webcrypto);
  const c = injected.window.crypto;
  assert.equal(Buffer.from(await c.subtle.digest('SHA-256', Buffer.from('abc'))).toString('hex'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const key = await c.subtle.importKey('raw', Buffer.from('secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  assert.equal(await c.subtle.verify('HMAC', key, new Uint8Array(32), Buffer.from('abc')), false);
  const signature = await c.subtle.sign('HMAC', key, Buffer.from('abc'));
  assert.equal(await c.subtle.verify('HMAC', key, signature, Buffer.from('abc')), true);
  console.log('PASS crypto provider: unsupported rejects, native/injected identity, SHA256 vector, HMAC positive/negative');
})().catch(error => { console.error(error); process.exitCode = 1; });
