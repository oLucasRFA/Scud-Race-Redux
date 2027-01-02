'use strict';
const assert=require('node:assert/strict');
const install=require('../src/overlay/compact-tiles');
global.ReduxVehicles=require('../src/overlay/vehicles');
global.ReduxChassis=require('../src/overlay/chassis');
global.ReduxHandlingLab=require('../src/overlay/handling');
require('../src/overlay/redux-cars');
const cars=global.ScudReduxCars, h=new Uint8Array(0x200100), ram=64;
global.ScudRedux={mode:'local'};
const cursor=ram+0x180343;
function tick(phase,step,id,steer=128,gas=0,buttons=0){
  h[ram+0x104004]=phase;
  h[ram+0x180337]=step;
  h[ram+0x104f47]=id;
  h[0]=buttons;h[4]=steer;h[5]=gas;
  cars.field(h,0,ram);
  assert.equal(h[ram+0x104f47],id,'Cabinet owns the selected ID');
  return cars.screen;
}
h[cursor]=15;
assert.equal(tick(17,3,5,255),'');
assert.equal(tick(17,3,7,255),'arrow');
assert.equal(h[cursor],15);
assert.equal(tick(17,3,7),'arrow');
tick(17,3,7,255);
assert.equal(h[cursor],0);
assert.equal(h[4],128);
assert.equal(tick(17,3,4),'page');
tick(17,3,4,1);
assert.equal(h[cursor],15);
assert.equal(h[4],128);
assert.equal(tick(17,3,7),'arrow');
tick(17,3,7,255,255);
assert.equal(h[5],0);
assert.equal(tick(17,3,4),'page');
assert.equal(h[5],255);
assert.equal(tick(17,4,4),'confirmed');
assert.equal(tick(17,5,4),'gears');
assert.equal(tick(17,8,4),'summary');
for(let i=0;i<70;i++)assert.equal(tick(18,9,4),'summary');
for(const phase of [19,20])assert.equal(tick(phase,9,4),'');
assert.ok(cars.active);
assert.equal(cars.vehicle.id,'mini-cooper-s-gt');
assert.equal(new Set(ReduxVehicles.expansion.map(v=>v.id)).size,4);
assert.equal(ReduxVehicles.expansion.filter(v=>v.asset).length,1);
assert.equal(ReduxVehicles.resolve(4),null);
const v=new DataView(h.buffer,ram), hull=0x10d650;
const donor=[-.947265625,.947265625,.13037109375,1.2099609375,-1.9833984375,2.21826171875];
donor.forEach((x,i)=>v.setFloat32(hull+i*4,x));
v.setUint32(hull+24,8);
v.setFloat32(0x10d0e0,-.364325);
const bytes=h.subarray(ram+hull,ram+hull+124),original=bytes.slice();
tick(21,9,4);
assert.deepEqual(bytes,original,'Unknown slot must stay stock');
v.setUint8(0x181205,5);
for(const off of [0x181250,0x181260,0x181270])v.setFloat32(off,1);
v.setFloat32(0x181280,-1);
tick(21,9,4,128,255);
v.setFloat32(0x181224,-1);
tick(21,9,4,128,255);
assert.equal(v.getFloat32(0x181280),-1,'No tuning on other cars');
v.setUint8(0x181205,4);
tick(21,9,4);
const mini=bytes.slice();
const near=(at,x)=>assert.ok(Math.abs(v.getFloat32(hull+at)-x)<1e-5);
near(0,-.84);near(4,.84);near(16,-1.64);near(20,1.63);
for(let i=0;i<8;i++){
  near(28+i*12,i%2?.84:-.84);
  near(32+i*12,i<4?.95:-.30);
  near(36+i*12,(i&2?1.63:-1.64)+.364325);
}
bytes.set(original);
tick(21,9,4);
assert.deepEqual(bytes,mini,'Reapply after an arcade rebuild');
// Trace a moving CPU in the first and last candidate record.
function rival(mode,gear,speed,phase=21,slot=1,contact=0,axis=1){
  global.ScudReduxRace={active:{raceMode:mode}};
  v.setUint8(0x104f46,gear);
  const b=0x181200+slot*0x300;
  v.setUint8(b+0x14f,contact);
  v.setFloat32(b+0x70,axis);
  v.setFloat32(b+0x80,-speed);
  v.setFloat32(b+0x7c,.01);
  for(let i=0;i<90;i++){
    v.setFloat32(b+0x24,v.getFloat32(b+0x24)+v.getFloat32(b+0x80));
    v.setFloat32(b+0x20,v.getFloat32(b+0x20)+.01);
    tick(phase,9,4);
  }
  assert.equal(v.getFloat32(b+0x7c),Math.fround(.01));
  return -v.getFloat32(b+0x80);
}
const table=0x657e0,link=0x181490;
for(const [i,x] of [[0,1100],[4,2.272],[5,1.411],[6,1.504],[34,.868],[37,3],[64,34377.47]])
  v.setFloat32(table+i*16,x);
