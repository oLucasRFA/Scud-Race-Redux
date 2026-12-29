'use strict';
// Shared by the Real3D renderer, GT Studio and the Archipelago team garage.
(function createGarage(profileStorage, cabinet) {
  const ScudAP = window.ScudAP || {};
  // Factory swatches only. Stock models always use the original ROM textures.
  const cars = [
    ['Porsche 911 GT2', '#ffd330', '#c92f35', '#171922'],
    ['Dodge Viper GTS-R', '#f2f0e9', '#2861a8', '#171922'],
    ['Ferrari F40', '#f5dc20', '#183f8a', '#d62922'],
    ['McLaren F1 GTR', '#174778', '#f07828', '#d62922'],
  ].map(([name, primary, secondary, ink]) => ({name, primary, secondary, ink, rims:'#bcbcbc'}));
  const Paint = window.ScudAPPaint;
  if (!Paint) {
    console.error('[ScudAP] Paint utilities did not load; GT paint studio was skipped.');
    return;
  }
  const ramAddress = () => cabinet ? cabinet.ram : ScudAP.engine?.ram;
  const paintEnabled = () => garage.linkedPaint ?? (cabinet ? cabinet.paint : window.ScudReduxRace?.paintEnabled() !== false);
  const key = (id, channel) => 'scudap.paint.' + id + '.' + channel;
  const legacyKey = id => 'scudap.paint.' + id;
  const valid = Paint.validHex;
  function storedPaint(id, channel) {
    const current = profileStorage.getItem(key(id, channel));
    if (valid(current)) return current;
    // Migrate the former single-color key without losing existing preferences.
    if (channel === 'primary') {
      const legacy = profileStorage.getItem(legacyKey(id));
      if (valid(legacy)) {
        try {
          profileStorage.setItem(key(id, channel), legacy);
          profileStorage.removeItem(legacyKey(id));
        } catch {
          // A full store can still load the old color. Retry on a later save.
        }
        return legacy;
      }
    }
    return null;
  }
  function storedDesign(id) {
    const finish = profileStorage.getItem(key(id, 'finish'));
    const number = profileStorage.getItem(key(id, 'number'));
    return {
      finish: ['matte', 'metallic'].includes(finish) ? finish : 'standard',
      number: /^\d{2}$/.test(number) ? number : '',
      frost:profileStorage.getItem(key(id, "frost")) || null,
      ...Object.fromEntries(Paint.details(id).map(k=>[k,storedPaint(id,k)])),
      rims: storedPaint(id, 'rims'),
      primary: storedPaint(id, 'primary'),
      secondary: storedPaint(id, 'secondary'),
    };
  }
  const paintColors = cars.map((_, id) => storedDesign(id));
  let scratch = new Uint32Array(0);
  const instanceCopy = new Uint32Array(9 * 20);
  const standardCopy = instanceCopy.subarray(0,160);
  const layout = {};
  let activeModel = -1;
  function styleInstances(heap, u, queue, buffer) {
    const paint = paintColors[activeModel];
    if (!paintEnabled() || !paint || (!(activeModel===2 && paint.primary) && !paint.rearRims && !paint.tread && !paint.sidewall && !paint.rims && !paint.number && !paint.ink && !paint.paper && !Paint.decals[activeModel].some((_,i)=>paint['decal'+i])) || u[32] < 8) return;
    const words = new Uint32Array(heap.buffer, u[33], u[32]*20);
    const base = Paint.vehicleBase(words, activeModel, layout);
    if (base < 0) return;
    queue.writeBuffer(buffer, base*4, style(words, base, paint, activeModel, layout.bodyCount));
  }
  function style(words, base, paint, model=current, bodyCount=4) {
    const copy = bodyCount===4 ? standardCopy : instanceCopy;
    copy.set(words.subarray(base, base+copy.length));
    if (paint.rearRims || paint.sidewall || paint.tread) {
      const palette = [paint.rims, paint.rearRims || paint.rims, paint.sidewall, paint.tread];
      palette.forEach((hex,i)=>{
        const color = hex ? 0x01000000 | parseInt(hex.slice(1),16) : 0;
        instanceCopy[(bodyCount+i)*20+18] = ((0xc0+i*2)<<24) | color;
      });
    } else if (paint.rims) {
      const rim = 0xa7000000 | parseInt(paint.rims.slice(1), 16);
      for (let i=bodyCount; i<bodyCount+4; i++) instanceCopy[i*20+18] = rim;
    }
    // The verified player instances each reserve words 18 and 19.
    // Body tags identify the local palette origin. The last four instances are wheels.
    const pack = hex => hex ? 0x01000000 | parseInt(hex.slice(1),16) : 0;
    const trim = model===2 && paint.primary;
    if (trim || paint.number || paint.ink || paint.paper || Paint.decals[model].some((_,i)=>paint['decal'+i])) {
      for (let i=0;i<4;i++) {
        instanceCopy[i*20+18] = ((0xb0+i*2)<<24) | pack(paint['decal'+i]);
        instanceCopy[(4+i)*20+19] = pack(paint['decal'+(4+i)]);
      }
      if (bodyCount===5) instanceCopy[98] = 0xb8000000;
      instanceCopy[19] = 0xa8000000 | (model<<8) | (paint.number ? Number(paint.number) : 255);
      // Custom digits need factory pigment even when the plate background changes.
      // Leave native digits untagged so their original texture stays intact.
      instanceCopy[39] = pack(paint.ink || (paint.number && cars[model].ink));
      instanceCopy[59] = pack(paint.paper);
      instanceCopy[79] = pack(trim);
    }
    return copy;
  }
  function panels(heap, u) {
    activeModel = -1;
    if (!u[1] || u[1] % 3) return;
    const showroom = u[32] === 8 || u[32] === 9;
    let model = -1;
    if (!showroom) {
      const ram = ramAddress();
      if ((!ram && !heap.replay) || u[32] < 20) return;
      const stage = heap.replay?.phase ?? heap[ram + 0x104004];
      model = (heap.replay?.car ?? heap[ram + 0x104f47]) - 4;
      if (stage < 19 || stage > 27 || !paintColors[model]) return;
    }
    const scene = new Uint32Array(heap.buffer, u[2], u[1] * 20);
    if (showroom) {
      for (let i = 0; i < scene.length; i += 60) {
        const tex = scene[i + 9];
        const id = Paint.SHOWROOM_BASES.indexOf(tex & ~0x80);
        if (id >= 0 && Paint.panelRole(id, true, tex, scene[i + 10], scene[i + 8])) {
          model = id;
          break;
        }
      }
      if (model < 0) return;
    }

    activeModel = model;
    if (!paintEnabled()) return;
    const body = targets[model].glass !== null && model>=2 && u[32]>=8
      ? new Uint32Array(heap.buffer,u[33],u[32]*20) : null;
    return tint(scene, model, showroom, targets[model], paintColors[model].finish, body);
  }
  function tint(scene, model, showroom, {primary, secondary, glass=null, frost=0}, finish, body=null) {
    const finishStock = finish === 'matte' || finish === 'metallic';
    if (!finishStock && primary === null && secondary === null && glass === null) return;
    const primaryFlag = Paint.panelFlags(model, Paint.PRIMARY, finish);
    const secondaryFlag = Paint.panelFlags(model, Paint.SECONDARY, finish);
    const windowMap=(showroom ? Paint.SHOWROOM_BASES[model] : Paint.RACE_BASE)+0x100;
    // The F40 and F1 use window glass on their front lamp covers too.
    // Compare longitudinal position in the local frame, independent of camera.
    const base = body && glass!==null && model>=2 ? Paint.vehicleBase(body,model) : -1;
    const transform = base<0 ? null : new Float32Array(body.buffer,body.byteOffset+base*4,12);
    const points = transform && new Float32Array(scene.buffer,scene.byteOffset,scene.length);
    let copy;
    for (let i = 0; i < scene.length; i += 60) {
      const role = Paint.panelRole(model, showroom, scene[i + 9], scene[i + 10], scene[i + 8]);
      const windowPane=glass!==null && scene[i+9]===windowMap && (scene[i+8]>>>24)<255 && (scene[i+10]&0x800001)===1;
      if (!role && !windowPane) continue;
      if (windowPane && model>=2) {
        if (model===2 && (scene[i+8]>>>24)===0x68) continue;
        if (model===3) {
          if (!transform) continue;
          const z=(points[i]-transform[9])*transform[6]+(points[i+1]-transform[10])*transform[7]+
            (points[i+2]-transform[11])*transform[8];
          if (z < -1.28) continue;
        }
      }
      const target = windowPane ? glass : role === Paint.PRIMARY ? primary : secondary;
      if (target === null && !finishStock) continue; // zero is custom black
      if (!copy) {
        // writeBuffer snapshots the data. Reuse this storage on the next frame
        // and never change the engine's shared memory.
        if (scratch.length < scene.length) scratch = new Uint32Array(scene.length + 4096);
        copy = scratch.subarray(0, scene.length);
        copy.set(scene);
      }
      let marker = windowPane ? 0x98000000 : role === Paint.PRIMARY ? primaryFlag : secondaryFlag;
      // Both paint bits together request the ROM pigment, including dark maps.
      if (target === null) marker |= 0xc0000000;
      for (let k = i; k < i + 60; k += 20) {
        copy[k + 10] = (copy[k + 10] & ~Paint.FLAG_MASK) | marker;
        if (windowPane) {
          // Use a common transmission range across the four factory glass materials.
          copy[k+8]=(copy[k+8]&0xffffff) | (Math.round(140+1.14*frost)<<24);
          copy[k+10]&=~0x100;
        }
        if (target !== null) copy[k + 19] = (copy[k + 19] & 0xff) | target;
        else if (finish === 'matte') copy[k + 10] &= ~0x100; // suppress the native specular pass
      }
    }
    return copy;
  }

  // RAM phase 17 spans all three menus. Only substates 3 and 4 show
  // the four GT cards (including the blinking confirmation).
  function carSelect(heap) {
    const ram = ramAddress();
    if (!ram || heap[ram + 0x104004] !== 17) return false;
    const step = heap[ram + 0x180337];
    // Summary reuses one full-size card at a different tile origin.
    if (step === 8 || step === 9) {
      const card = cardOrder.indexOf(heap[ram + 0x104f47] - 4);
      return card < 0 ? false : 2 + card;
    }
    return step === 3 || step === 4;
  }
  const cardOrder = [0, 2, 1, 3]; // Porsche, Ferrari, Viper, McLaren
  const channels = ['primary', 'secondary'];
  const targets = cars.map(() => ({}));
  const cardColors = new Float32Array(cardOrder.length * channels.length * 4);
  let hasOverrides;
  // Prepare both renderers' inputs together, only when local preferences change.
  // Alpha enables each override independently, so black is distinct from reset.
  function updatePaint() {
    let offset = 0;
    hasOverrides = false;
    for (const id of cardOrder) {
      const glass=paintColors[id].glass;
      targets[id].frost=Number(paintColors[id].frost)||0;
      targets[id].glass=glass ? Paint.encodeTarget(0,glass) : null;
      for (const channel of channels) {
        const hex = paintColors[id][channel];
        const target = hex ? Paint.encodeTarget(0, hex) : null;
        targets[id][channel] = target;
        cardColors[offset] = (target >>> 24) / 255;
        cardColors[offset+1] = ((target >>> 16) & 255) / 255;
        cardColors[offset+2] = ((target >>> 8) & 255) / 255;
        cardColors[offset+3] = hex ? 1 : 0;
        if (hex) hasOverrides = true;
        offset += 4;
      }
    }
  }
  updatePaint();
  function cardPaint(data, offset) {
    if (!paintEnabled()) return false;
    data.set(cardColors, offset);
    return hasOverrides;
  }
  let current = 0;
  const design = id => ({...paintColors[id]});
  function select(id) {
    if (!Number.isInteger(id) || !cars[id]) throw new RangeError('Unknown car');
    current = id;
  }
  function commit(id, paint) {
    const code = Paint.paintCode(id, paint);
    const parsed = Paint.parsePaintCode(code);
    if (!parsed || (paint.number && paint.number !== parsed.number)) return false;
    const next = {};
    const writes = [];
    for (const channel of Object.keys(paintColors[id])) {
      const value = paint[channel] || (channel === 'finish' ? 'standard' : channel === 'number' ? '' : null);
      next[channel] = value;
      writes.push([key(id,channel),value && value !== 'standard' ? String(value) : null]);
    }
    writes.push([legacyKey(id),null]);
    // Web Storage commits one key at a time. Record only successful changes
    // and unwind in reverse order so quota is released before restoring keys.
    const undo = [];
    const write = (name,value) => value === null
      ? profileStorage.removeItem(name) : profileStorage.setItem(name,value);
    try {
      for (const [name,value] of writes) {
        const before = profileStorage.getItem(name);
        if (before === value) continue;
        write(name,value);
        undo.push([name,before]);
      }
    } catch {
      for (const [name,before] of undo.reverse()) {
        try { write(name,before); }
        catch { console.error('[GT Studio] Could not restore a saved paint channel.'); }
      }
      return false;
    }
    select(id);
    paintColors[id] = next;
    updatePaint();
    return true;
  }
  function applyCode(text) {
    const paint = Paint.parsePaintCode(text);
    return !!paint && commit(paint.id, paint);
  }
  const currentCode = () => Paint.paintCode(current, paintColors[current]);
  function preset(slot, save) {
    if (!Number.isInteger(slot) || slot < 1 || slot > 5) throw new RangeError('Unknown preset');
    const name = 'scudap.gtPreset.' + current + '.' + slot;
    if (save === true) profileStorage.setItem(name, currentCode());
    if (save === false) profileStorage.removeItem(name);
    const code = profileStorage.getItem(name);
    return Paint.parsePaintCode(code)?.id === current ? code : null;
  }
  // A viewer owns a disposable page. Never commit another driver's design.
  function previewReplay(code) {
    const replay=code && Paint.parsePaintCode(code);
    cars.forEach((_,id)=>{paintColors[id]=replay?.id===id?replay:{finish:'standard'};});
    updatePaint();
  }
  const garage = {ramAddress, previewReplay, panels, styleInstances, carSelect, cardPaint, applyCode, currentCode,
    cars, design, select, commit, preset, style, tint, get current() { return current; }};
  if (cabinet) return garage;
  ScudAP.createSplitGarage = (storage, seat) => createGarage(storage, seat);
  ScudAP.garage = garage;
  ScudAP.refreshGarage = () => {
    cars.forEach((_, id) => { paintColors[id] = storedDesign(id); });
    updatePaint();
  };
})(window.ScudReduxProfiles?.storage || window.localStorage);
