'use strict';
(() => {
  const shell = window.ScudRedux;
  if (!shell) return;
  const host = document.getElementById('redux');
  const root = host.shadowRoot;
  const template = document.createElement('template');
  template.innerHTML = `<link rel="stylesheet" href="/ap/redux-menu.css">
<main id="menu" hidden><header><b>MAIN MENU</b><span><button id="change">CHANGE ROM</button>PLAYER 1</span></header><h1>SCUD RACE<span>REDUX</span></h1><nav aria-label="Main menu"></nav><footer><button id="return">BACK</button><div id=help></div></footer></main>
<dialog><small>MODE PREVIEW</small><h2></h2><article></article><button id="cancel">BACK</button><button id="confirm" hidden>EXIT</button></dialog>`;
  root.append(template.content);
  const modes = [
    ["Single Player", "Set up a race and choose your car.", "M3 17V12a9 9 0 0 1 18 0v6H6z M21 11H10l2 4h9"],
    ["Grand Prix", "One car. Five circuits. Race for the title.", "M7 3h10v6a5 5 0 0 1-10 0z M7 5H3q0 7 5 7 M17 5h4q0 7-5 7 M12 14v6M7 21h10", "Choose one car for the entire championship.\n\n01   Super Beginner\n02   Beginner (Day)\n03   Beginner (Night)\n04   Medium\n05   Expert\n\nSee points and standings after each round."],
    ["Multi Player", "Create or join an online race.", "M2 17v-5l3-6h8l3 6v5zM2 12h14M5 14h1m6 0h1M16 7h3l3 6v4h-3"],
    ["Replays", "Watch your races or import a replay.", "M3 4h18v16H3z M10 8l6 4-6 4z M6 4v16 M18 4v16", "Auto-saved races · Import · Watch · Delete"],
    ["Ghost Battle", "Chase a Time Lap ghost and beat its time.", "M4 21V11a8 8 0 1 1 16 0v10l-4-3-4 3-4-3z M9 10v2m6-2v2", "Race your own ghost or import a compatible Time Lap replay."],
    ["Archipelago", "Connect to a multiworld and race for checks.", "M9 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M2 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M16 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M10 9l-4 6m8-6 4 6M8 18h8"],
    ["GT Studio", "Customize car colors and share paint codes.", "M3 4h15v6H3z M18 7h3v6h-9v3 M10 16h4v6h-4z"],
    ["Options", "Adjust graphics, sound and controls.", "M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11M8 4h4v4H8zM13 10h4v4h-4zM6 16h4v4H6z"],
    ["Exit", "Save your settings and leave the game.", "M11 3H4v18h7M10 12h12m-5-5 5 5-5 5"]
  ];
  const menu = root.getElementById('menu');
  const nav = menu.querySelector('nav');
  const dialog = root.querySelector('dialog');
  const confirm = root.getElementById('confirm');
  const back = root.getElementById('return');
  const $ = id => document.getElementById(id);
  let index = 0, source = '', idle, frame, previous, pausedRace = false;
  const visible = () => shell.phase === 'menu';
  function hints(device) {
    if (device === source) return;
    source = device;
    const keys = {
      keyboard: ['↑ ↓', 'Enter', 'Esc'], pad: ['D-pad', 'A', 'B'],
      sony: ['D-pad', '×', '○'], touch: ['Tap', 'Tap again', 'Back']
    }[device];
    root.getElementById('help').innerHTML = keys.map((key, n) =>
      '<div><kbd>' + key + '</kbd>' + ['Move','Select','Back'][n] + '</div>').join('');
  }
  function resetIdle() {
    clearTimeout(idle);
    if (!pausedRace && !dialog.open && !window.ScudAP?.client?.isConnected) {
      idle = setTimeout(() => {
        if (visible() && !dialog.open && !window.ScudAP?.client?.isConnected) returnToArcade();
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

  function hide() {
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
  function activate() {
    const [label,,, preview] = modes[index];
    if (preview) return openDialog(label, preview);
    if (label === 'Exit') return openDialog(label, 'Close Scud Race Redux?', true);
    hide();
    shell.phase = 'setup';
    if (label === 'Multi Player') $('multiplayerPlayer').click();
    else if (label === 'Single Player' || label === 'Archipelago') {
      shell.fromDemo = !pausedRace;
      $('singlePlayer').click();
      if (label === 'Archipelago') {
        $('scudap-host')?.shadowRoot?.querySelector('nav button[data-tab="conn"]')?.click();
        window.ScudAP?.ui?.toggle(true);
      }
    } else {
      $('settingsBtn').click();
      if (label === 'GT Studio') {
        $('experimentalTab').click();
        const card = document.querySelector('.garage');
        if (card) { card.open = true; card.scrollIntoView({block:'start'}); }
      }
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
  confirm.onclick = () => {
    shell.arcade.save();
    if (window.ScudReduxExit) window.ScudReduxExit.postMessage('exit');
    else window.close();
  };

  function action(key) {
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
    if (!visible() || e.altKey || e.ctrlKey || e.metaKey) return;
    const key = {ArrowDown:1,ArrowUp:-1,ArrowLeft:-1,ArrowRight:1,Escape:'back',
      Enter:'select',NumpadEnter:'select',Space:'select',F9:'ap'}[e.code];
    if (!key) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    hints('keyboard');
    if (e.repeat && typeof key !== 'number') return;
    if (key === 'ap') { if (!dialog.open) { select(5); activate(); } }
    else if (key === 'select' && !dialog.open && [change, back].includes(root.activeElement)) root.activeElement.click();
    else action(key);
  }, true);

  function poll() {
    if (!visible()) return;
    const pad = Array.from(navigator.getGamepads?.() || []).find(p => p?.connected);
    const pressed = i => pad?.buttons[i]?.pressed;
    const axis = pad?.axes[1] || 0;
    const key = pressed(0) || pressed(9) ? 'select' : pressed(1) ? 'back' :
      pressed(12) || axis < -.65 ? -1 : pressed(13) || axis > .65 ? 1 : null;
    if (key && previous === null) {
      hints(/sony|dualshock|dualsense|playstation|054c/i.test(pad.id) ? 'sony' : 'pad');
      action(key);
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
    back.textContent = pausedRace ? 'RESUME' : 'BACK';
    select(index);
    frame = requestAnimationFrame(poll);
  };
  shell.onResume = () => { shell.fromDemo = false; shell.phase = 'play'; };
  shell.onPause = () => {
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
