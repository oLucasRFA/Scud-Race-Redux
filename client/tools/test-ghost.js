'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const track=require('../src/overlay/ghost-track');
const format=require('../src/overlay/replay-format');
const rules=require('../src/overlay/redux-race');
const timing=require('../src/overlay/timing');

const b=32,h=new Uint8Array(0x200000+b),v=new DataView(h.buffer,b);
const tape=new format.Tape();
for (let i=0;i<9;i++) tape.push(Uint8Array.of(16,0,0,0,128,255,0),0);
const run={driver:'Pilot',course:0,car:4,gear:0,date:1770000000000,paint:null,place:1,
  mode:'local',rules:rules.normalize({raceMode:2}),result:'finish',laps:2,splits:[2,2],ticks:4,
  start:1,deaths:[],checks:[[2,234],[8,567]],...tape.snapshot()};
assert(track.eligible(run));
for (const exclude of [{mode:'ap'},{mode:'link'},{mode:'other'},{result:'timeout'},{result:'retired'},
  {deaths:[1]},{hasDeaths:true},{rules:rules.defaults},{rules:{raceMode:1}},{laps:0},{laps:1},
  {ticks:0},{ticks:5},{splits:[]},{fields:4},{ticks:8,splits:[2,6],fields:7}]) {
  assert(!track.eligible({...run,...exclude}));
}

const matrix=[0,0,1,0,1,0,-1,0,0,10,20,-300];
matrix.forEach((n,i)=>v.setFloat32(0x104900+i*4,n));
assert.deepEqual(Array.from(track.camera(v)),matrix);
const m=[1,0,0,0,1,0,0,0,1,1,2,3];
const view=track.transform(matrix,m,[]);
assert.deepEqual(view,[0,0,1,0,1,0,-1,0,0,7,22,-299]);
assert.deepEqual(track.transform(matrix,view,[],true),m);
m.slice(0,9).forEach((n,i)=>v.setFloat32(0x181250+4*i,n));
v.setUint8(0x104f47,4);
assert(track.matches(run,v));
for (const mismatch of [{gear:1},{car:5},{course:1}]) assert(!track.matches({...run,...mismatch},v));
const trace=new track.Trace();
for (const tick of [1,2,3,4]) {
  v.setUint32(0x10400c,tick);
  v.setFloat32(0x18121c,tick%2);
  const before=h.slice();
  trace.capture(h,b,null,run.car);
  assert.deepEqual(h,before);
}
const data=trace.finish(4);
assert.equal(data.length,48);
assert.equal(track.gap(data,run.splits,0,4,v),2);
assert.equal(track.gap(data,run.splits,1,4,v),0);
assert.equal(track.at(data,5),null);
assert.equal(track.at(data,0),null);
assert.equal(track.at(data,1)[9],1);
assert.equal(track.at(data,2)[9],0);
v.setFloat32(0x18121c,1024);
assert.equal(track.gap(data,run.splits,0,3,v),null);
const path=track.encode(data);
assert.deepEqual(track.decode(path,4),data);
assert.equal(track.decode(path,5),null);
v.setFloat32(0x18121c,9);
trace.capture(h,b,null,run.car);
const crossing=track.decode(track.encode(trace.finish(4)),4);
assert.equal(track.at(crossing,4)[9],0,'the last timed pose survives the finish');
assert.equal(track.at(crossing,5)[9],9,'retain movement after the clock stops');
assert.equal(track.decode(path.slice(0,128),4),null);
const unsafe=data.slice();
unsafe[10]=NaN;
assert.equal(track.decode(track.encode(unsafe),4),null);

