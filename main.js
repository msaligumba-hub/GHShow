// GH Show — main process: windows, screens, saving, and GH Song Book sync.
'use strict';
const { app, BrowserWindow, ipcMain, screen, powerSaveBlocker, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { Store } = require('./src/store');
const songbook = require('./src/songbook');

if (!app.requestSingleInstanceLock()) { app.quit(); }

let store, config, library, operator = null;
const outputs = { projector: null, stage: null };
let lastShow = { projector: null, stage: null };
let sessionTimer = null;

const DEFAULT_CONFIG = {
  songbookUrl: songbook.DEFAULT_URL,
  token: '',
  me: null,
  projectorDisplay: null,   // display id, or null = pick automatically
  stageDisplay: null,
  outputsAsWindows: false,  // for trying GH Show on a single screen
  background: { type: 'image', file: '01-midnight.jpg' },
  maxLines: 4,
  textSize: 'Large',
  transition: 'Fade',
  stopShows: 'logo',       // logo | background | black
};

function backgroundsDir() {
  return app.isPackaged ? path.join(process.resourcesPath, 'backgrounds') : path.join(__dirname, 'assets', 'backgrounds');
}
function listBackgrounds() {
  const dir = backgroundsDir();
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp|mp4|webm)$/i.test(f)).sort(); } catch (e) { /* none yet */ }
  return files.map((f) => ({
    file: f,
    type: /\.(mp4|webm)$/i.test(f) ? 'video' : 'image',
    name: f.replace(/\.[^.]+$/, '').replace(/^(motion-)?\d+-/, '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    url: pathToFileURL(path.join(dir, f)).toString(),
  }));
}
function logoDataUrl() {
  try { return 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'assets', 'logo.png.b64'), 'utf8').trim(); } catch (e) { return ''; }
}

/* ---------------- screens ---------------- */

function pickDisplays() {
  const all = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();
  const others = all.filter((d) => d.id !== primary.id);
  const byId = (id) => all.find((d) => d.id === id) || null;
  let proj = config.projectorDisplay != null ? byId(config.projectorDisplay) : others[0] || null;
  let stage = config.stageDisplay != null ? byId(config.stageDisplay) : others[1] || null;
  if (config.stageDisplay === -1) stage = null;                 // "no stage screen"
  if (proj && stage && proj.id === stage.id) stage = null;
  return { all, primary, proj, stage };
}

function describeDisplays() {
  const { all, primary, proj, stage } = pickDisplays();
  return all.map((d, i) => ({
    id: d.id,
    n: i + 1,
    label: `Screen ${i + 1} · ${d.size.width}×${d.size.height}${d.id === primary.id ? ' · main' : ''}`,
    primary: d.id === primary.id,
    role: proj && d.id === proj.id ? 'projector' : stage && d.id === stage.id ? 'stage' : d.id === primary.id ? 'operator' : 'none',
  }));
}

