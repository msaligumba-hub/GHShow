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

// ---- editing one slide ----
{
  const t = `order: Verse 1, Chorus, Verse 2
[Verse 1]
G           C
Line one
D
Line two
[Chorus]
C   G
Chorus one
Chorus two
[Verse 2]
Verse two`;
  const sl = S.buildSlides({ key: 'G', text: t }, { maxLines: 4 });
  // lyrics only and merging back keeps chords
  assert.ok(!S.lyricsOnly(t).includes('G           C'));
  assert.strictEqual(S.mergeLyrics(t, S.lyricsOnly(t)), t);
  const m = S.mergeLyrics('G  C\nLine one\nD\nLine two', 'Line one\nLine 2 changed\nNew line');
  assert.strictEqual(m, 'G  C\nLine one\nD\nLine 2 changed\nNew line');
  // edit a slide's words
  const e1 = S.editSlide(t, sl[0], 'Line one\nLine two fixed');
  assert.ok(e1.includes('D\nLine two fixed'));
  // duplicate: verse 1 becomes two pages
  const d = S.buildSlides({ text: S.duplicateSlide(t, sl[0]) }, { maxLines: 4 });
  assert.deepStrictEqual(d.map((x) => x.label), ['Verse 1', 'Verse 1 · 2', 'Chorus', 'Verse 2']);
  // copy the chorus as a new part "Tag", played after the chorus
  const tg = S.slideToPart(t, sl[1], 'Tag', true);
  assert.ok(/order: Verse 1, Chorus, Tag, Verse 2/.test(tg), tg);
  assert.deepStrictEqual(S.buildSlides({ text: tg }, { maxLines: 4 }).map((x) => x.label), ['Verse 1', 'Chorus', 'Tag', 'Verse 2']);
  // move verse 2 into the chorus part (existing): verse 2 section empties out
  const mv = S.slideToPart(t, sl[2], 'Chorus', false);
  assert.deepStrictEqual(S.buildSlides({ text: mv }, { maxLines: 4 }).map((x) => x.label), ['Verse 1', 'Chorus', 'Chorus · 2']);
  // delete
  assert.deepStrictEqual(S.buildSlides({ text: S.deleteSlide(t, sl[1]) }, { maxLines: 4 }).map((x) => x.label), ['Verse 1', 'Verse 2']);
  console.log('slide editing: all checks passed');
}
assert.strictEqual(S.fromChordSheet('Verse 1:\n[G]Amazing [C]grace'), '[Verse 1]\nG       C\nAmazing grace');
assert.ok(S.hasChords('[V]\nG C\nwords') && !S.hasChords('[V]\nwords'));
console.log('chord sheets: all checks passed');
{
  const ug = `Key: G
Capo: 2
Tuning: E A D G B E
[Intro]
G  C  G  D

[Verse 1]
G         C
Line one of verse one
D         G
Line two of verse one

[Chorus]
C       G
Chorus words here
D            G
Second chorus line (x2)

[Verse 2]
G         C
Verse two first line

[Chorus]
C       G
Chorus words here
D            G
Second chorus line

[Chorus]

[Bridge]
Em   C
Bridge words
e|-----3-----0-----|`;
  const r = S.smartChordSheet(ug);
  assert.strictEqual(r.key, 'G'); assert.strictEqual(r.capo, '2');
  assert.ok(r.text.startsWith('order: Intro, Verse 1, Chorus, Verse 2, Chorus, Chorus, Bridge'), r.text);
  assert.strictEqual((r.text.match(/\[Chorus\]/g) || []).length, 1);
  assert.ok(!/x2/.test(r.text) && !/Tuning/.test(r.text) && !/e\|---/.test(r.text));
  const sl = S.buildSlides({ text: r.text }, { maxLines: 4 }).map((x) => x.label);
  assert.deepStrictEqual(sl, ['Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Chorus', 'Bridge']);
  // two different choruses -> Chorus and Chorus 2; plain [Verse] twice -> Verse 1, Verse 2
  const r2 = S.smartChordSheet('[Verse]\nA one\n[Chorus]\nC one\n[Verse]\nA two\n[Chorus]\nC two different\n[Chorus]\nC one');
  assert.ok(r2.text.startsWith('order: Verse 1, Chorus, Verse 2, Chorus 2, Chorus'), r2.text);
  console.log('smart chord sheets: all checks passed');
}
{
  const t = '[Verse]\nG       C        D\nAmazing grace how sweet the sound\nThat saved a wretch';
  const r = S.splitAt(t, t.indexOf('how'));
  assert.strictEqual(r.text, '[Verse]\nG       C\nAmazing grace\n\n   D\nhow sweet the sound\nThat saved a wretch');
  assert.deepStrictEqual(S.buildSlides({ text: r.text }, { maxLines: 4 }).map((x) => x.lines), [['Amazing grace'], ['how sweet the sound', 'That saved a wretch']]);
  assert.strictEqual(S.splitAt(t, t.indexOf('That')).text, '[Verse]\nG       C        D\nAmazing grace how sweet the sound\n\nThat saved a wretch');
  console.log('alt+enter split: all checks passed');
}
{
  // splits match GH Song Book's "Verse · 2" parts
  const t = '[Verse 1]\nL1\nL2\nL3\nL4\n\nL5\n[Chorus]\nChorus words';
  const sl = S.buildSlides({ text: t }, { maxLines: 3 });
  assert.deepStrictEqual(sl.map((x) => [x.part, x.page, x.pageFirst]), [['Verse 1', 0, true], ['Verse 1', 0, false], ['Verse 1', 1, true], ['Chorus', 0, true]]);
  console.log('song book splits: all checks passed');
}
