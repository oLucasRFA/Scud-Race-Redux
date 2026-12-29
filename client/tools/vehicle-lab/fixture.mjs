// Original scale and material fixture. +Z front, +Y up, axle along X.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const base=pathToFileURL(path.resolve(process.argv[2])+path.sep);
const T=await import(new URL('build/three.module.js',base));
const {GLTFExporter}=await import(new URL('examples/jsm/exporters/GLTFExporter.js',base));
globalThis.FileReader=class{
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend();}
};
const car=new T.Group();
car.name='Compact_GT_fixture';
const palette={primary:0x165b33,secondary:0xf3efe2,rim:0xe7bd37,trim:0x252525,
  glass:0x263950,headlamp:0xffffd2,stop:0xfa3021,indicator:0xff9831,tread:0x121418,sidewall:0x24272b};
const mats=Object.fromEntries(Object.entries(palette).map(([name,color])=>[name,new T.MeshStandardMaterial({color,name,roughness:.55})]));
function mesh(parent,geo,key,x,y,z){
  const o=new T.Mesh(geo,mats[key]);
  o.position.set(x,y,z);
  parent.add(o);
  return o;
}
const box=(key,x,y,z,w,h,d,p=car)=>mesh(p,new T.BoxGeometry(w,h,d),key,x,y,z);
function disc(key,x,y,z,r,d,p=car){
  const o=mesh(p,new T.CylinderGeometry(r,r,d,24),key,x,y,z);
  if(p===car)o.rotation.x=Math.PI/2;
  else o.rotation.z=Math.PI/2;
}
box('primary',0,.59,0,1.42,.55,3.02);
box('trim',0,.28,0,1.45,.09,2.95);
box('primary',0,1.08,-.23,1.34,.49,1.96);
box('secondary',0,1.36,-.23,1.43,.08,2.08);
box('glass',0,1.1,-.23,1.24,.39,1.98);
box('trim',0,.6,1.525,.79,.34,.045);
for(let i=0;i<6;i++)box('secondary',0,.47+i*.052,1.55,.74,.014,.01);
box('trim',0,.225,1.38,1.59,.045,.48);
box('trim',0,1.43,-1.28,1.46,.055,.23);
for(const z of [-1.53,1.53])box('trim',0,.35,z,1.52,.09,.115);
for(const s of [-1,1]){
  box('glass',s*.674,1.1,.28,.013,.39,.84);
  box('glass',s*.674,1.1,-.68,.013,.39,.89);
  box('secondary',s*.18,.869,1.14,.105,.01,.73);
  box('trim',s*.49,1.37,-1.21,.04,.14,.12);
  box('primary',s*.78,.91,.63,.18,.09,.09);
  box('stop',s*.59,.64,-1.52,.145,.25,.04);
  box('indicator',s*.59,.72,-1.545,.14,.06,.015);
  disc('trim',s*.55,.68,1.53,.145,.055);
  disc('headlamp',s*.55,.68,1.566,.12,.035);
  disc('indicator',s*.55,.475,1.535,.04,.055);
  for(const end of [-1,1]){
    const pivot=new T.Group();
    pivot.name='Wheel_'+(end===1?'F':'R')+(s===1?'L':'R');
    pivot.position.set(s*.722,.295,end*1.02);
    car.add(pivot);
    disc('tread',0,0,0,.295,.225,pivot);
    disc('sidewall',s*.112,0,0,.28,.018,pivot);
    disc('trim',s*.122,0,0,.211,.012,pivot);
    disc('rim',s*.135,0,0,.064,.04,pivot);
    for(let i=0;i<5;i++)box('rim',s*.132,0,0,.016,.395,.028,pivot).rotation.x=i*Math.PI/5;
    for(let i=-3;i<=3;i++){
      const a=i*Math.PI/7;
      box('primary',s*.744,.295+.35*Math.cos(a),end*1.02+.35*Math.sin(a),.19,.074,.165).rotation.x=a;
    }
  }
}
const glb=await new GLTFExporter().parseAsync(car,{binary:true});
fs.writeFileSync(process.argv[3],new Uint8Array(glb));
