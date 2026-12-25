'use strict';
// Optional Playwright smoke test against the served Android assets.
// Inject snapshots at the UI boundary. Never contact a signaling service.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function check() {
  const origin = 'http://127.0.0.1:' + Number(process.env.SCUDAP_PORT || 47814);
  const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH });
  try {
    const desktop = {width:1280,height:720};
    const page = await browser.newPage({ viewport:desktop, hasTouch:true });
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    page.setDefaultTimeout(10000);
    await page.route('**/*',async route=>{
      const url = new URL(route.request().url());
      if (url.origin!==origin) return route.abort();
      if (url.pathname!=='/main.js') return route.continue();
      const response = await route.fetch();
      await route.fulfill({response,body:await response.text()+
        '\nwindow.testMP={roomUI,view,enable(){gpuReady=true;}};'});
    });
    await page.goto(origin);
    await page.waitForFunction(()=>window.testMP && window.ScudRedux?.panels);
    await page.evaluate(()=>{
      testMP.enable();
      ScudRedux.dismissLoader();
      ScudRedux.panels.multiplayer('keyboard');
    });
    const item=id=>page.locator('[data-control='+id+']');
    assert.equal(await item('lan').getAttribute('aria-disabled'),'true');
    assert.equal(await item('split').getAttribute('aria-disabled'),'false');
    await item('split').click();
    await page.locator('#split .sp-setup').waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await page.locator('#driverName').waitFor();
    await page.locator('#modeBack').click();
    await item('online').tap();
    await page.locator('#joinCode').fill('!');
    assert.match(await page.locator('#invitationHint').textContent(),/complete invitation/);
    await page.setViewportSize({width:820,height:390});
    await page.evaluate(()=>{
      testMP.view('room');
      window.fixture={...__d2room.snapshot(),phase:'lobby',host:'a',id:'a',signaling:true,
        isHost:true,code:'ABCD',members:['Driver A','Driver B','Driver C'].map((name,i)=>({
          name,id:'abc'[i],cabinet:i+1,ready:i!==1,connection:'connected'
        })),chat:[{sender:'b',name:'Driver B',seq:1,time:Date.now(),text:'Ready to race!'}]};
      testMP.roomUI.render(fixture);
    });
    assert.equal(await page.locator('#playersList .driver-card').count(),8);
    await page.locator('#roomChatTab').tap();
    await page.locator('#chatLog .chat-message').waitFor();
    await page.locator('#roomGridTab').tap();
    await page.setViewportSize(desktop);
    await page.locator('#inviteRoom').click();
    await page.locator('#inviteBlock').waitFor();
    await page.locator('#closeInvite').click();
    await page.evaluate(()=>testMP.roomUI.render({...fixture,isHost:false,id:'b'}));
    assert(await page.locator('#startRoom').isHidden());
    assert(await page.locator('#roomSecretCars').isDisabled());
    assert.deepEqual(errors,[]);
    console.log('Redux Online selector, entry, grid, chat, invitation and guest controls passed.');
  } finally { await browser.close(); }
}
check().catch(error=>{console.error(error);process.exitCode=1;});
