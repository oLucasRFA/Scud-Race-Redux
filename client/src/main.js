/*
 * main.js — Electron main process (ScudRaceAP).
 *
 * What it does:
 *  1. Starts a local HTTP server (127.0.0.1, FIXED port) that serves:
 *       /            -> the Scud Race Plus web version ("game/" folder)
 *       /ap/...      -> the Archipelago layer ("src/overlay/" folder)
 *       /ap-user/... -> user files (addresses.json) in %APPDATA%
 *  2. Sends the COOP/COEP headers the game needs (SharedArrayBuffer +
 *     WebAssembly threads). With them, the game's coi-register.js sees a
 *     cross-origin isolated page and never installs its service worker.
 *  3. Injects <script src="/ap/vehicles.js"></script><script src="/ap/redux-profiles.js"></script><script src="/ap/chassis.js"></script><script src="/ap/handling.js"></script><script src="/ap/compact-tiles.js"></script><script src="/ap/compact-renderer.js"></script><script src="/ap/redux-cars.js"></script><script src="/ap/compact-audio.js"></script><script src="/ap/redux-race.js"></script><script src="/ap/redux.js"></script><script src="/ap/ap-inject.js"> at the top of index.html's
 *     <head>. Nothing else of the game is modified: the overlay observes the
 *     engine worker's messages and reads its shared memory from the page.
 *  4. Opens a Chromium window (BrowserWindow) pointing at that server.
 *
 * Why a fixed port? The game stores the ROM in the IndexedDB of the *origin*
 * (http://127.0.0.1:PORT). If the port changed, the ROM would be requested again.
 */
'use strict';

const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const http = require('http');
const { createHash } = require('node:crypto');
const fs = require('fs');
const path = require('path');
const { patchEngineWorker, patchEngineHost } = require('./engine-patch');
const { patchRaceShader } = require('./race-shader');
const { patchCardShader } = require('./card-paint');

// ----------------------------------------------------------------------------
// Configuration
// ----------------------------------------------------------------------------
const PORT = Number(process.env.SCUDAP_PORT) || 47811;
const HOST = '127.0.0.1';
const SMOKE_TEST = process.env.SCUDAP_SMOKE_TEST === '1';
let smokePhase = 'Electron module initialization';
let smokeResultWritten = false;
let smokeStartupWatchdog = null;
function writeSmokeResult(exitCode, message) {
  const resultPath = process.env.SCUDAP_SMOKE_RESULT;
  if (!SMOKE_TEST || !resultPath || smokeResultWritten) return;
  try {
    fs.writeFileSync(resultPath, JSON.stringify({ exitCode, message, phase: smokePhase, timestamp: new Date().toISOString() }), 'utf8');
    smokeResultWritten = true;
    if (smokeStartupWatchdog) clearTimeout(smokeStartupWatchdog);
  } catch (error) {
    console.error('[ScudAP] could not write smoke-test result:', error);
  }
}
if (SMOKE_TEST) {
  smokeStartupWatchdog = setTimeout(() => {
    const message = `startup watchdog expired during ${smokePhase}`;
    console.error('[ScudAP] ' + message);
    writeSmokeResult(1, message);
    app.exit(1);
  }, 65000);
  process.on('uncaughtException', error => {
    const message = `uncaught exception during ${smokePhase}: ${error?.stack || error}`;
    console.error('[ScudAP] ' + message);
    writeSmokeResult(1, message);
    app.exit(1);
  });
  process.on('unhandledRejection', reason => {
    const message = `unhandled rejection during ${smokePhase}: ${reason?.stack || reason}`;
    console.error('[ScudAP] ' + message);
    writeSmokeResult(1, message);
    app.exit(1);
  });
  process.on('exit', code => {
    if (smokeResultWritten) return;
    const resultPath = process.env.SCUDAP_SMOKE_RESULT;
    if (!resultPath) return;
    try {
      fs.writeFileSync(resultPath, JSON.stringify({
        exitCode: code === 0 ? 1 : code,
        message: `process exited before smoke-test completion during ${smokePhase}`,
        phase: smokePhase,
        timestamp: new Date().toISOString(),
      }), 'utf8');
    } catch (_) { /* process is exiting; no further recovery is possible */ }
  });
}
const ORIGIN = `http://${HOST}:${PORT}`;

