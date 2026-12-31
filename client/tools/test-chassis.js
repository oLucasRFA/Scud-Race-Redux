'use strict';
const assert=require('node:assert/strict');
const chassis=global.ReduxChassis=require('../src/overlay/chassis');
const {resolve}=require('../src/overlay/vehicles');
const handling=require('../src/overlay/handling');
const mini=resolve('mini-cooper-s-gt'),p=mini.physics;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5, a+' != '+b);
const src=0x657e0,link=0x181490;
function fixture(){
  const v=new DataView(new ArrayBuffer(0x200100),64);
  v.setUint8(0x104f47,4);
  v.setUint8(0x181205,4);
  v.setUint32(link,src);
  v.setUint32(link+0x300,src);
  for(const [i,x] of [[0,1100],[4,2.272],[5,1.411],[6,1.504],[34,.868],[37,3],[64,34377.47]])
    v.setFloat32(src+i*16,x);
  v.setUint32(0x10d668,8);
  v.setFloat32(0x10d0f0,-1.136);
  v.setFloat32(0x10d0e0,-.364325);
  return v;
}
const v=fixture(),original=Buffer.from(new Uint8Array(v.buffer));
const setup=chassis.create(mini);
assert.ok(setup.install(v));
const privateTable=v.getUint32(link);
assert.notEqual(privateTable,src);
assert.equal(v.getUint32(link+0x300),src);
assert.equal(v.getFloat32(src),1100);
assert.equal(v.getFloat32(privateTable),960);
for(let i=0;i<4;i++){
  const at=0x10d0e8+i*0x108;
  near(v.getFloat32(at),(i%2?1:-1)*.731);
  near(v.getFloat32(at+8),(i<2?-1:1)*1.018);
  near(v.getFloat32(privateTable+16*(31+i)),p.ratios[i]);
  if(i<3)assert.ok(v.getFloat32(0x105214+4*i)>v.getFloat32(0x105238+4*i));
}
assert.ok(setup.install(v));
setup.release();
assert.ok(Buffer.from(v.buffer).equals(original));
for(const invalidate of [
  v=>v.setFloat32(0x10d0f0,NaN),v=>v.setUint8(0x181205,5),v=>v.setUint8(0x104f47,7),
  v=>v.setFloat32(src,950),v=>v.setUint32(link,0),
  v=>v.setUint32(privateTable+8,7),v=>v.setUint32(0x10d668,0)
]){
  const view=fixture();
  invalidate(view);
  const bytes=Buffer.from(new Uint8Array(view.buffer));
  assert.equal(chassis.create(mini).install(view),false);
  assert.ok(bytes.equals(Buffer.from(view.buffer)));
}
assert.ok(setup.install(v));
v.setFloat32(0x10d8b8,.731);
assert.ok(setup.install(v),'Road contacts can be reordered on impact');
const hull=handling.createHull(mini);
[-.947265625,.947265625,.13037109375,1.2099609375,-1.9833984375,2.21826171875].forEach((x,i)=>v.setFloat32(0x10d650+i*4,x));
hull(v);
near(v.getFloat32(0x10d674),-1.64);
v.setFloat32(privateTable,1234);
assert.equal(setup.install(v),false);
hull(v);
near(v.getFloat32(0x10d674),-1.64+.364325);
assert.equal(v.getFloat32(privateTable),1234);
assert.equal(v.getUint32(link),src);
assert.throws(()=>chassis.parameters({...p,manual:p.automatic}),/gearing/);
near(chassis.torque(p,4450),351.5);
near(chassis.torque(p,7500),0);
function drive(box,gear,rpm,speed=1,gas=255,brake=0){
  const tune=handling.create(box,handling.mini,p);
  const pose=z=>[0,0,z,1,0,0,0,1,0,0,0,1,speed,0,0,-speed];
  tune(pose(0),gas,brake,gear,rpm);
  const v=tune(pose(-speed),gas,brake,gear,rpm);
  return v?-v[2]:speed;
}
assert.ok(drive(0,3,5200)>drive(0,4,5200));
assert.ok(drive(0,4,5200)>drive(0,4,7000));
assert.ok(drive(0,4,7500)<1);
assert.ok(drive(0,4,6500,1.36)<1.36 && drive(1,4,6500,1.36)>1.36);
assert.equal(drive(1,0,6000),1);
assert.equal(drive(0,3,6000,1,0),1);
assert.equal(drive(0,3,6000,1,255,255),1);
console.log('Private chassis, stock isolation, four contact points, torque and gearbox passed');
