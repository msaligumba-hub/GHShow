// GH Show — writing songs out for FreeShow, ChordPro and plain text.
'use strict';
const S = require('./songs');

const rid = () => Math.random().toString(16).slice(2, 13).padEnd(11, '0');
const GLOBAL = [[/^pre[\s-]*chorus/i, 'pre_chorus'], [/^chorus/i, 'chorus'], [/^verse/i, 'verse'], [/^bridge/i, 'bridge'], [/^tag/i, 'tag'], [/^intro/i, 'intro'], [/^(ending|outro)/i, 'outro'], [/^(break|instrumental)/i, 'break']];
const globalGroup = (name) => { for (const [re, g] of GLOBAL) if (re.test(name)) return g; return ''; };
const textItem = (lines) => ({
  type: 'text',
  style: 'top:120px;left:50px;height:840px;width:1820px;',
  align: '',
  lines: lines.map((l) => ({ align: '', text: [{ value: l, style: 'font-size:100px;' }] })),
});

// one GH Song Book song -> FreeShow [id, show]
function toShow(song) {
  const { sections, flow } = S.parseSong(song.text);
  const slides = {}, ids = {};
  for (const sec of sections) {
    if (!sec.hasWords) continue;
    const pages = sec.pages.map((p) => p.filter((r) => r.w.trim()).map((r) => r.w.trim())).filter((p) => p.length);
    const parent = rid(); const children = [];
    pages.slice(1).forEach((pg) => { const c = rid(); children.push(c); slides[c] = { group: null, color: null, settings: {}, notes: '', items: [textItem(pg)] }; });
    const g = globalGroup(sec.name);
    slides[parent] = { group: sec.name, color: S.partColor(sec.name), settings: {}, notes: '', items: [textItem(pages[0] || [])], ...(g ? { globalGroup: g } : {}), ...(children.length ? { children } : {}) };
    ids[sec.name.toLowerCase()] = parent;
  }
  const layoutId = rid();
  const layoutSlides = flow.map((sec) => ids[sec.name.toLowerCase()]).filter(Boolean).map((id) => ({ id }));
  const now = Date.now();
  return [rid(), {
    name: song.title, private: false, category: 'song',
    settings: { activeLayout: layoutId, template: null },
    timestamps: { created: now, modified: now, used: null },
    meta: { title: song.title, artist: song.artist || '', key: song.key || '', CCLI: song.ccli || '' },
    slides, layouts: { [layoutId]: { name: 'Default', notes: '', slides: layoutSlides } }, media: {},
  }];
}

function toProject(songs, name) {
  const shows = {}, list = [];
  for (const s of songs) { const [id, show] = toShow(s); shows[id] = show; list.push({ id }); }
  const now = Date.now();
  return { project: { name: name || 'GH Show', created: now, modified: now, parent: '/', shows: list }, shows };
}

// GH Song Book text -> ChordPro with inline [chords]
function toChordPro(song) {
  const { sections, flow } = S.parseSong(song.text);
  const out = [`{title: ${song.title}}`];
  if (song.artist) out.push(`{artist: ${song.artist}}`);
  if (song.key) out.push(`{key: ${song.key}}`);
  const order = flow.map((s) => s.name);
  if (order.join() !== sections.map((s) => s.name).join()) out.push(`{comment: Order: ${order.join(', ')}}`);
  for (const sec of sections) {
    out.push('', `{comment: ${sec.name}}`);
    sec.pages.forEach((pg, i) => {
      if (i) out.push('');
      for (const r of pg) {
        if (!r.c.trim()) { out.push(r.w); continue; }
        let w = r.w.padEnd(r.c.length, ' '), line = '', last = 0;
        const hits = [...r.c.matchAll(/\S+/g)];
        hits.forEach((m) => { line += w.slice(last, m.index) + `[${m[0]}]`; last = m.index; });
        line += w.slice(last);
        out.push(line.replace(/\s+$/, ''));
      }
    });
  }
  return out.join('\n') + '\n';
}

function toPlainText(songs, withChords) {
  return songs.map((song) => {
    const { sections, flow } = S.parseSong(song.text);
    const out = [song.title.toUpperCase(), [song.artist, song.key && 'Key ' + song.key].filter(Boolean).join(' · ')].filter(Boolean);
    const order = flow.map((s) => s.name);
    if (order.join() !== sections.map((s) => s.name).join()) out.push('Order: ' + order.join(', '));
    for (const sec of sections) {
      out.push('', sec.name);
      sec.pages.forEach((pg, i) => { if (i) out.push(''); pg.forEach((r) => { if (withChords && r.c.trim()) out.push(r.c); if (r.w.trim()) out.push(r.w); }); });
    }
    return out.join('\n');
  }).join('\n\n\n') + '\n';
}

const safeName = (t) => String(t || 'Untitled').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled';

module.exports = { toShow, toProject, toChordPro, toPlainText, safeName };
