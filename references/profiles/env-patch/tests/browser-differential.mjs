// Real native browser oracle; never install env modules into the baseline realm.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import http from 'node:http';
import {createHash,webcrypto} from 'node:crypto';
import {createRequire} from 'node:module';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {classify} from './result-policy.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const cases=JSON.parse(fs.readFileSync(new URL('./fixtures/browser-differential-cases.json',import.meta.url),'utf8'));
if(cases.length!==84)throw new Error('Browser fixture must contain the original 84 cases.');
const packagePath=path.resolve(process.env.HOOK_BROWSER_PACKAGE || path.join(root,'package.json'));
let chromium;
try {
 const req=createRequire(packagePath);
 ({chromium}=req(process.env.HOOK_BROWSER_MODULE || 'patchright'));
 if(typeof chromium?.launchPersistentContext!=='function')throw new Error('Module does not export chromium.launchPersistentContext');
}catch(cause){throw new Error('Browser dependency unavailable: set HOOK_BROWSER_PACKAGE to the dependency package.json and optionally HOOK_BROWSER_MODULE (default patchright). Browser tests never skip.',{cause});}
const binary=process.env.HOOK_BROWSER_EXECUTABLE;
if(!binary || !path.isAbsolute(binary) || !fs.existsSync(binary))throw new Error('Set HOOK_BROWSER_EXECUTABLE to an absolute installed Chromium executable path for the selected host. Browser tests never skip.');
const scratch=path.resolve(os.tmpdir());
fs.mkdirSync(scratch,{recursive:true});
const out=process.env.HOOK_BROWSER_REPORT_DIR?path.resolve(process.env.HOOK_BROWSER_REPORT_DIR):fs.mkdtempSync(path.join(scratch,'env-browser-report-'));
fs.mkdirSync(out,{recursive:true});
const reportName=process.argv[2] || 'browser-differential-results.json';
if(path.basename(reportName)!==reportName || reportName==='.' || reportName==='..')throw new Error('Report argument must be a filename; set HOOK_BROWSER_REPORT_DIR for its directory.');
const profile=fs.mkdtempSync(path.join(scratch,'env-oracle-'));
const hash=s=>createHash('sha256').update(s).digest('hex');
const wrappers={ 'core/ProxyMonitor.js':"o=>watch(o,'fixture')",'core/ProxyEnv.js':"o=>watch(o,'fixture')",'core/MonitorSystem.js':"o=>__createMonitoredElement__(function(){return o},'fixture')",'scripts/env_core.js':"o=>__env__.monitor(o,'fixture')"};
for(const c of cases){
 c.baselineExpression=c.expression;c.baselinePrelude=c.prelude;
 if(wrappers[c.module]) {
  c.oracle='unwrapped ECMAScript operation';
  c.baselineExpression=c.comparison==='pair-equality'?'probe(o=>o)':c.expression.replace(wrappers[c.module],'o=>o');
 }else c.oracle='native browser';
 if(c.module==='timer/timeout.js'&&c.expression.includes('__drainTimers__')) {
  c.baselineExpression=c.expression.replace('(()=>','(async()=>').replaceAll('__drainTimers__()','await new Promise(r=>setTimeout(r,20))');
  c.adaptation='Explicit local drain corresponds to waiting for browser timer tasks; not timing equivalence.';
 }
 if(c.module==='core/EnvMonitor.js'||c.module==='scripts/webpack_runtime.js')c.unsupported='Custom API has no native browser equivalent; original contract retained, absence is not a pass.';
}
function add(module,kind,expression,extra={}){const template=cases.find(c=>c.module===module);cases.push({id:module+':browser-'+kind,module,dependencies:template.dependencies,kind,expression,prelude:'',baselineExpression:expression,baselinePrelude:'',oracle:'native browser',...extra});}
for(const module of ['webapi/fetch.js','webapi/network.js'])add(module,'transport',"await (await fetch(__origin__+'/payload')).text()",{unsupported:'HTTP transport is not implemented without a provider; explicit fixtures are not HTTP evidence.'});
add('webapi/xhr.js','transport',"await new Promise((resolve,reject)=>{const x=new XMLHttpRequest();x.open('GET',__origin__+'/payload');x.onload=()=>resolve([x.status,x.responseText]);x.onerror=()=>reject(Error('network'));x.send()})",{unsupported:'HTTP transport is not implemented without a provider; explicit fixtures are not HTTP evidence.'});
add('webapi/xhr.js','abort-before-send',"(()=>{const x=new XMLHttpRequest();const events=[];x.onabort=()=>events.push('abort');x.onloadend=()=>events.push('loadend');x.open('GET',__origin__+'/payload');x.abort();x.abort();return [x.readyState,events]})()");
add('webapi/xhr.js','abort-active',"(()=>{const x=new XMLHttpRequest();const events=[];x.open('GET',__origin__+'/payload');x.onreadystatechange=()=>events.push(['state',x.readyState]);x.onabort=()=>events.push(['abort',x.readyState]);x.onloadend=()=>events.push(['end',x.readyState]);x.send();x.abort();return [x.readyState,events]})()",{dependencies:['dom/event.js','timer/timeout.js']});
add('webapi/xhr.js','reopen',"(()=>{const x=new XMLHttpRequest();x.open('GET',__origin__+'/payload');x.abort();x.open('GET',__origin__+'/payload');return x.readyState})()");
for(const kind of ['basic','boundary','lifecycle']) {
 const probe=`function probe(wrap){let reads=0;const marker={};const raw={get x(){reads++;return 7},method(){return this},boom(){throw marker}};const p=wrap(raw);const x=p.x;let sameError=false;try{p.boom()}catch(e){sameError=e===marker}return {reads,x,thisIsReceiver:p.method()===p,sameError,stableMethod:p.method===p.method}}`;
 const operation=kind==='basic'?"__EnvMonitor__.log('fixture','x',{})":kind==='boundary'?"__logUndefined__('x','fixture')":"__EnvMonitor__.clearLogs()";
 add('core/EnvMonitor.js',kind,`probe(o=>{${operation};return o})`,{prelude:probe,baselinePrelude:probe,baselineExpression:'probe(o=>o)',oracle:'unwrapped operation with monitor logging side effect'});
}
// Supplemental cases retain the original 93-row matrix as its first 93 rows.
for (const [kind,call] of [['scroll-area','scrollTo(30,40)'],['scroll-negative','scrollTo(-10,-20)'],['scroll-overflow','scrollTo(99999,99999)'],['scroll-options','scrollTo(30,40);scrollTo({top:50})']]) {
 add('bom/window.js',kind,`(()=>{${call};return [scrollX,scrollY]})()`,{
  prelude:'window.__webSpiderScrollDimensions={clientWidth:1280,clientHeight:720,scrollWidth:1600,scrollHeight:1200};',
  baselinePrelude:"document.body.style.cssText='margin:0;width:1600px;height:1200px';"});
}
add('webapi/runtime-contracts.js','task-order',`await (async()=>{const c=new MessageChannel();const seen=[];try{const done=new Promise(r=>{c.port2.onmessage=e=>{seen.push(e.data);Promise.resolve().then(()=>seen.push('micro-after-'+e.data));if(e.data===2)r()}});c.port1.postMessage(1);c.port1.postMessage(2);seen.push('sync');await Promise.resolve();seen.push('micro');await done;await Promise.resolve();return seen}finally{c.port1.close();c.port2.close()}})()`);
add('webapi/runtime-contracts.js','start-queue',`await (async()=>{const c=new MessageChannel();const seen=[];try{const done=new Promise(r=>c.port2.addEventListener('message',e=>{seen.push(e.data);if(e.data===2)r()}));c.port1.postMessage(1);await Promise.resolve();seen.push('before-start');c.port2.start();c.port1.postMessage(2);await done;return seen}finally{c.port1.close();c.port2.close()}})()`);
add('webapi/runtime-contracts.js','close-cancels',`await (async()=>{const c=new MessageChannel();let n=0;try{c.port2.onmessage=()=>n++;c.port1.postMessage(1);c.port2.close();await new Promise(r=>setTimeout(r,30));return n}finally{c.port1.close();c.port2.close()}})()`);
const server=http.createServer((q,s)=>{s.setHeader('Cache-Control','no-store');s.setHeader('Content-Type',q.url==='/payload'?'text/plain':'text/html');s.end(q.url==='/payload'?'native-loopback-payload':'<!doctype html><html><body></body></html>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin=`http://127.0.0.1:${server.address().port}`;
const report={binary,profile,origin,node:process.version,started:new Date().toISOString(),results:[],scope:'Original 84 cases plus explicit transport and EnvMonitor transparency cases. Native baseline contains no env modules. Console comparisons concern return/control flow only, not output formatting.'};
let browser;
const sourcePath=m=>path.join(root,m.startsWith('scripts/')?m:'env/'+m);
const strip=s=>s.replace(/^export default .*;\s*$/gm,'').replace(/^export \{.*\};\s*$/gm,'').replace(/^export const /gm,'const ');
const program=(prelude,expr)=>`(async()=>{try{${prelude}\nconst value=await (${expr});return value===undefined?{type:'undefined'}:{type:'value',value};}catch(e){return {type:'error',name:e.name,message:e.message}}})()`;
async function local(c, mutation){
 const sandbox={console:Object.fromEntries(['log','info','warn','error','debug','trace','table','dir','assert','group','groupEnd','time','timeEnd','count','countReset'].map(k=>[k,()=>{}])),__webSpiderCryptoProvider:webcrypto,__origin__:origin};sandbox.window=sandbox;sandbox.self=sandbox;
 sandbox.setTimeout=setTimeout;sandbox.clearTimeout=clearTimeout;
 sandbox.__webSpiderTaskScheduler=mutation==='microtask'?queueMicrotask:mutation==='inert'?()=>{}:callback=>setTimeout(callback,0);
 const ctx=vm.createContext(sandbox);
 try{for(const m of [...c.dependencies,c.module])vm.runInContext(strip(fs.readFileSync(sourcePath(m),'utf8')),ctx,{timeout:1500,filename:m});
 let timer;try{return JSON.parse(JSON.stringify(await Promise.race([vm.runInContext(program(c.prelude,c.expression),ctx,{timeout:1500}),new Promise(r=>{timer=setTimeout(()=>r({type:'timeout'}),2500)})])));}finally{clearTimeout(timer);}
 }catch(e){return {type:'error',phase:'load',name:e.name,message:e.message};}
}
try{
 browser=await chromium.launchPersistentContext(profile,{viewport:{width:1280,height:720},executablePath:binary,headless:true,timeout:20000,args:['--disable-background-networking','--disable-component-update','--disable-sync']});
 const versionSession=await browser.newCDPSession(browser.pages()[0]);report.browserVersion=await versionSession.send('Browser.getVersion');await versionSession.detach();
 await browser.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 for(const c of cases){
  await browser.clearCookies();const page=await browser.newPage();
  let baseline;
  try{await page.goto(origin);await page.evaluate(()=>{localStorage.clear();sessionStorage.clear()});
   baseline=await page.evaluate(async ({code,origin})=>{globalThis.__origin__=origin;return await (0,eval)(code)},{code:program(c.baselinePrelude,c.baselineExpression),origin});
  }catch(e){baseline={type:'harness-error',name:e.name,message:e.message};}finally{await page.close();}
  if(c.kind==='task-order') {
   report.schedulingNegativeControls=[];
   for(const mutation of ['microtask','inert']) {
    const actual=await local(c,mutation);
    report.schedulingNegativeControls.push({mutation,baseline,actual,rejected:JSON.stringify(actual)!==JSON.stringify(baseline)});
   }
  }
  const result=await local(c);const candidate=c.comparison==='pair-equality'&&result.type==='value'?{type:'value',value:result.value[1]}:result;
  const equality=JSON.stringify(baseline)===JSON.stringify(candidate);
  const {status,classification}=classify(c,baseline,result,candidate);
  report.results.push({...c,baseline,local:result,status,classification,difference:equality?null:{baseline,candidate},sourceHashes:Object.fromEntries([...c.dependencies,c.module].map(m=>[m,hash(fs.readFileSync(sourcePath(m)))])),caseHash:hash(JSON.stringify(c)),browserVersion:report.browserVersion.product});
 }
}catch(e){report.error=e.stack;process.exitCode=1;}finally{
 await browser?.close();await new Promise(r=>server.close(r));report.finished=new Date().toISOString();
 const counts=rows=>Object.fromEntries(['pass','fail','unsupported'].map(s=>[s,rows.filter(r=>r.status===s).length]));
 report.summary={total:report.results.length,modules:new Set(report.results.map(r=>r.module)).size,...counts(report.results),byKind:Object.fromEntries([...new Set(cases.map(c=>c.kind))].map(k=>[k,counts(report.results.filter(r=>r.kind===k))]))};
 report.summary.byClassification=Object.fromEntries([...new Set(report.results.map(r=>r.classification))].map(k=>[k,report.results.filter(r=>r.classification===k).length]));
 report.coverage=[...new Set(cases.map(c=>c.module))].map(module=>({module,kinds:[...new Set(report.results.filter(r=>r.module===module).map(r=>r.kind))],...counts(report.results.filter(r=>r.module===module))}));
 fs.writeFileSync(path.join(out,reportName),JSON.stringify(report,null,2)+'\n');
 if(report.schedulingNegativeControls?.some(c=>!c.rejected))process.exitCode=1;
 if(report.summary.fail || report.results.length!==cases.length)process.exitCode=1;
}
console.log(JSON.stringify({reportPath:path.join(out,reportName),summary:report.summary,error:report.error,failures:report.results.filter(r=>r.status==='fail').map(r=>({id:r.id,baseline:r.baseline,local:r.local}))},null,2));
