import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
  createNativeStealthKit,
  generateMinimalPatch,
  probeTargetCode,
} from '../scripts/auto-probe-and-patch.js';

// 1. WeakMap Function.prototype.toString cloak has zero own-symbol leaks
{
  const ctx = vm.createContext({});
  const g = vm.runInContext('globalThis', ctx);
  const kit = createNativeStealthKit(ctx);
  kit.install();
  try {
    const fn = vm.runInContext('(function sendBeacon(u, d) { return true; })', ctx);
    kit.maskNativeFunction(fn, 'sendBeacon', 2);
    assert.equal(g.Function.prototype.toString.call(fn), 'function sendBeacon() { [native code] }');
    assert.equal(g.Function.prototype.toString.call(g.Function.prototype.toString), 'function toString() { [native code] }');
    assert.equal(Object.getOwnPropertySymbols(fn).length, 0, 'masked function must not leak own Symbols');
    assert.equal(fn.length, 2);
    const audit = kit.auditStealth(fn, 'sendBeacon');
    assert.equal(audit.ok, true, JSON.stringify(audit.issues));

    const { Ctor: Navigator, instance: nav } = kit.createNativeInterface('Navigator', {
      webdriver: { get: vm.runInContext('(function () { return false; })', ctx) },
      sendBeacon: vm.runInContext('(function (u, d) { return true; })', ctx),
    });
    assert.equal(nav instanceof Navigator, true);
    assert.equal(g.Object.prototype.toString.call(nav), '[object Navigator]');
    const desc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'webdriver');
    assert.equal(g.Function.prototype.toString.call(desc.get), 'function get webdriver() { [native code] }');
    assert.equal(Object.getOwnPropertySymbols(desc.get).length, 0);
  } finally {
    kit.restore();
  }
}

// 2. Auto-probe missing host properties, prototype checks, descriptor checks, and toString checks
{
  const antiBotTarget = `
    const checks = {
      ua: navigator.userAgent,
      wd: navigator.webdriver,
      protoOk: Object.getPrototypeOf(navigator) !== null,
      descChecked: typeof Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), 'webdriver'),
      beaconType: typeof navigator.sendBeacon,
      beaconNative: typeof navigator.sendBeacon === 'function'
        ? /\\[native code\\]/.test(Function.prototype.toString.call(navigator.sendBeacon))
        : false,
      dpr: window.devicePixelRatio,
      canvasTag: typeof document.createElement === 'function' ? document.createElement('canvas').tagName : null,
    };
    globalThis.__checks = checks;
  `;

  const report = probeTargetCode(antiBotTarget);
  assert.equal(report.ok, true, JSON.stringify(report.error));
  assert(report.missingPaths.includes('navigator.userAgent'));
  assert(report.missingPaths.includes('navigator.webdriver'));
  assert(report.missingPaths.includes('navigator.sendBeacon'));
  assert(report.missingPaths.includes('window.devicePixelRatio'));
  assert(report.missingPaths.includes('document.createElement'));
  assert(report.prototypeChecks.some((c) => c.path === 'navigator'));

  // 3. Generate minimal patch and verify target passes cleanly in a fresh VM context
  const patchCode = generateMinimalPatch(report, { forceToStringCloak: true });
  assert.match(patchCode, /function Navigator\(\)/);
  assert.match(patchCode, /Symbol\.toStringTag/);
  assert.match(patchCode, /__nativeMap/);

  const freshCtx = vm.createContext({});
  vm.runInContext('globalThis.window = globalThis;', freshCtx);
  vm.runInContext(patchCode, freshCtx);
  vm.runInContext(antiBotTarget, freshCtx);

  assert.equal(freshCtx.__checks.wd, false);
  assert.equal(typeof freshCtx.__checks.ua, 'string');
  assert.equal(freshCtx.__checks.beaconType, 'function');
  assert.equal(freshCtx.__checks.beaconNative, true);
  assert.equal(freshCtx.__checks.dpr, 1);
  assert.equal(freshCtx.__checks.canvasTag, 'CANVAS');
  assert.equal(vm.runInContext('navigator instanceof Navigator', freshCtx), true);
  assert.equal(vm.runInContext('Object.prototype.toString.call(navigator)', freshCtx), '[object Navigator]');
}

console.log('auto-probe-and-patch tests: ok');
