'use strict';
const { hasCoinPrompt } = require('./attract-prompt');
const { createCardMask } = require('./card-paint');
// Read only the SCSP bank from a verified standard ZIP. No ROM data is bundled.
async function courseChime(file) {
  const view = async (offset, size) => new DataView(await file.slice(offset, offset + size).arrayBuffer());
  const tail = await view(Math.max(0, file.size - 65557), 65557);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return;
  const size = tail.getUint32(end + 12, true);
  if (size > 4194304) return;
  const entries = await view(tail.getUint32(end + 16, true), size);
  for (let i = 0; i + 46 <= size;) {
    if (entries.getUint32(i, true) !== 0x02014b50) return;
    const u16 = n => entries.getUint16(i + n, true);
    const u32 = n => entries.getUint32(i + n, true);
    if (u32(16) === 0x66d1e31f && u32(24) === 4194304) {
      const local = u32(42), header = await view(local, 30);
      const start = local + 30 + header.getUint16(26, true) + header.getUint16(28, true);
      let stream = file.slice(start, start + u32(20)).stream();
      if (u16(10) === 8) stream = stream.pipeThrough(new DecompressionStream('deflate-raw'));
      else if (u16(10) !== 0) return;
      // The two 22.05 kHz signed PCM channels are adjacent, with swapped word bytes.
      const offset = 5807446 - 4194304, frames = 37486;
      const bytes = new Int8Array(offset + 2 * frames);
      const reader = stream.getReader();
      try {
        for (let pos = 0; pos < bytes.length;) {
          const {done, value} = await reader.read();
          if (done) return;
          bytes.set(value.subarray(0, bytes.length - pos), pos);
          pos += value.length;
        }
      } finally { await reader.cancel(); }
      const buffer = new AudioBuffer({numberOfChannels:2, length:frames, sampleRate:22050});
      for (let channel = 0; channel < 2; channel++) {
        const samples = buffer.getChannelData(channel);
        for (let j = 0; j < frames; j++) samples[j] = bytes[(offset + channel * frames + j) ^ 1] / 128;
      }
      return buffer;
    }
    i += 46 + u16(28) + u16(30) + u16(32);
  }
}

