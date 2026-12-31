'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const format=require('../src/overlay/replay-format');
const race=require('../src/overlay/redux-race');
const store=require('../src/replay-store');

function distantDriver() {
  const {detail}=require('../src/overlay/replay-frames');
  globalThis.ScudGhostTrack=require('../src/overlay/ghost-track');
  const heap=new Uint8Array(24000),u=new Uint32Array(44);
  u[29]=1;u[31]=1024;u[32]=7;u[34]=320;u[35]=20000;u[38]=1;
  const matrices=new Float32Array(heap.buffer,0,140);
  const refs=new Uint32Array(heap.buffer,u[31],4500);
  const targets=[[0,0,-29],[0,0,-48]],bank=new Map();
  // Reproduce the 2+2 scene with synthetic vertex IDs.
  function run(part,count){
    for(let i=0;i<count;i++)refs.set([u[30],part],u[30]++*2);
  }
  // A separate rear light two metres behind the shell.
  matrices.set([1,0,0,0,1,0,0,0,1,0,.65,-27]);
  run(0,6);
  for(let i=0;i<6;i++){
    matrices.set([1,0,0,0,1,0,0,0,1,i===0||i===5?0:i%2?.75:-.75,.65,
      i===5?-48:i===0?-29:i<=2?-30:-28],(i+1)*20);
    run(i+1,i===0?1110:i===5?96:168);
  }
  run(1,78);
  const vp=new Float32Array(112);
  vp[5]=1;
  vp.set([0,1884,1884,78],52);
  vp[108]=1962;
  const before=heap.slice();
  assert.equal(detail(heap,u,vp,targets,[12,13],bank),undefined);
  const out=detail(heap,u,vp,targets,[12,12],bank);
  assert.deepEqual([...vp.slice(52,56)],[0,3576,3576,156]);
  assert.equal(vp[108],3732);
  assert.equal(out.refs.length,3732*2);
  const restored=new Float32Array(out[33].buffer);
  assert.equal(restored[7*20+11],-48);
  assert.equal(restored[12*20+11],-46);
  assert.equal(out.refs[1788*2+1],12);
  assert.deepEqual(heap,before);
  // No proxy or wheels survive the original frustum. Recreate the linked
  // car behind the recording camera from its rotated simulation basis.
  const omitted=[10,0,15,Math.PI/2,0,0,-1,0,1,0,1,0,0];
  const ranges=vp.slice();
  ranges.set([0,1884,1884,78],52);
  ranges[108]=1962;
  const full=detail(heap,u,ranges.slice(),[null,omitted],[4,12],bank);
  assert.equal(full.refs.length,2*(1962+1866));
  assert.equal(new Float32Array(full[33].buffer)[12*20+9],12);
  assert.deepEqual(heap,before);
  u[38]++;
  const rescue=[];
  assert.equal(detail(heap,u,ranges,[null,omitted],[4,12],bank,rescue),undefined);
  assert.deepEqual(rescue,[{id:1,model:2,box:-1}]);
  assert.equal(detail(heap,u,vp,[null,targets[1]],[12,12],bank),undefined);
}
distantDriver();

const commands=new format.Tape();
for(const steer of [128,128,255,0]) commands.push([0,0,0,0,steer,255-steer,steer],0);
assert.deepEqual([...format.inputLevels(commands.snapshot())],[128,127,128,128,127,128,255,0,255,0,255,0]);

