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
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{ if (/GPUValidationError|Uncaptured.*error/i.test(m.text())) errors.push(m.text()); });
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const wait=ms=>page.waitForTimeout(ms);
    const until=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:120000});
    const phase=name=>until(s=>window.ScudRedux?.phase===s,name);
    const tap=q=>page.locator(q).tap();
    const item=name=>'[data-control="'+name+'"]';
    const fields=()=>page.evaluate(()=>__scud.host.fields);
    const frozen=async()=>{
      await phase('pause');
      await wait(300); // allow a pending field to complete
      assert(await page.evaluate(()=>__scud.host.paused));
      const count=await fields();
      await wait(400);
      assert.equal(await fields(),count);
      return count;
    };
    await page.addInitScript(()=>{
      window.arcadeState=()=>__scud.host.heap()[ScudAP.engine.ram+0x104004];
      const pad=window.testPad={connected:true,mapping:'standard',index:0,id:'Gamepad',
        axes:[0,0,0,0],buttons:Array.from({length:17},()=>({value:0,pressed:false}))};
      Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
    });
    await page.goto(origin+'/?noaudio=1&vsync=0');
    await page.locator('#choose').waitFor({state:'visible'});
    assert(!await page.locator('#overlay').isVisible());
    await page.setInputFiles('#romInput',{name:'invalid.zip',mimeType:'application/zip',buffer:Buffer.from('bad')});
    await page.locator('#load p').filter({hasText:/ZIP|missing/i}).waitFor({state:'visible'});
    await page.locator('#choose').waitFor({state:'visible'});
    await page.setInputFiles('#romInput',path.resolve(file));
    await phase('attract');
    const demo=await page.evaluate(()=>arcadeState());
    assert(demo>=5 && demo<16);
    await tap('#start');
    await phase('title');
    await page.keyboard.press('Enter');
    await phase('menu');
    const cabinetVolume=()=>page.evaluate(()=>__scud.audio.volume);
    assert.equal(await cabinetVolume(),0);
    const current=page.locator('#menu .row[aria-current=true]');
    assert.equal(await current.getAttribute('aria-label'),'Single Player');
    assert.equal(await page.locator('#menu .row:not([inert])').count(),5);
    assert.equal(await page.locator('#menu .apMark').evaluate(el=>getComputedStyle(el).fill),'none');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await current.getAttribute('aria-label'),'Exit');
    await page.keyboard.press('Escape');
    await phase('title');
    await tap('#titlePrompt');
    await phase('menu');
    assert.equal(await current.getAttribute('aria-label'),'Single Player');
    await tap('#menu [aria-label="Single Player"]');
    await phase('race');
    assert.deepEqual(await page.locator('#pitRows button').evaluateAll(btns=>btns.map(b=>b.dataset.control)),
      ['raceMode','secretCars','reverse','playerNumber','customPaint','startRace']);
    await tap(item('startRace'));
    await phase('play');
    assert.equal(await page.evaluate(()=>arcadeState()),17);
    await page.keyboard.press('F9');
    assert(!await page.locator('#scudap-host .panel').isVisible());
    assert.equal(await page.locator('#scudap-touch-toggle').count(),0);
    await tap('[data-menu]');
    const selector=await frozen();
    await tap(item('options'));
    await tap('[data-category=sound]');
    await tap(item('volumeIntensity')+' [data-step="-1"]');
    assert.equal(await page.locator('#volumeIntensity').inputValue(),'95');
    assert.equal(await cabinetVolume(),0);
    await tap('[data-category=pad]');
    await tap(item('input'));
    await page.getByText('Edit on game screen',{exact:true}).tap();
    await page.locator('.touch-layout-bar').waitFor({state:'visible'});
    await page.evaluate(()=>ScudRedux.back());
    await page.locator('.touch-layout-bar').waitFor({state:'hidden'});
    await wait(120);
    await page.evaluate(()=>Object.assign(testPad.buttons[1],{pressed:true,value:1}));
    await phase('options');
    await page.evaluate(()=>Object.assign(testPad.buttons[1],{pressed:false,value:0}));
    await tap('#pitBack');
    assert.equal(await frozen(),selector);
    console.log('Local selection and Options frozen at field',selector);
    if (process.env.SCUDAP_SKIP_TRANSITION_DRAWS) {
      // For slow software GPUs, skip drawing only the selector transitions
      // and rolling start. Do not change the ROM, timing, RAM or controls.
      await page.evaluate(()=>{
        const r=__scud.renderer, render=r.render;
        r.render=function(...args) {
          if (arcadeState()!==21) return;
          r.render=render;
          return render.apply(r,args);
        };
      });
    }
    await tap(item('continue'));
    await phase('play');
    await until(n=>__scud.host.fields>n,selector);
    const cdp=await page.context().newCDPSession(page);
    // Hold and release the actual on-screen accelerator for the selectors.
    for (let i=0;i<24;i++) {
      await wait(500);
      if (await page.evaluate(()=>arcadeState())!==17) break;
      const {x,y,width,height}=await page.locator('[data-action=gas]').boundingBox();
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width/2,y:y+height/2}]});
      await wait(300);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    await until(()=>arcadeState()===21);
    await tap('[data-menu]');
    const race=await frozen();
    console.log('Race frozen at field',race);
    await page.evaluate(()=>ScudRedux.back());
    await until(n=>ScudRedux.phase==='play' && __scud.host.fields>n,race);
    await page.evaluate(()=>Object.assign(testPad.buttons[9],{pressed:true,value:1}));
    await phase('pause');
    await page.evaluate(()=>Object.assign(testPad.buttons[9],{pressed:false,value:0}));
    await page.keyboard.press('Escape');
    await phase('play');
    await page.evaluate(()=>ScudRedux.suspend());
    await phase('pause');
    await tap(item('continue'));
    await page.setViewportSize({width:390,height:820});
    await phase('pause');
    assert(await page.locator('#rotateDevice').isVisible());
    await page.setViewportSize(landscape);
    await page.locator('#rotateDevice').waitFor({state:'hidden'});
    await tap(item('quit'));
    await phase('menu');
    assert.equal(await page.locator('#volumeIntensity').inputValue(),'95');
    assert.equal(await cabinetVolume(),0);
    const replays=await page.evaluate(()=>ScudReplayStorage.list());
    assert.equal(replays.items.length,1);
    assert.equal(replays.items[0].result,'retired');
    assert.equal(replays.items[0].mode,'local');
    const ap='#menu [aria-label="Archipelago"]';
    for (let i=0;i<4;i++) await page.keyboard.press('ArrowLeft');
    assert.equal(await current.getAttribute('aria-label'),'Archipelago');
    await tap(ap);
    await phase('race');
    const panel=page.locator('#scudap-host .panel.open');
    await page.keyboard.press('F9');
    assert(!await panel.isVisible());
    assert.equal(await page.locator(item('enterArcade')).getAttribute('aria-disabled'),'true');
    await tap(item('connection'));
    await panel.waitFor({state:'visible'});
    assert(!await panel.locator('#yamlForm').isVisible());
    await page.keyboard.press('Escape');
    await panel.waitFor({state:'hidden'});
    await tap(item('yaml'));
    await panel.locator('[name=goal]').selectOption('podium');
    assert(await panel.locator('[name=podium_position]').isVisible());
    assert(await panel.locator('[name=wins_required]').isDisabled());
    await page.keyboard.press('Escape');
    await page.evaluate(()=>{
      const client=ScudAP.client;
      client.roomInfo={seed_name:'menu-test'};
      client.on_Connected({team:0,slot:1,slot_data:{starting_course:'Beginner (Day)',reverse_mode:'single_item'}});
    });
    await tap(item('enterArcade'));
    assert.equal(await page.locator(item('reverse')).getAttribute('aria-disabled'),'true');
    await page.evaluate(()=>{
      ScudAP.client.storeGame('Scud Race Plus',{item_name_to_id:{'Reverse Courses':2},location_name_to_id:{}});
      ScudAP.client.on_ReceivedItems({index:0,items:[{item:2,player:0}]});
    });
    assert.equal(await page.locator(item('reverse')).getAttribute('aria-disabled'),'false');
    await tap(item('reverse'));
    await tap(item('hud'));
    await panel.locator('#apShortcut').selectOption('F8');
    await page.keyboard.press('Escape');
    await page.evaluate(()=>ScudAP.client.disconnect());
    assert.equal(await page.locator(item('startRace')).getAttribute('aria-disabled'),'true');
    await tap(item('startRace'));
    assert.equal(await page.evaluate(()=>ScudRedux.phase),'race');
    await page.evaluate(()=>ScudAP.client.on_Connected({team:0,slot:1,slot_data:{
      starting_course:'Beginner (Day)',reverse_mode:'single_item'
    }}));
    assert.equal(await page.locator(item('startRace')).getAttribute('aria-disabled'),'true');
    await tap(item('reverse'));
    assert.equal(await page.locator(item('startRace')).getAttribute('aria-disabled'),'false');
    assert.deepEqual(errors,[]);
    console.log('ROM restore, attract, native selection, touch pause, resume, gamepad, orientation guard and AP isolation passed.');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
