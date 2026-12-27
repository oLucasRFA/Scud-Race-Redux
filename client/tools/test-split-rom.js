'use strict';
// Optional local browser test, served like test-replay-rom.js. No ROM is
// copied into the build. Rendering is sampled, so this is not an FPS test.
const assert=require('node:assert/strict');
const path=require('node:path');

// Optional six-lap check for a fresh, disposable browser context. Drive
// via the pads. Extend only the countdown in this test, never position,
// completed laps, race clock, split times or the finish state.
function driveOval(colors) {
  for(let i=1;i<colors.length;i++) ScudReduxProfiles.create('Driver '+(i+1));
  ScudReduxProfiles.list().forEach(({id},i)=>{
    const g=ScudAP.createSplitGarage(ScudReduxProfiles.storageFor(id),{paint:true});
    for(const car of [0,1]) if(!g.commit(car,{...g.design(car),primary:colors[i]})) throw Error('Paint setup failed');
  });
  const original=ScudSplit.race.session;
  ScudSplit.race.session=(seats,...args)=>{
    window.drivers=seats;
    return original(seats,...args);
  };
  window.driveField=(host,i)=>{
    const {ram}=drivers[i];
    if(!ram) return;
    const v=new DataView(host.memory.buffer,ram),phase=v.getUint8(0x104004),pad=pads[i];
    if(phase===17) {
      const step=v.getUint8(0x180337);
      const left=step<=2&&v.getUint8(0x1804db)!==4;
      const right=step>=3&&step<=4&&i===1&&v.getUint8(0x104f47)===4;
      pad.axes[0]=host.fields%16<6?0:left?-1:right?1:0;
      pad.buttons[7].value=left||right?0:Number(host.fields%75<34);
    } else if(phase>=18) {
      pad.axes[0]=i?-0.29:-0.28;
      pad.buttons[7].value=i?0.94:1;
      if(phase===21&&v.getUint16(0x104012)<200) v.setUint16(0x104012,2500);
    }
  };
}
async function checkResults(page,colors) {
  await page.waitForFunction(()=>drivers.every(s=>s.phase===21),null,{timeout:120000});
  assert.ok(await page.evaluate(()=>cabinets.every(h=>h.link.isLinked&&h.link.racing)));
  const paints=()=>ScudReduxProfiles.list().map(({id},i)=>
    ScudAP.createSplitGarage(ScudReduxProfiles.storageFor(id),{paint:true}).design(i===1?1:0).primary);
  const rendered=()=>cabinets.map((h,i)=>h.renderer.splitGarage.design(i===1?1:0).primary);
  assert.deepEqual(await page.evaluate(rendered),colors);
  await page.waitForFunction(()=>drivers.every(s=>s.panel.querySelector('.sp-result small')?.textContent==='SAVED'),
    null,{timeout:480000});
  const stats=()=>ScudReduxProfiles.list().map(p=>ScudReduxProfiles.stats(p.id));
  const before=await page.evaluate(stats);
  assert.deepEqual(await page.evaluate(rendered),colors);
  assert.equal(before.length,colors.length);
  for(const [i,data] of before.entries()) {
    const [race]=data.history;
    assert.equal(data.attempts,1);
    assert.equal(race.mode,'split');
    assert.equal(race.car,i===1?'Ferrari F40':'Porsche 911 GT2');
    assert.equal(race.variant,'Super Beginner');
    assert.equal(data.laps,race.laps);
    assert.equal(data.overtakes,race.overtakes);
    assert.equal(data.finishes,Number(race.position!==null));
    assert.equal(data.wins,Number(race.position===1));
    if(data.finishes) {
      assert.equal(race.laps,6);
      assert.equal(race.lapTicks.length,6);
      assert.equal(race.raceTicks,race.lapTicks.reduce((a,b)=>a+b));
      const [best]=Object.values(data.best);
      assert.equal(best.race.id,race.id);
      assert.equal(best.lap,Math.min(...race.lapTicks));
    } else assert.deepEqual(data.best,{});
  }
  assert.equal(before.reduce((sum,d)=>sum+d.wins,0),1);
  assert.equal(new Set(before.map(d=>d.history[0].id)).size,colors.length);
  await page.reload();
  await page.waitForFunction(()=>!!window.ScudReduxProfiles);
  assert.deepEqual(await page.evaluate(stats),before);
  assert.deepEqual(await page.evaluate(paints),colors);
  console.log('Split result persistence passed',before.map(d=>d.history[0]));
}

