#!/usr/bin/env node
/*
 * Prepare the pinned Scud Race Plus web client and Archipelago overlay for
 * the native Android WebView. The generated assets are disposable build
 * output and are deliberately not committed.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { patchEngineHost, patchEngineWorker, INPUT_WRITE, NEEDLE } = require('../src/engine-patch');
const { patch, patchVersion, patchBuildVersionHtml, patchReduxRaceHtml } = require('../src/menu-patch');
const { patchAndroidMain, patchAndroidRenderer, patchAndroidHtml } = require('../src/android-startup-patch');
const { patchRaceShader } = require('../src/race-shader');
const { patchCardShader } = require('../src/card-paint');

const CLIENT_DIR = path.resolve(__dirname, '..');
const REPO_DIR = path.resolve(CLIENT_DIR, '..');
const GAME_DIR = path.join(CLIENT_DIR, 'game');
const OVERLAY_DIR = path.join(CLIENT_DIR, 'src', 'overlay');
const ASSETS_DIR = path.join(CLIENT_DIR, 'android', 'app', 'src', 'main', 'assets');
const VERSION = require('../package.json').version;
const GAME_SOURCE = JSON.parse(fs.readFileSync(path.join(CLIENT_DIR, 'game-source.json'), 'utf8'));

function fail(message) {
  console.error('[Android build]', message);
  throw new Error(message);
}

function copyTree(source, destination) {
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name.endsWith('.zip')) continue;
    if (source === OVERLAY_DIR && entry.name === 'music') continue;
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) copyTree(from, to);
    else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
    }
  }
}

function read(relativePath) {
  const file = path.join(ASSETS_DIR, relativePath);
  if (!fs.existsSync(file)) fail('Required game file is missing: ' + relativePath);
  return { file, source: fs.readFileSync(file, 'utf8') };
}

function writePatched(relativePath, transform, label, mustChange = true) {
  const { file, source } = read(relativePath);
  const output = transform(source);
  if (typeof output !== 'string' || (mustChange && output === source)) {
    fail('Could not apply ' + label + ' to ' + relativePath + '. The pinned game source may have changed.');
  }
  fs.writeFileSync(file, output, 'utf8');
}

function main() {
  if (!fs.existsSync(path.join(GAME_DIR, 'index.html'))) {
    fail('The pinned game source is missing. Run "npm run fetch-game" first.');
  }
  if (!GAME_SOURCE.ref || !/^[a-f0-9]{7,40}$/i.test(GAME_SOURCE.ref)) {
    fail('game-source.json does not contain a pinned Git commit.');
  }

  fs.rmSync(ASSETS_DIR, { recursive: true, force: true });
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  copyTree(GAME_DIR, ASSETS_DIR);
  copyTree(OVERLAY_DIR, path.join(ASSETS_DIR, 'ap'));
  fs.copyFileSync(path.join(CLIENT_DIR, 'src', 'icon.png'), path.join(ASSETS_DIR, 'ap', 'arcade-wheel.png'));
  fs.copyFileSync(path.join(REPO_DIR, 'THIRD_PARTY_NOTICES.md'), path.join(ASSETS_DIR, 'THIRD_PARTY_NOTICES.md'));

  // Apply the exact same game-side runtime hooks used by the Windows client.
  const host = read('engine-host.js');
  if (!host.source.includes(INPUT_WRITE)) fail('engine-host.js no longer has the expected input hook.');
  writePatched('engine-host.js', patchEngineHost, 'Archipelago input hook');

  const worker = read('engine-worker.js');
  if (!worker.source.includes(NEEDLE)) fail('engine-worker.js no longer has the expected RAM probe point.');
  writePatched('engine-worker.js', patchEngineWorker, 'shared RAM probe');

  for (const name of ['main.js', 'nvram.js', 'input.js', 'webgpu-renderer.js', 'central-link-net.js', 'room.js', 'audio.js', 'audio-worklet.js']) {
    writePatched(name, source => patch(name, source), 'desktop integration patch', name !== 'main.js');
  }
  for (const name of ['d1/controller-tilt.js', 'd1/touch-tilt.js', 'room-ui.js', 'ffb-helper.js']) {
    writePatched(name, source => patch(path.basename(name), source), 'profile preferences');
  }
  writePatched('main.js', patchAndroidMain, 'deferred Android startup');
  writePatched('webgpu-renderer.js', patchAndroidRenderer, 'Android WebGPU compatibility');
  writePatched('version.js', source => patchVersion(source, VERSION), 'client version alignment');
  writePatched('shaders/r3d.wgsl', patchRaceShader, 'GT paint shader');
  writePatched('shaders/compose.wgsl', patchCardShader, 'GT selection cards');

  const { file: htmlFile, source: originalHtml } = read('index.html');
  let html = patchAndroidHtml(patchReduxRaceHtml(patchBuildVersionHtml(originalHtml, VERSION)));
  const injected = [
    `<script src="/ap/vehicles.js"></script><script src="/ap/redux-profiles.js"></script><script src="/ap/chassis.js"></script><script src="/ap/handling.js"></script><script src="/ap/compact-tiles.js"></script><script src="/ap/compact-renderer.js"></script><script src="/ap/redux-cars.js"></script><script src="/ap/compact-audio.js"></script><script src="/ap/redux-race.js"></script><script src="/ap/redux.js"></script><script src="/ap/redux-menu.js"></script><script src="/ap/redux-panels.js"></script><script src="/ap/split-lobby.js"></script><script src="/ap/split-studio.js"></script><script src="/ap/split-race.js"></script><script src="/ap/split-ui.js"></script><script src="/ap/replay-format.js"></script><script src="/ap/replay-storage.js"></script><script src="/ap/replay-cache.js"></script><script src="/ap/replay-frames.js"></script><script src="/ap/replay-camera.js"></script><script src="/ap/link-paint.js"></script><script src="/ap/redux-replays.js"></script><script src="/ap/replay-library.js"></script><script src="/ap/ghost-track.js"></script><script src="/ap/ghost-renderer.js"></script><script src="/ap/ghost-battle.js"></script><script src="/ap/ghost-ui.js"></script><script src="/ap/ap-inject.js" data-client-version="${VERSION}"></script><script defer src="/ap/race-profiles.js"></script>`,
    '<link rel="stylesheet" href="/ap/menu.css">',
    '<style id="scudap-build-version-style">#buildVersion time{display:none!important}</style>',
  ].join('\n');
  if (!/<head[^>]*>/i.test(html)) fail('Game index.html has no head element.');
  html = html.replace(/<head[^>]*>/i, head => head + '\n' + injected);

  // Match the Windows client branding without introducing a Node/Electron dependency.
  html = html.replace(/<aside id="projectSupport"[^>]*>[\s\S]*?<\/aside>/, `
    <aside id="projectSupport" class="project-support" aria-label="Support this project">
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px">
        <a class="ui-button ui-secondary" href="https://github.com/sponsors/johannruiz"
           target="_blank" rel="noopener noreferrer">Donate to johannruiz · Web port</a>
        <a class="ui-button ui-secondary" href="https://github.com/sponsors/oLucasRFA"
           target="_blank" rel="noopener noreferrer" style="color:#ffac59">Donate to oLucasRFA · Archipelago</a>
      </div>
      <p id="projectSupportText" style="white-space:normal">Original web port by johannruiz.
        Archipelago mod by LucasRFA and DesertCoach.</p>
    </aside>`);
  fs.writeFileSync(htmlFile, html, 'utf8');

  const metadata = {
    clientVersion: VERSION,
    gameRepository: GAME_SOURCE.repo,
    gameCommit: GAME_SOURCE.ref,
    buildTarget: 'android-webview',
  };
  fs.writeFileSync(path.join(ASSETS_DIR, 'scudap-build.json'), JSON.stringify(metadata, null, 2) + '\n');
  console.log('[Android build] Prepared WebView assets at ' + ASSETS_DIR);
  console.log('[Android build] Client ' + VERSION + ' · game ' + GAME_SOURCE.ref);
}

try {
  main();
} catch (error) {
  console.error(error.stack || error);
  process.exit(1);
}
