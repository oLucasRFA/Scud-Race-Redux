'use strict';
// Redux race rules for the pinned arcade revision. Local-only; AP and linked
// cabinets keep their own configuration. No in-race guest memory writes.
(function (root) {
  const MODES = Object.freeze({ STANDARD: 0, ENDURANCE: 1, TIME_LAP: 2 });
  // IDs are stable arcade identities, not the order of the dropdown or a
  // future catalog's position. Keep them when adding cars/circuits.
  const COURSES = Object.freeze([[4,'Super Beginner'],[0,'Beginner (Day)'],[2,'Beginner (Night)'],[1,'Medium'],[3,'Expert']].map(Object.freeze));
  const CARS = Object.freeze([[4,'Porsche 911 GT2'],[6,'Ferrari F40'],[5,'Dodge Viper GTS-R'],[7,'McLaren F1 GTR'],
    [0,'AM2 Bus'],[2,'Tank'],[1,'Cat'],[3,'Rocket Car']].map(Object.freeze));
  const defaults = Object.freeze({ secretCars:0, reverse:0, raceMode:MODES.STANDARD, playerNumber:1, customPaint:1 });
  // Drop old direct-selection fields even when migrating an existing profile.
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
  // Only insert a credit and press Start. Hand over to the player at the
  // first course selector, with a neutral input so the menu cannot skip it.
  function createLaunch() {
    let frames=0, age=0, done=false, failed=null;
    function tick({phase}) {
      const command={buttons:0, steer:128, gas:0};
      if (done || failed) return command;
      if (phase===17) done=true;
      else if (++frames>1800) failed='Could not open course selection. Please try again.';
      else if (phase>=5 && phase<16) {
        age++;
        if (age>=12 && age<24) command.buttons=1;
        if (age>=30 && (age-30)%65<16) command.buttons=16;
      }
      return command;
    }
    return {tick,result:()=>({done,failed})};
  }
  let active = defaults, launch = null;
  const api = {
    MODES, COURSES, CARS, defaults, normalize, cabinetOptions, modeName, applyTimeLap, createLaunch,
    get active() { return active; },
    get launching() { return !!launch && !launch.result().done && !launch.result().failed; },
    activate(race) {
      root.ScudReduxCars?.reset();
      active = Object.freeze(normalize(race));
      launch = root.ScudRedux?.autoLaunch ? createLaunch() : null;
    },
    cancelLaunch() { launch=null; },
    paintEnabled() { return root.ScudRedux?.mode !== 'local' || active.customPaint === 1; },
    filterInput(heap, ptr) {
      if (root.ScudRedux?.mode !== 'local' || (root.ScudRedux.phase !== 'play' && !api.launching) || root.ScudAP?.engine?.env?.DAYTO_CENTRAL_NODES) return;
      const ram=root.ScudAP?.engine?.ram;
      if (api.launching) {
        const phase=ram ? heap[ram+0x104004] : 0;
        const command=launch.tick({phase});
        heap.fill(0,ptr,ptr+12);
        heap[ptr]=command.buttons;
        heap[ptr+4]=128;
        const {done,failed}=launch.result();
        if (done || failed) {
          launch=null;
          root.ScudRedux.autoLaunch=false;
          queueMicrotask(()=>root.ScudRedux.selectionReady(failed));
        }
        return;
      }
      if (ram) root.ScudReduxCars?.field(heap,ptr,ram);
      applyTimeLap(heap, ptr, ram, active);
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ScudReduxRace = api;
})(typeof window === 'undefined' ? globalThis : window);
