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
    globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2C6 7 6 17 12 22C18 17 18 7 12 2Z',
    split:'M2 4h20v16H2zM12 4v16M5 12h4m-2-2v4m8-1h.1m3-2h.1',
    screen:'M3 4h18v13H3zM12 17v3m-5 0h10',
    scale:'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6M9 9h6v6H9z',
    tune:'M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11M8 4h4v4H8zM13 10h4v4h-4zM6 16h4v4H6z',
    sound:'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q6 7 0 14',
    pad:'M8 6h8q4 0 5 6l1 6q-1 4-7-3H9q-6 7-7 3l1-6q1-6 5-6zM6 11h4M8 9v4m7-2h.1m2.8-2h.1',
    mode:'M5 21V3m0 1 7-1 7 2v10l-7-2-7 1M12 3v10m-7-4 7-1 7 2',
    car:'M3 17v-5l3-6h12l3 6v5H3Zm0-5h18M6 15h2m8 0h2M5 17v2m14-2v2',
    direction:'M3 7h17l-4-4m4 4-4 4M21 17H4l4 4m-4-4 4-4',
    storage:'M4 4h16v6H4zM4 14h16v6H4zM7 7h1M7 17h1',
    driver:'M3 17V12a9 9 0 0 1 18 0v6H6zM21 11H10l2 4h9',
    paint:'M3 4h15v6H3z M18 7h3v6h-9v3 M10 16h4v6h-4z',
    exit:'M11 3H4v18h7M10 12h12m-5-5 5 5-5 5',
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
      (row.range || row.node).tabIndex=i===index ? 0 : -1;
    }
    const item=rows[index];
    if (!item) return;
    $('#pitTip').textContent=typeof item.tip==='function' ? item.tip() : item.tip || '';
    const top=item.node.offsetTop-list.offsetTop;
    if (top<list.scrollTop) list.scrollTop=top;
    else if (top+item.node.offsetHeight>list.scrollTop+list.clientHeight) list.scrollTop=top+item.node.offsetHeight-list.clientHeight;
  }
  function update() {
    for (const row of rows) {
      const disabled=!!row.disabled?.();
      row.node.setAttribute('aria-disabled',disabled);
      if (row.status) row.node.querySelector('.go').textContent=row.status();
      if (!row.value) continue;
      const value=row.value();
      row.node.querySelector('output').textContent=value;
      row.node.setAttribute('aria-label',row.label+', '+value);
      if (row.range) {
        row.range.value=row.read();
        row.range.setAttribute('aria-valuetext',value);
      }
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
    list.classList.remove('changing-limit');
    rows=items;
    cursor=selected;
    $('.pit-right h2').textContent=heading;
    list.replaceChildren();
    for (const [i,row] of rows.entries()) {
      const btn=row.node=document.createElement(row.range?'div':'button');
      btn.className='pit-item'+(row.primary?' primary':'')+(row.meter?' meter':'');
      btn.dataset.control=row.id;
      if (row.range) {
        btn.classList.add('rate');
        btn.append(row.range,document.createElement('output'));
        row.range.onfocus=()=>focus(i);
        row.range.onpointerdown=()=>focus(i);
        list.append(btn);
        continue;
      }
      btn.innerHTML=icon(row.icon)+'<span></span>'+(row.adjust?
        '<i data-step="-1">‹</i><output></output><i data-step="1">›</i>':'<i class="go">›</i>');
      btn.querySelector('span').textContent=row.label;
      if (row.badge) btn.querySelector('.go').textContent=row.badge;
      btn.onfocus=()=>focus(i);
      btn.onpointermove=e=>{if(e.pointerType==='mouse' && (e.movementX||e.movementY) && cursor!==i) focus(i);};
      btn.onclick=e=>{
        hints(e.pointerType==='touch'?'touch':'keyboard');
        focus(i);
        if (!row.disabled?.()) shell.arcade?.menuSound?.(row.adjust?'move':'confirm');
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
    $('#pitBack').onclick=()=>{shell.arcade?.menuSound?.('back');goBack();};
    frame=requestAnimationFrame(poll);
    return device || (matchMedia('(pointer:coarse)').matches?'touch':'keyboard');
  }
  function caption(title,description) {
    $('.caption strong').textContent=title;
    $('.caption p').textContent=description;
  }
  // A cabinet restart clears the document between selecting a mode and
  // entering the lobby. Keep the transport scoped to this window.
  if (window.scudLan) {
    const byId=id=>document.getElementById(id);
    let timer,revision=0,board;
    const lan=shell.lan={
      get active(){return sessionStorage.getItem('redux-lan')==='1';},
      select(local){
        if (local!==this.active) {
          byId('joinCode').value='';
          byId('joinCode').dispatchEvent(new Event('input'));
        }
        if(local) sessionStorage.setItem('redux-lan','1');
        else sessionStorage.removeItem('redux-lan');
      },
      view(name){
        clearTimeout(timer);
        const current=++revision;
        const local=this.active;
        const entry=byId('multiplayerEntry');
        if (!board) {
          board=document.createElement('section');
          board.id='lanRooms';
          board.innerHTML='<header><h3>Nearby rooms</h3><span role="status"></span><button class="ui-button" type="button">Refresh</button></header><div></div>';
          entry.querySelector('.discovery-layout').after(board);
        }
        byId('menuDialog').classList.toggle('local-network',local);
        board.hidden=!local || name!=='entry';
        byId('entryTitle').textContent=local?'Local Network':'Online lobby';
        byId('createRoomLabel').textContent=local?'Create LAN room':'Create private room';
        byId('createVisibilityHint').textContent=local?'Visible to nearby drivers. You approve each request.':'Invite friends, approve drivers and set the race rules.';
        byId('joinCode').placeholder=local?'Room code':'Paste link or room code';
        if (board.hidden) return;
        const status=board.querySelector('span'), refresh=board.querySelector('button'), list=board.querySelector('div');
        list.replaceChildren();
        async function scan(){
          clearTimeout(timer);
          refresh.disabled=true;
          status.textContent='Searching…';
          try {
            const rooms=await window.scudLan.request('browse');
            if(current!==revision) return;
            status.textContent=rooms.length?rooms.length+' found':'No rooms found on this network.';
            const keep=new Set(rooms.map(r=>r.code));
            for(const row of Array.from(list.children)) if(!keep.has(row.dataset.code)) row.remove();
            for(const r of rooms) {
              let row=Array.from(list.children).find(b=>b.dataset.code===r.code);
              if(!row) {
                row=document.createElement('button');
                row.className='ui-button';
                row.dataset.code=r.code;
                row.innerHTML='<strong></strong><span></span><b>Join ›</b>';
                row.onclick=()=>{
                  byId('joinCode').value=r.code;
                  byId('joinCode').dispatchEvent(new Event('input'));
                  byId('joinRoom').click();
                };
                list.append(row);
              }
              row.querySelector('strong').textContent=r.name;
              row.querySelector('span').textContent=r.code+' · '+r.players+' / 8';
            }
          } catch {
            if(current===revision) status.textContent='Discovery failed. Check your network and firewall.';
          } finally {
            if(current===revision) { refresh.disabled=false; timer=setTimeout(scan,4000); }
          }
        }
        refresh.onclick=scan;
        void scan();
      }
    };
  }
  function multiplayer(device) {
    device=open('multiplayer','Multi Player',device,()=>{leave();shell.openMenu();});
    caption('Race together','Challenge up to seven other drivers in a linked race.');
    async function connect(local) {
      shell.lan?.select(local);
      leave();
      try {
        await window.ScudReplayStorage.choose();
        shell.phase='setup';
        document.getElementById('multiplayerPlayer').click();
      } catch (error) {
        multiplayer(device);
        $('#pitTip').textContent=error.message;
      }
    }
    const preview={badge:'Coming soon',disabled:()=>true};
    draw([
      {id:'online',icon:'globe',label:'Online',tip:'Host a private race or join with a room code or invitation link.',run:()=>connect(false)},
      shell.lan ? {id:'lan',icon:'link',label:'Local Network',tip:'Find or host a race on the same network. No internet required.',run:()=>connect(true)} :
      {...preview,id:'lan',icon:'link',label:'Local Network',tip:'Local rooms are available in the desktop edition.'},
      {id:'split',icon:'split',label:'Split Screen',tip:'Race with 2–4 drivers. Press Start on each controller to join.',run:()=>{
        leave();
        shell.split.open(device);
      }}
    ],'Select mode');
    rows[0].node.focus({preventScroll:true});
    hints(device);
  }
  function multiworld(device,error,arcade=false) {
    const connected=()=>!!window.ScudAP?.client?.isConnected;
    const reverse=()=>connected() && !!window.ScudAP.game?.reverseAllowed();
    const rules=shell.arcade.raceRules();
    if (!reverse()) rules.reverse=0;
    device=open('race','Archipelago',device,()=>{
      if (arcade) return multiworld(device,'');
      leave();shell.openMenu();
    });
    const screen=(id,icon,label,tab,tip)=>({id,icon,label,tip,run:()=>{
      if (!window.ScudAP?.ui) return $('#pitTip').textContent='Please wait for Archipelago.';
      window.ScudAP.ui.setup(tab,label);
    }});
    const warning='⚠ Not connected';
    if (!arcade) {
      caption('Multiworld','Connect to your room or create a player file for a new seed.');
      draw([
        screen('connection','link','Connection','conn','Enter your server, slot name and password.'),
        screen('yaml','tune','Generate YAML','yaml','Choose a goal and export your player file.'),
        {id:'enterArcade',icon:'play',label:'Enter Arcade',primary:true,disabled:()=>!connected(),
          status:()=>connected()?'›':warning,tip:()=>connected()?'Review your unlocks and race settings.':'Connect to Archipelago first.',
          run:()=>multiworld(device,'',true)}
      ],'Archipelago');
    } else {
      caption('Arcade','Review your inventory and set up the race HUD.');
      const blocked=()=>!connected() || (!!rules.reverse && !reverse());
      start=()=>{
        if (blocked()) return update();
        leave();
        shell.phase='starting';
        shell.loading();
        shell.arcade.launch(rules).catch(e=>shell.arcade.error(e));
      };
      draw([
        screen('inventory','car','Inventory','items','Check available courses, cars and transmissions.'),
        {id:'reverse',icon:'direction',label:'Direction',value:()=>rules.reverse?'Reverse':reverse()?'Normal':'Normal · 🔒',
          disabled:()=>!reverse() && !rules.reverse,adjust:()=>{rules.reverse=rules.reverse?0:Number(reverse());},
          tip:()=>reverse()?'Super Beginner always runs forward.':'Reverse is locked. Normal direction is available.'},
        screen('hud','tune','Configure HUD','hud','Choose your race widgets, colors and layout.'),
        {id:'startRace',icon:'play',label:'Start Game',primary:true,disabled:blocked,run:start,
          status:()=>!connected()?warning:blocked()?'🔒 Reverse':'›',tip:'Select your course, car and transmission in the arcade.'}
      ],'Race settings',3);
    }
    if (error) $('#pitTip').textContent=error;
    hints(device);
  }
  function race(device,error='') {
    if (shell.mode==='ap') return multiworld(device,error);
    const rules=shell.arcade.raceRules();
    device=open('race','Single Player',device,()=>{leave();shell.openMenu();});
    const formats=['Standard','Endurance','Time Lap'];
    const descriptions=['Race the clock and finish ahead of the pack.','Go the distance in a longer arcade race.','Run solo and set a new personal best.'];
    function describe() {
      caption(formats[rules.raceMode],descriptions[rules.raceMode]);

    }
    function rule(id,label,name,choices,tip,offset=0) {
      return {id,icon:name,label,tip,value:()=>choices[rules[id]-offset],
        adjust:d=>{rules[id]=cycle(rules[id]-offset,d,choices.length)+offset;describe();}};
    }
    const items=[];
    items.push(rule('raceMode','Race mode','mode',formats,'Choose the format for this session.'));
    const direction=rule('reverse','Track direction','direction',['Forward','Reverse'],'Super Beginner always runs forward.');
    items.push(rule('secretCars','Secret cars','car',['Arcade','All tracks'],'Hold Start at car selection to reveal secret cars.'),direction);
    items.push(
      rule('playerNumber','Player number','driver',Array.from({length:8},(_,i)=>String(i+1)),'Choose the arcade player number, independent of your profile.',1),
      rule('customPaint','Custom paint','paint',['Off','On'],'Use your active GT Studio designs. Turning this off keeps your saves.'));
    start=()=>{
      leave();
      shell.phase='starting';
      shell.loading();
      shell.arcade.launch(rules).catch(e=>shell.arcade.error(e));
    };
    items.push({id:'startRace',icon:'play',label:'Start race',primary:true,run:start,
      tip:'Choose the track, car and transmission in the arcade.'});
    draw(items,'Race settings',items.length-1);
    describe();
    if (error) $('#pitTip').textContent=error;
    hints(device);
  }
  function pause(device,selected=0) {
    function resume() {
      leave();
      void shell.arcade.resume();
    }
    device=open('pause','Single Player',device,resume);
    host.dataset.paused='';
    start=resume;
    draw([
      {id:'continue',icon:'play',label:'Continue',run:resume},
      {id:'options',icon:'tune',label:'Options',run:()=>options(source,true)},
      {id:'quit',icon:'exit',label:'Exit to Menu',tip:'Leave this race and return to the main menu.',run:()=>{
        leave();
        shell.phase='starting';
        shell.loading();
        void shell.arcade.restartProfile();
      }}
    ],'Paused',selected);
    hints(device);
    rows[selected].node.focus({preventScroll:true});
  }
  // The port remains the single source of truth for preferences, bindings
  // and renderer updates. Route each adjustment through its normal events.
  let bindingDown;
  shell.bindingBack=(pad,capturing)=>{
    const down=!!pad?.buttons[1]?.pressed;
    if (down && bindingDown===false && !capturing) shell.back();
    bindingDown=down;
  };
  function options(device,fromPause=false,tab=0,selected=0,returnToLobby) {
    const element=id=>document.getElementById(id);
    const by=selector=>document.querySelector(selector);
    const classic=()=>element('displayClassic').checked;
    const done=()=>{ leave(); if (returnToLobby) returnToLobby(); else if (fromPause) pause(source,1); else shell.openMenu(); };
    device=open('options','Options',device,done);
    const settings=(id,label,tip,ctrl,read,step,disabled)=>({
      id,label,tip,icon:'tune',value:read,adjust:step,disabled:()=>ctrl.disabled || disabled?.()
    });
    function toggle(id,label,tip,ctrl=element(id),disabled) {
      return settings(id,label,tip,ctrl,()=>ctrl.checked?'On':'Off',()=>ctrl.click(),disabled);
    }
    function radio(id,label,names,tip,disabled) {
      const inputs=Array.from(document.getElementsByName(id));
      const index=()=>inputs.findIndex(i=>i.checked);
      return settings(id,label,tip,inputs[0],()=>names[index()],d=>inputs[cycle(index(),d,inputs.length)].click(),disabled);
    }
    function choice(id,label,tip,ctrl,disabled) {
      return settings(id,label,tip,ctrl,()=>ctrl.selectedOptions[0].text.split(' (')[0],d=>{
        ctrl.selectedIndex=cycle(ctrl.selectedIndex,d,ctrl.options.length);
        ctrl.dispatchEvent(new Event('change',{bubbles:true}));
      },disabled);
    }
    function slider(id,label,tip,ctrl=element(id),disabled) {
      const row=settings(id,label,tip,ctrl,()=>ctrl.value+'%',d=>{
        ctrl.stepUp(d);
        ctrl.dispatchEvent(new Event('input',{bubbles:true}));
        ctrl.dispatchEvent(new Event('change',{bubbles:true}));
      },disabled);
      row.meter=()=>100*(Number(ctrl.value)-Number(ctrl.min))/(Number(ctrl.max)-Number(ctrl.min));
      return row;
    }
    function detail(id,label,tip,icon='pad') {
      return {id,icon,label,tip,run:()=>{
        leave();
        shell.phase='bindings';
        bindingDown=undefined;
        shell.returnBindings=()=>options(source,fromPause,tab,cursor,returnToLobby);
        element('settingsTitle').textContent=label;
        element('settingsBtn').click();
        element(id+'Tab').click();
        element('settingsBack').focus({preventScroll:true});
      }};
    }
    const performance=element('racePerformance');
    const limit=shell.fpsLimit;
    const motion=radio('displayMotion','FPS Limit',['Original','Custom'],
      'Original uses the arcade rate (57.5 FPS). Custom interpolates frames without changing race speed.');
    const switchMode=motion.adjust;
    motion.adjust=d=>{
      switchMode(d);
      show(0,cursor);
      list.classList.add('changing-limit');
    };
    const range=document.createElement('input');
    range.type='range';
    range.min=limit.min;
    range.max=limit.unlocked;
    range.setAttribute('aria-label','Custom FPS limit');
    range.oninput=()=>{limit.value=range.valueAsNumber;update();};
    const rate={id:'fpsLimit',label:'Frame rate',range,read:()=>limit.value,
      tip:'30–240 FPS. Unlocked removes the cap. Your display and GPU determine the maximum.',
      value:()=>limit.value===limit.unlocked?'Unlocked':limit.value+' FPS',
      adjust:d=>{limit.value+=d;}};
    const graphics=[
      radio('displayMode','Display',['4:3','16:9'],'Choose the original 4:3 picture or widescreen.'),
      radio('renderScale','Render scale',['50%','75%','100%'],'Lower the 3D resolution to reduce GPU load in 16:9 mode.',classic),
      motion,rate
    ];
    if (performance) graphics.push(
      toggle('racePerformance','Adaptive racing','Adjust 3D detail during races while keeping the HUD sharp. Dynamic resolution takes priority.'),
      choice('raceProfile','Race profile',()=>element('raceThermal').textContent || 'Automatic adjusts the pixel budget to the heat reported by Android.',
        element('raceProfile'),()=>classic() || !performance.checked));
    const sound=element('soundBtn');
    const pages=[
      ['Graphics','screen',graphics],
      ['Resolution','scale',[
        toggle('dynamic','Dynamic resolution','Vary internal resolution with frame rate in 16:9 mode.',by('[data-drs]'),classic),
        slider('floor','Minimum scale','Also sets the fixed scale when Manual override is on.',by('[data-floor]'),classic),
        toggle('fixed','Manual override','Lock internal resolution to your minimum scale.',by('[data-drs-test]'),classic),
        choice('energy','Energy saving','Balanced limits resolution to 75%. Cool limits it to 60%.',by('[data-energy]'),classic),
        detail('experimental','Advanced settings','Inspect renderer diagnostics.','tune')
      ]],
      ['Sound','sound',[
        settings('mute','Mute sound','Silence all audio without changing your mix.',sound,
          ()=>sound.getAttribute('aria-pressed')==='true'?'On':'Off',()=>sound.click()),
        slider('volumeIntensity','Game volume','Arcade music, engines and effects.'),
        {id:'remasteredMusic',icon:'sound',label:'Remastered Music',
          value:()=>shell.music.enabled?'On':'Off',adjust:()=>shell.music.toggle(),
          tip:'Play numbered tracks from Music or imported MP3s. Missing tracks use arcade audio.'},
        {id:'importMusic',icon:'sound',label:'Import MP3s',
          tip:'Select local tracks numbered 01 to 10. Missing tracks use arcade audio.',
          run:()=>shell.music.importMusic(message=>{
            if (rows[cursor]?.id==='importMusic') { update(); $('#pitTip').textContent=message; }
          })},
        slider('uiVolumeIntensity','Interface volume','Menu music, effects, lobby chat and ready signals.'),
        {id:'preview',label:'Test sound',icon:'play',tip:'Play a sample at the current interface volume.',run:()=>element('previewUISound').click()}
      ]],
      ['Controls','pad',[
        detail('controller','Controller setup','Configure bindings, axes, steering and motion controls.'),
        detail('input',performance?'Touch & keyboard':'Keyboard setup','Edit the layout and assign driving controls.','tune'),
        detail('wheel','Racing wheel','Detect your wheel, map pedals and steering, calibrate axes and set force feedback.'),
        toggle('settingsVibrationEnabled','Vibration','Enable controller feedback.'),
        slider('rumbleIntensity','Intensity','Set the strength of impacts and road feedback.'),
        slider('joystickDeadzone','Stick dead zone','Ignore small movements near the center.'),
        slider('joystickSensitivity','Sensitivity','Set steering response for the analog stick.')
      ]]
    ];
    if (shell.mode==='ap' && element('raceHaptics')) pages[3][2].splice(5,0,
      toggle('raceHaptics','Race haptics','Vibrate the device on Archipelago race events.'));
    let fileBusy=false;
    function driverAction(op,label,tip,icon) {
      return {id:'driver-'+op,label,tip,icon,disabled:()=>fileBusy,async run(){
        if (fileBusy) return;
        fileBusy=true;
        const profiles=window.ScudReduxProfiles;
        let message='';
        try {
          const result=await window.reduxDriverFiles.request(op,op==='export'?profiles.exportDriver():undefined);
          if (!result) return;
          if (op==='import') message='Imported '+profiles.importDriver(result).name+'. Select it in Local profiles.';
          else message=op==='folder'?'Opened local data. Driver exports default to Profiles.':op==='backups'?'Opened profile backups.':'Profile exported.';
        } catch {
          message=op==='import'?'Import failed. Check the file and available storage.':'Could not access the selected folder or file.';
        } finally {
          fileBusy=false;
          if (rows[cursor]?.id==='driver-'+op && message) $('#pitTip').textContent=message;
        }
      }};
    }
    if (!fromPause && !returnToLobby) pages.push(['Driver','driver',[
      {id:'profiles',label:'Local profiles',icon:'driver',tip:'Switch drivers, rename a profile or review your records.',run:shell.openProfiles},
      ...(window.reduxDriverFiles ? [
        driverAction('export','Export profile','Save the active driver, records, GT Studio designs and preferences as JSON.','driver'),
        driverAction('import','Import profile','Add a saved driver without replacing an existing profile.','driver'),
        driverAction('folder','Open local data folder','Open the game data folder in File Explorer.','tune')
      ]:[])
    ]]);
    let usage,storageBusy=false,storageRows;
    const desktop=window.reduxDriverFiles;
    const drivers=window.ScudReduxProfiles;
    function bytes(n) {
      if (!n) return '0 B';
      const i=Math.min(3,Math.floor(Math.log(n)/Math.log(1024)));
      return (n/1024**i).toFixed(i?1:0)+' '+['B','KiB','MiB','GiB'][i];
    }
    const amount=(...keys)=>usage?bytes(keys.reduce((sum,k)=>sum+usage.bytes[k],0)):'…';
    async function refreshStorage(op='usage') {
      if (storageBusy) return;
      storageBusy=true;
      let message='';
      try {
        if (op==='backup') {
          const count=await drivers.backupAll();
          message=drivers.backupError?'Backup incomplete. Check disk space and permissions.':
            count?'Saved '+count+' changed profile(s).':'All driver backups are current.';
        }
        usage=await desktop.request(op==='schedule'?'schedule':'usage',op==='schedule'?!usage.pending:undefined);
        if (op==='schedule') message=usage.pending?'Cleanup scheduled. Close and reopen the game to apply it.':'No cleanup scheduled.';
      } catch { message='Storage unavailable. Check folder permissions.'; }
      finally {
        storageBusy=false;
        if (rows===storageRows && !panel.hidden) {
          update();
          if (message) $('#pitTip').textContent=message;
        }
      }
    }
    if (desktop && !fromPause && !returnToLobby) {
      const usageRow=(label,icon,tip,...keys)=>({id:'usage-'+keys[0],label,icon,tip,
        status:()=>amount(...keys),run:()=>refreshStorage()});
      storageRows=[
        usageRow('Profiles & databases','driver',()=>usage?'Profiles '+amount('Profiles')+' · Garage '+amount('Garage')+' · Local databases '+amount('Databases'):'Measuring…','Profiles','Garage','Databases'),
        usageRow('Replays & media','car',()=>usage?'Replays '+amount('Replays')+' · Music '+amount('Music')+' · ROM '+amount('ROM'):'Measuring…','Replays','Music','ROM'),
        usageRow('Settings & logs','tune','Includes Archipelago mappings. Select any size to refresh.','Settings','Logs','Archipelago'),
        {id:'clearCaches',label:'Clear caches',icon:'tune',disabled:()=>storageBusy||!usage,
          status:()=>usage?.pending?'Cancel cleanup':amount('Cache'),run:()=>refreshStorage('schedule'),
          tip:()=>usage?.pending?'Scheduled for next launch. Select again to cancel.':'Clear generated web, code and GPU caches on the next launch.'},
        {id:'backupAll',label:'Back up profiles',icon:'driver',disabled:()=>storageBusy,
          tip:'Automatic backups keep five versions per driver. Select to save changes now.',run:()=>refreshStorage('backup')},
        driverAction('backups','Open backups','Use Driver → Import profile to restore a snapshot as a new driver.','driver'),
        driverAction('folder','Open local data folder','Browse organized game data in File Explorer.','tune')
      ];
      pages.push(['Storage','storage',storageRows]);
    }
    function show(n,index=0) {
      tab=n;
      const [title,,items]=pages[n];
      for (const [i,b] of Array.from($('#pitTabs').children).entries()) b.setAttribute('aria-pressed',i===n);
      const custom=by('[name="displayMotion"]:checked').value==='smooth';
      draw(items===storageRows?items:items.filter(item=>item!==rate || custom),title,index);
      if (items===storageRows) void refreshStorage();
      (rows[index].range || rows[index].node).focus({preventScroll:true});
      const last=source;
      source=null;
      hints(last||device);
    }
    for (const [i,[title,name]] of pages.entries()) {
      const b=document.createElement('button');
      b.innerHTML=icon(name)+title;
      b.dataset.category=name;
      b.onclick=e=>{hints(e.pointerType==='touch'?'touch':'keyboard');shell.arcade?.menuSound?.('move');show(i);};
      $('#pitTabs').append(b);
    }
    tabStep=d=>show(cycle(tab,d,pages.length));
    show(tab,selected);
  }
  function action(key) {
    shell.arcade?.menuSound?.(key==='back'?'back':key==='accept'||key==='start'?'confirm':'move');
    if (key==='back') return back();
    if (key==='start' && start) return start();
    if (key==='accept' || key==='start') return activate(rows[cursor]);
    if (key==='next' || key==='prev') return tabStep?.(key==='next'?1:-1);
    if (key==='up' || key==='down') {
      focus(cycle(cursor,key==='down'?1:-1,rows.length));
      (rows[cursor].range || rows[cursor].node).focus({preventScroll:true});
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
    const pad=shell.menuPad();
    const pressed=n=>pad?.buttons[n]?.pressed;
    const x=pad?.axes[0]||0,y=pad?.axes[1]||0;
    const key=pressed(1)?'back':pressed(9)?'start':pressed(0)?'accept':pressed(4)?'prev':pressed(5)?'next':
      pressed(12)||y<-.65?'up':pressed(13)||y>.65?'down':pressed(14)||x<-.65?'left':pressed(15)||x>.65?'right':null;
    const repeat=key===held && ['up','down','left','right'].includes(key) && time>=again;
    if (connectionOpen()) {
      if (key && (held===null || repeat)) {
        again=time+(repeat?115:380);
        window.ScudAP.ui.setupAction(key);
      }
      held=key;
      return;
    }
    if (key && (held===null || repeat)) {
      again=time+(repeat?115:380);
      hints(/sony|dualshock|dualsense|playstation|054c/i.test(pad.id)?'sony':'pad');
      if (root.getElementById('profiles').open) shell.profileAction(key==='accept'||key==='start'?'select':key==='up'?-1:key==='down'?1:key);
      else action(key);
    }
    held=key;
  }
  for (const event of ['reduxapclosed','reduxapchange','reduxapready']) document.addEventListener(event,()=>{
    if (shell.phase==='race' && shell.apPanel) update();
  });
  root.getElementById('profiles').addEventListener('close',()=>{
    if (shell.phase==='options') $('header span').textContent=window.ScudReduxProfiles.current().name;
  });
  shell.panels={multiplayer,race,options,pause};
})();