async function finishAndIsolation() {
  const vm=require('node:vm'), saved=[];
  const shell={phase:'attract',mode:'local'};
  const globals={ScudRedux:shell,ScudReplayFormat:format,ScudReplayStorage:{store:s=>saved.push(s)},
    ScudReduxProfiles:{current:()=>({name:'Driver'})},
    ScudAP:{engine:{ram:32,env:{}},timing:require('../src/overlay/timing')}};
  const source=await fs.readFile(path.join(__dirname,'../src/overlay/redux-replays.js'),'utf8');
  vm.runInNewContext(source,{window:globals,console,sessionStorage:{setItem(){}},Uint8Array,DataView});
  const h=new Uint8Array(0x200020), b=32;
  function field(phase) {
    h[b+0x104004]=phase;
    shell.replays.field({},h,0);
  }
  shell.replays.begin(race.defaults);
  for (const phase of [5,6,7,15,17,19,21,22,26]) field(phase);
  assert.equal(saved.length,0);
  shell.phase='play';
  field(17); field(19);
  h[b+0x104f47]=4;
  field(21);
  // Values sampled at a four-lap Beginner (Day) finish.
  const splits=[5267,6171,6342,5934], view=new DataView(h.buffer,b);
  h[b+0x181298]=4;
  h[b+0x10525c]=36;
  view.setUint32(0x10400c,23714);
  splits.forEach((t,i)=>view.setUint32(0x105284+4*i,t));
  field(22);
  for(let j=0;j<104;j++) field(23);
  field(17); field(19); field(21);
  await shell.replays.flush();
  assert.equal(saved.length,2);
  const {record}=await format.unpack(saved[0]);
  assert.equal(record.result,'finish');
  assert.equal(record.ticks,23714);
  assert.equal(record.place,37);
  assert.deepEqual(record.splits,splits);
  assert.equal((await format.unpack(saved[1])).record.result,'retired');

  // A compatible file must still stop playback if the cabinet drifts.
  const replayShell={phase:'library',loading(){},dismissLoader(){},checkVisibility(){},
    arcade:{startReplay(){},finishWarmup(){}}};
  const replayContext={...globals,ScudReplayCamera:class {destroy(){}},ScudRedux:replayShell,ScudReplayStorage:{read:()=>saved[0]}};
  const warnings=[];
  vm.runInNewContext(source,{window:replayContext,DataView,Uint8Array,clearTimeout,
    console:{warn:(...args)=>warnings.push(args[0])}});
  const replay=replayShell.replays;
  await replay.watch({});
  const host={setPaused(value){ this.paused=value; }};
  h.fill(0);
  for (let n=0;n<=record.checks[0][0];n++) replay.field(host,h,0);
  assert.equal(host.paused,true);
  assert.equal(replay.viewer.ended,'Replay out of sync');
  assert.equal(warnings.length,1);
  assert.equal(saved.length,2);
  // One recording per machine, including a guest-led local party.
  globals.ScudReduxRace=race;
  globals.ScudReduxProfiles.list=()=>[{id:'p',name:'Pilot'}];
  shell.phase='split';
  for(const [nodes,node,enabled] of [[2,0,false],[2,0,true],[8,3,true]]){
    let buffer;
    const codes=Array(nodes).fill(null),rival=(node+1)%nodes;
    const first={studio:true,split:true,renderer:{},link:{liveries:{enabled,codes}},
      worker:{postMessage:m=>{buffer=m.buffer;}}};
    shell.replays.beginSplit(first,{DAYTO_CENTRAL_NODES:String(nodes),DAYTO_CENTRAL_NODE:String(node),
      DAYTO_CENTRAL_DELAY:'2',DAYTO_CENTRAL_ASYNC:'0'},{profile:'p',paint:enabled,ram:b},node+1);
    codes[rival]='SRP1-2-00FF00-112244-N25';
    Atomics.store(new Int32Array(buffer),0,8);
    for(const phase of [5,17,19,21,26]){
      h[b+0x104004]=phase;
      first.recordSplit(h,0);
    }
    await shell.replays.flush();
    const {record:r}=await format.unpack(saved.at(-1));
    assert.equal(r.network.node,node);
    assert.equal(r.network.nodes,nodes);
    assert.deepEqual(r.network.paints,enabled?codes:undefined);
    const colored={...r,network:{...r.network,paints:codes}};
    if(!enabled)await assert.rejects(format.unpack(await format.pack(colored)));
    codes[node]=codes[rival];
    await assert.rejects(format.unpack(await format.pack(colored)));
    codes[node]=null;
    codes[rival]='unsupported';
    await assert.rejects(format.unpack(await format.pack(colored)));
    assert.equal(r.fields,5);
    assert.equal(r.driver,'Pilot');
    assert.equal(r.result,'timeout');
  }
}

async function linkedRoundTrip() {
  const {attachReplayLink}=require('../src/replay-link');
  const shared=new SharedArrayBuffer(16384), block=new Uint8Array(1024);
  const stub=()=>({open:()=>true,joined:()=>1,linked:()=>true,published:()=>811,wait:()=>0,
    transitFields:()=>4.2,fetch:(_,seq)=>seq===0?null:block});
  const live=stub();
  attachReplayLink(live,shared,false);
  function check(link) {
    assert.equal(link.open(2,0),true);
    assert.equal(link.joined(1),1);
    assert.equal(link.linked(),true);
    assert.equal(link.published(1),811);
    assert.equal(link.wait(1,10),0);
    assert.equal(link.transitFields(1),4.2);
    assert.equal(link.fetch(1,0),null);
    block.fill(0);
    for (let seq=1;seq<=6;seq++) {
      block[0]=seq;
      block[1023]=255-seq;
      assert.deepEqual(link.fetch(1,seq),block);
      assert.deepEqual(link.fetch(1,seq),block);
    }
  }
  check(live);
  const size=new Int32Array(shared,0,1)[0];
  const blocks=await format.compressLink(shared,size);
  await assert.rejects(format.expandLink({blocks,size:size-1}));
  const replay=stub();
  attachReplayLink(replay,await format.expandLink({blocks,size}),true);
  check(replay);
  assert.throws(()=>replay.open(2,0));
}

