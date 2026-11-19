import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../scripts/webpack_runtime.js', import.meta.url), 'utf8').replace(/^export .*;$/gm, '');
function fresh(config) {
  const c = vm.createContext({});
  vm.runInContext(source,c);
  if(config)c.__wpRequire.configure(config);
  return c;
}
const results=[];
async function test(name, fn) { await fn(); results.push({name,status:'pass',provenance:'synthetic-contract'}); }
await test('default retry and cycle',()=>{
 const {__wpRequire:r}=fresh();let calls=0;
 r.m.bad=(m)=>{calls++;m.exports.x=1;throw Error('bad')};
 assert.throws(()=>r('bad'));assert.throws(()=>r('bad'));assert.equal(calls,2);assert.equal(r.c.bad,undefined);
 r.m.a=(m,e)=>{e.self=r('a')};assert.equal(r('a').self,r('a'));assert.equal(r.c.a.loaded,true);
});
await test('explicit retain and trip record',()=>{
 const {__wpRequire:r}=fresh({version:'webpack4-trip',exceptionCache:'retain'});let calls=0;
 r.m.bad=m=>{calls++;m.exports.x=1;throw Error('bad')};assert.throws(()=>r('bad'));assert.equal(r('bad').x,1);assert.equal(calls,1);assert.equal(r.c.bad.l,false);
});
await test('version rejects and late config',()=>{const {__wpRequire:r}=fresh();assert.throws(()=>r.configure({version:'webpack5'}));r.m.a=m=>{};r('a');assert.throws(()=>r.configure({}));});
await test('default dual helper preserved',()=>{const {__wpRequire:r}=fresh();let x={};r.d(x,{a:()=>1});r.d(x,'b',()=>2);assert.equal(x.a+x.b,3);});
await test('unknown chunk rejects asynchronously',async()=>{const {__wpRequire:r}=fresh();await assert.rejects(r.e('absent'),{code:'WEBPACK_CHUNK_UNAVAILABLE'});assert.equal(r.isChunkLoaded('absent'),false);});
await test('direct factory is not chunk evidence',async()=>{const {__wpRequire:r}=fresh();r.m.x=m=>{};await assert.rejects(r.e('x'));});
await test('registration does not execute entry',async()=>{const {__wpRequire:r}=fresh();let calls=0;r.registerChunk([['c'],{0:()=>calls++}]);await r.e('c');assert.equal(calls,0);assert.equal(Object.keys(r.c).length,0);});
await test('invalid payload is not loaded',()=>{const {__wpRequire:r}=fresh();assert.throws(()=>r.registerChunk([['bad'],{x:2}]));assert.equal(r.isChunkLoaded('bad'),false);assert.equal(r.m.x,undefined);});
await test('third element rejected by default',()=>{const {__wpRequire:r}=fresh();assert.throws(()=>r.registerChunk([['c'],{},()=>{throw Error('executed')}]))});
await test('trip ignores third element without executing',()=>{const {__wpRequire:r}=fresh({version:'webpack4-trip'});r.registerChunk([['c'],{},()=>{throw Error('executed')}]);assert.equal(r.isChunkLoaded('c'),true);});
await test('queue backlog future duplicate and restore',()=>{const c=fresh();vm.runInContext(`globalThis.q=[[['old'],{x:m=>m.exports=4}]];globalThis.restore=__wpRequire.installChunkQueue(globalThis,'q');q.push([['next'],{y:m=>m.exports=5}]);q.push([['next'],{}]);`,c);assert.equal(c.__wpRequire('x'),4);assert.equal(c.__wpRequire('y'),5);assert.equal(c.__wpRequire.isChunkLoaded('next'),true);c.restore();assert.equal(Object.hasOwn(c.q,'push'),false);});
await test('independent realms',()=>{assert.equal(fresh().__wpRequire.isChunkLoaded('c'),false)});
console.log(JSON.stringify({total:results.length,pass:results.length,fail:0,cases:results},null,2));
