'use strict';
// One session per linked cabinet. Only the confirmed GT travels over the
// reliable control channel. Never send profiles or touch the lockstep records.
(function(root){
  function session(link,nodes,owner,race){
    if(!Number.isInteger(nodes)||nodes<2||nodes>8||!Number.isInteger(owner)||owner<0||owner>=nodes)return;
    const enabled=race?.customPaint===1;
    const codes=Array(nodes).fill(null),designs=Array(nodes).fill(null);
    let sent=false,closed=false,selecting=false,garage;
    function send(c,message){
      try{if(c?.open)c.send(message);}catch{/* A departing peer must not stop the race. */}
    }
    function distribute(id,code,except){
      const message={t:'livery',node:id,code};
      if(link.isHost){
        for(const c of link.conns)if(c!==except)send(c,message);
      }else send(link.hostConn,message);
    }
    return {
      enabled,nodes,owner,codes,designs,
      attach(g){
        garage=g;
        garage.linkedPaint=enabled;
        if(enabled)root.ScudStudioRenderer?.preloadLinked?.();
      },
      upload(renderer,heap,u){
        if(!enabled||closed||!designs.some(Boolean))return;
        this.view??=new RivalView(this);
        this.view.upload(renderer,heap,u,garage.ramAddress());
      },
      receive(d,from){
        if(closed||!enabled||!from?.open)return;
        // A guest cannot choose another driver's node or send arbitrary data
        // through the host. The host relays only a canonical SRP1 string.
        if(link.isHost ? link.conns[from.node-1]!==from : from!==link.hostConn)return;
        const id=link.isHost?from.node:d.node;
        if(!Number.isInteger(id)||id<0||id>=nodes||id===owner||codes[id])return;
        const paint=root.ScudAPPaint;
        if(!paint||typeof d.code!=='string'||d.code.length>paint.codeLimit)return;
        const design=paint.parsePaintCode(d.code);
        if(!design)return;
        const code=paint.paintCode(design.id,design);
        codes[id]=code;
        designs[id]=design;
        if(link.isHost)distribute(id,code,from);
      },
      field(heap){
        if(closed||sent||!enabled||!garage)return;
        const ram=garage.ramAddress();
        if(!ram)return;
        const phase=heap[ram+0x104004];
        if(phase===17)selecting=true;
        if(!selecting||phase<19||phase>21)return;
        const id=heap[ram+0x104f47]-4;
        if(!(id>=0&&id<4))return;
        sent=true;
        const paint=root.ScudAPPaint;
        const code=paint.paintCode(id,garage.design(id));
        if(code!==paint.paintCode(id,{}))distribute(owner,code);
      },
      destroy(){
        closed=true;
        if(garage)delete garage.linkedPaint;
        this.view?.destroy();
      }
    };
  }
  // The arcade uses a separate low-detail mesh for opponents. Find only
  // the rigid shell at the linked chassis pose, never a car by colour.
  function parts(target,poses,counts,first,refs){
    const x=target[0]+.65*target[7],y=target[1]+.65*target[8],z=target[2]+.65*target[9];
    let best=.13,body=-1;
    for(let j=0;j<poses.length;j+=20){
      const dx=poses[j+9]-x;
      if(Math.abs(dx)>.4)continue;
      const d=dx*dx+(poses[j+10]-y)**2+(poses[j+11]-z)**2;
      if(d<best && (counts[j/20]===96 || counts[j/20]>=400)){
        body=j/20;
        best=d;
      }
    }
    if(body<0)return;
    if(counts[body]===96)return [body,body+1];
    const base=poses.subarray(body*20);
    const relative=i=>root.ScudGhostTrack.transform(base,poses.subarray(i*20),[],true);
    // The nearest LOD inserts exhausts between the shell and the wheels.
    // At medium distance the wheels are already baked into the shell.
    let end=body+1;
    if(counts[body]>=900){
      while(end<body+5 && end<counts.length && counts[end]>0 && counts[end]<120){
        const m=relative(end);
        if(Math.abs(m[9])>1.6||Math.abs(m[10])>1.5||Math.abs(m[11])>3)return;
        end++;
      }
      if(end+4>counts.length)return;
      for(let i=end;i<end+4;i++){
        if(counts[i]<120||counts[i]>240)return;
        const m=relative(i);
        if(Math.abs(Math.abs(m[9])-.75)>.25||Math.abs(m[11])>2)return;
      }
      end+=4;
    }
    // Retain the arcade shadow. Only interior, lamps and grille whose
    // vertex data runs directly into this shell belong to the same GT.
    let start=body;
    while(start>0 && body-start<96){
      const prev=start-1;
      if(!counts[prev] || first[prev]>=first[start] ||
         refs[first[prev]*2]+counts[prev]!==refs[first[start]*2])break;
      const m=relative(prev);
      if(Math.abs(m[9])>1.6||Math.abs(m[10])>1.5||Math.abs(m[11])>3)break;
      start--;
    }
    if(counts[body]<900 && body-start<3)return;
    return [start,end];
  }
  class RivalView {
    constructor(session){
      this.session=session;
      this.visible=[];
      this.redraw=()=>{};
    }
    upload(renderer,heap,u,ram){
      this.visible.length=0;
      const {designs,nodes,owner}=this.session,frame=heap.replay;
      const phase=frame?.phase??heap[ram+0x104004];
      if(this.failed||!(phase>=19&&phase<=27)||!u[32])return;
      try{
        const types=[];
        const targets=frame?frame.targets:root.ScudReplayCamera.drivers(heap,ram,nodes,types,owner);
        if(!targets)return;
        this.studio??=root.ScudStudioRenderer?.replay(renderer,this.redraw);
        if(!this.studio)return;
        const poses=new Float32Array(heap.buffer,u[33],u[32]*20);
        const refs=new Uint32Array(heap.buffer,u[31],u[30]*2);
        let counted=false;
        for(let id=0;id<nodes;id++){
          const design=designs[id],target=targets[id];
          if(!design||id===owner||target?.length!==13)continue;
          if(!frame && [2,0,3,1][types[id]-12]!==design.id)continue;
          if(frame?.rescue?.some(r=>r.id===id))continue;
          const render=this.studio.get(design.id,design);
          if(!render)continue;
          if(!counted){
            if(!this.counts||this.counts.length<u[32]){
              this.counts=new Uint32Array(u[32]+64);
              this.first=new Uint32Array(this.counts.length);
            }
            this.counts.fill(0,0,u[32]);
            for(let i=1;i<refs.length;i+=2){
              const index=refs[i];
              if(index<u[32]&&!this.counts[index]++)this.first[index]=i>>1;
            }
            counted=true;
          }
          const range=parts(target,poses,this.counts.subarray(0,u[32]),this.first,refs);
          if(!range)continue;
          const [start,end]=range;
          // A zero instance alpha makes vs_gpu drop the polygon. Only patch
          // the GPU copy once the replacement can be drawn in this field.
          const words=new Uint32Array(heap.buffer,u[33]+start*80,(end-start)*20);
          if(!this.copy||this.copy.length<words.length)this.copy=new Uint32Array(words.length);
          this.copy.set(words);
          for(let j=13;j<words.length;j+=20)this.copy[j]=0;
          renderer.device.queue.writeBuffer(renderer.pull.instances,start*80,this.copy,0,words.length);
          this.visible.push({id,target,render});
        }
      }catch(error){
        this.failed=true;
        console.warn('[GT Studio] Falling back to arcade rivals',error);
      }
    }
    draw(pass,draws,priority){
      if(!this.visible.length)return;
      let world;
      for(const d of draws){
        if(d.kind==='opaque'&&d.v.full&&!d.v.framedSky&&(!world||d.count>world.count))world=d;
      }
      if(world?.v.priority===priority)
        for(const {id,target,render} of this.visible)render(pass,world,id,target);
    }
    destroy(){this.studio?.destroy();}
  }
  root.ScudLinkPaint={session,RivalView,parts};
})(typeof window==='undefined'?globalThis:window);
