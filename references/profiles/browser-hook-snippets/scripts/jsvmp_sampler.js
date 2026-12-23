// Spider browser-hook profile: JSVMP dispatcher & opcode instruction sampler with hot-edge stats and restore.
(function () {
  'use strict';

  const CONFIG = {
    maxEvents: 500,
    sampleEvery: 1,
    opcodeAllowlist: [],
    opcodeDenylist: [],
    recordOperands: false,
    maxStackPreview: 4,
  };

  const registry = window.__spiderHooks = window.__spiderHooks || {};
  if (registry.jsvmpSampler && registry.jsvmpSampler.restore) registry.jsvmpSampler.restore();

  const trace = [];
  const opcodeCounts = Object.create(null);
  const edgeCounts = Object.create(null);
  const wrappedDispatchers = [];
  let totalSteps = 0;
  let lastPc = null;
  let active = true;

  function shouldSampleOpcode(opcode) {
    const key = String(opcode);
    if (CONFIG.opcodeAllowlist.length > 0 && !CONFIG.opcodeAllowlist.map(String).includes(key)) return false;
    if (CONFIG.opcodeDenylist.length > 0 && CONFIG.opcodeDenylist.map(String).includes(key)) return false;
    return true;
  }

  function summarizeOperand(value) {
    if (value === null || value === undefined || typeof value === 'number' || typeof value === 'boolean') return value;
    if (typeof value === 'string') return `[str:${value.length}]`;
    if (typeof value === 'function') return `[fn:${value.name || 'anon'}]`;
    if (Array.isArray(value)) return `[arr:${value.length}]`;
    return `[${typeof value}]`;
  }

  function recordOpcode(opcode, pc, stackTop, operands) {
    if (!active) return;
    totalSteps += 1;
    const opKey = String(opcode);
    opcodeCounts[opKey] = (opcodeCounts[opKey] || 0) + 1;

    if (pc !== undefined && pc !== null) {
      const pcKey = String(pc);
      if (lastPc !== null) {
        const edge = `${lastPc}->${pcKey}`;
        edgeCounts[edge] = (edgeCounts[edge] || 0) + 1;
      }
      lastPc = pcKey;
    }

    if (CONFIG.sampleEvery > 1 && (totalSteps - 1) % CONFIG.sampleEvery !== 0) return;
    if (!shouldSampleOpcode(opcode)) return;
    if (trace.length >= CONFIG.maxEvents) return;

    const entry = { step: totalSteps, opcode, pc: pc !== undefined ? pc : null };
    if (stackTop !== undefined) entry.stackTop = summarizeOperand(stackTop);
    if (CONFIG.recordOperands && Array.isArray(operands)) {
      entry.operands = operands.slice(0, CONFIG.maxStackPreview).map(summarizeOperand);
    }
    trace.push(entry);
  }

  function wrapDispatcher(owner, methodName, extractor) {
    if (!owner || (typeof owner !== 'object' && typeof owner !== 'function')) {
      throw new TypeError('wrapDispatcher requires an owner object');
    }
    const original = owner[methodName];
    if (typeof original !== 'function') {
      throw new TypeError(`Property ${String(methodName)} is not a function`);
    }
    const extract = typeof extractor === 'function'
      ? extractor
      : (args) => ({ opcode: args[0], pc: args[1], stackTop: args[2], operands: Array.prototype.slice.call(args, 3) });

    const wrapped = function () {
      try {
        const info = extract(arguments, this);
        if (info && info.opcode !== undefined) {
          recordOpcode(info.opcode, info.pc, info.stackTop, info.operands);
        }
      } catch (_) {}
      return Reflect.apply(original, this, arguments);
    };
    owner[methodName] = wrapped;
    wrappedDispatchers.push({ owner, methodName, original, wrapped });
    return wrapped;
  }

  function getSummary(topN) {
    const limit = typeof topN === 'number' && topN > 0 ? topN : 15;
    const topOpcodes = Object.entries(opcodeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([opcode, count]) => ({ opcode, count }));
    const hotEdges = Object.entries(edgeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([edge, count]) => ({ edge, count }));
    return {
      totalSteps,
      sampledEvents: trace.length,
      uniqueOpcodes: Object.keys(opcodeCounts).length,
      topOpcodes,
      hotEdges,
    };
  }

  registry.jsvmpSampler = {
    config: CONFIG,
    recordOpcode,
    wrapDispatcher,
    getTrace() { return trace.slice(); },
    getSummary,
    reset() {
      trace.length = 0;
      for (const k of Object.keys(opcodeCounts)) delete opcodeCounts[k];
      for (const k of Object.keys(edgeCounts)) delete edgeCounts[k];
      totalSteps = 0;
      lastPc = null;
    },
    restore() {
      active = false;
      for (const item of wrappedDispatchers) {
        if (item.owner[item.methodName] === item.wrapped) item.owner[item.methodName] = item.original;
      }
      wrappedDispatchers.length = 0;
      delete registry.jsvmpSampler;
    },
  };

  console.log('[spider-hook] jsvmpSampler installed; use __spiderHooks.jsvmpSampler.wrapDispatcher/recordOpcode and .restore() when done');
})();
