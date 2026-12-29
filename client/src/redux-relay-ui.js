'use strict';
// Mounted by createRoomUI on desktop and Android. Credentials live for this page only.
module.exports=function setupRelay(room){
  const byId=id=>document.getElementById(id);
  const status=document.createElement('small');
  status.id='reduxRoute';
  status.setAttribute('role','status');
  byId('roomTitle').parentElement.after(status);
  room.link.reduxStatus=text=>status.textContent=text;
  byId('copyRoom').hidden=true;
  document.querySelector('label[for="inviteLink"]').textContent='Room code';
  document.querySelector('label[for="joinCode"]').textContent='Room code';
  const button=document.createElement('button');
  button.id='reduxRelay';
  button.type='button';
  button.className='ui-button ui-secondary';
  button.textContent='P2P / Relay';
  byId('entryTitle').parentElement.append(button);
  const dialog=document.createElement('dialog');
  dialog.id='reduxRelaySettings';
  dialog.setAttribute('aria-labelledby','reduxRelayTitle');
  dialog.innerHTML=`<form autocomplete="off">
    <h2 id="reduxRelayTitle">WebRTC / Online</h2>
    <p>Direct P2P is automatic. Only fill in TURN if you have a relay login. Settings last until you close the game.</p>
    <label>TURN host / port 3478<input name="host" spellcheck="false" required pattern="[a-zA-Z0-9.\\-]+" placeholder="Hostname or IPv4"></label>
    <label>Temporary username<input name="username" spellcheck="false" required></label>
    <label>Temporary password<input name="credential" type="password" autocomplete="new-password" required></label>
    <output role="status"></output>
    <div><button type="button">Test</button><button type="button">Direct only</button>
    <button type="button">Cancel</button><button type="submit">Apply TURN</button></div>
  </form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'),out=form.querySelector('output');
  const [test,direct,cancel]=form.querySelectorAll('button');
  const fields=['host','username','credential'];
  const read=()=>Object.fromEntries(fields.map(k=>[k,form.elements[k].value.trim()]));
  let pc,timer;
  function stop(){
    clearTimeout(timer);
    if(pc){pc.onicecandidate=null;pc.close();pc=null;}
    test.disabled=false;
  }
  button.onclick=()=>{
    for(const k of fields)form.elements[k].value=room.link.reduxRelay?.[k]||'';
    out.textContent='';
    dialog.showModal();
  };
  dialog.onclose=()=>{stop();form.reset();};
  cancel.onclick=()=>dialog.close();
  function apply(login){
    room.link.reduxRelay=login;
    button.textContent=login?'P2P / TURN configured':'P2P / Relay';
    dialog.close();
  }
  direct.onclick=()=>apply(null);
  form.onsubmit=e=>{e.preventDefault();const login=read();
    if(!Object.values(login).every(Boolean)){out.textContent='Complete all fields.';return;}
    apply(login);
  };
  form.oninput=()=>{stop();out.textContent='';};
  test.onclick=async()=>{
    const login=read(),relay=Object.values(login).some(Boolean);
    if(relay&&!form.reportValidity())return;
    let probe;
    try{
      probe=pc=new RTCPeerConnection({iceServers:reduxIce({reduxRelay:relay?login:null}).iceServers});
      test.disabled=true;
      out.textContent='Checking candidates...';
      let mapped=false,relayed=false;
      const finish=()=>{
        if(probe!==pc)return;
        out.textContent=(mapped?'STUN reachable':'No mapped candidate')+
          (relay?(relayed?' / TURN reachable':' / No relay candidate'):'')+'. A peer is needed to verify a match.';
        stop();
      };
      timer=setTimeout(finish,9000);
      probe.onicecandidate=({candidate})=>{
        if(!candidate)return finish();
        if(candidate.type==='srflx')mapped=true;
        if(candidate.type==='relay')relayed=true;
        if(mapped&&(!relay||relayed))finish();
      };
      probe.createDataChannel('test');
      await probe.setLocalDescription();
    }catch{
      if(probe&&probe!==pc)return;
      stop();out.textContent='WebRTC check failed. Verify network and settings.';
    }
  };
};
