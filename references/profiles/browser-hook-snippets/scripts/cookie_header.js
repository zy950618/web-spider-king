// Spider browser-hook profile: filtered cookie/header observation with request binding.
(function () {
  'use strict';

  const CONFIG = {
    cookieNameIncludes: ['token', 'auth', 'session', 'sign', 'acw'],
    headerNameIncludes: ['authorization', 'sign', 'token'],
    urlIncludes: ['/api/'],
    maxEvents: 50,
    logStack: false,
  };
  const registry = window.__spiderHooks = window.__spiderHooks || {};
  if (registry.cookieHeader && registry.cookieHeader.restore) registry.cookieHeader.restore();
  let cookieOwner = document;
  while (cookieOwner && !Object.prototype.hasOwnProperty.call(cookieOwner, 'cookie')) cookieOwner = Object.getPrototypeOf(cookieOwner);
  const cookieDescriptor = cookieOwner && Object.getOwnPropertyDescriptor(cookieOwner, 'cookie');
  let wrappedCookie;
  const original = {
    open: XMLHttpRequest.prototype.open,
    setRequestHeader: XMLHttpRequest.prototype.setRequestHeader,
    fetch: window.fetch,
  };
  const xhrState = new WeakMap();
  const snapshots = new Map();
  let events = 0, active = true;

  function includesAny(value, filters) {
    if (typeof value !== 'string') return false;
    const text = value.toLowerCase();
    return filters.length === 0 || filters.some((item) => text.includes(item.toLowerCase()));
  }

  function summarizeUrl(value) {
    const text = String(value || '');
    try {
      if (typeof URL === 'function') {
        const base = typeof location !== 'undefined' ? location.href : 'https://spider.invalid/';
        const parsed = new URL(text, base);
        return parsed.origin === 'https://spider.invalid' ? parsed.pathname : parsed.origin + parsed.pathname;
      }
    } catch (_) {}
    return text.split(/[?#]/, 1)[0];
  }

  function emit(label, meta) {
    if (!active || events >= CONFIG.maxEvents) return;
    events += 1;
    try {
      console.log(label, JSON.stringify(Object.assign(Object.create(null), meta)));
      if (CONFIG.logStack) console.trace(label + ' stack');
    } catch (_) {}
  }

  if (cookieDescriptor && cookieDescriptor.configurable && cookieDescriptor.get && cookieDescriptor.set) {
    wrappedCookie = {
      ...cookieDescriptor,
      get() { return cookieDescriptor.get.call(this); },
      set(value) {
        const result = cookieDescriptor.set.call(this, value);
        if (typeof value === 'string') {
          const pair = value.split(';', 1)[0], separator = pair.indexOf('=');
          const name = (separator === -1 ? pair : pair.slice(0, separator)).trim();
          if (includesAny(name, CONFIG.cookieNameIncludes)) emit('[spider-cookie-set]', { name, valueLength: separator === -1 ? 0 : pair.length - separator - 1 });
        }
        return result;
      },
    };
    Object.defineProperty(cookieOwner, 'cookie', wrappedCookie);
  }

  function open(method, url) {
    const result = original.open.apply(this, arguments);
    xhrState.set(this, { method: typeof method === 'string' ? method : '?', url: typeof url === 'string' ? url : '' });
    return result;
  }

  function setRequestHeader(name, value) {
    const result = original.setRequestHeader.apply(this, arguments);
    const state = xhrState.get(this) || { method: '?', url: '' };
    if (includesAny(state.url, CONFIG.urlIncludes) && includesAny(name, CONFIG.headerNameIncludes)) {
      emit('[spider-xhr-header]', { target: 'xhr', event: 'setRequestHeader', method: state.method, url: summarizeUrl(state.url), name, valueLength: typeof value === 'string' ? value.length : null });
    }
    return result;
  }

  function fetchHook(input, init) {
    const promise = original.fetch.apply(this, arguments);
    const snapshot = snapshots.get(input);
    snapshots.delete(input);
    if (active && snapshot && includesAny(snapshot.url, CONFIG.urlIncludes)) {
      for (const header of snapshot.headers) if (includesAny(header.name, CONFIG.headerNameIncludes)) {
        emit('[spider-fetch-header]', { target: 'fetch', event: 'header', url: summarizeUrl(snapshot.url), method: snapshot.method, name: header.name, valueLength: header.valueLength });
      }
    }
    return promise;
  }

  XMLHttpRequest.prototype.open = open;
  XMLHttpRequest.prototype.setRequestHeader = setRequestHeader;
  window.fetch = fetchHook;

  registry.cookieHeader = {
    config: CONFIG,
    // Explicit caller-owned snapshot: getters here are the caller's responsibility.
    setFetchSnapshot(input, snapshot) {
      if (snapshots.size >= CONFIG.maxEvents) throw new RangeError('snapshot budget exhausted');
      const { url, method, headers } = snapshot;
      const copied = [];
      for (const header of headers) {
        if (copied.length >= CONFIG.maxEvents) break;
        const { name, valueLength } = header;
        if (typeof name === 'string') copied.push({ name, valueLength: typeof valueLength === 'number' ? valueLength : null });
      }
      snapshots.set(input, { url: typeof url === 'string' ? url : '', method: typeof method === 'string' ? method : '?', headers: copied });
    },
    restore() {
      active = false;
      snapshots.clear();
      const current = cookieOwner && Object.getOwnPropertyDescriptor(cookieOwner, 'cookie');
      if (wrappedCookie && current && current.get === wrappedCookie.get && current.set === wrappedCookie.set) Object.defineProperty(cookieOwner, 'cookie', cookieDescriptor);
      if (XMLHttpRequest.prototype.open === open) XMLHttpRequest.prototype.open = original.open;
      if (XMLHttpRequest.prototype.setRequestHeader === setRequestHeader) XMLHttpRequest.prototype.setRequestHeader = original.setRequestHeader;
      if (window.fetch === fetchHook) window.fetch = original.fetch;
      delete registry.cookieHeader;
    },
  };
  console.log('[spider-hook] cookieHeader installed; edit __spiderHooks.cookieHeader.config and call .restore() when done');
})();
