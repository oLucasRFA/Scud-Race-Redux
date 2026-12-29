'use strict';
// node report-dynamics.js <suite> <JSON returned by test-handling-rom.js>
const assert=require('node:assert/strict');
const plans={
  longitudinal:[8,71],shifts:[4,235],terrain:[4,1600],guarded:[5,1600]
};
function report(suite,rows){
  assert(Object.hasOwn(plans,suite));
  const [runs,length]=plans[suite];
  assert.equal(rows.length,runs);
  return rows.map((r,j)=>{
    assert.equal(r.length,length);
    assert(r.every(a=>a.length===(suite==='shifts'?23:22)&&a.every(Number.isFinite)));
    const step=k=>Math.hypot(...r[k].slice(0,3).map((v,i)=>v-r[k-1][i]));
    const trial=j+1;
    if(suite==='longitudinal'){
      assert.deepEqual(r[12].slice(0,18),rows[0][12].slice(0,18));
      return {trial,at12:step(12),at64:step(64),at70:step(70)};
    }
    if(suite==='shifts'){
      // Large changes in the RPM candidate before the later traffic event.
      const events=r.slice(1,181).flatMap((a,k)=>Math.abs(a[18]-r[k][18])>160?[k+1]:[]);
      const changes=r.slice(1,181).flatMap((a,k)=>a[22]!==r[k][22]?[k+1]:[]);
      assert.equal(r[0][22],4);
      assert.deepEqual(changes,[[39],[],[39,153],[26]][j]);
      assert.equal(r[165][22],[3,4,4,3][j]);
      return {trial,shifts:changes.join(', '),events:events.join(', '),rpm42:r[42][18],rpm165:r[165][18],
        ratio165:r[165][18]/step(165)};
    }
    let edits=0,blockedUntil=0,discontinuities=0,excluded=0;
    for(const [k,a] of r.entries()){
      if(a[18]>.04){blockedUntil=k+15;discontinuities++;}
      const safe=a[12]>.3&&Math.abs(a[4])<.08&&Math.abs(a[14])<.08;
      if(!safe)excluded++;
      if(a[19]){
        edits++;
        assert(k>=12&&k>=blockedUntil);
        if(suite==='guarded')assert(safe);
        else assert.equal(trial%2,0);
      }
    }
    const y=r.map(a=>a[1]);
    return {trial,edits,discontinuities,excluded,heightRange:Math.max(...y)-Math.min(...y)};
  });
}
module.exports=report;
if(require.main===module){
  const [suite,file]=process.argv.slice(2);
  console.table(report(suite,JSON.parse(require('node:fs').readFileSync(file,'utf8'))));
}
