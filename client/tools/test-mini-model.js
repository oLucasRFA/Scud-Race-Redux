'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=require('../src/overlay/compact-renderer');
const dir=path.resolve(__dirname,'../src/overlay');
const bytes=fs.readFileSync(path.join(dir,'mini-cooper-s-gt.glb'));
const file=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
const {vertices,indices,opaque}=read(file);
assert.throws(()=>read(file.slice(0,-1)),/Invalid Mini asset/);
assert.equal(indices.length%3,0);
assert.ok(opaque>0&&opaque<indices.length);
assert.ok(vertices.every(Number.isFinite));
const joints=new Set(),wheels=new Map();
for(let i=0;i<vertices.length;i+=14){
  const part=vertices[i+13]>>3;
  joints.add(part);
  if(part===1||part===2){
    const pivot=vertices.slice(i+10,i+13);
    const key=pivot.join();
    wheels.set(key,Math.min(wheels.get(key)??Infinity,vertices[i+1]+pivot[1]));
  }
}
assert.equal(wheels.size,4);
for(const y of wheels.values())assert.ok(Math.abs(y)<.001);
assert.deepEqual(joints,new Set([0,1,2,3,4,5,6]));
for(let i=0;i<indices.length;i++){
  const k=indices[i]*14;
  assert.equal((vertices[k+13]&7)===4,i>=opaque);
  assert.equal(vertices[k+9]<1,i>=opaque);
}
async function race(){
  const env={ScudRedux:{mode:'local'},document:{},readCompactGT:read,
    fetch:async url=>{
      assert.equal(url,'/ap/mini-cooper-s-gt.glb');
      return {ok:true,arrayBuffer:async()=>file};
    },
    console};
  for(const name of ['handling','redux-cars'])
    vm.runInNewContext(fs.readFileSync(path.join(dir,name+'.js'),'utf8'),env);
  const h=new Uint8Array(0x200100),v=new DataView(h.buffer,64);
  const api=env.ScudReduxCars;
  const log=[];
  env.createCompactGT=(_,model)=>{
    assert.equal(model.opaque,opaque);
    return {clear(){},preview(){},upload(h,u,ram,...pose){log.push(pose);}};
  };
  const renderer={};
  function tick(phase,step,car,turn=128,pedal=0){
    v.setUint8(0x104004,phase);
    v.setUint8(0x180337,step);
    v.setUint8(0x104f47,car);
    h[4]=turn;h[6]=pedal;
    api.field(h,0,64);
    api.upload(renderer,h,[]);
  }
  tick(17,0,0);
  await new Promise(resolve=>setImmediate(resolve));
  tick(17,3,7);
  tick(17,3,7,255);
  tick(17,3,4);
  tick(17,4,4);
  assert.ok(api.active);
  tick(19,9,4);
  assert.equal(log[0][0],0);
  v.setFloat32(0x181234,.263);
  tick(21,9,4,255);
  assert.ok(Math.abs(log[1][0]-1)<1e-6 && log[1][1]>0);
  api.upload(renderer,h,[]);
  assert.deepEqual(log[2],log[1],'Drawing twice must not advance wheel rotation');
  tick(21,9,4,1,255);
  assert.ok(log[3][1]<0 && log[3][2]===1);
  tick(22,9,4);
  assert.ok(log[4][0]>log[3][0]);
  api.reset();
  tick(21,9,4);
  assert.equal(log.length,5);
  console.log('Mini GLB, glass batch, contact, steering, brakes and wheel speed passed');
}
race().catch(e=>{console.error(e);process.exitCode=1;});
