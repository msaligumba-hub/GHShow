// GH Show — finds a Bible reference inside spoken words ("turn with me to First Corinthians thirteen verse four",
// "Juan tres disiseis"). Strict on purpose, because what it finds goes on the screen: it needs a book name followed
// straight away by the numbers, and both chapter and verse (or the word "chapter", or a Psalm number).
'use strict';

const clean = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

// English and Tagalog names, in Bible order (the same order as BOOKS in bible.js). No short forms: "is", "am" and "so" are words.
const NAMES = [
  'genesis', 'exodus|exodo', 'leviticus|levitico', 'numbers|mga bilang|bilang', 'deuteronomy|deuteronomio', 'joshua|josue',
  'judges|mga hukom|hukom', 'ruth', '1 samuel', '2 samuel', '1 kings|1 mga hari|1 hari', '2 kings|2 mga hari|2 hari',
  '1 chronicles|1 mga cronica|1 cronica', '2 chronicles|2 mga cronica|2 cronica', 'ezra', 'nehemiah|nehemias', 'esther|ester', 'job',
  'psalms|psalm|mga awit|awit|salmo|mga salmo', 'proverbs|proverb|mga kawikaan|kawikaan', 'ecclesiastes|eclesiastes',
  'song of solomon|song of songs|awit ng mga awit', 'isaiah|isaias', 'jeremiah|jeremias', 'lamentations|mga panaghoy|panaghoy',
  'ezekiel', 'daniel', 'hosea|oseas', 'joel', 'amos', 'obadiah|abdias', 'jonah|jonas', 'micah|mikas', 'nahum', 'habakkuk|habacuc',
  'zephaniah|sofonias', 'haggai|hageo', 'zechariah|zacarias', 'malachi|malakias', 'matthew|mateo', 'mark|marcos', 'luke|lucas',
  'john|juan', 'acts|mga gawa|gawa', 'romans|mga taga roma|taga roma|roma', '1 corinthians|1 mga taga corinto|1 taga corinto|1 corinto',
  '2 corinthians|2 mga taga corinto|2 taga corinto|2 corinto', 'galatians|mga taga galacia|taga galacia|galacia',
  'ephesians|mga taga efeso|taga efeso|efeso', 'philippians|mga taga filipos|taga filipos|filipos',
  'colossians|mga taga colosas|taga colosas|colosas', '1 thessalonians|1 mga taga tesalonica|1 taga tesalonica|1 tesalonica',
  '2 thessalonians|2 mga taga tesalonica|2 taga tesalonica|2 tesalonica', '1 timothy|1 kay timoteo|1 timoteo',
  '2 timothy|2 kay timoteo|2 timoteo', 'titus|kay tito|tito', 'philemon|kay filemon|filemon', 'hebrews|mga hebreo|hebreo',
  'james|santiago', '1 peter|1 pedro', '2 peter|2 pedro', '1 john|1 juan', '2 john|2 juan', '3 john|3 juan', 'jude|judas',
  'revelation|revelations|apocalipsis|pahayag',
];
const BOOK_OF = new Map();
let LONGEST = 1;
NAMES.forEach((list, i) => list.split('|').forEach((n) => { BOOK_OF.set(n, i); LONGEST = Math.max(LONGEST, n.split(' ').length); }));
const PSALMS = 18;

const ORDINAL = { first: 1, '1st': 1, una: 1, unang: 1, second: 2, '2nd': 2, ikalawa: 2, ikalawang: 2, pangalawa: 2, pangalawang: 2, third: 3, '3rd': 3, ikatlo: 3, ikatlong: 3, pangatlo: 3, pangatlong: 3 };

const UNITS = {};
const add = (words, from) => words.split(' ').forEach((w, i) => w.split('/').forEach((x) => { UNITS[x] = from + i; }));
add('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen', 1);
add('isa dalawa tatlo apat lima anim pito walo siyam sampu labing-isa/labinisa labindalawa labintatlo labing-apat/labingapat labinlima labing-anim/labinganim labimpito labingwalo/labinwalo labinsiyam', 1);
add('uno dos tres kwatro/kuwatro singko sais/says siyete/syete otso nuwebe/nwebe dyes/diyes onse dose trese katorse kinse disiseis/disisais disisiete/disisyete disiotso/disiocho disinuwebe/disinwebe', 1);
const TENS = {};
'twenty/dalawampu/beinte/bente thirty/tatlumpu/trenta/treinta forty/apatnapu/kwarenta/kuwarenta fifty/limampu/singkwenta/singkuwenta sixty/animnapu/sisenta/sesenta seventy/pitumpu/sitenta/setenta eighty/walumpu/otsenta/ochenta ninety/siyamnapu/nobenta'
  .split(' ').forEach((w, i) => w.split('/').forEach((x) => { TENS[x] = (i + 2) * 10; }));

