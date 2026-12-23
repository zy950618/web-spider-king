const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const { rewrite: foldRewrite } = require('../scripts/fold-constants');
const { rewrite: cffRewrite } = require('../scripts/unflatten-cff');
const { findModulesByExport, findModulesBySignal, unpackWebpack, writeUnpackedOutput } = require('../scripts/unpack-webpack');

const profileDir = path.resolve(__dirname, '..');
const runner = path.join(profileDir, 'scripts', 'run-pipeline.js');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spider-deob-passes-'));

function evalCode(code) {
  const ctx = { globalThis: {} };
  vm.createContext(ctx);
  const value = vm.runInContext(code, ctx, { timeout: 1000 });
  return { value, result: ctx.globalThis.__res };
}

try {
  // 1. fold-constants: arithmetic, bitwise, string concat, ![], ternary, String.fromCharCode, template literal
  {
    const source = [
      'const a = (0x10 + 0x20) * 2 - (1 << 3);',
      'const b = "si" + "gn" + "_" + String.fromCharCode(118, 49);',
      'const c = !![] ? (1 === 1 && "ok") : "bad";',
      'const d = `${"tok"}${"en"}_${![] ? 0 : 7}`;',
      'globalThis.__res = [a, b, c, d].join("|");',
    ].join('\n');
    const { code, changes } = foldRewrite(source);
    assert(changes.binaryFolded > 0, 'expected binary folds');
    assert(changes.charCodeFolded === 1, 'expected String.fromCharCode fold');
    assert(changes.conditionalFolded > 0, 'expected conditional fold');
    assert(changes.templateFolded === 1, 'expected template literal fold');
    assert.match(code, /const a = 88;/);
    assert.match(code, /const b = ['"]sign_v1['"];/);
    assert.match(code, /const c = ['"]ok['"];/);
    assert.match(code, /const d = ['"]token_7['"];/);
    assert.deepEqual(evalCode(code), evalCode(source));
  }

  // 1b. fold-constants must not drop side-effecting LHS or shadowed String
  {
    const source = [
      'let hits = 0;',
      'function bump() { hits += 1; return true; }',
      'const x = bump() && false;',
      'function local() { const String = { fromCharCode: () => "shadowed" }; return String.fromCharCode(65); }',
      'globalThis.__res = hits + ":" + x + ":" + local();',
    ].join('\n');
    const { code } = foldRewrite(source);
    assert.deepEqual(evalCode(code), evalCode(source));
    assert.match(code, /bump\(\) && false/);
    assert.match(code, /String\.fromCharCode\(65\)/);
  }

  // 2. unflatten-cff: classic while (true) switch (order[idx++]) restoration
  {
    const source = [
      'function compute(x) {',
      '  var _ord = "2|0|3|1".split("|"), _i = 0;',
      '  while (true) {',
      '    switch (_ord[_i++]) {',
      '      case "0": acc += x * 2; continue;',
      '      case "1": return acc;',
      '      case "2": var acc = 10; continue;',
      '      case "3": acc ^= 5; continue;',
      '    }',
      '    break;',
      '  }',
      '}',
      'globalThis.__res = compute(7);',
    ].join('\n');
    const { code, changes } = cffRewrite(source);
    assert.equal(changes.loopsRestored, 1);
    assert.equal(changes.casesInlined, 4);
    assert.doesNotMatch(code, /while \(true\)/);
    assert.doesNotMatch(code, /switch \(/);
    assert.deepEqual(evalCode(code), evalCode(source));
    assert.equal(evalCode(code).result, (10 + 14) ^ 5);
  }

  // 2b. unflatten-cff: negative boundary when order is mutated or index is reused
  {
    const source = [
      'function dynamicOrder() {',
      '  var ord = ["1", "0"], idx = 0, out = [];',
      '  while (true) {',
      '    switch (ord[idx++]) {',
      '      case "0": out.push(idx); continue;',
      '      case "1": out.push("first"); continue;',
      '    }',
      '    break;',
      '  }',
      '  return out.join(",");',
      '}',
      'globalThis.__res = dynamicOrder();',
    ].join('\n');
    const { code, changes } = cffRewrite(source);
    assert.equal(changes.loopsRestored, 0, 'must not unflatten when index is referenced inside case');
    assert.deepEqual(evalCode(code), evalCode(source));
  }

  // 3. unpack-webpack: Webpack 5 chunk push + export/dependency/signal extraction + disk output
  {
    const bundle = [
      '(self.webpackChunkapp = self.webpackChunkapp || []).push([[42], {',
      '  101: function(module, exports, __webpack_require__) {',
      '    __webpack_require__.d(exports, { makeSign: () => makeSign });',
      '    const helper = __webpack_require__(202);',
      '    function makeSign(payload) { return helper.hash(payload) + "x-bogus"; }',
      '  },',
      '  202: function(module, exports, __webpack_require__) {',
      '    module.exports = { hash: (s) => CryptoJS.SHA256(s) };',
      '  },',
      '}]);',
    ].join('\n');
    const unpacked = unpackWebpack(bundle);
    assert.equal(unpacked.moduleCount, 2);
    assert.equal(unpacked.chunkCount, 1);
    const signMods = findModulesByExport(unpacked, 'makeSign');
    assert.equal(signMods.length, 1);
    assert.equal(signMods[0].id, '101');
    assert.deepEqual(signMods[0].dependencies, ['202']);
    assert(signMods[0].signals.includes('sign-header'));
    const cryptoMods = findModulesBySignal(unpacked, 'crypto');
    assert.equal(cryptoMods.length, 1);
    assert.equal(cryptoMods[0].id, '202');

    const unpackOut = path.join(tempDir, 'webpack-out');
    const manifest = writeUnpackedOutput(unpacked, unpackOut);
    assert.equal(manifest.moduleCount, 2);
    assert(fs.existsSync(path.join(unpackOut, 'manifest.json')));
    assert(fs.existsSync(path.join(unpackOut, 'modules', '101.js')));
    assert(fs.existsSync(path.join(unpackOut, 'modules', '202.js')));
  }

  // 4. End-to-end run-pipeline.js on combined obfuscated sample
  {
    const combinedInput = path.join(tempDir, 'combined.js');
    const combinedSource = [
      'function sign(n) {',
      '  const cfg = { key: "ab" + "cd" };',
      '  var flow = "1|0|2".split("|"), p = 0;',
      '  while (!![]) {',
      '    switch (flow[p++]) {',
      '      case "0": out += cfg["key"]; continue;',
      '      case "1": var out = String.fromCharCode(115, 58); continue;',
      '      case "2": return out + (n + (0x04 * 0x05));',
      '    }',
      '    break;',
      '  }',
      '}',
      'globalThis.__res = sign(3);',
    ].join('\n');
    fs.writeFileSync(combinedInput, combinedSource);
    const pipeOut = path.join(tempDir, 'pipe-out');
    const run = spawnSync(process.execPath, [runner, combinedInput, pipeOut], { encoding: 'utf8', windowsHide: true });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    const finalCode = fs.readFileSync(path.join(pipeOut, 'final.js'), 'utf8');
    assert.match(finalCode, /cfg\.key/);
    assert.match(finalCode, /['"]abcd['"]/);
    assert.match(finalCode, /['"]s:['"]/);
    assert.doesNotMatch(finalCode, /while \(/);
    assert.deepEqual(evalCode(finalCode), evalCode(combinedSource));
    assert.equal(evalCode(finalCode).result, 's:abcd23');
    const report = JSON.parse(fs.readFileSync(path.join(pipeOut, 'pipeline-report.json'), 'utf8'));
    assert.equal(report.targetCodeExecuted, false);
    assert.equal(report.lastGoodFile, '03_unflatten_cff.js');
  }

  console.log('Static AST deobfuscate passes tests: ok');
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
