'use strict';
// Bake the real expansion model once. Arcade selection cannot wait for a GLB
// fetch and shares a 256-entry palette between the car, type and arrows.
// Run node tools/vehicle-lab/mini-card.js --write after changing the model.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const read=require('../../src/overlay/compact-renderer');
const overlay=path.join(__dirname,'../../src/overlay');
const glb=fs.readFileSync(path.join(overlay,'mini-cooper-s-gt.glb'));
const model=read(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length));

const {indices,png}=model;
const {factoryMini}=require('../../src/overlay/vehicles');
const file=path.join(overlay,'compact-tiles.js');
const source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const alphabet='0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+-';
// bake-mini.py emits one unfiltered RGBA IDAT for this offline reader.
const dataPNG=Buffer.from(png);
const width=dataPNG.readUInt32BE(16),height=dataPNG.readUInt32BE(20);
assert.equal(dataPNG.toString('ascii',37,41),'IDAT');
const atlasRows=require('node:zlib').inflateSync(dataPNG.subarray(41,41+dataPNG.readUInt32BE(33)));
assert.equal(atlasRows.length,(4*width+1)*height);
for(let y=0;y<height;y++)assert.equal(atlasRows[y*(4*width+1)],0);
function render(paint){
const v=read.miniVertices(model,paint);
const samples=5,w=96*samples,h=64*samples;
const depth=new Float32Array(w*h).fill(-Infinity),rgb=new Array(w*h);
const projected=[];
for(let k=0;k<v.length;k+=14){
  const x=v[k]+v[k+10],y=v[k+1]+v[k+11]-.68,z=v[k+2]+v[k+12];
  const d=.8*x+.6*z;
  const scale=25*samples/(1-(.97*d+.24*y)/10);
  const nx=v[k+3],ny=v[k+4],nz=v[k+5],surface=v[k+13]%8;
  const light=Math.max(0,.38*nx+.76*ny+.52*nz);
  const gloss=surface===1||surface===2||surface===4 ? .22*light**12 : 0;
  const col=[0,1,2].map(i=>Math.min(255,255*(v[k+6+i]*(.50+.89*light)+gloss)));
  projected.push([w/2+(.6*x-.8*z)*scale,h/2+(.24*d-.97*y)*scale,.97*d+.24*y,...col,v[k+6],v[k+7],.50+.89*light]);
}
for(let t=0;t<indices.length;t+=3){
  const a=projected[indices[t]],b=projected[indices[t+1]],c=projected[indices[t+2]];
  const dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1];
  const area=dx*ey-dy*ex;
  if(Math.abs(area)<1e-7)continue;
  const x0=Math.ceil(Math.min(a[0],b[0],c[0])),x1=Math.max(a[0],b[0],c[0]);
  const y0=Math.ceil(Math.min(a[1],b[1],c[1])),y1=Math.max(a[1],b[1],c[1]);
  const pane=v[indices[t]*14+13]%8===4;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const u=((x-a[0])*ey-(y-a[1])*ex)/area,j=((y-a[1])*dx-(x-a[0])*dy)/area;
    if(u<0||j<0||u+j>1)continue;
    assert(x>=0&&x<w&&y>=0&&y<h,'Mini exceeds card bounds');
    const k=y*w+x,at=i=>(1-u-j)*a[i]+u*b[i]+j*c[i];
    if(at(2)<=depth[k])continue;
    if((v[indices[t]*14+13]&7)>=6){
      const offset=1+Math.floor(at(7)*height)*(4*width+1)+Math.floor(at(6)*width)*4;
      if(atlasRows[offset+3]<102)continue;
      depth[k]=at(2);
      const tint=paint?.[2];
      const rim=tint && (v[indices[t]*14+13]&7)===7 && Math.hypot(at(6)*width-441,at(7)*height-66)<40;
      const tGold=rim?Math.max(0,Math.min(1,((atlasRows[offset]-atlasRows[offset+2])/255-.08)/.24)):0;
      const mix=tGold*tGold*(3-2*tGold);
      rgb[k]=[0,1,2].map(i=>Math.min(255,at(8)*(atlasRows[offset+i]*(1-mix)+
        mix*atlasRows[offset]*((tint>>(16-8*i))&255)/255)));
      continue;
    }
    depth[k]=at(2);
    rgb[k]=[0,1,2].map(i=>pane&&rgb[k] ? .62*at(3+i)+.38*rgb[k][i] : at(3+i));
  }
}
const pixels=[];
for(let y=0;y<h;y+=samples)for(let x=0;x<w;x+=samples){
  const sum=[0,0,0];
  let n=0;
  for(let j=0;j<samples;j++)for(let i=0;i<samples;i++){
    const c=rgb[(y+j)*w+x+i];
    if(!c)continue;
    for(let k=0;k<3;k++)sum[k]+=c[k];
    n++;
  }
  pixels.push(n>=samples*samples/2?sum.map(c=>Math.round(c/n)):null);
}
// Keep the existing card palette for wheel-only changes so unrelated
// pixels stay identical. Use --refit --write for a new paint scheme.
const colors=source.match(/const miniPalette=\[([^\]]+)\]/)?.[1].match(/0x[0-9a-f]{6}/gi);
const refit=!!paint||process.argv.includes('--refit')||colors?.length!==alphabet.length;
const palette=refit?[pixels.find(Boolean)]:colors.map(c=>[c>>>16,(c>>>8)&255,c&255]);
const distance=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
const errors=pixels.map(p=>p?Infinity:0),ids=[];
for(let i=0;i<alphabet.length;i++){
  let worst=0;
  pixels.forEach((p,k)=>{
    if(!p)return;
    const d=distance(p,palette[i]);
    if(d<errors[k]){errors[k]=d;ids[k]=i;}
    if(errors[k]>errors[worst])worst=k;
  });
  if(refit && i+1<alphabet.length)palette.push(pixels[worst]);
}
const rows=Array.from({length:64},(_,y)=>pixels.slice(y*96,y*96+96)
  .map((p,x)=>p?alphabet[ids[y*96+x]]:'.').join('').replace(/\.+$/,''));
const hex=palette.map(([r,g,b])=>'0x'+(r*65536+g*256+b).toString(16).padStart(6,'0'));
return {hex,rows};
}
const [{hex,rows},...variants]=factoryMini.map((p,i)=>render(i?p:null));
const data=[
  '  // BEGIN MINI CARD (tools/vehicle-lab/mini-card.js)',
  "  const ink='"+alphabet+"';",
  '  const miniPalette=[',
  ...Array.from({length:8},(_,i)=>'    '+hex.slice(i*8,i*8+8).join(',')+','),
  '  ];',
  '  const miniPhoto=[',
  ...rows.map(r=>"    '"+r+"',"),
  '  ];',
  '  const miniVariants=[',
  ...variants.map(v=>'    {colors:['+v.hex.join(',')+'],rows:'+JSON.stringify(v.rows)+'},'),
  '  ];',
  '  // END MINI CARD'
].join('\n');
const pattern=/  \/\/ BEGIN MINI CARD[^]*?  \/\/ END MINI CARD/;
assert(pattern.test(source));
if(process.argv.includes('--write'))fs.writeFileSync(file,source.replace(pattern,data));
else assert.equal(source.match(pattern)[0],data,'Mini photo is out of date');
console.log('Mini card matches the bundled vehicle');
