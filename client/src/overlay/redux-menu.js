'use strict';
(() => {
  const shell = window.ScudRedux;
  if (!shell) return;
  const host = document.getElementById('redux');
  const root = host.shadowRoot;
  const template = document.createElement('template');
  template.innerHTML = `<link rel="stylesheet" href="/ap/redux-menu.css">
<main id="menu" hidden><header><b>MAIN MENU</b><span><button id="change">CHANGE ROM</button><button id="profileButton" aria-label="Manage local profiles" title="Manage local profiles (P / Y)">PLAYER 1</button></span></header><h1>${shell.logo}</h1><button id="titlePrompt" hidden>Press any button</button><nav aria-label="Main menu"></nav><footer><button id="return">BACK</button><div id=help></div></footer></main>
<dialog><small>MODE PREVIEW</small><h2></h2><article></article><button id="cancel">BACK</button><button id="confirm" hidden>EXIT</button></dialog>`;
  root.append(template.content);
  const modes = [
    ["Single Player", "Choose the rules and start the arcade.", "M3 17V12a9 9 0 0 1 18 0v6H6z M21 11H10l2 4h9"],
    ["Grand Prix", "Choose a championship and race for the title.", "M7 3h10v6a5 5 0 0 1-10 0z M7 5H3q0 7 5 7 M17 5h4q0 7-5 7 M12 14v6M7 21h10", "Choose a championship and a car. Earn points on each circuit and follow the standings between rounds."],
    ["Multi Player", "Choose how to race with other drivers.", "M2 17v-5l3-6h8l3 6v5zM2 12h14M5 14h1m6 0h1M16 7h3l3 6v4h-3"],
    ["Replays", "Watch your races or import a replay.", "M3 4h18v16H3z M10 8l6 4-6 4z M6 4v16 M18 4v16"],
    ["Ghost Battle", "Chase a Time Lap ghost and beat its time.", "M4 21V11a8 8 0 1 1 16 0v10l-4-3-4 3-4-3z M9 10v2m6-2v2"],
    ["Archipelago", "Connect to a multiworld and race for checks.", "M9 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M2 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M16 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M10 9l-4 6m8-6 4 6M8 18h8"],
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
      keyboard: ['↑ ↓', 'Enter', 'Esc', 'P'], pad: ['D-pad', 'A', 'B', 'Y'],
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
    if (shell.phase!=='title') return;
    index = 0;
    hints(device);
    shell.openMenu();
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
  function select(n) {
    index = (n + modes.length) % modes.length;
    window.ScudStudioRenderer?.focus(modes[index][0] === 'GT Studio');
    buttons.forEach((b, j) => {
      b.setAttribute('aria-current', index === j);
      b.tabIndex = index === j ? 0 : -1;
    });
    resetIdle();
  }
  const buttons = modes.map(([label, desc, path, preview], n) => {
    const button = document.createElement('button');
    button.className = 'row';
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + path + '"/></svg>' + label;
    const text = document.createElement('div');
    text.className = 'desc';
    text.id = 'mode-' + n;
    button.setAttribute('aria-describedby', text.id);
    if (preview) button.dataset.future = '';
    text.textContent = (preview ? 'Coming soon · ' : '') + desc;
    button.onpointermove = e => {
      if (e.pointerType === 'mouse' && (e.movementX || e.movementY) && index !== n) select(n);
    };
    button.onclick = e => {
      hints(e.pointerType === 'touch' ? 'touch' : 'keyboard');
      if (index !== n && e.pointerType === 'touch') select(n);
      else { select(n); activate(); }
    };
    nav.append(button, text);
    return button;
  });

  function hide(keepStudio=false) {
    if (!keepStudio) window.ScudStudioRenderer?.clearCache();
    clearTimeout(idle);
    cancelAnimationFrame(frame);
    menu.hidden = host.hidden = true;
    shell.phase = 'launcher';
  }
  function returnToArcade() {
    if (pausedRace) { hide(); void shell.arcade.resume(); }
    else { window.ScudStudioRenderer?.clearCache(); showTitle(); }
  }
  function openDialog(title, body, exit = false) {
    clearTimeout(idle);
    dialog.querySelector('small').textContent = exit ? 'CONFIRM' : 'COMING SOON';
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('article').textContent = body;
    confirm.hidden = !exit;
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
      shell.arcade.restartMode(mode);
    };
    if (pausedRace || window.ScudAP?.client?.isConnected) {
      openDialog('Change race mode', 'The cabinet will restart. Your saved records stay separate. Any current race or connection will end.', true);
      dialog.querySelector('small').textContent = 'CONFIRM';
      confirm.textContent = 'CONTINUE';
      confirm.onclick = restart;
    } else restart();
  }
  function activate() {
    const [label,,, preview] = modes[index];
    if (preview) return openDialog(label, preview);
    if (label === 'Exit') {
      openDialog(label, 'Close Scud Race Redux?', true);
      confirm.textContent = 'EXIT';
      confirm.onclick = exitGame;
      return;
    }
    if (label === 'Single Player' || label === 'Archipelago') return switchMode(label === 'Archipelago' ? 'ap' : 'local');
    if (label === 'Ghost Battle') {
      hide();
      shell.ghost.ui.open(source);
      return;
    }
    if (label === 'Replays') {
      hide();
      shell.replays.ui.open(source);
      return;
    }
    if (label === 'GT Studio') {
      if (!shell.studio) return openDialog('GT Studio', 'Garage unavailable. Reload the game and try again.');
      hide(true);
      shell.phase = 'studio';
      host.hidden = false;
      shell.studio.open(source, device => { hints(device); shell.openMenu(); });
      return;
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
    status.textContent = 'Loading GT…';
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
            status.textContent = '';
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
    if (!profiles || profileDialog.open) return;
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
      pressed(12) || axis < -.65 ? -1 : pressed(13) || axis > .65 ? 1 : profileDialog.open ? side : side==='right' && !dialog.open ? 'profiles' : null;
    if (key && (previous === null || (previous === undefined && key === 'profiles'))) {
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
    previous = undefined; // Require release of Start before accepting another press.
    hints(source || (matchMedia('(pointer:coarse)').matches ? 'touch' : 'keyboard'));
    change.hidden = pausedRace;
    if (profiles) headerDriver();
    back.textContent = pausedRace ? 'RESUME' : 'BACK';
    select(index);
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
