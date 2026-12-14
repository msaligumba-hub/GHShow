// Fill the MBBTAG verses that the church's main file left out (lists and tables in Numbers, 1 Chronicles, Ezra and
// Nehemiah) from the church's second file, "Missing Verses" (Word text: **bold**, <sup>12-83</sup> verse numbers,
// | pipe | tables |, indented name lists). Only empty (null) slots are filled; verses already in the Bible stay as they are.
// A range like 12-83 becomes one joined passage: the text under 12, and 13-83 empty (''), the same as other joined verses.
// Inside a passage, '\n' starts a new line and '\n\n' starts a new slide, so a long table is shown a part at a time.
'use strict';

const BOOKS = [[/bilang/i, 3], [/cronica/i, 12], [/ezra/i, 14], [/nehemias/i, 15]];
const LINE_W = 70, PART_LINES = 13;   // about what fits on one slide at a readable size

const clean = (s) => s
  .replace(/<sup>\[<\/sup>\[<sup>[a-z]+<\/sup>\]\([^)]*\)<sup>\]<\/sup>/gi, '')   // footnote links like [a]
  .replace(/\[<sup>[a-z]+<\/sup>\]\([^)]*\)/gi, '')
  .replace(/<[^>]+>/g, '').replace(/\*+/g, '').replace(/\\([*_[\]()#.-])/g, '$1')
  .replace(/[ \t ]+/g, ' ').trim();

// one block of text per verse number in the file, in order: { book, chapter, from, to, lines: [...] }
function parse(md) {
  const out = [];
  let book = 3, chapter = 7, cur = null;   // the file starts with Numbers 7 and has no reference above it
  const add = (line) => { if (cur && line) cur.lines.push(line); };
  for (const raw of md.replace(/\r/g, '').split('\n')) {
    if (!raw.trim()) continue;
    if (/^\s*\|\s*-{3,}/.test(raw)) continue;                     // table rule
    const plain = clean(raw);
    const head = plain.match(/^(.*?)\s(\d+):\d+-\d+\s+Magandang Balita/i);
    if (head) { const b = BOOKS.find(([re]) => re.test(head[1])); if (!b) throw new Error('Unknown book: ' + head[1]); book = b[1]; chapter = +head[2]; cur = null; continue; }
    if (/^\s*\*\*/.test(raw) && /\*\*\s*$/.test(raw) && !/<sup>/.test(raw) && !/^\s*\*\*\d+\s*\*\*/.test(raw)) continue;   // a heading line
    if (/^\s*\|/.test(raw)) {                                          // table row: cells joined, header rows (all bold) left out
      const cells = raw.trim().replace(/^\||\|$/g, '').split('|');
      if (cells.every((c) => !c.trim() || /^\s*\*\*.*\*\*\s*$/.test(c))) continue;
      add(cells.map(clean).filter(Boolean).join(' – ')); continue;
    }
    // split on verse numbers: <sup>**12-83 **</sup> or a chapter start **7 ** at the start of the line
    const parts = raw.replace(/^\s*\*\*(\d+)\s*\*\*/, '<sup>**1 **</sup>').split(/<sup>\*\*(\d+(?:-\d+)?)\s*\*\*<\/sup>/);
    add(clean(parts[0]));
    for (let i = 1; i < parts.length; i += 2) {
      const [from, to] = parts[i].split('-').map(Number);
      cur = { book, chapter, from, to: to || from, lines: [] };
      out.push(cur);
      add(clean(parts[i + 1]));
    }
  }
  return out;
}

// lines → slides: as few slides as fit; between slides, break where a list or table ends rather than in the middle,
// keep the line that introduces a list with it, and otherwise share the lines out evenly
function toText(lines) {
  const w = lines.map((l) => Math.max(1, Math.ceil(l.length / LINE_W)));
  const short = lines.map((l, i) => i > 0 && l.length <= LINE_W);
  const total = w.reduce((a, b) => a + b, 0), n = Math.ceil(total / PART_LINES);
  if (n <= 1) return lines.join('\n');
  const penalty = (i) => (i === 1 ? 100 : short[i - 1] && short[i] ? 4 : 0);   // cost of a slide break before line i
  const sum = (a, b) => w.slice(a, b).reduce((x, y) => x + y, 0);
  let best = null;
  const walk = (from, left, cuts, cost, max) => {   // lines are few (under 45), so trying every split is quick
    if (left === 1) { const m = Math.max(max, sum(from, lines.length)); if (!best || m + cost < best.score) best = { score: m + cost, cuts }; return; }
    for (let i = from + 1; i <= lines.length - left + 1; i++) walk(i, left - 1, [...cuts, i], cost + penalty(i), Math.max(max, sum(from, i)));
  };
  walk(0, n, [], 0, 0);
  const at = [0, ...best.cuts, lines.length];
  return at.slice(1).map((e, k) => lines.slice(at[k], e).join('\n')).join('\n\n');
}

// fill data.books in place; returns what was added and what is still missing in those chapters
function fill(data, md) {
  const blocks = parse(md), added = [], skipped = [];
  const touched = new Set();
  for (const b of blocks) {
    const ch = data.books[b.book] && data.books[b.book][b.chapter - 1];
    if (!ch) throw new Error(`No chapter ${b.book}:${b.chapter}`);
    if (b.to > ch.length) throw new Error(`${b.book}:${b.chapter}:${b.to} is past the end of the chapter`);
    const slots = ch.slice(b.from - 1, b.to);
    if (slots.every((x) => x !== null)) { skipped.push(`${b.book}:${b.chapter}:${b.from}-${b.to}`); continue; }   // already in the Bible
    if (!slots.every((x) => x === null)) throw new Error(`${b.book}:${b.chapter}:${b.from}-${b.to} is partly in the Bible already`);
    if (!b.lines.length) throw new Error(`${b.book}:${b.chapter}:${b.from} has no text`);
    ch[b.from - 1] = toText(b.lines);
    for (let v = b.from + 1; v <= b.to; v++) ch[v - 1] = '';
    added.push(`${b.book}:${b.chapter}:${b.from}${b.to > b.from ? '-' + b.to : ''}`);
    touched.add(b.book + ':' + b.chapter);
  }
  const stillMissing = [];
  data.books.forEach((bk, bi) => bk.forEach((ch, ci) => ch.forEach((v, vi) => { if (v === null) stillMissing.push(`${bi}:${ci + 1}:${vi + 1}`); })));
  return { added, skipped, stillMissing };
}

module.exports = { parse, toText, fill, clean };
