'use strict';
(function(root) {
  // Additional viewpoints in Model 3 view space (right, up, back).
  // Keep the recorded buttons intact, including those used during selection.
  const views=[
    ['Recorded',0,0,0],
    ['Close',1.55,5.2,-.14],
    ['Far',3.3,9,-.22],
    ['Bumper',.42,-2.4,0],
    ['Cockpit',1.05,-.3,0]
  ];
  class ReplayCamera {
    constructor() {
      this.index=0;
      this.free=false;
      this.reset();
    }
    get name() { return this.free?'Freecam':views[this.index][0]; }
    cycle() { this.free=false; this.index=(this.index+1)%views.length; }
    toggle() { this.free=!this.free; this.reset(); }
    reset() { this.x=this.y=this.z=this.yaw=this.pitch=0; }
    look(dx,dy) {
      this.yaw+=dx;
      this.pitch=Math.max(-1.52,Math.min(1.52,this.pitch-dy));
    }
    move(right,up,forward) {
      const c=Math.cos(this.yaw),s=Math.sin(this.yaw);
      this.x+=c*right+s*forward*Math.cos(this.pitch);
      this.y+=up+forward*Math.sin(this.pitch);
      this.z+=s*right-c*forward*Math.cos(this.pitch);
    }
    // The same eight-instance layout used by GT Studio. Some arcade
    // viewpoints omit the player entirely, so use a relative rig there.
    sample(heap,u,car) {
      if (!u[24]) return;
      this.anchor=null;
      if (!u[29] || car<4 || !root.ScudAPPaint) return;
      const inst=new Uint32Array(heap.buffer,u[33],u[32]*20);
      const base=root.ScudAPPaint.vehicleBase(inst,car-4);
      if (base>=0) this.anchor=new Float32Array(heap.buffer,u[33]+(base+9)*4,3).slice();
    }
    project(p,sky) {
      if (!this.index && !this.free) return;
      const [,height,distance,tilt]=views[this.index];
      const [x,y,z]=this.index?(this.anchor||[0,-2,-6]):[0,0,0];
      const tx=x+(this.free?this.x:0),ty=y+height+(this.free?this.y:0),tz=z+distance+(this.free?this.z:0);
      const yaw=this.free?this.yaw:0,pitch=tilt+(this.free?this.pitch:0);
      const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch);
      // Column-major projection * inverse camera pose. Rotate the sky at
      // infinity without translating it. Leave the HUD and mirrors alone.
      for (let row=0;row<4;row++) {
        const right=p[row],up=a*p[row+4]-b*p[row+8],back=b*p[row+4]+a*p[row+8];
        p[row]=c*right-s*back;
        p[row+4]=up;
        p[row+8]=s*right+c*back;
        if (!sky) p[row+12]-=tx*p[row]+ty*up+tz*p[row+8];
      }
    }
  }
  root.ScudReplayCamera=ReplayCamera;
})(typeof window==='undefined'?globalThis:window);