// Drive the viewer independently from the speed of a real arcade worker.
async function progressivePlayback(saved) {
  const vm=require('node:vm');
  const record={start:10,fields:300,checks:[],deaths:[]};
  let worker,starts=0;
  class EngineHost {
    constructor(){ worker=this; this.ctl={}; this.worker={addEventListener(){}}; }
    load(){} importROM(){return {ok:true};} writeFile(){} start(){} stop(){}
    heap(){return new Uint8Array(256);}
  }
  class Frames {
    constructor(){this.sound={length:0,start(){starts++;return false;},stop(){}};}
    hydrate(){this.sound.length=saved;}
    resume(){} retire(){} finish(){}
    capture(n){this.sound.length=n+1-record.start;}
    prepare(){return ()=>{};}
  }
  const shell={loading(){},dismissLoader(){},checkVisibility(){},studioROM:{arrayBuffer(){}},
    arcade:{studioRenderer(){},cachedReplay:()=>({renderer:{},fieldMs:17,draw(){}}),
      replaySetup:()=>({}),finishWarmup(){}}};
  const window={ScudRedux:shell,ScudReplayStorage:{read:()=>''},ScudReplayCamera:class {destroy(){}},
    ScudReplayFormat:{Tape:class {},unpack:()=>({record,next(){}})},ScudReplayFrames:Frames,
    ScudReplayCache:{Models:class {observe(){}},load:()=>saved?{end:record.start+saved,ms:17}:null}};
  const source=await fs.readFile(path.join(__dirname,'../src/overlay/redux-replays.js'),'utf8');
  vm.runInNewContext(source.replace("import('/engine-host.js')",'({EngineHost:globalThis.EngineHost})'),
    {window,EngineHost,Blob,console,performance,setTimeout,clearTimeout});
  const api=shell.replays;
  try {
    await api.open({});
    await new Promise(setImmediate);
    assert.equal(starts,saved?1:0);
    for(let i=0;i<=record.start+60;i++) worker.present(0);
    await new Promise(setImmediate);
    assert.equal(shell.phase,'watch');
    assert.equal(starts,1);
    assert.ok(api.viewer.head<api.viewer.target);
    api.seek(200,true);
    assert.equal(api.viewer.waiting,true);
    api.seek(20,true);
    await new Promise(setImmediate);
    assert.equal(api.viewer.field,21);
    assert.equal(api.viewer.waiting,false);
  } finally {await api.close();}
}

// A decoded frame may take longer than an arcade field. Reproduce presentation
// at several refresh rates without relying on a real display or wall timers.
async function playbackCadence() {
  const source=await fs.readFile(path.join(__dirname,'../src/overlay/redux-replays.js'),'utf8');
  const record={start:12,fields:612};
  for (const fieldMs of [17.385,1000/60]) {
    for (const hz of [30,60,120]) {
      for (const audio of [false,true]) {
        let now=0, pending, visible, input;
        // A small deliberate skew catches a viewer using the wrong clock.
        const rate=audio?0.98:1;
        const elapsed=()=>now*rate;
        const sound={start:()=>audio,elapsed,stop(){}};
        class Frames {
          constructor(){this.sound=sound;}
          hydrate(){}
          prepare(n){return ()=>{visible=n;};}
          finish(){}
        }
        const host={renderer:{},draw(){},setPaused(){}};
        const shell={loading(){},dismissLoader(){},checkVisibility(){},
          arcade:{studioRenderer(){},cachedReplay:()=>host,finishWarmup(){}}};
        const window={ScudRedux:shell,ScudReplayStorage:{read:()=>''},ScudReplayCamera:class {destroy(){}},
          ScudReplayFormat:{Tape:class {},unpack:()=>({record})},ScudReplayFrames:Frames,
          ScudReplayCache:{load:()=>({end:record.fields,ms:fieldMs})}};
        require('node:vm').runInNewContext(source,{window,console,performance:{now:()=>now},
          setTimeout(fn,ms){pending={fn,at:now+ms};},clearTimeout(){pending=null;}});
        const api=shell.replays;
        api.ui={watch(){},update(){},drawInputs(v,n){input=n;}};
        await api.open({});
        const duration=(record.fields-1-record.start)*fieldMs/rate;
        for(let frame=1;frame<=Math.ceil(duration*hz/1000)+1;frame++){
          now=frame*1000/hz;
          if (pending && now>=pending.at) {
            const {fn}=pending;
            pending=null;
            fn();
            await Promise.resolve();
          }
          assert.equal(input,visible);
          const expected=Math.min(record.fields-1,record.start+Math.floor(elapsed()/fieldMs));
          assert(visible<=expected && expected-visible<=1,'playhead drift at '+hz+' Hz');
        }
        assert.equal(visible,record.fields-1);
        assert.equal(api.viewer.ended,'Replay complete');
      }
    }
  }
}

