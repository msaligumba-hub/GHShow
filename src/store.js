// GH Show — local storage on this computer.
// Everything lives in the app's data folder (%APPDATA%\GH Show on Windows):
//   config.json   settings (screens, Song Book sign-in token, chosen background)
//   library.json  songs, services and set lists — the local database
//   session.json  what was live, so GH Show can pick up after a crash
//   backups\      a dated copy of library.json each day, the last 30 kept
'use strict';
const fs = require('fs');
const path = require('path');

class Store {
  constructor(dir) {
    this.dir = dir;
    this.backupDir = path.join(dir, 'backups');
    fs.mkdirSync(this.backupDir, { recursive: true });
  }
  file(name) { return path.join(this.dir, name); }
  read(name, fallback) {
    for (const f of [this.file(name), this.file(name) + '.bak']) {
      try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* try the next copy */ }
    }
    return fallback;
  }
  // write to a temp file first, keep the previous copy as .bak, then swap — a power cut can't leave a half-written file
  write(name, data) {
    const f = this.file(name), tmp = f + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    try { if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak'); } catch (e) { /* not fatal */ }
    fs.renameSync(tmp, f);
  }
  dailyBackup() {
    const src = this.file('library.json');
    if (!fs.existsSync(src)) return null;
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const dest = path.join(this.backupDir, `library-${stamp}.json`);
    fs.copyFileSync(src, dest);
    const old = fs.readdirSync(this.backupDir).filter((f) => /^library-\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
    while (old.length > 30) { try { fs.unlinkSync(path.join(this.backupDir, old.shift())); } catch (e) { break; } }
    return dest;
  }
}

module.exports = { Store };
