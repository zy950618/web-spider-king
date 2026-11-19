// Trusted local composition only. node:vm is not an untrusted-code boundary.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const load = name => fs.readFileSync(new URL('../env/' + name, import.meta.url), 'utf8');
const target = `
  globalThis.result = null;
  const params = new URLSearchParams('label=a+b');
  setTimeout(() => {
    params.append('n', String(Math.floor(Math.random() * 100)));
    result = params.toString();
  }, 0);
`;
function execute(omit) {
  const context = vm.createContext({});
  vm.runInContext('globalThis.window=globalThis', context);
  if (omit !== 'constructor') vm.runInContext(load('webapi/url.js'), context);
  if (omit !== 'timer') vm.runInContext(load('timer/timeout.js'), context);
  // Missing entropy injection fails deterministically, not by a probabilistic mismatch.
  vm.runInContext(omit === 'entropy' ? 'Math.random=()=>{throw Error("entropy not supplied")}' : 'Math.random=()=>0.37', context);
  vm.runInContext(target, context);
  assert.equal(context.result, null, 'timer must defer until explicit drain');
  if (omit !== 'drain') vm.runInContext('__drainTimers__(10)', context);
  return context.result;
}
const oracle = 'label=a+b&n=37';
for (let repeat = 0; repeat < 20; repeat++) {
  assert.equal(execute(), oracle);
  for (const condition of ['constructor', 'timer', 'entropy', 'drain']) {
    let result;
    try { result = execute(condition); } catch { result = null; }
    assert.notEqual(result, oracle, 'necessary condition: ' + condition);
  }
}
console.log('composition: 20 fixed-oracle positives, 80 individual omission negatives passed');
