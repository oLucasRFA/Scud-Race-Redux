'use strict';
// The RAM-pointer patch must still apply to the game version pinned in game-source.json.
// Needs client/game (npm run fetch-game). Skipped locally if the game is missing; CI fetches it first.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { patchEngineWorker, NEEDLE } = require('../src/engine-patch');

const file = path.join(__dirname, '..', 'game', 'engine-worker.js');
if (!fs.existsSync(file)) {
  if (process.env.CI) { console.error('client/game is missing: run "npm run fetch-game" first'); process.exit(1); }
  console.log('skipped: client/game not found (run "npm run fetch-game" to enable this test)');
  process.exit(0);
}
const src = fs.readFileSync(file, 'utf8');
assert.strictEqual(src.split(NEEDLE).length - 1, 1, `"${NEEDLE}" must appear exactly once in the game's engine-worker.js (game version changed?)`);
const out = patchEngineWorker(src);
assert(out.includes(NEEDLE + ' __scudRamProbe();'), 'probe is called from present()');
assert(out.startsWith('\n// --- ScudRaceAP'), 'probe is declared first');
new vm.Script(out, { filename: 'engine-worker.patched.js' });   // still valid JavaScript
const { patchEngineHost, INPUT_WRITE } = require('../src/engine-patch');
const host = fs.readFileSync(path.join(__dirname, '..', 'game', 'engine-host.js'), 'utf8');
assert.equal(host.split(INPUT_WRITE).length, 2);
const patched = patchEngineHost(host);
assert(patched.includes('window.ScudAP?.game?.filterInput?.(heap, this.inputPtr)'));
assert(!out.includes('scudLocks'));
console.log('ok: pinned engine host filters input and the worker only reports RAM');

// Exercise the pinned host's actual refresh loop with a synthetic display.
assert.equal(patched.match(/this\.displayDue\(/g).length, 3);
function simulate(fps, hz, active) {
  let frame, now=0, draws=0, released=0;
  const Engine = vm.runInNewContext(patched.replace(/^import .*$/m,'').replace(/^export /gm,'')+'\nEngineHost',
    {performance:{now:()=>now},requestAnimationFrame:f=>{frame=f;}});
  const h=Object.create(Engine.prototype);
  Object.assign(h,{displayFps:fps,renderer:{interp:true,render(){draws++;}},refreshTimes:[],updateSkip(){},
    interp:true,fields:1,fixedT:null,fieldMs:17.385,oweFields:1,displayRefreshing:()=>active,yieldNow:f=>f(),vsyncDraws:0});
  h.lock=h.chooseLock(1000/hz);
  let fields=0;
  h.refreshLoop();
  for(let i=0;i<hz*2;i++) {
    now=i*1000/hz;
    h.pendingDraw=true;
    h.afterDraw=()=>released++;
    frame(now);
    fields+=h.lock.due;
    h.lock.due=0;
  }
  if(active) assert.equal(fields,115); // two seconds of arcade simulation
  assert.equal(released,hz*2);
  assert.equal(draws,2*Math.min(hz,fps||hz));
  assert.equal(h.vsyncDraws,draws);
}
for(const hz of [60,120,144]) for(const fps of [30,45,60,120,0]) {
  simulate(fps,hz,true);
  simulate(fps,hz,false);
}
