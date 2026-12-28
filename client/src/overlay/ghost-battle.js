'use strict';
(() => {
  const shell=window.ScudRedux, tracks=window.ScudGhostTrack;
  const format=window.ScudReplayFormat, storage=window.ScudReplayStorage;
  const CACHE='redux-last-ghost';
  let race;
  const requireSync=ok=>{ if (!ok) throw Error('The recording did not match this cabinet.'); };
  const readClock=v=>window.ScudAP.timing.readClock((off,type)=>type==='u8'?v.getUint8(off):v.getUint32(off));

  // Older SRR1 files have inputs only. Verify the tape once in an isolated
  // cabinet before the race. Never race a second simulation against the user.
  async function prepare(text,r,hash) {
    if (r.ghost) {
      const data=tracks.decode(r.ghost,r.ticks);
      requireSync(data);
      return data;
    }
    try {
      const cached=sessionStorage.getItem(CACHE);
      if (cached?.startsWith(hash)) {
        const data=tracks.decode(cached.slice(hash.length),r.ticks);
        if (data) return data;
      }
    } catch {}
    const {next}=await format.unpack(text);
    const [{EngineHost,CTL},zip]=await Promise.all([import('/engine-host.js'),shell.studioROM.arrayBuffer()]);
    const host=new EngineHost({});
    host.studio=host.unpaced=true;
    host.vsyncPresent=false;
    host.nextField=()=>Promise.resolve();
    let timer;
    try {
      await host.load();
      let ram=host.ramPtr;
      host.worker.addEventListener('message',({data})=>{if (data.t==='ram') ram=data.ram;});
      if (!(await host.importROM(new Uint8Array(zip))).ok) throw Error('Could not open the ROM.');
      const {backup,env}=shell.arcade.replaySetup(r);
      await host.writeFile('/save/ghost.bin',backup);
      const trace=new tracks.Trace(r.ticks+3);
      let check=0,n=0,finish;
      await new Promise((resolve,reject)=>{
        const fail=()=>reject(Error('Could not prepare the ghost. Try another recording.'));
        const guard=()=>{clearTimeout(timer);timer=setTimeout(fail,30000);};
        guard();
        host.onError=fail;
        host.present=packet=>{
          try {
            const h=host.heap(),u=new Uint32Array(h.buffer,packet,44);
            next(h,host.inputPtr);
            if (r.checks[check]?.[0]===n) requireSync(ram && shell.replays.signature(h,ram)===r.checks[check++][1]);
            if (n>=r.checks[0][0]) {
              const v=new DataView(h.buffer,ram),phase=v.getUint8(0x104004);
              if (phase===21) {
                requireSync(tracks.matches(r,v));
                trace.capture(h,ram,packet,r.car);
              } else if (phase===22 || phase===23) finish=readClock(v)||finish;
            }
            if (u[24] && u[29]) {
              Atomics.store(host.ctl,CTL.staticUploaded,u[36]);
              Atomics.store(host.ctl,CTL.staticGeneration,u[38]);
            }
            if (host.audioPtr) {
              const head=new Int32Array(h.buffer,host.audioPtr,2);
              Atomics.store(head,1,Atomics.load(head,0));
            }
            if (n%57===0) {
              guard();
              api.ui.progress('Tracing the original run',n/r.fields);
            }
            if (++n===r.fields) resolve();
          } catch (e) { reject(e); }
        };
        host.start({...env,M3_BACKUP:'/save/ghost.bin',DAYTO_WEB_INTERP:'1'});
      });
      requireSync(check===r.checks.length && finish?.raceTicks===r.ticks &&
        finish.lapTicks.length===r.laps && r.splits.every((t,i)=>finish.lapTicks[i]===t));
      const data=trace.finish(r.ticks);
      requireSync(data);
      try { sessionStorage.setItem(CACHE,hash+tracks.encode(data)); } catch {}
      return data;
    } finally {
      clearTimeout(timer);
      if (host.ctl) host.stop();
      else host.worker?.terminate();
      host.channel?.port1.close();
      host.channel?.port2.close();
    }
  }
  async function begin(ref,hash,setup) {
    race={ref,hash,field:0};
    shell.phase='ghost-load';
    shell.dismissLoader();
    api.ui.progress('Reading recording',0);
    try {
      const text=await storage.read(ref);
      const {record:r,next}=await format.unpack(text);
      requireSync(text.slice(5,69)===hash && tracks.eligible(r) && r.checks[0][0]>=r.start);
      race.record=r;
      if(setup && [4,5,6,7].includes(setup.car) && [0,1].includes(setup.gear)){
        race.setup=setup;
        race.custom=setup.car!==r.car||setup.gear!==r.gear;
      }
      race.next=next;
      race.start=r.checks[0][0];
      race.path=await prepare(text,r,hash);
      api.ui.progress('Setting up the grid',0);
      race.metres=tracks.distances(race.path);
      await shell.arcade.startGhost(race.custom?{...r,rules:{...r.rules,secretCars:0}}:r);
    } catch (e) {
      console.warn('[Ghost Battle]',e);
      failed();
    }
  }
  function end(message,clock) {
    if (!race || race.done) return;
    race.done=true;
    race.host?.setPaused(true);
    shell.phase='ghost-result';
    api.ui.result(message,clock);
  }
  function failed() { end('Recording unavailable or out of sync'); }
  function field(host,h,p,packet) {
    if (!race || race.done || race.finishing) return;
    try {
      race.host=host;
      const n=race.field++,r=race.record,b=window.ScudAP.engine.ram;
      const phase=b && h[b+0x104004];
      if(race.custom && !race.live){
        // Reuse the original course and direction. From car select, steer
        // the cabinet through its own menus instead of changing race RAM.
        const step=phase===17?h[b+0x180337]:-1;
        if(step>=3)race.selecting=true;
        if(!race.selecting)race.next(h,p);
        else if(phase!==21){
          h.fill(0,p,p+7);h[p+4]=128;
          if(step>=3&&step<=7){
            const car=step<=4,order=car?[4,6,5,7]:[0,1];
            const target=car?race.setup.car:race.setup.gear;
            const current=h[b+(car?0x104f47:0x104f46)];
            // Let the cabinet settle before confirming the new cursor.
            if(race.cursor!==car){race.cursor=car;race.settled=0;}
            if(!car){h[p]=16;race.timeLap=true;}
            if(current===target){
              race.settled=(race.settled||0)+1;
              h[p+5]=race.settled>=45 && n%75<34?255:0;
            }
            else {
              race.settled=0;
              if(n%16>=6)h[p+4]=order.indexOf(current)<order.indexOf(target)?255:1;
            }
          }
        }
        if(phase===19 && shell.phase==='ghost-load'){
          api.ui.live(r);shell.arcade.finishWarmup();void shell.arcade.resume();
        }
        if(phase!==21){requireSync(n<race.start+3600);return;}
        race.start=n;
      }
      if (n<race.start) {
        // Replay the recorded cabinet choices, including the Start modifier
        // for Time Lap. The first racing input always belongs to the player.
        race.next(h,p);
        if (phase===17 && h[b+0x180337]>=5 && h[b+0x180337]<=7 && (h[p]&16)) race.timeLap=true;
        if (shell.phase==='ghost-load') {
          if (n%20===0) api.ui.progress('Setting up the grid',n/race.start);
          if (phase===19 && n>=race.start-171) {
            api.ui.live(r);
            shell.arcade.finishWarmup();
            void shell.arcade.resume();
          }
        }
        return;
      }
      const view=new DataView(h.buffer,b);
      if (n===race.start) {
        race.live=true;
        requireSync(phase===21 && race.timeLap && tracks.matches(race.setup?{course:r.course,car:race.setup.car,gear:race.setup.gear}:r,view) && (race.custom ||
          shell.replays.signature(h,b)===r.checks[0][1]) && shell.phase==='play');
        host.renderer.ghost=new window.ScudGhostRenderer(host.renderer);
        if(race.setup && race.setup.car!==r.car)api.ui.rival?.(host.renderer.ghost);
      }
      if (phase===21) {
        const tick=view.getUint32(0x10400c),lap=view.getUint8(0x181298);
        host.renderer.ghost.update(h,packet,view,r.car,tracks.at(race.path,n-race.start+1));
        if (tick%6===1 || race.lap!==lap) {
          if (lap!==race.lap && lap>0 && lap<=r.laps) {
            const ticks=view.getUint32(0x105284+(lap-1)*4);
            if (ticks>0 && ticks<=tick) race.split={until:tick+142,gap:ticks-r.splits[lap-1]};
          }
          race.lap=lap;
          const split=tick<race.split?.until;
          const gap=tracks.gap(race.path,r.splits,lap,tick,view);
          api.ui.update(r,lap,tick,gap,split,tracks.advantage(race.metres,tick,gap),race.split?.gap);
        }
      } else if (phase===22 || phase===23) {
        const clock=readClock(view);
        if (clock) {
          requireSync(clock.lapTicks.length===r.laps);
          if(!api.ui.finish)return end(null,clock);
          race.finishing=true;
          host.renderer.ghost=null;
          api.ui.finish(clock.raceTicks-r.ticks);
          setTimeout(()=>end(null,clock),3200);
        } else if ((race.wait=(race.wait||0)+1)>90) failed();
      } else end(phase===26 || phase===27?'Time up':'Race interrupted');
    } catch (e) {
      console.warn('[Ghost Battle]',e);
      failed();
    }
  }
  const api=shell.ghost={
    begin,field,failed,
    get active() { return !!race; },
    get player() { return race?.setup; },
    get record() { return race?.record; },
    retry() { shell.arcade.retryGhost(race.ref,race.hash,race.setup); },
    leave() { shell.arcade.leaveGhost(race.hash); }
  };
})();
