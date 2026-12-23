'use strict';

// Model 3 tile-name signature measured on the pinned scudp ROM. Read the
// front layer without writing guest memory, changing the credit counter, or
// covering the scene with an opaque rectangle.
function hasCoinPrompt(heap, packet, gpuTilegen) {
  if (!gpuTilegen) {
    // CPU tile fallback supplies BGRA pixels instead of tile names. Use the
    // alpha footprint of the same three rows, independent of palette colors.
    const base = packet[9];
    if (!base || base + 496 * 384 * 4 > heap.byteLength) return false;
    let hash = 2166136261, covered = 0;
    for (let y = 280; y < 304; y++) for (let x = 144; x < 368; x++) {
      const opaque = heap[base + (y * 496 + x) * 4 + 3] !== 0 ? 1 : 0;
      covered += opaque;
      hash = Math.imul(hash ^ opaque, 16777619) >>> 0;
    }
    return covered === 3779 && hash === 1242575982;
  }
  const base = packet[26];
  if (!base || base + 0x180100 > heap.byteLength || (base & 3)) return false;
  const names = new Uint32Array(heap.buffer, heap.byteOffset + base + 0xf8000, 0x2000 / 4);
  const regs = new Uint32Array(heap.buffer, heap.byteOffset + base + 0x180000, 0x100 / 4);
  if (regs[0x60 / 4] !== 0x80000000 || !(regs[0x20 / 4] & 0x100)) return false;
  // Each letter spans two 8-pixel tiles; the rows reuse consecutive patterns.
  const letters = [0x22b, 0x23a, 0x249, 0x21f, 0x246, 0x24c, 0,
    0x219, 0x23d, 0x22b, 0x23a, 0x1c8, 0x249, 0x1cb];
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < letters.length; i++) {
      const value = letters[i] ? letters[i] + row : 0x20;
      const expected = ((value << 16) | (letters[i] ? value | 0x8000 : value)) >>> 0;
      if (names[(35 + row) * 32 + 9 + i] !== expected) return false;
    }
  }
  return true;
}
module.exports = { hasCoinPrompt };
