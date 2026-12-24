// GH Show — backups to Google Drive (through GH Song Book's Apps Script) and to a folder such as a USB drive.
'use strict';
const fs = require('fs');
const path = require('path');
const songbook = require('./songbook');

const SECRET_KEYS = ['token', 'me', 'apiBibleKey', 'deviceId', 'devices', 'phonePin', 'firebase', 'voiceSendTo', 'voiceSendToken', 'elevenKey'];

function snapshot({ version, library, config, extras }) {
  const cfg = { ...config };
  SECRET_KEYS.forEach((k) => delete cfg[k]);
  // screen choices belong to one computer; a new computer picks its own
  delete cfg.projectorDisplay; delete cfg.stageDisplay; delete cfg.outputsAsWindows; delete cfg.outputsOff;
  return { app: 'GH Show', format: 1, version, at: Date.now(), library, config: cfg, extras: extras || {} };
}

function summary(snap) {
  const lib = snap.library || {};
  const parts = [`${(lib.songs || []).length} songs`];
  const own = (lib.localSongs || []).length; if (own) parts.push(`${own} own songs`);
  const sl = (lib.slides || []).length; if (sl) parts.push(`${sl} slides`);
  const v = Object.keys(lib.verses || {}).length; if (v) parts.push(`${v} saved verses`);
  return parts.join(' · ');
}

async function toDrive(cfg, snap, label) {
  if (!cfg.token) throw new Error('Sign in to GH Song Book first (⚙ Settings).');
  const data = JSON.stringify(snap);
  const r = await songbook.post(cfg.songbookUrl, cfg.token, { action: 'showBackup', data, label: label || '', keep: cfg.backupKeep || 30 });
  return { id: r.id, name: r.name, bytes: data.length };
}

async function listDrive(cfg) {
  if (!cfg.token) throw new Error('Sign in to GH Song Book first (⚙ Settings).');
  const r = await songbook.post(cfg.songbookUrl, cfg.token, { action: 'showBackups' });
  return { folderUrl: r.folderUrl, backups: r.backups || [] };
}

async function fromDrive(cfg, id) {
  const r = await songbook.post(cfg.songbookUrl, cfg.token, { action: 'showBackupGet', id });
  return parse(r.data);
}

function parse(text) {
  let s;
  try { s = JSON.parse(text); } catch (e) { throw new Error('That file is not a GH Show backup.'); }
  if (!s || s.app !== 'GH Show' || !s.library) throw new Error('That file is not a GH Show backup.');
  return s;
}

function toFolder(dir, snap) {
  fs.mkdirSync(dir, { recursive: true });
  const d = new Date(snap.at);
  const name = `GH Show ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  const f = path.join(dir, name);
  fs.writeFileSync(f, JSON.stringify(snap));
  // keep the newest 30 copies in that folder
  const old = fs.readdirSync(dir).filter((x) => /^GH Show \d{4}-\d\d-\d\d\.json$/.test(x)).sort();
  while (old.length > 30) { try { fs.unlinkSync(path.join(dir, old.shift())); } catch (e) { break; } }
  return f;
}

module.exports = { snapshot, summary, toDrive, listDrive, fromDrive, parse, toFolder };
