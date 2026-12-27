'use strict';
(() => {
  const shell=window.ScudRedux, garage=window.ScudAP.garage, paint=window.ScudAPPaint;
  if (!shell || !garage) return;
  const root=document.getElementById('redux').shadowRoot;
  const css=document.createElement('link');
  css.rel='stylesheet'; css.href='/ap/gt-studio.css';
  const page=document.createElement('section');
  page.id='gt'; page.hidden=true;
  page.innerHTML=`<header><b>GT STUDIO</b><span id="driver"></span></header>
    <div class="bay">
      <div class="ceiling"></div><div class="wall"></div><div class="floor"></div>
      <div class="podium"></div><div class="shadow"></div>
      <div class="badge"><small id="fleet"></small><div id="make"></div><strong id="type"></strong></div>
      <canvas aria-label="Real3D vehicle preview. Drag to rotate."></canvas>
      <button id="loading"><span></span><i></i></button>
      <div class="viewer">
        <button data-act="inspect"></button>
        <button data-act="spin"></button><button data-act="compare">Compare</button>
        <button data-act="undo">Undo</button><button data-act="redo">Redo</button>
      </div>
      <div class="fleet"><button data-act="prev" aria-label="Previous car">‹</button>
        <div id="cars"></div><button data-act="next" aria-label="Next car">›</button></div>
    </div>
    <aside><div id="heading"></div><div id="controls"></div><p id="tip"></p></aside>
    <div id="toast" role="status" aria-live="polite" hidden></div>
    <footer><button data-act="back">BACK</button><div id="guide"></div></footer>`;
  root.append(css,page);
  const $=q=>page.querySelector(q), panel=$('#controls'), canvas=$('canvas');
  const order=[0,2,1,3], fields=['primary','secondary','rims'], finishes=['standard','matte','metallic'];
  const palette=['#eb252a','#ff831a','#ffd330','#7fea37','#08c094','#25cdf4','#2366e8','#823ee7','#fa458a','#f8f8f1','#9199a8','#11151e'];
  const stock={primary:null,secondary:null,rims:null,finish:'standard',number:''};
  const items=[
    ['Primary','M3 4h15v6H3z M18 7h3v6h-9v3 M10 16h4v6h-4z','Change the main body color.'],
    ['Secondary','M12 2Q5 11 5 14a7 7 0 0 0 14 0Q19 11 12 2z M9 14q0 3 3 3','Style the stripes and contrasting body panels.'],
    ['Wheels & tires','M12 2a10 10 0 1 1-.01 0M12 6a6 6 0 1 1-.01 0M12 6v6l-4 4m4-4 4 4','Set rim colors, sidewalls and tread.'],
    ['Finish','M10 3l2 7 7 2-7 2-2 7-2-7-6-2 6-2zM19 2v6m-3-3h6','Choose a finish for factory or custom paint.'],
    ['Race number','M10 3 6 21M18 3l-4 18M4 9h17M3 15h17','Edit digits, ink and the color behind your number.'],
    ['Window tint','M3 17l2-10 14-2 2 12H3zM10 7l-1 10M13 13l3-4M16 14l2-3','Tint the reflective glass while preserving transparency.'],
    ['Decals','M3 4h17v11l-5 5H3zM14 20v-6h6M7 9h8M7 13h3','Edit individual sponsor and team graphics.'],
    ['My liveries','M3 4h14l4 4v13H3zM7 4v6h9V4M7 21v-7h10v7','Save, load or delete up to five designs for this car.'],
    ['Paint code','M9 5l-7 7 7 7M15 5l7 7-7 7','Share a design or import a code from another player.'],
    ['Factory reset','M4 12a8 8 0 1 0 3-6L3 9M3 3v6h6','Restore the original car. Your saved liveries stay in place.']
  ];
  const icon=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const wrap=(i,n)=>(i%n+n)%n, clamp=(x,max=1)=>Math.max(0,Math.min(max,x));
  const num=i=>String(i).padStart(2,'0');
  const color=(d,k)=>d[k]||(k==='rearRims' && (d.rims||garage.cars[id].rims))||garage.cars[id][k]||({sidewall:'#24262a',tread:'#18191c',glass:'#63839f',ink:id>=2?'#d62922':'#171922',paper:'#eeeeee'})[k]||'#ffffff';
  const chip=c=>`<i class="chip" style="background:${c}"></i>`;
  const history=garage.cars.map(()=>({undo:[],redo:[]}));
  let id, device, leave, mode, index, actions, editor, draft, channel, hsv, preset, prompt;
  let digit=-1, slotPreview=null;
  let inspecting, view, frame, angle, spin, compare, dirty, last, held, repeatAt, since, notifyTimer;
  function toast(text) {
    clearTimeout(notifyTimer);
    $('#toast').textContent=text; $('#toast').hidden=false;
    notifyTimer=setTimeout(()=>{ $('#toast').hidden=true; },2300);
  }
  function hints(source=device) {
    device=source;
    const pad=source==='pad'||source==='sony', sony=source==='sony', touch=source==='touch';
    const precision=mode==='color' && digit>=0 && !inspecting;
    const pairs=precision ? [['← →','Digit'],['↑ ↓','Adjust'],[pad?(sony?'×':'A'):'Enter','Apply'],[pad?(sony?'○':'B'):'Esc','Sliders']] : inspecting && !touch ? [[pad?'RS':'J L','Rotate'],[pad?(sony?'□':'X'):'Space','Auto spin'],
      [pad?(sony?'△':'Y'):'C','Compare'],[pad?(sony?'○':'B'):'Esc','Editor']] : touch ? [['Drag','Rotate'],['Tap','Select']] : [
      [pad?'D-pad':'↑ ↓ ← →',mode==='color'?'Adjust':'Move'],
      [pad?(sony?'×':'A'):'Enter',mode==='color'?'Apply':'Select'],
      [pad?(sony?'○':'B'):'Esc','Back'],
      [pad?'RS':'J L','Rotate'],
      ...(mode==='color'?[[pad?(sony?'L1 R1':'LB RB'):'Q E','HEX']]:[]),
      ...(mode==='main'?[[pad?(sony?'L1 R1':'LB RB'):'Q E','Car'],[pad?(sony?'△':'Y'):'C','Compare']]:[])
    ];
    const labels=touch?[]:pad?['R3',sony?'□':'X',sony?'△':'Y',sony?'L2':'LT',sony?'R2':'RT']:['I','Space','C','Z','Y'];
    $('.viewer').querySelectorAll('button').forEach((b,i)=>{b.dataset.shortcut=labels[i]||'';});
    $('#guide').innerHTML=pairs.map(([key,label])=>`<span><kbd>${key}</kbd>${label}</span>`).join('');
  }
  function carInfo() {
    const [make,...type]=garage.cars[id].name.split(' ');
    $('#fleet').textContent='GT CLASS   /   '+num(order.indexOf(id)+1)+' OF 04';
    $('#make').textContent=make;
    $('#type').textContent=type.join(' ');
    $('#cars').innerHTML=order.map((n,j)=>`<button data-id="${n}" aria-current="${n===id}">${garage.cars[n].name.split(' ')[0]}</button>`).join('');
    dirty=true;
  }
  function toolbar() {
    page.classList.toggle('inspect',inspecting);
    $('[data-act=inspect]').textContent=inspecting?'Editor':'Inspect';
    $('[data-act=spin]').textContent=spin?'Pause rotation':'Auto rotate';
    $('[data-act=compare]').textContent=compare?'Show edit':'Compare';
    for (const key of ['spin','compare']) $('[data-act='+key+']').setAttribute('aria-pressed',key==='spin'?spin:compare);
    for (const key of ['undo','redo']) $('[data-act='+key+']').disabled=mode!=='main'||!history[id][key].length;
    page.classList.toggle('editing',mode!=='main');
    $('#cars').parentElement.inert=mode!=='main';
    $('aside').inert=inspecting;
    page.classList.toggle('stock',compare);
    dirty=true;
  }
  function focus(n) {
    index=wrap(n,actions.length);
    const rows=panel.querySelectorAll('[data-row]');
    for (const row of rows) {
      const selected=Number(row.dataset.row)===index;
      row.setAttribute('aria-current',selected);
      row.tabIndex=selected?0:-1;
      if (selected) {
        const rect=row.getBoundingClientRect(), box=panel.getBoundingClientRect();
        if (rect.top<box.top) panel.scrollTop+=rect.top-box.top-4;
        if (rect.bottom>box.bottom) panel.scrollTop+=rect.bottom-box.bottom+4;
      }
    }
    if (mode==='main') $('#tip').textContent=items[index][2];
    if (mode==='slots'||mode==='slot') {
      const slot=mode==='slots'?index:preset;
      const preview=mode==='slots'||index===1;
      slotPreview=preview ? paint.parsePaintCode(garage.preset(slot+1)) : null;
      $('#tip').textContent=slotPreview ? 'Previewing slot '+num(slot+1)+' · Load to apply this design.'
        : 'Active design · Choose a slot to save this paint.';
      compare=false; toolbar();
    }
  }
  function screen(name,title,html,handlers,active=0,tip='') {
    mode=name; actions=handlers; digit=-1; slotPreview=null;
    $('#toast').hidden=true;
    $('#heading').textContent=title; $('#tip').textContent=tip;
    const changed=panel.className!==name;
    panel.className=name; panel.innerHTML=html; panel.scrollTop=0;
    if (changed && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
      const timing={duration:220,easing:'cubic-bezier(.2,.74,.25,1)'};
      $('#heading').animate([{opacity:0,translate:'0 -.25em'},{opacity:1,translate:'0 0'}],timing);
      if (['main','details','slots'].includes(name)) {
        panel.querySelectorAll('.option').forEach((row,i)=>row.animate(
          [{opacity:0,translate:'6% 0'},{opacity:1,translate:'0 0'}],{...timing,delay:i*18,fill:'backwards'}));
      } else panel.animate([{opacity:.2,translate:'4% 0'},{opacity:1,translate:'0 0'}],timing);
    }
    compare=false; focus(active); hints(); toolbar();
  }
  function button(n,text,cl='') {
    return `<button class="option ${cl}" data-row="${n}">${text}</button>`;
  }
  const sample = key => (draft[key]?draft[key].toUpperCase():key==='rearRims'?'Match front':'Stock')+
    (key.startsWith('decal') && !draft[key] ? '' : ' '+chip(color(draft,key)));
  const tagPath='M3 4h9l9 9-8 8-10-10zM7 7h1v1H7z';
  const inkPath='M4 20l4-1 12-12-3-3L5 16zM14 7l3 3M3 22h18';
  const paperPath='M3 5h18v14H3zM6 8h12v8H6z';
  let detailBack;
  function main(n=editor) {
    detailBack=null;
    editor=n;
    draft=garage.design(id);
    const decals=paint.decals[id];
    const values=[...fields.map(sample), draft.finish, draft.number||'Stock',
      sample('glass'),decals.filter((_,j)=>draft['decal'+j]).length+' / '+decals.length,
      [1,2,3,4,5].filter(slot=>garage.preset(slot)).length+' / 5', 'SRP1', ''];
    const handlers=[
      ...fields.map((key,i)=>()=>key==='rims'?wheels():picker(key,items[i][0])),
      ()=>option(3), ()=>numbers(), ()=>picker('glass','Window tint'), ()=>stickers(),
      ()=>slots(0), codes,
      ()=>confirmChange('Restore factory paint?', 'The active design will be replaced.',()=>apply(stock),()=>main())
    ];
    screen('main','Livery editor',items.map(([label,path],i)=>
      button(i,icon(path)+label+'<small>'+values[i]+'</small>')).join(''),
      handlers.map((fn,i)=>()=>{editor=i;fn();}),n);
    carInfo();
  }
  function details(title,rows,n,tip) {
    detailBack=null;
    draft=garage.design(id);
    screen('details',title,rows.map(([label,key,path],i)=>
      button(i,(key.startsWith('decal')?'<span class="logo-tile" data-logo="'+i+'">'+icon(path)+'</span>':icon(path))+label+'<small>'+(key==='number'?(draft.number||'Stock'):sample(key))+'</small>')).join(''),
      rows.map(([label,key],i)=>()=>{
        detailBack=()=>details(title,rows,i,tip);
        if (key==='number') option(4);
        else picker(key,label);
      }),n,tip);
    showLogos();
  }
  function wheels() {
    details('Wheels & tires',[
      ['Rims','rims',items[2][1]],
      ['Rear override','rearRims','M3 16h18M6 16l2-9h8l2 9M6 16v3m12-3v3'],
      ['Sidewall','sidewall','M12 2a10 10 0 1 1-.01 0M12 6a6 6 0 1 1-.01 0M6 7l2 2M18 7l-2 2'],
      ['Tread','tread','M6 3v18M18 3v18M6 5l6 4 6-4M6 11l6 4 6-4M6 17l6 4 6-4']
    ],0,'Rims apply to both axles. Reset the rear override to match the front.');
  }
  function numbers() {
    details('Race number',[
      ['Digits','number',items[4][1]],['Number ink','ink',inkPath],['Plate color','paper',paperPath]
    ],0,'Keep the factory digits or enter a new number. Ink and background are independent.');
  }
  function showLogos() {
    if (!view?.ready(id)) return;
    for (const row of panel.querySelectorAll('[data-logo]')) {
      const image=view.decalIcon(id,Number(row.dataset.logo));
      if (image) {
        const img=document.createElement('img');
        img.alt=''; img.src=image; row.replaceChildren(img);
      }
      delete row.dataset.logo;
    }
  }
  function stickers() {
    details('Decals',paint.decals[id].map(([name],i)=>[name,'decal'+i,tagPath]),0,
      'Select a logo to recolor every copy of that decal. Stock restores the original artwork.');
  }
  function saveFailed() {
    toast('Could not save. Check available storage and try again.');
  }
  function apply(next,message='Design applied',car=id) {
    const previous=garage.design(car);
    const changed=paint.paintCode(car,previous)!==paint.paintCode(car,next);
    if (changed) {
      if (!garage.commit(car,next)) return saveFailed();
      const stack=history[car];
      stack.undo.push(previous); if (stack.undo.length>30) stack.undo.shift();
      stack.redo.length=0;
    }
    id=car; garage.select(id); if (detailBack) detailBack(); else main(); toast(message);
  }
  function undo(key) {
    const stack=history[id];
    if (!stack[key].length) return;
    const previous=garage.design(id);
    if (!garage.commit(id,stack[key].at(-1))) return saveFailed();
    stack[key].pop();
    stack[key==='undo'?'redo':'undo'].push(previous);
    main(index);
    toast(key==='undo'?'Edit undone':'Edit restored');
  }
  function confirmChange(title,detail,yes,no) {
    prompt=no;
    screen('confirm',title,'<p></p>'+button(0,icon('M4 12l5 5L20 6')+'Confirm')+button(1,icon('M5 5l14 14M19 5 5 19')+'Cancel'),[yes,no],1);
    panel.querySelector('p').textContent=detail;
  }
  function option(i) {
    const key=i===3?'finish':'number';
    const list=i===3?finishes:['',...Array.from({length:100},(_,j)=>num(j))];
    const adjust=(dir,fast)=>{
      draft[key]=list[wrap(list.indexOf(draft[key])+dir*(i===4&&fast?5:1),list.length)];
      $('#choice').textContent=draft[key]||'Stock'; dirty=true;
    };
    screen('optionList',items[i][0],button(0,'<span data-delta="-1">‹</span><b id="choice"></b><span data-delta="1">›</span>')+
      button(1,icon(items[9][1])+'Restore original')+button(2,icon('M4 12l5 5L20 6')+'Apply'),[()=>apply(draft),()=>{draft[key]=list[0];adjust(0);focus(0);},()=>apply(draft)],
      0,i===3?'Use left and right. Finish applies to stock and custom paint.':'Use left and right. Hold to advance faster.');
    actions[0].adjust=adjust; adjust(0);
  }

  function slots(n) {
    const list=Array.from({length:5},(_,j)=>paint.parsePaintCode(garage.preset(j+1)));
    screen('slots','My liveries',list.map((p,j)=>button(j,
      icon(items[7][1])+'Slot '+num(j+1)+'<small>'+(p?(p.number?'#'+p.number+' · ':'')+p.finish+fields.map(k=>chip(color(p,k))).join(''):'Empty')+'</small>')).join(''),
      list.map((p,j)=>()=>slotActions(j,p)),n,'Select a slot to manage this car’s saved designs.');
  }
  function slotActions(j,p) {
    preset=j;
    const back=()=>slots(j);
    const writeSlot=save=>{
      try { garage.preset(j+1,save); }
      catch { return saveFailed(); }
      back();
      toast(save?'Livery saved':'Livery deleted');
    };
    const save=()=>writeSlot(true);
    const handlers=[p?()=>confirmChange('Overwrite slot '+num(j+1)+'?', 'Replace this saved livery with the active design.', save, back):save];
    if (p) handlers.push(()=>apply(p,'Livery loaded'),()=>confirmChange('Delete slot '+num(j+1)+'?', 'The active design will stay on the car.',()=>{
      writeSlot(false);
    },back));
    screen('slot','Slot '+num(j+1),button(0,icon(items[7][1])+(p?'Overwrite':'Save here'))+(p?button(1,icon('M5 3h14v18H5zM12 6v10m-4-4 4 4 4-4')+'Load')+button(2,icon('M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7')+'Delete'):''),handlers,p?1:0);
  }
  function codes() {
    function importCode() {
      const data=paint.parsePaintCode($('#codeIn').value);
      if (!data) { toast('Invalid paint code'); return; }
      confirmChange('Import design?',garage.cars[data.id].name+' · '+paint.paintCode(data.id,data),
        ()=>apply(data,'Paint code applied',data.id),codes);
    }
    screen('codes','Paint code',`<label>Active design<input id="codeOut" readonly></label>`+
      button(0,icon('M8 8h12v13H8zM5 16H3V3h12v2')+'Copy code')+`<label>Import design<input id="codeIn" placeholder="SRP1-…" spellcheck="false" maxlength="${paint.codeLimit}"></label>`+
      button(1,icon('M8 5H4v16h16V5h-4M8 3h8v5H8z')+'Paste')+button(2,icon('M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5')+'Import'),[
        async()=>{const output=$('#codeOut');try {await navigator.clipboard.writeText(output.value); toast('Code copied');}
          catch {output.select();toast('Code selected. Use Copy.');}},
        async()=>{const input=$('#codeIn');try {input.value=await navigator.clipboard.readText();focus(2);}
          catch {input.focus();toast('Paste into the import field');}},
        importCode],0,'Codes include bodywork, glass, wheels, decals and the number plate.');
    $('#codeOut').value=garage.currentCode();
  }

  // Keep hue even when saturation or value is zero. Editing a black/white
  // swatch should never reset the player's chosen hue on the next input.
  function fromHex(text) {
    const [r,g,b]=text.slice(1).match(/../g).map(s=>parseInt(s,16)/255);
    const v=Math.max(r,g,b), d=v-Math.min(r,g,b);
    const h=d?(v===r?(g-b)/d:v===g?2+(b-r)/d:4+(r-g)/d)*60:0;
    return [wrap(h,360),v?d/v:0,v];
  }
  function toHex([h,s,v]) {
    return '#'+[5,3,1].map(n=>{
      const k=(n+h/60)%6;
      return Math.round(255*v*(1-s*clamp(Math.min(k,4-k)))).toString(16).padStart(2,'0');
    }).join('').toUpperCase();
  }
  function updateColor(custom=true) {
    const [h,s,v]=hsv, hex=toHex(hsv);
    if (compare) {compare=false;toolbar();}
    if (custom) draft[channel]=hex;
    panel.style.setProperty('--hue',toHex([h,1,1]));
    panel.style.setProperty('--sat',toHex([h,1,v]));
    panel.style.setProperty('--val',toHex([h,s,1]));
    panel.style.setProperty('--grey',toHex([h,0,v]));
    $('#cross').style.left=s*100+'%'; $('#cross').style.top=(1-v)*100+'%';
    [h/360,s,v].forEach((t,i)=>{
      const row=$('#track'+i);
      row.querySelector('i').style.left=t*100+'%';
      row.querySelector('b').textContent=Math.round(t*(i?100:360))+(i?'%':'°');
    });
    if ($('#frost')) {
      const amount=(draft.frost||0)+'%';
      $('#frost i').style.left=amount;
      $('#frost b').textContent=amount;
    }
    $('#current').style.background=hex;
    $('#hex').value=hex; $('#hex').removeAttribute('aria-invalid');
    panel.querySelectorAll('[data-chip]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.chip===hex.toLowerCase()));
    dirty=true;
  }
  let copiedHex, useLocalHex=false;
  function picker(key,label) {
    channel=key;
    const original=color(draft,channel);
    hsv=fromHex(original);
    const accept=()=>apply(draft);
    const sliders=['Hue','Saturation','Value'].map((label,j)=>
      `<button data-row="${j}" id="track${j}" class="slider">${label}<span><i></i></span><b></b></button>`).join('');
    const chips=palette.map(c=>`<button aria-label="${c}" data-chip="${c}" style="background:${c}"></button>`).join('');
    const glass=key==='glass';
    const row=glass?5:4;
    const copyHex=async()=>{
      const value=toHex(hsv);
      copiedHex=value;
      try { await navigator.clipboard.writeText(value); useLocalHex=false; toast('Copied '+value); }
      catch { useLocalHex=true; toast('Copied '+value+' in GT Studio'); }
    };
    const pasteHex=async()=>{
      const field=$('#hex');
      let value=copiedHex;
      try { if (!useLocalHex) value=await navigator.clipboard.readText(); } catch {}
      if (field!==$('#hex')) return;
      value='#'+(value||'').trim().replace(/^#/,'');
      if (!paint.validHex(value)) return toast('Copy a six-digit HEX color first');
      hsv=fromHex(value); updateColor(); toast('Pasted '+toHex(hsv));
    };
    const frost=glass?'<button data-row="4" id="frost" class="slider">Frost<span><i></i></span><b></b></button>':'';
    screen('color',label,`<div class="samples">${chip(original)}<span>›</span><i id="current" class="chip"></i>
      <input id="hex" aria-label="Hex color" spellcheck="false" maxlength="7">
      <div id="hexDigits" aria-label="Edit hex digits" hidden></div></div>
      <div id="square"><i id="cross"></i></div>${sliders}<div data-row="3" id="swatches">${chips}</div>
      ${frost}<div class="pair">${button(row,'Copy HEX')}${button(row+1,'Paste HEX')}</div>
      <div class="pair">${button(row+2,icon(items[9][1])+'Stock')}${button(row+3,icon('M4 12l5 5L20 6')+'Apply')}</div>`,
      [()=>accept(),()=>accept(),()=>accept(),()=>accept(),...(glass?[()=>accept()]:[]),copyHex,pasteHex,()=>{
        draft[channel]=null;
        if (glass) draft.frost=null;
        hsv=fromHex(color(draft,channel)); updateColor(false); focus(row+3);
      },accept],0,'Adjust with left and right. Up and down switch controls.');
    if (glass) {
      const track=$('#frost span');
      const set=value=>{draft.frost=String(Math.round(clamp(value,100))); updateColor();};
      actions[4].adjust=(dir,fast)=>set(Number(draft.frost||0)+dir*(fast?5:1));
      const move=e=>{
        const rect=track.getBoundingClientRect();
        set(100*(e.clientX-rect.left)/rect.width);
      };
      track.onpointerdown=e=>{track.setPointerCapture(e.pointerId); focus(4); move(e);};
      track.onpointermove=e=>{if(track.hasPointerCapture(e.pointerId))move(e);};
    }
    actions.slice(0,3).forEach((fn,j)=>{fn.adjust=(dir,fast)=>{
      const step=(fast?4:1)*dir;
      hsv[j]=j?clamp(hsv[j]+step*.01):wrap(hsv[j]+step,360);
      updateColor();
    };});
    actions[3].adjust=dir=>{
      const pos=palette.indexOf(toHex(hsv).toLowerCase());
      hsv=fromHex(palette[wrap(pos<0?(dir>0?0:-1):pos+dir,palette.length)]);
      updateColor();
    };
    const hex=$('#hex');
    hex.oninput=()=>{
      const raw='#'+hex.value.trim().replace(/^#/,'');
      if (!paint.validHex(raw)) { hex.setAttribute('aria-invalid','true'); return; }
      hsv=fromHex(raw); updateColor();
    };
    hex.onfocus=()=>hex.select();
    hex.onblur=()=>updateColor(false);
    function drag(el,j) {
      el.onpointerdown=e=>{ el.setPointerCapture(e.pointerId); change(e); };
      el.onpointermove=e=>{ if (el.hasPointerCapture(e.pointerId)) change(e); };
      function change(e) {
        const rect=el.getBoundingClientRect(), x=clamp((e.clientX-rect.left)/rect.width);
        if (j<0) { hsv[1]=x; hsv[2]=1-clamp((e.clientY-rect.top)/rect.height); }
        else hsv[j]=j===0?x*359:x;
        focus(j<0?1:j); updateColor();
      }
    }
    drag($('#square'),-1);
    for (let j=0;j<3;j++) drag($('#track'+j+' span'),j);
    updateColor(false);
  }

  // HSV steps cannot address every possible 24-bit color. Shoulder buttons
  // also give pad users access to all six exact digits without a text dialog.
  function editHex(action) {
    const step=action==='next'||action==='right'?1:-1;
    if (digit===-1) {
      if (action!=='prev' && action!=='next') return false;
      digit=step>0?0:5;
      $('#hex').hidden=true;
      $('#hexDigits').hidden=false;
      panel.scrollTop=0;
      panel.querySelector('[aria-current=true]')?.setAttribute('aria-current','false');
      hints();
    } else if (action==='back') {
      digit=-1; $('#hex').hidden=false; $('#hexDigits').hidden=true;
      hints(); focus(index); return true;
    } else if (action==='accept') {
      apply(draft); return true;
    } else if (action==='up'||action==='down') {
      const digits=toHex(hsv).slice(1).split('');
      const next=wrap(parseInt(digits[digit],16)+(action==='up'?1:-1),16);
      digits[digit]=next.toString(16);
      hsv=fromHex('#'+digits.join(''));
      updateColor();
    } else if (['prev','next','left','right'].includes(action)) digit=wrap(digit+step,6);
    else return false;
    $('#hexDigits').innerHTML='#'+toHex(hsv).slice(1).split('').map((c,i)=>i===digit?'<mark>'+c+'</mark>':c).join('');
    return true;
  }
  function back() {
    if (inspecting) { inspecting=false; toolbar(); hints(); return; }
    if (mode==='confirm') return prompt();
    if (mode==='slot') return slots(preset);
    if (detailBack) return detailBack();
    if (mode!=='main') return main();
    dispose(true); leave(device);
  }
  function switchCar(car) {
    if (mode!=='main' || inspecting || id===car) return;
    const direction=wrap(order.indexOf(car)-order.indexOf(id),4)===3?-1:1;
    id=car; garage.select(car); main(index);
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) {
      for (const el of [canvas,$('.badge')]) {
        el.getAnimations().forEach(a=>a.cancel());
        el.animate([{opacity:.22,translate:(direction*4)+'%'},{opacity:1,translate:'0%'}],
          {duration:320,easing:'cubic-bezier(.16,.8,.22,1)'});
      }
    }
  }
  function act(key,fast=false) {
    shell.arcade?.menuSound?.(key==='back'?'back':['up','down','left','right','prev','next'].includes(key)?'move':'confirm');
    if (key==='inspect') {
      $('#toast').hidden=true;
      inspecting=!inspecting; toolbar(); hints(); return;
    }
    if (mode==='color' && !inspecting && editHex(key)) return;
    if (key==='back') return back();
    if (inspecting && !['compare','spin'].includes(key)) {
      if (key==='accept') return act('inspect');
      if (key==='left'||key==='right') rotate(key==='left'?-.12:.12);
      return;
    }
    if (key==='prev'||key==='next') return switchCar(order[wrap(order.indexOf(id)+(key==='next'?1:-1),4)]);
    if (key==='undo'||key==='redo') { if (mode==='main') undo(key); return; }
    if (key==='spin'||key==='compare') {
      if (key==='spin') spin=!spin; else compare=!compare;
      toolbar(); return;
    }
    if (key==='up'||key==='down') return focus(index+(key==='down'?1:-1));
    if (key==='left'||key==='right') {
      const dir=key==='left'?-1:1;
      if (actions[index].adjust) actions[index].adjust(dir,fast);
      else if (mode==='main') switchCar(order[wrap(order.indexOf(id)+dir,4)]);
      else focus(index+dir);
    }
    if (key==='accept') actions[index]();
  }
  let turnKey, pendingTurn=0;
  addEventListener('keyup',e=>{ if (turnKey===e.code) turnKey=null; });
  addEventListener('blur',()=>{ turnKey=null; });
  function rotate(amount) {
    if (spin) {spin=false; toolbar();}
    pendingTurn+=amount;
  }
  function key(e) {
    if (device!=='keyboard') hints('keyboard');
    const input=root.activeElement;
    if (input?.tagName==='INPUT') {
      if (e.code==='Escape') { e.preventDefault(); input.blur(); }
      if (e.code==='Enter'||e.code==='NumpadEnter') {
        e.preventDefault();
        if (input.id==='hex') {
          if (input.hasAttribute('aria-invalid')) return toast('Enter six hex digits');
          input.blur(); apply(draft);
        } else if (input.id==='codeIn') actions[2]();
      }
      return;
    }
    if (e.altKey||e.metaKey) return;
    if (mode==='optionList' && editor===4 && !inspecting && /^\d$/.test(e.key)) {
      e.preventDefault();
      if (!e.repeat) { draft.number=(draft.number+e.key).slice(-2).padStart(2,'0'); actions[0].adjust(0); focus(0); }
      return;
    }
    const action={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',
      KeyI:'inspect',KeyQ:'prev',KeyE:'next',KeyC:'compare',KeyZ:'undo',KeyY:'redo',Space:'spin',
      Enter:'accept',NumpadEnter:'accept',Escape:'back',Backspace:'back',KeyJ:'rotate',KeyL:'rotate',
      Tab:e.shiftKey?'up':'down'}[e.code];
    if (!action) return;
    e.preventDefault();
    if (action==='rotate'||(inspecting && ['left','right'].includes(action))) {
      if (!e.repeat) {
        turnKey=e.code;
        rotate(['KeyJ','ArrowLeft'].includes(turnKey)?-.05:.05);
      }
      return;
    }
    if (!e.repeat || ['left','right','up','down'].includes(action)) act(action,e.shiftKey);
  }
  function padInput(t,dt) {
    const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected);
    if (!pad) {held=null;return;}
    const pressed=n=>pad.buttons[n]?.pressed;
    const [x,y,r]=pad.axes;
    const action=pressed(1)?'back':pressed(11)?'inspect':pressed(0)||pressed(9)?'accept':pressed(2)?'spin':pressed(3)?'compare':
      pressed(4)?'prev':pressed(5)?'next':pressed(6)?'undo':pressed(7)?'redo':
      pressed(12)||y<-.55?'up':pressed(13)||y>.55?'down':
      pressed(14)||x<-.55?'left':pressed(15)||x>.55?'right':null;
    const turning=Math.abs(r)>.19;
    if (action||turning) {
      const type=/sony|dualshock|dualsense|playstation|054c/i.test(pad.id)?'sony':'pad';
      if (device!==type) hints(type);
      if (root.activeElement?.tagName==='INPUT') root.activeElement.blur();
      if (turning) rotate(r*dt*.003);
    }
    if (!action) {held=null;return;}
    if (held===undefined) return; // Require release after entering from the menu.
    if (inspecting && (action==='left'||action==='right')) {
      rotate((action==='left'?-1:1)*dt*.002);
      return;
    }
    if (held!==action) {
      since=t; repeatAt=t+330; held=action; act(action);
    } else if (t>=repeatAt && ['left','right','up','down'].includes(action)) {
      const adjust=actions[index].adjust && (action==='left'||action==='right');
      repeatAt=t+(adjust?48:150); act(action,adjust&&t-since>1050);
    }
  }
  page.onpointerdown=e=>{
    if (digit>=0 && !inspecting) editHex('back');
    const next=e.pointerType==='touch'?'touch':'keyboard';
    if (next!==device) hints(next);
  };
  panel.onpointermove=e=>{
    if (digit>=0||e.pointerType!=='mouse'||e.buttons||!(e.movementX||e.movementY)) return;
    const row=e.target.closest('[data-row]');
    if (row && +row.dataset.row!==index) focus(+row.dataset.row);
  };
  page.onclick=e=>{
    const target=e.target.closest('[data-act],[data-row],[data-id],[data-chip],[data-delta]');
    if (!target) return;
    const d=target.dataset;
    if (d.id!=null || d.delta || d.chip) shell.arcade?.menuSound?.('move');
    if (d.act) act(d.act);
    else if (d.id!=null) switchCar(+d.id);
    else if (d.delta) actions[0].adjust(+d.delta);
    else if (d.chip) {hsv=fromHex(d.chip); updateColor(); focus(3);}
    else {
      focus(+d.row);
      if (mode!=='color'||(index>3 && target.id!=='frost')) act('accept');
    }
  };
  let dragX;
  canvas.onpointerdown=e=>{dragX=e.clientX;canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    rotate((e.clientX-dragX)*6/canvas.clientWidth);dragX=e.clientX;
  };
  const loader=$('#loading');
  let finishOpening;
  function report(value) {
    if (value<0) finishOpening?.();
    loader.disabled=value>=0;
    loader.firstElementChild.textContent=value<0?'Preview unavailable · Retry':'';
    loader.setAttribute('aria-label',value<0?'Retry preview':'Loading');
    dirty=true;
  }
  function prepare() {
    view?.destroy(); view=null;
    loader.hidden=false; report(0);
    try { view=window.ScudStudioRenderer(canvas,report); }
    catch(error) {console.warn('[GT Studio]',error);report(-1);}
  }
  loader.onclick=prepare;
  function tick(t) {
    const dt=clamp(t-last,60); last=t;
    if (!document.hidden) {
      if (!shell.modeTransition?.()) padInput(t,dt);
      if (page.hidden) return;
      const ready=!!view?.ready(id);
      if (turnKey) rotate((['KeyJ','ArrowLeft'].includes(turnKey)?-1:1)*dt*.002);
      if (ready && Math.abs(pendingTurn)>.0001) {
        const step=pendingTurn*(1-Math.exp(-dt/55));
        angle+=step; pendingTurn-=step; dirty=true;
      }
      if (ready && spin) {angle+=dt*.00030;dirty=true;}
      if (dirty) {
        dirty=false; loader.hidden=ready;
        if (ready && mode==='details' && !page.classList.contains('ready')) showLogos();
        canvas.style.visibility=ready?'visible':'hidden';
        page.classList.toggle('ready',ready);
        if (ready) {
          finishOpening?.();
          finishOpening=null;
          try { view.draw(id,angle,inspecting?1.04:1,compare?stock:(slotPreview||draft)); }
          catch (error) { console.warn('[GT Studio]',error);view.destroy();view=null;report(-1); }
        }
      }
    }
    frame=requestAnimationFrame(tick);
  }
  function dispose(keep=false) {
    finishOpening?.();
    finishOpening=null;
    cancelAnimationFrame(frame);
    clearTimeout(notifyTimer);
    page.hidden=true; $('#toast').hidden=true;
    view?.destroy(keep);view=null;
  }
  function open(source,onLeave) {
    leave=onLeave; device=source||'keyboard';
    $('#driver').textContent=window.ScudReduxProfiles.current().name;
    id=garage.current; page.hidden=false; angle=-2.38;
    held=undefined; last=performance.now(); turnKey=null; pendingTurn=0; spin=true; inspecting=false;
    canvas.style.visibility='hidden'; page.classList.remove('ready');
    const ready = new Promise(resolve=>{ finishOpening=resolve; });
    main(0); prepare(); frame=requestAnimationFrame(tick);
    return ready;
  }
  addEventListener('resize',()=>{dirty=true;});
  addEventListener('pagehide',e=>{if (!page.hidden&&!e.persisted) dispose();});
  shell.studio={open,key};
})();
