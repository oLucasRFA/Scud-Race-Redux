'use strict';
// Pinned 8c0e87b9. The cabinet initializes all 40 racers from shared
// columns. Redirect only the local racer after the grid has been built.
(function(root){
  const pointer=0x181490, source=0x657e0, scratch=0x13f800;
  const stride=16, count=65, span=(count-1)*stride+4;
  const anchors=[[0,1100],[4,2.272],[5,1.411],[6,1.504],[34,.868],[37,3],[64,34377.47]];
  const omega=rpm=>rpm*Math.PI/30;
  function parameters(p){
    if(!(p.manual>p.automatic && p.automatic>0 && p.ratios.length===4 &&
         p.ratios.every((r,i)=>r>0 && (!i||r<p.ratios[i-1]))))throw Error('Invalid expansion gearing');
    const [first,second,third,top]=p.ratios;
    const [left,right,bottom,roof,front,back]=p.bounds;
    return {
      0:p.mass,1:p.inertia[0],2:p.inertia[1],3:p.inertia[2],
      4:p.axle*2,5:p.halfTrack*2,6:p.halfTrack*2,
      9:back-front,10:right-left,11:roof,
      20:p.springs[0],21:p.springs[1],22:p.dampers[0],23:p.dampers[1],
      26:p.radius,27:p.radius,28:p.tread,29:p.tread,
      31:first,32:second,33:third,34:top,35:top,36:top,37:p.finalDrive,
      41:omega(p.idle),42:omega(p.powerPeak),43:omega(p.torquePeak),44:omega(p.shift),
      45:omega(p.redline),46:omega(p.cutoff),
      52:right,53:bottom,54:roof,55:front,56:back
    };
  }
  function create(vehicle){
    const p=vehicle.physics,values=parameters(p);
    let view,blocked=false;
    const writes=[];
    function put(at,x){
      const old=view.getUint32(at);
      view.setFloat32(at,x);
      writes.push([at,old,view.getUint32(at)]);
    }
    function release(){
      if(view?.buffer.byteLength){
        if(view.getUint32(pointer)===scratch)view.setUint32(pointer,source);
        for(const [at,old,x] of writes)if(view.getUint32(at)===x)view.setUint32(at,old);
      }
      writes.length=0;
      view=null;
    }
    function install(v){
      if(blocked)return false;
      if(view && (view.buffer!==v.buffer || view.byteOffset!==v.byteOffset))release();
      if(v.getUint8(0x104f47)!==vehicle.slot || v.getUint8(0x181205)!==vehicle.slot){
        release();
        return false;
      }
      if(view){
        if(v.getUint32(pointer)===scratch && writes.every(([a,,x])=>v.getUint32(a)===x))return true;
        const rebuilt=v.getUint32(pointer)===source;
        release();
        if(!rebuilt){blocked=true;return false;}
      }
      if(v.getUint32(pointer)!==source || v.getUint32(0x10d668)!==8 ||
         !anchors.every(([i,x])=>Math.abs(v.getFloat32(source+i*stride)-x)<.01) ||
         !(Math.abs(v.getFloat32(0x10d0f0)+1.136)<=.001))return false;
      // This range was empty on the pinned local cabinet. Decline to
      // claim it on other layouts or when another subsystem is using it.
      if(new Uint8Array(v.buffer,v.byteOffset+scratch,span).some(Boolean)){
        blocked=true;
        return false;
      }
      view=v;
      for(let i=0;i<count;i++)put(scratch+i*stride,values[i]??v.getFloat32(source+i*stride));
      // The integrator caches inverse mass/inertia and the four anchors
      // separately from the road probes. Center the hull on the axles.
      put(0x10d0e0,0);
      for(let i=0;i<4;i++){
        put(0x10d004+i*4,1/values[i]);
        // 0x10d8b8 is a transient contact list. The cabinet reorders
        // those points and drops unloaded wheels on impacts and jumps.
        const at=0x10d0e8+i*0x108;
        put(at,(i%2?1:-1)*p.halfTrack);
        put(at+8,(i<2?-1:1)*p.axle);
        put(0x10d19c+i*0x108,p.tread);
      }
      // The cabinet samples these shift points only during initialization.
      // Derive each pair from wheel travel and leave gear selection native.
      for(let i=0;i<3;i++){
        const up=omega(p.shift)*p.radius/(60*p.finalDrive*p.ratios[i]);
        put(0x105214+4*i,up);
        put(0x105238+4*i,.90*up);
      }
      view.setUint32(pointer,scratch);
      return true;
    }
    return {install,release};
  }
  function torque(p,rpm){
    for(let i=1;i<p.torque.length;i++){
      const [hi,b]=p.torque[i];
      if(rpm<=hi){
        const [lo,a]=p.torque[i-1];
        return a+(b-a)*(rpm-lo)/(hi-lo);
      }
    }
    return 0;
  }
  const api={create,torque,parameters};
  if(typeof module==='object')module.exports=api;
  else root.ReduxChassis=api;
})(globalThis);
