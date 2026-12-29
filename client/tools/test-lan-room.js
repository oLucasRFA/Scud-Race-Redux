'use strict';
// Serve a fresh Android build on loopback. Supply the desktop bridge and
// desktop network module, exercising two independent Chromium contexts.
const {chromium}=require('playwright');
const {createLan}=require('../src/lan');
const {patch}=require('../src/menu-patch');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

async function run(){
  const rom=process.argv[2];
  const origin='http://127.0.0.1:'+(process.env.SCUDAP_PORT||47814);
  const server=[createLan(),createLan()];
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:rom?['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--use-angle=swiftshader',
      '--enable-unsafe-swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader','--disable-vulkan-surface']:[]});
  const errors=[];
  try {
    const [a,b]=await Promise.all(server.map(async (lan,i)=>{
      const p=await browser.newPage({viewport:{width:1280,height:720}});
      p.setDefaultTimeout(rom?120000:12000);
      p.on('pageerror',e=>errors.push(e.message));
      p.on('websocket',s=>{
        if(new URL(s.url()).hostname!=='127.0.0.1') errors.push('External signaling');
      });
      await p.exposeFunction('requestLan',lan.request);
      await p.addInitScript(()=>{ window.scudLan={request:window.requestLan}; });
      await p.route('**/*',async route=>{
        const u=new URL(route.request().url());
        if(u.origin!==origin){ errors.push(u.hostname); return route.abort(); }
        if(u.pathname==='/central-link-net.js'){
          const source=fs.readFileSync(path.resolve(__dirname,'../game/central-link-net.js'),'utf8');
          return route.fulfill({contentType:'text/javascript',body:patch('central-link-net.js',source)});
        }
        if(u.pathname!=='/main.js') return route.continue();
        const response=await route.fetch();
        await route.fulfill({response,body:await response.text()+'\nwindow.enableLobby=()=>{gpuReady=true;};'});
      });
      await p.goto(origin);
      await p.waitForFunction(()=>window.enableLobby&&window.ScudRedux?.panels);
      if(rom){
        await p.evaluate(()=>{
          ScudRedux.lan.select(true);
          sessionStorage.setItem('scud-intent',JSON.stringify({view:'entry'}));
        });
        await p.setInputFiles('#romInput',path.resolve(rom));
      } else {
        await p.evaluate(()=>{enableLobby();ScudRedux.dismissLoader();ScudRedux.panels.multiplayer('keyboard');});
        await p.locator('[data-control=lan]').click();
      }
      await p.locator('#driverName').fill(i?'Guest':'Host');
      return p;
    }));
    await a.locator('#createRoom').click();
    await a.waitForFunction(()=>__d2room.phase==='lobby');
    await b.locator('#lanRooms [data-code]').waitFor();
    await a.locator('#inviteRoom').click();
    assert.equal(await a.locator('#inviteLink').inputValue(),await a.evaluate(()=>__d2room.code));
    await a.locator('#closeInvite').click();
    await b.locator('#lanRooms [data-code]').click();
    await a.locator('#pendingList button').first().click();
    await b.waitForFunction(()=>__d2room.members.length===2);
    await b.locator('#chatInput').fill('Test');
    await b.locator('#chatSend').click();
    await a.waitForFunction(()=>__d2room.chat.some(m=>m.text==='Test'));
    assert.equal(await a.locator('#roomCustomPaint').inputValue(),'1');
    assert(await b.locator('#roomCustomPaint').isDisabled());
    await b.locator('#readyRoom').click();
    await a.waitForFunction(()=>__d2room.members.some(m=>m.ready));
    await a.locator('#roomCustomPaint').selectOption('0');
    await b.waitForFunction(()=>__d2room.settings.customPaint===0 && __d2room.members.every(m=>!m.ready));
    await a.locator('#roomCustomPaint').selectOption('1');
    await b.waitForFunction(()=>__d2room.settings.customPaint===1);
    for(const p of [a,b]) await p.locator('#readyRoom').click();
    await a.waitForFunction(()=>__d2room.canStart());
    if(rom){
      await a.locator('#startRoom').click();
      await Promise.all([a,b].map(p=>p.waitForFunction(()=>{
        const link=__d2room.link;
        return link.isLinked && link.recordCount[1-link.node]>=120;
      })));
      assert.deepEqual(errors,[]);
      console.log('Linked two ROM sessions with at least 120 remote records each.');
      return;
    }
    // Start the real link protocol without booting an emulator or requiring a ROM.
    for(const p of [a,b]) await p.evaluate(()=>{
      __d2room.onStart=({nodes,node})=>__d2room.link.open(nodes,node);
    });
    await a.locator('#startRoom').click();
    await b.waitForFunction(()=>__d2room.link.session && __d2room.link.node===1);
    for(const p of [a,b]) await p.evaluate(()=>{
      const link=__d2room.link;
      const heap=new Uint8Array(0x110000);
      link.liveries.attach({ramAddress:()=>1,design:()=>({primary:link.node?'#123456':'#abcdef'})});
      heap[1+0x104f47]=4;
      for(const phase of [17,19]){
        heap[1+0x104004]=phase;
        link.liveries.field(heap);
      }
    });
    for(const p of [a,b])await p.waitForFunction(()=>{
      const link=__d2room.link;
      return link.liveries.designs[1-link.node]?.primary===(link.node?'#abcdef':'#123456');
    });
    for(const p of [a,b]) await p.evaluate(()=>{
      const link=__d2room.link;
      link.publish(7,new Uint8Array(1024).fill(link.node+1));
    });
    for(const p of [a,b]) await p.waitForFunction(()=>{
      const link=__d2room.link;
      return link.fetch(1-link.node,7)?.[1023]===2-link.node;
    });
    await b.evaluate(()=>__d2room.leave());
    await a.waitForFunction(()=>__d2room.members.some(m=>m.connection==='left'));
    await a.locator('#leaveRoom').click();
    assert.deepEqual(errors,[]);
    console.log('Two LAN clients: discovery, approval, chat, ready, two-way field records, departure passed.');
  } finally {await browser.close();server.forEach(s=>s.stop());}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
