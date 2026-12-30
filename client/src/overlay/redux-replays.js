'use strict';
(() => {
  const shell=window.ScudRedux, format=window.ScudReplayFormat, storage=window.ScudReplayStorage;
  let tape=new format.Tape();
  const deaths=[];
  let session, armed=false, rolling, active, last, stopped=false, write=Promise.resolve();
  let trace;
  let viewer=null,network,linkBuffer,models,live;
  const disk=window.ScudReplayCache;
  function cacheFailure(error) {
    console.warn('[Replay cache]',error);
    (live||viewer?.cache)?.writer?.fail(error);
    live=null;
    models=null;
  }
  // Sample while the worker is waiting. Do not base anything on RAF, wall
  // time, frame skips, the UI poll rate or how long the pause menu is open.
  const phaseOf=(h,b)=>h[b+0x104004];
  function signature(h,b) {
    let value=0;
    for (const i of [0x104004,0x10faa4,0x104f47,0x104f46,0x181298,0x1812d4,
      0x10400c,0x10400d,0x10400e,0x10400f,0x104012,0x104013,0x10525c]) {
      value=(Math.imul(value,31)+h[b+i])>>>0;
    }
    return value;
  }
  function save(result) {
    if (!active) return;
    const record=active, index=live;
    index?.finish();
    live=null;
    delete record.finishAt;
    active=null;
    armed=false;
    if (record.checks.at(-1)?.[0]!==last[0]) record.checks.push(last.slice());
    Object.assign(record,tape.snapshot(),{result,deaths:deaths.slice()});
    const path=result==='finish' && trace?.finish(record.ticks);
    trace=null;
    if (path) record.ghost=window.ScudGhostTrack.encode(path);
    const size=linkBuffer && Atomics.load(new Int32Array(linkBuffer,0,1),0);
    write=write.then(async()=>{
      if (network) record.network={...network,size,blocks:await format.compressLink(linkBuffer,size)};
      const text=await format.pack(record);
      const saved=await storage.store(text);
      if (index?.writer) await index.writer.save(text.slice(5,69),record,index.sound,new Blob([text]).size);
      if (!saved) sessionStorage.setItem('srr-warning','Replay saved locally. Choose a writable folder in Replays.');
    }).catch(error=>{
      console.warn('[Replays] Could not save',error);
      sessionStorage.setItem('srr-warning','Replay could not be saved. Check free space.');
    });
  }
  function record(host,h,p,b,packet) {
    const n=tape.fields;
    if (!tape.push(h,p)) {
      save('retired');
      stopped=true;
      sessionStorage.setItem('srr-warning','Recording limit reached. Start a new cabinet to record again.');
      return;
    }
    if (!b) return;
    const phase=phaseOf(h,b);
    if (!network && window.ScudReduxCars?.active) { armed=false; rolling=null; stopped=true; return; }
    if (!active && phase===17 && (network || shell.phase==='play')) { armed=true; rolling=null; }
    if (!armed) return;
    if (!active && phase===19 && rolling===null) rolling=n;
    if (!active && phase===21) {
      const car=h[b+0x104f47], course=h[b+0x10faa4], gear=h[b+0x104f46];
      if (car>7 || course>4 || gear>1) return;
      const ap=window.ScudAP, env=host.splitEnv||ap.engine.env;
      const rules={...session,reverse:Number(env.DAYTO_REVERSE==='1'),secretCars:Number(env.DAYTO_SECRET_CARS==='1')};
      const garage=host.split?host.renderer.splitGarage:ap.garage;
      const paint=car>=4 && rules.customPaint && garage ?
        window.ScudAPPaint.paintCode(car-4,garage.design(car-4)):null;
      active={date:Date.now(),driver:host.splitDriver||window.ScudReduxProfiles.current().name,mode:network?'link':shell.mode,
        rules,start:rolling??n,course,car,gear,paint,place:0,laps:0,splits:[],ticks:0,checks:[]};
    }
    if (active?.mode==='local' && active.rules.raceMode===2 && phase===21 && window.ScudGhostTrack) {
      trace??=new window.ScudGhostTrack.Trace();
      trace.capture(h,b,packet,active.car);
    }
    if (models && !live?.writer?.failed && (active || rolling!=null)) {
      try {
        live??=new window.ScudReplayFrames(host,true);
        live.capture(n,h,packet,phase,active?.car,active?.start??rolling,models,b,network);
      } catch (error) { cacheFailure(error); }
    }
    if (!active) return;
    if (!last) last=[0,0];
    last[0]=n;
    last[1]=signature(h,b);
    if (!active.checks.length || n%57===0) active.checks.push(last.slice());
    if (phase>=21 && phase<=23) {
      const lap=h[b+0x181298];
      if (lap<=100) active.laps=Math.max(active.laps,lap);
    }
    if (phase===22 || phase===23) {
      const pos=h[b+0x10525c];
      active.place=pos<40?pos+1:0;
      const view=new DataView(h.buffer,b);
      const clock=window.ScudAP.timing?.readClock((off,type)=>type==='u8'?view.getUint8(off):view.getUint32(off));
      if (clock) { active.ticks=clock.raceTicks; active.splits=clock.lapTicks; }
      active.finishAt??=n;
      if (n-active.finishAt>=90) save('finish');
    } else if (active.finishAt!=null) save('finish');
    else if (phase===26 || phase===27) save('timeout');
    // Linked cabinets synchronize their results in 30/31 before Time Up.
    else if (phase!==21 && !(network && (phase===30 || phase===31))) save('retired');
  }
  // For a cache miss, simulate and verify the SRR once before enabling the timeline. The cabinet
  // stays parked at the last field. Only presentation moves during playback.
  const COMPLETE='Replay complete';
  function stop(v) {
    v.request++;
    clearTimeout(v.timer);
    (v.output||v.cache?.sound)?.stop();
    v.clock=null;
  }
  function end(reason) {
    const v=viewer;
    stop(v);
    v.cache?.finish();
    if (reason!==COMPLETE && v.cache?.writer && v.head<v.target) v.cache.writer.cancel();
    v.host?.setPaused(true);
    v.ended=reason;
    v.paused=true;
    v.goal=null;
    if (shell.phase==='replay-load') {
      shell.arcade.finishWarmup();
      shell.dismissLoader();
      shell.phase='watch';
    }
    api.ui?.update(v);
  }
  function start(v) {
    if (v.buffering || v.paused || v.held || v.ended || v.goal!=null || v.clock || shell.phase!=='watch') return;
    if (v.head<v.target && v.head-v.field<20 && !(v.field===v.record.start+1 && v.prefix>v.field)) {
      v.buffering=true;
      api.ui?.update(v);
      return;
    }
    const sound=v.output||v.cache.sound;
    const ms=v.host.fieldMs||17.385;
    const first=v.field-1;
    const running=sound.start(first-v.record.start,ms);
    const time=running?()=>sound.elapsed():()=>performance.now();
    const base=running?0:time();
    const request=v.request;
    v.clock={first,ms};
    function tick() {
      if (request!==v.request) return;
      // Autoplay may have been blocked until the first user gesture.
      // Switch from wall time to audio at the currently visible field.
      if (!running && sound.available) {
        v.clock=null;
        return start(v);
      }
      const elapsed=time()-base;
      const n=first+Math.floor(elapsed/ms);
      if (n>=v.field) {
        if (n>v.head && v.head<v.target) {
          stop(v);
          v.buffering=true;
          api.ui?.update(v);
          return;
        }
        void restore(v,Math.min(n,v.head),request,tick);
        return;
      }
      // A slow draw can drop a picture, never delay or replay its audio.
      v.timer=setTimeout(tick,Math.max(1,(v.field-first)*ms-elapsed));
    }
    tick();
  }
  async function restore(v,n,request,tick) {
    try {
      if (n>=v.prefix && v.stream && v.cache!==v.stream) {
        v.cache.retire();
        v.cache=v.stream;
      }
      const commit=await v.cache.prepare(n);
      if (request!==v.request || v!==viewer) return;
      commit();
      v.field=n+1;
      v.goal=null;
      const opening=shell.phase==='replay-load';
      if (opening) {
        shell.arcade.finishWarmup();
        shell.dismissLoader();
        shell.phase='watch';
      }
      v.host.pendingDraw=false;
      v.host.draw(1);
      api.ui?.drawInputs?.(v,n);
      if (v.ended) return;
      if (n===v.target) return end(COMPLETE);
      if (!tick || n>=v.nextUpdate) {
        v.nextUpdate=n+5;
        api.ui?.update(v);
      }
      if (opening) shell.checkVisibility();
      if (tick) tick();
      else start(v);
    } catch (error) {
      if (request!==v.request) return;
      if (v.cached) {
        stop(v);
        cancelBuild(v);
        v.camera.destroy();
        await disk.remove(v.hash);
        return shell.arcade.playReplay(v.ref);
      }
      console.warn('[Replays]',error);
      end('Replay interrupted');
    }
  }
  function seek(target,paused=viewer?.paused) {
    const v=viewer;
    if (!v?.cache || shell.phase!=='watch' || (v.ended && v.ended!==COMPLETE) || !Number.isFinite(target)) return;
    stop(v);
    v.ended=null;
    v.goal=Math.round(Math.max(v.record.start,Math.min(v.target,target)));
    v.buffering=false;
    v.waiting=v.goal>v.head;
    v.paused=paused;
    api.ui?.update(v);
    if (!v.waiting) void restore(v,v.goal,v.request);
  }
  function step(delta) {
    if (viewer) seek((viewer.goal??(viewer.field-1))+delta);
  }
  // The transport owns the playhead while pressed. Play/pause remains the
  // user's intent, including changes made before an async seek completes.
  function hold(value) {
    const v=viewer;
    if (!v || v.held===value) return;
    v.held=value;
    if (!value) start(v);
  }
  function pause(value=true) {
    const v=viewer;
    if (!v?.cache || shell.phase!=='watch' || v.ended || v.paused===value) return;
    v.paused=value;
    if (value && v.clock) stop(v);
    if (!value) start(v);
    api.ui?.update(v);
  }
  function input(v,n,h,p,b) {
    const r=v.record;
    v.next(h,p);
    if (r.deaths[v.death]===n) {
      v.death++;
      if (b && phaseOf(h,b)===21) h[b+0x104012]=h[b+0x104013]=0;
    }
    const check=r.checks[v.check];
    if (check && check[0]===n) {
      if (!b || signature(h,b)!==check[1]) {
        console.warn('[Replays] Divergence at field',n,'phase',phaseOf(h,b),signature(h,b),check[1]);
        throw Error('Replay out of sync');
      }
      v.check++;
    }
  }
  // The viewer owns the display and the audio clock. A disposable cabinet
  // verifies the input tape and builds the remaining pictures independently.
  function cancelBuild(v) {
    v.cancel?.();
    v.cancel=null;
  }
  function advance(v,n) {
    const stream=v.stream;
    v.indexField=n;
    if (n>=v.prefix && stream.sound.length>=v.output.length) {
      v.output.blocks=stream.sound.blocks;
      v.output.length=stream.sound.length;
      v.head=n;
      v.output.growing=n<v.target;
    }
    if (v.waiting && v.goal<=v.head &&
        (shell.phase!=='replay-load' || v.head===v.target || v.head-v.goal>=60)) {
      v.waiting=false;
      void restore(v,v.goal,v.request);
    }
    // Keep enough lead for decoding and for the audio scheduler. A slower
    // cabinet buffers at a field boundary rather than skipping ahead.
    if (v.buffering && (v.head===v.target || (n>=v.record.start && v.head-v.field>=60))) {
      v.buffering=false;
      start(v);
    }
    if (n%12===0 || n===v.target) api.ui?.update(v);
  }
  async function rebuild(v,seed) {
    const r=v.record;
    let host, closed=false, watchdog;
    const models=new disk.Models();
    v.cancel=()=>{
      closed=true;
      clearTimeout(watchdog);
      if (host?.ctl) {
        host.stop();
        if (v.stream) v.stream.host=v.stream.sound.host=v.host;
      }
      else host?.worker?.terminate();
      if (v.head<v.target) {
        v.stream?.writer?.cancel();
        v.stream?.finish();
      }
    };
    function fail(error) {
      if (closed) return;
      console.warn('[Replays] Background indexing stopped',error);
      cancelBuild(v);
      end('Replay interrupted');
    }
    try {
      const [{EngineHost,CTL},zip]=await Promise.all([import('/engine-host.js'),shell.studioROM.arrayBuffer()]);
      if (closed) return;
      const link=r.network?new (await import('/central-link-net.js')).CentralLinkNet():null;
      if (closed) return;
      host=new EngineHost({link});
      host.studio=true; // never replace the real cabinet's AP or input pointers
      host.unpaced=true;
      // Each present already arrives in a separate worker message.
      host.nextField=()=>Promise.resolve();
      host.vsyncPresent=false;
      host.fieldMs=v.host.fieldMs;
      host.onError=(_,reason)=>fail(reason);
      await host.load();
      if (closed) return;
      host.interp=v.host.interp;
      let ram=host.ramPtr;
      host.worker.addEventListener('message',({data})=>{ if (data.t==='ram') ram=data.ram; });
      if (!(await host.importROM(new Uint8Array(zip))).ok) throw Error('Replay ROM unavailable');
      if (closed) return;
      const {backup,env}=shell.arcade.replaySetup(r);
      await host.writeFile('/save/replay.bin',backup);
      if (closed) return;
      const renderer=v.host.renderer;
      host.renderer=renderer;
      const cache=v.stream=new window.ScudReplayFrames(host);
      cache.resume(v.cache,seed);
      seed=null;
      let n=-1;
      function guard() {
        clearTimeout(watchdog);
        watchdog=setTimeout(()=>fail(Error('Replay cabinet stalled')),30000);
      }
      guard();
      host.present=packet=>{
        if (closed) return;
        try {
          const h=host.heap(), u=new Uint32Array(h.buffer,packet,44);
          if (!(++n%60)) guard();
          input(v,n,h,host.inputPtr,ram);
          models.observe(host,h,packet);
          cache.capture(n,h,packet,phaseOf(h,ram),r.car,r.start,models,ram,r.network);
          if (n>=r.start && u[24] && u[29]) {
            cache.uploadModels(h,u);
            Atomics.store(host.ctl,CTL.staticUploaded,u[36]);
            Atomics.store(host.ctl,CTL.staticGeneration,u[38]);
          }
          if (u[28] && renderer.gpuTilegen) new Uint32Array(h.buffer,u[27],13).fill(0);
          advance(v,n);
          if (n===v.target) {
            if (v.head!==n) throw Error('Missing replay audio');
            cache.finish();
            write=cache.writer.save(v.hash,r,cache.sound,v.fileBytes);
            cancelBuild(v);
          }
        } catch (e) { fail(e); }
      };
      host.start({...env,M3_BACKUP:'/save/replay.bin',DAYTO_WEB_INTERP:'1',
        ...(!renderer.gpuTilegen?{DAYTO_WEB_CPU_TILEGEN:'1'}:{}),
        ...(host.fieldMs<17?{M3_SOUND_FIELD_US:'16667'}:{})});
    } catch (e) { fail(e); }
  }
  function play(host,h,p,b,packet) {
    const v=viewer, r=v.record;
    v.host=host;
    if (v.ended || v.head===v.target) return;
    const n=++v.head;
    try { input(v,n,h,p,b); }
    catch { return end('Replay out of sync'); }
    if (host.renderer && packet!=null) {
      host.renderer.replayCamera=v.camera;
      v.cache??=new window.ScudReplayFrames(host);
      v.cache.capture(n,h,packet,phaseOf(h,b),r.car,r.start,models,b,r.network);
    }
    v.field=n+1;
    if (n!==v.target) {
      if (n%12===0) api.ui?.update(v);
      return;
    }
    host.setPaused(true);
    if (!v.cache?.frames.length) return end(COMPLETE); // headless verification
    v.cache.finish();
    if (v.cache.writer) write=v.cache.writer.save(v.hash,r,v.cache.sound,v.fileBytes);
    // EngineHost still has to upload this packet and acknowledge its models.
    v.goal=r.start;
    const request=v.request;
    queueMicrotask(()=>{
      if (request===v.request) void restore(v,r.start,request);
    });
  }
  function createViewer(record,ref,hash) {
    const camera=new window.ScudReplayCamera(record.network);
    const v={record,ref,hash,field:0,head:-1,check:0,death:0,paused:false,
      goal:null,held:false,request:0,target:record.fields-1,camera};
    camera.paint=record.paint?window.ScudAPPaint.parsePaintCode(record.paint):null;
    camera.redraw=()=>{
      if(viewer===v && (v.paused || v.held) && shell.phase==='watch')v.host?.draw?.(1);
    };
    if(camera.rivals)camera.rivals.redraw=camera.redraw;
    return v;
  }
  // Both full and partial hits can use the probed renderer immediately.
  // Only a partial hit needs a background cabinet.
  async function open(ref) {
    shell.loading();
    await write;
    let hash;
    try {
      const text=await storage.read(ref);
      const {record,next}=await format.unpack(text);
      hash=text.slice(5,69);
      const data=await disk?.load(hash,record,shell.arcade.studioRenderer());
      if (data || (disk && shell.studioROM && shell.arcade.cachedReplay)) {
        shell.phase='replay-load';
        const v=viewer=createViewer(record,ref,hash);
        v.cached=true;
        v.host=await shell.arcade.cachedReplay(record);
        if (data) v.host.fieldMs=data.ms;
        v.host.renderer.replayCamera=v.camera;
        v.cache=new window.ScudReplayFrames(v.host);
        if (data) v.cache.hydrate(data,record.start);
        else v.fileBytes=new Blob([text]).size;
        v.head=(data?.end??record.start)-1;
        if (v.head<v.target) {
          v.next=next;
          v.prefix=v.head+1;
          v.output=v.cache.sound;
          v.output.growing=true;
          if (record.network) linkBuffer=await format.expandLink(record.network);
          void rebuild(v,data?.seed);
        }
        v.goal=record.start;
        api.ui?.watch(v);
        if (!data) {
          v.waiting=true;
          return;
        }
        return restore(v,record.start,v.request);
      }
    } catch (error) {
      console.warn('[Replay cache] Rebuilding',error);
      if (hash) await disk?.remove(hash);
    }
    return shell.arcade.playReplay(ref);
  }
  async function watch(ref) {
    shell.phase='replay-load';
    shell.loading();
    try {
      const text=await storage.read(ref);
      const {record,next}=await format.unpack(text);
      if (record.network) linkBuffer=await format.expandLink(record.network);
      viewer=createViewer(record,ref,text.slice(5,69));
      if (disk) viewer.fileBytes=new Blob([text]).size;
      viewer.next=next;
      api.ui?.watch(viewer);
      await shell.arcade.startReplay(record);
    } catch (error) {
      console.warn('[Replays]',error);
      viewer=null;
      shell.dismissLoader();
      api.ui?.open('keyboard','Could not play this replay.');
    }
  }
  const api=shell.replays={
    begin(rules) { session=rules; },
    // splitAudio has flushed the previous cabinet. Record one input tape
    // and its consumed link events, without indexing four GPU streams live.
    beginSplit(host,env,seat,playerNumber) {
      tape=new format.Tape();
      deaths.length=0;
      armed=stopped=false;
      rolling=active=last=trace=live=models=null;
      session=window.ScudReduxRace.normalize({playerNumber,customPaint:Number(seat.paint)});
      host.splitEnv=env;
      host.splitDriver=window.ScudReduxProfiles.list().find(p=>p.id===seat.profile)?.name||'Player 1';
      host.recordSplit=(h,p)=>{
        if(stopped)return;
        try { record(host,h,p,seat.ram); }
        catch(error) {
          stopped=true;
          console.warn('[Replays] Split recording stopped',error);
        }
      };
      api.link(host,env);
    },
    get linked() { return !!network; },
    link(host,env) {
      if (!viewer) {
        if (!session || (host.studio&&!host.recordSplit)) return;
        const opt=k=>Number(env['DAYTO_CENTRAL_'+k]??1);
        network={nodes:opt('NODES'),node:opt('NODE'),delay:opt('DELAY'),async:opt('ASYNC'),predict:opt('PREDICT'),smooth:opt('SMOOTH')};
        if(host.link?.liveries?.enabled && session.customPaint)network.paints=host.link.liveries.codes;
        try { linkBuffer=new SharedArrayBuffer(format.LINK_LIMIT+4); }
        catch {
          stopped=true;
          sessionStorage.setItem('srr-warning','Insufficient memory for linked recording.');
          return;
        }
      }
      host.worker.postMessage({t:'replayLink',buffer:linkBuffer,playback:!!viewer});
    },
    get watching() { return !!viewer; },
    get viewer() { return viewer; },
    signature,pause,seek,step,hold,watch,open,
    close() { if (viewer) { stop(viewer); cancelBuild(viewer); viewer.camera.destroy(); } return write; },
    failed() { if (viewer) { cancelBuild(viewer); end('Replay interrupted'); } },
    death() { if (active && deaths.length<256) deaths.push(tape.fields); },
    flush() {
      stopped=true;
      if (!active) live?.writer?.cancel();
      save(active?.finishAt!=null?'finish':'retired');
      return write;
    },
    field(host,h,p,packet) {
      if (stopped || viewer?.cached || (!session && !viewer)) return;
      if (disk && host.renderer && packet!=null && models!==null) {
        try {
          models??=new disk.Models();
          models.observe(host,h,packet);
        } catch (error) { cacheFailure(error); }
      }
      const ram=window.ScudAP.engine.ram;
      try {
        if (viewer) play(host,h,p,ram,packet);
        else record(host,h,p,ram,packet);
      } catch (error) {
        console.warn('[Replays]',error);
        if (viewer) end('Replay interrupted');
        else stopped=true;
      }
    }
  };
})();
