'use strict';
// Two pages with an in-memory transport. Signaling stays offline.
module.exports=async(page,file)=>{
  const other=await page.context().newPage(),url=page.url();
  async function setup(p,host){
    await p.goto(url);
    await p.waitForFunction(()=>!!window.__d2room);
    await p.evaluate(async host=>{
      const {EngineHost}=await import('/engine-host.js');
      const {AudioOutput}=await import('/audio.js');
      AudioOutput.prototype.start=async()=>{};
      const start=EngineHost.prototype.start;
      window.nodes=[];
      EngineHost.prototype.start=function(env){
        if(this.split){
          nodes.push(this);
          const draw=this.draw.bind(this);
          this.draw=t=>{if(this.fields%20===0)draw(t);};
        }
        return start.call(this,env);
      };
      const room=__d2room,Net=room.link.constructor;
      const bus=new BroadcastChannel('test-split');
      const sockets=new Map();
      function socket(id,net){
        const c={peer:id,open:true,send:data=>bus.postMessage({id,data}),close:()=>{c.open=false;}};
        sockets.set(id,{net,c});
        return c;
      }
      bus.onmessage=({data:{id,data}})=>{
        if(host&&!sockets.has(id))room.link.onConnect(socket(id,room.link));
        const {net,c}=sockets.get(id);
        net.receive(data,c);
      };
      Net.prototype.host=async function(){this.isHost=true;this.peer={id:'host'};return 'ABCDE';};
      Net.prototype.join=async function(){
        this.peer={id:crypto.randomUUID()};
        this.hostConn=socket(this.id,this);
        this.onConnect(this.hostConn);
      };
      window.pads=[0,1].map(index=>({id:'Xbox',index,connected:true,axes:[0,0],buttons:Array.from({length:18},()=>({value:0,pressed:false}))}));
      navigator.getGamepads=()=>pads;
      window.openDrivers=()=>document.querySelector('#readyRoom').previousElementSibling.click();
      window.choose=t=>Array.from(document.querySelectorAll('dialog[open] button')).find(b=>b.textContent===t).click();
    },host);
    if(file){
      await p.setInputFiles('#romInput',file);
      await p.waitForFunction(()=>ScudRedux.phase==='attract',null,{timeout:90000});
      await p.keyboard.press('Enter');
      await p.waitForFunction(()=>ScudRedux.phase==='title');
      await p.keyboard.press('Enter');
      await p.waitForFunction(()=>ScudRedux.phase==='menu');
    }else await p.evaluate(()=>{ScudRedux.split.online=g=>window.group=g;});
  }
  try{
    await Promise.all([setup(page,true),setup(other,false)]);
    await page.evaluate(()=>__d2room.create('Host'));
    await other.evaluate(()=>__d2room.join('ABCDE','Visitor'));
    async function approve(){
      await page.waitForFunction(()=>__d2room.pending.length===1);
      await page.evaluate(()=>__d2room.approve(__d2room.pending[0].id));
    }
    await approve();
    await other.waitForFunction(()=>__d2room.active);
    for(const p of [page,other])await p.evaluate(()=>{openDrivers();choose('+ Gamepad 2');});
    await approve();
    for(const p of [page,other]){
      await p.waitForFunction(()=>__d2room.members.length===4);
      await p.evaluate(()=>{choose('Ready');choose('Back to lobby');__d2room.ready(true);});
    }
    await page.waitForFunction(()=>__d2room.canStart());
    await page.evaluate(()=>{if(__d2room.resumeState().members.length!==2)throw Error('Stale local seats');return __d2room.start();});
    if(file)await Promise.all([page,other].map(p=>p.evaluate(()=>{setInterval(()=>pads.forEach(p=>p.buttons[7].value=Number(Date.now()%1200<480)),50);})));
    const ids=[];
    for(const p of [page,other]){
      await p.waitForFunction(file=>file?nodes.length===2:window.group?.length===2,!!file,{timeout:90000});
      if(file){

        await p.waitForFunction(()=>nodes.every(h=>h.link.isLinked&&h.link.racing),null,{timeout:150000});
      }
      ids.push(...await p.evaluate(file=>file?nodes.map(h=>h.link.node):group.map(s=>s.session.node),!!file));
    }
    require('node:assert/strict').deepEqual(ids.sort(),[0,1,2,3]);
    console.log('Host + guest, two drivers each passed',ids);
  }finally{await other.close();}
};
