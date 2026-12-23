#!/usr/bin/env node
/**
 * Proxy-based missing host property / prototype chain / native Function.prototype.toString
 * auto-probing and minimal patch generator for local JS reverse engineering.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const KNOWN_DEFAULTS = Object.freeze({
  'navigator.userAgent': '"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"',
  'navigator.platform': '"Win32"',
  'navigator.language': '"zh-CN"',
  'navigator.languages': 'Object.freeze(["zh-CN", "zh", "en"])',
  'navigator.webdriver': 'false',
  'navigator.hardwareConcurrency': '8',
  'navigator.deviceMemory': '8',
  'navigator.maxTouchPoints': '0',
  'navigator.cookieEnabled': 'true',
  'navigator.vendor': '"Google Inc."',
  'navigator.plugins': 'Object.setPrototypeOf({ length: 0, item() { return null; }, namedItem() { return null; } }, PluginArray.prototype)',
  'navigator.mimeTypes': 'Object.setPrototypeOf({ length: 0, item() { return null; }, namedItem() { return null; } }, MimeTypeArray.prototype)',
  'navigator.sendBeacon': 'maskNative(function sendBeacon() { return true; }, "sendBeacon", 2)',
  'document.cookie': '""',
  'document.readyState': '"complete"',
  'document.referrer': '""',
  'document.title': '""',
  'document.domain': '"localhost"',
  'document.hidden': 'false',
  'document.visibilityState': '"visible"',
  'document.createElement': 'maskNative(function createElement(tag) { return { tagName: String(tag || "").toUpperCase(), style: {}, setAttribute() {}, getAttribute() { return null; }, getContext() { return null; } }; }, "createElement", 1)',
  'document.getElementById': 'maskNative(function getElementById() { return null; }, "getElementById", 1)',
  'document.querySelector': 'maskNative(function querySelector() { return null; }, "querySelector", 1)',
  'location.href': '"https://localhost/"',
  'location.protocol': '"https:"',
  'location.host': '"localhost"',
  'location.hostname': '"localhost"',
  'location.port': '""',
  'location.pathname': '"/"',
  'location.search': '""',
  'location.hash': '""',
  'location.origin': '"https://localhost"',
  'screen.width': '1920',
  'screen.height': '1080',
  'screen.availWidth': '1920',
  'screen.availHeight': '1040',
  'screen.colorDepth': '24',
  'screen.pixelDepth': '24',
  'history.length': '1',
  'history.state': 'null',
  'performance.now': 'maskNative(function now() { return Date.now(); }, "now", 0)',
  'window.devicePixelRatio': '1',
  'window.innerWidth': '1920',
  'window.innerHeight': '960',
  'window.outerWidth': '1920',
  'window.outerHeight': '1040',
  'window.chrome': '{ runtime: {}, app: { isInstalled: false } }',
});

const ROOT_PROTO_MAP = Object.freeze({
  window: 'Window',
  document: 'HTMLDocument',
  navigator: 'Navigator',
  location: 'Location',
  screen: 'Screen',
  history: 'History',
  performance: 'Performance',
});

/**
 * Build a WeakMap-backed Function.prototype.toString cloak that does NOT attach
 * any own Symbol or string property onto masked functions.
 */
