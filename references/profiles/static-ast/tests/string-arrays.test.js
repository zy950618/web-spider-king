const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {rewrite}=require('../scripts/inline-string-arrays');
const cases=[
 `function f(){const a=['ok'];return a[0]}console.log(f())`,
 `var a=['outer'];function f(a){return a[0]}console.log(f(['inner']))`,
 `function f(){let a=['x'];a[0]='y';return a[0]}console.log(f())`,
 `function f(){const a=['x'];const b=a;b[0]='y';return a[0]}console.log(f())`,
 `function f(){const a=['x'];let i=0;return a[i]}console.log(f())`,
 `function f(){const a=[console.log('effect')];return a[0]}console.log(f())`,
 `function f(){try{return a[0]}catch(e){return e.name}var a=['x']}console.log(f())`,
 `function f(){const a=['x'];function g(){a[0]='y'}g();return a[0]}console.log(f())`,
 `function f(){const a=['x'];eval("a[0]='y'");return a[0]}console.log(f())`,
 // Global var escapes binding.referencePaths through the global object.
 `{var a=['old'];globalThis.a[0]='new';a[0]}`,
 `{var a=['old'];globalThis['a']=['new'];a[0]}`,
 `{var a=['old'];const alias=globalThis.a;alias[0]='new';a[0]}`,
 `{var a=['old'];Object.assign(globalThis.a,{0:'new'});a[0]}`,
 `{var a=['old'];(0,eval)("a[0]='new'");a[0]}`,
 `{ {var a=['old'];globalThis.a[0]='new';a[0]} }`,
 // Writes and escaping aliases must prevent inlining of later reads.
 `{const a=['old'];a[0]='new';a[0]}`,
 `{const a=['1'];a[0]++;a[0]}`,
 `{const a=['old'];delete a[0];a[0]}`,
 `{const a=['old'];[a[0]]=['new'];a[0]}`,
 `{const a=['old'];({value:a[0]}={value:'new'});a[0]}`,
 `{const a=['old'];for(a[0] of ['new']){}a[0]}`,
 `{const a=['old'];for(a[0] in {new:1}){}a[0]}`,
 `{let a=['old'];a=['new'];a[0]}`,
 `{const a=['old'];const alias=a;alias[0]='new';a[0]}`,
 `{const a=['old'];function mutate(x){x[0]='new'}mutate(a);a[0]}`,
 `{const a=['old'];function mutate(){a[0]='new'}mutate();a[0]}`,
 // Binding scope, not just syntactic nesting or declaration kind, matters.
 `globalThis.a=['outer'];{let a=['local'];globalThis.a[0]='new';a[0]}`,
 `globalThis.a=['outer'];{const a=['local'];globalThis.a[0]='new';a[0]}`,
 `globalThis.a=['outer'];function f(){var a=['local'];globalThis.a[0]='new';return a[0]}f()`,
 `function f(){var a=['local'];return a[0]}f()`,
 `{const a=['outer'];{const a=['inner'];a[0]}a[0]}`,
 `{let a=['ok'];a[0]}`,
 `{const a=['ok'];a[0];console.log('effect');a[0]}`,
 `function f(){const a=['old'];with({a:['new']}){return a[0]}}f()`,
 `function f(){a[0];const a=['late'];return a[0]}f()`,
];
// Compare completion values and exceptions as well as console effects. The old
// console-only oracle silently passed a script whose completion changed.
function run(s){
 const out=[];
 try {
  const value=vm.runInNewContext(s,{console:{log:(...v)=>out.push(v)}},{timeout:1000});
  return JSON.stringify({out,completion:{type:typeof value,value}});
 } catch(error){return JSON.stringify({out,error:{name:error.name,message:error.message}});}
}
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'string-arrays-'));
const cli=path.resolve(__dirname,'../scripts/inline-string-arrays.js');
try {
 for(const [i,source] of cases.entries()){
  const rewritten=rewrite(source);
  assert.equal(run(rewritten),run(source),`API case ${i}: ${source}`);
  const input=path.join(temp,`${i}.js`), output=path.join(temp,`${i}.out.js`);
  fs.writeFileSync(input,source);
  const result=spawnSync(process.execPath,[cli,input,output],{encoding:'utf8',timeout:10000});
  assert.equal(result.status,0,result.stderr);
  const emitted=fs.readFileSync(output,'utf8');
  assert.equal(emitted,rewritten,`CLI/API case ${i}`);
  assert.equal(run(emitted),run(source),`CLI completion case ${i}`);
  assert.equal(fs.readFileSync(input,'utf8'),source,'input must remain unchanged');
 }
 assert.equal(vm.runInNewContext(rewrite(cases[9])),'new');
 assert.match(rewrite(cases[9]),/a\[0\];/,'global read must remain');
 assert.match(rewrite(cases[0]),/return ['"]ok['"]/);
 for(const i of [26,27,28,29])assert.match(rewrite(cases[i]),/['"]local['"];\s*}/,`local positive ${i}`);
 assert.match(rewrite(cases[30]),/['"]inner['"];\s*}/);
 assert.match(rewrite(cases[31]),/['"]ok['"];\s*}/);
 // The public transformer must parse, not execute, its input.
 const sentinel=path.join(temp,'executed');
 const input=path.join(temp,'no-execute.js'), output=path.join(temp,'no-execute.out.js');
 fs.writeFileSync(input,`require('node:fs').writeFileSync(${JSON.stringify(sentinel)},'executed');`);
 const result=spawnSync(process.execPath,[cli,input,output],{encoding:'utf8',timeout:10000});
 assert.equal(result.status,0,result.stderr);
 assert.equal(fs.existsSync(sentinel),false);
} finally {fs.rmSync(temp,{recursive:true,force:true});}
console.log('string array API/CLI differential cases passed: '+cases.length);
