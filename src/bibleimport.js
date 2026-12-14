// GH Show — add a Bible from a file the church has (Zefania-style XML, or a Word file holding that XML).
// The text stays on this computer (userData/bibles); it is never part of the app or its downloads.
'use strict';
const AdmZip = require('adm-zip');

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unescape = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1); return n ? String.fromCodePoint(n) : ''; }
  return ENT[e.toLowerCase()] !== undefined ? ENT[e.toLowerCase()] : m;
});
const clean = (s) => unescape(String(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i')) || tag.match(new RegExp(`\\b${name}\\s*=\\s*'([^']*)'`, 'i')); return m ? unescape(m[1]) : ''; };

// The words typed in a Word document, one paragraph per line.
function docxText(buf) {
  let xml;
  try { xml = new AdmZip(buf).readAsText('word/document.xml'); } catch (e) { xml = ''; }
  if (!xml) throw new Error("This Word file has no text GH Show can read. Save it as plain text (.txt) and add that instead.");
  return xml.split(/<\/w:p>/).map((p) => (p.match(/<w:t[^>]*>[^<]*<\/w:t>|<w:tab\/>/g) || []).map((t) => t === '<w:tab/>' ? '\t' : unescape(t.replace(/<[^>]*>/g, ''))).join('')).join('\n');
}

/* ---------- Zefania-style XML -> books[66][chapter][verse] ---------- */
function parseXml(text) {
  const t = String(text).replace(/^﻿/, '');
  const head = t.match(/<(bible|XMLBIBLE)\b[^>]*>/i);
  if (!head) throw new Error("This file isn't a Bible file GH Show knows. It needs <bible> … <book> … <chapter> … <verse> (or Zefania XML).");
  const meta = { translation: attr(head[0], 'translation') || attr(head[0], 'biblename') || attr(head[0], 'name'), status: attr(head[0], 'status') || attr(head[0], 'copyright') };
  const t2 = t.match(/<title>([^<]*)<\/title>/i); if (!meta.translation && t2) meta.translation = unescape(t2[1]).trim();
  const r2 = t.match(/<rights>([^<]*)<\/rights>/i); if (!meta.status && r2) meta.status = unescape(r2[1]).trim();
  const books = Array.from({ length: 66 }, () => []);
  let book = -1, chapter = -1, nVerses = 0;
  const re = /<(book|BIBLEBOOK|chapter|CHAPTER)\b([^>]*)>|<(verse|VERS)\b([^>]*)>([\s\S]*?)<\/(?:verse|VERS)>/gi;
  let m;
  while ((m = re.exec(t))) {
    if (m[1]) {
      const kind = m[1].toLowerCase();
      const n = parseInt(attr(m[0], kind === 'biblebook' ? 'bnumber' : kind === 'chapter' && /cnumber/i.test(m[2]) ? 'cnumber' : 'number') || attr(m[0], 'bnumber') || attr(m[0], 'cnumber'), 10);
      if (kind === 'book' || kind === 'biblebook') { book = n >= 1 && n <= 66 ? n - 1 : -1; chapter = -1; }
      else chapter = n >= 1 ? n - 1 : -1;
    } else if (book >= 0 && chapter >= 0) {
      const v = parseInt(attr(m[0], 'number') || attr(m[0], 'vnumber'), 10);
      if (!(v >= 1)) continue;
      const ch = books[book][chapter] = books[book][chapter] || [];
      while (ch.length < v) ch.push('');
      ch[v - 1] = clean(m[5]);
      nVerses++;
    }
  }
  for (const b of books) for (let c = 0; c < b.length; c++) b[c] = b[c] || [];
  return { meta, books, nVerses };
}

/* ---------- known faults in the Magandang Balita Biblia (2005) export ----------
   Where the printed Bible has a table or a list (census, genealogies, lists of names), this export either joined
   those verses into one line and numbered the rest one after another, or left the list out. Each fix puts the
   verses back under their real numbers. Lines are [first old verse, last old verse, new number], with the
   merged text under the new number and the verses it covers left joined up to the next line's number.
   A chapter is only fixed while it still has the broken verse count, so a corrected file is left alone. */
const MBB_FIXES = {
  // 'book index:chapter': old = verse count in the broken file, len = real verse count, missingFrom = first verse the file left out.
  // A map line [a, b, n] copies old verses a..b to n, n+1, …; [a, b, n, 'join'] puts old a..b together as verse n.
  '3:1': { old: 13, len: 54, map: [[1, 4, 1], [5, 6, 5, 'join'], [7, 9, 17], [10, 11, 20, 'join'], [12, 12, 44]], glued: { from: 12, nums: [46, 47, 48, 49, 50, 51, 52, 53, 54] } },
  '3:7': { old: 11, len: 89, map: [[1, 11, 1]], missingFrom: 12 },
  '3:13': { old: 22, len: 33, map: [[1, 3, 1], [4, 4, 4], [5, 22, 16]] },
  '3:33': { old: 14, len: 56, map: [[1, 14, 1]], missingFrom: 15 },
  '12:11': { old: 25, len: 47, map: [[1, 25, 1]], missingFrom: 26 },
  '12:12': { old: 27, len: 40, map: [[1, 23, 1], [24, 24, 24], [25, 27, 38]] },
  '12:19': { old: 20, len: 19, map: [[1, 18, 1], [19, 20, 19, 'join']] },
  '12:24': { old: 20, len: 31, map: [[1, 6, 1], [7, 7, 7], [8, 20, 19]] },
  '12:25': { old: 8, len: 31, map: [[1, 8, 1]], missingFrom: 9 },
  '14:2': { old: 2, len: 70, map: [[1, 2, 1]], missingFrom: 3 },
  '15:7': { old: 7, len: 73, map: [[1, 7, 1]], missingFrom: 8 },
  '15:10': { old: 15, len: 39, map: [[1, 1, 1], [2, 2, 9], [3, 3, 14], [4, 15, 28]] },
  '39:1': { old: 13, len: 25, map: [[1, 1, 1], [2, 2, 2], [3, 3, 7], [4, 4, 12], [5, 13, 17]] },
  '41:3': { old: 27, len: 38, map: [[1, 23, 1]] },
};
// null = the file left this verse out; '' = joined to the verse before it (the words are under the first number)
function applyFix(old, fx) {
  const out = new Array(fx.len).fill(null);
  const starts = [];
  for (const [a, b, n, how] of fx.map) {
    if (how === 'join') { out[n - 1] = old.slice(a - 1, b).filter(Boolean).join(' '); starts.push(n); }
    else for (let k = 0; k <= b - a; k++) { out[n - 1 + k] = old[a - 1 + k] || ''; starts.push(n + k); }
  }
  if (fx.glued) {
    const pieces = splitGlued(old[fx.glued.from - 1] || '', fx.glued.nums, old.slice(fx.glued.from));
    const line = fx.map.find(([a]) => a === fx.glued.from);
    out[line[2] - 1] = pieces.head;
    for (const [n, text] of pieces.parts) { out[n - 1] = text; starts.push(n); }
  }
  starts.sort((x, y) => x - y);
  const end = fx.missingFrom ? fx.missingFrom - 1 : fx.len;
  for (let i = 0; i < starts.length; i++) {
    const stop = Math.min(i + 1 < starts.length ? starts[i + 1] - 1 : end, end);
    for (let v = starts[i] + 1; v <= stop; v++) if (out[v - 1] === null) out[v - 1] = '';
  }
  return out;
}
// "… lipi ng Israel. 46Ang kabuuang bilang …" -> head text, and [46, "Ang kabuuang bilang …"], …
function splitGlued(first, nums, rest) {
  const all = [first, ...rest].filter(Boolean).join(' ');
  const cuts = [];
  let from = 0;
  for (const n of nums) {
    const re = new RegExp(`(?<![\\d,.])${n}(?=[^\\d,])`, 'g');
    re.lastIndex = from;
    const m = re.exec(all);
    if (!m) break;
    cuts.push([n, m.index, m.index + String(n).length]);
    from = m.index + 1;
  }
  const head = (cuts.length ? all.slice(0, cuts[0][1]) : all).trim();
  const parts = cuts.map(([n, , s], i) => [n, all.slice(s, i + 1 < cuts.length ? cuts[i + 1][1] : all.length).trim()]);
  return { head, parts };
}

const KNOWN = [
  { test: /magandang\s+balita/i, abbr: 'MBBTAG', name: 'Magandang Balita Biblia (2005)', lang: 'Tagalog', fixes: MBB_FIXES,
    license: 'Magandang Balita Biblia © 2005 Philippine Bible Society. Used with permission.' },
];

// Text of the file (XML, or a Word file holding the XML) -> the Bible GH Show stores, ready to save.
function buildBible(buf, fileName) {
  let text;
  if (buf.slice(0, 2).toString('latin1') === 'PK') text = docxText(buf);
  else text = buf.toString('utf8');
  const { meta, books, nVerses } = parseXml(text);
  const filled = books.filter((b) => b.length).length;
  if (nVerses < 1000 || filled < 20) throw new Error(`This file has only ${nVerses} verses in ${filled} books, so it doesn't look like a whole Bible.`);
  const known = KNOWN.find((k) => k.test.test(meta.translation || '') || k.test.test(fileName || ''));
  let fixed = 0;
  if (known && known.fixes) {
    for (const [key, fx] of Object.entries(known.fixes)) {
      const [b, c] = key.split(':').map(Number);
      const ch = books[b] && books[b][c - 1];
      if (ch && ch.length === fx.old) { books[b][c - 1] = applyFix(ch, fx); fixed++; }
    }
  }
  const base = String(fileName || 'BIBLE').replace(/\.(docx?|xml|txt)$/gi, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12) || 'BIBLE';
  const missing = books.reduce((n, b) => n + b.reduce((m, ch) => m + ch.filter((v) => v === null).length, 0), 0);
  return {
    data: {
      abbr: known ? known.abbr : base,
      name: known ? known.name : (meta.translation || base),
      lang: known ? known.lang : (/tagalog|filipino/i.test(meta.translation) ? 'Tagalog' : ''),
      license: known ? known.license : (meta.status ? meta.status + (/permission/i.test(meta.status) ? '' : ' Used with permission.') : 'Used with permission.'),
      source: 'file', books,
    },
    report: { verses: nVerses, books: filled, chaptersFixed: fixed, versesMissing: missing },
  };
}

module.exports = { buildBible, parseXml, docxText, applyFix, MBB_FIXES };
