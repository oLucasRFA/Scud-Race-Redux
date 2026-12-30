'use strict';
// Keep replacement geometry outside the cabinet's own memory.
window.createCompactGT=function(r,vertices){
 const d=r.device;
 const vb=d.createBuffer({size:vertices.length,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
d.queue.writeBuffer(vb,0,vertices);
const ub=d.createBuffer({size:144,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
const module=d.createShaderModule({code:`
struct Data {proj:mat4x4f, model:mat4x4f, anim:vec4f}
@group(0) @binding(0) var<uniform> u:Data;
struct Out { @builtin(position) p:vec4f, @location(0) c:vec4f }
@vertex fn vs(@location(0) p:vec3f,@location(1) n:vec3f,@location(2) color:vec4f,@location(3) hub:vec2f)->Out{
 var v=p;
 if(hub.x>0.0){
 let a=u.anim.x; let rot=mat2x2f(cos(a),sin(a),-sin(a),cos(a));
 v=vec3f(p.x,hub+rot*(p.yz-hub));
 }
 var clip=u.proj*u.model*vec4f(v,1);
 clip.y=-clip.y;
 let light=0.8+0.45*dot(n,normalize(vec3f(-0.4,1,-0.25)));
 return Out(clip,vec4f(color.rgb*light,1));
}
@fragment fn fs(i:Out)->@location(0) vec4f{return i.c;}`});
const pipe=d.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vs',buffers:[{arrayStride:48,attributes:['float32x3','float32x3','float32x4','float32x2'].map((format,i)=>({shaderLocation:i,format,offset:[0,12,24,40][i]}))}]},fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float'}]},depthStencil:{format:'depth32float',depthCompare:'greater-equal',depthWriteEnabled:true}});
const bind=d.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:ub}}]});

 let target,spin;
 return {
 clear(){target=null;},
 // The selection scene has one rotating car, optionally preceded by
 // the flashing red corner mesh. Reuse its original pose and viewport.
 preview(h,u){
   const words=new Uint32Array(h.buffer,u[33],20*u[32]);
   const f=new Float32Array(h.buffer,u[33],words.length);
   const layout={};
   const b=ScudAPPaint.vehicleBase(words,0,layout);
   if(b<0 || Math.abs(f[b+11]+6)>.01)return;
   target=[f[b+9],f[b+10]-.04,f[b+11],0,...f.slice(b,b+9).map(x=>.91*x)];
   spin=0;
   const instances=words.slice();
   if(b===20 && f[11]===-24){
     // The held selector can be one animation tick past the first slot.
     new Float32Array(instances.buffer)[9]=-17.2;
   }
   for(let j=b+13;j<b+20*(layout.bodyCount+4);j+=20)instances[j]=0;
   d.queue.writeBuffer(r.pull.instances,0,instances);
   // The CPU-path triangles in this scene are the donor's painted panels.
   if(u[1])d.queue.writeBuffer(r.pull.cpu,0,new Uint8Array(u[1]*80));
 },
 upload(h,u,ram,angle){
 const view=new DataView(h.buffer,ram);
 const pose=Array.from({length:12},(_,i)=>view.getFloat32(i<9?0x181250+i*4:0x18121c+(i-9)*4));
 const m=ScudGhostTrack.transform(ScudGhostTrack.camera(view),pose,[]);
 if(!m.every(Number.isFinite)||![0,3,6].every(i=>Math.abs(Math.hypot(...m.slice(i,i+3))-1)<.02))return;
 target=[...m.slice(9),0,...m.slice(0,9)];
 spin=angle;
 const layout={};
 const words=new Uint32Array(h.buffer,u[33],20*u[32]);
 const b=ScudAPPaint.vehicleBase(words,0,layout);
 if(b<0){target=null;return;}
 {
  const cpu=new Float32Array(h.buffer,u[2],u[1]*20).slice();
 for(let j=0;j<cpu.length;j+=60){
 let inside=true,top=-10;
 for(let k=j;k<j+60;k+=20){
 const x=cpu[k]-target[0],y=cpu[k+1]-target[1],z=cpu[k+2]-target[2];
 const axis=i=>x*target[i]+y*target[i+1]+z*target[i+2];
 if(Math.abs(axis(4))>1.22||Math.abs(axis(10))>2.55||axis(7)>1.6||axis(7)<-.25)inside=false;
 top=Math.max(top,axis(7));
 }
 if(inside&&top>.045)cpu.fill(0,j,j+60);
 }
 if(cpu.length)d.queue.writeBuffer(r.pull.cpu,0,cpu);
 const tmp=words.slice(b,b+20*(layout.bodyCount+4));
 for(let j=13;j<tmp.length;j+=20)tmp[j]=0;
 d.queue.writeBuffer(r.pull.instances,4*b,tmp);
 }

 },
 draw(pass,draws,priority){
 const world=draws.filter(x=>x.kind==='opaque'&&x.v.full&&!x.v.framedSky).sort((a,b)=>b.count-a.count)[0];
 if(!world||world.v.priority!==priority||!target)return;
 const a=new Float32Array(36);a.set(world.u.slice(0,16));
 for(let i=0;i<3;i++){
   a[16+i]=-target[4+i];a[20+i]=target[7+i];a[24+i]=-target[10+i];
   a[28+i]=target[i];
 }
 a[31]=1;a[32]=spin;
 d.queue.writeBuffer(ub,0,a);
 pass.setViewport(...world.view,0,1);pass.setScissorRect(...world.scissor);
 pass.setPipeline(pipe);pass.setVertexBuffer(0,vb);pass.setBindGroup(0,bind);pass.draw(vertices.length/48);

 }
 };
};
