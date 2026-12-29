'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createEnv } = require('./harness');
const Paint = require('../src/overlay/paint-utils');
const { createCardMask, patchCardShader } = require('../src/card-paint');
const { patch } = require('../src/menu-patch');
const garage = fs.readFileSync(path.join(__dirname, '..', 'src', 'overlay', 'garage.js'), 'utf8');
const inject = fs.readFileSync(path.join(__dirname, '..', 'src', 'overlay', 'ap-inject.js'), 'utf8');
const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
const editor = fs.readFileSync(path.join(__dirname, '..', 'src', 'overlay', 'gt-studio.js'), 'utf8');
assert.doesNotMatch(editor, /type="color"/, 'GT Studio must work without a native dialog');
assert.match(inject, /'garage.js', 'studio-renderer.js', 'gt-studio.js'/);
const paintLoaderOrder = inject.indexOf("'paint-utils.js'");
const gameLoaderOrder = inject.indexOf("'ap-game.js'");
const garageLoaderOrder = inject.indexOf("'garage.js'");
assert(paintLoaderOrder >= 0 && paintLoaderOrder < gameLoaderOrder && gameLoaderOrder < garageLoaderOrder,
  'the paint studio must load after its paint utilities and Archipelago game dependencies');
assert.doesNotMatch(main, /<script defer src="\/ap\/garage\.js"><\/script>/,
  'garage.js must not race the dynamically loaded paint utilities as a deferred script');
