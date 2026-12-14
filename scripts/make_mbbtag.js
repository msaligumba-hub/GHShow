// Build assets/bibles/MBBTAG.json.gz from the church's Magandang Balita Biblia (2005) file (XML, or a Word file holding it).
// The church has the Philippine Bible Society's permission, covering public use (Mark, Dec 14 2026); see assets/bibles/MBBTAG-LICENSE.txt.
// usage: node scripts/make_mbbtag.js <MBBTAG file> [Missing Verses file] [output .json.gz]
// The church's second file, "Missing Verses", holds the lists and tables that the main file left out (see scripts/mbb_missing.js).
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { buildBible } = require('../src/bibleimport');
const args = process.argv.slice(2);
const src = args[0], missing = args.find((a, i) => i > 0 && !/\.json\.gz$/.test(a)), dst = args.find((a) => /\.json\.gz$/.test(a)) || path.join(__dirname, '..', 'assets', 'bibles', 'MBBTAG.json.gz');
const { data, report } = buildBible(fs.readFileSync(src), path.basename(src));
if (data.abbr !== 'MBBTAG') throw new Error(`This file reads as ${data.abbr}, not the Magandang Balita Biblia.`);
delete data.source;
if (missing) {
  const r = require('./mbb_missing').fill(data, fs.readFileSync(missing, 'utf8'));
  report.versesAdded = r.added.length; report.stillMissing = r.stillMissing;
  report.versesMissing = r.stillMissing.length;
}
report.tablesSetOut = require('./mbb_missing').tidyTables(data).length;
fs.writeFileSync(dst, zlib.gzipSync(JSON.stringify(data), { level: 9 }));
console.log(dst, report);
