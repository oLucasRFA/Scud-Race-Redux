'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const format=require('../src/overlay/replay-format');
const race=require('../src/overlay/redux-race');
const store=require('../src/replay-store');

async function run() {
  assert.equal(format.ENGINE,require('../game-source.json').ref);
  const tape=new format.Tape();
  const input=Uint8Array.of(16,0,16,0,128,255,0);
  const other=Uint8Array.of(0,0,0,0,0,0,255);
  for (let i=0;i<66000;i++) tape.push(input,0);
  assert.equal(tape.size,18,'split identical commands after 65535 fields');
  for (let i=0;i<2000;i++) tape.push(i%2?input:other,0);
  const record={...tape.snapshot(),start:65200,rules:race.normalize({raceMode:2,playerNumber:8}),
    car:5,gear:1,course:2,paint:'SRP1-1-001234-ABCDEF-G-WFFAA88-N02',driver:'Pilot',date:123,mode:'local',
    laps:2,ticks:2000,splits:[1040,960],place:1,result:'finish',checks:[[67999,1234567]],deaths:[]};
  const raw=await format.pack(record);
  const {next}=await format.unpack(raw),dst=new Uint8Array(12);
  for (let i=0;i<68000;i++) {
    next(dst,3);
    assert.deepEqual(dst.subarray(3,10),i<66000||i%2?input:other);
  }
  assert.throws(()=>next(dst,3));
  await assert.rejects(format.unpack(raw.replace('Pilot','Other')));
  await assert.rejects(format.unpack('a'.repeat(format.MAX_BYTES+1)));
  for (const bad of [{version:2},{engine:'unrelated'},{course:8},{fields:0},{start:-1},{fields:100},
    {inputs:'AAAAAAAAAAAA'},{checks:[[1,400]]},{paint:'SRP1-0-STOCK-STOCK'},{splits:[10]},
    {rules:{...record.rules,playerNumber:9}},{deaths:[999999]},{gear:5},{result:'unknown'}]) {
    await assert.rejects(format.unpack(await format.pack({...record,...bad})),JSON.stringify(bad));
  }
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'redux-replay-'));
  try {
    const app={isPackaged:true};
    const folder=store.directory(app,{PORTABLE_EXECUTABLE_DIR:temp},path.join(temp,'temp','game.exe'));
    assert.equal(folder,path.join(temp,'Scud Race Replays'));
    assert.equal(store.directory(app,{},path.join(temp,'game.exe')),folder);
    const file='SRR-'+raw.slice(5,37)+'.srr';
    await store.request(folder,'write',file,raw);
    await assert.rejects(store.request(folder,'write',file,raw));
    assert.deepEqual((await store.request(folder,'list')).files,[file]);
    assert.equal(await store.request(folder,'read',file),raw);
    for (const name of ['../game.exe','../secret.srr','C:\\other.srr','anything.txt','a.srr:stream.srr'])
      await assert.rejects(store.request(folder,'read',name));
    if (process.platform!=='win32') {
      await fs.symlink(path.join(folder,file),path.join(folder,'link.srr'));
      await assert.rejects(store.request(folder,'read','link.srr'));
    }
    await fs.writeFile(path.join(folder,'other.srr'),'other app');
    await assert.rejects(store.request(folder,'delete','other.srr'));
    await store.request(folder,'delete',file);
    assert.deepEqual((await store.request(folder,'list')).files,['other.srr']);
  } finally { await fs.rm(temp,{recursive:true,force:true}); }
  console.log('SRR round trip, compatibility, limits, portable paths and deletion passed.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
