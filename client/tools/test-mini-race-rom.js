'use strict';
// Disposable Playwright page at the patched client origin. The only race
// memory override is the extended countdown for unattended driving.
module.exports=async function run(page,file,options){
  const input=await page.evaluateHandle(()=>Object.assign(document.createElement('input'),{type:'file'}));
  try{
    await input.setInputFiles(file);
    return await page.evaluate(async({el,options})=>{
      const {course,reverse=false,manual=false,car=4,mini=true,fields=0,brakeFields=0,timeLap=false,lapLimit=0,
        passBus=false,followGrid=false,contactTest=null}=options;
      if(course===4&&reverse)throw Error('Super Beginner has no reverse course');
      if(brakeFields&&manual)throw Error('Brake recovery requires AT');
      if(followGrid&&(course!==1||timeLap||manual))throw Error('Grid follower requires Medium Standard AT');
      if(contactTest&&(!['front','rear'].includes(contactTest)||course!==0||reverse||timeLap||manual))
        throw Error('Use Beginner Day Standard AT for the contact test');
      const shell=window.ScudRedux;
      shell.mode='local';
      shell.demo=false;
      ScudReduxCars.reset();
      const {EngineHost,CTL}=await import('/engine-host.js');
      const {makeBackup}=await import('/nvram.js');
      const host=new EngineHost({});
      host.studio=host.unpaced=true;
      host.vsyncPresent=false;
      host.nextField=()=>Promise.resolve();
      let clock,timer,frames=0,hold=0,ticks=0,after=0;
      const lapCrossings=[],samples=[],phases=new Set();
      const evidence={closeFields:0,contacts:0,missing:0,finishBodies:0,peakSlip:0,peakLift:0,traffic:{front:0,rear:0,left:0,right:0}};
      let contact=0,slow=0,startAxis;
      const path=[];
      // Test driver only. Observe the moving grid and steer toward a
      // point roughly half a second ahead. Never write a pose or lap.
      function drive(view,h,p){
        const point=i=>[0,4,8].map(k=>view.getFloat32(0x18121c+i*0x300+k));
        const at=point(0);
        if(contactTest){
          const rear=contactTest==='rear';
          startAxis??=[0,4,8].map(k=>view.getFloat32(0x181250+k));
          const other=point(1);
          const offset=startAxis.reduce((v,x,i)=>v+x*(other[i]-at[i]),0);
          const lateral=startAxis.reduce((v,x,i)=>v+x*view.getFloat32(0x181278+i*4),0);
          if(rear?ticks>=120&&ticks<218:ticks<95)
            h[p+4]=128+Math.round(Math.min(38,Math.max(-38,offset*5-lateral*125)));
          if(rear&&ticks>=157&&ticks<285){h[p+6]=255;h[p+5]=0;}
          const axis=base=>at.reduce((v,x,i)=>v+(other[i]-x)*view.getFloat32(base+i*4),0);
          const z=axis(0x181268);
          if(Math.abs(axis(0x181250))<1.6&&(rear?z:-z)>0&&Math.abs(z)<4.5)evidence.closeFields++;
          return;
        }
        const axis=(pt,a)=>pt.reduce((n,z,j)=>n+(z-at[j])*view.getFloat32(a+4*j),0);
        const distance=pt=>Math.hypot(...pt.map((v,j)=>v-at[j]));
        if(!ticks)for(let i=1;i<=20;i++)path.push(point(i));
        if(ticks%4===0)path.push(point(20));
        const speed=view.getFloat32(0x181234);
        while(path.length>1&&(axis(path[0],0x181268)>-3||distance(path[0])<Math.max(17,31*speed)))path.shift();
        const angle=Math.atan2(axis(path[0],0x181250),-axis(path[0],0x181268));
        h[p+4]=128+Math.round(Math.min(120,Math.max(-120,220*angle)));
        if((distance(path.at(-1))<32&&speed>.72)||(Math.abs(angle)>.45&&speed>.78)){
          h[p+5]=0;
          h[p+6]=136;
        }
      }
      function observe(view,u,heap,finish){
        const f=off=>view.getFloat32(off);
        if(!mini&&finish)return;
        const words=new Uint32Array(heap.buffer,u[33],20*u[32]);
        const index=ScudAPPaint.vehicleBase(words,car-4,{});
        if(finish){
          if(index>=0)evidence.finishBodies++;
          return;
        }
        if(index<0)evidence.missing++;
        const timer=view.getUint8(0x18134f);
        if(timer>contact){
          evidence.contacts++;
          // A wheel/body proximity check at contact time is a traffic
          // candidate, not proof that a wall was not involved.
          let closest=4.5,zone;
          for(let i=1;i<40;i++){
            const delta=[0,4,8].map(k=>f(0x18121c+k+i*0x300)-f(0x18121c+k));
            const distance=Math.hypot(...delta);
            if(!(distance<closest&&distance>1))continue;
            const project=a=>delta.reduce((n,x,j)=>n+x*f(a+j*4),0);
            const side=project(0x181250),back=project(0x181268);
            closest=distance;
            zone=Math.abs(side)>Math.abs(back)*.55?(side>0?'right':'left'):(back>0?'rear':'front');
          }
          if(zone)evidence.traffic[zone]++;
        }
        contact=timer;
        let side=0;
        for(let k=0;k<12;k+=4)side+=f(0x181250+k)*f(0x181278+k);
        evidence.peakSlip=Math.max(evidence.peakSlip,Math.abs(side));
        evidence.peakLift=Math.max(evidence.peakLift,f(0x18127c));
      }
      const limit=new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('Mini run timed out')),900000);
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
              const step=h[ram+0x180337],selected=h[ram+0x104f47];
              if(step<=2&&h[ram+0x1804db]!==course)h[p+4]=field%16>5?(course===4?1:255):128;
              else if(step===3&&mini){
                if(ScudReduxCars.screen==='page'){
                  if(++frames>18)h[p+5]=255;
                }else if(selected!==7)h[p+4]=field%16>=6?255:128;
                else if(++hold>15)h[p+4]=255;
              }else if((step===3&&selected!==car)||(manual&&step>=5&&h[ram+0x104f46]!==1))
                h[p+4]=field%16>=6?255:128;
              else h[p+5]=field%75<34?255:0;
            }
            if(u[24]&&u[29]){
              Atomics.store(host.ctl,CTL.staticUploaded,u[36]);
              Atomics.store(host.ctl,CTL.staticGeneration,u[38]);
            }
            if(host.audioPtr){
              const head=new Int32Array(h.buffer,host.audioPtr,2);
              Atomics.store(head,1,Atomics.load(head,0));
            }
            if(++field>50000||(!ticks&&field>4500))return reject(Error('No finish at '+field));
            if(phase>=19&&phase<=21)h[p+5]=255;
            if(timeLap)ScudReduxRace.applyTimeLap(h,p,ram,{raceMode:2});
            if(phase===21&&ticks<brakeFields){
              h[p+5]=0;
              h[p+6]=255;
            }
            if(phase===21&&course===4&&passBus){
              // A straight wheel can pin us behind the bus at the outer curb.
              slow=view.getFloat32(0x181234)<.28?slow+1:0;
              if(slow>15&&slow%140<80)h[p+4]=32;
            }
            if(phase===21&&(contactTest||followGrid))drive(view,h,p);
            if(phase===21&&manual)h[p+2]=128;
            ScudReduxCars.field(h,p,ram);
            if(phase===21){
              if(view.getUint16(0x104012)<200)view.setUint16(0x104012,2500);
              if(h[ram+0x10faa4]!==course||h[ram+0x104f47]!==car||h[ram+0x104f46]!==Number(manual)||mini!==ScudReduxCars.active)
                return reject(Error('Wrong selection '+[h[ram+0x10faa4],h[ram+0x104f47],h[ram+0x104f46],ScudReduxCars.active]));
              if(mini&&view.getFloat32(view.getUint32(0x181490))!==ScudReduxCars.vehicle.physics.mass)
                return reject(Error('Chassis fallback at '+ticks));
              observe(view,u,h,false);
              const speed=view.getFloat32(0x181234);
              if(!Number.isFinite(speed))return reject(Error('Invalid speed'));
              if(ticks%10===0)samples.push(+speed.toFixed(4));
              ticks++;
              if(h[ram+0x181298]>lapCrossings.length)lapCrossings.push(ticks);
              if(ticks%3000===0)console.log('phase',course,ticks,lapCrossings,speed);
              if((fields&&ticks===fields)||(lapLimit&&lapCrossings.length>=lapLimit))resolve({ticks,lapCrossings,samples,evidence,finish:false});
            }else if(ticks&&phase>=22){
              if(mini&&!ScudReduxCars.active)return reject(Error('Lost Mini at finish '+phase));
              phases.add(phase);
              if(phase<=23){
                clock??=ScudAP.timing.readClock((a,t)=>t==='u8'?view.getUint8(a):view.getUint32(a));
                observe(view,u,h,true);
              }
              if(++after===300||phase>23){
                if(!clock)return reject(Error('No official finish clock'));
                if(mini&&!evidence.finishBodies)return reject(Error('No exterior at finish'));
                resolve({ticks,lapCrossings,clock,samples,evidence,finish:true,phases:[...phases]});
              }
            }
          };
          host.start({M3_BACKUP:'/save/qa.bin',DAYTO_GPU_XFORM:'1',DAYTO_WEB_INTERP:'1',DAYTO_REVERSE:reverse?'1':'0'});
        });
        return await Promise.race([capture,limit]);
      }finally{
        clearTimeout(timer);
        if(host.ctl)host.stop();
        else host.worker?.terminate();
        host.channel?.port1.close();
        host.channel?.port2.close();
      }
    },{el:input,options});
  }finally{await input.dispose();}
};

// pageFactory must return a new page already at the patched client origin.
// A full matrix takes several minutes and is never part of the default CI.
module.exports.matrix=async function matrix(pageFactory,file){
  const results=[];
  for(const [course,laps] of [[0,4],[2,4],[3,3],[1,3],[4,6]]){
    for(const reverse of course===4?[false]:[false,true]){
      const page=await pageFactory();
      try{
        const result=await module.exports(page,file,{course,reverse,followGrid:course===1,passBus:course===4});
        if(!result.finish||result.clock.lapTicks.length!==laps)
          throw Error('Wrong lap count for '+course+' reverse='+reverse);
        results.push({course,reverse,...result});
      }finally{await page.close();}
    }
  }
  return results;
};
