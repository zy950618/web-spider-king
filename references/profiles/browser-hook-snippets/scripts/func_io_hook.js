// Spider browser-hook profile: generic crypto/signer function input/output tracer with restore.
(function () {
  'use strict';

  const CONFIG = {
    maxEvents: 100,
    captureValues: false,
    maxValueChars: 128,
    captureStack: false,
    maxStackFrames: 6,
    observeAsync: false,
    breakOnMatch: null,
  };

  const registry = window.__spiderHooks = window.__spiderHooks || {};
  if (registry.funcIO && registry.funcIO.restore) registry.funcIO.restore();

  const records = [];
  const attachments = new Map();
  const then = Promise.prototype.then;
  let nextId = 1;
  let active = true;

  function summarize(value) {
    if (value === null) return { type: 'null', length: 0 };
    if (value === undefined) return { type: 'undefined', length: 0 };
    const t = typeof value;
    if (t === 'string') {
      const info = { type: 'string', length: value.length };
      if (CONFIG.captureValues) info.preview = value.slice(0, CONFIG.maxValueChars);
      return info;
    }
    if (t === 'number' || t === 'boolean') {
      const info = { type: t };
      if (CONFIG.captureValues) info.value = value;
      return info;
    }
    if (t === 'function') return { type: 'function', name: value.name || '' };
    if (Array.isArray(value)) return { type: 'array', length: value.length };
    for (const proto of [ArrayBuffer.prototype, Object.getPrototypeOf(Uint8Array.prototype), DataView.prototype]) {
      try {
        const byteLength = Object.getOwnPropertyDescriptor(proto, 'byteLength').get.call(value);
        return { type: 'bytes', length: byteLength };
      } catch (_) {}
    }
    return { type: 'object' };
  }

  function captureStack() {
    if (!CONFIG.captureStack) return [];
    try {
      return String(new Error().stack || '').split(/\r?\n/).slice(2, 2 + CONFIG.maxStackFrames).map((s) => s.trim());
    } catch (_) {
      return [];
    }
  }

  function emit(record) {
    if (!active || records.length >= CONFIG.maxEvents) return;
    records.push(record);
    try {
      console.log('[spider-func-io]', JSON.stringify(record));
    } catch (_) {}
  }

  function wrap(fn, label, options) {
    if (typeof fn !== 'function') throw new TypeError('wrap requires a function');
    const opts = options || {};
    const fnLabel = label || fn.name || 'anonymous';

    const wrapped = function () {
      const started = Date.now();
      const argSummaries = [];
      for (let i = 0; i < arguments.length; i += 1) argSummaries.push(summarize(arguments[i]));
      if (typeof CONFIG.breakOnMatch === 'function') {
        try { if (CONFIG.breakOnMatch(fnLabel, arguments)) debugger; } catch (_) {}
      }
      let result;
      let failed = false;
      let errorName = null;
      try {
        if (new.target) {
          result = Reflect.construct(fn, arguments, new.target);
        } else {
          result = Reflect.apply(fn, this, arguments);
        }
      } catch (err) {
        failed = true;
        errorName = err && err.name ? String(err.name) : 'Error';
        emit({
          label: fnLabel,
          status: 'threw',
          errorName,
          args: argSummaries,
          durationMs: Date.now() - started,
          stack: captureStack(),
        });
        throw err;
      }

      const entry = {
        label: fnLabel,
        status: 'ok',
        args: argSummaries,
        result: summarize(result),
        durationMs: Date.now() - started,
        stack: captureStack(),
      };
      emit(entry);

      if (!failed && (opts.observeAsync || CONFIG.observeAsync) && result && typeof result.then === 'function') {
        try {
          then.call(
            result,
            (resolved) => emit({ label: fnLabel, status: 'resolved', result: summarize(resolved), durationMs: Date.now() - started }),
            (rejected) => emit({ label: fnLabel, status: 'rejected', errorName: rejected && rejected.name ? String(rejected.name) : 'Error', durationMs: Date.now() - started }),
          );
        } catch (_) {}
      }
      return result;
    };

    try {
      Object.defineProperty(wrapped, 'name', { value: fn.name || fnLabel, configurable: true });
      Object.defineProperty(wrapped, 'length', { value: fn.length, configurable: true });
    } catch (_) {}
    return wrapped;
  }

  function attach(owner, methodName, options) {
    if (!owner || (typeof owner !== 'object' && typeof owner !== 'function')) {
      throw new TypeError('attach requires a target object');
    }
    const original = owner[methodName];
    if (typeof original !== 'function') {
      throw new TypeError(`Property ${String(methodName)} is not a function`);
    }
    const id = nextId++;
    const label = (options && options.label) || String(methodName);
    const wrapped = wrap(original, label, options);
    owner[methodName] = wrapped;
    attachments.set(id, { owner, methodName, original, wrapped, label });
    return id;
  }

  function detach(id) {
    const item = attachments.get(id);
    if (!item) return false;
    if (item.owner[item.methodName] === item.wrapped) {
      item.owner[item.methodName] = item.original;
    }
    attachments.delete(id);
    return true;
  }

  registry.funcIO = {
    config: CONFIG,
    wrap,
    attach,
    detach,
    getRecords() { return records.slice(); },
    clear() { records.length = 0; },
    restore() {
      active = false;
      for (const id of Array.from(attachments.keys())) detach(id);
      delete registry.funcIO;
    },
  };

  console.log('[spider-hook] funcIO installed; call __spiderHooks.funcIO.attach(obj, "method") and .restore() when done');
})();
