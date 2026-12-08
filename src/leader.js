// GH Show — follow the worship leader from GH Song Book (instant leader mode).
// GH Song Book's leader phone writes { song, sec, key, at } to Firebase; this listens with
// Firebase's streaming REST interface, so no Firebase software is needed.
'use strict';

class LeaderFollow {
  constructor(onUpdate, onStatus) { this.onUpdate = onUpdate; this.onStatus = onStatus || (() => {}); this.ctrl = null; this.retry = null; }
  start(fb) {
    this.stop();
    if (!fb || !fb.config || !fb.config.databaseURL || !fb.room) { this.onStatus({ ok: false, message: 'Instant leader mode is not set up in GH Song Book.' }); return; }
    this.fb = fb;
    this.connect();
  }
  stop() { clearTimeout(this.retry); if (this.ctrl) this.ctrl.abort(); this.ctrl = null; this.fb = null; }
  async connect() {
    const fb = this.fb; if (!fb) return;
    this.ctrl = new AbortController();
    const url = `${fb.config.databaseURL.replace(/\/+$/, '')}/live/${encodeURIComponent(fb.room)}.json`;
    try {
      const r = await fetch(url, { headers: { Accept: 'text/event-stream' }, signal: this.ctrl.signal });
      if (!r.ok) throw new Error(`Firebase answered ${r.status}`);
      this.onStatus({ ok: true, message: 'Following the worship leader' });
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = (block.match(/^event: (.*)$/m) || [])[1];
          const data = (block.match(/^data: (.*)$/m) || [])[1];
          if ((ev === 'put' || ev === 'patch') && data) {
            try { const d = JSON.parse(data); if (d.path === '/' && d.data && d.data.song) this.onUpdate(d.data); } catch (e) { /* ignore */ }
          }
          if (ev === 'cancel' || ev === 'auth_revoked') throw new Error('Firebase closed the connection.');
        }
      }
      throw new Error('Connection closed.');
    } catch (e) {
      if (!this.fb || (e && e.name === 'AbortError')) return;
      this.onStatus({ ok: false, message: 'Reconnecting to the worship leader…' });
      this.retry = setTimeout(() => this.connect(), 3000);
    }
  }
}

module.exports = { LeaderFollow };
