'use strict';
// Disposable presentation data. Only the SRR is portable. Never accept a
// cache from an import or use the display name to identify a recording.
(() => {
  const VERSION=1, LIMIT=2*1024**3, BATCH=64;
  let connection;
  function database() {
    if (!connection) connection=new Promise((resolve,reject)=>{
      const open=indexedDB.open('scud-replay-cache',1);
      open.onupgradeneeded=()=>{
        for (const name of ['index','chunks','jobs']) open.result.createObjectStore(name);
      };
      open.onerror=open.onblocked=()=>reject(Error('Replay cache unavailable'));
      open.onsuccess=()=>{
        open.result.onversionchange=()=>{ open.result.close(); connection=null; };
        resolve(open.result);
      };
    });
    return connection;
  }
  async function transaction(write,action) {
    const db=await database();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(['index','chunks','jobs'],write?'readwrite':'readonly');
      tx.onabort=()=>reject(tx.error);
      const result=action(tx.objectStore('index'),tx.objectStore('chunks'),tx.objectStore('jobs'));
      tx.oncomplete=()=>resolve(result?.result);
    });
  }
  const range=id=>IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER]);
  async function remove(hash) {
    if (selected?.hash===hash) prime();
    await transaction(true,(index,chunks)=>{
      const req=index.get(hash);
      req.onsuccess=()=>{
        if (req.result) chunks.delete(range(req.result.id));
        index.delete(hash);
      };
    }).catch(()=>{});
  }
  // A killed application may leave a partial write. Jobs have independent
  // keys so an unfinished index can never replace a working one.
  async function reserve(id) {
    await transaction(true,(index,chunks,jobs)=>{
      const now=Date.now(), old=jobs.getAll();
      old.onsuccess=()=>{
        for (const job of old.result) if (now-job.time>86400000) {
          chunks.delete(range(job.id));
          jobs.delete(job.id);
        }
      };
      jobs.add({id,time:now},id);
    });
  }
  function discard(id) {
    return transaction(true,(_,chunks,jobs)=>{
      jobs.delete(id);
      chunks.delete(range(id));
    }).catch(()=>{});
  }
  function publish(entry) {
    return transaction(true,(index,chunks,jobs)=>{
      const req=index.getAll();
      req.onsuccess=()=>{
        let size=entry.size;
        for (const old of req.result.sort((a,b)=>b.time-a.time)) {
          if (old.hash===entry.hash || old.version!==VERSION || size+old.size>LIMIT) {
            chunks.delete(range(old.id));
            index.delete(old.hash);
          } else size+=old.size;
        }
        index.put(entry,entry.hash);
        jobs.delete(entry.id);
      };
    });
  }

  // The board must be drained at cabinet speed, even if the worklet is
  // suspended or the game runs unpaced. Give the speakers their own ring.
  function monitor(host) {
    const size=32768, buffer=new SharedArrayBuffer(16+4*size);
    const out=new Int32Array(buffer,0,4), samples=new Int32Array(buffer,16);
    out[2]=size;
    host.audio?.attach?.({buffer},0);
    return h=>{
      const head=new Int32Array(h.buffer,host.audioPtr,4), capacity=head[2];
      if (!capacity) return;
      const end=Atomics.load(head,0), ring=new Int32Array(h.buffer,host.audioPtr+16,capacity);
      let count=Math.min(capacity,size,(end-Atomics.load(head,1))>>>0);
      while (count) {
        const from=(end-count)&(capacity-1), to=(end-count)&(size-1);
        const n=Math.min(count,capacity-from,size-to);
        samples.set(ring.subarray(from,from+n),to);
        count-=n;
      }
      Atomics.store(out,0,end);
      Atomics.store(head,1,end);
    };
  }

  // Preserve the model blocks before the cabinet releases their CPU copies.
  // A generation may have started well before the rolling start.
  class Models {
    observe(host,h,packet) {
      const u=new Uint32Array(h.buffer,packet,44);
      if (host.audioPtr) {
        this.previous=this.end;
        this.end=Atomics.load(new Int32Array(h.buffer,host.audioPtr,1),0);
      }
      if (u[43] && !this.secret) this.secret=new Blob([h.slice(u[43],u[43]+8388608)]);
      if (!u[24] || !u[29]) return;
      if (this.current?.generation!==u[38]) this.current={generation:u[38],uploaded:0,parts:[]};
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

  // One Blob per batch instead of thousands of individual database files.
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
      if (!seen.has(entry)) {
        const {blob,raw}=await (entry.data||entry);
        seen.set(entry,{...append(blob||raw),compressed:!!blob});
      }
      return seen.get(entry);
    }
    const pictures=[];
    for (const {geometry,layers,phase,state} of frames) {
      pictures.push({phase,state,geometry:await encode(geometry),
        layers:layers && await Promise.all(layers.map(encode))});
    }
    const changes=pages.map(({surface,n,first,data})=>({surface,n,first,...append(data)}));
    return {pictures,changes,data:new Blob(pieces)};
  }

  class Writer {
    constructor(start,host) {
      this.id=crypto.randomUUID();
      this.start=start;
      this.tile=host.renderer.gpuTilegen;
      this.ms=host.fieldMs;
      this.models=new Map();
      this.frames=[];
      this.pages=[];
      this.count=this.size=0;
      this.work=reserve(this.id).catch(e=>this.fail(e));
    }
    fail(error) {
      if (!this.failed) console.warn('[Replay cache] Skipping index',error);
      return this.cancel();
    }
    cancel() {
      this.failed=true;
      return discard(this.id);
    }
    page(surface,block) {
      if (!this.failed) this.pages.push({surface,...block});
    }
    add(frame,models) {
      if (this.failed) return;
      if (models.current) this.models.set(models.current.generation,models.current);
      this.secret=models.secret;
      this.frames.push(frame);
      if (this.frames.length===BATCH) this.flush();
    }
    flush() {
      if (!this.frames.length || this.failed) return;
      const frames=this.frames, pages=this.pages, key=[this.id,this.count++];
      this.frames=[]; this.pages=[];
      this.work=this.work.then(async()=>{
        if (this.failed) return;
        const chunk=await pack(frames,pages);
        this.size+=chunk.data.size;
        if (this.size>LIMIT) throw Error('Cache size limit');
        if (!this.failed) await transaction(true,(_,chunks)=>chunks.add(chunk,key));
      }).catch(e=>this.fail(e));
    }
    async save(hash,record,sound) {
      try {
        this.flush();
        await this.work;
        if (this.failed) return;
        const models=Array.from(this.models.values(),({generation,uploaded,parts})=>
          ({generation,uploaded,data:new Blob(parts)}));
        const pcm=new Blob(sound.blocks);
        const size=this.size+pcm.size+models.reduce((n,m)=>n+m.data.size,0)+(this.secret?.size||0);
        const seconds=(record.fields-this.start)*this.ms/1000;
        if (size>LIMIT || !sound.length || Math.abs(sound.length/44100-seconds)>.25)
          throw Error('Cache incomplete or too large');
        await transaction(true,(_,chunks)=>chunks.add({models,pcm,length:sound.length,secret:this.secret},[this.id,this.count]));
        await publish({version:VERSION,hash,id:this.id,time:Date.now(),size,engine:window.ScudReplayFormat.ENGINE,
          start:this.start,fields:record.fields,tile:this.tile,ms:this.ms,count:this.count});
      } catch (error) { await this.fail(error); }
    }
  }

  // Warm only the selected item after navigation settles. Retain Blob
  // handles for geometry, never expand the whole race into memory.
  let selected,timer;
  function prime(record,renderer) {
    clearTimeout(timer);
    selected=null;
    if (!record?.cacheBytes) return;
    timer=setTimeout(()=>{
      const {hash}=record;
      const ready=read(hash,record,renderer);
      ready.catch(()=>{}); // load() handles invalid entries if Play is pressed
      selected={hash,ready};
    },120);
  }
  async function load(hash,record,renderer) {
    const ready=selected?.hash===hash?selected.ready:read(hash,record,renderer);
    prime();
    const data=await ready;
    if (data) void transaction(true,index=>{
      const req=index.get(hash);
      req.onsuccess=()=>{ if (req.result?.id===data.id) index.put({...req.result,time:Date.now()},hash); };
    }).catch(()=>{});
    return data;
  }
  async function read(hash,record,renderer) {
    const entry=await transaction(false,index=>index.get(hash));
    if (!entry) return null;
    const {id,version,engine,start,fields,tile,count}=entry;
    if (version!==VERSION || engine!==record.engine || start!==record.start || fields!==record.fields ||
        tile!==renderer.gpuTilegen || count!==Math.ceil((fields-start)/BATCH)) throw Error('Incompatible cache');
    const chunks=await transaction(false,(_,store)=>store.getAll(range(id)));
    if (chunks.length!==count+1) throw Error('Incomplete cache');
    const {models,pcm,length,secret}=chunks.pop();
    const frames=[], changes=[];
    for (const {pictures,data,changes:pages} of chunks) {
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
      for (const page of pages) changes.push({...page,batch:data});
    }
    if (frames.length!==fields-start || !length || pcm.size<length*4) throw Error('Missing cached frames');
    const [samples,sheet,buffers]=await Promise.all([
      pcm.arrayBuffer(),secret?.arrayBuffer(),Promise.all(models.map(async m=>{
        if (m.uploaded*96!==m.data.size) throw Error('Invalid cached models');
        return {...m,bytes:await m.data.arrayBuffer()};
      }))
    ]);
    return {id,frames,changes,audio:new Int16Array(samples),length,buffers,sheet,ms:entry.ms};
  }

  async function sizes() {
    const entries=await transaction(false,index=>index.getAll()).catch(()=>[]);
    return new Map(entries.filter(e=>e.version===VERSION && e.engine===window.ScudReplayFormat.ENGINE)
      .map(e=>[e.hash,e.size]));
  }
  window.ScudReplayCache={Models,Writer,load,remove,sizes,monitor,prime};
})();
