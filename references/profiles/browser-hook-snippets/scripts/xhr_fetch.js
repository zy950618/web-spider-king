// Spider browser-hook profile: filtered XHR/fetch observation with restore.
(function () {
  'use strict';

  const CONFIG = {
    urlIncludes: ['/api/'],
    headerIncludes: ['sign', 'token', 'auth'],
    maxEvents: 50,
    logStack: false,
    observeResponse: false,
    maxPending: 32,
    responseTimeoutMs: 30000,
  };
  const registry = window.__spiderHooks = window.__spiderHooks || {};
  if (registry.xhrFetch && registry.xhrFetch.restore) registry.xhrFetch.restore();

  const original = {
    open: XMLHttpRequest.prototype.open,
    send: XMLHttpRequest.prototype.send,
    setRequestHeader: XMLHttpRequest.prototype.setRequestHeader,
    fetch: window.fetch,
  };
  const xhrState = new WeakMap();
  const pending = new Map();
  const snapshots = new Map();
  const then = Promise.prototype.then;
  let responseSubscriptions = 0;
  function cleanup(xhr) {
    const entry = pending.get(xhr);
    if (!entry) return;
    pending.delete(xhr);
    clearTimeout(entry.timer);
    for (const type of ['load', 'error', 'abort', 'timeout', 'loadend']) xhr.removeEventListener(type, entry.listener);
  }
  function watch(xhr, state) {
    if (!active || pending.has(xhr) || !CONFIG.observeResponse || events >= CONFIG.maxEvents || pending.size >= CONFIG.maxPending) return;
    const entry = { timer: null, listener(event) {
      cleanup(xhr);
      try {
        const response = xhr.responseType === '' || xhr.responseType === 'text' ? xhr.responseText : xhr.response;
        emit('[spider-xhr-response]', { target: 'xhr', event: event.type, url: summarizeUrl(state.url), status: xhr.status, responseLength: sizeOf(response) });
      } catch (_) { emit('[spider-xhr-response]', { target: 'xhr', event: event.type, responseLength: null }); }
    } };
    pending.set(xhr, entry);
    try {
      for (const type of ['load', 'error', 'abort', 'timeout', 'loadend']) xhr.addEventListener(type, entry.listener);
      entry.timer = setTimeout(() => cleanup(xhr), CONFIG.responseTimeoutMs);
    } catch (_) { cleanup(xhr); }
  }
  let events = 0, active = true;

  function includesAny(value, filters) {
    if (typeof value !== 'string') return filters.length === 0;
    const text = value.toLowerCase();
    return filters.length === 0 || filters.some((item) => text.includes(item.toLowerCase()));
  }

  function allowUrl(url) {
    return includesAny(url, CONFIG.urlIncludes);
  }

  function summarizeUrl(value) {
    if (typeof value !== 'string') return '';
    const text = value;
    try {
      if (typeof URL === 'function') {
        const base = typeof location !== 'undefined' ? location.href : 'https://spider.invalid/';
        const parsed = new URL(text, base);
        return parsed.origin === 'https://spider.invalid' ? parsed.pathname : parsed.origin + parsed.pathname;
      }
    } catch (_) {}
    return text.split(/[?#]/, 1)[0];
  }

  function sizeOf(value) {
    if (value == null) return 0;
    if (typeof value === 'string') return value.length;
    // Intrinsic brand checks do not invoke Proxy traps or shadowed getters.
    for (const proto of [ArrayBuffer.prototype, Object.getPrototypeOf(Uint8Array.prototype), DataView.prototype]) {
      try { return Object.getOwnPropertyDescriptor(proto, 'byteLength').get.call(value); } catch (_) {}
    }
    return null;
  }

  function typeOf(value) { return value === null ? 'null' : typeof value; }

  function emit(label, meta) {
    if (!active || events >= CONFIG.maxEvents) return;
    events += 1;
    try {
      console.log(label, JSON.stringify(Object.assign(Object.create(null), meta)));
      if (CONFIG.logStack) console.trace(label + ' stack');
    } catch (_) {}
  }

  function open(method, url) {
    const result = original.open.apply(this, arguments);
    cleanup(this);
    xhrState.set(this, {
      method: typeof method === 'string' ? method : '?',
      url: typeof url === 'string' ? url : '',
      headers: [],
    });
    return result;
  }

  function setRequestHeader(name, value) {
    const result = original.setRequestHeader.apply(this, arguments);
    const state = xhrState.get(this);
    if (state && typeof name === 'string' && includesAny(name, CONFIG.headerIncludes)) {
      state.headers.push({ name, valueLength: typeof value === 'string' ? value.length : null });
    }
    return result;
  }

  function send(body) {
    const state = xhrState.get(this) || { method: '?', url: '' };
    if (allowUrl(state.url)) watch(this, state);
    let result;
    try { result = original.send.apply(this, arguments); } catch (error) { cleanup(this); throw error; }
    if (allowUrl(state.url)) emit('[spider-xhr-send]', {
      target: 'xhr', event: 'send', method: state.method, url: summarizeUrl(state.url),
      bodyType: typeOf(body), bodyLength: sizeOf(body),
    });
    // Opt-in listeners are removed on completion, exception, reopen and restore.
    return result;
  }

  function fetchHook(input, init) {
    const promise = original.fetch.apply(this, arguments);
    if (!active) return promise;
    const snapshot = snapshots.get(input);
    snapshots.delete(input);
    const url = typeof input === 'string' ? input : snapshot ? snapshot.url : '';
    if (allowUrl(url)) {
      emit('[spider-fetch-send]', {
        target: 'fetch', event: 'send', url: summarizeUrl(url),
        method: snapshot ? snapshot.method : '?', bodyType: snapshot ? snapshot.bodyType : 'unknown', bodyLength: snapshot ? snapshot.bodyLength : null,
        headerCount: snapshot ? snapshot.headerCount : null,
      });
      // Explicitly non-transparent: marks rejections handled and adds microtasks.
      // Lifetime subscription budget also bounds never-settling promises.
      if (CONFIG.observeResponse && responseSubscriptions < CONFIG.maxPending && events < CONFIG.maxEvents) {
        responseSubscriptions++;
        try { then.call(promise, response => {
          if (!active) return;
          try { emit('[spider-fetch-response]', { target: 'fetch', event: 'response', url: summarizeUrl(url), status: response.status, responseType: response.type }); } catch (_) {}
        }, () => { emit('[spider-fetch-response]', { target: 'fetch', event: 'rejected', url: summarizeUrl(url) }); }); } catch (_) {}
      }
    }
    return promise;
  }

  XMLHttpRequest.prototype.open = open;
  XMLHttpRequest.prototype.setRequestHeader = setRequestHeader;
  XMLHttpRequest.prototype.send = send;
  window.fetch = fetchHook;

  registry.xhrFetch = {
    config: CONFIG,
    // Caller-owned metadata only; never reads Request/init. Consumed once by input identity.
    setFetchSnapshot(input, snapshot) {
      if (snapshots.size >= CONFIG.maxPending) throw new RangeError('snapshot budget exhausted');
      const { url, method, bodyType, bodyLength, headerCount } = snapshot;
      snapshots.set(input, { url: typeof url === 'string' ? url : '', method: typeof method === 'string' ? method : '?', bodyType: typeof bodyType === 'string' ? bodyType : 'unknown', bodyLength: typeof bodyLength === 'number' ? bodyLength : null, headerCount: typeof headerCount === 'number' ? headerCount : null });
    },
    get pendingListeners() { return pending.size; },
    restore() {
      active = false;
      for (const xhr of pending.keys()) cleanup(xhr);
      snapshots.clear();
      if (XMLHttpRequest.prototype.open === open) XMLHttpRequest.prototype.open = original.open;
      if (XMLHttpRequest.prototype.send === send) XMLHttpRequest.prototype.send = original.send;
      if (XMLHttpRequest.prototype.setRequestHeader === setRequestHeader) XMLHttpRequest.prototype.setRequestHeader = original.setRequestHeader;
      if (window.fetch === fetchHook) window.fetch = original.fetch;
      delete registry.xhrFetch;
    },
  };
  console.log('[spider-hook] xhrFetch installed; observeResponse opt-in adds listeners/reactions; response metadata only, no body consumption');
})();
