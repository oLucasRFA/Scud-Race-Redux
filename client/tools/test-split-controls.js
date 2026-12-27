'use strict';
const assert=require('node:assert/strict');
const {controls}=require('../src/overlay/split-lobby');
const {controller}=require('../src/overlay/split-race');
const {createProfiles}=require('../src/overlay/redux-profiles');
const data=new Map();
const profiles=createProfiles({
  getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k),
  get length(){return data.size;},key:i=>[...data.keys()][i]
},()=> 'b'.repeat(36));
const p1={device:0,profile:profiles.id};
const p2={device:1,profile:profiles.create('Second').id};
const guest={device:2,profile:null};
const keyboard={device:'keys',profile:p1.profile};
const change=(editor,row,d=1)=>editor.rows()[row][2](d);
const setup=controls(p1,profiles);
change(setup,1);
assert.equal(setup.rows()[2][0],'Swap with Brake');
assert.equal(p1.bindings[7],7);
change(setup,2);
assert.equal(setup.describe(7),'LT');
assert.equal(setup.describe(6),'RT');
assert.equal(controls({...p1,kind:'sony'},profiles).describe(7),'L2');
assert.equal(controls(p2,profiles).describe(7),'RT');
const keys=controls(keyboard,profiles);
change(keys,1,-1);
change(keys,2);
assert.equal(controls(keyboard,profiles).describe('ArrowUp'),'Z');
assert.equal(controls(p1,profiles).describe(7),'LT');
const exported=profiles.exportDriver().values;
assert.ok(exported['scudredux.split.keys.v1']&&exported['scudredux.split.pad.v1']);
const g=controls(guest,profiles);
change(g,1);change(g,2);
assert.equal(controls(guest,profiles).describe(7),'LT');
assert.deepEqual(profiles.exportDriver().values,exported);
const pads=[0,1].map(()=>({connected:true,axes:[0],buttons:Array.from({length:16},(_,i)=>({value:i===6?.5:0}))}));
Object.defineProperty(globalThis,'navigator',{value:{getGamepads:()=>pads},configurable:true});
function read(seat) {
  const heap=new Uint8Array(12);
  controller(seat,new Set(['KeyZ']),{result:()=>({done:true})}).write(heap,0);
  return [...heap.slice(5,7)];
}
assert.deepEqual(read(p1),[128,0]);
assert.deepEqual(read(p2),[0,128]);
assert.deepEqual(read(keyboard),[255,0]);
change(setup,3);
assert.equal(controls(p1,profiles).describe(7),'RT');
profiles.storageFor(p1.profile).setItem('scudredux.split.pad.v1',JSON.stringify(Array(12).fill(8)));
assert.equal(controls(p1,profiles).describe(7),'RT');
console.log('Split control swaps, analog input, profiles, guest isolation, keyboard, reset and fallback passed.');
