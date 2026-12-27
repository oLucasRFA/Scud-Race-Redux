'use strict';
(() => {
  const split=window.ScudSplit;
  const palette=[null,'#eb252a','#ff831a','#ffd330','#7fea37','#08c094','#25cdf4',
    '#2366e8','#823ee7','#fa458a','#f8f8f1','#9199a8','#11151e'];
  const finishes=['standard','metallic','matte'];
  function temporaryStorage() {
    const data=new Map();
    return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  }
  split.loadGarage=s=>{
    const store=s.profile?window.ScudReduxProfiles.storageFor(s.profile):(s.temporary??=temporaryStorage());
    s.garage=window.ScudAP.createSplitGarage(store,s);
  };
  // Each preview has its own camera and buffers. Only the read-only GT
  // models are shared. Changing a swatch edits a draft until Apply.
  split.studio=(s,container)=>{
    const g=s.garage, drafts=g.cars.map((_,i)=>g.design(i));
    const bay=document.createElement('div');
    bay.className='sp-bay';
    bay.innerHTML='<canvas></canvas><span></span><div></div>';
    container.prepend(bay);
    const canvas=bay.querySelector('canvas'),status=bay.querySelector('span');
    let view,frame,last=0,angle=-2.38,dirty=true;
    function draw(now) {
      if(now-last<66) {frame=requestAnimationFrame(draw);return;}
      last=now;
      if(view.ready(s.car)) {
        if(dirty) {
          try {view.draw(s.car,angle,1,drafts[s.car]);status.hidden=true;dirty=false;}
          catch(e) {console.warn('[Split GT]',e);status.textContent='Preview unavailable';return;}
        }
      } else status.hidden=false;
      frame=requestAnimationFrame(draw);
    }
    try {
      view=window.ScudStudioRenderer(canvas,progress=>{
        status.textContent=progress<0?'Preview unavailable':'';
      });
      frame=requestAnimationFrame(draw);
    } catch(e) {status.textContent='Preview unavailable';}
    const resize=new ResizeObserver(()=>{dirty=true;});
    resize.observe(canvas);
    function rotate(d){angle+=d*.25;dirty=true;}
    let details=false, wheels=false, logo=0;
    function rows() {
      const draft=drafts[s.car],car=g.cars[s.car];
      const color=(name,key)=>[name,draft[key]?.toUpperCase()||'Stock',d=>{
        const i=palette.indexOf(draft[key]?.toLowerCase()||null);
        draft[key]=palette[split.cycle(Math.max(i,0),d,palette.length)];
        dirty=true;
      },draft[key]||car[key]];
      bay.lastChild.style.background='linear-gradient(110deg,'+(draft.primary||car.primary)+' 55%,'+
        (draft.secondary||car.secondary)+' 55% 84%,'+(draft.rims||car.rims)+' 84%)';
      const decals=window.ScudAPPaint.decals[s.car];
      if (wheels) return [
        color('Rims','rims'),color('Rear override','rearRims'),
        color('Sidewall','sidewall'),color('Tread','tread'),
        ['Back to design',null,()=>{wheels=false;s.row=3;}]
      ];
      if (details) return [
        color('Windows','glass'),color('Ink','ink'),color('Plate','paper'),
        ['Decal',decals[logo][0],d=>{logo=split.cycle(logo,d,decals.length);}],
        color('Decal tint','decal'+logo),
        ['Back to design',null,()=>{details=false;s.row=6;}]
      ];
      return [
        ['GT',car.name,d=>{s.car=split.cycle(s.car,d,4);logo=0;dirty=true;}],
        color('Body','primary'),color('Accent','secondary'),
        ['Wheels & tires',null,()=>{wheels=true;s.row=0;}],
        ['Finish',draft.finish,d=>{draft.finish=finishes[split.cycle(finishes.indexOf(draft.finish),d,3)];dirty=true;}],
        ['Number',draft.number||'Stock',d=>{
          const n=split.cycle(draft.number?Number(draft.number)+1:0,d,101);
          draft.number=n?String(n-1).padStart(2,'0'):'';
          dirty=true;
        }],
        ['Glass & decals',null,()=>{details=true;s.row=0;}],
        ['Apply & return',null,()=>{
          for(const [i,draft] of drafts.entries()) {
            if(JSON.stringify(draft)!==JSON.stringify(g.design(i))&&!g.commit(i,draft)) throw Error('Invalid paint');
          }
          if(s.profile===window.ScudReduxProfiles.id) window.ScudAP.refreshGarage();
          s.paint=true;
          s.view='options';s.row=0;
        }],
        ['Cancel',null,()=>{s.view='options';s.row=2;}]
      ];
    }
    return {rows,rotate,destroy(){
      cancelAnimationFrame(frame);
      resize.disconnect();
      view?.destroy(true);
      bay.remove();
    }};
  };
})();
