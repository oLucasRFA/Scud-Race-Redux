'use strict';
// Model 3 layer 0 uses two tile names per word, high half first, and
// 8-bit pixels. Banks 28..2b are unused by the pinned selection screens.
// Install art in the renderer's tile RAM and restore it from the cabinet
// when the page changes. Never modify the ROM or the shared tile source.
(function(root){
  const base=0x2800, patterns=base*64, palette=0x100000+base*4, names=0xf8000;
  const glyphs={
    A:'0e11111f111111',B:'1e11111e11111e',C:'0f10101010100f',D:'1e11111111111e',
    E:'1f10101e10101f',F:'1f10101e101010',G:'0f10101711110f',H:'1111111f111111',
    I:'1f04040404041f',K:'11121418141211',L:'1010101010101f',M:'111b1515111111',
    N:'11191915131311',O:'0e11111111110e',P:'1e11111e101010',R:'1e11111e141211',
    S:'0f10100e01011e',T:'1f040404040404',U:'1111111111110e',W:'11111115151b11',
    Y:'11110a04040404','3':'1e01010e01011e','6':'0e10101e11110e','9':'0e11110f01010e'
  };
  // Artwork is generated once, at the arcade's own pixel resolution.
  const colors=[null,0x080c14,0xf8f8f8,0xff2211,0xffbc26,0x08332a,0x005640,
    0x05775a,0x153048,0x29445c,0x94a8b4,0xced6dc,0x29303c,0x7a0010,0x061d17];
  for(let i=0;i<24;i++)colors.push((92+i*6)*0x010101);
  const banks=new Uint32Array(1024);
  for(let i=0;i<banks.length;i++){
    const c=colors[i&255];
    banks[i]=c==null?0x8000:((c>>19)&31)|((c>>6)&992)|((c<<7)&31744);
  }
  const dim=banks.map((v,i)=>i<256 && !(v&0x8000)?(v&0x7bde)>>>1:v);
  const art=new Uint8Array(1024*64);
  function sprite(first,w,h,paint){
    const data=new Uint8Array(w*h);
    function rect(x,y,width,height,c){
      for(let j=y;j<y+height;j++)data.fill(c,j*w+x,j*w+x+width);
    }
    function text(word,y,scale,color,italic=false,width=scale){
      const x=Math.floor((w-(word.length*6-1)*width)/2);
      for(let k=0;k<word.length;k++){
        const glyph=glyphs[word[k]];
        if(!glyph)continue;
        for(let j=0;j<7;j++){
          const row=parseInt(glyph.slice(j*2,j*2+2),16);
          const skew=italic?Math.floor((6-j)*scale/3):0;
          for(let i=0;i<5;i++)if(row&(16>>i))rect(x+(k*6+i)*width+skew,y+j*scale,width,scale,color);
        }
      }
    }
    paint(rect,text);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const tile=first+(y>>3)*(w>>3)+(x>>3);
      art[tile*64+(y&7)*8+((x&7)^3)]=data[y*w+x];
    }
    return {first,w,h,data};
  }
  const cards=['MINI','SKYLINE','ELISE','M3'].map((label,i)=>sprite(i*252,112,144,(box,text)=>{
    box(0,0,112,136,1);
    box(1,1,110,134,i?9:11);
    for(let j=0;j<22;j++)box(2,2+j,108,1,15+(i?10-(j>>1):23-j));
    text(label,7,2,1,true);
    text(label,5,2,i?10:2,true);
    box(2,24,108,110,i?1:14);
    for(let j=0;j<102;j++)box(4,28+j,104,1,i?(j<48?8:12):j<48?6:5);
    for(let j=0;j<2;j++)for(let k=0;k<26;k++)if((j+k)%2===0)box(4+k*4,122+j*4,4,4,i?9:7);
    if(!i){
      box(9,51,94,54,1);
      box(10,50,92,52,2);
      box(12,52,88,48,7);
      for(const x of [47,59])box(x,52,6,48,2);
      box(34,66,44,21,5);
      text('96',69,2,2,true);
      text('COOPER S GT',110,1,2,true);
    }else{
      box(46,61,20,18,10);box(50,65,12,14,12);box(42,74,28,19,10);
      box(53,78,6,6,1);box(55,83,2,6,1);
    }
    box(0,136,112,8,1);
    text(i?'LOCKED':'HIGH GRIP',136,1,i?10:2,false,2);
  }));
  const arrows=[0,1].map(reverse=>sprite(1008+reverse*8,16,32,box=>{
    for(let y=1;y<31;y++){
      const x=Math.floor(Math.min(y,31-y)*.66);
      const left=reverse?10-x:x;
      box(left,y,6,1,13);
      box(left+1,y,4,1,3);
      box(left+1,y,1,1,2);
    }
  }));
  // The factory photos have a trailing partial tile. Erase the entire
  // original row before inserting our tile-aligned replacements.
  const empty={w:8,h:144,data:new Uint8Array(8*144)};
  function layout(state,place){
    if(state==='arrow')place(arrows[0],60,15);
    if(state==='summary'){place(empty,37,4);place(cards[0],38,4);}
    if(state==='page'||state==='confirmed'){
      cards.forEach((card,i)=>{place(empty,1+i*15,8);place(card,2+i*15,8);});
      if(state==='page')place(arrows[1],0,15);
    }
  }
  function install(renderer,h,u,state){
    const previous=renderer.compactTiles;
    if(!state&&!previous)return;
    const q=renderer.device.queue;
    if(!renderer.gpuTilegen){
      if(!u[9])return;
      const front=new Uint32Array(h.buffer,u[9],496*384).slice();
      if(state==='summary' && !front.subarray(36*496+304,36*496+416).some(c=>c>>>24))state='';
      layout(state,(s,x,y)=>{
        for(let j=0;j<s.h;j++)for(let i=0;i<s.w;i++){
          const c=colors[s.data[j*s.w+i]];
          if(c!=null || s===empty)front[(8*y+j)*496+8*x+i]=c==null?0:0xff000000|c;
        }
      });
      q.writeTexture({texture:renderer.front},front,{bytesPerRow:496*4},[496,384]);
    }else{
      if(!u[26]||!u[28])return;
      const tile=renderer.tileMemory, origin=u[26];
      const map=new Uint32Array(h.buffer,origin+names,32*26).slice();
      // Summary art appears a field after the state change and clears
      // before the grid. Only cover a real card in layer zero.
      if(state==='summary' && map[4*32+19]!==0x31003101)state='';
      if(state){
        const flash=state==='confirmed' && (map[10*32+5]&0x20000000)===0;
        layout(state,(s,x,y)=>{
          for(let j=0;j<s.h/8;j++)for(let i=0;i<s.w/8;i++){
            const k=(y+j)*32+((x+i)>>1),shift=(x+i)&1?0:16;
            const id=s===empty?0x20:base+s.first+j*s.w/8+i;
            map[k]=(map[k]&~(65535<<shift))|(id<<shift);
          }
        });
        q.writeBuffer(tile,patterns,art);
        q.writeBuffer(tile,palette,flash?dim:banks);
      }else{
        q.writeBuffer(tile,patterns,h.buffer,origin+patterns,art.byteLength);
        q.writeBuffer(tile,palette,h.buffer,origin+palette,banks.byteLength);
      }
      q.writeBuffer(tile,names,map);
      renderer.tilePending=true;
    }
    renderer.compactTiles=state;
  }
  if(typeof module==='object')module.exports=install;
  else root.installCompactTiles=install;
})(globalThis);
