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
  let restart = false;
  try { restart = !!sessionStorage.getItem('scud-intent'); } catch {}
  const shell = window.ScudRedux = { phase: 'intro' };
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
