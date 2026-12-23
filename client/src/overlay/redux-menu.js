'use strict';
(() => {
  const shell = window.ScudRedux;
  if (!shell) return;
  const host = document.getElementById('redux');
  const root = host.shadowRoot;
  const template = document.createElement('template');
  template.innerHTML = `<link rel="stylesheet" href="/ap/redux-menu.css">
<main id="menu" hidden><header><b>MAIN MENU</b><span><button id="change">CHANGE ROM</button><button id="profileButton" aria-label="Manage local profiles" title="Manage local profiles (P / Y)">PLAYER 1</button></span></header><h1>SCUD RACE<span>REDUX</span></h1><nav aria-label="Main menu"></nav><footer><button id="return">BACK</button><div id=help></div></footer></main>
<dialog><small>MODE PREVIEW</small><h2></h2><article></article><button id="cancel">BACK</button><button id="confirm" hidden>EXIT</button></dialog>`;
  root.append(template.content);
  const modes = [
    ["Single Player", "Set up a race and choose your car.", "M3 17V12a9 9 0 0 1 18 0v6H6z M21 11H10l2 4h9"],
    ["Grand Prix", "Choose a championship and race for the title.", "M7 3h10v6a5 5 0 0 1-10 0z M7 5H3q0 7 5 7 M17 5h4q0 7-5 7 M12 14v6M7 21h10", "Choose a championship and a car. Earn points on each circuit and follow the standings between rounds."],
    ["Multi Player", "Create or join an online race.", "M2 17v-5l3-6h8l3 6v5zM2 12h14M5 14h1m6 0h1M16 7h3l3 6v4h-3"],
    ["Replays", "Watch your races or import a replay.", "M3 4h18v16H3z M10 8l6 4-6 4z M6 4v16 M18 4v16", "Auto-saved races · Import · Watch · Delete"],
    ["Ghost Battle", "Chase a Time Lap ghost and beat its time.", "M4 21V11a8 8 0 1 1 16 0v10l-4-3-4 3-4-3z M9 10v2m6-2v2", "Race your own ghost or import a compatible Time Lap replay."],
    ["Archipelago", "Connect to a multiworld and race for checks.", "M9 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M2 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M16 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M10 9l-4 6m8-6 4 6M8 18h8"],
    ["GT Studio", "Customize car colors and share paint codes.", "M3 4h15v6H3z M18 7h3v6h-9v3 M10 16h4v6h-4z"],
    ["Options", "Manage your profile, graphics, sound and controls.", "M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11M8 4h4v4H8zM13 10h4v4h-4zM6 16h4v4H6z"],
    ["Exit", "Save your settings and leave the game.", "M11 3H4v18h7M10 12h12m-5-5 5 5-5 5"]
  ];
  const profiles = window.ScudReduxProfiles;
  const menu = root.getElementById('menu');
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
  function resetIdle() {
    clearTimeout(idle);
    if (!pausedRace && !dialog.open && !profileDialog.open && !window.ScudAP?.client?.isConnected) {
      idle = setTimeout(() => {
        if (visible() && !dialog.open && !profileDialog.open && !window.ScudAP?.client?.isConnected) returnToArcade();
      }, 60000);
    }
  }
  function select(n) {
    index = (n + modes.length) % modes.length;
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
    hide();
    if (pausedRace) void shell.arcade.resume();
    else shell.replayDemo();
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
    shell.phase = 'setup';
    shell.mode = mode;
    shell.fromDemo = !pausedRace;
    $('singlePlayer').click();
    if (mode === 'ap') {
      let tries = 0;
      const showConnection = () => {
        if (shell.phase !== 'setup' || shell.mode !== 'ap') return;
        if (window.ScudAP?.ui) {
          $('scudap-host')?.shadowRoot?.querySelector('nav button[data-tab="conn"]')?.click();
          window.ScudAP.ui.toggle(true);
        } else if (++tries < 40) setTimeout(showConnection, 125);
      };
      showConnection();
    }
  };
  shell.launchFailed = message => {
    shell.arcade.pause();
    shell.openRaceSetup('local');
    $('singleStatus').textContent = message;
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
    if (label === 'GT Studio') {
      if (!shell.studio) return openDialog('GT Studio', 'Garage unavailable. Reload the game and try again.');
      hide(true);
      shell.phase = 'studio';
      host.hidden = false;
      shell.studio.open(source, device => { hints(device); shell.openMenu(); });
      return;
    }
    hide();
    shell.phase = 'setup';
    if (label === 'Multi Player') $('multiplayerPlayer').click();
    else {
      $('settingsBtn').click();
      if (label === 'Options') $('graphicsTab').click();
    }
  }
  const change = root.getElementById('change');
  change.onclick = () => {
    hide();
    shell.phase = 'rom';
    $('changeROM').click();
  };
  back.onclick = returnToArcade;
  root.getElementById('cancel').onclick = () => dialog.close();
  dialog.onclose = resetIdle;
  function exitGame() {
    shell.arcade.save();
    if (window.ScudReduxExit) window.ScudReduxExit.postMessage('exit');
    else window.close();
  }

  const profileDialog = document.createElement('dialog');
  profileDialog.id = 'profiles';
  profileDialog.innerHTML = `<small>LOCAL DRIVER</small><h2>Profiles</h2>
    <label for="profileList">Saved profiles</label><select id="profileList"></select>
    <div id="profileStats"></div><div id="profileBests"></div>
    <label for="profileName">Profile name</label><input id="profileName" maxlength="24" autocomplete="off">
    <p id="profileStatus" role="status" aria-live="polite"></p>
    <div class="profile-actions"><button id="profileUse">SWITCH</button><button id="profileRename">RENAME</button>
    <button id="profileCreate">NEW PROFILE</button><button id="profileDelete">DELETE</button><button id="profileBack">BACK</button></div>`;
  root.append(profileDialog);
  const pid = id => root.getElementById(id);
  let pending = null;
  const profileMsg = message => { pid('profileStatus').textContent = message; };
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
    pid('profileStats').textContent = `Races ${data.attempts} · Finished ${data.finishes} · Wins ${data.wins} · Podiums ${data.podiums} · Laps ${data.laps} · Overtakes ${data.overtakes}`;
    const best = pid('profileBests');
    best.replaceChildren();
    const heading = document.createElement('b'); heading.textContent = 'Personal records'; best.append(heading);
    const rows = Object.values(data.best);
    if (!rows.length) best.append(' · No completed timed races yet.');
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
    profileButton.textContent = profiles.current().name;
    pid('profileList').replaceChildren(...profiles.list().map(p => {
      const o = document.createElement('option'); o.value = p.id; o.textContent = p.name + (p.id === profiles.id ? ' (active)' : ''); return o;
    }));
    pid('profileList').value = selected;
    showProfileData();
  }
  function openProfiles() {
    if (!profiles || profileDialog.open) return;
    clearTimeout(idle);
    refreshProfiles();
    profileDialog.showModal();
    pid('profileList').focus();
  }
  profileButton.onclick = openProfiles;
  pid('profileList').onchange = showProfileData;
  profileDialog.onclose = () => { pending = null; resetIdle(); profileButton.focus(); };
  pid('profileBack').onclick = () => profileDialog.close();
  function perform(fn) {
    try { fn(); } catch (error) { profileMsg(error.message); }
  }
  pid('profileCreate').onclick = () => perform(() => {
    const created = profiles.create(pid('profileName').value);
    refreshProfiles(created.id);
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
      profileMsg('Profile deleted.');
    } catch (error) { profileMsg(error.message); pid('profileDelete').disabled = false; }
  };
  pid('profileName').oninput = () => { pending = null; };
  function profileAction(key) {
    if (key === 'back') { profileDialog.close(); return; }
    const focus = root.activeElement;
    if (key === 'select') {
      if (focus === pid('profileList')) {
        const target = pid('profileList');
        target.selectedIndex = (target.selectedIndex + 1) % target.options.length;
        showProfileData();
      } else if (focus?.tagName === 'BUTTON') focus.click();
      return;
    }
    const nodes = Array.from(profileDialog.querySelectorAll('select, input, button:not(:disabled)'));
    const i = nodes.indexOf(focus);
    nodes[(i + key + nodes.length) % nodes.length]?.focus();
  }
  addEventListener('DOMContentLoaded', () => {
    const header = document.querySelector('#settingsModal .settings-header');
    if (!header || !profiles) return;
    const shortcut = document.createElement('button');
    shortcut.className = 'ui-button ui-secondary';
    shortcut.textContent = 'Profiles';
    const updateShortcut = () => {
      shortcut.disabled = !shell.arcade;
      shortcut.title = shell.arcade ? 'Manage local profiles' : 'Load the ROM to manage profiles';
    };
    shell.profileShortcut = updateShortcut;
    updateShortcut();
    shortcut.onclick = () => {
      if (!shell.arcade) return;
      $('settingsBack').click();
      shell.openMenu();
      openProfiles();
    };
    header.append(shortcut);
  });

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
    if (shell.phase === 'studio') {
      e.stopImmediatePropagation();
      shell.studio.key(e);
      return;
    }
    if (profileDialog.open) {
      e.stopImmediatePropagation();
      if (e.code === 'Escape') { e.preventDefault(); profileDialog.close(); }
      return; // Browser-native form and text editing.
    }
    if (!visible() || e.altKey || e.ctrlKey || e.metaKey) return;
    const key = {ArrowDown:1,ArrowUp:-1,ArrowLeft:-1,ArrowRight:1,Escape:'back',
      Enter:'select',NumpadEnter:'select',Space:'select',F9:'ap',KeyP:'profiles'}[e.code];
    if (!key) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    hints('keyboard');
    if (e.repeat && typeof key !== 'number') return;
    if (key === 'profiles') { if (!dialog.open) openProfiles(); }
    else if (key === 'ap') { if (!dialog.open) { select(5); activate(); } }
    else if (key === 'select' && !dialog.open && [change, back, profileButton].includes(root.activeElement)) root.activeElement.click();
    else action(key);
  }, true);

  function poll() {
    if (!visible()) return;
    const pad = Array.from(navigator.getGamepads?.() || []).find(p => p?.connected);
    const pressed = i => pad?.buttons[i]?.pressed;
    const axis = pad?.axes[1] || 0;
    const key = pressed(3) ? 'profiles' : pressed(0) || pressed(9) ? 'select' : pressed(1) ? 'back' :
      pressed(12) || axis < -.65 ? -1 : pressed(13) || axis > .65 ? 1 : null;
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
    shell.phase = 'menu';
    menu.hidden = host.hidden = false;
    previous = undefined; // Require release of Start before accepting another press.
    hints(source || (matchMedia('(pointer:coarse)').matches ? 'touch' : 'keyboard'));
    change.hidden = pausedRace;
    if (profiles) profileButton.textContent = profiles.current().name;
    back.textContent = pausedRace ? 'RESUME' : 'BACK';
    select(index);
    frame = requestAnimationFrame(poll);
  };
  shell.onResume = () => { shell.fromDemo = false; shell.phase = 'play'; };
  shell.onPause = () => {
    if (window.ScudReduxRace?.launching) { window.ScudReduxRace.cancelLaunch(); shell.autoLaunch = false; }
    if (!shell.demo && shell.arcade) { pausedRace = true; shell.phase = 'setup'; }
  };
  shell.onModes = () => {
    if (shell.phase === 'setup') shell.openMenu();
  };
  shell.backFromSetup = () => {
    if (shell.phase !== 'setup') return false;
    if (!$('singlePlayerPanel').hidden) $('singleBack').click();
    else if (!$('multiplayerEntry').hidden) $('modeBack').click();
    else return false;
    return true;
  };
})();
