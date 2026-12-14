// Build the two New Living Translation editions from the church's files (permission: Mark, Dec 14 2026).
//   node scripts/make_nlt.js later <NLT XML file>  [output .json.gz]   -> assets/bibles/NLT.json.gz      (2004 and later text)
//   node scripts/make_nlt.js 1996  <NLT text file> [output .json.gz]   -> assets/bibles/NLT1996.json.gz  (first edition, 1996)
// The church's files were named the other way round: "NLT_1996" holds the later text and "TPT" holds the 1996 text.
// Fixes, which change layout only, except 2 Samuel 19:41 in the later NLT (see BROKEN) and six lost é's:
//  - a space where the file lost a paragraph break between two sentences ("Abel.When" -> "Abel. When");
//  - the 1996 file: lines that continue a verse are joined to it, verses run together on one line are split,
//    and the words its converter mangled are put back ("numbersber" -> "number", "Leviticusites" -> "Levites", "Joshuaeph" -> "Joseph");
//  - the Numbers 1 and 2 tables are set out a row per line;
//  - a verse number the file skips is joined to the verse before (the NLT prints some verses together, as "16-17",
//    and leaves a few verses to its footnotes, like Matthew 17:21), as the other built-in Bibles do.
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { parseXml, docxText } = require('../src/bibleimport');
const { BOOKS } = require('../src/bible');

const CREDIT = {
  later: 'Scripture quotations marked NLT are taken from the Holy Bible, New Living Translation, copyright © 1996, 2004, 2015 by Tyndale House Foundation. Used by permission of Tyndale House Publishers, Carol Stream, Illinois 60188. All rights reserved.',
  1996: 'Scripture quotations marked NLT1996 are taken from the Holy Bible, New Living Translation, copyright © 1996. Used by permission of Tyndale House Publishers, Inc., Wheaton, Illinois 60189. All rights reserved.',
};

// The later NLT file has one verse where the export overwrote part of the text with markup. The words put back
// were checked against the NLT on bible.com and biblestudytools.com (Dec 14 2026); the rest of the verse is the file's own.
const BROKEN = [
  { b: 9, c: 19, v: 41, bad: 'stole the vnumber="2"> He sent the troopsr of helping', good: "stole the king and didn't give us the honor of helping" },
];

