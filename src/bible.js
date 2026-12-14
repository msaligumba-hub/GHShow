// GH Show — Bibles: built-in public-domain and openly licensed versions (ASND, CC BY-SA), API.Bible (NASB, NKJV…) and pasted verses (TPT).
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// [English name, Tagalog name, USFM code, extra abbreviations]
const BOOKS = [
  ['Genesis', 'Genesis', 'GEN', 'gen gn ge'], ['Exodus', 'Exodo', 'EXO', 'ex exo exod'], ['Leviticus', 'Levitico', 'LEV', 'lev lv le'],
  ['Numbers', 'Mga Bilang', 'NUM', 'num nm nb bilang'], ['Deuteronomy', 'Deuteronomio', 'DEU', 'deut dt deu'], ['Joshua', 'Josue', 'JOS', 'josh jos'],
  ['Judges', 'Mga Hukom', 'JDG', 'judg jdg jg hukom'], ['Ruth', 'Ruth', 'RUT', 'ru rth'], ['1 Samuel', '1 Samuel', '1SA', '1sam 1sm 1sa'],
  ['2 Samuel', '2 Samuel', '2SA', '2sam 2sm 2sa'], ['1 Kings', '1 Mga Hari', '1KI', '1kgs 1ki 1kings 1hari'], ['2 Kings', '2 Mga Hari', '2KI', '2kgs 2ki 2kings 2hari'],
  ['1 Chronicles', '1 Mga Cronica', '1CH', '1chr 1ch 1chron 1cronica'], ['2 Chronicles', '2 Mga Cronica', '2CH', '2chr 2ch 2chron 2cronica'], ['Ezra', 'Ezra', 'EZR', 'ezr'],
  ['Nehemiah', 'Nehemias', 'NEH', 'neh ne'], ['Esther', 'Esther', 'EST', 'est es'], ['Job', 'Job', 'JOB', 'jb'],
  ['Psalms', 'Mga Awit', 'PSA', 'ps psa psalm pss awit salmo salmos'], ['Proverbs', 'Mga Kawikaan', 'PRO', 'prov pro prv pr kawikaan'], ['Ecclesiastes', 'Eclesiastes', 'ECC', 'eccl ecc ec qoh mangangaral'],
  ['Song of Solomon', 'Awit ng mga Awit', 'SNG', 'song sos songs sng canticles awitngmgaawit'], ['Isaiah', 'Isaias', 'ISA', 'isa is'], ['Jeremiah', 'Jeremias', 'JER', 'jer je jr'],
  ['Lamentations', 'Mga Panaghoy', 'LAM', 'lam la panaghoy'], ['Ezekiel', 'Ezekiel', 'EZK', 'ezek eze ezk'], ['Daniel', 'Daniel', 'DAN', 'dan da dn'],
  ['Hosea', 'Oseas', 'HOS', 'hos ho'], ['Joel', 'Joel', 'JOL', 'jl joe'], ['Amos', 'Amos', 'AMO', 'am amo'],
  ['Obadiah', 'Abdias', 'OBA', 'obad ob oba'], ['Jonah', 'Jonas', 'JON', 'jon jnh'], ['Micah', 'Mikas', 'MIC', 'mic mi'],
  ['Nahum', 'Nahum', 'NAM', 'nah na'], ['Habakkuk', 'Habacuc', 'HAB', 'hab hb'], ['Zephaniah', 'Sofonias', 'ZEP', 'zeph zep zp'],
  ['Haggai', 'Hageo', 'HAG', 'hag hg'], ['Zechariah', 'Zacarias', 'ZEC', 'zech zec zc'], ['Malachi', 'Malakias', 'MAL', 'mal ml'],
  ['Matthew', 'Mateo', 'MAT', 'matt mat mt'], ['Mark', 'Marcos', 'MRK', 'mrk mk mr mar'], ['Luke', 'Lucas', 'LUK', 'luk lk lu luc'],
  ['John', 'Juan', 'JHN', 'jn jhn joh jo'], ['Acts', 'Mga Gawa', 'ACT', 'act ac gawa'], ['Romans', 'Mga Taga-Roma', 'ROM', 'rom ro rm roma'],
  ['1 Corinthians', '1 Mga Taga-Corinto', '1CO', '1cor 1co 1corinto'], ['2 Corinthians', '2 Mga Taga-Corinto', '2CO', '2cor 2co 2corinto'], ['Galatians', 'Mga Taga-Galacia', 'GAL', 'gal ga galacia'],
  ['Ephesians', 'Mga Taga-Efeso', 'EPH', 'eph ep efeso'], ['Philippians', 'Mga Taga-Filipos', 'PHP', 'phil php pp filipos'], ['Colossians', 'Mga Taga-Colosas', 'COL', 'col colosas'],
  ['1 Thessalonians', '1 Mga Taga-Tesalonica', '1TH', '1thess 1th 1thes 1tesalonica'], ['2 Thessalonians', '2 Mga Taga-Tesalonica', '2TH', '2thess 2th 2thes 2tesalonica'], ['1 Timothy', '1 Kay Timoteo', '1TI', '1tim 1ti 1timoteo'],
  ['2 Timothy', '2 Kay Timoteo', '2TI', '2tim 2ti 2timoteo'], ['Titus', 'Kay Tito', 'TIT', 'tit ti tito'], ['Philemon', 'Kay Filemon', 'PHM', 'phlm phm filemon'],
  ['Hebrews', 'Mga Hebreo', 'HEB', 'heb he hebreo'], ['James', 'Santiago', 'JAS', 'jas jm jam'], ['1 Peter', '1 Pedro', '1PE', '1pet 1pe 1pt 1pedro'],
  ['2 Peter', '2 Pedro', '2PE', '2pet 2pe 2pt 2pedro'], ['1 John', '1 Juan', '1JN', '1jn 1jo 1john 1juan'], ['2 John', '2 Juan', '2JN', '2jn 2jo 2john 2juan'],
  ['3 John', '3 Juan', '3JN', '3jn 3jo 3john 3juan'], ['Jude', 'Judas', 'JUD', 'jud jd judas'], ['Revelation', 'Apocalipsis', 'REV', 'rev re rv revelations apoc apocalipsis pahayag'],
];

