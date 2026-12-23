'use strict';
// Executed in the engine worker. Record the answers the simulated cabinet
// actually consumed. WebRTC arrival times, chat and lobby state stay outside
// the replay. No allocations per field or network traffic in the viewer.
function attachReplayLink(link, buffer, playback) {
  const length=new Int32Array(buffer,0,1), bytes=new Uint8Array(buffer,4);
  const view=new DataView(buffer,4);
  const limit=playback?Atomics.load(length,0):bytes.length;
  let at=0;
  // Only changed words matter. Identical answers cost a byte, including
  // repeats during network jitter. The eight dictionaries stay in the worker.
  const previous=new Int32Array(8).fill(-1);
  const blocks=Array.from({length:8},()=>new Uint8Array(1024));
  const words=blocks.map(b=>new Uint32Array(b.buffer));
  const names=['open','joined','linked','published','wait','transitFields','fetch'];
  for (let id=0;id<names.length;id++) {
    const name=names[id], original=link[name].bind(link);
    link[name]=function(a,b,c) {
      if (playback) {
        if (at>=limit || bytes[at++]!==id) throw Error('Mismatched replay link event');
        if (id===6) {
          const type=bytes[at++];
          if (!type) return null;
          if (type===1) {
            const mask=at; at+=32;
            for (let i=0;i<256;i++) {
              if (bytes[mask+(i>>3)]&(1<<(i&7))) {
                words[a][i]=view.getUint32(at,true);
                at+=4;
              }
            }
            previous[a]=b;
          }
          if (previous[a]!==b || at>limit || type>2) throw Error('Invalid cabinet block');
          return blocks[a];
        }
        if (id===5) { at+=8; return view.getFloat64(at-8,true); }
        if (id===3) { at+=4; return view.getUint32(at-4,true); }
        const value=bytes[at++];
        return id===0||id===2 ? !!value : value;
      }
      const result=original(a,b,c);
      if (at+1058>limit) { Atomics.store(length,0,-1); return result; }
      bytes[at++]=id;
      if (id===6) {
        if (!result) bytes[at++]=0;
        else if (previous[a]===b) bytes[at++]=2;
        else {
          bytes[at++]=1;
          const mask=at; at+=32;
          for (let i=0;i<256;i++) {
            const k=i*4;
            const value=(result[k]|result[k+1]<<8|result[k+2]<<16|result[k+3]<<24)>>>0;
            if (value===words[a][i]) continue;
            words[a][i]=value;
            bytes[mask+(i>>3)]|=1<<(i&7);
            view.setUint32(at,value,true); at+=4;
          }
          previous[a]=b;
        }
      } else if (id===5) { view.setFloat64(at,result,true); at+=8; }
      else if (id===3) { view.setUint32(at,result,true); at+=4; }
      else bytes[at++]=Number(result);
      Atomics.store(length,0,at);
      return result;
    };
  }
  if (playback) {
    for (const name of ['publish','close','setJoined','setLinked']) link[name]=()=>{};
  }
}
module.exports={attachReplayLink};
