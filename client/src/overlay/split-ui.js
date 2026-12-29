'use strict';
(() => {
  const shell=window.ScudRedux,split=window.ScudSplit,profiles=window.ScudReduxProfiles;
  const host=document.getElementById('redux'),root=host.shadowRoot;
  const page=document.createElement('section');
  page.id='split';
  page.hidden=true;
  page.innerHTML='<link rel="stylesheet" href="/ap/split.css">'+
    '<header><b>SPLIT SCREEN</b><span></span></header>'+
    '<div class="sp-setup"><div class="sp-join"><small>LOCAL MULTIPLAYER</small>'+
    '<h2>Join the grid</h2><p>Press <kbd>START</kbd> on each controller.<br>Press Enter to join with the keyboard.</p>'+
    '<div class="sp-list"></div><strong></strong></div>'+
    '<div class="sp-select"><div class="sp-map"></div><div class="sp-switch">'+
    '<button aria-label="Previous layout">‹</button><b></b><button aria-label="Next layout">›</button></div>'+
    '<button class="sp-confirm">Choose profiles ›</button></div></div>'+
    '<div class="sp-grid"></div><footer><button>BACK</button><span></span></footer>';
  root.append(page);
  const $=selector=>page.querySelector(selector);
  const grid=$('.sp-grid'),setup=$('.sp-setup'),map=$('.sp-map');
  const colors=['#59cfff','#ff9961','#75edaa','#d7a0ff'];
  const keys=new Set(),held=new Map(),screens=[];
  let game,source,frame,displays=[],session,exiting=false,exitAt=0;
  let online;
  const name=s=>game.choices(s).find(p=>p.id===s.profile)?.name;
  const device=s=>s.kind==='keyboard'?'Keyboard':(s.kind==='sony'?'PlayStation ':'Pad ')+(s.device+1);
  function help(s) {
    const [accept,back,rotate]=s.kind==='keyboard'?['Enter','Esc','Q E']:s.kind==='sony'?['×','○','L1 R1']:['A','B','LB RB'];
    return '<kbd>↕</kbd> Move <kbd>‹ ›</kbd> Change <kbd>'+accept+'</kbd> Select '+
      (s.view==='studio'?'<kbd>'+rotate+'</kbd> Rotate ':'')+'<kbd>'+back+'</kbd> Layout';
  }
  function clearPanels() {
    for(const s of game.seats) {
      s.editor?.destroy();
      s.editor=null;
      s.panel=null;
    }
    window.ScudStudioRenderer?.clearCache();
    grid.replaceChildren();
    for(const w of screens.splice(0)) if(!w.closed) w.close();
  }
  function drawLayout(message='') {
    const n=game.seats.length,layout=game.layout();
    page.className='';
    setup.hidden=false;grid.hidden=true;
    $('header span').textContent='01 / LAYOUT';
    const primary=game.seats[0]?.kind;
    const [accept,leave]=primary==='keyboard'?['Enter','X']:primary==='sony'?['×','□']:['A','X'];
    $('footer span').textContent=n?'P1   ‹ ›   Layout     •     '+accept+'   Continue     •     '+leave+'   Leave':'2–4 drivers   •   Start to join';
    $('.sp-join strong').textContent=message||n+' / 4 joined   •   '+(n<2?'Minimum 2 drivers':'P1 chooses the layout');
    const list=$('.sp-list');
    list.replaceChildren();
    for(let i=0;i<4;i++) {
      const s=game.seats[i],line=document.createElement('div');
      line.style.setProperty('--driver',colors[i]);
      line.innerHTML='<b>P'+(i+1)+'</b><span></span><small></small>';
      line.children[1].textContent=s?device(s):'Open slot';
      line.lastChild.textContent=s?'JOINED':'START';
      line.classList.toggle('empty',!s);
      list.append(line);
    }
    const areas=layout?.areas||'"p0 p1" "p2 p3"';
    map.style.gridTemplateAreas=areas;
    map.classList.toggle('multi',!!layout?.multi);
    map.replaceChildren();
    for(let i=0;i<4;i++) {
      const area='p'+i;
      if(!areas.includes(area)&&!(i===3&&areas.includes('tv'))) continue;
      const cell=document.createElement('div');
      cell.style.gridArea=areas.includes(area)?area:'tv';
      cell.style.setProperty('--driver',colors[i]);
      cell.classList.toggle('empty',i>=n);
      cell.textContent=i<n?'P'+(i+1):layout?'LIVE TV':'+';
      if(layout?.multi) {
        if(i>=n)continue;
        const label=document.createElement('small');
        label.textContent=displays[i].name;
        cell.append(label);
      }
      map.append(cell);
    }
    $('.sp-switch b').textContent=layout?.name||'Waiting for drivers';
    for(const b of page.querySelectorAll('.sp-switch button')) b.disabled=game.options().length<2;
    $('.sp-confirm').disabled=!layout;
  }
  function layout(message) {
    clearPanels();
    game.reset();
    drawLayout(message);
  }
  function close() {
    clearPanels();
    cancelAnimationFrame(frame);
    page.hidden=host.hidden=true;
    game=null;
    shell.panels.multiplayer(source);
  }
  function newPanel(s,i) {
    const panel=s.panel=document.createElement('section');
    panel.className='sp-seat';
    panel.style.gridArea='p'+i;
    panel.style.setProperty('--driver',colors[i]);
    panel.innerHTML='<div class="sp-name"><b>P'+(i+1)+'</b><span></span><small></small></div>'+
      '<div class="sp-body"><div class="sp-rows"></div></div><div class="sp-hints"></div>';
    panel.querySelector('small').textContent=device(s);
    if(i&&game.layout().multi) {
      const w=window.open('about:blank','redux-display-'+displays[i].id);
      if(!w) throw Error('Display unavailable. Choose another layout.');
      screens.push(w);
      const doc=w.document;
      doc.title='Scud Race Redux • P'+(i+1);
      const css=doc.createElement('link');
      css.rel='stylesheet';css.href=location.origin+'/ap/split.css';
      doc.head.append(css);
      doc.body.style='background:#04132c;margin:0;color:white';
      panel.classList.add('sp-external');
      doc.body.append(panel);
    } else grid.append(panel);
    drawSeat(s);
  }
  function confirm() {
    if(!game.confirm()) return;
    setup.hidden=true;grid.hidden=false;
    $('header span').textContent='02 / DRIVERS';
    $('footer span').textContent='Back returns everyone to layout   •   All drivers must be ready';
    grid.style.gridTemplateAreas=game.layout().areas||'"p0"';
    try {
      game.seats.forEach(newPanel);
      if(game.layout().areas?.includes('tv')) {
        const tv=document.createElement('div');
        tv.className='sp-tv';
        tv.innerHTML='<b>LIVE TV</b><span>Rotating spectator feed</span>';
        grid.append(tv);
      }
    } catch(e) {layout(e.message);}
  }
  function drawSeat(s) {
    const panel=s.panel,body=panel.querySelector('.sp-body'),rows=panel.querySelector('.sp-rows');
    const editing=s.view==='studio';
    if(editing&&!s.editor) s.editor=split.studio(s,body);
    if(!editing&&s.editor){s.editor.destroy();s.editor=null;}
    panel.classList.toggle('studio',editing);
    panel.classList.toggle('ready',s.ready);
    panel.querySelector('.sp-name span').textContent=editing?'GT Studio':s.view==='controls'?'Race controls':s.view==='profile'?'Select profile':name(s);
    panel.querySelector('.sp-hints').innerHTML=help(s);
    rows.replaceChildren();
    if(s.view==='profile') {
      s.actions=[['Driver',name(s),d=>game.moveProfile(s,d)]];
      const note=document.createElement('p');
      note.textContent=s.profile?'Saved profile • Select to confirm':'Guest • Paints last for this session';
      rows.append(note);
    } else if(editing) s.actions=s.editor.rows();
    else if(s.view==='controls') s.actions=s.controls.rows();
    else s.actions=[
      [s.ready?'Ready ✓   /   Undo':'Ready',null,()=>{if(game.ready(s)) start();}],
      ['Use GT Studio?',s.paint?'Yes':'No',()=>{s.paint=!s.paint;}],
      ['Customize cars',null,()=>{s.view='studio';s.row=0;}],
      ['Race controls',null,()=>{s.view='controls';s.row=0;}]
    ];
    for(const [i,[label,value,,swatch]] of s.actions.entries()) {
      const btn=document.createElement('button');
      btn.disabled=s.ready&&i!==0;
      btn.setAttribute('aria-current',i===s.row);
      const title=document.createElement('span');
      title.textContent=label;
      btn.append(title);
      if(value!=null) {
        const output=document.createElement('b');
        output.textContent=value;
        if(swatch) output.style.setProperty('--chip',swatch);
        for(const item of [-1,output,1]) {
          if(item===output) btn.append(item);
          else {
            const arrow=document.createElement('i');
            arrow.dataset.dir=item;
            arrow.textContent=item===1?'›':'‹';
            btn.append(arrow);
          }
        }
      }
      btn.onclick=e=>{
        s.row=i;
        driverAction(s,e.target.dataset.dir?(e.target.dataset.dir==='1'?'right':'left'):'accept');
      };
      rows.append(btn);
    }
  }
  function driverAction(s,key) {
    if(key==='back') return layout();
    if(s.ready&&!['accept','start'].includes(key)) return;
    const d=['left','up','prev'].includes(key)?-1:1;
    const [,value,run]=s.actions[s.row];
    try {
      if(key==='prev'||key==='next') return s.editor?.rotate(d);
      if(key==='up'||key==='down') s.row=split.cycle(s.row,d,s.actions.length);
      else if(key==='left'||key==='right') {if(value!=null) run(d);}
      else if(key==='accept'||key==='start') {
        if(s.view==='profile') {
          s.controls=split.controls(s,profiles);
          split.loadGarage(s);
          s.view='options';
        } else run(1);
      } else return;
      if(game.stage==='drivers') drawSeat(s);
    } catch(e) {s.panel.querySelector('.sp-hints').textContent=e.message;}
  }
  function status(message,loading=false) {
    for(const s of game.seats) {
      const label=s.panel.querySelector('.sp-status');
      label.toggleAttribute('data-wait',loading);
      label.textContent=loading?'':message;
      label.hidden=!loading&&!message;
    }
  }
  let choice=0,confirmExit=false;
  function renderPause() {
    for(const s of game.seats) {
      s.panel.querySelector('.sp-pause')?.remove();
      if(!session.paused) continue;
      const menu=document.createElement('div');
      menu.className='sp-pause';
      const title=document.createElement('b');
      title.textContent=confirmExit?'EXIT FOR ALL DRIVERS?':'RACE PAUSED';
      menu.append(title);
      const actions=confirmExit?['Cancel','End race']:['Resume','Exit to menu'];
      actions.forEach((label,i)=>{
        const button=document.createElement('button');
        button.textContent=label;
        button.setAttribute('aria-current',i===choice);
        button.onclick=()=>{choice=i;pauseAction('accept');};
        menu.append(button);
      });
      const hints=document.createElement('small');
      hints.textContent=s.kind==='keyboard'?'↑ ↓ Move   •   Enter Select   •   Esc Back':
        s.kind==='sony'?'D-pad Move   •   × Select   •   ○ Back':'D-pad Move   •   A Select   •   B Back';
      menu.append(hints);
      s.panel.append(menu);
    }
  }
  function pauseAction(key) {
    if(online)return;
    if(!session||exiting)return;
    if (session.paused && key) shell.arcade?.menuSound?.(key==='back'?'back':key==='up'||key==='down'?'move':'confirm');
    if(key==='start'||key==='back'&&!confirmExit) {
      if(!session.pause(!session.paused)) return;
      keys.clear();
      choice=0;confirmExit=false;exitAt=0;
    } else if(!session.paused) return;
    else if(key==='back') {confirmExit=false;choice=0;}
    else if(key==='up'||key==='down') choice=1-choice;
    else if(key==='accept') {
      if(choice&&confirmExit) return exit();
      if(!choice&&!confirmExit) return pauseAction('start');
      confirmExit=!!choice;choice=0;
    } else return;
    renderPause();
  }
  function racePad(pads) {
    let action;
    for(const s of game.seats) {
      const p=pads[s.device];
      if(!p)continue;
      const b=i=>p.buttons[i]?.pressed;
      const key=b(9)?'start':b(1)?'back':b(0)?'accept':
        b(12)||p.axes[1]<-.65?'up':b(13)||p.axes[1]>.65?'down':null;
      if(key==='start'&&s.lastKey!=='start'&&(session?.paused||s.phase>=18)) action='start';
      else if(key&&!s.lastKey&&session?.paused) action??=key;
      s.lastKey=key;
    }
    if(action)pauseAction(action);
  }
  function start() {
    shell.arcade?.syncTheme?.();
    keys.clear();
    page.className='racing';
    window.ScudAP.client?.disconnect?.();
    window.ScudStudioRenderer?.clearCache();
    for(const s of game.seats) {
      s.panel.classList.add('racing');
      s.canvas=document.createElement('canvas');
      const label=document.createElement('div');
      label.className='sp-status';
      const tag=document.createElement('span');
      tag.className='sp-tag';
      tag.textContent='P'+(game.seats.indexOf(s)+1)+'   '+name(s);
      const hints=document.createElement('div');
      hints.className='sp-drive';
      const quit=s.kind==='keyboard'?'Esc':s.kind==='sony'?'Create':'Back';
      const [gas,brake,lower,higher]=(s.kind==='keyboard'?['ArrowUp','ArrowDown','KeyQ','KeyE']:[7,6,4,5]).map(s.controls.describe);
      const shift=lower+' / '+higher;
      hints.textContent=gas+' Gas   •   '+brake+' Brake   •   '+shift+' Shift   •   '+
        (online?'Online':(s.kind==='keyboard'?'Esc':s.kind==='sony'?'Options':'Start')+' Pause')+'   •   Hold '+quit+' to exit';
      s.panel.replaceChildren(s.canvas,tag,label,hints);
      s.onResult=(race,saved)=>{
        if(exiting||!s.panel) return;
        const bar=document.createElement('div');
        bar.className='sp-result';
        bar.setAttribute('role','status');
        const place=document.createElement('b'),detail=document.createElement('span'),state=document.createElement('small');
        place.textContent=race.position?'#'+race.position:'DNF';
        const time=race.raceTicks?window.ScudAP.timing.format(race.raceTicks)+'  •  ':'';
        detail.textContent=time+race.laps+(race.laps===1?' lap':' laps')+'  •  '+race.overtakes+(race.overtakes===1?' pass':' passes');
        state.textContent=!s.profile?'GUEST':saved?'SAVED':'SAVE FAILED';
        if(s.profile&&!saved) state.className='failed';
        bar.append(place,detail,state);
        s.panel.insertBefore(bar,label);
      };
    }
    status('',true);
    const tv=$('.sp-tv');
    let mirror;
    if(tv) {
      const canvas=document.createElement('canvas'),label=document.createElement('span');
      canvas.width=800;canvas.height=450;
      tv.replaceChildren(canvas,label);
      const ctx=canvas.getContext('2d',{alpha:false});
      const since=performance.now();
      let last=0,shown=-1;
      mirror=s=>{
        const now=performance.now(),i=Math.floor((now-since)/7000)%3;
        if(s!==game.seats[i]||now-last<33) return;
        last=now;
        const width=Math.max(1,s.canvas.width),height=Math.max(1,s.canvas.height);
        const h=Math.round(800*height/width);
        if(h>0&&h<4096&&canvas.height!==h) canvas.height=h;
        ctx.drawImage(s.canvas,0,0,canvas.width,canvas.height);
        if(shown!==i) {
          label.textContent='LIVE TV   /   P'+(i+1)+'   '+name(s);
          shown=i;
        }
      };
    }
    session=split.race.session(game.seats,keys,message=>status('',!!message),error=>{
      for(const s of game.seats) s.panel.querySelector('.sp-pause')?.remove();
      console.warn('[Split]',error);
      status('Could not continue • '+error.message+' • Hold Back / Esc to exit');
    },mirror,online);
    void session.start();
  }
  function exit() {
    if(exiting) return;
    exiting=true;
    cancelAnimationFrame(frame);
    if(online)return online.exit();
    session?.stop();
    clearPanels();
    shell.loading();
    void shell.arcade.exitSplit();
  }
  function input(deviceId,kind,key) {
    if(!game||game.stage==='race') return;
    if (key==='back'||key==='leave') shell.arcade?.menuSound?.('back');
    else if (key==='start'||key==='accept') shell.arcade?.menuSound?.('confirm');
    else if (game.seats.some(t=>t.device===deviceId)) shell.arcade?.menuSound?.('move');
    const s=game.seats.find(t=>t.device===deviceId);
    if(game.stage==='drivers') {
      if(s) driverAction(s,key);
      else if(key==='back'&&deviceId==='keys') layout();
      return;
    }
    if(key==='back') return close();
    if(!s) {
      if(key==='start'&&game.join(deviceId,kind)) drawLayout();
      return;
    }
    if(key==='leave') {game.leave(deviceId);drawLayout();return;}
    if(s!==game.seats[0]) return;
    if(key==='accept'||key==='start') confirm();
    if(key==='left'||key==='right') {game.move(key==='left'?-1:1);drawLayout();}
  }
  function poll(now) {
    if(!game||exiting) return;
    frame=requestAnimationFrame(poll);
    const pads=Array.from(navigator.getGamepads?.()||[]);
    if(screens.some(w=>w.closed)) {
      if(game.stage==='race') return exit();
      return layout('Display disconnected. Select a layout.');
    }
    const missing=game.seats.find(s=>s.device!=='keys'&&!pads[s.device]?.connected);
    if(game.stage==='race') {
      racePad(pads);
      if(exiting)return;
      const back=keys.has('Escape')||keys.has('BrowserBack')||game.seats.some(s=>pads[s.device]?.buttons[8]?.pressed);
      if(!back) exitAt=0;
      else if(!exitAt) exitAt=now+900;
      else if(now>=exitAt) exit();
      if(missing&&!missing.lost) {missing.lost=true;if(!session.paused)pauseAction('start');status(device(missing)+' disconnected • Reconnect or hold Esc to exit');}
      else if(!missing&&game.seats.some(s=>s.lost)) {game.seats.forEach(s=>s.lost=false);status('');}
      return;
    }
    if(missing) {
      clearPanels();game.leave(missing.device);held.delete(missing.device);
      drawLayout(device(missing)+' disconnected');
      return;
    }
    for(const pad of pads) {
      if(!pad?.connected)continue;
      const b=i=>pad.buttons[i]?.pressed;
      const key=b(1)||b(8)?'back':b(9)?'start':b(0)?'accept':b(2)?'leave':
        b(4)?'prev':b(5)?'next':b(12)||pad.axes[1]<-.65?'up':b(13)||pad.axes[1]>.65?'down':
        b(14)||pad.axes[0]<-.65?'left':b(15)||pad.axes[0]>.65?'right':null;
      const prev=held.get(pad.index);
      const repeat=prev?.key===key&&now>=prev.until&&['left','right','up','down','prev','next'].includes(key);
      if(!prev||key!==prev.key||repeat) {
        held.set(pad.index,{key,until:now+(repeat?110:380)});
        if(key&&(prev||key==='start'))input(pad.index,/sony|dualshock|dualsense|playstation|054c/i.test(pad.id)?'sony':'pad',key);
      }
      if(!game)return;
    }
  }
  addEventListener('keydown',e=>{
    if(!game||e.altKey||e.ctrlKey||e.metaKey)return;
    e.stopImmediatePropagation();e.preventDefault();
    if(game.stage==='race') {
      if(e.code==='Escape'||e.code==='BrowserBack') {
        if(!e.repeat) pauseAction('back');
        if(e.isTrusted) keys.add(e.code);
        return;
      }
      if(session?.paused) {
        if(!e.repeat)pauseAction({ArrowUp:'up',ArrowDown:'down',Enter:'accept',NumpadEnter:'accept',Space:'accept'}[e.code]);
        return;
      }
    }
    keys.add(e.code);
    if(e.repeat&&!e.code.startsWith('Arrow')) return;
    const key={Enter:'start',NumpadEnter:'start',Space:'accept',Escape:'back',KeyX:'leave',
      ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',KeyQ:'prev',KeyE:'next'}[e.code];
    if(key)input('keys','keyboard',key);
  },true);
  addEventListener('keyup',e=>{keys.delete(e.code);},true);
  addEventListener('blur',()=>keys.clear());
  addEventListener('pagehide',()=>{if(game){session?.stop();clearPanels();}});
  $('footer button').onclick=()=>game.stage==='layout'?close():layout();
  $('.sp-confirm').onclick=confirm;
  for(const [i,b] of page.querySelectorAll('.sp-switch button').entries()) b.onclick=()=>{game.move(i?1:-1);drawLayout();};
  shell.split={get racing(){return game?.stage==='race';},online(group,rules,exitRoom) {
    online={group,rules,exit:exitRoom};
    shell.phase='split';
    page.hidden=host.hidden=false;
    game=split.lobby(profiles.list(),profiles.id);
    for(const {device} of group)game.join(device,device==='keys'?'keyboard':'pad');
    confirm();
    for(const [i,s] of game.seats.entries()){
      if(i)s.profile=group[i].profile??null;
      s.paint=group[0].session.race.customPaint!==0;
      s.view='options';
      s.controls=split.controls(s,profiles);
      split.loadGarage(s);
      game.ready(s);
    }
    start();
    frame=requestAnimationFrame(poll);
  },open(deviceType) {
    source=deviceType;
    shell.phase='split';
    page.hidden=host.hidden=false;
    game=split.lobby(profiles.list(),profiles.id);
    keys.clear();held.clear();displays=[];
    drawLayout();
    frame=requestAnimationFrame(poll);
    const opened=game;
    window.scudDisplays?.list().then(list=>{
      if(game!==opened||game.stage!=='layout')return;
      displays=list;game.setDisplays(list.length);drawLayout();
    }).catch(e=>console.warn('[Displays]',e));
  }};
})();