const norm = (s) => String(s).replace(/[\s–\[\]]+/g, '');
// A straight quote glued to a capital after a full stop opens the next paragraph (in the NLT a speech that runs on
// to a new paragraph opens it with a quote mark), so the space goes before it.
const unglue = (s) => s
  .replace(/([a-z0-9][.!?])([A-Z])/g, '$1 $2')            // "Abel.When"
  .replace(/([a-z0-9][.!?,;:])"(?=[A-Z])/g, '$1 "')         // asked."Yes  ->  asked. "Yes
  .replace(/([a-z][.!?,][’”])([A-Z])/g, '$1 $2');

// Numbers 1:20 and 2:3, 2:10, 2:18, 2:25 hold the table's heading and first row after the introduction; the
// following verses hold one row each.
function tables(books) {
  const set = [];
  const num = books[3];
  const head = (c, v, cols) => {
    const ch = num[c - 1], t = ch[v - 1];
    const m = t.match(new RegExp(`^(.*?:)\\s*\\[?(${cols.join(' ')})\\]?\\s+(.*)$`));
    if (!m) throw new Error(`Numbers ${c}:${v} doesn't hold the table heading`);
    const out = `${m[1]}\n${cols.join(' – ')}\n${row(m[3], cols.length)}`;
    if (norm(out) !== norm(t)) throw new Error(`Numbers ${c}:${v}: words changed`);
    ch[v - 1] = out; set.push(`${c}:${v}`);
  };
  const row = (t, n) => {
    const m = t.match(/^(.*?) ([\d,]+)$/);
    if (!m) throw new Error('not a table row: ' + t);
    if (n === 2) return `${m[1]} – ${m[2]}`;
    const sp = m[1].indexOf(' ');
    return `${m[1].slice(0, sp)} – ${m[1].slice(sp + 1)} – ${m[2]}`;
  };
  const rows = (c, from, to, n) => {
    for (let v = from; v <= to; v++) {
      const ch = num[c - 1];
      if (!ch[v - 1]) continue;
      const out = row(ch[v - 1], n);
      if (norm(out) !== norm(ch[v - 1])) throw new Error(`Numbers ${c}:${v}: words changed`);
      ch[v - 1] = out; set.push(`${c}:${v}`);
    }
  };
  head(1, 20, ['Tribe', 'Number']); rows(1, 22, 43, 2);
  for (const [v, to] of [[3, 8], [10, 15], [18, 23], [25, 30]]) { head(2, v, ['Tribe', 'Leader', 'Number']); rows(2, v + 2, to, 3); }
  return set;
}

// "Book c:v text" lines (the 1996 file)
function parseText(text) {
  const names = BOOKS.map((b) => b[0].replace(/ /g, ''));
  const idx = (name) => names.indexOf(name.replace(/ /g, ''));
  const books = Array.from({ length: 66 }, () => []);
  const refRe = /^((?:[1-3] ?)?[A-Z][A-Za-z]+(?: of [A-Z][a-z]+)?) (\d+):(\d+)(?: (.*))?$/;
  let cur = null, mended = 0, split = 0, joined = 0;
  const put = (b, c, v, t) => {
    const ch = books[b][c - 1] = books[b][c - 1] || [];
    while (ch.length < v) ch.push(undefined);
    if (ch[v - 1] !== undefined) throw new Error(`${names[b]} ${c}:${v} twice`);
    ch[v - 1] = t; cur = { b, c, v };
  };
  const mend = (s) => {
    const o = s
      .replace(/\b([Nn])umbers(?=ber|erous)/g, '$1um')
      .replace(/\bLeviticus(?=it)/g, 'Lev')
      .replace(/\bexodusdus\b/g, 'exodus')
      .replace(/\bJoshuaeph\b/g, 'Joseph');
    if (o !== s) mended++;
    return o;
  };
  for (const raw of String(text).split(/\r?\n/)) {
    const line = mend(raw.trim());
    if (!line) continue;
    const m = line.match(refRe);
    if (m && idx(m[1]) >= 0) {
      const b = idx(m[1]), name = m[1];
      // verses run together on one line: "Revelation 1:2 … Revelation 1:3 …"
      const parts = (m[4] || '').split(new RegExp(` (?=${name.replace(/ /g, ' ?')} \\d+:\\d+ )`));
      put(b, +m[2], +m[3], parts[0].trim());
      for (const p of parts.slice(1)) { const q = p.match(refRe); put(b, +q[2], +q[3], (q[4] || '').trim()); split++; }
    } else if (cur) {
      if (/^(The Holy Bible|New Living Translation)/.test(line) && !books[0].length) continue;
      const ch = books[cur.b][cur.c - 1];
      ch[cur.v - 1] = (ch[cur.v - 1] ? ch[cur.v - 1] + ' ' : '') + line; joined++;
    }
  }
  return { books, mended, split, joined };
}

function finish(books) {
  let joinedUp = 0, missing = [];
  books.forEach((b, i) => b.forEach((ch, c) => {
    for (let v = 0; v < ch.length; v++) {
      if (ch[v] === undefined || ch[v] === '') {
        if (v > 0) { ch[v] = ''; joinedUp++; } else { ch[v] = null; missing.push(`${BOOKS[i][0]} ${c + 1}:${v + 1}`); }
      }
    }
  }));
  books.forEach((b, i) => { for (let c = 0; c < b.length; c++) if (!b[c]) { b[c] = []; missing.push(`${BOOKS[i][0]} ${c + 1}`); } });
  return { joinedUp, missing };
}

const [mode, src, dstArg] = process.argv.slice(2);
if (!['later', '1996'].includes(mode) || !src) { console.error('usage: node scripts/make_nlt.js later|1996 <file> [output .json.gz]'); process.exit(1); }
const buf = fs.readFileSync(src);
const text = buf.slice(0, 2).toString('latin1') === 'PK' ? docxText(buf) : buf.toString('utf8');
const report = {};
let books;
if (mode === 'later') {
  const p = parseXml(text);
  if (!/NLT/i.test(p.meta.translation)) throw new Error(`This file reads as ${p.meta.translation}, not the NLT.`);
  books = p.books;
  for (const f of BROKEN) {
    const ch = books[f.b][f.c - 1];
    if (ch[f.v - 1].includes(f.bad)) { ch[f.v - 1] = ch[f.v - 1].replace(f.bad, f.good); report.repaired = (report.repaired || 0) + 1; }
  }
  // the export lost the é in six words (fiancé, fiancée, fiancés, clichés)
  books.forEach((b) => b.forEach((ch) => ch.forEach((v, i) => { if (v && v.includes('\ufffd')) { ch[i] = v.replace(/(fianc|clich)\ufffd/g, '$1é'); report.accents = (report.accents || 0) + 1; } })));
} else {
  if (/^\s*</.test(text)) throw new Error('This is an XML file; the 1996 NLT file is plain text.');
  const p = parseText(text);
  books = p.books; Object.assign(report, { wordsMended: p.mended, linesSplit: p.split, linesJoined: p.joined });
}
let unglued = 0;
books.forEach((b) => b.forEach((ch) => ch.forEach((v, i) => { if (v) { const u = unglue(v); if (u !== v) { if (norm(u) !== norm(v)) throw new Error('unglue changed words'); ch[i] = u; unglued++; } } })));
report.versesUnglued = unglued;
const f = finish(books);
report.tableRows = tables(books).length;
Object.assign(report, { versesJoined: f.joinedUp, missing: f.missing });
report.verses = books.reduce((n, b) => n + b.reduce((m, ch) => m + ch.filter(Boolean).length, 0), 0);
const data = mode === 'later'
  ? { abbr: 'NLT', name: 'New Living Translation', lang: 'English', license: CREDIT.later, books }
  : { abbr: 'NLT1996', name: 'New Living Translation (1996)', lang: 'English', license: CREDIT[1996], books };
const dst = dstArg || path.join(__dirname, '..', 'assets', 'bibles', data.abbr + '.json.gz');
fs.writeFileSync(dst, zlib.gzipSync(JSON.stringify(data), { level: 9 }));
console.log(dst, report);
