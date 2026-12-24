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
  return RAM_PROBE + attachReplayLink.toString() + '\n' +
    src.replace(needle, needle + ' __scudRamProbe();').replace("} else if (d.t === 'start') {",
      "} else if (d.t === 'replayLink') { attachReplayLink(link,d.buffer,d.playback); } else if (d.t === 'start') {");
}

const INPUT_WRITE = 'if (this.input) this.input.write(heap, this.inputPtr);';
function patchEngineHost(src) {
  return src.replace("{ name: 'scud-engine' }", "{ name: this.studio ? 'scud-studio' : 'scud-engine' }")
    // Skip only presentation and waiting during hidden self-tests. Keep the
    // normal upload path so the very first visible frame has all texture RAM.
    .replace('draw(t) {', 'draw(t) { if (this.reduxWarmup) return;')
    .replace('if (this.unpaced) { this.next = now;', 'if (!this.paused && (this.unpaced || this.reduxWarmup)) { this.next = now;')
    .replace('start(env = {}) {', 'start(env = {}) { if (env.DAYTO_CENTRAL_NODES) window.ScudRedux?.replays?.link(this,env);')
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
      window.ScudReduxRace?.filterInput?.(heap, this.inputPtr);
      window.ScudAP?.game?.filterInput?.(heap, this.inputPtr);
      window.ScudRedux?.replays?.field(this,heap,this.inputPtr,packet);
      window.ScudRedux?.ghost?.field(this,heap,this.inputPtr,packet);
      this.monitorAudio?.(heap);
    }`);
}

module.exports = { patchEngineHost, INPUT_WRITE, patchEngineWorker, RAM_PROBE, NEEDLE };
