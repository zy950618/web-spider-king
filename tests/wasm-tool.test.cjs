const assert=require('node:assert/strict');
const {inspect,execute}=require('../scripts/wasm-tool.cjs');
// (module (func (export "add") (param i32 i32) (result i32) local.get 0 local.get 1 i32.add))
const add=Buffer.from('0061736d0100000001070160027f7f017f030201000707010361646400000a09010700200020016a0b','hex');
assert.deepEqual(inspect(add).callable,['add']);
assert.equal(execute(add,{},'add',[2,3]),5);
assert.throws(()=>execute(add,{},'missing'),/not a callable/);
assert.throws(()=>inspect(Buffer.from('invalid')),WebAssembly.CompileError);
// (module (import "env" "f" (func (result i32))) (export "f" (func 0)))
const imported=Buffer.from('0061736d010000000105016000017f02090103656e760166000007050101660000','hex');
assert.equal(inspect(imported).imports[0].name,'f');
assert.throws(()=>execute(imported,{},'f'),/missing import env.f/);
assert.equal(execute(imported,{env:{f:()=>42}},'f'),42);
assert.throws(()=>execute(imported,{env:{f:3}},'f'),WebAssembly.LinkError);
console.log('WASM normal/error fixtures passed');