// Development: client/game ; packaged: resources/game
const GAME_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'game')
  : path.join(__dirname, '..', 'game');
const OVERLAY_DIR = path.join(__dirname, 'overlay');
function userDirectory() {
  if (process.platform!=='win32' || SMOKE_TEST) return app.getPath('userData');
  try { return require('./storage-manager').configureWindowsStorage(app); }
  catch (error) {
    dialog.showErrorBox('Scud Race Redux', 'Cannot open local data. Close other copies of the game and try again.\n'+error.message);
    app.exit(1);
    throw error;
  }
}
const USER_DIR=userDirectory();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wgsl': 'text/plain; charset=utf-8',
  '.glsl': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

// Chromium command-line switches
app.commandLine.appendSwitch('disable-renderer-backgrounding');
if (process.env.SCUDAP_UNSAFE_WEBGPU === '1') {
  // Only for GPUs/drivers outside Chromium's allowlist.
  app.commandLine.appendSwitch('enable-unsafe-webgpu');
}

// ----------------------------------------------------------------------------
// Single instance (prevents two windows fighting over the same port)
// ----------------------------------------------------------------------------
const primaryInstance=app.requestSingleInstanceLock();
if (!primaryInstance) {
  app.quit();
}

let mainWindow = null;
const replayStore = require('./replay-store');
const legacyReplays=replayStore.directory(app);
const localData=require('./storage-manager').createStorage(USER_DIR,legacyReplays);
let dataReady=false;
const prepareData=primaryInstance && !SMOKE_TEST ? localData.init().then(()=>{dataReady=true;}).catch(error=>{
  console.warn('Storage setup failed. Keeping original paths.',error);
}) : Promise.resolve();


// ----------------------------------------------------------------------------
// Local HTTP server
// ----------------------------------------------------------------------------
/** Resolves a URL path inside a base folder, blocking "../" traversal. */
function safeJoin(baseDir, urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch (_) { return null; }
  const base = path.resolve(baseDir);
  const full = path.resolve(base, '.' + path.sep + decoded);
  if (full !== base && !full.startsWith(base + path.sep)) return null;
  return full;
}

function securityHeaders(extra = {}) {
  return {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  };
}

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, securityHeaders({ 'Content-Type': type }));
  res.end(body);
}

// The pinned game may stay identical across Redux updates. Only reuse the
// source stat inside this process. HTTP caches must validate the patched bytes.
const preparedFileCache = new Map();
function readPreparedFile(filePath, st, transform, cacheNamespace = '') {
  const key = `${cacheNamespace}:${filePath}`;
  const cached = preparedFileCache.get(key);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) return cached;
  const value = transform(fs.readFileSync(filePath, 'utf8'));
  const etag = '"redux-' + createHash('sha256').update(value).digest('hex') + '"';
  const prepared = { mtimeMs: st.mtimeMs, size: st.size, value, etag };
  preparedFileCache.set(key, prepared);
  return prepared;
}

function assetCacheHeaders(filePath, st, req, res, preparedTag) {
  let headers = {};
  if (filePath.startsWith(USER_DIR)) {
    headers['Cache-Control'] = 'no-store';
  } else if (['.html', '.txt', '.md'].includes(path.extname(filePath).toLowerCase())) {
    headers['Cache-Control'] = 'no-cache';
  } else {
    headers['Cache-Control'] = 'public, max-age=0, must-revalidate';
  }
  const ext = path.extname(filePath).toLowerCase();
  if (ext !== '.html' && !filePath.startsWith(USER_DIR)) {
    const etag = preparedTag || `"${app.getVersion()}-${st.size}-${st.mtimeMs}"`;
    headers.ETag = etag;
    const validators = (req.headers['if-none-match'] || '').split(',').map(value => value.trim());
    if (validators.includes(etag) || validators.includes('*')) {
      res.writeHead(304, securityHeaders(headers));
      res.end();
      return false;
    }
  }
  return headers;
}

