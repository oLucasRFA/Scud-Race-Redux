'use strict';
// Read a JSON array returned by the grip suite, one row per trial.
// Use displacement rather than the velocity being modified by the probe.
const assert=require('node:assert/strict');
function report(traces){
  assert.equal(traces.length,6);
  return traces.map((row,index)=>{
    assert.equal(row.length,71);
    let peak=0,speed;
    for(let i=12;i<=40;i++){
      const a=row[i];
      const delta=a.slice(0,3).map((x,j)=>x-row[i-1][j]);
      const dot=k=>delta.reduce((sum,x,j)=>sum+x*a[k+j],0);
      speed=Math.hypot(...delta);
      assert(speed>0&&-dot(9)>0);
      peak=Math.max(peak,Math.abs(Math.atan2(dot(3),-dot(9)))*180/Math.PI);
    }
    const x=row[40][0]-row[12][0];
    return {steer:index<4?158:98,gain:[0,.02,.05,.10,0,.05][index],peak,x,speed};
  });
}
module.exports=report;
if(require.main===module){
  console.table(report(JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8'))));
}