export function createNativeStealthKit(targetGlobal = globalThis) {
  const resolvedGlobal = vm.isContext(targetGlobal)
    ? vm.runInContext('globalThis', targetGlobal)
    : (targetGlobal || globalThis);
  const FnCtor = resolvedGlobal.Function || globalThis.Function;
  const ObjCtor = resolvedGlobal.Object || globalThis.Object;
  const TypeErrCtor = resolvedGlobal.TypeError || globalThis.TypeError;
  const FnProto = FnCtor.prototype;
  const originalToString = FnProto.toString;
  const originalDescriptor = ObjCtor.getOwnPropertyDescriptor(FnProto, 'toString');
  const nativeMap = new WeakMap();
  let installed = false;

  const cloakedToString = function toString() {
    if (typeof this === 'function' && nativeMap.has(this)) {
      return nativeMap.get(this);
    }
    return originalToString.call(this);
  };
  nativeMap.set(cloakedToString, 'function toString() { [native code] }');

  function install() {
    if (installed) return;
    Object.defineProperty(FnProto, 'toString', {
      value: cloakedToString,
      writable: true,
      enumerable: false,
      configurable: true,
    });
    installed = true;
  }

  function restore() {
    if (!installed) return;
    if (originalDescriptor) {
      Object.defineProperty(FnProto, 'toString', originalDescriptor);
    }
    installed = false;
  }

  function maskNativeFunction(fn, name, length) {
    if (typeof fn !== 'function') return fn;
    const fnName = typeof name === 'string' ? name : (fn.name || '');
    Object.defineProperty(fn, 'name', {
      value: fnName,
      writable: false,
      enumerable: false,
      configurable: true,
    });
    if (typeof length === 'number') {
      Object.defineProperty(fn, 'length', {
        value: length,
        writable: false,
        enumerable: false,
        configurable: true,
      });
    }
    nativeMap.set(fn, `function ${fnName}() { [native code] }`);
    return fn;
  }

  function defineNativeGetter(target, prop, getter, setter, options = {}) {
    const enumerable = options.enumerable !== undefined ? options.enumerable : true;
    const configurable = options.configurable !== undefined ? options.configurable : true;
    const descriptor = { enumerable, configurable };
    if (typeof getter === 'function') {
      maskNativeFunction(getter, `get ${prop}`, 0);
      descriptor.get = getter;
    }
    if (typeof setter === 'function') {
      maskNativeFunction(setter, `set ${prop}`, 1);
      descriptor.set = setter;
    }
    Object.defineProperty(target, prop, descriptor);
    return descriptor;
  }

  function createNativeInterface(ctorName, protoProps = {}, parentProto = ObjCtor.prototype) {
    const Ctor = maskNativeFunction(function () {
      throw new TypeErrCtor('Illegal constructor');
    }, ctorName, 0);
    Object.setPrototypeOf(Ctor.prototype, parentProto);
    Object.defineProperty(Ctor.prototype, Symbol.toStringTag, {
      value: ctorName,
      writable: false,
      enumerable: false,
      configurable: true,
    });
    for (const [key, spec] of Object.entries(protoProps)) {
      if (spec && typeof spec === 'object' && ('get' in spec || 'set' in spec)) {
        defineNativeGetter(Ctor.prototype, key, spec.get, spec.set, spec);
      } else if (typeof spec === 'function') {
        maskNativeFunction(spec, key, spec.length);
        Object.defineProperty(Ctor.prototype, key, {
          value: spec,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      } else {
        Object.defineProperty(Ctor.prototype, key, {
          value: spec,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
    }
    const instance = Object.create(Ctor.prototype);
    return { Ctor, instance };
  }

  function auditStealth(fn, expectedName) {
    const issues = [];
    const expected = `function ${expectedName}() { [native code] }`;
    const actual = FnProto.toString.call(fn);
    if (actual !== expected) {
      issues.push({ kind: 'toString-mismatch', expected, actual });
    }
    if (Object.getOwnPropertySymbols(fn).length > 0) {
      issues.push({ kind: 'own-symbol-leak', symbols: Object.getOwnPropertySymbols(fn).map(String) });
    }
    if (fn.name !== expectedName) {
      issues.push({ kind: 'name-mismatch', expected: expectedName, actual: fn.name });
    }
    return { ok: issues.length === 0, issues };
  }

  return {
    install,
    restore,
    maskNativeFunction,
    defineNativeGetter,
    createNativeInterface,
    auditStealth,
  };
}

/**
 * Run a target script inside an isolated vm context with recursive Proxy probing
 * for missing host properties, prototype/descriptor checks, and toString checks.
 */
export function probeTargetCode(targetCode, options = {}) {
  const timeout = options.timeout ?? 5000;
  const seedGlobals = options.seedGlobals || {};
  const roots = options.roots || ['navigator', 'document', 'location', 'screen', 'history', 'performance'];

  const context = vm.createContext(Object.create(null), {
    name: 'spider-auto-probe',
    codeGeneration: { strings: true, wasm: false },
  });

  const harness = String.raw`
  (function () {
    'use strict';
    const missingReads = Object.create(null);
    const prototypeChecks = [];
    const descriptorChecks = [];
    const toStringChecks = [];
    const proxyCache = new WeakMap();
    const skipProps = new Set([
      'constructor', 'prototype', '__proto__', 'toJSON', 'valueOf',
      'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable', 'then',
    ]);

    const origToString = Function.prototype.toString;
    Object.defineProperty(Function.prototype, 'toString', {
      value: function toString() {
        const res = origToString.call(this);
        const fnName = (this && typeof this.name === 'string') ? this.name : '';
        toStringChecks.push({ name: fnName, nativeLike: /\[native code\]/.test(res) });
        return res;
      },
      writable: true,
      enumerable: false,
      configurable: true,
    });

    function recordMissing(path) {
      missingReads[path] = (missingReads[path] || 0) + 1;
    }

    function wrap(target, prefix, depth) {
      if (depth > 6 || !target || (typeof target !== 'object' && typeof target !== 'function')) return target;
      if (proxyCache.has(target)) return proxyCache.get(target);
      const proxy = new Proxy(target, {
        get(obj, prop, receiver) {
          if (typeof prop === 'symbol' || skipProps.has(prop)) {
            return Reflect.get(obj, prop, receiver);
          }
          const chain = prefix + '.' + String(prop);
          const value = Reflect.get(obj, prop, receiver);
          if (value === undefined) {
            recordMissing(chain);
            return undefined;
          }
          if (typeof value === 'object' && value !== null) {
            return wrap(value, chain, depth + 1);
          }
          return value;
        },
        getPrototypeOf(obj) {
          prototypeChecks.push({ path: prefix, trap: 'getPrototypeOf' });
          return Reflect.getPrototypeOf(obj);
        },
        getOwnPropertyDescriptor(obj, prop) {
          if (typeof prop === 'string') {
            descriptorChecks.push({ path: prefix + '.' + prop, trap: 'getOwnPropertyDescriptor' });
          }
          return Reflect.getOwnPropertyDescriptor(obj, prop);
        },
        has(obj, prop) {
          if (typeof prop === 'string' && !(prop in obj)) {
            recordMissing(prefix + '.' + prop);
          }
          return Reflect.has(obj, prop);
        },
      });
      proxyCache.set(target, proxy);
      return proxy;
    }

    globalThis.__probeState__ = {
      missingReads,
      prototypeChecks,
      descriptorChecks,
      toStringChecks,
      wrap,
    };
    globalThis.console = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
  })();
  `;

  vm.runInContext(harness, context, { timeout });

  // Install watched root objects + window proxy
  const initRootsScript = `
    (function () {
      const state = globalThis.__probeState__;
      const seeds = ${JSON.stringify(seedGlobals)};
      const rootNames = ${JSON.stringify(roots)};
      const winTarget = Object.assign(Object.create(null), seeds.window || {});
      for (const name of rootNames) {
        const base = Object.assign({}, seeds[name] || {});
        const watched = state.wrap(base, name, 0);
        globalThis[name] = watched;
        winTarget[name] = watched;
      }
      globalThis.window = state.wrap(winTarget, 'window', 0);
      globalThis.self = globalThis.window;
    })();
  `;
  vm.runInContext(initRootsScript, context, { timeout });

  let executionError = null;
  try {
    vm.runInContext(targetCode, context, { timeout, filename: options.filename || 'probe-target.js' });
  } catch (err) {
    executionError = { name: err?.name || 'Error', message: String(err?.message || err) };
  }

  const raw = JSON.parse(vm.runInContext(
    'JSON.stringify({ missingReads: __probeState__.missingReads, prototypeChecks: __probeState__.prototypeChecks, descriptorChecks: __probeState__.descriptorChecks, toStringChecks: __probeState__.toStringChecks })',
    context,
    { timeout },
  ));

  const missingPaths = Object.keys(raw.missingReads).sort();
  return {
    ok: executionError === null,
    error: executionError,
    missingPaths,
    missingCounts: raw.missingReads,
    prototypeChecks: raw.prototypeChecks,
    descriptorChecks: raw.descriptorChecks,
    toStringChecks: raw.toStringChecks,
  };
}

/**
 * Generate a minimal, self-contained JS patch script covering ONLY the probed
 * missing paths, prototype chains, and WeakMap-based Function.prototype.toString cloak.
 */
export function generateMinimalPatch(probeReport, options = {}) {
  const missingPaths = Array.from(new Set(probeReport.missingPaths || [])).sort();
  const protoRoots = new Set((probeReport.prototypeChecks || []).map((item) => item.path.split('.')[0]));
  const descPaths = new Set((probeReport.descriptorChecks || []).map((item) => item.path));
  const needsToStringCloak = Boolean(
    options.forceToStringCloak ||
    (probeReport.toStringChecks && probeReport.toStringChecks.length > 0) ||
    missingPaths.some((p) => (KNOWN_DEFAULTS[p] || '').includes('maskNative')),
  );

  const byRoot = new Map();
  for (const fullPath of missingPaths) {
    const parts = fullPath.split('.');
    if (parts.length < 2) continue;
    const root = parts[0];
    const rest = parts.slice(1).join('.');
    if (!byRoot.has(root)) byRoot.set(root, []);
    byRoot.get(root).push({ fullPath, prop: rest });
  }

  // Also include roots that had prototype checks even if no missing property reads
  for (const root of protoRoots) {
    if (ROOT_PROTO_MAP[root] && !byRoot.has(root)) {
      byRoot.set(root, []);
    }
  }

  const lines = [];
  lines.push('// Auto-generated minimal browser environment patch');
  lines.push('(function () {');
  lines.push('  "use strict";');

  if (needsToStringCloak) {
    lines.push('  const __origToString = Function.prototype.toString;');
    lines.push('  const __nativeMap = new WeakMap();');
    lines.push('  const __cloakedToString = function toString() {');
    lines.push('    return typeof this === "function" && __nativeMap.has(this) ? __nativeMap.get(this) : __origToString.call(this);');
    lines.push('  };');
    lines.push('  __nativeMap.set(__cloakedToString, "function toString() { [native code] }");');
    lines.push('  Object.defineProperty(Function.prototype, "toString", { value: __cloakedToString, writable: true, enumerable: false, configurable: true });');
    lines.push('  function maskNative(fn, name, len) {');
    lines.push('    Object.defineProperty(fn, "name", { value: name, writable: false, enumerable: false, configurable: true });');
    lines.push('    if (typeof len === "number") Object.defineProperty(fn, "length", { value: len, writable: false, enumerable: false, configurable: true });');
    lines.push('    __nativeMap.set(fn, `function ${name}() { [native code] }`);');
    lines.push('    return fn;');
    lines.push('  }');
  }

  // Ensure helper constructors for plugins/mimeTypes if referenced
  if (missingPaths.includes('navigator.plugins')) {
    lines.push('  function PluginArray() { throw new TypeError("Illegal constructor"); }');
    lines.push('  Object.defineProperty(PluginArray.prototype, Symbol.toStringTag, { value: "PluginArray", configurable: true });');
  }
  if (missingPaths.includes('navigator.mimeTypes')) {
    lines.push('  function MimeTypeArray() { throw new TypeError("Illegal constructor"); }');
    lines.push('  Object.defineProperty(MimeTypeArray.prototype, Symbol.toStringTag, { value: "MimeTypeArray", configurable: true });');
  }

  for (const [root, entries] of byRoot.entries()) {
    const ctorName = ROOT_PROTO_MAP[root];
    if (root === 'window') {
      lines.push('  globalThis.window = globalThis.window || globalThis;');
      for (const { fullPath, prop } of entries) {
        if (prop.includes('.')) continue;
        const expr = KNOWN_DEFAULTS[fullPath] || 'undefined';
        lines.push(`  if (typeof globalThis.window[${JSON.stringify(prop)}] === "undefined") {`);
        lines.push(`    Object.defineProperty(globalThis.window, ${JSON.stringify(prop)}, { value: ${expr}, writable: true, enumerable: true, configurable: true });`);
        lines.push('  }');
      }
      continue;
    }

    if (ctorName && (protoRoots.has(root) || entries.length > 0)) {
      lines.push(`  function ${ctorName}() { throw new TypeError("Illegal constructor"); }`);
      if (needsToStringCloak) {
        lines.push(`  maskNative(${ctorName}, ${JSON.stringify(ctorName)}, 0);`);
      }
      lines.push(`  Object.defineProperty(${ctorName}.prototype, Symbol.toStringTag, { value: ${JSON.stringify(ctorName)}, configurable: true });`);
      lines.push(`  globalThis.${ctorName} = ${ctorName};`);
      lines.push(`  const __${root} = Object.create(${ctorName}.prototype);`);
    } else {
      lines.push(`  const __${root} = {};`);
    }

    for (const { fullPath, prop } of entries) {
      if (prop.includes('.')) continue;
      const expr = KNOWN_DEFAULTS[fullPath] || 'null';
      const isAccessor = descPaths.has(fullPath) && !expr.includes('maskNative(');
      if (ctorName && isAccessor) {
        const getterName = `get ${prop}`;
        if (needsToStringCloak) {
          lines.push(`  const __get_${root}_${prop} = maskNative(function () { return ${expr}; }, ${JSON.stringify(getterName)}, 0);`);
        } else {
          lines.push(`  const __get_${root}_${prop} = function () { return ${expr}; };`);
        }
        lines.push(`  Object.defineProperty(${ctorName}.prototype, ${JSON.stringify(prop)}, { get: __get_${root}_${prop}, enumerable: true, configurable: true });`);
      } else {
        lines.push(`  Object.defineProperty(__${root}, ${JSON.stringify(prop)}, { value: ${expr}, writable: true, enumerable: true, configurable: true });`);
      }
    }

    lines.push(`  Object.defineProperty(globalThis, ${JSON.stringify(root)}, { value: __${root}, writable: true, enumerable: true, configurable: true });`);
    lines.push(`  if (globalThis.window && globalThis.window !== globalThis) globalThis.window[${JSON.stringify(root)}] = __${root};`);
  }

  lines.push('})();');
  return lines.join('\n') + '\n';
}

function main() {
  const args = process.argv.slice(2);
  let targetFile = null;
  let outFile = null;
  let jsonOnly = false;
  let confirmed = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--out' && i + 1 < args.length) outFile = args[++i];
    else if (arg === '--json') jsonOnly = true;
    else if (arg === '--external-sandbox-confirmed') confirmed = true;
    else if (!targetFile) targetFile = arg;
  }

  if (!targetFile) {
    console.error('Usage: node auto-probe-and-patch.js --external-sandbox-confirmed <target.js> [--out patch.js] [--json]');
    process.exit(1);
  }
  if (!confirmed) {
    console.error('Refusing execution without --external-sandbox-confirmed');
    process.exit(2);
  }

  const code = fs.readFileSync(path.resolve(targetFile), 'utf8');
  const report = probeTargetCode(code, { filename: path.basename(targetFile) });
  const patchCode = generateMinimalPatch(report);

  if (outFile) {
    fs.writeFileSync(path.resolve(outFile), patchCode, 'utf8');
  }
  if (jsonOnly) {
    process.stdout.write(JSON.stringify({ report, patchLength: patchCode.length }, null, 2) + '\n');
  } else {
    process.stdout.write(patchCode);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
