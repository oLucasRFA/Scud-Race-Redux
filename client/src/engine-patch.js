/*
 * engine-patch.js — Small, pure transformation applied to the game's engine-worker.js
 * when the local server serves it (see main.js). Kept apart from Electron so that it can
 * be tested against the real game file: tools/test-engine-patch.js.
 *
 * Why: the stock worker reads the arcade RAM pointer once, in its 'ready' message, which
 * is sent BEFORE main() has set the machine up, so the pointer is still 0. present()
 * runs on the worker thread once per field, so the pointer is re-read there and posted
 * as {t: 'ram', ram} as soon as it becomes valid (ap-inject.js listens to it).
 */
'use strict';

const { attachSplitLink } = require('./split-link');
const { attachReplayLink } = require('./replay-link');
const NEEDLE = 'present(packet, field) {';

const RAM_PROBE = `
// --- ScudRaceAP: re-report the arcade RAM pointer once main() has allocated it ---
let __scudRamLast = 0;
function __scudRamProbe() {
  try {
    const r = (M && M._dayto_web_ram_ptr ? M._dayto_web_ram_ptr() : 0) >>> 0;
    if (r && r !== __scudRamLast) { __scudRamLast = r; self.postMessage({ t: 'ram', ram: r }); }
  } catch (_) { /* module not ready */ }
}
`;

/** Returns the patched source, or the original (with a warning) if the game changed. */
function patchEngineWorker(src) {
  const needle = NEEDLE;
  if (!src.includes(needle)) {
    console.warn('[ScudAP] engine-worker.js: present() not found; RAM pointer fix not applied');
    return src;
  }
  return RAM_PROBE + attachSplitLink.toString() + '\n' + attachReplayLink.toString() + '\n' +
    src.replace(needle, needle + ' __scudRamProbe();')
      .replace('link = makeLink(d.shared, d.layout);',
        'link = makeLink(d.shared, d.layout); if (d.layout.splitNode !== undefined) attachSplitLink(link,d.shared,d.layout);')
      .replace("} else if (d.t === 'start') {",
      "} else if (d.t === 'replayLink') { attachReplayLink(link,d.buffer,d.playback); } else if (d.t === 'start') {");
}

const INPUT_WRITE = 'if (this.input) this.input.write(heap, this.inputPtr);';
function patchEngineHost(src) {
  return src.replace("{ name: 'scud-engine' }", "{ name: this.studio ? 'scud-studio' : 'scud-engine' }")
    // Skip only presentation and waiting during hidden self-tests. Keep the
    // normal upload path so the very first visible frame has all texture RAM.
    // Only gate scheduled draws. Keep uploads, afterDraw callbacks, simulation
    // and explicit replay seeks independent of the presentation deadline.
    .replace('draw(t) {', `displayDue(now) {
    if (!this.displayFps || this.paused) {
      this.displayDeadline = undefined;
      return true;
    }
    const step = 1000 / this.displayFps;
    const due = this.displayDeadline ?? now;
    if (now + 0.2 < due) return false; // rounded rAF timestamps
    this.displayDeadline = (now - due >= step ? now : due) + step;
    return true;
  }
  draw(t) { if (this.reduxWarmup) return;`)
    .replace('else if (this.renderer) { this.draw();', 'else if (this.renderer && this.displayDue(t2)) { this.draw();')
    .replace('this.vsyncDraws++; this.interpDraws', 'this.held = 0; if (this.displayDue(t)) { this.vsyncDraws++; this.interpDraws')
    .replace('|| 0) + 1; this.held = 0;', '|| 0) + 1;')
    .replace('Math.round(interpT * 10)]++;', 'Math.round(interpT * 10)]++; }')
    .replace(/this.vsyncDraws\+\+; this.held = 0;\s*this.draw\(\);/,
      'this.held = 0; if (this.displayDue(t)) { this.vsyncDraws++; this.draw(); }')
    .replace('if (this.unpaced) { this.next = now;', 'if (!this.paused && (this.unpaced || (this.reduxWarmup && !this.onlineSplit))) { this.next = now;')
    .replace('start(env = {}) {', `start(env = {}) {
      if (env.DAYTO_CENTRAL_NODES && this.renderer && this.link?.liveries) {
        this.renderer.linkPaint=this.link.liveries;
        this.link.liveries.attach(this.renderer.splitGarage || window.ScudAP.garage);
      }
      if (!this.split && env.DAYTO_CENTRAL_NODES) window.ScudRedux?.replays?.link(this,env);`)
    // The replay indexer is the only consumer of the audio ring. The live
    // worklet would otherwise play the end of the run over the first frames.
    .replace('this.audio?.attach?.(this.memory, this.audioPtr);',
      `if (!window.ScudRedux?.replays?.watching) {
      if (this.input && this.audioPtr && window.ScudReplayCache && !this.studio)
        this.monitorAudio=window.ScudReplayCache.monitor(this);
      else this.audio?.attach?.(this.memory, this.audioPtr);
    }`)
    .replace(INPUT_WRITE, `if (this.input) {
      this.input.write(heap, this.inputPtr);
      this.renderer?.linkPaint?.field(heap);
      this.recordSplit?.(heap,this.inputPtr);
      if (!this.split) {
        window.ScudReduxRace?.filterInput?.(heap, this.inputPtr);
        window.ScudAP?.game?.filterInput?.(heap, this.inputPtr);
        window.ScudRedux?.replays?.field(this,heap,this.inputPtr,packet);
        window.ScudRedux?.ghost?.field(this,heap,this.inputPtr,packet);
        this.monitorAudio?.(heap);
      }
    }`);
}

module.exports = { patchEngineHost, INPUT_WRITE, patchEngineWorker, RAM_PROBE, NEEDLE };
