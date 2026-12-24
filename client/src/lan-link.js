'use strict';
// Injected into CentralLinkNet. The emulator sees the same ordered data,
// session and disconnect callbacks as the reliable online channel.
module.exports=async function connectLan(link,room,hosting) {
  const bridge=window.scudLan;
  const endpoint=hosting
    ? await bridge.request('host',{code:room,name:document.getElementById('driverName').value})
    : await bridge.request('find',room);
  const query=hosting?'key='+endpoint.key:'code='+room;
  const socket=new WebSocket('ws://'+endpoint.address+':'+endpoint.port+'/redux?'+query);
  socket.binaryType='arraybuffer';
  const clients=new Map();
  let stopped=false;
  // Resolving on TCP open alone would strand a guest if the room closed
  // between discovery and admission. Wait for its assigned transport ID.
  let acknowledge;
  function write(value) {
    if(socket.readyState===1) socket.send(value);
  }
  function drop(c) {
    if(!c?.open) return;
    c.open=false;
    clients.delete(c.id);
    if(link.session) link.leave(hosting?c.node:0);
    link.onDisconnect(c);
  }
  function accept(id) {
    const c={id,open:true,peer:hosting?'driver-'+id:'scudp-'+room,
      close(){
        if(hosting) write(JSON.stringify({id,close:true}));
        else socket.close();
        drop(c);
      },
      send(data){
        if(!c.open) return;
        if(data instanceof ArrayBuffer || ArrayBuffer.isView(data)){
          if(!hosting) return write(data);
          const packet=new Uint8Array(4+data.byteLength);
          new DataView(packet.buffer).setUint32(0,id);
          packet.set(new Uint8Array(data),4);
          write(packet);
        } else write(JSON.stringify(hosting?{id,data}:data));
      }};
    clients.set(id,c);
    if(!hosting) link.hostConn=c;
    link.onConnect(c);
  }
  link.isHost=hosting;
  link.relayReady=false;
  link.peer={id:hosting?'scudp-'+room:crypto.randomUUID(),destroy(){
    stopped=true;
    socket.close();
    if(hosting) void bridge.request('stop');
  }};
  socket.onmessage=({data})=>{
    if(stopped) return;
    if(data instanceof ArrayBuffer){
      const offset=hosting?4:0;
      if(data.byteLength!==1029+offset || !link.session) return;
      const c=clients.get(hosting?new DataView(data).getUint32(0):0);
      const record=new Uint8Array(data,offset);
      if(c && (!hosting || c.node===record[0]) && record[0]<8) link.simulate(record,c);
      return;
    }
    let msg;
    try { msg=JSON.parse(data); } catch { return; }
    if(!hosting && msg.assigned && !clients.size){
      link.peer.id='driver-'+msg.assigned;
      accept(0);
      return acknowledge();
    }
    if(hosting && msg.open) return accept(msg.id);
    const c=clients.get(hosting?msg.id:0);
    if(!c) return;
    if(hosting && msg.close) return drop(c);
    const d=hosting?msg.data:msg;
    if(typeof d?.t!=='string') return;
    if(hosting && (['start','linked','lping'].includes(d.t) ||
        (d.t==='joined' && (!c.node || d.node!==c.node)))) return;
    link.simulate(d,c);
  };
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>socket.close(),8000);
    acknowledge=()=>{clearTimeout(timer);resolve();};
    socket.onclose=()=>{
      clearTimeout(timer);
      if(stopped) { reject(Error('LAN cancelled')); return; }
      for(const c of clients.values()) drop(c);
      if(hosting) link.onSignaling(false);
      reject(Error('LAN disconnected'));
    };
    if(hosting) socket.onopen=acknowledge;
  });
  return room;
};