const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/^(first|i)\s+/, '1 ').replace(/^(second|ii)\s+/, '2 ').replace(/^(third|iii)\s+/, '3 ')
  .replace(/\b(mga|taga|kay|ng|of|the)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
const LOOKUP = new Map();
BOOKS.forEach(([en, tl, code, extra], i) => {
  for (const k of [en, tl, code, ...extra.split(' ')]) LOOKUP.set(norm(k), i);
});
function findBook(name) {
  const k = norm(name);
  if (!k) return -1;
  if (LOOKUP.has(k)) return LOOKUP.get(k);
  // unique prefix ("phili" -> Philippians, "1cor" handled above)
  const hits = [...LOOKUP.keys()].filter((x) => x.startsWith(k)).map((x) => LOOKUP.get(x));
  const uniq = [...new Set(hits)];
  return uniq.length === 1 ? uniq[0] : uniq.length ? Math.min(...uniq) : -1;
}

// "Juan 3:16-18", "1 Cor 13:4–7", "Psalm 23", "Rom 8:28, 31" -> { book, chapter, verses:[from,to] | null, extra:[…] }
function parseRef(text) {
  const t = String(text || '').trim().replace(/[–—]/g, '-').replace(/\s+/g, ' ');
  const m = t.match(/^((?:[1-3]|i{1,3})\s*[^\d:]+?|[^\d:]+?)\s*(\d+)(?:\s*[:.]\s*(\d+)(?:\s*-\s*(\d+))?)?\s*$/i);
  if (!m) return null;
  const book = findBook(m[1]);
  if (book < 0) return null;
  const chapter = +m[2];
  const from = m[3] ? +m[3] : null;
  const to = m[4] ? +m[4] : from;
  return { book, chapter, from, to: to && from && to < from ? from : to };
}
function refLabel(r, lang) {
  const b = BOOKS[r.book][lang === 'Tagalog' ? 1 : 0];
  return `${b} ${r.chapter}${r.from ? ':' + r.from + (r.to && r.to !== r.from ? '-' + r.to : '') : ''}`;
}

/* ---------- built-in Bibles ---------- */

const cache = {};
function builtInDir(resources, isPackaged) { return isPackaged ? path.join(resources, 'bibles') : path.join(__dirname, '..', 'assets', 'bibles'); }
function listBuiltIn(dir, extra) {
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json.gz')).map((f) => {
      const d = load(dir, f.replace('.json.gz', ''));
      return { abbr: d.abbr, name: d.name, lang: d.lang, kind: 'built-in', copyright: d.license === 'Public domain' ? '' : d.license, ...(extra || {}) };
    });
  } catch (e) { return []; }
}
function load(dir, abbr) {
  if (!cache[abbr]) cache[abbr] = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, abbr + '.json.gz'))).toString('utf8'));
  return cache[abbr];
}
function forget(abbr) { delete cache[abbr]; }
function getOutline(dir, abbr) {
  const d = load(dir, abbr);
  return Object.keys(d.books).reduce((o, k) => { o[k] = d.books[k].map((c) => c.length); return o; }, {});
}
function getBuiltIn(dir, abbr, r) {
  const d = load(dir, abbr);
  const ch = (d.books[r.book] || [])[r.chapter - 1];
  if (!ch) throw new Error(`${refLabel(r, d.lang)} is not in the ${d.abbr}.`);
  const from = r.from || 1, to = r.from ? r.to : ch.length;
  // some versions join verses ("4-8"): the words are under the first number and the others are empty
  // a Bible added from a file can also leave verses out (null), for example a list that didn't come through
  let start = from;
  while (start > 1 && ch[start - 1] === '') start--;
  const verses = [];
  for (let v = start; v <= Math.min(to, ch.length); v++) {
    if (!ch[v - 1]) continue;
    let end = v; while (end < ch.length && ch[end] === '') end++;
    verses.push(end > v ? { n: v, to: end, text: ch[v - 1] } : { n: v, text: ch[v - 1] });
  }
  if (!verses.length) throw new Error(ch.slice(from - 1, to).some((x) => x === null) ? `${refLabel({ ...r, from, to }, d.lang)} isn't in the ${d.abbr} file. That part of the file was a list or table that didn't come through, so pick another version for it.` : `${refLabel(r, d.lang)} is not in the ${d.abbr}.`);
  return { abbr: d.abbr, name: d.name, lang: d.lang, ref: refLabel({ ...r, from, to: Math.min(to, ch.length) }, d.lang), verses, copyright: d.license && d.license !== 'Public domain' ? d.license : '', chapterLength: ch.length };
}