async function transport() {
  const vm=require('node:vm');
  require('../src/overlay/replay-camera');
  require('../src/overlay/replay-frames');
  let opened=0,started=0;
  const tape=new format.Tape(),h=new Uint8Array(12<<20),b=32;
  for (let n=0;n<30;n++) tape.push(Uint8Array.of(n,0,0,0,128,0,0),0);
  const raw=await format.pack({...tape.snapshot(),start:4,rules:race.defaults,car:5,gear:1,course:2,
    paint:null,driver:'Driver',date:123,mode:'local',laps:0,ticks:0,splits:[],place:0,result:'retired',
    checks:[[29,0]],deaths:[10]});
  const shell={phase:'library',loading(){opened++;},dismissLoader(){},checkVisibility(){},
    arcade:{startReplay(){started++;},finishWarmup(){}}};
  const window={ScudRedux:shell,ScudReplayStorage:{read:()=>raw},ScudReplayFormat:format,
    ScudReplayFrames,ScudReplayCamera,ScudAP:{engine:{ram:b}}};
  vm.runInNewContext(await fs.readFile(path.join(__dirname,'../src/overlay/redux-replays.js'),'utf8'),
    {window,console,clearTimeout,setTimeout,performance,queueMicrotask});
  const api=shell.replays;
  await api.watch({});
  const v=api.viewer;
  const packet=0x200000, u=new Uint32Array(h.buffer,packet,44);
  const tex=0x300000,tile=0x210000;
  u[5]=tex; u[6]=1; u[7]=packet+512;
  u[24]=u[28]=u[29]=1; u[26]=tile; u[27]=packet+800;
  u[30]=4; u[31]=packet+1024; u[32]=1; u[33]=packet+1200;
  const refs=new Uint32Array(h.buffer,u[31],8);
  refs.set([101,7,102,7,103,7,4,0xffffffff]);
  h[u[7]]=h[u[27]]=1;
  let texture,tiles,picture;
  const renderer={gpuTilegen:true,pull:{generation:0},device:{queue:{
    writeTexture(_,data){texture=new Uint8Array(data)[0];},
    writeBuffer(_,offset,data){tiles=new Uint8Array(data)[0];}
  }},upload(bytes){
    const header=new Uint32Array(bytes.buffer,0,44);
    assert.deepEqual(new Uint32Array(bytes.buffer,header[31],8),refs);
    picture=bytes[header[33]];
  }};
  const host={renderer,fieldMs:1,setPaused(value){this.paused=value;},draw(){}};
  function advance(n) {
    h[u[33]]=h[tex]=h[tile]=n;
    api.field(host,h,0,packet);
    assert.equal(h[0],n,'each SRR input is read once');
  }
  const settle=async n=>{
    for (let i=0;i<500 && v.goal!=null;i++) await new Promise(resolve=>setTimeout(resolve,2));
    assert.equal(v.goal,null);
    assert.equal(v.field-1,n);
    assert.equal(host.paused,true);
  };
  // Build the entire index before exposing the playhead. No future seek,
  // forward or backward, may release the worker or consume another input.
  v.paused=true;
  for (let n=0;n<30;n++) advance(n);
  await settle(4);
  assert.equal(shell.phase,'watch');
  assert.equal(v.head,29);
  assert.equal(v.death,1);
  assert.equal(v.check,1);
  api.seek(28);
  await settle(28);
  assert.deepEqual([picture,texture,tiles],[28,28,28]);
  api.step(-1);
  await settle(27);
  api.step(-5); api.step(1);
  await settle(23);
  assert.deepEqual([picture,texture,tiles],[23,23,23]);
  api.seek(-10);
  await settle(4);
  api.hold(true);
  api.step(5);
  await settle(9);
  api.hold(false);
  assert.equal(v.paused,true);
  api.pause(false);
  api.hold(true);
  api.step(-5);
  await settle(4);
  assert.equal(v.paused,false);
  assert.equal(v.clock,null);
  api.hold(false);
  assert(v.clock);
  for (let i=0;i<500 && !v.ended;i++) await new Promise(resolve=>setTimeout(resolve,2));
  assert.equal(v.ended,'Replay complete');
  assert.equal(v.field,30);
  api.step(-5);
  await settle(24);
  assert.equal(v.ended,null);
  api.seek(1000);
  await settle(29);
  assert.equal(v.ended,'Replay complete');
  assert.equal(v.check,1);
  assert.equal(v.death,1);
  assert.equal(opened,1);
  assert.equal(started,1);
  const camera=v.camera, identity=Float32Array.of(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1);
  // Guest cabinet 2 swaps slots with node zero. The rival points along
  // negative X, so the chase camera must also rotate to keep it centred.
  globalThis.ScudGhostTrack=require('../src/overlay/ghost-track');
  const heap=new Uint8Array(0x184000),ram=16,view=new DataView(heap.buffer,ram);
  for(const i of [0,4,8])view.setFloat32(0x104900+i*4,1);
  for(const [slot,id] of [2,1,0,3].entries()){
    const base=0x181200+slot*0x300;
    view.setUint8(base+4,id);
    view.setFloat32(base+0x1c,10+id);
    view.setFloat32(base+0x50+6*4,1);
  }
  // Guest replays can leave the local chassis labelled zero in RAM.
  // Test every seat with local IDs and with already swapped node IDs.
  for(const nodes of [2,3,4,8])for(let owner=0;owner<nodes;owner++){
    for(const swapped of [false,true]){
      const mem=new Uint8Array(heap.length),v=new DataView(mem.buffer,ram);
      for(const i of [0,4,8])v.setFloat32(0x104900+i*4,1);
      for(let slot=0;slot<nodes;slot++){
        const base=0x181200+slot*0x300;
        const node=slot===0?owner:slot===owner?0:slot;
        v.setUint8(base+4,swapped?node:slot);
        v.setUint8(base+5,slot===0?5:13);
        v.setFloat32(base+0x1c,100+node);
      }
      const c=new ScudReplayCamera({node:owner,nodes}),types=[];
      c.targets=ScudReplayCamera.drivers(mem,ram,nodes,types,owner);
      assert.equal(types[owner],5);
      for(let i=1;i<=nodes;i++){
        c.follow();
        const id=(owner+i)%nodes;
        assert.equal(c.targets[c.driver][0],100+id);
        assert.equal(types[id],id===owner?5:13);
        assert.equal(c.following,id!==owner);
      }
    }
  }
  const linked=new ScudReplayCamera({node:2,nodes:4});
  linked.targets=ScudReplayCamera.drivers(heap,ram,4);
  assert.deepEqual(linked.targets.map(t=>t[0]),[10,11,12,13]);
  for(const id of [3,0,1,2]){
    linked.follow();
    assert.equal(linked.driver,id);
    const matrix=identity.slice();
    linked.project(matrix,false);
    if(id===2)assert.deepEqual(matrix,identity);
    else assert.ok(Math.abs(matrix[0]*(10+id)+matrix[12])<1e-5);
  }
  linked.targets=[[0,-1,0],null,[0,-1,0],[.8,-1,0]];
  assert.deepEqual(linked.labels(identity).map(t=>t.id),[0,3]);
  linked.follow();
  assert.deepEqual(linked.labels(identity).map(t=>[t.id,t.you]),[[2,true],[0,false]]);
  linked.toggle();
  assert.deepEqual(linked.labels(identity).map(t=>t.id),[2,0,3]);
  // The box stays visible until its replacement is ready. Two boxes in
  // the same draw must leave the intervening world triangles untouched.
  const drawCalls=[],pass={draw:(count,instances,first)=>drawCalls.push([first,count])};
  const draw={kind:'opaque',first:60,count:300};
  assert.equal(linked.skipBoxes(pass,draw),false);
  linked.replacements=[{box:-1},{box:66},{box:246}];
  assert.equal(linked.skipBoxes(pass,draw),true);
  assert.deepEqual(drawCalls,[[60,6],[162,84],[342,18]]);
  assert.equal(linked.skipBoxes(pass,{...draw,kind:'depth'}),false);
  const behind=identity.slice();behind[15]=-1;
  assert.deepEqual(linked.labels(behind),[]);
  for (const name of ['Close','Far','Bumper','Cockpit','Recorded']) {
    camera.cycle();
    assert.equal(camera.name,name);
    const p=identity.slice();
    camera.project(p,false);
    assert.equal(p.every((x,i)=>x===identity[i]),name==='Recorded');
  }
  camera.toggle();
  camera.move(1,2,3);
  const p=identity.slice();
  camera.project(p,false);
  assert.deepEqual([...p.slice(12)],[-1,-2,3,1]);
  console.log('Replay transport, cached geometry, texture and tile history, camera and end boundaries passed.');
}

