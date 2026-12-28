'use strict';
// Serialized into the engine worker alongside the replay adapter. Split
// workers have one writer per node and no network reordering. Publish the
// sequence only after the complete block is visible to the other workers.
function attachSplitLink(link,shared,L) {
  const node=L.splitNode;
  const head=new Int32Array(shared,0,L.headWords);
  const joined=new Int32Array(shared,L.joined,L.nodes);
  const published=new Int32Array(shared,L.pub,L.nodes);
  const tags=new Int32Array(shared,L.tags,L.nodes*L.ring);
  const records=new Uint8Array(shared,L.blocks,L.nodes*L.ring*L.slot);
  link.publish=(seq,block)=>{
    const slot=node*L.ring+seq%L.ring;
    records.set(block.subarray(0,L.slot),slot*L.slot);
    // Zero is an empty slot, including before the first sequence (0).
    Atomics.store(tags,slot,seq+1);
    Atomics.store(published,node,seq+1);
    Atomics.add(head,L.NOTIFY,1);
    Atomics.notify(head,L.NOTIFY);
  };
  link.published=j=>Atomics.load(published,j);
  link.fetch=(j,seq)=>{
    const slot=j*L.ring+seq%L.ring;
    if(Atomics.load(tags,slot)!==seq+1) return null;
    return records.subarray(slot*L.slot,(slot+1)*L.slot);
  };
  link.wait=(j,seq,timeout)=>{
    const end=performance.now()+timeout;
    for(;;) {
      const seen=Atomics.load(head,L.NOTIFY);
      // A replay records wait as one event. Internal polls must not
      // invoke the public methods decorated by the recording adapter.
      if(Atomics.load(published,j)>seq) return 0;
      const left=end-performance.now();
      if(Atomics.load(joined,j)===2||left<=0) return 1;
      Atomics.wait(head,L.NOTIFY,seen,Math.min(left,50));
    }
  };
}
module.exports={attachSplitLink};
