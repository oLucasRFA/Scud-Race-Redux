'use strict';
// Optional integration test. Provide Playwright and your own local ROM.
// Start the desktop client or serve the Android assets on the loopback URL.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

async function run() {
  const file = process.argv[2];
  if (!file) throw new Error('Pass a local ROM ZIP as the first argument');
  const port = Number(process.env.SCUDAP_PORT || 47811);
  const origin = 'http://127.0.0.1:' + port;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--use-angle=swiftshader',
      '--enable-unsafe-swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader','--disable-vulkan-surface']
  });
  try {
    const page = await browser.newPage({viewport:{width:1280,height:720}});
    const errors = [];
    page.on('pageerror',e => errors.push(e.message));
    page.on('console',msg => {
      if (/GPUValidationError|Uncaptured.*error|\[GT Studio\]/i.test(msg.text())) errors.push(msg.text());
    });
    await page.route('**/*',route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.addInitScript(() => {
      // Observe just the private studio buffers, without changing the data sent to WebGPU.
      window.spinSamples = [];
      const write = GPUQueue.prototype.writeBuffer;
      GPUQueue.prototype.writeBuffer = function(buffer, offset, data, ...rest) {
        if (window.ScudRedux?.phase === 'studio' && data instanceof Uint32Array) {
          const a = new Float32Array(data.buffer,data.byteOffset,data.length);
          if (a.length === 160) {
            const x = (a[89]+a[109]+a[129]+a[149])/4, z = (a[91]+a[111]+a[131]+a[151])/4;
            spinSamples.push({x,z,angle:Math.atan2(a[2],a[0])});
          } else if (a.length === 6000*20) {
            const base = ScudAPPaint.SHOWROOM_BASES[ScudAP.garage.current];
            for (let i=0;i<rest[1];i+=20) {
              if (![base,base+128,base+256].includes(data[i+9])) continue;
              if (!(a[i+6]>=0 && a[i+6]<=1 && a[i+7]>=0 && a[i+7]<=1)) throw Error('Reflection map wrap');
            }
          }
        }
        return write.call(this,buffer,offset,data,...rest);
      };
      const pad = window.testPad = {connected:true,id:'DualSense',mapping:'standard',index:0,
        buttons:Array.from({length:17},()=>({pressed:false,value:0})),axes:[0,0,0,0]};
      Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
    });
    const until = fn => page.waitForFunction(fn,null,{timeout:90000});
    const press = async (...buttons) => {
      for (const button of buttons) await page.evaluate(async n => {
        const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
        const b = testPad.buttons[n];
        b.pressed=true; b.value=1;
        await tick(); await tick();
        b.pressed=false; b.value=0;
        await tick(); await tick();
      },button);
    };
    const code = () => page.evaluate(()=>ScudAP.garage.currentCode());
    const ready = () => until(()=>document.getElementById('redux').shadowRoot.querySelector('#gt.ready'));
    await page.goto(origin+'/?unpaced=1&vsync=0&noaudio=1');
    await page.keyboard.press('Enter');
    await page.setInputFiles('#romInput',path.resolve(file));
    await until(()=>ScudRedux.phase==='attract' && window.__scud?.host.fields>10);
    await page.evaluate(()=>{
      __scud.host.unpaced=false;
      window.cabinet=ScudAP.engine.memory;
      window.started=ScudAP.engine.startedAt;
    });
    await page.keyboard.press('Enter');
    await until(()=>ScudRedux.phase==='title');
    await page.keyboard.press('Enter');
    await until(()=>ScudRedux.phase==='menu');
    const A=0, B=1, X=2, Y=3, RB=5, LT=6, RT=7, up=12, down=13, right=15;
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await press(up,up,up,A);
    await until(()=>ScudRedux.phase==='studio');
    await ready();
    assert.match(await page.locator('#gt #guide').textContent(),/×/);
    await press(A,right,11);
    assert(await page.locator('#gt.inspect').isVisible());
    await page.evaluate(()=>{ testPad.axes[2]=.85; });
    await press(Y,Y);
    await page.evaluate(()=>{ testPad.axes[2]=0; });
    await press(B);
    assert(await page.locator('#gt #square').isVisible(), 'inspection returns to the draft');
    await press(B);
    assert.equal(await code(),'SRP1-0-STOCK-STOCK');
    await press(A,RB,up,right,down,A);
    assert.equal(await code(),'SRP1-0-0ED330-STOCK','edit exact HEX digits using the gamepad');
    await press(LT);
    for (const id of [0,2,1,3]) {
      if (id) await press(RB);
      await ready();
      await page.evaluate(()=>{spinSamples.length=0;testPad.axes[2]=1;});
      await until(()=>spinSamples.length>=5);
      const samples = await page.evaluate(()=>{testPad.axes[2]=0;return spinSamples;});
      assert.notEqual(samples[0].angle,samples.at(-1).angle);
      for (const {x,z} of samples) assert(Math.hypot(x,z+6)<.00001,'moving turntable pivot');
      const stock='SRP1-'+id+'-STOCK-STOCK';
      assert.equal(await code(),stock);
      await press(A,right,down,right,down,right,B);
      assert.equal(await code(),stock,'cancel must discard the draft');
      await press(A,right,A);
      const primary=await code();
      assert.notEqual(primary,stock);
      await press(down,A,down,down,down,right,A);
      assert.match(await code(),/-EB252A$/);
      await press(down,A,down,down,down,right,right,A);
      assert.match(await code(),/-WFF831A$/);
      await press(down,A,right,A,down,A,A,right,right,A,B);
      const edited=await code();
      assert.match(edited,/-M-WFF831A-N01$/);
      await press(LT);
      assert.doesNotMatch(await code(),/-N01$/);
      await press(RT,Y,X);
      assert.equal(await code(),edited);
      await press(X,Y,down,down,down,A,A,A,B);
      assert.equal(await page.evaluate(()=>ScudAP.garage.preset(1)),edited);
      await press(down,down,A,up,A);
      assert.equal(await code(),stock);
      await press(up,up,A);
      assert.equal(await code(),stock,'highlighting a preset must not apply it');
      await press(A,A);
      assert.equal(await code(),edited);
      await press(up,up,up,up,up,up,up);
      console.log('GT',id,edited);
    }
    await press(down,down,down,down,down,down,down,down,A);
    await page.locator('#gt #codeIn').fill('SRP1-1-101010-00AABB-G-WFFEEDD-N42');
    await page.keyboard.press('Enter');
    await press(up,A);
    assert.equal(await code(),'SRP1-1-101010-00AABB-G-WFFEEDD-N42');
    await press(B);
    await until(()=>ScudRedux.phase==='menu');
    assert(await page.evaluate(()=>cabinet===ScudAP.engine.memory && started===ScudAP.engine.startedAt));
    await page.evaluate(()=>{
      ScudStudioRenderer.clearCache();
      const Worker = window.Worker;
      window.Worker = class extends Worker {
        constructor(url,opts) {
          if (opts?.name==='scud-studio') throw Error('Rebuilt cached models');
          super(url,opts);
        }
      };
    });
    const before=Date.now();
    await press(A);
    await ready();
    console.log('Restored cached preview in',Date.now()-before,'ms including gamepad input');
    assert.equal(await code(),'SRP1-1-101010-00AABB-G-WFFEEDD-N42');
    await press(B);
    await until(()=>ScudRedux.phase==='menu');
    assert.deepEqual(errors,[]);
    console.log('GT Studio ROM, gamepad, paint codes, presets and cabinet isolation passed');
  } finally { await browser.close(); }
}
run().catch(error=>{ console.error(error); process.exitCode=1; });
