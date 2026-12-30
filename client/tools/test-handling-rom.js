'use strict';
// Disposable Playwright page only. Never run on a linked or saved session.
// Two Porsche controls, Ferrari control, then a Porsche with a Ferrari
// selection byte held throughout, on field zero, or during steering only.
// Measure trajectory, not tire friction. See docs/vehicle-lab.md.
module.exports=async function compareHandling(page,file,suite='selection') {
  if(suite.startsWith('mini'))await page.addScriptTag({path:require('node:path').join(__dirname,'../src/overlay/handling.js')});
  const input=await page.evaluateHandle(()=>{
    const el=document.createElement('input');
    el.type='file';
    return el;
  });
  try {
    await input.setInputFiles(file);
    return await page.evaluate(async ([el,suite])=>{
      const zip=await el.files[0].arrayBuffer();
      const {EngineHost}=await import('/engine-host.js');
      const {makeBackup}=await import('/nvram.js');
      const results=[];
      const cases={
        selection:[4,4,6,4,4,4],
        baseline:[4,6,5,7,4,6,5,7,4,6,5,7],
        impulse:[4,4,4,4,4],
        grip:[4,4,4,4,4,4],
        recovery:Array(10).fill(4),
        longitudinal:Array(8).fill(4),
        terrain:[4,4,4,4],
        shifts:[4,4,4,4],
        guarded:Array(5).fill(4),mini:Array(12).fill(4),miniStraight:Array(4).fill(4)
      };
      if(!Object.hasOwn(cases,suite))throw Error('Unknown handling suite');
      const order=cases[suite];
      for(let player=1;player<=order.length;player++){
        const guarded=suite==='guarded',terrain=suite==='terrain'||guarded;
        const course=guarded?[4,3,0,2,1][player-1]:terrain&&player>2?3:4;
        const mini=suite.startsWith('mini'),scenario=Math.floor((player-1)/4);
        const length=suite==='miniStraight'?180:mini?125:terrain?1600:suite==='shifts'?235:71;
        const manual=mini&&(player-1)%4>=2;
        const tune=mini&&player%2===0?window.ReduxHandlingLab.create(Number(manual)):null;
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
          const points=[];let blockUntil=0;let field=0,age=0,grid=0;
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
                if(suite==='miniStraight'&&h[ram+0x180337]>=5)h[p]=16;
                if(manual&&h[ram+0x180337]>=5&&h[ram+0x104f46]!==1){
                  h[p+4]=field%16>=6?255:128;
                }else{
                  const left=h[ram+0x180337]<=2&&h[ram+0x1804db]!==course;
                  h[p+4]=left&&field%16>5?(course===4?1:255):128;
                  h[p+5]=!left&&field%75<34?255:0;
                }
              }
              if(++field>(terrain?6200:3800))return reject(Error('No starting grid'));

              if(phase>=19 && phase<=21)h[p+5]=255;
              if(phase!==21)return;
              if(!grid && h[ram+0x104f47]!==order[player-1])return reject(Error('Unexpected starting car'));
              const view=new DataView(h.buffer,ram);
              if(h[ram+0x10faa4]!==course||h[ram+0x104f46]!==Number(manual))return reject(Error('Unexpected track or gearbox'));
              const sample=[0,4,8].map(k=>view.getFloat32(0x18121c+k));
              points.push(sample);
              const turn=grid>=12&&grid<30;
              if(suite==='selection'){
                if(turn)h[p+4]=158;
                if(grid>=36&&grid<54){h[p+5]=0;h[p+6]=255;}
                const swap=player===4 || (player===5&&grid===0)||(player===6&&turn);
                h[ram+0x104f47]=swap?6:order[player-1];
              }else{
                for(let i=0;i<9;i++)sample.push(view.getFloat32(0x181250+i*4));
                for(const off of [0x181234,0x181278,0x18127c,0x181280,0x181498,0x1814b0])
                  sample.push(view.getFloat32(off));
                if(turn&&((suite==='baseline'&&player>8)||suite==='grip'||suite==='impulse'))h[p+4]=suite==='grip'&&player>=5?98:158;
                if(suite==='baseline'&&player>4&&player<=8&&grid>=12&&grid<40){
                  h[p+5]=0;h[p+6]=255;
                }
                if(suite==='impulse'&&grid===20&&player>1){
                  const off=[0x181234,0x181278,0x181280,0x181498][player-2];
                  view.setFloat32(off,view.getFloat32(off)+(player===3 ? .03 : -.08));
                }
                if(mini){
                  if(manual)h[p+2]=128; // Hold fourth gear.
                  if(scenario===1&&grid<34){h[p+5]=0;h[p+6]=255;}
                  if(scenario===2&&turn)h[p+4]=158;
                  const velocity=tune&&tune(sample,h[p+5],h[p+6]);
                  if(velocity)velocity.forEach((v,i)=>view.setFloat32(0x181278+4*i,v));
                  sample.push(view.getUint8(0x18133f),Number(!!velocity));
                }
                if(suite==='shifts'){
                  h[p+4]=128;
                  if(grid>=12&&grid<47){h[p+5]=0;h[p+6]=255;}
                  if(grid===12){
                    if(player===2)view.setFloat32(0x105240,.98);
                    if(player===3)view.setFloat32(0x10521c,1.21);
                    if(player===4)view.setFloat32(0x105240,1.28);
                  }
                  sample.push(view.getUint32(0x181344),view.getUint32(0x181348),
                    view.getFloat32(0x105240),view.getFloat32(0x10521c),view.getUint8(0x18133f));
                }
                if(suite==='longitudinal'){
                  h[p+4]=128;
                  const braking=(player===4||player===5)&&grid>=12&&grid<64;
                  if(braking){h[p+5]=0;h[p+6]=255;}
                  const speed=-(sample[9]*sample[13]+sample[10]*sample[14]+sample[11]*sample[15]);
                  let delta=0;
                  if(grid>=12&&grid<64){
                    if(player===2)delta=.0005;
                    if(player===3)delta=-Math.max(0,speed-1.40);
                    if(player===5)delta=-.002;
                    if(player===6||player===7)view.setFloat32(player===6?0x10521c:0x105240,1.45);
                    if(player===8)view.setFloat32(0x105244,1.40);
                  }
                  if(delta)for(let i=0;i<3;i++)
                    view.setFloat32(0x181278+i*4,sample[13+i]-sample[9+i]*delta);
                  sample.push(delta,view.getUint8(0x181233),view.getUint32(0x181344),view.getUint32(0x181348));
                }
                if(terrain){
                  h[p+4]=128;
                  const prev=points[grid-1];
                  const err=prev?Math.hypot(...sample.slice(0,3).map((x,i)=>x-prev[i]-sample[13+i])):0;
                  if(err>.04)blockUntil=grid+15;
                  const side=sample[3]*sample[13]+sample[4]*sample[14]+sample[5]*sample[15];
                  const eligible=guarded
                    ? sample[12]>.3&&Math.abs(sample[4])<.08&&Math.abs(sample[14])<.08
                    : player%2===0;
                  const apply=eligible&&grid>=12&&grid>=blockUntil&&Math.abs(side)>.002;
                  sample.push(err,Number(apply),view.getUint8(0x181233),view.getUint32(0x181344));
                  if(apply)for(let i=0;i<3;i++)
                    view.setFloat32(0x181278+4*i,sample[13+i]-.05*side*sample[3+i]);
                }
                if(suite==='recovery'){
                  // Pairs: right, left, brake, right + brake, left wall.
                  const scenario=Math.floor((player-1)/2);
                  const hold=[18,18,18,22,30][scenario];
                  const steering=scenario!==2&&grid>=12&&grid<hold;
                  h[p+4]=steering?(scenario===1||scenario===4?98:158):128;
                  if((scenario===2||scenario===3)&&grid>=18&&grid<46){
                    h[p+5]=0;
                    h[p+6]=255;
                  }
                  const prev=points[grid-1];
                  const err=prev?Math.hypot(sample[0]-prev[0]-sample[13],sample[2]-prev[2]-sample[15]):0;
                  // A contact can displace the chassis independently of velocity.
                  // This heuristic is specific to the flat test straight.
                  if(err>.04)blockUntil=grid+15;
                  const side=sample[3]*sample[13]+sample[4]*sample[14]+sample[5]*sample[15];
                  const apply=player%2===0&&grid>=12&&grid>=blockUntil&&Math.abs(side)>.002;
                  sample.push(err,Number(apply));
                  if(apply)for(let i=0;i<3;i++)
                    view.setFloat32(0x181278+4*i,sample[13+i]-.05*side*sample[3+i]);
                }
                if(suite==='grip'&&grid>=12){
                  // Project velocity onto the local right axis. Keep the other
                  // components intact. Test only, no collision or airborne guard.
                  const gain=[0,.02,.05,.1,0,.05][player-1];
                  const side=sample[3]*sample[13]+sample[4]*sample[14]+sample[5]*sample[15];
                  if(gain&&Math.abs(side)>.002)
                    for(let i=0;i<3;i++)view.setFloat32(0x181278+4*i,sample[13+i]-gain*side*sample[3+i]);
                }
              }
              if(++grid===length)resolve(points);
            };
            host.start({M3_BACKUP:'/save/qa.bin',DAYTO_GPU_XFORM:'1',DAYTO_WEB_INTERP:'1'});
          });
          await Promise.race([capture,limit]);
          if(suite!=='selection'){results.push(points);continue;}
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
      if(suite==='selection'&&JSON.stringify(results[0])!==JSON.stringify(results[1]))throw Error("Unstable control");
      return results;
    },[input,suite]);
  } finally {
    await input.dispose();
  }
};