// Adapt only the pinned host modules. Keep the fetched game tree disposable.
function patch(file, source) {
  function replace(needle, replacement, required = true) {
    if (!source.includes(needle)) {
      if (required) throw new Error('Unsupported game revision in ' + file);
      console.warn('[ScudAP] Optional menu navigation hook skipped for this game revision.');
      return false;
    }
    source = source.replace(needle, () => replacement);
    return true;
  }
  if (['main.js', 'controller-tilt.js', 'touch-tilt.js', 'room-ui.js', 'ffb-helper.js'].includes(file)) {
    source = source.replace(/\b(?:window\.)?localStorage\b/g, '(window.ScudReduxProfiles?.storage || window.localStorage)');
  }
  if (file === 'audio.js') {
    replace('attach(memory, ptr) { this.ring = { memory, ptr };',
      'attach(memory, ptr, drivers = 1) { this.ring = { memory, ptr, drivers };');
  }
  if (file === 'audio-worklet.js') {
    // A new ring must not inherit the previous cabinet's priming state.
    // Give four linked boards another 46 ms to absorb field jitter.
    replace('const { memory, ptr } = e.data;', `const { memory, ptr, drivers } = e.data;
      this.fourBoards = drivers === 4;
      this.stretch = 0;
      this.splices = 0;
      this.reserve = this.fourBoards ? 5120 : 3072;
      this.target = this.reserve;
      this.primed = false; this.level = this.frac = this.calm = 0; this.rate = 1;`);
    // After a stall the adaptive target rises. Refilling only half of it
    // leaves the mixer exposed to the next stall for several seconds.
    replace('Math.max(3072, this.target >> 1)',
      '(this.reserve > 3072 ? this.target : Math.max(3072, this.target >> 1))');
    // Four boards under load can supply 56 instead of 57.52 fields/s.
    // A larger ring alone cannot absorb that sustained 2.6% deficit.
    // Follow the smoothed queue only when it falls below 90% of reserve.
    // Preserve the original drift correction near and above the target.
    replace('this.rate = 1 + Math.max(-0.01, Math.min(0.01, error * 0.02));',
      `this.rate = 1 + Math.max(-0.01, Math.min(0.01, error * 0.02));
    if (this.fourBoards && this.primed && error < -0.1) {
      this.rate = Math.max(0.96, this.rate + (error + 0.1) * 0.08);
    }`);
    // Under heavier load, borrow one field from unread audio. Crossfade
    // its tail into the start of that field, keeping both channels aligned.
    // Never rewind the shared cursor or repeat if the writer has stopped.
    replace('this.primed = true; this.level = count;',
      'this.primed = true; this.level = count; this.lastSplice = write;');
    replace('const d = g.data;', `const d = g.data;
    if (this.fourBoards && this.primed && !this.stretch && count >= 1024 &&
        count < 2560 && write !== this.lastSplice) {
      this.stretch = 1024;
      this.lastSplice = write;
      this.splices++;
    }`);
    replace('if (this.primed && count > 1) {', `if (this.stretch) {
        const offset = 1024 - this.stretch;
        const a = ((this.read + offset) & mask) * 2;
        const b = offset < 768 ? a : ((this.read + offset - 768) & mask) * 2;
        const mix = Math.max(0, (offset - 768) / 256);
        L[i] = limit((d[a] + (d[b] - d[a]) * mix) * k);
        R[i] = limit((d[a+1] + (d[b+1] - d[a+1]) * mix) * k);
        if (!--this.stretch) { this.read += 256; count -= 256; }
      } else if (this.primed && count > 1) {`);
    replace('underruns: this.underruns,', 'underruns: this.underruns, splices: this.splices,');
    replace('this.target > 3072', 'this.target > this.reserve');
    replace('Math.max(3072, this.target - 512)', 'Math.max(this.reserve, this.target - 512)');
  }
  if (file === 'main.js') {
    source = source.replace(/\r\n?/g, '\n'); // Windows checkouts also use the pinned hooks.
    // The UI and the arcade have separate outputs. Never restore cabinet
    // sound just because a menu changed a preference or restarted the ROM.
    replace("romLoaded('ROM verified.');", `window.ScudRedux.courseChime = (${courseChime.toString()})(file).catch(() => null);
  romLoaded('ROM verified.');`);
    replace('audio.setVolume(settings.volume);', 'syncCabinetVolume();');
    replace('function syncSettings() {', `function syncCabinetVolume() {
  const phase = window.ScudRedux.phase;
  const audible = phase === 'play' || phase === 'attract' || phase === 'watch' ||
    (phase === 'setup' && sessionKind === 'link');
  window.ScudRedux.arcade?.syncTheme?.();
  audio.setVolume(audible ? settings.volume : 0);
}
function syncSettings() {`);
    replace('const unlockAudio = async () => { try { await audio.start();', 'const unlockAudio = async () => { try { await audio.start(); window.ScudRedux.arcade?.syncTheme?.();');
    replace("sessionKind = 'link';", "sessionKind = 'link'; syncCabinetVolume();");
    replace("visible && !$('experimentalPanel').hidden", "visible && !$('wheelPanel').hidden");
    // Retain the port's motion radio values for profile compatibility.
    // Older Smooth profiles already ran at the display's refresh rate.
    replace('function applyDisplay() {', `const fpsLimit = window.ScudRedux.fpsLimit = {
  min: 30, unlocked: 241,
  get value() { return display.fpsLimit; },
  set value(n) {
    display.fpsLimit = Math.max(this.min, Math.min(this.unlocked, Math.round(n)));
    applyDisplay();
  }
};
if (!Number.isInteger(display.fpsLimit) || display.fpsLimit < fpsLimit.min || display.fpsLimit > fpsLimit.unlocked)
  display.fpsLimit = display.motion === 'smooth' ? fpsLimit.unlocked : 60;
function applyDisplay() {`);
    replace("if (host) host.interp = display.motion === 'smooth';", `if (host) {
    host.interp = display.motion === 'smooth';
    const cap = host.interp && fpsLimit.value !== fpsLimit.unlocked ? fpsLimit.value : 0;
    if (host.displayFps !== cap) host.displayDeadline = undefined;
    host.displayFps = cap;
  }`);
    const importROM = 'const r = await host.importROM(new Uint8Array(await file.arrayBuffer()));';
    replace(importROM, importROM + '\n  if (r.ok && window.ScudRedux) window.ScudRedux.studioROM = file;', false);
    // First launch uses the Redux picker. A manual change leaves the old ZIP
    // intact until a replacement passes verification.
    replace("if (errorShown) { if (detail)", "window.ScudRedux?.failed();\n  if (errorShown) { if (detail)");
    replace("const romMemory = createROMMemory({ store: createROMStore({ timeoutMs: 60000 }), load: f => importZip(f), onBusy: b => { $('dropzone').classList.toggle('busy', b); }, onWarning: e => console.warn(e) });",
      `const romMemory = createROMMemory({
        store: createROMStore({ timeoutMs: 60000 }),
        load: async file => {
          try { return await importZip(file); }
          catch (e) { status('Could not read this file. Choose a local ZIP and try again.'); return { ok:false }; }
        },
        onBusy(busy) {
          $('romInput').disabled = busy;
          if (busy) window.ScudRedux.loading();
          else if (!romReady) window.ScudRedux.chooseROM($('status').textContent);
        },
        onWarning: e => console.warn(e)
      });`);
    replace("else engineReady.then(() => romMemory.restore()).catch(() => {}).finally(() => { if (!romReady) restartNotice(null); });",
      `else if (window.ScudRedux.replaceROM) {
        sessionStorage.removeItem(INTENT);
        window.ScudRedux.chooseROM();
      } else void romMemory.restore().then(ok => {
        if (!ok && !romReady && !$('romInput').disabled) {
          restartNotice(null);
          window.ScudRedux.chooseROM(stage === 'checking the ROM' ? $('status').textContent : '');
        }
      });`);
    replace("function restartWith(intent) { pageRestarting", "function restartWith(intent) { window.ScudRedux.loading(); pageRestarting");
    replace("function openMenu() {", "function openMenu() {\n  if (window.ScudRedux?.replays?.watching) return;");
    replace("function onField(h) {", "function onField(h) {\n  if (h.reduxWarmup && window.ScudRedux.demo) window.ScudRedux.onField(h);");
    replace("host.start({ M3_BACKUP:", `if (window.ScudRedux?.demo || window.ScudRedux?.autoLaunch || window.ScudRedux?.ghost?.active || window.ScudRedux?.replays?.watching) {
    host.reduxWarmup = true;
    audio.setVolume(0);
  }
  host.start({ M3_BACKUP:`);
    replace("if (intent?.view === 'room' && intent.closed)", `window.ScudRedux?.ready({
      start: async () => { controls.enabled = false; await startSingle(); },
      raceGhost: (ref,hash,setup) => restartRedux({view:'redux-ghost',mode:'local',ref,hash,setup}),
      leaveGhost: hash => restartWith({view:'redux-ghost-menu',mode:'local',hash}),
      retryGhost: (ref,hash,setup) => restartWith({view:'redux-ghost',mode:'local',ref,hash,setup}),
      startGhost: async record => {
        sessionKind='single';
        host.backupSaved=()=>{};
        host.onError=()=>window.ScudRedux.ghost.failed();
        controls.enabled=false;
        window.ScudReduxRace.activate(record.rules);
        await startEngine(window.ScudRedux.arcade.replaySetup(record));
      },
      playReplay: ref => restartRedux({view:'redux-replay',mode:'local',ref}),
      exitReplay: () => restartWith({view:'redux-return',mode:'local'}),
      cachedReplay: async record => {
        host.setPaused(true);
        host.everyRefresh=host.pendingDraw=false;
        controls.enabled=false;
        host.backupSaved=()=>{};
        host.onError=()=>window.ScudRedux.replays.failed();
        window.ScudReduxRace.activate(window.ScudReduxRace.normalize(record.rules));
        window.ScudAP.garage?.previewReplay(record.paint);
        renderer=host.renderer=renderer||probed;
        applyDisplay();
        $('overlay').hidden=true;
        html.classList.remove('launcher-open');
        html.classList.add('playing');
        try { await audio.start(); } catch {}
        audio.node?.disconnect();
        window.__d2=window.__scud={host,renderer,controls,room,audio};
        return host;
      },
      startReplay: async record => {
        sessionKind='single';
        host.backupSaved=()=>{};
        host.onError=()=>window.ScudRedux.replays.failed();
        controls.enabled=false;
        const race=window.ScudReduxRace.normalize(record.rules);
        window.ScudReduxRace.activate(race);
        window.ScudAP.garage?.previewReplay(record.paint);
        await startEngine(window.ScudRedux.arcade.replaySetup(record));
      },
      replaySetup: record => {
        const race=window.ScudReduxRace.normalize(record.rules);
        const cfg=record.network;
        const options=cfg?{link:cfg.node===0?1:2,car:race.playerNumber}:window.ScudReduxRace.cabinetOptions(race);
        const env=raceEnv(race);
        if (cfg) Object.assign(env,{
          DAYTO_CENTRAL_FIELD_US:'17385',DAYTO_CENTRAL_NAME:'web',DAYTO_CENTRAL_TIMEOUT_MS:'8000',
          DAYTO_CENTRAL_NODES:String(cfg.nodes),DAYTO_CENTRAL_NODE:String(cfg.node),DAYTO_CENTRAL_DELAY:String(cfg.delay),
          DAYTO_CENTRAL_ASYNC:String(cfg.async),DAYTO_CENTRAL_PREDICT:String(cfg.predict),DAYTO_CENTRAL_SMOOTH:String(cfg.smooth)
        });
        return {backup:makeBackup(null,options),env};
      },
      pause: openMenu,
      raceRules: storedRace,
      launch: launchRedux,
      finishWarmup: () => { host.reduxWarmup=false; },
      syncCabinetVolume,
      ...(() => {
        const clips = new Map();
        let theme, themeBuffer, loadingTheme, themeOutput, startedAt;
        const positionKey = 'redux.menuTheme.position';
        let offset = 0;
        try { offset = Number(sessionStorage.getItem(positionKey)) || 0; } catch {}
        const menus = new Set(['menu','race','studio','options','bindings','library','ghost-menu','multiplayer']);
        function pauseTheme() {
          if (!theme) return;
          offset = (offset + theme.context.currentTime - startedAt) % themeBuffer.duration;
          theme.stop();
          theme.disconnect();
          theme = null;
          try { sessionStorage.setItem(positionKey, String(offset)); } catch {}
        }
        addEventListener('pagehide', pauseTheme);
        function loopBuffer(ctx, decoded) {
          // Trim quiet encoder padding, then overlap the tail with the first 60 ms.
          const channels = Array.from({length:decoded.numberOfChannels},(_,n)=>decoded.getChannelData(n));
          const quiet = i => channels.every(c=>Math.abs(c[i])<.001);
          let a=0, b=decoded.length;
          while (a<b && quiet(a)) a++;
          while (b>a && quiet(b-1)) b--;
          const blend=Math.round(decoded.sampleRate*.06);
          if (b-a<blend*3) return decoded;
          const loop=ctx.createBuffer(channels.length,b-a-blend,decoded.sampleRate);
          channels.forEach((src,n)=>{
            const dst=loop.getChannelData(n);
            dst.set(src.subarray(a,b-blend));
            for (let j=0;j<blend;j++) {
              const t=j/(blend-1);
              dst[j]=src[b-blend+j]*(1-t)+dst[j]*t;
            }
          });
          return loop;
        }
        function syncTheme() {
          const shell = window.ScudRedux;
          if (shell.phase === 'launcher') return;
          const inMenu = menus.has(shell.phase) || (shell.phase === 'split' && !shell.split?.racing);
          const ctx=audio.context;
          if (!inMenu || audio.muted || !ctx) return pauseTheme();
          if (theme) return;
          if (!themeBuffer) {
            if (!loadingTheme) loadingTheme=fetch('/ap/MenuTheme.mp3').then(r=>r.arrayBuffer())
              .then(data=>ctx.decodeAudioData(data)).then(decoded=>{
                themeBuffer=loopBuffer(ctx,decoded);
                syncTheme();
              }).catch(e=>{loadingTheme=null; console.warn('Menu theme unavailable',e);});
            return;
          }
          if (!themeOutput) {
            themeOutput=ctx.createGain();
            themeOutput.gain.value=.65;
            themeOutput.connect(uiOutput());
          }
          theme=ctx.createBufferSource();
          theme.buffer=themeBuffer;
          theme.loop=true;
          theme.connect(themeOutput);
          startedAt=ctx.currentTime;
          theme.start(0,offset % themeBuffer.duration);
        }
        function load(key, ctx) {
          const url = window.ScudRedux.menuClips?.[key];
          if (!url || !ctx) return;
          if (!clips.has(url)) {
            clips.set(url, fetch(url).then(r => {
              if (!r.ok) throw Error('Missing menu sound ' + key);
              return r.arrayBuffer();
            }).then(bytes => ctx.decodeAudioData(bytes)).catch(error => {
              console.warn('Menu sound unavailable', key, error);
              clips.delete(url);
            }));
          }
          return clips.get(url);
        }
        let last = '', at = -Infinity;
        return {
          syncTheme,
          preloadMenuSounds() {
            for (const key of Object.keys(window.ScudRedux.menuClips || {})) load(key, audio.context);
          },
          async menuSound(key) {
            const ctx = audio.context, now = performance.now();
            if (!ctx || audio.muted || !settings.uiVolume || (key === last && now - at < 40)) return;
            last = key;
            at = now;
            const buffer = key === 'course' ? (await window.ScudRedux.courseChime || await load('confirm', ctx)) : await load(key, ctx);
            if (!buffer || ctx !== audio.context || audio.muted || !settings.uiVolume || ctx.state !== 'running') return;
            const sound = ctx.createBufferSource();
            sound.buffer = buffer;
            sound.connect(uiOutput());
            sound.start();
          }
        };
      })(),
      silence: () => audio.setVolume(0),
      error: e => showError('Could not start the arcade', 'Reload to retry.', errorText(e)),
      splitAudio: async () => {
        host.setPaused(true);
        controls.enabled=false;
        await window.ScudRedux.replays?.flush();
        // All exits from a linked race reload the menu. Keep the original
        // worker for its final NVRAM save, but release the fifth GPU device.
        if (window.ScudRedux.phase !== 'split') return;
        host.pendingDraw=false;
        const background=host.renderer;
        host.renderer=null;
        background?.device?.destroy();
        // AudioOutput.attach retains the ring until the worklet is ready.
        // An unavailable audio device must not stall linked cabinet startup.
        audio.start().catch(()=>{});
        audio.setVolume(settings.volume);
        return audio;
      },
      exitSplit: () => restartRedux({view:'redux-profile',mode:'local'}),
      studioRenderer: () => renderer || probed,
      resume: resumeGame,
      canResume: () => started && !outOfRace && sessionKind === 'single',
      save: requestSave,
      replaceROM: () => restartRedux({ view: 'rom', mode: 'local' }),
      restartProfile: () => restartRedux({ view: 'redux-profile', mode: 'local' }),
      restartMode: mode => restartRedux({ view: mode === 'ap' ? 'redux-archipelago' : 'redux-single', mode }),
      deleteCabinets: async profile => {
        const db = await new Promise((resolve, reject) => {
          const req = indexedDB.open('scudplus-nvram-v1', 1);
          req.onupgradeneeded = () => req.result.createObjectStore('files');
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        try {
          await new Promise((resolve, reject) => {
            const tx = db.transaction('files', 'readwrite');
            for (const name of ['cabinet', 'cabinet-ap', 'cabinet-link']) {
              tx.objectStore('files').delete(window.ScudReduxProfiles.cabinetName(name, 'local', profile));
            }
            tx.oncomplete = resolve;
            tx.onabort = tx.onerror = () => reject(tx.error);
          });
        } finally { db.close(); }
      },
      resumeDemo: () => { void resumeGame(); controls.enabled = false; },
    }, intent?.view);
    if (['redux-profile', 'redux-single', 'redux-archipelago', 'redux-replay', 'redux-return', 'redux-ghost', 'redux-ghost-menu'].includes(intent?.view)) { restartNotice(null); return; }
    if (intent?.view === 'room' && intent.closed)`);
    replace("function restartWith(intent) {", `async function restartRedux(intent) {
  if (window.ScudRedux?.replays?.watching) return restartWith(intent);
  await window.ScudRedux?.replays?.flush();
  if (started && host?.module?.daytonaHost) {
    const original = host.backupSaved;
    await new Promise(resolve => {
      const timer = setTimeout(resolve, 1800);
      host.backupSaved = async bytes => {
        try { await original?.(bytes); }
        finally { clearTimeout(timer); resolve(); }
      };
      controls.enabled = false;
      requestSave();
      host.setPaused(false);
    });
    host.backupSaved = original;
  }
  restartWith(intent);
}
function restartWith(intent) {`);
    replace("host?.stop(); setTimeout(() => location.reload(), 0);", `host?.stop();
    Promise.resolve(window.ScudReplayCache?.handoff()).finally(()=>location.reload());`);
    replace("JSON.stringify(intent)", "JSON.stringify({ mode: window.ScudRedux?.mode || 'local', ...intent })", true);
    replace("nvramName = 'cabinet';\n  await startEngine({ backup: makeBackup(await loadStored('cabinet')", `nvramName = window.ScudReduxProfiles?.cabinetName('cabinet', window.ScudRedux?.mode) || 'cabinet';
  await startEngine({ backup: makeBackup(await loadStored(nvramName)`);
    // Solo peers must use the same link clock as split parties. Replay
    // playback below still uses the mode recorded in the replay header.
    replace("DAYTO_CENTRAL_ASYNC: params.get('link') === 'lockstep' ? '0' : '1'", "DAYTO_CENTRAL_ASYNC: '0'");
    replace("import { PrivateRoom } from './room.js';", "import { PrivateRoom, SEATS } from './room.js'; import { BUILD_ID } from './version.js';");
    replace('window.__d2room = room;', `window.__d2room = room;
const startLocalGrid = (${require('./online-split').toString()})(room, CentralLinkNet, BUILD_ID, SEATS, group=>{
  $('overlay').hidden=true;
  window.ScudRedux.split.online(group, raceEnv(group[0].session.race), ()=>{
    if(room.isHost) room.stopRace();
    else {room.leave();window.ScudRedux.replays.flush().finally(()=>location.reload());}
  });
});`);
    replace('async function startLinked({ nodes, node, car, race }) {', `async function startLinked({ nodes, node, car, race }) {
  if(startLocalGrid({nodes,node,car,race}))return;
  window.ScudRedux?.replays?.begin(window.ScudReduxRace.normalize({...race,playerNumber:car||node+1,raceMode:0}));`);
    replace("function restartWith(intent) { window.ScudRedux.loading", `function restartWith(intent) {
  if (sessionKind==='link' && !pageRestarting && window.ScudRedux?.replays?.linked) {
    pageRestarting=true;
    window.ScudRedux.replays.flush().finally(()=>restartWith(intent));
    return;
  }
  window.ScudRedux.loading`);
    replace("nvramName = 'cabinet-link';\n  const previous = await loadStored('cabinet-link') || await loadStored('cabinet');", `nvramName = window.ScudReduxProfiles?.cabinetName('cabinet-link') || 'cabinet-link';
  const previous = await loadStored(nvramName) || await loadStored(window.ScudReduxProfiles?.cabinetName('cabinet') || 'cabinet');`);
    replace("await startEngine({ backup: makeBackup(await loadStored(nvramName), { link: 0 }), env: raceEnv(race) });", `await startEngine({ backup: makeBackup(await loadStored(nvramName), { link: 0 }), env: raceEnv(race) });
  if (started && !window.ScudRedux?.demo) window.ScudRedux?.onResume?.();`);
    const begin = source.indexOf('const RACE_FIELDS =');
    const end = source.indexOf('async function startSingle()',begin);
    if (begin < 0 || end < 0) throw Error('Unsupported race rules in '+file);
    source = source.slice(0,begin) + `
const localRules = () => window.ScudRedux.mode === 'local';
const raceKey = () => localRules() ? RACE_ID : RACE_ID + '-ap';
const raceEnv = race => ({ DAYTO_SECRET_CARS: race.secretCars ? '1' : '0', DAYTO_REVERSE: race.reverse ? '1' : '0' });
let appliedRace = null;
function storedRace() {
  let saved;
  try { saved = JSON.parse(storage.getItem(raceKey())); } catch {}
  return window.ScudReduxRace.normalize(saved, localRules());
}
async function launchRedux(options) {
  await window.ScudReplayStorage?.choose();
  const race = window.ScudReduxRace.normalize(options,localRules());
  // The Android replay folder picker can outlive the room connection.
  if (window.ScudRedux.mode==='ap' && (!window.ScudAP?.client?.isConnected ||
      (race.reverse && !window.ScudAP.game.reverseAllowed()))) {
    window.ScudRedux.dismissLoader();
    return window.ScudRedux.panels.race(undefined,'Check your Archipelago connection and direction.');
  }
  storage.setItem(raceKey(), JSON.stringify(race));
  const shell = window.ScudRedux;
  shell.autoLaunch = localRules();
  const same = appliedRace && Object.keys(race).every(key => race[key] === appliedRace[key]);
  if (started && (shell.demoUnavailable || !same || host.fields>7200)) {
    // Reloading the cabinet closes the socket. Never auto-start an offline AP race.
    if (shell.mode==='ap') return restartRedux({view:'redux-archipelago',mode:'ap'});
    return restartRedux({view:'single-start',mode:shell.mode,autoLaunch:shell.autoLaunch});
  }
  if (!started) return startSingle();
  if (shell.autoLaunch) window.ScudReduxRace.activate(race);
  await resumeGame();
}
` + source.slice(end);
    replace("appliedRace = race; sessionKind = 'single';", "appliedRace = race; window.ScudRedux?.replays?.begin(race); if (localRules()) window.ScudReduxRace.activate(race); sessionKind = 'single';");
    replace("makeBackup(await loadStored(nvramName), { link: 0 })", "makeBackup(await loadStored(nvramName), window.ScudReduxRace.cabinetOptions(race, localRules()))");
    replace("void startSingle().catch(() => restartNotice(null))", "void startSingle().catch(e => window.ScudRedux.arcade.error(e))");
    replace('canOpen: () => started &&', 'canOpen: () => !window.ScudRedux?.blocking && started &&');
    replace("isOpen: () => !$('overlay').hidden,", "isOpen: () => !window.ScudRedux?.blocking && !$('overlay').hidden,");
    replace("function view(name) {", `function view(name) {
  if (name === 'modes') window.ScudRedux?.onModes?.();
  window.ScudRedux?.lan?.view(name);`);
    // The linked lobby also exposes the settings shortcut. Only open the
    // lower-level binding editor when Redux requests a specific device page.
    replace("$('settingsBtn').addEventListener('click', () => {", `$('settingsBtn').addEventListener('click', () => {
  if (window.ScudRedux?.phase === 'setup') {
    window.ScudRedux.panels.options(undefined, false, 0, 0, () => {
      window.ScudRedux.phase = 'setup';
      $('settingsBtn').focus({preventScroll:true});
    });
    return;
  }`);
    replace("if (focus) $('settingsBtn').focus();", `if (focus) {
    if (window.ScudRedux?.returnBindings) {
      const back = window.ScudRedux.returnBindings;
      window.ScudRedux.returnBindings = null;
      back();
      return;
    }
    $('settingsBtn').focus();
    if (!$('playerModes').hidden) window.ScudRedux?.onModes?.();
  }`);
    replace("if (started) { e.preventDefault(); $('overlay').hidden", `if (window.ScudRedux?.backFromSetup?.()) { e.preventDefault(); return; }
    if (started) { e.preventDefault(); $('overlay').hidden`);
    // Device layout editing may expose the frozen canvas, never resume the cabinet.
    replace("html.classList.remove('launcher-open');\n    host.setPaused(false);", "html.classList.remove('launcher-open');");
    replace("const now = performance.now(), devices = connectedDevices();", `const now = performance.now(), devices = connectedDevices();
  if (visible && window.ScudRedux?.phase === 'bindings') {
    const capturing = controllerControls.isListening() || keyboardControls.isListening() || wheelControls.isListening();
    window.ScudRedux.bindingBack(navigationGamepad(), capturing);
  }`);
    replace("menuControls?.update(now); gamepadHome.update();",
      "menuControls?.update(now); gamepadHome.update(); window.ScudRedux?.padPause(navigationGamepad());");
    replace("function openMenu() {", `function openMenu() {
  if (sessionKind === 'single') window.ScudRedux?.onPause?.();`);
    replace("async function resumeGame() {", `async function resumeGame() {
  window.ScudRedux?.onResume?.();`);
    const navigationHook = /getPad:\s*navigationGamepad\s*,\s*isOpen:/;
    if (navigationHook.test(source)) {
      source = source.replace(navigationHook, `getPad: () => {
    // Let the bindings, axis meters and deadzone tests own every button.
    const editing = !$('settingsModal').hidden &&
      (!$('controllerPanel').hidden || !$('inputPanel').hidden || $('wheelPanel')?.hidden === false || !$('experimentalPanel').hidden);
    return editing ? null : navigationGamepad();
  }, isOpen:`);
    } else {
      replace("getPad: navigationGamepad, isOpen:", "", false);
    }
  } else if (file === 'room.js') {
    replace('secretCars: 0, reverse: 0','secretCars: 0, reverse: 0, customPaint: 1');
    replace('reverse: [0, 1]','reverse: [0, 1], customPaint: [0, 1]');
    // Extra cabinets are recreated from the device picker. Only the
    // primary page has a resume token after a room restart.
    replace('info.name = cleanName(d.name);','info.name = cleanName(d.name); info.localDriver = d.localDriver === true;');
    replace('this.members.filter(m => !m.departed || m.connection === \'stalled\')',
      "this.members.filter(m => (!m.departed || m.connection === 'stalled') && !this.peers.get(this.connFor(m.id))?.localDriver)");
    replace('this.members.length + this.pending.length + this.waiters.length >= SEATS + 4',
      'this.members.length + this.pending.length + this.waiters.length + this.reserved.filter(r=>r.until>Date.now()).length >= SEATS');
  } else if (file === 'room-ui.js') {
    replace("reverse: 'roomReverse'", "reverse: 'roomReverse', customPaint: 'roomCustomPaint'");
    replace('const change = () => { const s = {};', `const colors=document.createElement('label');
  colors.className='livery-setting';
  colors.htmlFor='roomCustomPaint';
  colors.innerHTML='Allow custom colors<select id="roomCustomPaint"><option value="1">On (GT Studio)</option><option value="0">Off (arcade)</option></select>';
  $('roomReverse').closest('label').after(colors);
  const change = () => { const s = {};`);
    source=require('./redux-ice').toString()+'\n'+require('./redux-relay-ui').toString()+'\n'+source;
    replace("const panel = $('roomPanel');","const panel = $('roomPanel'); setupRelay(room);");
    replace("Paste a complete invitation link or room code.","Enter the five-character room code.");
    replace("They found the room, but their network and yours could not establish a connection, even with relay support. They can try another network or turn off a VPN.",
      "Room found. WebRTC could not connect. Try another network or check P2P / Relay in the Online lobby.");
    replace("initialFocus: $('copyRoom')", "initialFocus: $('copyCode')");
    replace("$('inviteLink').value = state.code ? url.href : '';",
      `const lan = window.ScudRedux?.lan?.active;
      $('inviteLink').value = state.code || '';
      $('inviteLink').setAttribute('aria-label','Room code');
      if (lan) {
        $('roomVisibilityLabel').textContent = 'LOCAL NETWORK';
        $('inviteHint').textContent = 'Share the code with drivers on the same local network.';
      }`);
  } else if (file === 'central-link-net.js') {
    replace('this.conns = conns; this.session = true;', `this.conns = conns; this.session = true;
    this.liveries = window.ScudLinkPaint?.session(this,nodes,0,shared.race);`);
    replace("if (d.t === 'start') { this.delay", `if (d.t === 'livery') return this.liveries?.receive(d,from);
    if (d.t === 'start') {
      if(this.isHost || from!==this.hostConn)return;
      this.liveries = window.ScudLinkPaint?.session(this,d.nodes,d.node,d.race);
      this.delay`);
    replace('disconnect() { this.stopIce', 'disconnect() { this.liveries?.destroy(); this.liveries=null; this.stopIce');
    source=require('./redux-ice').toString()+'\n'+source;
    replace("import {turnClient, maintainIceConfiguration} from './turn-client.js';", '');
    for(let i=0;i<2;i++){
      replace('await turnClient.configuration()', 'reduxIce(this)');
      replace('maintainIceConfiguration(this.peer, ice)', 'ice.stop');
    }
    replace('this.attach(c); this.watchOpening', 'ice.observe(c); this.attach(c); this.watchOpening');
    replace('this.hostConn = c; this.attach(c);','this.hostConn = c; ice.observe(c); this.attach(c);');
    replace(source.split("\n").find(line=>line.includes("if (why === 'ice' || why === 'negotiation-failed') return")), "if (why === 'ice' || why === 'negotiation-failed') return 'Room found, but WebRTC could not connect. Try a different network or configure a TURN relay on the Online screen.';");
    source=require('./lan-link').toString()+'\n'+source;
    replace('async host(reuse) {', `async host(reuse) {
    if(window.ScudRedux?.lan?.active) return connectLan(this,reuse||code(),true);`);
    replace("async join(room, name = '') {", `async join(room, name = '') {
    if(window.ScudRedux?.lan?.active) return connectLan(this,room,false);`);
    replace("export function explainConnection(why, role = 'guest') {",`export function explainConnection(why, role = 'guest') {
  if (window.ScudRedux?.lan?.active) return role==='host'
    ? 'Could not open the local room. Check port 47832 and your firewall.'
    : 'Local room unavailable. Make sure both devices are on the same network and refresh the list.';`);
  } else if (file === 'nvram.js') {
    replace('{ link = null, car = null } = {}', '{ link = null, car = null, gameMode = null } = {}');
    replace('if (car !== null) big[31] = car - 1;', `if (car !== null) big[31] = car - 1;
  // Verified against the ROM's GAME ASSIGNMENTS menu and exported EEPROM.
  if (gameMode === 0 || gameMode === 2) big[35] = gameMode;`);
  } else if (file === 'input.js') {
    replace('if (motion) pad.steer = motion.read(pad.steer);', `if (window.ScudAP?.motion?.enabled) pad.steer = window.ScudAP.motion.read(pad.steer);
        else if (motion) pad.steer = motion.read(pad.steer);`);
  } else if (file === 'webgpu-renderer.js') {
    // Git's Windows checkout may convert this pinned source to CRLF. The
    // renderer hooks below include multiline needles, so normalize it just
    // as main.js does before applying the exact revision-specific patches.
    source = source.replace(/\r\n?/g, '\n');
    replace('fetch(shaderBase + n).then(r => r.text())', `fetch(shaderBase + n).then(r => {
      if (!r.ok) throw new Error('Could not load ' + n + ' (HTTP ' + r.status + ')');
      return r.text();
    })`);
    replace("module: r3d, entryPoint: 'fs'", "module: r3d, entryPoint: colorWrite ? 'fs' : 'fs_depth'");
    replace('uniform.set(vps.subarray(o + 24, o + 28), 16);', `if (v.full) this.replayCamera?.project(uniform,v.framedSky);
      uniform.set(vps.subarray(o + 24, o + 28), 16);`);
    replace('const draws = [];', 'this.replayCamera?.prepareModels(this);\n    const draws = [];');
    replace('pass.draw(d.count, 1, d.first, 0);',
      'if (!this.replayCamera?.skipBoxes(pass,d)) pass.draw(d.count, 1, d.first, 0);');
    replace('      pass.end();\n      while (i < draws.length', `      this.ghost?.draw(pass,draws,priority,t);
      this.compactGT?.draw(pass,draws,priority);
      if(this.gpuMode)(this.linkPaint?.view || this.replayCamera?.rivals)?.draw(pass,draws,priority);
      this.replayCamera?.draw(pass,draws,priority,overX,overY,lay,cw,ch);
      pass.end();
      while (i < draws.length`);
    // Background model growth can replace a buffer while the displayed
    // field stays paused. Reuse the renderer's exact bind group layout.
    replace('this.vertexCount = u32[30];','');
    replace('if (!P.group) P.group = this.device.createBindGroup({ layout: this.r3dLayout2, entries:', `this.vertexCount = u32[30];
    this.bindPull();
  }
  bindPull() {
    const P=this.pull;
    if (!P.group) P.group = this.device.createBindGroup({ layout: this.r3dLayout2, entries:`);
    // During indexing keep texture updates and static model acknowledgements,
    // but skip per-frame vertex writes. The first seek always uploads its scene.
    replace('if (u32[24] && u32[29]) {', `if (this.replayCamera && heap.replay) this.replayCamera.sample(heap,u32,heap.replay.car);
    if (this.replayCamera && !heap.replay && u32[29] && this.pull.generation === u32[38] && this.pull.uploaded === u32[36]) {
      this.interpOK = false;
    } else if (u32[24] && u32[29]) {`);
    // quality.y is reserved in this revision. Only the replay world can
    // opt out of clipping planes and back-face tests from the recorded eye.
    replace('uniform[29] = 1;', 'uniform[29] = v.full && (this.replayCamera?.free || this.replayCamera?.following) ? -1 : 1;');
    // Both observers share the existing optional frame sample. Never wait on the GPU.
    replace('if (this.performanceProbe) {', 'if (this.performanceProbe || window.ScudAP?.raceProbe) {');
    replace('this.performanceProbe({ now: rt3', 'const sample = { now: rt3');
    replace('flags: {...f} });', `flags: {...f} };
      this.performanceProbe?.(sample);
      window.ScudAP?.raceProbe?.(sample);`);
    // The pinned uniform reserves 40 floats but only declares 36 in WGSL.
    // Append two RGBA values per card directly after scene_coeff.
    const cardOffset = 36;
    const composeFloats = cardOffset + 4 * 2 * 4;
    replace('this.composeUniform = device.createBuffer({ size: 160,', `const cardMask = device.createTexture({
      size: [SCREEN_W, 110], format: 'r8uint',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    });
    device.queue.writeTexture({ texture: cardMask }, (${createCardMask.toString()})(),
      { bytesPerRow: SCREEN_W }, [SCREEN_W, 110]);
    this.cardMaskView = cardMask.createView();
    this.composeUniform = device.createBuffer({ size: ${composeFloats * 4},`);
    replace('{ binding: 5, resource: { buffer: this.composeUniform } }',
      '{ binding: 5, resource: { buffer: this.composeUniform } }, { binding: 6, resource: this.cardMaskView }');
    replace('this.composeData = new Float32Array(40)', `this.composeData = new Float32Array(${composeFloats})`);
    replace('this.flags = { clipHud:', `const compactPage = window.ScudReduxCars?.tiles(this,heap,u32);
    this.carSelect = !compactPage && (this.splitGarage || window.ScudAP?.garage)?.carSelect(heap);
    this.reduxCoin = window.ScudRedux?.demo && (${hasCoinPrompt.toString()})(heap, u32, this.gpuTilegen);
    this.flags = { clipHud:`);
    replace('device.queue.writeBuffer(this.composeUniform, 0, cu);', `cu[9] = this.carSelect && (this.splitGarage || window.ScudAP?.garage)?.cardPaint(cu, ${cardOffset}) ? Number(this.carSelect) : 0;
    cu[10] = window.ScudRedux?.demo && this.reduxCoin ? 1 : 0;
    device.queue.writeBuffer(this.composeUniform, 0, cu);`);
    replace("put('cpu', u32[2], u32[1] * VERTEX_BYTES);", `const painted = (this.splitGarage || window.ScudAP?.garage)?.panels(heap, u32);
    if (painted) {
      this.ensurePull('cpu', painted.byteLength);
      queue.writeBuffer(P.cpu, 0, painted);
    } else put('cpu', u32[2], u32[1] * VERTEX_BYTES);
    (this.splitGarage || window.ScudAP?.garage)?.styleInstances?.(heap, u32, queue, P.instances);
    window.ScudReduxCars?.upload(this,heap,u32);
    if(heap.replay)this.replayCamera?.rivals?.upload(this,heap,u32);
    else this.linkPaint?.upload(this,heap,u32);`);
  }
  return source;
}
/** Validate a dotted desktop application version before embedding it in game source. */
function validatedVersion(version) {
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error('Invalid ScudRaceAP application version.');
  }
  return version;
}

