'use strict';
// Injected into the pinned transport on both platforms.
module.exports=function reduxIce(link){
  const iceServers=[{urls:'stun:stun.cloudflare.com:3478'},{urls:'stun:stun.l.google.com:19302'}];
  const login=link.reduxRelay;
  if(login){
    const {host,username,credential}=login;
    if(!/^[a-z0-9.-]+$/i.test(host)||!username||!credential)throw Error('Invalid relay settings.');
    iceServers.push({urls:['udp','tcp'].map(t=>'turn:'+host+':3478?transport='+t),username,credential});
  }
  const routes=new Map();
  function report(){
    link.reduxStatus?.([login?'TURN configured':'Direct only',...new Set(routes.values())].join(' · '));
  }
  function observe(c){
    const pc=c.peerConnection;
    if(!pc?.getStats){if(!c.open)c.on('open',()=>{if(c.peerConnection?.getStats)observe(c);});return;}
    routes.set(c,'Checking ICE');
    report();
    async function check(){
      if(routes.get(c)==='Checking ICE'){routes.set(c,'Connected');report();}
      try{
        const stats=await pc.getStats();
        if(!routes.has(c))return;
        const rows=Array.from(stats.values());
        const selected=rows.find(s=>s.type==='transport'&&s.selectedCandidatePairId);
        const pair=stats.get(selected?.selectedCandidatePairId)||rows.find(s=>s.type==='candidate-pair'&&s.nominated&&s.state==='succeeded');
        if(!pair)return;
        const local=stats.get(pair.localCandidateId),remote=stats.get(pair.remoteCandidateId);
        if(!local||!remote)return;
        const via=[local,remote].some(s=>s.candidateType==='relay')?'TURN':'P2P';
        const ms=Number.isFinite(pair.currentRoundTripTime)?' '+Math.round(pair.currentRoundTripTime*1000)+' ms':'';
        routes.set(c,via+ms);
        report();
      }catch{/* Some WebViews omit ICE statistics. */}
    }
    c.on('open',check);
    pc.addEventListener('connectionstatechange',()=>{if(pc.connectionState==='connected')check();});
    c.on('close',()=>{if(routes.delete(c))report();});
    if(c.open)check();
  }
  report();
  return {iceServers,relay:!!login,observe,stop:()=>routes.clear()};
};
