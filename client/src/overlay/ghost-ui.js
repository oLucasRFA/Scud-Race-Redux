'use strict';
(() => {
  const shell=window.ScudRedux, api=shell.ghost, storage=window.ScudReplayStorage;
  const host=document.getElementById('redux'),root=host.shadowRoot;
  const panel=document.createElement('section');
  panel.id='ghostBattle';
  panel.hidden=true;
  const sheet='<link rel="stylesheet" href="/ap/ghost.css">';
  const icon=path=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
  const arrow=icon('M4 4l7 8-7 8M12 4l7 8-7 8');
  const flag=icon('M4 21V4l5-2 7 3 5-2v11l-5 2-7-3-5 2');
  const driver=icon('M3 17v-5a9 9 0 0 1 18 0v6H7zM21 11H10l2 4h9');
  const upload=icon('M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6');
  panel.innerHTML=sheet+`
    <div class="gb-top"><b><i></i> SCUD RACE <em>REDUX</em></b><span>${driver}<strong></strong></span></div>
    <div class="gb-art" aria-hidden="true"></div>
    <div class="gb-hero">
      <div class="gb-kicker"></div>
      <div class="gb-title"></div>
      <div class="gb-sub"></div>
    </div>
    <div class="gb-board">
      <div class="gb-bar"><b></b><button id="gbSort"></button></div>
      <div class="gb-list" aria-label="Time Lap recordings"></div>
      <div class="gb-splits" hidden></div>
      <div class="gb-info"></div>
    </div>
    <div class="gb-actions"></div>
    <div class="gb-bottom"><button id="gbBack">${icon('M16 4l-8 8 8 8')} Back</button>
      <span role="status" aria-live="polite"></span><small></small></div>
    <input type="file" accept=".srr,application/octet-stream" hidden>`;
  root.append(panel);
  const hud=document.createElement('div');
  hud.id='ghostHUD';
  hud.hidden=true;
  document.documentElement.append(hud);
  const display=hud.attachShadow({mode:'open'});
  display.innerHTML=sheet+`<div class="gb-hud">
    <div><small>GHOST</small><b></b></div><div><small>TARGET</small><strong></strong></div>
    <div><small>ROLLING GAP</small><strong></strong></div><i></i>
    </div>`;
  const $=selector=>panel.querySelector(selector);
  const title=(items,id)=>items.find(row=>row[0]===id)[1];
  const course=r=>title(ScudReduxRace.COURSES,r.course);
  const car=r=>title(ScudReduxRace.CARS,r.car);
  const direction=r=>r.rules.reverse && r.course!==4?'Reverse':'Forward';
  const time=t=>ScudAP.timing.format(t);
  const delta=t=>(t<0?'−':t>0?'+':'±')+(Math.abs(t)/57).toFixed(2)+' s';
  const list=$('.gb-list'),info=$('.gb-info'),actions=$('.gb-actions'),file=$('input');
  const status=text=>$('.gb-bottom span').textContent=text;
  let rows=[],index=0,fast=false,frame,previous,request=0,back,source,waiting=false;
  function hints(device) {
    source=device;
    $('.gb-bottom small').textContent=({
      keyboard:'↑ ↓  Rival     ← →  Action     Enter  Select     Esc  Back',
      touch:'',pad:'D-pad  Move     A  Select     B  Back',sony:'D-pad  Move     ×  Select     ○  Back'
    })[device];
    if (shell.phase!=='ghost-menu') $('.gb-bottom small').textContent='';
  }
  function show(kind,label,heading,subtitle,exit) {
    const phase='ghost-'+kind;
    if (shell.phase!==phase) shell.phase=phase;
    panel.dataset.view=kind;
    host.hidden=panel.hidden=false;
    hud.hidden=true;
    $('.gb-top strong').textContent=ScudReduxProfiles.current().name;
    $('.gb-kicker').textContent=label;
    $('.gb-title').textContent=heading;
    $('.gb-sub').textContent=subtitle;
    $('#gbSort').hidden=true;
    $('.gb-splits').hidden=true;
    $('#gbBack').hidden=!exit;
    back=exit;
    actions.replaceChildren();
    list.replaceChildren();
    info.replaceChildren();
    status('');
    previous=undefined;
    hints(source||'keyboard');
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(poll);
  }
  function close() {
    request++;
    cancelAnimationFrame(frame);
    host.hidden=panel.hidden=true;
  }
  function add(id,label,symbol,fn) {
    const b=document.createElement('button');
    b.id=id;
    b.textContent=label;
    b.insertAdjacentHTML('beforeend',symbol);
    b.onclick=fn;
    actions.append(b);
    return b;
  }
  function detail(label,value,node=info) {
    const el=document.createElement('div');
    const key=document.createElement('small');
    key.textContent=label;
    const text=document.createElement('b');
    text.textContent=value;
    el.append(key,text);
    node.append(el);
    return el;
  }
  function record() {
    close();
    shell.mode='local';
    shell.phase='starting';
    shell.loading('Starting Time Lap…');
    shell.arcade.launch({...shell.arcade.raceRules(),raceMode:2}).catch(e=>shell.arcade.error(e));
  }
  function start() {
    const r=rows[index];
    if (!r || waiting) return;
    close();
    shell.phase='starting';
    shell.loading('Opening Ghost Battle…');
    void shell.arcade.raceGhost(r.ref,r.hash);
  }
  function pick(next) {
    index=next;
    const r=rows[index];
    Array.from(list.children).forEach((b,i)=>b.setAttribute('aria-current',String(i===index)));
    list.children[index].scrollIntoView({block:'nearest'});
    info.replaceChildren();
    detail('Car',car(r),info);
    detail('Gearbox',r.gear?'Manual':'Auto');
    const best=Math.min(...r.splits);
    detail('Best lap',time(best));
    const splits=$('.gb-splits');
    splits.replaceChildren();
    splits.hidden=rows.length>2;
    if (!splits.hidden) {
      const slow=Math.max(...r.splits);
      r.splits.forEach((ticks,i)=>{
        const el=document.createElement('div');
        el.innerHTML='<small></small><i></i><b></b>';
        el.querySelector('small').textContent='Lap '+(i+1);
        el.querySelector('b').textContent=time(ticks);
        el.style.setProperty('--pace',100*best/ticks+'%');
        el.classList.toggle('fast',ticks===best && best!==slow);
        splits.append(el);
      });
    }
    $('.gb-sub').textContent=course(r)+'   /   '+direction(r)+'   /   '+r.laps+(r.laps===1?' lap':' laps');
    status(r.hasGhost?'':'Older recording · Prepared on first use');
  }
  function render(hash) {
    list.replaceChildren();
    info.replaceChildren();
    actions.replaceChildren();
    const empty=!rows.length;
    $('.gb-splits').hidden=empty;
    $('.gb-bar b').textContent=empty?'First challenge':'Select rival  /  '+String(rows.length).padStart(2,'0');
    $('#gbSort').hidden=rows.length<2;
    $('#gbSort').textContent=fast?'Fastest ↓':'Newest ↓';
    rows.sort((a,b)=>fast?a.ticks-b.ticks:b.date-a.date);
    rows.forEach((r,i)=>{
      const b=document.createElement('button');
      b.className='gb-rival';
      b.innerHTML='<i></i><span><b></b><small></small></span><time></time>';
      b.querySelector('i').textContent=String(i+1).padStart(2,'0');
      b.querySelector('b').textContent=r.driver;
      const date=new Date(r.date).toLocaleDateString(undefined,{month:'short',day:'numeric'});
      b.querySelector('small').textContent=course(r)+' · '+date;
      b.querySelector('time').textContent=time(r.ticks);
      b.onclick=()=>{pick(i);actions.firstChild.focus({preventScroll:true});};
      list.append(b);
    });
    if (empty) {
      $('.gb-sub').textContent='Your line. Your rival. Beat the clock.';
      list.innerHTML=`<div class="gb-intro">${flag}<b>No ghosts yet</b>
        <p>Finish a Time Lap to save your ghost, or import a completed run from another driver.</p></div>`;
      detail('Race format','Same car & setup');
      detail('Contact','Off');
      detail('Target','Total time');
    } else {
      pick(Math.max(0,rows.findIndex(r=>r.hash===hash)));
      add('gbStart','Start battle',arrow,start);
    }
    add('gbRecord','New Time Lap',flag,record);
    add('gbImport','Import .srr',upload,()=>file.click());
    actions.firstChild.focus({preventScroll:true});
  }
  async function refresh(hash) {
    const id=++request;
    waiting=true;
    status('Reading recordings…');
    try {
      const result=await storage.list();
      if (id!==request) return;
      rows=result.items.filter(ScudGhostTrack.eligible);
      status('');
      render(hash);
      if (result.skipped) status('Some damaged files were skipped.');
    } catch {
      if (id===request) {rows=[];render();status('Could not read the replay folder.');}
    } finally { if (id===request) waiting=false; }
  }
  function open(device,hash) {
    source=device||(matchMedia('(pointer:coarse)').matches?'touch':'keyboard');
    show('menu','Time Lap   /   Local challenge','Ghost','',()=>{close();shell.openMenu();});
    $('.gb-title').insertAdjacentHTML('beforeend',' <em>Battle</em>');
    $('.gb-bar b').textContent='Select rival';
    void refresh(hash);
  }
  $('#gbBack').onclick=()=>back?.();
  $('#gbSort').onclick=()=>{fast=!fast;render(rows[index].hash);};
  file.onchange=async()=>{
    const f=file.files[0],id=request;
    file.value='';
    if (!f) return;
    try {
      if (f.size>ScudReplayFormat.MAX_BYTES) throw Error();
      const text=await f.text(),{record:r}=await ScudReplayFormat.unpack(text);
      if (id!==request) return;
      if (!ScudGhostTrack.eligible(r)) return status('Choose a finished local Time Lap with official splits.');
      if (r.ghost && !ScudGhostTrack.decode(r.ghost,r.ticks)) throw Error();
      await storage.store(text);
      if (id===request) await refresh(text.slice(5,69));
    } catch { if (id===request) status('Could not import this .srr file.'); }
  };
  function progress(text,fraction) {
    if (panel.hidden || panel.dataset.view!=='load') {
      show('load','Time Lap   /   Ghost Battle','Preparing','',()=>api.leave());
      $('.gb-bar b').textContent='Race setup';
      list.innerHTML='<div class="gb-progress"><b></b><progress max="1"></progress></div>';
    }
    $('.gb-progress b').textContent=text+(fraction?'  ·  '+Math.floor(fraction*100)+'%':'');
    $('progress').value=fraction;
    if (api.record) $('.gb-sub').textContent=course(api.record)+'   /   '+car(api.record);
  }
  function live(r) {
    close();
    hud.hidden=false;
    display.querySelector('b').textContent=r.driver;
    display.querySelector('strong').textContent=time(r.ticks);
    display.querySelector('.gb-hud > div:last-of-type strong').textContent='Ready';
  }
  function update(r,lap,tick,gap,split) {
    const label=display.querySelector('.gb-hud > div:last-of-type small'),value=label.nextElementSibling;
    label.textContent=split?'LAP '+lap+' SPLIT':tick>r.ticks?'GHOST TIME':'EST. GAP';
    value.textContent=!split && tick>r.ticks?'Finished':gap==null?'—':delta(gap);
    value.dataset.sign=gap<0?'ahead':gap>0?'behind':'even';
    display.querySelector('i').style.transform='scaleX('+Math.min(1,tick/r.ticks)+')';
  }
  function resume() {
    close();
    hud.hidden=false;
    void shell.arcade.resume();
  }
  function pause() {
    const r=api.record;
    show('pause','Ghost Battle','Paused',course(r)+'   /   '+car(r),resume);
    $('.gb-bar b').textContent='Matchup';
    detail('Rival',r.driver,list);
    detail('Target',time(r.ticks),list);
    detail('Direction',direction(r));
    detail('Laps',r.laps);
    add('gbResume','Resume',arrow,resume).focus();
    add('gbRetry','Restart','',()=>api.retry());
    add('gbExit','Quit battle','',()=>api.leave());
  }
  function result(message,clock) {
    const r=api.record, gap=clock?clock.raceTicks-r.ticks:null;
    const heading=!clock?'No finish':gap===0?'Dead heat':gap<0?'Victory':'Defeat';
    show('result','Ghost Battle   /   Results',heading,message||course(r)+'   /   '+delta(gap),()=>api.leave());
    $('.gb-bar b').textContent=clock?'Lap comparison':'Race report';
    if (clock) {
      const header=document.createElement('div');
      header.className='gb-comparison';
      header.innerHTML='<small>Lap</small><small>You</small><small>Ghost</small><small>Gap</small>';
      list.append(header);
      clock.lapTicks.forEach((t,i)=>{
        const row=document.createElement('div');
        row.className='gb-comparison';
        row.dataset.sign=t<r.splits[i]?'ahead':t>r.splits[i]?'behind':'even';
        for (const text of [i+1,time(t),time(r.splits[i]),delta(t-r.splits[i])]) {
          const span=document.createElement('span');span.textContent=text;row.append(span);
        }
        list.append(row);
      });
      detail('Your time',time(clock.raceTicks));
      detail('Ghost',time(r.ticks));
      detail('Final gap',delta(gap));
    } else {
      detail('Status',message,list);
      if (r) detail('Target',time(r.ticks));
    }
    if (r) add('gbRetry','Rematch',arrow,()=>api.retry());
    add('gbExit','Select rival','',()=>api.leave());
    actions.firstChild.focus();
  }

  function input(key) {
    if (key==='back') return back?.();
    if (waiting && shell.phase==='ghost-menu') return;
    if (key==='select') {
      const el=root.activeElement;
      if (el?.tagName==='BUTTON' && !el.hidden) el.click();
      return;
    }
    if (shell.phase==='ghost-menu' && rows.length && (key==='up' || key==='down')) {
      pick((index+(key==='up'?-1:1)+rows.length)%rows.length);
      actions.firstChild.focus({preventScroll:true});
      return;
    }
    const targets=[...actions.children];
    if (!$('#gbSort').hidden) targets.push($('#gbSort'));
    if (!targets.length) return;
    const pos=targets.indexOf(root.activeElement),step=key==='left'||key==='up'?-1:1;
    targets[(pos+step+targets.length)%targets.length].focus({preventScroll:true});
  }
  addEventListener('keydown',e=>{
    if (panel.hidden) return;
    e.stopImmediatePropagation();
    const key=({Enter:'select',Space:'select',Escape:'back',ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'})[e.code];
    if (!key) return;
    e.preventDefault();
    if (e.repeat && ['select','back'].includes(key)) return;
    if (source!=='keyboard') hints('keyboard');
    input(key);
  },true);
  function poll() {
    if (panel.hidden) return;
    frame=requestAnimationFrame(poll);
    const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected);
    const down=i=>pad?.buttons[i]?.pressed;
    const x=pad?.axes[0]||0,y=pad?.axes[1]||0;
    const key=down(1)?'back':down(0)||down(9)?'select':down(12)||y<-.65?'up':down(13)||y>.65?'down':
      down(14)||x<-.65?'left':down(15)||x>.65?'right':null;
    if (previous===null && key) {
      hints(/sony|dualshock|dualsense|playstation|054c/i.test(pad.id)?'sony':'pad');
      input(key);
    }
    previous=key;
  }
  api.ui={open,progress,live,update,pause,result};
})();
