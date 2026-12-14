// Build assets/bibles/NASB1995.json.gz from the church's NASB 1995 file (Zefania XML, or a Word file holding it).
// The church has The Lockman Foundation's permission (Mark, Dec 14 2026); see assets/bibles/NASB1995-LICENSE.txt.
// usage: node scripts/make_nasb.js <NASB 1995 file> [output .json.gz]
// Words in [brackets] are the file's marks for words the translators supplied (italic in print); they are kept as given.
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { parseXml, docxText } = require('../src/bibleimport');
const [src, dstArg] = process.argv.slice(2);
const buf = fs.readFileSync(src);
const text = buf.slice(0, 2).toString('latin1') === 'PK' ? docxText(buf) : buf.toString('utf8');
const { meta, books, nVerses } = parseXml(text);
if (!/NAU|NASB/i.test(meta.translation)) throw new Error(`This file reads as ${meta.translation}, not the NASB 1995.`);
let empty = 0;
for (const b of books) for (const ch of b) for (let i = 0; i < ch.length; i++) if (!ch[i]) { ch[i] = null; empty++; }
const data = {
  abbr: 'NASB1995', name: 'New American Standard Bible 1995', lang: 'English',
  license: 'Scripture quotations taken from the (NASB®) New American Standard Bible®, Copyright © 1960, 1971, 1977, 1995 by The Lockman Foundation. Used by permission. All rights reserved. www.lockman.org',
  books,
};
const dst = dstArg || path.join(__dirname, '..', 'assets', 'bibles', 'NASB1995.json.gz');
fs.writeFileSync(dst, zlib.gzipSync(JSON.stringify(data), { level: 9 }));
console.log(dst, { verses: nVerses, books: books.filter((b) => b.length).length, chapters: books.reduce((n, b) => n + b.length, 0), missing: empty });
