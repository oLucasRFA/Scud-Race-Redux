'use strict';
(function(root){
  const entry=root.ReduxVehicles.resolve('mini-cooper-s-gt');
  let screen='', action, ready=false, page=false, confirm=false, active=null;
  let spin=0, steer=0, brake=0, tune, ram, geometry, loading, unavailable=false;
  function preload(){
    if(loading || geometry || unavailable || !root.document)return;
    loading=fetch('/ap/'+entry.asset).then(async response=>{
      if(!response.ok)throw Error('Compact GT asset unavailable');
      const {png,...model}=root.readCompactGT(await response.arrayBuffer());
      // Decode once, before the first draw. Reuse the bitmap across devices.
      const atlas=await createImageBitmap(new Blob([png],{type:'image/png'}));
      geometry={...model,atlas};
    }).catch(error=>{unavailable=true;console.error(error);}).finally(()=>loading=null);
  }
  let traffic,collision,animate,body,chassis,previousPosition;
  function roll(view,phase){
    // Once the cabinet takes control, speed can be zero or stale. Measure
    // signed travel in world coordinates, independent of GOAL camera cuts.
    const position=[0,4,8].map(k=>view.getFloat32(0x18121c+k));
    let distance=view.getFloat32(0x181234);
    if(phase>=22 && previousPosition){
      const back=[0,4,8].map(k=>view.getFloat32(0x181268+k));
      const delta=position.map((x,i)=>x-previousPosition[i]);
      if(Math.abs(Math.hypot(...back)-1)<.02){
        distance=Math.hypot(...delta)<5 ? -delta.reduce((sum,x,i)=>sum+x*back[i],0) : 0;
      }
    }
    previousPosition=position.every(Number.isFinite)?position:null;
    if(Number.isFinite(distance) && Math.abs(distance)<5)
      spin=(spin+distance/active.physics.radius)%(2*Math.PI);
  }
  function reset(){
    collision?.();
    chassis?.release();
    traffic=chassis=collision=animate=body=null;
    ready=page=confirm=false;
    active=null;
    previousPosition=null;
    spin=steer=brake=0;
    tune=action=null;
    screen='';
  }
  function field(h,p,base){
    const shell=root.ScudRedux;
    if(shell?.mode!=='local' || shell.demo || shell.ghost?.active || shell.replays?.watching)return reset();
    ram=base;
    const phase=h[ram+0x104004], step=h[ram+0x180337], car=h[ram+0x104f47];
    // Arcade continues can return directly to the cursor without a new
    // Redux race activation. Never carry handling or dents to another car.
    // The selection cursor is no longer authoritative after GOAL.
    if(active && ((phase<22 && car!==entry.slot) || (phase===17 && step<=3)))reset();
    const cmd=action;
    action=null;
    screen='';
    if(phase===17)preload();
    else unavailable=false;
    if(phase===17 && step===3){
      const steer=h[p+4], cursor=ram+0x180343;
      if(!page){
        // START has priority. The four hidden cars share the stock slots.
        if(car!==7 || (h[p]&16) || (root.document&&!geometry)){ready=false;return;}
        screen='arrow';
        if(steer>=65 && steer<=190)ready=true;
        if(cmd!=='next' && !(ready && steer>190))return;
        page=true;
        ready=false;
      }
      h[p+4]=128;
      h[p]&=~16;
      if(steer<65 || cmd==='back'){
        h[cursor]=15;
        page=confirm=false;
        h[p+5]=0;
        return;
      }
      // The original cursor moves in five ticks per slot. Keep the second
      // bank on its only available slot. The cabinet still owns the vehicle
      // lookup, accelerator confirmation, timer and transmission transition.
      h[cursor]=0;
      if(cmd==='pick')confirm=true;
      if(car!==entry.slot){
        if(h[p+5]>100)confirm=true;
        h[p+5]=0;
        return;
      }
      screen='page';
      if(confirm)h[p+5]=255;
      return;
    }
    if(phase===17 && step>=4){
      if(page)active=car===entry.slot?entry:null;
      page=confirm=ready=false;
      if(active && step===4)screen='confirmed';
      if(active && step>=5 && step<=7)screen='gears';
      if(active && (step===8 || step===9))screen='summary';
      return;
    }
    if(phase<18 || phase>27)return reset();
    // The cabinet holds the final selection card into the loading phase.
    if(active && phase===18 && step===9)screen='summary';
    if(!active){collision?.();chassis?.release();return;}
    const view=new DataView(h.buffer,ram);
    // Advance once per simulation field, including the rendered run-out.
    // Keep the original release boundary for all guest physics changes.
    if(phase>=19)roll(view,phase);
    if(phase!==21)traffic=null;
    if(phase>23 || car!==entry.slot){collision?.();chassis?.release();return;}
    let mounted=false;
    if(phase>=19){
      chassis??=root.ReduxChassis.create(active);
      mounted=chassis.install(view);
    }
    steer+=((phase===21?(h[p+4]-128)/128:0)-steer)*.21;
    brake=phase===21?h[p+6]/255:0;
    if(phase!==21){
      if(body)body.shake=0;
      return;
    }
    collision??=root.ReduxHandlingLab.createHull(active);
    collision(view);
    if(view.getUint8(0x181205)!==4){traffic=null;return;}
    const mode=root.ScudReduxRace?.active?.raceMode;
    if(mounted && (mode===0 || mode===1)){
      traffic??=root.ReduxHandlingLab.createTraffic();
      traffic(view,h[ram+0x104f46]===1?active.physics.manual:active.physics.automatic);
    }else traffic=null;
    if(!tune || tune.mounted!==mounted){
      tune=root.ReduxHandlingLab.create(h[ram+0x104f46]===1?1:0,undefined,mounted?active.physics:null);
      tune.mounted=mounted;
    }
    const a=[0,4,8].map(k=>view.getFloat32(0x18121c+k));
    for(let i=0;i<9;i++)a.push(view.getFloat32(0x181250+4*i));
    for(const off of [0x181234,0x181278,0x18127c,0x181280])a.push(view.getFloat32(off));
    animate??=root.ReduxHandlingLab.createMiniBody();
    body=animate(a,view.getUint8(0x18134f));
    const v=tune(a,h[p+5],h[p+6],view.getUint8(0x18133f),view.getUint32(0x181344));
    if(v)v.forEach((x,i)=>view.setFloat32(0x181278+i*4,x));
  }
  function local(renderer,heap){
    const s=root.ScudRedux;
    return s?.mode==='local' && !s.ghost?.active && !s.replays?.watching &&
      !s.demo && !heap.replay && !renderer.splitGarage && !renderer.linkPaint;
  }
  function paintIndex(){
    return root.ReduxVehicles.miniPaintIndex(root.ScudReduxRace?.active);
  }
  function tiles(renderer,heap,u){
    const state=local(renderer,heap)?screen:'';
    root.installCompactTiles(renderer,heap,u,state,state?paintIndex():0);
    return state && state!=='arrow';
  }
  function upload(renderer,heap,u){
    renderer.compactGT?.clear();
    if(!ram || !geometry || !local(renderer,heap))return;
    const preview=screen==='page'||screen==='confirmed';
    const phase=heap[ram+0x104004];
    if(!preview && (!active || phase<19 || phase>27))return;
    renderer.compactGT??=root.createCompactGT(renderer,geometry);
    const index=paintIndex();
    renderer.compactGT.paint?.(index,index?root.ReduxVehicles.factoryMini[index]:null);
    if(preview)renderer.compactGT.preview(heap,u);
    else renderer.compactGT.upload(heap,u,ram,spin,steer,brake,body);
  }
  root.ScudReduxCars={field,reset,upload,tiles,get active(){return !!active;},get vehicle(){return active;},get screen(){return screen;}};
  root.addEventListener?.('keydown',e=>{
    if(screen==='page' && root.ScudRedux.phase==='play' && e.code==='Enter' && !e.repeat)action='pick';
  });
  // Hit test the same 496 x 384 tile layer in a widescreen viewport.
  root.addEventListener?.('pointerdown',e=>{
    if(!screen || root.ScudRedux.phase!=='play' || e.target.id!=='screen')return;
    const rect=e.target.getBoundingClientRect();
    const scale=Math.min(rect.height/384,rect.width/496);
    const x=(e.clientX-rect.left-rect.width/2)/scale+248;
    const y=(e.clientY-rect.top-rect.height/2)/scale+192;
    if(y<64||y>=208)return;
    if(screen==='arrow'&&x>=480&&x<528)action='next';
    if(screen==='page'&&x>=-32&&x<16)action='back';
    if(screen==='page'&&x>=16&&x<120)action='pick';
  },true);
})(globalThis);
