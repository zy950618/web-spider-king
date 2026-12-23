// Spider browser-hook profile: XHR/fetch signature header & query-param entry catcher with call-stack capture and restore.
(function () {
  'use strict';

  const CONFIG = {
    urlIncludes: ['/api/'],
    signHeaderIncludes: ['x-sign', 'x-signature', 'x-bogus', 'x-s', 'x-t', 'sign', 'signature', 'authorization'],
    signQueryParams: ['sign', 'sig', 'signature', 'x-bogus', 'mstoken', '_signature'],
    maxEvents: 50,
    captureStack: true,
    maxStackFrames: 8,
    capturePreview: false,
    previewLength: 24,
    breakOnHit: false,
  };

  const registry = window.__spiderHooks = window.__spiderHooks || {};
  if (registry.signEntry && registry.signEntry.restore) registry.signEntry.restore();

  const original = {
    open: window.XMLHttpRequest && XMLHttpRequest.prototype.open,
    setRequestHeader: window.XMLHttpRequest && XMLHttpRequest.prototype.setRequestHeader,
    send: window.XMLHttpRequest && XMLHttpRequest.prototype.send,
    fetch: window.fetch,
  };

  const xhrState = new WeakMap();
  const records = [];
  let active = true;

  function matchesAny(text, filters) {
    if (typeof text !== 'string') return false;
    if (!filters || filters.length === 0) return true;
    const lower = text.toLowerCase();
    return filters.some((item) => lower.includes(item.toLowerCase()));
  }

  function parseUrlInfo(rawUrl) {
    const text = typeof rawUrl === 'string' ? rawUrl : '';
    const matchedQueryParams = [];
    let cleanUrl = text.split(/[?#]/, 1)[0];
    try {
      if (typeof URL === 'function') {
        const base = typeof location !== 'undefined' && location.href ? location.href : 'https://spider.invalid/';
        const parsed = new URL(text, base);
        cleanUrl = parsed.origin === 'https://spider.invalid' ? parsed.pathname : parsed.origin + parsed.pathname;
        parsed.searchParams.forEach((val, key) => {
          if (matchesAny(key, CONFIG.signQueryParams)) {
            const item = { name: key, valueLength: val.length };
            if (CONFIG.capturePreview) item.preview = val.slice(0, CONFIG.previewLength);
            matchedQueryParams.push(item);
          }
        });
      }
    } catch (_) {}
    return { cleanUrl, matchedQueryParams };
  }

  function captureStackFrames() {
    if (!CONFIG.captureStack) return [];
    try {
      const raw = String(new Error().stack || '').split(/\r?\n/).slice(2);
      return raw.slice(0, CONFIG.maxStackFrames).map((line) => line.trim());
    } catch (_) {
      return [];
    }
  }

  function extractFetchHeaders(headersLike) {
    const matched = [];
    if (!headersLike) return matched;
    const pushIfMatched = (name, value) => {
      if (typeof name !== 'string') return;
      if (!matchesAny(name, CONFIG.signHeaderIncludes)) return;
      const strVal = typeof value === 'string' ? value : null;
      const entry = { name, valueLength: strVal === null ? null : strVal.length };
      if (CONFIG.capturePreview && strVal !== null) entry.preview = strVal.slice(0, CONFIG.previewLength);
      matched.push(entry);
    };
    try {
      if (typeof window.Headers === 'function' && headersLike instanceof window.Headers) {
        headersLike.forEach((value, name) => pushIfMatched(name, value));
      } else if (Array.isArray(headersLike)) {
        for (const pair of headersLike) {
          if (Array.isArray(pair) && pair.length >= 2) pushIfMatched(String(pair[0]), String(pair[1]));
        }
      } else if (typeof headersLike === 'object') {
        for (const key of Object.keys(headersLike)) pushIfMatched(key, headersLike[key]);
      }
    } catch (_) {}
    return matched;
  }

  function recordHit(entry) {
    if (!active || records.length >= CONFIG.maxEvents) return;
    const payload = Object.assign(Object.create(null), entry, {
      timestamp: Date.now(),
      stack: captureStackFrames(),
    });
    records.push(payload);
    try {
      console.log('[spider-sign-entry]', JSON.stringify(payload));
    } catch (_) {}
    if (CONFIG.breakOnHit) debugger;
  }

  function open(method, url) {
    const result = original.open.apply(this, arguments);
    xhrState.set(this, {
      method: typeof method === 'string' ? method : '?',
      rawUrl: typeof url === 'string' ? url : '',
      matchedHeaders: [],
    });
    return result;
  }

  function setRequestHeader(name, value) {
    const result = original.setRequestHeader.apply(this, arguments);
    if (!active) return result;
    const state = xhrState.get(this);
    if (state && typeof name === 'string' && matchesAny(name, CONFIG.signHeaderIncludes)) {
      const strVal = typeof value === 'string' ? value : null;
      const entry = { name, valueLength: strVal === null ? null : strVal.length };
      if (CONFIG.capturePreview && strVal !== null) entry.preview = strVal.slice(0, CONFIG.previewLength);
      state.matchedHeaders.push(entry);
      if (matchesAny(state.rawUrl, CONFIG.urlIncludes)) {
        const urlInfo = parseUrlInfo(state.rawUrl);
        recordHit({
          target: 'xhr',
          event: 'setRequestHeader',
          method: state.method,
          url: urlInfo.cleanUrl,
          matchedHeaders: [entry],
          matchedQueryParams: urlInfo.matchedQueryParams,
        });
      }
    }
    return result;
  }

  function send() {
    const result = original.send.apply(this, arguments);
    if (!active) return result;
    const state = xhrState.get(this);
    if (state && matchesAny(state.rawUrl, CONFIG.urlIncludes)) {
      const urlInfo = parseUrlInfo(state.rawUrl);
      if (state.matchedHeaders.length > 0 || urlInfo.matchedQueryParams.length > 0) {
        recordHit({
          target: 'xhr',
          event: 'send',
          method: state.method,
          url: urlInfo.cleanUrl,
          matchedHeaders: state.matchedHeaders.slice(),
          matchedQueryParams: urlInfo.matchedQueryParams,
        });
      }
    }
    return result;
  }

  function fetchHook(input, init) {
    const promise = original.fetch.apply(this, arguments);
    if (!active) return promise;
    try {
      const rawUrl = typeof input === 'string' ? input : (input && typeof input.url === 'string' ? input.url : '');
      if (matchesAny(rawUrl, CONFIG.urlIncludes)) {
        const urlInfo = parseUrlInfo(rawUrl);
        const method = (init && typeof init.method === 'string') ? init.method : (input && typeof input.method === 'string' ? input.method : 'GET');
        const matchedHeaders = extractFetchHeaders(init && init.headers ? init.headers : (input && input.headers));
        if (matchedHeaders.length > 0 || urlInfo.matchedQueryParams.length > 0) {
          recordHit({
            target: 'fetch',
            event: 'send',
            method,
            url: urlInfo.cleanUrl,
            matchedHeaders,
            matchedQueryParams: urlInfo.matchedQueryParams,
          });
        }
      }
    } catch (_) {}
    return promise;
  }

  if (original.open) XMLHttpRequest.prototype.open = open;
  if (original.setRequestHeader) XMLHttpRequest.prototype.setRequestHeader = setRequestHeader;
  if (original.send) XMLHttpRequest.prototype.send = send;
  if (typeof original.fetch === 'function') window.fetch = fetchHook;

  registry.signEntry = {
    config: CONFIG,
    getRecords() { return records.slice(); },
    clear() { records.length = 0; },
    restore() {
      active = false;
      if (original.open && XMLHttpRequest.prototype.open === open) XMLHttpRequest.prototype.open = original.open;
      if (original.setRequestHeader && XMLHttpRequest.prototype.setRequestHeader === setRequestHeader) XMLHttpRequest.prototype.setRequestHeader = original.setRequestHeader;
      if (original.send && XMLHttpRequest.prototype.send === send) XMLHttpRequest.prototype.send = original.send;
      if (original.fetch && window.fetch === fetchHook) window.fetch = original.fetch;
      delete registry.signEntry;
    },
  };

  console.log('[spider-hook] signEntry installed; inspect __spiderHooks.signEntry.getRecords() and call .restore() when done');
})();
