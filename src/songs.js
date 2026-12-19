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

// ♯ and ♭ typed or pasted from other apps work the same as # and b
const acc = (t) => String(t == null ? '' : t).replace(/♯/g, '#').replace(/♭/g, 'b');
function keyRoot(k) {
  const m = acc(k).trim().match(/^([A-G][#b]?)(m(?!aj))?/);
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
  line = acc(line);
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
  text = acc(text);
  const secs = {}, list = [];
  let order = null, s = null;
  const all = String(text || '').replace(/\r/g, '').split('\n');
  for (let ln = 0; ln < all.length; ln++) {
    const raw = all[ln];
    const h = raw.match(/^\s*\[(.+?)\]\s*$/);
    const o = raw.match(/^\s*order\s*:\s*(.+)$/i);
    if (o) { order = o[1].split(',').map((x) => x.trim()).filter(Boolean); continue; }
    if (META.test(raw)) continue;
    if (h) { s = { name: h[1].trim(), lines: [], lns: [], head: ln }; secs[s.name.toLowerCase()] = s; list.push(s); continue; }
    if (!s) { if (!raw.trim()) continue; s = { name: 'Song', lines: [], lns: [], head: -1 }; secs.song = s; list.push(s); }
    s.lines.push(raw.replace(/\s+$/, '')); s.lns.push(ln);
  }
  for (const x of list) {
    const pages = [[]], L = x.lines;
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      if (!l.trim()) { if (pages[pages.length - 1].length) pages.push([]); continue; }
      if (isChordLine(l)) {
        const nxt = L[i + 1];
        if (nxt !== undefined && nxt.trim() && !isChordLine(nxt) && !/^\s*\[/.test(nxt)) { pages[pages.length - 1].push({ c: l, w: nxt, a: x.lns[i], b: x.lns[i + 1] }); i++; }
        else pages[pages.length - 1].push({ c: l, w: '', a: x.lns[i], b: x.lns[i] });
      } else pages[pages.length - 1].push({ c: '', w: l, a: x.lns[i], b: x.lns[i] });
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
  const max = opts.maxLines || 3;
  const shift = opts.shift || 0;
  const flats = usesFlats(song.key, shift);
  const { flow, sections } = parseSong(song.text);
  const slides = [];
  flow.forEach((sec, si) => {
    if (!sec.hasWords) return;
    const pages = [], pageOf = [], pageFirst = [];
    let ep = 0;   // the split (empty-line page) each slide comes from: GH Song Book shows these as "Verse · 2"
    sec.pages.forEach((p) => { let firstHere = true; let any = false; chunkRows(p, max).forEach((c) => { if (c.some((r) => r.w.trim())) { pages.push(c); pageOf.push(ep); pageFirst.push(firstHere); firstHere = false; any = true; } }); if (any) ep++; });
    pages.forEach((rows, pi) => {
      slides.push({
        page: pageOf[pi], pageFirst: pageFirst[pi],
        part: sec.name,
        label: pages.length > 1 ? `${sec.name}${pi ? ' · ' + (pi + 1) : ''}` : sec.name,
        first: pi === 0,
        occurrence: si,
        key: pi === 0 ? partKey(sec.name) : '',
        lines: rows.filter((r) => r.w.trim()).map((r) => r.w.trim()),
        rows: rows.map((r) => ({ c: transposeLine(r.c, shift, flats), w: r.w })),
        // where this slide's lines are in the song text, for editing one slide
        sec: sections.indexOf(sec), range: [rows[0].a, rows[rows.length - 1].b],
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

/* ---- editing a song's text (used by Edit song and the slide menu) ---- */
const splitLines = (t) => String(t || '').replace(/\r/g, '').split('\n');
// lyrics without chord lines; chords are kept aside and put back by mergeLyrics
function lyricsOnly(text) { return splitLines(text).filter((l) => !(l.trim() && isChordLine(l))).join('\n'); }
// put edited lyrics back under their chords: unchanged lines keep their chords, changed lines keep
// the chords of the line they replaced, new lines get none, removed lines take their chords with them
function mergeLyrics(text, edited) {
  const L = splitLines(text), units = []; let pend = [];
  for (const l of L) { if (l.trim() && isChordLine(l)) pend.push(l); else { units.push({ ch: pend, l }); pend = []; } }
  const tail = pend, E = splitLines(edited), O = units.map((u) => u.l), n = O.length, m = E.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = O[i] === E[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = []; let i = 0, j = 0;
  const flush = (oi, oe, ej, ee) => {   // a changed block: pair lines up in order
    for (let k = 0; k < Math.max(oe - oi, ee - ej); k++) {
      if (ej + k < ee) { if (oi + k < oe) out.push(...units[oi + k].ch); out.push(E[ej + k]); }
    }
  };
  while (i < n || j < m) {
    if (i < n && j < m && O[i] === E[j]) { out.push(...units[i].ch, E[j]); i++; j++; continue; }
    let i2 = i, j2 = j;
    while ((i2 < n || j2 < m) && !(i2 < n && j2 < m && O[i2] === E[j2] && dp[i2][j2] === dp[i][j])) {
      if (j2 >= m || (i2 < n && dp[i2 + 1][j2] >= dp[i2][j2 + 1])) i2++; else j2++;
    }
    flush(i, i2, j, j2); i = i2; j = j2;
  }
  out.push(...tail);
  return out.join('\n');
}
function replaceLines(text, a, b, lines) { const L = splitLines(text); L.splice(a, b - a + 1, ...lines); return tidy(L).join('\n'); }
function tidy(L) { const o = []; for (const l of L) { if (!l.trim() && o.length && !o[o.length - 1].trim()) continue; o.push(l); } while (o.length && !o[o.length - 1].trim()) o.pop(); return o; }
// change the words of one slide
function editSlide(text, slide, edited) {
  const L = splitLines(text), [a, b] = slide.range;
  return replaceLines(text, a, b, splitLines(mergeLyrics(L.slice(a, b + 1).join('\n'), edited)));
}
// a copy of the slide right after it, in the same part
function duplicateSlide(text, slide) {
  const L = splitLines(text), [a, b] = slide.range;
  L.splice(b + 1, 0, '', ...L.slice(a, b + 1));
  return tidy(L).join('\n');
}
function deleteSlide(text, slide) { return replaceLines(text, slide.range[0], slide.range[1], []); }
// copy (keep = true) or move the slide into another part; a new part goes right after the current one
function slideToPart(text, slide, name, keep) {
  name = String(name || '').trim(); if (!name) return text;
  let L = splitLines(text); const [a, b] = slide.range; const lines = L.slice(a, b + 1);
  const p0 = parseSong(text), cur = p0.sections[slide.sec];
  if (!keep) { L.splice(a, b - a + 1); L = tidy(L); }
  let t = L.join('\n'); const p = parseSong(t);
  const target = p.sections.find((x) => x.name.toLowerCase() === name.toLowerCase());
  const endOf = (sec) => { const i = p.sections.indexOf(sec), nx = p.sections[i + 1]; return nx ? nx.head - 1 : L.length - 1; };
  const gap = (i) => (L[i] !== undefined && L[i].trim() ? [''] : []);   // keep a blank line before the next part
  if (target) { const e = endOf(target); L.splice(e + 1, 0, '', ...lines, ...gap(e + 1)); return tidy(L).join('\n'); }
  const after = cur ? p.sections.find((x) => x.name === cur.name) : null;
  const at = after ? endOf(after) + 1 : L.length;
  L.splice(at, 0, '', `[${name}]`, ...lines, ...gap(at));
  // keep the song order: the new part plays right after the current one
  const oi = L.findIndex((l) => /^\s*order\s*:/i.test(l));
  if (oi >= 0 && cur) {
    const names = L[oi].replace(/^\s*order\s*:\s*/i, '').split(',').map((x) => x.trim()).filter(Boolean);
    let seen = -1, pos = -1;
    names.forEach((n, k) => { if (p0.sections.some((x) => x.name.toLowerCase() === n.toLowerCase())) { seen++; if (seen === slide.occurrence) pos = k; } });
    if (pos < 0) pos = names.findIndex((n) => n.toLowerCase() === cur.name.toLowerCase());
    names.splice(pos + 1, 0, name);
    L[oi] = 'order: ' + names.join(', ');
  }
  return tidy(L).join('\n');
}

const hasChords = (text) => splitLines(text).some((l) => l.trim() && !/^\s*\[/.test(l) && isChordLine(l));
// a chord sheet copied from a website or ChordPro file -> GH Song Book format
//  "[G]Amazing [C]grace" -> chord line above the words · "Verse 1:" / "CHORUS" -> [Verse 1] · [ch]G[/ch] tags removed
function fromChordSheet(text) {
  const out = [];
  for (let raw of splitLines(text)) {
    raw = raw.replace(/\[\/?(ch|tab)\]/gi, '').replace(/\t/g, '    ').replace(/\s+$/, '');
    const head = raw.match(/^\s*\[?\s*((?:verse|chorus|pre[\s-]*chorus|bridge|tag|intro|outro|ending|interlude|instrumental|refrain|vamp)(?:\s*\d+)?)\s*\]?\s*:?\s*$/i);
    if (head) { const n = head[1].trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/Pre[\s-]*Chorus/i, 'Pre-Chorus'); if (out.length && out[out.length - 1].trim()) out.push(''); out.push(`[${n}]`); continue; }
    const inl = [...raw.matchAll(/\[([^\]]+)\]/g)];
    if (inl.length && inl.every((m) => CH.test(m[1].trim()) || FILL.test(m[1].trim())) && raw.replace(/\[[^\]]+\]/g, '').trim()) {
      let chords = '', words = '';
      for (const m of raw.matchAll(/\[([^\]]*)\]|([^[]+)/g)) {
        if (m[1] !== undefined) { const pos = words.length; chords = chords.padEnd(pos, ' ') + (chords.length > pos ? ' ' : '') + m[1].trim(); }
        else words += m[2];
      }
      out.push(chords.replace(/\s+$/, ''), words.replace(/\s+$/, ''));
      continue;
    }
    out.push(raw);
  }
  return tidy(out).join('\n');
}

// A whole chord sheet (from Ultimate Guitar and the like) -> a GH Song Book song:
// junk lines and tabs dropped, Key and Capo picked up, repeated parts kept once with an order: line,
// different parts with the same name numbered (Verse 1, Verse 2 / Chorus, Chorus 2), "x2" marks removed.
function smartChordSheet(raw) {
  let key = '', capo = '';
  const keep = [];
  for (let l of splitLines(raw)) {
    const k = l.match(/^\s*key\s*[:=]\s*([A-G][#b]?m?)\b/i); if (k) { key = k[1]; continue; }
    const c = l.match(/^\s*capo\s*[:=]?\s*(\d+|no capo)/i); if (c) { capo = /no/i.test(c[1]) ? '' : c[1]; continue; }
    if (/^\s*(tuning|difficulty|chords?( used)?|strumming|author|artist|song|tempo|bpm|time signature|page \d+\s*\/\s*\d+|x\s*$)\s*[:=]?/i.test(l) && !/\[/.test(l) && l.length < 80) continue;
    if (/^\s*[eEBGDA]?\s*\|?[-0-9hpbr\/\\~x|]{6,}\|?\s*$/.test(l)) continue;      // guitar tab lines
    if (/^\s*(\d+\s*)?(spotify|youtube|ultimate guitar|ultimate-guitar|print|transpose|autoscroll|report bad tab|rating|views?)\b/i.test(l)) continue;
    keep.push(l);
  }
  const base = fromChordSheet(keep.join('\n'));
  // split into parts
  const parts = []; let cur = null;
  for (const l of splitLines(base)) {
    const h = l.match(/^\s*\[(.+?)\]\s*$/);
    if (h) { cur = { name: h[1].trim(), lines: [] }; parts.push(cur); continue; }
    if (!cur) { if (!l.trim()) continue; cur = { name: 'Verse', lines: [] }; parts.push(cur); }
    cur.lines.push(l.replace(/\s*\(?\s*[xX]\s*\d+\s*\)?\s*$/, (m) => (/[xX]\s*\d/.test(m) ? '' : m)));
  }
  parts.forEach((p) => { p.lines = tidy(p.lines); while (p.lines.length && !p.lines[0].trim()) p.lines.shift(); p.body = p.lines.join('\n'); p.words = p.lines.filter((x) => x.trim() && !isChordLine(x)).map((x) => x.trim().toLowerCase()).join('|'); });
  // same name with no body ("[Chorus]" written again) means "repeat it"
  const out = [], order = [], byBase = {};
  const baseName = (n) => n.replace(/\s*\d+$/, '').trim();
  for (const p of parts) {
    const b = baseName(p.name).toLowerCase();
    const same = out.find((o) => baseName(o.name).toLowerCase() === b && (o.words === p.words || (!p.words && !p.body.trim()) || (!p.words && o.body === p.body)));
    if (same) { order.push(same.name); continue; }
    // a new part: number it when its name is already taken (or would be confusing)
    let name = p.name;
    const n = (byBase[b] || 0) + 1; byBase[b] = n;
    if (n > 1 || out.some((o) => o.name.toLowerCase() === name.toLowerCase())) {
      if (/^verse$/i.test(baseName(name)) && n === 2) { const first = out.find((o) => baseName(o.name).toLowerCase() === 'verse' && !/\d$/.test(o.name)); if (first) { order.forEach((x, i) => { if (x === first.name) order[i] = 'Verse 1'; }); first.name = 'Verse 1'; } }
      name = /\d$/.test(name) && !out.some((o) => o.name.toLowerCase() === name.toLowerCase()) ? name : `${baseName(p.name)} ${n}`;
    }
    p.name = name; out.push(p); order.push(name);
  }
  const needsOrder = order.length !== out.length || order.some((n, i) => out[i].name !== n);
  const text = [needsOrder ? 'order: ' + order.join(', ') : null, ...out.flatMap((p) => ['', `[${p.name}]`, ...p.lines])].filter((x) => x !== null);
  return { text: tidy(text).join('\n').replace(/^\n+/, ''), key, capo, parts: out.length, repeats: order.length - out.length };
}

// Alt+Enter: split the slide at the cursor (pos = character index in the text).
// Mid-line splits the line (and the chord line above it at the same spot). Returns { text, pos }.
function splitAt(text, pos) {
  const L = splitLines(text); let i = 0, acc = 0;
  while (i < L.length - 1 && acc + L[i].length < pos) { acc += L[i].length + 1; i++; }
  let col = Math.max(0, Math.min(pos - acc, L[i].length));
  const line = L[i], hasChord = i > 0 && L[i - 1].trim() && isChordLine(L[i - 1]) && !isChordLine(line);
  if (isChordLine(line) && line.trim()) col = line.length;   // on a chord line: split after its words
  const at = (k) => L.slice(0, k).reduce((n, x) => n + x.length + 1, 0);
  if (!line.slice(0, col).trim()) {          // at the start: new slide begins with this line
    const k = hasChord ? i - 1 : i; L.splice(k, 0, ''); return { text: L.join('\n'), pos: at(k + 1) };
  }
  if (!line.slice(col).trim()) {             // at the end: new slide begins after this line
    const k = isChordLine(line) && L[i + 1] !== undefined && !isChordLine(L[i + 1]) ? i + 2 : i + 1;
    L.splice(k, 0, ''); return { text: L.join('\n'), pos: at(k + 1) };
  }
  const left = line.slice(0, col).replace(/\s+$/, ''), rest = line.slice(col), right = rest.replace(/^\s+/, ''), cut = rest.length - right.length;
  const rows = [left, '', right];
  if (hasChord) { const c = L[i - 1]; rows.splice(0, 0, c.slice(0, col).replace(/\s+$/, '')); rows.splice(3, 0, c.slice(col + cut).replace(/\s+$/, '')); L.splice(i - 1, 2, ...rows); return { text: L.join('\n'), pos: at(i - 1 + 4) }; }
  L.splice(i, 1, ...rows); return { text: L.join('\n'), pos: at(i + 2) };
}

const normTitle = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const api = { splitAt, smartChordSheet, hasChords, fromChordSheet, lyricsOnly, mergeLyrics, editSlide, duplicateSlide, deleteSlide, slideToPart, isChordLine, keyRoot, keyShift, keyName, transposeChord, transposeLine, usesFlats, parseSong, buildSlides, partKey, partColor, normTitle };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.GHSongs = api;
