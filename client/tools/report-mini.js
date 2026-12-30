'use strict';
const assert=require('node:assert/strict');
function report(rows){
  const straight=rows.length===4;
  assert(straight||rows.length===12);
  const results=rows.map((r,i)=>{
    assert.equal(r.length,straight?180:125);
    assert(r.every(a=>a.length===20&&a.every(Number.isFinite)));
    const mini=i%2===1,manual=i%4>=2;
    const step=k=>Math.hypot(...r[k].slice(0,3).map((x,j)=>x-r[k-1][j]));
    const mean=(start,end)=>r.slice(start,end).reduce((s,_,k)=>s+step(start+k),0)/(end-start);
    const slip=r.slice(12,41).map((a,k)=>{
      const dot=j=>a.slice(0,3).reduce((s,x,n)=>s+(x-r[k+11][n])*a[j+n],0);
      return Math.abs(Math.atan2(dot(3),-dot(9))*180/Math.PI);
    });
    const trial=['straight','recovery','turn'][Math.floor(i/4)];
    return {trial,car:mini?'Mini':'Porsche',gear:manual?'MT':'AT',gearAt90:r[90][18],
      speed:straight?mean(120,170):mean(50,80),gain:step(90)-step(34),peak:Math.max(...slip),travel:r[40][0]-r[12][0]};
  });
  const {mini}=require('./../src/overlay/handling');
  assert(results[1].speed<results[3].speed);
  for(const k of [0,2]){
    assert(results[k+1].speed<results[k].speed);
    assert(Math.abs(results[k+1].speed-(k?mini.manual:mini.automatic))<.005);
    if(straight)continue;
    assert(results[k+5].gain>results[k+4].gain);
    assert(results[k+9].peak<results[k+8].peak);
    assert(results[k+9].travel>=results[k+8].travel);
  }
  return results;
}
module.exports=report;
if(require.main===module)console.table(report(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8'))));
