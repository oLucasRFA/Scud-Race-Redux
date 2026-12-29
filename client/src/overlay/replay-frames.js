'use strict';
// A replay consumes the cabinet inputs exactly once. Retain the presentation
// packets, never rewind shared WASM memory while its other threads are live.
// The layout below is WebFrame in the pinned webgpu-renderer.js.
(function(root) {
  const PAGE=4096, WORDS=44;
  // Immutable page versions. Copy the dirty bitmap BEFORE upload clears it.
  // Adjacent changes share a single Blob, including the initial full sheet.
  class Surface {
    constructor(count, upload) {
      this.pages=Array.from({length:count},()=>[]);
      this.upload=upload;
    }
    capture(n,h,ptr,bits) {
      if (!ptr) return;
      for (let i=0;i<this.pages.length;) {
        const dirty=j=>!bits || (bits[j>>5] & (1<<(j&31)));
        if (!dirty(i)) { i++; continue; }
        const first=i++;
        while (i<this.pages.length && dirty(i)) i++;
        const block={n,first,data:new Blob([h.slice(ptr+first*PAGE,ptr+i*PAGE)])};
        this.onblock?.(block);
        if (!this.live) this.add(block);
      }
    }
    add(block) {
      const end=block.first+(block.length??block.data.size)/PAGE;
      for (let j=block.first;j<end;j++) {
        this.pages[j].push(block);
      }
    }
    version(page,n) {
      let lo=0, hi=page.length;
      while (lo<hi) {
        const mid=(lo+hi)>>>1;
        if (page[mid].n<=n) lo=mid+1;
        else hi=mid;
      }
      return page[lo-1];
    }
    async diff(from,to) {
      const writes=[];
      for (let i=0;i<this.pages.length;) {
        const page=this.pages[i], block=this.version(page,to);
        if (!block || block===this.version(page,from)) { i++; continue; }
        const first=i++;
        while (i<this.pages.length && this.version(this.pages[i],to)===block) i++;
        const offset=block.offset||0;
        const data=block.batch||block.data;
        const start=offset+(first-block.first)*PAGE, end=offset+(i-block.first)*PAGE;
        if (data instanceof Uint8Array) writes.push(()=>this.upload(first,data.subarray(start,end)));
        else writes.push(data.slice(start,end).arrayBuffer().then(bytes=>()=>this.upload(first,bytes)));
      }
      return Promise.all(writes);
    }
  }

  // A frame is self-contained. Split the 20-word CPU vertex into groups
  // that repeat independently (position, normal, UV, material, previous
  // position, LOD). Never convert float bits to JS numbers as floats.
  const GROUPS=[0,3,6,8,15,18,20], PACKED=0x32525253;
  // Gather the same byte of every value before DEFLATE. The high bytes
  // of matrix entries and model indices often form long identical runs.
  function shuffle(src,at,stride,count,out,offset) {
    for (let col=0;col<stride;col++) {
      let i=at+col;
      for (let j=0;j<count;j++,i+=stride) out[offset++]=src[i];
    }
    return offset;
  }
  function unshuffle(src,offset,out,at,stride,count) {
    for (let col=0;col<stride;col++) {
      let i=at+col;
      for (let j=0;j<count;j++,i+=stride) out[i]=src[offset++];
    }
    return offset;
  }
  // Keep repeated basis matrices and material words together. Translations
  // vary per instance and benefit from the byte planes used by the vertices.
  function instances(words,at,bytes,offset,rows,decode) {
    const dst=new Uint32Array(bytes.buffer,offset,rows*17);
    let i=0;
    for (let col=0;col<20;col++) {
      if (col>=9 && col<12) continue;
      for (let row=0,j=at+col;row<rows;row++,j+=20) {
        if (decode) words[j]=dst[i++];
        else dst[i++]=words[j];
      }
    }
    let k=offset+rows*68;
    const raw=new Uint8Array(words.buffer);
    for (let col=36;col<48;col++) {
      for (let row=0,j=at*4+col;row<rows;row++,j+=80) {
        if (decode) raw[j]=bytes[k++];
        else bytes[k++]=raw[j];
      }
    }
    return k;
  }
  // Predict the next consecutive vertex and instance. Zigzag the signed
  // residuals in 32 bits, including the CPU reference sentinel 0xffffffff.
  function residual(value) { return (value<<1)^(value>>31); }
  function signed(value) { return (value>>>1)^-(value&1); }
  function filterScene(buffer) {
    const words=new Uint32Array(buffer), bytes=new Uint8Array(buffer), rows=words[1];
    if (!words[29] || rows>65535) return bytes;
    const groups=GROUPS.length-1;
    const out=new Uint8Array(bytes.length+groups*(4+2*rows));
    out.set(bytes.subarray(0,WORDS*4));
    const header=new Uint32Array(out.buffer,0,WORDS+groups);
    // Slots 3 and 4 (viewports) are cleared by scene() before compression.
    header[3]=PACKED;
    header[4]=bytes.length;
    const mask=(1<<Math.ceil(Math.log2(Math.max(2,rows*2))))-1;
    const table=new Uint32Array(mask+1), dict=new Uint32Array(rows*7);
    let ids=header.byteLength, at=ids+groups*2*rows;
    for (let g=0;g<groups;g++) {
      const width=GROUPS[g+1]-GROUPS[g];
      let used=0, last=0;
      table.fill(0);
      for (let row=0,i=WORDS+GROUPS[g];row<rows;row++,i+=20) {
        let hash=0;
        for (let k=0;k<width;k++) hash=Math.imul(hash^words[i+k],0x9e3779b1);
        let slot=(hash^(hash>>>16))&mask;
        // Check every word on a hit, including signed zeros and NaN payloads.
        while (table[slot]) {
          let k=0, base=(table[slot]-1)*width;
          while (k<width && dict[base+k]===words[i+k]) k++;
          if (k===width) break;
          slot=(slot+1)&mask;
        }
        if (!table[slot]) {
          for (let k=0;k<width;k++) dict[used*width+k]=words[i+k];
          table[slot]=++used;
        }
        const delta=table[slot]-last;
        out[ids+row]=delta;
        out[ids+rows+row]=delta>>>8;
        last=table[slot];
      }
      ids+=rows*2;
      header[WORDS+g]=used;
      at=shuffle(new Uint8Array(dict.buffer),0,width*4,used,out,at);
    }
    at=instances(words,words[33]/4,out,at,words[32],false);
    out.set(bytes.subarray(words[35],words[31]),at);
    at+=words[34]*4;
    const runs=words.slice(words[31]/4);
    for (let i=runs.length-3;i>=3;i-=3) {
      runs[i]=residual(runs[i]-runs[i-3]-runs[i-1]);
      runs[i+1]=residual(runs[i+1]-runs[i-2]-1);
    }
    at=shuffle(new Uint8Array(runs.buffer),0,12,runs.length/3,out,at);
    return out.subarray(0,at);
  }
  function unfilterScene(buffer) {
    const header=new Uint32Array(buffer,0,WORDS);
    if (header[3]!==PACKED) return buffer; // raw fallback or an older cache
    const src=new Uint8Array(buffer), rows=header[1], size=header[4];
    const counts=new Uint32Array(buffer,WORDS*4,GROUPS.length-1);
    let ids=WORDS*4+counts.byteLength, at=ids+counts.length*2*rows;
    if (rows>65535 || header[33]!==WORDS*4+rows*80 || header[35]!==header[33]+header[32]*80 ||
        header[31]!==header[35]+header[34]*4 || size<header[31] || (size-header[31])%12 ||
        size-header[33]>src.length-at) throw Error('Invalid replay geometry');
    const bytes=new Uint8Array(size), words=new Uint32Array(bytes.buffer);
    words.set(header);
    words[3]=words[4]=0;
    const dict=new Uint32Array(rows*7), data=new Uint8Array(dict.buffer);
    for (let g=0;g<counts.length;g++) {
      const width=GROUPS[g+1]-GROUPS[g];
      if (counts[g]>rows) throw Error('Invalid replay dictionary');
      at=unshuffle(src,at,data,0,width*4,counts[g]);
      let id=0;
      for (let row=0,i=WORDS+GROUPS[g];row<rows;row++,i+=20) {
        id=(id+src[ids+row]+(src[ids+rows+row]<<8))&65535;
        if (!id || id>counts[g]) throw Error('Invalid replay index');
        for (let k=0;k<width;k++) words[i+k]=dict[(id-1)*width+k];
      }
      ids+=rows*2;
    }
    if (at+size-header[33]!==src.length) throw Error('Truncated replay geometry');
    at=instances(words,header[33]/4,src,at,header[32],true);
    bytes.set(src.subarray(at,at+header[34]*4),header[35]);
    unshuffle(src,at+header[34]*4,bytes,header[31],12,(size-header[31])/12);
    for (let i=header[31]/4+3;i<words.length;i+=3) {
      words[i]=signed(words[i])+words[i-3]+words[i-1];
      words[i+1]=signed(words[i+1])+words[i-2]+1;
    }
    return bytes.buffer;
  }

  // Linked opponents switch to a box at distance. Borrow the rigid body
  // and wheels of a closer instance of the same arcade model. Only work on
  // the display copy, never the running cabinet or the portable input tape.
  function detail(h,u,vp,targets,types,bank,rescue=[],paints) {
    if(!targets || !u[29] || !u[32])return;
    if(bank.generation!==u[38]) {bank.clear();bank.generation=u[38];}
    const words=new Uint32Array(h.buffer,u[33],u[32]*20);
    const poses=new Float32Array(h.buffer,u[33],words.length);
    const refs=new Uint32Array(h.buffer,u[31],u[30]*2);
    const colours=new Uint32Array(h.buffer,u[35],u[34]);
    // A linked race puts its arrows and numbers in a separate world
    // viewport. Only suppress a complete list of 21 + 6 vertex pairs.
    // Replace them on screen so switching cameras also works while paused.
    const total=vp[53], start=vp[52];
    if(vp[5] && !vp[7] && !vp[55] && total>0 && total%27===0 &&
       total<=27*(targets.length-1) && start+total<=u[30]){
      let markers=true;
      for(let i=start;i<start+total;i+=27){
        const arrow=refs[2*i+1];
        if(arrow+1>=u[32]){markers=false;break;}
        for(let j=0;j<27;j++)if(refs[2*(i+j)+1]!==arrow+Number(j>=21))markers=false;
      }
      if(markers)vp[53]=0;
    }
    const cars=[],missing=[];
    const track=root.ScudGhostTrack;
    let world=-1;
    for(let o=0;o<vp.length;o+=56){
      if(vp[o+5] && !vp[o+7] && vp[o+53] && (world<0 || vp[o+53]>vp[world+53]))world=o;
    }
    for(let id=0;id<targets.length;id++){
      if(!targets[id])continue;
      const target=targets[id],type=types[id];
      const rigid=target.length>=13;
      // Guest types 12..15 are F40, Porsche, McLaren and Viper.
      // The recording cabinet uses its own selection IDs 4..7.
      if(type>=4 && type<=7){
        // Race body sections share the local driver's origin. Paint-specific
        // showroom layout checks can reject a perfectly visible link car.
        let sections=0;
        for(let j=0;j<poses.length && sections<2;j+=20){
          if(Math.abs(poses[j+9]-target[0])<.25 && Math.abs(poses[j+10]-target[1])<.25 &&
             Math.abs(poses[j+11]-target[2])<.25)sections++;
        }
        if(rigid && sections<2 && root.ScudAPPaint?.vehicleBase(words,type-4)===-1)
          rescue.push({id,model:type-4});
        continue;
      }
      if(type<12 || type>15)continue;
      const x=target[0]+.65*(target[7]??0),y=target[1]+.65*(target[8]??1),z=target[2]+.65*(target[9]??0);
      let best=.13,body=-1;
      for(let j=0;j<poses.length;j+=20){
        if(Math.abs(poses[j+9]-x)>.4 || Math.abs(poses[j+11]-z)>.4)continue;
        const d=(poses[j+9]-x)**2+(poses[j+10]-y)**2+(poses[j+11]-z)**2;
        if(d<best){best=d;body=j/20;}
      }
      if(body>=0){
        if(!cars.some(c=>c.body===body))cars.push({body,type,id});
      }else if(rigid && world>=0){
        // No submitted mesh, not even a box. The simulation still provides
        // the driver's chassis pose, whose origin is below the remote shell.
        missing.push({body:-1,type,id,view:world,pose:[...target.slice(4,13),x,y,z]});
      }
    }
    if(!cars.length && !missing.length)return;
    const counts=new Uint32Array(u[32]),first=new Uint32Array(u[32]);
    for(let i=1;i<refs.length;i+=2){
      const j=refs[i];
      if(j<counts.length && !counts[j]++)first[j]=i>>1;
    }
    const edits=missing;
    for(const car of cars){
      const {body,type}=car;
      const at=first[body];
      for(let o=0;o<vp.length;o+=56){
        if(vp[o+5] && !vp[o+7] && at>=vp[o+52] && at<vp[o+52]+vp[o+53]){car.view=o;break;}
      }
      if(car.view===undefined)continue;
      if(counts[body]===96){
        // Only replace a contiguous opaque run. A split draw could otherwise
        // take unrelated scenery or transparent faces with it.
        if(at+96<=vp[car.view+52]+vp[car.view+53]){
          let end=at;
          while(end<at+96 && refs[end*2+1]===body)end++;
          if(end===at+96)edits.push(car);
        }
        continue;
      }
      if(counts[body]<900 || body+4>=u[32])continue;
      const key=type*16+car.id;
      if((bank.get(key)?.quality||0)>=counts[body])continue;
      const wheels=counts.subarray(body+1,body+5);
      if(!wheels.every(n=>n===wheels[0] && n>=120 && n<=240))continue;
      const base=body*20,relative=[];
      for(let j=1;j<=4;j++)relative.push(track.transform(poses.subarray(base),poses.subarray(base+j*20),[],true));
      if(!relative.every(m=>Math.abs(Math.abs(m[9])-.75)<.25 && Math.abs(m[11])<2))continue;
      // Lamps, grille and interior precede the shell in the same model.
      // Follow contiguous vertex ranges back to the model boundary, never
      // copying the separate ground shadow or a neighbouring car.
      let start=body;
      while(start>0 && body-start<96){
        const prev=start-1, at=first[prev], next=first[start];
        if(!counts[prev] || at<vp[car.view+52] || at>=next ||
           refs[at*2]+counts[prev]!==refs[next*2])break;
        const m=track.transform(poses.subarray(base),poses.subarray(prev*20),[],true);
        if(Math.abs(m[9])>1.6 || Math.abs(m[10])>1.5 || Math.abs(m[11])>3)break;
        relative.push(m);
        start--;
      }
      // Keep the shell first, then wheels, then the preceding submeshes.
      const parts=new Uint32Array((5+body-start)*20);
      parts.set(words.subarray(base,base+100));
      for(let j=start;j<body;j++)parts.set(words.subarray(j*20,j*20+20),(4+body-j)*20);
      const palette=words[start*20+16];
      if(parts[36]<palette || parts[36]-palette>1024 || parts[36]>colours.length)continue;
      const opaque=[],glass=[];
      for(let i=0;i<refs.length;i+=2){
        const part=refs[i+1]-body;
        if(part<start-body || part>4)continue;
        const t=vp[car.view+54];
        const list=i/2>=t && i/2<t+vp[car.view+55]?glass:opaque;
        list.push(refs[i],part<0?4-part:part);
      }
      const model={parts,relative,opaque,glass,palette,quality:counts[body],colours:colours.slice(palette,parts[36]+64)};
      bank.set(key,model);
      if(model.quality>(bank.get(type)?.quality||0))bank.set(type,model);
    }
    const changes=[],extra=[],paint=[];
    for(const {body,type,view,id,pose} of edits){
      // A painted rival needs its own GT Studio atlas even when culled.
      // Borrowing a stock shell here would undo its design on a LOD change.
      const model=paints?.[id]?null:bank.get(type*16+id)||bank.get(type);
      if(!model){
        if(targets[id].length>=13)rescue.push({id,model:[2,0,3,1][type-12],box:body<0?-1:first[body]});
        continue;
      }
      const index=u[32]+extra.length/20,base=body*20;
      const parts=model.parts.slice(),matrices=new Float32Array(parts.buffer);
      matrices.set(pose||poses.subarray(base,base+12));
      model.relative.forEach((m,j)=>track.transform(matrices,m,matrices.subarray((j+1)*20)));
      for(let j=16;j<parts.length;j+=20)parts[j]+=colours.length+paint.length-model.palette;
      extra.push(...parts);
      paint.push(...model.colours);
      for(const [slot,list] of [[52,model.opaque],[54,model.glass]]){
        if(!list.length)continue;
        const pos=slot===52 && body>=0?first[body]:vp[view+slot];
        const add=Uint32Array.from(list,(v,i)=>i%2?v+index:v);
        changes.push({pos,remove:slot===52 && body>=0?96:0,add,slot:view+slot});
      }
    }
    if(!changes.length)return;
    for(const r of rescue)if(r.box>=0){
      const start=r.box;
      for(const c of changes)if(c.pos<=start)r.box+=c.add.length/2-c.remove;
    }
    const result=new Uint32Array(refs.length+changes.reduce((s,c)=>s+c.add.length-c.remove*2,0));
    let read=0,write=0;
    for(const {pos,remove,add,slot} of changes.sort((a,b)=>a.pos-b.pos || a.remove-b.remove)){
      result.set(refs.subarray(read,pos*2),write);
      write+=pos*2-read;
      result.set(add,write);
      write+=add.length;
      read=(pos+remove)*2;
      vp[slot+1]+=add.length/2-remove;
    }
    result.set(refs.subarray(read),write);
    for(let o=0;o<vp.length;o+=56)for(const slot of [o+52,o+54]){
      const start=vp[slot];
      for(const c of changes)if(c.pos<start || (c.pos===start && c.slot<slot))vp[slot]+=c.add.length/2-c.remove;
    }
    const join=(a,b)=>{const out=new Uint32Array(a.length+b.length);out.set(a);out.set(b,a.length);return out;};
    return {refs:result,33:join(words,extra),35:join(colours,paint)};
  }
  // Encode consecutive references as (first,instance,count) before deflate.
  function scene(h,u,models,detail) {
    const gpu=u[29], count=detail?detail.refs.length/2:gpu?u[30]:0;
    const refs=detail?.refs||new Uint32Array(h.buffer,gpu?u[31]:0,count*2);
    const parts=[[2,u[1]*80]];
    if (gpu) parts.push([33,detail?.[33].byteLength??u[32]*80],[35,detail?.[35].byteLength??u[34]*4]);
    const size=parts.reduce((sum,[,bytes])=>sum+bytes,WORDS*4);
    const bytes=new Uint8Array(size+count*12);
    const header=new Uint32Array(bytes.buffer,0,WORDS);
    header.set(u);
    if(detail){header[30]=count;header[32]=detail[33].length/20;header[34]=detail[35].length;}
    let at=WORDS*4;
    for (const [i,len] of parts) {
      bytes.set(detail?.[i]?new Uint8Array(detail[i].buffer):h.subarray(u[i],u[i]+len),at);
      header[i]=at;
      at+=len;
    }
    // Historical scenes do not interpolate across a cut. Texture and tile
    // changes, viewports and the static vertex generation are handled separately.
    for (const i of [3,4,5,6,7,8,9,10,26,27,28,37,40,41,43]) header[i]=0;
    header[31]=at;
    const runs=new Uint32Array(bytes.buffer,at);
    let k=0;
    for (let i=0;i<count;) {
      const start=i++, vertex=refs[start*2], model=refs[start*2+1];
      while (i<count && refs[i*2]===vertex+i-start && refs[i*2+1]===model) i++;
      if (model!==0xffffffff) models?.use(vertex,i-start);
      runs[k++]=vertex; runs[k++]=model; runs[k++]=i-start;
    }
    return compress(new Blob([bytes.subarray(0,at+k*4)]),true);
  }
  async function deflate(raw,scene) {
    const input=scene ? new Response(filterScene(await raw.arrayBuffer())).body : raw.stream();
    return new Response(input.pipeThrough(new CompressionStream('deflate'))).blob();
  }
  // Run compression alongside the cabinet. Reuse this script as a dedicated
  // worker, with a bounded queue and a local fallback on older WebViews.
  if (typeof WorkerGlobalScope!=='undefined' && root instanceof WorkerGlobalScope) {
    root.onmessage=async({data:{id,raw,scene}})=>{
      const blob=await deflate(raw,scene).catch(()=>null);
      root.postMessage({id,blob});
    };
    return;
  }
  const script=root.document?.currentScript?.src;
  const pending=new Map();
  let worker,sequence=0,draining=false;
  function finishCompression() {
    worker?.terminate();
    worker=undefined;
    for (const resolve of pending.values()) resolve(null);
    pending.clear();
  }
  function compress(raw,scene=false) {
    // Blobs can spill to the browser's temporary storage.
    if (typeof CompressionStream==='undefined' || typeof DecompressionStream==='undefined') return {raw};
    if (worker===undefined && script && scene) {
      try {
        draining=false;
        worker=new Worker(script);
        worker.onmessage=({data:{id,blob}})=>{
          pending.get(id)?.(blob);
          pending.delete(id);
          if (draining && !pending.size) finishCompression();
        };
        worker.onerror=finishCompression;
      } catch { finishCompression(); }
    }
    const data=worker && pending.size<8?new Promise(resolve=>{
      const id=++sequence;
      pending.set(id,resolve);
      worker.postMessage({id,raw,scene});
    }):deflate(raw,scene);
    return {data:data.catch(()=>null).then(blob=>blob?{blob}:{raw})};
  }
  async function expand(entry) {
    if (entry.batch) {
      const {offset,length,compressed}=entry.part;
      const data=new Blob([new Uint8Array(entry.batch,offset,length)]);
      entry=compressed?{blob:data}:{raw:data};
    }
    const {raw,blob}=entry.data?await entry.data:entry;
    return raw?raw.arrayBuffer():
      new Response(blob.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  }
  async function unpack(entry) {
    const buffer=unfilterScene(await expand(entry));
    const u=new Uint32Array(buffer,0,WORDS);
    if (!u[29]) return new Uint8Array(buffer);
    const bytes=new Uint8Array(u[31]+u[30]*8);
    bytes.set(new Uint8Array(buffer,0,u[31]));
    const runs=new Uint32Array(buffer,u[31]), refs=new Uint32Array(bytes.buffer,u[31]);
    for (let k=0,i=0;k<runs.length;k+=3) {
      for (let j=0;j<runs[k+2];j++) {
        refs[i++]=runs[k]+j;
        refs[i++]=runs[k+1];
      }
    }
    return bytes;
  }

  const RATE=44100;
  // Index interleaved stereo PCM in one-second blocks. The sound board
  // publishes variable-sized bursts, so a field is not an audio boundary.
  class ReplaySound {
    constructor(host) {
      this.host=host;
      this.blocks=[];
      this.length=0;
      this.sources=new Set();
    }
    capture(h,keep,live=false,previous) {
      const p=this.host.audioPtr;
      if (!p) return;
      const head=new Int32Array(h.buffer,p,4), end=Atomics.load(head,0), size=head[2];
      if (!size) return;
      // Live capture has a private cursor. The monitor acknowledges
      // these samples after copying them into the worklet's ring.
      const read=live?(this.cursor??previous??end):Atomics.load(head,1);
      this.cursor=end;
      let count=Math.min(size,(end-read)>>>0);
      if (keep && count) {
        const ring=new Int16Array(h.buffer,p+16,size*2);
        while (count) {
          const block=Math.floor(this.length/RATE), offset=this.length%RATE;
          const samples=this.blocks[block]??=new Int16Array(RATE*2);
          const first=(end-count)&(size-1);
          const amount=Math.min(count,size-first,RATE-offset);
          samples.set(ring.subarray(first*2,(first+amount)*2),offset*2);
          count-=amount;
          this.length+=amount;
        }
      }
      if (!live) Atomics.store(head,1,end);
    }
    stop() {
      for (const src of this.sources) {
        src.stop();
        src.disconnect();
      }
      this.sources.clear();
    }
    get available() {
      const {context,gain}=this.host.audio||{};
      return !!(this.length && gain && context?.state==='running');
    }
    start(frame,ms) {
      if (!this.available) return false;
      const {context}=this.host.audio;
      this.sample=Math.round(frame*ms*RATE/1000);
      this.origin=context.currentTime+.01;
      this.next=this.sample;
      this.schedule();
      return true;
    }
    schedule() {
      const {context,gain}=this.host.audio;
      const now=context.currentTime;
      // Keep three seconds queued even on slow software renderers.
      // Schedule against the original sample position, never relative to
      // the arrival of a decoded picture. Skip expired sound after a stall.
      this.next=Math.max(this.next,this.sample+Math.floor((now-this.origin)*RATE));
      while (this.next<this.length && this.origin+(this.next-this.sample)/RATE<now+3) {
        // Growing tracks arrive a few hundred samples at a time. Coalesce
        // their trailing fragments unless playback is close to the edge.
        if (this.growing && this.length-this.next<RATE/4 &&
            this.origin+(this.next-this.sample)/RATE>now+.4) break;
        const block=Math.floor(this.next/RATE), offset=this.next%RATE;
        const count=Math.min(RATE-offset,this.length-this.next);
        const pcm=this.blocks[block], buffer=context.createBuffer(2,count,RATE);
        for (let c=0;c<2;c++) {
          const out=buffer.getChannelData(c);
          for (let i=0;i<count;i++) {
            const x=pcm[(offset+i)*2+c]*(2.5/32768);
            // Same gain and soft knee as the cabinet's audio worklet.
            out[i]=Math.abs(x)<=.8?x:Math.sign(x)*(.8+.2*Math.tanh((Math.abs(x)-.8)/.2));
          }
        }
        const src=context.createBufferSource();
        src.buffer=buffer;
        src.connect(gain);
        this.sources.add(src);
        src.onended=()=>this.sources.delete(src);
        src.start(this.origin+(this.next-this.sample)/RATE);
        this.next+=count;
      }
    }
    elapsed() {
      this.schedule();
      return (this.host.audio.context.currentTime-this.origin)*1000;
    }
  }

  class ReplayFrames {
    constructor(host,live=false) {
      this.host=host;
      this.live=live;
      this.frames=[];
      this.sound=new ReplaySound(host);
      this.decoded=new Map();
      this.generations=new Map();
      const r=host.renderer, q=r.device.queue;
      this.texture=new Surface(2048,(y,bytes)=>q.writeTexture({texture:r.textureRam,origin:[0,y]},bytes,
        {bytesPerRow:PAGE},[2048,bytes.byteLength/PAGE]));
      this.tiles=new Surface(400,(i,bytes)=>{
        q.writeBuffer(r.tileMemory,i*PAGE,bytes);
        r.tilePending=true;
      });
    }
    // Install the saved renderer state without booting another cabinet.
    hydrate(data,start) {
      const r=this.host.renderer;
      data.frames.forEach((frame,i)=>{ this.frames[start+i]=frame; });
      for (const {surface,...block} of data.changes) this[surface].add(block);
      this.sound.length=data.length;
      for (let i=0;i<data.audio.length;i+=RATE*2) this.sound.blocks.push(data.audio.subarray(i,i+RATE*2));
      for (const {generation,uploaded,blocks} of data.buffers) {
        const statics=r.makeBuffer('statics',Math.max(256,uploaded*96),
          GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
        // Match the renderer's normal 65,536-vertex transfers.
        const step=65536*96;
        for (const {offset,bytes} of blocks) {
          for (let i=0;i<bytes.byteLength;i+=step) {
            r.device.queue.writeBuffer(statics,offset+i,bytes,i,Math.min(step,bytes.byteLength-i));
          }
        }
        this.generations.set(generation,{generation,uploaded,statics});
      }
      if (data.sheet) r.setSecretSheet(data.sheet,0);
      // Generation numbers are local to a cabinet. Never reuse an attract
      // mode buffer just because it happened to have the same number.
      r.pull.statics?.destroy();
      Object.assign(r.pull,{generation:-1,statics:null,uploaded:0,group:null,resetFrom:undefined});
    }
    // Continue the immutable timeline at the first missing field. The
    // display still has its own model buffers and playback cursor.
    resume(preview,seed) {
      this.streaming=true;
      this.seed=seed;
      this.frames=preview.frames.slice();
      this.texture=preview.texture;
      this.tiles=preview.tiles;
    }
    // The background cabinet never uploads its scene or textures to the
    // display. Keep its model generations separate until playback needs one.
    uploadModels(h,u) {
      const r=this.host.renderer, generation=u[38], count=u[36], base=u[42];
      let m=this.generations.get(generation);
      if (!m) {
        m={generation,uploaded:0,statics:null};
        this.generations.set(generation,m);
      }
      if (m.statics && m.uploaded>=count) return;
      if (m.uploaded<base) throw Error('Missing background model vertices');
      const active=m.statics && r.pull.statics===m.statics;
      const staging=Object.create(r);
      staging.pull=m;
      staging.growStatics(count*96);
      const blocks=new Uint32Array(h.buffer,u[37],Math.ceil((count-base)/65536));
      for (let i=m.uploaded;i<count;) {
        const end=Math.min(count,(Math.floor(i/65536)+1)*65536);
        const first=blocks[Math.floor((i-base)/65536)]+(i%65536)*96;
        r.device.queue.writeBuffer(m.statics,i*96,h.buffer,first,(end-i)*96);
        i=end;
      }
      m.uploaded=count;
      if (active) {
        r.pull.uploaded=count;
        if (r.pull.statics!==m.statics) {
          r.pull.statics=m.statics;
          r.pull.group=null;
          r.bindPull();
        }
      }
    }
    retire() {
      const r=this.host.renderer;
      for (const m of this.generations.values()) m.statics?.destroy();
      Object.assign(r.pull,{generation:-1,statics:null,uploaded:0,group:null});
      this.generations.clear();
    }
    capture(n,h,packet,phase,car,start,models,ram,network) {
      const u=new Uint32Array(h.buffer,packet,WORDS), r=this.host.renderer;
      this.sound.capture(h,n>=start,this.live,models?.previous);
      if (n===start && models) {
        this.writer=new window.ScudReplayCache.Writer(start,this.host);
        for (const name of ['texture','tiles']) {
          this[name].live=this.live;
          this[name].onblock=block=>this.writer.page(name,block);
        }
      }
      if (this.seed && n<this.seed.end) {
        if (n>=start) {
          this.writer.reuse(this.seed,models);
          this.geometry=this.frames[n].geometry;
          this.layers=this.frames[n].layers;
        }
        return;
      }
      this.seed=null;
      if (n<start) {
        // A repeated first picture can refer to geometry from the previous field.
        if (u[24] && n>=start-4) this.geometry=scene(h,u,models);
        return;
      }
      const first=this.streaming?n===start:this.at===undefined;
      const vp=new Float32Array(h.buffer,u[4],u[3]*56).slice();
      const types=[];
      const targets=network?window.ScudReplayCamera.drivers(h,ram,network.nodes,types,network.node):undefined;
      if (u[24]) {
        if (!this.streaming && !this.live && u[29] && r.pull.generation!==u[38] && !first) {
          this.rememberModels();
          // The normal upload destroys the old buffer at a generation change.
          r.pull.statics=null;
        }
        const rescue=[];
        const enhanced=targets&&detail(h,u,vp,targets,types,this.details??=new Map(),rescue,network?.paints);
        this.rescue=rescue.length?rescue:undefined;
        this.geometry=scene(h,u,models,enhanced);
        this.linkViews=targets?vp:undefined;
      }else if(targets && this.linkViews?.length===vp.length){
        // A repeated field still uses the previous geometry and draw ranges.
        for(let j=52;j<vp.length;j+=56)vp.set(this.linkViews.subarray(j,j+4),j);
      }
      if (first || (u[24] && u[6])) this.texture.capture(n,h,u[5],first?null:new Uint32Array(h.buffer,u[7],64));
      if (r.gpuTilegen && u[28]) {
        this.tiles.capture(n,h,u[26],first?null:new Uint32Array(h.buffer,u[27],13));
      } else if ((first || u[10]) && u[8] && u[9]) {
        this.layers=[896,496].map((width,i)=>compress(new Blob([h.slice(u[8+i],u[8+i]+width*384*4)])));
      }
      const f=new Float32Array(h.buffer,packet,28);
      const frame={geometry:this.geometry,layers:this.layers,phase,car,targets,rescue:this.rescue,
        state:{viewports:vp,scrollFog:Array.from(f.subarray(15,19)),scrollVp:Array.from(f.subarray(19,23)),
          flags:{clipHud:u[11],menuFill:u[12],pictureFill:u[13],backExtended:u[14],scrollFull:u[23]}}};
      if (models) this.writer?.add(frame,models);
      if (!this.live) this.frames[n]=frame;
      if (!this.streaming) this.at=n;
    }
    finish() {
      // The last few packets may still be compressing. Let them settle
      // before releasing the worker, without delaying the first picture.
      draining=true;
      if (!pending.size) finishCompression();
    }
    rememberModels() {
      const {generation,statics,uploaded}=this.host.renderer.pull;
      if (statics) this.generations.set(generation,{generation,statics,uploaded});
    }
    // Keep a small window of decoded packets. Dropping entries also cancels
    // their use after a jump without mutating any GPU resources.
    decode(n) {
      const entry=this.frames[n]?.geometry;
      if (!entry) return;
      if (!this.decoded.has(entry)) {
        const pending=unpack(entry);
        pending.catch(()=>this.decoded.delete(entry));
        this.decoded.set(entry,pending);
        if (this.decoded.size>6) this.decoded.delete(this.decoded.keys().next().value);
      }
      return this.decoded.get(entry);
    }
    async prepare(n) {
      const frame=this.frames[n], r=this.host.renderer;
      const [bytes,texture,tiles,layers]=await Promise.all([
        frame.geometry && frame.geometry!==this.presented && this.decode(n),
        this.texture.diff(this.at,n),this.tiles.diff(this.at,n),
        frame.layers && frame.layers!==this.frames[this.at]?.layers && Promise.all(frame.layers.map(expand))
      ]);
      // Commit synchronously, only after the caller checks the seek is current.
      return ()=>{
        if (bytes) {
          const u=new Uint32Array(bytes.buffer,0,WORDS);
          if (u[29] && r.pull.generation!==u[38]) {
            this.rememberModels();
            const models=this.generations.get(u[38]);
            if (!models) throw Error('Missing replay geometry');
            Object.assign(r.pull,models,{group:null});
          }
          bytes.replay=frame;
          r.upload(bytes,0);
        }
        for (const apply of texture) apply();
        for (const apply of tiles) apply();
        if (layers) [896,496].forEach((w,i)=>r.device.queue.writeTexture({texture:i?r.front:r.back},
          layers[i],{bytesPerRow:w*4},[w,384]));
        if(r.replayCamera){
          r.replayCamera.targets=frame.targets;
          r.replayCamera.rescue=frame.rescue;
        }
        Object.assign(r,frame.state,{interpOK:false});
        this.at=n;
        this.presented=frame.geometry;
        for (let i=1;i<=3;i++) this.decode(n+i);
      };
    }
  }
  ReplayFrames.compress=compress;
  ReplayFrames.expand=expand;
  root.ScudReplayFrames=ReplayFrames;
  if (typeof module!=='undefined') module.exports={filterScene,unfilterScene,detail};
})(typeof window==='undefined'?globalThis:window);
