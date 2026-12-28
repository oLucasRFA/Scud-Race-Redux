'use strict';
// Pinned Model 3 cabinet. All guest accesses in this module are reads.
// A pose has three basis columns followed by a translation, in metres.
(function(root) {
  const node=typeof module!=='undefined' && module.exports;
  const STRIDE=12, EMBED_LIMIT=40000;
  const clock=()=>node?require('./timing'):root.ScudAP.timing;
  function eligible(r) {
    return r.mode==='local' && !r.network && !r.hasDeaths && !r.deaths?.length && r.rules.raceMode===2 &&
      r.result==='finish' && r.laps===r.splits.length && r.ticks<=r.fields-r.start &&
      clock().reliable({lapTicks:r.splits,raceTicks:r.ticks});
  }
  function matches(r,view) {
    return r.course===view.getUint8(0x10faa4) && r.gear===view.getUint8(0x104f46) &&
      r.car===view.getUint8(0x104f47);
  }
  function camera(view) {
    const c=new Float32Array(12);
    for (let j=0;j<12;j++) c[j]=view.getFloat32(0x104900+j*4);
    return c;
  }
  function transform(c,m,out,inverse=false) {
    for (let j=0;j<12;j+=3) {
      const point=j===9;
      for (let k=0;k<3;k++) {
        let x=point && !inverse?c[9+k]:0;
        for (let i=0;i<3;i++) {
          const v=m[j+i]-(point && inverse?c[9+i]:0);
          x+=v*c[inverse?k*3+i:i*3+k];
        }
        out[j+k]=x;
      }
    }
    return out;
  }
  function valid(data) {
    for (let j=0;j<data.length;j+=12) {
      for (let i=0;i<9;i+=3) {
        const k=i+j, length=data[k]**2+data[k+1]**2+data[k+2]**2;
        if (!(length>.25 && length<4)) return false;
      }
      for (let i=9;i<12;i++) if (!(Math.abs(data[j+i])<100000)) return false;
    }
    return true;
  }
  function player(h,u,car) {
    if (!u?.[24] || !u[29] || car<4 || !root.ScudAPPaint) return null;
    const words=new Uint32Array(h.buffer,u[33],u[32]*20);
    const base=root.ScudAPPaint.vehicleBase(words,car-4);
    if (base<0) return null;
    return {base:base/20,model:new Float32Array(h.buffer,u[33]+4*base,160)};
  }
  function pose(view,body,out) {
    // Preserve body roll, suspension and jumps when the camera submits the
    // body. In cockpit views the cabinet can omit it altogether.
    if (body) {
      transform(camera(view),body.model.subarray(20,32),out,true);
      if (valid(out) && Math.hypot(...[0,1,2].map(i=>out[9+i]-view.getFloat32(0x18121c+i*4)))<6) return;
    }
    for (let i=0;i<9;i++) out[i]=view.getFloat32(0x181250+i*4);
    for (let i=0;i<3;i++) out[i+9]=view.getFloat32(0x18121c+i*4);
  }
  class Trace {
    constructor(limit=EMBED_LIMIT) {
      this.limit=limit;
      this.data=new Float32Array(STRIDE*Math.min(limit,8192));
      this.count=0;
    }
    capture(h,b,packet,car) {
      const view=new DataView(h.buffer,b);
      // Count simulation fields from the first phase-21 sample. At the
      // line the clock can stop a field before the cabinet leaves phase 21.
      // Keep both poses even when their official tick is the same.
      if (this.count>=this.limit) { this.overflow=true; return; }
      if (this.count*STRIDE===this.data.length) {
        const more=new Float32Array(STRIDE*Math.min(this.limit,this.count*2));
        more.set(this.data);
        this.data=more;
      }
      const u=packet!=null?new Uint32Array(h.buffer,packet,44):null;
      const at=this.count++*STRIDE;
      pose(view,player(h,u,car),this.data.subarray(at,at+STRIDE));
    }
    finish(ticks) {
      if (this.overflow || !ticks || this.count<ticks || this.count>ticks+3) return null;
      const data=this.data.slice(0,this.count*STRIDE);
      if (!valid(data)) return null;
      return data;
    }
  }
  function encode(data) {
    const bytes=new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
    let raw='';
    for (let i=0;i<bytes.length;i+=16384) raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(raw);
  }
  function decode(text,ticks) {
    if (typeof text!=='string' || !ticks || text.length%64) return null;
    const count=text.length/64;
    if (count>EMBED_LIMIT || count<ticks || count>ticks+3) return null;
    let raw;
    try { raw=atob(text); } catch { return null; }
    if (raw.length!==count*48) return null;
    const data=new Float32Array(count*STRIDE),bytes=new Uint8Array(data.buffer);
    for (let i=0;i<bytes.length;i++) bytes[i]=raw.charCodeAt(i);
    return valid(data)?data:null;
  }
  function at(data,field) {
    return field>0 && field*STRIDE<=data.length?data.subarray((field-1)*STRIDE,field*STRIDE):null;
  }
  // Estimate the running gap on the same lap only. Reject distant/off-track
  // matches. The finish and completed splits always use the official clock.
  function gap(data,splits,lap,tick,view) {
    if (lap>=splits.length) return null;
    const start=splits.slice(0,lap).reduce((a,b)=>a+b,0);
    const x=view.getFloat32(0x18121c), y=view.getFloat32(0x181220), z=view.getFloat32(0x181224);
    let best=30*30, result=null;
    for (let i=start;i<start+splits[lap];i++) {
      const j=i*12+9;
      const d=(x-data[j])**2+(y-data[j+1])**2+(z-data[j+2])**2;
      if (d<best) { best=d; result=tick-(i+1); }
    }
    return result;
  }
  // Arc length at each recorded field. Convert the closest time sample
  // on this lap to a signed distance, including across the finish line.
  function distances(data) {
    const path=new Float64Array(data.length/12+1);
    for(let i=1;i<path.length;i++){
      const j=(i-1)*12+9;
      path[i]=path[i-1]+(i===1?0:Math.hypot(data[j]-data[j-12],data[j+1]-data[j-11],data[j+2]-data[j-10]));
    }
    return path;
  }
  function advantage(path,tick,gap){
    if(gap==null)return null;
    const at=n=>path[Math.max(0,Math.min(n,path.length-1))];
    return at(tick-gap)-at(tick);
  }
  const api={distances,advantage,eligible,matches,Trace,player,camera,transform,encode,decode,at,gap};
  if (node) module.exports=api;
  else root.ScudGhostTrack=api;
})(globalThis);
