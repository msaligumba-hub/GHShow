// Build assets/bibles/MBBTAG.json.gz from the church's Magandang Balita Biblia (2005) file (XML, or a Word file holding it).
// The church has the Philippine Bible Society's permission, covering public use (Mark, Dec 14 2026); see assets/bibles/MBBTAG-LICENSE.txt.
// usage: node scripts/make_mbbtag.js <MBBTAG file> [output .json.gz]
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { buildBible } = require('../src/bibleimport');
const [src, dst = path.join(__dirname, '..', 'assets', 'bibles', 'MBBTAG.json.gz')] = process.argv.slice(2);
const { data, report } = buildBible(fs.readFileSync(src), path.basename(src));
if (data.abbr !== 'MBBTAG') throw new Error(`This file reads as ${data.abbr}, not the Magandang Balita Biblia.`);
delete data.source;
fs.writeFileSync(dst, zlib.gzipSync(JSON.stringify(data), { level: 9 }));
console.log(dst, report);
