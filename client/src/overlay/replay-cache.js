'use strict';
// Disposable presentation data. Only the SRR is portable. Never accept a
// cache from an import or use the display name to identify a recording.
(() => {
  const LIMIT=768*1024**2, BATCH=64, TICKET='scud-replay-handoff-v2';

  // Cabinet changes reload the entire document. Pass the packed buffers
  // through a MessagePort, using a short-lived mailbox during that gap.
  // No fetch handler, CacheStorage, database or long-running background job.
  function send(port,data) {
    // Send bounded batches. A single large structured clone can stall or
    // exceed the IPC limit of the browser, even with transferable buffers.
    for (const [hash,entry] of data) {
      const {chunks,...header}=entry;
      port.postMessage({hash,header},[entry.pcm,...entry.models.map(m=>m.data),...(entry.secret?[entry.secret]:[])]);
      for (const chunk of chunks) port.postMessage({hash,chunk},[chunk.data,chunk.surfaces.data]);
    }
    port.postMessage(null);
  }
  function receive(port) {
    const data=new Map();
    return new Promise((resolve,reject)=>{
      port.onmessageerror=reject;
      port.onmessage=event=>{
        if (!event.data) return resolve(data);
        const {hash,header,chunk}=event.data;
        if (header) data.set(hash,{...header,chunks:[]});
        else data.get(hash).chunks.push(chunk);
      };
    });
  }
  if (typeof ServiceWorkerGlobalScope!=='undefined' && self instanceof ServiceWorkerGlobalScope) {
    const mail=new Map();
    self.onmessage=event=>{
      const {ticket,saving}=event.data, port=event.ports[0];
      if (saving) {
        event.waitUntil(receive(port).then(data=>new Promise(resolve=>{
          const timer=setTimeout(()=>{ mail.delete(ticket); resolve(); },15000);
          mail.set(ticket,()=>{ clearTimeout(timer); mail.delete(ticket); resolve(); return data; });
          port.postMessage(true);
        })));
      } else {
        send(port,mail.get(ticket)?.()||[]);
      }
    };
    return;
  }

  // Scope the mailbox to an unused path. It never controls the game page.
  const script=window.document?.currentScript?.src;
  let entries=new Map(), selected,timer;
  async function relay(ticket,data) {
    const registration=await navigator.serviceWorker.register(script,{scope:script+'/'});
    const worker=registration.active||registration.waiting||registration.installing;
    if (!worker) throw Error('Replay mailbox unavailable');
    if (worker.state!=='activated') await new Promise((resolve,reject)=>{
      worker.onstatechange=()=>{
        if (worker.state==='activated') resolve();
        if (worker.state==='redundant') reject(Error('Replay mailbox unavailable'));
      };
    });
    const {port1,port2}=new MessageChannel();
    try {
      worker.postMessage({ticket,saving:!!data},[port2]);
      if (!data) return await receive(port1);
      return await new Promise((resolve,reject)=>{
        port1.onmessage=e=>resolve(e.data);
        port1.onmessageerror=reject;
        send(port1,data);
      });
    } finally { port1.close(); }
  }
  async function exchange(ticket,data) {
    let timeout;
    try {
      return await Promise.race([relay(ticket,data),new Promise(resolve=>{
        timeout=setTimeout(resolve,3500);
      })]);
    } catch (e) { console.warn('[Replay cache] Session transfer unavailable',e); }
    finally { clearTimeout(timeout); }
  }
  async function restore() {
    const ticket=sessionStorage.getItem(TICKET);
    if (!ticket) return;
    sessionStorage.removeItem(TICKET);
    const data=await exchange(ticket);
    if (data) entries=data;
  }
  const ready=script?restore().catch(()=>{}):Promise.resolve();
  async function handoff() {
    await ready;
    if (!entries.size) return;
    const ticket=crypto.randomUUID();
    if (await exchange(ticket,entries)) sessionStorage.setItem(TICKET,ticket);
  }
  // Older builds stored only disposable presentation data in this database.
  // Recordings and ROMs live separately and must survive the migration.
  if (window.indexedDB) {
    const cleanup=indexedDB.deleteDatabase('scud-replay-cache');
    cleanup.onerror=cleanup.onblocked=()=>console.warn('[Replay cache] Close older windows to release the old cache');
  }
  async function remove(hash) {
    await ready;
    if (selected?.hash===hash) prime();
    entries.delete(hash);
    await store('readwrite',s=>s.delete(range(hash))).catch(()=>{});
  }
  function publish(entry) {
    entries.delete(entry.hash);
    let size=entry.size;
    for (const other of entries.values()) size+=other.size;
    for (const [hash,other] of entries) {
      if (size<=LIMIT) break;
      size-=other.size;
      entries.delete(hash);
    }
    entries.set(entry.hash,entry);
  }

  // Only the first contiguous set of complete packets survives an app exit.
  // Measure the actual serialized bytes, including the header and the SRR.
  // Allow headroom for the database key and small per-record overhead.
  const DISK_LIMIT=20000000, RESERVE=65536;
  let db;
  async function store(mode,action) {
    if (!window.indexedDB) return;
    db??=new Promise((resolve,reject)=>{
      const req=indexedDB.open('scud-replay-start',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('starts');
      req.onerror=req.onblocked=()=>reject(Error('Replay storage unavailable'));
      req.onsuccess=()=>{
        req.result.onversionchange=()=>{ req.result.close(); db=null; };
        resolve(req.result);
      };
    });
    const connection=await db;
    return new Promise((resolve,reject)=>{
      const tx=connection.transaction('starts',mode);
      tx.onabort=()=>reject(tx.error);
      const result=action(tx.objectStore('starts'));
      tx.oncomplete=()=>resolve(result?.result);
    });
  }
  const range=hash=>IDBKeyRange.bound([hash],[hash,[]]);
  async function starts() {
    const keys=await store('readonly',s=>s.getAllKeys()).catch(()=>[]);
    return new Map((keys||[]).map(([hash,bytes,fields])=>[hash,{bytes,fields}]));
  }

  // Keep typed viewport arrays bit-exact. JSON describes the offsets only.
  function serialize(entry) {
    const parts=[];
    let at=0;
    const json=JSON.stringify(entry,(_,x)=>{
      if (!(x instanceof Float32Array || x instanceof ArrayBuffer)) return x;
      const offset=at;
      parts.push(x);
      at+=x.byteLength;
      return {offset,bytes:x.byteLength,type:x instanceof Float32Array?'vp':'buffer'};
    });
    const header=new TextEncoder().encode(json);
    return new Blob([new Uint32Array([header.length]),header,...parts]);
  }
  async function deserialize(blob) {
    if (!blob || blob.size>DISK_LIMIT) throw Error('Invalid replay start');
    const bytes=await blob.arrayBuffer();
    const len=new Uint32Array(bytes,0,1)[0], base=len+4;
    const json=new TextDecoder().decode(new Uint8Array(bytes,4,len));
    return JSON.parse(json,(_,x)=>{
      if (x?.type!=='vp' && x?.type!=='buffer') return x;
      const a=base+x.offset, b=a+x.bytes;
      if (a<base || b>bytes.byteLength || b<a) throw Error('Incomplete replay start');
      const data=bytes.slice(a,b);
      return x.type==='vp'?new Float32Array(data):data;
    });
  }
  function prefix(entry,fileBytes) {
    const limit=DISK_LIMIT-RESERVE-fileBytes;
    const {start,ms,chunks,pcm,models}=entry;
    let best, fields=start, bytes=entry.secret?.byteLength||0;
    const included=new Set();
    for (let i=0;i<chunks.length;i++) {
      const chunk=chunks[i];
      fields+=chunk.pictures.length;
      bytes+=chunk.data.byteLength+chunk.surfaces.data.byteLength;
      for (const generation of chunk.generations) included.add(generation);
      const used=models.filter(m=>included.has(m.generation));
      const length=fields===entry.fields?entry.length:Math.min(entry.length,Math.round((fields-start)*ms*44.1));
      if (bytes+length*4+used.reduce((n,m)=>n+m.data.byteLength,0)>limit) break;
      const blob=serialize({...entry,models:used,chunks:chunks.slice(0,i+1),end:fields,
        length,pcm:pcm.slice(0,length*4),size:undefined});
      if (blob.size>limit) break;
      best={blob,fields:fields-start};
    }
    return best;
  }
  async function persist(entry,fileBytes) {
    if (!window.indexedDB || !fileBytes) return;
    const saved=prefix(entry,fileBytes);
    if (!saved) return;
    await store('readwrite',s=>{
      s.delete(range(entry.hash));
      s.put(saved.blob,[entry.hash,saved.blob.size,saved.fields]);
    });
  }
  async function fromDisk(hash) {
    const blob=await store('readonly',s=>s.get(range(hash)));
    if (!blob) return;
    const entry=await deserialize(blob);
    if (entry.hash!==hash || entry.engine!==window.ScudReplayFormat.ENGINE ||
        !(entry.end>entry.start && entry.end<=entry.fields)) throw Error('Incompatible replay start');
    return entry;
  }

  // The board must be drained at cabinet speed, even if the worklet is
  // suspended or the game runs unpaced. Give the speakers their own ring.
  function monitor(host) {
    const size=32768, buffer=new SharedArrayBuffer(16+4*size);
    const out=new Int32Array(buffer,0,4), samples=new Int32Array(buffer,16);
    const mix=window.createCompactAudio?.(), stereo=new Int16Array(buffer,16);
    out[2]=size;
    host.audio?.attach?.({buffer},0);
    return h=>{
      const head=new Int32Array(h.buffer,host.audioPtr,4), capacity=head[2];
      if (!capacity) return;
      const end=Atomics.load(head,0), ring=new Int32Array(h.buffer,host.audioPtr+16,capacity);
      let count=Math.min(capacity,size,(end-Atomics.load(head,1))>>>0);
      const frames=count;
      while (count) {
        const from=(end-count)&(capacity-1), to=(end-count)&(size-1);
        const n=Math.min(count,capacity-from,size-to);
        samples.set(ring.subarray(from,from+n),to);
        count-=n;
      }
      if(frames) mix?.(h,stereo,end-frames,frames);
      Atomics.store(out,0,end);
      Atomics.store(head,1,end);
    };
  }

  // Preserve the model blocks before the cabinet releases their CPU copies.
  // A generation may have started well before the rolling start.
  const BLOCK=8192, STRIDE=96;
  class Models {
    // Only model-space references address this buffer. Keep whole pages
    // at their original offsets, including any faces exposed by Freecam.
    use(first,count) {
      const m=this.current;
      if (!m) return;
      for (let page=Math.floor(first/BLOCK);page*BLOCK<first+count;page++) {
        if (!m.blocks.has(page)) {
          m.blocks.set(page,null);
          m.queue.push(page);
        }
      }
    }
    observe(host,h,packet) {
      const u=new Uint32Array(h.buffer,packet,44);
      if (host.audioPtr) {
        this.previous=this.end;
        this.end=Atomics.load(new Int32Array(h.buffer,host.audioPtr,1),0);
      }
      if (u[43] && !this.secret) this.secret=new Blob([h.slice(u[43],u[43]+8388608)]);
      if (!u[24] || !u[29]) return;
      if (this.current?.generation!==u[38]) this.current={generation:u[38],uploaded:0,parts:[],blocks:new Map(),queue:[]};
      const model=this.current, base=u[42], count=u[36];
      if (model.uploaded>=count) return;
      if (model.uploaded<base) throw Error('Incomplete static model set');
      const blocks=new Uint32Array(h.buffer,u[37],Math.ceil((count-base)/65536));
      for (let i=model.uploaded;i<count;) {
        const end=Math.min(count,(Math.floor(i/65536)+1)*65536);
        const first=blocks[Math.floor((i-base)/65536)]+(i%65536)*96;
        model.parts.push(new Blob([h.slice(first,first+(end-i)*96)]));
        i=end;
      }
      model.uploaded=count;
    }
  }

  function encodeBlock(model,page) {
    const offset=page*BLOCK*STRIDE;
    const raw=new Blob(model.parts).slice(offset,offset+BLOCK*STRIDE);
    return window.ScudReplayFrames.compress(raw);
  }
  // Process a complete page at a time during recording. A trailing page
  // can still grow, so take that snapshot only when saving the recording.
  function queueBlock(model) {
    const i=model.queue.findIndex(page=>(page+1)*BLOCK<=model.uploaded);
    if (i<0) return;
    const [page]=model.queue.splice(i,1);
    model.blocks.set(page,encodeBlock(model,page));
  }
  async function packModel(model) {
    const {generation,uploaded}=model;
    const segments=[], pieces=[];
    let at=0;
    for (const [page,entry] of model.blocks) {
      const e=entry||encodeBlock(model,page);
      const {raw,blob}=await (e.data||e);
      const part=blob||raw;
      segments.push({offset:page*BLOCK*STRIDE,at,length:part.size,compressed:!!blob});
      pieces.push(part);
      at+=part.size;
    }
    return {generation,uploaded,segments,data:await new Blob(pieces).arrayBuffer()};
  }
  async function readModel({generation,uploaded,segments,data}) {
    const blocks=await Promise.all(segments.map(async({offset,at,length,compressed})=>{
      const part=new Blob([new Uint8Array(data,at,length)]);
      const bytes=await window.ScudReplayFrames.expand(compressed?{blob:part}:{raw:part});
      if (bytes.byteLength!==Math.min(BLOCK*STRIDE,uploaded*STRIDE-offset)) throw Error('Invalid model block');
      return {offset,bytes};
    }));
    return {generation,uploaded,blocks};
  }

  // One transferable buffer per batch. Do not retain file-backed Blobs.
  // Keep only offsets and small viewport arrays in the structured metadata.
  async function pack(frames,pages) {
    const pieces=[], seen=new Map();
    let size=0;
    function append(data) {
      const offset=size;
      pieces.push(data);
      size+=data.size;
      return {offset,length:data.size};
    }
    async function encode(entry) {
      if (!entry) return null;
      if (entry.batch) {
        const {offset,length,compressed}=entry.part;
        if (!seen.has(entry)) seen.set(entry,{...append(new Blob([new Uint8Array(entry.batch,offset,length)])),compressed});
        return seen.get(entry);
      }
      if (!seen.has(entry)) {
        const {blob,raw}=await (entry.data||entry);
        seen.set(entry,{...append(blob||raw),compressed:!!blob});
      }
      return seen.get(entry);
    }
    const pictures=[];
    for (const {geometry,layers,phase,state,targets,rescue} of frames) {
      pictures.push({phase,state,targets,rescue,geometry:await encode(geometry),
        layers:layers && await Promise.all(layers.map(encode))});
    }
    // Tile memory contains many nearly identical dirty pages. Compress
    // them together but keep their independent field and offset history.
    let offset=0;
    const changes=pages.map(({surface,n,first,data})=>{
      const page={surface,n,first,offset,length:data.size};
      offset+=data.size;
      return page;
    });
    const entry=window.ScudReplayFrames.compress(new Blob(pages.map(p=>p.data)));
    const {blob,raw}=await (entry.data||entry);
    const [data,bytes]=await Promise.all([new Blob(pieces).arrayBuffer(),(blob||raw).arrayBuffer()]);
    return {pictures,changes,surfaces:{data:bytes,compressed:!!blob},data};
  }

  class Writer {
    constructor(start,host) {
      this.chunks=[];
      this.generations=new Set();
      this.start=start;
      this.tile=host.renderer.gpuTilegen;
      this.ms=host.fieldMs;
      this.models=new Map();
      this.frames=[];
      this.pages=[];
      this.size=0;
      this.work=ready;
    }
    fail(error) {
      if (!this.failed) console.warn('[Replay cache] Skipping index',error);
      return this.cancel();
    }
    cancel() {
      this.failed=true;
      this.chunks=[];
      this.models.clear();
      this.frames=[];
      this.pages=[];
    }
    page(surface,block) {
      if (!this.failed) this.pages.push({surface,...block});
    }
    // The first complete batches came from disk. Preserve their exact
    // compressed bytes and include all their model pages in the RAM index.
    reuse(seed,models) {
      if (!this.chunks.length) {
        this.chunks=seed.chunks.slice();
        for (const c of this.chunks) this.size+=c.data.byteLength+c.surfaces.data.byteLength;
      }
      const current=models.current;
      if (current && !this.models.has(current.generation)) {
        const pages=seed.models.find(m=>m.generation===current.generation);
        for (const {offset} of pages?.segments||[]) models.use(offset/STRIDE,1);
        this.models.set(current.generation,current);
      }
      if (current) queueBlock(current);
      this.secret=models.secret;
    }
    add(frame,models) {
      if (this.failed) return;
      if (models.current) {
        this.generations.add(models.current.generation);
        this.models.set(models.current.generation,models.current);
        queueBlock(models.current);
      }
      this.secret=models.secret;
      this.frames.push(frame);
      if (this.frames.length===BATCH) this.flush();
    }
    flush() {
      if (!this.frames.length || this.failed) return;
      const frames=this.frames, pages=this.pages, generations=[...this.generations];
      this.generations.clear();
      this.frames=[]; this.pages=[];
      this.work=this.work.then(async()=>{
        if (this.failed) return;
        const chunk=await pack(frames,pages);
        chunk.generations=generations;
        this.size+=chunk.data.byteLength+chunk.surfaces.data.byteLength;
        if (this.size>LIMIT) throw Error('Cache size limit');
        if (!this.failed) this.chunks.push(chunk);
      }).catch(e=>this.fail(e));
    }
    async save(hash,record,sound,fileBytes) {
      try {
        this.flush();
        await this.work;
        if (this.failed) return;
        const models=await Promise.all(Array.from(this.models.values(),packModel));
        const pcm=await new Blob(sound.blocks).slice(0,sound.length*4).arrayBuffer();
        const secret=await this.secret?.arrayBuffer();
        const size=this.size+pcm.byteLength+models.reduce((n,m)=>n+m.data.byteLength,0)+(secret?.byteLength||0);
        const seconds=(record.fields-this.start)*this.ms/1000;
        if (size>LIMIT || !sound.length || Math.abs(sound.length/44100-seconds)>.25)
          throw Error('Cache incomplete or too large');
        if (this.failed) return;
        const entry={hash,engine:window.ScudReplayFormat?.ENGINE,size,models,pcm,secret,length:sound.length,chunks:this.chunks,
          start:this.start,fields:record.fields,tile:this.tile,ms:this.ms,driverViews:record.network?6:0};
        publish(entry);
        await persist(entry,fileBytes).catch(e=>console.warn('[Replay cache] Session only',e));
      } catch (error) { await this.fail(error); }
    }
  }

  // Only expand the selected recording’s textures, models and sound.
  function prime(record,renderer) {
    clearTimeout(timer);
    selected=null;
    if (!record?.cacheBytes && !record?.diskBytes) return;
    timer=setTimeout(()=>{
      const {hash}=record;
      const ready=read(hash,record,renderer);
      ready.catch(()=>{}); // load() handles invalid entries if Play is pressed
      selected={hash,ready};
    },60);
  }
  async function load(hash,record,renderer) {
    const ready=selected?.hash===hash?selected.ready:read(hash,record,renderer);
    prime();
    return ready;
  }
  async function read(hash,record,renderer) {
    await ready;
    const entry=entries.get(hash)||await fromDisk(hash);
    if (!entry) return null;
    // Older guest indexes can point P1 at the recording cabinet.
    if(record.network && entry.driverViews!==6 &&
       !(entry.driverViews===5 && record.network.node===0))return null;
    const {start,fields,end=fields,tile,chunks,models,pcm,length,secret}=entry;
    if (start!==record.start || fields!==record.fields ||
        tile!==renderer.gpuTilegen || chunks.length!==Math.ceil((end-start)/BATCH)) throw Error('Incompatible cache');
    if (entries.delete(hash)) entries.set(hash,entry);
    const frames=[], changes=[];
    for (const {pictures,data} of chunks) {
      const seen=new Map();
      function decode(part) {
        if (!part) return;
        if (!seen.has(part)) {
          // Slice large batches only when the viewer needs this picture.
          seen.set(part,{batch:data,part});
        }
        return seen.get(part);
      }
      for (const f of pictures) frames.push({...f,car:record.car,geometry:decode(f.geometry),layers:f.layers?.map(decode)});
    }
    if (frames.length!==end-start || !length || pcm.byteLength!==length*4) throw Error('Missing cached frames');
    const [buffers,surfaces]=await Promise.all([
      Promise.all(models.map(readModel)),
      Promise.all(chunks.map(async({surfaces:{data,compressed}})=>new Uint8Array(compressed?
        await window.ScudReplayFrames.expand({blob:new Blob([data])}):data)))
    ]);
    chunks.forEach(({changes:pages},i)=>{
      for (const page of pages) changes.push({...page,batch:surfaces[i]});
    });
    const seed=end<fields?{end,chunks,models}:null;
    return {seed,end,frames,changes,audio:new Int16Array(pcm),length,buffers,sheet:secret,ms:entry.ms};
  }

  async function sizes() {
    await ready;
    return new Map(Array.from(entries,([hash,e])=>[hash,e.size]));
  }
  window.ScudReplayCache={Models,Writer,load,remove,sizes,starts,monitor,prime,handoff};
  if (typeof module!=='undefined') module.exports={prefix,deserialize};
})();