function soundTimeline() {
  const sources=[];
  const context={state:'running',currentTime:10,
    createBuffer(channels,length,rate) {
      assert.equal(rate,44100);
      const data=Array.from({length:channels},()=>new Float32Array(length));
      return {length,getChannelData:i=>data[i]};
    },
    createBufferSource() {
      const src={connect(){},start(t){this.at=t;},stop(){this.stopped=true;},disconnect(){}};
      sources.push(src);
      return src;
    }};
  const host={renderer:{device:{}},audio:{context,gain:{}},audioPtr:16};
  const sound=new ScudReplayFrames(host).sound;
  const heap=new Uint8Array(new SharedArrayBuffer(32+4096*4));
  const head=new Int32Array(heap.buffer,16,4),pcm=new Int16Array(heap.buffer,32);
  head[2]=4096;
  let total=0;
  for (let n=0;n<128;n++) {
    const count=n%2?1024:512;
    for (let i=0;i<count;i++) {
      const pos=((total+i)&4095)*2;
      pcm[pos]=(total+i)%1000;
      pcm[pos+1]=-pcm[pos];
    }
    head[0]=total+=count;
    sound.capture(heap,true);
    assert.equal(head[1],total);
  }
  assert.equal(sound.length,total);
  const live=new ScudReplayFrames(host,true).sound;
  head[1]=total-128;
  live.capture(heap,true,true,total-512);
  assert.equal(live.length,512);
  assert.equal(head[1],total-128,'live indexing must not advance the audio worklet cursor');
  head[1]=total;
  head[0]+=128;
  live.capture(heap,true,true);
  assert.equal(live.length,640);
  assert.equal(head[1],total);
  context.state='suspended';
  assert.equal(sound.start(30,1000/60),false);
  context.state='running';
  assert(sound.start(30,1000/60));
  assert.equal(sources.length,3);
  assert.equal(sources[0].buffer.length,22050);
  assert.equal(sources[0].buffer.getChannelData(1)[0],-50*2.5/32768);
  context.currentTime+=.2;
  sound.elapsed();
  assert.equal(sources[0].at+.5,sources[1].at);
  sound.stop();
  assert(sources.every(s=>s.stopped));
  const resume=sources.length;
  assert(sound.start(60,1000/60));
  assert.equal(sources[resume].buffer.getChannelData(0)[0],100*2.5/32768);
  sound.stop();
}

