'use strict';
(function(root){
  let panel, screen='', action, ready=false, page=false, choosing=false, active=false;
  let pulse=0, settle=0, spin=0, tune, ram, vertices, loading;
  function preload(){
    if(loading || vertices || !root.document)return;
    loading=fetch('/ap/compact-gt.bin').then(async response=>{
      if(!response.ok)throw Error('Compact GT asset unavailable');
      const bytes=new Uint8Array(await response.arrayBuffer());
      if(bytes.length!==3048*144)throw Error('Incomplete Compact GT mesh');
      vertices=bytes;
    }).catch(console.error).finally(()=>loading=null);
  }
  function show(name){
    if(screen===name)return;
    screen=name;
    if(!root.document)return;
    if(!panel){
      panel=document.createElement('div');
      panel.id='reduxGrid';
      panel.style.cssText='position:fixed;inset:0;margin:auto;width:min(100vw,177.78vh);height:min(56.25vw,100vh);pointer-events:none;z-index:100;font:900 italic min(1.55vw,2.75vh) Arial;color:white;text-align:center';
      panel.addEventListener('pointerdown',e=>{
        e.preventDefault();e.stopPropagation();action=e.target.closest('article')?'pick':e.target.closest('button')?.value;
      });
      document.body.append(panel);
    }
    panel.hidden=!name;
    if(!name)return;
    const arrow='<button value="next" aria-label="More cars" style="left:85%">&#10095;</button>';
    panel.innerHTML=`<style>
      #reduxGrid button{position:absolute;top:27%;height:16%;width:7%;font:bold 3em Arial;color:white;background:linear-gradient(#ff4031,#b60918);border:.06em solid white;cursor:pointer;pointer-events:auto;box-shadow:0 .1em .25em #0016;transform:skew(-7deg)}
      #reduxGrid section{position:absolute;inset:16% 14% 25%;background:linear-gradient(120deg,#06112a,#123563);border-block:.22em solid #ffab19;padding:1.6%;display:grid;grid-template-columns:repeat(4,1fr);gap:1%;grid-template-rows:69% auto;box-sizing:border-box}
      #reduxGrid article{display:grid;align-content:space-evenly;background:#081831;color:#98aec9;border:1px solid #446087}
      #reduxGrid article:first-child{color:#081831;background:linear-gradient(140deg,#ffe792,#ff9023);border:.18em solid white;cursor:pointer;pointer-events:auto}
      #reduxGrid strong{font-size:1.6em}
      #reduxGrid b{background:linear-gradient(90deg,#075445 42%,ivory 42% 47%,#075445 47% 53%,ivory 53% 58%,#075445 58%);height:3em;margin:0 12%;box-shadow:0 .2em .3em #0005}
      #reduxGrid footer{grid-column:1/-1;align-self:center;line-height:1.5}
      #reduxGrid aside{position:absolute;bottom:2%;left:32%;width:36%;background:#061530;border-bottom:.2em solid orange;padding:.5em 0}
    </style>`+(name==='arrow'?arrow:name==='selected'?'<aside>MINI COOPER S GT &nbsp; / &nbsp; HIGH GRIP</aside>':
    `<button value="back" aria-label="Original cars" style="left:6%">&#10094;</button>
    <section><article><span>MINI</span><b></b>COOPER S GT<br>HIGH GRIP</article>
    ${[2,3,4].map(i=>'<article>0'+i+'<strong>---</strong>LOCKED</article>').join('')}
    <footer>REDUX &nbsp; / &nbsp; 02 OF 02 &nbsp; / &nbsp; ${choosing?'MINI COOPER S GT':'ACCELERATE TO SELECT'}<br>Single Player prototype &middot; Replays unavailable</footer></section>`);


  }
  function reset(){
    ready=page=choosing=active=false;
    pulse=settle=spin=0;
    tune=action=null;
    show('');
  }
  function field(h,p,base){
    const shell=root.ScudRedux;
    if(shell?.demo || shell?.ghost?.active || shell?.replays?.watching)return reset();
    ram=base;
    const phase=h[ram+0x104004], step=h[ram+0x180337], car=h[ram+0x104f47];
    const cmd=action;
    action=null;
    if(phase===17 && step===3){
      preload();
      const steer=h[p+4], neutral=steer>=65 && steer<=190;
      if(!page){
        if(car!==7){ready=false;show('');return;}
        show('arrow');
        if(neutral)ready=true;
        if(cmd!=='next' && !(ready && steer>190))return;
        page=true;
        ready=false;
      }
      const gas=h[p+5];
      h[p+4]=128;h[p+5]=0;
      if(!choosing){
        if(steer<65 || cmd==='back'){page=ready=false;show('arrow');return;}
        if(cmd==='pick'||gas>100)choosing=true;
      }
      show(choosing?'pending':'page');
      // Drive the original selector to the donor without changing cabinet IDs.
      if(choosing){
        if(car!==4){h[p+4]=pulse++%16<6?128:1;settle=0;}
        else if(++settle>8)h[p+5]=255;
      }
      return;
    }
    if(phase===17 && step>=4){
      if(choosing)active=car===4;
      page=choosing=ready=false;
      show(active?(step===4?'pending':'selected'):'');
      return;
    }
    if(phase<18 || phase>27)return reset();
    show('');
    if(!active || phase!==21)return;
    tune??=root.ReduxHandlingLab.create(h[ram+0x104f46]===1?1:0);
    const view=new DataView(h.buffer,ram);
    const a=[0,4,8].map(k=>view.getFloat32(0x18121c+k));
    for(let i=0;i<9;i++)a.push(view.getFloat32(0x181250+4*i));
    for(const off of [0x181234,0x181278,0x18127c,0x181280])a.push(view.getFloat32(off));
    const v=tune(a,h[p+5],h[p+6]);
    if(v)v.forEach((x,i)=>view.setFloat32(0x181278+i*4,x));
    spin+=a[12]/.295;
  }
  function upload(renderer,heap,u){
    renderer.compactGT?.clear();
    if(!active || !vertices || root.ScudRedux?.ghost?.active || root.ScudRedux?.replays?.watching || heap.replay || renderer.splitGarage || root.ScudRedux?.mode!=='local')return;
    const phase=heap[ram+0x104004];
    if(phase<19 || phase>27)return;
    renderer.compactGT??=root.createCompactGT(renderer,vertices);
    renderer.compactGT.upload(heap,u,ram,spin);
  }
  root.ScudReduxCars={field,reset,upload,get active(){return active;},get screen(){return screen;}};
  root.addEventListener?.('keydown',e=>{
    if(screen==='page' && e.code==='Enter' && !e.repeat)action='pick';
  });
})(globalThis);
