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
  const cards = [
    ['ORIGINAL ARCADE GAME', 'SCUD RACE PLUS', '© SEGA. Original game and trademarks belong to SEGA.'],
    ['WEB PORT', 'Johann Ruiz', 'Daytona USA 2 Power Edition Recomp by Johann Ruiz'],
    ['SCUD RACE REDUX', 'LucasRFA & DesertCoach', 'Unofficial fan project · Not affiliated with SEGA']
  ];
  let intent = null;
  try { intent = JSON.parse(sessionStorage.getItem('scud-intent') || 'null'); } catch {}
  const restart = !!intent;
  let phase = 'intro';
  const shell = window.ScudRedux = {
    get phase() { return phase; },
    set phase(next) {
      phase = next;
      document.documentElement.classList.toggle('redux-ap', this.apPanel);
      if (!this.apPanel) window.ScudAP?.ui?.toggle(false);
    },
    get apPanel() { return this.mode === 'ap' && (phase === 'setup' || phase === 'play'); },
    mode: intent?.mode === 'ap' ? 'ap' : 'local',
    autoLaunch: intent?.view === 'single-start' && intent?.mode === 'local' && intent.autoLaunch === true,
    get demo() { return this.phase === 'attract' || this.phase === 'boot'; },
    get blocking() { return this.demo || this.phase === 'intro' || this.phase === 'menu' || this.phase === 'studio'; },
    ready(arcade, resuming) {
      this.arcade = arcade;
      this.profileShortcut?.();
      if (resuming === 'redux-profile') { void boot(true); return; }
      if (resuming === 'redux-single' || resuming === 'redux-archipelago') {
        this.phase = 'setup';
        this.openRaceSetup?.(resuming === 'redux-archipelago' ? 'ap' : 'local');
        return;
      }
      if (resuming) { this.phase = resuming === 'entry' ? 'setup' : 'play'; return; }
      if (this.phase === 'intro') this.onReady = boot;
      else if (this.phase === 'rom') boot();
    }
  };
  const prompt = document.createElement('button');
  prompt.id = 'start';
  prompt.textContent = 'PRESS START';
  prompt.hidden = true;
  root.append(prompt);
  style.textContent += `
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
  demoCSS.textContent = 'html:not(.redux-ap) :is(#scudap-host,#scudap-touch-toggle), html.redux-demo :is(#touchControls,.fps,#scudap-host){display:none!important}';
  document.head.appendChild(demoCSS);

  let heldStart = false;
  function showDemo() {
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
    if (!document.getElementById('errorNotice').hidden) { leaveDemo(); return; }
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
    shell.openMenu?.();
  }
  shell.replayDemo = () => {
    if (!shell.arcade.canResume()) return boot();
    shell.arcade.resumeDemo();
    showDemo();
  };
  async function boot(openMenu = false) {
    shell.phase = 'boot';
    try {
      await shell.arcade.start();
      showDemo();
      if (openMenu) enterMenu();
    } catch (error) {
      leaveDemo();
      console.error('[Redux] Arcade startup failed', error);
      const status = document.getElementById('status');
      status.textContent = 'Arcade startup failed. Reload to retry.';
    }
  }
  prompt.onclick = enterMenu;
  addEventListener('keydown', event => {
    if (!shell.demo || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat && ['Enter','NumpadEnter','Space'].includes(event.code)) enterMenu();
  }, true);
  let timer, frame, step = 0;
  function finish() {
    if (shell.phase !== 'intro') return;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    removeEventListener('keydown', skip, true);
    host.hidden = true;
    shell.phase = 'rom';
    root.querySelector('#credits')?.remove();
    shell.onReady?.();
  }
  function skip(e) {
    if (!['Enter','NumpadEnter','Space','Escape'].includes(e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    finish();
  }
  function advance() {
    if (step === cards.length) return finish();
    const [label, name, note] = cards[step++];
    const card = document.createElement('div');
    card.innerHTML = '<span>' + label + '</span><strong>' + name + '</strong><small>' + note + '</small>';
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
  addEventListener('keydown', skip, true);
  if (restart) finish();
  else { advance(); padSkip(); }
})();