async function battle() {
  let text=await format.pack({...run,ghost:path});
  await assert.rejects(format.unpack(await format.pack({...run,ghost:path.slice(1)})));
  let outcome,draws=0;
  const shell={dismissLoader(){},replays:{signature:()=>234},
    arcade:{finishWarmup(){},startGhost(){},resume(){shell.phase='play';}}};
  const globals={ScudRedux:shell,ScudGhostTrack:track,ScudReplayFormat:format,
    ScudReplayStorage:{read:()=>text},ScudAP:{engine:{ram:b},timing},
    ScudGhostRenderer:class { update(heap,packet,view,car,pose) {
      assert.deepEqual(pose,track.at(data,++draws));
    }}};
  const host={renderer:{},setPaused(on){this.paused=on;}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/overlay/ghost-battle'),'utf8'),
    {window:globals,DataView,console,setTimeout:fn=>fn()});
  const game=shell.ghost;
  game.ui={progress(){},live(){},update(){},result(message,clock){outcome={message,clock};}};
  await game.begin({},text.slice(5,69));
  assert.equal(shell.phase,'ghost-load');
  v.setUint8(0x180337,6);
  for (const phase of [17,19]) {
    v.setUint8(0x104004,phase);
    game.field(host,h,0);
    assert.equal(h[0],16);
  }
  assert.equal(shell.phase,'play');
  h.fill(81,0,7);
  for (let tick=1;tick<=4;tick++) {
    v.setUint8(0x104004,21);
    v.setUint32(0x10400c,tick);
    const before=h.slice();
    game.field(host,h,0);
    assert.deepEqual(h,before,'live input and race state belong to the driver');
  }
  v.setUint8(0x104004,22);
  v.setUint8(0x181298,2);
  v.setUint32(0x105284,2);
  v.setUint32(0x105288,2);
  game.field(host,h,0);
  assert(host.paused);
  assert.equal(draws,4);
  assert.deepEqual(outcome,{message:null,clock:{raceTicks:4,lapTicks:[2,2]}});
  assert.equal(shell.phase,'ghost-result');
  draws=0;
  await game.begin({},text.slice(5,69),{car:6,gear:1});
  h.fill(88,7,16);
  v.setUint8(0x104004,17);
  v.setUint8(0x104f47,6);
  v.setUint8(0x180337,3);
  for(let i=0;i<=75;i++)game.field(host,h,0);
  assert.equal(h[5],255);
  v.setUint8(0x104f46,1);
  v.setUint8(0x180337,5);
  game.field(host,h,0);
  assert.equal(h[0],16);
  assert(h.slice(7,16).every(x=>x===88),'only seven cabinet input bytes are writable');
  v.setUint8(0x104004,19);
  game.field(host,h,0);
  v.setUint8(0x104004,21);
  v.setUint32(0x10400c,1);
  v.setUint8(0x181298,0);
  h.fill(42,0,7);
  game.field(host,h,0);
  assert.equal(draws,1);
  assert.equal(shell.phase,'play');
  assert(h.slice(0,7).every(x=>x===42));
  // Exercise the actual handoff and finish callbacks with simulated cabinet
  // fields. The ROM test separately compares vehicle geometry on real runs.
  let verdict, cases=0;
  game.ui.finish=gap=>{verdict=gap;};
  for (const [course] of rules.COURSES) {
    v.setUint8(0x10faa4,course);
    for (const [car] of rules.CARS.slice(0,4)) for (const gear of [0,1]) {
      text=await format.pack({...run,course,car,gear,ghost:path});
      for (const [player] of rules.CARS.slice(0,4)) for (const transmission of [0,1]) {
        for (const gap of [-1,0,1]) {
          verdict=undefined;
          outcome=undefined;
          host.paused=false;
          v.setUint8(0x181298,0);
          v.setUint32(0x10400c,1);
          draws=0;
          await game.begin({},text.slice(5,69),{car:player,gear:transmission});
          v.setUint8(0x104f47,player);
          v.setUint8(0x104f46,transmission);
          v.setUint8(0x180337,6);
          for (const phase of [17,19,21]) {
            v.setUint8(0x104004,phase);
            game.field(host,h,0);
          }
          assert.equal(draws,1);
          assert.equal(game.record.car,car);
          assert.equal(game.record.gear,gear);
          v.setUint8(0x104004,22);
          v.setUint8(0x181298,2);
          v.setUint32(0x105288,2+gap);
          v.setUint32(0x10400c,4+gap);
          game.field(host,h,0);
          assert.equal(verdict,gap);
          assert.equal(host.paused,true);
          assert.equal(shell.phase,'ghost-result');
          assert.equal(outcome.clock.raceTicks,4+gap);
          cases++;
        }
      }
    }
  }
  assert.equal(cases,960);
  console.log('Ghost Battle matrix passed:',cases,'simulated matchups and finishes.');
  console.log('Ghost Battle passed: eligibility, poses, lap boundaries, input handoff, isolation and finish.');
}
battle().catch(error=>{console.error(error);process.exitCode=1;});

{
  const data=new Float32Array(48);
  for(let i=0;i<4;i++)data[i*12+9]=i*5;
  const arc=track.distances(data);
  assert.equal(track.advantage(arc,2,-2),10);
  assert.equal(track.advantage(arc,4,2),-10);
  assert.equal(track.advantage(arc,4,null),null);
}
