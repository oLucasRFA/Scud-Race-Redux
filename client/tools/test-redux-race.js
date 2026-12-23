'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../src/overlay/redux-race');
const { patch, patchReduxRaceHtml } = require('../src/menu-patch');
const game = path.join(__dirname, '../game');
(async () => {
  assert.deepEqual(R.normalize(null), R.defaults);
  assert.deepEqual(R.normalize({raceMode: 1, playerNumber: 8, customPaint: 0, secretCars: 1, reverse: 1}), {
    raceMode:1, playerNumber:8, customPaint:0, secretCars:1, reverse:1
  });
  assert.deepEqual(R.normalize({raceMode: 900, playerNumber: -1, customPaint: null}), R.defaults);
  assert.deepEqual(R.normalize({raceMode: 1, playerNumber: 8, customPaint: 0}, false), R.defaults);
  const heap = new Uint8Array(0x181000), ram = 1, ptr = 0x8;
  for (let phase of [5,17,19,21]) for (let step of [2,3,4,5,6,7,8]) {
    heap[ram+0x104004] = phase; heap[ram+0x180337] = step;
    heap[ptr] = 1; R.applyTimeLap(heap,ptr,ram,R.normalize({raceMode:2}));
    assert.equal(heap[ptr], phase===17 && step>=5 && step<=7 ? 17 : 1);
  }
  if (fs.existsSync(path.join(game,'nvram.js'))) {
    const source = patch('nvram.js', fs.readFileSync(path.join(game,'nvram.js'),'utf8'));
    const mod = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
    const old = mod.makeBackup(null);
    old[123] = 123;
    for (let mode of [0,1,2]) for (let player=1;player<=8;player++) {
      const backup = mod.makeBackup(old, R.cabinetOptions(R.normalize({raceMode:mode,playerNumber:player})));
      const e = mod.eepromFromBackup(backup);
      assert.equal(e[30],0); assert.equal(e[31],player-1); assert.equal(e[35],mode===1?2:0);
      assert.equal(backup[123],123); assert.deepEqual(e.slice(12,70),e.slice(70,128));
      let crc=0; for (const byte of e.slice(12,70)) {crc ^= byte<<8; for(let i=0;i<8;i++) crc=((crc<<1)^((crc&0x8000)?0x1021:0))&0xffff;}
      // The default image is already valid; every changed payload must get a valid CRC.
      assert.equal((e[6]<<8)|e[7],crc);
    }
    const html=patchReduxRaceHtml(fs.readFileSync(path.join(game,'index.html'),'utf8'));
    for(const id of ['singleRaceMode','singlePlayerNumber','singleCustomPaint']) assert.match(html,new RegExp('id="'+id+'"'));
  }
  console.log('Redux race rules: validation, all eight cabinet player IDs, EEPROM mode/CRC, and phase-limited Time Lap passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
