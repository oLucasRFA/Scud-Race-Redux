'use strict';
// Optional integration test using a local, unmodified ZIP. Serve the Android
// assets on loopback with COOP and COEP and install Playwright separately.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

async function run() {
  const file = process.argv[2];
  if (!file) throw Error('Pass the path to the local ROM ZIP');
  const origin = 'http://127.0.0.1:' + Number(process.env.SCUDAP_PORT || 47811);
  const browser = await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH,
    args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--use-angle=swiftshader',
      '--enable-unsafe-swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader','--disable-vulkan-surface']
  });
  try {
    const landscape = {width:820,height:390};
    const page = await browser.newPage({viewport:landscape,hasTouch:true,isMobile:true,
      userAgent:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36'});
    const errors = [];
    page.on('console',msg=>{if (/\[Replay/.test(msg.text())) console.log(msg.text());});
    page.on('pageerror',e=>{console.error(e);errors.push(e.message);});
    page.on('console',m=>{ if (/GPUValidationError|Uncaptured.*error/i.test(m.text())) errors.push(m.text()); });
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const wait=ms=>page.waitForTimeout(ms);
    const until=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:240000});
    const phase=name=>until(s=>window.ScudRedux?.phase===s,name);
    const tap=q=>page.locator(q).tap();
    const item=name=>'[data-control="'+name+'"]';
    const fields=()=>page.evaluate(()=>__scud.host.fields);
    await page.addInitScript(()=>{
      window.phaseId=()=>__scud.host.heap()[ScudAP.engine.ram+0x104004];
      // Skip drawing transitions on software GPUs, without changing game
      // memory. Render at least the first driving frame and its replay.
      const timer=setInterval(()=>{
        const r=window.ScudRedux?.arcade?.studioRenderer();
        if (!r) return;
        clearInterval(timer);
        const render=r.render;
        window.replayPicture=async()=>{
          await r.device.queue.onSubmittedWorkDone();
          render.call(r,1);
          return r.canvas.toDataURL();
        };
        r.render=function(...args) {
          const v=window.ScudRedux?.replays?.viewer;
          const phase=v?v.cache?.frames[v.field-1]?.phase:window.__scud && phaseId();
          if (phase!==21 || window.drewRace) return;
          window.drewRace=true;
          return render.apply(r,args);
        };
      },30);
    });
    // Optionally exercise the Android message protocol without an Activity.
    // WebView's native side still needs a granted directory on an actual phone.
    const bridge=process.env.SCUDAP_MOCK_SAF;
    const files=new Map();
    let folder='',pickers=0,exports=0;
    if (bridge) {
      await page.exposeFunction('fileOp',async ({op,name,data})=>{
        if (op==='list') return {folder,files:Array.from(files.keys())};
        if (op==='choose') { pickers++; folder='primary:Scud Race Replays'; return true; }
        if (op==='read') return files.get(name);
        if (op==='write') { assert(folder); files.set(name,data); return true; }
        if (op==='delete') return files.delete(name);
        if (op==='export') { exports++; assert.equal(files.get(name),data); return true; }
        throw Error('Unknown operation '+op);
      });
      await page.addInitScript(()=>{
        window.ScudReplayFiles={async postMessage(data){
          const req=JSON.parse(data);
          const value=await window.fileOp(req);
          this.onmessage({data:JSON.stringify({id:req.id,value})});
        }};
      });
    }
    const shots=process.env.SCUDAP_SCREENSHOTS;
    const shot=async name=>{if (shots) await page.screenshot({path:shots+'/'+name+'.png'});};
    await page.goto(origin+'/?vsync=0');
    await page.setInputFiles('#romInput',path.resolve(file));
    await phase('attract');
    await tap('#start');
    await phase('title');
    await page.keyboard.press('Enter');
    await phase('menu');
    const library='#menu .row:has-text("Replays")';
    for(let i=0;i<3;i++) await page.keyboard.press('ArrowRight');
    await tap(library);
    await phase('library');
    await until(()=>!document.querySelector('#redux').shadowRoot.querySelector('#library').hasAttribute('aria-busy'));
    await shot('empty');
    assert.equal(await page.locator('.film').count(),0);
    await tap('#libBack');
    const ap=process.env.SCUDAP_REPLAY_MODE==='ap';
    const menuRow=ap?'#menu [aria-label="Archipelago"]':'#menu [aria-label="Single Player"]';
    for(let i=0;i<(ap?2:3);i++) await page.keyboard.press(ap?'ArrowRight':'ArrowLeft');
    await tap(menuRow);
    await phase('race');
    if (ap) {
      // Feed a local fixture through the same packet handlers as an AP room.
      await page.waitForFunction(()=>!!window.ScudAP?.ui);
      await page.evaluate(()=>{
        const client=ScudAP.client;
        client.roomInfo={seed_name:'replay-test'};
        client.on_Connected({team:0,slot:1,slot_data:{
          starting_course:'Beginner (Day)',starting_car:'Porsche 911 GT2',
          starting_transmission:'Automatic',reverse_mode:'off',goal:'win_all_courses'
        }});
      });
      await tap(item('enterArcade'));
    }
    await page.evaluate(()=>ScudAP.garage.applyCode('SRP1-0-99AA00-FF0011-M-W33BBFF-N24'));
    if (!ap && process.env.SCUDAP_TIMELAP) await tap(item('raceMode')+' [data-step="-1"]');
    await tap(item('startRace'));
    await phase('play');
    await page.evaluate(()=>{
      // Press the accelerator through the normal controller sampling path.
      const {host,controls}=__scud;
      host.unpaced=true;
      const sample=controls.sample.bind(controls);
      controls.sample=()=>{
        const s=sample(), stage=phaseId();
        if (ScudRedux.mode==='ap' && stage>=5 && stage<=15) {
          if (host.fields%90<14) s.buttons=1;
          if (host.fields%90>=31 && host.fields%90<49) s.buttons=16;
        }
        if ((stage===17 && host.fields%85<34) || stage===21) s.accel=100;
        return s;
      };
    });
    await until(()=>phaseId()===21);
    console.log('Driving at field',await fields());
    await until(()=>[22,23,26,27].includes(phaseId()));
    await wait(1200);
    const list=await page.evaluate(()=>ScudReplayStorage.list());
    assert.equal(list.items.length,1);
    const entry=list.items[0];
    console.log('Saved',entry);
    const data=await page.evaluate(ref=>ScudReplayStorage.read(ref),entry.ref);
    assert.equal(entry.fileBytes,Buffer.byteLength(data));
    assert(entry.fileBytes<=20000000);
    console.log('Replay bytes',entry.fileBytes);
    assert(await page.evaluate(()=>window.drewRace));
    assert(entry.ref.name.includes(entry.driver) && entry.ref.name.includes(' - '));
    assert.equal(entry.mode,ap?'ap':'local');
    if (!ap && process.env.SCUDAP_TIMELAP) assert.equal(entry.rules.raceMode,2);
    if (ap) await page.evaluate(()=>ScudRedux.arcade.restartProfile());
    else {
      await tap('[data-menu]');
      await phase('pause');
      await tap(item('quit'));
    }
    await phase('menu');
    for(let i=0;i<3;i++) await page.keyboard.press('ArrowRight');
    await tap(library);
    await phase('library');
    await page.locator('.film').waitFor();
    await shot('library');
    if (bridge) {
      assert.equal(files.size,1);
      assert.equal(pickers,1);
      await tap('#share');
      await page.locator('#libraryMessage').filter({hasText:/exported/i}).waitFor();
      assert.equal(exports,1);
    }
    const cached=async label=>{
      await page.evaluate(()=>window.libraryPage=true);
      const badge=await page.locator('#badge').textContent();
      console.log('Card',badge);
      assert(badge.includes('Cached') && badge.includes('RAM'));
      assert(await page.evaluate(async()=>!(await indexedDB.databases()).some(db=>db.name==='scud-replay-cache')),
        'session data must not recreate the persistent replay cache');
      const before=Date.now();
      await tap('#watch');
      await phase('watch');
      const ms=Date.now()-before;
      const info=await page.evaluate(async()=>{
        const api=ScudRedux.replays, v=api.viewer;
        api.pause();
        const first=v.record.start+950;
        api.seek(first);
        while (v.goal!==null) await new Promise(requestAnimationFrame);
        return {cached:!!v.cached,samePage:!!window.libraryPage,frames:v.cache.frames.length,
          samples:v.cache.sound.length,models:v.cache.generations.size,stats:await navigator.storage.estimate()};
      });
      console.log(label,ms,'ms',info);
      assert(info.cached && info.samePage && info.models>0);
      assert.equal(info.frames,entry.fields);
      assert(Math.abs(info.samples/44100-(entry.fields-entry.start)*.017385)<.25);
      const picture=await page.evaluate(()=>window.replayPicture());
      assert(picture.length>10000);
      await tap('#libExit');
      await phase('library');
      await page.locator('.film').waitFor();
      return picture;
    };
    const disk=await page.evaluate(async hash=>(await ScudReplayCache.starts()).get(hash),entry.hash);
    assert(disk && disk.fields>42 && disk.bytes+entry.fileBytes<=20000000);
    console.log('Persistent start',disk);
    const livePicture=await cached('Live index');
    await tap('#remove'); await tap('#keep');
    assert.equal(await page.locator('.film').count(),1);
    await tap('#remove'); await tap('#erase');
    await until(()=>!document.querySelector('#redux').shadowRoot.querySelector('.film'));
    assert.equal(await page.evaluate(async()=> (await ScudReplayCache.starts()).size),0);
    const upload=buffer=>page.setInputFiles('#srrFile',{name:'import.srr',mimeType:'application/octet-stream',buffer});
    await upload(Buffer.from(data+'x'));
    await page.locator('#libraryMessage').filter({hasText:/invalid|damaged/i}).waitFor();
    await upload(Buffer.from(data));
    await page.locator('.film').waitFor();
    await upload(Buffer.from(data));
    await page.locator('#libraryMessage').filter({hasText:/already/i}).waitFor();
    const stats=await page.evaluate(()=>JSON.stringify(ScudReduxProfiles.stats()));
    const loading=Date.now();
    await tap('#watch');
    await phase('watch');
    const loadMs=Date.now()-loading;
    await tap('#toggle');
    await wait(350);
    const count=await fields();
    await wait(320);
    assert.equal(count,await fields());
    const position=()=>page.evaluate(()=>ScudRedux.replays.viewer.field);
    const at=n=>until(n=>ScudRedux.replays.viewer.field===n && ScudRedux.replays.viewer.goal===null,n);
    const originField=await position();
    assert(await page.evaluate(()=>!ScudRedux.replays.viewer.cached),'deleting a race clears its index');
    const index=await page.evaluate(()=>{
      const v=ScudRedux.replays.viewer;
      return {head:v.head,fields:v.record.fields,samples:v.cache.sound.length,
        dropped:__scud.host.ctl && new Int32Array(__scud.host.memory.buffer,__scud.host.audioPtr,4)[3],
        seconds:(v.record.fields-v.record.start)*__scud.host.fieldMs/1000};
    });
    console.log('Index ms',loadMs,index);
    assert.equal(index.head,index.fields-1);
    assert.equal(index.dropped,0);
    assert(Math.abs(index.samples/44100-index.seconds)<.25,'audio duration matches the recorded fields');
    const jump=await page.evaluate(async()=>{
      const api=ScudRedux.replays,v=api.viewer;
      const start=performance.now();
      api.seek(v.head-10);
      while (v.goal!==null) await new Promise(requestAnimationFrame);
      return {field:v.field,ms:performance.now()-start};
    });
    assert.equal(jump.field,index.fields-10);
    console.log('First jump',jump);
    await page.evaluate(n=>ScudRedux.replays.seek(n),entry.start+950);
    await at(entry.start+951);
    assert(livePicture===await page.evaluate(()=>window.replayPicture()),'session and cabinet pictures must match');
    await page.evaluate(n=>ScudRedux.replays.seek(n-1),originField);
    await at(originField);
    await page.evaluate(()=>window.originalReplayHost=__scud.host);
    await tap('#nextFive'); await at(originField+5);
    await tap('#backOne'); await at(originField+4);
    await tap('#nextOne'); await at(originField+5);
    await tap('#backFive'); await at(originField);
    await page.keyboard.press('ArrowRight');
    await at(originField+575);
    await until(()=>window.drewRace || ScudRedux.replays.viewer.ended);
    await tap('#camera');
    assert.equal(await page.locator('#camera span').textContent(),'Close');
    await tap('#freecam');
    assert.equal(await page.locator('#freecam').getAttribute('aria-pressed'),'true');
    if (shots && originField+1100<index.fields) {
      const mid=originField+950;
      await page.evaluate(n=>{
        const api=ScudRedux.replays,c=api.viewer.camera;
        c.x=-3.7; c.z=-9; c.yaw=Math.PI*.75;
        api.seek(n-1);
      },mid);
      await at(mid);
      const picture=await page.evaluate(()=>window.replayPicture());
      assert(picture.length>10000,'expected a rendered race');
      require('node:fs').writeFileSync(path.join(shots,'freecam.png'),Buffer.from(picture.split(',')[1],'base64'));
      await page.evaluate(n=>ScudRedux.replays.seek(n+99),mid);
      await at(mid+100);
      for (let i=1;i<=20;i++) {
        await page.evaluate(()=>ScudRedux.replays.step(-5));
        await at(mid+100-5*i);
      }
      assert(picture===await page.evaluate(()=>window.replayPicture()),'reversing 100 fields must restore the same picture');
      await page.evaluate(n=>ScudRedux.replays.seek(n-1),originField+575);
      await at(originField+575);
    }
    await tap('#hideUI');
    assert(await page.locator('#transport').isHidden());
    await page.touchscreen.tap(300,100);
    assert(await page.locator('#transport').isVisible());
    await tap('#freecam');
    await tap('#backFive'); await at(originField+570);
    assert(await page.evaluate(()=>__scud.host===window.originalReplayHost && __scud.host.paused));
    await shot('replay');
    await page.keyboard.press('Space');
    await until(()=>ScudRedux.replays.viewer.field>ScudRedux.replays.viewer.record.start+630);
    const timing=await page.evaluate(()=>{
      const v=ScudRedux.replays.viewer, sound=v.cache.sound;
      const audioMs=sound.sample*1000/44100+sound.elapsed();
      return {queued:sound.sources.size,skew:(v.field-1-v.record.start)*__scud.host.fieldMs-audioMs};
    });
    console.log('Audio',timing);
    assert(timing.queued>0 && Math.abs(timing.skew)<150);
    await page.keyboard.down('BracketLeft');
    const held=await position();
    await wait(700);
    assert((await position())<held);
    assert.equal(await page.evaluate(()=>ScudRedux.replays.viewer.paused),false);
    await page.keyboard.up('BracketLeft');
    const released=await position();
    await until(n=>ScudRedux.replays.viewer.field>n+5,released);
    await page.evaluate(()=>ScudRedux.replays.seek(ScudRedux.replays.viewer.head-30));
    await until(()=>ScudRedux.replays.viewer.ended);
    const result=await page.evaluate(()=>{
      const {ended,check,record,field}=ScudRedux.replays.viewer;
      return {ended,field,check,expected:record.checks.length};
    });
    console.log('Played',result);
    assert.equal(result.field,entry.fields);
    assert.equal(result.ended,'Replay complete');
    assert.equal(result.check,result.expected);
    assert.equal(await page.evaluate(()=>JSON.stringify(ScudReduxProfiles.stats())),stats);
    assert.equal((await page.evaluate(()=>ScudReplayStorage.list())).items.length,1);
    await shot('end');
    await tap('#backOne'); await at(entry.fields-1);
    await tap('#nextOne'); await at(entry.fields);
    assert(await page.evaluate(()=>__scud.host===window.originalReplayHost));
    await tap('#libExit');
    await phase('library');
    await page.locator('.film').waitFor();
    // The first test presses Play immediately. Also measure the common
    // case where the driver reads the race card before pressing Play.
    await wait(1800);
    const restored=await cached('Rebuilt index after 1.8 s selection');
    assert(restored===livePicture,'live and reconstructed pictures must match');
    // A fresh document without the menu handoff has only persistent data.
    // Reuse the same origin, file provider and ROM, as on the next launch.
    await page.evaluate(()=>sessionStorage.setItem('scud-intent',JSON.stringify({view:'redux-return',mode:'local'})));
    await page.reload();
    await phase('library');
    await page.locator('.film').waitFor();
    assert.equal(await page.evaluate(async()=> (await ScudReplayCache.sizes()).size),0);
    assert.match(await page.locator('#badge').textContent(),/Quick start/);
    await shot('quick-start');
    const cold=Date.now();
    await tap('#watch');
    await phase('watch');
    const interactive=Date.now()-cold;
    const prefix=await page.evaluate(()=>{
      const api=ScudRedux.replays, v=api.viewer;
      api.pause();
      api.seek(v.target-5);
      if (!v.waiting) throw Error('Future seek should wait for the requested field');
      api.seek(v.record.start+42);
      return v.prefix;
    });
    await at(entry.start+43);
    const prefixPicture=await page.evaluate(()=>window.replayPicture());
    await page.evaluate(()=>{
      const api=ScudRedux.replays;
      api.seek(api.viewer.record.start,false);
    });
    await until(()=>ScudRedux.replays.viewer.clock||ScudRedux.replays.viewer.ended);
    const playing=Date.now()-cold;
    await page.evaluate(()=>window.firstClock=ScudRedux.replays.viewer.clock);
    await until(n=>ScudRedux.replays.viewer.field>n+15||ScudRedux.replays.viewer.ended,prefix);
    assert(await page.evaluate(()=>!!window.firstClock && window.firstClock===ScudRedux.replays.viewer.clock),
      'crossing the disk boundary should keep the audio clock');
    await page.evaluate(()=>{
      const api=ScudRedux.replays;
      api.pause();
      api.seek(api.viewer.record.start+42);
    });
    await at(entry.start+43);
    assert(prefixPicture===await page.evaluate(()=>window.replayPicture()),'rewind across the prefix changed the picture');
    await page.evaluate(n=>ScudRedux.replays.seek(n),entry.start+950);
    await at(entry.start+951);
    assert(livePicture===await page.evaluate(()=>window.replayPicture()),'progressive and live pictures must match');
    await page.evaluate(()=>ScudRedux.replays.seek(ScudRedux.replays.viewer.target));
    await at(entry.fields);
    const checks=await page.evaluate(()=>{
      const v=ScudRedux.replays.viewer;
      return [v.check,v.record.checks.length,v.ended];
    });
    assert.equal(checks[0],checks[1]);
    assert.equal(checks[2],'Replay complete');
    console.log('Quick start ms',{interactive,playing,full:Date.now()-cold,checks});
    await tap('#libExit');
    await phase('library');
    await page.locator('.film').waitFor();
    assert(livePicture===await cached('Session after quick start'),'reopened session picture changed');

    await page.keyboard.press('Escape');
    await phase('menu');
    assert.deepEqual(errors,[]);
    console.log('ROM, local save, library, import, delete, playback, seek and profile isolation passed');
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