assert.match(garage, /if \(!Paint\) \{[\s\S]*?return;/,
  'a missing paint dependency must not throw an exception that aborts garage initialization');
assert.match(garage, /paintColors\[id\]\[channel\]/, 'each car should retain separate paint values per channel');
assert.match(garage, /key\(id, channel\)/, 'primary and secondary paint should persist independently per vehicle');
// A failed multi-channel edit must not damage the previous livery or move
// selection to the target of an imported code.
{
  const {g,load,store}=createEnv();
  load('paint-utils.js');
  load('garage.js');
  const studio=g.ScudAP.garage;
  const original='SRP1-0-000000-111111-WFFEEDD';
  assert(studio.applyCode(original));
  const saved=new Map(store);
  const oldDesign=studio.design(0);
  const colors=new Float32Array(32);
  studio.cardPaint(colors,0);
  studio.select(1);
  const storage=g.localStorage, set=storage.setItem;
  let failureInjected=false;
  storage.setItem=(k,v)=>{
    if (k==='scudap.paint.0.secondary') {
      assert.equal(store.get('scudap.paint.0.primary'),'#ff0000');
      assert(!store.has('scudap.paint.0.rims'));
      failureInjected=true;
      throw new DOMException('Storage is full','QuotaExceededError');
    }
    set(k,v);
  };
  const incoming='SRP1-0-FF0000-00FF00-M';
  assert.strictEqual(studio.applyCode(incoming),false);
  assert(failureInjected);
  assert.deepStrictEqual(store,saved);
  assert.deepStrictEqual(studio.design(0),oldDesign);
  assert.equal(studio.current,1);
  const after=new Float32Array(32);
  studio.cardPaint(after,0);
  assert.deepStrictEqual(after,colors);
  storage.setItem=set;
  load('garage.js');
  assert.equal(g.ScudAP.garage.currentCode(),original);
  assert(g.ScudAP.garage.applyCode(incoming));
  assert.equal(g.ScudAP.garage.currentCode(),incoming);
}
// Exercise the same garage operations as GT Studio and the WebGPU renderer.
function testCar(instances, car, selection, race) {
  const { g, load, store } = createEnv();
  load('paint-utils.js');
  let encodes = 0;
  const encode = g.ScudAPPaint.encodeTarget;
  g.ScudAPPaint.encodeTarget = (...args) => { encodes++; return encode(...args); };
  load('garage.js');
  const { panels, carSelect, cardPaint } = g.ScudAP.garage;
  const packet = new Uint32Array(44);
  packet[1] = 1500; // minimum CPU vertex count for showroom capture
  packet[32] = instances;
  packet[33] = packet[1] * 80;
  const ram = 0x40000;
  g.ScudAP.engine.ram = ram;
  const heap = new Uint8Array(ram + 0x180338);
  heap[ram + 0x104004] = 17;
  for (const step of [0, 2, 3, 4, 5, 7]) {
    heap[ram + 0x180337] = step;
    assert.equal(carSelect(heap), step === 3 || step === 4);
  }
  heap[ram + 0x180337] = 3;
  heap[ram + 0x104004] = 21;
  assert.equal(carSelect(heap), false, 'ignore the menu cursor in races');

  // The card order differs from carCursor. Check the actual uniform data,
  // including stale overrides from the previous draw and black vs disabled.
  const uniforms = new Float32Array(68).fill(-1);
  function checkCards(expected) {
    assert.equal(cardPaint(uniforms, 36), expected.length > 0);
    assert(uniforms.subarray(0, 36).every(v => v === -1));
    const slots = [];
    for (let i = 36; i < 68; i += 4) {
      if (uniforms[i+3] === 0) continue;
      assert.equal(uniforms[i+3], 1);
      const rgb = uniforms.slice(i, i+3).reduce((n, c) => n * 256 + Math.round(c * 255), 0);
      slots.push([(i - 36) / 4, rgb]);
    }
    assert.deepEqual(slots, expected);
  }
  const firstSlot = [0, 4, 2, 6];
  const slot = firstSlot[car];
  checkCards([]);
  const matrix = new Float32Array(heap.buffer, packet[33] + (instances === 9 ? 80 : 0), 20);
  matrix.set([1,0,0, 0,1,0, 0,0,1, 0,-1.64,-6]);
  const scene = new Uint32Array(heap.buffer, 0, packet[1] * 20);
  const floats = new Float32Array(heap.buffer);
  function triangle(index, texture, flags = 0x700531, rgba = 0xffffffff) {
    for (let i = index * 60; i < (index + 1) * 60; i += 20) {
      floats.set([i / 20000, -1, -6, 0, 1, 0], i);
      scene[i+8] = rgba;
      scene[i+9] = texture;
      scene[i+10] = flags;
      scene[i+19] = 0x35;
    }
  }
  function populate(primary, secondary) {
    // Even the contrasting stripes have a white tint in the vertex stream.
    triangle(0, primary);
    triangle(1, secondary);
    triangle(2, Math.min(primary, secondary) + 0x100); // glass
    triangle(3, primary, 0x700531, 0x80ffffff);
    triangle(4, secondary, 0x700531 | 2);   // alpha-test
    triangle(5, primary, 0x700531 | 64);    // luminous
    triangle(6, secondary, 0x700531 | 512); // texture alpha
    triangle(7, primary, 0x700531 | 0x800000); // secret sheet
    triangle(8, secondary, 0x700530); // not textured
    triangle(9, primary, 0x700431);   // not specular
    triangle(10, 0x304e0);           // unrelated texture
  }
  function checkUpload(data, primary, secondary) {
    assert(data);
    assert.equal(data.length, scene.length);
    for (const [index, color] of [primary, secondary].entries()) {
      for (const corner of [0, 20, 40]) {
        const i = index * 60 + corner;
        const flag = color === null ? 0 : index ? 0x40000000 : 0x80000000;
        assert.equal((data[i+10] & 0xc0000000) >>> 0, flag);
        const dark = [null, 1, 1, 0][car]; // factory blue uses a darker reflection map
        assert.equal(!!(data[i+10] & 0x20000000), color !== null && dark === index);
        assert.equal(data[i+10] & 0x1fffffff, scene[i+10]);
        assert.equal(data[i+19], color === null ? 0x35 : color * 256 + 0x35);
        assert.equal(scene[i+19], 0x35, 'never overwrite the shared engine heap');
        assert.equal(scene[i+10], 0x700531);
      }
    }
    assert(data.subarray(120).every((v, i) => v === scene[120 + i]), 'only the body maps are painted');
  }
  const draw = () => panels(heap, packet);
  const studio = g.ScudAP.garage;
  studio.select(car);
  const choose = (channel, value) => studio.commit(studio.current, {...studio.design(studio.current), [channel]: value});
  const reset = () => studio.commit(car, {});
  // Details stay on the 3D model. Only body colors affect the arcade photos.
  studio.commit(car,{number:'64',rims:'#00ff00',glass:'#00ffff',decal1:'#112233'});
  checkCards([]);
  choose('secondary','#FF2277');
  checkCards([[slot + 1,0xFF2277]]);
  const savedCode=studio.currentCode();
  studio.linkedPaint=false;
  assert.equal(cardPaint(uniforms,36),false);
  assert.equal(draw(),undefined);
  assert.equal(studio.currentCode(),savedCode);
  delete studio.linkedPaint;
  g.ScudReduxRace={paintEnabled:()=>false};
  assert.equal(cardPaint(uniforms,36),false);
  delete g.ScudReduxRace;
  checkCards([[slot + 1,0xFF2277]]);
  reset();
  checkCards([]);
  function checkFactoryFinish() {
    for (const finish of ['matte','metallic']) {
      studio.commit(car,{finish});
      const code = studio.currentCode();
      assert.equal(code,'SRP1-'+car+'-STOCK-STOCK-'+(finish==='matte'?'M':'G'));
      reset();
      assert(studio.applyCode(code));
      const data = draw();
      for (const offset of [0,20,40,60,80,100]) {
        assert.equal((data[offset+10] & 0xc0000000) >>> 0,0xc0000000);
        assert.equal(data[offset+10] & 0x18000000,finish==='matte'?0x10000000:0x08000000);
        assert.equal(data[offset+10] & 256,finish==='matte'?0:256);
        assert.equal(data[offset+19],scene[offset+19]);
      }
      assert.deepEqual(data.subarray(120),scene.subarray(120));
      checkCards([]);
      choose('primary','#000000');
      const mixed=draw();
      assert.equal((mixed[10]&0xc0000000)>>>0,0x80000000);
      assert.equal((mixed[70]&0xc0000000)>>>0,0xc0000000);
    }
    reset();
    assert.equal(draw(),undefined);
  }
  populate(...selection);
  checkFactoryFinish();
  packet[1]--;
  assert.equal(draw(), undefined, 'ignore incomplete triangles');
  packet[1]++;
  assert.equal(draw(), undefined, 'use the original buffer for factory paint');
  assert.equal(studio.current, car);
  choose('primary', '#A1B2C3');
  const first = draw();
  checkUpload(first, 0xA1B2C3, null);
  checkCards([[slot, 0xA1B2C3]]);
  reset();
  choose('secondary', '#000000');
  checkUpload(draw(), null, 0);
  checkCards([[slot + 1, 0]]);
  choose('primary', '#A1B2C3');
  checkUpload(draw(), 0xA1B2C3, 0);
  checkCards([[slot, 0xA1B2C3], [slot + 1, 0]]);
  assert.strictEqual(draw().buffer, first.buffer, 'reuse scratch memory across frames');
  assert.equal(store.get('scudap.paint.' + car + '.primary'), '#A1B2C3');
  assert.equal(store.get('scudap.paint.' + car + '.secondary'), '#000000');

  packet[32] = 2000;
  populate(...race);
  heap[ram + 0x104f47] = car + 4;
  heap[ram + 0x104004] = 17;
  for (const step of [8,9]) {
    heap[ram + 0x180337] = step;
    assert.equal(carSelect(heap), 2 + [0,2,1,3].indexOf(car));
  }
  heap[ram + 0x104004] = 21;
  checkFactoryFinish();
  studio.commit(car,{primary:'#A1B2C3',secondary:'#000000'});
  const encodesAtSelection=encodes;
  for (const phase of [19, 21, 22, 23, 24, 25, 26, 27]) {
    heap[ram + 0x104004] = phase;
    checkUpload(draw(), 0xA1B2C3, 0);
  }
  assert.equal(encodes, encodesAtSelection, 'reuse the selected color targets during the race');
  heap[ram + 0x104004] = 17;
  assert.equal(draw(), undefined);
  heap[ram + 0x104004] = 21;
  for (const other of [8, 4 + (car + 1) % 4]) {
    heap[ram + 0x104f47] = other;
    assert.equal(draw(), undefined, 'do not apply this paint to another vehicle');
  }
  heap[ram + 0x104f47] = car + 4;
  g.ScudAP.engine.ram = 0;
  assert.equal(draw(), undefined);
  g.ScudAP.engine.ram = ram;
  // Cosmetics work during a connected session with an empty inventory.
  g.ScudAP.client = { isConnected: true, slotData: {} };
  g.ScudAP.game = { has: () => false };
  checkUpload(draw(), 0xA1B2C3, 0);
  checkCards([[slot, 0xA1B2C3], [slot + 1, 0]]);
  choose('secondary', '#2366E8');
  checkUpload(draw(), 0xA1B2C3, 0x2366E8);
  choose('primary', '#012345');
  checkUpload(draw(), 0x012345, 0x2366E8);
  store.set('scudap.paint.' + car + '.primary', '#A1B2C3');
  store.set('scudap.paint.' + car + '.secondary', '#000000');
  g.ScudAP.refreshGarage();
  checkUpload(draw(), 0xA1B2C3, 0);
  const otherCar = (car + 1) % 4;
  studio.select(otherCar);
  choose('secondary', '#0180FF');
  checkUpload(draw(), 0xA1B2C3, 0); // the studio selection is independent of the driver
  studio.select(car);
  reset();
  assert.equal(draw(), undefined, 'factory reset restores the original scene');
  checkCards([[firstSlot[otherCar] + 1, 0x0180FF]]);
  assert.deepEqual([...store], [['scudap.paint.' + otherCar + '.secondary', '#0180FF']]);
  const numberKey = 'scudap.paint.' + car + '.number';
  assert(!choose('number','x7'));
  assert(!store.has(numberKey));
  choose('number','07');
  const saved = 'SRP1-' + car + '-STOCK-STOCK-N07';
  assert.equal(studio.currentCode(), saved);
  for (let slot=1;slot<=5;slot++) assert.equal(studio.preset(slot,true),saved);
  assert.throws(()=>studio.preset(6,true));
  studio.select(otherCar);
  assert.equal(studio.preset(1),null);
  studio.select(car);
  choose('number','');
  assert(!store.has(numberKey));
  assert(studio.applyCode(studio.preset(5)));
  assert.equal(studio.design(car).number,'07');
  assert.equal(studio.preset(5,false),null);
  assert.equal(studio.preset(4),saved);
  assert(studio.applyCode('SRP1-' + car + '-STOCK-STOCK'));
  assert.equal(studio.design(car).number,'', 'old codes restore the stock number');
  assert(!store.has(numberKey));
  store.set(numberKey, '00');
  store.set('scudap.paint.' + car + '.rims', '#00aaff');
  store.set('scudap.paint.' + car + '.finish', 'matte');
  g.ScudAP.refreshGarage();
  assert.equal(studio.currentCode(), 'SRP1-' + car + '-STOCK-STOCK-M-W00AAFF-N00');
  reset();
  assert.equal(studio.currentCode(), 'SRP1-' + car + '-STOCK-STOCK');
  assert(!store.has(numberKey));
}
// Expected [primary, secondary] map pairs observed with the pinned game.
// The Ferrari has its yellow primary in the second slot in both scenes.
testCar(8, 0, [0x4800400, 0x4800480], [0x4a00400, 0x4a00480]);
testCar(9, 1, [0x4880400, 0x4880480], [0x4a00400, 0x4a00480]);
testCar(8, 2, [0x4800680, 0x4800600], [0x4a00480, 0x4a00400]);
testCar(9, 3, [0x4880600, 0x4880680], [0x4a00400, 0x4a00480]);
console.log('ok: all four GT paint pairs, showroom, preset slots, race, unrestricted colors and factory reset');

assert.equal(Paint.encodeTarget(0x12345678, '#A1B2C3'), 0xA1B2C378);
assert.equal(Paint.encodeTarget(0xFFFFFF05, '#010203'), 0x01020305);
assert.throws(() => Paint.encodeTarget(0, '#12345'), /six-digit HEX/);

const shader = 'fn fs() {\n  var c = t * col;\n  return c;\n}';
const patched = Paint.patchPaintShader(shader);
assert(patched.includes('i.micro >> 8u'));
assert(patched.includes('flags & 0xC0000000u'));
assert(patched.includes('painted * col.rgb, c.a'));
assert.equal(patched.split('var c = t * col;').length, 2);
assert.throws(() => Paint.patchPaintShader('var c = t * col; var c = t * col;'), /exactly one/);
const mask = createCardMask();
assert.equal(mask.length, 496 * 110);
const at = (card, x, y) => mask[y * 496 + 16 + card * 118 + x];
for (let card = 0; card < 4; card++) {
  assert.equal(at(card, 55, 60), card + 1, 'hood');
  assert.equal(at(card, 55, 43), 0, 'windscreen');
  assert.equal(at(card, 45, 15), 0, 'background');
  assert.equal(at(card, 0, 55), 0, 'border');
}
assert.equal(at(0, 37, 70), 5, 'Porsche stripe');
assert.equal(at(0, 66, 74), 0, 'headlight');
assert.equal(at(3, 37, 74), 0, 'Gulf roundel');
assert.throws(() => patchCardShader(''), /Unsupported compose/);
console.log('ok: GT card regions and paint uniforms');

const pinnedShader = path.join(__dirname, '..', 'game', 'shaders', 'r3d.wgsl');
if (fs.existsSync(pinnedShader)) {
  const compose = fs.readFileSync(path.join(path.dirname(pinnedShader), 'compose.wgsl'), 'utf8');
  const composed = patchCardShader(compose);
  assert(composed.includes('front = paint_card(hq, front_s)'));
  assert.throws(() => patchCardShader(composed), /Unsupported compose/);
  const renderer = patch('webgpu-renderer.js', fs.readFileSync(path.join(__dirname, '..', 'game', 'webgpu-renderer.js'), 'utf8'));
  // Count the original fields rather than assuming that the renderer's
  // oversized backing array ends exactly where the shader's fields end.
  const fields = compose.match(/struct Compose \{([^}]+)\}/)[1];
  const offset = [...fields.matchAll(/vec([24])<f32>/g)].reduce((n, match) => n + Number(match[1]), 0);
  assert(renderer.includes('cardPaint(cu, ' + offset + ')'));
  assert(renderer.includes('this.composeUniform = device.createBuffer({ size: ' + (offset + 32) * 4 + ','));
  const realSource = fs.readFileSync(pinnedShader, 'utf8');
  const realPatched = Paint.patchPaintShader(realSource);
  assert(realPatched.includes('let plate = instances[origin + 19u];'));
  assert(realPatched.includes('font[index*8u + u32(cell.y/2)]'));
  assert(realPatched.includes('uv.y >= top && uv.y < bottom'));
  assert(realPatched.includes('mix(paper, pigment, ink), t.a'));
  assert(realPatched.includes('let packed_paint = i.micro >> 8u;'),
    'the pinned game shader receives the texture-aware paint branch');
  assert.equal(realPatched.split('var c = t * col;').length, 2,
    'the pinned shader has exactly one paint insertion point');
  console.log('ok: pinned game shader paint patch');
} else {
  console.log('skipped: pinned game shader not fetched (run npm run fetch-game)');
}

