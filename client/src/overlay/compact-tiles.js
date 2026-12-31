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
    0xffffff,0x070a0d,0xfc9a1b,0x63829f,0x9c2631,0xef99a2,0x1e7141,0xffff90,
    0xa69149,0xabc2d6,0xdee345,0x503016,0x665a5b,0xe5616f,0x5dab61,0xa9a694,
    0x1d2e40,0xb9681c,0xf6c7cc,0x7b6722,0xac5457,0xd9c67f,0x304f6c,0x887e72,
    0xcdb13a,0xd4e9ed,0x4a662b,0xb97b77,0x7aae90,0x35915c,0xffcf99,0xcbb5b0,
    0x4f6d7c,0x8ea5b7,0x473547,0x722029,0xa2ce9f,0xdbe3c2,0x13502d,0x9c6d37,
    0xc5af66,0x794342,0x446d57,0xa7aa2d,0x0d2c1f,0x679279,0x847d4f,0xa69d6a,
    0x8e9093,0x5c914a,0xac481c,0xebec27,0xc7d2d9,0x35332b,0x7db671,0xe39b42,
    0xbbd6b1,0xc1928b,0x6c6f71,0xa43d44,0xacb0b1,0xf1efe9,0x275243,0x726944,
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
    '...............................000000000000000000000000000000000000000000000000ZU',
    '...............................JAAQ0000000000000000000000000000000000000ZQYMW+CCC',
    '..............................G8++C6JAp00000000000000000000000000ZQYMW+IIggggmgIC',
    '..............................HBQQMG+C6tJUZ0000000000000000pYfWG+IIIgggmmwwwwwwgCC',
    '.............................+afYYvQpfW++C6sQ00000000QYMW+IIIIg+Ig3wm+mmmmmmmwwmICL',
    '.............................+wxQQMMQnMZpYWG+GJssJGRIIIgmm+gggg+IIwmw++mmmmmmmmmICGRqq',
    '..........................6.+mmm3wxQQZnMWuMBPItt6CRgmm+mmmggggg+IIwmm+mmmmmmmmmmgCCRRRRRy',
    '.........................6t6+mmw3mmmw3Y9Quf7H+tt6Iymmm++mmmm+mmmgIwmmgmwm++mmmmmmICRRRWWW',
    '.........................C6gmmm3wmmmmmmmwMYaq6t66Iymmm+mmcmmymmmgImmmgmmmmmm+++mmIC..IRI',
    '..........................gmmmm3mmmmmmmmmmmmItt66gmmmmmmyymyymmmgImmmggmmmmmmmmm+gCC',
    '..........................gmmmwwwwwmmmmmmmmm+tt6Cgmmmm++cymcmmmmgIgmm+gmmmmmmmmmmgCC',
    '.........................Immmmmmmwwwwwwmmmm+6t66Igmmmmg+cmmcmmmmgIg+mmgmmmmmmmgggICC',
    '.........................+ggg+gg+mmmwwwwwwwItt66Immmm+gyymmymmmmg1gmggg+gggIIIICCCCCC',
    '.....................CCC6GJMygmmmmmmmmmwwwmCtt6Cgmmmmggmymyymmm+mIIgggIIIICCCCCC66CCC',
    '..................GSfUZBQQUQUG++gg+mgggmmw+6t66Cgm66+ggmmmmmmmgggICIICCCC6666CCCCCCCC+',
    '...............GJB0ZUYrVrn6Jnv5MGC++mmmmmmItt66Im+C6CgmmgggIIIIICCCCC6666CCCCCCCCCCCCG',
    '............6NU0ZUYvd5d5555Ut6tfYsYQMy+mmmItt6CIgggCIgIIIIICCCCC66CCCCqqCCCCCCCCCCCCCG',
    '........666NU0Zs6sVid5d5QssAQ000pZUAsN+++g+t66CIgIIIIICCCCC66CCCCCCqhOhhCCCC6tt666CCCR',
    '.......pW6S00At6666JfvssAZ00BAe666666666666666CCCCCCC666CCCCCC+GJGCjDjqqCCC6tttt6+CCCR',
    '.......pYqZZJttttttttAZ00BAet66666666666666666CC666CCCC+GWCCCCGWJCCCCCCCCC6eeet6I1III+',
    '......3QppZZCJNttttsZ00UNnGttt666tttttttt66666CCCC+qWnrrrnCCCCCC+CC+CCCCCCtttt+IIII11I',
    '.......YQxQZYWKx6tQ00BStttt666tttttttt6666CCCCCCCMkrVVvVrfCCCC+WnkrrVnCCC6ttt6IRcRRI1I',
    '.......xQ9xYQpQJCJZ0Aettt66tttttttt6666CCCCCCCCCCMrVYfMVvfCCCWVVvvvVvrGCCttt6gIyWLWRI1R',
    '.......MQYYYxYYQpUZUGJGtt6tttttt66666CCCCCCCCCCCCnfVVBV4XYCCYrvvVkrrrMCC6666CIRE-ajnI1I',
    '........xY9xYYxYYQpvxppGt6tttt6666CCCCCCCCCCCCCCCMV44vXVrYCJrBrkrVvfs+CC6666gIWKooofR1C',
    '.......2nQYYYYQxYYYpQppp+66tt66CCCCC6666CCCCCCCCCMXVkV4VvYCGnnWJJJGGCCCC6666IREHDHHly1I',
    '.......h-QY9YYYxYM9Q99ppf6666CCCC+ttt66666CCCCCCCMXvkr444YCC+WJJGCCCRCCC666CIcO8WLoly1I',
    '......McRQ9YY9YYx9YQMx9pQCCCCCCC6ttttt6CIIC+CCCCCMXk4k4B4fCCCCC++GJRzCCC666CIcTo88HvI1I',
    '.......GWc9Q9YQYYYxxYM99QCCCCCC6teet6III111ICCCCCMVXkr4B4YCC+WGJG+CCCCCC666CIcDo8olMI',
    '.......CGWWWvp9Y9YQMWMxYMIICCCCttttGIIIRRI11ICCCCMvvkvXXkYC++GCCCCCC66666C6C1RWoo8vR',
    '.......IGCCWWWYpQYYWCMxxRIC6CC6ttt6IIRcyyRI11ICCCMk4XBvrfJCCCCCC66666mwqqq6C1IyLvMR',
    '.....RRg+IICCWncYZQGCCqCC666C666ttCIIyWnncgI1IICCMvrMJGCCCCC666GJ+q33m+gRRI111IRyRR',
    '.....RRyIIggICCcWcWCCD2bC666C66666IIRE-KH-nI11ICC++CCCCC666GCWVrVqCggRR.......1RR',
    '.....RRyIIIIggICCcWcRjhbC666C6666CIRn88oD8LyI1IICCCC666JsfVfqnWcRRI',
    '.......RRRIIIgggICCWnnyRCCC6C6666IIW--D8oo8nI1C666+qyqVVrncyIRR',
    '........RRRRIIIgggIG+RcWcRC66666CIILooDL8OoMI1CC+krrFCcyRRI',
    '..........RRRRIIzRIcIICCR+666666CIIncHKGooEnI1CqqFFRIRI',
    '............RRRRzzgcIIICC66CCCC6CIILaooE-ovyI1IRRRI',
    '..............RRRRGyI1IIC6CCCCC6CIIL-Ko8olYIIR',
    '................RRcRIIIIC6CCCCCCC1Ic-o888QR1',
    '.................IRRRRRCC6CCCCCCC1IIcflvYRI',
    '....................RRRRRRCRRRRRI11IIRyyRR',
    '.......................RRRRRRII....11Ryy',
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
