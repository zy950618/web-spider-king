import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import http from 'node:http';
function load(files, providers = {}) {
  const c = vm.createContext({ console: { log() {}, warn() {}, error() {} }, setTimeout, clearTimeout, ...providers });
  vm.runInContext('window = globalThis; self = window', c);
  for (const file of files) vm.runInContext(fs.readFileSync(new URL('../env/' + file, import.meta.url), 'utf8'), c);
  return expression => vm.runInContext(expression, c);
}
const storage = load(['bom/storage.js']);
for (const key of ['hasOwnProperty', '__proto__', 'constructor', '']) {
  assert.equal(storage(`localStorage.setItem(${JSON.stringify(key)}, 'v'); localStorage.getItem(${JSON.stringify(key)})`), 'v');
}
assert.equal(storage('localStorage.length'), 4);
assert.equal(storage('localStorage.key(3)'), '');
assert.equal(storage('localStorage.clear();localStorage.length'), 0);
const doc = load(['dom/event.js', 'dom/document.js']);
assert.equal(doc("document.cookie='a=1';document.cookie='b=x=y';document.cookie"), 'a=1; b=x=y');
assert.equal(doc("document.cookie='a=2';document.cookie"), 'a=2; b=x=y');
assert.equal(doc("document.cookie='a=; Max-Age=0';document.cookie"), 'b=x=y');
const encoding = load(['encoding/textencoder.js']);
// Node standard APIs are reference implementations here, not browser evidence.
for (const value of ['', '\ud800', '\udfff', '中😀']) {
  assert.equal(encoding(`JSON.stringify(Array.from(new TextEncoder().encode(${JSON.stringify(value)})))`), JSON.stringify(Array.from(new TextEncoder().encode(value))));
}
assert.equal(encoding('new TextEncoder().encode().length'), 0);
for (const size of [0, 1, 2, 3, 4, 5, 7]) {
  const a = new Uint8Array(size);
  const expected = new TextEncoder().encodeInto('中😀', a);
  assert.equal(encoding(`(()=>{const a=new Uint8Array(${size});return JSON.stringify([new TextEncoder().encodeInto('中😀',a),Array.from(a)])})()`), JSON.stringify([expected,Array.from(a)]));
}
const url = load(['webapi/url.js']);
for (const query of ['a=x=y&b=a+b', '&&a=1', "q=~!()' "]) assert.equal(url(`new URLSearchParams(${JSON.stringify(query)}).toString()`), new URLSearchParams(query).toString());
const blob = load(['webapi/blob.js']);
assert.equal(await blob("new Blob(['abc']).slice(0,0).text()"), '');
for (const file of ['webapi/fetch.js', 'webapi/xhr.js']) load([file]);
const proxy = load(['core/ProxyMonitor.js']);
assert.equal(proxy(`(()=>{let n=0;const e={};const raw={get x(){n++;return 1},f(){return this},get bad(){throw e}};const p=watch(raw,'test');p.x;let same=false;try{p.bad}catch(x){same=x===e}return n===1 && p.f()===p && p.f===p.f && same})()`), true);
// Loopback endpoint distinguishes actual transport from diagnostic responses.
let hits = 0;
const server = http.createServer((req, res) => { hits++; res.end('real-loopback'); });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const endpoint = `http://127.0.0.1:${server.address().port}/payload`;
try {
  for (const files of [['webapi/fetch.js'], ['webapi/network.js'], ['webapi/fetch.js', 'webapi/network.js']]) {
    const run = load(files);
    await assert.rejects(run(`fetch(${JSON.stringify(endpoint)})`), e => e.code === 'ERR_NETWORK_TRANSPORT_UNSUPPORTED');
    assert.equal(hits, 0);
  }
  for (const file of ['webapi/xhr.js', 'webapi/network.js']) {
    const run = load([file]);
    const result = await run(`new Promise(resolve => {
      const x = new XMLHttpRequest(), events = [];
      for (const type of ['readystatechange','loadstart','error','load','loadend','abort'])
        x.addEventListener(type, e => events.push([e.type, x.readyState]));
      x.open('GET', ${JSON.stringify(endpoint)});
      x.onloadend = () => setTimeout(() => resolve(JSON.stringify({events,status:x.status,text:x.responseText,error:x.transportError})), 0);
      x.send();
    })`);
    assert.deepEqual(JSON.parse(result), {events:[['readystatechange',1],['loadstart',1],['readystatechange',4],['error',4],['loadend',4]],status:0,text:'',error:'ERR_NETWORK_TRANSPORT_UNSUPPORTED'});
    assert.equal(hits, 0);
    assert.equal(run(`(()=>{const x=new XMLHttpRequest();try{x.send()}catch(e){return e.name}})()`), 'InvalidStateError');
    assert.equal(run(`(()=>{const x=new XMLHttpRequest();x.open('GET','/x',false);try{x.send()}catch(e){return e.code}})()`), 'ERR_NETWORK_TRANSPORT_UNSUPPORTED');
    assert.equal(await run(`new Promise(resolve=>{const x=new XMLHttpRequest();const events=[];x.open('GET','/x');for(const t of ['error','load','abort','loadend'])x.addEventListener(t,()=>events.push(t));x.send();x.abort();x.abort();setTimeout(()=>resolve(JSON.stringify([x.readyState,events])),30)})`), '[0,["abort","loadend"]]');
  }
  const fixture = load(['webapi/network.js']);
  fixture(`__NetworkMock__.add({pattern:'/payload',response:{status:201,body:'fixture-body'}})`);
  assert.equal(await fixture(`(async()=>{const r=await fetch(${JSON.stringify(endpoint)});const copy=r.clone();return JSON.stringify([r.status,await r.text(),r.headers.get('x-env-patch-source'),copy.headers.get('x-env-patch-source')])})()`), '[201,"fixture-body","fixture","fixture"]');
  assert.equal(await fixture(`new Promise(resolve=>{const x=new XMLHttpRequest();x.open('GET',${JSON.stringify(endpoint)});x.onload=()=>resolve(JSON.stringify([x.status,x.responseText,x.getResponseHeader('x-env-patch-source'),x.__envNetworkSource]));x.send()})`), '[201,"fixture-body","fixture","fixture"]');
  assert.equal(hits, 0);
  fixture('__NetworkMock__.clear()');
  await assert.rejects(fixture(`fetch(${JSON.stringify(endpoint)})`), e=>e.code==='ERR_NETWORK_TRANSPORT_UNSUPPORTED');
  for (const files of [['webapi/fetch.js'], ['webapi/network.js'], ['webapi/fetch.js','webapi/network.js']]) {
    const run = load(files, { fetch, Headers, Request, Response });
    assert.equal(await run(`fetch(${JSON.stringify(endpoint)}).then(r=>r.text())`), 'real-loopback');
    await assert.rejects(run(`fetch('http://127.0.0.1:1/unreachable')`));
  }
  assert.equal(hits, 3);
  function NativeXHR() {}
  const native = load(['webapi/xhr.js','webapi/network.js'], {XMLHttpRequest:NativeXHR});
  assert.equal(native('XMLHttpRequest'), NativeXHR);
} finally { await new Promise(resolve=>server.close(resolve)); }
console.log('fallback boundaries passed (offline Node references; browser verification pending)');
