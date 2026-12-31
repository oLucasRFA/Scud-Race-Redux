// Local driver profiles. Profile selection is pinned for the lifetime of a
// page so a delayed arcade save cannot be written to a newly selected driver.
'use strict';
(function (root) {
  const REGISTRY = 'scudredux.profiles.v1';
  const DEFAULT = 'default';
  const PREFIX = 'scudredux.profile.';
  const defaultRegistry = () => ({ version: 1, active: DEFAULT, profiles: [{ id: DEFAULT, name: 'Player 1' }] });
  const validId = id => id === DEFAULT || /^[a-f0-9-]{36}$/.test(id);
  function nameOf(value) {
    const name = String(value || '').trim();
    if (!name || name.length > 24 || /[\x00-\x1f\x7f]/.test(name)) throw Error('Enter a profile name (1–24 characters).');
    return name;
  }
  function createProfiles(raw, uuid = () => root.crypto.randomUUID()) {
    let registry = defaultRegistry(), registryError = null;
    try {
      const saved = raw.getItem(REGISTRY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.version !== 1 || !Array.isArray(parsed.profiles) || !parsed.profiles.length ||
          !parsed.profiles.every(p => validId(p.id) && nameOf(p.name) === p.name) ||
          new Set(parsed.profiles.map(p => p.id)).size !== parsed.profiles.length ||
          !parsed.profiles.some(p => p.id === parsed.active)) throw Error('Invalid profile registry.');
        registry = parsed;
      }
    } catch (error) { registryError = error; }
    const id = registry.active;
    const keyFor = (profile, key) => profile === DEFAULT ? key : PREFIX + profile + '.' + key;
    const shared = key => key === 'scudap.lastConnection' || key === 'scudap.user.addresses.v1';
    const files=root.reduxDriverFiles;
    const dirty=new Set();
    let timer,backupError=false;
    function changed(profile,key) {
      if (!files || (key && !transferable(key))) return;
      dirty.add(profile);
      if (!timer) timer=setTimeout(flush,1200);
    }
    async function flush() {
      clearTimeout(timer);
      timer=null;
      const pending=[...dirty];
      dirty.clear();
      let saved=0;
      for (const target of pending) {
        if (!registry.profiles.some(p=>p.id===target)) continue;
        try {
          if (await files.request('snapshot',{id:target,driver:exportDriver(target)})) saved++;
        } catch {
          dirty.add(target);
        }
      }
      backupError=dirty.size>0;
      return saved;
    }
    function backupAll() {
      if (!files) return;
      for (const driver of registry.profiles) dirty.add(driver.id);
      return flush();
    }
    function storageFor(id) {
      if (!registry.profiles.some(p => p.id === id)) throw Error('Profile not found.');
      return Object.freeze({
        getItem: key => raw.getItem(shared(key) ? key : keyFor(id, key)),
        setItem: (key, value) => { raw.setItem(shared(key) ? key : keyFor(id, key), value); changed(id,key); },
        removeItem: key => { raw.removeItem(shared(key) ? key : keyFor(id, key)); changed(id,key); },
      });
    }
    const storage = storageFor(id);
    const current = () => ({ ...registry.profiles.find(p => p.id === id) });
    const list = () => registry.profiles.map(p => ({ ...p }));
    function commit(next) {
      if (registryError) throw Error('Profile registry is unavailable; existing data was left unchanged.');
      raw.setItem(REGISTRY, JSON.stringify(next));
      registry = next;
      for (const p of next.profiles) changed(p.id);
    }
    function uniqueName(value, except) {
      const name = nameOf(value);
      if (registry.profiles.some(p => p.id !== except && p.name.toLowerCase() === name.toLowerCase())) throw Error('A profile already has that name.');
      return name;
    }
    function create(name) {
      const p = { id: uuid(), name: uniqueName(name) };
      if (!validId(p.id) || p.id === DEFAULT || registry.profiles.some(existing => existing.id === p.id)) throw Error('Could not allocate a profile ID.');
      commit({ ...registry, profiles: [...registry.profiles, p] });
      return { ...p };
    }
    function rename(target, name) {
      if (!registry.profiles.some(p => p.id === target)) throw Error('Profile not found.');
      const next = uniqueName(name, target);
      commit({ ...registry, profiles: registry.profiles.map(p => p.id === target ? { ...p, name: next } : p) });
    }
    function select(target) {
      if (!registry.profiles.some(p => p.id === target)) throw Error('Profile not found.');
      commit({ ...registry, active: target });
    }
    function cabinetName(name, mode = 'local', profile = id) {
      const cabinet = mode === 'ap' && name === 'cabinet' ? 'cabinet-ap' : name;
      return profile === DEFAULT ? cabinet : 'redux-' + profile + '-' + cabinet;
    }
    function remove(target) {
      if (target === DEFAULT || target === id || target === registry.active) throw Error('Switch to another profile before removing it. The original profile is protected.');
      if (!registry.profiles.some(p => p.id === target)) throw Error('Profile not found.');
      // Remove the registry entry first. IDs are never reused.
      commit({ ...registry, profiles: registry.profiles.filter(p => p.id !== target) });
      const prefix = PREFIX + target + '.';
      for (let i = raw.length - 1; i >= 0; i--) {
        const key = raw.key(i);
        if (key?.startsWith(prefix)) raw.removeItem(key);
      }
    }
    const emptyStats = () => ({ attempts: 0, finishes: 0, wins: 0, podiums: 0, laps: 0, overtakes: 0, history: [], best: {} });
    const statsKey = 'scudredux.local-races.v1';
    function stats(profile = id) {
      try {
        const value = JSON.parse(raw.getItem(keyFor(profile, statsKey)) || 'null');
        return value && Array.isArray(value.history) && value.best ? { ...emptyStats(), ...value } : emptyStats();
      } catch { return emptyStats(); }
    }
    // Most recent first, so equal totals favor the last car driven.
    // Older Mini results only stored a display name. Resolve them lazily
    // without rewriting unrelated records or conflating the Porsche slot.
    function vehicleKey(value) {
      return root.ReduxVehicles?.resolve(value)?.id ?? value;
    }
    function usage(data) {
      const counts = new Map();
      const rows=data.carUses ?? data.history.map(r=>[r.vehicleId || r.car,1]);
      for (const [label,n] of rows) {
        const car=vehicleKey(label);
        if (car) counts.set(car, (counts.get(car) || 0) + n);
      }
      return counts;
    }
    function favorite(profile = id) {
      let best = null;
      for (const [car, count] of usage(stats(profile))) {
        if (!best || count > best.count) best = {car:root.ReduxVehicles?.resolve(car)?.name ?? car, count};
      }
      return best;
    }
    function record(profile, race) {
      if (!registry.profiles.some(p => p.id === profile)) return false;
      const data = stats(profile);
      if (!race.id || data.history.some(r => r.id === race.id)) return false;
      const pos = Number(race.position);
      const finished = Number.isInteger(pos) && pos >= 1 && pos <= 40;
      const keyCar=vehicleKey(race.vehicleId || race.car);
      const result = { ...race, position: finished ? pos : null };
      if (race.car) {
        const counts = usage(data);
        const total = (counts.get(keyCar) || 0) + 1;
        counts.delete(keyCar);
        data.carUses = [[keyCar, total], ...counts];
      }
      data.attempts++;
      data.finishes += Number(finished);
      data.wins += Number(finished && race.raceMode !== 'time-lap' && pos === 1);
      data.podiums += Number(finished && race.raceMode !== 'time-lap' && pos <= 3);
      data.laps += Math.max(0, Number(race.laps) || 0);
      data.overtakes += Math.max(0, Number(race.overtakes) || 0);
      data.history = [result, ...data.history].slice(0, 100);
      // Retain all personal bests independently of the bounded recent history.
      if (finished && Number.isInteger(race.raceTicks) && race.raceTicks > 0 &&
          Array.isArray(race.lapTicks) && race.lapTicks.length > 0 && race.lapTicks.length <= 6 &&
          race.lapTicks.every(t => Number.isInteger(t) && t > 0) &&
          race.lapTicks.reduce((a,b) => a+b, 0) === race.raceTicks) {
        const recordKey = car => JSON.stringify([race.variant, car, race.transmission, race.lapTicks.length, ...(race.raceMode && race.raceMode !== 'standard' ? [race.raceMode] : [])]);
        const key=recordKey(keyCar);
        const legacyKey=recordKey(race.car);
        const best={race:result,lap:Math.min(...race.lapTicks)};
        for(const previous of [data.best[legacyKey],data.best[key]]){
          if(!previous)continue;
          if(previous.race.raceTicks<=best.race.raceTicks)best.race=previous.race;
          best.lap=Math.min(best.lap,previous.lap);
        }
        if(key!==legacyKey)delete data.best[legacyKey];
        data.best[key]=best;
      }
      raw.setItem(keyFor(profile, statsKey), JSON.stringify(data));
      changed(profile);
      return true;
    }
    function progress(mode, profile = id) {
      if (!/^[a-z0-9-]{1,40}$/.test(mode)) throw Error('Invalid local mode.');
      return JSON.parse(raw.getItem(keyFor(profile, 'scudredux.progress.' + mode)) || 'null');
    }
    function saveProgress(mode, value) {
      if (!/^[a-z0-9-]{1,40}$/.test(mode)) throw Error('Invalid local mode.');
      storage.setItem('scudredux.progress.' + mode, JSON.stringify(value));
    }
    // Only transfer driver-owned data. The default driver shares a namespace
    // with the connection, device identifiers and the registry itself.
    const portable = new Set([statsKey,'scudredux.avatar.v1','scud-race-options-v1',
      'scudap.motion.v1','scudap.menuKey','scudap.notify.sound','scudap.notify.quiet',
      'scudap.hud.enabled','scudap.hud.position','scudap.hud.size','scudap.hud.opacity',
      'scudap.hud.widgets','scudap.hud.widgetGeometry','scudap.hud.checkCount',
      'scudap.hud.colors','scudap.hud.transparent',
      'scudredux.ghost.hud','scudredux.split.keys.v1','scudredux.split.pad.v1',
      'scud-display-v1','daytona-web-player-settings-v1','daytona-keyboard-bindings-v1',
      'daytona-controller-profiles-v1','daytona-web-wheel-profiles-v1']);
    function transferable(key) {
      return portable.has(key) || /^scudredux[.]progress[.][a-z0-9-]{1,40}$/.test(key) ||
        /^scudap[.](paint[.][0-3]([.](primary|secondary|rims|rearRims|sidewall|tread|number|finish|glass|frost|ink|paper|decal[0-7]))?|gtPreset[.][0-3][.][1-5])$/.test(key);
    }
    function exportDriver(profile=id) {
      if (registryError) throw Error('Profile registry unavailable.');
      const values = {};
      const prefix = keyFor(profile,'');
      for (let i=0;i<raw.length;i++) {
        const full=raw.key(i);
        if (!full.startsWith(prefix)) continue;
        const key=full.slice(prefix.length);
        if (!transferable(key)) continue;
        let value=raw.getItem(full);
        if (key==='scudap.motion.v1') {
          // Older number inputs could persist empty or out-of-range values.
          // Export the effective steering limits without modifying the source.
          try {
            const motion=JSON.parse(value);
            for (const [field,min,max] of [['Range',10,120],['Dead',0,9]]) {
              if (field in motion) motion[field]=String(Math.min(max,Math.max(min,+motion[field])));
            }
            value=JSON.stringify(motion);
            if (!driverPreference(key,value)) continue;
          } catch { continue; }
        }
        values[key]=value;
      }
      return {format:'scud-redux-driver',version:1,name:registry.profiles.find(p=>p.id===profile).name,values};
    }
    function driverPreference(key,value) {
      const integer=(min,max)=>/^\d+$/.test(value) && +value>=min && +value<=max;
      switch (key) {
        case 'scudap.menuKey': return ['F1','F2','F3','F4','F6','F7','F8','F9','Insert','Home','End','PageUp','PageDown'].includes(value);
        case 'scudap.notify.sound': case 'scudap.notify.quiet':
        case 'scudap.hud.enabled': case 'scudap.hud.transparent': return ['on','off'].includes(value);
        case 'scudap.hud.position': return ['bottom-left','bottom-right','top-left','top-right'].includes(value);
        case 'scudap.hud.size': return ['0.85','1','1.15'].includes(value);
        case 'scudap.hud.opacity': return integer(35,100);
        case 'scudap.hud.checkCount': return integer(1,5);
      }
      const data=JSON.parse(value);
      const widgets=['live','checks','goal','overtakes','course','car','transmission','lap','position'];
      if (key==='scudap.hud.widgets') return Array.isArray(data) && new Set(data).size===data.length &&
        data.every(id=>widgets.includes(id));
      if (!data || typeof data!=='object' || Array.isArray(data)) return false;
      if (key==='scudredux.ghost.hud') return data && !Array.isArray(data) && typeof data==='object' &&
        Object.entries(data).every(([k,v])=>Number.isInteger(v)&&v>=0&&v<({color:6,position:4,size:5,opacity:5})[k]);
      if (key==='scudap.hud.colors') return ['scud','custom'].includes(data.mode) &&
        [data.primary,data.accent].every(color=>/^#[0-9a-f]{6}$/i.test(color));
      if (key==='scudap.hud.widgetGeometry') return Object.entries(data).every(([id,r])=>
        widgets.includes(id) && r && [r.x,r.y,r.width,r.height].every(Number.isFinite) &&
        Math.abs(r.x)<=10000 && Math.abs(r.y)<=10000 && r.width>=100 && r.width<=1200 && r.height>=44 && r.height<=1000);
      return key==='scudap.motion.v1' && Object.entries(data).every(([k,v])=>{
        if (k==='Invert') return typeof v==='boolean';
        if (typeof v!=='string' && typeof v!=='number') return false;
        if (k==='Slot') return ['-1','0','1','2','3'].includes(String(v));
        if (k==='Mode') return ['auto','accel','3','4','5'].includes(String(v));
        if (!String(v).trim()) return false;
        return k==='Range' ? +v>=10 && +v<=120 : k==='Dead' && +v>=0 && +v<=9;
      });
    }
    function validateValue(key,value) {
      if (!transferable(key) || typeof value!=='string') return false;
      if (key==='scudredux.ghost.hud' || key.startsWith('scudap.') && portable.has(key)) return driverPreference(key,value);
      if (key.startsWith('scudap.')) {
        // In the renderer paint-utils loads after profiles, before the import UI.
        const paint=root.ScudAPPaint || (typeof module!=='undefined' && module.exports && require('./paint-utils'));
        if (!paint) return false;
        const [,kind,car,channel]=key.split('.');
        if (kind==='gtPreset') return paint.parsePaintCode(value)?.id===Number(car);
        if (channel==='number') return /^\d{2}$/.test(value);
        if (channel==='finish') return ['standard','matte','metallic'].includes(value);
        if (channel==='frost') return /^(100|[1-9]?[0-9])$/.test(value);
        if (channel?.startsWith('decal') && !paint.details(Number(car)).includes(channel)) return false;
        return paint.validHex(value);
      }
      const data=JSON.parse(value);
      if (key.startsWith('scudredux.progress.')) return true;
      if (!data || typeof data!=='object') return false;
      if (key!==statsKey) return true;
      const count=n=>Number.isSafeInteger(n) && n>=0;
      const race=r=>r && typeof r==='object' && (!r.car || typeof r.car==='string');
      return ['attempts','finishes','wins','podiums','laps','overtakes'].every(k=>count(data[k])) &&
        Array.isArray(data.history) && data.history.length<=100 && data.history.every(race) &&
        (!data.carUses || (Array.isArray(data.carUses) && data.carUses.every(pair=>
          Array.isArray(pair) && typeof pair[0]==='string' && count(pair[1])))) &&
        data.best && typeof data.best==='object' && !Array.isArray(data.best) &&
        Object.values(data.best).every(b=>b && count(b.lap) && race(b.race) &&
          count(b.race.raceTicks) && Array.isArray(b.race.lapTicks) && b.race.lapTicks.every(count));
    }
    function importDriver(file) {
      if (file?.format!=='scud-redux-driver' || file.version!==1 || typeof file.name!=='string' ||
          !file.values || typeof file.values!=='object' || Array.isArray(file.values) ||
          !Object.entries(file.values).every(([k,v])=>validateValue(k,v))) throw Error('Invalid driver file.');
      const base=nameOf(file.name);
      let name=base;
      for (let i=2;registry.profiles.some(p=>p.name.toLowerCase()===name.toLowerCase());i++) {
        const suffix=' ('+i+')';
        name=base.slice(0,24-suffix.length).trimEnd()+suffix;
      }
      const target=uuid();
      if (!validId(target) || target===DEFAULT || registry.profiles.some(p=>p.id===target)) throw Error('Invalid new driver ID.');
      const driver={id:target,name};
      const written=[];
      try {
        for (const [key,value] of Object.entries(file.values)) {
          const full=keyFor(target,key);
          if (raw.getItem(full)!==null) throw Error('Driver ID in use.');
          raw.setItem(full,value);
          written.push(full);
        }
        commit({...registry,profiles:[...registry.profiles,driver]});
      } catch (error) {
        for (const full of written) raw.removeItem(full);
        throw error;
      }
      return {...driver};
    }
    if (files && !registryError) {
      for (const p of registry.profiles) changed(p.id);
      root.addEventListener('pagehide',flush);
    }
    return Object.freeze({ backupAll, get backupError(){return backupError;}, exportDriver, importDriver, id, storage, storageFor, current, list, create, rename, select, remove, cabinetName, stats, favorite, record, progress, saveProgress });
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { createProfiles };
  else root.ScudReduxProfiles = createProfiles(root.localStorage);
})(typeof window === 'undefined' ? globalThis : window);
