// Spider browser-hook profile: filtered WebCrypto/CryptoJS metadata with restore.
(function () {
  'use strict';

  const CONFIG = { subtleMethods: ['digest', 'sign', 'encrypt', 'decrypt'], includeRandom: true, logStack: false, maxEvents: 50 };
  CONFIG.observeResponse = false;
  CONFIG.maxResultSubscriptions = 32;
  const then = Promise.prototype.then;
  let resultSubscriptions = 0;
  const registry = window.__spiderHooks = window.__spiderHooks || {};
  if (registry.cryptoApi && registry.cryptoApi.restore) registry.cryptoApi.restore();
  const subtleProto = window.SubtleCrypto && SubtleCrypto.prototype;
  const cryptoProto = window.Crypto && Crypto.prototype;
  const cryptoJs = window.CryptoJS;
  const subtleOriginals = new Map();
  const cryptoJsOriginals = new Map();
  let originalGetRandomValues = null;
  let wrappedGetRandomValues = null;
  let events = 0, active = true;

  function observe(callback) {
    try { callback(); } catch (_) {}
  }

  function safeAlgorithm(value) {
    const candidate = typeof value === 'string' ? value : undefined;
    if (typeof candidate !== 'string' || candidate.length > 32) return 'other';
    const normalized = candidate.toUpperCase();
    const allowed = [
      'AES-CBC', 'AES-CTR', 'AES-GCM', 'AES-KW', 'ECDH', 'ECDSA', 'HKDF', 'HMAC',
      'PBKDF2', 'RSA-OAEP', 'RSA-PSS', 'RSASSA-PKCS1-V1_5', 'SHA-1', 'SHA-256',
      'SHA-384', 'SHA-512',
    ];
    return allowed.includes(normalized) ? normalized : 'other';
  }

  function sizeOf(value) {
    if (value == null) return 0;
    if (typeof value === 'string') return value.length;
    for (const proto of [ArrayBuffer.prototype, Object.getPrototypeOf(Uint8Array.prototype), DataView.prototype]) {
      try { return Object.getOwnPropertyDescriptor(proto, 'byteLength').get.call(value); } catch (_) {}
    }
    return null;
  }

  function typeOf(value) {
    if (value === null) return 'null';
    // typeof does not invoke user-defined brand checks or Proxy traps.
    return typeof value;
  }

  function emit(label, meta) {
    if (!active || events >= CONFIG.maxEvents) return;
    events += 1;
    console.log(label, JSON.stringify(Object.assign(Object.create(null), meta)));
    if (CONFIG.logStack) console.trace(label + ' stack');
  }

  if (subtleProto) {
    for (const method of CONFIG.subtleMethods) {
      const original = subtleProto[method];
      if (typeof original !== 'function') continue;
      function wrapped() {
        const promise = original.apply(this, arguments);
        const input = arguments[arguments.length - 1];
        observe(() => {
          const algorithm = safeAlgorithm(arguments[0]);
          emit('[spider-webcrypto]', { method, algorithm, inputType: typeOf(input), inputLength: sizeOf(input) });
        });
        if (active && CONFIG.observeResponse && events < CONFIG.maxEvents && resultSubscriptions < CONFIG.maxResultSubscriptions) {
          resultSubscriptions++;
          // Opt-in changes rejection handling and microtask scheduling, not identity.
          observe(() => then.call(promise, result => {
            observe(() => emit('[spider-webcrypto-result]', { method, event: 'fulfilled', outputType: typeOf(result), outputLength: sizeOf(result) }));
          }, () => { observe(() => emit('[spider-webcrypto-result]', { method, event: 'rejected' })); }));
        }
        return promise;
      }
      subtleOriginals.set(method, { original, wrapped });
      subtleProto[method] = wrapped;
    }
  }

  if (CONFIG.includeRandom && cryptoProto && typeof cryptoProto.getRandomValues === 'function') {
    originalGetRandomValues = cryptoProto.getRandomValues;
    wrappedGetRandomValues = function (array) {
      observe(() => emit('[spider-random]', { method: 'getRandomValues', arrayType: typeOf(array), length: sizeOf(array) }));
      return originalGetRandomValues.apply(this, arguments);
    };
    cryptoProto.getRandomValues = wrappedGetRandomValues;
  }

  if (cryptoJs) {
    for (const name of ['MD5', 'SHA1', 'SHA256', 'SHA512', 'HmacSHA256']) {
      const original = cryptoJs[name];
      if (typeof original !== 'function') continue;
      function wrapped() {
        observe(() => emit('[spider-cryptojs]', { method: name, inputType: typeOf(arguments[0]), inputLength: sizeOf(arguments[0]) }));
        const result = original.apply(this, arguments);
        observe(() => emit('[spider-cryptojs-result]', { method: name, outputType: typeOf(result), outputLength: sizeOf(result) }));
        return result;
      }
      cryptoJsOriginals.set(name, { owner: cryptoJs, method: name, original, wrapped });
      cryptoJs[name] = wrapped;
    }

    for (const family of ['AES', 'DES', 'TripleDES', 'RC4']) {
      const owner = cryptoJs[family];
      if (!owner || (typeof owner !== 'object' && typeof owner !== 'function')) continue;
      for (const operation of ['encrypt', 'decrypt']) {
        const original = owner[operation];
        if (typeof original !== 'function') continue;
        function wrapped() {
          observe(() => emit('[spider-cryptojs]', {
            method: family + '.' + operation,
            inputType: typeOf(arguments[0]),
            inputLength: sizeOf(arguments[0]),
          }));
          const result = original.apply(this, arguments);
          observe(() => emit('[spider-cryptojs-result]', {
            method: family + '.' + operation,
            outputType: typeOf(result),
            outputLength: sizeOf(result),
          }));
          return result;
        }
        const key = family + '.' + operation;
        cryptoJsOriginals.set(key, { owner, method: operation, original, wrapped });
        owner[operation] = wrapped;
      }
    }
  }

  registry.cryptoApi = {
    config: CONFIG,
    restore() {
      active = false;
      for (const [method, entry] of subtleOriginals) if (subtleProto[method] === entry.wrapped) subtleProto[method] = entry.original;
      if (originalGetRandomValues && cryptoProto.getRandomValues === wrappedGetRandomValues) cryptoProto.getRandomValues = originalGetRandomValues;
      for (const entry of cryptoJsOriginals.values()) {
        if (entry.owner[entry.method] === entry.wrapped) entry.owner[entry.method] = entry.original;
      }
      delete registry.cryptoApi;
    },
  };
  console.log('[spider-hook] cryptoApi installed; edit __spiderHooks.cryptoApi.config and call .restore() when done');
})();
