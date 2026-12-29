'use strict';
const assert=require('node:assert/strict');
const ice=require('../src/redux-ice');
const {EventEmitter}=require('node:events');
async function test(){
  let status;
  const link={reduxStatus:s=>status=s};
  assert.ok(ice(link).iceServers.every(s=>s.urls.startsWith('stun:')));
  assert.equal(status,'Direct only');
  link.reduxRelay={host:'turn.example.org',username:'test',credential:'test'};
  const config=ice(link);
  assert.deepEqual(config.iceServers.at(-1).urls,['turn:turn.example.org:3478?transport=udp','turn:turn.example.org:3478?transport=tcp']);
  for(const kind of ['srflx','relay']){
    const c=new EventEmitter();
    config.observe(c);
    c.open=true;
    c.peerConnection={addEventListener(){},getStats:async()=>new Map([
      ['pair',{type:'candidate-pair',state:'succeeded',nominated:true,localCandidateId:'a',remoteCandidateId:'b',currentRoundTripTime:.023}],
      ['a',{candidateType:'host'}],['b',{candidateType:kind}]
    ])};
    c.emit('open');
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(status.endsWith((kind==='relay'?'TURN':'P2P')+' 23 ms'));
    c.emit('close');
    assert.equal(status,'TURN configured');
  }
  link.reduxRelay.host='turn:bad';
  assert.throws(()=>ice(link));
  console.log('Redux ICE checks passed');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
