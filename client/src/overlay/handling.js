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
    let lastSpeed;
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
      if(hold){hold--;return null;}

      if(!Number.isFinite(speed+side+error)||speed<=0||Math.abs(a[4])>=.08||Math.abs(a[14])>=.08)return null;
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
      const lateral=speed>.3&&Math.abs(side)>.002?(engine?.grip??settings.damping)*side:0;
      // Compare the next observation to the applied velocity. Using
      // the uncorrected sample would count our own torque a second time.
      lastSpeed=speed+forward;
      if(!forward&&!lateral)return null;
      return [0,1,2].map(i=>a[13+i]-forward*a[9+i]-lateral*a[3+i]);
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
    const body={dents,shake:0};
    return function advance(a,timer){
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
  const api={profile,mini,create,createHull,createMiniBody};
  if(typeof module==='object')module.exports=api;
  else root.ReduxHandlingLab=api;
})(globalThis);
