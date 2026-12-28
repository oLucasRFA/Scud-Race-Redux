'use strict';
// Supply a fresh Playwright page at the local client origin and a local ZIP.
// Compare raw texture RAM, before custom paint. A match does not establish
// that palette selection, vertex shading or linked cabinets are identical.
module.exports=async function factoryGrid(page,file) {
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
      let reference;
      for(let player=1;player<=8;player++){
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
          await Promise.race([host.writeFile('/save/qa.bin',makeBackup(null,{link:0,car:player})),limit]);
          let field=0,age=0,grid=0;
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
              if(phase===17){
                const left=h[ram+0x180337]<=2&&h[ram+0x1804db]!==4;
                h[p+4]=left&&field%16>5?1:128;
                h[p+5]=!left&&field%75<34?255:0;
              }
              if(++field>3800)return reject(Error('No starting grid'));
              if(phase!==19||++grid!==100)return;
              const u=new Uint32Array(h.buffer,packet,44);
              if(h[ram+0x104f47]!==4||h[ram+0x10faa4]!==4||!u[5])
                return reject(Error('Expected the Porsche on Super Beginner'));
              resolve(new Uint16Array(h.buffer,u[5],2048*2048).slice());
            };
            host.start({M3_BACKUP:'/save/qa.bin',DAYTO_GPU_XFORM:'1',DAYTO_WEB_INTERP:'1'});
          });
          const atlas=await Promise.race([capture,limit]);
          reference??=atlas;
          let changed=0;
          for(let i=0;i<atlas.length;i++)if(atlas[i]!==reference[i])changed++;
          if(!atlas.some(Boolean))throw Error('Empty texture RAM');
          results.push({player,changed});
          console.log('Factory grid',player,changed);
        } finally {
          clearTimeout(timeout);
          if(host.ctl)host.stop();
          else host.worker?.terminate();
          host.channel?.port1.close();
          host.channel?.port2.close();
        }
      }
      return results;
    },input);
  } finally {
    await input.dispose();
  }
};