function losslessScenes() {
  const {filterScene,unfilterScene}=require('../src/overlay/replay-frames');
  const zlib=require('node:zlib');
  // Include distinct NaN payloads, signed zero, repeat hits, negative deltas,
  // the CPU vertex sentinel and wraparound in the instance predictor.
  for (const rows of [0,1,257,4097,65535]) {
    const words=new Uint32Array(44+rows*20+3*20+7+12);
    words[1]=rows;
    words[29]=1;
    words[32]=3;
    words[33]=(44+rows*20)*4;
    words[34]=7;
    words[35]=words[33]+3*80;
    words[31]=words[35]+7*4;
    for (let i=44;i<words[31]/4;i++) {
      const row=Math.floor((i-44)/20);
      words[i]=(i-44)%20===0 ? (row===65534?0:row) :
        [0,0x80000000,0x7fc00001,0x7fc00002,0xffffffff,0x00000001][i%6];
    }
    words.set([205,3,7,1,0xffffffff,1,0x80000000,0,2,0,123,1],words[31]/4);
    const expected=words.slice(), filtered=filterScene(words.buffer);
    const inflated=Uint8Array.from(zlib.inflateSync(zlib.deflateSync(filtered)));
    assert.deepEqual(new Uint32Array(unfilterScene(inflated.buffer)),expected);
    assert.throws(()=>unfilterScene(inflated.slice(0,-1).buffer));
    if (rows>256) assert(zlib.deflateSync(filtered).length<words.byteLength/3);
  }
  const oversized=new Uint32Array(44);
  oversized[1]=65536;
  oversized[29]=1;
  assert.equal(filterScene(oversized.buffer).buffer,oversized.buffer);
  const cpu=new ArrayBuffer(44*4);
  assert.equal(unfilterScene(filterScene(cpu).buffer),cpu);
}

function backgroundModels() {
  // Adding future geometry while paused must keep the current picture drawable.
  const renderer={pull:{},device:{queue:{writeBuffer(){}}},bindPull(){
    this.pull.group={buffer:this.pull.statics};
  },growStatics(size) {
    if (!this.pull.statics || size>this.pull.statics.size) {
      this.pull.statics={size:2*size};
      this.pull.group=null;
    }
  }};
  const cache=new ScudReplayFrames({renderer});
  const heap=new Uint8Array(4096), u=new Uint32Array(heap.buffer,0,44);
  u[38]=2; u[37]=256;
  u[36]=4;
  cache.uploadModels(heap,u);
  Object.assign(renderer.pull,cache.generations.get(2));
  renderer.bindPull();
  const first=renderer.pull.group;
  u[36]=6;
  cache.uploadModels(heap,u);
  assert.equal(renderer.pull.group,first);
  u[36]=10;
  cache.uploadModels(heap,u);
  assert.notEqual(renderer.pull.group,first);
  assert.equal(renderer.pull.group.buffer,renderer.pull.statics);
  const active=renderer.pull.group;
  u[38]=3;
  cache.uploadModels(heap,u);
  assert.equal(renderer.pull.group,active);
}

async function diskBudget() {
  const module={exports:{}};
  require('node:vm').runInNewContext(await fs.readFile(path.join(__dirname,'../src/overlay/replay-cache.js'),'utf8'),
    {module,window:{},Blob,Uint32Array,Float32Array,Uint8Array,ArrayBuffer,TextEncoder,TextDecoder});
  const {prefix,deserialize}=module.exports;
  const vp=new Uint32Array([0x7fc00001,0x80000000,0x3f800000]);
  const chunks=[1,2].map(n=>({generations:[n],pictures:Array.from({length:64},()=>({
    state:{viewports:new Float32Array(vp.buffer)}})),data:new Uint8Array(400000).fill(n).buffer,
    surfaces:{data:new ArrayBuffer(128)}}));
  const record={chunks,fields:138,start:10,ms:17.385,pcm:new ArrayBuffer(400000),length:100000,
    models:[{generation:1,data:new ArrayBuffer(8)},{generation:2,data:new ArrayBuffer(80)}]};
  const all=prefix(record,2000);
  assert.equal(all.fields,128);
  const fileBytes=19000000;
  const partial=prefix(record,fileBytes);
  assert.equal(partial.fields,64);
  assert(partial.blob.size+fileBytes<=20000000);
  const entry=await deserialize(partial.blob);
  assert.equal(entry.models.length,1);
  assert.equal(entry.end,74);
  assert.equal(entry.pcm.byteLength,entry.length*4);
  assert.deepEqual(new Uint32Array(entry.chunks[0].pictures[63].state.viewports.buffer),vp);
  assert.equal(prefix(record,19999000),undefined);
  await assert.rejects(deserialize(partial.blob.slice(0,-2)));
}

