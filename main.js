// GH Show — main process: windows, screens, saving, and GH Song Book sync.
'use strict';
const { app, BrowserWindow, ipcMain, screen, powerSaveBlocker, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { Store } = require('./src/store');
const songbook = require('./src/songbook');
const backup = require('./src/backup');
const fsImport = require('./src/freeshow-import');
const fsExport = require('./src/freeshow-export');
const AdmZip = require('adm-zip');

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
  backupAuto: true,         // copy to Google Drive a few minutes after changes, and at least daily
  backupKeep: 30,
  backupDir: '',            // optional second copy, e.g. a USB drive
  lastBackup: null,         // { at, ok, message }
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
function saveLibrary() { store.write('library.json', library); scheduleBackup(); }

/* ---------------- backups ---------------- */

let backupTimer = null, backupBusy = false;
function scheduleBackup() {
  if (!config.backupAuto) return;
  clearTimeout(backupTimer);
  backupTimer = setTimeout(() => runBackup('auto').catch(() => {}), 3 * 60 * 1000);
}
function tellOperator(ch, data) { if (operator && !operator.isDestroyed()) operator.webContents.send(ch, data); }
async function runBackup(reason, label) {
  if (backupBusy) return config.lastBackup;
  backupBusy = true;
  const snap = backup.snapshot({ version: app.getVersion(), library, config });
  const result = { at: Date.now(), ok: true, summary: backup.summary(snap), where: [], message: '' };
  try {
    if (config.token) {
      try { const r = await backup.toDrive(config, snap, label); result.where.push('Google Drive'); result.driveName = r.name; }
      catch (e) { result.ok = false; result.message = e.message; if (e.signin) { config.token = ''; } }
    } else if (reason === 'manual') { result.ok = false; result.message = 'Sign in to GH Song Book to back up to Google Drive.'; }
    if (config.backupDir) {
      try { backup.toFolder(config.backupDir, snap); result.where.push('your backup folder'); }
      catch (e) { result.ok = false; result.message = (result.message ? result.message + ' ' : '') + "Couldn't save to the backup folder: " + e.message; }
    }
    if (!result.where.length && !result.message) result.message = 'Nothing to back up to yet.';
    if (result.where.length || reason === 'manual') { config.lastBackup = result; saveConfig(); }
    tellOperator('backup-status', result);
    return result;
  } finally { backupBusy = false; }
}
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
    // never let an empty reply wipe the songs on this computer
    if (!r.songs.length && (library.songs || []).length > 3) throw new Error('GH Song Book sent back no songs, so the songs on this computer were kept. Check the Songs sheet.');
    const changed = JSON.stringify([library.songs, library.schedule]) !== JSON.stringify([r.songs, r.schedule]);
    library = { ...library, songs: r.songs, schedule: r.schedule, songbookSetlist: r.setlist, syncedAt: Date.now() };
    if (r.firebase) config.firebase = r.firebase;
    store.write('library.json', library);
    if (changed) scheduleBackup();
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

ipcMain.handle('backup-now', () => runBackup('manual'));
ipcMain.handle('backup-list', () => backup.listDrive(config));
ipcMain.handle('backup-pick-folder', async () => {
  const r = await dialog.showOpenDialog(operator, { title: 'Choose a folder for backup copies (for example a USB drive)', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return publicConfig();
  config.backupDir = r.filePaths[0]; saveConfig();
  return publicConfig();
});
ipcMain.handle('backup-open-drive', (e, url) => { if (/^https:\/\/drive\.google\.com\//.test(String(url))) shell.openExternal(url); return true; });
ipcMain.handle('backup-restore', async (e, { id, fromFile }) => {
  let snap;
  if (fromFile) {
    const r = await dialog.showOpenDialog(operator, { title: 'Restore GH Show from a backup file', filters: [{ name: 'GH Show backup', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    snap = backup.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
  } else snap = await backup.fromDrive(config, id);
  // keep a copy of what is here now, so a restore can be undone
  const now = backup.snapshot({ version: app.getVersion(), library, config });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.writeFileSync(path.join(store.backupDir, `before-restore-${stamp}.json`), JSON.stringify(now));
  library = { ...snap.library };
  const keep = { token: config.token, me: config.me, projectorDisplay: config.projectorDisplay, stageDisplay: config.stageDisplay, outputsAsWindows: config.outputsAsWindows, songbookUrl: config.songbookUrl, apiBibleKey: config.apiBibleKey, lastBackup: config.lastBackup };
  config = { ...DEFAULT_CONFIG, ...snap.config, ...keep };
  store.write('library.json', library); saveConfig();
  return { restored: backup.summary(snap), at: snap.at };
});
/* ---------------- import and export ---------------- */

const SONG_FILES = [{ name: 'Songs (FreeShow, ChordPro, text)', extensions: ['show', 'project', 'shows', 'json', 'zip', 'cho', 'chordpro', 'crd', 'chopro', 'pro', 'txt'] }];
function readFiles(paths) {
  const items = [], errors = [];
  const walk = (p) => {
    const st = fs.statSync(p);
    if (st.isDirectory()) { for (const f of fs.readdirSync(p)) walk(path.join(p, f)); return; }
    if (!/\.(show|project|shows|json|zip|cho|chordpro|crd|chopro|pro|txt)$/i.test(p)) return;
    try { items.push(...fsImport.readAny(path.basename(p), fs.readFileSync(p), AdmZip)); }
    catch (e) { errors.push(`${path.basename(p)}: ${e.message.replace(/^[^:]+: /, '')}`); }
  };
  paths.forEach(walk);
  return { items, errors };
}
ipcMain.handle('import-pick', async (e, { folder }) => {
  const r = await dialog.showOpenDialog(operator, folder
    ? { title: 'Choose a folder of FreeShow .show files', properties: ['openDirectory'] }
    : { title: 'Choose songs to import', filters: SONG_FILES, properties: ['openFile', 'multiSelections'] });
  if (r.canceled || !r.filePaths.length) return null;
  return readFiles(r.filePaths);
});
const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
ipcMain.handle('import-commit', async (e, { songs, toSongBook }) => {
  const clean = songs.map((s) => ({ id: s.id || newId(toSongBook ? 'gs' : 'local-'), title: String(s.title).slice(0, 120), artist: String(s.artist || '').slice(0, 120), key: String(s.key || '').slice(0, 8), text: String(s.text || '') }));
  if (toSongBook) {
    if (!config.token) throw new Error('Sign in to GH Song Book first.');
    for (let i = 0; i < clean.length; i += 20) await songbook.post(config.songbookUrl, config.token, { action: 'saveMany', songs: clean.slice(i, i + 20) });
    const r = await songbook.fetchAll(config.songbookUrl, config.token);
    library = { ...library, songs: r.songs, schedule: r.schedule, syncedAt: Date.now() };
  } else {
    const local = library.localSongs || [];
    for (const s of clean) { const i = local.findIndex((x) => x.id === s.id); if (i >= 0) local[i] = s; else local.push(s); }
    library.localSongs = local;
  }
  saveLibrary();
  return library;
});
ipcMain.handle('export', async (e, { format, ids, withChords, name }) => {
  const all = [...(library.songs || []), ...(library.localSongs || [])];
  const songs = ids.map((id) => all.find((s) => s.id === id)).filter(Boolean);
  if (!songs.length) throw new Error('No songs to export.');
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'project' || format === 'text') {
    const ext = format === 'project' ? 'project' : 'txt';
    const r = await dialog.showSaveDialog(operator, { title: 'Export songs', defaultPath: `${fsExport.safeName(name || 'GH Show songs')} ${stamp}.${ext}`, filters: [{ name: format === 'project' ? 'FreeShow project' : 'Text', extensions: [ext] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, format === 'project' ? JSON.stringify(fsExport.toProject(songs, name || 'GH Show')) : fsExport.toPlainText(songs, withChords));
    shell.showItemInFolder(r.filePath);
    return { path: r.filePath, count: songs.length };
  }
  const r = await dialog.showOpenDialog(operator, { title: 'Choose a folder for the song files', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const used = new Set();
  for (const s of songs) {
    let base = fsExport.safeName(s.title), n = 2;
    while (used.has(base.toLowerCase())) base = `${fsExport.safeName(s.title)} (${n++})`;
    used.add(base.toLowerCase());
    if (format === 'shows') fs.writeFileSync(path.join(r.filePaths[0], base + '.show'), JSON.stringify(fsExport.toShow(s)));
    else fs.writeFileSync(path.join(r.filePaths[0], base + '.cho'), fsExport.toChordPro(s));
  }
  shell.openPath(r.filePaths[0]);
  return { path: r.filePaths[0], count: songs.length };
});

ipcMain.handle('reload', () => { if (operator) operator.webContents.reload(); return true; });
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

  // a daily copy even when nothing was changed
  setTimeout(() => { const lb = config.lastBackup; if (config.backupAuto && (!lb || !lb.ok || Date.now() - lb.at > 20 * 3600 * 1000)) runBackup('daily').catch(() => {}); }, 60 * 1000);
  setInterval(() => { const lb = config.lastBackup; if (config.backupAuto && lb && Date.now() - lb.at > 24 * 3600 * 1000) runBackup('daily').catch(() => {}); }, 3600 * 1000);

  screen.on('display-added', placeOutputs);
  screen.on('display-removed', placeOutputs);
  screen.on('display-metrics-changed', () => { if (operator) operator.webContents.send('displays', describeDisplays()); });
});

app.on('second-instance', () => { if (operator) { if (operator.isMinimized()) operator.restore(); operator.focus(); } });

app.on('before-quit', () => {
  try { store.write('session.json', { ...sessionCache, cleanExit: true, at: Date.now() }); } catch (e) { /* ignore */ }
});

app.on('window-all-closed', () => app.quit());

// Developer self-test: GHSHOW_SMOKE=<folder for screenshots> GHSHOW_SMOKE_SCRIPT=<script> runs a scripted check and quits.
if (process.env.GHSHOW_SMOKE && process.env.GHSHOW_SMOKE_SCRIPT) {
  app.whenReady().then(() => setTimeout(async () => {
    try {
      operator.removeAllListeners('close');
      await require(path.resolve(process.env.GHSHOW_SMOKE_SCRIPT))({ app, operator, outputs, out: process.env.GHSHOW_SMOKE, runBackup: (r) => runBackup(r) });
    } catch (e) { console.error('SMOKE FAILED', e); }
    app.exit(0);
  }, 3500));
}
