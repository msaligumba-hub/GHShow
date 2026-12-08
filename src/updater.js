// GH Show — updates from GitHub Releases. Downloads quietly in the background and installs
// only when the operator says so (or when GH Show is closed), never in the middle of a service.
'use strict';

function setupUpdates({ app, getConfig, tell, log }) {
  let au = null, state = { state: 'idle', current: app.getVersion() };
  const set = (s) => { state = { ...state, ...s, current: app.getVersion(), at: Date.now() }; tell(state); };
  if (!app.isPackaged) {
    set({ state: 'dev', message: 'Updates work in the installed app only.' });
    return { check: async () => state, install: () => false, status: () => state };
  }
  try { au = require('electron-updater').autoUpdater; } catch (e) { set({ state: 'error', message: 'The updater is missing: ' + e.message }); }
  if (au) {
    au.autoInstallOnAppQuit = true;
    au.allowDowngrade = false;
    au.logger = { info: (...a) => log('update', ...a), warn: (...a) => log('update', ...a), error: (...a) => log('update', ...a), debug: () => {} };
    au.on('checking-for-update', () => set({ state: 'checking' }));
    au.on('update-not-available', () => set({ state: 'none', version: '' }));
    au.on('update-available', (i) => set({ state: au.autoDownload ? 'downloading' : 'available', version: i.version, percent: 0, notes: notesOf(i) }));
    au.on('download-progress', (p) => set({ state: 'downloading', percent: Math.round(p.percent || 0) }));
    au.on('update-downloaded', (i) => set({ state: 'ready', version: i.version, notes: notesOf(i) }));
    au.on('error', (e) => set({ state: 'error', message: friendly(e) }));
  }
  async function check(manual) {
    if (!au) return state;
    au.autoDownload = getConfig().autoUpdate !== false;
    if (state.state === 'ready' || state.state === 'downloading') return state;
    try { await au.checkForUpdates(); } catch (e) { set({ state: 'error', message: friendly(e) }); }
    if (manual && state.state === 'available' && !au.autoDownload) return state;
    return state;
  }
  async function download() { if (au) { try { set({ state: 'downloading', percent: 0 }); await au.downloadUpdate(); } catch (e) { set({ state: 'error', message: friendly(e) }); } } return state; }
  function install() { if (!au || state.state !== 'ready') return false; setImmediate(() => au.quitAndInstall(false, true)); return true; }
  // first check a little after start, then every 3 hours
  setTimeout(() => check(false), 15000);
  setInterval(() => check(false), 3 * 3600 * 1000);
  return { check, download, install, status: () => state };
}
function notesOf(i) {
  const n = i && i.releaseNotes; if (!n) return '';
  const t = Array.isArray(n) ? n.map((x) => x.note || '').join('\n') : String(n);
  return t.replace(/<[^>]+>/g, ' ').replace(/\s+\n/g, '\n').trim().slice(0, 600);
}
function friendly(e) {
  const m = String((e && e.message) || e || '');
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::|getaddrinfo/i.test(m)) return "Can't reach GitHub to check for updates. Check the internet connection.";
  if (/404|latest\.yml/i.test(m)) return 'No update information on GitHub yet.';
  return m.split('\n')[0].slice(0, 200);
}
module.exports = { setupUpdates };
