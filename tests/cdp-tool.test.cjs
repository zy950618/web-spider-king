const assert=require('node:assert/strict');
const http=require('node:http');
const crypto=require('node:crypto');
const {CDP,selectPage}=require('../scripts/cdp-tool.cjs');
(async()=>{
 const sockets=new Set();
 const server=http.createServer((q,s)=>s.end(JSON.stringify([{id:'chosen',type:'page',webSocketDebuggerUrl:`ws://127.0.0.1:${server.address().port}/ws`}])));
 server.on('connection',s=>{sockets.add(s);s.on('close',()=>sockets.delete(s));});
 server.on('upgrade',(req,socket)=>{
  if(req.url!=='/ws'){socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');return;}
  const accept=crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  let pending=Buffer.alloc(0);
  socket.on('data',data=>{
   pending=Buffer.concat([pending,data]);
   while(pending.length>=6){
    const size=pending[1]&127;if(size>=126){socket.destroy();return;}if(pending.length<6+size)return;
    const opcode=pending[0]&15,mask=pending.subarray(2,6),body=Buffer.from(pending.subarray(6,6+size));pending=pending.subarray(6+size);
    for(let i=0;i<body.length;i++)body[i]^=mask[i%4];
    if(opcode===8){socket.end(Buffer.from([0x88,0]));return;}
    const message=JSON.parse(body);
    if(message.method==='wait')continue;
    if(message.method==='disconnect'){socket.destroy();return;}
    const response=Buffer.from(JSON.stringify({id:message.id,result:{ok:true}}));socket.write(Buffer.concat([Buffer.from([0x81,response.length]),response]));
   }
  });
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const endpoint=`http://127.0.0.1:${server.address().port}`;
 try{
  await assert.rejects(selectPage(endpoint,''),/explicit/);
  await assert.rejects(selectPage(endpoint,'other'),/missing/);
  const url=await selectPage(endpoint,'chosen');
  const client=await CDP.connect(url,{timeout:100});
  assert.deepEqual(await client.send('ok'),{ok:true});
  await assert.rejects(client.send('wait'),/timeout/);
  await assert.rejects(client.send('disconnect'),/disconnected/);
  assert.equal(client.pending.size,0);
  await assert.rejects(CDP.connect(endpoint.replace('http:','ws:')+'/no-upgrade',{timeout:50}));
  console.log('CDP fake-server selection, response, timeout, disconnect passed');
 }finally{for(const s of sockets)s.destroy();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
