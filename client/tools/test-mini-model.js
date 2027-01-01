'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=require('../src/overlay/compact-renderer');
const {transform}=require('../src/overlay/ghost-track');
const dir=path.resolve(__dirname,'../src/overlay');
const bytes=fs.readFileSync(path.join(dir,'mini-cooper-s-gt.glb'));
const file=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
const {vertices,indices,opaque,png}=read(file);
const atlas={width:512,height:280};
assert.equal(Buffer.from(png.subarray(1,4)).toString(),'PNG');
const header=new DataView(png.buffer,png.byteOffset);
assert.equal(header.getUint32(16),atlas.width);
assert.equal(header.getUint32(20),atlas.height);
const rolling=new Map(),ink=new Set();
for(const index of indices){
  const k=index*14,tag=vertices[k+13],surface=tag&7;
  if(surface>=6){
    ink.add(surface);
    for(const coord of vertices.slice(k+6,k+8))assert.ok(coord>=0&&coord<=1,'UV outside atlas');
  }
  if([1,2].includes(tag>>3)){
    const key=vertices.slice(k+10,k+13).join();
    rolling.set(key,(rolling.get(key)??0)+1);
  }
}
assert.deepEqual(ink,new Set([6,7]));
assert.equal(rolling.size,4);
for(const count of rolling.values())assert.ok(count/3<=300,'Race wheel triangle budget');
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
assert.deepEqual(joints,new Set([0,1,2,3,4,5]));
const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
// An unsplit door triangle bridges the crease and hides the smaller
// number and sponsor triangles under the sheet metal at full damage.
for(let i=0;i<indices.length;i+=3){
  const a=indices[i]*14,b=indices[i+1]*14,c=indices[i+2]*14;
  const x=vertices[b]-vertices[a],y=vertices[b+1]-vertices[a+1],z=vertices[b+2]-vertices[a+2];
  const u=vertices[c]-vertices[a],v=vertices[c+1]-vertices[a+1],w=vertices[c+2]-vertices[a+2];
  assert.ok(Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)>0,'Collapsed Mini triangle');
  if(vertices[a+13]>>3)continue;
  function check(axis,planes){
    const low=Math.min(vertices[a+axis],vertices[b+axis],vertices[c+axis]);
    const high=Math.max(vertices[a+axis],vertices[b+axis],vertices[c+axis]);
    for(const plane of planes){
      if(low<plane-1e-6 && high>plane+1e-6)
        assert.fail('Body triangle '+i/3+' spans fold '+axis+' at '+plane);
    }
  }
  check(1,[.19,.39,.47,.62,.79,1.19]);
  check(2,[-1.49,-1.32,-1.12,-.89,-.52,.52,.89,1.12,1.32,1.49]);
}
assert.ok(!gltf.nodes.some(n=>/Helmet|Sleeves|Race suit/.test(n.name)));
const mount=gltf.nodes.find(n=>n.name==='Controls').translation;
function checkDriver(count){
  // A rotated donor and a different camera pose catch axis/sign mistakes.
  const donor=[0,0,1,0,1,0,-1,0,0,1,2,-4];
  const target=[-1,0,0,0,1,0,0,0,-1,-2,1,-5];
  const body=20*17, wheel=body+20*(count+4);
  const words=new Uint32Array(wheel+40);
  const f=new Float32Array(words.buffer);
  f.set(donor,body);
  const part=[1,0,0,0,1,0,0,0,1,-.36,.765,-.195];
  for(let k=40;k<body-20;k+=20){
    f.set(transform(donor,[...part.slice(0,9),-.36,.965,.395],[]),k);
    f[k+12]=1;
  }
  f.set(transform(donor,part,[]),wheel);
  f[wheel+12]=f[wheel+13]=1;
  const run=()=>read.fitMiniDriver(words,body,count,target,transform);
  const before=words.slice();
  const rig=run();
  assert.deepEqual(words,before);
  assert.equal(rig.first,40);
  assert.equal(rig.wheel,wheel);
  const out=new Float32Array(rig.driver.buffer);
  const center=transform(target,new Float32Array(rig.steering.buffer),[],true);
  const head=transform(target,out,[],true);
  const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-5);
  near(center[9],-mount[0]);near(center[10],mount[1]);near(center[11],-mount[2]);
  near(head[10]-center[10],.2*.8);
  near(head[11]-center[11],.59*.8);
  near(out[12],1/.8);
  assert.equal(rig.driver[17],0xffffffff);
  assert.equal(rig.steering[17],0xffffffff);
  assert.equal(rig.driver.length,280);
  assert.equal(read.fitMiniDriver(words.subarray(0,wheel),body,count,target,transform),null);
  f[wheel+9]+=1;
  assert.equal(run(),null);
  f[wheel+9]-=1;
  f[wheel+13]=0;
  assert.equal(run(),null);
  f[wheel+13]=1;
  f.set(transform(donor,[...part.slice(0,9),.21,.47,-.04],[]),body-80);
  assert.equal(run().driver.length,280,'Shifting reaches across the center');
  f[body-100+10]=4;
  assert.equal(run().driver.length,60);
  assert.equal(run().first,body-80);
  f[body-40+10]=NaN;
  assert.equal(run().driver.length,0);
  assert.deepEqual(run().steering,rig.steering);
}
checkDriver(4);
checkDriver(5);
function checkShadow(){
  const f=new Float32Array(40),words=new Uint32Array(f.buffer);
  const pose=[0,0,1,0,1,0,-1,0,0,4,-1.8,-6];
  f.set([...pose,1,.7]);
  f.set(pose,20);
  f[30]+=1.35; // Shell rises, road shadow stays on the track.
  const before=words.slice();
  const copy=read.miniShadow(words,20,transform);
  assert.deepEqual(words,before);
  const fitted=new Float32Array(copy.buffer);
  assert.deepEqual(fitted.slice(9,17),f.slice(9,17));
  assert.ok(Math.abs(fitted[2]*1.89453125-1.68)<1e-5);
  assert.ok(Math.abs(fitted[6]*4.20166015625+3.27)<1e-5);
  assert.equal(copy[17],0xffffffff);
  assert.equal(read.miniShadow(words,0,transform),null);
  f[9]+=2;
  assert.equal(read.miniShadow(words,20,transform),null);
  f[9]-=2;f[10]=f[30]+.65;
  assert.equal(read.miniShadow(words,20,transform),null);
}
checkShadow();
// On a ramp the rendered suspension can lift the shell well above the
// guest road reference. Both rendering and donor removal must follow it.
function checkJump(){
  const h=new Uint8Array(0x200000),v=new DataView(h.buffer);
  const u={1:3,2:1024,32:9,33:2048};
  const f=new Float32Array(h.buffer,u[33]+80,160),words=new Uint32Array(h.buffer,u[33]+80,160);
  const basis=[1,0,0,0,1,0,0,0,1];
  basis.forEach((x,i)=>{v.setFloat32(0x104900+4*i,x);v.setFloat32(0x181250+4*i,x);});
  v.setFloat32(0x181220,-2.13);v.setFloat32(0x181224,-4.22);
  const road=new Float32Array(h.buffer,u[33],20);
  road.set([...basis,0,-2.13,-4.22,1,.65]);
  for(let k=0;k<8;k++){
    const x=k<4?0:k%2?.72:-.72, z=k<4?0:k<6?-1.06:1.29;
    f.set([...basis,x,-.83,-4.15+z],k*20);
    f[k*20+13]=1;words[k*20+16]=[0,8,22,30][k]??30;
  }
  const cpu=new Float32Array(h.buffer,u[2],60);
  for(let k=0;k<60;k+=20)cpu.set([0,.13,-4.15],k);
  const writes={},noop=()=>{};
  const device={createTexture:()=>({createView:noop}),createSampler:noop,
    queue:{copyExternalImageToTexture:({source})=>assert.equal(source,atlas),writeBuffer(key,off,data){
      writes[key==='instances'&&off===0?'shadow':key]=data.slice();
    }},
    createBuffer:o=>o.usage,createShaderModule:noop,createBindGroupLayout:noop,
    createPipelineLayout:noop,createRenderPipeline:noop,createBindGroup:noop};
  const env={GPUTextureUsage:{},GPUShaderStage:{},GPUBufferUsage:{UNIFORM:4},ScudGhostTrack:require('../src/overlay/ghost-track'),
    ScudAPPaint:require('../src/overlay/paint-utils'),window:{}};
  vm.runInNewContext(fs.readFileSync(path.join(dir,'compact-renderer.js'),'utf8'),env);
  const model=env.window.createCompactGT({device,textureRam:{createView:noop},pull:{cpu:'cpu',instances:'instances'}},{vertices,indices,opaque,atlas});
  model.clear();
  model.upload(h,u,0,0,0,0,{shake:.003,dents:[.25,0,.5,0]});
  model.draw(new Proxy({},{get:()=>noop}),[{kind:'opaque',v:{full:true,priority:1},
    u:new Float32Array(28),view:[],scissor:[]}],1);
  assert.ok(Math.abs(writes[4][29]+.83)<1e-5);
  assert.ok(Math.abs(writes[4][51]-.003)<1e-6);
  assert.deepEqual(Array.from(writes[4].slice(52)),[.25,0,.5,0]);
  assert.ok(writes.cpu.every(x=>!x));
  const shadow=new Float32Array(writes.shadow.buffer);
  assert.ok(shadow[0]<1 && shadow[8]<shadow[0]);
  assert.equal(shadow[10],road[10],'Shadow stays on road during jump');
  assert.equal(road[0],1,'Keep original instance scale');
  for(let i=13;i<160;i+=20)assert.equal(writes.instances[i],0);
  assert.equal(f[13],1,'Guest packet stays untouched');
}
checkJump();
function checkCockpit(panels){
  const body=100, wheel=body+panels*20;
  const words=new Uint32Array(wheel+20), f=new Float32Array(words.buffer);
  const pose=[1,0,0,0,1,0,0,0,1,.349,-1.014,.115];
  const find=()=>read.miniCockpit(words,pose,transform);
  for(let i=0;i<panels;i++){
    f.set(pose,body+i*20);
    words[body+i*20+16]=[0,8,22,30][i];
  }
  const hand=[...pose.slice(0,9),-.36,.765,-.195];
  for(const k of [20,40,60,80,wheel]){
    f.set(transform(pose,hand,[]),k);
    f[k+12]=f[k+13]=1;
  }
  const original=words.slice();
  assert.deepEqual(find(),{body,wheel,end:wheel});
  for(let k=body;k<=wheel;k+=20)f[k+11]-=4.3;
  assert.deepEqual(read.miniCockpit(words,[...pose.slice(0,11),-4.19],transform),
    {body,wheel,end:wheel},'Axles disappear at the start of a camera cut');
  words.set(original);
  const rig=read.fitMiniDriver(words,body,undefined,pose,transform,find());
  assert.equal(rig.driver.length,80,'Cockpit has four arm parts and no shadow');
  assert.deepEqual(words,original);
  words[body+36]=7;
  assert.equal(find(),null);
  words[body+36]=8;
  f[wheel+9]+=1;
  assert.equal(find(),null,'Unrelated steering hub');
  for(let i=body;i<wheel;i+=20)f[i+11]=.9;
  assert.deepEqual(find(),{body,end:wheel},'Culled wheel during bumper transition');
  assert.equal(read.miniCockpit(words,[...pose.slice(0,11),-4],transform),null);
}
checkCockpit(2);
checkCockpit(4);
for(let i=0;i<indices.length;i++){
  const k=indices[i]*14;
  assert.equal((vertices[k+13]&7)===4,i>=opaque);
  assert.equal(vertices[k+9]<1,i>=opaque);
}
async function race(){
  const env={ScudRedux:{mode:'local'},document:{},readCompactGT:read,Blob,
    createImageBitmap:async blob=>{assert.equal(blob.size,png.length);return atlas;},
    fetch:async url=>{
      assert.equal(url,'/ap/mini-cooper-s-gt.glb');
      return {ok:true,arrayBuffer:async()=>file};
    },
    console};
  for(const name of ['vehicles','chassis','handling','redux-cars'])
    vm.runInNewContext(fs.readFileSync(path.join(dir,name+'.js'),'utf8'),env);
  const h=new Uint8Array(0x200100),v=new DataView(h.buffer,64);
  const api=env.ScudReduxCars;
  v.setUint8(0x181205,4);
  const log=[];
  env.createCompactGT=(_,model)=>{
    assert.equal(model.opaque,opaque);
    assert.equal(model.atlas,atlas);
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