async function sessionCache() {
  const window={ScudReplayFrames:global.ScudReplayFrames};
  require('node:vm').runInNewContext(await fs.readFile(path.join(__dirname,'../src/overlay/replay-cache.js'),'utf8'),
    {window,Blob,Uint8Array,Int16Array,console,clearTimeout,setTimeout});
  const cache=window.ScudReplayCache, renderer={gpuTilegen:true};
  const writer=new cache.Writer(0,{fieldMs:10,renderer});
  const record={fields:65,start:0,car:2};
  const pcm=Int16Array.from({length:65*441*2},(_,i)=>i-32768);
  const frame={geometry:{raw:new Blob([Uint8Array.of(1,2,3)])}};
  for (let n=0;n<65;n++) {
    if (n%32===0) writer.page('tiles',{n,first:2,data:new Blob([new Uint8Array(4096).fill(n)])});
    writer.add(frame,{});
  }
  await writer.save('test',record,{blocks:[pcm],length:pcm.length/2});
  assert((await cache.sizes()).get('test')>=pcm.byteLength);
  const saved=await cache.load('test',record,renderer);
  assert.deepEqual(saved.audio,pcm);
  assert.equal(saved.frames.length,65);
  assert.equal(saved.frames[0].geometry,saved.frames[63].geometry);
  assert.deepEqual(new Uint8Array(await ScudReplayFrames.expand(saved.frames[64].geometry)),Uint8Array.of(1,2,3));
  assert.equal(saved.changes.length,3);
  for (const {batch,offset,n} of saved.changes) assert.equal(batch[offset],n);
  await cache.remove('test');
  assert.equal(await cache.load('test',record,renderer),null);
}

async function compactMonitor() {
  const heap=new Uint8Array(new SharedArrayBuffer(0x1a0000));
  const ram=0x10000, input=8;
  const shell={mode:'local',phase:'play'};
  const cars={vehicle:{id:'mini-cooper-s-gt'}};
  const window={ScudAP:{engine:{memory:heap,ram,input}},ScudRedux:shell,ScudReduxCars:cars};
  for(const file of ['compact-audio','replay-cache']){
    require('node:vm').runInNewContext(await fs.readFile(path.join(__dirname,'../src/overlay/'+file+'.js'),'utf8'),
      {window,SharedArrayBuffer,Int16Array,Int32Array,Atomics});
  }
  heap[ram+0x104004]=21;
  heap[ram+0x181205]=4;
  heap[input+5]=255;
  const head=new Int32Array(heap.buffer,16,4), frames=4410;
  head[2]=8192;
  const original=new Int16Array(heap.buffer,32,2*head[2]);
  original.fill(100);
  heap[input+5]=255;
  const source=original.slice();
  let output;
  function render(rpm){
    const monitor=window.ScudReplayCache.monitor({audioPtr:16,audio:{attach({buffer}){output=new Int16Array(buffer,16);}}});
    new DataView(heap.buffer,ram).setUint32(0x181344,rpm);
    head[1]=32000;
    head[0]=32000+frames;
    monitor(heap);
    assert.deepEqual(original,source);
    return Array.from({length:frames},(_,i)=>{
      const index=((32000+i)&32767)*2;
      assert.equal(output[index],output[index+1]);
      return output[index]-100;
    });
  }
  for(const rpm of [3000,6000]){
    const samples=render(rpm);
    const cycles=samples.filter((x,i)=>i && x>0 && samples[i-1]<=0).length;
    assert(Math.abs(cycles-rpm/300)<=1);
    assert(Math.max(...samples)<1200);
  }
  assert(render(0xffffffff).every(v=>!v));
  shell.phase='menu';
  assert(render(3000).every(v=>!v));
  shell.phase='play';
  cars.vehicle=null;
  assert(render(3000).every(v=>!v));
}

async function monitorRing() {
  const window={};
  require('node:vm').runInNewContext(await fs.readFile(path.join(__dirname,'../src/overlay/replay-cache.js'),'utf8'),
    {window,SharedArrayBuffer,Int32Array,Atomics});
  const heap=new Uint8Array(new SharedArrayBuffer(64));
  const head=new Int32Array(heap.buffer,16,4);
  const ring=new Int32Array(heap.buffer,32,8);
  let output;
  const monitor=window.ScudReplayCache.monitor({audioPtr:16,audio:{attach({buffer}){output=buffer;}}});
  head[2]=8;
  const live=new Int32Array(output,0,4), copy=new Int32Array(output,16);
  for (const start of [6,32766,0xfffffffe]) {
    head[1]=start;
    head[0]=start+4;
    for (let i=0;i<4;i++) ring[(start+i)&7]=i+5;
    monitor(heap);
    assert.equal(head[1],head[0]);
    assert.equal(live[0],head[0]);
    assert.equal(live[1],0,'a suspended worklet must not block recording');
    for (let i=0;i<4;i++) assert.equal(copy[(start+i)&32767],i+5);
  }
}

