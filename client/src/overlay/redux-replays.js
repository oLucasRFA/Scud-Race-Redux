'use strict';
(() => {
  const shell=window.ScudRedux, format=window.ScudReplayFormat, storage=window.ScudReplayStorage;
  const tape=new format.Tape(), deaths=[];
  let session, armed=false, rolling, active, last, stopped=false, write=Promise.resolve();
  let viewer=null,network,linkBuffer;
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
    const record=active;
    delete record.finishAt;
    active=null;
    armed=false;
    if (record.checks.at(-1)?.[0]!==last[0]) record.checks.push(last.slice());
    Object.assign(record,tape.snapshot(),{result,deaths:deaths.slice()});
    const size=linkBuffer && Atomics.load(new Int32Array(linkBuffer,0,1),0);
    write=write.then(async()=>{
      if (network) record.network={...network,size,blocks:await format.compressLink(linkBuffer,size)};
      const saved=await storage.store(await format.pack(record));
      if (!saved) sessionStorage.setItem('srr-warning','Replay saved locally. Choose a writable folder in Replays.');
    }).catch(error=>{
      console.warn('[Replays] Could not save',error);
      sessionStorage.setItem('srr-warning','Replay could not be saved. Check free space.');
    });
  }
  function record(h,p,b) {
    const n=tape.fields;
    if (!tape.push(h,p)) {
      save('retired');
      stopped=true;
      sessionStorage.setItem('srr-warning','Recording limit reached. Start a new cabinet to record again.');
      return;
    }
    if (!b) return;
    const phase=phaseOf(h,b);
    if (!active && phase===17 && (network || shell.phase==='play')) { armed=true; rolling=null; }
    if (!armed) return;
    if (!active && phase===19 && rolling===null) rolling=n;
    if (!active && phase===21) {
      const car=h[b+0x104f47], course=h[b+0x10faa4], gear=h[b+0x104f46];
      if (car>7 || course>4 || gear>1) return;
      const ap=window.ScudAP, env=ap.engine.env;
      const rules={...session,reverse:Number(env.DAYTO_REVERSE==='1'),secretCars:Number(env.DAYTO_SECRET_CARS==='1')};
      const paint=car>=4 && rules.customPaint && ap.garage ?
        window.ScudAPPaint.paintCode(car-4,ap.garage.design(car-4)):null;
      active={date:Date.now(),driver:window.ScudReduxProfiles.current().name,mode:network?'link':shell.mode,
        rules,start:rolling??n,course,car,gear,paint,place:0,laps:0,splits:[],ticks:0,checks:[]};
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
  // Simulate and verify the SRR once before enabling the timeline. The cabinet
  // stays parked at the last field. Only presentation moves during playback.
  const COMPLETE='Replay complete';
  function stop(v) {
    v.request++;
    clearTimeout(v.timer);
    v.cache?.sound.stop();
    v.clock=null;
  }
  function end(reason) {
    const v=viewer;
    stop(v);
    v.cache?.finish();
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
    if (v.paused || v.held || v.ended || v.goal!=null || v.clock || shell.phase!=='watch') return;
    const sound=v.cache.sound;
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
      if (v.ended) return;
      if (n===v.head) return end(COMPLETE);
      if (!tick || n>=v.nextUpdate) {
        v.nextUpdate=n+5;
        api.ui?.update(v);
      }
      if (opening) shell.checkVisibility();
      if (tick) tick();
      else start(v);
    } catch (error) {
      if (request!==v.request) return;
      console.warn('[Replays]',error);
      end('Replay interrupted');
    }
  }
  function seek(target,paused=viewer?.paused) {
    const v=viewer;
    if (!v?.cache || shell.phase!=='watch' || (v.ended && v.ended!==COMPLETE) || !Number.isFinite(target)) return;
    stop(v);
    v.ended=null;
    v.goal=Math.round(Math.max(v.record.start,Math.min(v.head,target)));
    v.paused=paused;
    api.ui?.update(v);
    void restore(v,v.goal,v.request);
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
  function play(host,h,p,b,packet) {
    const v=viewer, r=v.record;
    v.host=host;
    if (v.ended || v.head===v.target) return;
    const n=++v.head;
    v.next(h,p);
    if (r.deaths[v.death]===n) {
      v.death++;
      if (b && phaseOf(h,b)===21) h[b+0x104012]=h[b+0x104013]=0;
    }
    const check=r.checks[v.check];
    if (check && check[0]===n) {
      if (!b || signature(h,b)!==check[1]) {
        console.warn('[Replays] Divergence at field',n,'phase',phaseOf(h,b),signature(h,b),check[1]);
        return end('Replay out of sync');
      }
      v.check++;
    }
    if (host.renderer && packet!=null) {
      host.renderer.replayCamera=v.camera;
      v.cache??=new window.ScudReplayFrames(host);
      v.cache.capture(n,h,packet,phaseOf(h,b),r.car,r.start);
    }
    v.field=n+1;
    if (n!==v.target) {
      if (n%12===0) api.ui?.update(v);
      return;
    }
    host.setPaused(true);
    if (!v.cache?.frames.length) return end(COMPLETE); // headless verification
    v.cache.finish();
    // EngineHost still has to upload this packet and acknowledge its models.
    v.goal=r.start;
    const request=v.request;
    queueMicrotask(()=>{
      if (request===v.request) void restore(v,r.start,request);
    });
  }
  async function watch(ref) {
    shell.phase='replay-load';
    shell.loading('Opening replay…');
    try {
      const {record,next}=await format.unpack(await storage.read(ref));
      if (record.network) linkBuffer=await format.expandLink(record.network);
      viewer={record,next,ref,field:0,head:-1,check:0,death:0,paused:false,
        goal:null,held:false,request:0,target:record.fields-1,camera:new window.ScudReplayCamera()};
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
    get linked() { return !!network; },
    link(host,env) {
      if (!viewer) {
        if (!session || host.studio) return;
        const opt=k=>Number(env['DAYTO_CENTRAL_'+k]);
        network={nodes:opt('NODES'),node:opt('NODE'),delay:opt('DELAY'),async:opt('ASYNC'),predict:opt('PREDICT'),smooth:opt('SMOOTH')};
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
    pause,seek,step,hold,watch,
    close() { if (viewer) stop(viewer); },
    failed() { if (viewer) end('Replay interrupted'); },
    death() { if (active && deaths.length<256) deaths.push(tape.fields); },
    flush() {
      stopped=true;
      save(active?.finishAt!=null?'finish':'retired');
      return write;
    },
    field(host,h,p,packet) {
      if (stopped || (!session && !viewer)) return;
      const ram=window.ScudAP.engine.ram;
      try {
        if (viewer) play(host,h,p,ram,packet);
        else record(h,p,ram);
      } catch (error) {
        console.warn('[Replays]',error);
        if (viewer) end('Replay interrupted');
        else stopped=true;
      }
    }
  };
})();
