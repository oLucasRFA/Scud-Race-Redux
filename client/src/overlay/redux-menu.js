'use strict';
(() => {
  const shell = window.ScudRedux;
  if (!shell) return;
  const host = document.getElementById('redux');
  const root = host.shadowRoot;
  const template = document.createElement('template');
  template.innerHTML = `<link rel="stylesheet" href="/ap/redux-menu.css">
<main id="menu" hidden><header><b>MAIN MENU</b><span><button id="change">CHANGE ROM</button><button id="profileButton" aria-label="Manage local profiles" title="Manage local profiles (P / Y)">PLAYER 1</button></span></header><h1>${shell.logo}</h1><button id="titlePrompt" hidden>Press any button</button><nav aria-label="Main menu"></nav><footer><button id="return">BACK</button><div id=help></div></footer></main>
<div id="modeCurtain" role="status" hidden><strong></strong><i class="redux-wait" aria-hidden="true"></i></div>
<dialog id="modeDialog"><small>MODE PREVIEW</small><h2></h2><article></article><button id="cancel">BACK</button><button id="confirm" hidden>EXIT</button></dialog>`;
  root.append(template.content);
  root.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if (!button?.closest('dialog,#library')) return;
    const back=['profileBack','cancel','libBack','keep'].includes(button.id);
    const move=button.closest('#colors') || ['badge','profileDriver','prevDriver','nextDriver'].includes(button.id);
    shell.arcade?.menuSound?.(back?'back':move?'move':'confirm');
  },true);
  const modes = [
    ["Single Player", "Choose the rules and start the arcade.", "M3 17V12a9 9 0 0 1 18 0v6H6z M21 11H10l2 4h9"],
    ["Grand Prix", "Choose a championship and race for the title.", "M7 3h10v6a5 5 0 0 1-10 0z M7 5H3q0 7 5 7 M17 5h4q0 7-5 7 M12 14v6M7 21h10", "Choose a championship and a car. Earn points on each circuit and follow the standings between rounds."],
    ["Multi Player", "Choose how to race with other drivers.", "M2 17v-5l3-6h8l3 6v5zM2 12h14M5 14h1m6 0h1M16 7h3l3 6v4h-3"],
    ["Replays", "Watch your races or import a replay.", "M3 4h18v16H3z M10 8l6 4-6 4z M6 4v16 M18 4v16"],
    ["Ghost Battle", "Chase a Time Lap ghost and beat its time.", "M4 21V11a8 8 0 1 1 16 0v10l-4-3-4 3-4-3z M9 10v2m6-2v2"],
    ["Archipelago", "Connect to a multiworld and race for checks.", null],
    ["GT Studio", "Customize car colors and share paint codes.", "M3 4h15v6H3z M18 7h3v6h-9v3 M10 16h4v6h-4z"],
    ["Options", "Manage your profile, graphics, sound and controls.", "M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11M8 4h4v4H8zM13 10h4v4h-4zM6 16h4v4H6z"],
    ["Exit", "Save your settings and leave the game.", "M11 3H4v18h7M10 12h12m-5-5 5 5-5 5"]
  ];
  const profiles = window.ScudReduxProfiles;
  const menu = root.getElementById('menu');
  const prompt = root.getElementById('titlePrompt');
  const nav = menu.querySelector('nav');
  const dialog = root.querySelector('dialog');
  const confirm = root.getElementById('confirm');
  const profileButton = root.getElementById("profileButton");
  const back = root.getElementById('return');
  const $ = id => document.getElementById(id);
  let index = 0, source = '', idle, frame, previous, pausedRace = false;
  const visible = () => shell.phase === 'menu';
  function hints(device) {
    if (device === source) return;
    source = device;
    const keys = {
      keyboard: ['← →', 'Enter', 'Esc', 'P'], pad: ['D-pad', 'A', 'B', 'Y'],
      sony: ['D-pad', '×', '○', '△'], touch: ['Tap', 'Tap again', 'Back']
    }[device];
    root.getElementById('help').innerHTML = keys.map((key, n) =>
      '<div><kbd>' + key + '</kbd>' + ['Move','Select','Back','Profiles'][n] + '</div>').join('');
  }
  let heldTitle = false;
  const anyButton = () => Array.from(navigator.getGamepads?.() || []).find(p=>p?.connected && p.buttons.some(b=>b.pressed));
  function showTitle() {
    cancelAnimationFrame(frame);
    shell.phase = 'title';
    menu.hidden = host.hidden = false;
    menu.classList.add('title');
    prompt.hidden = false;
    for (const item of menu.children) item.inert = item!==prompt;
    prompt.focus({preventScroll:true});
    heldTitle = !!anyButton();
    resetIdle();
    frame = requestAnimationFrame(pollTitle);
  }
  shell.showTitle = showTitle;
  function startMenu(device) {
    if (shell.phase!=='title' || prompt.disabled) return;
    clearTimeout(idle);
    prompt.disabled = true;
    // Two steps per cycle so the middle keyframe is actually displayed.
    const pulse = motion.matches ? null : prompt.animate(
      [{opacity:0.08},{opacity:1},{opacity:0.08}], {duration:180, iterations:2, easing:'steps(2,end)'});
    shell.arcade?.menuSound?.('course');
    index = 0;
    hints(device);
    const finish = ()=>{
      pulse?.cancel();
      prompt.disabled = false;
      if (shell.phase==='title') shell.openMenu();
    };
    if (pulse) pulse.finished.then(finish,finish);
    else setTimeout(finish,0);
  }
  function pollTitle() {
    if (shell.phase!=='title') return;
    const pad = anyButton();
    if (pad && !heldTitle) return startMenu(/sony|dualshock|dualsense|playstation|054c/i.test(pad.id)?'sony':'pad');
    heldTitle = !!pad;
    frame = requestAnimationFrame(pollTitle);
  }
  prompt.onclick = e=>startMenu(e.pointerType==='touch'?'touch':'keyboard');
  function resetIdle() {
    clearTimeout(idle);
    if (shell.phase==='title' && !window.ScudAP?.client?.isConnected) {
      idle = setTimeout(()=>{
        if (shell.phase!=='title' || window.ScudAP?.client?.isConnected) return;
        hide();
        shell.replayDemo();
      },60000);
    }
  }
  const motion = matchMedia('(prefers-reduced-motion:reduce)');
  const arrows = [-1,1].map(direction=>{
    const arrow = document.createElement('button');
    arrow.className = 'orbitArrow';
    arrow.setAttribute('aria-label',direction<0?'Previous mode':'Next mode');
    arrow.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 4l8 8-8 8"/></svg>';
    arrow.style.setProperty('--dir',direction);
    arrow.onclick = ()=>action(direction);
    nav.append(arrow);
    return arrow;
  });
  const dots = document.createElement('div');
  dots.className = 'orbitDots';
  dots.setAttribute('aria-hidden','true');
  nav.append(dots);
  let choosing = false;
  function select(n) {
    if (choosing) return;
    const total = modes.length;
    const step = (n-index+total)%total;
    if (step) shell.arcade?.menuSound?.('move');
    if (step && !motion.matches) {
      const arrow = arrows[step>total/2 ? 0 : 1];
      arrow.animate([{scale:'1'},{scale:'1.22',background:'#ffa122',color:'#061934',offset:.3},{scale:'1'}],{duration:280});
    }
    index = (n+total)%total;
    window.ScudStudioRenderer?.focus(modes[index][0] === 'GT Studio');
    buttons.forEach((b,j)=>{
      const slot = (j-index+total)%total;
      const offset = slot>total/2 ? slot-total : slot;
      const distance = Math.abs(offset);
      const side = Math.sign(offset);
      const front = distance===0;
      // Two layers per side. Other modes travel behind the stack, out of focus.
      const layer = Math.min(distance,3);
      const x = side*[0,67,105,74][layer];
      const rise = [0,4,17,22][layer];
      const scale = [1,.83,.68,.54][layer];
      b.style.transform = 'translate(-50%,-50%) translate('+x+'%,'+(-rise)+'%) scale('+scale+')';
      b.style.zIndex = 10-distance;
      b.style.setProperty('--offset',side*[0,15,27,0][layer]+'%');
      b.dataset.layer = layer;
      b.inert = layer===3;
      b.style.opacity = layer===3 ? 0 : 1;
      b.setAttribute('aria-current',front);
      b.tabIndex = front ? 0 : -1;
      dots.children[j].classList.toggle('current',front);
    });
    resetIdle();
  }
  const buttons = modes.map(([label, desc, path, preview], n) => {
    const button = document.createElement('button');
    button.className = 'row';
    const symbol = path ? '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'
      : `<svg class="apMark" aria-hidden="true" viewBox="-1 -1 30 31">
          <path d="M9.5 3.5a5 5 0 0 1 9 0Q15 5.4 14.6 10.7h-1.2Q13 5.4 9.5 3.5Z"/>
          <g id="apLobes">
            <path d="M1 12.4a5.25 5.25 0 1 1 10.1 0Q6 9.3 1 12.4Z"/>
            <path d="M7 23.8A5.4 5.4 0 1 1 10.5 15.9Q6 18.1 7 23.8Z"/>
          </g>
          <use href="#apLobes" transform="translate(28 0) scale(-1 1)"/>
          <circle cx="14" cy="23.5" r="5.25"/>
        </svg>`;
    button.innerHTML = symbol+'<strong><span>'+label.replace('Archipelago','Archi pelago').replace(' ','<br>')+'</span></strong>';
    const text = document.createElement('span');
    text.className = 'desc';
    text.id = 'mode-'+n;
    button.setAttribute('aria-label',label);
    button.setAttribute('aria-describedby',text.id);
    text.textContent = preview?'Coming soon':desc;
    button.append(text);
    button.onclick = e=>{
      if (choosing) return;
      hints(e.pointerType==='touch'?'touch':'keyboard');
      if (index!==n) select(n);
      else activate();
    };
    nav.append(button);
    dots.append(document.createElement('i'));
    return button;
  });
  let swipe;
  nav.addEventListener('pointerdown',e=>{
    swipe = e.pointerType==='touch' ? e.clientX : null;
  });
  nav.addEventListener('pointerup',e=>{
    if (swipe==null || Math.abs(e.clientX-swipe)<35) return;
    action(e.clientX<swipe?1:-1);
    swipe = null;
    const suppress = ev=>{ev.stopImmediatePropagation();ev.preventDefault();};
    nav.addEventListener('click',suppress,{capture:true,once:true});
    setTimeout(()=>nav.removeEventListener('click',suppress,true),350);
  });
  function hide(keepStudio=false) {
    if (!keepStudio) window.ScudStudioRenderer?.clearCache();
    clearTimeout(idle);
    cancelAnimationFrame(frame);
    menu.hidden = host.hidden = true;
    shell.phase = 'launcher';
  }
  function returnToArcade() {
    shell.arcade?.menuSound?.('back');
    if (pausedRace) { hide(); void shell.arcade.resume(); }
    else { window.ScudStudioRenderer?.clearCache(); showTitle(); }
  }
  let pendingDialog = false;
  function openDialog(title, body, exit = false) {
    clearTimeout(idle);
    dialog.querySelector('small').textContent = exit ? 'CONFIRM' : 'COMING SOON';
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('article').textContent = body;
    confirm.hidden = !exit;
    if (choosing) pendingDialog = true;
    else showDialog();
  }
  function showDialog() {
    dialog.showModal();
    root.getElementById('cancel').focus();
  }
  shell.openRaceSetup = mode => {
    hide();
    shell.mode = mode;
    shell.panels.race(source);
  };
  shell.selectionReady = message => {
    shell.arcade.finishWarmup();
    if (message) {
      shell.phase = 'boot';
      shell.arcade.pause();
      shell.dismissLoader();
      shell.panels.race(source,message);
      return;
    }
    shell.onResume();
  };
  function switchMode(mode) {
    if (shell.mode === mode) return shell.openRaceSetup(mode);
    const restart = () => {
      window.ScudAP?.client?.disconnect?.();
      if (dialog.open) dialog.close();
      hide();
      if (choosing) host.hidden = false;
      return shell.arcade.restartMode(mode);
    };
    if (pausedRace || window.ScudAP?.client?.isConnected) {
      openDialog('Change race mode', 'The cabinet will restart. Your saved records stay separate. Any current race or connection will end.', true);
      dialog.querySelector('small').textContent = 'CONFIRM';
      confirm.textContent = 'CONTINUE';
      confirm.onclick = restart;
    } else return restart();
  }
  const curtain = root.getElementById('modeCurtain');
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  shell.modeTransition = () => choosing || !curtain.hidden;
  function showModeTitle(label,resumed=false) {
    curtain.classList.toggle('resumed',resumed);
    curtain.querySelector('strong').textContent = label;
    curtain.hidden = false;
  }
  async function revealMode() {
    // Give the destination a paint before exposing it, even for synchronous panels.
    if (!motion.matches) {
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const fade = curtain.animate([{opacity:1},{opacity:0}],{duration:330,easing:'ease-in-out',fill:'forwards'});
      await Promise.race([fade.finished.catch(()=>{}),wait(450)]);
      curtain.hidden = true;
      fade.cancel();
    } else curtain.hidden = true;
  }
  // A switch between the local and AP cabinets reloads the document.
  if (shell.resumeTitle && !motion.matches) showModeTitle(shell.resumeTitle,true);
  shell.finishModeTitle = () => { if (!curtain.hidden) void revealMode(); };
  shell.cancelModeTitle = () => { curtain.hidden = true; };

  async function depart(label, animations) {
    const animate = (el, end, duration, delay=0, easing='cubic-bezier(.4,0,.55,1)') => {
      const anim = el.animate([el===curtain?{opacity:0}:{},end],{duration,delay,easing,fill:'forwards'});
      animations.push(anim);
      return anim;
    };
    arrows.forEach((arrow,i)=>animate(arrow,{translate:(i?'32vw':'-32vw')+' 0',opacity:0},340));
    animate(dots,{translate:'0 18vh',opacity:0},280);
    buttons.forEach((card,i)=>{
      if (i===index) {
        animate(card,{transform:'translate(-50%,-50%) scale(1.075)'},500,0,'cubic-bezier(.2,.72,.23,1)');
      } else if (card.dataset.layer!=='3') {
        animate(card,{translate:'0 88vh',opacity:0},435,card.dataset.layer==='1'?45:0);
      }
    });
    await wait(325);
    showModeTitle(label);
    const cover = animate(curtain,{opacity:1},300,0,'ease-in-out');
    await Promise.race([cover.finished.catch(()=>{}),wait(430)]);
  }
  async function activate() {
    if (choosing || !visible()) return;
    shell.arcade?.menuSound?.('confirm');
    if (motion.matches || modes[index][0]==='Exit') return openMode();
    choosing = menu.inert = true;
    const animations = [];
    try {
      await depart(modes[index][0],animations);
      if (!visible()) return;
      const hold = wait(230);
      const ready = openMode();
      // Release the carousel behind the opaque title before returning to it.
      animations.splice(0).forEach(anim=>anim.cancel());
      // On a slow device let the destination's own loader or retry button take over.
      await Promise.all([hold,Promise.race([ready,wait(6000)])]);
      await revealMode();
    } finally {
      animations.forEach(anim=>anim.cancel());
      curtain.hidden = true;
      choosing = menu.inert = false;
      if (pendingDialog) {
        pendingDialog = false;
        showDialog();
      }
    }
  }
  function openMode() {
    const [label,,, preview] = modes[index];
    if (preview) return openDialog(label, preview);
    if (label === 'Exit') {
      openDialog('Exit game?', 'Close Scud Race Redux and return to your device?', true);
      confirm.textContent = 'EXIT';
      confirm.onclick = exitGame;
      return;
    }
    if (label === 'Single Player' || label === 'Archipelago') return switchMode(label === 'Archipelago' ? 'ap' : 'local');
    if (label === 'Ghost Battle') {
      hide();
      return shell.ghost.ui.open(source);
    }
    if (label === 'Replays') {
      hide();
      return shell.replays.ui.open(source);
    }
    if (label === 'GT Studio') {
      if (!shell.studio) return openDialog('GT Studio', 'Garage unavailable. Reload the game and try again.');
      hide(true);
      shell.phase = 'studio';
      host.hidden = false;
      return shell.studio.open(source, device => { hints(device); shell.openMenu(); });
    }
    hide();
    if (label === 'Options') return shell.panels.options(source);
    if (label === 'Multi Player') shell.panels.multiplayer(source);
  }
  const change = root.getElementById('change');
  change.onclick = () => {
    hide();
    shell.phase = 'rom';
    void shell.arcade.replaceROM();
  };
  back.onclick = returnToArcade;
  root.getElementById('cancel').onclick = () => dialog.close();
  dialog.onclose = resetIdle;
  function exitGame() {
    shell.arcade.save();
    if (window.ScudReduxExit) window.ScudReduxExit.postMessage('exit');
    else window.close();
  }

  const symbols = {
    Helmet:'M3 17a10 10 0 1 1 18 0l-2 3H4z M3 11h12l-2 4H3',
    Star:'M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z',
    Bolt:'M14 2L4 14h7l-1 8 10-13h-7z',
    Wheel:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M3 10h18M12 21v-7l-6-4m6 4 6-4',
    Races:'M5 22V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0',
    Finished:'M3 12l6 6L21 5',
    Wins:'M6 3h12v5q0 7-6 7T6 8zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v6m-5 0h10',
    Podiums:'M2 20V10h6V5h8v9h6v6zM8 10v10m8-6v6',
    Laps:'M19 7a9 9 0 1 0 2 8M19 2v6h-6',
    Overtakes:'M4 5l7 7-7 7m9-14 7 7-7 7'
  };
  const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="'+symbols[name]+'"/></svg>';
  const badges = ['Helmet','Star','Bolt','Wheel','Wins','Races'];
  const colors = ['#1664ce','#713cc4','#c02268','#be2a28','#b74804','#087856','#047990','#253558'];
  const avatarKey = 'scudredux.avatar.v1';
  function avatar(id) {
    let saved;
    try { saved = JSON.parse(profiles.storageFor(id).getItem(avatarKey)); } catch {}
    return {badge:badges.includes(saved?.badge)?saved.badge:badges[0],
      color:colors.includes(saved?.color)?saved.color:colors[0]};
  }
  function headerDriver() {
    const a = avatar(profiles.id);
    profileButton.innerHTML = '<span style="background:'+a.color+'">'+icon(a.badge)+'</span>';
    profileButton.append(profiles.current().name);
  }
  const profileDialog = document.createElement('dialog');
  profileDialog.id = 'profiles';
  profileDialog.setAttribute('aria-label','Driver profiles');
  profileDialog.innerHTML = `
    <div class="driverBar"><h2>Profiles</h2><span>↑ ↓ Move　 ← → Adjust　 LB / RB Driver</span></div>
    <div class="driverGrid">
      <div class="driverCard">
        <select hidden id="profileList"></select>
        <div class="driverPicker"><button id="prevDriver" aria-label="Previous profile">‹</button>
          <button id="profileDriver" aria-label="Cycle profiles"><span id="avatar"></span><span><small id="driverState"></small><strong id="profileDisplayName"></strong></span></button>
          <button id="nextDriver" aria-label="Next profile">›</button></div>
        <div id="profileStats"></div>
        <small>Driver badge</small>
        <div class="badgeRow"><button id="badge"></button><div id="colors" role="group" aria-label="Badge background"></div></div>
        <label for="profileName">Profile name</label>
        <div class="nameRow"><input id="profileName" maxlength="24" autocomplete="off"><button id="profileRename">Rename</button></div>
      </div>
      <div class="showroom">
        <div class="bay"><canvas id="driverCar"></canvas><span id="loadingCar"></span>
          <div><small id="carUsage"></small><strong id="carTitle"></strong></div>
          <button id="spin"></button></div>
        <small>Personal records</small><div id="profileBests" tabindex="0"></div>
      </div>
    </div>
    <p id="profileStatus" role="status" aria-live="polite"></p>
    <div class="profile-actions"><button id="profileUse">Switch</button><button id="profileCreate">New profile</button>
      <button id="profileDelete">Delete</button><button id="profileBack">Back</button></div>`;
  root.append(profileDialog);
  const pid = id => root.getElementById(id);
  let pending = null, stopPreview, rotating = true;
  const profileMsg = message => { pid('profileStatus').textContent = message; };
  function preview(id) {
    stopPreview?.();
    const canvas = pid('driverCar'), status = pid('loadingCar'), spin = pid('spin');
    const fav = profiles.favorite(id);
    pid('carUsage').textContent = fav ? 'Favorite car / '+fav.count+(fav.count===1?' race':' races') : 'Showroom preview';
    pid('carTitle').textContent = fav?.car || 'Porsche 911 GT2';
    canvas.style.visibility = 'hidden';
    spin.disabled = true;
    status.hidden = false;
    status.textContent = '';
    let renderer, frame, last = 0, angle = -2.38, dirty = true, failed = false;
    const resize = new ResizeObserver(()=>{dirty=true;});
    stopPreview = () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      renderer?.destroy(true);
    };
    function fail() {
      failed = true;
      spin.disabled = true;
      status.hidden = false;
      status.textContent = '3D preview unavailable';
    }
    function spinLabel() { spin.textContent = rotating ? 'Ⅱ Pause' : '▷ Rotate'; }
    spinLabel();
    spin.onclick = () => { rotating = !rotating; spinLabel(); };
    try {
      const garage = window.ScudAP.createSplitGarage(profiles.storageFor(id),{paint:true});
      const car = garage.cars.findIndex(c=>c.name===pid('carTitle').textContent);
      if (car < 0) return fail();
      const paint = garage.design(car);
      renderer = window.ScudStudioRenderer(canvas,p=>{ if (p<0) fail(); });
      resize.observe(canvas);
      function draw(now) {
        if (failed) return;
        if (now-last>=33 && renderer.ready(car)) {
          if (rotating && last) angle += Math.min(now-last,100)*.00031;
          last = now;
          if (dirty || rotating) {
            try { renderer.draw(car,angle,1,paint); } catch { return fail(); }
            canvas.style.visibility = 'visible';
            status.hidden = true;
            spin.disabled = dirty = false;
          }
        }
        frame = requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
    } catch { fail(); }
  }
  function paintBadge(a) {
    pid('avatar').innerHTML = icon(a.badge);
    pid('avatar').style.background = a.color;
    pid('badge').textContent = '‹  '+a.badge+'  ›';
    for (const b of pid('colors').children) b.setAttribute('aria-pressed',b.dataset.color===a.color);
  }
  function customize(change) {
    perform(()=>{
      const id = pid('profileList').value, a = {...avatar(id),...change};
      profiles.storageFor(id).setItem(avatarKey,JSON.stringify(a));
      paintBadge(a);
      headerDriver();
      profileMsg('Badge saved');
    });
  }
  colors.forEach((color,i)=>{
    const b = document.createElement('button');
    b.dataset.color = color;
    b.style.background = color;
    b.setAttribute('aria-label',['Blue','Purple','Pink','Red','Orange','Green','Teal','Slate'][i]);
    b.onclick = ()=>customize({color});
    pid('colors').append(b);
  });
  function cycleBadge(d) {
    const i = badges.indexOf(avatar(pid('profileList').value).badge);
    customize({badge:badges[(i+d+badges.length)%badges.length]});
  }
  pid('badge').onclick = ()=>cycleBadge(1);
  function cycleDriver(d) {
    const list = pid('profileList');
    if (list.length>1) {
      list.selectedIndex = (list.selectedIndex+d+list.length)%list.length;
      showProfileData();
    }
    pid('profileDriver').focus();
  }
  pid('prevDriver').onclick = ()=>cycleDriver(-1);
  pid('profileDriver').onclick = pid('nextDriver').onclick = ()=>cycleDriver(1);
  function showProfileData() {
    pending = null;
    const id = pid('profileList').value;
    const selected = profiles.list().find(p => p.id === id);
    if (!selected) return;
    pid('profileName').value = selected.name;
    profileMsg(id === profiles.id ? 'Active driver' : 'Saved driver');
    pid('profileUse').disabled = id === profiles.id;
    pid('profileDelete').disabled = id === profiles.id || id === 'default';
    const data = profiles.stats(id);
    pid('profileDisplayName').textContent = selected.name;
    pid('driverState').textContent = (id===profiles.id?'Active':'Saved')+' / '+(pid('profileList').selectedIndex+1)+' of '+profiles.list().length;
    paintBadge(avatar(id));
    preview(id);
    pid('profileStats').innerHTML = ['Races','Finished','Wins','Podiums','Laps','Overtakes'].map((label,i)=>
      '<div>'+icon(label)+'<b>'+Number(data[['attempts','finishes','wins','podiums','laps','overtakes'][i]])+'</b>'+label+'</div>').join('');
    const best = pid('profileBests');
    best.replaceChildren();
    best.scrollTop = 0;
    const split = data.history.find(r => r.mode === 'split');
    if (split) {
      const last = document.createElement('div');
      const time = split.raceTicks && window.ScudAP?.timing ? ' · ' + window.ScudAP.timing.format(split.raceTicks) : '';
      last.textContent = 'Last Split Screen · ' + split.variant + ' · ' + split.car + ' · ' +
        (split.position ? '#' + split.position : 'DNF') + time + ' · ' + (split.laps ?? '—') + (split.laps === 1 ? ' lap' : ' laps');
      best.prepend(last);
    }
    const rows = Object.values(data.best);
    if (!rows.length) best.append('No completed timed races yet.');
    else {
      const list = document.createElement('ul');
      const format = t => window.ScudAP?.timing?.format(t) || (t / 57).toFixed(2) + 's';
      for (const {race,lap} of rows) {
        const item = document.createElement('li');
        item.textContent = `${race.variant} · ${race.raceMode && race.raceMode !== 'standard' ? race.raceMode + ' · ' : ''}${race.car} · ${race.transmission || '—'} · ${race.lapTicks.length} laps · ${format(race.raceTicks)} / best lap ${format(lap)}`;
        list.append(item);
      }
      best.append(list);
    }
  }
  function refreshProfiles(selected = profiles.id) {
    headerDriver();
    pid('profileList').replaceChildren(...profiles.list().map(p => {
      const o = document.createElement('option'); o.value = p.id; o.textContent = p.name + (p.id === profiles.id ? ' (active)' : ''); return o;
    }));
    pid('profileList').value = selected;
    showProfileData();
  }
  shell.openProfiles = openProfiles;
  function openProfiles() {
    shell.arcade?.menuSound?.('confirm');
    if (choosing || !profiles || profileDialog.open) return;
    clearTimeout(idle);
    refreshProfiles();
    profileDialog.showModal();
    pid('profileDriver').focus();
  }
  profileButton.onclick = openProfiles;
  pid('profileList').onchange = showProfileData;
  profileDialog.onclose = () => { stopPreview?.(); stopPreview = null; pending = null; if (visible()) { resetIdle(); profileButton.focus(); } };
  pid('profileBack').onclick = () => profileDialog.close();
  function perform(fn) {
    try { fn(); } catch (error) { profileMsg(error.message); }
  }
  pid('profileCreate').onclick = () => perform(() => {
    let name = pid('profileName').value;
    const names = profiles.list().map(p=>p.name.toLowerCase());
    if (name === pid('profileDisplayName').textContent) {
      let n = 2;
      while (names.includes('driver '+n)) n++;
      name = 'Driver '+n;
    }
    const created = profiles.create(name);
    refreshProfiles(created.id);
    pid('profileDriver').focus();
    profileMsg('Profile created. Choose Switch to load it.');
  });
  pid('profileRename').onclick = () => perform(() => {
    const target = pid('profileList').value;
    profiles.rename(target, pid('profileName').value);
    refreshProfiles(target);
  });
  pid('profileUse').onclick = () => perform(() => {
    const target = pid('profileList').value;
    if (pending !== 'switch:' + target) {
      pending = 'switch:' + target;
      profileMsg('Select Switch again to confirm. The cabinet will restart and any current race or connection will end.');
      return;
    }
    profiles.select(target);
    window.ScudAP?.client?.disconnect?.();
    profileDialog.close();
    hide();
    shell.arcade.restartProfile();
  });
  pid('profileDelete').onclick = async () => {
    const target = pid('profileList').value;
    if (pending !== 'delete:' + target) {
      pending = 'delete:' + target;
      profileMsg('Select Delete again to permanently erase this inactive profile and its arcade saves.');
      return;
    }
    try {
      pid('profileDelete').disabled = true;
      await shell.arcade.deleteCabinets(target);
      profiles.remove(target);
      refreshProfiles();
      pid('profileDriver').focus();
      profileMsg('Profile deleted.');
    } catch (error) { profileMsg(error.message); pid('profileDelete').disabled = false; }
  };
  profileDialog.addEventListener('focusin', () => {
    if (pending) {
      pending = null;
      profileMsg('Confirmation canceled');
    }
  });
  pid('profileName').oninput = () => { pending = null; };
  shell.profileAction = profileAction;
  function profileAction(key) {
    if (key === 'back') return profileDialog.close();
    if (key === 'prev' || key === 'next') return cycleDriver(key==='prev'?-1:1);
    const focus = root.activeElement;
    if (key === 'select') {
      if (focus === pid('profileName')) focus.select();
      else if (focus?.tagName === 'BUTTON') focus.click();
      return;
    }
    const horizontal = key==='left' || key==='right';
    const d = key==='left' || key===-1 ? -1 : 1;
    if (horizontal) {
      if (pid('profileDriver').parentNode.contains(focus)) return cycleDriver(d);
      if (focus===pid('badge')) return cycleBadge(d);
      if (pid('colors').contains(focus)) {
        const buttons = [...pid('colors').children];
        const target = buttons[(buttons.indexOf(focus)+d+buttons.length)%buttons.length];
        target.focus();
        return target.click();
      }
      if (focus===pid('profileBests')) {
        focus.scrollBy(0,d*focus.clientHeight*.85);
        return;
      }
    }
    const nodes = ['profileDriver','badge',pid('colors').querySelector('[aria-pressed=true]'),'profileName','profileRename',
      'spin','profileBests','profileUse','profileCreate','profileDelete','profileBack']
      .map(n=>typeof n==='string'?pid(n):n).filter(n=>!n.disabled);
    nodes[(nodes.indexOf(focus)+d+nodes.length)%nodes.length].focus();
  }
  function action(key) {
    if (choosing) return;
    if (profileDialog.open || dialog.open) {
      if (key==='back') shell.arcade?.menuSound?.('back');
      else if (key!=='select') shell.arcade?.menuSound?.('move');
    }
    if (profileDialog.open) return profileAction(key);
    if (dialog.open) {
      if (key === 'back') dialog.close();
      else if (key === 'select') root.activeElement?.click();
      else if (!confirm.hidden) (root.activeElement === confirm ? root.getElementById('cancel') : confirm).focus();
      return;
    }
    if (key === 'back') returnToArcade();
    else if (key === 'select') activate();
    else { select(index + key); buttons[index].focus({ preventScroll:true }); }
  }
  addEventListener('keydown', e => {
    if (shell.modeTransition() && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (shell.phase==='title') {
      if (e.altKey || e.ctrlKey || e.metaKey || ['Alt','Control','Shift','Meta'].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) startMenu('keyboard');
      return;
    }
    if (shell.phase === 'studio') {
      e.stopImmediatePropagation();
      shell.studio.key(e);
      return;
    }
    if (profileDialog.open) {
      e.stopImmediatePropagation();
      if (e.code === 'Escape') { e.preventDefault(); profileDialog.close(); }
      const dir = {ArrowDown:1,ArrowUp:-1,ArrowLeft:'left',ArrowRight:'right'}[e.code];
      if (dir && !(root.activeElement===pid('profileName') && typeof dir==='string')) {
        e.preventDefault();
        profileAction(dir);
      }
      return;
    }
    if (!visible() || e.altKey || e.ctrlKey || e.metaKey) return;
    const key = {ArrowDown:1,ArrowUp:-1,ArrowLeft:-1,ArrowRight:1,Escape:'back',
      Enter:'select',NumpadEnter:'select',Space:'select',KeyP:'profiles'}[e.code];
    if (!key) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    hints('keyboard');
    if (e.repeat && typeof key !== 'number') return;
    if (key === 'profiles') { if (!dialog.open) openProfiles(); }
    else if (key === 'select' && !dialog.open && [change, back, profileButton].includes(root.activeElement)) root.activeElement.click();
    else if (key==='select' && arrows.includes(root.activeElement)) root.activeElement.click();
    else action(key);
  }, true);

  // Ignore idle controllers plugged in ahead of the one navigating the menu.
  shell.menuPad = () => Array.from(navigator.getGamepads?.() || []).find(p =>
    p?.connected && ([0,1,3,4,5,9,12,13,14,15].some(i=>p.buttons[i]?.pressed) ||
      Math.abs(p.axes[0])>.65 || Math.abs(p.axes[1])>.65));
  function poll() {
    if (!visible()) return;
    const pad = shell.menuPad();
    const pressed = i => pad?.buttons[i]?.pressed;
    const axis = pad?.axes[1] || 0;
    const x = pad?.axes[0] || 0;
    const side = pressed(14)||x<-.65?'left':pressed(15)||x>.65?'right':null;
    const key = profileDialog.open && pressed(4) ? 'prev' : profileDialog.open && pressed(5) ? 'next' : pressed(3) ? 'profiles' : pressed(0) || pressed(9) ? 'select' : pressed(1) ? 'back' :
      pressed(12) || axis < -.65 ? -1 : pressed(13) || axis > .65 ? 1 : profileDialog.open ? side : side==='right' ? 1 : side==='left' ? -1 : null;
    if (key && previous === null) {
      hints(/sony|dualshock|dualsense|playstation|054c/i.test(pad.id) ? 'sony' : 'pad');
      if (key === 'profiles') { if (!dialog.open && !profileDialog.open) openProfiles(); }
      else action(key);
    }
    previous = key;
    if (visible()) frame = requestAnimationFrame(poll);
  }
  shell.openMenu = () => {
    if (visible()) return;
    cancelAnimationFrame(frame);
    shell.phase = 'menu';
    prompt.hidden = true;
    for (const item of menu.children) item.inert = false;
    menu.classList.remove('title');
    menu.hidden = host.hidden = false;
    previous = anyButton() ? 'held' : null; // Consume the button that dismissed the logo.
    hints(source || (matchMedia('(pointer:coarse)').matches ? 'touch' : 'keyboard'));
    change.hidden = pausedRace;
    if (profiles) headerDriver();
    back.textContent = pausedRace ? 'RESUME' : 'BACK';
    select(index);
    buttons[index].focus({preventScroll:true});
    frame = requestAnimationFrame(poll);
  };
  shell.onResume = () => { if (shell.autoLaunch) return; shell.dismissLoader(); shell.fromDemo = false; shell.phase = 'play'; queueMicrotask(shell.checkVisibility); };
  shell.onPause = () => {
    if (window.ScudReduxRace?.launching) { window.ScudReduxRace.cancelLaunch(); shell.autoLaunch = false; }
    if (shell.phase === 'play' && shell.mode === 'local') {
      if (shell.ghost?.active) return shell.ghost.ui.pause();
      shell.panels.pause(source);
      return;
    }
    if (!shell.demo && shell.arcade) { pausedRace = true; shell.phase = 'setup'; }
  };
  shell.onModes = () => {
    if (shell.phase !== 'setup') return;
    // The port calls onModes before it hides the outgoing entry screen.
    if (!$('multiplayerEntry').hidden) shell.panels.multiplayer(source);
    else shell.openMenu();
  };
  shell.backFromSetup = () => {
    if (shell.phase !== 'setup') return false;
    if (!$('multiplayerEntry').hidden) $('modeBack').click();
    else return false;
    return true;
  };
})();
