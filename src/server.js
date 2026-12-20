// GH Show — the small web server on the church network.
// The OBS computer opens /broadcast (lyrics only, see-through) or /projector (the main screen);
// phones and tablets open /r to control GH Show after entering the PIN.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.mkv': 'video/x-matroska', '.json': 'application/json' };

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal && !/^169\.254\./.test(a.address)) out.push({ name, address: a.address });
  }
  // cable and Wi-Fi adapters first, virtual ones (VirtualBox, Hyper-V, VPN) last
  return out.sort((a, b) => /virtual|vmware|vbox|hyper|vethernet|loopback|tailscale|zerotier/i.test(a.name) - /virtual|vmware|vbox|hyper|vethernet|loopback|tailscale|zerotier/i.test(b.name));
}

class ShowServer {
  constructor({ appDir, bgDir, mediaDir, getConfig, saveConfig, onCommand, log }) {
    Object.assign(this, { appDir, bgDir, mediaDir, getConfig, saveConfig, onCommand, log: log || (() => {}) });
    this.clients = new Set();      // { res, role, device }
    this.last = {};                // role -> last payload
    this.remoteState = null;
    this.port = 0;
    this.prefixes = [];
  }

  start(port) {
    this.stop();
    this.port = port || 5050;
    this.prefixes = [
      [pathToFileURL(this.bgDir).toString() + '/', '/bg/'],
      [pathToFileURL(this.mediaDir).toString() + '/', '/media/'],
    ];
    this.server = http.createServer((req, res) => this.handle(req, res).catch((e) => { this.log('server error', e); try { res.writeHead(500); res.end(); } catch (x) { /* closed */ } }));
    this.server.on('error', (e) => { this.error = e.code === 'EADDRINUSE' ? `Port ${this.port} is already in use by another program.` : e.message; this.log('server', this.error); });
    this.server.listen(this.port, '0.0.0.0', () => { this.error = ''; });
    this.ping = setInterval(() => { for (const c of this.clients) c.res.write(': ping\n\n'); }, 20000);
  }
  stop() {
    clearInterval(this.ping);
    for (const c of this.clients) { try { c.res.end(); } catch (e) { /* closed */ } }
    this.clients.clear();
    if (this.server) { this.server.close(); this.server = null; }
  }
  addresses() { return lanAddresses().map((a) => ({ ...a, url: `http://${a.address}:${this.port}` })); }

  // file:// links only work on this computer; other devices get them from this server
  webify(obj) {
    if (typeof obj === 'string') { for (const [from, to] of this.prefixes) if (obj.startsWith(from)) return to + obj.slice(from.length); return obj; }
    if (Array.isArray(obj)) return obj.map((x) => this.webify(x));
    if (obj && typeof obj === 'object') { const o = {}; for (const [k, v] of Object.entries(obj)) o[k] = this.webify(v); return o; }
    return obj;
  }
  push(event, data, filter) {
    const msg = `event: ${event}\ndata: ${JSON.stringify(this.webify(data))}\n\n`;
    for (const c of this.clients) if (!filter || filter(c)) c.res.write(msg);
  }
  show(role, payload) { this.last[role] = payload; this.push('show', payload, (c) => c.role === role); }
  setRemoteState(st) { this.remoteState = st; this.push('state', st, (c) => !!c.device); }
  // songs, media and backgrounds for the phone remote (changes rarely, so sent apart from the state)
  setCatalog(cat) { this.catalog = cat; this.push('catalog', cat, (c) => !!c.device && c.device.role === 'remote'); }
  drop(id) { for (const c of [...this.clients]) if (c.device && c.device.id === id) { try { c.res.end(); } catch (e) { /* closed */ } this.clients.delete(c); } }
  connected() { return [...this.clients].filter((c) => c.device).map((c) => c.device.id); }

  devices() { return this.getConfig().devices || []; }
  findDevice(token) { return token && this.devices().find((d) => d.token === token); }

