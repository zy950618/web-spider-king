// Explicit WebCrypto dependency. Never return zero digests, fake keys or true verification.
(function () {
    'use strict';
    const host = typeof window === 'object' ? window : globalThis;
    // A harness may inject a real provider before loading this module. Do not use
    // target-supplied providers as an oracle; establish their provenance separately.
    const provider = globalThis.__webSpiderCryptoProvider || host.crypto;
    if (provider && provider.subtle && typeof provider.getRandomValues === 'function') {
        host.crypto = provider;
        return;
    }
    function unsupported(name) {
        const error = new Error('Real WebCrypto provider required: ' + name);
        error.name = 'NotSupportedError';
        return error;
    }
    const subtle = {};
    for (const name of ['digest', 'encrypt', 'decrypt', 'sign', 'verify',
        'generateKey', 'importKey', 'exportKey', 'deriveKey', 'deriveBits',
        'wrapKey', 'unwrapKey']) {
        subtle[name] = function () { return Promise.reject(unsupported(name)); };
    }
    host.crypto = {
        subtle,
        getRandomValues() { throw unsupported('getRandomValues'); },
        randomUUID() { throw unsupported('randomUUID'); }
    };
})();
