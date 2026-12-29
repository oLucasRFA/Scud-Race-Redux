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
    constructor(network) {
      this.nodes=network?.nodes||1;
      this.owner=this.driver=network?.node??0;
      if(network?.paints?.some(Boolean)){
        root.ScudStudioRenderer?.preloadLinked?.();
        const designs=network.paints.map(code=>code && root.ScudAPPaint.parsePaintCode(code));
        this.rivals=new root.ScudLinkPaint.RivalView({nodes:this.nodes,owner:this.owner,designs});
      }
      this.markers=true;
      this.index=0;
      this.free=false;
      this.reset();
    }
    get name() { return this.free?'Freecam':views[this.view][0]; }
    get following() { return this.driver!==this.owner && !!this.targets?.[this.driver]; }
    get view() { return this.index || (this.driver===this.owner?0:1); }
    follow() {
      this.driver=(this.driver+1)%this.nodes;
      this.free=false;
      this.reset();
    }
    static drivers(h,ram,nodes,types,owner) {
      if(!ram || !nodes || !root.ScudGhostTrack)return;
      const view=new DataView(h.buffer,ram),camera=root.ScudGhostTrack.camera(view);
      const targets=[];
      // Slot zero always belongs to the recording cabinet. Some guest
      // recordings keep local slot IDs at +4 instead of link node IDs.
      // Swap once, before assigning poses, model types and marker IDs.
      const local=view.getUint8(0x181204);
      for(let i=0;i<nodes;i++){
        const base=0x181200+i*0x300,slot=view.getUint8(base+4);
        if(slot>=nodes)continue;
        const id=owner==null?slot:slot===local?owner:slot===owner?local:slot;
        if(types)types[id]=view.getUint8(base+5);
        const pose=Array.from({length:12},(_,j)=>view.getFloat32(base+(j<9?0x50+j*4:0x1c+(j-9)*4)));
        const m=root.ScudGhostTrack.transform(camera,pose,[]);
        const target=[...m.slice(9),Math.atan2(m[6],m[8])];
        if(target.every(Number.isFinite)){
          // Keep the full basis for banked turns and the rolling-start flyby.
          // Older fixtures and unreadable poses still support yaw-only views.
          if([0,3,6].every(j=>Math.abs(Math.hypot(m[j],m[j+1],m[j+2])-1)<.02))
            target.push(...m.slice(0,9));
          targets[id]=target;
        }
      }
      return targets;
    }
    prepareModels(renderer) {
      this.replacements=null;
      if(!this.rescue || !renderer.gpuMode || this.failed)return;
      try{
        for(const {id,model,box} of this.rescue){
          if(this.targets?.[id]?.length!==13)continue;
          if(id===this.owner && !this.free && !this.following && !this.index)continue;
          const source=this.rivals||this;
          source.studio??=root.ScudStudioRenderer?.replay?.(renderer,this.redraw);
          const design=this.rivals?.session.designs[id];
          const render=source.studio?.get(model,id===this.owner?this.paint:design?.id===model?design:null);
          if(render)(this.replacements??=[]).push({id,box,render});
        }
        this.replacements?.sort((a,b)=>a.box-b.box);
      }catch(error){
        this.failed=true;
        this.replacements=null;
        console.warn('[Replay] Showroom model unavailable',error);
      }
    }
    destroy(){
      this.studio?.destroy();
      this.rivals?.destroy();
    }
    skipBoxes(pass,d) {
      if(!this.replacements || d.kind!=='opaque')return false;
      let first=d.first;
      const end=first+d.count;
      for(const {box} of this.replacements){
        if(!(box>=first && box+96<=end))continue;
        if(box>first)pass.draw(box-first,1,first);
        first=box+96;
      }
      if(first===d.first)return false;
      if(end>first)pass.draw(end-first,1,first);
      return true;
    }
    draw(pass,draws,priority,overX,overY,lay,cw,ch) {
      if(!this.targets)return;
      let world;
      for(const d of draws){
        if(d.kind==='opaque' && d.v.full && !d.v.framedSky && (!world || d.count>world.count))world=d;
      }
      if(!world || world.v.priority!==priority)return;
      if(this.replacements){
        for(const {id,render} of this.replacements)render(pass,world,id,this.targets[id]);
      }
      const tags=this.markers?this.labels(world.u,overX,overY):[];
      for(const tag of tags){
        tag.x=(lay.ox+tag.x*lay.viewW*lay.scale)/cw;
        tag.y=(lay.oy+tag.y*384*lay.scale)/ch;
      }
      this.onLabels?.(tags);
    }
    labels(p,overX=1,overY=1) {
      const tags=[];
      this.targets.forEach((target,id)=>{
        if(!target || (!this.free && id===this.driver))return;
        const [x,y,z]=target;
        const clip=i=>p[i]*(x+1.55*(target[7]??0))+p[4+i]*(y+1.55*(target[8]??1))+
          p[8+i]*(z+1.55*(target[9]??0))+p[12+i];
        const w=clip(3);
        if(!(w>.6))return;
        const u=.5+.5*overX*clip(0)/w, v=.5+.5*overY*clip(1)/w;
        if(u>0 && u<1 && v>0 && v<1)tags.push({id,x:u,y:v,depth:w,you:id===this.owner});
      });
      return tags.sort((a,b)=>Number(b.you)-Number(a.you)||a.depth-b.depth);
    }
    cycle() {
      this.free=false;
      this.index=(this.view+1)%views.length;
    }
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
      const target=this.driver!==this.owner && this.targets?.[this.driver];
      if(!target && !this.index && !this.free)return;
      const [,height,distance,tilt]=views[this.view];
      const [x,y,z,heading=0]=target||(this.index?(this.anchor||[0,-2,-6]):[0,0,0]);
      const basis=target && target.length>=13;
      const tx=x+(basis?0:distance*Math.sin(heading));
      const ty=y+(basis?0:height);
      const tz=z+(basis?0:distance*Math.cos(heading));
      const yaw=(this.free?this.yaw:0)-(basis?0:heading),pitch=tilt+(this.free?this.pitch:0);
      const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch);
      // Column-major projection * inverse camera pose. Rotate the sky at
      // infinity without translating it. Leave the HUD and mirrors alone.
      for (let row=0;row<4;row++) {
        const right=p[row],up=a*p[row+4]-b*p[row+8],back=b*p[row+4]+a*p[row+8];
        p[row]=c*right-s*back;
        p[row+4]=up;
        p[row+8]=s*right+c*back;
        if(this.free && !sky)p[row+12]-=this.x*p[row]+this.y*up+this.z*p[row+8];
        if(basis){
          // The recorded camera may itself be rolling or pointing backwards.
          const r=p[row],b=p[row+8];
          if(!sky)p[row+12]-=height*up+distance*b;
          for(let k=0;k<3;k++)p[row+k*4]=r*target[4+k]+up*target[7+k]+b*target[10+k];
        }
        if (!sky) p[row+12]-=tx*p[row]+ty*p[row+4]+tz*p[row+8];
      }
    }
  }
  root.ScudReplayCamera=ReplayCamera;
})(typeof window==='undefined'?globalThis:window);
