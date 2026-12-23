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
        const data=(block.batch||block.data).slice(offset+(first-block.first)*PAGE,offset+(i-block.first)*PAGE);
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
  async function deflate(raw) {
    const stream=raw.stream().pipeThrough(new CompressionStream('deflate'));
    return new Response(stream).blob();
  }
  // Run compression alongside the cabinet. Reuse this script as a dedicated
  // worker, with a bounded queue and a local fallback on older WebViews.
  if (typeof WorkerGlobalScope!=='undefined' && root instanceof WorkerGlobalScope) {
    root.onmessage=async({data:{id,raw}})=>{
      const blob=await deflate(raw).catch(()=>null);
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
  function compress(raw) {
    // Blobs can spill to the browser's temporary storage.
    if (typeof CompressionStream==='undefined' || typeof DecompressionStream==='undefined') return {raw};
    if (worker===undefined && script) {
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
      worker.postMessage({id,raw});
    }):deflate(raw);
    return {data:data.catch(()=>null).then(blob=>blob?{blob}:{raw})};
  }
  async function expand(entry) {
    if (entry.batch) {
      const {offset,length,compressed}=entry.part;
      const data=entry.batch.slice(offset,offset+length);
      entry=compressed?{blob:data}:{raw:data};
    }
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
      for (const {generation,uploaded,bytes} of data.buffers) {
        const statics=r.makeBuffer('statics',Math.max(256,bytes.byteLength),
          GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
        // Match the renderer's normal 65,536-vertex transfers.
        const step=65536*96;
        for (let i=0;i<bytes.byteLength;i+=step) {
          r.device.queue.writeBuffer(statics,i,bytes,i,Math.min(step,bytes.byteLength-i));
        }
        this.generations.set(generation,{generation,uploaded,statics});
      }
      if (data.sheet) r.setSecretSheet(data.sheet,0);
      // Generation numbers are local to a cabinet. Never reuse an attract
      // mode buffer just because it happened to have the same number.
      r.pull.statics?.destroy();
      Object.assign(r.pull,{generation:-1,statics:null,uploaded:0,group:null,resetFrom:undefined});
    }
    capture(n,h,packet,phase,car,start,models) {
      const u=new Uint32Array(h.buffer,packet,WORDS), r=this.host.renderer;
      this.sound.capture(h,n>=start,this.live,models?.previous);
      if (n===start && models) {
        this.writer=new window.ScudReplayCache.Writer(start,this.host);
        for (const name of ['texture','tiles']) {
          this[name].live=this.live;
          this[name].onblock=block=>this.writer.page(name,block);
        }
      }
      if (n<start) {
        // A repeated first picture can refer to geometry from the previous field.
        if (u[24] && n>=start-4) this.geometry=scene(h,u);
        return;
      }
      const first=this.at===undefined;
      if (u[24]) {
        if (!this.live && u[29] && r.pull.generation!==u[38] && !first) {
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
      const frame={geometry:this.geometry,layers:this.layers,phase,car,
        state:{viewports:vp,scrollFog:Array.from(f.subarray(15,19)),scrollVp:Array.from(f.subarray(19,23)),
          flags:{clipHud:u[11],menuFill:u[12],pictureFill:u[13],backExtended:u[14],scrollFull:u[23]}}};
      if (models) this.writer?.add(frame,models);
      if (!this.live) this.frames[n]=frame;
      this.at=n;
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
        Object.assign(r,frame.state,{interpOK:false});
        this.at=n;
        this.presented=frame.geometry;
        for (let i=1;i<=3;i++) this.decode(n+i);
      };
    }
  }
  root.ScudReplayFrames=ReplayFrames;
})(typeof window==='undefined'?globalThis:window);
