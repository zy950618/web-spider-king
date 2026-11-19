// Offline Node differential reference only; not browser or full Web IDL evidence.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../env/webapi/url.js', import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext('window = globalThis', context);
vm.runInContext(source, context);
assert.equal(vm.runInContext('[typeof Buffer,typeof TextDecoder,typeof require,typeof __webSpiderStandardProviders].join() ', context), 'undefined,undefined,undefined,undefined');
const F = context.URLSearchParams;
let cases = 0;
function outcome(fn, C) {
  try { return JSON.stringify({value: fn(C)}); }
  catch (e) { return JSON.stringify({error: e.name}); }
}
function compare(label, fn) {
  assert.deepEqual(JSON.parse(outcome(fn, F)), JSON.parse(outcome(fn, URLSearchParams)), label); cases++;
}
for (const init of [undefined, null, false, true, 0, 42, 123n, '', '?a=x=y&&b=a+b', '\ud800=\udfff', '中=😀', {a:1,b:null}, {'\ud800':1,'\udfff':2}, [['a',1],['a',2]], new Map([['a',1]]), new Set([['a',2]]), new URLSearchParams('a=1&a=2')]) {
  compare(String(init), C => { const p = new C(init); return [Array.from(p), p.toString(), p.size]; });
}
for (const make of [() => Symbol(), () => [[1]], () => [[1,2,3]], () => ['ab'], () => [null], () => ({[Symbol.iterator]:1}), () => ({[Symbol()]:1}), () => ({a:Symbol()}), () => [[Symbol(),1]], () => new String('ab')]) {
  compare('constructor failure', C => new C(make()).toString());
}
compare('custom iterator and record properties', C => {
  const iterable = {[Symbol.iterator]: function*() { yield new Set(['a','b']); }};
  const record = Object.create({inherited:1}); record.x = 2;
  Object.defineProperty(record, 'hidden', {value:3});
  return [new C(iterable).toString(), new C(record).toString()];
});
// Web IDL caches GetMethod for union conversion; Node v26 reads it twice.
let iteratorReads=0;
assert.equal(new F({get [Symbol.iterator]() { iteratorReads++; return function*(){yield ['a','b'];}; }}).toString(),'a=b');
assert.equal(iteratorReads,1);
// Node v26 truncates raw non-ASCII after malformed escapes; assert the byte algorithm directly.
assert.equal(new F('q=%E2中').get('q'), '\uFFFD中');
const malformed = ['%', '%2', '%GG', '%C0%AF', '%E0%80%80', '%ED%A0%80', '%F4%90%80%80', '%F0%9F%92', '%E2%82x', '%EF%BB%BF', '%00', '%FF%FE', '%C2%A2', '%F0%9F%98%80', 'a+b%2Bc'];
for (const value of malformed) compare('decode '+value, C => { const p = new C('q='+value); return [p.get('q'),p.toString()]; });
// Exhaust all two-byte inputs, including invalid continuation/truncation boundaries.
for (let a=0; a<256; a++) {
  let query = '';
  for (let b=0; b<256; b++) query += `k${b}=%${a.toString(16).padStart(2,'0')}%${b.toString(16).padStart(2,'0')}&`;
  compare('byte pairs '+a, C => new C(query).toString());
}
for (const method of ['append','set','get','getAll','has','delete']) {
  for (const args of [[], [1], [undefined,undefined], ['\ud800','\udfff'], [Symbol(),1], ['a',Symbol()], [{toString(){return 'a';}},2]]) {
    compare(method, C => { const p = new C('a=1&a=2&1=x'); const r = p[method](...args); return [r,Array.from(p)]; });
  }
}
compare('optional values', C => {
  const p = new C('a=1&a=2&a=1&b=3');
  const r = [p.has('a','2'),p.has('a',9),p.has('a',undefined)];
  p.delete('a',1); r.push(p.toString()); p.delete('a',undefined); r.push(p.toString()); return r;
});
compare('coercion order and single conversion', C => {
  const log=[]; const v = label => ({[Symbol.toPrimitive](hint){log.push(label+':'+hint);return 'a';}});
  const p=new C('a=1&a=2'); p.set(v('key'),v('value')); return [log,p.toString()];
});
compare('UTF16 stable sort', C => {
  const p = new C([['z','1'],['ä','2'],['Z','3'],['😀','4'],['\uE000','5'],['z','6'],['','7']]); p.sort(); return Array.from(p);
});
for (const kind of ['keys','values','entries',Symbol.iterator]) {
  compare('live iterator '+String(kind), C => {
    const p = new C('b=1&a=2&a=3&c=4'), it=p[kind](), out=[it.next()];
    p.delete('b'); out.push(it.next()); p.set('a','new'); p.append('d','5'); p.sort();
    out.push(...it); out.push(it.next()); return out;
  });
}
compare('entry isolation', C => {const p=new C('a=1');const pair=p.entries().next().value;pair[0]='changed';pair[1]='changed';return p.toString();});
// Chromium 145 and Node v26 both observe appended entries after an empty next().
for (const kind of ['keys','values','entries']) compare('append after exhaustion '+kind, C => {
  const p=new C(), iterator=p[kind](), first=iterator.next(); p.append('a','1');
  return [first,iterator.next(),iterator.next()];
});
for (const mutation of ['append','delete','set','sort']) compare('live forEach '+mutation, C => {
  const p = new C('b=1&a=2&a=3&c=4'), out=[], receiver={}; let first=true;
  p.forEach(function(v,k,owner){
    out.push([k,v,owner===p,this===receiver]);
    if(first){first=false;if(mutation==='append')p.append('d','5');if(mutation==='delete')p.delete('b');if(mutation==='set')p.set('a','new');if(mutation==='sort')p.sort();}
  },receiver); return out;
});
compare('invalid callback on empty list', C => new C().forEach(null));
// Existing fallback URL uses the same list across search/href replacement.
const url = new context.URL('https://example.invalid/?a=1');
const params=url.searchParams, iterator=params.entries();
url.search='?q=%E2%82&z=2'; assert.equal(iterator.next().value[0],'q');
params.delete('z','wrong'); assert.equal(url.search,'?q=%EF%BF%BD&z=2');
url.href='https://example.invalid/?n=3'; assert.equal(params,url.searchParams); assert.equal(params.get('n'),'3');
for (const provider of [false,true]) {
  const c=vm.createContext({URL,URLSearchParams}); vm.runInContext('window=globalThis',c);
  if(provider) c.__webSpiderStandardProviders={URL:function ProviderURL(){},URLSearchParams:function ProviderParams(){}};
  vm.runInContext(source,c);
  assert.equal(c.URLSearchParams,provider?c.__webSpiderStandardProviders.URLSearchParams:URLSearchParams);
  assert.equal(c.URL,provider?c.__webSpiderStandardProviders.URL:URL);
}
console.log(`URLSearchParams: ${cases} offline differential cases passed; 65536 byte pairs; browser verification pending`);
