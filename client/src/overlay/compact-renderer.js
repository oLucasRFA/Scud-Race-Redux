'use strict';
// Reader for the bundled, translation-only Mini GLB. The rig uses local
// pivots, opaque indexed triangles first, then one pass for the six panes.
// It never parses external resources or accepts player files.
function readCompactGT(buffer){
  const head=new DataView(buffer);
  if(head.getUint32(0,true)!==0x46546c67 || head.getUint32(4,true)!==2 ||
     head.getUint32(8,true)!==buffer.byteLength)throw Error('Invalid Mini asset');
  const size=head.getUint32(12,true);
  const gltf=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,size)));
  const start=28+size;
  function read(index,kind){
    const a=gltf.accessors[index],v=gltf.bufferViews[a.bufferView];
    const Type=({5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType];
    const width=kind==='VEC3'?3:1;
    if(a.type!==kind || !Type || (v.byteStride&&v.byteStride!==Type.BYTES_PER_ELEMENT*width))
      throw Error('Unexpected Mini vertex layout');
    return new Type(buffer,start+(v.byteOffset||0)+(a.byteOffset||0),a.count*width);
  }
  const parts=[];
  let count=0,indexCount=0;
  function visit(i,origin=[0,0,0],joint=0){
    const node=gltf.nodes[i],name=node.name;
    if(node.matrix || node.rotation || node.scale)throw Error('Bake Mini transforms before export');
    if(node.translation)origin=origin.map((x,k)=>x+node.translation[k]);
    if(/^Wheel_F[LR]$/.test(name))joint=1;
    if(/^Wheel_R[LR]$/.test(name))joint=2;
    if(/^Hub_F[LR]$/.test(name))joint=3;
    if(name==='Controls')joint=4;
    if(name==='Sleeves')joint=5;
    if(name==='Helmet')joint=6;
    for(const j of node.children||[])visit(j,origin,joint);
    if(node.mesh===undefined)return;
    for(const primitive of gltf.meshes[node.mesh].primitives){
      const p=read(primitive.attributes.POSITION,'VEC3');
      const n=read(primitive.attributes.NORMAL,'VEC3');
      const faces=read(primitive.indices,'SCALAR');
      const mat=gltf.materials[primitive.material];
      const surface=['solid','paint','metal','lens','glass'].indexOf(mat.extras.surface);
      const linear=mat.pbrMetallicRoughness.baseColorFactor||[1,1,1,1];
      const color=linear.map((x,k)=>k===3?x:x<.0031308?12.92*x:1.055*x**(1/2.4)-.055);
      if(surface<0 || p.length!==n.length || faces.length%3)throw Error('Invalid Mini primitive');
      parts.push({p,n,faces,color,surface,joint,origin});
      count+=p.length/3;
      indexCount+=faces.length;
    }
  }
  for(const i of gltf.scenes[gltf.scene].nodes)visit(i);
  const vertices=new Float32Array(count*14), indices=new Uint32Array(indexCount);
  let base=0,idx=0,opaque=indexCount;
  for(const part of parts.sort((a,b)=>a.surface-b.surface)){
    const {p,n,faces,color,surface,joint,origin}=part;
    if(surface===4)opaque=Math.min(opaque,idx);
    for(const f of faces){
      if(f>=p.length/3)throw Error('Invalid Mini index');
      indices[idx++]=base+f;
    }
    for(let i=0;i<p.length;i+=3){
      const k=14*base++;
      vertices[k]=p[i];vertices[k+1]=p[i+1];vertices[k+2]=p[i+2];
      vertices[k+3]=n[i];vertices[k+4]=n[i+1];vertices[k+5]=n[i+2];
      vertices.set(color,k+6);
      vertices.set(origin,k+10);
      vertices[k+13]=joint*8+surface;
    }
  }
  return {vertices,indices,opaque};
}
if(typeof module==='object')module.exports=readCompactGT;
else {
window.readCompactGT=readCompactGT;

window.createCompactGT=function(r,{vertices,indices,opaque}){
 const d=r.device;
 function gpu(data,usage){
   const buffer=d.createBuffer({size:data.byteLength,usage:usage|GPUBufferUsage.COPY_DST});
   d.queue.writeBuffer(buffer,0,data);
   return buffer;
 }
 const vb=gpu(vertices,GPUBufferUsage.VERTEX),ib=gpu(indices,GPUBufferUsage.INDEX);
 const uniform=new Float32Array(48);
 const ub=d.createBuffer({size:uniform.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 const module=d.createShaderModule({code:`
struct Data {
  proj:mat4x4f, model:mat4x4f, sun:vec4f, fog:vec4f, params:vec4f, anim:vec4f
}
@group(0) @binding(0) var<uniform> u:Data;
@group(0) @binding(1) var sheet:texture_2d<u32>;
struct Out {
  @builtin(position) p:vec4f, @location(0) c:vec4f, @location(1) n:vec3f,
  @location(2) view:vec3f, @location(3) @interpolate(flat) surface:u32
}
fn turn(a:f32)->mat2x2f{
  return mat2x2f(cos(a),sin(a),-sin(a),cos(a));
}
@vertex fn vs(@location(0) p:vec3f,@location(1) normal:vec3f,@location(2) color:vec4f,
              @location(3) pivot:vec3f,@location(4) tag:f32)->Out{
  let joint=u32(tag)>>3u;
  var v=p; var n=normal;
  if(joint==1u || joint==2u){
    let roll=turn(u.anim.x);
    v=vec3f(v.x,roll*v.yz);
    n=vec3f(n.x,roll*n.yz);
  }
  if(joint==1u || joint==3u || joint==6u){
    // The brake carrier steers with the hub but does not spin with the rim.
    let yaw=turn(u.anim.y*select(.265,.20,joint==6u));
    let xz=yaw*v.xz; let nxz=yaw*n.xz;
    v=vec3f(xz.x,v.y,xz.y); n=vec3f(nxz.x,n.y,nxz.y);
  }
  if(joint==4u || joint==5u){
    let elbow=joint==5u;
    let center=select(vec2f(0),vec2f(.31,.906),elbow);
    let weight=select(1.,smoothstep(-.04,.185,v.z),elbow);
    let steering=turn(1.18*u.anim.y*weight);
    v=vec3f(center+steering*(v.xy-center),v.z);
    n=vec3f(steering*n.xy,n.z);
  }
  let view=u.model*vec4f(v+pivot,1);
  var clip=u.proj*view;
  clip.y=-clip.y;
  return Out(clip,color,normalize((u.model*vec4f(n,0)).xyz),view.xyz,u32(tag)&7u);
}
// Sample the live cabinet's 128x128 RGB555 reflection maps. Like the four
// stock GTs, the glass uses the third map, independently of the paint.
fn tap(p:vec2i)->vec3f{
  let t=textureLoad(sheet,p,0).r;
  return vec3f(f32((t>>10u)&31u),f32((t>>5u)&31u),f32(t&31u))/31.;
}
fn sphere(n:vec3f,eye:vec3f,glass:bool)->vec3f{
  let ray=reflect(-eye,n);
  let uv=vec2f(ray.x,-ray.y)/sqrt(max(.001,2.+2.*ray.z));
  let xy=vec2f(63.5)+uv*62.;
  let origin=vec2i(select(1024,1280,glass),i32(u.anim.z));
  let p=origin+vec2i(floor(xy));
  let t=fract(xy);
  return mix(mix(tap(p),tap(p+vec2i(1,0)),t.x),
             mix(tap(p+vec2i(0,1)),tap(p+vec2i(1,1)),t.x),t.y);
}
@fragment fn fs(i:Out)->@location(0) vec4f{
  let n=normalize(i.n);
  let eye=normalize(-i.view);
  let glass=i.surface==4u;
  if(glass && dot(eye,n)<0.){discard;}
  var col=i.c.rgb;
  var alpha=i.c.a;
  let diffuse=max(dot(u.sun.xyz,n),0.);
  let light=clamp(u.params.x+diffuse*u.sun.w,.24,1.55);
  var shine=0.;
  if(i.surface==1u || i.surface==2u || glass){
    let env=sphere(n,eye,glass);
    let peak=max(env.r,max(env.g,env.b));
    let glint=smoothstep(.83,1.,min(env.r,min(env.g,env.b)));
    let gloss=pow(diffuse,16.)*1.6*u.sun.w;
    if(glass){
      let fresnel=pow(1.-clamp(dot(eye,n),0.,1.),3.);
      col=mix(col,env,.49+.35*fresnel);
      shine=.19*gloss;
      alpha=clamp(alpha+.24*fresnel+shine,.46,.88);
    }else if(i.surface==2u){
      col*=.38+.67*peak;
      shine=.22*gloss+.26*glint;
    }else{
      col=mix(col*(.28+.78*peak),vec3f(1.),.72*glint);
      shine=.23*gloss;
    }
  }
  if(i.surface==3u){
    let lamp=col.r>.7 && col.g<.18 && col.b<.22;
    shine+=select(.05,u.anim.w*.31,lamp);
    col*=max(.87,light);
  }else if(i.surface==1u){
    let ivory=smoothstep(.62,.88,min(i.c.r,i.c.b));
    col*=mix(min(light,1.35),.51+.32*min(light,1.14),ivory);
    shine*=1.-.54*ivory;
  }else{col*=light;}
  let fog=clamp(u.params.z-i.view.z*u.params.y,0.,1.);
  return vec4f(mix(col+vec3f(shine),u.fog.rgb*u.fog.a,fog),alpha);
}`});
 const layout=d.createBindGroupLayout({entries:[
   {binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{}},
   {binding:1,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:'uint'}}
 ]});
 const pl=d.createPipelineLayout({bindGroupLayouts:[layout]});
 function pipeline(glass){
   const blend=glass?{
     color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
     alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}
   }:undefined;
   return d.createRenderPipeline({layout:pl,
     vertex:{module,entryPoint:'vs',buffers:[{arrayStride:56,attributes:
       ['float32x3','float32x3','float32x4','float32x3','float32'].map((format,i)=>
         ({shaderLocation:i,format,offset:[0,12,24,40,52][i]}))}]},
     fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float',blend}]},
     depthStencil:{format:'depth32float',depthCompare:'greater-equal',depthWriteEnabled:!glass}});
 }
 const solid=pipeline(false),panes=pipeline(true);
 let bind,sheet,target,spin,steer,baseY,brake;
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
   spin=steer=brake=baseY=0;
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
 upload(h,u,ram,angle,turn,pedal){
 const view=new DataView(h.buffer,ram);
 const pose=Array.from({length:12},(_,i)=>view.getFloat32(i<9?0x181250+i*4:0x18121c+(i-9)*4));
 const m=ScudGhostTrack.transform(ScudGhostTrack.camera(view),pose,[]);
 if(!m.every(Number.isFinite)||![0,3,6].every(i=>Math.abs(Math.hypot(...m.slice(i,i+3))-1)<.02))return;
 target=[...m.slice(9),0,...m.slice(0,9)];
 spin=angle;steer=turn;brake=pedal;baseY=1024;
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
 const a=uniform;
 a.set(world.u.subarray(0,16));
 a.set(world.u.subarray(16,28),32);
 if(sheet!==r.textureRam){
   sheet=r.textureRam;
   bind=d.createBindGroup({layout,entries:[
     {binding:0,resource:{buffer:ub}},
     {binding:1,resource:sheet.createView()}
   ]});
 }
 for(let i=0;i<3;i++){
   a[16+i]=-target[4+i];a[20+i]=target[7+i];a[24+i]=-target[10+i];
   a[28+i]=target[i];
 }
 a[31]=1;a[44]=spin;a[45]=steer;a[46]=baseY;a[47]=brake;
 d.queue.writeBuffer(ub,0,a);
 pass.setViewport(...world.view,0,1);pass.setScissorRect(...world.scissor);
 pass.setPipeline(solid);
 pass.setVertexBuffer(0,vb);
 pass.setIndexBuffer(ib,'uint32');
 pass.setBindGroup(0,bind);
 pass.drawIndexed(opaque);
 pass.setPipeline(panes);
 pass.drawIndexed(indices.length-opaque,1,opaque);

 }
 };
};
}
