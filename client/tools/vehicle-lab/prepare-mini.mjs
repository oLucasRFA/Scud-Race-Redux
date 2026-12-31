// Authoring pass for the Blender #96 Mini. Run with three r180, the original
// Blender GLB and an output .glb path. No Three.js dependency in the game.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const base=pathToFileURL(path.resolve(process.argv[2])+path.sep);
const T=await import(new URL('build/three.module.js',base));
const {GLTFLoader}=await import(new URL('examples/jsm/loaders/GLTFLoader.js',base));
const {GLTFExporter}=await import(new URL('examples/jsm/exporters/GLTFExporter.js',base));
const {mergeVertices}=await import(new URL('examples/jsm/utils/BufferGeometryUtils.js',base));
globalThis.FileReader=class{
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend();}
};
const file=fs.readFileSync(process.argv[3]);
const {scene}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
scene.updateMatrixWorld();
const V=(...a)=>new T.Vector3(...a);
const car=new T.Group();
car.name='Mini Cooper S GT 96';
const lift=.016;
const joints=new Map();
function joint(name,x=0,y=0,z=0,parent=car){
  const g=new T.Group();
  g.name=name;
  g.position.set(x,y,z);
  parent.add(g);
  joints.set(name,g);
  return g;
}
joint('Body');
for(const ax of ['FL','FR','RL','RR']){
  const knuckle=joint('Hub_'+ax,ax.endsWith('L')?-.731:.731,.263,ax[0]==='F'?1.018:-1.018);
  joint('Wheel_'+ax,0,0,0,knuckle);
}
joint('Controls',.31,.89+lift,.245);
joint('Speedometer',.31,.895+lift,.312);
car.updateMatrixWorld();
const colors=new Map(), groups=new Map();
function material(name,color,surface='solid'){
  if(colors.has(name))return colors.get(name);
  const glass=surface==='glass';
  const mat=new T.MeshStandardMaterial({name,color,roughness:surface==='metal'?.29:.55,
    metalness:surface==='metal'?.64:.05,transparent:glass,opacity:glass?.55:1});
  mat.userData.surface=surface;
  colors.set(name,mat);
  return mat;
}
function batch(part,mat){
  const key=part+'/'+mat.name;
  if(!groups.has(key))groups.set(key,{part,mat,points:[],normals:[]});
  return groups.get(key);
}
const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=x=>{const v=clamp(x);return v*v*(3-2*v);};
// Apply the same continuous curvature to the shell, glazing and graphics.
// Keep the door decals flat, crown the bonnet, soften the front wings,
// round off the roof shoulders and taper the pillars toward the rain rail.
function coach(p){
  const {x,y,z}=p, side=Math.abs(x), top=smooth((y-.78)/.49);
  const waist=smooth((side-.41)/.3),corner=smooth((Math.abs(z+.34)-.70)/.47);
  const hood=smooth((z-.72)/.42)*smooth((y-.57)/.22);
  const fender=smooth((side-.705)/.15)*smooth((y-.28)/.31);
  const face=smooth((Math.abs(z)-1.21)/.37);
  const crown=smooth((y-1.21)/.135);
  p.x=x*(1-top*(.025+.036*corner)-.016*face*waist)+Math.sign(x)*.013*fender;
  p.y=y+lift+hood*(.028-.071*waist)+.017*fender+
      crown*(.035-.053*(x/.64)**2-.029*((z+.4)/.94)**2);
  p.z=z-Math.sign(z)*(.047*face*waist+.038*top*corner*waist)-
      top*(.051*smooth((z-.13)/.45)-.022*smooth((-z-.84)/.42));
  return p;
}
function warp(v){
  const p=coach(v.p.clone()), e=.0005;
  const delta=axis=>coach(v.p.clone().add(axis)).sub(p).divideScalar(e);
  const a=delta(V(e,0,0)),b=delta(V(0,e,0)),c=delta(V(0,0,e));
  const n=V().crossVectors(b,c).multiplyScalar(v.n.x)
    .addScaledVector(V().crossVectors(c,a),v.n.y)
    .addScaledVector(V().crossVectors(a,b),v.n.z).normalize();
  return {p,n};
}
// Cut the finished shell and the separate graphics at identical fold
// lines. The shader bends each strip linearly, so a small letter follows
// the same plane as a large door triangle. Always split in model space.
const folds=[
  ...[.19,.39,.47,.62,.79,1.19].map(y=>['y',y]),
  ...[.52,.89,1.12,1.32,1.49].flatMap(z=>[['z',-z],['z',z]])
];
function crease(a,b,c,emit,start=0){
  for(let i=start;i<folds.length;i++){
    const [axis,cut]=folds[i];
    const x=a.p[axis],y=b.p[axis],z=c.p[axis];
    if(Math.min(x,y,z)>=cut || Math.max(x,y,z)<=cut)continue;
    // Isolate the vertex on its own side of the plane. Preserve winding
    // on both halves and avoid slivers when a vertex is on the cut.
    if((y<cut && x>=cut && z>=cut)||(y>cut && x<=cut && z<=cut))[a,b,c]=[b,c,a];
    else if((z<cut && x>=cut && y>=cut)||(z>cut && x<=cut && y<=cut))[a,b,c]=[c,a,b];
    const cross=v=>{
      if(v.p[axis]===cut)return v;
      const t=(cut-a.p[axis])/(v.p[axis]-a.p[axis]);
      const p=a.p.clone().lerp(v.p,t);
      p[axis]=cut;
      return {p,n:a.n.clone().lerp(v.n,t).normalize()};
    };
    const d=cross(b),e=cross(c);
    crease(a,d,e,emit,i+1);
    if(d!==b)crease(d,b,c,emit,i+1);
    if(e!==c)crease(d,c,e,emit,i+1);
    return;
  }
  emit(a,b,c);
}
function add(g,mat,part='Body',shape=false,remove=()=>false){
  const {points,normals}=batch(part,mat);
  const p=g.attributes.position,n=g.attributes.normal;
  const origin=joints.get(part).getWorldPosition(V());
  const vertices=Array.from({length:p.count},(_,i)=>({
    p:V().fromBufferAttribute(p,i),n:V().fromBufferAttribute(n,i)
  }));
  function middle(a,b){
    return {p:a.p.clone().lerp(b.p,.5),n:a.n.clone().lerp(b.n,.5).normalize()};
  }
  function emit(a,b,c){
    for(const u of [a,b,c]){
      points.push(u.p.x-origin.x,u.p.y-origin.y,u.p.z-origin.z);
      normals.push(u.n.x,u.n.y,u.n.z);
    }
  }
  function triangle(a,b,c,depth=0){
    // Test each edge by its endpoints alone. Adjacent faces must split
    // the same edges, especially where the windshield is translucent.
    if(mat.userData.surface==="glass"){
      if(depth<2){
        const ab=middle(a,b),bc=middle(b,c),ca=middle(c,a);
        triangle(a,ab,ca,depth+1);
        triangle(ab,b,bc,depth+1);
        triangle(ca,bc,c,depth+1);
        triangle(ab,bc,ca,depth+1);
        return;
      }
    }else if(shape && depth<15){
      const ring=[a,b,c,a,b];
      let longest=.21**2,split=-1;
      for(let i=0;i<3;i++){
        const p=ring[i].p,q=ring[i+1].p,d=p.distanceToSquared(q);
        if(d<=longest)continue;
        const chord=coach(p.clone()).lerp(coach(q.clone()),.5);
        const curved=coach(p.clone().lerp(q,.5));
        if(d>.52**2 || curved.distanceToSquared(chord)>.0018**2){
          longest=d;
          split=i;
        }
      }
      if(split>=0){
        const i=split,m=middle(ring[i],ring[i+1]);
        triangle(ring[i],m,ring[i+2],depth+1);
        triangle(m,ring[i+1],ring[i+2],depth+1);
        return;
      }
    }
    if(shape){
      a=a.transformed??=warp(a);
      b=b.transformed??=warp(b);
      c=c.transformed??=warp(c);
    }
    if(part==='Body')crease(a,b,c,emit);
    else emit(a,b,c);
  }
  for(let i=0;i<(g.index?.count??p.count);i+=3){
    const tri=[0,1,2].map(k=>vertices[g.index?g.index.getX(i+k):i+k]);
    if(!remove(...tri.map(x=>x.p)))triangle(...tri);
  }
}
let nameFaces=0,plateFaces=0,rimFaces=0,cabinFaces=0;
scene.traverse(o=>{
  if(!o.isMesh)return;
  const tag=o.parent.name, id=parseInt(o.material.name,10);
  const match=/^(Wheel|Steer|Upright)(FL|FR|RL|RR)/.exec(tag);
  const part=match?((match[1]==='Wheel'?'Wheel_':'Hub_')+match[2]):'Body';
  const surface=id===9?'glass':match?([3,10,11,21].includes(id)?'metal':'solid'):
    [1,2].includes(id)&&!tag.startsWith('Competition')?'paint':
    [10,11].includes(id)?'metal':[12,13,14,15].includes(id)?'lens':'solid';
  const mat=material(o.material.name,id===9?0x365879:id===12?0xaec1d3:id===13?0x567689:o.material.color,surface);
  const geo=o.geometry.clone().applyMatrix4(o.matrixWorld);
  // Slide the buckets, headrests and belts back to clear the arcade driver's
  // shoulders. Leave the cage, dash and door panels in their original places.
  if(tag.startsWith('Cockpit') && [8,19,20].includes(id)){
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const z=p.getZ(i);
      if(z<0 && z>-.44 && Math.abs(p.getX(i))<.54)p.setZ(i,z-.115);
    }
  }
  // Keep the lens ribs clear of the curved reflector.
  if(id===13)geo.translate(0,0,.003);
  add(geo,mat,part,!match,(a,b,c)=>{
    if(id===18 && tag.startsWith('Tail')){plateFaces++;return true;}
    if(tag.startsWith('Competition') &&
      [a,b,c].every(v=>Math.abs(v.x)>.69 && v.y>.73 && v.y<.78 && Math.abs(v.z)<.34)){
      nameFaces++;return true;
    }
    // The source closes the entire beltline with a painted deck. Cut the
    // cabin on existing shell loops and leave the rear shelf in place.
    if(id===1 && tag.startsWith('Pressed') &&
      [a,b,c].every(v=>v.y>.789 && Math.abs(v.x)<.6 && v.z>=-.866 && v.z<.641)){
      cabinFaces++;return true;
    }
    if(id===8 && tag.startsWith('Cockpit') && a.z>0){rimFaces++;return true;}
    return false;
  });
});
if(!nameFaces||!plateFaces||!rimFaces||!cabinFaces)throw Error('Unexpected source mesh layout');
const black=material('Rubber',0x111420),slate=material('Instrument panel',0x303949);
const white=material('Ceramic',0xfaf8ec),red=material('Vermilion',0xe72d21);
const yellow=material('Signal',0xffbd23,'lens'),silver=material('Machined',0xb6bfca,'metal');
function put(g,m,x,y,z,part='Body'){
  add(g.translate(x,y+lift,z),m,part);
}
function box(m,x,y,z,w,h,d,part){
  put(new T.BoxGeometry(w,h,d),m,x,y,z,part);
}
function oval(m,x,y,z,w,h,d,part){
  put(new T.SphereGeometry(1,20,12).scale(w,h,d),m,x,y,z,part);
}
function rod(m,a,b,r,part){
  const start=V(...a),end=V(...b),dir=end.clone().sub(start);
  const g=new T.CylinderGeometry(r,r,dir.length(),10);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),dir.normalize()));
  put(g,m,...start.lerp(end,.5),part);
}
// Rear sponsor board. Glyphs face the trailing camera.
const font={A:[14,17,17,31,17,17,17],P:[30,17,17,30,16,16,16],
  E:[31,16,16,30,16,16,31],X:[17,17,10,4,10,17,17],
  G:[15,16,16,23,17,17,15],T:[31,4,4,4,4,4,4]};
