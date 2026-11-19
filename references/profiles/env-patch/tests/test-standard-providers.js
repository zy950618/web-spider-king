import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const providers = { URL, URLSearchParams, TextEncoder, TextDecoder, Blob, File, FormData };
const modules = {
  'webapi/url.js': ['URL', 'URLSearchParams'],
  'encoding/textencoder.js': ['TextEncoder', 'TextDecoder'],
  'webapi/blob.js': ['Blob', 'File', 'FormData'],
};
for (const [file, names] of Object.entries(modules)) {
  const source = fs.readFileSync(new URL('../env/' + file, import.meta.url), 'utf8');
  for (const mode of ['injected', 'existing']) {
    const sandbox = mode === 'injected' ? { __webSpiderStandardProviders: providers } : { ...providers };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox, { timeout: 1000 });
    vm.runInContext(source, sandbox, { timeout: 1000 });
    for (const name of names) assert.equal(sandbox[name], providers[name], `${file} ${mode} ${name}`);
  }
}
assert.deepEqual(Array.from(new TextEncoder().encode('\ud800')), [239, 191, 189]);
assert.equal(await new Blob(['abc']).slice(0, 0).text(), '');
// Exercise the installed constructors inside the vm, not only their identity.
const context = vm.createContext({ __webSpiderStandardProviders: providers });
vm.runInContext('window = globalThis', context);
for (const file of Object.keys(modules)) vm.runInContext(fs.readFileSync(new URL('../env/' + file, import.meta.url), 'utf8'), context);
assert.equal(vm.runInContext("new URLSearchParams('a=x=y&b=a+b').toString()", context), 'a=x%3Dy&b=a+b');
assert.equal(vm.runInContext("(()=>{const u=new URL('../b','http://example.invalid:80/a/c');u.searchParams.set('q','a b');return u.href})()", context), 'http://example.invalid/b?q=a+b');
assert.equal(vm.runInContext("JSON.stringify(Array.from(new TextEncoder().encode('\\ud800')))", context), '[239,191,189]');
assert.equal(await vm.runInContext("new Blob(['abc']).slice(0,0).text()", context), '');
console.log('standard providers: injected/existing/reinstallation identity passed');
