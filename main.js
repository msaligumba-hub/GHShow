// GH Show — main process: windows, screens, saving, and GH Song Book sync.
'use strict';
const { app, BrowserWindow, ipcMain, screen, powerSaveBlocker, shell, dialog, session, utilityProcess, desktopCapturer } = require('electron');
// videos (including YouTube) start with sound on the projector without a click
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pathToFileURL } = require('url');
const { Store } = require('./src/store');
const songbook = require('./src/songbook');
const backup = require('./src/backup');
const fsImport = require('./src/freeshow-import');
const fsExport = require('./src/freeshow-export');
const AdmZip = require('adm-zip');
const bible = require('./src/bible');
const { setupVoice } = require('./src/voice');
const voiceLink = require('./src/voicelink');
const bibleImport = require('./src/bibleimport');
const crypto = require('crypto');
const { Media } = require('./src/media');
const { ShowServer } = require('./src/server');
const { LeaderFollow } = require('./src/leader');
const { READ, tidy, withCanva } = require('./src/canvatext');
const { PptShow, pptWant } = require('./src/pptshow');
const { setupUpdates } = require('./src/updater');
const QRCode = require('qrcode');

if (!app.requestSingleInstanceLock()) { app.quit(); }

let store, config, library, media, server, leader, operator = null;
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
  maxLines: 3,               // most lines on one slide; longer parts are split (⚙ Settings → Presenting, or Edit song)
  textSize: 'Large',
  stageSize: 'Normal',      // the stage screen's words: 'Normal', 'Large' or 'Extra large'
  stageChords: true,
  transition: 'Fade',
  outputsOff: { projector: false, stage: false },   // turned off: GH Show lets go of that screen so Windows can use it
  stopShows: 'logo',       // logo | background | black | media
  stopMedia: null,          // { id } picture or video from Media shown after Stop presenting
  stopSound: false,         // play that video's sound
  backupAuto: true,         // copy to Google Drive a few minutes after changes, and at least daily
  backupKeep: 30,
  backupDir: '',            // optional second copy, e.g. a USB drive
  lastBackup: null,         // { at, ok, message }
  apiBibleKey: '',          // free key from api.bible, for NASB, NKJV…
  onlineBibles: [],         // [{ id, abbr, name, lang }] chosen from API.Bible
  bibleMain: 'KJV',
  bibleSecond: 'ADB',
  voiceBible: 'NASB1995',   // the version a spoken reference opens in
  voiceMic: '',             // what the voice command hears: '' = default microphone, 'computer' = the computer's own sound
  voiceSendTo: '',          // voice laptop: the church computer that shows the verses ('' = show them here)
  voiceSendToken: '',
  voiceEngine: 'offline',   // 'offline' (Whisper on this computer) or 'elevenlabs' (online, paid)
  voiceLanguage: 'en',      // ElevenLabs: 'en', 'en+fil' or 'auto'
  elevenKey: '',            // ElevenLabs API key; stays on this computer, never backed up
  // how words look on the projector (Settings → Text style)
  textStyle: { tpl: 'Classic', size: 'L', weight: 'Bold', font: 'Inter', pos: 'Center', eff: 'Shadow', color: '#ffffff', caps: false },
  bibleStyle: { tpl: 'Scripture', size: 'S', weight: 'Regular', font: 'Merriweather', pos: 'Center', eff: 'Shadow', color: '#fff1c9', caps: false },
  songStyles: {},           // songId -> style for "this song only", or { ref: template name }
  myTemplates: [],          // [{ name, style }] saved by the team, like FreeShow templates
  favoriteFonts: ['Inter', 'Merriweather'],
  theme: { mode: 'Dark', accent: '#ffb35c', big: false, phones: true },
  logo: { id: 'seal', size: 'Centered', bg: '#000000', stage: 'stage', obs: 'none' },
  keys: {},                 // action -> key, only the ones changed from the defaults
  backupImages: true,
  // the web server for OBS and phones
  serverOn: true,
  serverPort: 5050,
  obsLyrics: true,          // /broadcast: lyrics only, see-through, for OBS
  obsMain: true,            // /projector: the same as the projector screen
  // the OBS lower third has its own look, so changes to the projector's text style never touch the livestream
  obsStyle: { font: 'Inter', px: 46, weight: 'Bold', color: '#ffffff', caps: false, band: 'Box', bandColor: '#080a0e', bandOpacity: 72, pos: 'Bottom', align: 'Center', margin: 5, full: false, showRef: true, showSlides: true, keepOnBlack: true },
  phonePin: '',
  phonesAllowNew: true,
  devices: [],              // [{ id, token, name, role, added, lastSeen }]
  followLeader: false,
  autoUpdate: true,         // download new versions from GitHub in the background; install on restart      // projector follows GH Song Book's instant leader mode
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
  // Canva's own toolbar (page number, arrows, zoom) is kept off the screen. It is only made see-through,
  // so Next and Back can still press its buttons.
  w.webContents.on('did-frame-finish-load', () => {
    for (const f of w.webContents.mainFrame.framesInSubtree.filter(isCanvaFrame)) f.executeJavaScript(HIDE_CANVA_BAR).catch(() => {});
  });
  return w;
}