for (let id = 0; id < 4; id++) {
  const paint = {primary:'#000000', secondary:null, finish:'standard'};
  assert.deepStrictEqual(Paint.parsePaintCode(Paint.paintCode(id, paint)), {id, ...paint});
}
assert.strictEqual(Paint.parsePaintCode('SRP1-4-FFFFFF-STOCK'), null);
assert.strictEqual(Paint.parsePaintCode('SRP1-0-FFFFFF-STOCK<script>'), null);

for (const finish of ['matte', 'metallic']) {
  const paint = {primary:'#facade', secondary:'#000000', finish};
  assert.deepStrictEqual(Paint.parsePaintCode(Paint.paintCode(1,paint)), {id:1,...paint});
  assert.notEqual(Paint.panelFlags(1,Paint.PRIMARY,finish),Paint.panelFlags(1,Paint.PRIMARY));
}

// Match the player's axle layout without assuming a fixed instance index.
for (const [id, base, front, rear] of [[0,30,1.06,1.29],[1,48,1.22,1.22],[2,29,1.16,1.40],[3,42,1.14,1.59]]) {
  const words = new Uint32Array(20*60);
  const f = new Float32Array(words.buffer);
  const b = 43*20;
  f[b] = f[b+4] = f[b+8] = 1;
  words[b+96] = base;
  for (let i=0; i<4; i++) {
    f[b+89+20*i] = i%2 ? .72 : -.72;
    f[b+91+20*i] = i<2 ? -front : rear;
  }
  assert.equal(Paint.vehicleBase(words, id), b);
  // Goal and results insert another body instance before the wheels.
  const result=words.slice();
  result.copyWithin(b+100,b+80,b+160);
  result.fill(0,b+80,b+100);
  result[b+116]=id===1?44:base;
  const layout={};
  assert.equal(Paint.vehicleBase(result,id,layout),b);
  assert.equal(layout.bodyCount,5);
  assert.equal(Paint.vehicleBase(result.subarray(0,b+179),id),-1);
  const env=createEnv();
  env.load('paint-utils.js'); env.load('garage.js');
  const styled=env.g.ScudAP.garage.style(result,b,
    {rims:'#00ff00',number:'64',decal4:'#eeaaaa'},id,layout.bodyCount);
  assert.equal(styled.length,180);
  assert.equal(styled[19]&255,64);
  assert.equal(styled[39],id>=2?0x01d62922:0x01171922);
  assert.equal(styled[98],0xb8000000);
  assert.equal(styled[99],0x01eeaaaa);
  for(let i=5;i<9;i++) assert.equal(styled[20*i+18],0xa700ff00);
  for (const bodies of [4,5]) {
    const plate=paint=>env.g.ScudAP.garage.style(result,b,paint,id,bodies)[39];
    assert.equal(plate({number:'00',ink:'#000000'}),0x01000000);
    assert.equal(plate({number:'00',paper:'#112233'}),id>=2?0x01d62922:0x01171922);
    assert.equal(plate({paper:'#112233'}),0);
    const wheels=env.g.ScudAP.garage.style(result,b,
      {rims:'#000000',rearRims:'#55aaff',sidewall:'#120034',tread:'#161616',decal4:'#eeaaaa'},id,bodies);
    const colors=[0xc1000000,0xc355aaff,0xc5120034,0xc7161616];
    colors.forEach((value,i)=>assert.equal(wheels[(bodies+i)*20+18],value));
    assert.equal(wheels[99],0x01eeaaaa);
  }
  assert.equal(result[b+178],0);
  // Four drivers can pick the same GT. Reopen each garage from profile
  // storage and inspect the renderer uploads, including the finish layout.
  const {createProfiles}=require('../src/overlay/redux-profiles');
  const profiles=createProfiles(env.g.localStorage,require('node:crypto').randomUUID);
  for(let i=1;i<4;i++) profiles.create('Seat '+(i+1));
  const seats=profiles.list().map((profile,i)=>{
    const seat={paint:true,ram:16};
    const open=()=>env.g.ScudAP.createSplitGarage(profiles.storageFor(profile.id),seat);
    const garage=open();
    const primary=['#112233','#224466','#336699','#4488cc'][i];
    const ink=[null,'#000000','#55ff00','#ffffff'][i];
    assert(garage.commit(id,{primary,number:'0'+i,ink,rims:primary,rearRims:'#00ff00',
      sidewall:'#232323',tread:'#151515',decal0:primary}));
    return {seat,open,primary,ink};
  });
  assert.equal(seats.length,4);
  for(const [i,{seat,open,primary,ink}] of seats.entries()){
    const garage=open();
    assert.equal(garage.design(id).primary,primary);
    const heap=new Uint8Array(0x110000), packet=new Uint32Array(44);
    heap[seat.ram+0x104f47]=4+id;
    packet[1]=3; packet[2]=8192; packet[32]=60; packet[33]=0;
    for(const phase of [21,22,23]){
      heap[seat.ram+0x104004]=phase;
      new Uint32Array(heap.buffer).set(phase===21?words:result);
      for(const enabled of [true,false,true]){
        seat.paint=enabled;
        let uploads=0;
        garage.panels(heap,packet);
        garage.styleInstances(heap,packet,{writeBuffer(buffer,offset,data){
          uploads++;
          assert.equal(offset,b*4);
          assert.equal(data[19]&255,i);
          assert.equal(data[39],ink?0x1000000+parseInt(ink.slice(1),16):id>=2?0x1d62922:0x1171922);
          assert.equal(data[18]&0xffffff,parseInt(primary.slice(1),16));
          const wheels=[parseInt(primary.slice(1),16),0x00ff00,0x232323,0x151515];
          wheels.forEach((rgb,j)=>assert.equal(data[((phase===21?4:5)+j)*20+18]&0xffffff,rgb));
        }});
        assert.equal(uploads,Number(enabled));
      }
    }
  }
  f[b+89] = 0;
  assert.equal(Paint.vehicleBase(words, id), -1);
  const style = {primary:null,secondary:'#012345',finish:'metallic',rims:'#000000'};
  assert.deepStrictEqual(Paint.parsePaintCode(Paint.paintCode(id,style)), {id, ...style});
}
assert.equal(Paint.parsePaintCode('SRP1-0-STOCK-STOCK-Wxyz'), null);

