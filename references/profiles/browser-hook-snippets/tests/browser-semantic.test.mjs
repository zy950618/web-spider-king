import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const profileRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export async function run(label='after') {
 const req=createRequire(process.env.HOOK_BROWSER_PACKAGE || path.join(profileRoot,'package.json'));
 const {chromium}=req(process.env.HOOK_BROWSER_MODULE || 'patchright');
 const binary=process.env.HOOK_BROWSER_EXECUTABLE;
 if (!binary || !fs.existsSync(binary)) throw new Error('Set HOOK_BROWSER_EXECUTABLE to an installed Chromium executable; browser tests never silently skip.');
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'hook-oracle-'));
 const report={binary,profile,started:new Date().toISOString(),cases:[]};
 const server=http.createServer((q,s)=>{s.setHeader('Content-Type',q.url.startsWith('/api/')?'text/plain':'text/html');s.end(q.url.startsWith('/api/')?'ok':'<!doctype html><title>hook oracle</title>');});
 let browser;
 try {
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await chromium.launchPersistentContext(profile,{executablePath:binary,headless:true,args:['--disable-background-networking','--disable-component-update','--disable-sync']});
  await browser.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  for(const file of ['storage','cookie_header','xhr_fetch','crypto_api']) {
   const source=fs.readFileSync(path.join(profileRoot,'scripts',file+'.js'),'utf8');
   for(const kind of ['basic','boundary','lifecycle','identity','proxy','cleanup','value-throw','read-remove','own-descriptor','serialization','rejection']) {
    const values=[];
    for(const hooked of [false,true]) {
     const page=await browser.newPage();
     await page.goto(`http://127.0.0.1:${server.address().port}/`);
     values.push(await page.evaluate(async ({file,kind,source,hooked})=>{
      const key={storage:'storage',cookie_header:'cookieHeader',xhr_fetch:'xhrFetch',crypto_api:'cryptoApi'}[file];
      const install=()=>{if(hooked)(0,eval)(source);};
      const restore=()=>window.__spiderHooks?.[key]?.restore();
      const attempt=fn=>{try{return fn();}catch(e){return e.name;}};
      if(kind==='serialization') {
       let calls=0;Object.defineProperty(Object.prototype,'toJSON',{configurable:true,value(){calls++;return 'unexpected';}});
       install();
       if(file==='storage')localStorage.setItem('auth-token','x');
       if(file==='cookie_header')document.cookie='auth-token=x';
       if(file==='xhr_fetch')await fetch('/api/x');
       if(file==='crypto_api')await crypto.subtle.digest('SHA-256',new Uint8Array([1]));
       delete Object.prototype.toJSON;return calls;
      }
      if(kind==='rejection' && ['xhr_fetch','cookie_header','crypto_api'].includes(file)) {
       let reactions=0;const token=Promise.resolve('ok');token.then=()=>{reactions++;throw new Error('then getter');};
       const originalThen=Promise.prototype.then;Promise.prototype.then=function(...args){reactions++;return originalThen.apply(this,args);};
       if(file==='crypto_api')SubtleCrypto.prototype.digest=()=>token;else window.fetch=()=>token;
       install();const result=file==='crypto_api'?crypto.subtle.digest('SHA-256',new Uint8Array()):fetch('/api/x');
       Promise.prototype.then=originalThen;return {same:result===token,reactions};
      }
      if(file==='storage') {
       const original=Storage.prototype.setItem; install();
       if(kind==='lifecycle'){install();restore();return Storage.prototype.setItem===original;}
       if(kind==='identity'){const later=function(){};Storage.prototype.setItem=later;restore();return Storage.prototype.setItem===later;}
       if(kind==='value-throw'){let calls=0;const marker=new RangeError('sentinel');let same=false;try{localStorage.setItem('auth-token',{get toString(){calls++;return ()=>{calls++;throw marker;};}});}catch(e){same=e===marker;}return {calls,same};}
       if(kind==='read-remove'){let calls=0;const key={toString(){calls++;return 'auth-token';}};localStorage.setItem('auth-token','x');const value=localStorage.getItem(key);localStorage.removeItem(key);return {calls,value,removed:localStorage.getItem('auth-token')};}
       const trace=[];const obj=n=>({get toString(){trace.push(n+'get');return ()=>{trace.push(n+'call');if(kind==='boundary')throw new RangeError('sentinel');return n==='key'?'auth-token':'value';};}});
       const result=attempt(()=>localStorage.setItem(kind==='basic'?'auth-token':obj('key'),kind==='basic'?'v':obj('value')));
       return {trace,result,value:localStorage.getItem('auth-token')};
      }
      if(file==='cookie_header' && !['identity','proxy'].includes(kind)) {
       if(kind==='own-descriptor'){let reads=0,writes=0;const d={configurable:true,enumerable:false,get(){reads++;return 'custom';},set(v){writes++;}};Object.defineProperty(document,'cookie',d);install();document.cookie='auth-token=x';const value=document.cookie;restore();const restored=Object.getOwnPropertyDescriptor(document,'cookie');return {reads,writes,value,same:restored.get===d.get&&restored.set===d.set,enumerable:restored.enumerable};}
       let owner=document;while(owner&&!Object.hasOwn(owner,'cookie'))owner=Object.getPrototypeOf(owner);
       const descriptor=Object.getOwnPropertyDescriptor(owner,'cookie');install();
       if(kind==='lifecycle'){install();restore();return {own:Object.hasOwn(document,'cookie'),same:Object.getOwnPropertyDescriptor(owner,'cookie').set===descriptor.set};}
       if(kind==='cleanup'){const later={configurable:true,get(){return 'later';},set(){}};Object.defineProperty(owner,'cookie',later);restore();return Object.getOwnPropertyDescriptor(owner,'cookie').get===later.get;}
       let calls=0;const result=attempt(()=>{document.cookie=kind==='basic'?'auth-token=v; Path=/':{toString(){calls++;throw new RangeError('sentinel');}};});
       const get=Object.getOwnPropertyDescriptor(document,'cookie')?.get || Object.getOwnPropertyDescriptor(owner,'cookie').get;
       return {calls,result,cookie:document.cookie,own:Object.hasOwn(document,'cookie'),wrongThis:attempt(()=>get.call({}))};
      }
      if(file==='xhr_fetch'||file==='cookie_header') {
       if(kind==='identity') {
        const token=Promise.resolve('ok'), receiver={}, input={}, init={}, marker=new RangeError('same');let seen;
        window.fetch=function(...args){seen=[this===receiver,args[0]===input,args[1]===init,args.length];return token;};install();
        const same=window.fetch.call(receiver,input,init)===token;
        const later=()=>token;window.fetch=later;restore();const preserved=window.fetch===later;
        window.fetch=()=>{throw marker;};install();let exact=false;try{fetch('/api/x');}catch(e){exact=e===marker;}restore();return {same,seen,preserved,exact};
       }
       if(kind==='proxy') {let traps=[];const init=new Proxy({method:'GET'},{get(t,k,r){traps.push('get:'+String(k));return Reflect.get(t,k,r);},getOwnPropertyDescriptor(t,k){traps.push('desc:'+String(k));return Reflect.getOwnPropertyDescriptor(t,k);}});install();await fetch('/api/x',init);return traps;}
       const original=XMLHttpRequest.prototype.send;install();
       if(kind==='lifecycle'){install();restore();return XMLHttpRequest.prototype.send===original;}
       const x=new XMLHttpRequest(),trace=[];let listeners=0;
       const add=x.addEventListener,remove=x.removeEventListener;
       x.addEventListener=function(...a){listeners++;return add.apply(this,a);};x.removeEventListener=function(...a){listeners--;return remove.apply(this,a);};
       if(kind==='boundary'){const result=attempt(()=>x.send());return {result,listeners};}
       x.open('GET','/api/x');x.onreadystatechange=()=>trace.push(x.readyState);const done=new Promise(r=>x.onloadend=r);
       x.send();trace.push('sent');if(kind==='cleanup')restore();await done;return {trace,listeners,text:x.responseText};
      }
      const original=SubtleCrypto.prototype.digest;
      if(kind==='identity'){const token=Promise.resolve(new ArrayBuffer(0));SubtleCrypto.prototype.digest=()=>token;install();const same=crypto.subtle.digest('SHA-256',new Uint8Array())===token;const later=()=>token;SubtleCrypto.prototype.digest=later;restore();return {same,preserved:SubtleCrypto.prototype.digest===later};}
      install();if(kind==='lifecycle'){install();restore();return SubtleCrypto.prototype.digest===original;}
      let calls=[];const algorithm=kind==='proxy'?new Proxy({name:'SHA-256'},{get(t,k,r){calls.push('get:'+String(k));return Reflect.get(t,k,r);},getOwnPropertyDescriptor(t,k){calls.push('desc:'+String(k));return Reflect.getOwnPropertyDescriptor(t,k);}}):{get name(){calls.push('name');if(kind==='boundary')throw new RangeError('sentinel');return 'SHA-256';}};
      let result;try{result=Array.from(new Uint8Array(await crypto.subtle.digest(algorithm,new Uint8Array([1]))));}catch(e){result=e.name;}const a=new Uint8Array(4);return {calls,result,randomIdentity:crypto.getRandomValues(a)===a,wrongThis:attempt(()=>Crypto.prototype.getRandomValues.call({},a))};
     },{file,kind,source,hooked}));
     await page.close();
    }
    report.cases.push({file,kind,oracle:values[0],hooked:values[1],status:JSON.stringify(values[0])===JSON.stringify(values[1])?'pass':'fail'});
   }
  }
  for (const enabled of [false,true]) {
   const page=await browser.newPage();
   try {
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const sources=['xhr_fetch','crypto_api','cookie_header','storage'].map(file=>fs.readFileSync(path.join(profileRoot,'scripts',file+'.js'),'utf8'));
    const result=await page.evaluate(async ({sources,enabled})=>{
     const logs=[];const log=console.log;console.log=(label,json)=>{if(typeof json==='string'&&json.startsWith('{'))logs.push([label,JSON.parse(json)]);};
     try {
      sources.forEach(source=>(0,eval)(source));
      const hooks=window.__spiderHooks;
      hooks.xhrFetch.config.observeResponse=enabled;hooks.cryptoApi.config.observeResponse=enabled;
      hooks.xhrFetch.setFetchSnapshot('/api/x',{url:'/api/x',method:'POST',bodyType:'string',bodyLength:3,headerCount:1});
      hooks.cookieHeader.setFetchSnapshot('/api/x',{url:'/api/x',method:'POST',headers:[{name:'authorization',valueLength:1}]});
      await fetch('/api/x',{method:'POST',body:'abc',headers:{authorization:'x'}});
      await crypto.subtle.digest('SHA-256',new Uint8Array([1]));
      const xhr=new XMLHttpRequest();xhr.open('GET','/api/x');
      await new Promise(resolve=>{xhr.onloadend=resolve;xhr.send();});
      document.cookie='auth-token=x';localStorage.setItem('auth-token','x');
      const has=label=>logs.some(e=>e[0]===label);
      return {send:logs.some(e=>e[0]==='[spider-fetch-send]'&&e[1].method==='POST'&&e[1].bodyLength===3),header:has('[spider-fetch-header]'),cookie:has('[spider-cookie-set]'),storage:has('[spider-storage]'),fetch:has('[spider-fetch-response]')===enabled,xhr:has('[spider-xhr-response]')===enabled,crypto:logs.some(e=>e[0]==='[spider-webcrypto-result]'&&e[1].outputLength===32)===enabled,cleanup:hooks.xhrFetch.pendingListeners===0};
     } finally {Object.values(window.__spiderHooks||{}).forEach(h=>h.restore());console.log=log;}
    },{sources,enabled});
    report.cases.push({kind:'capability-'+(enabled?'bounded':'default'),result,status:Object.values(result).every(Boolean)?'pass':'fail'});
   } finally {await page.close();}
  }
 }catch(e){report.error=e.stack;}finally{
  await browser?.close();await new Promise(r=>server.close(r));fs.rmSync(profile,{recursive:true,force:true});report.released=true;report.finished=new Date().toISOString();
  if (process.env.HOOK_REPORT_DIR) { const out=process.env.HOOK_REPORT_DIR;fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,`hook-${label}-results.json`),JSON.stringify(report,null,2)); }
 }
 console.log(JSON.stringify(report,null,2));if(report.error||report.cases.some(c=>c.status==='fail'))process.exitCode=1;
 return report;
}
if(process.argv[1]===fileURLToPath(import.meta.url))await run(process.argv[2]||'after');
