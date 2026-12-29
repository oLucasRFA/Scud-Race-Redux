'use strict';
// SRR1. Record the seven input bytes and optional Time Lap poses, counted
// in simulation fields. No executable state, RAM dump, ROM or AP messages.
(function(root) {
  const MAX_FIELDS = 216000, MAX_BYTES = 8*1024*1024;
  const ENGINE = '8c0e87b9e846fc14cb1e6c2f6568bdc50120c925';
  const node = typeof module !== 'undefined' && module.exports;
  const paint = () => node ? require('./paint-utils') : root.ScudAPPaint;
  const rules = () => node ? require('./redux-race') : root.ScudReduxRace;
  function verify(ok) {
    if (!ok) throw Error('Invalid or damaged replay.');
  }
  const integer = (v,a,b) => Number.isSafeInteger(v) && v>=a && v<=b;
  function encode(bytes) {
    let text='';
    for (let i=0;i<bytes.length;i+=16384) text+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(text);
  }
  class Tape {
    constructor() {
      this.bytes=new Uint8Array(9*1024);
      this.size=this.fields=this.repeat=0;
    }
    push(heap,ptr) {
      if (this.fields>=MAX_FIELDS) return false;
      let i=this.size-9;
      const b=this.bytes;
      let same=i>=0 && this.repeat<65535;
      for (let j=0; same && j<7; j++) same=b[i+2+j]===heap[ptr+j];
      if (!same) {
        if (this.size===b.length) {
          this.bytes=new Uint8Array(Math.min(MAX_FIELDS*9,b.length*2));
          this.bytes.set(b);
        }
        i=this.size;
        for (let j=0;j<7;j++) this.bytes[i+2+j]=heap[ptr+j];
        this.size+=9;
        this.repeat=0;
      }
      this.bytes[i]=++this.repeat & 255;
      this.bytes[i+1]=this.repeat>>>8;
      this.fields++;
      return true;
    }
    snapshot() { return {fields:this.fields,inputs:encode(this.bytes.subarray(0,this.size))}; }
  }
  function reader(record) {
    verify(typeof record.inputs==='string' && record.inputs.length<=record.fields*12 && record.inputs.length%12===0);
    const data=atob(record.inputs);
    let total=0, offset=0, remaining=0;
    const count=i=>data.charCodeAt(i) | data.charCodeAt(i+1)<<8;
    for (let i=0;i<data.length;i+=9) {
      const n=count(i);
      verify(n>0 && i+9<=data.length);
      total+=n;
    }
    verify(total===record.fields);
    return (heap,ptr)=>{
      if (!remaining) { verify(offset<data.length); remaining=count(offset); offset+=9; }
      for (let i=0;i<7;i++) heap[ptr+i]=data.charCodeAt(offset-7+i);
      remaining--;
    };
  }
  // A separate cursor keeps seeking independent of background indexing.
  function inputLevels(record) {
    const next=reader(record);
    const sample=new Uint8Array(7);
    const levels=new Uint8Array(record.fields*3);
    for(let i=0;i<levels.length;i+=3) {
      next(sample,0);
      levels[i]=sample[4];
      levels[i+1]=sample[5];
      levels[i+2]=sample[6];
    }
    return levels;
  }
  function validate(r) {
    verify(r && typeof r==='object' && !Array.isArray(r));
    if (r.version!==1 || r.engine!==ENGINE) throw Error('Incompatible replay version or engine.');
    verify(integer(r.fields,1,MAX_FIELDS) && integer(r.start,0,r.fields-1));
    verify(integer(r.date,0,8640000000000000) && typeof r.driver==='string' && r.driver.length<=64);
    if (r.mode==='link') {
      const c=r.network;
      verify(c && integer(c.nodes,2,8) && integer(c.node,0,c.nodes-1) && integer(c.delay,0,255));
      if(c.paints!==undefined){
        verify(r.rules?.customPaint===1 && Array.isArray(c.paints) && c.paints.length===c.nodes);
        verify(c.paints.every((code,id)=>code===null || (id!==c.node && typeof code==='string' &&
          code.length<=paint().codeLimit && !!paint().parsePaintCode(code))));
      }
      verify([c.async,c.predict,c.smooth].every(v=>integer(v,0,1)));
      verify(typeof c.blocks==='string' && c.blocks.length>0 && c.blocks.length%4===0);
      verify(integer(c.size,1,32*1024*1024));
    } else verify(r.network===undefined);
    verify(['local','ap','link'].includes(r.mode) && ['finish','timeout','retired'].includes(r.result));
    verify(integer(r.course,0,4) && integer(r.car,0,7) && integer(r.gear,0,1));
    verify(integer(r.place,0,40) && integer(r.laps,0,100));
    verify(r.rules && Object.entries(rules().normalize(r.rules)).every(([k,v])=>r.rules[k]===v));
    verify(r.paint===null || (r.car>=4 && typeof r.paint==='string' && r.paint.length<=paint().codeLimit && paint().parsePaintCode(r.paint)?.id===r.car-4));
    verify(Array.isArray(r.splits) && r.splits.length<=100 && r.splits.every(t=>integer(t,1,MAX_FIELDS)));
    verify(integer(r.ticks,0,MAX_FIELDS) && (!r.splits.length || r.splits.reduce((a,b)=>a+b,0)===r.ticks));
    if (r.ghost!==undefined) {
      verify(typeof r.ghost==='string' && r.ticks>0 &&
        integer(r.ghost.length/64,r.ticks,Math.min(40000,r.ticks+3,r.fields-r.start)));
    }
    verify(Array.isArray(r.checks) && r.checks.length<=MAX_FIELDS/57+2 && r.checks.length>0);
    let prev=-1;
    for (const pair of r.checks) {
      verify(Array.isArray(pair) && pair.length===2 && integer(pair[0],prev+1,r.fields-1) && integer(pair[1],0,0xffffffff));
      prev=pair[0];
    }
    verify(prev===r.fields-1);
    verify(Array.isArray(r.deaths) && r.deaths.length<=256 && r.deaths.every((v,i)=>integer(v,i?r.deaths[i-1]+1:0,r.fields-1)));
    return reader(r);
  }
  async function hash(text) {
    const bytes=new TextEncoder().encode(text);
    verify(bytes.length<=MAX_BYTES-70);
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  }
  async function pack(record) {
    const body=JSON.stringify({version:1,engine:ENGINE,...record});
    return 'SRR1\n'+await hash(body)+'\n'+body;
  }
  async function unpack(text) {
    verify(typeof text==='string' && text.length<=MAX_BYTES && text.startsWith('SRR1\n') && text[69]==='\n');
    const body=text.slice(70);
    verify(await hash(body)===text.slice(5,69));
    const record=JSON.parse(body);
    const next=validate(record);
    return {record,next};
  }
  const LINK_LIMIT=32*1024*1024;
  async function compressLink(buffer,size) {
    verify(integer(size,1,LINK_LIMIT));
    const data=new Uint8Array(buffer,4,size).slice();
    const stream=new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'));
    return encode(new Uint8Array(await new Response(stream).arrayBuffer()));
  }
  async function expandLink(network) {
    verify(integer(network.size,1,LINK_LIMIT));
    const raw=atob(network.blocks);
    const data=new Uint8Array(raw.length);
    for (let i=0;i<raw.length;i++) data[i]=raw.charCodeAt(i);
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const buffer=new SharedArrayBuffer(4+network.size), bytes=new Uint8Array(buffer,4);
    let at=0;
    try {
      for (;;) {
        const {value,done}=await stream.read();
        if (done) break;
        verify(at+value.length<=bytes.length);
        bytes.set(value,at); at+=value.length;
      }
      verify(at===bytes.length);
      Atomics.store(new Int32Array(buffer,0,1),0,at);
      return buffer;
    } finally { await stream.cancel().catch(()=>{}); }
  }
  function filename(record,text) {
    const {COURSES,CARS}=rules();
    const title=(items,id)=>items.find(([key])=>key===id)[1];
    // Keep names portable, even with long Unicode driver names. The suffix
    // distinguishes different races with the same timestamp and settings.
    const driver=Array.from(record.driver.normalize('NFC').replace(/[^\p{L}\p{M}\p{N} _-]+/gu,' ')
      .trim().replace(/\s+/g,' ')).slice(0,32).join('') || 'Driver';
    const d=new Date(record.date);
    const pair=n=>String(n).padStart(2,'0');
    const date=[d.getFullYear(),pair(d.getMonth()+1),pair(d.getDate())].join('-');
    const time=[d.getHours(),d.getMinutes(),d.getSeconds()].map(pair).join('-');
    const track=title(COURSES,record.course)+(record.rules.reverse && record.course!==4?' Reverse':'');
    return [track,title(CARS,record.car),driver,date+' '+time,text.slice(5,17)].join(' - ')+'.srr';
  }
  const api={filename,Tape,inputLevels,pack,unpack,MAX_BYTES,MAX_FIELDS,ENGINE,LINK_LIMIT,compressLink,expandLink};
  if (node) module.exports=api;
  else root.ScudReplayFormat=api;
})(globalThis);
