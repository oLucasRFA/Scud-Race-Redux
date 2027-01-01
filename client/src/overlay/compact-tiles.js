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
    '0':'0e11131519110e','1':'040c040404040e','2':'0e11010204081f',
    '4':'02060a121f0202','5':'1f10101e01011e','7':'1f010204080808','8':'0e11110e11110e',
    Y:'11110a04040404','3':'1e01010e01011e','6':'0e10101e11110e','9':'0e11110f01010e'
  };
  // Artwork is generated once, at the arcade's own pixel resolution.
  const colors=[null,0x080c14,0xf8f8f8,0xff2211,0xffbc26,0x08332a,0x005640,
    0x05775a,0x153048,0x29445c,0x94a8b4,0xced6dc,0x29303c,0x7a0010,0x061d17];
  for(let i=0;i<24;i++)colors.push((92+i*6)*0x010101);
  // BEGIN MINI CARD (tools/vehicle-lab/mini-card.js)
  const ink='0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+-';
  const miniPalette=[
    0xffffff,0x070a0d,0xfc9a1b,0x63829f,0x9f242f,0xf39aa2,0x1e7141,0x928c36,
    0xfcfc92,0xabc2d6,0xebec2b,0x503016,0xb8777a,0x5dab61,0x65435a,0x9fc191,
    0x1d2e40,0xd36b13,0xdbe3c2,0xc1ac5d,0x395a7a,0x536d2d,0xea606d,0xac4d52,
    0x857067,0x8ea5b7,0xc39430,0x477e5c,0xffcc91,0xc8ddf1,0x899881,0xc49c9b,
    0x9a641f,0x3c4e46,0xc8c9a1,0x7a3929,0xebe555,0x5e6e7a,0x13502d,0x75693e,
    0x9d9361,0xa7aa25,0x0d2c1f,0xeaeaea,0x244565,0x7db671,0xc7bb7d,0x679279,
    0xb3b3b3,0x855353,0xad977f,0xed7984,0x3f2732,0x5c914a,0xf5b3b8,0x82b296,
    0x5b4e25,0xc9c9cb,0x3f9c66,0x64222e,0x4e5b5d,0xb7652c,0x304726,0x9b9e9c,
  ];
  const miniPhoto=[
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '.............................................................00000',
    '..................................................0000000000000000000000',
    '...........................................000000000000000000000000000000000',
    '.....................................000000000000000000000000000000000000000000',
    '.................................00000000000000000000000000000000000000000000000',
    '...............................000000000000000000000000000000000000000000000000HV',
    '...............................LMMV0000000000000000000000000000000000000HVMuBxCCC',
    '..............................rExCC6LTH00000000000000000000000000HVMuBxGGgggIIgGC',
    '..............................7iVV-YCC66LMH0000000000000000HM-BxxGGGgggIYBBBBYkgCC',
    '.............................CA--uVHH-BxxC6Ti00000000VMuBxGGGGgxGg3BkxIIIIIIIkkYGCE',
    '.............................gkpVMuuHuoHHMBYx6LTuLr+GGGgYIIIIIgIGGBIkxIkkIIIIIIIGCrQUU',
    '..........................6.gIkk3BpVVH--BsuMaGWr6CQgIIIIIkIIIIgIGGBIIxkIIkkkkIIIgCCQQQQQY',
    '.........................666Ikkk3kkkk3MMVsO8FCWr6GQIIIIIIIIIIIIIgGkIIgIkIIIIIIkkIGCgQQoBB',
    '.........................C6gIkk3kkkkkkkkBpMAU6W66GYIIIIkIeIIYIIIgGYIIgIIkkIIIIIIIGC..GQG',
    '..........................gIkkk3kkkkkkkkkkkkGWW66gIIIIkkYeIeeIIIgGxIIgIIIkkIIIIIIgCC',
    '..........................gIkkBkkkkkkkkkkkkICWr6CgIIIIIIexIeIIIIgGgIIIgIIIIkIIIIIgCC',
    '.........................GIkkkkkkkkkkkkkkkkx6W66GgIIIIIIeIIeIIIIIGgIIIgIIIIIIIgggGCC',
    '.........................xgggIggIkkkkkkkkkkGWW66GIIIIIIxeIxeIIIII1gIIIgIgggGGGGCCCCCC',
    '.....................CCC6rLuxgkkkkkkkkkkkkkCWr6CgkIIIIIIxIxxIIIIkGGgggGGGGCCCCCC66CCC',
    '..................lu-MHiiVMVMrCxggIIggIIkkI6W66CgI66xgIIIIIIIIgggGCGGCCCC6666CCCCCCCCx',
    '...............6Li0HVMvOvo6ruymOrCgIkkkkkkGWW66GIgC6CgIIIggGGGGGCCCCC6666CCCCCCCCCCCCY',
    '............6rV0HVMVmPPPS55-r6L--TMVuxIIkkGWr6CGgggCGgGGGGGCCCCC66CCCC+UCCCCCCCCCCCCCY',
    '........666RV0HT6TmSP5mPVuTfi000HHMffr6xxgCW66CGgGGGGGCCCCC66CCCCCCUw4ZZCCCC6r6666CCC+',
    '.......HB6J00fr6666LcvuTMH00ifd666666666666666CCCCCCC666CCCCCCCrLrCUwDl+CCC6WWWW66CCCg',
    '.......tMlHHLrrrr666rTH00ifdr66666666666666666CC666CCCCCCCCCCCxrLCCCCCCCCC6WWWW6G1GGGx',
    '......3ttHHHCLRWWrrTH00yRur66r6666666rrr666666CCCCYYoCCCCCCCCCCCCCxxCCCCCCWWWW6GGGG11G',
    '.......pVpVHMBop6Wi00iJWWrr666rrrrrrrr6666CCCCCCCucncCCCCCCCCCCCCCccvoCCC6WWW6GQxxQG1G',
    '.......pVM-pVHVLCLH0fdWW666Wrrrrrr66666CCCCCCCCCCucOvCCCCCCCCCCCCC-vvcrCCrrr6GGxooYxG1g',
    '.......-VMpM-MMtHVHyrLxr666WWrr666666CCCCCCCCCCCCuOcECCCCCCCCCCCC6ocnuCC6666CGgEx7bxG1G',
    '........-MMpMMpMMVHy-HHYr66WWr6666CCCCCCCCCCCCCCCuc44CCCCCCCCCCCCx--u6CC6666gGBDD7DUg1C',
    '.......2oVMpMMVpMMMHtHtHx66Wr66CCCCC6666CCCCCCCCCu4y4CCCCCCCCCCCC6rrCCCC6666GgED7q7Ux1G',
    '.......ZDVpMpMMpM-9V99tH-6666CCCC6rr666666CCCCCCCu4V4CCCCCCCCCCCCCCC++CC666CGY4DBqDUg1G',
    '......uY+VMMM9pMp9MV3p9tVCCCCCCC6WWWWr6CGGC6CCCCCu4n4+CCCCCCCCCCC6B+XCCC666CGYZqqqwxG1G',
    '.......xBYVVVMVMMMp-pp99VCCCCCC6WWWW6GGG111GCCCCCucnn+CCCCCCCCCCCCCCCCCC666CGYDD77QxG',
    '.......+YBBBVHMp9MVuB-pp-GGCCCCWWWWrGGGggG11GCCCCuvV4xCCCCCCCCCCCCCC66666C6C1gDDQDYg',
    '.......GxC+BBBMHVpMBCu--xGC6CC6rWW6GGQYxxQG11GCCCu44nLCCCCCCCCCC6666rkkxll6C1GxDYYg',
    '.....QQgxGGCCBLYMHVYCCU+C666C66666CGGxYooYgG1GGCCuyc-rCCCCCC6666rCluBIIgGGG111GQx+',
    '.....QQxGGggGCCYoYBCC72UC666C66666GGgODU7bYG11GCCx6CCCCC6666C+llElgggGG.......1GG',
    '.....QQxGGGGggGCCYBY+whbC666C6666CGguDDDwzUxG1GGCCCC666r6llll+C+gGG',
    '.......QQgGGGgggGCCBooxQ+CC6C6666GGYDU777qUxG1C6666xxlOOO+C+GGG',
    '........QQQQGGGgggGrC+YBYQC66666CGGEqwEEqzbYG1CC+cncz+oY+GG',
    '..........QQQgGG4QGYGGCC+C666666CGGBx7D7qqUxG1+lUNXQGGG',
    '............QQQgXX+YGGGCC66CCCC6CGgowqjqDbYgG1GGGGG',
    '..............QQQQxxG1GGC6CCCCC6CGGoDDq7wUYG.G',
    '................QQYGGGGGC6CCCCCCC1GYUDUQDYg',
    '.................GQQQgGCC6CCCCCCC11GYDUeYgG',
    '....................QQQQg+C++gQ+G11GGgxxQ+',
    '.......................QQQQQGGG....11QxQ',
    '',
    '',
    '',
    '',
    '',
  ];
  // END MINI CARD
  const spot=colors.length;
  for(let k=0;k<56;k++)colors.push(0x020718+k*0x010102+Math.round(k*.62)*0x100);
  const photo=colors.length;
  colors.push(...miniPalette);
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
    function text(word,y,scale,color,italic=false,width=scale,center=w/2){
      const x=Math.floor(center-(word.length*6-1)*width/2);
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
    if(!i){
      text('MINI',4,1,1,true,2,36);
      text('COOPER S GT',14,1,1,true,1,36);
      text('96',4,3,1,true,3,88);
      text('96',2,3,2,true,3,87);
      // A blue spotlight and long contact shadow like the factory cards.
      for(let y=24;y<135;y++)for(let x=2;x<110;x++){
        const falloff=Math.hypot(x-49,y-77)*.83;
        const shadow=Math.hypot((x-55)*.19,y-98+(x-55)*.24);
        const light=Math.max(0,55-falloff)*Math.min(1,(shadow/12)**2);
        box(x,y,1,1,spot+Math.round(light));
      }
      miniPhoto.forEach((row,y)=>{
        for(let x=0;x<row.length;x++){
          const index=ink.indexOf(row[x]);
          if(index>=0)box(x+8,y+46,1,1,photo+index);
        }
      });
    }else{
      text(label,7,2,1,true);
      text(label,5,2,10,true);
      box(2,24,108,110,1);
      for(let j=0;j<102;j++)box(4,28+j,104,1,j<48?8:12);
      for(let j=0;j<2;j++)for(let k=0;k<26;k++)if((j+k)%2===0)box(4+k*4,122+j*4,4,4,9);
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
  // The 496-wide cabinet uses 2x2 tile digits in the transmission
  // chooser. Only replace the two exact donor values while visible.
  function speeds(){
    const p=root.ReduxVehicles.resolve('mini-cooper-s-gt').physics;
    // Displayed road speed calibrated against the live arcade HUD.
    return [p.automatic,p.manual].map(step=>String(Math.round(step*207.36)));
  }
  // Software tilegen has already rasterized the tile layer. Test for
  // two matching leading threes and a distinct last digit on each side
  // before drawing over the two numbers, never the transitioning cards.
  function softwareSpeeds(front){
    function same(a,b){
      let ink=false;
      for(let j=184;j<200;j++)for(let k=0;k<16;k++){
        const row=j*496+k;
        if(front[row+a]!==front[row+b])return false;
        if(front[row+a]>>>24)ink=true;
      }
      return ink;
    }
    if(!same(136,152)||!same(136,376)||!same(392,408)||same(136,168))return;
    speeds().forEach((digits,i)=>{
      const start=i?376:136;
      for(let y=0;y<16;y++)for(let x=0;x<48;x++){
        const row=parseInt(glyphs[digits[x>>4]].slice((y>>1)*2,(y>>1)*2+2),16);
        const bit=Math.floor((x%16)/3);
        const lit=bit<5 && (row&(16>>bit));
        front[(184+y)*496+start+x]=lit?(y<5?0xff88bbff:y<9?0xffffffff:0xffffb72a):0xff081020;
      }
    });
  }
  function patchDigits(map,x,old,value){
    for(let row=0;row<2;row++)for(let i=0;i<6;i++){
      const index=(23+row)*32+((x+i)>>1),shift=(x+i)&1?0:16;
      if(((map[index]>>>shift)&65535)!==0x300+4*old[i>>1]+2*row+(i&1))return;
    }
    for(let row=0;row<2;row++)for(let i=0;i<6;i++){
      const index=(23+row)*32+((x+i)>>1),shift=(x+i)&1?0:16;
      const id=0x300+4*value[i>>1]+2*row+(i&1);
      map[index]=(map[index]&~(65535<<shift))|(id<<shift);
    }
  }
  function install(renderer,h,u,state){
    const previous=renderer.compactTiles;
    if(!state&&!previous)return;
    const q=renderer.device.queue;
    if(!renderer.gpuTilegen){
      if(!u[9])return;
      const front=new Uint32Array(h.buffer,u[9],496*384).slice();
      if(state==='summary' && !front.subarray(36*496+304,36*496+416).some(c=>c>>>24))state='gears';
      if(state==='gears'||state==='summary')softwareSpeeds(front);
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
      if(state==='summary' && map[4*32+19]!==0x31003101)state='gears';
      if(state==='gears'){
        const [at,mt]=speeds();
        patchDigits(map,17,'337',at);
        patchDigits(map,47,'344',mt);
      }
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
