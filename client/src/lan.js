'use strict';
// The game still owns WebRTC, admission and racing. Only the host opens
// listeners. Discovery never advertises a URL or accepts one from a peer.
const dgram = require('node:dgram');
const os = require('node:os');
const {randomUUID} = require('node:crypto');
const {WebSocketServer} = require('ws');

const PORT = 47832;
const protocol = 'scud-redux/1';
const validCode = code => typeof code==='string' && /^[A-Z2-9]{5}$/.test(code);
const ipv4 = ip=>ip.split('.').reduce((n,b)=>(n<<8)|Number(b),0);
function networks() {
  return Object.values(os.networkInterfaces()).flat().filter(i=>i.family==='IPv4' &&
    /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(i.address));
}
function local(ip) {
  return networks().some(i=>((ipv4(i.address)^ipv4(ip)) & ipv4(i.netmask))===0);
}
function browse() {
  const udp=dgram.createSocket('udp4');
  const rooms=new Map(), nonce=randomUUID();
  return new Promise((resolve,reject)=>{
    let timer;
    function finish(error) {
      clearTimeout(timer);
      udp.close();
      if(error) reject(error);
      else resolve([...rooms.values()]);
    }
    udp.on('error',finish);
    udp.on('message',(data,r)=>{
      if(data.length>512 || r.port!==PORT || rooms.size>=64) return;
      let msg;
      try { msg=JSON.parse(data); } catch { return; }
      if(msg?.nonce!==nonce || !validCode(msg.code) || !local(r.address)) return;
      if(!rooms.has(msg.code)) rooms.set(msg.code,{code:msg.code,address:r.address,
        name:String(msg.name||'Driver').slice(0,24),players:Math.max(1,Math.min(8,msg.players|0))});
    });
    udp.bind(0,()=>{
      udp.setBroadcast(true);
      const targets=new Set(['127.0.0.1']);
      for(const i of networks()) {
        if(i.internal || i.cidr?.endsWith('/32')) continue;
        const n=ipv4(i.address)|~ipv4(i.netmask);
        targets.add([24,16,8,0].map(k=>(n>>>k)&255).join('.'));
      }
      // A disconnected virtual adapter must not fail the other adapters.
      for(const ip of targets) udp.send(protocol+' '+nonce,PORT,ip,()=>{});
      timer=setTimeout(()=>finish(),800);
    });
  });
}

function createLan() {
  let current, search;
  function stop() {
    const state=current;
    current=null;
    if(!state) return;
    clearInterval(state.timer);
    for(const c of state.server.clients) c.terminate();
    state.server.close();
    try { state.udp.close(); } catch { /* not bound */ }
  }
  async function host(code,name) {
    if(!validCode(code)) throw Error('Invalid room code');
    stop();
    const id='scudp-'+code;
    const udp=dgram.createSocket('udp4');
    const server=new WebSocketServer({port:PORT,host:'0.0.0.0',path:'/peerjs',maxPayload:65536,
      verifyClient:({req,origin})=>/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) &&
        local(req.socket.remoteAddress) && server.clients.size<24});
    const state=current={udp,server,players:1};
    const peers=new Map();
    const fail=()=>{if(state===current) stop();};
    server.on('connection',(ws,req)=>{
      const src=new URL(req.url,'http://localhost').searchParams.get('id');
      const master=src===id && req.socket.remoteAddress==='127.0.0.1';
      ws.on('error',()=>ws.terminate());
      if(peers.has(src) || (!master && !/^guest-[a-f0-9-]{36}$/.test(src))) return ws.close();
      peers.set(src,ws);
      ws.on('close',()=>peers.delete(src));
      ws.alive=true;
      ws.on('pong',()=>{ws.alive=true;});
      ws.on('message',raw=>{
        let msg;
        try { msg=JSON.parse(raw); } catch { return ws.close(); }
        if(!['OFFER','ANSWER','CANDIDATE','LEAVE'].includes(msg?.type)) return;
        if(master ? msg.dst===id : msg.dst!==id) return;
        const dest=peers.get(msg.dst);
        if(!dest) return ws.send(JSON.stringify({type:'EXPIRE',src:msg.dst}));
        if(dest.bufferedAmount<262144) dest.send(JSON.stringify({...msg,src}));
      });
      ws.send('{"type":"OPEN"}');
    });
    udp.on('message',(raw,r)=>{
      if(!peers.has(id) || raw.length!==protocol.length+37 || !raw.toString().startsWith(protocol+' ') || !local(r.address)) return;
      udp.send(JSON.stringify({nonce:raw.toString().slice(-36),code,name:String(name).slice(0,24),
        players:state.players}),r.port,r.address,()=>{});
    });
    try {
      await new Promise((resolve,reject)=>{
        server.once('error',reject);
        udp.once('error',reject);
        server.once('listening',()=>udp.bind(PORT,resolve));
      });
    } catch(error) { fail(); throw error; }
    server.on('error',fail);
    udp.on('error',fail);
    state.timer=setInterval(()=>{
      for(const ws of server.clients) {
        if(!ws.alive) ws.terminate();
        else { ws.alive=false; ws.ping(); }
      }
    },15000);
    return {address:'127.0.0.1',port:PORT};
  }
  return {stop,async request(op,data) {
    if(op==='stop') return stop();
    if(op==='host') return host(data.code,data.name);
    if(op==='count') {
      if(current) current.players=Math.max(1,Math.min(8,data|0));
      return;
    }
    if(op==='browse' || op==='find') {
      const list=await (search??=browse().finally(()=>{search=null;}));
      if(op==='browse') return list;
      const found=list.find(r=>r.code===data);
      if(!found) throw Error('Room not found on this network.');
      return {...found,port:PORT};
    }
    throw Error('Unknown LAN operation');
  }};
}
module.exports={createLan};
