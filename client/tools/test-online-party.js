'use strict';
// Two pages with an in-memory transport. Signaling stays offline.
module.exports=async(page,file,drivers=2)=>{
  const assert=require('node:assert/strict');
  assert([2,3,4].includes(drivers));
  const other=await page.context().newPage(),url=page.url();
  async function setup(p,host){
    await p.goto(url);
    await p.waitForFunction(()=>!!window.__d2room);
    await p.evaluate(async ({host,drivers})=>{
      const {EngineHost}=await import('/engine-host.js');
      const {AudioOutput}=await import('/audio.js');
      AudioOutput.prototype.start=async()=>{};
      const start=EngineHost.prototype.start;
      window.nodes=[];
      EngineHost.prototype.start=function(env){
        if(this.split){
          nodes.push(this);
          this.clockMode=env.DAYTO_CENTRAL_ASYNC;
          const draw=this.draw.bind(this);
          this.draw=t=>{if(this.fields%20===0)draw(t);};
        }
        return start.call(this,env);
      };
      const room=__d2room,Net=room.link.constructor;
      const bus=new BroadcastChannel('test-split');
      const sockets=new Map();
      window.dropPeer=id=>{
        const {net,c}=sockets.get(id);
        c.close();
        net.onDisconnect(c);
      };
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
      window.pads=Array.from({length:drivers},(_,index)=>({id:'Xbox',index,connected:true,axes:[0,0],buttons:Array.from({length:18},()=>({value:0,pressed:false}))}));
      navigator.getGamepads=()=>pads;
      window.openDrivers=()=>document.querySelector('#readyRoom').previousElementSibling.click();
      window.choose=t=>Array.from(document.querySelectorAll('dialog[open] button')).find(b=>b.textContent===t).click();
    },{host,drivers});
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
    if(!file){
      // Simulate a lost connection and the same room returning after a
      // host restart. The primary driver has a token, local pads rejoin below.
      const state=await page.evaluate(()=>__d2room.resumeState());
      const visitor=await other.evaluate(()=>({
        id:__d2room.id,restore:__d2room.resumeState()
      }));
      assert(visitor.restore?.token);
      await other.evaluate(id=>dropPeer(id),visitor.id);
      await page.evaluate(id=>dropPeer(id),visitor.id);
      assert.equal(await page.evaluate(()=>__d2room.members.length),1);
      await page.evaluate(s=>__d2room.create(s.name,{restore:s}),state);
      assert.equal(await page.evaluate(()=>__d2room.reserved.length),1);
      await other.evaluate(s=>__d2room.join(s.code,s.name,s.token),visitor.restore);
      await other.waitForFunction(()=>__d2room.active);
      const resumed=await page.evaluate(()=>({
        seats:__d2room.members.map(m=>m.cabinet),
        pending:__d2room.pending.length,reserved:__d2room.reserved.length
      }));
      assert.deepEqual(resumed,{seats:state.members.map(m=>m.cabinet),pending:0,reserved:0});
    }
    for(const p of [page,other])await p.evaluate(()=>openDrivers());
    for(let i=2;i<=drivers;i++){
      for(const p of [page,other])await p.evaluate(n=>choose('+ Gamepad '+n),i);
      await approve();
      for(const p of [page,other])await p.waitForFunction(n=>__d2room.members.length===2*n,i);
    }
    for(const p of [page,other]){
      for(let i=2;i<=drivers;i++){
        const row=p.locator('dialog[open] p').filter({hasText:'P'+i+' ·'});
        await row.getByRole('button',{name:'Ready',exact:true}).click();
        await row.getByRole('button',{name:'Ready ✓'}).waitFor();
      }
      await p.evaluate(()=>{choose('Back to lobby');__d2room.ready(true);});
    }
    await page.waitForFunction(()=>__d2room.canStart());
    await page.evaluate(()=>{if(__d2room.resumeState().members.length!==2)throw Error('Stale local seats');return __d2room.start();});
    if(file)await Promise.all([page,other].map(p=>p.evaluate(()=>{setInterval(()=>pads.forEach(p=>p.buttons[7].value=Number(Date.now()%1200<480)),50);})));
    const ids=[];
    for(const p of [page,other]){
      await p.waitForFunction(({rom,n})=>rom?nodes.length===n:window.group?.length===n,{rom:!!file,n:drivers},{timeout:90000});
      if(file){

        await p.waitForFunction(()=>nodes.every(h=>h.link.isLinked&&h.link.racing),null,{timeout:150000});
        // Compare records at one cabinet, avoiding wall-clock skew between
        // Playwright requests. Ignore boot fields before the link is ready.
        await p.waitForFunction(()=>nodes.every(({link})=>
          link.pub.slice(0,link.nodes).every(n=>n>=180)),null,{timeout:60000});
        const clocks=await p.evaluate(()=>nodes.map(({clockMode,link})=>({
          clockMode,delay:link.delay,records:Array.from(link.pub.slice(0,link.nodes))
        })));
        for(const {clockMode,delay,records} of clocks){
          assert.equal(clockMode,'0');
          assert.equal(records.length,2*drivers);
          assert(Math.max(...records)-Math.min(...records)<=2*(delay+1),JSON.stringify(records));
        }
      }
      ids.push(...await p.evaluate(file=>file?nodes.map(h=>h.link.node):group.map(s=>s.session.node),!!file));
    }
    assert.deepEqual(ids.sort(),Array.from({length:2*drivers},(_,i)=>i));
    console.log('Host + guest passed',drivers,'drivers each',ids);
  }finally{await other.close();}
};
