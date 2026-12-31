'use strict';
// Pass a fresh Playwright page at the patched client origin and a local ROM.
// Isolated cabinets, no player storage. Drive the actual single-player filter.
module.exports=async function selection(page,file){
  const input=await page.evaluateHandle(()=>{
    const el=document.createElement('input');
    el.type='file';
    return el;
  });
  try{
    await input.setInputFiles(file);
    return await page.evaluate(async el=>{
      const zip=await el.files[0].arrayBuffer();
      const {EngineHost}=await import('/engine-host.js');
      const {makeBackup}=await import('/nvram.js');
      const results=[];
      const shell=window.ScudRedux,engine=window.ScudAP.engine;
      const original={mode:shell.mode,phase:shell.phase,ram:engine.ram};
      for(const test of ['secret','miniAT','miniMT','stock']){
        const host=new EngineHost({});
        host.studio=host.unpaced=true;
        host.vsyncPresent=false;
        host.nextField=()=>Promise.resolve();
        let timeout;
        const limit=new Promise((_,reject)=>{
          timeout=setTimeout(()=>reject(Error(test+' timed out')),90000);
        });
        try{
          await Promise.race([host.load(),limit]);
          let ram=host.ramPtr;
          host.worker.addEventListener('message',({data})=>{
            if(data.t==='ram')ram=data.ram;
          });
          if(!(await host.importROM(new Uint8Array(zip.slice(0)))).ok)throw Error('ROM import failed');
          await host.writeFile('/save/qa.bin',makeBackup(null,{link:0,car:1}));
          const mini=test.startsWith('mini'),manual=test==='miniMT';
          const expected=mini?4:test==='secret'?3:7;
          const seen=new Set();
          let fields=0,age=0,n=0,hold=0,frames=0,returned=false;
          shell.mode='local';
          shell.phase='play';
          ScudReduxCars.reset();
          const capture=new Promise((resolve,reject)=>{
            host.onError=(_,why)=>reject(Error(why));
            host.present=()=>{
              if(++n>4500)return reject(Error(test+' did not reach grid'));
              if(!ram)return;
              const h=host.heap(),p=host.inputPtr,phase=h[ram+0x104004],step=h[ram+0x180337];
              const car=h[ram+0x104f47],gear=h[ram+0x104f46];
              h.fill(0,p,p+12);
              h[p+4]=128;
              if(phase>=5&&phase<16){
                if(++age>=12&&age<24)h[p]=1;
                if(age>=30&&(age-30)%65<16)h[p]=16;
              }
              if(phase===17){
                if(step<=2 && !manual && h[ram+0x1804db]!==4)h[p+4]=n%16>5?1:128;
                else if(step===3){
                  if(test==='secret'){
                    h[p]=16;
                    if(h[ram+0x1804da]===car && car<4)seen.add(car);
                    if(!seen.has(0))h[p+4]=128;
                    else if(car!==3)h[p+4]=n%24>=12?255:128;
                    else if(++hold>20)h[p+5]=255;
                  }else if(ScudReduxCars.screen==='page'){
                    if(++frames===10 && !returned){
                      h[p+4]=1;
                      returned=true;
                      hold=frames=0;
                    }else if(frames>15)h[p+5]=255;
                  }else if(car!==7 && !returned)h[p+4]=n%16>=6?255:128;
                  else if(++hold>12){
                    if(returned&&!mini)h[p+5]=255;
                    else h[p+4]=255;
                  }
                }else if(manual && step>=5 && gear!==1)h[p+4]=n%16>=6?255:128;
                else h[p+5]=n%75<34?255:0;
              }
              if(phase===21){
                h[p+5]=255;
                if(manual)h[p+2]=128; // fourth gear after the rolling start
              }
              engine.ram=ram;
              ScudReduxRace.filterInput(h,p);
              if(test==='secret' && ScudReduxCars.screen)return reject(Error('START intercepted'));
              if(phase===21){
                if(car!==expected || gear!==Number(manual) || mini!==ScudReduxCars.active ||
                   (test==='secret'?seen.size!==4:!returned))
                  return reject(Error(test+' unexpected selection '+[car,gear,ScudReduxCars.active,returned,...seen]));
                if(mini){
                  const v=new DataView(h.buffer,ram);
                  const ptr=v.getUint32(0x181490);
                  const f=off=>v.getFloat32(off);
                  if(ScudReduxCars.vehicle?.id!=='mini-cooper-s-gt'||ptr===0x657e0 ||
                     v.getUint32(0x181790)===ptr || f(ptr)!==960 || f(0x657e0)!==1100)
                    return reject(Error(test+' shared or missing Mini setup'));
                  if(fields++<50)return;
                  const point=i=>[0,4,8].map(k=>f(0x18130c+i*12+k));
                  const distance=(i,j)=>Math.hypot(...point(i).map((x,k)=>x-point(j)[k]));
                  if(Math.abs(distance(0,2)-2.036)>.02 || Math.abs(distance(0,1)-1.462)>.02)
                    return reject(Error(test+' incorrect contact spacing'));
                  if(v.getUint8(0x18133f)!==4 || !(v.getUint32(0x181344)>0))
                    return reject(Error(test+' engine or gearbox inactive'));
                }
                results.push({test,car,gear,course:h[ram+0x10faa4],hidden:[...seen]});
                resolve();
              }
            };
            host.start({M3_BACKUP:'/save/qa.bin',DAYTO_GPU_XFORM:'1',DAYTO_SECRET_CARS:'1'});
          });
          await Promise.race([capture,limit]);
        }finally{
          clearTimeout(timeout);
          ScudReduxCars.reset();
          shell.mode=original.mode;
          shell.phase=original.phase;
          engine.ram=original.ram;
          if(host.ctl)host.stop();
          else host.worker?.terminate();
          host.channel?.port1.close();
          host.channel?.port2.close();
        }
      }
      return results;
    },input);
  }finally{await input.dispose();}
};
