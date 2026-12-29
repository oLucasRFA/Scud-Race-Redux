'use strict';
// Browser test with the real room and node assignment, no external signaling.
module.exports=async page=>{
  await page.waitForFunction(()=>window.__d2room,null,{timeout:12000});
  console.log(await page.evaluate(async()=>{
    const room=window.__d2room,net=room.link;
    const {BUILD_ID}=await import('/version.js');
    const assert=(v,msg)=>{if(!v)throw Error(msg);};
    navigator.getGamepads=()=>[0,1,2,3].map(index=>({id:'Xbox',index,connected:true,buttons:[],axes:[]}));
    net.host=async()=>{net.isHost=true;net.peer={id:'host'};return 'ABCDEF';};
    await room.create('Host');
    const button=document.querySelector('#readyRoom').previousElementSibling;
    button.click();
    const dialog=document.querySelector('dialog[open]');
    const click=text=>Array.from(dialog.querySelectorAll('button')).find(b=>b.textContent===text).click();
    for(let i=1;i<4;i++)click('+ Gamepad '+(i+1));
    assert(room.members.length===4,'four local seats');
    assert(Array.from(dialog.querySelectorAll('button')).find(b=>b.textContent==='+ Keyboard').disabled,'local cap');
    click('Remove');
    assert(room.members.length===3,'release seat');
    click('+ Keyboard');
    for(let i=0;i<3;i++)click('Ready');
    click('Back to lobby');
    const replies=[];
    for(let i=4;i<=8;i++){
      const c={peer:'peer'+i,open:true,send:d=>replies.push(d)};
      net.onConnect(c);
      net.onMessage({t:'hello',build:BUILD_ID,name:'Guest '+i},c);
      if(i===8)break;
      assert(room.approve(c.peer),'approve');
      net.onMessage({t:'ready',value:true},c);
    }
    assert(replies.at(-1).t==='refused'&&room.pending.length===0,'reject overflow');
    let group;
    ScudRedux.split.online=g=>{group=g;};
    room.ready(true);
    await room.start();
    assert(group.length===4&&group.every(s=>s.session.nodes===8),'remote grid size');
    assert(new Set(group.map(s=>s.session.node)).size===4,'unique nodes');
    for(const {link,session} of group){
      assert(link.liveries.enabled,'paint enabled');
      const heap=new Uint8Array(0x110000);
      link.liveries.attach({ramAddress:()=>1,design:()=>({number:'1'+session.node})});
      heap[1+0x104f47]=4;
      for(const phase of [17,19]){
        heap[1+0x104004]=phase;
        link.liveries.field(heap);
      }
    }
    for(const {link,session} of group)for(const {session:other} of group){
      if(session.node!==other.node)assert(link.liveries.designs[other.node]?.number==='1'+other.node,'driver paint');
    }
    return 'Four local drivers, removal, full grid, overflow rejection and start passed';
  }));
};
