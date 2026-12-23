import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const tests=['test-env-diagnose.js','test-runtime-contracts.js','test-jsvmp-interceptor-contract.js','test-runtime-state-continuity.js','test-timer-queue.js','test-crypto-provider.js','test-standard-providers.js','test-fallback-boundaries.js','test-final-three-regressions.js','test-webpack-followup.js','test-result-policy.mjs'];
tests.push('test-urlsearchparams.js', 'test-composition.js', 'test-auto-probe-and-patch.js');
const timeout=Number(process.env.ENV_TEST_TIMEOUT_MS ?? 20000);
if(!Number.isSafeInteger(timeout)||timeout<100||timeout>300000)throw new Error('ENV_TEST_TIMEOUT_MS must be an integer from 100 to 300000');
const results=[];
for(const test of tests){
 const r=spawnSync(process.execPath,['tests/'+test],{cwd:root,stdio:'inherit',timeout,killSignal:'SIGKILL'});
 const ok=!r.error&&r.status===0;
 results.push({test,ok,exit:r.status,signal:r.signal,error:r.error?.code});
 console.log(JSON.stringify(results.at(-1)));
}
console.log(JSON.stringify({total:results.length,failed:results.filter(r=>!r.ok).length,results}));
if(results.some(r=>!r.ok))process.exitCode=1;