async function exercise(page,file,count,monitors=false,finish=false) {
  const colors=['#eb252a','#2366e8','#ffd330','#08c094'].slice(0,count);
  assert.ok([2,3,4].includes(count));
  const origin='http://127.0.0.1:'+Number(process.env.SCUDAP_PORT||47811);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(origin+'/?vsync=0&noaudio=1');
  await page.evaluate(async()=>{
    const [{EngineHost},{AudioOutput}]=await Promise.all([import('/engine-host.js'),import('/audio.js')]);
    AudioOutput.prototype.start=async()=>{};
    window.cabinets=[];
    const start=EngineHost.prototype.start;
    EngineHost.prototype.start=function(env) {
      if(this.split) {
        const i=cabinets.push(this)-1;
        if(window.driveField) {
          const field=this.onField;
          this.onField=h=>{field(h);driveField(h,i);};
        }
        this.unpaced=true;
        const draw=this.draw.bind(this);
        this.draw=t=>{if(this.fields%120===0)draw(t);};
      }
      return start.call(this,env);
    };
  });
  await page.locator('#redux #choose').waitFor({state:'visible'});
  await page.setInputFiles('#romInput',path.resolve(file));
  await page.waitForFunction(()=>ScudRedux.phase==='attract',null,{timeout:90000});
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>ScudRedux.phase==='title');
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>ScudRedux.phase==='menu');
  await page.evaluate(({count,monitors})=>{
    window.pads=Array.from({length:count},(_,index)=>({index,id:index?'Sony 054c':'Xbox',
      connected:true,axes:[0,0,0,0],buttons:Array.from({length:18},()=>({pressed:false,value:0}))}));
    navigator.getGamepads=()=>pads;
    if(monitors) window.scudDisplays={list:async()=>pads.map(({index})=>({id:index,name:'Monitor '+index}))};
  },{count,monitors});
  async function tap(index,button) {
    for(const pressed of [true,false]) await page.evaluate(([i,b,value])=>new Promise(resolve=>{
      pads[i].buttons[b].pressed=value;
      requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()));
    }),[index,button,pressed]);
  }
  if(finish) await page.evaluate(driveOval,colors);
  await tap(0,15);
  await tap(0,15);
  await page.locator('#menu [aria-label="Multi Player"]').click();
  await page.locator('[data-control=split]').click();
  const lobby=page.locator('#split');
  await tap(0,9);
  assert.ok(await lobby.locator('.sp-confirm').isDisabled());
  for(let i=1;i<count;i++) await tap(i,9);
  await tap(0,0);
  await tap(0,0);
  await tap(0,0);
  assert.equal(await lobby.locator('.sp-seat.ready').count(),1);
  await tap(1,1);
  assert.ok(await lobby.locator('.sp-setup').isVisible());
  if(count===3||monitors) await tap(0,14);
  await tap(0,0);
  await page.bringToFront();
  for(let i=0;i<count;i++) await tap(i,0);
  if(finish) {
    for(let i=0;i<count;i++) await tap(i,0);
    return checkResults(page,colors);
  }
  // Both previews are live. P2 cancels without affecting the P1 draft.
  async function focus(i,label) {
    const seat=monitors?page.context().pages()[i].locator('.sp-seat'):lobby.locator('.sp-seat').nth(i);
    const buttons=seat.locator('.sp-rows button');
    const labels=await buttons.locator('span').allTextContents();
    const current=await seat.locator('button[aria-current=true] span').textContent();
    assert.ok(labels.includes(label),label+' missing from '+labels);
    for(let n=labels.indexOf(current);n!==labels.indexOf(label);n=(n+1)%labels.length) await tap(i,13);
    assert.equal(await seat.locator('button[aria-current=true] span').textContent(),label);
  }
  for(const i of [0,1]) {
    await focus(i,'Customize cars');await tap(i,0);
    await focus(i,'Body');await tap(i,15);
  }
  await focus(1,'Cancel');await tap(1,0);
  await focus(1,'Ready');
  await focus(0,'Apply & return');
  await tap(0,0);
  for(let i=0;i<count-1;i++) await tap(i,0);
  assert.equal(await lobby.locator('.racing').count(),0);
  await tap(count-1,0);
  await page.evaluate(()=>setInterval(()=>{
    for(const p of pads) p.buttons[7].value=Number(Date.now()%1200<480);
  },50));
  await page.waitForFunction(n=>cabinets.length===n&&cabinets.every(h=>h.link.isLinked&&h.link.racing),count,{timeout:150000});
  assert.equal(page.context().pages().length,monitors?count:1);
  const results=await page.evaluate(()=>cabinets.map(h=>({
    node:h.link.node,red:h.renderer.splitGarage.design(0).primary,
    visible:h.renderer.canvas.clientWidth>0,paint:h.renderer.splitGarage.cardPaint(new Float32Array(32),0)
  })));
  assert.deepEqual(results.map(r=>r.node),Array.from({length:count},(_,i)=>i));
  assert.ok(results.every(r=>r.visible));
  assert.equal(results[0].red,'#eb252a');
  assert.equal(results[0].paint,true);
  assert.equal(results[1].red,null);
  if(count===3&&!monitors) await page.waitForFunction(()=>document.getElementById('redux').shadowRoot
    .querySelector('.sp-tv span')?.textContent.startsWith('LIVE TV'));
  // A guest can pause the whole grid, including secondary windows.
  for(const p of page.context().pages()) assert.equal(await p.locator('.sp-pause').count(),0);
  await tap(1,9);
  await page.waitForFunction(()=>cabinets.every(h=>h.paused));
  for(const p of page.context().pages()) {
    assert.equal(await p.locator('.sp-pause').count(),monitors?1:count);
  }
  const fields=()=>page.evaluate(()=>cabinets.map(h=>h.fields));
  await page.waitForTimeout(400);
  const frozen=await fields();
  await page.waitForTimeout(1200);
  assert.deepEqual(await fields(),frozen);
  await tap(0,9);
  await page.waitForFunction(before=>cabinets.every((h,i)=>!h.paused&&h.fields>before[i]+30&&h.link.isLinked),frozen);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>cabinets.every(h=>h.paused));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await lobby.getByText('EXIT FOR ALL DRIVERS?').first().waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>cabinets.every(h=>!h.paused));
  console.log('Linked race, shared pause, resume and exit cancellation passed',results);
}
module.exports=exercise;
if(require.main===module) (async()=>{
  if(!process.argv[2]) throw Error('Pass a local ROM ZIP and optionally the player count.');
  const browser=await require('playwright').chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
  try {await exercise(await browser.newPage(),process.argv[2],Number(process.argv[3]||2),process.argv.includes('--monitors'),process.argv.includes('--results'));}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
