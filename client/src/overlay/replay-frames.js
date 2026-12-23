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
        for (let j=first;j<i;j++) this.pages[j].push(block);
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
        const data=block.data.slice((first-block.first)*PAGE,(i-block.first)*PAGE);
        writes.push(data.arrayBuffer().then(bytes=>()=>this.upload(first,bytes)));
      }
      return Promise.all(writes);
    }
  }

  // Most refs are consecutive vertices of one model. Encode these as
  // (first,instance,count) before deflate, keeping the GPU layout on restore.
  function scene(h,u) {
    const gpu=u[29], count=gpu?u[30]:0;
    const refs=new Uint32Array(h.buffer,gpu?u[31]:0,count*2);
    const parts=[[2,u[1]*80]];
    if (gpu) parts.push([33,u[32]*80],[35,u[34]*4]);
    const size=parts.reduce((sum,[,bytes])=>sum+bytes,WORDS*4);
    const bytes=new Uint8Array(size+count*12);
    const header=new Uint32Array(bytes.buffer,0,WORDS);
    header.set(u);
    let at=WORDS*4;
    for (const [i,len] of parts) {
      bytes.set(h.subarray(u[i],u[i]+len),at);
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
      runs[k++]=vertex; runs[k++]=model; runs[k++]=i-start;
    }
    return compress(new Blob([bytes.subarray(0,at+k*4)]));
  }
  function compress(raw) {
    // Blobs can spill to the browser's temporary storage. Keep no reference
    // to the engine heap or to uncompressed vertex arrays after compression.
    if (typeof CompressionStream==='undefined' || typeof DecompressionStream==='undefined') return {raw};
    const data=new Response(raw.stream().pipeThrough(new CompressionStream('deflate'))).blob();
    return {data:data.catch(()=>null).then(blob=>blob?{blob}:{raw})};
  }
  async function expand(entry) {
    const {raw,blob}=entry.data?await entry.data:entry;
    return raw?raw.arrayBuffer():
      new Response(blob.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  }
  async function unpack(entry) {
    const buffer=await expand(entry);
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

  class ReplayFrames {
    constructor(host) {
      this.host=host;
      this.frames=[];
      this.generations=new Map();
      const r=host.renderer, q=r.device.queue;
      this.texture=new Surface(2048,(y,bytes)=>q.writeTexture({texture:r.textureRam,origin:[0,y]},bytes,
        {bytesPerRow:PAGE},[2048,bytes.byteLength/PAGE]));
      this.tiles=new Surface(400,(i,bytes)=>{
        q.writeBuffer(r.tileMemory,i*PAGE,bytes);
        r.tilePending=true;
      });
    }
    capture(n,h,packet,phase,car,start) {
      const u=new Uint32Array(h.buffer,packet,WORDS), r=this.host.renderer;
      if (n<start) {
        // A repeated first picture can refer to geometry from the previous field.
        if (u[24] && n>=start-4) this.geometry=scene(h,u);
        return;
      }
      const first=this.at===undefined;
      if (u[24]) {
        if (u[29] && r.pull.generation!==u[38] && !first) {
          this.rememberModels();
          // The normal upload destroys the old buffer at a generation change.
          r.pull.statics=null;
        }
        this.geometry=scene(h,u);
      }
      if (first || (u[24] && u[6])) this.texture.capture(n,h,u[5],first?null:new Uint32Array(h.buffer,u[7],64));
      if (r.gpuTilegen && u[28]) {
        this.tiles.capture(n,h,u[26],first?null:new Uint32Array(h.buffer,u[27],13));
      } else if ((first || u[10]) && u[8] && u[9]) {
        this.layers=[896,496].map((width,i)=>compress(new Blob([h.slice(u[8+i],u[8+i]+width*384*4)])));
      }
      const vp=new Float32Array(h.buffer,u[4],u[3]*56).slice();
      const f=new Float32Array(h.buffer,packet,28);
      this.frames[n]={geometry:this.geometry,layers:this.layers,phase,car,audio:this.sound(h),
        state:{viewports:vp,scrollFog:Array.from(f.subarray(15,19)),scrollVp:Array.from(f.subarray(19,23)),
          flags:{clipHud:u[11],menuFill:u[12],pictureFill:u[13],backExtended:u[14],scrollFull:u[23]}}};
      this.at=n;
    }
    rememberModels() {
      const {generation,statics,uploaded}=this.host.renderer.pull;
      if (statics) this.generations.set(generation,{generation,statics,uploaded});
    }
    // Snapshot only the newly produced stereo samples. Never move the live
    // audio worklet's read pointer or feed old sound back into the cabinet.
    sound(h) {
      const {audioPtr:p,audio}=this.host;
      if (!p || !audio?.context) return;
      const head=new Int32Array(h.buffer,p,4), end=Atomics.load(head,0), size=head[2];
      const count=Math.min(size,(end-(this.write??end))>>>0);
      this.write=end;
      if (!count) return;
      const ring=new Int16Array(h.buffer,p+16,size*2), samples=new Int16Array(count*2);
      const start=(end-count)&(size-1), split=Math.min(count,size-start);
      samples.set(ring.subarray(start*2,(start+split)*2));
      samples.set(ring.subarray(0,(count-split)*2),split*2);
      return samples;
    }
    playSound(n) {
      const samples=this.frames[n].audio, {context,gain}=this.host.audio||{};
      if (!samples || !gain || context.state!=='running') return;
      const buffer=context.createBuffer(2,samples.length/2,44100);
      for (let c=0;c<2;c++) {
        const out=buffer.getChannelData(c);
        for (let i=0;i<out.length;i++) out[i]=samples[i*2+c]*(2.5/32768);
      }
      const src=context.createBufferSource();
      src.buffer=buffer;
      src.connect(gain);
      const now=context.currentTime;
      this.when=Math.max(now,Math.min(now+.06,this.when||0));
      src.start(this.when);
      this.when+=buffer.duration;
    }
    async prepare(n) {
      const frame=this.frames[n], r=this.host.renderer;
      const [bytes,texture,tiles,layers]=await Promise.all([
        frame.geometry && frame.geometry!==this.frames[this.at].geometry && unpack(frame.geometry),
        this.texture.diff(this.at,n),this.tiles.diff(this.at,n),
        frame.layers && frame.layers!==this.frames[this.at].layers && Promise.all(frame.layers.map(expand))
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
        Object.assign(r,frame.state,{interpOK:false});
        this.at=n;
      };
    }
  }
  root.ScudReplayFrames=ReplayFrames;
})(typeof window==='undefined'?globalThis:window);
