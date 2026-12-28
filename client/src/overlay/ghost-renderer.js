'use strict';
(() => {
  const track=window.ScudGhostTrack;
  // Pull the player's model from the renderer's existing GPU-only vertex
  // cache. Only indices and relative part transforms survive a frame.
  const shader=`
    struct Scene {
      projection: mat4x4f, pose: mat4x4f, part: array<mat4x4f,8>, style: vec4f
    }
    @group(0) @binding(0) var<uniform> scene: Scene;
    @group(0) @binding(1) var<storage,read> model: array<f32>;
    struct Corner {
      @builtin(position) pos: vec4f,
      @location(0) light: f32, @location(1) height: f32
    }
    fn read3(i:u32) -> vec3f { return vec3f(model[i],model[i+1u],model[i+2u]); }
    @vertex fn vs(@location(0) item:vec2u) -> Corner {
      let i=item.x*24u;
      let local=scene.part[item.y]*vec4f(read3(i),1);
      let view=scene.pose*local;
      let normal=(scene.pose*scene.part[item.y]*vec4f(read3(i+3u),0)).xyz;
      let rim=1.-abs(dot(normal,normalize(view.xyz)));
      var p=scene.projection*view;
      p.y = -p.y;
      return Corner(p,clamp(.12+.25*normal.y+.9*rim*rim,0.,1.),local.y);
    }
    @fragment fn fs(c:Corner) -> @location(0) vec4f {
      let band=.5+.5*cos(c.pos.y*1.57);
      let glow=smoothstep(.55,1.,c.light);
      let rgb=mix(vec3f(.015,.28,.85),vec3f(.08,1.,1.),c.light)+glow*.45+band*.055;
      return vec4f(rgb,scene.style.x*(.33+glow*.36+band*.10));
    }`;
  function matrix(data,at,m) {
    for (let j=0;j<4;j++) {
      for (let k=0;k<3;k++) data[at+j*4+k]=m[j*3+k];
      data[at+j*4+3]=Number(j===3);
    }
  }
  // Compact silhouette for secret vehicles or a camera that never submitted
  // the player's GT. No copy of any ROM meshes is included in a replay.
  function silhouette() {
    const profile=[[-2,.8,.38],[-1,.92,.65],[-.2,.68,1.12],[.7,.68,1.12],[1.5,.94,.74],[2,.93,.69]];
    const points=[];
    function quad(a,b,c,d) {
      for (const p of [a,b,c,c,d,a]) points.push(p);
    }
    const ring=([z,w,y])=>[[-.9,.12,z],[-w,y,z],[w,y,z],[.9,.12,z]];
    for (let i=1;i<profile.length;i++) {
      const a=ring(profile[i-1]),b=ring(profile[i]);
      for (let j=0;j<3;j++) quad(a[j],b[j],b[j+1],a[j+1]);
    }
    quad(...ring(profile[0]));
    quad(...ring(profile.at(-1)));
    quad([-.96,1,1.6],[.96,1,1.6],[.96,1,2],[-.96,1,2]);
    const vertices=new Float32Array(points.length*24);
    points.forEach(([x,y,z],i)=>vertices.set([x,y,z,.65*x,y*.55,z*.25],i*24));
    return vertices;
  }
  class GhostRenderer {
    constructor(renderer) {
      const device=this.device=renderer.device;
      const module=device.createShaderModule({label:'Time Lap hologram',code:shader});
      const pipeline=blend=>device.createRenderPipeline({
        layout:'auto',
        vertex:{module,entryPoint:'vs',buffers:[{arrayStride:8,attributes:[{shaderLocation:0,offset:0,format:'uint32x2'}]}]},
        fragment:{module,entryPoint:'fs',targets:[{format:'rgba16float',writeMask:blend?GPUColorWrite.ALL:0,
          blend:blend?{color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
            alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}:undefined}]},
        depthStencil:{format:'depth32float',depthWriteEnabled:!blend,depthCompare:blend?'equal':'greater-equal'}
      });
      this.pipelines=[pipeline(false),pipeline(true)];
      this.renderer=renderer;
      this.data=new Float32Array(164);
      this.uniform=device.createBuffer({size:this.data.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
      const shape=silhouette();
      this.fallback=this.upload(shape,GPUBufferUsage.STORAGE);
      this.simple=this.upload(Uint32Array.from({length:shape.length/12},(_,i)=>i%2?0:i/2),GPUBufferUsage.VERTEX);
      matrix(this.data,32,[1,0,0,0,1,0,0,0,1,0,0,0]);
    }
    upload(data,usage) {
      const buffer=this.device.createBuffer({size:data.byteLength,usage:usage|GPUBufferUsage.COPY_DST});
      this.device.queue.writeBuffer(buffer,0,data);
      return buffer;
    }
    rival(mesh) {
      if(!mesh)return;
      const {vertices,indices,parts}=mesh;
      if(!indices.length||indices.length%6)return;
      const base=parts.subarray(20,32);
      for(let i=0;i<8;i++){
        const relative=track.transform(base,parts.subarray(i*20,i*20+12),new Float32Array(12),true);
        matrix(this.data,32+16*i,relative);
      }
      this.rivalMesh=this.upload(indices,GPUBufferUsage.VERTEX);
      this.rivalModel=this.upload(vertices,GPUBufferUsage.STORAGE);
    }
    model(h,u,car) {
      if (!u[24] || !u[29]) return;
      if (this.generation===u[38] && this.mesh) return;
      const body=track.player(h,u,car);
      if (!body) return;
      const refs=new Uint32Array(h.buffer,u[31],u[30]*2),ids=[];
      for (let i=0;i<refs.length;i+=2) {
        const part=refs[i+1]-body.base;
        if (part>=0 && part<8) ids.push(refs[i],part);
      }
      if (!ids.length || ids.length%6) return;
      const base=body.model.subarray(20,32);
      for (let i=0;i<8;i++) {
        const part=track.transform(base,body.model.subarray(i*20,i*20+12),new Float32Array(12),true);
        matrix(this.data,32+16*i,part);
      }
      this.mesh?.destroy();
      this.mesh=this.upload(new Uint32Array(ids),GPUBufferUsage.VERTEX);
      this.generation=u[38];
    }
    update(h,packet,view,car,pose) {
      if (packet==null) return;
      const u=new Uint32Array(h.buffer,packet,44);
      if(!this.rivalModel&&view.getUint8(0x104f47)===car)this.model(h,u,car);
      this.previous=this.current;
      this.current=pose && track.transform(track.camera(view),pose,new Float32Array(12));
      if (!this.current) return;
      // Fade out while the two cars overlap, preserving the driver's sightline.
      const distance=Math.hypot(...[0,1,2].map(i=>pose[9+i]-view.getFloat32(0x18121c+4*i)));
      this.data[160]=Math.min(1,Math.max(0,(distance-.65)/2.8));
    }
    draw(pass,draws,priority,t) {
      if (!this.current || !this.data[160]) return;
      let world;
      for (const d of draws) {
        if (d.kind==='opaque' && d.v.full && !d.v.framedSky && (!world || d.count>world.count)) world=d;
      }
      if (!world || world.v.priority!==priority) return;
      const {pull,gpuMode}=this.renderer;
      const full=gpuMode && this.mesh && pull.statics && pull.generation===this.generation;
      const model=this.rivalModel||(full?pull.statics:this.fallback),indices=this.rivalMesh||(full?this.mesh:this.simple);
      if (this.bound!==model) {
        this.groups=this.pipelines.map(pipe=>this.device.createBindGroup({layout:pipe.getBindGroupLayout(0),
          entries:[{binding:0,resource:{buffer:this.uniform}},{binding:1,resource:{buffer:model}}]}));
        this.bound=model;
      }
      this.data.set(world.u.subarray(0,16));
      const pose=this.current.slice();
      if (this.previous && t<1) for (let i=0;i<12;i++) pose[i]=pose[i]*t+this.previous[i]*(1-t);
      matrix(this.data,16,pose);
      this.device.queue.writeBuffer(this.uniform,0,this.data);
      pass.setViewport(...world.view,0,1);
      pass.setScissorRect(...world.scissor);
      pass.setVertexBuffer(0,indices);
      // Last object of the world group, before its depth is discarded. The
      // prepass keeps the far side from showing through the near body panels.
      this.pipelines.forEach((pipeline,i)=>{
        pass.setPipeline(pipeline);
        pass.setBindGroup(0,this.groups[i]);
        pass.draw(indices.size/8);
      });
    }
  }
  window.ScudGhostRenderer=GhostRenderer;
})();
