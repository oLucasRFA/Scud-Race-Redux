'use strict';
const assert=require('node:assert/strict');
const {create,profile,mini}=require('./../src/overlay/handling');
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
console.log('Mini: acceleration, braking, grip, impact pause and gearbox limits passed.');
