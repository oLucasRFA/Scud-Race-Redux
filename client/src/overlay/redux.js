// Scud Race Redux shell. Load before the arcade and AP input handlers.
'use strict';
(() => {
  const host = document.createElement('div');
  host.id = 'redux';
  const root = host.attachShadow({ mode: 'open' });
  document.documentElement.appendChild(host);
  const style = document.createElement('style');
  style.textContent = `
    :host { position:fixed; inset:0; z-index:2147483647; color:white;
      font:700 16px Arial,sans-serif; background:black; user-select:none }
    :host([hidden]),[hidden] { display:none!important }
    #credits { display:grid; height:100%; place-content:center; text-align:center; gap:2vh }
    #credits strong { font-size:clamp(23px,5vw,70px); font-style:italic; letter-spacing:-.04em }
    #credits span { color:#ffae48; font-size:clamp(13px,2vw,27px); letter-spacing:.1em }
    #credits small { color:#ccd4df; font-weight:400; padding:0 5vw }
    #credits button { position:absolute; right:4vw; bottom:5vh; background:none; color:white;
      border:0; font:inherit; cursor:pointer; padding:12px }
    #credits div { display:grid; gap:2vh }
    @media(prefers-reduced-motion:no-preference) {
      #credits div { animation:credit 2.5s ease both }
      @keyframes credit { 0%,100% {opacity:0} 20%,78% {opacity:1} }
    }`;
  root.append(style);
  const logo='<picture class="redux-logo"><img src="/ap/scudraceredux.png" width="728" height="302" alt="Scud Race Redux" fetchpriority="high"></picture>';
  const cards = [
    ['ORIGINAL ARCADE GAME', 'SCUD RACE PLUS', '© SEGA. Original game and trademarks belong to SEGA.'],
    ['WEB PORT', 'Johann Ruiz', 'Daytona USA 2 Power Edition Recomp by Johann Ruiz'],
    ['SCUD RACE REDUX', 'LucasRFA & DesertCoach', 'Unofficial fan project · Not affiliated with SEGA']
  ];
  let intent = null;
  try { intent = JSON.parse(sessionStorage.getItem('scud-intent') || 'null'); } catch {}
  const restart = !!intent;
  let phase = 'rom';
  const shell = window.ScudRedux = {
    menuClips: {move:'/ap/MoveMenu.wav', confirm:'/ap/ConfirmMenu.wav', back:'/ap/BackMenu.wav'},
    logo,
    get phase() { return phase; },
    set phase(next) {
      phase = next;
      this.arcade?.syncCabinetVolume?.();
      document.documentElement.classList.toggle('redux-ap', this.apPanel);
      document.documentElement.classList.toggle('redux-ap-setup', this.apPanel && next==='race');
      host.toggleAttribute('data-connection', this.apPanel && next === 'race');
      if (!this.apPanel) window.ScudAP?.ui?.toggle(false);
    },
    get apPanel() { return this.mode === 'ap' && (phase === 'race' || phase === 'play'); },
    mode: intent?.mode === 'ap' ? 'ap' : 'local',
    autoLaunch: intent?.view === 'single-start' && intent?.mode === 'local' && intent.autoLaunch === true,
    get demo() { return this.phase === 'attract' || this.phase === 'boot'; },
    get blocking() { return !['setup','play'].includes(phase); },
    resumeTitle: intent?.view === 'redux-single' ? 'Single Player' : intent?.view === 'redux-archipelago' ? 'Archipelago' : null,
    replaceROM: intent?.view === 'rom',
    chooseROM(message = '') {
      if (this.arcade || phase === 'error') return;
      this.cancelModeTitle?.();
      this.phase = 'rom';
      host.hidden = load.hidden = false;
      choose.hidden = false;
      restore.hidden = !this.replaceROM;
      notice.removeAttribute('aria-label');
      notice.textContent = message || 'Choose your Scud Race Plus ZIP. The file stays on this device.';
      choose.focus({preventScroll:true});
    },
    loading() {
      this.arcade?.silence?.();
      host.hidden = load.hidden = false;
      choose.hidden = restore.hidden = true;
      notice.setAttribute('aria-label','Loading');
      notice.textContent = '';
    },
    failed() {
      this.phase = 'error';
      stopIntro();
      host.hidden = true;
      document.documentElement.classList.remove('redux-demo');
    },
    ready(arcade, resuming) {
      this.arcade = arcade;
      arcade.preloadMenuSounds?.();
      if (resuming === 'redux-ghost') {
        void this.ghost.begin(intent.ref,intent.hash,intent.setup);
        return;
      }
      if (resuming === 'redux-ghost-menu') {
        load.hidden=true;
        this.ghost.ui.open(undefined,intent.hash);
        return;
      }
      if (resuming === 'redux-replay') {
        void this.replays.watch(intent.ref);
        return;
      }
      if (resuming === 'redux-return') {
        load.hidden=true;
        this.replays.ui.open();
        return;
      }
      if (resuming === 'redux-single' || resuming === 'redux-archipelago') {
        load.hidden = true;
        this.openRaceSetup?.(this.mode);
        this.finishModeTitle?.();
        return;
      }
      if (resuming === 'single-start') {
        this.phase = 'starting';
        this.loading();
        return;
      }
      if (resuming && resuming !== 'redux-profile') {
        host.hidden = load.hidden = true;
        this.phase = 'setup';
        return;
      }
      void boot(resuming === 'redux-profile');
    },
    // Called at a field boundary, after the engine has published RAM.
    // The first demonstration starts at 5. Allow the black fade to end.
    onField(h) {
      if (phase !== 'boot' || this.demoReady || this.demoUnavailable) return;
      const engine = window.ScudAP?.engine;
      const heap = h.heap();
      // A late worker RAM message must not consume the whole demo budget.
      const readable = ptr => Number.isInteger(ptr) && ptr > 0 && ptr + 0x104004 < heap.length;
      const ram = readable(engine?.ram) ? engine.ram : h.ramPtr;
      const valid = readable(ram);
      if (valid && engine && engine.ram !== ram) engine.ram = ram;
      const state = valid ? heap[ram + 0x104004] : undefined;
      this.bootFields++;
      if (valid) this.ramFields++;
      if (state === 5) this.demoFields = (this.demoFields || 0) + 1;
      else this.demoFields = 0;
      if (this.demoFields >= 42 || (state >= 6 && state <= 15)) {
        h.reduxWarmup = false;
        this.demoReady = true;
        reveal();
      } else if ((this.ramFields > 2400 && !this.demoFields) || this.bootFields > 4800) {
        // A missed attract sequence should not lock out the launcher.
        this.demoUnavailable = true;
        h.reduxWarmup = false;
        console.warn('[Redux] Skipping arcade demo', {
          state, ramReady:valid, fields:this.bootFields, ramFields:this.ramFields
        });
        stopIntro();
        this.arcade.pause();
        load.hidden = true;
        if (backToMenu) this.openMenu();
        else this.showTitle();
      }
    },
    dismissLoader() { load.hidden = true; host.hidden = true; }
  };
  const load = document.createElement('section');
  load.id = 'load';
  load.innerHTML = `<div><h1>${logo}</h1>
    <button id="choose" hidden>CHOOSE ROM ZIP</button>
    <p role="status" aria-live="polite" aria-label="Loading"></p>
    <button id="restore" hidden>USE SAVED ROM</button></div>`;
  root.append(load);
  const choose = load.querySelector('#choose'), restore = load.querySelector('#restore');
  const notice = load.querySelector('p');
  choose.onclick = () => document.getElementById('romInput').click();
  restore.onclick = () => { sessionStorage.removeItem('scud-intent'); location.reload(); };
  load.ondragover = e => e.preventDefault();
  load.ondrop = e => {
    e.preventDefault();
    if (!choose.hidden && e.dataTransfer.files.length) {
      const input = document.getElementById('romInput');
      input.files = e.dataTransfer.files;
      input.dispatchEvent(new Event('change'));
    }
  };
  style.textContent += `
    #load { position:absolute; inset:0; display:grid; place-items:center; text-align:center;
      background:linear-gradient(120deg,#031230fa 8%,#091c43b5 65%,#b3411470),url('/ap/redux.webp') center/cover }
    #load div { display:grid; grid-template-columns:minmax(0,1fr); justify-items:center; gap:3vh; width:min(88vw,728px) }
    .redux-logo img { display:block; width:100%; height:auto }
    .redux-logo::after { content:""; position:absolute; inset:0; pointer-events:none;
      mask:url('/ap/scudraceredux.png') center/100% 100% no-repeat; mix-blend-mode:screen;
      background:radial-gradient(ellipse 3% 1.4% at 32% 72%,#ffffffac,transparent),
        radial-gradient(ellipse 3% 1.4% at 53% 72%,#ffffffac,transparent),
        radial-gradient(ellipse 3% 1.4% at 73% 72%,#ffffffac,transparent),
        linear-gradient(transparent 67%,#276aff80 70%,#81bcffce 72%,#3678ff70 74%,transparent 77%) }
    .redux-logo { position:relative; display:block; width:100%; height:auto; filter:drop-shadow(0 .6vh .7vh #020719b3) }
    #load h1 { position:static; width:min(82vw,91vh,728px); margin:0 0 2vh }
    #credits .redux-logo { width:min(76vw,80vh,660px); margin:0 auto 2vh }
    #load p { margin:0; color:#e1edff; text-shadow:0 2px 4px black; font-size:clamp(13px,2.2vh,22px) }
    #load button { padding:.8em 2em; background:#0b305d; border:2px solid #77bdff;
      font:italic 900 clamp(14px,2.8vh,34px) Arial; color:white; cursor:pointer; transform:skew(-10deg) }
    #load #choose { background:linear-gradient(175deg,#fff5a4,#ff9e17 64%,#ff7313); color:#091b3e; border-color:#fff4c4 }
    #load button:focus-visible { outline:3px solid #fff; outline-offset:5px }
    #load{z-index:30}
    #load p:empty,.redux-wait,#library[aria-busy=true]:after,#playback[data-wait]:after,
    #loadingCar:empty:before,.sp-bay span:empty:before,.sp-status[data-wait]:before,#gt #loading:disabled i{
      content:'';display:block;width:var(--ring,clamp(36px,8vh,92px));aspect-ratio:1;border-radius:50%;
      background:conic-gradient(from 32deg,transparent 6%,#207ff4 38%,#9becff 55%,#fff4bf 57%,#ffbc42 72%,#ff6512 96%,transparent 97%);
      mask:radial-gradient(closest-side,transparent 71%,#000 74% 96%,transparent 99%);
      animation:reduxSpin .86s linear infinite;pointer-events:none;margin:auto
    }
    @keyframes reduxSpin{to{transform:rotate(1turn)}}
    #library[aria-busy=true]:after,#playback[data-wait]:after{position:absolute;inset:0;z-index:12;height:auto;max-height:var(--ring,clamp(36px,8vh,92px))}
    #loadingCar:empty,.sp-bay span:empty,.gb-bottom .redux-wait{--ring:2.5em}
    #gt #loading:disabled i{--ring:100%}
    #loadingCar:empty{transform:translateY(-50%)}
    #ghostBattle[data-view=load] .gb-board{display:grid;place-items:center}
    #ghostBattle[data-view=load] .gb-list{display:grid;place-items:center;min-height:24vh}
    #ghostBattle[data-view=load] :is(.gb-hero,.gb-bar,.gb-info){display:none}`;
  const prompt = document.createElement('button');
  prompt.id = 'start';
  prompt.textContent = 'PRESS START';
  prompt.hidden = true;
  root.append(prompt);
  style.textContent += `
    :host([data-connection]) { z-index:2147483644 }
    :host([data-demo]) { background:transparent }
    #start { position:absolute; left:50%; bottom:9%; transform:translateX(-50%) skew(-10deg);
      padding:.38em 1.25em; white-space:nowrap; font:italic 900 clamp(21px,4vh,54px) Arial,sans-serif;
      color:white; letter-spacing:.12em; background:linear-gradient(100deg,#052e79ef,#091530ee);
      border:0; border-bottom:4px solid #ff962d; text-shadow:0 2px 2px #000; cursor:pointer }
    @media(prefers-reduced-motion:no-preference) {
      #start { animation:pulse 1s ease-in-out infinite alternate }
      @keyframes pulse { to { color:#ffc143; box-shadow:0 0 24px #ff990099 } }
    }`;
  const demoCSS = document.createElement('style');
  demoCSS.textContent = 'html.redux-ap-setup #scudap-touch-toggle, html:not(.redux-ap) :is(#scudap-host,#scudap-touch-toggle), html:is(.redux-demo,.redux-viewer) :is(#touchControls,.fps,#scudap-host){display:none!important}';
  // The port still owns the file input, device bindings and network lobby.
  // No launcher surface may paint through the Redux shell, even on a reload.
  demoCSS.textContent += `
    #buildVersion, #projectSupport, #menuDialog .controls-guide, #playerModes, #restartNotice,
    #overlay:not(:has(#settingsModal:not([hidden]),#singlePlayerPanel:not([hidden]),#multiplayerEntry:not([hidden]),#roomPanel:not([hidden]),#hostConsole:not([hidden]))),
    #mainMenu > .rom-modal > :is(.modal-stripe,.edition,.game-logo,.message,.dropzone,.rom-meta,.launch-options,.first-run),
    html:is(.redux-demo,.redux-viewer) .arcade-tools { display:none!important }
    #errorNotice:not([hidden]) { z-index:2147483647!important }`;
  document.head.appendChild(demoCSS);

  // Only a running local cabinet can open the pause menu. The port freezes
  // its field scheduler and clears all driving inputs in openMenu().
  const portrait = document.documentElement.hasAttribute('data-android') && matchMedia('(orientation:portrait)');
  shell.suspend = () => {
    if (shell.replays?.watching) return shell.replays.pause();
    if (shell.phase === 'play' && shell.mode === 'local' && shell.arcade?.canResume()) shell.arcade.pause();
  };
  shell.checkVisibility = () => {
    if (document.hidden || portrait?.matches) shell.suspend();
  };
  document.addEventListener('visibilitychange', shell.checkVisibility);
  if (portrait) {
    const cover = document.createElement('div');
    cover.id = 'rotateDevice';
    cover.textContent = 'Rotate your device to landscape';
    document.documentElement.appendChild(cover);
    demoCSS.textContent += `
      #rotateDevice { display:none }
      @media(orientation:portrait) {
        #rotateDevice { display:grid; position:fixed; inset:0; z-index:2147483647; place-items:center;
          padding:10vw; text-align:center; font:italic 900 7vw/1.2 Arial; text-transform:uppercase; color:white;
          background:linear-gradient(135deg,#06275a,#08142b 70%,#aa4b0d); border-block:6px solid #ff9f27 }
      }`;
    portrait.addEventListener('change',shell.checkVisibility);
  }
  shell.back = () => {
    if (shell.apPanel && document.getElementById('scudap-host')?.shadowRoot?.querySelector('.panel.open')) {
      window.ScudAP.ui.toggle(false);
      return true;
    }
    const cancel = document.querySelector('.touch-layout-bar:not([hidden]) [data-cancel]');
    if (cancel?.getClientRects().length) { cancel.click(); return true; }
    if (phase === 'rom' || phase === 'error' || phase === 'attract') return false;
    if (phase === 'starting' || phase === 'launcher') return true;
    window.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', code:'Escape', bubbles:true, cancelable:true }));
    return true;
  };
  let startDown;
  shell.padPause = pad => {
    const down = !!pad?.buttons[9]?.pressed;
    if (down && startDown === false && phase === 'play' && shell.mode === 'local') {
      // Start is a modifier for secrets and Time Lap during selection.
      const {ram,memory} = window.ScudAP?.engine || {};
      const state = ram && memory && new Uint8Array(memory.buffer,ram + 0x104004,1)[0];
      if (state >= 19 && state <= 23) shell.suspend();
    }
    startDown = down;
  };
  let heldStart = false;
  let demoTimeout;
  function showDemo() {
    load.hidden = true;
    shell.phase = 'attract';
    host.hidden = false;
    host.dataset.demo = '';
    document.documentElement.classList.add('redux-demo');
    prompt.hidden = false;
    heldStart = startPressed();
    requestAnimationFrame(checkStart);
  }
  function startPressed() {
    return Array.from(navigator.getGamepads?.() || []).some(p => p?.buttons[9]?.pressed);
  }
  function checkStart() {
    if (!shell.demo) return;
    if (!document.getElementById('errorNotice').hidden) return;
    const down = startPressed();
    if (down && !heldStart) { enterMenu(); return; }
    heldStart = down;
    requestAnimationFrame(checkStart);
  }
  function leaveDemo() {
    shell.phase = 'launcher';
    document.documentElement.classList.remove('redux-demo');
    delete host.dataset.demo;
    host.hidden = true;
    prompt.hidden = true;
  }
  function enterMenu() {
    if (shell.phase !== 'attract') return;
    shell.arcade.pause();
    leaveDemo();
    clearTimeout(demoTimeout);
    shell.showTitle();
  }
  shell.replayDemo = () => {
    if (shell.demoUnavailable) return shell.showTitle();
    if (!shell.arcade.canResume()) return boot();
    shell.arcade.resumeDemo();
    showDemo();
    demoTimeout = setTimeout(enterMenu,60000);
  };
  let backToMenu = false;
  function reveal() {
    if (!shell.demoReady || !credits.hidden || phase !== 'boot') return;
    // Give the first frame time to paint. A minimized window may suspend
    // animation callbacks even though the engine has reached the demo.
    let done = false;
    function unveil() {
      if (done) return;
      done = true;
      clearTimeout(fallback);
      if (phase !== 'boot') return;
      if (backToMenu) {
        // Never enter an audible attract frame on the way back from a race.
        shell.arcade.pause();
        load.hidden = true;
        shell.openMenu();
      } else showDemo();
    }
    const fallback = setTimeout(unveil, 750);
    requestAnimationFrame(() => requestAnimationFrame(unveil));
  }
  async function boot(openMenu = false) {
    try {
      shell.phase = 'boot';
      shell.demoUnavailable = shell.demoReady = false;
      shell.demoFields = shell.bootFields = shell.ramFields = 0;
      backToMenu = openMenu;
      shell.loading();
      if (!restart) {
        credits.hidden = false;
        load.hidden = true;
        advance();
        padSkip();
      }
      await shell.arcade.start();
    } catch (error) {
      console.error('[Redux] Arcade startup failed', error);
      shell.arcade.error(error);
    }
  }
  prompt.onclick = enterMenu;
  addEventListener('keydown', event => {
    if (!credits.hidden && ['Enter','NumpadEnter','Space','Escape'].includes(event.code)) {
      event.preventDefault(); event.stopImmediatePropagation(); finish(); return;
    }
    if (phase === 'starting') { event.preventDefault(); event.stopImmediatePropagation(); return; }
    if (!shell.demo || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat && ['Enter','NumpadEnter','Space'].includes(event.code)) enterMenu();
  }, true);
  let timer, frame, step = 0;
  function stopIntro() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    credits.hidden = true;
  }
  function finish() {
    if (credits.hidden) return;
    stopIntro();
    load.hidden = false;
    reveal();
  }
  function advance() {
    if (step === cards.length) return finish();
    const [label, name, note] = cards[step++];
    const card = document.createElement('div');
    card.innerHTML = '<span>' + label + '</span><strong>' + name + '</strong><small>' + note + '</small>';
    if(step===cards.length) card.querySelector('span').outerHTML=logo;
    credits.querySelector('div').replaceWith(card);
    timer = setTimeout(advance, 2500);
  }
  function padSkip() {
    if (Array.from(navigator.getGamepads?.() || []).some(p => p?.buttons[9]?.pressed)) return finish();
    frame = requestAnimationFrame(padSkip);
  }
  const credits = document.createElement('section');
  credits.id = 'credits';
  credits.innerHTML = '<div></div><button type="button">SKIP ›</button>';
  root.append(credits);
  credits.onclick = finish;
  credits.hidden = true;
})();