  async body(req) {
    let b = '';
    for await (const chunk of req) { b += chunk; if (b.length > 100000) throw new Error('too big'); }
    try { return JSON.parse(b || '{}'); } catch (e) { return {}; }
  }
  json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }

  async handle(req, res) {
    const u = new URL(req.url, 'http://x');
    const p = decodeURIComponent(u.pathname);
    const cfg = this.getConfig();

    if (p === '/' || p === '/r' || p === '/remote') return this.file(res, path.join(this.appDir, 'web', 'remote.html'));
    if (p === '/projector' || p === '/stage') {
      if (!cfg.obsMain && p === '/projector') return this.text(res, 403, 'The main screen view is turned off in GH Show (⚙ Settings → OBS and phones).');
      res.writeHead(302, { Location: `/app/output.html?role=${p.slice(1)}&web=1` }); return res.end();
    }
    if (p === '/broadcast') {
      if (!cfg.obsLyrics) return this.text(res, 403, 'Lyrics for OBS are turned off in GH Show (⚙ Settings → OBS and phones).');
      return this.file(res, path.join(this.appDir, 'web', 'broadcast.html'));
    }
    if (p === '/events') {
      const role = ['projector', 'stage', 'broadcast'].includes(u.searchParams.get('role')) ? u.searchParams.get('role') : 'projector';
      return this.stream(req, res, { role }, () => { if (this.last[role]) res.write(`event: show\ndata: ${JSON.stringify(this.webify(this.last[role]))}\n\n`); });
    }
    if (p.startsWith('/app/')) return this.file(res, path.join(this.appDir, p.slice(5)), this.appDir);
    if (p.startsWith('/bg/')) return this.file(res, path.join(this.bgDir, p.slice(4)), this.bgDir);
    if (p.startsWith('/media/')) return this.file(res, path.join(this.mediaDir, p.slice(7)), this.mediaDir);

    // ---- phones ----
    if (p === '/api/join' && req.method === 'POST') {
      const b = await this.body(req);
      if (!cfg.phonesAllowNew) return this.json(res, 403, { ok: false, error: 'New phones are not being accepted right now. Ask the operator to turn on "Let new phones connect".' });
      if (String(b.pin || '') !== String(cfg.phonePin || '')) return this.json(res, 403, { ok: false, error: "That PIN isn't right. It is shown on the GH Show computer." });
      const name = String(b.name || 'Phone').replace(/[<>]/g, '').trim().slice(0, 40) || 'Phone';
      const dev = { id: crypto.randomUUID(), token: crypto.randomBytes(24).toString('hex'), name, role: 'remote', added: Date.now(), lastSeen: Date.now() };
      this.saveConfig({ devices: [...this.devices(), dev] });
      return this.json(res, 200, { ok: true, token: dev.token, role: dev.role, name: dev.name });
    }
    if (p === '/api/events') {
      const dev = this.findDevice(u.searchParams.get('token'));
      if (!dev) return this.json(res, 401, { ok: false, error: 'signin' });
      return this.stream(req, res, { device: dev, role: 'phone' }, () => {
        res.write(`event: hello\ndata: ${JSON.stringify({ role: dev.role, name: dev.name, accent: cfg.theme && cfg.theme.phones !== false ? cfg.theme.accent : '#ffb35c' })}\n\n`);
        if (this.remoteState) res.write(`event: state\ndata: ${JSON.stringify(this.webify(this.remoteState))}\n\n`);
        if (this.catalog && dev.role === 'remote') res.write(`event: catalog\ndata: ${JSON.stringify(this.webify(this.catalog))}\n\n`);
        this.onCommand({ cmd: '_seen', device: dev });
      });
    }
    if (p === '/api/cmd' && req.method === 'POST') {
      const b = await this.body(req);
      const dev = this.findDevice(b.token);
      if (!dev) return this.json(res, 401, { ok: false, error: 'signin' });
      const allowed = { remote: null, leader: ['next', 'prev', 'goto', 'open', 'jump', 'preview', 'nextSong', 'prevSong'], speaker: ['next', 'prev'], stage: [], nursery: ['message', 'clearMessage'] }[dev.role];
      if (allowed && !allowed.includes(b.cmd)) return this.json(res, 403, { ok: false, error: 'This phone is not allowed to do that.' });
      this.onCommand({ cmd: String(b.cmd), arg: b.arg, device: dev });
      return this.json(res, 200, { ok: true });
    }
    return this.text(res, 404, 'Not found');
  }

  text(res, code, t) { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(t); }
  stream(req, res, info, first) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    const c = { res, ...info };
    this.clients.add(c);
    first();
    req.on('close', () => { this.clients.delete(c); if (info.device) this.onCommand({ cmd: '_left', device: info.device }); });
  }
  file(res, f, root) {
    const full = path.resolve(f);
    if (root && !full.startsWith(path.resolve(root) + path.sep)) return this.text(res, 403, 'No');
    let st;
    try { st = fs.statSync(full); } catch (e) { return this.text(res, 404, 'Not found'); }
    if (!st.isFile()) return this.text(res, 404, 'Not found');
    const type = TYPES[path.extname(full).toLowerCase()] || 'application/octet-stream';
    const range = res.req.headers.range && res.req.headers.range.match(/bytes=(\d*)-(\d*)/);
    if (range) {   // videos are streamed in pieces
      const start = range[1] ? +range[1] : 0, end = range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
      if (start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
      return fs.createReadStream(full, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': /\.(html|js|css)$/.test(full) ? 'no-cache' : 'max-age=3600' });
    fs.createReadStream(full).pipe(res);
  }
}

module.exports = { ShowServer, lanAddresses };
