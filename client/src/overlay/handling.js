'use strict';
// One step per parked arcade field, never per displayed frame.
(function(root){
  function profile(id,automatic,manual,boost,damping){
    if(!(Number.isFinite(automatic)&&Number.isFinite(manual)&&manual>automatic&&automatic>0))throw Error('Expected AT < MT');
    if(!Number.isFinite(boost)||boost<0||!Number.isFinite(damping)||damping<0||damping>1)throw Error("Invalid handling values");
    return Object.freeze({id,automatic,manual,boost,damping});
  }
  const mini=profile('mini-cooper-s-gt',1.34,1.38,.00165,.085);
  function create(gear,settings=mini,engine=null){
    if(gear!==0&&gear!==1)throw Error('Invalid transmission');
    const limits=engine??settings;
    const limit=gear===0?limits.automatic:limits.manual;
    let lastSpeed,assist=0;
    let previous,hold=0;
    return function step(a,gas,brake,ratioIndex,rpm){
      const last=previous;
      previous=a.slice(0,3);
      const dot=k=>a[k]*a[13]+a[k+1]*a[14]+a[k+2]*a[15];
      const speed=-dot(9),side=dot(3),prior=lastSpeed;
      lastSpeed=speed;
      if(!last)return null;
      const error=Math.hypot(...previous.map((x,i)=>x-last[i]-a[13+i]));
      if(error>.04)hold=15;
      if(hold){hold--;assist=0;return null;}

      if(!Number.isFinite(speed+side+error)||speed<=0||Math.abs(a[4])>=.08||Math.abs(a[14])>=.08){
        assist=0;
        return null;
      }
      // Fade thrust as the ceiling approaches. Bleed off a faster rolling
      // start gradually. Never add thrust while braking or coasting.
      const headroom=limit-speed;
      const push=brake>0||gas<=0?0:Math.min(headroom,settings.boost*gas/255*Math.min(1,headroom/.12));
      let forward=engine?0:Math.max(-.003,push);
      if(engine && gas>0 && !brake && Number.isFinite(prior) &&
         engine.ratios[ratioIndex-1] && rpm>=0 && rpm<20000){
        // Replace the measured longitudinal acceleration on a clean drive
        // field. Preserve the cabinet's contact impulses, braking and slip.
        const ratio=engine.ratios[ratioIndex-1]*engine.finalDrive;
        const nm=root.ReduxChassis.torque(engine,Math.max(engine.idle,rpm));
        const force=engine.driveScale*nm*ratio*.91*gas/(255*engine.radius);
        const drag=145+.32*(speed*60)**2;
        const drive=Math.min(.006,(force-drag)/(engine.mass*3600));
        const measured=speed-prior;
        if(Math.abs(measured)<.012){
          const target=drive>0?Math.min(drive,Math.max(0,limit-prior)*.15):drive;
          forward=Math.max(-.009,Math.min(.009,target-measured-Math.min(.003,Math.max(0,prior-limit))));
        }else forward=0;
      }
      // Keep small corrections near center. Release assist across a slide
      // and rebuild over 24 clean fields, including after contact or jumps.
      const slip=Math.abs(side)/speed;
      const t=Math.min(1,Math.max(0,(slip-.035)/.14));
      const slide=t*t*(3-2*t);
      assist=Math.min(1-slide,assist+1/24);
      const grip=(engine?.grip??settings.damping)*(.08+.92*assist);
      const lateral=speed>.3 && Math.abs(side)>.002?
        Math.max(-.003,Math.min(.003,grip*side)):0;
      // A changing heading also changes the projected speed. Do not
      // interpret that change as missing motor torque in a drift.
      if(engine)forward*=1-slide;
      // Compare the next observation to the applied velocity. Using
      // the uncorrected sample would count our own torque a second time.
      lastSpeed=speed+forward;
      if(!forward&&!lateral)return null;
      return [0,1,2].map(i=>a[13+i]-forward*a[9+i]-lateral*a[3+i]);
    };
  }
  // Local traffic uses the same 0x300-byte records as the race probe.
  // Require measured travel to agree with velocity before touching a slot.
  function createTraffic(){
    const history=new Float64Array(40*4);
    return function pace(view,limit){
      if(!(limit>0 && Number.isFinite(limit)))return;
      for(let i=1;i<40;i++){
        const base=0x181200+i*0x300,k=i*4;
        if(base+0x294>view.byteLength)break;
        // Only the four shared GT columns on this cabinet revision.
        const column=view.getUint32(base+0x290);
        if(column<0x657e0 || column>0x657ec || column%4 ||
           !(view.getFloat32(column)>500 && view.getFloat32(column)<2500)){
          history[k+3]=0;
          continue;
        }
        const x=view.getFloat32(base+0x1c),y=view.getFloat32(base+0x20),z=view.getFloat32(base+0x24);
        const vx=view.getFloat32(base+0x78),vy=view.getFloat32(base+0x7c),vz=view.getFloat32(base+0x80);
        const error=Math.hypot(x-history[k]-vx,y-history[k+1]-vy,z-history[k+2]-vz);
        history[k]=x;history[k+1]=y;history[k+2]=z;
        const speed=Math.hypot(vx,vz);
        const bx=view.getFloat32(base+0x68),bz=view.getFloat32(base+0x70);
        const forward=-(vx*bx+vz*bz);

        if(!(error<.035 && Math.abs(vy)<.08 && speed>.3 && speed<2 &&
             Math.abs(Math.hypot(bx,bz)-1)<.025 && forward>.98*speed &&
             !view.getUint8(base+0x14f))){
          history[k+3]=0;
          continue;
        }
        // Allow a small passing margin. Never accelerate slower traffic
        // or change its heading, vertical motion, position or rank data.
        const excess=speed-limit*1.015;
        if(++history[k+3]<5 || excess<=0)continue;
        const scale=1-Math.min(.004,excess*.12)/speed;
        view.setFloat32(base+0x78,vx*scale);
        view.setFloat32(base+0x80,vz*scale);
      }
    };
  }
  // Local cabinet's runtime collision hull. The first six floats are the
  // model bounds. Contact tests also use eight cached corners relative to
  // the suspension and centre of gravity. Never patch the shared car table.
  const hull=0x10d650, donor=[-.947265625,.947265625,.13037109375,1.2099609375,-1.9833984375,2.21826171875];
  function createHull(vehicle){
    const bounds=vehicle.physics.bounds; // front faces -Z in cabinet space
    let original,installed,live,installedCG;
    const owns=()=>live?.length===124 && installed.every((x,i)=>live[i]===x);
    return function update(view){
      const enabled=view && view.getUint8(0x104f47)===vehicle.slot && view.getUint8(0x181205)===vehicle.slot;
      if(live){
        if(owns()){
          if(enabled && live.buffer===view.buffer && live.byteOffset===view.byteOffset+hull &&
             view.getFloat32(0x10d0e0)===installedCG)return;
          live.set(original);
        }
        live=null;
      }
      if(!enabled || view.getUint32(hull+24)!==8 ||
         !donor.every((x,i)=>view.getFloat32(hull+i*4)===x))return;
      const cg=view.getFloat32(0x10d0e0);
      if(!Number.isFinite(cg)||Math.abs(cg)>1)return;
      live=new Uint8Array(view.buffer,view.byteOffset+hull,124);
      installedCG=cg;
      original=live.slice();
      bounds.forEach((x,i)=>view.setFloat32(hull+4*i,x));
      for(let i=0;i<8;i++){
        const at=hull+28+12*i;
        view.setFloat32(at,bounds[i&1]);
        view.setFloat32(at+4,i<4?bounds[3]-.45:bounds[2]-.43);
        view.setFloat32(at+8,bounds[4+((i>>1)&1)]-cg);
      }
      installed=live.slice();
    };
  }
  // Cosmetic only. The arcade contact timer stays nonzero during a
  // scrape. Accumulate one dent per impact, never one per render frame.
  function createMiniBody(){
    let last,contact=0,shock=0,age=0;
    const dents=new Float32Array(4); // front, rear, left, right
    const body={dents,shake:0,wingLean:0,trail:[],cursor:0};
    return function advance(a,timer){
      // Record once per emulated field, independent of presentation rate.
      if(a.slice(0,12).every(Number.isFinite)){
        if(last && Math.hypot(a[0]-last[0],a[1]-last[1],a[2]-last[2])>5){
          body.trail.length=body.cursor=0;
        }
        body.trail[body.cursor]=[...a.slice(3,12),...a.slice(0,3)];
        body.cursor=(body.cursor+1)%360;
      }
      const prev=last,hit=timer>contact;
      last=a;contact=timer;
      age++;
      shock*=.83;
      if(hit && prev && Math.abs(prev[12])>.12){
        // Measure both position correction (glancing wall) and velocity
        // loss (head-on hit) in the previous car frame. Ignore vertical lift.
        const delta=[0,1,2].map(i=>a[i]-prev[i]-prev[13+i]);
        const impulse=k=>{
          let shift=0,dv=0;
          for(let i=0;i<3;i++){
            shift+=prev[k+i]*delta[i];
            dv+=prev[k+i]*(a[13+i]-prev[13+i]);
          }
          return Math.abs(shift)>Math.abs(dv)?shift:dv;
        };
        if(Math.hypot(...delta)<1.5){
          const side=impulse(3),end=impulse(9);
          function dent(index,force){
            if(!Number.isFinite(force)||Math.abs(force)<=.045)return;
            const amount=Math.min(1,(Math.abs(force)-.045)*2.8);
            dents[index]=Math.min(1,dents[index]+amount);
            shock=Math.max(shock,amount);
          }
          // Cabinet +X impulse means contact on the model's +X side.
          // Retain the impact direction even if the doors are hit later.
          if(end<-.045 && Number.isFinite(end+side)){
            const load=Math.min(1,(-end-.045)*2.8);
            const bias=Math.max(-1,Math.min(1,side/Math.max(.08,-end*.55)));
            body.wingLean=Math.max(-1,Math.min(1,body.wingLean+load*bias));
          }
          dent(end>0?0:1,end);
          dent(side>0?2:3,side);
        }
      }
      const speed=Number.isFinite(a[12])?Math.min(1,Math.abs(a[12])/1.34):0;
      body.shake=speed*speed*(.004*Math.sin(age*1.31)+.003*Math.sin(age*.79))+
        .045*shock*Math.sin(age*1.67);
      return body;
    };
  }
  const api={createTraffic,profile,mini,create,createHull,createMiniBody};
  if(typeof module==='object')module.exports=api;
  else root.ReduxHandlingLab=api;
})(globalThis);
