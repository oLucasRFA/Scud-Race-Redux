'use strict';
(() => {
  const codec=window.ScudReplayFormat;
  const android=window.ScudReplayFiles, desktop=window.scudReplays;
  const native=!!(android||desktop);
  const waiting=new Map();
  let sequence=0;
  if (android) android.onmessage=event=>{
    const {id,value,error}=JSON.parse(event.data);
    const pending=waiting.get(id);
    if (!pending) return;
    waiting.delete(id);
    if (error) pending.reject(Error(error));
    else pending.resolve(value);
  };
  function request(op,name,data) {
    if (desktop) return desktop.request(op,name,data);
    return new Promise((resolve,reject)=>{
      const id=++sequence;
      waiting.set(id,{resolve,reject});
      android.postMessage(JSON.stringify({id,op,name,data}));
    });
  }
  // Use the local database on the web and as an outbox when a removable
  // folder has gone away. Never discard a recording on a failed write.
  function local(op,name,data) {
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open('redux-replays',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('files');
      open.onerror=open.onblocked=()=>reject(Error('Local storage unavailable.'));
      open.onsuccess=()=>{
        const db=open.result;
        const tx=db.transaction('files',op==='read'||op==='list'?'readonly':'readwrite');
        const s=tx.objectStore('files');
        const r=op==='list'?s.getAllKeys():op==='read'||op==='rename'?s.get(name):op==='write'?s.add(data,name):s.delete(name);
        if (op==='rename') r.onsuccess=()=>{
          if (r.result!==data.text) return tx.abort();
          s.add(data.text,data.to);
          s.delete(name);
        };
        tx.onabort=()=>reject(tx.error);
        tx.oncomplete=()=>resolve(r.result);
        db.close();
      };
    });
  }
  async function choose(force=false) {
    if (!android) return;
    try {
      if (!force && (localStorage.getItem('replay-prompted') || (await request('list')).folder)) return;
      await request('choose');
      localStorage.setItem('replay-prompted','1');
    } catch { /* The library exposes the folder picker again. */ }
  }
  async function store(text) {
    const {record}=await codec.unpack(text);
    const name=codec.filename(record,text);
    if (native) {
      try { await request('write',name,text); return true; }
      catch { /* Retry next time the library opens. */ }
    }
    await local('write',name,text);
    return !native;
  }
  const read=ref=>ref.local?local('read',ref.name):request('read',ref.name);
  async function list() {
    const items=[];
    let folder='', files=[], skipped=0, pending=0;
    if (native) {
      try { ({folder,files}=await request('list')); }
      catch { folder=''; }
    }
    const keys=await local('list').catch(()=>[]);
    const refs=files.map(name=>({name,local:false}));
    for (const name of keys) {
      if (native && folder) {
        try {
          const text=await local('read',name);
          if (!files.includes(name)) await request('write',name,text);
          else if (await request('read',name)!==text) throw Error('File conflict');
          await local('delete',name);
          if (!files.includes(name)) refs.push({name,local:false});
          continue;
        } catch { /* Keep the unsaved copy. */ }
      }
      refs.push({name,local:true});
      if (native) pending++;
    }
    for (const ref of refs) {
      try {
        const text=await read(ref);
        const {record}=await codec.unpack(text);
        // Migrate only untouched application-generated names. A conflict or
        // a read-only provider leaves the old entry playable under its name.
        if (ref.name==='SRR-'+text.slice(5,37)+'.srr') {
          const to=codec.filename(record,text);
          try {
            if (ref.local) await local('rename',ref.name,{text,to});
            else if (!await request('rename',ref.name,to)) throw Error('Rename unavailable');
            ref.name=to;
          } catch { /* keep the original reference */ }
        }
        const {inputs,checks,deaths,network,ghost,...info}=record;
        items.push({...info,hasGhost:!!ghost,hasDeaths:!!deaths.length,ref,fileBytes:new Blob([text]).size,hash:text.slice(5,69)});
      } catch { skipped++; }
    }
    items.sort((a,b)=>b.date-a.date);
    return {items,skipped,pending,folder:folder||'On this device'};
  }
  async function verified(item) {
    const text=await read(item.ref);
    await codec.unpack(text);
    if (text.slice(5,69)!==item.hash) throw Error('File changed. Reopen the library.');
    return text;
  }
  async function remove(item) {
    await verified(item);
    const {name}=item.ref;
    if (item.ref.local) await local('delete',name);
    else await request('delete',name);
    await window.ScudReplayCache?.remove(item.hash);
  }
  async function share(item) {
    const text=await verified(item), name=codec.filename(item,text);
    if (native) return request('export',name,text);
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([text],{type:'application/octet-stream'}));
    a.download=name;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    return true;
  }
  window.ScudReplayStorage={store,list,read,remove,share,choose,android:!!android};
})();