/** Align the embedded game's linked-room compatibility ID with this desktop release. */
function patchVersion(source, clientVersion) {
  const version = validatedVersion(clientVersion);
  const declaration = /export const CLIENT_VERSION = '[^']+';/g;
  const matches = source.match(declaration) || [];
  if (matches.length !== 1 || !source.includes('export const BUILD_ID') || !source.includes('scudplus-web-')) {
    throw new Error('Unsupported game version.js; cannot align the desktop build version.');
  }
  return source.replace(declaration, "export const CLIENT_VERSION = '" + version + "';");
}

/** Replace the stale upstream HTML placeholder before the main menu is first painted. */
function patchBuildVersionHtml(source, clientVersion) {
  const version = validatedVersion(clientVersion);
  const footer = /(<small\b(?=[^>]*\bid=["']buildVersion["'])[^>]*>)[\s\S]*?(<\/small>)/i;
  if (!footer.test(source)) throw new Error('Unsupported game index.html; build version footer was not found.');
  return source.replace(footer, (_match, open, close) => open + 'v' + version + close);
}
function patchReduxRaceHtml(html) {
  const needle = '<div class="single-race-options">';
  if (!html.includes(needle)) throw new Error('Unsupported game race setup HTML');
  // Keep only the port's event targets for import, settings and linked play.
  // The original title screen, driver guide and mode picker never mount.
  // Diagnostics still mount in experimentalPanel. Give the wheel its own
  // tab so native settings navigation and live calibration share visibility.
  html = html.replace("<title>Scud Race Plus</title>", "<title>Scud Race Redux</title>")
    .replace("Link your cabinets.", "Online lobby")
    .replace("Have a private invitation?", "Join a room")
    .replace("Invite only · you approve new drivers. You host the master cabinet.", "Invite friends, approve drivers and set the race rules.")
    .replace("Up to 8 drivers, each on their own cabinet. Private rooms by invitation.", "Private races · 2–8 drivers");
  html = html.replace('<button id="experimentalTab"',
    '<button id="wheelTab" type="button" role="tab" aria-selected="false" aria-controls="wheelPanel" tabindex="-1">Racing wheel</button>$&')
    .replace(/<section id="experimentalPanel"[^>]*>/,
      '$&</section><section id="wheelPanel" class="settings-panel" role="tabpanel" aria-labelledby="wheelTab" hidden>');
  html = html.replace(/<div class="edition">[\s\S]*?(?=<div id="mpUtilities")/,
    `<div hidden>
      <span id="gameTitle">Scud Race Redux</span><span id="message"></span>
      <div id="dropzone"><input type="file" id="romInput" accept=".zip,application/zip"><span id="fileLabel"></span></div>
      <div id="romMeta"></div><div class="launch-options"><span id="graphicsSummary"></span><span id="status" role="status">Preparing engine…</span></div>
      <div id="playerModes" hidden><button id="singlePlayer"></button><button id="multiplayerPlayer"></button><button id="changeROM"></button></div>
    </div>`)
    .replace(/<div class="guide-columns">[\s\S]*?(?=<\/section>)/,
      guide => [...guide.matchAll(/id="(guide\w+)"/g)].map(([,id]) => '<span id="'+id+'"></span>').join(''))
    .replace(/<p class="first-run">[\s\S]*?<\/p>/, '<p class="first-run"></p>')
    .replace('Open ROM and controls menu','Pause').replace('ROM & controls · Esc','Pause · Esc');
  return html.replace(/<section id="singlePlayerPanel"[\s\S]*?<\/section>/,
    '<section id="singlePlayerPanel" hidden><select id="singleReverse"><option value="0"></option><option value="1"></option></select></section>');
}
module.exports = { patch, patchVersion, patchBuildVersionHtml, patchReduxRaceHtml };
