'use strict';
const assert=require('node:assert/strict');
const {lobby,layouts}=require('../src/overlay/split-lobby');
const {createProfiles}=require('../src/overlay/redux-profiles');
const data=new Map();
const profiles=createProfiles({
  getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)
},()=> 'a'.repeat(36));
const second=profiles.create('Second');
const vm=require('node:vm'),fs=require('node:fs');
const scope={ScudAP:{},ScudAPPaint:require('../src/overlay/paint-utils'),ScudReduxProfiles:profiles};
vm.runInNewContext(fs.readFileSync(require.resolve('../src/overlay/garage'),'utf8'),{window:scope});
const seat={paint:true,ram:16};
const garage=scope.ScudAP.createSplitGarage(profiles.storageFor(second.id),seat);
assert.ok(garage.commit(0,{primary:'#0088ff'}));
assert.equal(scope.ScudAP.garage.design(0).primary,null);
assert.equal(profiles.storageFor(second.id).getItem('scudap.paint.0.primary'),'#0088ff');
assert.throws(()=>profiles.storageFor('invalid'));
assert.ok(garage.cardPaint(new Float32Array(32),0));
seat.paint=false;
assert.ok(!garage.cardPaint(new Float32Array(32),0));
const l=lobby(profiles.list(),second.id);
assert.equal(l.join(2,'pad'),true);
assert.equal(l.join(2,'pad'),false);
assert.equal(l.confirm(),false);
l.join(0,'sony');
assert.equal(l.seats[0].profile,second.id);
assert.equal(l.seats[1].profile,'default');
assert.equal(l.options().length,2);
l.move(-1);
assert.equal(l.layout().name,'Horizontal');
l.join(3,'pad');
assert.equal(l.options().length,4);
assert.equal(l.seats[2].profile,null);
for (const option of layouts(3)) for(const i of [0,1,2]) assert.ok(option.areas.includes('p'+i));
l.join('keys','keyboard');
assert.equal(l.join(1,'pad'),false);
assert.equal(l.options().length,1);
l.setDisplays(4);
l.move(1);
assert.ok(l.layout().multi);
assert.ok(l.confirm());
assert.equal(l.join(1,'pad'),false);
assert.equal(l.ready(l.seats[0]),false);
assert.deepEqual(l.choices(l.seats[2]).map(p=>p.id),[null]);
l.moveProfile(l.seats[1],1);
l.moveProfile(l.seats[2],1);
assert.equal(l.seats[2].profile,'default');
l.seats[0].view='options';
l.ready(l.seats[0]);
l.reset();
assert.ok(l.seats.every(s=>!s.ready&&s.view==='profile'));
l.confirm();
l.leave(2);
assert.equal(l.stage,'layout');
assert.equal(l.seats.length,3);
l.confirm();
l.seats.forEach((s,i)=>{s.view='options';assert.equal(l.ready(s),i===2);});
assert.equal(l.stage,'race');
assert.equal(l.ready(l.seats[0]),false);
console.log('Split layouts, device ownership, profiles, global back and ready barrier passed.');
const {EventEmitter}=require('node:events');
const {installDisplays}=require('../src/split-displays');
function fakeWindow() {
  const win=new EventEmitter();
  win.webContents=Object.assign(new EventEmitter(),{
    setWindowOpenHandler(fn){this.open=fn;},getURL:()=> 'http://127.0.0.1:47811/'
  });
  return Object.assign(win,{getBounds:()=>({}),setBounds(b){this.bounds=b;},showInactive(){this.shown=true;},
    isDestroyed(){return this.closed;},destroy(){this.closed=true;this.emit('closed');}});
}
const displays=[{id:1,bounds:{x:-1280}},{id:2,bounds:{x:0}}];
const screens=Object.assign(new EventEmitter(),{getAllDisplays:()=>displays,getDisplayMatching:()=>displays[1]});
const main=fakeWindow(),aux=fakeWindow();
const list=installDisplays(main,screens,'http://127.0.0.1:47811',{});
assert.deepEqual(list().map(d=>d.id),[2,1]);
const request={url:'about:blank',frameName:'redux-display-1'};
assert.equal(main.webContents.open({...request,frameName:'redux-display-2'}).action,'deny');
assert.equal(main.webContents.open(request).action,'allow');
main.webContents.emit('did-create-window',aux,request);
assert.ok(aux.shown);
assert.equal(aux.bounds.x,-1280);
assert.equal(main.webContents.open(request).action,'deny');
screens.emit('display-removed',{},displays[0]);
assert.ok(aux.closed);
main.destroy();
assert.equal(screens.listenerCount('display-removed'),0);
const {connect,controller}=require('../src/overlay/split-race');
const {createLaunch}=require('../src/overlay/redux-race');
const h=new Uint8Array(2<<20);
const input=controller({device:'keys',ram:100},new Set(['ArrowLeft','ArrowUp','KeyE']),createLaunch(),assert.fail);
h[100+0x104004]=17;
input.write(h,0);
assert.equal(h[5],0);
h[100+0x104004]=21;
input.write(h,0);
assert.deepEqual(Array.from(h.slice(0,7)),[0,0,16,0,1,255,0]);
(async()=>{
  const {CentralLinkNet}=await import('../game/central-link-net.js');
  for(const count of [2,3,4]) {
    const nodes=Array.from({length:count},()=>new CentralLinkNet());
    connect(nodes);
    nodes.forEach((link,i)=>{
      link.setJoined(1);
      link.publish(42,new Uint8Array(1024).fill(i+1));
    });
    nodes[0].setLinked();
    for(const link of nodes) {
      assert.equal(link.linked(),true);
      for(let i=0;i<count;i++) {
        assert.equal(link.joined(i),1);
        assert.equal(link.fetch(i,42)[0],i+1);
        assert.equal(link.recordCount[i],i===link.node?0:1);
      }
    }
  }
  console.log('Split controller and 2–4 cabinet local link passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
