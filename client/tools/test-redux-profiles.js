'use strict';
const assert = require('node:assert/strict');
const { createProfiles } = require('../src/overlay/redux-profiles');
{
  const data=new Map();
  const driver=createProfiles({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)});
  const mini={variant:'Day',car:'Mini Cooper S GT',position:1,raceTicks:80,lapTicks:[80]};
  driver.record(driver.id,{...mini,id:'old'});
  global.ReduxVehicles=require('../src/overlay/vehicles');
  driver.record(driver.id,{...mini,id:'new',vehicleId:'mini-cooper-s-gt',raceTicks:90,lapTicks:[90]});
  assert.deepEqual(driver.favorite(),{car:mini.car,count:2});
  assert.deepEqual(driver.stats().carUses,[['mini-cooper-s-gt',2]]);
  assert.equal(Object.values(driver.stats().best)[0].race.id,'old');
  assert.equal(Object.keys(driver.stats().best).length,1);
  // An older build can create another name-based record after migration.
  const catalog=global.ReduxVehicles;
  delete global.ReduxVehicles;
  driver.record(driver.id,{...mini,id:'faster',raceTicks:73,lapTicks:[73]});
  global.ReduxVehicles=catalog;
  driver.record(driver.id,{...mini,id:'later',vehicleId:'mini-cooper-s-gt'});
  assert.equal(Object.keys(driver.stats().best).length,1);
  assert.equal(Object.values(driver.stats().best)[0].race.id,'faster');
  assert.equal(Object.values(driver.stats().best)[0].lap,73);
  assert.equal(driver.favorite().count,4);
}
const values = new Map();
const storage = { getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,String(v)),
  removeItem: k => values.delete(k), get length() { return values.size; }, key: i => [...values.keys()][i] };
const id = '12345678-abcd-1234-abcd-123456789abc';
const make = () => createProfiles(storage, () => id);
storage.setItem('scudap.paint.0.primary', '#1133ee');
storage.setItem('scud-display-v1', '{"mode":"classic"}');
storage.setItem('scudap.seed.1.sharedProgress','{"coins":2}');
let first = make();
assert.equal(first.id, 'default');
assert.equal(first.storage.getItem('scudap.paint.0.primary'), '#1133ee');
first.rename(first.id, 'Lucas');
const second = first.create('Desert');
assert.throws(() => first.create('lucas'), /already/);
assert.throws(() => first.rename(first.id, ' '), /name/);
first.select(second.id);
const other = make();
assert.equal(other.current().name, 'Desert');
assert.equal(other.storage.getItem('scudap.paint.0.primary'), null);
assert.equal(other.storage.getItem('scud-display-v1'), null);
other.storage.setItem('scudap.paint.0.primary','#ee3311');
for (let car = 0; car < 4; car++) for (let slot = 1; slot <= 5; slot++) {
  other.storage.setItem('scudap.gtPreset.' + car + '.' + slot, 'paint-' + car + '-' + slot);
  assert.equal(first.storage.getItem('scudap.gtPreset.' + car + '.' + slot), null);
}
assert.notEqual(first.cabinetName('cabinet'), other.cabinetName('cabinet'));
assert.notEqual(other.cabinetName('cabinet', 'ap'), other.cabinetName('cabinet'));
const a = {id:'a',variant:'Medium',car:'Porsche 911 GT2',transmission:'Manual',position:2,laps:2,overtakes:3,raceTicks:100,lapTicks:[40,60]};
assert.equal(first.record(first.id,a),true);
assert.equal(first.record(first.id,a),false);
assert.equal(other.stats().attempts,0);
other.record(other.id,{...a,id:'b',position:null,raceTicks:null,lapTicks:[]});
assert.equal(other.stats().finishes,0);
assert.equal(first.stats().finishes,1);
assert.equal(first.stats().podiums,1);
assert.equal(Object.values(first.stats().best)[0].lap,40);
for(let i=0;i<105;i++) first.record(first.id,{...a,id:'run'+i,raceTicks:null,lapTicks:[]});
assert.equal(first.stats().history.length,100);
assert.equal(Object.values(first.stats().best)[0].race.id,'a');
assert.deepEqual(first.favorite(),{car:a.car,count:106});
other.record(other.id,{...a,id:'tie',car:'Ferrari F40'});
assert.deepEqual(other.favorite(),{car:'Ferrari F40',count:1});
assert.equal(first.favorite().count,106);
first.saveProgress('grand-prix',{round:1});
assert.equal(other.progress('grand-prix'),null);
assert.equal(first.progress('grand-prix').round,1);
assert.equal(storage.getItem('scudap.seed.1.sharedProgress'),'{"coins":2}');
other.select(first.id);
first = make();
assert.equal(first.current().name,'Lucas');
assert.equal(first.storage.getItem('scudap.paint.0.primary'),'#1133ee');
assert.equal(first.storage.getItem('scud-display-v1'),'{"mode":"classic"}');
first.remove(second.id);
assert.equal(first.list().length,1);
assert.equal(first.stats(second.id).attempts,0);
assert.throws(()=>first.remove('default'),/protected/);
assert.equal(storage.getItem('scudap.seed.1.sharedProgress'),'{"coins":2}');
console.log('Redux profiles: legacy preferences, unique names, isolated settings/garages, cabinet names, records, limits, local mode progress and deletion passed.');

