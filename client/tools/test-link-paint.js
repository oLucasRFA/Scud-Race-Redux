'use strict';
const assert=require('node:assert/strict');
const paint=require('../src/overlay/paint-utils');
globalThis.ScudGhostTrack=require('../src/overlay/ghost-track');
require('../src/overlay/link-paint');
const {session,RivalView,parts}=globalThis.ScudLinkPaint;
const heap=new Uint8Array(0x190000);
const garage={ramAddress:()=>1,design:id=>({primary:'#111111',number:'0'+id})};
function select(live,id){
  live.attach(garage);
  heap[1+0x104f47]=id+4;
  for(const phase of [17,17,19,21,21]){
    heap[1+0x104004]=phase;
    live.field(heap);
  }
}
for(const customPaint of [0,1]){
  const messages=[],conns=Array.from({length:7},(_,i)=>({node:i+1,open:true,send:m=>messages.push([i+1,m])}));
  const host=session({isHost:true,conns},8,0,{customPaint});
  select(host,1);
  assert.equal(garage.linkedPaint,!!customPaint);
  assert.equal(messages.length,customPaint?7:0);
  const source=conns[6];
  const incoming=code=>host.receive({node:1,code},source);
  for(const invalid of [null,{},'SRP1-invalid','a'.repeat(500),'SRP1-2-FFFFFF-000000-XA'])incoming(invalid);
  assert(!host.codes.some(Boolean));
  const code=paint.paintCode(2,{number:'08',glass:'#333333',frost:25,ink:'#00ffbb',rearRims:'#cc3322',decal0:'#444444'});
  host.receive({code},{...source});
  assert(!host.codes.some(Boolean));
  incoming(code);
  incoming(code);
  assert.equal(messages.length,customPaint?13:0);
  if(customPaint){
    assert.equal(host.codes[7],code);
    assert.equal(host.codes[1],null);
    assert(messages.slice(7).every(([id,m])=>id!==7&&m.node===7&&m.code===code));
  }else assert(!host.codes.some(Boolean));
  host.destroy();
  assert.equal(garage.linkedPaint,undefined);
}
for(let id=0;id<4;id++){
  const msgs=[],hostConn={open:true,send:m=>msgs.push(m)};
  const guest=session({hostConn},2,1,{customPaint:1});
  select(guest,id);
  assert.deepEqual(msgs,[{t:'livery',node:1,code:paint.paintCode(id,garage.design(id))}]);
  guest.receive({...msgs[0],node:0},hostConn);
  assert.equal(guest.designs[0].id,id);
  guest.destroy();
}
// An unavailable model must leave even a low-detail opponent visible.
// Once ready, hide just the matched box on the GPU without writing to RAM.
const u=new Uint32Array(44);
u[30]=96;u[31]=512;u[32]=3;u[33]=128;
const poses=new Float32Array(heap.buffer,u[33],60);
poses[29]=3;poses[30]=.65;poses[33]=1;
const refs=new Uint32Array(heap.buffer,u[31],192);
for(let i=1;i<refs.length;i+=2)refs[i]=1;
const target=[3,0,0,0,1,0,0,0,1,0,0,0,1];
// Medium shells include wheels. Close shells may insert one or two
// exhausts. Preserve the disconnected shadow and the next vehicle.
for(const mesh of [[702],[1434,24,210,210,210,210],[1542,84,84,210,210,210,210],[1152,168,168,168,168]]){
  const counts=[6,12,24,30,...mesh,6];
  const matrices=new Float32Array(counts.length*20);
  const first=[],indices=[];
  for(const [i,n] of counts.entries()){
    first.push(indices.length/2);
    const x=3+(n>=120&&n<=240 ? (i%2 ? .75 : -.75) : 0);
    matrices.set([1,0,0,0,1,0,0,0,1,x,.65,0],i*20);
    for(let k=0;k<n;k++)indices.push(indices.length/2+(i?12:0),i);
  }
  assert.deepEqual(parts(target,matrices,counts,first,indices),[1,counts.length-1]);
  if(mesh.length>1){
    matrices[(counts.length-2)*20+9]=8;
    assert.equal(parts(target,matrices,counts,first,indices),undefined);
  }
}
heap.replay={phase:21,targets:[null,target]};
const view=new RivalView({owner:0,nodes:2,designs:[null,{id:0}]});
let ready=false,drawn=0;
view.studio={get:()=>ready?()=>drawn++:null};
const writes=[];
const r={pull:{},device:{queue:{writeBuffer:(_,offset,data,start,len)=>writes.push([offset,data[13],len])}}};
view.upload(r,heap,u);
assert.equal(writes.length,0);
ready=true;
view.upload(r,heap,u);
assert.deepEqual(writes,[[80,0,20]]);
assert.equal(poses[33],1);
view.draw({},[{kind:'opaque',v:{full:true,priority:0}}],0);
assert.equal(drawn,1);
console.log('GT Studio: host policy, node ownership, canonical relay, four GTs and GPU fallback passed.');
