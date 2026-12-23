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
  // head is the last simulated field. field-1 is the picture on screen.
  // Only play() advances the SRR reader, link, death events and signatures.
  const COMPLETE='Replay complete';
  function end(reason) {
    const v=viewer;
    ++v.request;
    clearTimeout(v.timer);
    v.host?.setPaused(true);
    v.ended=reason;
    v.paused=true;
    v.goal=null;
    shell.arcade.finishWarmup();
    if (shell.phase!=='watch') {
      shell.dismissLoader();
      shell.phase='watch';
    }
    api.ui?.update(v);
  }
  function live(v) {
    v.goal=null;
    shell.arcade.finishWarmup();
    if (v.field===v.record.fields) return end(COMPLETE);
    v.host.setPaused(v.paused);
    api.ui?.update(v);
  }
  function cachedTick(v) {
    if (v.paused || v.ended) return;
    if (v.field>v.head) return live(v);
    const now=performance.now();
    v.due=Math.max(now-50,(v.due??now)+(v.host.fieldMs||17.385));
    v.timer=setTimeout(()=>restore(v,v.field,v.request,true),Math.max(0,v.due-now));
  }
  async function restore(v,target,request,ticking=false) {
    try {
      const n=Math.min(target,v.head);
      const cache=v.cache;
      const commit=cache && cache.at!==n ? await cache.prepare(n) : null;
      if (request!==v.request || v!==viewer) return;
      commit?.();
      if (target>v.head) {
        // Only run fields we haven't seen yet. Keep the old picture visible.
        shell.arcade.skipReplay();
        v.host.setPaused(false);
        return;
      }
      v.field=n+1;
      v.goal=null;
      if (v.host.reduxWarmup) shell.arcade.finishWarmup();
      v.host.pendingDraw=false;
      v.host.draw?.(1);
      if (ticking) cache?.playSound(n);
      if (n===v.head) return live(v);
      if (!ticking || n%6===0) api.ui?.update(v);
      cachedTick(v);
    } catch (error) {
      if (request!==v.request) return;
      console.warn('[Replays]',error);
      end('Replay interrupted');
    }
  }
  function seek(target,paused=viewer?.paused) {
    const v=viewer;
    if (!v?.host || shell.phase!=='watch' || (v.ended && v.ended!==COMPLETE) || !Number.isFinite(target)) return;
    target=Math.round(Math.max(v.record.start,Math.min(v.record.fields-1,target)));
    ++v.request;
    clearTimeout(v.timer);
    v.due=null;
    v.ended=null;
    v.goal=target;
    v.paused=paused;
    v.host.setPaused(true);
    api.ui?.update(v);
    // A field already released to the worker must finish its upload first.
    if (!v.host.inFlight) void restore(v,target,v.request);
  }
  function step(delta) {
    if (viewer) seek((viewer.goal??(viewer.field-1))+delta,true);
  }
  function pause(value=true) {
    const v=viewer;
    if (!v?.host || shell.phase!=='watch' || v.ended || v.paused===value) return;
    if (v.goal!=null || v.field<=v.head || v.host.inFlight) return seek(v.field-1,value);
    v.paused=value;
    v.host.setPaused(value);
    api.ui?.update(v);
  }
  function play(host,h,p,b,packet) {
    const v=viewer, r=v.record;
    v.host=host;
    if (v.ended) return;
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
    if (shell.phase==='replay-load') {
      v.field=n+1;
      if (n<v.target) {
        if (n%12===0) api.ui?.update(v);
        return;
      }
      shell.dismissLoader();
      shell.phase='watch';
      live(v);
      shell.checkVisibility();
      return;
    }
    if (v.goal!=null && n>v.goal) {
      host.setPaused(true);
      shell.arcade.skipReplay();
      const request=v.request;
      queueMicrotask(()=>{ if (request===v.request) void restore(v,v.goal,request); });
      return;
    }
    if (v.goal!=null && n<v.goal) {
      if (host.paused) { shell.arcade.skipReplay(); host.setPaused(false); }
      if (n%12===0) api.ui?.update(v);
      return;
    }
    v.field=n+1;
    if (v.goal!==null || n===r.fields-1) return live(v);
    if (n%6===0) api.ui?.update(v);
  }
  async function watch(ref) {
    shell.phase='replay-load';
    shell.loading('Opening replay…');
    try {
      const {record,next}=await format.unpack(await storage.read(ref));
      if (record.network) linkBuffer=await format.expandLink(record.network);
      viewer={record,next,ref,field:0,head:-1,check:0,death:0,paused:false,
        goal:null,request:0,target:record.start,camera:new window.ScudReplayCamera()};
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
    pause,seek,step,watch,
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
