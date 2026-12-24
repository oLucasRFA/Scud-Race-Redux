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
  const origin='http://127.0.0.1:'+(process.env.SCUDAP_PORT||47814);
  const server=[createLan(),createLan()];
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const errors=[];
  try {
    const [a,b]=await Promise.all(server.map(async (lan,i)=>{
      const p=await browser.newPage({viewport:{width:1280,height:720}});
      p.setDefaultTimeout(12000);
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
      await p.evaluate(()=>{enableLobby();ScudRedux.dismissLoader();ScudRedux.panels.multiplayer('keyboard');});
      await p.locator('[data-control=lan]').click();
      await p.locator('#driverName').fill(i?'Guest':'Host');
      return p;
    }));
    await a.locator('#createRoom').click();
    await a.waitForFunction(()=>__d2room.phase==='lobby');
    await b.locator('#lanRooms [data-code]').waitFor();
    await b.screenshot({path:'/tmp/lan.png'});
    await b.locator('#lanRooms [data-code]').click();
    await a.locator('#pendingList button').first().click();
    await b.waitForFunction(()=>__d2room.members.length===2);
    await b.locator('#chatInput').fill('Test');
    await b.locator('#chatSend').click();
    await a.waitForFunction(()=>__d2room.chat.some(m=>m.text==='Test'));
    for(const p of [a,b]) await p.locator('#readyRoom').click();
    await a.waitForFunction(()=>__d2room.canStart());
    await b.locator('#leaveRoom').click();
    await a.waitForFunction(()=>__d2room.members.length===1);
    await a.locator('#leaveRoom').click();
    assert.deepEqual(errors,[]);
    console.log('Two LAN clients: discovery, approval, chat, ready, departure passed.');
  } finally {await browser.close();server.forEach(s=>s.stop());}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