for (const number of ['00', '07', '19', '85', '99']) {
  const style = {primary:'#123456', secondary:'#abcde0', finish:'metallic', rims:'#000000', number};
  const code = Paint.paintCode(2, style);
  assert.equal(code, 'SRP1-2-123456-ABCDE0-G-W000000-N' + number);
  assert.deepStrictEqual(Paint.parsePaintCode(code), {id:2, ...style});
}
for (const invalid of ['100', '1', '-1', 'AB', '00-N01']) {
  assert.equal(Paint.parsePaintCode('SRP1-0-STOCK-STOCK-N' + invalid), null);
}
assert.equal(new Set(Paint.digits.map(rows => rows.join(','))).size, 10);
for (const rows of Paint.digits) {
  assert.equal(rows.length, 16);
  assert(rows.every(row => Number.isInteger(row) && row > 0 && row <= 0xfff));
}

// Exercise the settings import path, including validation before storage writes.
async function testPaintBackup() {
  const { g, load, store } = createEnv();
  const controls = new Map();
  function control(id) {
    if (!controls.has(id)) controls.set(id, {
      style: {}, appendChild() {}, querySelector:control,
      addEventListener(event, fn) { this[event] = fn; },
    });
    return controls.get(id);
  }
  g.ScudAP.game = {};
  g.document = {getElementById:() => ({shadowRoot:control('root')}), createElement:control};
  load('paint-utils.js');
  load('settings-backup.js');
  const file = control('#backupFile');
  async function restore(preferences) {
    const data = JSON.stringify({schema:1, application:'ScudRaceAP', preferences});
    file.files = [{size:data.length, text:async () => data}];
    await file.change();
    return control('#backupStatus').textContent;
  }
  const design = {
    'scudap.paint.3.number':'07', 'scudap.paint.3.rims':'#123456',
    'scudap.paint.3.finish':'metallic', 'scudap.gtPreset.3.5':'SRP1-3-STOCK-STOCK-G-W123456-N07',
  };
  for (const invalid of [
    {'scudap.paint.3.number':'123'}, {'scudap.paint.3.finish':'invalid'},
    {'scudap.paint.3.rims':'#555'}, {'scudap.gtPreset.3.5':'SRP1-2-STOCK-STOCK-N07'},
  ]) {
    assert.match(await restore({...design, ...invalid}), /Import failed/);
    assert.equal(store.size, 0, 'invalid backup must not be applied in part');
  }
  assert.match(await restore(design), /Settings restored/);
  assert.deepStrictEqual(Object.fromEntries(store), design);
}
testPaintBackup().then(() => console.log('all paint customization tests passed'))
  .catch(error => { console.error(error); process.exitCode = 1; });

