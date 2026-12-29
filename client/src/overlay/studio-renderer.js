'use strict';
// Render the arcade selection model with its own Real3D pipelines. Only the
// framing changes. Never retain a view into a worker's WebAssembly memory.
(() => {
  const TAU = 2 * Math.PI, STEPS = 64;
  const CPU = 0xffffffff, BLOCK = 65536;
  const bin = angle => (Math.round(angle * STEPS / TAU) % STEPS + STEPS) % STEPS;
  const garage = window.ScudAP.garage, paint = window.ScudAPPaint;

  // The arcade clips CPU polygons before publishing each pose. Keep complete
  // draw lists, never splice together surfaces from different viewpoints.
  function capture(heap, u, model, id) {
    if (!u[24] || !u[29] || u[3] !== 1 || u[1] < 1500 || (u[32] !== 8 && u[32] !== 9)) return;
    const buffer = heap.buffer;
    const inst = new Uint32Array(buffer, u[33], u[32]*20);
    const b = paint.vehicleBase(inst, id);
    if (b < 0) return;
    const m = new Float32Array(buffer, u[33] + b*4, 12);
    if (Math.abs(m[11]+6) > .01 || Math.abs(m[10]+1.64) > .02) return;
    const angle = Math.atan2(m[2], m[0]), index = bin(angle);
    if (model.poses[index] || Math.abs(Math.sin(angle - index*TAU/STEPS)) > .002) return;
    const cpu = new Uint32Array(buffer, u[2], u[1]*20);
    const vp = new Float32Array(buffer, u[4], 56);
    if (!model.count) {
      // Verify both the actual vehicle and the showroom before copying textures.
      let body = false;
      for (let i=0; i<cpu.length; i+=60) {
        if (paint.panelRole(id, true, cpu[i+9], cpu[i+10], cpu[i+8])) { body = true; break; }
      }
      if (!body) return;
      model.texture = new Uint16Array(buffer, u[5], 2048*2048).slice();
      model.viewport = vp.slice();
      model.statics = new Uint32Array(12000*24);
      model.ids = new Map();
    }
    const src = new Uint32Array(buffer, u[31], u[30]*2);
    const words = new Uint32Array(buffer);
    const blocks = new Uint32Array(buffer, u[37], Math.ceil((u[36]-u[42])/BLOCK));
    const refs = new Uint32Array(src.length);
    let n=0;
    function append(first, count) {
      for (let j=first*2; j<(first+count)*2; j+=2) {
        const instance = src[j+1], vertex = src[j];
        if (instance === CPU) {
          refs[n++] = vertex;
          refs[n++] = CPU;
        } else if (instance >= b/20 && instance < b/20+8) {
          // Compact just the eight GT instances, excluding the menu scenery.
          let key = model.ids.get(vertex);
          if (key === undefined) {
            const at = blocks[Math.floor((vertex-u[42])/BLOCK)]/4 + (vertex%BLOCK)*24;
            if (!Number.isFinite(at) || vertex >= u[36]) throw Error('Missing Real3D geometry');
            key = model.ids.size;
            model.statics.set(words.subarray(at,at+24),key*24);
            model.ids.set(vertex,key);
          }
          refs[n++] = key;
          refs[n++] = instance-b/20;
        }
      }
    }
    append(vp[52],vp[53]);
    const opaque = n/2;
    append(vp[54],vp[55]);
    const mesh=cpu.slice();
    // Reflection coordinates in the polygon stream can wrap around a signed
    // boundary (e.g. 0.85 to 33.51). Interpolating those values sweeps across
    // dozens of texture repeats in a single sector. Keep the single map.
    const vertex=new Float32Array(mesh.buffer);
    for (let i=0; i<mesh.length; i+=20) {
      if (!reflective(mesh[i+9],id)) continue;
      for (let k=i+6; k<=i+7; k++) {
        const uv=vertex[k];
        vertex[k]=Math.min(1,Math.max(0,uv>16 ? uv-32 : uv));
      }
    }
    model.poses[index] = {angle, opaque, refs:refs.slice(0,n), cpu:mesh,
      instances:inst.slice(b,b+160), colours:new Uint32Array(buffer,u[35],u[34]).slice()};
    model.count++;
    if (model.count === STEPS) {
      model.statics = model.statics.slice(0,model.ids.size*24);
      delete model.ids;
    }
  }

  // A short-lived, silent cabinet uses the imported file and a disposable
  // backup. The real session, input handlers, NVRAM and AP never see its RAM.
  function loadModels(rom, models, report) {
    let host, closed = false;
    const timer = setTimeout(() => stop(Error('Showroom timeout')), 90000);
    function stop(error) {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      if (host?.ctl) host.stop();
      else host?.worker?.terminate();
      host?.channel?.port1.close();
      host?.channel?.port2.close();
      host = null; // Drop the WASM heap as soon as the showroom is ready.
      if (error) { console.warn('[GT Studio]', error); report(-1); }
    }
    async function run() {
      const [{EngineHost},{makeBackup}] = await Promise.all([import('/engine-host.js'),import('/nvram.js')]);
      if (closed) return;
      host = new EngineHost({});
      host.studio = true;
      host.onError = (_, why) => stop(Error(why));
      await host.load();
      if (closed) return;
      let ram = host.ramPtr;
      host.worker.addEventListener('message', ({data}) => { if (data.t === 'ram') ram = data.ram; });
      report(12);
      const data = await rom.arrayBuffer();
      if (closed) return;
      const result = await host.importROM(new Uint8Array(data));
      if (closed) return;
      if (!result.ok) throw Error('ROM import failed');
      await host.writeFile('/save/studio.bin',makeBackup(null,{link:0}));
      if (closed) return;
      const race = window.ScudReduxRace;
      const launch = race.createLaunch();
      let move = -100, courseAge=0;
      host.unpaced = true;
      host.vsyncPresent = false;
      host.present = packet => {
        if (closed) return;
        try {
          const heap = host.heap(), phase = heap[ram+0x104004], step = heap[ram+0x180337];
          const car = heap[ram+0x104f47], field = ++host.fields;
          let cmd;
          if (phase === 17 && step === 3) {
            // Hold the select countdown in this private cabinet for four turns.
            for (const addr of [0x18033b,0x10400b]) if (heap[ram+addr]<40) heap[ram+addr]=240;
            const model = models[car-4];
            if (model && model.count < STEPS && field-move > 12) {
              capture(heap,new Uint32Array(heap.buffer,packet,44),model,car-4);
            }
            if (models.every(m => m.count === STEPS)) { report(100); stop(); return; }
            if (model?.count === STEPS && field-move >= 28) move = field;
            cmd = {buttons:0,steer:field-move<8 ? 255 : 128,gas:0};
            if (!(field%8)) report(40+Math.floor(models.reduce((n,m)=>n+m.count,0)*60/(4*STEPS)));
          } else {
            if (!(field%24)) report(20+Math.min(19,Math.floor(field/40)));
            cmd = launch.tick({phase});
            // Only this disposable cabinet confirms a course automatically.
            if (phase===17 && step===0 && ++courseAge>=24 && courseAge%36>=24) cmd.gas=255;
          }
          if (field > 2650) throw Error('Incomplete showroom capture: '+models.map(m=>m.count));
          const p = host.inputPtr;
          heap.fill(0,p,p+12);
          heap[p]=cmd.buttons; heap[p+4]=cmd.steer; heap[p+5]=cmd.gas;
        } catch (error) { stop(error); }
      };
      host.start({M3_BACKUP:'/save/studio.bin',DAYTO_GPU_XFORM:'1',M3_NO_SOUND:'1'});
    }
    run().catch(stop);
    return stop;
  }

  // Each clipped pose has its own vertex order. Match the reflection layers
  // by the original model-space point and normal, never by draw-list index.
  // Only the current pair is indexed. Decals, wheel UVs and seams are left alone.
  function reflective(texture,id) {
    const offset = texture - paint.SHOWROOM_BASES[id];
    return offset === 0 || offset === 128 || offset === 256;
  }
  function reflectionLinks(from, to, id) {
    const lookup = new Map();
    const links = new Int16Array(from.cpu.length/20);
    function scan(pose, build) {
      const words = pose.cpu, a = new Float32Array(words.buffer);
      const c = Math.cos(pose.angle), s = Math.sin(pose.angle);
      for (let i=0; i<a.length; i+=20) {
        const layer = words[i+9];
        if (!reflective(layer,id)) continue;
        const x=a[i], z=a[i+2]+6, nx=a[i+3], nz=a[i+5];
        // Quantise below the spacing of the arcade mesh to absorb float error.
        const key = String.fromCharCode(layer, Math.round((c*x+s*z)*2048), Math.round(a[i+1]*2048),
          Math.round((c*z-s*x)*2048), Math.round((c*nx+s*nz)*255),
          Math.round(a[i+4]*255), Math.round((c*nz-s*nx)*255));
        if (build) lookup.set(key,i/20+1);
        else links[i/20] = lookup.get(key) || 0;
      }
    }
    scan(to,true);
    scan(from,false);
    return links;
  }

  // The original projection, lighting, paint shader, wheel transforms, colour
  // tables and transparent passes stay together. Only the final composite is
  // different: a transparent surface instead of the cabinet's 2D tile layers.
  function createView(canvas, r) {
    const device = r.device, q = device.queue;
    const ctx = canvas.getContext('webgpu'), format = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({device, format, alphaMode:'premultiplied'});
    const module = device.createShaderModule({code:`
      @group(0) @binding(0) var car: texture_2d<f32>;
      struct Ground { projection:vec4f, body:vec4f, axles:vec4f }
      @group(0) @binding(1) var<uniform> floorData:Ground;
      @vertex fn vs(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f {
        return vec4f(f32((i<<1u)&2u)*2.-1., f32(i&2u)*2.-1., 0., 1.);
      }
      @fragment fn fs(@builtin(position) p:vec4f) -> @location(0) vec4f {
        let col = textureLoad(car, vec2i(p.xy), 0);
        if (col.a >= 1.) { return col; }
        // Intersect the viewing ray with the floor, then project the shadow
        // and four tire contact patches in the vehicle's local coordinates.
        let screen = 2.*p.xy/vec2f(textureDimensions(car)) - 1.;
        let proj = floorData.projection;
        let body = floorData.body;
        if (screen.y+proj.w <= 0.) { return col; }
        let distance = body.z*proj.y/(screen.y+proj.w);
        let pos = vec2f((screen.x+proj.z)*distance/proj.x,-distance-body.w);
        let local = vec2f(abs(dot(pos,body.xy)),dot(pos,vec2f(-body.y,body.x)));
        let bounds = abs(local)-vec2f(.74,1.85);
        let edge = length(max(bounds,vec2f(0.)))+min(max(bounds.x,bounds.y),0.);
        let wheels = floorData.axles;
        let contact = min(length(local-wheels.xy),length(local-wheels.zw));
        let shade = max(1.-smoothstep(.06,.45,contact),.82*(1.-smoothstep(-.14,.48,edge)));
        return vec4f(col.rgb, col.a + (1.-col.a)*shade*(1.-smoothstep(.88,1.,screen.y)));
      }`});
    const blit = device.createRenderPipeline({layout:'auto', vertex:{module,entryPoint:'vs'},
      fragment:{module,entryPoint:'fs',targets:[{format}]}});
    const texture = device.createTexture({size:[2048,2048],format:'r16uint',
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    function group(layout, resources) {
      return device.createBindGroup({layout,entries:resources.map((resource,binding)=>({binding,resource}))});
    }
    const texGroup = group(r.r3dLayout0,[texture.createView()]);
    const uniforms = device.createBuffer({size:3*256,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const vpGroup = group(r.r3dLayout1,[{buffer:uniforms,size:192}]);
    const [refs,statics,instances,cpu,colours] = [24000,12000*24,160,6000*20,256].map(words=>
      device.createBuffer({size:words*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}));
    const sceneGroup = group(r.r3dLayout2,[refs,statics,instances,cpu,colours,instances].map(buffer=>({buffer})));
    const vertices = new Uint32Array(cpu.size/4), transforms = new Uint32Array(160);
    const floats = new Float32Array(vertices.buffer), matrix = new Float32Array(transforms.buffer);
    const params = new Float32Array(3*64);
    const floorData = new Float32Array(12);
    const floorUniform = device.createBuffer({size:48,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    let color, depth, output, lastModel, lastPose;
    function resize() {
      const density = Math.min(2,1600/Math.max(canvas.clientWidth,canvas.clientHeight));
      const w = Math.max(1,Math.round(canvas.clientWidth*density)), h = Math.max(1,Math.round(canvas.clientHeight*density));
      if (color && canvas.width === w && canvas.height === h) return;
      canvas.width=w; canvas.height=h;
      color?.destroy(); depth?.destroy();
      const usage=GPUTextureUsage.RENDER_ATTACHMENT;
      color=device.createTexture({size:[w,h],format:'rgba16float',usage:usage|GPUTextureUsage.TEXTURE_BINDING});
      depth=device.createTexture({size:[w,h],format:'depth32float',usage});
      output=group(blit.getBindGroupLayout(0),[color.createView(),{buffer:floorUniform}]);
    }
    function draw(model, id, angle, zoom, design) {
      resize();
      const pose = model.poses[bin(angle)];
      if (lastModel !== model) {
        q.writeTexture({texture},model.texture,{bytesPerRow:4096},[2048,2048]);
        q.writeBuffer(statics,0,model.statics);
        lastModel = model;
      }
      if (lastPose !== pose) {
        q.writeBuffer(refs,0,pose.refs);
        q.writeBuffer(colours,0,pose.colours);
        lastPose = pose;
      }
      const targets = {
        frost:Number(design.frost)||0,
        glass:design.glass ? paint.encodeTarget(0,design.glass) : null,
        primary:design.primary ? paint.encodeTarget(0,design.primary) : null,
        secondary:design.secondary ? paint.encodeTarget(0,design.secondary) : null
      };
      vertices.set(garage.tint(pose.cpu,id,true,targets,design.finish,pose.instances) || pose.cpu);
      transforms.set(garage.style(pose.instances,0,design,id));
      // The projection stays fixed. Orbit about the midpoint between axles,
      // rather than recentering the silhouette as polygons enter/leave view.
      const delta=Math.atan2(Math.sin(angle-pose.angle),Math.cos(angle-pose.angle));
      const c=Math.cos(delta), s=Math.sin(delta), pivot=matrix[11];
      const cx=(matrix[89]+matrix[109]+matrix[129]+matrix[149])*.25;
      const cz=(matrix[91]+matrix[111]+matrix[131]+matrix[151])*.25;
      function turn(a,i,point) {
        const x=a[i]-(point?cx:0), z=a[i+2]-(point?cz:0);
        a[i]=x*c-z*s; a[i+2]=x*s+z*c+(point?pivot:0);
      }
      // Interpolate on the nominal angular grid. The ROM's tiny sine-table
      // errors belong to geometry correction, not to reflection timing.
      const sector=angle*STEPS/TAU, offset=sector-Math.round(sector);
      const next=model.poses[(bin(angle)+(offset<0?-1:1)+STEPS)%STEPS];
      const links=pose[offset<0?'prevLinks':'nextLinks'] ??= reflectionLinks(pose,next,id);
      const neighbourUV=new Float32Array(next.cpu.buffer);
      const mix=Math.abs(offset);
      for (let i=0;i<pose.cpu.length;i+=20) {
        turn(floats,i,true); turn(floats,i+3,false);
        const j=(links[i/20]-1)*20;
        if (j<0) continue;
        floats[i+6]+=(neighbourUV[j+6]-floats[i+6])*mix;
        floats[i+7]+=(neighbourUV[j+7]-floats[i+7])*mix;
      }
      for (let i=0;i<160;i+=20) {
        turn(matrix,i,false); turn(matrix,i+3,false); turn(matrix,i+6,false); turn(matrix,i+9,true);
      }
      q.writeBuffer(cpu,0,vertices,0,pose.cpu.length);
      q.writeBuffer(instances,0,transforms);
      const aspect=canvas.width/canvas.height;
      const scale=Math.min(4.1,aspect*2.1)*zoom;
      const vp=model.viewport;
      params.set(vp.subarray(8,36));
      params.set(vp.subarray(36,52),32);
      params[0]=scale/aspect; params[5]=-scale;
      params[8]=0; params[9]=scale*.195;
      params[27]=0; params[28]=1; params[29]=1; params[31]=1;
      params.copyWithin(64,0,48); params[64+28]=-1000;
      params.copyWithin(128,0,48); params[128+28]=-1;
      q.writeBuffer(uniforms,0,params);
      const cos=matrix[0], sin=matrix[2];
      floorData.set([params[0],scale,params[8],params[9],cos,sin,-matrix[10],pivot]);
      for (let axle=0;axle<2;axle++) {
        const base=80+40*axle;
        const x=matrix[base+9], z=matrix[base+11]-pivot;
        floorData[8+axle*2]=Math.abs(cos*x+sin*z);
        floorData[9+axle*2]=cos*z-sin*x;
      }
      q.writeBuffer(floorUniform,0,floorData);
      const encoder=device.createCommandEncoder();
      const attachment = view => ({view,clearValue:[0,0,0,0],loadOp:'clear',storeOp:'store'});
      const pass=encoder.beginRenderPass({colorAttachments:[attachment(color.createView())],
        depthStencilAttachment:{view:depth.createView(),depthClearValue:0,depthLoadOp:'clear',depthStoreOp:'discard'}});
      pass.setBindGroup(0,texGroup); pass.setBindGroup(2,sceneGroup);
      for (const [i,kind] of ['opaque','depth','trans'].entries()) {
        pass.setPipeline(r.pullPipelines[kind]);
        pass.setBindGroup(1,vpGroup,[i*256]);
        if (!i) pass.draw(pose.opaque);
        else pass.draw(pose.refs.length/2-pose.opaque,1,pose.opaque);
      }
      pass.end();
      const composite=encoder.beginRenderPass({colorAttachments:[attachment(ctx.getCurrentTexture().createView())]});
      composite.setPipeline(blit); composite.setBindGroup(0,output); composite.draw(3); composite.end();
      q.submit([encoder.finish()]);
    }
    function destroy() {
      for (const item of [color,depth,texture,uniforms,floorUniform,refs,statics,instances,cpu,colours]) item?.destroy();
      ctx.unconfigure();
    }
    return {draw,destroy};
  }

  // Cache only complete, detached geometry. The ZIP directory contains the
  // individual ROM checksums. A changed directory or renderer schema starts
  // a fresh set. This cache is local, disposable and never part of a save.
  async function cache(rom) {
    const tail = await rom.slice(-65536).arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',tail));
    const key = 'poses-v1:'+rom.size+':'+digest.join('.');
    const db = await new Promise((resolve,reject)=>{
      const request = indexedDB.open('redux-showroom',1);
      request.onupgradeneeded = () => request.result.createObjectStore('cars');
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => reject(Error('Cache unavailable'));
    });
    return {
      close: () => db.close(),
      read(id) {
        return new Promise(resolve=>{
          const req=db.transaction('cars').objectStore('cars').get(id);
          req.onsuccess=()=>resolve(req.result?.key===key ? req.result.model : null);
          req.onerror=()=>resolve(null);
        });
      },
      write(id,model) {
        try { db.transaction('cars','readwrite').objectStore('cars').put({key,model},id); }
        catch { /* Storage is optional. Keep the in-memory car. */ }
      }
    };
  }

  let pending, expiry, warm;
  function clearCache() {
    clearTimeout(warm); clearTimeout(expiry);
    pending?.stop?.(); pending?.db?.close();
    pending=null;
  }
  async function prepare(job) {
    const {rom,models}=job;
    const stored=new Set();
    try {
      const db=await cache(rom);
      if (job!==pending) return db.close();
      job.db=db;
      // Restore the selected car first, independently of the other three.
      const first=garage.current;
      for (let i=0; i<models.length; i++) {
        const id=(first+i)%models.length;
        const model=await db.read(id);
        if (job!==pending) return;
        if (model?.count===STEPS && model.poses?.length===STEPS && model.texture?.length===2048*2048) {
          models[id]=model; stored.add(id); job.report?.(1);
        }
      }
    } catch { /* No IndexedDB or storage quota. Capture from the verified ZIP. */ }
    if (pending!==job) return;
    if (stored.size===models.length) { job.db.close(); return; }
    job.stop=loadModels(rom,models,value=>{
      job.failed=value<0;
      job.report?.(value);
      models.forEach((model,id)=>{
        if (model.count!==STEPS || stored.has(id)) return;
        stored.add(id);
        job.db?.write(id,model);
      });
      if (value===100 || value<0) job.db?.close();
    });
  }
  function acquire(rom) {
    if (!pending || pending.rom!==rom || pending.failed) {
      clearCache();
      pending={rom,reports:new Set(),report(value){for(const fn of this.reports) fn(value);},models:garage.cars.map(()=>({poses:[],count:0}))};
      void prepare(pending);
    }
    return pending;
  }
  window.ScudStudioRenderer = (canvas, report) => {
    const shell=window.ScudRedux;
    clearTimeout(warm); clearTimeout(expiry);
    const view=createView(canvas,shell.arcade.studioRenderer());
    const job=acquire(shell.studioROM);
    job.reports.add(report);
    return {
      ready: id => job.models[id].count === STEPS,
      // A rival can drive a different GT from the live cabinet.
      // Export just the rigid GT parts, never menu scenery or CPU polygons.
      hologram(id) {
        const model=job.models[id], pose=model.poses[0];
        if(model.count!==STEPS||!pose)return null;
        const indices=[];
        for(let i=0;i<pose.refs.length;i+=2)
          if(pose.refs[i+1]<8)indices.push(pose.refs[i],pose.refs[i+1]);
        return {vertices:model.statics,indices:new Uint32Array(indices),
          parts:new Float32Array(pose.instances.buffer,pose.instances.byteOffset,160)};
      },
      // Decode only the selected model's small sponsor tiles, on demand.
      decalIcon(id,slot) {
        const ram=job.models[id].texture;
        if (!ram) return;
        const word=paint.decals[id][slot][1], rgba4=word>>>28===7;
        const origin=word&0x3fffff, width=32<<((word>>>22)&7), height=32<<((word>>>25)&7);
        const tile=document.createElement('canvas');
        tile.width=width;tile.height=height;
        const ctx=tile.getContext('2d'), pixels=ctx.createImageData(width,height);
        for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
          const v=ram[origin+2048*y+x], p=4*(width*y+x);
          for(let c=0;c<3;c++) pixels.data[p+c]=rgba4 ?
            ((v>>>(12-c*4))&15)*17 : ((v>>>(10-c*5))&31)*255/31;
          pixels.data[p+3]=rgba4 ? (v&15)*17 : (v&32768 ? 0 : 255);
        }
        ctx.putImageData(pixels,0,0);
        return tile.toDataURL();
      },
      draw: (id,...args) => view.draw(job.models[id],id,...args),
      destroy(keep=false) {
        view.destroy();
        job.reports.delete(report);
        if (pending!==job || job.reports.size) return;
        if (!keep) clearCache();
        else expiry=setTimeout(clearCache,45000);
      }
    };
  };
  window.ScudStudioRenderer.focus = selected => {
    clearTimeout(warm);
    if (!selected || pending) return;
    warm=setTimeout(()=>{
      const shell=window.ScudRedux;
      if (shell.phase!=='menu' || !shell.studioROM || document.hidden) return;
      acquire(shell.studioROM);
      expiry=setTimeout(clearCache,45000);
    },300);
  };
  // Prepare one shared ROM capture while the linked cabinets boot. Starting
  // a new worker on the grid would stall the first visible racing frames.
  window.ScudStudioRenderer.preloadLinked=()=>{
    const rom=window.ScudRedux.studioROM;
    if(!rom)return;
    clearTimeout(warm);clearTimeout(expiry);
    const job=acquire(rom);
    // If everyone stays stock there is no rival renderer to release the
    // warm cache. Active renderers take ownership and cancel this timeout.
    expiry=setTimeout(()=>{
      if(pending===job&&!job.reports.size)clearCache();
    },45000);
  };
  // A linked replay can start with an opponent outside the cabinet frustum.
  // Use the imported ROM's showroom geometry in the race depth pass. The
  // model owns its texture and palette: neither overwrites the track atlas.
  window.ScudStudioRenderer.replay = (renderer,redraw) => {
    const rom=window.ScudRedux.studioROM;
    if(!rom)return null;
    clearTimeout(warm); clearTimeout(expiry);
    const job=acquire(rom), assets=new Map(), shared=[], resources=[];
    const {device}=renderer, q=device.queue;
    const uniform=device.createBuffer({size:8*3*256,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    resources.push(uniform);
    function group(layout,items){
      return device.createBindGroup({layout,entries:items.map((resource,binding)=>({binding,resource}))});
    }
    const uniformGroup=group(renderer.r3dLayout1,[{buffer:uniform,size:192}]);
    function store(data){
      const buffer=device.createBuffer({size:Math.max(4,data.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
      resources.push(buffer);
      q.writeBuffer(buffer,0,data);
      return {buffer};
    }
    function baseModel(model){
      const pose=model.poses[0];
      const texture=device.createTexture({size:[2048,2048],format:'r16uint',
        usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
      resources.push(texture);
      q.writeTexture({texture},model.texture,{bytesPerRow:4096},[2048,2048]);
      return {tex:group(renderer.r3dLayout0,[texture.createView()]),refs:store(pose.refs),
        statics:store(model.statics),colours:store(pose.colours)};
    }
    function build(id,model,design){
      const pose=model.poses[0];
      // Duplicate GTs share their atlas and geometry on this device, but
      // never their driver-specific paint, number or wheel overrides.
      const {tex,refs,statics,colours}=shared[id]??=baseModel(model);
      const instances=store(design?garage.style(pose.instances,0,design,id):pose.instances);
      const targets={frost:Number(design?.frost)||0};
      for(const key of ['primary','secondary','glass'])
        targets[key]=design?.[key]?paint.encodeTarget(0,design[key]):null;
      const cpu=design && garage.tint(pose.cpu,id,true,targets,design.finish,pose.instances);
      const scene=group(renderer.r3dLayout2,[refs,statics,instances,store(cpu||pose.cpu),colours,instances]);
      const track=window.ScudGhostTrack;
      const origin=new Float32Array(pose.instances.buffer,pose.instances.byteOffset+80,12);
      const inverse=track.transform(origin,[1,0,0,0,1,0,0,0,1,0,0,0],[],true);
      const params=new Float32Array(3*64);
      params.set(model.viewport.subarray(8,36));
      params.set(model.viewport.subarray(36,52),32);
      params[27]=0; params[28]=1; params[29]=-1; params[31]=1;
      return (pass,world,driver,target)=>{
        // Project the entire showroom pose (including CPU body panels) as
        // one rigid object. Keep a separate dynamic offset for each driver.
        const poseMatrix=track.transform([...target.slice(4,13),...target.slice(0,3)],inverse,[]);
        const p=world.u;
        for(let j=0;j<4;j++)for(let i=0;i<4;i++){
          params[j*4+i]=p[i]*poseMatrix[3*j]+p[4+i]*poseMatrix[3*j+1]+
            p[8+i]*poseMatrix[3*j+2]+(j===3?p[12+i]:0);
        }
        params.copyWithin(64,0,48); params[64+28]=-1000;
        params.copyWithin(128,0,48); params[128+28]=-1;
        const offset=driver*768;
        q.writeBuffer(uniform,offset,params);
        pass.setViewport(...world.view,0,1);
        pass.setScissorRect(...world.scissor);
        pass.setBindGroup(0,tex);
        pass.setBindGroup(2,scene);
        for(const [i,kind] of ['opaque','depth','trans'].entries()){
          pass.setPipeline(renderer.pullPipelines[kind]);
          pass.setBindGroup(1,uniformGroup,[offset+i*256]);
          if(i===0)pass.draw(pose.opaque);
          else pass.draw(pose.refs.length/2-pose.opaque,1,pose.opaque);
        }
      };
    }
    job.reports.add(redraw);
    return {
      get(id,design){
        const model=job.models[id];
        if(model?.count!==STEPS || !model.poses[0])return null;
        const key=design||id;
        if(!assets.has(key))assets.set(key,build(id,model,design));
        return assets.get(key);
      },
      destroy(){
        job.reports.delete(redraw);
        for(const resource of resources)resource.destroy();
        if(job===pending && !job.reports.size)clearCache();
      }
    };
  };
  window.ScudStudioRenderer.clearCache = clearCache;
})();
