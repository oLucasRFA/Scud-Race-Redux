'use strict';
(function(root){
  // Use the pinned transport's offsets, but a single ring shared by all
  // local workers. Only status messages need to cross the UI thread.
  function connect(count,layout) {
    const shared=new SharedArrayBuffer(layout.bytes);
    const head=new Int32Array(shared,0,layout.headWords);
    const pub=new Int32Array(shared,layout.pub,layout.nodes);
    Atomics.store(head,layout.OPEN,1);
    function wake() {
      Atomics.add(head,layout.NOTIFY,1);
      Atomics.notify(head,layout.NOTIFY);
    }
    return Array.from({length:count},(_,node)=>({
      node,shared,layout:{...layout,splitNode:node},
      get isLinked(){return Atomics.load(head,layout.LINKED)===1;},
      get recordCount(){return Array.from(pub,(_,i)=>i===node?0:Atomics.load(pub,i));},
      // The worker already wrote these flags before notifying EngineHost.
      open(){},setLinked(){},setJoined:wake,close:wake,
      disconnect(){Atomics.store(new Int32Array(shared,layout.joined,layout.nodes),node,2);wake();}
    }));
  }
  // Four engines already share the CPU with their sound boards. On
  // smaller CPUs, avoid four more concurrent scene builders at the start.
  function sceneOptions(count,threads) {
    return count===4&&threads>0&&threads<=12?{DAYTO_ASYNC_SCENE:'0'}:{};
  }
  function controller(seat,keys,launch,fail) {
    let gear=0,previous=0;
    return {write(heap,p) {
      heap.fill(0,p,p+12);
      heap[p+4]=128;
      const phase=seat.ram?heap[seat.ram+0x104004]:0;
      seat.phase=phase;
      if(!launch.result().done) {
        heap[p]=launch.tick({phase}).buttons;
        if(launch.result().failed) fail(Error(launch.result().failed));
        return;
      }
      const keyboard=seat.device==='keys';
      const pad=keyboard?null:navigator.getGamepads()[seat.device];
      if(!keyboard&&!pad?.connected) return;
      const binding=code=>seat.bindings?.[code]??code;
      const down=(button,key)=>keyboard?keys.has(binding(key)):!!pad.buttons[binding(button)]?.pressed;
      const trigger=(button,key)=>keyboard?Number(keys.has(binding(key))):pad.buttons[binding(button)]?.value||0;
      const axis=pad?.axes[0]||0;
      const steer=down(14,'ArrowLeft')?-1:down(15,'ArrowRight')?1:
        Math.sign(axis)*Math.max(0,Math.abs(axis)-.14)/.86;
      heap[p+4]=Math.round(128+127*steer);
      heap[p+5]=Math.round(255*Math.max(trigger(7,'ArrowUp'),trigger(0,'Space')));
      heap[p+6]=Math.round(255*Math.max(trigger(6,'ArrowDown'),trigger(1,'KeyB')));
      const shift=Number(down(5,'KeyE'))-Number(down(4,'KeyQ'));
      if(shift&&shift!==previous&&phase===21) gear=Math.max(1,Math.min(4,gear+shift));
      previous=shift;
      if(down(9,'Enter')) heap[p]|=16;
      for(let i=0;i<4;i++) if(down([2,3,12,13][i],'Digit'+(i+1))) heap[p+2]|=1<<i;
      if(gear) heap[p+2]|=16<<(gear-1);
    }};
  }
  // Read only this cabinet's RAM at the field boundary, before the worker
  // is released. A time-out also writes a rank, including during link sync.
  function results(seat,profiles,rules,timing) {
    const profile=seat.profile;
    let race,lastRank,rank,stable=0,done=false,syncing=false;
    function save(position) {
      done=true;
      const result={...race,position,date:Date.now()};
      let saved=false;
      if(profile) {
        try {saved=profiles.record(profile,result);}
        catch(error) {console.warn('[Split] Result unavailable',error);}
      }
      seat.onResult?.(result,saved);
    }
    function field(heap) {
      const base=seat.ram;
      if(done||!base||base+0x1812d4>=heap.length) return;
      const phase=heap[base+0x104004];
      if(phase===21) {
        if(!race) {
          const variant=rules.COURSES.find(([id])=>id===heap[base+0x10faa4])?.[1];
          const car=rules.CARS.find(([id])=>id===heap[base+0x104f47])?.[1];
          const transmission=['Automatic','Manual'][heap[base+0x104f46]];
          if(!variant||!car||!transmission) return;
          race={mode:'split',raceMode:'standard',id:crypto.randomUUID(),
            variant,car,transmission,laps:0,overtakes:0};
        }
        const live=heap[base+0x1812d4];
        if(live<40) {
          if(lastRank>live) race.overtakes+=lastRank-live;
          lastRank=live;
        }
      }
      if(!race) return;
      syncing=phase===30||phase===31;
      if(phase===21||phase===22||phase===23) {
        const laps=heap[base+0x181298];
        if(laps<=6) race.laps=Math.max(race.laps,laps);
      }
      if(phase===22||phase===23) {
        const place=heap[base+0x10525c]+1;
        stable=place===rank?stable+1:1;
        rank=place;
        if(!race.raceTicks) {
          const view=new DataView(heap.buffer,heap.byteOffset+base);
          const clock=timing?.readClock((off,type)=>type==='u8'?view.getUint8(off):view.getUint32(off));
          if(clock) Object.assign(race,clock);
        }
        if(rank<=40&&stable>=8&&(race.raceTicks||stable>=90)) save(rank);
      } else if(stable) flush();
      else if(phase===26||phase===27) save(null);
    }
    function flush() {
      // A confirmed finish can outlive a short result screen. Never turn
      // an interrupted race or a time-up rank into a finish.
      if(done) return;
      if(stable&&rank<=40) save(rank);
      else if(syncing&&!stable) save(null);
    }
    return {field,flush};
  }
  // Build every cabinet before releasing the first worker. The arcade link
  // owns the countdown, race clock and course selection.
  function session(seats,keys,notify,fail,mirror,online) {
    let closed=false,watch,playing=false,paused=false,audio,muted;
    function pause(value) {
      if(closed||!playing||paused===value) return false;
      paused=value;
      for(const h of hosts) {
        h.setPaused(value);
        if(!value) h.ideal=undefined;
      }
      if(value) {
        muted=audio?.muted;
        audio?.setMuted(true);
      } else {
        for(const s of seats) s.updated=performance.now();
        audio?.setMuted(muted);
        for(const h of hosts) h.resumeSplit?.();
      }
      return true;
    }
    const hosts=[];
    function stop() {
      if(closed) return;
      if(paused) audio?.setMuted(muted);
      closed=true;
      clearInterval(watch);
      for(const seat of seats) seat.results?.flush();
      for(const host of hosts) {
        host.link.disconnect();
        if(host.ctl) host.stop(); else host.worker?.terminate();
        host.renderer?.device.destroy();
      }
    }
    function error(reason) {
      if(closed) return;
      stop();
      fail(reason instanceof Error?reason:Error(String(reason)));
    }
    async function start() {
      const shell=root.ScudRedux;
      const [{EngineHost},{CentralLinkNet},{Daytona2Renderer},{makeBackup},zip]=await Promise.all([
        import('/engine-host.js'),import('/central-link-net.js'),import('/webgpu-renderer.js'),
        import('/nvram.js'),shell.studioROM.arrayBuffer()
      ]);
      if(closed) return;
      audio=await shell.arcade.splitAudio();
      if(closed) return;
      const links=online?online.group.map(s=>s.link):connect(seats.length,new CentralLinkNet().layout);
      // Overlap shader preparation with worker startup. Limit peak memory
      // by importing just one ROM at a time, sharing its read-only bytes.
      const bytes=new Uint8Array(zip);
      const scene=sceneOptions(seats.length,navigator.hardwareConcurrency);
      async function prepareRenderer(host,seat) {
        const renderer=await Daytona2Renderer.create(seat.canvas,'/shaders/');
        if(closed) {renderer.device.destroy();return;}
        host.renderer=renderer;
        renderer.splitGarage=seat.garage;
        renderer.drsEnabled=true;
        // Four independent WebGPU devices otherwise reserve up to twice
        // the geometry size each. Use the engine's compact growth policy.
        if(seats.length===4) {
          renderer.tight=true;
          renderer.drsFloor=0.5;
        }
        renderer.device.lost.then(info=>error(Error(info.message||'GPU unavailable.')));
      }
      async function prepare(i) {
        const seat=seats[i];
        const host=new EngineHost({link:links[i],
          input:controller(seat,keys,root.ScudReduxRace.createLaunch(),error)});
        hosts.push(host);
        host.split=host.studio=true;
        host.onlineSplit=!!online;
        host.reduxWarmup=true;
        // A wake-up can already be queued when Start is pressed. Hold it
        // at the same packet boundary even for unpaced developer builds.
        const release=host.release.bind(host);
        host.release=()=>{
          if(paused) host.resumeSplit=()=>{host.resumeSplit=null;release();};
          else release();
        };
        host.onError=(_,reason)=>error(reason);
        await Promise.all([host.load(),prepareRenderer(host,seat)]);
        if(closed) return;
        seat.ram=host.ramPtr;
        host.worker.addEventListener('message',({data})=>{if(data.t==='ram') seat.ram=data.ram;});
        return host;
      }
      // While a cabinet imports the ROM, prepare the next worker and its
      // GPU pipelines. Register each host immediately so stop() owns it.
      let pending=prepare(0);
      for(const [i,seat] of seats.entries()) {
        notify('Preparing cabinet '+(i+1)+' / '+seats.length);
        const host=await pending;
        if(closed) return;
        if(i+1<seats.length) pending=prepare(i+1).catch(error);
        if(!(await host.importROM(bytes)).ok) throw Error('Could not load the race ROM.');
        if(closed) return;
        const remote=online?.group[i].session;
        await host.writeFile('/save/split.bin',makeBackup(null,{link:(remote?.node??i)?2:1,car:remote?.car??i+1}));
        if(closed) return;
        if(!online)seat.results=results(seat,root.ScudReduxProfiles,root.ScudReduxRace,root.ScudAP.timing);
        let ring;
        host.onField=()=>{
          // Secondary sound boards must run for timing, but nobody plays
          // their samples. Drain them before their shared rings fill up.
          if((host.reduxWarmup||i!==0)&&host.audioPtr) {
            if(ring?.buffer!==host.memory.buffer) ring=new Int32Array(host.memory.buffer,host.audioPtr,2);
            Atomics.store(ring,1,Atomics.load(ring,0));
          }
          if(host.reduxWarmup&&seat.phase===17) {
            host.reduxWarmup=false;
            // Discard accelerated self-test audio before connecting P1.
            if(i===0&&audio) {
              host.audio=audio;
              audio.attach(host.memory,host.audioPtr,seats.length);
            }
          }
          seat.updated=performance.now();
          seat.results?.field(host.heap());
        };
        if(mirror) {
          const draw=host.draw.bind(host);
          host.draw=t=>{draw(t);if(!host.reduxWarmup) mirror(seat);};
        }
      }
      if(closed) return;
      notify('Synchronizing cabinets');
      for(const [i,host] of hosts.entries()) {
        seats[i].updated=performance.now();
        // Keep identical sound-board timing during credit/selection. Disabling
        // sound emulation on clients can leave them in phase 17 after P1 starts.
        // Only the first cabinet's ring is connected to the audio output.
        const remote=online?.group[i].session;
        if(remote)links[i].fieldHz=1e6/17385;
        const env={...scene,M3_BACKUP:'/save/split.bin',DAYTO_CENTRAL_FIELD_US:'17385',
          DAYTO_CENTRAL_NAME:'web',DAYTO_CENTRAL_NODES:String(remote?.nodes??seats.length),
          DAYTO_CENTRAL_NODE:String(remote?.node??i),DAYTO_CENTRAL_DELAY:String(remote?links[i].delay:2),DAYTO_CENTRAL_TIMEOUT_MS:'8000',
          // Wait for the delayed peer records before advancing this field.
          DAYTO_CENTRAL_ASYNC:'0',DAYTO_WEB_INTERP:'0',...online?.rules};
        if(i===0) shell.replays?.beginSplit?.(host,env,seats[i],remote?.car||i+1);
        host.start(env);
      }
      watch=setInterval(()=>{
        if(paused) return;
        if(!playing&&seats.every(s=>s.phase>=17)) {playing=true;notify('');}
        if(!document.hidden&&seats.some(s=>performance.now()-s.updated>30000)) error(Error('A cabinet stopped responding.'));
      },250);
    }
    return {start:()=>start().catch(error),stop,pause,get paused(){return paused;}};
  }
  const api={connect,controller,results,sceneOptions,session};
  if(typeof module!=='undefined') module.exports=api;
  else root.ScudSplit.race=api;
})(globalThis);
