'use strict';
// Injected into the pinned launcher. One link per local driver keeps node
// assignment, loss recovery and car selection in the existing room protocol.
module.exports=function onlineDrivers(room,Net,build,limit,launch) {
  const extras=[];
  const ready=document.getElementById('readyRoom');
  const button=document.createElement('button'),dialog=document.createElement('dialog');
  button.className='ui-button ui-secondary';
  button.type='button';
  ready.before(button);
  dialog.style.cssText='color:white;background:linear-gradient(135deg,#113b77,#06132d);border:1px solid #53caff;border-top:4px solid orange;padding:22px;width:min(90vw,520px);font:600 16px system-ui';
  document.body.append(dialog);
  const pads=()=>Array.from(navigator.getGamepads?.()||[]).filter(p=>p?.connected).map(p=>p.index);
  let first=null,message='',primary,deadline,lastView;
  const member=s=>room.members.find(m=>m.id===s.link.id);
  const available=()=>limit-room.members.length-room.pending.length-room.reserved.length-room.waiters.length;
  const devices=()=>[...pads(),'keys'];
  const free=()=>devices().filter(d=>first!==d&&!extras.some(s=>s.device===d));
  function remove(s,reason='') {
    const i=extras.indexOf(s);
    if(i<0)return;
    extras.splice(i,1);
    clearTimeout(s.timer);
    try{s.link.hostConn?.close();}catch{/* Peer already gone. */}
    s.link.disconnect();
    message=reason;
    render();
  }
  function render(){
    const visible=room.active&&room.phase==='lobby'&&!window.ScudRedux?.lan?.active;
    button.hidden=!visible;
    if(!visible){
      if(dialog.open)dialog.close();
      if(room.phase!=='playing'){
        for(const s of extras.slice())remove(s);
        first=null;
        message='';
      }
      return;
    }
    button.textContent='Local drivers · '+(extras.length+1)+'/4';
    if(!dialog.open)return;
    if(first===null||(!extras.length&&!devices().includes(first)))first=devices()[0];
    // Health and ping snapshots must not steal focus while choosing a pad.
    const view=JSON.stringify([first,devices(),message,available(),room.members.length,
      room.settings.customPaint,extras.map(s=>[s.device,s.profile,member(s)?.ready])]);
    if(view===lastView)return;
    lastView=view;
    dialog.replaceChildren();
    function line(text){
      const el=document.createElement('p');el.textContent=text;dialog.append(el);return el;
    }
    function action(parent,label,fn,disabled=false){
      const b=document.createElement('button');
      b.type='button';b.className='ui-button ui-secondary';b.textContent=label;b.disabled=disabled;
      b.style.margin='4px';b.onclick=fn;parent.append(b);
    }
    line('LOCAL DRIVERS   /   '+room.members.length+' of '+limit+' seats taken');
    const label=d=>d==='keys'?'Keyboard':'Gamepad '+(d+1);
    const row=line('P1 · '+label(first));
    action(row,'Switch input',()=>{first=free()[0];render();},!free().length||extras.length>0);
    for(const [i,s] of extras.entries()){
      const m=member(s),r=line('P'+(i+2)+' · '+label(s.device));
      if(room.settings.customPaint){
        const profiles=window.ScudReduxProfiles;
        const choices=[{id:null,name:'Stock'},...profiles.list().filter(p=>
          p.id!==profiles.id && !extras.some(other=>other!==s && other.profile===p.id))];
        const at=Math.max(0,choices.findIndex(p=>p.id===s.profile));
        action(r,'GT Studio: '+choices[at].name,()=>{
          s.profile=choices[(at+1)%choices.length].id;
          render();
        },!!m?.ready||choices.length===1);
      }
      action(r,!m?'Waiting for host':m.ready?'Ready ✓':'Ready',()=>s.link.hostConn.send({t:'ready',value:!m.ready}),!m);
      action(r,'Remove',()=>remove(s));
    }
    const full=available()<=0;
    for(const d of free())action(dialog,'+ '+label(d),()=>add(d),full||extras.length>=3);
    line(message||(full?'Room full':extras.length===3?'Four local drivers connected.':
      'Connect a gamepad and press a button to detect it. Confirm each extra driver here, then ready P1 in the lobby.'));
    action(dialog,'Back to lobby',()=>dialog.close());
  }
  function begin(){
    if(!primary||extras.some(s=>!s.session))return;
    clearTimeout(deadline);
    const group=[{device:first,link:room.link,session:primary},...extras];
    primary=null;
    launch(group);
  }
  function loopback(s){
    const id=crypto.randomUUID(),net=s.link;
    const close=()=>{
      if(!server.open)return;
      server.open=client.open=false;
      room.link.onDisconnect(server);
      net.onDisconnect(client);
    };
    // Copy packets just as a DataChannel would; the engine reuses its buffers.
    const server={peer:id,open:true,close,send:d=>net.receive(structuredClone(d),client)};
    const client={open:true,close,send:d=>room.link.receive(structuredClone(d),server)};
    net.peer={id,destroy:close};
    net.hostConn=client;
    room.link.onConnect(server);
    net.onConnect(client);
    if(room.pending.some(p=>p.id===id))room.approve(id);
  }
  async function add(device){
    if(!room.active||room.phase!=='lobby'||extras.length>=3||available()<=0||!free().includes(device))return;
    message='';
    const net=new Net(),s={device,link:net};
    extras.push(s);
    room.ready(false);
    render();
    const name=room.name.slice(0,16)+' · '+(device==='keys'?'Keys':'Pad '+(device+1));
    net.onConnect=c=>{
      if(!extras.includes(s)){c.close();net.disconnect();return;}
      c.send({t:'hello',build,name,localDriver:true});
    };
    net.onFailure=reason=>remove(s,reason);
    net.onDisconnect=()=>{if(room.phase!=='playing')remove(s,'Driver disconnected.');};
    net.onMessage=(d,c)=>{
      if(d.t==='ping')c.send({t:'pong',ts:d.ts});
      if(d.t==='refused')remove(s,d.reason);
      if(d.t==='welcome')clearTimeout(s.timer);
    };
    net.onSession=session=>{s.session=session;begin();};
    net.onRacing=racing=>net.hostConn?.send({t:'phase',racing});
    net.onSignaling=()=>{};
    s.timer=setTimeout(()=>remove(s,'Driver approval timed out.'),60000);
    try {
      if(room.isHost)loopback(s);
      else {
        await net.join(room.code,name);
        if(!extras.includes(s))net.disconnect();
      }
    } catch(e){remove(s,e.message||'Connection failed.');}
  }
  const change=room.onChange;
  room.onChange=state=>{change(state);render();};
  button.onclick=()=>{dialog.showModal();render();};
  for(const event of ['gamepadconnected','gamepaddisconnected'])window.addEventListener(event,render);
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  render();
  return session=>{
    for(const s of extras.slice())if(!member(s))remove(s);
    if(!extras.length)return false;
    primary=session;
    deadline=setTimeout(()=>{if(primary)location.reload();},15000);
    begin();
    return true;
  };
};
