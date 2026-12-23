'use strict';
// Exercise two full cabinets with a local transport and play back the master
// in a fresh page, without a second engine, room server or internet access.
// Same setup and ROM argument as test-replay-rom.js.
const path=require("path"), {chromium}=require("playwright");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader','--disable-vulkan-surface']});
 try {
 const page=await browser.newPage({viewport:{width:940,height:550}});
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 page.on('pageerror',e=>console.log(e.stack));
 page.on('console',m=>{if(!/dsb1|drive board|WebGPU|Tilt|module|gpu|static|ScudAP Android|program|memory captured/.test(m.text()))console.log(m.text().slice(0,168))});
 const until=f=>page.waitForFunction(f,null,{timeout:115000});
 await page.goto('http://127.0.0.1:'+(process.env.SCUDAP_PORT||47811)+'/?vsync=0&noaudio=1');
 await page.evaluate(async()=>{
   const [{EngineHost},{CentralLinkNet},{makeBackup}]=await Promise.all([import('/engine-host.js'),import('/central-link-net.js'),import('/nvram.js')]);
   const start=EngineHost.prototype.start;
   EngineHost.prototype.start=async function(env){
     ScudRedux.phase='play';
     const other=new EngineHost({link:new CentralLinkNet()});
     other.studio=true;
     const A=this.link,B=other.link;
     A.isHost=true;
     A.conns=[{open:true,send:d=>B.receive(d,{}),node:1}];
     B.hostConn={open:true,send:d=>A.receive(d,{})};
     A.sendRecord=(_,v)=>B.receive(v,{});
     B.sendRecord=(_,v)=>A.receive(v,{});
     await other.load();
     let ram;
     other.worker.addEventListener('message',({data})=>{if(data.t==='ram')ram=data.ram;});
     const r=await other.importROM(new Uint8Array(await ScudRedux.studioROM.arrayBuffer()));
     if(!r.ok) throw Error('ROM');
     const nodes=[this,other];
     await Promise.all(nodes.map((h,i)=>h.writeFile(env.M3_BACKUP,makeBackup(null,{link:i+1,car:i+1}))));
     console.log('peer ready');
     window.nodes=nodes;
     nodes.forEach((h,i)=>{
       let last=-1,age=0;
       h.unpaced=true;h.renderer=null;
       const orig=h.present.bind(h);
       h.present=packet=>{
         const heap=h.heap(),b=i?ram:ScudAP.engine.ram, phase=heap[b+0x104004];
         if(last!==phase){last=phase;age=0;console.log('phase',i,h.fields,phase,heap[b+0x10faa4]);}
         if(h.fields%1000===0)console.log('tick',i,h.fields,phase,heap[b+0x180337],heap[b+0x104f47]);
         const p=h.inputPtr;
         function write(){
           heap.fill(0,p,p+7);heap[p+4]=128;age++;
           if(phase>=5&&phase<=15){if(age>=3&&age<20)heap[p]=1;else if(age>=40&&age%46<28)heap[p]=16;}
           if(phase===17&&age%77<26||phase===21)heap[p+5]=255;
         }
         if(i){h.fields++;write();}
         else {h.input={write};orig(packet);}
         if(!i&&(phase===26||phase===23&&age>=100)){
           window.done=true;nodes.forEach(o=>o.setPaused(true));
         }
       };
     });
     for(let i=1;i>=0;i--){
       const opt={...env,DAYTO_CENTRAL_FIELD_US:'17385',DAYTO_CENTRAL_NAME:'web',DAYTO_CENTRAL_TIMEOUT_MS:'8000',DAYTO_CENTRAL_NODES:'2',DAYTO_CENTRAL_NODE:String(i),DAYTO_CENTRAL_DELAY:'2',DAYTO_CENTRAL_ASYNC:'1',DAYTO_CENTRAL_PREDICT:'1',DAYTO_CENTRAL_SMOOTH:'1'};
       start.call(nodes[i],opt);
     }
   };
 });
 await page.setInputFiles('#romInput',path.resolve(process.argv[2]));
 await until(()=>window.done);
 await page.waitForTimeout(400);
 const list=await page.evaluate(async()=>{await ScudRedux.replays.flush();return ScudReplayStorage.list()});
 console.log(list);
 if(!list.items.length) throw Error('No replay');
 if (list.items[0].mode!=='link' || list.items[0].result==='retired') throw Error('Wrong recording');
 await page.evaluate(ref=>ScudRedux.arcade.playReplay(ref),list.items[0].ref);
 await until(()=>window.ScudRedux?.replays?.viewer&&window.__scud);
 await page.evaluate(()=>{__scud.host.renderer=null;__scud.host.unpaced=true});
 await until(()=>ScudRedux.replays.viewer.ended);
 console.log('linked replay',await page.evaluate(()=>[ScudRedux.replays.viewer.ended,ScudRedux.replays.viewer.check,ScudRedux.replays.viewer.record.network.size,ScudRedux.replays.viewer.record.network.blocks.length]));
 if (!await page.evaluate(()=>ScudRedux.replays.viewer.ended==='Replay complete')) throw Error('Linked replay drift');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
