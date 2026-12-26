'use strict';
(() => {
  const tracks = [null, 'Attract Mode', 'Stage Select', 'Beginner Day', 'Beginner Night',
    'Medium', 'Expert', 'Super Beginner', 'Goal', 'Name Entry', 'Ending'];
  const courses = [3,5,4,6,7];
  const storage = window.ScudReduxProfiles.storage;
  const key = 'redux.remasteredMusic';
  // Pinned scudplus.wasm (8c0e87b). DSB1 gain is separate from SCSP effects.
  // Refuse to write if the mixer doesn't have its expected default multiplier.
  const gainOffset = 3677292, original = Math.fround(.8 * 32767);
  let enabled = storage.getItem(key)==='on', current, request, mixer, memory, failed;
  function cue(phase,course) {
    if (phase>=4 && phase<=15) return 1;
    if (phase===17 || phase===18) return 2;
    if (phase>=19 && phase<=21) return courses[course] || 0;
    if (phase===22 || phase===23) return 8;
    if (phase===24) return 9;
    if (phase===25) return 10;
    return 0;
  }
  function stop() {
    request?.abort();
    request=null;
    if (current?.source) {
      current.source.stop();
      current.source.disconnect();
    }
    current=null;
    if (mixer && mixer[0]===0) mixer[0]=original;
    mixer=memory=null;
  }
  async function play(id,audio,host) {
    const entry=current={id,audio,host};
    const controller=request=new AbortController();
    try {
      const name=String(id).padStart(2,'0')+'. '+tracks[id]+'.mp3';
      const response=await fetch('/ap/music/'+encodeURIComponent(name),{signal:controller.signal});
      if (!response.ok) throw Error('Track unavailable');
      const data=await response.arrayBuffer();
      if (current!==entry) return;
      const buffer=await audio.context.decodeAudioData(data);
      if (current!==entry) return;
      memory=host.memory;
      const gain=new Float32Array(memory.buffer,gainOffset,1);
      if (gain[0]!==original) throw Error('Unexpected DSB mixer layout');
      const source=audio.context.createBufferSource();
      source.buffer=buffer;
      source.loop=id<=7;
      source.connect(audio.gain);
      source.start();
      entry.source=source;
      mixer=gain;
      mixer[0]=0;
    } catch (error) {
      if (current!==entry) return;
      failed=id;
      stop();
      console.warn('Original arcade audio retained',error);
    }
  }
  function sync() {
    const shell=window.ScudRedux, {host,audio}=window.__scud || {};
    const ram=window.ScudAP?.engine?.ram || host?.ramPtr;
    let id=0;
    if (enabled && audio?.gain && host?.memory && !host.paused) {
      if (shell.phase==='attract') id=1;
      else if (['play','watch'].includes(shell.phase) && ram) {
        const heap=host.heap();
        id=cue(heap[ram+0x104004],heap[ram+0x10faa4]);
      }
    }
    if (failed!==id) failed=null;
    if (current && (current.id!==id || current.host!==host || current.audio!==audio ||
        (memory && memory!==host.memory))) stop();
    if (id && !current && !failed) void play(id,audio,host);
  }
  window.ScudRedux.music={
    get enabled(){return enabled;},
    toggle(){enabled=!enabled;storage.setItem(key,enabled?'on':'off');sync();}
  };
  setInterval(sync,80);
  addEventListener('pagehide',stop);
})();