storage.setItem('scudap.lastConnection','private server');
storage.setItem('scudredux.avatar.v1',JSON.stringify({badge:'Bolt',color:'#123456'}));
const preferences={
  'scudap.motion.v1':JSON.stringify({Slot:'1',Mode:'auto',Range:'45',Dead:'2',Invert:false}),
  'scudap.hud.widgets':'["live","checks"]',
  'scudap.hud.widgetGeometry':JSON.stringify({live:{x:20,y:40,width:140,height:70}}),
  'scudap.hud.colors':JSON.stringify({mode:'custom',primary:'#abcdef',accent:'#123456'}),
  'scudap.hud.enabled':'on','scudap.hud.transparent':'off','scudap.hud.opacity':'75',
  'scudap.hud.checkCount':'4','scudap.menuKey':'Insert','scudap.notify.sound':'on',
  'scudap.notify.quiet':'off','scudap.paint.1.frost':'100','scudap.gtPreset.1.5':'SRP1-1-STOCK-STOCK'
};
for (const [range,dead,r,d] of [['','',10,0],['125','12',120,9]]) {
  const raw=JSON.stringify({Range:range,Dead:dead});
  first.storage.setItem('scudap.motion.v1',raw);
  const snapshot=first.exportDriver();
  assert.equal(first.storage.getItem('scudap.motion.v1'),raw);
  assert.deepEqual(JSON.parse(snapshot.values['scudap.motion.v1']),{Range:String(r),Dead:String(d)});
  const scratch=new Map();
  const isolated=createProfiles({getItem:k=>scratch.get(k)??null,setItem:(k,v)=>scratch.set(k,v)},()=>id);
  assert.equal(isolated.importDriver(snapshot).id,id);
}
for(const [key,value] of Object.entries(preferences))first.storage.setItem(key,value);
storage.setItem('scudap.hud.unknown','private');
storage.setItem('scudap.paint.1.glass','#336699');
storage.setItem('scudap.paint.1.decal6','#abcdef');
const backup=JSON.parse(JSON.stringify(first.exportDriver()));
for(const [key,value] of Object.entries(preferences))assert.equal(backup.values[key],value,key);
assert(!('scudap.hud.unknown' in backup.values));
assert(!JSON.stringify(backup).includes('private server'));
assert(!Object.keys(backup.values).some(k=>k.includes('seed') || k.includes('profiles.v1')));
assert.throws(()=>first.importDriver({...backup,values:{'scudap.lastConnection':'bad'}}));
assert.throws(()=>first.importDriver({...backup,values:{'scudredux.local-races.v1':'{}'}}));
assert.throws(()=>first.importDriver({...backup,version:2}));
const badStorage={...storage,setItem(k,v){if(k==='scudredux.profiles.v1') throw Error('quota');storage.setItem(k,v);}};
const before=new Map(values);
for (const [key,value] of [
  ['scudap.paint.0.primary','x'],['scudap.paint.0','123456'],['scudap.paint.2.number','100'],
  ['scudap.paint.0.decal7','#123456'],['scudap.paint.0.finish','rust'],
  ['scudap.paint.1.frost','250'],['scudap.gtPreset.1.5','oops'],
  ['scudap.gtPreset.1.5','SRP1-0-STOCK-STOCK'],['scudap.menuKey','F5'],
  ['scudap.motion.v1','{"Slot":9}'],['scudap.hud.opacity','0'],['scudap.hud.widgets','["bogus"]']
]) {
  assert.throws(()=>first.importDriver({...backup,values:{...backup.values,[key]:value}}),/Invalid driver/);
  assert.deepEqual(values,before);
}
assert.throws(()=>createProfiles(badStorage,()=>id).importDriver(backup),/quota/);
assert.deepEqual(values,before);
const restored=first.importDriver(backup);
assert.equal(restored.name,'Lucas (2)');
assert.equal(first.current().name,'Lucas');
assert.deepEqual(first.stats(restored.id),first.stats());
for(const [key,value] of Object.entries(preferences))assert.equal(first.storageFor(restored.id).getItem(key),value,key);
assert.equal(first.storageFor(restored.id).getItem('scudap.paint.1.glass'),'#336699');
assert.equal(first.storageFor(restored.id).getItem('scudap.paint.1.decal6'),'#abcdef');
assert.deepEqual(first.progress('grand-prix',restored.id),{round:1});
assert.deepEqual(JSON.parse(first.storageFor(restored.id).getItem('scudredux.avatar.v1')).badge,'Bolt');
assert.deepEqual(first.exportDriver(),backup);
first.select(restored.id);
assert.deepEqual(make().exportDriver().values,backup.values);
console.log('Driver JSON: round trip, privacy, duplicates, invalid files and quota rollback passed.');
