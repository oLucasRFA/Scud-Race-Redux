'use strict';
const assert = require('node:assert/strict');
const { createEnv } = require('./harness');

const env = createEnv();
const { ScudAP: ap } = env.g;
ap.engine.memory = new WebAssembly.Memory({ initial: 8, maximum: 8, shared: true });
ap.engine.ram = 1024;
env.load('ap-mem.js');

const cursor = new Uint8Array(ap.engine.memory.buffer, ap.engine.ram, 1);
const allowed = [7, 1, 3];
ap.mem.setGuards([{ key: 'course', base: 'ram', off: 0, type: 'u8', allowed }]);
assert.deepEqual(allowed, [7, 1, 3], 'installing a guard does not reorder the caller list');

const guardTick = env.intervals[0];
cursor[0] = 2;
guardTick();
assert.equal(cursor[0], 3, 'advance to the next allowed cursor value');

cursor[0] = 2;
guardTick();
assert.equal(cursor[0], 1, 'move backward to the previous allowed cursor value');

cursor[0] = 8;
guardTick();
assert.equal(cursor[0], 1, 'forward movement wraps to the first allowed value');

cursor[0] = 0;
guardTick();
assert.equal(cursor[0], 7, 'backward movement wraps to the last allowed value');

const result = ap.mem.setGuards([]);
assert.equal(result.active, 0);
assert.equal(result.hits, 4);
console.log('Memory cursor guard tests passed');
