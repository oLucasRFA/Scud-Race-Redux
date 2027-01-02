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
const model=read(file);
const {vertices,indices,opaque,png}=model;
const {miniPaintIndex,factoryMini}=require('../src/overlay/vehicles');
assert.equal(factoryMini.length,8);
assert.deepEqual(new Set(model.paintRanges.map(r=>r[2])),new Set([0,1]));
const original=vertices.slice();
for(let n=1;n<=8;n++){
  const index=miniPaintIndex({playerNumber:n,customPaint:0});
  assert.equal(index,n-1);
  assert.equal(miniPaintIndex({playerNumber:n,customPaint:1}),0);
  const paint=factoryMini[index];
  const tinted=read.miniVertices(model,index?paint:null);
  if(!index)assert.equal(tinted,vertices);
  else for(const [start,end,ch] of model.paintRanges){
    const rgb=[16,8,0].map(shift=>(paint[ch]>>shift)&255);
    for(const i of [start,end-1])
      assert.deepEqual(Array.from(tinted.slice(i*14+6,i*14+9),v=>Math.round(v*255)),rgb);
  }
}
for(const playerNumber of [0,9,2.5,undefined])
  assert.equal(miniPaintIndex({playerNumber,customPaint:0}),0);
assert.equal(miniPaintIndex({playerNumber:4}),0);
assert.deepEqual(vertices,original);
const atlas={width:512,height:280};
assert.equal(Buffer.from(png.subarray(1,4)).toString(),'PNG');
const header=new DataView(png.buffer,png.byteOffset);
assert.equal(header.getUint32(16),atlas.width);
assert.equal(header.getUint32(20),atlas.height);
// Check the plate print from the chase camera. The plate straddles
// the .47 m damage fold and must remain readable on both halves.
const plateRows=new Set();
let eye=false;
for(let k=0;k<vertices.length;k+=14){
  const x=vertices[k],y=vertices[k+1],z=vertices[k+2];
  if(vertices[k+13]>>3)continue;
  if(Math.abs(x)<.24 && y>.43 && y<.53)
    assert.ok(z>=-1.599,'Legacy raised lettering above sponsor board');
  if(Math.abs(x)<.25 && y>.41 && y<.54 && Math.abs(z+1.5995)<1e-5){
    assert.equal(vertices[k+13],6);
    assert.ok(vertices[k+5]<-.99);
    const u=vertices[k+6]*atlas.width,v=vertices[k+7]*atlas.height;
    assert.ok(Math.abs(u-(x>0?2.5:157.5))<.01 && v>=231 && v<=267);
    plateRows.add(Math.round(y*10000));
  }
  if(x>.22 && x<.30 && y<.19 && z< -1.60 && vertices[k+6]>.8 && vertices[k+7]<.3)
    eye=true;
}
assert.deepEqual([...plateRows].sort(),[4225,4700,5335]);
assert.ok(eye,'Rear tow eye missing');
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
for(const count of rolling.values())assert.ok(count/3<=600,'Race wheel triangle budget');
for(const key of rolling.keys()){
  const rings=new Map();
  for(let k=0;k<vertices.length;k+=14){
    if((vertices[k+13]&7)!==7 || vertices.slice(k+10,k+13).join()!==key)continue;
    const r=Math.round(1000*Math.hypot(vertices[k+1],vertices[k+2]));
    rings.set(r,vertices[k]*Math.sign(vertices[k+10]));
  }
  assert.ok(rings.get(177)-rings.get(163)>.028,'Raised lip above barrel');
  assert.ok(rings.get(90)-rings.get(61)>.015,'Recessed gold hub');
  assert.ok(rings.get(24)>rings.get(29),'Raised center cap');
}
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
assert.deepEqual(joints,new Set([0,1,2,3,4,5,6,7]));
let wingInk=0,wingTrim=0;
for(let i=0;i<indices.length;i+=3){
  const tri=Array.from(indices.slice(i,i+3),id=>id*14);
  if(!tri.some(k=>vertices[k+13]>>3===7))continue;
  if(tri.some(k=>vertices[k+13]>>3!==7)){
    // At the foot both sides of the hinge must share the boot fold.
    const heights=tri.map(k=>{
      const z=-vertices[k+2],y=vertices[k+1];
      const rise=-.053+.091*Math.min(1,(z-1.32)/.17);
      const weight=vertices[k+13]>>3===7?Math.max(0,(y-.79)/.12):0;
      return y+rise*(1-weight)-.020*weight;
    });
    for(let j=0;j<3;j++){
      const next=(j+1)%3,a=tri[j],b=tri[next];
      if(Math.abs(vertices[a+2]-vertices[b+2])<1e-6 && vertices[a+1]>vertices[b+1]+1e-5)
        assert.ok(heights[j]>heights[next],'Full rear compression must not invert the foot');
    }
  }
  for(const k of tri){
    assert.ok(vertices[k+2]<-1.30 && vertices[k+1]<1.06);
    if(vertices[k+13]>>3!==7)assert.ok(vertices[k+1]<=.791,'Only feet bridge the hinge');
    if((vertices[k+13]&7)===6)wingInk++;
    else wingTrim++;
  }
}
assert.ok(wingInk>0 && wingTrim>0);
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
function checkSuspension(){
  const view=new DataView(new ArrayBuffer(0x200000));
  const out=new Float32Array(4);
  const camera=[0,0,1,0,1,0,-1,0,0,1,-.8,-4];
  const pose=[1,0,0,0,.96,.28,0,-.28,.96,32,3,-168];
  const body=transform(camera,pose,[]);
  const run=(road=body)=>read.miniSuspension(view,camera,road,body,transform,out);
  const near=(a,b)=>assert.ok(Math.abs(a-b)<.0001,a+' != '+b);
  const heights=[.121,-.05,.026,.005];
  for(let i=0;i<4;i++){
    const point=transform(pose,[...pose.slice(0,9),i%2?.731:-.731,heights[i],i<2?-1.018:1.018],[]);
    // Scramble contact order to catch a mirrored axle or a slot assumption.
    for(let k=0;k<3;k++)view.setFloat32(0x18130c+(3-i)*12+4*k,point[9+k]);
  }
  const lift=run();
  near(lift,.089);
  for(let i=0;i<4;i++)near(out[i]+lift,heights[i]);
  const road=body.slice();
  for(let k=0;k<3;k++)road[9+k]+=.018*body[3+k];
  view.setFloat32(0x18130c,NaN);
  run(road);
  near(out[3]+lift,.018);
  new Uint8Array(view.buffer).fill(0);
  for(let k=0;k<3;k++)road[9+k]-=1.6*body[3+k];
  near(run(road),0);
  assert.ok(out.every(x=>x===0),'No stretching the wheels down to the road during jumps');
}
checkSuspension();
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
  model.upload(h,u,0,0,0,0,{shake:.003,dents:[.25,.75,.5,0],wingLean:-.5});
  model.draw(new Proxy({},{get:()=>noop}),[{kind:'opaque',v:{full:true,priority:1},
    u:new Float32Array(28),view:[],scissor:[]}],1);
  assert.ok(Math.abs(writes[4][29]+.83)<1e-5);
  assert.ok(Math.abs(writes[4][51]-.003)<1e-6);
  assert.deepEqual(Array.from(writes[4].slice(52,56)),[.25,.75,.5,0]);
  assert.equal(writes[4][60],-.5);
  assert.ok(writes.cpu.every(x=>!x));
  const shadow=new Float32Array(writes.shadow.buffer);
  assert.ok(shadow[0]<1 && shadow[8]<shadow[0]);
  assert.equal(shadow[10],road[10],'Shadow stays on road during jump');
  assert.equal(road[0],1,'Keep original instance scale');
  for(let i=13;i<160;i+=20)assert.equal(writes.instances[i],0);
  assert.equal(f[13],1,'Guest packet stays untouched');
  assert.ok(writes[4].slice(56,60).every(x=>x===0));
  for(let i=0;i<4;i++){
    v.setFloat32(0x18130c+12*i,i%2?.731:-.731);
    v.setFloat32(0x181310+12*i,-.83+.005*(i+1));
    v.setFloat32(0x181314+12*i,-4.15+(i<2?-1.018:1.018));
  }
  model.clear();
  model.upload(h,u,0,0,0,0);
  model.draw(new Proxy({},{get:()=>noop}),[{kind:'opaque',v:{full:true,priority:1},
    u:new Float32Array(28),view:[],scissor:[]}],1);
  assert.equal(writes[4][60],0);
  for(let i=0;i<4;i++)assert.ok(Math.abs(writes[4][56+i]-.005*(i+1))<1e-5);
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
  const road=pose.slice();
  road[10]-=1.8;
  assert.deepEqual(read.miniCockpit(words,road,transform),{body,wheel,end:wheel});
  road[9]+=1;
  assert.equal(read.miniCockpit(words,road,transform),null);
  road[9]=pose[9];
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
  assert.deepEqual(read.miniCockpit(words,road,transform),{body,end:wheel});
  assert.equal(read.miniCockpit(words,[...pose.slice(0,11),-4],transform),null);
  const c=Math.cos(Math.PI/9),s=Math.sin(Math.PI/9);
  const pitched=[1,0,0,0,c,s,0,-s,c,.349,-1,.9];
  for(let i=body;i<wheel;i+=20)f.set(pitched,i);
  const ground=pitched.slice();
  ground[10]-=1.5*c;
  ground[11]-=1.5*s;
  assert.deepEqual(read.miniCockpit(words.subarray(0,wheel),ground,transform),
    {body,end:wheel},'Pitched bumper with no trailing hub packet');
  const flat=[...pose.slice(0,9),.349,-2.5,.9];
  assert.deepEqual(read.miniCockpit(words.subarray(0,wheel),flat,transform),
    {body,end:wheel},'Shell pitches independently of the road');
}
checkCockpit(2);
checkCockpit(4);
const inset={first:3,kind:'opaque',v:{full:false},count:500};
const sky={kind:'opaque',v:{framedSky:true},count:900};
const full={first:503,kind:'opaque',v:{full:true},count:100};
const vertex=read.miniBodyVertex(new Uint32Array([5,2,6,1,7,9,8,6]),5,4);
assert.equal(vertex,3);
assert.equal(read.miniWorld([full,sky,inset],true,vertex),inset);
assert.equal(read.miniWorld([sky,inset],false),undefined);
assert.equal(read.miniWorld([sky,inset],true),inset);
assert.equal(read.miniWorld([sky,inset,full],true),full);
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
  // Finish cameras can retain stale speed or zero the instrument reading.
  v.setFloat32(0x181270,1);
  v.setFloat32(0x181234,0);
  for(const phase of [22,23,24,25,26,27]){
    const previous=log.at(-1)[0];
    v.setFloat32(0x181224,v.getFloat32(0x181224)-.1315);
    tick(phase,9,phase>=23?0:4);
    assert.ok(api.active);
    assert.ok(Math.abs(log.at(-1)[0]-(previous+.5)%(2*Math.PI))<1e-5);
    api.upload(renderer,h,[]);
    assert.deepEqual(log.at(-1),log.at(-2));
  }
  const parked=log.at(-1)[0];
  v.setFloat32(0x181234,1.2);
  tick(27,9,4);
  assert.equal(log.at(-1)[0],parked,'Stop at rest despite stale speed');
  v.setFloat32(0x181224,500);
  tick(27,9,4);
  assert.equal(log.at(-1)[0],parked,'Teleport is not travel');
  v.setFloat32(0x181224,500.263);
  tick(27,9,4);
  assert.ok(Math.abs(log.at(-1)[0]-(parked-1))<.001,'Reverse rolls backwards');
  const length=log.length;
  tick(17,3,4);
  assert.equal(api.active,false);
  tick(21,9,4);
  assert.equal(log.length,length);
  console.log('Mini GLB, glass batch, contact, steering, brakes and wheel speed passed');
}
race().catch(e=>{console.error(e);process.exitCode=1;});