function placeOutputs() {
  const { proj, stage } = pickDisplays();
  for (const role of ['projector', 'stage']) {
    const want = role === 'projector' ? proj : stage;
    const old = outputs[role];
    if (old && !old.isDestroyed()) { old.destroy(); }
    outputs[role] = null;
    const off = config.outputsOff && config.outputsOff[role];
    if (!off && (want || config.outputsAsWindows)) outputs[role] = makeOutput(role, config.outputsAsWindows ? null : want);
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
  // Google Drive gets the songs and settings plus up to 8 MB of pictures (Google limits how much one request can carry);
  // the backup folder gets up to 25 MB of pictures.
  const snapOf = (maxImages) => backup.snapshot({ version: app.getVersion(), library, config, extras: config.backupImages && maxImages ? { images: media.imagesForBackup(maxImages) } : {} });
  const snap = snapOf(25 * 1024 * 1024);
  const result = { at: Date.now(), ok: true, summary: backup.summary(snap), where: [], message: '' };
  try {
    if (config.token) {
      const driveTry = async (s) => { const r = await backup.toDrive(config, s, label); result.where.push('Google Drive'); result.driveName = r.name; };
      try { await driveTry(snapOf(8 * 1024 * 1024)); }
      catch (e) {
        if (e.signin) { config.token = ''; result.ok = false; result.message = e.message; }
        else {
          // try once more with the songs and settings only, so the important part is safe
          try { await driveTry(snapOf(0)); result.message = 'Pictures were left out of the Google Drive copy (' + e.message + ')'; }
          catch (e2) { result.ok = false; result.message = e2.message; }
        }
      }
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

function publicConfig() { const c = { ...config }; c.signedIn = !!config.token; c.apiBibleKeySet = !!config.apiBibleKey; c.elevenKeySet = !!config.elevenKey; delete c.token; delete c.voiceSendToken; delete c.elevenKey; delete c.apiBibleKey; delete c.deviceId; c.devices = (config.devices || []).map(({ token, ...d }) => d); return c; }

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
  for (const role of ['projector', 'stage', 'broadcast']) {
    if (!payload[role]) continue;
    lastShow[role] = payload[role];
    const w = role === 'broadcast' ? null : outputs[role];
    if (w && !w.isDestroyed()) w.webContents.send('show', payload[role]);
    // the lower third keeps the live Canva page's words when something else (a quick message) is sent
    if (server) server.show(role, role === 'broadcast' ? withCanva(payload[role], lastShow.projector, wordsFor(lastShow.projector)) : payload[role]);
  }
  if (payload.projector) syncPpt(payload.projector, !!(payload.stage && payload.stage.stopped)).catch((e) => console.log('[ppt]', e.message));
  if (payload.position) { sessionCache.position = payload.position; saveSession({ position: payload.position }); }
});

ipcMain.handle('set-config', (e, patch) => {
  const screensChanged = ['projectorDisplay', 'stageDisplay', 'outputsAsWindows', 'outputsOff'].some((k) => k in patch && JSON.stringify(patch[k]) !== JSON.stringify(config[k]));
  config = { ...config, ...patch };
  delete config.signedIn; delete config.apiBibleKeySet; delete config.elevenKeySet;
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

// services (schedules): made in GH Show, saved to GH Song Book for Leaders and Admins, otherwise kept on this computer
const canEditSB = () => !!(config.token && config.me && /^(Admin|Leader)$/.test(config.me.role || ''));
async function refreshSchedule() {
  const r = await songbook.fetchAll(config.songbookUrl, config.token);
  if (r.songs.length || !(library.songs || []).length) library.songs = r.songs;
  library.schedule = r.schedule; library.setlist = r.setlist; library.syncedAt = Date.now();
  saveLibrary();
}
ipcMain.handle('service-save', async (e, sv) => {
  const set = { id: String(sv.id || 's' + Date.now().toString(36)), date: String(sv.date || '').slice(0, 10), name: String(sv.name || 'Service').slice(0, 60), ids: (sv.ids || []).map(String).filter((x) => !x.startsWith('local-')).slice(0, 100), keys: sv.keys || {} };
  const local = sv.local || !canEditSB();
  if (!local) {
    const j = await songbook.post(config.songbookUrl, config.token, { action: 'saveSet', set });
    if (!j.ok) throw new Error(j.error || 'GH Song Book did not save the service.');
    await refreshSchedule();
  } else {
    library.localSchedule = [...(library.localSchedule || []).filter((x) => x.id !== set.id), { ...set, local: true }];
    saveLibrary();
  }
  return { id: set.id, local, schedule: library.schedule, localSchedule: library.localSchedule };
});
ipcMain.handle('service-delete', async (e, { id, local }) => {
  if (local) { library.localSchedule = (library.localSchedule || []).filter((x) => x.id !== id); saveLibrary(); }
  else {
    if (!canEditSB()) throw new Error('Only Leaders and Admins can delete a GH Song Book service.');
    const j = await songbook.post(config.songbookUrl, config.token, { action: 'deleteSet', id });
    if (!j.ok) throw new Error(j.error || 'GH Song Book did not delete the service.');
    await refreshSchedule();
  }
  return { schedule: library.schedule, localSchedule: library.localSchedule || [] };
});
ipcMain.handle('sync', async () => {
  if (!config.token) throw new Error('Sign in to GH Song Book first.');
  try {
    const r = await songbook.fetchAll(config.songbookUrl, config.token);
    // never let an empty reply wipe the songs on this computer
    if (!r.songs.length && (library.songs || []).length > 3) throw new Error('GH Song Book sent back no songs, so the songs on this computer were kept. Check the Songs sheet.');
    const changed = JSON.stringify([library.songs, library.schedule]) !== JSON.stringify([r.songs, r.schedule]);
    library = { ...library, songs: r.songs, schedule: r.schedule, songbookSetlist: r.setlist, syncedAt: Date.now() };
    if (r.firebase && JSON.stringify(r.firebase) !== JSON.stringify(config.firebase)) { config.firebase = r.firebase; saveConfig(); setFollow(); }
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
  if (snap.extras && snap.extras.images) media.restoreImages(snap.extras.images);
  const keep = { token: config.token, me: config.me, projectorDisplay: config.projectorDisplay, stageDisplay: config.stageDisplay, outputsAsWindows: config.outputsAsWindows, outputsOff: config.outputsOff, phonePin: config.phonePin, devices: config.devices, deviceId: config.deviceId, firebase: config.firebase, songbookUrl: config.songbookUrl, apiBibleKey: config.apiBibleKey, voiceSendTo: config.voiceSendTo, voiceSendToken: config.voiceSendToken, elevenKey: config.elevenKey, lastBackup: config.lastBackup };
  config = { ...DEFAULT_CONFIG, ...snap.config, ...keep };
  sizeBibleStyle();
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
// edit one song: into GH Song Book for Leaders and Admins, otherwise a copy kept on this computer
ipcMain.handle('song-save', async (e, { song, where }) => {
  const s = { id: String(song.id), title: String(song.title || 'Untitled').slice(0, 120), artist: String(song.artist || '').slice(0, 120), key: String(song.key || '').slice(0, 8), text: String(song.text || '') };
  if (s.id.startsWith('local-')) {
    library.localSongs = (library.localSongs || []).map((x) => (x.id === s.id ? s : x));
  } else if (where === 'songbook') {
    if (!canEditSB()) throw new Error('Only Leaders and Admins can change songs in GH Song Book.');
    await songbook.post(config.songbookUrl, config.token, { action: 'save', song: s });
    library.songs = (library.songs || []).map((x) => (x.id === s.id ? s : x));
    if (library.songEdits) delete library.songEdits[s.id];
  } else {
    library.songEdits = { ...(library.songEdits || {}), [s.id]: s };
  }
  saveLibrary();
  return library;
});
// The chords window: Ultimate Guitar (or any site) beside GH Show. The person signs in there themselves;
// GH Show never sees the password. It is a plain web window: no GH Show powers, its own saved sign-in.
let chordsWin = null;
function chordsUrl(q) { return 'https://www.ultimate-guitar.com/search.php?search_type=title&value=' + encodeURIComponent(q); }
ipcMain.handle('chords-open', (e, { title, artist, url }) => {
  const target = url && /^https:\/\//.test(url) ? url : chordsUrl([title, artist].filter(Boolean).join(' '));
  if (chordsWin && !chordsWin.isDestroyed()) { chordsWin.loadURL(target); chordsWin.show(); chordsWin.focus(); return true; }
  const wa = screen.getDisplayMatching(operator.getBounds()).workArea;
  const w = Math.round(wa.width * 0.42);
  chordsWin = new BrowserWindow({
    x: wa.x + wa.width - w, y: wa.y, width: w, height: wa.height, title: 'Find chords · GH Show', autoHideMenuBar: true, backgroundColor: '#101216',
    webPreferences: { partition: 'persist:chords', sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  // sign-in pop-ups (Google, Facebook) open in the same signed-in session; anything else opens in the normal browser
  chordsWin.webContents.setWindowOpenHandler(({ url: u }) => (/accounts\.google|facebook\.com|appleid|ultimate-guitar/.test(u) ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: 'persist:chords', sandbox: true } } } : (shell.openExternal(u), { action: 'deny' })));
  chordsWin.on('closed', () => { chordsWin = null; tellOperator('chords-closed', true); });
  chordsWin.loadURL(target);
  return true;
});
// what the person selected on the page; if nothing is selected, the chord sheet on the page (its biggest <pre> block)
ipcMain.handle('chords-grab', async () => {
  if (!chordsWin || chordsWin.isDestroyed()) throw new Error('Open Find chords first.');
  const r = await chordsWin.webContents.executeJavaScript(`(() => {
    const sel = String(getSelection()).trim(); if (sel) return { text: sel, from: 'selection' };
    const pres = [...document.querySelectorAll('pre, code')].map((p) => p.innerText).filter((t) => t.split('\\n').length > 4).sort((a, b) => b.length - a.length);
    return pres[0] ? { text: pres[0], from: 'page' } : { text: '', from: '' };
  })()`, true);
  return { ...r, url: chordsWin.webContents.getURL(), title: chordsWin.webContents.getTitle() };
});
ipcMain.handle('chords-close', () => { if (chordsWin && !chordsWin.isDestroyed()) chordsWin.close(); return true; });
// open a web search for a song's chords in the computer's browser
ipcMain.handle('find-chords', (e, { title, artist, site }) => {
  const q = [title, artist].filter(Boolean).join(' ');
  const url = {
    ug: 'https://www.ultimate-guitar.com/search.php?search_type=title&value=' + encodeURIComponent(q),
    yt: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q + ' chords tutorial'),
  }[site] || 'https://www.google.com/search?q=' + encodeURIComponent(q + ' chords');
  shell.openExternal(url);
  return true;
});
ipcMain.handle('song-revert', (e, id) => { if (library.songEdits) delete library.songEdits[id]; saveLibrary(); return library; });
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

/* ---------------- voice command ---------------- */

let voice = null, voiceOutline = null;
function voiceEngine() {
  if (!voice) voice = setupVoice({
    utilityProcess,
    dir: app.isPackaged ? path.join(process.resourcesPath, 'speech') : path.join(__dirname, 'assets', 'speech'),
    outline: () => voiceOutline || (voiceOutline = bible.getOutline(bibleDir(), 'KJV')),
    engine: () => ({ name: config.voiceEngine, key: config.elevenKey, language: config.voiceLanguage }),
    tell: (m) => tellOperator('voice', m),
  });
  return voice;
}
const fromOperator = (e) => !!operator && !operator.isDestroyed() && e.sender === operator.webContents;
ipcMain.handle('voice-start', (e) => fromOperator(e) && voiceEngine().start());
ipcMain.handle('voice-stop', () => { if (voice) voice.stop(); return true; });
ipcMain.handle('voice-link', async (e, { to, pin } = {}) => {
  if (!fromOperator(e)) return publicConfig();
  if (to) { const l = await voiceLink.pair(to, pin); config.voiceSendTo = l.url; config.voiceSendToken = l.token; }
  else { config.voiceSendTo = ''; config.voiceSendToken = ''; }
  saveConfig(); return publicConfig();
});
ipcMain.handle('voice-send', (e, { ref, verse, version }) => fromOperator(e) && voiceLink.send(config.voiceSendTo, config.voiceSendToken, ref, verse, version));
ipcMain.on('voice-audio', (e, samples) => { if (voice && fromOperator(e)) voice.audio(samples); });

/* ---------------- Bibles ---------------- */

let bibleCache = null;   // API.Bible verses: kept up to 30 days, never backed up (their terms)
const bibleDir = () => bible.builtInDir(process.resourcesPath, app.isPackaged);
// Bibles added from the church's own file (⚙ Settings → Bibles → Add a Bible file). They stay on this computer only:
// never in the app, its downloads or the backups, since the church's permission covers its own use.
const userBibleDir = () => path.join(app.getPath('userData'), 'bibles');
const shipped = () => bible.listBuiltIn(bibleDir());
const added = () => { const own = new Set(shipped().map((b) => b.abbr)); return bible.listBuiltIn(userBibleDir(), { added: true }).filter((b) => !own.has(b.abbr)); };
const dirFor = (abbr) => (added().some((b) => b.abbr === abbr) ? userBibleDir() : bibleDir());
function cacheGet() { if (!bibleCache) bibleCache = store.read('bible-cache.json', {}); return bibleCache; }
function cachePut(k, v) { const c = cacheGet(); c[k] = { ...v, at: Date.now() }; for (const [key, x] of Object.entries(c)) if (Date.now() - x.at > 30 * 864e5) delete c[key]; store.write('bible-cache.json', c); }
const sessionId = crypto.randomUUID();
function deviceId() { if (!config.deviceId) { config.deviceId = crypto.randomUUID(); saveConfig(); } return config.deviceId; }

// Versions the church uses (ASND, MBBTAG, NASB1995, NLT and NLT1996 are built in, see assets/bibles; a built-in one replaces its entry here). Others come from API.Bible
// (⚙ Settings → Bibles); any of them can be added with Paste a verse. Shown with the publisher's own credit line.
const CHURCH_BIBLES = [
  { abbr: 'NASB1995', match: /^NASB\s*(95|1995)$/i, name: 'New American Standard Bible 1995', lang: 'English',
    copyright: 'Scripture quotations taken from the (NASB®) New American Standard Bible®, Copyright © 1960, 1971, 1977, 1995 by The Lockman Foundation. Used by permission. All rights reserved. www.lockman.org' },
  { abbr: 'MBBTAG', match: /^MBB(TAG|05|2012)?$/i, name: 'Magandang Balita Biblia', lang: 'Tagalog',
    copyright: 'Scripture texts are from the Magandang Balita Biblia © 2012 Philippine Bible Society, used with permission.' },
  { abbr: 'ASND', match: /^AS[N]?D$/i, name: 'Ang Salita ng Diyos', lang: 'Tagalog',
    copyright: 'Ang Salita ng Diyos™ (Tagalog Contemporary Bible) Copyright © Biblica, Inc.®' },
];
function versions() {
  const pasted = {};
  Object.values(library.verses || {}).forEach((v) => { const c = CHURCH_BIBLES.find((x) => x.abbr === v.abbr); pasted[v.abbr] = pasted[v.abbr] || { abbr: v.abbr, name: v.name && v.name !== v.abbr ? v.name : c ? c.name : v.abbr, lang: v.lang || (c ? c.lang : 'English'), kind: 'paste', copyright: v.copyright || (c ? c.copyright : '') }; });
  const have = [...shipped(), ...added(), ...(config.onlineBibles || [])];
  for (const h of have) if (h.kind === 'built-in') delete pasted[h.abbr];   // a Bible added from a file replaces its pasted verses
  for (const x of CHURCH_BIBLES) if (!pasted[x.abbr] && !have.some((h) => x.match.test(h.abbr))) pasted[x.abbr] = { abbr: x.abbr, name: x.name, lang: x.lang, kind: 'paste', copyright: x.copyright };
  if (!pasted.TPT) pasted.TPT = { abbr: 'TPT', name: 'The Passion Translation', lang: 'English', kind: 'paste', copyright: 'Scripture quotations marked TPT are from The Passion Translation®. Copyright © 2017, 2018, 2020 by Passion & Fire Ministries, Inc. Used by permission. All rights reserved.' };
  return [...shipped(), ...added(), ...(config.onlineBibles || []).map((b) => ({ ...b, kind: 'online' })), ...Object.values(pasted)];
}
async function getPassage(abbr, ref, { prepare } = {}) {
  const r = typeof ref === 'string' ? bible.parseRef(ref) : ref;
  if (!r) throw new Error(`"${ref}" isn't a Bible reference GH Show understands. Try "John 3:16" or "Juan 3:16-18".`);
  const v = versions().find((x) => x.abbr === abbr);
  if (!v) throw new Error(`${abbr} is not set up on this computer.`);
  if (v.kind === 'built-in') return bible.getBuiltIn(dirFor(abbr), abbr, r);
  const label = bible.refLabel(r, 'English');
  if (v.kind === 'paste') {
    const saved = (library.verses || {})[`${abbr}|${label}`];
    if (!saved) { const e = new Error(`${label} in ${abbr} isn't saved yet. Use Paste a verse to add it.`); e.needPaste = true; throw e; }
    return { abbr, name: v.name, lang: v.lang, ref: label, verses: saved.verses, copyright: saved.copyright || v.copyright };
  }
  const key = `${abbr}|${label}`;
  const hit = cacheGet()[key];
  if (hit && Date.now() - hit.at < 30 * 864e5) return hit;
  if (!config.apiBibleKey) throw new Error('Add your API.Bible key in ⚙ Settings → Bibles to use ' + abbr + '.');
  try {
    const p = await bible.apiPassage(config.apiBibleKey, v, r);
    cachePut(key, p);
    return { ...p, at: Date.now() };
  } catch (e) {
    if (hit) return { ...hit, stale: true };   // offline: an older saved copy is better than nothing
    throw e;
  }
}
ipcMain.handle('bible-versions', () => versions());
// books, chapters and how many verses each chapter has, for browsing without typing
let outlineCache = null;
ipcMain.handle('bible-outline', () => {
  if (outlineCache) return outlineCache;
  const d = bible.getOutline(bibleDir(), 'KJV');
  outlineCache = bible.BOOKS.map((b, i) => ({ i, en: b[0], tl: b[1], ch: d[i] || [] }));
  return outlineCache;
});
ipcMain.handle('bible-parse', (e, text) => { const r = bible.parseRef(text); return r ? { ...r, label: bible.refLabel(r, 'English'), labelTl: bible.refLabel(r, 'Tagalog') } : null; });
ipcMain.handle('bible-get', (e, { abbr, ref }) => getPassage(abbr, ref));
ipcMain.handle('bible-next', (e, { ref }) => {
  // the verse after the last one shown, moving into the next chapter when needed
  const r = bible.parseRef(ref); if (!r) return null;
  const d = bible.getBuiltIn(bibleDir(), 'KJV', { ...r, from: null, to: null });
  const last = r.to || r.from || d.chapterLength;
  if (last < d.chapterLength) return bible.refLabel({ ...r, from: last + 1, to: last + 1 }, 'English');
  try { bible.getBuiltIn(bibleDir(), 'KJV', { book: r.book, chapter: r.chapter + 1, from: 1, to: 1 }); return bible.refLabel({ book: r.book, chapter: r.chapter + 1, from: 1, to: 1 }, 'English'); } catch (err) { return null; }
});
ipcMain.handle('bible-shown', (e, { fums }) => { bible.reportFums(fums, deviceId(), sessionId); return true; });
ipcMain.handle('bible-api-list', async (e, { key }) => {
  const k = key ? String(key).trim() : config.apiBibleKey;
  if (!k) throw new Error('Paste your API.Bible key first.');
  const list = await bible.apiBibles(k);
  config.apiBibleKey = k; saveConfig();
  return list;
});
ipcMain.handle('bible-add-file', async (e, { file } = {}) => {
  let f = process.env.GHSHOW_SMOKE ? file : null;   // tests pass a path; people pick the file
  if (!f) {
    const r = await dialog.showOpenDialog(operator, { title: 'Add a Bible from a file', filters: [{ name: 'Bible file (XML, text or Word)', extensions: ['xml', 'txt', 'docx'] }, { name: 'All files', extensions: ['*'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    f = r.filePaths[0];
  }
  const buf = fs.readFileSync(f);
  if (buf.length > 40 * 1024 * 1024) throw new Error('That file is too big for a Bible file.');
  const { data, report } = bibleImport.buildBible(buf, path.basename(f));
  if (shipped().some((b) => b.abbr === data.abbr)) throw new Error(`${data.abbr} is already built in.`);
  fs.mkdirSync(userBibleDir(), { recursive: true });
  fs.writeFileSync(path.join(userBibleDir(), data.abbr + '.json.gz'), zlib.gzipSync(JSON.stringify(data)));
  bible.forget(data.abbr);
  return { abbr: data.abbr, name: data.name, ...report, versions: versions() };
});
ipcMain.handle('bible-remove-file', (e, { abbr }) => {
  const one = added().find((b) => b.abbr === abbr);
  if (one) { fs.rmSync(path.join(userBibleDir(), one.abbr + '.json.gz'), { force: true }); bible.forget(one.abbr); }
  return versions();
});
ipcMain.handle('bible-set-online', (e, list) => { config.onlineBibles = (list || []).slice(0, 10).map((b) => ({ id: String(b.id), abbr: String(b.abbr), name: String(b.name), lang: String(b.lang || '') })); saveConfig(); return versions(); });
ipcMain.handle('bible-paste', (e, { abbr, name, ref, text, copyright }) => {
  const r = bible.parseRef(ref);
  if (!r) throw new Error('Type a reference like "John 3:16" or "Romans 8:28-30".');
  const label = bible.refLabel(r, 'English');
  // "16 For God so loved…  17 For God sent…" or one verse per line
  const raw = String(text || '').replace(/\r/g, '').trim();
  if (!raw) throw new Error('Paste the verse text first.');
  let verses = [];
  const parts = raw.split(/(?:^|\s)(\d{1,3})\s+(?=\S)/);
  if (parts.length > 2 && r.from) { for (let i = 1; i < parts.length; i += 2) verses.push({ n: +parts[i], text: parts[i + 1].replace(/\s+/g, ' ').trim() }); }
  if (!verses.length) { const lines = raw.split(/\n+/).map((x) => x.trim()).filter(Boolean); verses = lines.length === (r.to - r.from + 1) ? lines.map((t, i) => ({ n: r.from + i, text: t })) : [{ n: r.from || 1, text: raw.replace(/\s+/g, ' ') }]; }
  library.verses = library.verses || {};
  library.verses[`${abbr}|${label}`] = { abbr, name: name || abbr, ref: label, verses, copyright: copyright || '' };
  saveLibrary();
  return { abbr, ref: label, verses };
});
ipcMain.handle('bible-prepare', async (e, { refs, abbrs }) => {
  // fetch the online verses for a service now, so they are saved before Sunday
  let ok = 0, missing = [];
  for (const ref of refs) for (const abbr of abbrs) {
    try { await getPassage(abbr, ref); ok++; } catch (err) { missing.push(`${abbr} ${ref}`); }
  }
  return { ok, missing };
});

/* ---------------- media ---------------- */

const MEDIA_FILES = [{ name: 'Images and videos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'mp4', 'webm', 'mov', 'm4v', 'mkv'] }];
ipcMain.handle('media-list', () => media.list());
ipcMain.handle('media-add', async (e, { folder, wholeFolder }) => {
  const r = await dialog.showOpenDialog(operator, wholeFolder
    ? { title: 'Choose a folder of images or videos', properties: ['openDirectory'] }
    : { title: 'Add images or videos', filters: MEDIA_FILES, properties: ['openFile', 'multiSelections'] });
  if (r.canceled || !r.filePaths.length) return null;
  let files = r.filePaths, into = folder;
  if (wholeFolder) { into = path.basename(r.filePaths[0]); files = fs.readdirSync(r.filePaths[0]).map((f) => path.join(r.filePaths[0], f)).filter((f) => fs.statSync(f).isFile()); }
  return { added: media.addFiles(files, into), ...media.list() };
});
ipcMain.handle('media-drop', (e, { paths, folder }) => ({ added: media.addFiles(paths, folder), ...media.list() }));
ipcMain.handle('media-folder', (e, { action, name, to }) => (action === 'add' ? media.addFolder(name) : action === 'rename' ? media.renameFolder(name, to) : media.deleteFolder(name)));
ipcMain.handle('media-update', (e, { id, patch }) => media.update(id, patch));
ipcMain.handle('media-youtube', async (e, { link, folder, name }) => {
  const fb = await parseFacebook(link);
  if (fb) return media.addOnline({ type: 'facebook', href: fb, name: name || 'Facebook video', folder });
  const v = parseYouTube(link);
  if (!v) throw new Error('That is not a YouTube or Facebook video link. Copy it from the Share button.');
  let title = '';
  try { const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + v.id)); if (r.ok) title = (await r.json()).title || ''; else if (r.status === 401 || r.status === 403) throw new Error('This video does not allow playing outside YouTube (the owner turned off embedding).'); }
  catch (err) { if (/embedding/.test(err.message)) throw err; }
  return media.addOnline({ type: 'youtube', ytId: v.id, start: v.start, name: name || title || 'YouTube video', folder });
});
// Facebook: a public video, reel or live link. Short share links (fb.watch, /share/v/) are opened once to find the real address.
async function parseFacebook(link) {
  let t = String(link || '').trim();
  if (!/^https?:\/\/([\w-]+\.)?(facebook\.com|fb\.watch|fb\.com)\//i.test(t)) return null;
  t = t.replace(/^http:/i, 'https:').replace(/\/\/(m|mbasic|web)\.facebook\.com/i, '//www.facebook.com');
  if (/fb\.watch|\/share\/(v|r)\//i.test(t)) {
    try {
      let u = t;
      for (let i = 0; i < 5; i++) {
        const r = await fetch(u, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36' } });
        const loc = r.headers.get('location'); if (!loc) break;
        u = new URL(loc, u).toString();
        if (/\/(videos|reel|watch)\b/.test(u) && !/login/.test(u)) { t = u; break; }
      }
    } catch (e) { /* keep the link as given */ }
  }
  const clean = new URL(t);
  ['mibextid', 'rdid', 'share_url', 'fs', '__tn__', 'ref'].forEach((k) => clean.searchParams.delete(k));
  return clean.toString();
}
function parseYouTube(link) {
  const t = String(link || '').trim();
  const m = t.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})/i) || t.match(/^([\w-]{11})$/);
  if (!m) return null;
  const tm = t.match(/[?&](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(\d+)s?/);
  const start = tm ? (+(tm[1] || 0)) * 3600 + (+(tm[2] || 0)) * 60 + (+tm[3]) : 0;
  return { id: m[1], start };
}
ipcMain.handle('media-remove', (e, { id }) => media.remove(id));

/* ---------------- Canva links and files (PowerPoint, PDF, Word) ---------------- */

const docs = require('./src/docs');
// a hidden window draws PDF pages with pdf.js; pages are saved as PNG pictures
let pdfWin = null;
async function pdfWindow() {
  if (pdfWin && !pdfWin.isDestroyed()) return pdfWin;
  pdfWin = new BrowserWindow({ show: false, width: 400, height: 300, webPreferences: { contextIsolation: true, sandbox: true, offscreen: false } });
  await pdfWin.loadFile(path.join(__dirname, 'renderer', 'pdfpage.html'));
  return pdfWin;
}
async function renderPdf(file, outDir, progress) {
  const w = await pdfWindow();
  const b64 = fs.readFileSync(file).toString('base64');
  const n = await w.webContents.executeJavaScript(`ghPdf.open(${JSON.stringify(b64)})`);
  if (!n) throw new Error('This PDF has no pages.');
  if (n > 300) throw new Error('This file has more than 300 pages. Save only the pages you need as a PDF.');
  const pages = [];
  for (let i = 1; i <= n; i++) {
    const r = await w.webContents.executeJavaScript(`ghPdf.page(${i}, 1920, 1080)`);
    const name = `p${String(i).padStart(3, '0')}.png`;
    fs.writeFileSync(path.join(outDir, name), Buffer.from(r.data.split(',')[1], 'base64'));
    pages.push({ name, w: r.w, h: r.h });
    if (progress) progress(i, n);
  }
  return pages;
}
async function addDocFile(file) {
  const id = media.newDocId(), out = media.docDir(id);
  const tell = (i, n) => tellOperator('doc-progress', { name: path.basename(file), page: i, of: n });
  tellOperator('doc-progress', { name: path.basename(file), page: 0, of: 0 });
  try {
    const r = await docs.convert(file, out, (f, o) => renderPdf(f, o, tell), (...a) => console.log('[docs]', ...a));
    if (!r.pages.length) throw new Error('No slides or pages were found in this file.');
    // a copy of a PowerPoint file is kept, so it can also be played in PowerPoint with its effects
    let source = '';
    if (docs.kindOf(file) === 'slides') { source = 'source' + path.extname(file).toLowerCase(); fs.copyFileSync(file, path.join(out, source)); }
    return media.addDoc({ id, name: path.basename(file).replace(/\.[^.]+$/, ''), src: docs.LABEL[docs.kindOf(file)], via: r.via, pages: r.pages, source });
  } catch (e) {
    try { fs.rmSync(out, { recursive: true, force: true }); } catch (x) { /* in use */ }
    throw e;
  } finally { tellOperator('doc-progress', null); }
}
ipcMain.handle('doc-add', async (e, { paths } = {}) => {
  let files = paths;
  if (!files) {
    const r = await dialog.showOpenDialog(operator, { title: 'Add a PowerPoint, PDF or Word file', filters: [{ name: 'PowerPoint, PDF and Word', extensions: docs.EXTENSIONS }, { name: 'All files', extensions: ['*'] }], properties: ['openFile', 'multiSelections'] });
    if (r.canceled || !r.filePaths.length) return null;
    files = r.filePaths;
  }
  // pictures and videos dropped here go to the Media tab instead
  const mediaFiles = files.filter((f) => require('./src/media').typeOf(f));
  const toMedia = mediaFiles.length ? media.addFiles(mediaFiles, '') : [];
  let result = media.list(); const added = [], errors = [];
  for (const f of files.filter((x) => !mediaFiles.includes(x))) {
    try { result = await addDocFile(f); added.push(...result.added); } catch (err) { errors.push(`${path.basename(f)}: ${err.message}`); }
  }
  return { ...media.list(), added, toMedia, errors };
});
// Canva: a design's view link or embed code becomes Canva's embed address, shown full screen from Canva (needs internet)
async function parseCanva(text) {
  let t = String(text || '').trim();
  const src = t.match(/src=["']([^"']+)["']/i); if (src) t = src[1];
  t = t.replace(/&amp;/g, '&');
  if (/^https?:\/\/(www\.)?canva\.link\//i.test(t)) {
    try { const r = await fetch(t, { redirect: 'follow' }); if (r.url) t = r.url; } catch (e) { throw new Error("Couldn't open that canva.link address. Check the internet connection, or copy the design's link from Canva's Share button."); }
  }
  let u; try { u = new URL(t); } catch (e) { return null; }
  if (!/^(www\.)?canva\.com$/i.test(u.hostname)) return null;
  const m = u.pathname.match(/^\/design\/([\w-]+)(?:\/([\w-]+))?\/(view|edit|watch)\b/i);
  if (!m) return null;
  return { url: `https://www.canva.com/design/${m[1]}${m[2] ? '/' + m[2] : ''}/view?embed`, edit: /edit/i.test(m[3]) };
}
ipcMain.handle('canva-add', async (e, { link, name }) => {
  const c = await parseCanva(link);
  if (!c) throw new Error('That is not a Canva design link. In Canva, open the design, click Share, then copy the link (or Share → More → Embed → copy the embed code).');
  let title = String(name || '').trim();
  if (!title) {
    try { const r = await fetch('https://www.canva.com/_oembed?url=' + encodeURIComponent(c.url.replace('?embed', ''))); if (r.ok) title = (await r.json()).title || ''; } catch (err) { /* offline or no title */ }
  }
  return { ...media.addCanva({ url: c.url, link: String(link).trim().slice(0, 500), name: title || 'Canva design' }), wasEdit: c.edit };
});
// Next and Back inside a Canva design on the projector: press Canva's own arrow buttons, or send it the arrow keys
// Next and Back inside a Canva design on the projector: press Canva's own page buttons if it shows them,
// otherwise give the design the keyboard focus and press the arrow key (Canva's presenter follows the arrows)
const CANVA_STEP = (dir) => `(function () {
  var want = ${dir > 0 ? '/next/i' : '/prev|back/i'};
  var b = Array.prototype.slice.call(document.querySelectorAll('button,[role=button]')).find(function (x) { var l = (x.getAttribute('aria-label') || '') + ' ' + (x.title || ''); return want.test(l) && /page|slide|next|prev|back/i.test(l) && !x.disabled; });
  if (b) { b.click(); return 'button'; }
  try { window.focus(); if (document.body) { document.body.tabIndex = -1; document.body.focus(); } } catch (e) {}
  return 'focus';
})()`;
const HIDE_CANVA_BAR = `(function () {
  var s = document.createElement('style');
  s.textContent = 'footer { opacity: 0 !important; pointer-events: none !important; }';
  document.documentElement.appendChild(s);
})()`;
const isCanvaFrame = (f) => { try { return /(^|\.)canva\.com$/i.test(new URL(f.url).hostname) || !!(process.env.GHSHOW_CANVA_TEST && new URL(f.url).port === process.env.GHSHOW_CANVA_TEST); } catch (x) { return false; } };
ipcMain.handle('canva-step', async (e, { dir, times = 1 }) => {
  let r = { done: false };
  for (let i = 0; i < Math.min(Math.max(1, times | 0), 100); i++) { r = await canvaStepOnce(dir); if (!r.done) break; if (times > 1) await new Promise((ok) => setTimeout(ok, 250)); }
  return r;
});
async function canvaStepOnce(dir) {
  const w = outputs.projector;
  if (!w || w.isDestroyed()) return { done: false };
  const frames = w.webContents.mainFrame.framesInSubtree.filter(isCanvaFrame);
  if (!frames.length) return { done: false };
  let how = '';
  for (const f of frames) {
    try {
      // the page that holds the design passes the focus into it first
      if (f.parent) await f.parent.executeJavaScript("(function(){var f=document.querySelector('iframe');if(f)f.focus();})()");
      how = await f.executeJavaScript(CANVA_STEP(dir > 0 ? 1 : -1));
    } catch (x) { console.log('[canva]', x.message); }
  }
  if (how !== 'button') {
    // a real arrow-key press for the focused design, through Chromium's own input (works while the operator window has the focus)
    const dbg = w.webContents.debugger;
    try {
      if (!dbg.isAttached()) dbg.attach('1.3');
      await dbg.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
      const key = dir > 0 ? 'ArrowRight' : 'ArrowLeft', vk = dir > 0 ? 39 : 37;
      for (const type of ['rawKeyDown', 'keyUp']) await dbg.sendCommand('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
      how = 'key';
    } catch (x) {
      console.log('[canva]', x.message);
      const keyCode = dir > 0 ? 'Right' : 'Left';
      w.webContents.sendInputEvent({ type: 'keyDown', keyCode }); w.webContents.sendInputEvent({ type: 'keyUp', keyCode });
      how = 'input';
    }
  }
  return { done: true, how };
}

// The OBS lower third follows the live Canva design: its words are read from the projector's copy, so
// Next, Back, clicks and the phone remote are all followed
let canvaRead = { seq: null, lines: [] };
const canvaTextFor = (p) => (p && p.media && p.media.seq === canvaRead.seq ? canvaRead.lines : []);
let canvaReading = false;
async function readCanvaText() {
  const p = lastShow.projector, w = outputs.projector;
  if (canvaReading || !server || !lastShow.broadcast || !p || p.mode !== 'media' || !p.media || p.media.type !== 'canva' || !w || w.isDestroyed()) return;
  canvaReading = true;
  try {
    let lines = [];
    for (const f of w.webContents.mainFrame.framesInSubtree.filter(isCanvaFrame)) {
      try { lines = tidy(await f.executeJavaScript(READ)); } catch (x) { /* the frame is still loading */ }
      if (lines.length) break;
    }
    const now = lastShow.projector;   // it may have changed while reading
    if (!now || !now.media || now.media.seq !== p.media.seq || JSON.stringify(lines) === JSON.stringify(canvaTextFor(now))) return;
    canvaRead = { seq: p.media.seq, lines };
    const out = withCanva(lastShow.broadcast, now, lines);
    server.show('broadcast', out);
    tellOperator('obs-preview', { key: p.media.seq, broadcast: out });   // the operator's small OBS preview shows the same words
  } finally { canvaReading = false; }
}
setInterval(() => readCanvaText().catch((e) => console.log('[canva]', e.message)), 700);

// A PowerPoint file set to "Play in PowerPoint" is shown by PowerPoint itself, over the projector screen
const ppt = new PptShow((...a) => console.log(...a));
let pptOnScreen = false, pptWasOnTop = false, pptRead = { key: '', lines: [] };
// PowerPoint is no longer on the projector: GH Show's window goes back on top
function pptAside() {
  const w = outputs.projector;
  if (pptWasOnTop && w && !w.isDestroyed()) { w.setAlwaysOnTop(true, 'screen-saver'); w.moveTop(); }
  pptOnScreen = pptWasOnTop = false;
}
const pptKey = (p) => { const w = pptWant(p); return w ? `ppt:${w.id}:${w.n}` : ''; };
// the words for the OBS lower third of whatever is live: a Canva page or a PowerPoint slide
const wordsFor = (p) => (pptKey(p) && pptKey(p) === pptRead.key ? pptRead.lines : canvaTextFor(p));
async function syncPpt(projector, stopped) {
  const want = pptWant(projector), w = outputs.projector;
  const item = want && media.data().items.find((x) => x.id === want.id && x.source);
  if (!item || !w || w.isDestroyed() || process.platform !== 'win32') {
    // one command only, sent at once: a second one could arrive after the next 'show' and undo it
    const was = pptOnScreen;
    if (was) pptAside();
    if (stopped) await ppt.send({ cmd: 'close' });
    else if (was) await ppt.send({ cmd: 'hide' });
    return;
  }
  pptOnScreen = true;
  // the full-screen projector window stays on top of everything: it has to step aside, or it covers PowerPoint
  if (w.isAlwaysOnTop()) { pptWasOnTop = true; w.setAlwaysOnTop(false); }
  const b = screen.dipToScreenRect(w, w.getContentBounds());
  const key = pptKey(projector);
  const r = await ppt.send({ cmd: 'show', file: path.join(media.dir, item.source), n: want.n, x: b.x, y: b.y, w: b.width, h: b.height,
    under: String(w.getNativeWindowHandle().readBigUInt64LE()) });
  if (r.error) { pptAside(); console.log('[ppt]', r.error); tellOperator('ppt-error', r.error); return; }
  pptWords(key, r.text);
}
// puts the slide's words on the lower third, unless something else went live meanwhile
function pptWords(key, text) {
  if (!key || pptKey(lastShow.projector) !== key || !lastShow.broadcast) return;
  pptRead = { key, lines: tidy(text) };
  const out = withCanva(lastShow.broadcast, lastShow.projector, pptRead.lines);
  if (server) server.show('broadcast', out);
  tellOperator('obs-preview', { key, broadcast: out });
}
// Next and Back go to PowerPoint first, so animations that wait for a click are played one by one
ipcMain.handle('ppt-step', async (e, { dir }) => {
  const r = await ppt.send({ cmd: dir > 0 ? 'next' : 'prev' });
  // a click inside a slide changes its words without the page changing
  const w = pptWant(lastShow.projector);
  if (w && !r.error && r.n === w.n) pptWords(pptKey(lastShow.projector), r.text);
  return r;
});

// The operator's view of every page of a Canva design: a hidden window opens the design, steps through it
// with the arrow key and keeps a small picture of each page. Pages that stop changing mean the end.
const canvaBusy = new Map();
function canvaPages(id) {
  if (canvaBusy.has(id)) return canvaBusy.get(id);
  const job = (async () => {
    const item = media.data().items.find((x) => x.id === id && x.type === 'canva');
    if (!item) throw new Error('That Canva design is no longer in GH Show.');
    const url = process.env.GHSHOW_CANVA_TEST_URL || item.url;
    if (!/^https:\/\/www\.canva\.com\/design\//.test(url) && !process.env.GHSHOW_CANVA_TEST_URL) throw new Error('Not a Canva design link.');
    const dir = media.canvaDir(id), tmp = dir + '.new';
    fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
    const w = new BrowserWindow({ show: false, width: 1280, height: 720, paintWhenInitiallyHidden: true, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false, partition: 'canva-pages' } });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    const tell = (n) => tellOperator('canva-progress', { id, page: n });
    try {
      tell(0);
      await w.loadURL(url);
      await new Promise((r) => setTimeout(r, 4000));
      const dbg = w.webContents.debugger; dbg.attach('1.3');
      await dbg.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
      const press = async () => { for (const type of ['rawKeyDown', 'keyUp']) await dbg.sendCommand('Input.dispatchKeyEvent', { type, key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, nativeVirtualKeyCode: 39 }); };
      const small = (img) => img.resize({ width: 64, height: 36, quality: 'good' }).toBitmap();
      const differ = (a, b) => { let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return d / (a.length / 4) > 3; };
      const names = []; let last = null;
      for (let n = 1; n <= 80; n++) {
        let img = await w.webContents.capturePage(), bm = small(img);
        if (last && !differ(last, bm)) {   // maybe still moving to the page: look once more
          await new Promise((r) => setTimeout(r, 1800));
          img = await w.webContents.capturePage(); bm = small(img);
          if (!differ(last, bm)) break;
        }
        const name = `p${String(n).padStart(3, '0')}.jpg`;
        fs.writeFileSync(path.join(tmp, name), img.resize({ width: 480 }).toJPEG(80));
        names.push(name); last = bm; tell(n);
        await press();
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (!names.length) throw new Error("Couldn't see the design's pages.");
      fs.rmSync(dir, { recursive: true, force: true }); fs.renameSync(tmp, dir);
      return media.setCanvaPages(id, names);
    } finally {
      tell(null);
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* gone */ }
      if (!w.isDestroyed()) w.destroy();
      canvaBusy.delete(id);
    }
  })();
  canvaBusy.set(id, job);
  return job;
}
ipcMain.handle('canva-pages', (e, { id }) => canvaPages(id));
// Edit a design: Canva's editor opens in the computer's web browser (it cannot run inside GH Show)
ipcMain.handle('canva-edit', (e, { id }) => {
  const item = media.data().items.find((x) => x.id === id && x.type === 'canva');
  const m = item && String(item.url).match(/^https:\/\/www\.canva\.com\/design\/([\w-]+)(?:\/([\w-]+))?\/view\?embed$/);
  if (!m) throw new Error('That Canva design is no longer in GH Show.');
  shell.openExternal(`https://www.canva.com/design/${m[1]}${m[2] ? '/' + m[2] : ''}/edit`);
  return true;
});

/* ---------------- OBS, phones and the worship leader ---------------- */

const online = new Set();
function startServer() {
  if (server) server.stop();
  if (!config.serverOn) return;
  server = new ShowServer({
    appDir: path.join(__dirname, 'renderer'), bgDir: backgroundsDir(), mediaDir: path.join(store.dir, 'media'),
    getConfig: () => config,
    saveConfig: (patch) => { config = { ...config, ...patch }; saveConfig(); tellOperator('phones', phonesInfoSync()); },
    onCommand: ({ cmd, arg, device }) => {
      if (cmd === '_seen') { online.add(device.id); const d = (config.devices || []).find((x) => x.id === device.id); if (d) { d.lastSeen = Date.now(); saveConfig(); } tellOperator('phones', phonesInfoSync()); return; }
      if (cmd === '_left') { online.delete(device.id); tellOperator('phones', phonesInfoSync()); return; }
      tellOperator('remote-cmd', { cmd, arg, from: { name: device.name, role: device.role } });
    },
    log: (...a) => console.log('[server]', ...a),
  });
  server.start(config.serverPort || 5050);
}
function phonesInfoSync() {
  const addrs = server ? server.addresses() : [];
  return {
    on: !!config.serverOn, port: config.serverPort || 5050, error: server && server.error, addresses: addrs,
    pin: config.phonePin, allowNew: config.phonesAllowNew, obsLyrics: config.obsLyrics, obsMain: config.obsMain,
    devices: (config.devices || []).map((d) => ({ id: d.id, name: d.name, role: d.role, lastSeen: d.lastSeen, online: online.has(d.id) })),
    followLeader: config.followLeader, leaderReady: !!(config.firebase && config.firebase.room),
  };
}
ipcMain.handle('phones-info', async () => {
  const info = phonesInfoSync();
  if (info.addresses[0]) info.qr = await QRCode.toDataURL(info.addresses[0].url + '/r', { margin: 1, width: 360 });
  return info;
});
ipcMain.handle('phones-set', async (e, patch) => {
  const p = { ...patch };
  if (p.newPin) { p.phonePin = String(Math.floor(1000 + Math.random() * 9000)); delete p.newPin; }
  const restart = 'serverOn' in p || ('serverPort' in p && p.serverPort !== config.serverPort);
  config = { ...config, ...p }; saveConfig();
  if (restart) startServer();
  if ('followLeader' in p) setFollow();
  const info = phonesInfoSync();
  if (info.addresses[0]) info.qr = await QRCode.toDataURL(info.addresses[0].url + '/r', { margin: 1, width: 360 });
  return info;
});
ipcMain.handle('device-set', (e, { id, role, remove }) => {
  config.devices = (config.devices || []).filter((d) => !(remove && d.id === id)).map((d) => (d.id === id && role ? { ...d, role } : d));
  saveConfig();
  if (server) server.drop(id);   // the phone reconnects with its new role, or is signed out
  return phonesInfoSync();
});
ipcMain.on('remote-state', (e, st) => { if (server) server.setRemoteState(st); });
ipcMain.on('remote-catalog', (e, cat) => { if (server) server.setCatalog(cat); });
// where the live video is on the projector, for the operator's pause button and seek bar
ipcMain.on('media-time', (e, t) => { const w = outputs.projector; if (w && !w.isDestroyed() && e.sender.id === w.webContents.id) tellOperator('media-time', t); });
ipcMain.handle('copy-text', (e, t) => { require('electron').clipboard.writeText(String(t)); return true; });

function setFollow() {
  if (!leader) leader = new LeaderFollow((d) => tellOperator('leader', d), (s) => tellOperator('leader-status', s));
  if (config.followLeader && config.firebase) leader.start(config.firebase); else { leader.stop(); tellOperator('leader-status', { ok: false, message: config.followLeader ? 'Instant leader mode is not set up in GH Song Book.' : '' }); }
}

ipcMain.handle('reload', () => { if (operator) operator.webContents.reload(); return true; });
let updates = null;
ipcMain.handle('update-status', () => (updates ? updates.status() : null));
ipcMain.handle('update-check', () => (updates ? updates.check(true) : null));
ipcMain.handle('update-download', () => (updates ? updates.download() : null));
ipcMain.handle('update-install', () => {
  if (!updates) return false;
  store.write('session.json', { ...sessionCache, cleanExit: true, at: Date.now() });
  return updates.install();
});
ipcMain.handle('clean-exit', () => { store.write('session.json', { ...sessionCache, cleanExit: true, at: Date.now() }); return true; });

// 0.23.0: Bible verses now follow the size in the Bible text style. Before, they followed Settings → Text size,
// so keep the size people already see on Sunday (also for an older backup that is restored).
function sizeBibleStyle() {
  if (config.bibleStyleSized) return;
  const st = config.bibleStyle;
  if (st && !st.ref && !st.px) {
    const vh = { Small: 4.4, Medium: 5.2, Large: 6, 'Extra large': 7 }[config.textSize] || 6;
    config.bibleStyle = vh === 6 ? { ...st, size: 'S' } : { ...st, px: Math.round(vh * 10.8), size: 'Custom', tpl: 'Custom' };
    delete config.bibleStyle.scale;
  }
  config.bibleStyleSized = true; saveConfig();
}

/* ---------------- start ---------------- */

app.whenReady().then(() => {
  store = new Store(app.getPath('userData'));
  config = { ...DEFAULT_CONFIG, ...store.read('config.json', {}) };
  for (const k of ['theme', 'logo']) config[k] = { ...DEFAULT_CONFIG[k], ...(config[k] || {}) };
  sizeBibleStyle();
  library = store.read('library.json', { songs: [], schedule: [], services: {}, syncedAt: 0 });
  media = new Media(path.join(store.dir, 'media'), store, () => library, () => saveLibrary());
  // 0.7.2 copied the built-in backgrounds into the Media tab; they already show under "Built-in backgrounds", so remove the copies
  if (library.mediaSeeded === true) {
    try {
      const names = new Set(fs.readdirSync(backgroundsDir()).map((f) => f.replace(/\.[^.]+$/, '')));
      for (const x of media.data().items.filter((i) => (i.folder === 'Backgrounds' || i.folder === 'Moving backgrounds') && names.has(i.name))) media.remove(x.id);
      const m = media.data(); if (!m.items.some((i) => i.folder === 'Moving backgrounds')) m.folders = m.folders.filter((f) => f !== 'Moving backgrounds');
    } catch (e) { /* ignore */ }
    library.mediaSeeded = 'cleaned'; saveLibrary();
  }
  // let the text style editor list the fonts installed on this computer
  // the microphone is for the voice command only: the operator window, sound but never the camera
  const allowed = (wc, perm) => perm === 'local-fonts' || perm === 'clipboard-sanitized-write' || (perm === 'display-capture' && !!operator && !operator.isDestroyed() && wc === operator.webContents);
  const isOperator = (wc) => !!operator && !operator.isDestroyed() && wc === operator.webContents;
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, d) => cb(allowed(wc, perm) || (perm === 'media' && isOperator(wc) && (d.mediaTypes || []).every((t) => t === 'audio'))));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin, d) => allowed(wc, perm) || (perm === 'media' && isOperator(wc) && d.mediaType !== 'video'));
  // "Listen to this computer's sound" (a Zoom caller): Windows hands over what the speakers play.
  // The capture has to come with a screen; the operator window drops the picture at once and keeps only the sound.
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    const mine = !!operator && !operator.isDestroyed() && request.frame === operator.webContents.mainFrame;
    if (!mine || config.voiceMic !== 'computer') return callback({});
    desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      .then((s) => callback(s[0] ? { video: s[0], audio: 'loopback' } : {}))
      .catch(() => callback({}));
  });
  try { store.dailyBackup(); } catch (e) { /* first run */ }

  powerSaveBlocker.start('prevent-display-sleep');
  if (!config.maxLinesV3) { config.maxLines = 3; config.maxLinesV3 = true; saveConfig(); }   // new default: 3 lines per slide
  if (!config.phonePin) { config.phonePin = String(Math.floor(1000 + Math.random() * 9000)); saveConfig(); }
  startServer();
  setFollow();
  updates = setupUpdates({ app, getConfig: () => config, tell: (st) => tellOperator('update', st), log: (...a) => console.log(...a) });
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

app.on('before-quit', (e) => {
  if (voice) voice.stop();
  if (server) server.stop();
  if (leader) leader.stop();
  if (ppt.proc) { e.preventDefault(); ppt.stop().then(() => app.quit()); }   // let it close PowerPoint first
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
