'use strict';
// Redux race rules for the pinned arcade revision. Local-only; AP and linked
// cabinets keep their own configuration. No in-race guest memory writes.
(function (root) {
  const MODES = Object.freeze({ STANDARD: 0, ENDURANCE: 1, TIME_LAP: 2 });
  const defaults = Object.freeze({ secretCars: 0, reverse: 0, raceMode: MODES.STANDARD, playerNumber: 1, customPaint: 1 });
  function normalize(value, local = true) {
    const v = value || {};
    return {
      secretCars: Number(v.secretCars) === 1 ? 1 : 0,
      reverse: Number(v.reverse) === 1 ? 1 : 0,
      raceMode: local && [0, 1, 2].includes(Number(v.raceMode)) ? Number(v.raceMode) : 0,
      playerNumber: local && Number.isInteger(Number(v.playerNumber)) && Number(v.playerNumber) >= 1 && Number(v.playerNumber) <= 8 ? Number(v.playerNumber) : 1,
      customPaint: local && Number(v.customPaint) === 0 && v.customPaint != null ? 0 : 1,
    };
  }
  // EEPROM byte 35: 0 Normal (Sprint), 1 native long Grand Prix, 2 Endurance.
  // Redux Grand Prix is a separate future championship; Time Lap uses Sprint
  // with the original Start-held transmission confirmation.
  function cabinetOptions(race, local = true) {
    return local ? { link: 0, car: race.playerNumber, gameMode: race.raceMode === MODES.ENDURANCE ? 2 : 0 } : { link: 0 };
  }
  const modeName = mode => mode === MODES.ENDURANCE ? 'endurance' : mode === MODES.TIME_LAP ? 'time-lap' : 'standard';
  function applyTimeLap(heap, ptr, ram, race) {
    if (race?.raceMode !== MODES.TIME_LAP || !ram || ram + 0x180337 >= heap.length ||
        heap[ram + 0x104004] !== 17 || heap[ram + 0x180337] < 5 || heap[ram + 0x180337] > 7) return;
    // Hold the cabinet's Start line from the beginning of transmission select,
    // not merely on the frame when the accelerator confirms.
    heap[ptr] |= 0x10;
  }
  let active = defaults;
  const api = {
    MODES, defaults, normalize, cabinetOptions, modeName, applyTimeLap,
    get active() { return active; },
    activate(race) { active = Object.freeze(normalize(race)); },
    paintEnabled() { return root.ScudRedux?.mode !== 'local' || active.customPaint === 1; },
    filterInput(heap, ptr) {
      if (root.ScudRedux?.mode !== 'local' || root.ScudRedux.phase !== 'play' || root.ScudAP?.engine?.env?.DAYTO_CENTRAL_NODES) return;
      applyTimeLap(heap, ptr, root.ScudAP?.engine?.ram, active);
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ScudReduxRace = api;
})(typeof window === 'undefined' ? globalThis : window);
