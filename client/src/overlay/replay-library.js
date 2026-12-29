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
        <div class="poster"><span id="replayBadge"></span><strong id="track"></strong><b id="vehicle"></b></div>
        <dl id="raceData"></dl>
        <div class="tools" id="commands"><button id="watch">▶︎ Play</button><button id="share">Export</button><button id="remove">Delete</button></div>
      </article>
      <div id="libraryMessage" role="status"></div>
      <footer><button id="libBack">BACK</button><span id="libHints"></span></footer>
      <dialog id="deleteReplay"><small>RACE ARCHIVE</small><h2>Delete replay?</h2><p></p>
        <button id="keep">Cancel</button><button id="erase">Delete</button></dialog>
    </section>
    <section id="playback" hidden aria-label="Replay viewer">
      <div id="driverTags" aria-hidden="true"></div>
      <div id="inputHUD" hidden>
        <svg id="steerWheel" viewBox="0 0 48 48" role="img" aria-label="Steering">
          <circle cx="24" cy="24" r="20" fill="none" stroke="#e5f3ff" stroke-width="5"/>
          <path fill="#e5f3ff" d="M4 19h40v5l-14 4-3 16h-6l-3-16-14-4z"/>
          <circle cx="24" cy="24" r="4" fill="#10233e"/>
          <path stroke="#ffab27" stroke-width="6" d="M24 1v10"/>
        </svg>
        <div><div aria-label="Throttle"><i id="replayGas"></i></div>
          <div aria-label="Brake"><i id="replayBrake"></i></div></div>
      </div>
      <div id="transport">
        <div class="readout"><b id="watchState"></b><button id="showInputs" aria-pressed="false" aria-controls="inputHUD" title="Driver inputs (I / D-pad down)">Inputs</button><span id="watchName"></span>
          <button id="showTags" hidden aria-pressed="true" aria-controls="driverTags" title="Driver markers (M / L3)">Tags</button>
          <button id="followDriver" hidden title="Next driver (V / R3)"></button>
          <span id="frameCount"></span><time></time></div>
        <input type="range" id="timeline" aria-label="Replay position" step="1">
        <div class="deck">
          <div>
            <button id="camera" title="Cycle camera (C)"><svg viewBox="0 0 24 24"><path d="M2 6h13v12H2z M17 10l5-4v12l-5-4z"/></svg><span></span></button>
            <button id="freecam" title="Free camera (F)" aria-pressed="false">Freecam</button>
          </div>
          <div class="steps">
            <button id="backFive" aria-label="Back 5 frames" data-step="-5"><svg viewBox="0 0 24 24"><path d="M12 5v14L2 12z M22 5v14l-10-7z"/></svg>5</button>
            <button id="backOne" aria-label="Back 1 frame" data-step="-1"><svg viewBox="0 0 24 24"><path d="M4 5h3v14H4z M20 5v14L8 12z"/></svg>1</button>
            <button id="toggle" aria-label="Pause"><svg viewBox="0 0 24 24"><path id="pauseIcon" d="M5 3h5v18H5z M14 3h5v18h-5z"/><path id="playIcon" d="M6 2v20l16-10z"/></svg></button>
            <button id="nextOne" aria-label="Forward 1 frame" data-step="1">1<svg viewBox="0 0 24 24"><path d="M17 5h3v14h-3z M4 5v14l12-7z"/></svg></button>
            <button id="nextFive" aria-label="Forward 5 frames" data-step="5">5<svg viewBox="0 0 24 24"><path d="M2 5v14l10-7z M12 5v14l10-7z"/></svg></button>
          </div>
          <div>
            <button id="hideUI" title="Hide controls (H)"><svg viewBox="0 0 24 24"><path d="M2 12Q12-2 22 12Q12 26 2 12ZM4 3l16 18" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>Hide UI</button>
            <button id="libExit" title="Return to library (Esc)">Library</button>
          </div>
        </div>
        <div id="camTips" hidden>Drag to look · WASD to move · Q / E for height · R to reset</div>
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
    window.ScudReplayCache.prime(r,shell.arcade.studioRenderer());
    const rows=$('filmList').children;
    for (let j=0;j<rows.length;j++) rows[j].setAttribute('aria-current',j===i);
    $('commands').hidden=!r;
    $('raceData').replaceChildren();
    if (!r) {
      $('replayBadge').innerHTML=shell.logo;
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
    $('replayBadge').textContent=mode(r)+'  /  '+(r.rules.reverse && r.course!==4?'Reverse':'Forward');
    $('replayBadge').textContent+=r.cacheBytes?'  /  Cached · '+Math.ceil(r.cacheBytes/1048576)+' MiB RAM':
      r.diskBytes?'  /  Quick start':'  /  Prepare on play';
    const details=[
      ['On disk',r.diskBytes?((r.fileBytes+r.diskBytes)/1e6).toFixed(2)+' MB incl. index':(r.fileBytes/1024).toFixed(1)+' KiB'],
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
    const [sizes,starts]=await Promise.all([window.ScudReplayCache.sizes(),window.ScudReplayCache.starts()]);
    items=result.items;
    for (const item of items) {
      item.cacheBytes=sizes.get(item.hash);
      item.diskBytes=starts.get(item.hash)?.bytes;
    }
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
    message('');
    return run(async()=>{
      await storage.choose();
      await refresh(text||sessionStorage.getItem('srr-warning')||'',sessionStorage.getItem('srr-selected'));
      sessionStorage.removeItem('srr-warning');
    });
  }
  $('libBack').onclick=()=>{
    if (busy) return;
    lib.hidden=true;
    window.ScudReplayCache.prime();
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
    void api.open(selected().ref);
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

  const deck=$('transport'), timeline=$('timeline');
  let manualHide=false,held,repeatTimer,drag,scrubbing=false,wasPaused;
  const keys=new Set();
  const inputHUD=$('inputHUD'),wheel=$('steerWheel'),gas=$('replayGas'),brake=$('replayBrake');
  function drawInputs(v,n) {
    if(inputHUD.hidden || n<v.record.start || n>=v.record.fields) return;
    const levels=v.inputLevels??=window.ScudReplayFormat.inputLevels(v.record);
    const offset=n*3;
    const steer=levels[offset]-128;
    wheel.style.transform='rotate('+(steer*135/(steer<0?128:127))+'deg)';
    gas.style.transform='scaleX('+levels[offset+1]/255+')';
    brake.style.transform='scaleX('+levels[offset+2]/255+')';
  }
  $('showInputs').onclick=()=>{
    const v=api.viewer;
    if(!v) return;
    inputHUD.hidden=!inputHUD.hidden;
    $('showInputs').setAttribute('aria-pressed',String(!inputHUD.hidden));
    drawInputs(v,v.field-1);
    reveal(true);
  };
  function reveal(force=false) {
    if (force) manualHide=false;
    if (manualHide) return;
    inputHUD.style.visibility='';
    clearTimeout(hideTimer);
    deck.hidden=false;
    if (!api.viewer?.paused && !held && !scrubbing) hideTimer=setTimeout(()=>{ deck.hidden=true; },4800);
  }
  function hide() {
    clearTimeout(hideTimer);
    deck.hidden=manualHide=true;
    inputHUD.style.visibility='hidden';
  }
  const tags=$('driverTags');
  // Arcade-style block letters. Build the vector badges just once per race.
  const glyphs={
    1:'M2 3 6 0H10V20H5V6L2 8Z',
    2:'M0 3 3 0H10L12 2V10L4 15V16H12V20H0V13L8 8V4H4V7H0Z',
    3:'M0 0H10L12 2V8L10 10 12 12V18L10 20H0V16H8V12H3V8H8V4H0Z',
    4:'M5 0H9L4 10V11H7V6H11V11H13V15H11V20H7V15H0V10Z',
    5:'M0 0H12V4H4V8H10L12 10V18L10 20H0V16H8V12H0Z',
    6:'M0 4 4 0H12V4H5L4 5V8H10L12 10V18L10 20H2L0 18ZM4 12V16H8V12Z',
    7:'M0 0H12V5L6 20H1L8 4H4V7H0Z',
    8:'M0 2 2 0H10L12 2V8L10 10 12 12V18L10 20H2L0 18V12L2 10 0 8ZM4 4V8H8V4ZM4 12V16H8V12Z',
    P:'M0 0H10L12 2V11L10 13H4V20H0ZM4 4V9H8V4Z',
    Y:'M0 0H4V6L6 9 8 6V0H12V8L8 13V20H4V13L0 8Z',
    O:'M0 2 2 0H10L12 2V18L10 20H2L0 18ZM4 4V16H8V4Z',
    U:'M0 0H4V16H8V0H12V18L10 20H2L0 18Z'
  };
  function driverBadge(id,you) {
    const colors=['#ff343a','#1762ff','#ffe423','#32e840','#f953ed','#17def5','#ff822c','#aa77ff'];
    const color=you?'#ffad16':colors[id];
    const label=you?'YOU':(id+1)+'P';
    const tag=document.createElement('b');
    tag.hidden=true;
    tag.setAttribute('data-label',label);
    tag.innerHTML=`<svg viewBox="0 0 46 40">
      <defs><linearGradient id="ink${id}" x2="0" y2="1">
        <stop stop-color="#fff"/><stop offset=".22" stop-color="${color}"/>
        <stop offset=".74" stop-color="${color}"/><stop offset="1" stop-color="${you?'#ff6710':color}"/>
      </linearGradient></defs>
      <g stroke="#070b17" stroke-width="2.6" stroke-linejoin="round" paint-order="stroke">
        <g fill="url(#ink${id})" fill-rule="evenodd">
          ${[...label].map((c,i)=>'<path transform="translate('+((you?3:10)+14*i)+' 2)" d="'+glyphs[c]+'"/>').join('')}
        </g>
        <path fill="#ffe921" d="M19 25H27V31H31L23 38 15 31H19Z"/>
        <path stroke="none" fill="#fff992" d="M19 25H22V34L18 31H19Z"/>
      </g></svg>`;
    return tag;
  }
  function positionTags(list) {
    // Stack close drivers above one another, giving YOU first choice.
    const used=[];
    const size=Math.max(26,Math.min(76,innerHeight*.078));
    for(const tag of list){
      const el=tags.children[tag.id];
      if(!el)continue;
      const scale=tag.you?1:Math.min(1,Math.max(.64,1.08-tag.depth*.009));
      const width=size*scale,half=width*(tag.you ? .49 : .34),height=width*40/46;
      const anchor=Math.min(innerWidth-half,Math.max(half,tag.x*innerWidth));
      const bottom=tag.y*innerHeight;
      let best;
      // Try compact columns on either side before covering the speedometer.
      for(const offset of [0,-1,1,-2,2,-3,3,-4,4]){
        const x=anchor+offset*size*.85;
        if(x<half || x>innerWidth-half)continue;
        let y=bottom,hit;
        while((hit=used.find(t=>Math.abs(t.x-x)<t.half+half+2 && y>t.top-2 && y-height<t.y+2)))y=hit.top-2;
        if(y<height)continue;
        const hud=Math.abs(x/innerWidth-.5)<.1 && y-height<innerHeight*.216;
        const cost=bottom-y+Math.abs(offset)*size*2.7+(hud?size*3:0);
        if(!best || cost<best.cost)best={id:tag.id,x,y,half,top:y-height,cost};
      }
      if(!best)continue;
      used.push(best);
      el.style.width=width+'px';
      el.style.left=(100*best.x/innerWidth)+'%';
      el.style.top=(100*best.y/innerHeight)+'%';
    }
    for(let i=0;i<tags.children.length;i++)tags.children[i].hidden=!used.some(t=>t.id===i);
  }
  $('showTags').onclick=()=>{
    const v=api.viewer;
    if(!v?.record.network)return;
    const enabled=v.camera.markers=!v.camera.markers;
    $('showTags').setAttribute('aria-pressed',String(enabled));
    tags.hidden=!enabled;
    if(v.paused || v.held)v.host?.draw?.(1);
    reveal(true);
  };
  function watch(v) {
    tags.replaceChildren();
    $('showTags').hidden=!v.record.network;
    tags.hidden=!v.record.network || !v.camera.markers;
    if(v.record.network){
      $('showTags').setAttribute('aria-pressed',String(v.camera.markers));
      for(let i=0;i<v.camera.nodes;i++){
        tags.append(driverBadge(i,i===v.camera.owner));
      }
      v.camera.onLabels=positionTags;
    }
    host.dataset.viewer='';
    document.documentElement.classList.add('redux-viewer');
    $('watchName').textContent=course(v.record)+'  /  '+v.record.driver;
    timeline.min=v.record.start;
    timeline.max=v.record.fields-1;
    startPad();
    reveal(true);
  }
  function update(v) {
    const r=v.record;
    if (shell.phase==='replay-load' && !v.ended) return;
    const failed=v.ended && v.ended!=='Replay complete';
    if (player.hidden || host.hidden) {
      host.hidden=player.hidden=false;
      reveal(true);
    }
    if (failed) reveal(true);
    const n=Math.max(r.start,v.field-1);
    const buffering=v.waiting || (v.buffering && !v.paused);
    player.toggleAttribute('data-wait',!!buffering && !v.ended);
    $('watchState').textContent=v.ended || (buffering?'':v.paused?'Paused':'Playing');
    $('watchName').textContent=course(r)+'  /  '+r.driver;
    $('toggle').dataset.paused=v.paused;
    const label=v.ended?'Restart':v.paused?'Play':'Pause';
    $('toggle').setAttribute('aria-label',label);
    $('toggle').title=label+' (Space)';
    if (v.paused || buffering) reveal();
    if (!scrubbing) timeline.value=v.goal??n;
    const percent=field=>100*Math.max(0,field-r.start)/Math.max(1,v.target-r.start)+'%';
    timeline.style.setProperty('--indexed',percent(v.head));
    timeline.style.setProperty('--played',percent(Math.min(n,v.head)));
    timeline.disabled=$('toggle').disabled=!!failed;
    for (const b of player.querySelectorAll('[data-step]')) b.disabled=!!failed;
    $('frameCount').textContent='F '+(n-r.start+1)+' / '+(r.fields-r.start);
    player.querySelector('time').textContent=duration(n-r.start)+' / '+duration(r.fields-1-r.start);
    $('camera').querySelector('span').textContent=v.camera.free?'Cycle':v.camera.name;
    $('camera').setAttribute('aria-label','Change camera · '+v.camera.name);
    $('followDriver').hidden=!r.network;
    if(r.network) {
      const label='P'+(v.camera.driver+1);
      $('followDriver').textContent=label+' ›';
      $('followDriver').setAttribute('aria-label','Following '+label+' · Next driver (V / R3)');
      $('watchName').textContent=course(r)+'  /  Camera '+label+'  ·  Recorded by '+r.driver;
    }
    $('freecam').setAttribute('aria-pressed',v.camera.free);
    $('camTips').hidden=!v.camera.free;
    if (v.camera.free) $('camTips').textContent=matchMedia('(pointer:coarse)').matches?
      'Drag left half to move · Drag right half to look · Two fingers for height':
      'Drag to look · WASD to move · Q / E for height · R to reset';
  }
  function cancelHold() {
    clearTimeout(repeatTimer);
    held=null;
    api.hold(false);
  }
  function hold(source,delta) {
    cancelHold();
    held=source;
    api.hold(true);
    reveal();
    api.step(delta);
    function repeat() {
      if (held!==source || shell.phase!=='watch') return;
      const v=api.viewer;
      // Wait until the last requested picture is visible.
      if (v.goal==null) api.step(delta);
      repeatTimer=setTimeout(repeat,65);
    }
    repeatTimer=setTimeout(repeat,310);
  }
  for (const b of player.querySelectorAll('[data-step]')) {
    b.title=b.getAttribute('aria-label')+' · Hold to repeat';
    b.onpointerdown=e=>{
      if (!e.isPrimary || e.button!==0) return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      hold(b,+b.dataset.step);
    };
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>{ if (held===b) cancelHold(); };
    b.oncontextmenu=e=>e.preventDefault();
    b.onclick=e=>{ if (!e.detail) api.step(+b.dataset.step); };
  }
  $('libExit').onclick=()=>{
    shell.phase='launcher';
    cancelHold();
    player.hidden=true;
    shell.loading();
    void api.close().finally(()=>shell.arcade.exitReplay());
  };
  $('toggle').onclick=()=>{
    const v=api.viewer;
    if (v.ended) api.seek(v.record.start,false);
    else api.pause(!v.paused);
    reveal();
  };
  timeline.onpointerdown=()=>{
    scrubbing=true;
    wasPaused=api.viewer.paused;
    api.pause();
  };
  timeline.oninput=()=>api.seek(+timeline.value,scrubbing || api.viewer.paused);
  timeline.onchange=()=>{
    const v=api.viewer;
    if (!scrubbing && +timeline.value!==(v.goal??v.field-1)) api.seek(+timeline.value);
  };
  function finishScrub() {
    if (!scrubbing) return;
    scrubbing=false;
    api.seek(+timeline.value,wasPaused);
    reveal();
  }
  window.addEventListener('pointerup',finishScrub);
  window.addEventListener('pointercancel',finishScrub);
  function camera(action,...args) {
    const v=api.viewer;
    if (shell.phase!=='watch') return;
    v.camera[action](...args);
    if (v.paused || v.held) v.host?.draw?.(1);
    if (action==='toggle' || action==='cycle' || action==='follow') { update(v); reveal(); }
  }
  $('camera').onclick=()=>camera('cycle');
  $('followDriver').onclick=()=>camera('follow');
  $('freecam').onclick=()=>camera('toggle');
  $('hideUI').onclick=hide;
  player.onpointerdown=e=>{
    if (e.target!==player) { reveal(); return; }
    if (!e.isPrimary && drag) { drag.lift=true; return; }
    player.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,move:e.pointerType==='touch' && e.clientX<innerWidth/2};
  };
  player.onpointermove=e=>{
    if (!drag) { if (e.pointerType==='mouse') reveal(); return; }
    if (drag.id!==e.pointerId || !api.viewer.camera.free) return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if (!drag.moved && Math.hypot(dx,dy)<3) return;
    Object.assign(drag,{moved:true,x:e.clientX,y:e.clientY});
    if (drag.lift) camera('move',0,-dy*.025,0);
    else if (drag.move) camera('move',dx*.025,0,-dy*.025);
    else camera('look',dx*.005,dy*.005);
  };
  player.onpointerup=e=>{
    if (!drag) return;
    if (drag.id!==e.pointerId) { drag.lift=false; return; }
    if (!drag.moved) reveal(true);
    drag=null;
  };
  player.onpointercancel=()=>{drag=null;};
  player.onwheel=e=>{
    if (!api.viewer.camera.free || e.target!==player) return;
    e.preventDefault();
    camera('move',0,0,-e.deltaY*.008);
  };
  function key(action) {
    if (api.watching) {
      if (action==='back') return $('libExit').click();
      if (shell.phase!=='watch') return;
      const v=api.viewer;
      if (action==='hide') return deck.hidden?reveal(true):hide();
      reveal();
      if (action==='select') $('toggle').click();
      if (action==='up') api.seek(v.record.start);
      if (action==='left' || action==='right') api.seek((v.goal??v.field-1)+(action==='left'?-575:575));
      if (action==='filter') $('freecam').click();
      if (action==='tags' && v.record.network) $('showTags').click();
      if (action==='inputs') $('showInputs').click();
      if (action==='camera') $('camera').click();
      if (action==='driver' && v.record.network) $('followDriver').click();
      return;
    }
    if (busy) return;
    if (action==='back') shell.arcade?.menuSound?.('back');
    else if (action!=='select' && action!=='filter') shell.arcade?.menuSound?.('move');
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
  const steps={Comma:-1,Period:1,BracketLeft:-5,BracketRight:5};
  addEventListener('keydown',e=>{
    if (shell.modeTransition?.()) return;
    if (!visible()) return;
    e.stopImmediatePropagation();
    if (e.code==='Tab') return;
    e.preventDefault();
    if (shell.phase==='watch') {
      if(e.code==='KeyM'){if(!e.repeat)key('tags');return;}
      if(e.code==='KeyV'){if(!e.repeat)key('driver');return;}
      if (e.code==='KeyI') {
        if (!e.repeat) key('inputs');
        return;
      }
      if (e.code in steps) {
        if (!e.repeat) hold(e.code,steps[e.code]);
        return;
      }
      if (api.viewer.camera.free) {
        keys.add(e.code);
        if (e.code==='KeyR') camera('reset');
      }
    }
    const cmd={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',Enter:'select',
      NumpadEnter:'select',Space:'select',Escape:'back',KeyF:'filter',KeyC:'camera',KeyH:'hide'}[e.code];
    if (!cmd || (!api.watching && ['camera','hide'].includes(cmd)) ||
      (e.repeat && (api.watching || !['up','down'].includes(cmd)))) return;
    hints('keyboard');
    key(cmd);
  },true);
  addEventListener('keyup',e=>{
    keys.delete(e.code);
    if (held===e.code) cancelHold();
  },true);
  function release() { cancelHold(); keys.clear(); drag=null; scrubbing=false; }
  addEventListener('blur',release);
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) release(); });
  function startPad() {
    cancelAnimationFrame(frame);
    previous=undefined;
    let last=performance.now();
    function poll(now) {
      if (!visible()) return;
      if (shell.modeTransition?.()) { frame=requestAnimationFrame(poll); return; }
      const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected);
      const hit=i=>pad?.buttons[i]?.pressed;
      const axis=i=>Math.abs(pad?.axes[i]||0)>.16?pad.axes[i]:0;
      const watch=shell.phase==='watch', free=watch && api.viewer.camera.free;
      const dt=Math.min((now-last)/1000,.05);
      last=now;
      if (free) {
        const down=code=>Number(keys.has('Key'+code));
        const dx=axis(0)+down('D')-down('A'),dz=-axis(1)+down('W')-down('S'),dy=down('E')-down('Q');
        if (dx || dy || dz) camera('move',dx*dt*6,dy*dt*6,dz*dt*6);
        if (axis(2) || axis(3)) camera('look',axis(2)*dt*2,axis(3)*dt*2);
      }
      const x=free?0:axis(0),y=free?0:axis(1);
      const step=watch && (hit(4)?-1:hit(5)?1:hit(6)?-5:hit(7)?5:0);
      const cmd=hit(1)?'back':hit(0)||hit(9)?'select':hit(3)?'filter':watch && hit(2)?'camera':
        watch && hit(10)?'tags':watch && hit(11)?'driver':watch && hit(8)?'hide':watch && hit(13)?'inputs':step|| (hit(12)||y<-.6?'up':hit(13)||y>.6?'down':
        hit(14)||x<-.6?'left':hit(15)||x>.6?'right':null);
      if (held==='pad' && previous!==cmd) cancelHold();
      if (cmd && (previous===null || (typeof cmd==='number' && cmd!==previous))) {
        hints(/sony|dualshock|dualsense|054c/i.test(pad.id)?'sony':'pad');
        if (typeof cmd==='number') hold('pad',cmd);
        else key(cmd);
      }
      previous=cmd;
      frame=requestAnimationFrame(poll);
    }
    frame=requestAnimationFrame(poll);
  }
  api.ui={open,watch,update,drawInputs};
})();
