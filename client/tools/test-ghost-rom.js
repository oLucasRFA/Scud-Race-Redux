'use strict';
// Optional WebGPU integration with a locally provided ZIP and finished SRR.
// Reuse the recorded input as the controller. Never write to arcade RAM.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

async function run() {
  const [rom,srr]=process.argv.slice(2);
  if (!rom || !srr) throw Error('Pass the local ZIP and a finished Time Lap .srr');
  const origin='http://127.0.0.1:'+Number(process.env.SCUDAP_PORT||47811);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--use-angle=swiftshader',
      '--enable-unsafe-swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader','--disable-vulkan-surface']});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{
      if (/GPUValidationError|Error while parsing WGSL|Graphics error|\[Ghost Battle\]/i.test(m.text())) errors.push(m.text());
    });
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const phase=name=>page.waitForFunction(p=>window.ScudRedux?.phase===p,name,{timeout:600000});
    const shot=async name=>{
      if (process.env.SCUDAP_SCREENSHOTS) {
        await page.waitForTimeout(600);
        await page.screenshot({path:path.join(process.env.SCUDAP_SCREENSHOTS,name+'.png')});
      }
    };
    await page.addInitScript(()=>{
      const timer=setInterval(async()=>{
        const shell=window.ScudRedux,renderer=shell?.arcade?.studioRenderer();
        if (!renderer) return;
        // Skip expensive software draws, but issue one actual ghost pass.
        if (!renderer.testDraw) {
          renderer.testDraw=renderer.render;
          renderer.render=()=>{};
        }
        if (!shell.ghost?.record) return;
        clearInterval(timer);
        const game=shell.ghost, r=game.record;
        const {next}=await ScudReplayFormat.unpack(await ScudReplayFormat.pack(r));
        const result=game.ui.result;
        const report=window.ghostTest={
          checks:0,mismatches:0,positions:0,worst:0,before:ScudReduxProfiles.stats(ScudReduxProfiles.id)
        };
        game.ui.result=(message,clock)=>{
          report.message=message;
          report.clock=clock;
          return result(message,clock);
        };
        let n=0;
        const field=game.field.bind(game);
        game.field=(host,h,p,packet)=>{
          host.unpaced=true;
          // Same inputs on both sides of the handoff. The first phase-21
          // sample should stay unchanged through to the finish line.
          next(h,p);
          const b=ScudAP.engine.ram;
          const check=r.checks[report.checks];
          if (check && check[0]===n) {
            if (shell.replays.signature(h,b)!==check[1]) report.mismatches++;
            report.checks++;
          }
          field(host,h,p,packet);
          const ghost=renderer.ghost;
          if (ghost?.current && h[b+0x104004]===21) {
            const u=new Uint32Array(h.buffer,packet,44);
            const body=ScudGhostTrack.player(h,u,r.car);
            if (body) {
              const error=Math.hypot(...[0,1,2].map(i=>ghost.current[9+i]-body.model[29+i]));
              report.worst=Math.max(report.worst,error);
              report.positions++;
            }
            if (!report.rendered && ghost.mesh) {
              // A tie fades the overlapping car completely. Exercise the
              // renderer once at full opacity without changing its pose.
              ghost.data[160]=1;
              renderer.render=()=>{renderer.testDraw(1);renderer.render=()=>{};report.rendered=true;};
            }
          }
          n++;
        };
      },10);
    });
    await page.goto(origin+'/?vsync=0');
    await page.setInputFiles('#romInput',path.resolve(rom));
    await phase('attract');
    await page.locator('#start').click();
    await phase('title');
    await page.keyboard.press('Enter');
    await phase('menu');
    for(let i=0;i<4;i++) await page.keyboard.press('ArrowRight');
    await page.locator('#menu .row:has-text("Ghost Battle")').click();
    await phase('ghost-menu');
    const run=JSON.parse(require('node:fs').readFileSync(srr,'utf8').slice(70));
    for(const i of [[4,0,2,1,3].indexOf(run.course),[4,6,5,7].indexOf(run.car),run.gear])
      await page.locator('#ghostBattle .gb-choice button').nth(i).click();
    await page.locator('#gbRecord').waitFor();
    await shot('empty');
    await page.setInputFiles('#ghostBattle input',path.resolve(srr));
    await page.locator('#gbStart').waitFor();
    const filters=page.locator('#ghostBattle select');
    for(const [i,value] of [run.car===4?6:4,1-run.gear].entries()){
      await filters.nth(i).selectOption(String(value));
      assert.equal(await page.locator('#gbStart').count(),0);
      await filters.nth(i).selectOption('');
      await page.locator('#gbStart').waitFor();
    }
    const sort=page.locator('#gbSort'), initial=await sort.textContent();
    await sort.click();
    assert.notEqual(await sort.textContent(),initial);
    await page.keyboard.press('Enter');
    assert.equal(await sort.textContent(),initial);
    await shot('selection');
    await page.locator('#gbStart').click();
    await phase('ghost-result');
    await shot('result');
    const result=await page.evaluate(async()=>{
      const r=ScudRedux.ghost.record;
      return {...window.ghostTest,after:ScudReduxProfiles.stats(ScudReduxProfiles.id),
        files:(await ScudReplayStorage.list()).items.length,car:r.car,ticks:r.ticks,splits:r.splits};
    });
    console.log('Ghost comparison',result);
    assert.deepEqual(errors,[]);
    assert.equal(result.message,null);
    assert.equal(result.files,1);
    assert.equal(result.mismatches,0);
    assert(result.checks>0);
    assert.deepEqual(result.before,result.after);
    assert.deepEqual(result.clock,{raceTicks:result.ticks,lapTicks:result.splits});
    if (result.car>=4 && result.positions) {
      assert(result.rendered);
      assert(result.worst<.015,'Projected GT position diverged by more than 15 mm');
    }
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
