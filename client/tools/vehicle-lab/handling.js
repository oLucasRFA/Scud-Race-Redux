'use strict';
// Vehicle Lab only. One step per parked arcade field, never per displayed frame.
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
  const api={profile,mini,create};
  if(typeof module==='object')module.exports=api;
  else root.ReduxHandlingLab=api;
})(globalThis);
