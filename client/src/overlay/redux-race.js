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
  const defaults = Object.freeze({ secretCars: 0, reverse: 0, raceMode: MODES.STANDARD, playerNumber: 1, customPaint: 1, courseId: 0, carId: 4, gearbox: 0 });
  const orderCourse = COURSES.map(([id]) => id);
  const orderGT = CARS.slice(0,4).map(([id]) => id);
  const orderSecret = CARS.slice(4).map(([id]) => id);
  const secretAllowed = (courseId, secretCars) => courseId === 4 || secretCars === 1;
  const validId = (v, ids, fallback) => v != null && v !== '' && ids.includes(Number(v)) ? Number(v) : fallback;
  function normalize(value, local = true) {
    const v = value || {};
    const courseId = local ? validId(v.courseId, [-1,...orderCourse], 0) : 0;
    const secretCars = Number(v.secretCars) === 1 ? 1 : 0;
    const carIds = secretAllowed(courseId, secretCars) ? [...orderGT,...orderSecret] : orderGT;
    return {
      courseId, carId: local ? validId(v.carId, carIds, 4) : 4,
      gearbox: local && Number(v.gearbox) === 1 ? 1 : 0,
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
  // Field-synchronous launch via the same input record that the keyboard,
  // touch and controller use. The ROM owns its selectors, loads and physics;
  // never force cursor/track/model addresses in shared RAM.
  function createLaunch(race) {
    const neutral = () => ({buttons:0, steer:128, gas:0});
    let frames=0, previousPhase=-1, age=0, credited=false, previousStep=-1, stepAge=0;
    let previousCursor=-1, stable=0, lastMove=-100, lastConfirm=-100;
    let done=false, failed=null;
    const result = () => ({done, failed});
    function steerTo(command, order, target, current) {
      if (current !== previousCursor) { previousCursor=current; stable=0; } else stable++;
      const from=order.indexOf(current), to=order.indexOf(target);
      if (from < 0 || to < 0 || stepAge < 24) return;
      if (from !== to) {
        if (stepAge-lastMove >= 28) lastMove=stepAge;
        if (stepAge-lastMove < 8) command.steer=from < to ? 255 : 1;
        return;
      }
      // Allow a neutral return and the visual cursor transition before
      // committing. A gas pulse is retried only if the same menu stays open.
      if (stable >= 12 && stepAge-lastMove >= 24 && stepAge-lastConfirm >= 36) lastConfirm=stepAge;
      if (stepAge-lastConfirm < 12) command.gas=255;
    }
    function tick({phase,step,course,car,gearbox}) {
      const command=neutral();
      if (done || failed) return command;
      frames++;
      if (phase !== previousPhase) {previousPhase=phase;age=0;} else age++;
      if ((frames > 2600 && phase < 17) || frames > 4500) {
        failed='The arcade did not reach the selected race. Please try again or use Arcade selection.';
        return command;
      }
      if (phase >= 19 && phase <= 23) {
        if (course !== race.courseId || car !== race.carId || gearbox !== race.gearbox) {
          failed='The arcade confirmed a different selection. Choose again or use Arcade selection.';
        } else done=true;
        return command;
      }
      if (phase < 16) {
        if (phase === 5 && !credited) {
          if (age >= 12 && age < 24) command.buttons=1;
          if (age >= 24) credited=true;
        }
        if (credited && frames % 65 >= 32 && frames % 65 < 48) command.buttons=16;
        return command;
      }
      if (phase !== 17) return command;
      if (step !== previousStep) {
        previousStep=step;stepAge=0;previousCursor=-1;stable=0;lastMove=-100;lastConfirm=-100;
      } else stepAge++;
      if (step === 0) steerTo(command, orderCourse, race.courseId, course);
      if ((step === 3 || step === 4) && race.carId < 4) command.buttons=16;
      if (step === 3) steerTo(command, race.carId < 4 ? orderSecret : orderGT, race.carId, car);
      if (step >= 5 && step <= 7 && race.raceMode === MODES.TIME_LAP) command.buttons=16;
      if (step === 5) steerTo(command,[0,1],race.gearbox,gearbox);
      return command;
    }
    return {tick,result};
  }
  let active = defaults, launch = null;
  const api = {
    MODES, COURSES, CARS, defaults, normalize, cabinetOptions, modeName, applyTimeLap, createLaunch, secretAllowed,
    get active() { return active; },
    get launching() { return !!launch && !launch.result().done && !launch.result().failed; },
    activate(race) {
      active = Object.freeze(normalize(race));
      launch = root.ScudRedux?.autoLaunch && active.courseId !== -1 ? createLaunch(active) : null;
    },
    cancelLaunch() { launch=null; },
    // Disable unavailable secret choices before persisting the form. Retain
    // every GT when moving to a different course.
    syncForm() {
      const doc=root.document;
      if (!doc) return;
      const course=doc.getElementById('singleCourse'), car=doc.getElementById('singleVehicle'), gearbox=doc.getElementById('singleGearbox');
      if (!course || !car || !gearbox) return;
      const id=Number(course.value), secret=Number(doc.getElementById('singleSecretCars').value);
      for (const option of car.options) option.disabled=Number(option.value)<4 && !secretAllowed(id,secret);
      if (car.selectedOptions[0]?.disabled) car.value='4';
      car.disabled=gearbox.disabled=id===-1;
      doc.getElementById('reduxDirectionHint').textContent = root.ScudRedux?.mode !== 'local' || id === -1
        ? 'Reverse races each course the other way round. Super Beginner stays forward.'
        : id === 4 ? 'Super Beginner always runs forward.' : 'Choose the normal or reverse layout.';
    },
    paintEnabled() { return root.ScudRedux?.mode !== 'local' || active.customPaint === 1; },
    filterInput(heap, ptr) {
      if (root.ScudRedux?.mode !== 'local' || root.ScudRedux.phase !== 'play' || root.ScudAP?.engine?.env?.DAYTO_CENTRAL_NODES) return;
      const ram=root.ScudAP?.engine?.ram;
      if (!ram || ram+0x1804db>=heap.length) return;
      if (api.launching) {
        const phase=heap[ram+0x104004], step=heap[ram+0x180337];
        const command=launch.tick({phase,step,course:heap[ram+(phase===17?0x1804db:0x10faa4)],car:heap[ram+0x104f47],gearbox:heap[ram+0x104f46]});
        if (!launch.result().done) {
          new DataView(heap.buffer,heap.byteOffset+ptr,7).setUint32(0,command.buttons,true);
          heap[ptr+4]=command.steer;heap[ptr+5]=command.gas;heap[ptr+6]=0;
        }
        if (launch.result().failed) {
          const message=launch.result().failed;
          root.ScudRedux.autoLaunch=false;launch=null;
          queueMicrotask(()=>root.ScudRedux?.launchFailed?.(message));
        }
        if (launch?.result().done) root.ScudRedux.autoLaunch=false;
      }
      applyTimeLap(heap, ptr, ram, active);
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ScudReduxRace = api;
})(typeof window === 'undefined' ? globalThis : window);
