// Original scale and material fixture. +Z front, +Y up, axle along X.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const base=pathToFileURL(path.resolve(process.argv[2])+path.sep);
const T=await import(new URL('build/three.module.js',base));
const {GLTFLoader}=await import(new URL('examples/jsm/loaders/GLTFLoader.js',base));
const b=fs.readFileSync(process.argv[3]);
const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'');
scene.updateMatrixWorld();
console.log(new T.Box3().setFromObject(scene,true));
const out=[];
scene.traverse(o=>{
 if(!o.isMesh)return;
 const g=o.geometry.clone().applyMatrix4(o.matrixWorld),c=o.material.color;
 const hub=o.parent.name.startsWith('Wheel_')?o.parent.getWorldPosition(new T.Vector3()):new T.Vector3();
 for(let i=0;i<g.index.count;i++){
 const k=g.index.getX(i);
 out.push(...new T.Vector3().fromBufferAttribute(g.attributes.position,k),...new T.Vector3().fromBufferAttribute(g.attributes.normal,k),...c.toArray().map(x=>Math.pow(x,.4545)),o.material.opacity,hub.y,hub.z);
 }
});
console.log(out.length/36);
fs.writeFileSync('src/overlay/compact-gt.bin',new Float32Array(out));