function makeOutput(role, display) {
  const asWindow = config.outputsAsWindows || !display;
  const w = new BrowserWindow({
    show: false,
    frame: asWindow,
    title: role === 'projector' ? 'GH Show · Projector' : 'GH Show · Stage',
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    width: 960, height: 540,
    ...(display && !asWindow ? { x: display.bounds.x, y: display.bounds.y, width: display.bounds.width, height: display.bounds.height } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  w.loadFile(path.join(__dirname, 'renderer', 'output.html'), { query: { role } });
  w.once('ready-to-show', () => {
    if (display && !asWindow) { w.setBounds(display.bounds); w.setFullScreen(true); w.setAlwaysOnTop(true, 'screen-saver'); }
    w.showInactive();
    if (lastShow[role]) w.webContents.send('show', lastShow[role]);
  });
  w.on('closed', () => { if (outputs[role] === w) outputs[role] = null; });
  return w;
}

function placeOutputs() {
  const { proj, stage } = pickDisplays();
  for (const role of ['projector', 'stage']) {
    const want = role === 'projector' ? proj : stage;
    const old = outputs[role];
    if (old && !old.isDestroyed()) { old.destroy(); }
    outputs[role] = null;
    if (want || config.outputsAsWindows) outputs[role] = makeOutput(role, config.outputsAsWindows ? null : want);
  }
  if (operator && !operator.isDestroyed()) operator.webContents.send('displays', describeDisplays());
}

/* ---------------- operator window ---------------- */

function createOperator() {
  operator = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 700,
    title: 'GH Show',
    backgroundColor: '#14171c',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  operator.loadFile(path.join(__dirname, 'renderer', 'operator.html'));
  operator.once('ready-to-show', () => { operator.maximize(); operator.show(); });
  operator.on('close', (e) => {
    const r = dialog.showMessageBoxSync(operator, { type: 'question', buttons: ['Close GH Show', 'Cancel'], defaultId: 1, cancelId: 1, message: 'Close GH Show?', detail: 'The projector and stage screens will go dark.' });
    if (r !== 0) e.preventDefault();
  });
  operator.on('closed', () => { operator = null; app.quit(); });
}

/* ---------------- saving ---------------- */

function saveConfig() { store.write('config.json', config); }
function saveLibrary() { store.write('library.json', library); }
function saveSession(extra) {
  clearTimeout(sessionTimer);
  sessionTimer = setTimeout(() => {
    try { store.write('session.json', { cleanExit: false, at: Date.now(), ...readSession(), ...extra }); } catch (e) { /* ignore */ }
  }, 150);
}
let sessionCache = {};
function readSession() { return sessionCache; }

/* ---------------- IPC ---------------- */

function publicConfig() { const c = { ...config }; c.signedIn = !!config.token; delete c.token; return c; }

ipcMain.handle('init', () => {
  const prev = store.read('session.json', null);
  const recovery = prev && prev.cleanExit === false && prev.position ? prev : null;
  sessionCache = { position: prev && prev.position, live: prev && prev.live };
  saveSession({});
  return {
    version: app.getVersion(),
    config: publicConfig(),
    library,
    displays: describeDisplays(),
    backgrounds: listBackgrounds(),
    logo: logoDataUrl(),
    recovery,
    dataDir: store.dir,
  };
});

ipcMain.on('show', (e, payload) => {
  // payload: { projector: {...}, stage: {...}, position: {...} }
  for (const role of ['projector', 'stage']) {
    if (!payload[role]) continue;
    lastShow[role] = payload[role];
    const w = outputs[role];
    if (w && !w.isDestroyed()) w.webContents.send('show', payload[role]);
  }
  if (payload.position) { sessionCache.position = payload.position; saveSession({ position: payload.position }); }
});

ipcMain.handle('set-config', (e, patch) => {
  const screensChanged = ['projectorDisplay', 'stageDisplay', 'outputsAsWindows'].some((k) => k in patch && patch[k] !== config[k]);
  config = { ...config, ...patch };
  delete config.signedIn;
  saveConfig();
  if (screensChanged) placeOutputs();
  return publicConfig();
});

ipcMain.handle('save-library', (e, lib) => {
  library = { ...library, ...lib };
  saveLibrary();
  return true;
});

ipcMain.handle('signin', async (e, { name, pin, url }) => {
  const r = await songbook.signIn(url || config.songbookUrl, String(name || '').trim(), String(pin || ''));
  config.token = r.token; config.me = r.me;
  if (url) config.songbookUrl = url;
  saveConfig();
  return publicConfig();
});

ipcMain.handle('signout', () => { config.token = ''; config.me = null; saveConfig(); return publicConfig(); });

ipcMain.handle('sync', async () => {
  if (!config.token) throw new Error('Sign in to GH Song Book first.');
  try {
    const r = await songbook.fetchAll(config.songbookUrl, config.token);
    library = { ...library, songs: r.songs, schedule: r.schedule, songbookSetlist: r.setlist, syncedAt: Date.now() };
    saveLibrary();
    try { store.dailyBackup(); } catch (err) { /* not fatal */ }
    return library;
  } catch (err) {
    if (err.signin) { config.token = ''; saveConfig(); }
    throw err;
  }
});

ipcMain.handle('displays', () => describeDisplays());

ipcMain.handle('identify', () => {
  const ds = screen.getAllDisplays();
  ds.forEach((d, i) => {
    const w = new BrowserWindow({ x: d.bounds.x + 40, y: d.bounds.y + 40, width: 320, height: 240, frame: false, alwaysOnTop: true, transparent: false, backgroundColor: '#ffb35c', focusable: false, skipTaskbar: true, webPreferences: { sandbox: true } });
    w.loadURL('data:text/html,' + encodeURIComponent(`<body style="margin:0;display:grid;place-items:center;height:100vh;font:700 160px Segoe UI,sans-serif;color:#1a1206">${i + 1}</body>`));
    setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 3000);
  });
  return true;
});

ipcMain.handle('open-data-folder', () => shell.openPath(store.dir));
ipcMain.handle('clean-exit', () => { store.write('session.json', { ...sessionCache, cleanExit: true, at: Date.now() }); return true; });

/* ---------------- start ---------------- */

app.whenReady().then(() => {
  store = new Store(app.getPath('userData'));
  config = { ...DEFAULT_CONFIG, ...store.read('config.json', {}) };
  library = store.read('library.json', { songs: [], schedule: [], services: {}, syncedAt: 0 });
  try { store.dailyBackup(); } catch (e) { /* first run */ }

  powerSaveBlocker.start('prevent-display-sleep');
  createOperator();
  placeOutputs();

  screen.on('display-added', placeOutputs);
  screen.on('display-removed', placeOutputs);
  screen.on('display-metrics-changed', () => { if (operator) operator.webContents.send('displays', describeDisplays()); });
});

app.on('second-instance', () => { if (operator) { if (operator.isMinimized()) operator.restore(); operator.focus(); } });

app.on('before-quit', () => {
  try { store.write('session.json', { ...sessionCache, cleanExit: true, at: Date.now() }); } catch (e) { /* ignore */ }
});

app.on('window-all-closed', () => app.quit());

// Developer self-test: GHSHOW_SMOKE=<folder> takes screenshots of every window and quits.
if (process.env.GHSHOW_SMOKE) {
  app.whenReady().then(() => setTimeout(async () => {
    const out = process.env.GHSHOW_SMOKE;
    const snap = async (w, name) => { if (w && !w.isDestroyed()) fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
    const key = (k, mods = []) => { operator.webContents.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: mods }); operator.webContents.sendInputEvent({ type: 'char', keyCode: k, modifiers: mods }); operator.webContents.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: mods }); };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    operator.removeAllListeners('close');
    await snap(operator, '1-operator-start');
    await operator.webContents.executeJavaScript("document.querySelectorAll('dialog[open]').forEach(d=>d.close());document.activeElement&&document.activeElement.blur();");
    key('Space'); await wait(1500);
    await snap(operator, '2-operator-live'); await snap(outputs.projector, '2-projector'); await snap(outputs.stage, '2-stage');
    key('C'); await wait(1200);
    await snap(operator, '3-operator-chorus'); await snap(outputs.projector, '3-projector-chorus'); await snap(outputs.stage, '3-stage-chorus');
    key('L'); await wait(1000); await snap(outputs.projector, '4-projector-logo');
    key('L'); await wait(600); key('Escape', ['shift']); await wait(1200); await snap(operator, '5-operator-stopped'); await snap(outputs.projector, '5-projector-stopped'); await snap(outputs.stage, '5-stage-stopped');
    key('Space'); await wait(800); await snap(outputs.projector, '6-projector-space-after-stop');
    app.exit(0);
  }, 3500));
}