/* ---------- API.Bible ---------- */

const API = 'https://rest.api.bible/v1';
async function apiGet(key, url) {
  let r;
  try { r = await fetch(url, { headers: { 'api-key': key } }); }
  catch (e) { throw new Error("Can't reach API.Bible. Check the internet connection."); }
  if (r.status === 401 || r.status === 403) throw new Error('API.Bible did not accept the key. Check it in ⚙ Settings → Bibles.');
  if (r.status === 404) throw new Error('That passage was not found in this version.');
  if (!r.ok) throw new Error(`API.Bible error ${r.status}.`);
  return r.json();
}
async function apiBibles(key) {
  const j = await apiGet(key, `${API}/bibles`);
  return (j.data || []).map((b) => ({ id: b.id, abbr: b.abbreviationLocal || b.abbreviation, name: b.nameLocal || b.name, lang: (b.language && b.language.name) || '' }))
    .sort((a, b) => a.lang.localeCompare(b.lang) || a.abbr.localeCompare(b.abbr));
}
async function apiPassage(key, bible, r) {
  const code = BOOKS[r.book][2];
  const pid = r.from ? `${code}.${r.chapter}.${r.from}${r.to && r.to !== r.from ? `-${code}.${r.chapter}.${r.to}` : ''}` : `${code}.${r.chapter}`;
  const q = 'content-type=text&include-notes=false&include-titles=false&include-chapter-numbers=false&include-verse-numbers=true&include-verse-spans=false';
  const j = await apiGet(key, `${API}/bibles/${encodeURIComponent(bible.id)}/passages/${encodeURIComponent(pid)}?${q}`);
  const content = String((j.data && j.data.content) || '');
  const verses = [];
  const parts = content.split(/\[(\d+)\]/);
  for (let i = 1; i < parts.length; i += 2) {
    const text = parts[i + 1].replace(/\s+/g, ' ').trim();
    if (text) verses.push({ n: +parts[i], text });
  }
  if (!verses.length && content.trim()) verses.push({ n: r.from || 1, text: content.replace(/\s+/g, ' ').trim() });
  // API.Bible asks every app to report what is shown (no personal data is sent)
  const fums = j.meta && j.meta.fumsToken;
  return { abbr: bible.abbr, name: bible.name, lang: bible.lang, ref: refLabel(r, 'English'), verses, copyright: String((j.data && j.data.copyright) || '').replace(/\s+/g, ' ').trim(), fums };
}
function reportFums(token, deviceId, sessionId) {
  if (!token) return;
  fetch(`https://fums.api.bible/f3?t=${encodeURIComponent(token)}&dId=${encodeURIComponent(deviceId)}&sId=${encodeURIComponent(sessionId)}`).catch(() => {});
}

module.exports = { forget, getOutline, BOOKS, findBook, parseRef, refLabel, builtInDir, listBuiltIn, getBuiltIn, apiBibles, apiPassage, reportFums };