function serveFile(req, res, filePath) {
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    function sendPrepared({ value, etag }) {
      const headers = assetCacheHeaders(filePath, st, req, res, etag);
      if (headers === false) return;
      res.writeHead(200, securityHeaders({ ...headers, 'Content-Type': type, 'Content-Length': Buffer.byteLength(value) }));
      return req.method === 'HEAD' ? res.end() : res.end(value);
    }

    // Use this desktop release number for the embedded game's version and room compatibility.
    if (filePath.startsWith(GAME_DIR) && path.basename(filePath) === 'version.js') {
      const { patchVersion } = require('./menu-patch');
      const src = readPreparedFile(filePath, st, value => patchVersion(value, app.getVersion()), app.getVersion());
      return sendPrepared(src);
    }

    if (filePath.startsWith(GAME_DIR) && path.basename(filePath) === 'engine-host.js') {
      const src = readPreparedFile(filePath, st, patchEngineHost);
      return sendPrepared(src);
    }

    if (filePath.startsWith(GAME_DIR) && ['room.js', 'audio.js', 'audio-worklet.js', 'main.js', 'central-link-net.js', 'nvram.js', 'input.js', 'webgpu-renderer.js', 'controller-tilt.js', 'touch-tilt.js', 'room-ui.js', 'ffb-helper.js'].includes(path.basename(filePath))) {
      const name = path.basename(filePath);
      const src = readPreparedFile(filePath, st, value => require('./menu-patch').patch(name, value), app.getVersion());
      return sendPrepared(src);
    }

    if (filePath === path.join(GAME_DIR, 'shaders', 'compose.wgsl') ||
        filePath === path.join(GAME_DIR, 'shaders', 'r3d.wgsl')) {
      const name = path.basename(filePath);
      const transform = name === 'r3d.wgsl' ? patchRaceShader : patchCardShader;
      let shader;
      try {
        shader = readPreparedFile(filePath, st, transform);
      } catch (error) {
        console.error('[ScudAP] Failed to prepare ' + name, error);
        return send(res, 500, 'Failed to prepare ' + name);
      }
      return sendPrepared(shader);
    }

    // Game engine-worker.js: re-report the arcade RAM pointer once main() has set it up
    // (the stock worker only sends it in 'ready', before main(), when it is still 0).
    if (filePath.startsWith(GAME_DIR) && path.basename(filePath) === 'engine-worker.js') {
      const src = readPreparedFile(filePath, st, patchEngineWorker);
      return sendPrepared(src);
    }

    // Game index.html: inject the Archipelago layer at the top of <head>.
    if (filePath.startsWith(GAME_DIR) && ext === '.html') {
      const html = readPreparedFile(filePath, st, value => {
        let injected = require('./menu-patch').patchReduxRaceHtml(require('./menu-patch').patchBuildVersionHtml(value, app.getVersion()));
        const tag = `<script src="/ap/vehicles.js"></script><script src="/ap/redux-profiles.js"></script><script src="/ap/chassis.js"></script><script src="/ap/handling.js"></script><script src="/ap/compact-tiles.js"></script><script src="/ap/compact-renderer.js"></script><script src="/ap/redux-cars.js"></script><script src="/ap/compact-audio.js"></script><script src="/ap/redux-race.js"></script><script src="/ap/redux.js"></script><script src="/ap/redux-menu.js"></script><script src="/ap/redux-panels.js"></script><script src="/ap/split-lobby.js"></script><script src="/ap/split-studio.js"></script><script src="/ap/split-race.js"></script><script src="/ap/split-ui.js"></script><script src="/ap/replay-format.js"></script><script src="/ap/replay-storage.js"></script><script src="/ap/replay-cache.js"></script><script src="/ap/replay-frames.js"></script><script src="/ap/replay-camera.js"></script><script src="/ap/link-paint.js"></script><script src="/ap/redux-replays.js"></script><script src="/ap/replay-library.js"></script><script src="/ap/ghost-track.js"></script><script src="/ap/ghost-renderer.js"></script><script src="/ap/ghost-battle.js"></script><script src="/ap/ghost-ui.js"></script><script src="/ap/ap-inject.js" data-client-version="${app.getVersion()}"></script><link rel="stylesheet" href="/ap/menu.css"><style id="scudap-build-version-style">#buildVersion time{display:none!important}</style><script defer src="/ap/motion.js"></script>`;
        injected = /<head[^>]*>/i.test(injected)
          ? injected.replace(/<head[^>]*>/i, (m) => `${m}\n${tag}`)
          : tag + injected;
        return injected.replace(/<aside id="projectSupport"[^>]*>[\s\S]*?<\/aside>/, `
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
      }, app.getVersion());
      return sendPrepared(html);
    }

    const cacheHeaders = assetCacheHeaders(filePath, st, req, res);
    if (cacheHeaders === false) return;
    res.writeHead(200, securityHeaders({ ...cacheHeaders, 'Content-Type': type, 'Content-Length': st.size }));
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

/** Validate the editable memory map before it can affect live RAM access. */
function validateAddressDocument(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
  if (!Number.isInteger(value.version) || value.version < 1 || value.version > 100) throw new Error('Invalid map version.');
  if (typeof value.gameRef !== 'string' || !/^[a-f0-9]{7,40}$/i.test(value.gameRef)) throw new Error('Invalid gameRef.');
  if (!value.fields || typeof value.fields !== 'object' || Array.isArray(value.fields)) throw new Error('Missing fields object.');
  const types = new Set(['u8','i8','u16le','u16be','i16le','i16be','u32le','u32be','i32le','i32be','f32le','f32be']);
  for (const [name, field] of Object.entries(value.fields)) {
    if (field === null) continue;
    if (!field || typeof field !== 'object' || !['ram','heap'].includes(field.base)
        || !Number.isSafeInteger(field.offset) || field.offset < 0 || !types.has(field.type)) {
      throw new Error(`Invalid memory field: ${name}`);
    }
    if (field.activeValues !== undefined && (!Array.isArray(field.activeValues)
        || !field.activeValues.every(Number.isFinite))) throw new Error(`Invalid activeValues: ${name}`);
  }
  for (const key of ['courseValues','carValues','transmissionValues','positionValues','overtakeValues','lapValues']) {
    if (value[key] !== undefined && (!value[key] || typeof value[key] !== 'object' || Array.isArray(value[key])
        || !Object.values(value[key]).every(v => typeof v === 'string'))) throw new Error(`Invalid ${key} map.`);
  }
  if (value.positionBase !== undefined && !Number.isFinite(value.positionBase)) throw new Error('Invalid positionBase.');
  return value;
}

/** /ap-user/ routes: read/write the user's addresses.json. */
function handleUserRoute(req, res, rel) {
  if (rel !== 'addresses.json') return send(res, 404, 'Not found');
  const file = dataReady ? localData.at('Archipelago','addresses.json') : path.join(USER_DIR, 'addresses.json');

  if (req.method === 'GET') {
    if (!fs.existsSync(file)) return send(res, 404, 'Not found');
    return serveFile(req, res, file);
  }

  if (req.method === 'PUT') {
    // Protection against other websites in the user's browser: requires the
    // same origin and a custom header (which forces a CORS preflight that we
    // never approve).
    if (req.headers.origin !== ORIGIN || req.headers['x-scudap'] !== '1') {
      return send(res, 403, 'Forbidden');
    }
    let body = '';
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      body += chunk.toString('utf8');
      if (Buffer.byteLength(body, 'utf8') > 1_000_000) {
        tooLarge = true;
        send(res, 413, 'Address map exceeds the 1 MB limit.');
        req.destroy();
      }
    });
    req.on('end', () => {
      if (tooLarge) return;
      let temporary = null;
      try {
        validateAddressDocument(JSON.parse(body));
        fs.mkdirSync(USER_DIR, { recursive: true });
        temporary = file + '.tmp-' + process.pid + '-' + Date.now();
        fs.writeFileSync(temporary, body, { encoding: 'utf8', flag: 'wx' });
        fs.renameSync(temporary, file); // atomic replacement on the same volume
        send(res, 200, 'ok');
      } catch (e) {
        if (temporary) { try { fs.unlinkSync(temporary); } catch (_) { /* already moved */ } }
        send(res, 400, `Invalid address map: ${e.message}`);
      }
    });
    return undefined;
  }
  return send(res, 405, 'Method not allowed');
}

const obs = require('./obs')(ORIGIN, send);

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const url = new URL(req.url, ORIGIN);
        let p = url.pathname;

        if (p === '/obs.json') return obs(req, res);
        if (p.startsWith('/ap-user/')) return handleUserRoute(req, res, p.slice('/ap-user/'.length));
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');

        // Reuse the same app icon shown by the Windows executable and window.
        if (p === '/ap/arcade-wheel.png') {
          return serveFile(req, res, path.join(__dirname, 'icon.png'));
        }

        if (p.startsWith('/ap/')) {
          const f = safeJoin(OVERLAY_DIR, p.slice(4));
          if (f && path.relative(OVERLAY_DIR, f).split(path.sep)[0].toLowerCase() === 'music') return send(res, 404, 'Not found');
          return f ? serveFile(req, res, f) : send(res, 403, 'Forbidden');
        }

        if (p.endsWith('/')) p += 'index.html';
        const f = safeJoin(GAME_DIR, p);
        return f ? serveFile(req, res, f) : send(res, 403, 'Forbidden');
      } catch (e) {
        return send(res, 500, String(e));
      }
    });
    server.on('error', reject);
    server.listen(PORT, HOST, () => resolve(server));
  });
}

// ----------------------------------------------------------------------------
// Window
// ----------------------------------------------------------------------------
function buildMenu() {
  const template = [
    {
      label: 'Game',
      submenu: [
        { role: 'reload', label: 'Reload' },
        { role: 'forceReload', label: 'Force reload' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Full screen' },
        { type: 'separator' },
        { role: 'quit', label: 'Quit' },
      ],
    },
    {
      label: 'Tools',
      submenu: [
        {
          label: 'Open user data folder',
          click: () => shell.openPath(dataReady ? localData.root : USER_DIR),
        },
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Developer tools' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// WebHID is not automatically granted by Electron. The game uses it for
// Sony controller motion input (USB/Bluetooth); select-hid-device is the
// native device-picker bridge for navigator.hid.requestDevice().
function configureHidPermissions() {
  const ses = mainWindow.webContents.session;
  const grantedDevices = new Set();
  const supportedProducts = new Set([0x05c4, 0x09cc, 0x0ce6, 0x0df2]);
  const isAppOrigin = (origin) => {
    try { return new URL(origin).origin === ORIGIN; } catch (_) { return false; }
  };
  const isSupportedHid = (device) =>
    device?.vendorId === 0x054c && supportedProducts.has(device.productId);

  ses.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    if (webContents !== mainWindow?.webContents || !isAppOrigin(requestingOrigin)) return false;
    // Keep permission scope narrow. Notifications are used by the local game UI.
    return permission === 'hid' || permission === 'notifications';
  });

  ses.setDevicePermissionHandler((details) =>
    details.deviceType === 'hid' &&
    isAppOrigin(details.origin) &&
    isSupportedHid(details.device) &&
    grantedDevices.has(details.device.deviceId)
  );

  ses.on('select-hid-device', (event, details, callback) => {
    event.preventDefault();
    if (!mainWindow || !isAppOrigin(details.frame?.url || '')) {
      callback();
      return;
    }

    const devices = (details.deviceList || []).filter(isSupportedHid);
    if (!devices.length) {
      callback();
      return;
    }

    const labels = devices.map((device) => {
      const vendor = device.vendorId.toString(16).padStart(4, '0');
      const product = device.productId.toString(16).padStart(4, '0');
      return `${device.productName || 'Sony controller'} (VID ${vendor} / PID ${product})`;
    });

    dialog.showMessageBox(mainWindow, {
      type: 'question',
      title: 'Select controller',
      message: 'Choose the Sony controller to use for tilt steering.',
      buttons: [...labels, 'Cancel'],
      defaultId: 0,
      cancelId: labels.length,
      noLink: true,
    }).then(({ response }) => {
      const selected = devices[response];
      if (!selected) {
        callback();
        return;
      }
      grantedDevices.add(selected.deviceId);
      callback(selected.deviceId);
    }).catch(() => callback());
  });
}

let stopMotion;
function resetMotion() {
  stopMotion?.();
  stopMotion = null;
}
const lan = require('./lan').createLan();
let listDisplays;
require('electron').ipcMain.handle?.('redux-driver-files',async(event,op,file)=>{
  if (event.sender!==mainWindow?.webContents || event.senderFrame!==event.sender.mainFrame ||
      new URL(event.senderFrame.url).origin!==ORIGIN) throw Error('Invalid driver source.');
  const folder=dataReady?localData.at('Profiles'):path.join(USER_DIR,'Profiles');
  if (op==='snapshot' && dataReady) return localData.backup(file.id,file.driver);
  if (op==='usage' && dataReady) return localData.report();
  if (op==='schedule' && dataReady && typeof file==='boolean') {
    if (file) {
      const choice=await dialog.showMessageBox(mainWindow,{type:'question',buttons:['Cancel','Clear on next launch'],
        defaultId:0,cancelId:0,message:'Clear generated caches on the next launch?',
        detail:'This clears code, web and graphics caches. The first launch may take longer. Drivers, saves, replays, music and ROM data stay intact.'});
      if (choice.response!==1) return localData.report();
    }
    await localData.schedule(file);
    return localData.report();
  }
  if (op==='folder' || op==='backups') {
    if (op==='backups' && !dataReady) throw Error('Backup storage unavailable.');
    const target=op==='backups' ? localData.backups : (dataReady ? localData.root : USER_DIR);
    return require('./storage-manager').openDataFolder(shell,target);
  }
  await fs.promises.mkdir(folder,{recursive:true});
  const filters=[{name:'Scud Race Redux driver',extensions:['json']}];
  const limit=4*1024*1024;
  if (op==='export' && file?.format==='scud-redux-driver' && typeof file.name==='string') {
    const name='Driver-'+file.name.replace(/[^a-zA-Z0-9 _-]/g,'_').slice(0,24)+'.json';
    const text=JSON.stringify(file,null,2);
    if (Buffer.byteLength(text)>limit) throw Error('Profile too large.');
    const result=await dialog.showSaveDialog(mainWindow,{defaultPath:path.join(folder,name),filters});
    if (result.canceled || !result.filePath) return false;
    if (path.extname(result.filePath).toLowerCase()!=='.json') throw Error('Choose a JSON file.');
    await fs.promises.writeFile(result.filePath,text,'utf8');
    return true;
  }
  if (op==='import') {
    const result=await dialog.showOpenDialog(mainWindow,{defaultPath:folder,filters,properties:['openFile']});
    if (result.canceled || !result.filePaths.length) return null;
    const selected=result.filePaths[0];
    if (path.extname(selected).toLowerCase()!=='.json' || (await fs.promises.stat(selected)).size>limit)
      throw Error('Invalid profile file.');
    return JSON.parse(await fs.promises.readFile(selected,'utf8'));
  }
  throw Error('Invalid driver operation.');
});
require('electron').ipcMain.handle?.('redux-displays',event=>{
  if (event.sender!==mainWindow?.webContents || event.senderFrame!==event.sender.mainFrame ||
      new URL(event.senderFrame.url).origin!==ORIGIN) throw Error('Invalid display source.');
  return listDisplays();
});
require('electron').ipcMain.handle?.('redux-lan', (event,op,data) => {
  if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame ||
      new URL(event.senderFrame.url).origin !== ORIGIN) throw Error('Invalid LAN source.');
  return lan.request(op,data);
});
require('electron').ipcMain.handle?.('redux-save-yaml', async (event,name,yaml) => {
  if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame ||
      new URL(event.senderFrame.url).origin !== ORIGIN) throw Error('Invalid export source.');
  if (typeof name!=='string' || !/^[a-zA-Z0-9_-]{1,16}-scudrace[.]yaml$/.test(name) ||
      typeof yaml!=='string' || yaml.length>65536 || !yaml.startsWith('name: ')) throw Error('Invalid YAML.');
  const result=await dialog.showSaveDialog(mainWindow,{
    defaultPath:name,filters:[{name:'Archipelago player',extensions:['yaml']}]
  });
  if (result.canceled || !result.filePath) return false;
  if (!result.filePath.toLowerCase().endsWith('.yaml')) throw Error('Choose a .yaml file.');
  await fs.promises.writeFile(result.filePath,yaml,'utf8');
  return true;
});
require('electron').ipcMain.handle?.('redux-replays', async (event,op,name,data) => {
  if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame ||
      new URL(event.senderFrame.url).origin !== ORIGIN) throw Error('Invalid replay source.');
  if (op==='export') {
    const codec=require('./overlay/replay-format');
    const {record}=await codec.unpack(data);
    const options={defaultPath:codec.filename(record,data),filters:[{name:'Scud Race Replay',extensions:['srr']}]};
    const result=await dialog.showSaveDialog(mainWindow,options);
    if (result.canceled || !result.filePath) return false;
    if (!result.filePath.toLowerCase().endsWith('.srr')) throw Error('Choose a .srr file.');
    await fs.promises.writeFile(result.filePath,data);
    return true;
  }
  return replayStore.request(dataReady?localData.at('Replays'):legacyReplays,op,name,data);
});

require('electron').ipcMain.on('scud-motion-select', (event, slot) => {
  if (event.sender !== mainWindow?.webContents || event.senderFrame?.url !== ORIGIN + '/') return;
  resetMotion();
  if (Number.isInteger(slot) && slot >= 0 && slot < 4) {
    stopMotion = require('./dsu').listen(slot, sample => {
      if (!event.sender.isDestroyed()) event.sender.send('scud-motion-data', sample);
    });
  }
});

function createWindow() {
  mainWindow = new BrowserWindow({
    show: !SMOKE_TEST,
    icon: path.join(__dirname, 'icon.png'),
    width: 1280,
    height: 820,
    minWidth: 640,
    minHeight: 480,
    title: `Scud Race Redux v${app.getVersion()}`,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // the game must not slow down when unfocused
    },
  });

  mainWindow.webContents.on('did-start-loading', resetMotion);
  mainWindow.on('closed', resetMotion);
  mainWindow.on('closed', lan.stop);
  mainWindow.webContents.on('render-process-gone', lan.stop);
  mainWindow.webContents.on('did-start-navigation', (_event,_url,inPlace,mainFrame)=>{
    if (mainFrame && !inPlace) lan.stop();
  });
  configureHidPermissions();

  listDisplays = require('./split-displays').installDisplays(mainWindow,require('electron').screen,ORIGIN,shell);
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });

  if (SMOKE_TEST) smokePhase = 'loading the local game document';
  mainWindow.loadURL(`${ORIGIN}/`);
  mainWindow.on('closed', () => { mainWindow = null; });

  if (SMOKE_TEST) {
    let finished = false;
    const finish = (code, message) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      if (code === 0) console.log('[ScudAP] packaged Electron smoke test passed:', message);
      else console.error('[ScudAP] packaged Electron smoke test failed:', message);
      writeSmokeResult(code, message);
      app.exit(code);
    };
    const timeout = setTimeout(() => finish(1, 'renderer did not finish loading within 30 seconds'), 30000);
    mainWindow.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      if (isMainFrame) finish(1, `main frame failed (${code}): ${description} (${url})`);
    });
    mainWindow.webContents.on('render-process-gone', (_event, details) => {
      finish(1, `renderer exited: ${details.reason} (exit code ${details.exitCode})`);
    });
    mainWindow.webContents.once('did-finish-load', () => {
      smokePhase = 'checking renderer initialization and the patched game shader';
      const deadline = Date.now() + 20000;
      const verify = async () => {
        if (finished) return;
        try {
          const state = await mainWindow.webContents.executeJavaScript(`(async () => {
            // A working overlay alone does not mean the game shaders were served.
            const shader = await fetch('/shaders/r3d.wgsl');
            if (!shader.ok || !(await shader.text()).includes('@fragment fn fs_depth(')) {
              throw new Error('Real3D shader unavailable or unpatched (HTTP ' + shader.status + ')');
            }
            const host = document.getElementById('scudap-host');
            const root = host && host.shadowRoot;
            const expected = ['live', 'checks', 'goal', 'overtakes'];
            return {
              origin: location.origin,
              title: document.title,
              gameCanvas: !!document.getElementById('screen'),
              overlayHost: !!host,
              apClient: !!window.ScudAP?.client,
              apGame: !!window.ScudAP?.game,
              paintUtilities: !!window.ScudAPPaint,
              themeUtilities: !!window.ScudAPThemeUtils,
              themeSelector: !!root?.querySelector('#uiTheme'),
              hudLayer: !!root?.querySelector('#scudapHudLayer'),
              hudWindows: expected.every(id => !!root?.querySelector('.scud-hud-window[data-widget="' + id + '"]')),
              hudSettings: expected.every(id => !!root?.querySelector('#hudWidget_' + id))
            };
          })()`);
          const ready = state.origin === ORIGIN && state.gameCanvas && state.overlayHost
            && state.apClient && state.apGame && state.paintUtilities
            && state.themeUtilities && state.themeSelector
            && state.hudLayer && state.hudWindows && state.hudSettings;
          if (ready) return finish(0, JSON.stringify(state));
          if (Date.now() >= deadline) return finish(1, `renderer initialized incompletely: ${JSON.stringify(state)}`);
        } catch (error) {
          if (Date.now() >= deadline) return finish(1, `renderer check failed: ${error.message}`);
        }
        setTimeout(verify, 250);
      };
      verify();
    });
  }
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  await prepareData;
  if (SMOKE_TEST) smokePhase = 'Electron ready; checking packaged game resources';
  if (!fs.existsSync(path.join(GAME_DIR, 'index.html'))) {
    const message = `Could not find the game at: ${GAME_DIR}`;
    if (SMOKE_TEST) {
      writeSmokeResult(1, message);
      app.exit(1);
      return;
    }
    dialog.showErrorBox(
      'Game not found',
      `Could not find the game at:\n${GAME_DIR}\n\nRun "npm run fetch-game" in the client/ folder before starting.`,
    );
    app.quit();
    return;
  }
  try {
    if (SMOKE_TEST) smokePhase = 'starting the local HTTP server';
    await startServer();
  } catch (e) {
    const message = `Port ${PORT} unavailable (${e.code || e.message}).`;
    if (SMOKE_TEST) {
      writeSmokeResult(1, message);
      app.exit(1);
      return;
    }
    dialog.showErrorBox('Failed to start local server',
      `Port ${PORT} unavailable (${e.code || e.message}).\nSet another one with the SCUDAP_PORT environment variable.`);
    app.quit();
    return;
  }
  if (SMOKE_TEST) {
    // Simulate an upgrade with the same app version and unchanged game checkout.
    smokePhase = 'checking patched game cache after upgrade';
    const st = fs.statSync(path.join(GAME_DIR, 'main.js'));
    const oldTag = '"' + app.getVersion() + '-' + st.size + '-' + st.mtimeMs + '"';
    const request = tag => fetch(ORIGIN + '/main.js', { headers: { 'If-None-Match': tag } });
    const fresh = await request(oldTag);
    if (fresh.status !== 200) throw Error('Pinned source incorrectly validated stale game code');
    const body = await fresh.text();
    const tag = fresh.headers.get('etag');
    if (tag !== '"redux-' + createHash('sha256').update(body).digest('hex') + '"')
      throw Error('Expected cache validator for patched main.js');
    if ((await request(tag)).status !== 304) throw Error('Unchanged game code did not revalidate');
    smokePhase = 'building the application menu';
  }
  buildMenu();
  if (SMOKE_TEST) smokePhase = 'creating the hidden smoke-test BrowserWindow';
  createWindow();
});

app.on('window-all-closed', () => app.quit());
