'use strict';
const assert=require('node:assert/strict');
const {create,profile,mini,createMiniBody}=require('./../src/overlay/handling');
assert.throws(()=>profile('bad',1,1,0,0));
assert.throws(()=>profile('bad',1.5,1.4,0,0));
assert.throws(()=>create(2));
function pose(z,speed,side=0){
  return [0,0,z,1,0,0,0,1,0,0,0,1,speed,side,0,-speed];
}
for(const gear of [0,1]){
  const limit=gear?mini.manual:mini.automatic;
  function run(speed,gas=255,brake=0,side=0){
    const step=create(gear);
    step(pose(0,speed),gas,brake);
    const a=pose(-speed,speed,side);
    a[0]=side;
    return step(a,gas,brake);
  }
  assert.equal(run(1,0),null);
  assert.equal(run(1,255,1),null);
  assert.equal(run(-1),null);
  assert.equal(run(limit),null);
  assert(-run(1)[2]>1);
  assert(-run(limit+.1)[2]<limit+.1);
  for(const side of [-.1,.1]){
    const v=run(1,0,0,side);
    assert(Math.abs(v[0])<.1&&v[0]*side>0);
    assert.equal(v[2],-1);
  }
  const step=create(gear);
  step(pose(0,1),255,0);
  for(let i=0;i<15;i++)assert.equal(step(pose(-3-i,1),255,0),null);
  assert(step(pose(-18,1),255,0));
  const bank=pose(-19,1);
  bank[4]=.1;
  assert.equal(step(bank,255,0),null);
}
// A sustained slide should survive a turn and unwind progressively.
for(const sign of [-1,1]){
  const update=create(0);
  let x=0,z=0,side=sign*.3;
  update(pose(0,1),0,0);
  function field(){
    const a=pose(--z,1,side);
    a[0]=x+=side;
    const out=update(a,0,0);
    assert.equal(out[2],-1);
    assert.ok(Math.abs(side-out[0])<=.003001 && sign*out[0]>0);
    side=out[0];
  }
  for(let i=0;i<30;i++)field();
  assert.ok(Math.abs(side)>.24 && Math.abs(side)<.25);
  side=sign*.03;
  let last=0;
  for(let i=0;i<24;i++){
    const before=side;
    field();
    const fraction=1-side/before;
    assert.ok(fraction>last && fraction-last<.012);
    last=fraction;
  }
  assert.ok(Math.abs(last-mini.damping)<1e-6);
}
const still=createMiniBody();
assert.equal(still(pose(0,0),0).shake,0);
const ride=createMiniBody();
const vibration=ride(pose(0,1),0).shake;
const jump=pose(-1,1);
jump[1]=.4;jump[14]=.4;
assert.notEqual(ride(jump,0).shake,vibration);
assert.deepEqual([...ride(pose(-2,1),4).dents],[0,0,0,0],'Vertical landing');
assert.deepEqual([...ride(pose(-50,1),32).dents],[0,0,0,0],'Teleport');
for(const [index,x,z] of [[0,0,.22],[1,0,-.22],[2,.22,0],[3,-.22,0]]){
  const animate=createMiniBody();
  animate(pose(0,1),0);
  const hit=pose(-1+z,1);
  hit[0]=x;
  const damage=Array.from(animate(hit,4).dents);
  assert.ok(damage[index]>.4 && damage[index]<.6);
  assert.equal(damage.filter(Boolean).length,1);
  assert.deepEqual([...animate(pose(-2,1),4).dents],damage,'No repeat while scraping');
  animate(pose(-3,1),0);
  hit[2]-=3;
  assert.ok(animate(hit,4).dents[index]>damage[index]);
  assert.deepEqual([...createMiniBody()(hit,4).dents],[0,0,0,0],'Fresh race');
}
for(const side of [-.3,0,.3]){
  const animate=createMiniBody();
  animate(pose(0,1),0);
  const rear=pose(-1.45,1);
  rear[0]=side;
  const damage=animate(rear,5);
  assert.equal(damage.dents[1],1);
  assert.equal(damage.wingLean,Math.sign(side));
  animate(pose(-2,1),0);
  const front=pose(-2.7,1);
  front[0]=-side;
  assert.equal(animate(front,5).wingLean,Math.sign(side),'Front impacts leave wing tilt intact');
  assert.equal(createMiniBody()(rear,5).wingLean,0);
}
console.log('Mini: handling, gearbox limits, speed vibration and four impact zones passed.');
