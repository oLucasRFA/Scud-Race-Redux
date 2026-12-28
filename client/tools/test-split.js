'use strict';
const assert=require('node:assert/strict');
const {lobby,layouts}=require('../src/overlay/split-lobby');
const {createProfiles}=require('../src/overlay/redux-profiles');
const data=new Map();
const profiles=createProfiles({
  getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)
},()=> 'a'.repeat(36));
const second=profiles.create('Second');
const vm=require('node:vm'),fs=require('node:fs');
// Drive the actual patched mixer with 128-frame blocks at 44.1 kHz.
// Simulate a 90 ms producer stall, then switch back to a solo cabinet.
{
  const {patch}=require('../src/menu-patch');
  const source=name=>patch(name,fs.readFileSync(require.resolve('../game/'+name),'utf8'));
  let Mixer;
  vm.runInNewContext(source('audio-worklet.js'),{
    AudioWorkletProcessor:class {port={postMessage(){}};},
    registerProcessor:(_,type)=>{Mixer=type;}
  });
  const Output=vm.runInNewContext(source('audio.js').replace('export class','class')+';AudioOutput');
  const mixer=new Mixer(),out=new Output();
  out.node={port:{postMessage:data=>mixer.port.onmessage({data})}};
  const memory={buffer:new SharedArrayBuffer(16+32768*4)};
  const head=new Int32Array(memory.buffer,0,4);
  head[2]=32768;
  new Int16Array(memory.buffer,16).fill(1000);
  const block=new Float32Array(128);
  const pump=()=>mixer.process([],[[block]]);
  out.attach(memory,0,4);
  head[0]=3072; pump();
  assert.equal(mixer.primed,false);
  head[0]=5120;
  for(let n=0;n<31;n++){pump();assert.ok(block.every(v=>v>0));}
  assert.equal(mixer.underruns,0);
  for(let n=0;n<12;n++) pump();
  assert.equal(mixer.underruns,1);
  head[0]+=5120; pump();
  assert.equal(mixer.primed,false);
  head[0]+=1536; pump();
  assert.equal(mixer.primed,true);
  out.attach(memory,0);
  pump();
  assert.equal(mixer.primed,false);
  head[0]+=3072; pump();
  assert.equal(mixer.primed,true);
  assert.equal(mixer.target,3072);

  // Match the measured four-cabinet load. A 1% correction alone empties
  // the ring after about seven seconds when the producer runs at 56 Hz.
  out.attach(memory,0,4);
  const start=head[0]+5120;
  const ratio=56*0.017385;
  for(let n=0;n<8000;n++){
    head[0]=start+Math.floor(n*128*ratio);
    pump();
    assert.ok(block.every(v=>v>0));
    assert.ok(mixer.rate>=0.96);
  }
  assert.equal(mixer.underruns,1);
  assert.ok(Math.abs(mixer.rate-ratio)<0.001);
  assert.equal(mixer.splices,0);
  // Bursty 31 FPS production, stereo polarity, ring wrap and a full stop.
  out.attach(memory,0,4);
  const samples=new Int16Array(memory.buffer,16);
  for(let i=1;i<samples.length;i+=2)samples[i]=-1000;
  const right=new Float32Array(128);
  const slowStart=head[0]+5120;
  for(let n=0;n<8000;n++){
    head[0]=slowStart+Math.floor(n*128*31/44100)*767;
    mixer.process([],[[block,right]]);
    assert.ok(block.every((v,i)=>v>0&&right[i]===-v));
    assert.ok(head[1]<=head[0]);
  }
  assert.ok(mixer.splices>0);
  assert.equal(mixer.underruns,1);
  for(let n=0;n<100;n++)pump();
  assert.equal(mixer.underruns,2);
  assert.ok(block.every(v=>v===0));
  // A new solo cabinet keeps the original +/-1% clock correction.
  out.attach(memory,0);
  head[0]+=3072;
  for(let n=0;n<20;n++) pump();
  assert.ok(mixer.rate>=0.99);
  assert.equal(mixer.splices,0);
}
const scope={ScudAP:{},ScudAPPaint:require('../src/overlay/paint-utils'),ScudReduxProfiles:profiles};
vm.runInNewContext(fs.readFileSync(require.resolve('../src/overlay/garage'),'utf8'),{window:scope});
const seat={paint:true,ram:16};
const garage=scope.ScudAP.createSplitGarage(profiles.storageFor(second.id),seat);
assert.ok(garage.commit(0,{primary:'#0088ff'}));
assert.equal(scope.ScudAP.garage.design(0).primary,null);
assert.equal(profiles.storageFor(second.id).getItem('scudap.paint.0.primary'),'#0088ff');
assert.throws(()=>profiles.storageFor('invalid'));
assert.ok(garage.cardPaint(new Float32Array(32),0));
seat.paint=false;
assert.ok(!garage.cardPaint(new Float32Array(32),0));
const l=lobby(profiles.list(),second.id);
assert.equal(l.join(2,'pad'),true);
assert.equal(l.join(2,'pad'),false);
assert.equal(l.confirm(),false);
l.join(0,'sony');
assert.equal(l.seats[0].profile,second.id);
assert.equal(l.seats[1].profile,'default');
assert.equal(l.options().length,2);
l.move(-1);
assert.equal(l.layout().name,'Horizontal');
l.join(3,'pad');
assert.equal(l.options().length,4);
assert.equal(l.seats[2].profile,null);
for (const option of layouts(3)) for(const i of [0,1,2]) assert.ok(option.areas.includes('p'+i));
l.join('keys','keyboard');
assert.equal(l.join(1,'pad'),false);
assert.equal(l.options().length,1);
l.setDisplays(4);
l.move(1);
assert.ok(l.layout().multi);
assert.ok(l.confirm());
assert.equal(l.join(1,'pad'),false);
assert.equal(l.ready(l.seats[0]),false);
assert.deepEqual(l.choices(l.seats[2]).map(p=>p.id),[null]);
l.moveProfile(l.seats[1],1);
l.moveProfile(l.seats[2],1);
assert.equal(l.seats[2].profile,'default');
l.seats[0].view='options';
l.ready(l.seats[0]);
l.reset();
assert.ok(l.seats.every(s=>!s.ready&&s.view==='profile'));
l.confirm();
l.leave(2);
assert.equal(l.stage,'layout');
assert.equal(l.seats.length,3);
l.confirm();
l.seats.forEach((s,i)=>{s.view='options';assert.equal(l.ready(s),i===2);});
assert.equal(l.stage,'race');
assert.equal(l.ready(l.seats[0]),false);
console.log('Split layouts, device ownership, profiles, global back and ready barrier passed.');
const {EventEmitter}=require('node:events');
const {installDisplays}=require('../src/split-displays');
function fakeWindow() {
  const win=new EventEmitter();
  win.webContents=Object.assign(new EventEmitter(),{
    setWindowOpenHandler(fn){this.open=fn;},getURL:()=> 'http://127.0.0.1:47811/'
  });
  return Object.assign(win,{getBounds:()=>({}),setBounds(b){this.bounds=b;},showInactive(){this.shown=true;},
    isDestroyed(){return this.closed;},destroy(){this.closed=true;this.emit('closed');}});
}
const displays=[{id:1,bounds:{x:-1280}},{id:2,bounds:{x:0}}];
const screens=Object.assign(new EventEmitter(),{getAllDisplays:()=>displays,getDisplayMatching:()=>displays[1]});
const main=fakeWindow(),aux=fakeWindow();
const list=installDisplays(main,screens,'http://127.0.0.1:47811',{});
assert.deepEqual(list().map(d=>d.id),[2,1]);
const request={url:'about:blank',frameName:'redux-display-1'};
assert.equal(main.webContents.open({...request,frameName:'redux-display-2'}).action,'deny');
assert.equal(main.webContents.open(request).action,'allow');
main.webContents.emit('did-create-window',aux,request);
assert.ok(aux.shown);
assert.equal(aux.bounds.x,-1280);
assert.equal(main.webContents.open(request).action,'deny');
screens.emit('display-removed',{},displays[0]);
assert.ok(aux.closed);
main.destroy();
assert.equal(screens.listenerCount('display-removed'),0);
const {connect,controller,results,sceneOptions}=require('../src/overlay/split-race');
assert.deepEqual(sceneOptions(4,12),{DAYTO_ASYNC_SCENE:'0'});
for(const [n,threads] of [[4,16],[2,12],[3,8],[4,undefined]]) assert.deepEqual(sceneOptions(n,threads),{});
const rules=require('../src/overlay/redux-race');
const timing=require('../src/overlay/timing');
function driver(profile,car,store=profiles) {
  const ram=256,heap=new Uint8Array(2<<20),view=new DataView(heap.buffer,ram);
  const reports=[];
  const tracker=results({ram,profile,onResult:(result,saved)=>reports.push({result,saved})},store,rules,timing);
  view.setUint8(0x10faa4,4);
  view.setUint8(0x104f47,car);
  view.setUint8(0x104f46,Number(car===6));
  function field(phase,live,lap,rank=0,times=[]) {
    view.setUint8(0x104004,phase);
    view.setUint8(0x1812d4,live);
    view.setUint8(0x181298,lap);
    view.setUint8(0x10525c,rank);
    times.forEach((ticks,i)=>view.setUint32(0x105284+4*i,ticks));
    view.setUint32(0x10400c,times.reduce((sum,t)=>sum+t,0));
    tracker.field(heap);
  }
  return {field,reports,flush:tracker.flush};
}
const first=driver(second.id,4), other=driver('default',6), guest=driver(null,4);
for(const d of [first,other,guest]) d.field(21,39,0);
first.field(21,36,1);
first.field(21,38,1);
first.field(21,37,1);
other.field(21,38,1);
first.field(22,37,2,1);
for(let i=0;i<12;i++) {
  first.field(23,39,2,0,[2300,2100]);
  guest.field(22,39,1,1,[4500]);
}
other.field(30,39,0);
other.field(31,39,0);
assert.equal(other.reports.length,0);
other.field(27,39,0,0);
for(const d of [first,other,guest]) {
  d.field(26,39,0);
  d.flush();
  assert.equal(d.reports.length,1);
}
assert.equal(guest.reports[0].saved,false);
const loaded=createProfiles({getItem:k=>data.get(k)??null});
const win=loaded.stats(second.id),timeout=loaded.stats('default');
assert.deepEqual([win.attempts,win.finishes,win.wins,win.podiums,win.laps,win.overtakes],[1,1,1,1,2,4]);
assert.deepEqual([timeout.attempts,timeout.finishes,timeout.wins,timeout.podiums,timeout.laps,timeout.overtakes],[1,0,0,0,1,1]);
assert.equal(win.history[0].car,'Porsche 911 GT2');
assert.equal(timeout.history[0].car,'Ferrari F40');
assert.equal(timeout.history[0].transmission,'Manual');
assert.equal(timeout.history[0].position,null);
assert.equal(Object.values(win.best)[0].lap,2100);
assert.equal(Object.values(win.best)[0].race.raceTicks,4400);
assert.deepEqual(timeout.best,{});
assert.notEqual(win.history[0].id,timeout.history[0].id);
const retired=driver('default',4);
retired.field(21,2,1);
retired.flush();
assert.equal(retired.reports.length,0);
// Linked end observed on Super Beginner. The second cabinet took the
// flag while the first synchronized at five laps with a provisional rank.
const waiting=driver(null,4);
waiting.field(21,29,5);
waiting.field(30,29,5,1);
waiting.field(31,32,5,1);
waiting.flush();
assert.equal(waiting.reports[0].result.position,null);
assert.equal(waiting.reports[0].result.laps,5);
const short=driver('default',4,{record:()=>false});
short.field(21,0,0);
short.field(22,1,1,1,[1200]);
short.flush();
assert.equal(short.reports[0].result.position,2);
assert.equal(short.reports[0].saved,false);
console.log('Split finish, timing, timeout, profile isolation and guest results passed.');
const {createLaunch}=require('../src/overlay/redux-race');
const h=new Uint8Array(2<<20);
const input=controller({device:'keys',ram:100},new Set(['ArrowLeft','ArrowUp','KeyE']),createLaunch(),assert.fail);
h[100+0x104004]=17;
input.write(h,0);
assert.equal(h[5],0);
h[100+0x104004]=21;
input.write(h,0);
assert.deepEqual(Array.from(h.slice(0,7)),[0,0,16,0,1,255,0]);
(async()=>{
  const {CentralLinkNet}=await import('../game/central-link-net.js');
  for(const count of [2,3,4]) {
    const {patchEngineWorker}=require('../src/engine-patch');
    const code=patchEngineWorker(fs.readFileSync(require.resolve('../game/engine-worker.js'),'utf8'));
    assert.ok(code.includes('if (d.layout.splitNode !== undefined) attachSplitLink(link,d.shared,d.layout);'));
    const nodes=connect(count,new CentralLinkNet().layout);
    const packets=[];
    const build=vm.runInNewContext(code.slice(code.indexOf('function attachSplitLink'),code.indexOf('function attachReplayLink'))+
      code.slice(code.indexOf('function makeLink('),code.indexOf('const daytonaHost ='))+
      '(d=>{let link;link = makeLink(d.shared, d.layout);attachSplitLink(link,d.shared,d.layout);return link})',
      {post:m=>packets.push(m),performance});
    const workers=nodes.map(build);
    workers.forEach((link,i)=>{
      link.open(count,i);
      link.setJoined(1);
      assert.equal(link.fetch(i,0),null);
      link.publish(0,new Uint8Array(1024).fill(i+1));
    });
    workers[0].setLinked();
    for(const [j,link] of workers.entries()) {
      assert.equal(nodes[j].isLinked,true);
      assert.equal(link.linked(),true);
      for(let i=0;i<count;i++) {
        assert.equal(link.joined(i),1);
        assert.equal(link.wait(i,0,0),0);
        assert.equal(link.fetch(i,0)[1023],i+1);
        assert.equal(nodes[j].recordCount[i],i===j?0:1);
      }
    }
    assert.ok(!packets.some(m=>m.op==='publish'));
    workers[0].publish(nodes[0].layout.ring,new Uint8Array(1024).fill(9));
    assert.equal(workers[1].fetch(0,0),null);
    assert.equal(workers[1].fetch(0,nodes[0].layout.ring)[0],9);
    nodes[0].disconnect();
    assert.equal(workers[1].wait(0,200,8000),1);
    const {attachReplayLink}=require('../src/replay-link');
    const events=new SharedArrayBuffer(4096);
    for(const playback of [false,true]){
      const cabinet=build(nodes[1]);
      attachReplayLink(cabinet,events,playback);
      assert.equal(cabinet.wait(0,0,0),0);
      assert.equal(cabinet.wait(0,200,0),1);
      assert.equal(cabinet.fetch(1,0)[0],2);
    }
  }
  console.log('Split controller and 2–4 cabinet local link passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
