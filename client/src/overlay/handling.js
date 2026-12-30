'use strict';
// One step per parked arcade field, never per displayed frame.
(function(root){
  function profile(id,automatic,manual,boost,damping){
    if(!(Number.isFinite(automatic)&&Number.isFinite(manual)&&manual>automatic&&automatic>0))throw Error('Expected AT < MT');
    if(!Number.isFinite(boost)||boost<0||!Number.isFinite(damping)||damping<0||damping>1)throw Error("Invalid handling values");
    return Object.freeze({id,automatic,manual,boost,damping});
  }
  const mini=profile('mini-cooper-s-gt',1.34,1.38,.00165,.085);
  function create(gear,settings=mini){
    if(gear!==0&&gear!==1)throw Error('Invalid transmission');
    const limit=gear===0?settings.automatic:settings.manual;
    let previous,hold=0;
    return function step(a,gas,brake){
      const last=previous;
      previous=a.slice(0,3);
      if(!last)return null;
      const error=Math.hypot(...previous.map((x,i)=>x-last[i]-a[13+i]));
      if(error>.04)hold=15;
      if(hold){hold--;return null;}
      const dot=k=>a[k]*a[13]+a[k+1]*a[14]+a[k+2]*a[15];
      const speed=-dot(9),side=dot(3);
      if(!Number.isFinite(speed+side+error)||speed<=0||Math.abs(a[4])>=.08||Math.abs(a[14])>=.08)return null;
      // Fade thrust as the ceiling approaches. Bleed off a faster rolling
      // start gradually. Never add thrust while braking or coasting.
      const headroom=limit-speed;
      const push=brake>0||gas<=0?0:Math.min(headroom,settings.boost*gas/255*Math.min(1,headroom/.12));
      const forward=Math.max(-.003,push);
      const lateral=speed>.3&&Math.abs(side)>.002?settings.damping*side:0;
      if(!forward&&!lateral)return null;
      return [0,1,2].map(i=>a[13+i]-forward*a[9+i]-lateral*a[3+i]);
    };
  }
  // Local cabinet's runtime collision hull. The first six floats are the
  // model bounds. Contact tests also use eight cached corners relative to
  // the suspension and centre of gravity. Never patch the shared car table.
  const hull=0x10d650, donor=[-.947265625,.947265625,.13037109375,1.2099609375,-1.9833984375,2.21826171875];
  const bounds=[-.84,.84,.13,1.4,-1.64,1.63]; // front faces -Z in cabinet space
  function createMiniHull(){
    let original,installed,live;
    const owns=()=>live?.length===124 && installed.every((x,i)=>live[i]===x);
    return function update(view){
      const enabled=view && view.getUint8(0x104f47)===4 && view.getUint8(0x181205)===4;
      if(live){
        if(owns()){
          if(enabled && live.buffer===view.buffer && live.byteOffset===view.byteOffset+hull)return;
          live.set(original);
        }
        live=null;
      }
      if(!enabled || view.getUint32(hull+24)!==8 ||
         !donor.every((x,i)=>view.getFloat32(hull+i*4)===x))return;
      const cg=view.getFloat32(0x10d0e0);
      if(!Number.isFinite(cg)||Math.abs(cg)>1)return;
      live=new Uint8Array(view.buffer,view.byteOffset+hull,124);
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
  const api={profile,mini,create,createMiniHull};
  if(typeof module==='object')module.exports=api;
  else root.ReduxHandlingLab=api;
})(globalThis);
