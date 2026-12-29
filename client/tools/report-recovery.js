'use strict';
// Input: JSON from the recovery suite. Impact is a heuristic, -1 means no trigger.
const assert=require('node:assert/strict');
function summarize(traces){
  assert.equal(traces.length,10);
  return traces.map((row,i)=>{
    assert.equal(row.length,71);
    const impact=row.findIndex(a=>a[18]>.04);
    const slip=row.map((a,k)=>{
      if(!k)return 0;
      const dot=j=>a.slice(0,3).reduce((s,x,n)=>s+(x-row[k-1][n])*a[j+n],0);
      return Math.abs(Math.atan2(dot(3),-dot(9))*180/Math.PI);
    });
    const step=k=>Math.hypot(...row[k].slice(0,3).map((x,n)=>x-row[k-1][n]));
    const release=i<4?18:i<8?22:30;
    // The final five fields must also be within the threshold.
    const settled=i===4||i===5||impact>=0?null:slip.findIndex((_,k)=>
      k>=release&&k<=row.length-5&&slip.slice(k).every(x=>x<.5));
    row.forEach((sample,k)=>{
      assert(sample.every(Number.isFinite));
      if(sample[18]>.04)assert(row.slice(k,k+15).every(a=>!a[19]));
    });
    return {test:['right','left','brake','right + brake','wall'][i>>1],gain:i%2*.05,
      peak:Math.max(...slip.slice(12,41)),settled,impact,
      edits:row.filter(a=>a[19]).length,step46:step(46),step70:step(70),x:row[70][0]};
  });
}
module.exports=summarize;
if(require.main===module)console.table(summarize(JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'))));
