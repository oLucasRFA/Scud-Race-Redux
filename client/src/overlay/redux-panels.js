'use strict';
// Redux owns navigation. The arcade retains the original selectors and device drivers.
(() => {
  const shell = window.ScudRedux, host = document.getElementById('redux'), root = host.shadowRoot;
  const panel = document.createElement('section');
  panel.id = 'pit';
  panel.hidden = true;
  panel.innerHTML = `<link rel="stylesheet" href="/ap/redux-panels.css">
    <header><b></b><span></span></header>
    <div class="pit-left"><div id="pitTabs"></div><div class="caption"><strong></strong><p></p></div></div>
    <div class="pit-right"><h2></h2><div id="pitRows"></div><p id="pitTip" role="status"></p></div>
    <footer><button id="pitBack">BACK</button><div id="pitKeys"></div></footer>`;
  root.append(panel);
  const $ = selector => panel.querySelector(selector);
  const list = $('#pitRows');
  const icons = {
    mode:'M5 21V3m0 1 7-1 7 2v10l-7-2-7 1M12 3v10m-7-4 7-1 7 2',
    car:'M3 17v-5l3-6h12l3 6v5H3Zm0-5h18M6 15h2m8 0h2M5 17v2m14-2v2',
    direction:'M3 7h17l-4-4m4 4-4 4M21 17H4l4 4m-4-4 4-4',
    driver:'M3 17V12a9 9 0 0 1 18 0v6H6zM21 11H10l2 4h9',
    paint:'M3 4h15v6H3z M18 7h3v6h-9v3 M10 16h4v6h-4z',
    play:'M7 4l12 8-12 8z',
    link:'M9 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0M2 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0M16 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0M10 9l-4 6m8-6 4 6M8 18h8',
  };
  const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[name]+'"/></svg>';
  let rows=[], cursor=0, source, held, again, frame, back, tabStep, start;
  const connectionOpen = () => shell.apPanel && !!document.getElementById('scudap-host')?.shadowRoot?.querySelector('.panel.open');
  const cycle = (i,d,size) => (i+d+size)%size;
  function hints(device) {
    if (device===source) return;
    source=device;
    const pad=device==='pad' || device==='sony';
    const hint = (key,text) => '<span><kbd>'+key+'</kbd>'+text+'</span>';
    $('#pitKeys').innerHTML = device==='touch' ? '' :
      (tabStep ? hint(pad?'LB / RB':'Q / E','Category') : '') +
      hint(pad?'D-pad':'↑ ↓','Move') + (rows.some(r=>r.adjust) ? hint('← →','Adjust') : '') +
      hint(pad?(device==='sony'?'×':'A'):'Enter','Select') +
      hint(pad?(device==='sony'?'○':'B'):'Esc','Back');
  }
  function leave() {
    cancelAnimationFrame(frame);
    panel.hidden=host.hidden=true;
    host.removeAttribute('data-paused');
    shell.phase='launcher';
  }
  function focus(index) {
    cursor=index;
    for (const [i,row] of rows.entries()) {
      row.node.setAttribute('aria-current',i===index);
      row.node.tabIndex=i===index ? 0 : -1;
    }
    const item=rows[index];
    if (!item) return;
    $('#pitTip').textContent=typeof item.tip==='function' ? item.tip() : item.tip || '';
    item.node.scrollIntoView({block:'nearest'});
  }
  function update() {
    for (const row of rows) {
      const disabled=!!row.disabled?.();
      row.node.setAttribute('aria-disabled',disabled);
      if (!row.value) continue;
      const value=row.value();
      row.node.querySelector('output').textContent=value;
      row.node.setAttribute('aria-label',row.label+', '+value);
      if (row.meter) row.node.style.setProperty('--fill',row.meter()+'%');
    }
    focus(cursor);
  }
  function activate(row,d=1) {
    if (row.disabled?.()) return;
    if (row.adjust) { row.adjust(d); update(); }
    else row.run();
  }
  function draw(items,heading,selected=0) {
    rows=items;
    cursor=selected;
    $('.pit-right h2').textContent=heading;
    list.replaceChildren();
    for (const [i,row] of rows.entries()) {
      const btn=row.node=document.createElement('button');
      btn.className='pit-item'+(row.primary?' primary':'')+(row.meter?' meter':'');
      btn.dataset.control=row.id;
      btn.innerHTML=icon(row.icon)+'<span></span>'+(row.adjust?
        '<i data-step="-1">‹</i><output></output><i data-step="1">›</i>':'<i class="go">›</i>');
      btn.querySelector('span').textContent=row.label;
      btn.onfocus=()=>focus(i);
      btn.onpointermove=e=>{if(e.pointerType==='mouse' && (e.movementX||e.movementY) && cursor!==i) focus(i);};
      btn.onclick=e=>{
        hints(e.pointerType==='touch'?'touch':'keyboard');
        focus(i);
        activate(row,Number(e.target.dataset.step)||1);
      };
      list.append(btn);
    }
    update();
  }
  function open(kind,title,device,goBack) {
    cancelAnimationFrame(frame);
    tabStep=start=held=source=undefined;
    back=goBack;
    shell.phase=kind;
    panel.hidden=host.hidden=false;
    panel.dataset.page=kind;
    $('#pitTabs').replaceChildren();
    $('header b').textContent=title;
    $('header span').textContent=window.ScudReduxProfiles.current().name;
    $('#pitBack').onclick=goBack;
    frame=requestAnimationFrame(poll);
    return device || (matchMedia('(pointer:coarse)').matches?'touch':'keyboard');
  }
  function caption(title,description) {
    $('.caption strong').textContent=title;
    $('.caption p').textContent=description;
  }
  function race(device,error='') {
    const local=shell.mode==='local';
    const rules=shell.arcade.raceRules();
    device=open('race',local?'Single Player':'Archipelago',device,()=>{leave();shell.openMenu();});
    const formats=['Standard','Endurance','Time Lap'];
    const descriptions=['Race the clock and finish ahead of the pack.','Go the distance in a longer arcade race.','Run solo and set a new personal best.'];
    function describe() {
      if (local) caption(formats[rules.raceMode],descriptions[rules.raceMode]);
      else caption('Multiworld','Connect to a room to race for checks.');
    }
    function rule(id,label,name,choices,tip,offset=0) {
      return {id,icon:name,label,tip,value:()=>choices[rules[id]-offset],
        adjust:d=>{rules[id]=cycle(rules[id]-offset,d,choices.length)+offset;describe();}};
    }
    const items=[];
    if (local) items.push(rule('raceMode','Race mode','mode',formats,'Choose the format for this session.'));
    else {
      const connect=()=>{
        const ap=window.ScudAP;
        if (!ap?.ui) { $('#pitTip').textContent='Connecting panel is still loading. Try again.';return; }
        document.getElementById('scudap-host').shadowRoot.querySelector('nav button[data-tab="conn"]').click();
        ap.ui.toggle(true);
      };
      items.push({id:'connection',icon:'link',label:'Connection',run:connect,tip:'Open the Archipelago connection panel.'});
      if (window.ScudAP?.ui) connect();
      else document.addEventListener('reduxapready',()=>{if (shell.phase==='race' && shell.apPanel) connect();},{once:true});
    }
    const direction=rule('reverse','Track direction','direction',['Forward','Reverse'],'Super Beginner always runs forward.');
    if (!local) {
      direction.disabled=()=>window.ScudAP?.game?.reverseAllowed()===false;
      direction.value=()=>direction.disabled()?'Locked':rules.reverse?'Reverse':'Forward';
    }
    items.push(rule('secretCars','Secret cars','car',['Arcade','All tracks'],'Hold Start at car selection to reveal secret cars.'),direction);
    if (local) items.push(
      rule('playerNumber','Player number','driver',Array.from({length:8},(_,i)=>String(i+1)),'Choose the arcade player number, independent of your profile.',1),
      rule('customPaint','Custom paint','paint',['Off','On'],'Use your active GT Studio designs. Turning this off keeps your saves.'));
    start=()=>{
      if (direction.disabled?.()) rules.reverse=0;
      leave();
      shell.phase='starting';
      shell.loading('Starting race…');
      shell.arcade.launch(rules).catch(e=>shell.arcade.error(e));
    };
    items.push({id:'startRace',icon:'play',label:local?'Start race':'Enter arcade',primary:true,run:start,
      tip:local?'Choose the track, car and transmission in the arcade.':'Insert a credit and press Start inside the arcade.'});
    draw(items,'Race settings',items.length-1);
    describe();
    if (error) $('#pitTip').textContent=error;
    hints(device);
  }
  function action(key) {
    if (key==='back') return back();
    if (key==='start' && start) return start();
    if (key==='accept' || key==='start') return activate(rows[cursor]);
    if (key==='next' || key==='prev') return tabStep?.(key==='next'?1:-1);
    if (key==='up' || key==='down') {
      focus(cycle(cursor,key==='down'?1:-1,rows.length));
      rows[cursor].node.focus({preventScroll:true});
    } else if (rows[cursor].adjust) activate(rows[cursor],key==='right'?1:-1);
  }
  addEventListener('keydown',e=>{
    if (panel.hidden || connectionOpen() || root.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey) return;
    const key={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Enter:'accept',
      NumpadEnter:'accept',Space:'accept',Escape:'back',KeyQ:'prev',KeyE:'next'}[e.code];
    if (!key) return;
    e.preventDefault();e.stopImmediatePropagation();
    if (e.repeat && !['left','right','up','down'].includes(key)) return;
    hints('keyboard');
    if (key==='accept' && (root.activeElement===$('#pitBack') || $('#pitTabs').contains(root.activeElement))) root.activeElement.click();
    else action(key);
  },true);
  function poll(time) {
    if (panel.hidden) return;
    frame=requestAnimationFrame(poll);
    const pad=Array.from(navigator.getGamepads?.() || []).find(p=>p?.connected);
    const pressed=n=>pad?.buttons[n]?.pressed;
    const x=pad?.axes[0]||0,y=pad?.axes[1]||0;
    const key=pressed(1)?'back':pressed(9)?'start':pressed(0)?'accept':pressed(4)?'prev':pressed(5)?'next':
      pressed(12)||y<-.65?'up':pressed(13)||y>.65?'down':pressed(14)||x<-.65?'left':pressed(15)||x>.65?'right':null;
    if (connectionOpen()) { held=key; return; }
    const repeat=key===held && ['up','down','left','right'].includes(key) && time>=again;
    if (key && (held===null || repeat)) {
      again=time+(repeat?115:380);
      hints(/sony|dualshock|dualsense|playstation|054c/i.test(pad.id)?'sony':'pad');
      if (root.getElementById('profiles').open) shell.profileAction(key==='accept'?'select':key==='back'?'back':key==='up'?-1:1);
      else action(key);
    }
    held=key;
  }
  shell.panels={race};
})();