v.setUint32(link+0x300,table);
assert.equal(rival(0,0,1.5),1.5,'Missing player chassis');
v.setUint32(link,table);
v.setFloat32(0x10d0f0,-1.136);
v.setUint32(link+0x300,0);
assert.equal(rival(0,0,1.5),1.5,'Missing rival chassis');
assert.notEqual(v.getUint32(link),table);
v.setUint32(link+0x300,table);
v.setUint32(link+39*0x300,table+12);
v.setFloat32(table+12,1200);
assert.equal(rival(2,0,1.5),1.5,'Time Lap');
assert.equal(rival(0,0,1.5,21,1,1),1.5,'Impact');
assert.equal(rival(0,0,1.5,21,1,0,-1),1.5,'Reverse');
assert.equal(rival(0,0,.875),.875,'Slower traffic');
assert.ok(Math.abs(rival(0,0,1.5)-1.34*1.015)<.001);
assert.ok(Math.abs(rival(1,1,1.5,21,39)-1.38*1.015)<.001);
assert.equal(rival(0,0,1.5,22),1.5,'Run-out');
tick(17,3,4);
assert.equal(tick(17,4,4),'');
assert.equal(tick(17,8,4),'');
assert.equal(cars.active,false);
cars.reset();
assert.deepEqual(bytes,original);
const apply=global.ReduxHandlingLab.createHull(ReduxVehicles.resolve('mini-cooper-s-gt'));
apply(v);
v.setFloat32(hull,-1);
apply();
near(0,-1); // newer car data wins over restoration
bytes.set(original);
assert.equal(cars.active,false);
tick(17,3,7);
tick(17,3,7,255);
tick(17,4,7);
assert.equal(cars.active,false);
cars.reset();
tick(17,3,7);
for(const id of [7,0,2,1,3]){
  assert.equal(tick(17,3,id,255,0,16),'');
  assert.equal(h[0],16);
  assert.equal(h[4],255);
}
global.ScudRedux.ghost={active:true};
assert.equal(tick(17,3,7),'');
// Model the pinned renderer's tile RAM. Changes must not survive a menu
// transition even if no dirty bits were set for those banks.
const gpu=new Uint8Array(0x190000),origin=4096;
const source=h.subarray(origin,origin+gpu.length);
source.fill(17);gpu.set(source);
const renderer={gpuTilegen:true,device:{queue:{
  writeBuffer(buffer,offset,data,from,size){
    gpu.set(data instanceof ArrayBuffer?new Uint8Array(data,from,size):
      new Uint8Array(data.buffer,data.byteOffset,data.byteLength),offset);
  }
}}};
const u={26:origin,28:1};
const name=(x,y)=>new DataView(gpu.buffer).getUint16(0xf8000+y*128+(x^1)*2,true);
install(renderer,h,u,'arrow');
assert.equal(name(60,15),0x2800+1008);
assert.equal(name(2,8),0x1111);
install(renderer,h,u,'page');
assert.equal(name(2,8),0x2800);
assert.equal(name(17,8),0x2800+252);
assert.equal(name(0,15),0x2800+1016);
assert.equal(name(60,15),0x2800+3*252+7*14+13);
const slot=0xf8000+(4*32+19)*4;
new DataView(source.buffer,origin).setUint32(slot,0x31003101,true);
install(renderer,h,u,'summary');
assert.equal(name(38,4),0x2800);
assert.equal(name(2,8),0x1111);
assert.equal(name(37,4),32);
source.fill(17,slot,slot+4);
install(renderer,h,u,'summary');
assert.equal(name(38,4),0x1111);
install(renderer,h,u,'');
assert.ok(source.every(x=>x===17));
assert.deepEqual(gpu,source);
console.log('Native cursor, secret bank, return, launch, timeout and tile restoration passed');

// Verify the native 2x2 numeral layout, including the first field of
// the summary where the outgoing transmission page is still visible.
const tileSource=new DataView(source.buffer,origin);
function putDigits(x,value){
  for(let i=0;i<6;i++)for(let j=0;j<2;j++){
    tileSource.setUint16(0xf8000+(23+j)*128+((x+i)^1)*2,0x300+4*value[i>>1]+j*2+(i&1),true);
  }
}
putDigits(17,'337');
putDigits(47,'344');
for(const stage of ['gears','summary']){
  install(renderer,h,u,stage);
  for(const [x,digits] of [[17,'278'],[47,'286']]){
    for(let i=0;i<6;i++)for(let j=0;j<2;j++)
      assert.equal(name(x+i,23+j),0x300+4*digits[i>>1]+j*2+(i&1));
  }
}
putDigits(17,'335');
install(renderer,h,u,'gears');
assert.equal(name(17,23),0x30c,'Unrecognized digits stay untouched');
install(renderer,h,u,'');
assert.deepEqual(gpu,source);

// First summary field can still contain the transmission labels.
const frame=new Uint32Array(h.buffer,origin,496*384);
frame.fill(0);
for(const [x,word] of [[136,'337'],[376,'344']]){
  for(let k=0;k<3;k++)frame[184*496+x+k*16]=0xff000000+Number(word[k]);
}
const untouched=frame.slice();
let output;
const software={device:{queue:{writeTexture(_,pixels){output=pixels;}}}};
install(software,h,{9:origin},'gears');
const speedPage=output.slice();
assert.notDeepEqual(speedPage,untouched);
install(software,h,{9:origin},'summary');
assert.deepEqual(output,speedPage);
install(software,h,{9:origin},'');
assert.deepEqual(output,untouched);
assert.deepEqual(frame,untouched);

const badge=ReduxVehicles.badge;
const cooper=badge({vehicleId:'mini-cooper-s-gt',car:'Porsche 911 GT2'});
assert.match(cooper,/GBR 96/);
assert.equal(badge({car:'Mini Cooper S GT'}),cooper);
assert.match(badge({car:'Porsche 911 GT2'}),/GER 911/);
assert.match(badge({car:'McLaren F1 GTR'}),/GBR F1/);
assert.equal(badge({car:'<script>'}),'');
assert.equal(badge({car:4}),'');
assert.equal(new Set(ReduxVehicles.expansion.map(v=>badge({car:v.name}))).size,4);
assert.equal(ReduxVehicles.recordName({vehicleId:'mini-cooper-s-gt',car:'Porsche 911 GT2'}),'Mini Cooper S GT');
