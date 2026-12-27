'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createStorage,openDataFolder}=require('../src/storage-manager');
(async()=>{
  const user=await fs.mkdtemp(path.join(os.tmpdir(),'redux-storage-test-'));
  const legacy=path.join(user,'Scud Race Replays');
  const store=createStorage(user,legacy);
  try {
    if (process.platform==='win32') {
      const base=path.join(user,'Roaming');
      const old=path.join(base,'ScudRaceAP');
      const root=path.join(base,'Scud Race Redux');
      const paths={appData:base,userData:old};
      const app={getPath:k=>paths[k],setPath:(k,v)=>{paths[k]=v;}};
      for (const dir of ['Local Storage','IndexedDB','Scud Race Redux/Profiles','Scud Race Redux/Replays']) {
        await fs.mkdir(path.join(old,dir),{recursive:true});
        await fs.writeFile(path.join(old,dir,'sample'),dir);
      }
      const {configureWindowsStorage}=require('../src/storage-manager');
      assert.equal(configureWindowsStorage(app),root);
      assert.equal(paths.sessionData,root);
      assert.equal(paths.userData,root);
      assert.equal(configureWindowsStorage(app),root);
      await assert.rejects(fs.stat(old),{code:'ENOENT'});
      for (const dir of ['Local Storage','IndexedDB','Game Data/Profiles','Game Data/Replays']) {
        assert.equal(await fs.readFile(path.join(root,dir,'sample'),'utf8'),dir.replace('Game Data','Scud Race Redux'));
      }
      await fs.mkdir(old);
      await fs.writeFile(path.join(old,'other'),'keep');
      configureWindowsStorage(app);
      assert.equal(await fs.readFile(path.join(old,'other'),'utf8'),'keep');
    }
    for (const name of ['Scud Race Replays','Profiles','IndexedDB','Local Storage','Cache','Code Cache','Service Worker']) {
      await fs.mkdir(path.join(user,name));
      await fs.writeFile(path.join(user,name,'item'),'test');
    }
    await fs.writeFile(path.join(user,'Profiles','Driver-A.json'),'driver');
    await fs.writeFile(path.join(legacy,'sample.srr'),'race');
    await fs.writeFile(path.join(user,'addresses.json'),'{}');
    await store.init();
    assert.equal(await openDataFolder({openPath:async dir=>{
      assert.equal(dir,store.backups);
      return '';
    }},store.backups),true);
    await assert.rejects(openDataFolder({openPath:async()=>'Access denied'},store.backups),/Access denied/);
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
    const driver={format:'scud-redux-driver',version:1,name:'Test',values:{'scudap.paint.0.primary':'#112233'}};
    for(let n=1;n<=7;n++) {
      driver.name='Driver '+n;
      assert(await store.backup('default',driver));
    }
    assert.equal(await store.backup('default',driver),false);
    await assert.rejects(store.backup('../escape',driver));
    const dir=path.join(store.backups,'default');
    const files=(await fs.readdir(dir)).sort();
    assert.equal(files.length,5);
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,files.at(-1)),'utf8')),driver);
    assert.deepEqual(JSON.parse(await fs.readFile(store.at('Garage','default.json'),'utf8')),driver.values);
    console.log('Storage migration, cancellation, cache isolation and restart passed.');
  } finally {
    if(path.dirname(user)===os.tmpdir() && path.basename(user).startsWith('redux-storage-test-'))
      await fs.rm(user,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1});

