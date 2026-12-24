'use strict';
const assert=require('node:assert/strict');
const {once}=require('node:events');
const WebSocket=require('ws');
const {createLan}=require('../src/lan');

async function check() {
  const a=createLan(), b=createLan(), code='ABCD2';
  const {address,port,key}=await a.request('host',{name:'Test driver',code});
  const connect=query=>new WebSocket('ws://'+address+':'+port+'/redux?'+query,
    {origin:'http://127.0.0.1:47811'});
  try {
    const host=connect('key='+key);
    await once(host,'open');
    await a.request('count',2);
    const result=await b.request('find',code);
    assert.equal(result.name,'Test driver');
    assert.equal(result.players,2);
    const rejected=connect('code=WRONG');
    await once(rejected,'close');
    const guest=connect('code='+code);
    const [[opened],[assigned]]=await Promise.all([once(host,'message'),once(guest,'message')]);
    const id=JSON.parse(opened).id;
    assert.equal(JSON.parse(assigned).assigned,id);
    guest.send(JSON.stringify({id:42,t:'hello'}));
    assert.equal(JSON.parse((await once(host,'message'))[0]).id,id);
    const record=Buffer.alloc(1029,7);
    guest.send(record);
    const [packet]=await once(host,'message');
    assert.equal(packet.readUInt32BE(0),id);
    host.send(packet);
    assert.deepEqual((await once(guest,'message'))[0],record);
    a.stop();
    await assert.rejects(b.request('find',code),/not found/);
    console.log('LAN discovery, routing, binary records and cleanup passed.');
  } finally {a.stop();b.stop();}
}
check().catch(e=>{console.error(e);process.exitCode=1;});