box(black,0,.462,-1.594,.503,.12,.009);
for(const [i,ch] of [...'APEX GT'].entries()){
  if(!font[ch])continue;
  font[ch].forEach((row,y)=>{
    for(let x=0;x<5;x++)if(row&(16>>x))
      box(i<4?white:yellow,(20-i*6-x)*.011+(y-3)*.002,.462+(3-y)*.012,-1.601,.0112,.0122,.003);
  });
}
// Dashboard, rev counter, switches, center lever and door pads.
box(black,0,.475,-.127,1.235,.045,1.683);
box(black,0,.635,-.88,1.215,.356,.05);
box(black,0,.642,.577,1.21,.32,.11);
box(slate,0,.536,-.06,.16,.121,1.21);
for(const s of [-1,1]){
  box(black,s*.613,.64,-.131,.052,.316,1.67);
  box(black,s*.31,.558,-.143,.45,.114,.47);
  box(slate,s*.31,.605,-.085,.34,.055,.29);
  rod(black,[s*.542,.762,-.87],[s*.542,.76,-.28],.043);
}
const dash=material('Padded dash',0x363948,'dash');
const bezel=material('Graphite bezel',0x242632,'dash');
box(dash,0,.822,.405,1.14,.107,.127);
box(bezel,0,.87,.346,1.14,.017,.022);
box(black,0,.787,.341,1.14,.007,.008);
for(const x of [-.28,-.14,0,.14,.28]){
  box(black,x,.827,.339,.102,.053,.01);
  for(let i=-2;i<=2;i++)box(silver,x+i*.016,.827,.33,.005,.043,.006);
}
for(const x of [.18,.31,.44]){
  const r=x===.31?.067:.047;
  for(const [size,z,m] of [[r,.34,silver],[r-.006,.33,black]])
    put(new T.CylinderGeometry(size,size,.018,24).rotateX(Math.PI/2),m,x,.895,z);
  for(let i=-12;i<=12;i++){
    const a=i*.19,major=i%3===0;
    const mark=new T.BoxGeometry(major?.003:.0014,r*(major?.14:.066),.002).rotateZ(-a);
    put(mark,i< -8?red:white,x+Math.sin(a)*r*.75,.895+Math.cos(a)*r*.75,.318);
  }
  if(x===.31)rod(red,[x,.887,.312],[x,.946,.312],.0025,'Speedometer');
  else rod(red,[x,.895,.312],[x+(x>.31?.021:-.014),.916,.312],.002);
  put(new T.CylinderGeometry(.007,.007,.01,12).rotateX(Math.PI/2),bezel,x,.895,.31);
}
for(const s of [-1,1]){
  box(slate,s*.625,.70,.03,.039,.206,.96);
  box(silver,s*.597,.765,.104,.028,.021,.132);
}
rod(silver,[.01,.59,.08],[.01,.83,.04],.013);
oval(black,.01,.83,.04,.036,.042,.036);
rod(black,[.31,.83,.38],[.31,.89,.245],.035);
for(let i=-2;i<=2;i++)box(i<1?yellow:red,.31+i*.028,.968,.332,.018,.01,.02);
// The selector has no native steering wheel. Keep a separate preview mesh.
put(new T.TorusGeometry(.138,.016,8,36),black,.31,.89,.245,'Controls');
for(const [dx,dy] of [[-.136,0],[.136,0],[0,-.136]])
  rod(silver,[.31,.89,.245],[.31+dx,.89+dy,.245],.013,'Controls');
