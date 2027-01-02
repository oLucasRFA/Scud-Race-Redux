'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(require.resolve('../src/overlay/redux.js'),'utf8');
function boot(android,returning=false,cold=false){
  const noop=()=>{};
  const element=()=>({dataset:{},hidden:true,attachShadow:element,append:noop,appendChild:noop,
    hasAttribute:()=>android,classList:{toggle:noop,add:noop,remove:noop},toggleAttribute:noop,
    setAttribute:noop,removeAttribute:noop,querySelector:element,replaceWith:noop});
  const engine={ram:0},window={ScudAP:{engine}},warnings=[];
  const view=returning?'redux-profile':'redux-test';
  const env={window,document:{documentElement:element(),head:element(),createElement:element,
    addEventListener:noop},addEventListener:noop,matchMedia:()=>({addEventListener:noop}),
    sessionStorage:{getItem:()=>cold?null:JSON.stringify({view})},navigator:{},console:{warn:(...a)=>warnings.push(a),error:console.error},
    clearTimeout:noop,setTimeout:noop,cancelAnimationFrame:noop,requestAnimationFrame:f=>{if(!["checkStart","padSkip"].includes(f.name))f()}};
  vm.runInNewContext(source,env);
  const shell=window.ScudRedux;
  let pauses=0;
  shell.showTitle=()=>shell.phase='title';
  shell.openMenu=()=>shell.phase='menu';
  shell.ready({start:noop,pause:()=>pauses++},returning?view:null);
  const heap=new Uint8Array(0x200100),h={heap:()=>heap,fields:9000,reduxWarmup:true};
  function tick(n,state){
    heap[64+0x104004]=state;
    while(n-- && h.reduxWarmup){h.fields++;shell.onField(h);}
  }
  return {shell,engine,h,tick,warnings,pauses:()=>pauses};
}
for(const android of [false,true]){
  const late=boot(android);
  late.tick(2500,0);
  late.engine.ram=64;
  late.tick(42,5);
  assert.equal(late.shell.phase,'attract');
  assert.equal(late.warnings.length,0);
  const normal=boot(android);
  normal.engine.ram=0xffffffff;
  normal.h.ramPtr=64;
  normal.tick(2399,1);
  normal.tick(42,5);
  assert.equal(normal.shell.phase,'attract');
  assert.equal(normal.engine.ram,64);
  const stuck=boot(android,false,true);
  stuck.engine.ram=64;
  stuck.tick(2401,2);
  assert.equal(stuck.shell.phase,'title');
  assert.equal(stuck.pauses(),1);
  assert.equal(stuck.warnings.length,1);
  stuck.shell.replayDemo();
  assert.equal(stuck.shell.phase,'title');
  const missing=boot(android,true);
  missing.tick(4801,0);
  assert.equal(missing.shell.phase,'menu');
  assert.equal(missing.h.reduxWarmup,false);
}
console.log('Redux boot: delayed RAM, normal demo, timeout, idle and menu return passed');
