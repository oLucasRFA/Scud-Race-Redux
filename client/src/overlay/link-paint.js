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
      attach(g){garage=g;garage.linkedPaint=enabled;},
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
  root.ScudLinkPaint={session};
})(typeof window==='undefined'?globalThis:window);