// Native CPU ribbons carry both the current and interpolated positions.
{
  const physics=require('../src/overlay/vehicles').resolve('mini-cooper-s-gt').physics;
  const axis=[1,0,0,0,1,0,0,0,1];
  const camera=[0,0,1,0,1,0,-1,0,0,5,-1,-8];
  const old=[...axis,0,0,0];
  const animate=require("../src/overlay/handling").createMiniBody();
  animate([0,0,0,...axis,1,0,0,-1],0);
  const history=animate([0,0,-1,...axis,1,0,0,-1],0).trail;
  for(const x of [-.72,.72])for(const z of [-1.06,1.29]){
    const data=new Float32Array(120),raw=new Uint32Array(data.buffer);
    const order=[0,1,2,2,1,3];
    order.forEach((corner,i)=>{
      const k=i*20,a=x+(corner%2?.12:-.12),b=z-(corner>>1);
      data.set([5-b,-.99,-8+a],k);
      data.set([a,.01,b],k+15);
      raw[k+8]=0x88090909;
    });
    const original=data.slice();
    read.miniSkids(data,camera,old,history,physics);
    order.forEach((corner,i)=>{
      const k=i*20,a=Math.sign(x)*.731+(corner%2?.12:-.12),b=Math.sign(z)*1.018-(corner>>1);
      for(const [offset,value] of [[0,5-b],[2,-8+a],[15,a],[17,b]])
        assert.ok(Math.abs(data[k+offset]-value)<1e-5);
    });
    const fitted=data.slice();
    read.miniSkids(data,camera,old,history,physics);
    assert.deepEqual(data,fitted);
    const unrelated=original.slice();
    read.miniSkids(original,camera,old,history.map(m=>[...m.slice(0,9),5,0,m[11]]),physics);
    assert.deepEqual(original,unrelated);
  }
}
