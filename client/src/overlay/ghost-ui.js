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
    <div class="gb-top">${shell.logo}<span>${driver}<strong></strong></span></div>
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
      keyboard:stage<3?'← →  Move     Enter  Select     Esc  Back':'↑ ↓  Rival     ← →  Action     Enter  Select     Esc  Back',
      touch:'',pad:'D-pad  Move     A  Select     B  Back',sony:'D-pad  Move     ×  Select     ○  Back'
    })[device];
    if (shell.phase!=='ghost-menu') $('.gb-bottom small').textContent='';
  }
  function show(kind,label,heading,subtitle,exit) {
    const phase='ghost-'+kind;
    if (shell.phase!==phase) shell.phase=phase;
    panel.dataset.view=kind;
    if(kind!=='menu')delete panel.dataset.step;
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
    shell.loading();
    shell.arcade.launch({...shell.arcade.raceRules(),raceMode:2}).catch(e=>shell.arcade.error(e));
  }
  function start() {
    const r=rows[index];
    if (!r || waiting) return;
    close();
    shell.phase='starting';
    shell.loading();
    try{sessionStorage.setItem('ghost-setup',JSON.stringify({hash:r.hash,selection}));}catch{}
    void shell.arcade.raceGhost(r.ref,r.hash,{car:selection[1],gear:selection[2]});
  }
  function pick(next) {
    index=next;
    const r=rows[index];
    Array.from(list.children).forEach((b,i)=>b.setAttribute('aria-current',String(i===index)));
    list.children[index].scrollIntoView({block:'nearest'});
    info.replaceChildren();
    detail('Best lap',time(Math.min(...r.splits)));
    detail('Laps',r.laps);
    detail('Direction',direction(r));
    status(r.hasGhost?'':'Older recording · Prepared on first use');
  }
  let stage=0,selection=[4,4,0],library=[],views=[],rivalView,rivalRenderer;
  const tracks=[
    'M29 34a21 21 0 0 1 42 0v52a21 21 0 0 1-42 0Z',
    'M80 96V28Q80 8 63 13C48 17 58 40 34 46L19 50Q5 60 20 72H48Q61 72 60 93Q64 110 80 96Z',
    'M26 96V44L55 16Q76 4 81 24Q85 35 61 48V97Q44 117 26 96Z',
    'M34 100L26 65L7 52Q3 43 15 45L51 57L80 65Q97 63 87 49L75 42L69 15L50 19L56 41L40 62L45 96Z',
    'M17 81L20 26L48 12L59 30L73 29L88 52L70 61L68 81L78 98L60 105L45 88Z'
  ];
  const catalogs=[ScudReduxRace.COURSES,ScudReduxRace.CARS.slice(0,4),[[0,'Automatic'],[1,'Manual']]];
  const filters=document.createElement('div');
  filters.className='gb-filters';
  $('.gb-bar').append(filters);
  function dropdown(label,values){
    const select=document.createElement('select');
    select.setAttribute('aria-label',label);
    select.add(new Option(label,''));
    for(const [id,name] of values)select.add(new Option(name,id));
    select.onchange=()=>render();
    filters.append(select);
    return select;
  }
  const cars=dropdown('All cars',ScudReduxRace.CARS),gears=dropdown('Transmission',catalogs[2]);
  const choice=document.createElement('div');
  choice.className='gb-choice';panel.append(choice);
  function cleanup(){
    rivalView=rivalRenderer=null;
    views.forEach(v=>v.destroy(true));views=[];
    choice.replaceChildren();
  }
  function model(canvas,id,paint){
    const paintColor=paint?.primary||['#ffd32e','#e5e8ee','#f9cf27','#236dc4'][id-4]||'#b4cbef';
    canvas.parentElement.style.setProperty('--body',paintColor);
    if(id<4||!shell.studioROM||!window.ScudStudioRenderer)return;
    try{
      const view=window.ScudStudioRenderer(canvas,progress=>{if(progress<0)canvas.classList.add("failed");});
      views.push(view);
      function draw(){
        if(!views.includes(view)||canvas.classList.contains('failed'))return;
        if(view.ready(id-4)){
          view.draw(id-4,-2.38,1,paint);
          canvas.classList.add('loaded');
          if(canvas===badge){
            rivalView=()=>view.hologram(id-4);
            if(rivalRenderer)rivalRenderer.rival(rivalView());
          }
          return;
        }
        requestAnimationFrame(draw);
      }
      requestAnimationFrame(draw);
    }catch(e){console.warn('[Ghost preview]',e);}
  }
  function highlight(i){
    const entries=catalogs[stage];
    index=(i+entries.length)%entries.length;
    selection[stage]=entries[index][0];
    Array.from(choice.children).forEach((el,k)=>el.setAttribute('aria-current',k===index));
    choice.children[index].focus({preventScroll:true});
  }
  function selectStep(n,hash){
    request++;waiting=false;rows=[];cleanup();stage=n;
    show('menu','Ghost Battle   /   0'+(n+1)+'   /   04',
      ['Select course','Select car','Transmission','Select rival'][n],
      n?course({course:selection[0]})+(n>1?'   /   '+car({car:selection[1]}):'')+(n===3?'   /   '+catalogs[2][selection[2]][1]:''):'Choose a circuit for your Time Lap challenge.',
      ()=>{if(n)selectStep(n-1);else{cleanup();close();shell.openMenu();}});
    panel.dataset.step=n;
    if(n===0&&shell.studioROM)window.ScudStudioRenderer?.focus(true);
    if(n===3){
      cars.value=gears.value='';
      return refresh(hash);
    }
    const entries=catalogs[n];
    for(const [i,[id,label]] of entries.entries()){
      const b=document.createElement('button');
      b.style.setProperty('--delay',i*45+'ms');
      const visual=n===0?'<svg viewBox="0 0 100 120"><path d="'+tracks[i]+'" /></svg>':
        n===1?'<canvas></canvas>':'<svg viewBox="0 0 100 100"><path d="'+(id?'M20 22V78M50 22V78M80 22V78M20 50H80':'M35 80V50H50V32H65V15')+'"/></svg>';
      b.innerHTML='<small>0'+(i+1)+'</small>'+visual+'<b>'+label+'</b>';
      b.onclick=()=>{highlight(i);shell.arcade?.menuSound?.('confirm');selectStep(n+1);};
      choice.append(b);
      if(n===1)model(b.querySelector('canvas'),id,ScudAP.garage?.design(id-4));
    }
    highlight(Math.max(0,entries.findIndex(([id])=>id===selection[n])));
  }
  function render(hash){
    rows=library.filter(r=>r.course===selection[0]&&(!cars.value||r.car===+cars.value)&&(!gears.value||r.gear===+gears.value));
    rows.sort((a,b)=>fast?b.ticks-a.ticks:a.ticks-b.ticks);
    list.replaceChildren();info.replaceChildren();actions.replaceChildren();
    $('.gb-bar b').textContent='Rivals  /  '+rows.length;
    $('#gbSort').hidden=false;
    $('#gbSort').textContent='Time '+(fast?'↓':'↑');
    $('.gb-splits').hidden=true;
    rows.forEach((r,i)=>{
      const b=document.createElement('button');
      b.className='gb-rival';
      b.innerHTML='<span><b></b><small></small></span><span>'+icon('M3 17V9L6 4H18L21 9V17H3M3 10H21M6 13H9M15 13H18')+car(r)+'</span><span>'+icon('M5 4V20M12 4V20M19 4V20M5 12H19')+(r.gear?'Manual':'Auto')+'</span><time>'+icon('M9 2H15M12 6V13L16 15M12 5a8 8 0 1 0 .1 0')+time(r.ticks)+'</time>';
      b.querySelector('b').textContent=r.driver;
      b.querySelector('small').textContent=direction(r)+' · '+new Date(r.date).toLocaleDateString();
      b.onclick=()=>{pick(i);actions.firstChild.focus({preventScroll:true});};
      list.append(b);
    });
    if(!rows.length){
      list.innerHTML='<div class="gb-intro">'+flag+'<b>No matching ghosts</b><p>Clear the filters, import a finished run for this circuit or record a new Time Lap.</p></div>';
    }else{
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
    $('.gb-bottom span').innerHTML='<i class="redux-wait"></i>';
    try {
      const result=await storage.list();
      if (id!==request) return;
      library=result.items.filter(ScudGhostTrack.eligible);
      status('');
      render(hash);
      if (result.skipped) status('Some damaged files were skipped.');
    } catch {
      if (id===request) {library=[];render();status('Could not read the replay folder.');}
    } finally { if (id===request) waiting=false; }
  }
  function open(device,hash) {
    source=device||(matchMedia('(pointer:coarse)').matches?'touch':'keyboard');
    if(hash){try{const saved=JSON.parse(sessionStorage.getItem('ghost-setup'));if(saved?.hash===hash){selection=saved.selection;return selectStep(3,hash);}}catch{}}
    return selectStep(0);
  }
  $('#gbBack').onclick=()=>back?.();
  $('#gbSort').onclick=()=>{fast=!fast;render(rows[index]?.hash);$('#gbSort').focus({preventScroll:true});};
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
      if(id!==request)return;
      if(r.course!==selection[0])return status('Imported for '+course(r)+'. Select that circuit to race.');
      cars.value=gears.value='';
      if (id===request) await refresh(text.slice(5,69));
    } catch { if (id===request) status('Could not import this .srr file.'); }
  };
  function progress() {
    if (panel.hidden || panel.dataset.view!=='load') {
      show('load','','','',()=>api.leave());
      list.innerHTML='<i class="redux-wait" role="status" aria-label="Loading"></i>';
    }
  }
  const config=[
    ['color','Accent',['#56e8ff','#ffb642','#84ffae','#ff6886','#c6a4ff','#ffffff']],
    ['position','Position',['Top right','Top left','Bottom right','Bottom left']],
    ['size','Size',['100%','115%','130%','75%','85%']],
    ['opacity','Background',['75%','100%','0%','25%','50%']]
  ];
  const keyName='scudredux.ghost.hud';
  function prefs(){
    try{return JSON.parse(ScudReduxProfiles.storage.getItem(keyName))||{};}catch{return {};}
  }
  function options(){
    return config.map(([id,label,values])=>{
      const value=()=>values[prefs()[id]]||values[0];
      return {id:'ghost-'+id,label,icon:'tune',tip:'Ghost Battle  /  '+label,value,
        adjust:d=>{
          const settings=prefs();
          settings[id]=(values.indexOf(value())+d+values.length)%values.length;
          ScudReduxProfiles.storage.setItem(keyName,JSON.stringify(settings));
        }};
    });
  }
  const box=display.querySelector('.gb-hud');
  const badge=document.createElement('canvas');
  box.prepend(badge);
  const readout=document.createElement('div');
  readout.innerHTML='<small>ADVANTAGE</small><strong>—</strong>';
  box.insertBefore(readout,box.querySelector('i'));
  const verdict=document.createElement('div');
  verdict.className='gb-verdict';verdict.hidden=true;display.append(verdict);
  function live(r){
    close();
    const [color,pos,size,bg]=options().map(o=>o.value());
    box.style.setProperty('--cyan',color);
    box.style.setProperty('--zoom',parseInt(size)/100);
    box.style.backgroundColor='rgba(3,13,35,'+parseInt(bg)/100+')';
    box.dataset.pos=pos;
    box.hidden=false;hud.hidden=false;
    box.querySelector('b').textContent=r.driver;
    box.querySelector('small').textContent=car(r);
    box.querySelector('strong').textContent=time(r.ticks);
    model(badge,r.car,ScudAPPaint.parsePaintCode(r.paint)||{primary:null,secondary:null,finish:'standard'});
  }
  function update(r,lap,tick,gap,split,metres,last){
    const label=box.children[3].querySelector('small'),value=label.nextElementSibling;
    label.textContent=split?'LAP '+lap+' GAP':'EST. GAP';
    const t=split?last:gap;
    value.textContent=t==null?'—':delta(t);
    value.dataset.sign=t<0?'ahead':t>0?'behind':'even';
    const distance=readout.querySelector('strong');
    distance.textContent=metres==null?'—':(metres>=0?'+':'−')+Math.abs(metres).toFixed(1)+' m';
    distance.dataset.sign=metres>=0?'ahead':'behind';
    box.querySelector('i').style.transform='scaleX('+Math.min(1,tick/r.ticks)+')';
  }
  function finish(gap){
    cleanup();box.hidden=true;verdict.hidden=false;
    verdict.textContent=gap<0?'WIN':gap>0?'LOSE':'DRAW';
    verdict.dataset.loss=gap>0;
  }
  function resume() {
    close();
    hud.hidden=false;
    void shell.arcade.resume();
  }
  function pause() {
    const r=api.record;
    show('pause','Ghost Battle','Paused',course(r)+'   /   '+car(api.player||r),resume);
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
    cleanup();
    if (r) add('gbRetry','Rematch',arrow,()=>api.retry());
    add('gbExit','Select rival','',()=>api.leave());
    actions.firstChild.focus();
  }

  function input(key) {
    if (key==='back') return back?.();
    if (waiting && shell.phase==='ghost-menu') return;
    if(shell.phase==='ghost-menu' && stage<3){
      if(key==='select')choice.children[index].click();
      else highlight(index+(['left','up'].includes(key)?-1:1));
      return;
    }
    if(shell.phase==='ghost-menu'&&root.activeElement?.tagName==='SELECT'&&['up','down'].includes(key)){
      const el=root.activeElement;
      el.selectedIndex=(el.selectedIndex+(key==='up'?-1:1)+el.length)%el.length;
      render();el.focus();return;
    }
    if (key==='select') {
      const el=root.activeElement;
      if(el?.tagName==='SELECT'){actions.firstChild?.focus();return;}
      if (el?.tagName==='BUTTON' && !el.hidden) el.click();
      return;
    }
    if (shell.phase==='ghost-menu' && rows.length && (key==='up' || key==='down')) {
      pick((index+(key==='up'?-1:1)+rows.length)%rows.length);
      actions.firstChild.focus({preventScroll:true});
      return;
    }
    const targets=[...actions.children];
    if (!$('#gbSort').hidden) targets.push(cars,gears,$('#gbSort'));
    if (!targets.length) return;
    const pos=targets.indexOf(root.activeElement),step=key==='left'||key==='up'?-1:1;
    targets[(pos+step+targets.length)%targets.length].focus({preventScroll:true});
  }
  addEventListener('keydown',e=>{
    if (panel.hidden || shell.modeTransition?.()) return;
    e.stopImmediatePropagation();
    if(e.target.tagName==='SELECT'&&e.code!=='Escape')return;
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
    if (shell.modeTransition?.()) { previous=undefined; return; }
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
  api.ui={rival(renderer){rivalRenderer=renderer;if(rivalView)renderer.rival(rivalView());},options,finish,open,progress,live,update,pause,result};
})();
