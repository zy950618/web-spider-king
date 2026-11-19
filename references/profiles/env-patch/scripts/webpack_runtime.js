// DIAGNOSTIC ONLY: known semantic gaps; never use placeholder crypto/URL/proxy output as production proof. See references/runtime-policy.md.
/**
 * Minimal webpack runtime template for extracted modules.
 *
 * Copy this into the execution workspace's js_reverse_cache/tasks/<task-id>/env/ when a known
 * crypto entry lives inside a webpack bundle. Fill __webpack_modules__
 * with extracted module functions, then call __webpack_require__(entryId).
 */

var __webpack_modules__ = {
  // 12345: function(module, exports, __webpack_require__) { ... },
};

var __webpack_module_cache__ = Object.create(null);

// Configuration is explicit and immutable after the first require/registration.
var __webpack_options__ = { version: 'strict-template', exceptionCache: 'retry' };
var __webpack_started__ = false;
var __webpack_chunks__ = Object.create(null);
function configureWebpackRuntime(options) {
  if (__webpack_started__) throw new Error('webpack runtime already started');
  options = options || {};
  var version = options.version || 'strict-template';
  var policy = options.exceptionCache || 'retry';
  if (['strict-template', 'webpack4-trip'].indexOf(version) < 0) throw new Error('unsupported webpack version');
  if (['retry', 'retain'].indexOf(policy) < 0) throw new Error('unsupported exception cache policy');
  __webpack_options__ = { version: version, exceptionCache: policy };
  __webpack_require__.p = options.publicPath === undefined ? '' : String(options.publicPath);
  if (version === 'webpack4-trip') __webpack_require__.oe = function (error) { throw error; };
  else delete __webpack_require__.oe;
}

// Local JS factories only. No remote loader, deferred entry, or runtime callback.
function registerWebpackChunk(payload) {
  if (!Array.isArray(payload) || !Array.isArray(payload[0]) || !payload[1] || typeof payload[1] !== 'object') {
    throw new TypeError('invalid webpack chunk');
  }
  if (payload.length > 2 && __webpack_options__.version !== 'webpack4-trip') {
    throw new Error('chunk runtime/deferred entry unsupported');
  }
  var ids = payload[0], modules = payload[1];
  ids.forEach(function (id) {
    if (typeof id !== 'string' && typeof id !== 'number') throw new TypeError('invalid chunk id');
  });
  Object.keys(modules).forEach(function (id) {
    if (typeof modules[id] !== 'function') throw new TypeError('invalid module factory');
  });
  __webpack_started__ = true;
  Object.keys(modules).forEach(function (id) {
    Object.defineProperty(__webpack_modules__, id, { value: modules[id], writable: true, enumerable: true, configurable: true });
  });
  ids.forEach(function (id) { __webpack_chunks__[id] = true; });
}

function installWebpackChunkQueue(target, name) {
  if (typeof name !== 'string' || !name) throw new TypeError('explicit chunk name required');
  var queue = target[name] || (target[name] = []);
  if (!Array.isArray(queue) || queue.push !== Array.prototype.push) throw new Error('chunk queue already owned');
  queue.slice().forEach(registerWebpackChunk);
  var descriptor = Object.getOwnPropertyDescriptor(queue, 'push');
  function push(payload) {
    registerWebpackChunk(payload);
    Array.prototype.push.call(queue, payload);
  }
  queue.push = push;
  return function restore() {
    if (queue.push !== push) throw new Error('chunk queue ownership changed');
    if (descriptor) Object.defineProperty(queue, 'push', descriptor);
    else delete queue.push;
  };
}

function __webpack_require__(moduleId) {
  __webpack_started__ = true;
  var cachedModule = __webpack_module_cache__[moduleId];
  if (cachedModule !== undefined) return cachedModule.exports;
  if (!Object.prototype.hasOwnProperty.call(__webpack_modules__, moduleId) ||
      typeof __webpack_modules__[moduleId] !== 'function') {
    throw new Error('webpack module not found: ' + moduleId);
  }

  var trip = __webpack_options__.version === 'webpack4-trip';
  var module = __webpack_module_cache__[moduleId] = trip
    ? { i: moduleId, l: false, exports: {} }
    : { id: moduleId, loaded: false, exports: {} };

  // webpack strictModuleExceptionHandling contract: publish partial exports for
  // cycles, but remove a failed execution so the next require retries it.
  var completed = false;
  try {
    __webpack_modules__[moduleId].call(module.exports, module, module.exports, __webpack_require__);
    completed = true;
  } finally {
    if (!completed && __webpack_options__.exceptionCache === 'retry') delete __webpack_module_cache__[moduleId];
  }

  if (trip) module.l = true;
  else module.loaded = true;
  return module.exports;
}

__webpack_require__.o = function (obj, prop) {
  return Object.prototype.hasOwnProperty.call(obj, prop);
};

__webpack_require__.d = function (exports, a, b) {
  if (__webpack_options__.version === 'webpack4-trip' || typeof a === 'string') {
    if (!__webpack_require__.o(exports, a)) {
      Object.defineProperty(exports, a, { enumerable: true, get: b });
    }
    return;
  }
  for (var key in a) {
    if (__webpack_require__.o(a, key) && !__webpack_require__.o(exports, key)) {
      Object.defineProperty(exports, key, { enumerable: true, get: a[key] });
    }
  }
};

__webpack_require__.r = function (exports) {
  if (typeof Symbol !== 'undefined' && Symbol.toStringTag) {
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
  }
  Object.defineProperty(exports, '__esModule', { value: true });
};

__webpack_require__.n = function (module) {
  var getter = module && module.__esModule
    ? function () { return module['default']; }
    : function () { return module; };
  __webpack_require__.d(getter, 'a', getter);
  return getter;
};

__webpack_require__.t = function (value, mode) {
  if (mode & 1) value = __webpack_require__(value);
  if (mode & 8) return value;
  if (mode & 4 && typeof value === 'object' && value && value.__esModule) return value;
  var ns = Object.create(null);
  __webpack_require__.r(ns);
  Object.defineProperty(ns, 'default', { enumerable: true, value: value });
  if (mode & 2 && typeof value !== 'string') {
    for (var key in value) {
      __webpack_require__.d(ns, key, (function (k) { return value[k]; }).bind(null, key));
    }
  }
  return ns;
};

__webpack_require__.e = function (chunkId) {
  if (__webpack_chunks__[chunkId] === true) return Promise.resolve();
  var error = new Error('webpack JS chunk not registered locally: ' + chunkId);
  error.name = 'ChunkLoadError';
  error.code = 'WEBPACK_CHUNK_UNAVAILABLE';
  return Promise.reject(error);
};

Object.defineProperties(__webpack_require__, {
  configure: { value: configureWebpackRuntime },
  registerChunk: { value: registerWebpackChunk },
  installChunkQueue: { value: installWebpackChunkQueue },
  isChunkLoaded: { value: function (id) { return __webpack_chunks__[id] === true; } },
});

__webpack_require__.m = __webpack_modules__;
__webpack_require__.c = __webpack_module_cache__;
__webpack_require__.p = '';

if (typeof globalThis !== 'undefined') {
  globalThis.__wpRequire = __webpack_require__;
}

export { __webpack_modules__, __webpack_module_cache__, __webpack_require__ };
export default __webpack_require__;