for (let id=0; id<4; id++) {
  const keys=Paint.details(id);
  const design={frost:'100',primary:'#abcdef',secondary:'#abcdef',rims:'#000000',number:'00',finish:'metallic'};
  for(const k of keys) design[k]='#000000';
  const code=Paint.paintCode(id,design);
  assert(code.length<=Paint.codeLimit);
  assert.deepEqual(Paint.parsePaintCode(code),{id,...design});
  assert.strictEqual(Paint.parsePaintCode(code+'0000000'),null);
  assert.strictEqual(Paint.parsePaintCode(code+'F000000'),null);
}
for (const showroom of [true,false]) {
  const base=showroom?Paint.SHOWROOM_BASES[1]:Paint.RACE_BASE;
  assert.equal(Paint.panelRole(1,showroom,base+128,0x700031,0xffffffff),Paint.SECONDARY);
  assert.equal(Paint.panelRole(1,showroom,base+128,0x700031,0x80ffffff),0);
  assert.equal(Paint.panelRole(1,showroom,base,0x700031,0xffffffff),0);
}

{
  const { g, load } = createEnv();
  load('paint-utils.js'); load('garage.js');
  const garage=g.ScudAP.garage, raw=new Uint32Array(160);
  const custom={frost:'80',glass:'#0088ff',ink:'#000000',paper:'#ffcc00',decal0:'#010203',decal7:'#112233'};
  assert(garage.commit(2,custom));
  const saved=garage.preset(1,true);
  assert.equal(Paint.parsePaintCode(saved).frost,'80');
  assert.equal(Paint.parsePaintCode(saved.replace('-F80','-F101')),null);
  assert.equal(Paint.panelRole(0,true,Paint.SHOWROOM_BASES[0],0x700031,0xffffffff),Paint.PRIMARY);
  assert.equal(garage.style(raw,0,{primary:'#123456'},2)[79],0x1123456);
  assert.equal(Paint.parsePaintCode(saved).decal7,custom.decal7);
  const styled=garage.style(raw,0,garage.design(2),2);
  assert.equal(styled[19],0xa80002ff); // preserve the factory number
  assert.equal(styled[39],0x1000000); // black is distinct from stock
  assert.equal(styled[59],0x1ffcc00);
  assert.equal(styled[18],0xb1010203);
  assert.equal(styled[159],0x1112233);
  assert(raw.every(x=>x===0));
  assert(garage.style(raw,0,{},2).every(x=>x===0));
  const pane=new Uint32Array(60);
  pane[8]=0x80ffffff; pane[9]=Paint.SHOWROOM_BASES[2]+256; pane[10]=0x700531;
  const target={primary:null,secondary:null,glass:Paint.encodeTarget(0,custom.glass)};
  assert.equal(garage.tint(pane,2,true,target)[19],target.glass);
  assert.equal((garage.tint(pane,2,true,target)[10]&Paint.FLAG_MASK)>>>0,0x98000000);
  assert.equal(garage.tint(pane,2,true,{...target,frost:100})[8]>>>24,254);
  assert.equal(pane[8]>>>24,128);
  pane[8]=0x68ffffff;
  assert(!garage.tint(pane,2,true,target),'Ferrari headlamp lens');
  const body=new Uint32Array(160), t=new Float32Array(body.buffer);
  t[0]=t[4]=t[8]=1; body[96]=42;
  for (let i=0;i<4;i++) {
    t[89+i*20]=i%2?.72:-.72;
    t[91+i*20]=i<2?-1.14:1.59;
  }
  pane[9]=Paint.SHOWROOM_BASES[3]+256;
  const coords=new Float32Array(pane.buffer);
  coords[2]=-1.6;
  assert(!garage.tint(pane,3,true,target,'standard',body),'McLaren headlamp lens');
  coords[2]=-.6;
  assert.equal(garage.tint(pane,3,true,target,'standard',body)[19],target.glass);
  pane[9]=Paint.SHOWROOM_BASES[2]+256;
  pane[8]=0xffffffff;
  assert(!garage.tint(pane,2,true,target));
}
