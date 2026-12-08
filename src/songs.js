// GH Show — reading GH Song Book songs.
// A song's text uses the GH Song Book format:
//   order: Verse 1, Chorus, Verse 2, Chorus      (optional)
//   Tempo: 72 / Time: 6/8 / Link: https://…        (optional, ignored here)
//   [Verse 1]
//   G          C
//   Amazing grace…        <- chord line above a lyric line
// Blank lines inside a section start a new projector page.
'use strict';

const CH = /^[A-G][#b]?(m|maj|min|M|dim|aug|sus|add)?\d*(sus\d*|add\d+|maj\d*|b\d+|#\d+)*(\/[A-G][#b]?)?$/;
const FILL = /^(\||-|\/|x\d+|\(?\d+x\)?|\(|\)|,|N\.?C\.?)$/i;
const isChordLine = (l) => {
  const t = String(l).trim().split(/\s+/).filter(Boolean);
  return t.length > 0 && t.some((x) => CH.test(x.replace(/,$/, ''))) && t.every((x) => CH.test(x.replace(/,$/, '')) || FILL.test(x));
};

const SH = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const NI = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const FLAT_MAJ = [5, 10, 3, 8, 1, 6], FLAT_MIN = [2, 7, 0, 5, 10, 3];

function keyRoot(k) {
  const m = String(k || '').trim().match(/^([A-G][#b]?)(m(?!aj))?/);
  if (!m || NI[m[1]] === undefined) return null;
  return { pc: NI[m[1]], minor: !!m[2] };
}
// semitones from the song's written key to the key chosen for the service
function keyShift(fromKey, toKey) {
  const a = keyRoot(fromKey), b = keyRoot(toKey);
  if (!a || !b) return 0;
  let d = ((b.pc - a.pc) % 12 + 12) % 12;
  if (d > 6) d -= 12;
  return d;
}
function transposeChord(c, k, flats) {
  if (!k) return c;
  const f = (n) => { const i = NI[n]; return i === undefined ? n : (flats ? FL : SH)[((i + k) % 12 + 12) % 12]; };
  return c.replace(/^([A-G][#b]?)/, (m, n) => f(n)).replace(/\/([A-G][#b]?)/, (m, n) => '/' + f(n));
}
// keep chords lined up over the words after transposing
function transposeLine(line, k, flats) {
  if (!k || !line) return line;
  let out = '';
  for (const m of line.matchAll(/\S+/g)) {
    const tok = m[0];
    const nt = CH.test(tok.replace(/,$/, '')) ? transposeChord(tok, k, flats) : tok;
    const pos = Math.max(m.index, out.length + (out.length ? 1 : 0));
    out = out.padEnd(pos, ' ') + nt;
  }
  return out;
}
function usesFlats(key, k) {
  const a = keyRoot(key);
  if (!a) return false;
  return (a.minor ? FLAT_MIN : FLAT_MAJ).includes(((a.pc + k) % 12 + 12) % 12);
}
function keyName(key, k) {
  const a = keyRoot(key);
  if (!a) return '';
  const pc = ((a.pc + k) % 12 + 12) % 12;
  return (usesFlats(key, k) ? FL : SH)[pc] + (a.minor ? 'm' : '');
}

const META = /^\s*(tempo|bpm|time|link)\s*:/i;

// Split a song into sections: [{ name, pages: [[{c, w}]] }] plus the order to play them in.
function parseSong(text) {
  const secs = {}, list = [];
  let order = null, s = null;
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const h = raw.match(/^\s*\[(.+?)\]\s*$/);
    const o = raw.match(/^\s*order\s*:\s*(.+)$/i);
    if (o) { order = o[1].split(',').map((x) => x.trim()).filter(Boolean); continue; }
    if (META.test(raw)) continue;
    if (h) { s = { name: h[1].trim(), lines: [] }; secs[s.name.toLowerCase()] = s; list.push(s); continue; }
    if (!s) { if (!raw.trim()) continue; s = { name: 'Song', lines: [] }; secs.song = s; list.push(s); }
    s.lines.push(raw.replace(/\s+$/, ''));
  }
  for (const x of list) {
    const pages = [[]], L = x.lines;
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      if (!l.trim()) { if (pages[pages.length - 1].length) pages.push([]); continue; }
      if (isChordLine(l)) {
        const nxt = L[i + 1];
        if (nxt !== undefined && nxt.trim() && !isChordLine(nxt) && !/^\s*\[/.test(nxt)) { pages[pages.length - 1].push({ c: l, w: nxt }); i++; }
        else pages[pages.length - 1].push({ c: l, w: '' });
      } else pages[pages.length - 1].push({ c: '', w: l });
    }
    if (!pages[pages.length - 1].length) pages.pop();
    x.pages = pages;
    x.hasWords = pages.some((p) => p.some((r) => r.w.trim()));
  }
  const seq = (order || list.map((x) => x.name)).map((n) => secs[n.toLowerCase()]).filter(Boolean);
  return { sections: list, flow: seq.length ? seq : list };
}

// A page that has too many sung lines for the projector is split into chunks.
function chunkRows(rows, max) {
  const sung = rows.filter((r) => r.w.trim());
  if (sung.length <= max) return [rows];
  const out = []; let cur = [], n = 0;
  for (const r of rows) {
    cur.push(r);
    if (r.w.trim()) n++;
    if (n >= max) { out.push(cur); cur = []; n = 0; }
  }
  if (cur.length) { if (cur.some((r) => r.w.trim()) || !out.length) out.push(cur); else out[out.length - 1].push(...cur); }
  return out;
}

const PART_KEYS = [
  [/^chorus/i, 'C'], [/^pre[\s-]*chorus/i, 'P'], [/^bridge/i, 'B'], [/^tag/i, 'T'],
  [/^(ending|outro)/i, 'E'], [/^intro/i, 'I'],
];
function partKey(name) {
  const v = String(name).match(/^verse\s*(\d)?/i);
  if (v) return v[1] || '1';
  for (const [re, k] of PART_KEYS) if (re.test(name)) return k;
  return '';
}

// Everything the operator clicks through: one slide per projector page, in singing order.
function buildSlides(song, opts = {}) {
  const max = opts.maxLines || 4;
  const shift = opts.shift || 0;
  const flats = usesFlats(song.key, shift);
  const { flow } = parseSong(song.text);
  const slides = [];
  flow.forEach((sec, si) => {
    if (!sec.hasWords) return;
    const pages = [];
    sec.pages.forEach((p) => chunkRows(p, max).forEach((c) => { if (c.some((r) => r.w.trim())) pages.push(c); }));
    pages.forEach((rows, pi) => {
      slides.push({
        part: sec.name,
        label: pages.length > 1 ? `${sec.name}${pi ? ' · ' + (pi + 1) : ''}` : sec.name,
        first: pi === 0,
        occurrence: si,
        key: pi === 0 ? partKey(sec.name) : '',
        lines: rows.filter((r) => r.w.trim()).map((r) => r.w.trim()),
        rows: rows.map((r) => ({ c: transposeLine(r.c, shift, flats), w: r.w })),
      });
    });
  });
  return slides;
}

function partColor(name) {
  const n = String(name).toLowerCase();
  if (n.includes('pre')) return '#14b8a6';
  if (n.includes('chorus') || n.includes('tag')) return '#f97316';
  if (n.includes('verse')) return '#3b82f6';
  if (n.includes('bridge')) return '#a855f7';
  return '#94a3b8';
}

const normTitle = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const api = { isChordLine, keyRoot, keyShift, keyName, transposeChord, transposeLine, usesFlats, parseSong, buildSlides, partKey, partColor, normTitle };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.GHSongs = api;
