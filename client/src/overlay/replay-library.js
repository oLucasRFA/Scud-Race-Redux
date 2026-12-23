'use strict';
(() => {
  const shell=window.ScudRedux, api=shell.replays, storage=window.ScudReplayStorage;
  const host=document.getElementById('redux'), root=host.shadowRoot;
  const template=document.createElement('template');
  template.innerHTML=`<link rel="stylesheet" href="/ap/replay-library.css">
    <section id="library" hidden>
      <header><b>REPLAYS</b><span id="replayCount"></span></header>
      <div class="collection">
        <div class="shelf"><h2>Race archive</h2><button id="filter">All races</button></div>
        <div id="filmList" aria-label="Recorded races"></div>
        <div class="tools"><button id="import">Import .srr</button><button id="folder">Choose folder</button>
          <input hidden type="file" id="srrFile" accept=".srr,application/octet-stream"></div>
        <small id="destination"></small>
      </div>
      <article id="raceCard">
        <div class="poster"><span id="badge"></span><strong id="track"></strong><b id="vehicle"></b></div>
        <dl id="raceData"></dl>
        <div class="tools" id="commands"><button id="watch">▶︎ Play</button><button id="share">Export</button><button id="remove">Delete</button></div>
      </article>
      <div id="libraryMessage" role="status"></div>
      <footer><button id="libBack">BACK</button><span id="libHints"></span></footer>
      <dialog id="deleteReplay"><small>RACE ARCHIVE</small><h2>Delete replay?</h2><p></p>
        <button id="keep">Cancel</button><button id="erase">Delete</button></dialog>
    </section>
    <section id="playback" hidden>
      <button id="replayTag" aria-label="Show replay controls">▶︎ REPLAY</button>
      <div id="transport">
        <div><b id="watchState"></b><span id="watchName"></span><time></time></div>
        <input type="range" id="timeline" aria-label="Replay position" step="1">
        <div class="tools"><button id="libExit">Library</button><button id="rewind">−10s</button>
          <button id="toggle">Pause</button><button id="forward">+10s</button><button id="restart">Restart</button></div>
      </div>
    </section>`;
  root.append(template.content);
  const lib=root.getElementById('library'), player=root.getElementById('playback');
  const $=id=>root.getElementById(id);
  const title=(items,id)=>items.find(x=>x[0]===id)?.[1]||'';
  const course=r=>title(ScudReduxRace.COURSES,r.course);
  const car=r=>title(ScudReduxRace.CARS,r.car);
  const mode=r=>r.mode==='link'?'Multi Player':r.mode==='ap'?'Archipelago':['Standard','Endurance','Time Lap'][r.rules.raceMode];
  const date=r=>new Date(r.date).toLocaleString(undefined,{dateStyle:'short',timeStyle:'short'});
  const status=r=>r.result==='finish'?r.place?'Finished P'+r.place:'Finished':r.result==='timeout'?'Time up':'Retired';
  const duration=fields=>{
    const t=Math.floor(Math.max(0,fields)*.017385);
    return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
  };
  const filters=['All races','Finished','Time Lap','Archipelago','Multi Player','Incomplete'];
  const matches=r=>[true,r.result==='finish',mode(r)==='Time Lap',r.mode==='ap',r.mode==='link',r.result!=='finish'][filter];
  let items=[],shown=[],index=0,filter=0,busy=false,frame,previous,hideTimer;
  const selected=()=>shown[index];
  const message=text=>{ $('libraryMessage').textContent=text; };
  const focus=node=>node?.focus({preventScroll:true});
  function hints(source) {
    $('libHints').textContent=({
      pad:'D-pad  Move     A  Select     Y  Filter     B  Back',
      sony:'D-pad  Move     ×  Select     △  Filter     ○  Back',
      keyboard:'↑ ↓  Race     ← →  Actions     Enter  Select     Esc  Back',
      touch:'Tap a race to see details'
    })[source];
  }
  function choose(i,move=false) {
    index=i;
    const r=selected();
    const rows=$('filmList').children;
    for (let j=0;j<rows.length;j++) rows[j].setAttribute('aria-current',j===i);
    $('commands').hidden=!r;
    $('raceData').replaceChildren();
    if (!r) {
      $('badge').textContent='SCUD RACE REDUX';
      $('track').textContent=items.length?'No matches':'Your first race';
      $('vehicle').textContent=items.length?'Change the filter to see more races.':'Drive a race to save it here automatically.';
      if (move) focus($('import'));
      return;
    }
    if (move) {
      focus(rows[i]);
      rows[i].scrollIntoView({block:'nearest'});
    }
    $('track').textContent=course(r);
    $('vehicle').textContent=car(r);
    $('badge').textContent=mode(r)+'  /  '+(r.rules.reverse && r.course!==4?'Reverse':'Forward');
    const details=[
      ['Driver',r.driver+'  ·  P'+r.rules.playerNumber],
      ['Setup',(r.gear?'Manual':'Automatic')+'  /  '+(r.paint && !r.paint.endsWith('-STOCK-STOCK')?'GT Studio':'Factory')],
      ['Result',status(r)+'  ·  '+r.laps+' '+(r.laps===1?'lap':'laps')],
      ['Race time',r.ticks?ScudAP.timing.format(r.ticks):duration(r.fields-r.start)+' playback']
    ];
    if (r.splits.length) details.push(['Best lap',ScudAP.timing.format(Math.min(...r.splits))]);
    for (const [name,value] of details) {
      const dt=document.createElement('dt'),dd=document.createElement('dd');
      dt.textContent=name; dd.textContent=value;
      $('raceData').append(dt,dd);
    }
  }
  function render(hash) {
    shown=items.filter(matches);
    $('replayCount').textContent=shown.length+' / '+items.length+' RECORDINGS';
    $('filter').textContent=filters[filter]+'  ▸';
    const list=$('filmList');
    list.replaceChildren();
    shown.forEach((r,i)=>{
      const row=document.createElement('button');
      row.className='film';
      row.innerHTML='<i>▶︎</i><span><b></b><small></small></span><time></time>';
      row.querySelector('b').textContent=course(r);
      row.querySelector('small').textContent=date(r)+'  ·  '+car(r);
      row.querySelector('time').textContent=duration(r.fields-r.start);
      row.onclick=()=>choose(i,true);
      list.appendChild(row);
    });
    choose(Math.max(0,shown.findIndex(r=>r.hash===hash)),true);
  }
  async function refresh(text='',hash) {
    const result=await storage.list();
    items=result.items;
    $('destination').textContent=result.folder;
    $('destination').title=result.folder;
    render(hash);
    message([text, result.pending?result.pending+' stored locally. Check folder access.':'',
      result.skipped?result.skipped+' invalid or incompatible files skipped.':''].filter(Boolean).join('  '));
  }
  async function run(work) {
    if (busy) return;
    busy=true;
    lib.setAttribute('aria-busy','true');
    try { await work(); }
    catch(e) { message(e.message || 'Could not access the selected file.'); }
    finally { busy=false; lib.removeAttribute('aria-busy'); }
  }
  function open(source,text) {
    shell.phase='library';
    host.hidden=lib.hidden=false;
    delete host.dataset.viewer;
    player.hidden=true;
    $('folder').hidden=!storage.android;
    hints(source||(matchMedia('(pointer:coarse)').matches?'touch':'keyboard'));
    startPad();
    message('Opening archive…');
    void run(async()=>{
      await storage.choose();
      await refresh(text||sessionStorage.getItem('srr-warning')||'',sessionStorage.getItem('srr-selected'));
      sessionStorage.removeItem('srr-warning');
    });
  }
  $('libBack').onclick=()=>{
    if (busy) return;
    lib.hidden=true;
    cancelAnimationFrame(frame);
    shell.openMenu();
  };
  $('folder').onclick=()=>run(async()=>{
    await storage.choose(true);
    await refresh();
  });
  $('filter').onclick=()=>{
    if (busy) return;
    filter=(filter+1)%filters.length;
    render();
  };
  $('import').onclick=()=>{ if (!busy) $('srrFile').click(); };
  $('srrFile').onchange=()=>run(async()=>{
    const file=$('srrFile').files[0];
    $('srrFile').value='';
    if (!file) return;
    if (!/\.srr$/i.test(file.name)||file.size>ScudReplayFormat.MAX_BYTES) throw Error('Choose an .srr file up to 8 MiB.');
    const text=await file.text();
    await ScudReplayFormat.unpack(text);
    const hash=text.slice(5,69);
    filter=0;
    if (items.some(r=>r.hash===hash)) { render(hash); message('Already in the archive.'); return; }
    await storage.store(text);
    await refresh('Replay imported.',hash);
  });
  $('watch').onclick=()=>{
    if (busy || !selected()) return;
    sessionStorage.setItem('srr-selected',selected().hash);
    shell.phase='launcher';
    lib.hidden=true;
    window.ScudAP?.client?.disconnect?.();
    void shell.arcade.playReplay(selected().ref);
  };
  $('share').onclick=()=>run(async()=>{
    if (await storage.share(selected())) message('Replay exported.');
  });
  const dialog=$('deleteReplay');
  $('remove').onclick=()=>{
    if (busy || !selected()) return;
    const r=selected();
    dialog.querySelector('p').textContent=course(r)+' · '+r.driver+' · '+date(r)+'. This deletes the saved file.';
    dialog.showModal();
    focus($('keep'));
  };
  $('keep').onclick=()=>dialog.close();
  $('erase').onclick=()=>run(async()=>{
    dialog.close();
    await storage.remove(selected());
    await refresh('Replay deleted.');
  });

  function reveal() {
    clearTimeout(hideTimer);
    $('transport').hidden=false;
    if (!api.viewer?.paused) hideTimer=setTimeout(()=>{ $('transport').hidden=true; },3400);
  }
  function watch(v) {
    host.dataset.viewer='';
    document.documentElement.classList.add('redux-viewer');
    $('watchName').textContent=course(v.record)+'  /  '+v.record.driver;
    $('timeline').min=v.record.start;
    $('timeline').max=v.record.fields-1;
    startPad();
    reveal();
  }
  function update(v) {
    const r=v.record;
    if (shell.phase==='replay-load' && !v.ended) {
      root.querySelector('#load p').textContent='Preparing replay  '+Math.floor(v.field*100/(v.target+1))+'%';
      return;
    }
    if (player.hidden || host.hidden) {
      host.hidden=player.hidden=false;
      reveal();
    }
    $('watchState').textContent=v.ended|| (v.paused?'Paused':'Playing');
    $('toggle').textContent=v.ended?'Replay':v.paused?'Resume':'Pause';
    if (v.paused) reveal();
    if (!$('timeline').matches(':active')) $('timeline').value=v.field-1;
    player.querySelector('time').textContent=duration(v.field-r.start)+' / '+duration(r.fields-r.start);
  }
  function seek(target) {
    if (!api.viewer?.host) return;
    player.hidden=true;
    api.seek(target);
  }
  $('libExit').onclick=()=>{player.hidden=true;shell.phase='launcher';shell.arcade.exitReplay();};
  $('toggle').onclick=()=>{
    if (api.viewer.ended) return $('restart').click();
    api.pause(!api.viewer.paused);
    reveal();
  };
  $('timeline').onchange=e=>seek(+e.target.value);
  $('restart').onclick=()=>seek(api.viewer.record.start);
  $('forward').onclick=()=>seek(api.viewer.field+575);
  $('rewind').onclick=()=>seek(api.viewer.field-575);
  player.onpointermove=player.onclick=reveal;
  function key(action) {
    if (api.watching) {
      if (action==='back') return $('libExit').click();
      if (shell.phase!=='watch') return;
      reveal();
      const target={select:'toggle',up:'restart',left:'rewind',right:'forward'}[action];
      if (target) $(target).click();
      return;
    }
    if (busy) return;
    const el=root.activeElement;
    if (dialog.open) {
      if (action==='back') dialog.close();
      else if (action==='select') el?.click();
      else focus(el===$('keep')?$('erase'):$('keep'));
      return;
    }
    if (action==='back') return $('libBack').click();
    if (action==='filter') return $('filter').click();
    if (action==='select') return el?.classList.contains('film')?$('watch').click():el?.click();
    const step=action==='left'||action==='up'?-1:1;
    if (action==='up'||action==='down') {
      if (shown.length) choose((index+step+shown.length)%shown.length,true);
      else focus($('filter'));
      return;
    }
    const actions=[...root.querySelectorAll('#commands button,#import,#folder,#filter')].filter(b=>b.getClientRects().length);
    const i=actions.indexOf(el);
    focus(actions[i<0?(step>0?0:actions.length-1):(i+step+actions.length)%actions.length]);
  }
  function visible() { return ['library','watch','replay-load'].includes(shell.phase); }
  addEventListener('keydown',e=>{
    if (!visible()) return;
    e.stopImmediatePropagation();
    if (e.code==='Tab') return;
    e.preventDefault();
    const cmd={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',Enter:'select',
      NumpadEnter:'select',Space:'select',Escape:'back',KeyF:'filter'}[e.code];
    if (!cmd || (e.repeat && !['up','down'].includes(cmd))) return;
    hints('keyboard');
    key(cmd);
  },true);
  function startPad() {
    cancelAnimationFrame(frame);
    previous=undefined;
    function poll() {
      if (!visible()) return;
      const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected);
      const hit=i=>pad?.buttons[i]?.pressed;
      const x=pad?.axes[0]||0,y=pad?.axes[1]||0;
      const cmd=hit(1)?'back':hit(0)||hit(9)?'select':hit(3)?'filter':hit(12)||y<-.6?'up':
        hit(13)||y>.6?'down':hit(14)||x<-.6?'left':hit(15)||x>.6?'right':null;
      if (cmd && previous===null) {
        hints(/sony|dualshock|dualsense|054c/i.test(pad.id)?'sony':'pad');
        key(cmd);
      }
      previous=cmd;
      frame=requestAnimationFrame(poll);
    }
    frame=requestAnimationFrame(poll);
  }
  api.ui={open,watch,update};
})();
