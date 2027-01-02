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
    const width=kind==='VEC3'?3:kind==='VEC2'?2:1;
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
    if(/^Hub_R[LR]$/.test(name))joint=6;
    if(name==='Controls')joint=4;
    if(name==='Speedometer')joint=5;
    for(const j of node.children||[])visit(j,origin,joint);
    if(node.mesh===undefined)return;
    for(const primitive of gltf.meshes[node.mesh].primitives){
      const p=read(primitive.attributes.POSITION,'VEC3');
      const n=read(primitive.attributes.NORMAL,'VEC3');
      const faces=read(primitive.indices,'SCALAR');
      const mat=gltf.materials[primitive.material];
      const surface=['solid','paint','metal','lens','glass','dash','decal','rim'].indexOf(mat.extras.surface);
      const linear=mat.pbrMetallicRoughness.baseColorFactor||[1,1,1,1];
      const color=linear.map((x,k)=>k===3?x:x<.0031308?12.92*x:1.055*x**(1/2.4)-.055);
      if(surface<0 || p.length!==n.length || faces.length%3)throw Error('Invalid Mini primitive');
      const uv=surface>=6?read(primitive.attributes.TEXCOORD_0,'VEC2'):null;
      if(uv && (uv.length*3!==p.length*2 || mat.pbrMetallicRoughness.baseColorTexture?.index!==0))
        throw Error('Invalid Mini atlas mapping');
      // The baked GLB batches the wing with trim, pinstripe and decals.
      const wingMaterial=name.startsWith('Body 04 ') || name.startsWith('Body 05 ') || surface===6;
      const channel=mat.name.startsWith('01 • Primary')?0:mat.name.startsWith('02 • Secondary')?1:-1;
      parts.push({p,n,faces,color,surface,joint,origin,uv,wingMaterial,channel});
      count+=p.length/3;
      indexCount+=faces.length;
    }
  }
  for(const i of gltf.scenes[gltf.scene].nodes)visit(i);
  const vertices=new Float32Array(count*14), indices=new Uint32Array(indexCount);
  const paintRanges=[];
  let base=0,idx=0,opaque=indexCount;
  for(const part of parts.sort((a,b)=>Number(a.surface===4)-Number(b.surface===4))){
    const {p,n,faces,color,surface,joint,origin}=part;
    if(part.channel>=0)paintRanges.push([base,base+p.length/3,part.channel]);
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
      // Textured surfaces are untinted. Pack UV into the unused RG lanes
      // to keep the race and selection vertex layout identical.
      if(part.uv){
        vertices[k+6]=part.uv[i/3*2];
        vertices[k+7]=part.uv[i/3*2+1];
      }
      vertices.set(origin,k+10);
      const wing=!joint && part.wingMaterial && p[i+2]<-1.31 &&
        p[i+1]>.79 && p[i+1]<1.06;
      vertices[k+13]=(wing?7:joint)*8+surface;
    }
  }
  const image=gltf.images?.[gltf.textures?.[0]?.source];
  if(image?.mimeType!=='image/png')throw Error('Missing Mini atlas');
  const view=gltf.bufferViews[image.bufferView];
  const png=new Uint8Array(buffer,start+(view.byteOffset||0),view.byteLength);
  return {vertices,indices,opaque,png,paintRanges};
}
function miniRGB(hex){
  return [hex>>16,(hex>>8)&255,hex&255].map(x=>x/255);
}
function miniVertices(model,paint){
  if(!paint)return model.vertices;
  const copy=model.vertices.slice();
  for(const [start,end,channel] of model.paintRanges){
    const rgb=miniRGB(paint[channel]);
    for(let i=start;i<end;i++)copy.set(rgb,i*14+6);
  }
  return copy;
}
// The cockpit packet omits the axles and shadow. Verify the paired Porsche
// panel matrices and steering hub against the local car before replacing it.
function miniCockpit(words,pose,transform){
  const f=new Float32Array(words.buffer,words.byteOffset,words.length);
  // Switching from chase to bumper drops the axles immediately, while
  // the camera is still behind the shell. The hub remains identifiable.
  if(pose[11]<-8 || pose[11]>2)return null;
  for(let b=0;b<=Math.min(words.length-40,128*20);b+=20){
    if(words[b+16]!==0 || words[b+36]!==8 ||
       ![9,10,11].every(i=>words[b+i]===words[b+20+i]))continue;
    const base=f.subarray(b,b+12);
    // Road and shell separate along the road normal on banked jumps.
    if(!rigidMiniPose(base))continue;
    const offset=transform(pose,base,[],true);
    if(!(Math.abs(offset[9])<.24 && offset[10]>-.24 && offset[10]<5 &&
         Math.abs(offset[11])<2.05))continue;
    for(let wheel=b+40;wheel<=Math.min(b+80,words.length-20);wheel+=20){
      const hub=transform(base,f.subarray(wheel,wheel+12),[],true);
      if(isMiniHub(hub))return {body:b,wheel,end:wheel};
      if(![9,10,11].every(i=>words[b+i]===words[wheel+i]))break;
    }
    // Moving to the bumper camera pushes the car behind the eye. The
    // wheel can be culled before the bonnet and the paired panels.
    const airborne=offset[10]>=.24;
    const orientation=airborne?offset:base;
    const pitchLimit=airborne?.85:.96;
    if(base[11]>.15 && base[11]<2 && ((base[10]<-.75 && base[10]>-1.3) ||
       (offset[10]>=.24 && Math.abs(base[9])<.55 && Math.abs(base[10])<1.6)) &&
       orientation[0]>.96 && orientation[4]>pitchLimit && orientation[8]>pitchLimit){
      let end=b+40;
      for(const table of [22,30]){
        if(words[end+16]!==table || ![9,10,11].every(i=>words[b+i]===words[end+i]))break;
        end+=20;
      }
      return {body:b,end};
    }
  }
  return null;
}
function miniBodyVertex(refs,first,count){
  for(let i=1;i<refs.length;i+=2){
    if(refs[i]>=first && refs[i]<first+count)return (i-1)/2;
  }
  return -1;
}
function miniWorld(draws,finish,vertex=-1){
  let full,inset;
  for(const draw of draws){
    if(draw.kind!=='opaque'||draw.v.framedSky)continue;
    if(finish && vertex>=0 && vertex>=draw.first && vertex<draw.first+draw.count)return draw;
    if(draw.v.full){
      if(!full||draw.count>full.count)full=draw;
    }else if(finish && (!inset||draw.count>inset.count))inset=draw;
  }
  return full||inset;
}
function rigidMiniPose(m){
  return m.every(Number.isFinite) &&
    [0,3,6].every(i=>Math.abs(Math.hypot(m[i],m[i+1],m[i+2])-1)<.02);
}
function isMiniHub(hub){
  return hub.every(Number.isFinite) && Math.abs(hub[9]+.36)<.06 &&
    Math.abs(hub[10]-.765)<.06 && Math.abs(hub[11]+.195)<.06;
}
// A race packet places 14 articulated parts immediately before the shadow
// and the steering wheel after the road wheels. Some cameras cull joints.
function fitMiniDriver(words,body,bodyCount,pose,transform,cockpit){
  const wheel=cockpit?.wheel??body+(bodyCount+4)*20;
  if(wheel+20>words.length)return null;
  const src=new Float32Array(words.buffer,words.byteOffset,words.length);
  const base=src.subarray(body,body+12);
  const local=i=>transform(base,src.subarray(i,i+12),[],true);
  const hub=local(wheel);
  if(!isMiniHub(hub) || !(src[wheel+13]>0))return null;
  // Mini GLB +X and +Z are negated in the cabinet coordinate system.
  const mount=[-.31,.906,-.245],scale=.8;
  function fit(m,out,f,k){
    for(let j=0;j<9;j++)m[j]*=scale;
    for(let j=9;j<12;j++)m[j]=mount[j-9]+scale*(m[j]-hub[j]);
    f.set(transform(pose,m,[]),k);
    f[k+12]/=scale;
    // The Mini draws the current field. Never interpolate the driver
    // from the unmodified donor matrices of the previous field.
    out[k+17]=0xffffffff;
  }
  // A camera may supply the wheel without all 14 joints.
  const steering=words.slice(wheel,wheel+20);
  fit(hub.slice(),steering,new Float32Array(steering.buffer),0);
  // Walk backwards from the shadow until the first non-cabin instance.
  // The driver's right hand can cross the centerline to reach the shifter.
  const end=cockpit?body:body-20;
  let first=end;
  const joints=[];
  // Only the two forearms and gloves precede an interior packet.
  while(first>=20 && joints.length<(cockpit?4:14)){
    if(!(src[first-20+12]>0))break;
    const m=local(first-20);
    if(!(m[9]>-.82 && m[9]<.3 && m[10]>.22 && m[10]<1.2 &&
         Math.abs(m[11])<.68 && m.every(Number.isFinite)))break;
    joints.push(m);
    first-=20;
  }
  const driver=words.slice(first,end), f=new Float32Array(driver.buffer);
  for(let k=0;k<driver.length;k+=20)fit(joints.pop(),driver,f,k);
  return {first,wheel,steering,driver};
}
// The exterior packet has a road-aligned shadow immediately before the
// chassis. Retain its alpha, height and road orientation, even over jumps.
// Validate in local space so a culled shadow cannot resize a hand or rival.
function miniShadow(words,b,transform){
  if(b<20)return null;
  const f=new Float32Array(words.buffer,words.byteOffset,words.length);
  const at=b-20, shadow=f.subarray(at,b);
  if(!(shadow[13]>0 && shadow[13]<=1))return null;
  const relative=transform(f.subarray(b,b+12),shadow,[],true);
  if(!relative.every(Number.isFinite) || Math.abs(relative[9])>.42 ||
     relative[10]>.18 || relative[10]<-3 || Math.abs(relative[11])>.65 ||
     relative[0]<.7 || relative[8]<.7)return null;
  const copy=words.slice(at,b);
  const pose=new Float32Array(copy.buffer);
  // Compare the local hull extents, preserving the native feathered margin.
  for(let i=0;i<3;i++){
    pose[i]*=1.68/1.89453125;
    pose[i+6]*=3.27/4.20166015625;
  }
  copy[17]=0xffffffff;
  return copy;
}
// Match the actual road samples to the four GLB pivots in body space.
// Cabinet X/Z are reversed relative to the model. Indices follow cabinet
// order: negative X first on each axle, front before rear.
function miniSuspension(view,camera,road,body,transform,out){
  out.fill(0);
  if(!rigidMiniPose(body) || !rigidMiniPose(camera))return 0;
  const localCamera=transform(body,camera,[],true);
  const plane=transform(body,road,[],true);
  const halfTrack=.731, axle=1.018;
  // Limit compression on implausible data. As the shell takes off,
  // blend droop back to rest instead of snapping to a distant road.
  function travel(y){
    if(y>=0)return Math.min(y,.15);
    if(y>=-.10)return y;
    return -.10*Math.max(0,(y+.20)/.10);
  }
  // A missing contact can still use the road plane in a normal stance.
  // Never extend a wheel to a ground reference a metre below a jump.
  if(rigidMiniPose(road) && plane[4]>.92 && Math.abs(plane[10])<.25){
    for(let i=0;i<4;i++){
      const x=i%2?halfTrack:-halfTrack,z=i<2?-axle:axle;
      const y=plane[10]-((x-plane[9])*plane[3]+(z-plane[11])*plane[5])/plane[4];
      out[i]=travel(y);
    }
  }
  for(let j=0;j<4;j++){
    const at=0x18130c+j*12;
    const x=view.getFloat32(at),y=view.getFloat32(at+4),z=view.getFloat32(at+8);
    const axis=k=>localCamera[9+k]+x*localCamera[k]+y*localCamera[3+k]+z*localCamera[6+k];
    const lateral=axis(0),height=axis(1),along=axis(2);
    if(Math.abs(Math.abs(lateral)-halfTrack)<.14 && Math.abs(Math.abs(along)-axle)<.16 &&
       Math.abs(height)<.25){
      out[(along>0?2:0)+(lateral>0?1:0)]=travel(height);
    }
  }
  // The hub already sits one rolling radius above zero. Let the suspension
  // compress up to the arch clearance, carrying excess travel on the body.
  const lift=Math.max(0,Math.max(...out)-.032);
  // Subtract the common lift only after limiting travel. Clamping again
  // here would pull the opposite wheel off the road on uneven ground.
  for(let i=0;i<4;i++)out[i]-=lift;
  return lift;
}
// Match both ends of a dark CPU ribbon to the same donor wheel.
// Work in world space so a mark stays put when the camera changes.
function miniSkids(cpu,camera,previous,trail,physics){
  if(!trail?.length || !physics || !rigidMiniPose(camera))return;
  const bits=new Uint32Array(cpu.buffer,cpu.byteOffset,cpu.length);
  let matched;
  const same=(a,b)=>cpu[a]===cpu[b] && cpu[a+1]===cpu[b+1] && cpu[a+2]===cpu[b+2];
  function edge(a,b){
    const dx=cpu[b]-cpu[a],dy=cpu[b+1]-cpu[a+1],dz=cpu[b+2]-cpu[a+2];
    const width=Math.hypot(dx,dy,dz);
    if(!(width>.1 && width<.4))return;
    const x=cpu[a]+dx/2-camera[9],y=cpu[a+1]+dy/2-camera[10],z=cpu[a+2]+dz/2-camera[11];
    const world=k=>x*camera[k]+y*camera[k+1]+z*camera[k+2];
    const X=world(0),Y=world(3),Z=world(6);
    let best=.075**2,match;
    for(const m of trail){
      const u=X-m[9],v=Y-m[10],w=Z-m[11];
      if(Math.abs(u)>2 || Math.abs(v)>2 || Math.abs(w)>2)continue;
      const local=k=>u*m[k]+v*m[k+1]+w*m[k+2];
      const side=local(0),along=local(6),sz=Math.sign(along),sx=Math.sign(side);
      const donor=sz>0?1.29:1.06;
      const error=(Math.abs(side)-.72)**2+(Math.abs(along)-donor)**2+local(3)**2;
      if(!(error<best) || Math.abs(Math.abs(along)-physics.axle)<=Math.abs(Math.abs(along)-donor))continue;
      const across=k=>m[0]*camera[k]+m[1]*camera[3+k]+m[2]*camera[6+k];
      if(Math.abs(dx*across(0)+dy*across(1)+dz*across(2))<.86*width)continue;
      best=error;
      match={sx,sz,m,donor};
    }
    return match;
  }
  ribbon: for(let j=0;j+120<=cpu.length;j+=60){
    const color=bits[j+8];
    if(!(color>>>24) || (color&255)>112 || ((color>>>8)&255)>112 || ((color>>>16)&255)>112)continue;
    const ids=[];
    for(let k=j;k<j+120;k+=20){
      if(bits[k+8]!==color || bits[k+9]!==bits[j+9] || bits[k+10]!==bits[j+10])continue ribbon;
      if(!ids.some(i=>same(i,k)))ids.push(k);
    }
    if(ids.length!==4)continue;
    for(let t=1;t<4;t++){
      const first=edge(ids[0],ids[t]);
      if(!first)continue;
      const rest=ids.filter((_,i)=>i && i!==t);
      const last=edge(...rest);
      if(!last || first.sx!==last.sx || first.sz!==last.sz || first.m===last.m)continue;
      const group=Array.from({length:6},(_,i)=>same(j+i*20,ids[0])||same(j+i*20,ids[t])?first:last);
      group.forEach(({m,sx,sz,donor},i)=>{
        const shift=k=>m[k]*sx*(physics.halfTrack-.72)+m[k+6]*sz*(physics.axle-donor);
        const move=(c,start)=>{
          for(let q=0;q<3;q++)cpu[start+q]+=shift(0)*c[q]+shift(1)*c[3+q]+shift(2)*c[6+q];
        };
        move(camera,j+i*20);
        move(previous||camera,j+i*20+15);
      });
      matched??=new Set();
      matched.add(j).add(j+60);
      j+=60;
      continue ribbon;
    }
  }
  return matched;
}
if(typeof module==='object'){
  module.exports=readCompactGT;
  module.exports.miniVertices=miniVertices;
  module.exports.miniSkids=miniSkids;
  module.exports.miniShadow=miniShadow;
  module.exports.miniSuspension=miniSuspension;
  module.exports.fitMiniDriver=fitMiniDriver;
  module.exports.miniBodyVertex=miniBodyVertex;
  module.exports.miniWorld=miniWorld;
  module.exports.miniCockpit=miniCockpit;
}
else {
window.readCompactGT=readCompactGT;

window.createCompactGT=function(r,{vertices,indices,opaque,atlas,paintRanges}){
 const d=r.device;
 function gpu(data,usage){
   const buffer=d.createBuffer({size:data.byteLength,usage:usage|GPUBufferUsage.COPY_DST});
   d.queue.writeBuffer(buffer,0,data);
   return buffer;
 }
 const vb=gpu(vertices,GPUBufferUsage.VERTEX),ib=gpu(indices,GPUBufferUsage.INDEX);
 const size=[atlas.width,atlas.height];
 const livery=d.createTexture({size,format:'rgba8unorm',
   usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
 d.queue.copyExternalImageToTexture({source:atlas},{texture:livery},size);
 const inkSampler=d.createSampler({minFilter:'linear',magFilter:'linear'});
 let paintIndex=0;
 const uniform=new Float32Array(68);
 const suspension=uniform.subarray(56,60);
 const ub=d.createBuffer({size:uniform.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 const module=d.createShaderModule({code:`
struct Data {
  proj:mat4x4f, model:mat4x4f, sun:vec4f, fog:vec4f, params:vec4f, anim:vec4f, cabin:vec4f,
  damage:vec4f, suspension:vec4f, wing:vec4f, rims:vec4f
}
@group(0) @binding(0) var<uniform> u:Data;
@group(0) @binding(1) var sheet:texture_2d<u32>;
@group(0) @binding(2) var atlas:texture_2d<f32>;
@group(0) @binding(3) var inkSampler:sampler;
struct Out {
  @builtin(position) p:vec4f, @location(0) c:vec4f, @location(1) n:vec3f,
  @location(2) view:vec3f, @location(3) @interpolate(flat) surface:u32
}
fn turn(a:f32)->mat2x2f{
  return mat2x2f(cos(a),sin(a),-sin(a),cos(a));
}
// Displacement and slope of one strip cut by prepare-mini.mjs. Keep the
// half-open boundaries identical for the shell and every layer of ink.
fn strip(x:f32,lo:f32,hi:f32)->vec2f{
  let slope=1./(hi-lo);
  return vec2f(clamp((x-lo)*slope,0.,1.),select(0.,slope,x>=lo && x<hi));
}
fn rearLift(z:f32)->vec2f{
  return .052*strip(z,.89,1.12)-.105*strip(z,1.12,1.32)+.091*strip(z,1.32,1.49);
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
  if(joint==1u || joint==3u){
    // The brake carrier steers with the hub but does not spin with the rim.
    let yaw=turn(u.anim.y*.265);
    let xz=yaw*v.xz; let nxz=yaw*n.xz;
    v=vec3f(xz.x,v.y,xz.y); n=vec3f(nxz.x,n.y,nxz.y);
  }
  if(joint==4u){
    // Collapse the preview wheel when the arcade rig supplies one.
    let steering=turn(1.18*u.anim.y);
    v=vec3f(steering*v.xy,v.z)*(1.-u.cabin.x);
    n=vec3f(steering*n.xy,n.z);
  }
  if(joint==5u){
    let needle=turn(mix(-2.28,2.28,u.cabin.z));
    v=vec3f(needle*v.xy,v.z);
    n=vec3f(needle*n.xy,n.z);
  }
  var local=v+pivot;
  if(joint==1u || joint==2u || joint==3u || joint==6u){
    // The rear calipers travel with their upright but never steer or roll.
    let corner=select(0u,2u,pivot.z<0.)+select(0u,1u,pivot.x<0.);
    local.y+=u.suspension[corner];
  }
  if(joint==7u){
    // The two brackets bend from their feet. Rotate the blade, endplates
    // and ink together, with the struck end dipping toward the boot.
    let load=u.damage.y;
    let weight=clamp((local.y-.79)/.12,0.,1.);
    let pitch=turn(.24*load*weight);
    let tilt=turn(-.115*u.wing.x*weight);
    var arm=local-vec3f(0.,.96,-1.49);
    arm=vec3f(arm.x,pitch*arm.yz);
    arm=vec3f(tilt*arm.xy,arm.z);
    n=vec3f(n.x,pitch*n.yz);
    n=vec3f(tilt*n.xy,n.z);
    let foot=.075*strip(-local.z,1.12,1.32).x+.115*strip(-local.z,1.32,1.49).x;
    let rise=mix(rearLift(-local.z).x,-.020,weight);
    local=arm+vec3f(0.,.96+load*rise,-1.49+load*mix(foot,.10,weight));
    local.y+=u.cabin.w;
  }
  if(joint==0u && (u32(tag)&7u)!=5u){
    if(any(u.damage>vec4f(0.))){
      let sx=sign(local.x);
      let sz=sign(local.z);
      let end=select(u.damage.y,u.damage.x,sz>0.);
      let side=select(u.damage.w,u.damage.z,sx>0.);
      let z=abs(local.z);
      // Crush the ends, buckling the bonnet and boot above the axles.
      var crush=end*(.054*strip(z,1.12,1.32)+.088*strip(z,1.32,1.49));
      var lift=end*(.078*strip(z,.89,1.12)-.060*strip(z,1.12,1.32)+.047*strip(z,1.32,1.49));
      if(sz<0.){
        crush=end*(.075*strip(z,1.12,1.32)+.115*strip(z,1.32,1.49));
        lift=end*rearLift(z);
      }
      // One common crease across the entire number field and sponsor.
      // Ease out before the tires and below the window seal.
      let y=local.y;
      // The Mini's roof extends over the rear axle. Fade the vertical
      // buckle up the pillars so a boot impact cannot fold the roof.
      let pillar=strip(y,.79,1.19);
      let buckle=1.-pillar.x;
      // Taper rear compression to zero below the roof seam.
      let fade=select(1.,buckle,sz<0.);
      let ribs=.046*strip(y,.19,.39)+.042*strip(y,.39,.47)
              -.055*strip(y,.47,.62)-.033*strip(y,.62,.79);
      let arch=strip(z,.52,.89);
      let width=strip(abs(local.x),.32,.61);
      let dent=side*(.012+(1.-arch.x)*ribs.x);
      local+=vec3f(-sx*width.x*dent,buckle*lift.x,-sz*crush.x*fade);
      // Inverse transpose of the local displacement Jacobian. The
      // reflection highlights follow the same folds as the pigments.
      let nx=n.x/(1.-width.y*dent);
      let yy=1.-pillar.y*lift.x;
      let zz=1.-crush.y*fade;
      let yz=sz*buckle*lift.y;
      let zy=select(0.,sz*crush.x*pillar.y,sz<0.);
      let dy=n.y+nx*sx*width.x*side*(1.-arch.x)*ribs.y;
      let dz=n.z-sz*nx*sx*width.x*side*arch.y*ribs.x;
      let det=yy*zz-yz*zy;
      n=normalize(vec3f(nx,(dy*zz-dz*zy)/det,(dz*yy-dy*yz)/det));
    }
    local.y+=u.cabin.w;
  }
  let view=u.model*vec4f(local,1);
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
  if(u.cabin.y>0.){
    let local=i.view-u.model[3].xyz;
    let x=dot(local,u.model[0].xyz);
    let y=dot(local,u.model[1].xyz);
    let z=dot(local,u.model[2].xyz);
    // The stock views leave the upper windscreen clear for the HUD.
    if(z<0. || y>.997 || (abs(x)>.49 && z<.8 && y>.846)){discard;}
  }
  let n=normalize(i.n);
  let eye=normalize(-i.view);
  let glass=i.surface==4u;
  if(glass && dot(eye,n)<0.){discard;}
  var col=i.c.rgb;
  var alpha=i.c.a;
  let diffuse=max(dot(u.sun.xyz,n),0.);
  // The cabinet multiplies albedo by sun + ambient and adds a specular
  // lobe afterwards. Use its broad 8/16 exponents for painted surfaces.
  let light=max(0.,u.params.x+diffuse*u.sun.w);
  var shine=0.;
  if(i.surface>=6u){
    let ink=textureSampleLevel(atlas,inkSampler,i.c.xy,0.);
    if(ink.a<.4){discard;}
    col=ink.rgb;
    if(i.surface==7u){
      // Matte rubber and satin gold share the rotating disc.
      let gold=smoothstep(.18,.50,col.r-col.b);
      // Limit tint to the spokes. Keep the tire stencil and machined lip.
      if(u.rims.w>0. && distance(i.c.xy*vec2f(512.,280.),vec2f(441.,66.))<40.){
        col=mix(col,u.rims.rgb*col.r,smoothstep(.08,.32,col.r-col.b));
      }
      shine=gold*.065*pow(diffuse,8.)*u.sun.w;
    }
  }
  if(i.surface==5u){col*=.72;}
  if(i.surface==1u || i.surface==2u || glass){
    let env=sphere(n,eye,glass);
    let peak=max(env.r,max(env.g,env.b));
    let gloss=pow(diffuse,16.)*1.6*u.sun.w;
    if(glass){
      col=mix(col,env,.54);
      shine=.10*gloss;
      alpha=clamp(alpha+shine,.46,.78);
    }else if(i.surface==2u){
      col*=.48+.52*peak;
      shine=.115*gloss;
    }else{
      let flash=smoothstep(.84,1.,min(env.r,min(env.g,env.b)));
      col=mix(col*(.45+.60*peak),vec3f(1.),.38*flash);
      shine=.16*gloss;
    }
  }
  if(i.surface==3u){
    let lamp=col.r>.7 && col.g<.18 && col.b<.22;
    shine+=select(.05,u.anim.w*.31,lamp);
    col*=max(.87,light);
  }else{col*=light;}
  let fog=clamp(u.params.z-i.view.z*u.params.y,0.,1.);
  return vec4f(mix(col+vec3f(shine),u.fog.rgb*u.fog.a,fog),alpha);
}`});
 const layout=d.createBindGroupLayout({entries:[
   {binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{}},
   {binding:1,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:'uint'}},
   {binding:2,visibility:GPUShaderStage.FRAGMENT,texture:{}},
   {binding:3,visibility:GPUShaderStage.FRAGMENT,sampler:{}}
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
 let priorCamera,priorTrail;
 let finish=false,vertex=-1,bind,sheet,target,spin,steer,baseY,brake,nativeDriver,insideCabin,speed;
 return {
 paint(index,palette){
   if(index!==paintIndex){
     d.queue.writeBuffer(vb,0,miniVertices({vertices,paintRanges},palette));
     paintIndex=index;
   }
   if(palette?.[2])uniform.set([...miniRGB(palette[2]),1],64);
 },
 clear(){finish=false;target=null;nativeDriver=insideCabin=false;speed=0;uniform.fill(0,51);},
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
 upload(h,u,ram,angle,turn,pedal,motion){
 const view=new DataView(h.buffer,ram);
 const pose=Array.from({length:12},(_,i)=>view.getFloat32(i<9?0x181250+i*4:0x18121c+(i-9)*4));
 const camera=ScudGhostTrack.camera(view);
 const m=ScudGhostTrack.transform(camera,pose,[]);
 const distance=view.getFloat32(0x181234);
 speed=Number.isFinite(distance)?Math.min(1,Math.abs(distance)/1.6):0;
 spin=angle;steer=turn;brake=pedal;baseY=1024;
 const layout={};
 const words=new Uint32Array(h.buffer,u[33],20*u[32]);
 finish=view.getUint8(0x104004)>=22;
 const exterior=ScudAPPaint.vehicleBase(words,0,layout);
 const cockpit=exterior<0 && rigidMiniPose(m)?miniCockpit(words,m,ScudGhostTrack.transform):null;
 const b=cockpit?.body??exterior;
 if(b<0){target=null;return;}
 // The credits background can be full-screen while the car is inset.
 vertex=finish && u[30]?miniBodyVertex(new Uint32Array(h.buffer,u[31],u[30]*2),
   b/20,cockpit?(cockpit.end-b)/20:layout.bodyCount):-1;
 insideCabin=(!!cockpit && m[11]>=-2.6) || (view.getUint8(0x104004)===21 && m[11]>-2.2 &&
   m[8]>.95 && Math.abs(m[9])<.5 && m[10]<-.8);
 // The road reference in RAM stays near the ground over a jump. The
 // actual panel matrix includes lift, pitch, roll and suspension travel.
 // Use that same frame of reference to remove the donor's CPU triangles.
 const body=new Float32Array(words.buffer,words.byteOffset+b*4,12);
 const lift=cockpit?0:miniSuspension(view,camera,m,body,ScudGhostTrack.transform,suspension);
 if(rigidMiniPose(body))m.splice(0,12,...body);
 else if(!rigidMiniPose(m))return;
 if(motion){
   uniform[51]=insideCabin?0:motion.shake;
   uniform.set(motion.dents,52);
   uniform[60]=motion.wingLean??0;
 }
 target=[...m.slice(9),0,...m.slice(0,9)];
 {
  const cpu=new Float32Array(h.buffer,u[2],u[1]*20).slice();
 const marks=miniSkids(cpu,camera,priorTrail===motion?.trail?priorCamera:null,motion?.trail,window.ScudReduxCars?.vehicle?.physics);
 priorCamera=rigidMiniPose(camera)?camera:null;
 priorTrail=motion?.trail;
 for(let j=0;j<cpu.length;j+=60){
 if(marks?.has(j))continue;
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
 // Remove the donor at its original pose before fitting the Mini.
 if(lift){
   for(let i=0;i<3;i++)target[i]=m[9+i]+=lift*m[3+i];
 }
 if(insideCabin){
   // Hold the viewpoint inside the seat while the arcade camera passes
   // through the roof. Retain the cabinet's motion towards bumper view.
   const entry=Math.max(0,Math.min(1,(.115-m[11])/.25));
   for(let i=0;i<3;i++)m[9+i]-=.04*m[i]+.093*m[3+i]+.071*m[6+i];
   m[9]+=(.31-m[9])*entry;
   m[10]+=(-1.135-m[10])*entry;
   m[11]=Math.max(m[11],-.062);
   target=[...m.slice(9),0,...m.slice(0,9)];
 }
 const shadow=!cockpit && miniShadow(words,b,ScudGhostTrack.transform);
 if(shadow)d.queue.writeBuffer(r.pull.instances,4*(b-20),shadow);
 const rig=(!cockpit||cockpit.wheel)&&fitMiniDriver(words,b,layout.bodyCount,m,ScudGhostTrack.transform,cockpit);
 if(rig){
   nativeDriver=true;
   // The full exterior rig can survive the first frames of a camera cut.
   // Only the six arm joints belong in a first-person view.
   if(insideCabin && rig.driver.length===280){
     for(const j of [0,1,2,9,10,11,12,13])rig.driver[j*20+13]=0;
   }
   // Write only fitted joints, never edit the guest packet.
   if(rig.driver.length)d.queue.writeBuffer(r.pull.instances,4*rig.first,rig.driver);
   d.queue.writeBuffer(r.pull.instances,4*rig.wheel,rig.steering);
 }
 const tmp=words.slice(b,cockpit?.end??b+20*(layout.bodyCount+4));
 for(let j=13;j<tmp.length;j+=20)tmp[j]=0;
 d.queue.writeBuffer(r.pull.instances,4*b,tmp);
 }

 },
 draw(pass,draws,priority){
 const world=miniWorld(draws,finish,vertex);
 if(!world||world.v.priority!==priority||!target)return;
 const a=uniform;
 a.set(world.u.subarray(0,16));
 a.set(world.u.subarray(16,28),32);
 a[48]=nativeDriver?1:0;a[49]=insideCabin?1:0;a[50]=speed;

 if(sheet!==r.textureRam){
   sheet=r.textureRam;
   bind=d.createBindGroup({layout,entries:[
     {binding:0,resource:{buffer:ub}},
     {binding:1,resource:sheet.createView()},
     {binding:2,resource:livery.createView()},
     {binding:3,resource:inkSampler}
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
 if(insideCabin)return;
 pass.setPipeline(panes);
 pass.drawIndexed(indices.length-opaque,1,opaque);

 }
 };
};
}
