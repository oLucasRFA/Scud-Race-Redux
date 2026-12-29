'use strict';
// Disposable Playwright page only. Never run on a linked or saved session.
// Two Porsche controls, Ferrari control, then a Porsche with a Ferrari
// selection byte held throughout, on field zero, or during steering only.
// Measure trajectory, not tire friction. See docs/vehicle-lab.md.
module.exports=async function compareHandling(page,file) {
  const input=await page.evaluateHandle(()=>{
    const el=document.createElement('input');
    el.type='file';
    return el;
  });
  try {
    await input.setInputFiles(file);
    return await page.evaluate(async el=>{
      const zip=await el.files[0].arrayBuffer();
      const {EngineHost}=await import('/engine-host.js');
      const {makeBackup}=await import('/nvram.js');
      const results=[];
      const order=[4,4,6,4,4,4];
      for(let player=1;player<=6;player++){
        const host=new EngineHost({});
        host.studio=host.unpaced=true;
        host.vsyncPresent=false;
        host.nextField=()=>Promise.resolve();
        let timeout;
        const limit=new Promise((_,reject)=>{
          timeout=setTimeout(()=>reject(Error('Grid capture timed out for player '+player)),90000);
        });
        try {
          await Promise.race([host.load(),limit]);
          let ram=host.ramPtr;
          host.worker.addEventListener('message',({data})=>{
            if(data.t==='ram')ram=data.ram;
          });
          if(!(await Promise.race([host.importROM(new Uint8Array(zip.slice(0))),limit])).ok)throw Error('ROM import failed');
          await Promise.race([host.writeFile('/save/qa.bin',makeBackup(null,{link:0,car:1})),limit]);
          const points=[];let field=0,age=0,grid=0;
          const capture=new Promise((resolve,reject)=>{
            host.onError=(_,why)=>reject(Error(why));
            host.present=packet=>{
              const h=host.heap(),p=host.inputPtr,phase=h[ram+0x104004];
              h.fill(0,p,p+7);
              h[p+4]=128;
              if(phase>=5&&phase<16){
                age++;
                if(age>=12&&age<24)h[p]=1;
                if(age>=30&&(age-30)%65<16)h[p]=16;
              }
              if(phase===17&&h[ram+0x180337]===3){
                if(h[ram+0x104f47]!==order[player-1])h[p+4]=field%16>=6?255:128;
                else h[p+5]=field%75<34?255:0;
              }else if(phase===17){
                const left=h[ram+0x180337]<=2&&h[ram+0x1804db]!==4;
                h[p+4]=left&&field%16>5?1:128;
                h[p+5]=!left&&field%75<34?255:0;
              }
              if(++field>3800)return reject(Error('No starting grid'));

              if(phase>=19 && phase<=21)h[p+5]=255;
              if(phase!==21)return;
              if(!grid && h[ram+0x104f47]!==order[player-1])return reject(Error('Unexpected starting car'));
              if(grid>=12&&grid<30)h[p+4]=158;
              if(grid>=36&&grid<54){h[p+5]=0;h[p+6]=255;}
              if(player===4 || (player===5&&grid===0)||(player===6&&grid>=12&&grid<30))h[ram+0x104f47]=6;
              else h[ram+0x104f47]=order[player-1];
              const view=new DataView(h.buffer,ram);
              if(h[ram+0x10faa4]!==4||h[ram+0x104f46]!==0)return reject(Error('wrong selection '+h[ram+0x104f47]));
              points.push([0,4,8].map(k=>view.getFloat32(0x18121c+k)));
              if(++grid===71)resolve(points);
            };
            host.start({M3_BACKUP:'/save/qa.bin',DAYTO_GPU_XFORM:'1',DAYTO_WEB_INTERP:'1'});
          });
          await Promise.race([capture,limit]);
          const d=points.slice(1).map((a,j)=>Math.hypot(...a.map((v,k)=>v-points[j][k])));
          results.push({slot:host.heap()[ram+0x181205],x30:points[30][0],x54:points[54][0],steps:[d[11],d[35],d[54],d[69]]});
        } finally {
          clearTimeout(timeout);
          if(host.ctl)host.stop();
          else host.worker?.terminate();
          host.channel?.port1.close();
          host.channel?.port2.close();
        }
      }
      if(JSON.stringify(results[0])!==JSON.stringify(results[1]))throw Error("Unstable control");
      return results;
    },input);
  } finally {
    await input.dispose();
  }
};
