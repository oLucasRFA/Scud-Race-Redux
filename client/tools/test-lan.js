'use strict';
const assert=require('node:assert/strict');
const {once}=require('node:events');
const WebSocket=require('ws');
const {createLan}=require('../src/lan');

async function check() {
  const a=createLan(), b=createLan(), code='ABCD2';
  const {address,port}=await a.request('host',{name:'Test driver',code});
  const connect=async id=>{
    const ws=new WebSocket('ws://'+address+':'+port+'/peerjs?id='+id,{origin:'http://127.0.0.1:47811'});
    const [message]=await once(ws,'message');
    assert.equal(JSON.parse(message).type,'OPEN');
    return ws;
  };
  try {
    const host=await connect('scudp-'+code);
    await a.request('count',2);
    const result=await b.request('find',code);
    assert.equal(result.name,'Test driver');
    assert.equal(result.players,2);
    const id='guest-'+crypto.randomUUID();
    const guest=await connect(id);
    guest.send(JSON.stringify({src:'forged',dst:'scudp-'+code,type:'OFFER'}));
    assert.equal(JSON.parse((await once(host,'message'))[0]).src,id);
    host.send(JSON.stringify({dst:id,type:'ANSWER'}));
    assert.equal(JSON.parse((await once(guest,'message'))[0]).src,'scudp-'+code);
    a.stop();
    await assert.rejects(b.request('find',code),/not found/);
    console.log('LAN discovery, signaling and cleanup passed.');
  } finally {a.stop();b.stop();}
}
check().catch(e=>{console.error(e);process.exitCode=1;});
