import {isDeepStrictEqual} from 'node:util';
const transportErrors = {
 'webapi/fetch.js': {type:'error',name:'TypeError',message:'HTTP transport is not implemented; inject a native fetch provider or use explicit network fixtures.'},
 'webapi/network.js': {type:'error',name:'TypeError',message:'HTTP transport is not implemented'},
 'webapi/xhr.js': {type:'error',name:'Error',message:'network'},
};
export function classify(c, baseline, result, candidate=result) {
 if (result.phase === 'load' || ['timeout','harness-error'].includes(result.type))
  return {status:'fail',classification:'local-execution-error'};
 if (baseline.type === 'harness-error' || baseline.type === 'timeout')
  return {status:'fail',classification:'oracle-error'};
 if (c.unsupported) {
  if (c.kind === 'transport') {
   const ok = baseline.type === 'value' && isDeepStrictEqual(result,transportErrors[c.module]);
   return {status:ok?'unsupported':'fail',classification:ok?'transport-unimplemented':'transport-contract-error'};
  }
  const ok = Object.hasOwn(c,'expected') && isDeepStrictEqual(result,{type:'value',value:c.expected});
  return {status:ok?'unsupported':'fail',classification:ok?'custom-contract-verified':'custom-contract-error'};
 }
 const ok = baseline.type === 'value' && isDeepStrictEqual(baseline,candidate);
 return {status:ok?'pass':'fail',classification:ok?'matched':baseline.type!=='value'?'oracle-error':'semantic-difference'};
}
