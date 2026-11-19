// Spider browser-hook profile: filtered Storage writes/removals with restore.
(function () {
  'use strict';

  const CONFIG = { keyIncludes: ['token', 'auth', 'sign', 'session'], logReads: false, logStack: false, maxEvents: 50 };
  const registry = window.__spiderHooks = window.__spiderHooks || {};
  if (registry.storage && registry.storage.restore) registry.storage.restore();
  const proto = window.Storage && Storage.prototype;
  if (!proto) return;
  const original = { setItem: proto.setItem, getItem: proto.getItem, removeItem: proto.removeItem };
  let events = 0, active = true;

  function matches(key) {
    if (typeof key !== 'string') return false;
    const text = key.toLowerCase();
    return CONFIG.keyIncludes.length === 0 || CONFIG.keyIncludes.some((item) => text.includes(item.toLowerCase()));
  }

  function storageName(storage) {
    try { if (storage === window.localStorage) return 'localStorage'; } catch (_) {}
    try { if (storage === window.sessionStorage) return 'sessionStorage'; } catch (_) {}
    return 'storage';
  }

  function emit(event, storage, key, value) {
    if (!active || events >= CONFIG.maxEvents || !matches(key)) return;
    events += 1;
    try {
      console.log('[spider-storage]', JSON.stringify(Object.assign(Object.create(null), { target: storageName(storage), event, key, valueLength: typeof value === 'string' ? value.length : null })));
      if (CONFIG.logStack && event !== 'get') console.trace('[spider-storage] stack');
    } catch (_) {}
  }

  function setItem(key, value) { const result = original.setItem.apply(this, arguments); emit('set', this, key, value); return result; }
  function getItem(key) { const value = original.getItem.apply(this, arguments); if (CONFIG.logReads) emit('get', this, key, value); return value; }
  function removeItem(key) { const result = original.removeItem.apply(this, arguments); emit('remove', this, key, null); return result; }

  proto.setItem = setItem;
  proto.getItem = getItem;
  proto.removeItem = removeItem;
  registry.storage = {
    config: CONFIG,
    restore() {
      active = false;
      if (proto.setItem === setItem) proto.setItem = original.setItem;
      if (proto.getItem === getItem) proto.getItem = original.getItem;
      if (proto.removeItem === removeItem) proto.removeItem = original.removeItem;
      delete registry.storage;
    },
  };
  console.log('[spider-hook] storage installed; edit __spiderHooks.storage.config and call .restore() when done');
})();
