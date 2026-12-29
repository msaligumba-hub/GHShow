// GH Show — the media library: your images and videos in folders, kept in the app's data folder.
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const IMG = /\.(jpe?g|png|webp|gif|bmp)$/i, VID = /\.(mp4|webm|mov|m4v|mkv)$/i;
const typeOf = (f) => (IMG.test(f) ? 'image' : VID.test(f) ? 'video' : null);
const cleanName = (s) => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

class Media {
  constructor(dir, store, getLib, saveLib) {
    this.dir = dir; this.getLib = getLib; this.saveLib = saveLib;
    fs.mkdirSync(dir, { recursive: true });
  }
  data() {
    const lib = this.getLib();
    if (!lib.media) lib.media = { folders: ['Backgrounds', 'Worship loops', 'Announcements'], items: [] };
    return lib.media;
  }
  fileUrl(rel) { return pathToFileURL(path.join(this.dir, rel)).toString(); }
  url(item) {
    if (item.type === 'youtube') return `https://i.ytimg.com/vi/${item.ytId}/hqdefault.jpg`;
    if (item.type === 'facebook') return '';
    if (item.type === 'canva') return item.url || '';
    if (item.type === 'doc') return item.pages && item.pages[0] ? this.fileUrl(item.pages[0].file) : '';
    return this.fileUrl(item.file);
  }
  withUrls(x) { return x.type === 'doc' || (x.type === 'canva' && x.pages) ? { ...x, url: this.url(x), pages: (x.pages || []).map((p) => ({ ...p, url: this.fileUrl(p.file) })) } : { ...x, url: this.url(x) }; }
  list() {
    const m = this.data();
    // forget files that were removed outside GH Show
    m.items = m.items.filter((x) => ['youtube', 'facebook', 'canva'].includes(x.type) || (x.type === 'doc' ? (x.pages || []).length && fs.existsSync(path.join(this.dir, x.pages[0].file)) : fs.existsSync(path.join(this.dir, x.file))));
    return { folders: m.folders, items: m.items.map((x) => this.withUrls(x)) };
  }
  // a Canva design: nothing is downloaded; it plays from Canva when shown (needs internet)
  addCanva({ url, link, name }) {
    const m = this.data();
    const item = { id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type: 'canva', url, link, name: cleanName(name) || 'Canva design', folder: '', added: Date.now() };
    m.items.push(item); this.saveLib();
    return { ...this.list(), added: [item] };
  }
  // a PowerPoint, PDF or Word file shown as pictures, one per slide or page (kept in media\docs\<id>)
  docDir(id) { return path.join(this.dir, 'docs', id); }
  canvaDir(id) { return path.join(this.dir, 'canva', id); }
  // pictures of a Canva design's pages, for the operator's slide strip (the projector still plays the design from Canva)
  setCanvaPages(id, names) {
    const x = this.data().items.find((i) => i.id === id && i.type === 'canva'); if (!x) return this.list();
    x.pages = names.map((n) => ({ file: `canva/${id}/${n}` })); x.pagesAt = Date.now();
    this.saveLib(); return this.list();
  }
  newDocId() { return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  addDoc({ id, name, src, via, pages, source }) {
    const m = this.data();
    const item = { id, type: 'doc', name: cleanName(name) || 'File', src, via, folder: '', ...(source ? { source: `docs/${id}/${source}` } : {}), pages: pages.map((p) => ({ file: `docs/${id}/${p.name}`, w: p.w, h: p.h })), added: Date.now() };
    m.items.push(item); this.saveLib();
    return { ...this.list(), added: [this.withUrls(item)] };
  }
  addFolder(name) {
    const m = this.data(); const n = cleanName(name);
    if (!n) throw new Error('Type a folder name.');
    if (/^(all files|built-in)$/i.test(n)) throw new Error('That name is taken.');
    if (!m.folders.some((f) => f.toLowerCase() === n.toLowerCase())) m.folders.push(n);
    this.saveLib(); return this.list();
  }
  renameFolder(from, to) {
    const m = this.data(); const n = cleanName(to);
    if (!n) throw new Error('Type a folder name.');
    m.folders = m.folders.map((f) => (f === from ? n : f));
    m.items.forEach((x) => { if (x.folder === from) x.folder = n; });
    this.saveLib(); return this.list();
  }
  deleteFolder(name) {
    const m = this.data();
    for (const x of m.items.filter((i) => i.folder === name)) { if (x.file) { try { fs.unlinkSync(path.join(this.dir, x.file)); } catch (e) { /* already gone */ } } }
    m.items = m.items.filter((i) => i.folder !== name);
    m.folders = m.folders.filter((f) => f !== name);
    this.saveLib(); return this.list();
  }
  // copy files in, so the library keeps working if the originals move
  addFiles(paths, folder) {
    const m = this.data();
    if (folder && !m.folders.includes(folder)) m.folders.push(folder);
    const added = [];
    for (const p of paths) {
      const t = typeOf(p); if (!t) continue;
      const base = path.basename(p);
      const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const file = id + '-' + base.replace(/[^\w.\- ]+/g, '_');
      fs.copyFileSync(p, path.join(this.dir, file));
      const item = { id, name: base.replace(/\.[^.]+$/, ''), file, folder: folder || m.folders[0] || 'Backgrounds', type: t, size: fs.statSync(p).size, added: Date.now() };
      m.items.push(item); added.push(item);
    }
    this.saveLib();
    return added.map((x) => ({ ...x, url: this.url(x) }));
  }
  // a YouTube video: nothing is downloaded; it plays from YouTube when shown (needs internet)
  addOnline({ type, ytId, start, href, name, folder }) {
    const m = this.data(); const def = type === 'facebook' ? 'Facebook' : 'YouTube';
    const f = folder && !['All files', 'Built-in', 'YouTube', 'Facebook'].includes(folder) ? folder : def;
    if (!m.folders.includes(f)) m.folders.push(f);
    const item = { id: 'y' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type, ytId, href, start: +start || 0, name: cleanName(name) || def + ' video', folder: f, sound: true, added: Date.now() };
    m.items.push(item); this.saveLib();
    return { ...this.list(), added: [item] };
  }
  update(id, patch) {
    const m = this.data(); const x = m.items.find((i) => i.id === id);
    if (!x) throw new Error('That file is gone.');
    if (patch.folder !== undefined) { if (!m.folders.includes(patch.folder)) m.folders.push(patch.folder); x.folder = patch.folder; }
    if (patch.ppt !== undefined) x.ppt = !!patch.ppt;
    if (patch.name !== undefined) x.name = cleanName(patch.name) || x.name;
    if (patch.sound !== undefined) x.sound = !!patch.sound;
    if (patch.duration !== undefined) x.duration = +patch.duration || 0;
    this.saveLib(); return this.list();
  }
  remove(id) {
    const m = this.data(); const x = m.items.find((i) => i.id === id);
    if (x) {
      if (x.file) { try { fs.unlinkSync(path.join(this.dir, x.file)); } catch (e) { /* already gone */ } }
      if (x.type === 'doc' || x.type === 'canva') { try { fs.rmSync(x.type === 'doc' ? this.docDir(x.id) : this.canvaDir(x.id), { recursive: true, force: true }); } catch (e) { /* in use */ } }
      m.items = m.items.filter((i) => i.id !== id);
    }
    this.saveLib(); return this.list();
  }
  // images go into backups (videos are too big); returns [{ file, data }]
  imagesForBackup(maxTotal = 25 * 1024 * 1024) {
    const out = []; let total = 0;
    for (const x of this.data().items.filter((i) => i.type === 'image')) {
      try { const buf = fs.readFileSync(path.join(this.dir, x.file)); if (total + buf.length > maxTotal) break; total += buf.length; out.push({ file: x.file, data: buf.toString('base64') }); } catch (e) { /* skip */ }
    }
    return out;
  }
  restoreImages(list) {
    for (const x of list || []) { const f = path.join(this.dir, path.basename(x.file)); if (!fs.existsSync(f)) fs.writeFileSync(f, Buffer.from(x.data, 'base64')); }
  }
  filePath(item) { return path.join(this.dir, item.file); }
}

module.exports = { Media, typeOf };
