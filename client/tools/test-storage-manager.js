'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createStorage}=require('../src/storage-manager');
(async()=>{
  const user=await fs.mkdtemp(path.join(os.tmpdir(),'redux-storage-test-'));
  const legacy=path.join(user,'Scud Race Replays');
  const store=createStorage(user,legacy);
  try {
    for (const name of ['Scud Race Replays','Profiles','IndexedDB','Local Storage','Cache','Code Cache','Service Worker']) {
      await fs.mkdir(path.join(user,name));
      await fs.writeFile(path.join(user,name,'item'),'test');
    }
    await fs.writeFile(path.join(user,'Profiles','Driver-A.json'),'driver');
    await fs.writeFile(path.join(legacy,'sample.srr'),'race');
    await fs.writeFile(path.join(user,'addresses.json'),'{}');
    await store.init();
    assert.equal(await fs.readFile(store.at('Replays','sample.srr'),'utf8'),'race');
    assert.equal(await fs.readFile(store.at('Profiles','Driver-A.json'),'utf8'),'driver');
    assert.equal(await fs.readFile(store.at('Archipelago','addresses.json'),'utf8'),'{}');
    await fs.unlink(store.at('Replays','sample.srr'));
    const before=await store.report();
    assert.equal(before.bytes.Cache,8);
    await store.schedule(true);
    assert.equal((await store.report()).pending,true);
    await store.schedule(false);
    await store.init();
    assert.equal((await store.report()).bytes.Cache,8);
    await store.schedule(true);
    await store.init();
    const after=await store.report();
    assert.equal(after.pending,false);
    assert.equal(after.bytes.Cache,0);
    assert.equal(after.bytes.Databases,12);
    assert.equal(after.bytes.Replays,0);
    assert.equal(await fs.readFile(path.join(legacy,'sample.srr'),'utf8'),'race');
    console.log('Storage migration, cancellation, cache isolation and restart passed.');
  } finally {
    if(path.dirname(user)===os.tmpdir() && path.basename(user).startsWith('redux-storage-test-'))
      await fs.rm(user,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1});

