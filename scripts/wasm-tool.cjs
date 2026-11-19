#!/usr/bin/env node
// Node >=18. Inspect without instantiation; execute only explicitly trusted modules.
const fs=require('node:fs');
function inspect(bytes){
 const module=new WebAssembly.Module(bytes);
 return {imports:WebAssembly.Module.imports(module),exports:WebAssembly.Module.exports(module),callable:WebAssembly.Module.exports(module).filter(x=>x.kind==='function').map(x=>x.name)};
}
function execute(bytes,imports,name,args=[]){
 const module=new WebAssembly.Module(bytes);
 for(const item of WebAssembly.Module.imports(module)){
  if(!imports || !Object.hasOwn(imports,item.module) || !Object.hasOwn(imports[item.module],item.name))throw new Error(`missing import ${item.module}.${item.name} (${item.kind})`);
 }
 const instance=new WebAssembly.Instance(module,imports);
 if(typeof instance.exports[name]!=='function')throw new Error('not a callable export: '+name);
 return instance.exports[name](...args);
}
module.exports={inspect,execute};
if(require.main===module){
 try{
  const [mode,file,name,importsFile,argsJSON='[]']=process.argv.slice(2);
  if(!file || !['inspect','call'].includes(mode))throw new Error('Usage: wasm-tool.js inspect module.wasm | call module.wasm export imports.cjs argsJSON');
  const bytes=fs.readFileSync(file);
  const result=mode==='inspect'?inspect(bytes):execute(bytes,require(require('node:path').resolve(importsFile)),name,JSON.parse(argsJSON));
  console.log(JSON.stringify(result,(_,v)=>typeof v==='bigint'?v.toString():v));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