oval(black,.31,.89,.245,.045,.045,.026,'Controls');
box(yellow,.31,1.028,.244,.024,.03,.035,'Controls');
let count=0;
for(const {part,mat,points,normals} of groups.values()){
  if(!points.length)continue;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  // A cut close to an existing edge can collapse when the exporter
  // merges coincident vertices. Keep even thin faces if they have area.
  const mesh=mergeVertices(g,1e-6);
  const positions=mesh.attributes.position,faces=mesh.index.array;
  const a=V(),b=V(),c=V(),valid=[];
  for(let i=0;i<faces.length;i+=3){
    a.fromBufferAttribute(positions,faces[i]);
    b.fromBufferAttribute(positions,faces[i+1]).sub(a);
    c.fromBufferAttribute(positions,faces[i+2]).sub(a);
    if(b.cross(c).lengthSq()>0)valid.push(faces[i],faces[i+1],faces[i+2]);
  }
  mesh.setIndex(valid);
  const obj=new T.Mesh(mesh,mat);
  obj.name=part+' '+mat.name;
  joints.get(part).add(obj);
  count+=valid.length/3;
}
const glb=await new GLTFExporter().parseAsync(car,{binary:true,trs:true});
fs.writeFileSync(process.argv[4],new Uint8Array(glb));
console.log({triangles:count,bytes:glb.byteLength,nameFaces,plateFaces,rimFaces,cabinFaces});
