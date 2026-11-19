// Node >=22: native WebSocket and fetch, no implicit page selection.
async function selectPage(endpoint,id,timeout=5000){
 if(!id)throw new Error('explicit target id required');
 const response=await fetch(new URL('/json/list',endpoint),{signal:AbortSignal.timeout(timeout)});
 if(!response.ok)throw new Error('target listing HTTP '+response.status);
 const pages=await response.json();
 const matches=pages.filter(p=>p.id===id && p.type==='page');
 if(matches.length!==1 || !matches[0].webSocketDebuggerUrl)throw new Error('target id missing or ambiguous');
 return matches[0].webSocketDebuggerUrl;
}
class CDP {
 constructor(socket,timeout){this.socket=socket;this.timeout=timeout;this.pending=new Map();this.next=1;this.closed=false;}
 fail(error){
  this.closed=true;
  for(const item of this.pending.values()){clearTimeout(item.timer);item.reject(error);}
  this.pending.clear();
 }
 static connect(url,{timeout=5000,WebSocketImpl=globalThis.WebSocket}={}){
  if(!WebSocketImpl)return Promise.reject(new Error('missing native WebSocket: requires Node >=22'));
  return new Promise((resolve,reject)=>{
   const socket=new WebSocketImpl(url);
   const client=new CDP(socket,timeout);
   let connected=false;
   const timer=setTimeout(()=>{client.fail(new Error('connect timeout'));reject(new Error('connect timeout'));socket.close();},timeout);
   const fail=()=>{clearTimeout(timer);const error=new Error('CDP disconnected');client.fail(error);if(!connected)reject(error);try{socket.close();}catch{}};
   socket.addEventListener('error',fail);
   socket.addEventListener('close',()=>{clearTimeout(timer);client.fail(new Error('CDP disconnected'));if(!connected)reject(new Error('connection closed'));});
   socket.addEventListener('open',()=>{clearTimeout(timer);if(client.closed){socket.close();return;}connected=true;resolve(client);});
   socket.addEventListener('message',event=>{
    let message;try{message=JSON.parse(event.data);}catch{client.fail(new Error('invalid CDP JSON'));socket.close();return;}
    const item=client.pending.get(message.id);if(!item)return;
    clearTimeout(item.timer);client.pending.delete(message.id);
    if(message.error)item.reject(new Error(JSON.stringify(message.error)));else item.resolve(message.result);
   });
  });
 }
 send(method,params={}){
  if(this.closed)return Promise.reject(new Error('CDP closed'));
  return new Promise((resolve,reject)=>{
   const id=this.next++;
   const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('CDP command timeout'));},this.timeout);
   this.pending.set(id,{resolve,reject,timer});
   try{this.socket.send(JSON.stringify({id,method,params}));}catch(error){clearTimeout(timer);this.pending.delete(id);reject(error);}
  });
 }
 close(){this.fail(new Error('CDP closed'));this.socket.close();}
}
module.exports={CDP,selectPage};
if(require.main===module)(async()=>{
 const [endpoint,id,method,params='{}']=process.argv.slice(2);
 if(!endpoint||!id||!method)throw new Error('Usage: node cdp-tool.cjs http://127.0.0.1:9222 target-id Method paramsJSON');
 const client=await CDP.connect(await selectPage(endpoint,id));
 try{console.log(JSON.stringify(await client.send(method,JSON.parse(params))));}finally{client.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
