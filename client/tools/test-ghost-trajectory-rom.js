'use strict';
// Run on a disposable Playwright page serving the patched client. Only the
// countdown is extended. No steering assist, teleport or saved game needed.
module.exports=async function ghostRun(page,file,course,car,steering=0,lapLimit=0){
  const input=await page.evaluateHandle(()=>Object.assign(document.createElement('input'),{type:'file'}));
  try {
    await input.setInputFiles(file);
    return await page.evaluate(async({el,course,car,steering,lapLimit})=>{
      await import('/ap/ghost-track.js');
      await import('/ap/paint-utils.js');
      const {EngineHost,CTL}=await import('/engine-host.js');
      const {makeBackup}=await import('/nvram.js');
      const track=window.ScudGhostTrack,trace=new track.Trace(),points=[];
      const host=new EngineHost({});
      host.studio=host.unpaced=true;
      host.vsyncPresent=false;
      host.nextField=()=>Promise.resolve();
      let timer;
      const limit=new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('Ghost run timed out')),900000);
      });
      try {
        await Promise.race([host.load(),limit]);
        let ram=host.ramPtr,age=0,field=0;
        host.worker.addEventListener('message',({data})=>{
          if(data.t==='ram')ram=data.ram;
        });
        const zip=new Uint8Array(await el.files[0].arrayBuffer());
        if(!(await Promise.race([host.importROM(zip),limit])).ok)throw Error('ROM import failed');
        const backup=makeBackup(null,{link:0,car:1});
        await Promise.race([host.writeFile('/save/qa.bin',backup),limit]);
        const capture=new Promise((resolve,reject)=>{
          host.onError=(_,why)=>reject(Error(why));
          host.present=packet=>{
            const h=host.heap(),p=host.inputPtr,phase=h[ram+0x104004];
            const view=new DataView(h.buffer,ram),u=new Uint32Array(h.buffer,packet,44);
            h.fill(0,p,p+7);
            h[p+4]=128;
            if(phase>=5&&phase<16){
              age++;
              if(age>=12&&age<24)h[p]=1;
              if(age>=30&&(age-30)%65<16)h[p]=16;
            }else if(phase===17){
              const step=h[ram+0x180337];
              const turn=step===3?h[ram+0x104f47]!==car:step<=2&&h[ram+0x1804db]!==course;
              if(step>=5&&step<=7)h[p]=16;
              if(turn)h[p+4]=field%16>5?255:128;
              else h[p+5]=field%75<34?255:0;
            }
            // Acknowledge static uploads and drain the muted sound board.
            if(u[24]&&u[29]){
              Atomics.store(host.ctl,CTL.staticUploaded,u[36]);
              Atomics.store(host.ctl,CTL.staticGeneration,u[38]);
            }
            if(host.audioPtr){
              const head=new Int32Array(h.buffer,host.audioPtr,2);
              Atomics.store(head,1,Atomics.load(head,0));
            }
            const laps=h[ram+0x181298];
            if(++field%2000===0)console.log('phase',course,car,field,phase,laps);
            if(field>45000||trace.overflow)return reject(Error('Exceeded ghost recording limit'));
            if(phase>=19)h[p+5]=255;
            if(phase===21){
              h[p+4]=128+Math.round(steering*Math.sin(field/52));
              if(view.getUint16(0x104012)<200)view.setUint16(0x104012,2500);
              if(!track.matches({course,car,gear:0},view))return reject(Error('Wrong selection'));
              trace.capture(h,ram,packet,car);
              const body=track.player(h,u,car);
              if(body)points.push([trace.count,track.camera(view),body.model.slice(29,32)]);
              if(lapLimit&&laps>=lapLimit)resolve({ticks:trace.count,laps,partial:true});
            }else if(phase===22||phase===23)resolve({ticks:view.getUint32(0x10400c),laps,partial:false});
          };
          host.start({M3_BACKUP:'/save/qa.bin',DAYTO_GPU_XFORM:'1',DAYTO_WEB_INTERP:'1'});
        });
        const result=await Promise.race([capture,limit]);
        const data=trace.finish(result.ticks);
        if(!data||!points.length||!result.laps)throw Error('Incomplete ghost capture');
        const decoded=track.decode(track.encode(data),result.ticks);
        let maxMeters=0;
        for(const [n,c,pos] of points){
          const m=track.transform(c,track.at(decoded,n),[]);
          maxMeters=Math.max(maxMeters,Math.hypot(...pos.map((x,i)=>x-m[i+9])));
        }
        if(!(maxMeters<0.001))throw Error('Ghost error in metres '+maxMeters);
        return {...result,course,car,samples:points.length,maxMeters};
      } finally {
        clearTimeout(timer);
        if(host.ctl)host.stop();
        else host.worker?.terminate();
        host.channel?.port1.close();
        host.channel?.port2.close();
      }
    },{el:input,course,car,steering,lapLimit});
  } finally {
    await input.dispose();
  }
};
