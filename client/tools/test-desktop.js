'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { crc, subscribe, decode } = require('../src/dsu');
const { patch, patchVersion, patchBuildVersionHtml } = require('../src/menu-patch');
const clientVersion = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')).version;
function mainTextDoesNotNeedToBeRewritten(source) { return source.includes("import { CLIENT_VERSION, RELEASE_DATE } from './version.js';") && source.includes('RELEASE_DATE.split'); }

const request = subscribe(2);
assert.equal(request.length, 28);
assert.equal(request[21], 2);
assert.equal(request.readUInt32LE(8), crc(request));
const data = Buffer.alloc(100);
request.copy(data);
data.write('DSUS');
data.writeUInt16LE(84, 6);
data[20] = 2;
data[21] = 2;
data.writeFloatLE(.5,76);
data.writeFloatLE(-75,96);
data.writeUInt32LE(crc(data),8);
assert.deepEqual(decode(data,2),[.5,0,0,0,0,-75]);
assert.equal(decode(data,1),undefined);
data[80]++;
assert.equal(decode(data,2),undefined);
console.log('ok: DSU subscription, motion axes, slot and CRC validation');

const htmlFixture = '<small id="buildVersion" class="build-version">v0.9.8 · <time datetime="2026-11-18">18.11.26</time></small>';
const currentFooter = patchBuildVersionHtml(htmlFixture, clientVersion);
assert.equal(currentFooter, '<small id="buildVersion" class="build-version">v' + clientVersion + '</small>');
assert.doesNotMatch(currentFooter, /0\.9\.8|18\.11\.26|2026-11-18/);
assert.throws(() => patchBuildVersionHtml(htmlFixture, 'not-a-version'), /Invalid ScudRaceAP application version/);
console.log('ok: main-menu footer uses the desktop release version and removes the stale web-port date');

const game = path.resolve(__dirname, '../game');
if (fs.existsSync(game)) {
  const versionSource = fs.readFileSync(path.join(game, 'version.js'), 'utf8');
  const desktopVersion = patchVersion(versionSource, clientVersion);
  assert(desktopVersion.includes("export const CLIENT_VERSION = '" + clientVersion + "';"));
  assert(desktopVersion.includes('export const BUILD_ID'));
  assert(!desktopVersion.includes("CLIENT_VERSION = '0.11.3'"));
  assert.throws(() => patchVersion(versionSource, 'bad'), /Invalid ScudRaceAP application version/);
  // The Redux credit filter is fail-open for another layout or an absent prompt.
  const { hasCoinPrompt } = require('../src/attract-prompt');
  const heap = new Uint8Array(0x190000 + 4), packet = new Uint32Array(44);
  packet[26] = 4;
  const words = new Uint32Array(heap.buffer, 4);
  words[(0x180000 + 0x60) / 4] = 0x80000000;
  words[(0x180000 + 0x20) / 4] = 0x1300;
  assert.equal(hasCoinPrompt(heap, packet, true), false);
  const glyphs = [0x22b, 0x23a, 0x249, 0x21f, 0x246, 0x24c, 0,
    0x219, 0x23d, 0x22b, 0x23a, 0x1c8, 0x249, 0x1cb];
  for (let row = 0; row < 3; row++) glyphs.forEach((g, i) => {
    const v = g ? g + row : 0x20;
    words[0xf8000 / 4 + (35 + row) * 32 + 9 + i] = (v << 16) | (g ? v | 0x8000 : v);
  });
  assert.equal(hasCoinPrompt(heap, packet, true), true);
  words[0xf8000 / 4 + 35 * 32 + 9] = 0;
  assert.equal(hasCoinPrompt(heap, packet, true), false);
  assert.equal(hasCoinPrompt(heap, packet, false), false);
  const menuSource = fs.readFileSync(path.join(game, 'main.js'), 'utf8');
  const patchedMenu = patch('main.js', menuSource);
  assert.equal(patch('main.js', menuSource.replace(/\r?\n/g, '\r\n')), patchedMenu);
  const menuWithChangedSpacing = menuSource.replace('getPad: navigationGamepad, isOpen:', 'getPad:   navigationGamepad,   isOpen:');
  assert(patchedMenu.includes('window.ScudRedux?.ready('));
  assert(patchedMenu.includes("DAYTO_CENTRAL_ASYNC: '0'"));
  assert(patchedMenu.includes('DAYTO_CENTRAL_ASYNC:String(cfg.async)'));
  assert(patchedMenu.includes('controls.enabled = false; await startSingle();'));
  assert(patchedMenu.includes('window.ScudRedux?.onModes?.()'));
  const patchedMenuWithChangedSpacing = patch('main.js', menuWithChangedSpacing);
  assert(patchedMenuWithChangedSpacing.includes('Let the bindings, axis meters and deadzone tests own every button.'));
  const menuWithoutOptionalHook = menuSource.replace('getPad: navigationGamepad, isOpen:', 'getPad: customNavigationGamepad, isOpen:');
  assert.doesNotThrow(() => patch('main.js', menuWithoutOptionalHook));
  assert(patchedMenu.includes("import { CLIENT_VERSION, RELEASE_DATE } from './version.js';"));
  assert(patchedMenu.includes('RELEASE_DATE.split'));
  assert(patchedMenu.includes('getPad: () => {'));
  const indexSource = fs.readFileSync(path.join(game, 'index.html'), 'utf8');
  const patchedIndex = patchBuildVersionHtml(indexSource, clientVersion);
  assert(patchedIndex.includes('>v' + clientVersion + '</small>'));
  assert(!patchedIndex.includes('v0.9.8 ·'));
  assert(mainTextDoesNotNeedToBeRewritten(patchedMenu));
  for (const file of ['main.js','input.js','webgpu-renderer.js']) {
    const source = fs.readFileSync(path.join(game,file),'utf8');
    assert.notEqual(patch(file,source), source);
  }
  const input = patch('input.js',fs.readFileSync(path.join(game,'input.js'),'utf8'));
  assert(input.includes('window.ScudAP.motion.read'));
  const main = patch('main.js',fs.readFileSync(path.join(game,'main.js'),'utf8'));
  const getPad = main.match(/getPad: (\(\) => \{\s*\/\/ Let the bindings[^]*?\n  \}), isOpen:/)[1];
  const panels = { settingsModal:{hidden:false},controllerPanel:{hidden:false},
    inputPanel:{hidden:true},experimentalPanel:{hidden:true} };
  const nav = new Function('$','navigationGamepad','return ' + getPad)(id => panels[id], () => 'pad');
  assert.equal(nav(),null);
  panels.controllerPanel.hidden = true;
  assert.equal(nav(),'pad');
  panels.inputPanel.hidden = false;
  assert.equal(nav(),null);
  panels.settingsModal.hidden = true;
  assert.equal(nav(),'pad');
  console.log('ok: pinned menu hooks and controller navigation isolation');
}
