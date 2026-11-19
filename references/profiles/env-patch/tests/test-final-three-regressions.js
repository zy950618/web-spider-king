// Offline Node references only; no browser oracle is claimed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
function load(file) {
  const context = vm.createContext({console});
  vm.runInContext('globalThis.window=globalThis', context);
  const source = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8').replace(/^export .*$/gm, '');
  vm.runInContext(source, context);
  return context;
}
const c = load('env/webapi/url.js'); // Deliberately no native/provider URL.
for (const [input, base] of [['../b','http://example.invalid:80/a/c'], ['./','https://EXAMPLE.invalid:443/a/c'], ['../../b','http://x/a'], ['/a/%2e%2e/b','http://x'], ['?q=1','http://x/a?old#hash'], ['#new','http://x/a?q=1#old'], ['', 'http://x/a?q=1#old'], ['http://x:8080/a/./b/..']]) {
  assert.equal(new c.URL(input, base).href, new URL(input, base).href);
}
assert.throws(() => new c.URL('bad'), {name:'TypeError'});
const u = new c.URL('http://x:80/a');
const p = u.searchParams;
p.set('q','a b'); assert.equal(u.href,'http://x/a?q=a+b');
p.append('z','2'); p.delete('q'); assert.equal(u.search,'?z=2');
u.search='?b=2&a=1'; assert.equal(u.searchParams,p); p.sort(); assert.equal(u.search,'?a=1&b=2');
u.href='https://x:443/b?x=1'; assert.equal(u.searchParams,p); assert.equal(p.get('x'),'1');
p.delete('x'); assert.equal(u.href,'https://x/b');
const m = load('env/core/MonitorSystem.js');
const wrap = o => m.__createMonitoredElement__(function(){return o}, 'fixture');
const marker = {};
const getterFn = function(){return this};
let reads=0;
const raw = {method(){return this}, boom(){throw marker}, get value(){reads++;return this}, get fn(){return getterFn}, get bad(){throw marker}};
const proxy = wrap(raw);
assert.equal(proxy.method(),proxy); assert.equal(proxy.method,proxy.method);
const detached=proxy.method; assert.equal(detached(),undefined);
assert.equal(detached.call(marker),marker);
assert.equal(proxy.value,proxy); assert.equal(reads,1);
assert.equal(proxy.fn,getterFn);
assert.equal(Object.getOwnPropertyDescriptor(proxy,'fn').get,Object.getOwnPropertyDescriptor(raw,'fn').get);
assert.throws(()=>proxy.bad,e=>e===marker); assert.throws(()=>proxy.boom(),e=>e===marker);
assert.equal(m.__EnvMonitor__.callChain.stack.length,0);
raw.method=function(){return 42}; assert.notEqual(proxy.method,detached); assert.equal(proxy.method(),42);
Object.defineProperty(raw,'fixed',{value:getterFn,writable:false,configurable:false});
assert.equal(proxy.fixed,getterFn); assert.equal(proxy[Symbol('absent')],undefined);
const w = load('scripts/webpack_runtime.js');
const req=w.__wpRequire;
for (const key of ['missing','toString','__proto__']) {
  for(let i=0;i<2;i++) assert.throws(()=>req(key),/module not found/);
  assert.equal(Object.hasOwn(req.c,key),false);
}
let runs=0;
req.m.retry=(module)=>{runs++; module.exports.partial=true;if(runs===1)throw marker; module.exports={ok:true};};
assert.throws(()=>req('retry'),e=>e===marker); assert.equal(Object.hasOwn(req.c,'retry'),false);
const success=req('retry');assert.equal(success.ok,true);assert.equal(req('retry'),success);assert.equal(runs,2);assert.equal(req.c.retry.loaded,true);
req.m.a=(module,exports,require)=>{exports.name='a';exports.b=require('b');};
req.m.b=(module,exports,require)=>{exports.a=require('a');exports.partialLoaded=req.c.a.loaded;};
const a=req('a');assert.equal(a.b.a,a);assert.equal(a.b.partialLoaded,false);assert.equal(req.c.a.loaded,true);
console.log('final-three regression controls passed (fallback URL, Proxy semantics, strict webpack cache)');