async function run() {
  losslessScenes();
  await sessionCache();
  await diskBudget();
  backgroundModels();
  await monitorRing();
  await compactMonitor();
  await transport();
  await playbackCadence();
  await progressivePlayback(0);
  await progressivePlayback(64);
  soundTimeline();
  await finishAndIsolation();
  await linkedRoundTrip();
  assert.equal(format.ENGINE,require('../game-source.json').ref);
  const tape=new format.Tape();
  const input=Uint8Array.of(16,0,16,0,128,255,0);
  const other=Uint8Array.of(0,0,0,0,0,0,255);
  for (let i=0;i<66000;i++) tape.push(input,0);
  assert.equal(tape.size,18,'split identical commands after 65535 fields');
  for (let i=0;i<2000;i++) tape.push(i%2?input:other,0);
  const record={...tape.snapshot(),start:65200,rules:race.normalize({raceMode:2,playerNumber:8}),
    car:5,gear:1,course:2,paint:'SRP1-1-001234-ABCDEF-G-WFFAA88-N02',driver:'Pilot',date:123,mode:'local',
    laps:2,ticks:2000,splits:[1040,960],place:1,result:'finish',checks:[[67999,1234567]],deaths:[]};
  const raw=await format.pack(record);
  const {next}=await format.unpack(raw),dst=new Uint8Array(12);
  for (let i=0;i<68000;i++) {
    next(dst,3);
    assert.deepEqual(dst.subarray(3,10),i<66000||i%2?input:other);
  }
  assert.throws(()=>next(dst,3));
  await assert.rejects(format.unpack(raw.replace('Pilot','Other')));
  await assert.rejects(format.unpack('a'.repeat(format.MAX_BYTES+1)));
  for (const bad of [{version:2},{engine:'unrelated'},{course:8},{fields:0},{start:-1},{fields:100},
    {inputs:'AAAAAAAAAAAA'},{checks:[[1,400]]},{paint:'SRP1-0-STOCK-STOCK'},{splits:[10]},
    {rules:{...record.rules,playerNumber:9}},{deaths:[999999]},{gear:5},{result:'unknown'}]) {
    await assert.rejects(format.unpack(await format.pack({...record,...bad})),JSON.stringify(bad));
  }
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'redux-replay-'));
  try {
    const app={isPackaged:true};
    const folder=store.directory(app,{PORTABLE_EXECUTABLE_DIR:temp},path.join(temp,'temp','game.exe'));
    assert.equal(folder,path.join(temp,'Scud Race Replays'));
    assert.equal(store.directory(app,{},path.join(temp,'game.exe')),folder);
    const file='SRR-'+raw.slice(5,37)+'.srr';
    await store.request(folder,'write',file,raw);
    await assert.rejects(store.request(folder,'write',file,raw));
    assert.deepEqual((await store.request(folder,'list')).files,[file]);
    assert.equal(await store.request(folder,'read',file),raw);
    for (const name of ['../game.exe','../secret.srr','C:\\other.srr','anything.txt','a.srr:stream.srr'])
      await assert.rejects(store.request(folder,'read',name));
    if (process.platform!=='win32') {
      await fs.symlink(path.join(folder,file),path.join(folder,'link.srr'));
      await assert.rejects(store.request(folder,'read','link.srr'));
    }
    await fs.writeFile(path.join(folder,'other.srr'),'other app');
    await assert.rejects(store.request(folder,'delete','other.srr'));
    const label=format.filename(record,raw);
    assert.match(label,/^Beginner \(Night\) - Dodge Viper GTS-R - Pilot - \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2} - [a-f0-9]{12}\.srr$/);
    assert(!/[\\/:*?"<>|]/.test(format.filename({...record,driver:'P:/.*?<>|'},raw)));
    await assert.rejects(store.request(folder,'rename',file,'other.srr'));
    await store.request(folder,'write',label,raw);
    await assert.rejects(store.request(folder,'rename',file,label));
    assert.equal(await store.request(folder,'read',file),raw);
    await store.request(folder,'delete',label);
    await store.request(folder,'rename',file,label);
    assert.equal(await store.request(folder,'read',label),raw);
    await store.request(folder,'delete',label);
    assert.deepEqual((await store.request(folder,'list')).files,['other.srr']);
  } finally { await fs.rm(temp,{recursive:true,force:true}); }
  console.log('SRR round trip, compatibility, limits, portable paths and deletion passed.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