function words(text) {
  return clean(text)
    .replace(/(\d)\s*[–—-]\s*(\d)/g, '$1 - $2')
    .replace(/\b(dalawampu|tatlumpu|limampu|pitumpu|walumpu)'?t\b/g, '$1')
    .replace(/\b(labing)[\s-]+(isa|apat|anim|walo)\b/g, '$1$2')
    .replace(/\b(disi)[\s,-]+(seis|sais|says|siete|syete|otso|ocho|nuwebe|nwebe)\b/g, '$1$2')
    .replace(/\btaga-/g, 'taga ')
    // run together by the engine: "Sacharyachapter", "Judeverse" ("universe" and the like stay whole)
    .replace(/([a-z]{3,})(chapter)\b/g, '$1 $2').replace(/\b(jude|daya)(verse)\b/g, '$1 $2')
    .match(/\d+(?:st|nd|rd)\b|\d+|[a-z]+(?:-[a-z]+)?|:|-/g) || [];
}

// the number that starts at w[i] -> { n, next } or null
function number(w, i) {
  if (/^\d+$/.test(w[i] || '')) return { n: +w[i], next: i + 1, digits: w[i] };
  let n = 0, j = i;
  if ((w[j] === 'one' && w[j + 1] === 'hundred') || (w[j] === 'isang' && w[j + 1] === 'daan') || w[j] === 'sandaan' || w[j] === 'siyento') {
    n = 100; j += w[j] === 'sandaan' || w[j] === 'siyento' ? 1 : 2;
    if ((w[j] === 'and' || w[j] === 'at') && number(w, j + 1)) j++;
    const rest = number(w, j);
    return rest && rest.n < 100 && !rest.digits ? { n: n + rest.n, next: rest.next } : { n, next: j };
  }
  const [a, b] = String(w[j] || '').split('-');
  if (TENS[a] && b && UNITS[b] < 10) return { n: TENS[a] + UNITS[b], next: j + 1 };
  if (TENS[w[j]]) {
    let k = j + 1; if (w[k] === 'at' || w[k] === 't') k++;
    return UNITS[w[k]] < 10 ? { n: TENS[w[j]] + UNITS[w[k]], next: k + 1 } : { n: TENS[w[j]], next: j + 1 };
  }
  return UNITS[w[j]] ? { n: UNITS[w[j]], next: j + 1 } : null;
}

const CHAPTER = new Set(['chapter', 'chapters', 'kapitulo', 'kabanata', 'capitulo']);
const VERSE = new Set(['verse', 'verses', 'talata', 'bersikulo', 'bersiculo', 'versikulo', 'vs', 'v']);
const TO = new Set(['to', 'through', 'thru', 'until', 'and', 'hanggang', '-']);
const FILLER = new Set(['and', 'at', 'ang', 'sa', 'ng', 'the', ':']);

// the chapter and verse that follow a book name. outline: verses in each chapter of this book, [31, 25, …]
function numbers(w, i, book, outline) {
  let j = i;
  const skip = (set) => { let hit = false; while (set.has(w[j]) || (FILLER.has(w[j]) && set.has(w[j + 1]))) { if (set.has(w[j])) hit = true; j++; } return hit; };
  const saidChapter = skip(CHAPTER);
  const oneChapter = outline.length === 1;
  let chapter, from = null, to = null;
  if (oneChapter) {
    skip(VERSE);
    let v = number(w, j); if (!v) return null;
    if (v.n === 1 && !saidChapter) { const save = j; j = v.next; skip(VERSE); const v2 = number(w, j); if (v2) v = v2; else j = save; }
    chapter = 1; from = v.n; j = v.next;
  } else {
    const c = number(w, j); if (!c) return null;
    chapter = c.n; j = c.next;
    // "Romans 828" or "Philippians 413": the chapter and verse came out as one number
    if (c.digits && chapter > outline.length && c.digits.length >= 3) {
      const cuts = [];
      for (let k = 1; k < c.digits.length; k++) {
        const ch = +c.digits.slice(0, k), v = +c.digits.slice(k);
        if (c.digits[k] !== '0' && outline[ch - 1] >= v) cuts.push([ch, v]);
      }
      if (cuts.length !== 1) return null;   // could be read two ways: better to show nothing
      [chapter, from] = cuts[0];
    } else {
      let sep = false;
      while (w[j] === ':' || w[j] === '-') { j++; sep = true; }
      const saidVerse = skip(VERSE);
      const v = number(w, j);
      if (v) { from = v.n; j = v.next; }
      else if (saidVerse || sep) return null;
    }
  }
  if (from !== null) {
    let k = j;
    if (TO.has(w[k])) { k++; while (VERSE.has(w[k])) k++; const t = number(w, k); if (t && t.n > from) { to = t.n; j = t.next; } }
  } else if (!saidChapter && book !== PSALMS) return null;
  const verses = outline[chapter - 1];
  if (!verses || (from !== null && (from < 1 || from > verses))) return null;
  return { book, chapter, from, to: from === null ? null : Math.min(to || from, verses), end: j };
}

/* ---------- names the engine gets wrong ("Nemaia", "Safaina", "File in") ---------- */

// how a name sounds, roughly: spelling differences that don't change the sound are removed
const sound = (s) => s.replace(/ph/g, 'f').replace(/ck|c|q/g, 'k').replace(/z/g, 's').replace(/y/g, 'i').replace(/(?!^)h/g, '').replace(/(.)\1+/g, '$1');
function distance(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
// words that come before "chapter" in ordinary speech and are never a book
const NOT_A_BOOK = new Set('said says series again closing opening introduction conclusion generation generations relation relations celebration revolution limitation resolution collection connection correction direction question situation salvation sanctification justification a the this that same next last first second third one in of on at to and or our your read open from with me us is it for his her my go see look now then here there every each which what new old'.split(' '));
// Only the unusual names are guessed. Short, everyday-sounding ones (Ruth, Mark, Amos, Titus, James, Esther) are not:
// "truth", "mercy", "among", "title" or "sisters" would turn into them.
const GUESSED = new Set(('deuteronomy|nehemiah|ecclesiastes|isaiah|jeremiah|lamentations|ezekiel|obadiah|nahum|habakkuk|zephaniah|haggai|zechariah|malachi|'
  + 'philemon|leviticus|1 chronicles|2 chronicles|1 corinthians|2 corinthians|galatians|ephesians|philippians|colossians|1 thessalonians|2 thessalonians|revelation').split('|'));
const SOUNDS = NAMES.map((list, i) => {
  const en = list.split('|')[0];
  const n = /^[1-3] /.test(en) ? +en[0] : 0;
  return { i, n, guessed: GUESSED.has(en), key: sound(en.replace(/^[1-3] /, '').replace(/ /g, '')) };
});
// short names the engine mangles too far to match by sound (as it wrote them in testing)
const HEARD_AS = { nuham: 'nahum', filein: 'philemon', fileman: 'philemon', filemen: 'philemon', ubaidaia: 'obadiah', ubaidaya: 'obadiah', obeidaia: 'obadiah', shol: 'joel' };
// the book that sounds most like these words, when one is clearly closest
function soundsLike(text, numbered, least) {
  const known = HEARD_AS[text];
  if (known && !numbered) return { i: BOOK_OF.get(known), s: 1 };
  const key = sound(text);
  if (key.length < 4) return null;
  const scores = SOUNDS.filter((b) => b.n === numbered && b.key[0] === key[0]).map((b) => ({ i: b.i, s: 1 - distance(key, b.key) / Math.max(key.length, b.key.length) })).sort((x, y) => y.s - x.s);
  const [a, b] = scores;
  return a && a.s >= least && (!b || a.s - b.s >= 0.08) && SOUNDS[a.i].guessed ? a : null;
}
// Only for a reference said in full, "… chapter 1 verse 2" (or "… verse 2" for a book of one chapter):
// that is what makes it safe to guess the name.
function guess(w, outlineOf) {
  let found = null;
  for (let at = 1; at < w.length; at++) {
    const full = CHAPTER.has(w[at]);
    if (!full && !VERSE.has(w[at])) continue;
    let best = null;
    for (let len = 1; len <= 3 && len <= at; len++) {
      const part = w.slice(at - len, at);
      const joined = part.join('').replace(/-/g, '');
      // ("File in" ends in an everyday word, but is a name the engine is known to write)
      if (part.some((x) => !/^[a-z-]+$/.test(x)) || (len > 1 && ORDINAL[part[0]])) break;
      if (NOT_A_BOOK.has(part[part.length - 1]) && !HEARD_AS[joined]) continue;
      const before = w[at - len - 1];
      const numbered = ORDINAL[before] || (/^[1-3]$/.test(before || '') ? +before : 0);
      const hit = soundsLike(joined, numbered, full ? 0.55 : 0.65);
      if (hit && (!best || hit.s > best.s)) best = { ...hit, start: at - len };
    }
    if (!best) continue;
    const outline = outlineOf(best.i) || [];
    if (!full && outline.length !== 1) continue;
    const r = numbers(w, at, best.i, outline);
    if (r && r.from !== null && (!full || w.slice(at, r.end).some((x) => VERSE.has(x)))) found = { ...r, start: best.start, after: w.length - r.end };
  }
  return found;
}

// text heard -> the last reference in it, or null. outlineOf(bookIndex) gives the verses in each chapter.
function findSpoken(text, outlineOf) {
  const w = words(text);
  let found = null;
  for (let i = 0; i < w.length; i++) {
    for (let len = Math.min(LONGEST, w.length - i); len > 0; len--) {
      const name = w.slice(i, i + len).join(' ');
      // a numbered book: "First Corinthians", "Ikalawang Pedro", "1 John"
      const before = ORDINAL[w[i - 1]] || (/^[1-3]$/.test(w[i - 1] || '') ? +w[i - 1] : null) || { one: 1, two: 2, three: 3 }[w[i - 1]];
      const numbered = before && BOOK_OF.has(`${before} ${name}`);
      const book = numbered ? BOOK_OF.get(`${before} ${name}`) : BOOK_OF.get(name);
      if (book === undefined) continue;
      const r = numbers(w, i + len, book, outlineOf(book) || []);
      if (r) found = { ...r, start: i, after: w.length - r.end };   // words before the book name and after the numbers
      i += len - 1;
      break;
    }
  }
  return found || guess(w, outlineOf);
}

// a Bible version asked for by name. Longer names come first ("New King James" before "King James").
const VERSIONS = [
  ['NKJV', 'new king james|nkjv'], ['KJV', 'king james|kjv'],
  ['NASB1995', 'new american standard|nasb'], ['ASV', 'american standard|asv'],
  ['NLT1996', 'nlt 1996'], ['NLT', 'new living translation|new living version|nlt'],
  ['NIV', 'new international version|niv'], ['ESV', 'english standard version|esv'], ['BSB', 'berean|bsb'],
  ['TPT', 'passion translation|tpt'],
  ['ADB', 'ang dating biblia|dating biblia|adb'], ['MBBTAG', 'magandang balita|mbbtag|mbb|in tagalog|sa tagalog|tagalog version|tagalog bible'],
  // "salita ng Diyos" is just "the word of God" in a sermon, so this one needs its letters or "version"
  ['ASND', 'asnd|salita ng diyos version|salita ng diyos bible'],
];
const ASK_BEFORE = new Set(['in', 'from', 'read', 'using', 'use', 'sa', 'basahin']);
const ASK_AFTER = new Set(['version', 'translation', 'bible', 'biblia', 'please', 'naman']);

// -> { abbr, asked, start } or null. asked: it sounds like a request ("in the King James"), not a passing mention.
function findVersion(text) {
  // "N.L.T." and "N K J V" come out as single letters: put them back together
  const w = [];
  let spelling = false;
  for (const x of words(text)) {
    const letter = /^[a-z]$/.test(x);
    if (letter && spelling) w[w.length - 1] += x; else w.push(x);
    spelling = letter;
  }
  let found = null;
  for (let i = 0; i < w.length; i++) {
    for (const [abbr, names] of VERSIONS) {
      const name = names.split('|').find((n) => w.slice(i, i + n.split(' ').length).join(' ') === n);
      if (!name) continue;
      const end = i + name.split(' ').length;
      const asked = /^(in|sa|read) /.test(name) || ASK_AFTER.has(w[end]) || w.slice(Math.max(0, i - 3), i).some((x) => ASK_BEFORE.has(x));
      found = { abbr, asked, start: i };
      i = end - 1;
      break;
    }
  }
  return found;
}

module.exports = { findSpoken, findVersion, words };
