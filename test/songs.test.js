// Quick checks for the song reader. Run: npm test
'use strict';
const assert = require('assert');
const S = require('../src/songs');

const text = `order: Verse 1, Chorus, Verse 2, Chorus
Tempo: 72
[Verse 1]
G           C       G
Line one of verse one
D
Line two of verse one

Line three after a page break
[Chorus]
C   G
Chorus line one
Chorus line two
[Verse 2]
Verse two only line`;

const song = { id: 'x', title: 'Test', key: 'G', text };
const slides = S.buildSlides(song, { maxLines: 4 });
assert.deepStrictEqual(slides.map((s) => s.label), ['Verse 1', 'Verse 1 · 2', 'Chorus', 'Verse 2', 'Chorus']);
assert.deepStrictEqual(slides[0].lines, ['Line one of verse one', 'Line two of verse one']);
assert.strictEqual(slides[0].key, '1');
assert.strictEqual(slides[2].key, 'C');
assert.strictEqual(slides[0].rows[0].c.trim().split(/\s+/).join(' '), 'G C G');

// transposing for the service key keeps chords lined up
const up = S.buildSlides(song, { shift: S.keyShift('G', 'A') });
assert.strictEqual(up[0].rows[0].c, 'A           D       A');
assert.strictEqual(S.keyName('G', 2), 'A');
assert.strictEqual(S.keyName('G', -2), 'F');
assert.strictEqual(S.transposeChord('D/F#', 2, false), 'E/G#');

// long pages are split for the projector
const long = { text: '[Verse]\n' + Array.from({ length: 9 }, (_, i) => 'line ' + (i + 1)).join('\n') };
assert.deepStrictEqual(S.buildSlides(long, { maxLines: 4 }).map((s) => s.lines.length), [4, 4, 1]);

// lyrics that look a little like chords stay lyrics
assert.strictEqual(S.isChordLine('A New Day'), false);
assert.strictEqual(S.isChordLine('Am  G/B  C'), true);

// every real song reads without errors
const fs = require('fs');
for (const f of ['/home/claude/import/GH-SongBook-import.json', '/home/claude/fsx/GH-SongBook-FreeShow-songs.json']) {
  if (!fs.existsSync(f)) continue;
  const songs = JSON.parse(fs.readFileSync(f, 'utf8')).songs;
  let n = 0, empty = [];
  for (const s of songs) { const sl = S.buildSlides(s); n += sl.length; if (!sl.length) empty.push(s.title); assert(sl.every((x) => x.lines.length <= 4)); }
  console.log(`${f.split('/').pop()}: ${songs.length} songs → ${n} slides, ${empty.length} with no words ${empty.slice(0, 5).join(', ')}`);
}
console.log('songs.test.js: all checks passed');
