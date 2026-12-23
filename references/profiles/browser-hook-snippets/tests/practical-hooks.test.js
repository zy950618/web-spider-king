const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptsDir = path.resolve(__dirname, '..', 'scripts');

function createBrowserContext() {
  const logs = [];
  class Headers {
    constructor(init) {
      this.map = new Map();
      if (init && typeof init === 'object') {
        for (const [k, v] of Object.entries(init)) this.map.set(k, String(v));
      }
    }
    forEach(cb) { this.map.forEach((v, k) => cb(v, k)); }
  }
  class XMLHttpRequest {
    open() {}
    setRequestHeader() {}
    send() {}
  }
  const ctx = {
    console: { log: (...a) => logs.push(a), warn() {}, error() {} },
    Headers,
    XMLHttpRequest,
    URL,
    Promise,
    ArrayBuffer,
    Uint8Array,
    DataView,
    location: { href: 'https://target.example/' },
    fetch() { return Promise.resolve({ status: 200 }); },
    __logs: logs,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  return vm.createContext(ctx);
}

function loadScript(ctx, filename) {
  const src = fs.readFileSync(path.join(scriptsDir, filename), 'utf8');
  vm.runInContext(src, ctx, { filename });
}

async function main() {
  // 1. sign_entry_hook.js: XHR header + fetch query/header capture + stack + restore
  {
    const ctx = createBrowserContext();
    const origOpen = ctx.XMLHttpRequest.prototype.open;
    const origFetch = ctx.fetch;
    loadScript(ctx, 'sign_entry_hook.js');

    const xhr = new ctx.XMLHttpRequest();
    xhr.open('POST', '/api/v1/order?x-bogus=abc123456');
    xhr.setRequestHeader('x-sign', 'sig_value_999');
    xhr.send('body');

    const p = ctx.fetch('/api/v1/items?sign=deadbeef', {
      method: 'POST',
      headers: { 'x-signature': 'hdr_sig_123' },
    });
    await p;

    const records = ctx.__spiderHooks.signEntry.getRecords();
    assert(records.length >= 2, 'expected XHR and fetch sign entry hits');
    const xhrHit = records.find((r) => r.target === 'xhr' && r.event === 'setRequestHeader');
    assert(xhrHit, 'expected XHR setRequestHeader hit');
    assert.equal(xhrHit.matchedHeaders[0].name, 'x-sign');
    assert.equal(xhrHit.matchedHeaders[0].valueLength, 13);
    assert.equal(xhrHit.matchedHeaders[0].preview, undefined, 'preview must be off by default');
    assert(xhrHit.stack.length > 0, 'expected captured stack frames');

    const fetchHit = records.find((r) => r.target === 'fetch');
    assert(fetchHit, 'expected fetch hit');
    assert.equal(fetchHit.matchedHeaders[0].name, 'x-signature');
    assert.equal(fetchHit.matchedQueryParams[0].name, 'sign');
    assert.equal(fetchHit.matchedQueryParams[0].valueLength, 8);

    ctx.__spiderHooks.signEntry.restore();
    assert.equal(ctx.XMLHttpRequest.prototype.open, origOpen);
    assert.equal(ctx.fetch, origFetch);
    assert.equal(ctx.__spiderHooks.signEntry, undefined);
  }

  // 2. func_io_hook.js: sync & async crypto/signer tracing + restore
  {
    const ctx = createBrowserContext();
    ctx.signer = {
      sign(payload, nonce) { return `sig_${payload.length}_${nonce}`; },
      async signAsync(payload) { return payload + '_ok'; },
    };
    const origSign = ctx.signer.sign;
    loadScript(ctx, 'func_io_hook.js');

    const hook = ctx.__spiderHooks.funcIO;
    hook.config.captureValues = true;
    hook.attach(ctx.signer, 'sign', { label: 'signer.sign' });
    hook.attach(ctx.signer, 'signAsync', { label: 'signer.signAsync', observeAsync: true });

    const out = ctx.signer.sign('hello', 42);
    assert.equal(out, 'sig_5_42');
    const asyncOut = await ctx.signer.signAsync('world');
    assert.equal(asyncOut, 'world_ok');
    await Promise.resolve();

    const recs = hook.getRecords();
    const syncRec = recs.find((r) => r.label === 'signer.sign' && r.status === 'ok');
    assert(syncRec);
    assert.equal(syncRec.args[0].preview, 'hello');
    assert.equal(syncRec.args[1].value, 42);
    assert.equal(syncRec.result.preview, 'sig_5_42');

    const asyncRec = recs.find((r) => r.label === 'signer.signAsync' && r.status === 'resolved');
    assert(asyncRec);
    assert.equal(asyncRec.result.preview, 'world_ok');

    hook.restore();
    assert.equal(ctx.signer.sign, origSign);
    assert.equal(ctx.__spiderHooks.funcIO, undefined);
  }

  // 3. jsvmp_sampler.js: dispatcher wrapping + opcode frequency + hot-edge summary + restore
  {
    const ctx = createBrowserContext();
    ctx.vmEngine = {
      step(op, pc, top) { return op + pc + (top || 0); },
    };
    const origStep = ctx.vmEngine.step;
    loadScript(ctx, 'jsvmp_sampler.js');

    const sampler = ctx.__spiderHooks.jsvmpSampler;
    sampler.config.recordOperands = true;
    sampler.wrapDispatcher(ctx.vmEngine, 'step');

    const program = [
      [0x01, 0, 10],
      [0x02, 1, 20],
      [0x01, 0, 30],
      [0x02, 1, 40],
      [0x0f, 2, 50],
    ];
    for (const [op, pc, top] of program) {
      assert.equal(ctx.vmEngine.step(op, pc, top), op + pc + top);
    }

    const summary = sampler.getSummary();
    assert.equal(summary.totalSteps, 5);
    assert.equal(summary.sampledEvents, 5);
    assert.equal(summary.uniqueOpcodes, 3);
    assert.equal(summary.hotEdges[0].edge, '0->1');
    assert.equal(summary.hotEdges[0].count, 2);

    sampler.restore();
    assert.equal(ctx.vmEngine.step, origStep);
    assert.equal(ctx.__spiderHooks.jsvmpSampler, undefined);
  }

  console.log('Practical hook tests: ok');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
