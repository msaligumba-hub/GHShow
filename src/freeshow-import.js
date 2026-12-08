// GH Show — FreeShow importer
// Reads FreeShow .show files (JSON: [id, show]) and returns GH Show songs.
'use strict';

const PART_ALIASES = [
  [/^(pre[\s-]*chorus)\s*(\d*)$/i, 'Pre-Chorus'],
  [/^chorus\s*(\d*)$/i, 'Chorus'],
  [/^verse\s*(\d*)$/i, 'Verse'],
  [/^bridge\s*(\d*)$/i, 'Bridge'],
  [/^(ending|outro)\s*(\d*)$/i, 'Ending'],
  [/^intro\s*(\d*)$/i, 'Intro'],
  [/^tag\s*(\d*)$/i, 'Tag'],
  [/^(break|instrumental|interlude)\s*(\d*)$/i, 'Break'],
  [/^title$/i, 'Title'],
];
const GLOBAL_GROUPS = { chorus: 'Chorus', verse: 'Verse', bridge: 'Bridge', pre_chorus: 'Pre-Chorus', break: 'Break', tag: 'Tag', intro: 'Intro', outro: 'Ending' };

// "C-Chorus" -> "Chorus", "S-Verse 2" -> "Verse 2", "Pre- Chorus 2" -> "Pre-Chorus 2"
function cleanPartName(raw, globalGroup) {
  let n = String(raw || '').trim().replace(/^[A-Z]\s*-\s*(?=\S)/, '').replace(/\s+/g, ' ');
  n = n.replace(/^pre\s*-\s*/i, 'Pre-');
  if (!n || n === '.' || /^group$/i.test(n)) n = GLOBAL_GROUPS[globalGroup] || 'Part';
  for (const [re, base] of PART_ALIASES) {
    const m = n.match(re);
    if (m) { const num = (m[m.length - 1] || '').trim(); return /^\d+$/.test(num) ? `${base} ${num}` : base; }
  }
  return n.charAt(0).toUpperCase() + n.slice(1);
}

function slideLines(slide) {
  const out = [];
  for (const item of slide.items || []) {
    for (const line of item.lines || []) {
      const t = (line.text || []).map((x) => x.value || '').join('');
      for (const piece of t.replace(/<br\s*\/?>/gi, '\n').split('\n')) out.push(piece.replace(/\s+$/,''));
    }
  }
  while (out.length && !out[0].trim()) out.shift();
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out;
}

function parseShow(json, fileName) {
  const warnings = [];
  if (!Array.isArray(json) || json.length < 2 || typeof json[1] !== 'object') throw new Error('Not a FreeShow show file');
  const [id, show] = json;
  const slides = show.slides || {};
  const layouts = show.layouts || {};
  const layoutId = (show.settings && show.settings.activeLayout) in layouts ? show.settings.activeLayout : Object.keys(layouts)[0];
  const layout = layouts[layoutId];
  const meta = show.meta || {};

  // Each parent slide (has a group) owns its children as extra pages.
  const parts = {};      // slideId -> part
  const nameCount = {};
  const partFor = (sid) => {
    if (parts[sid]) return parts[sid];
    const s = slides[sid];
    let name = cleanPartName(s.group, s.globalGroup);
    const pages = [];
    const first = slideLines(s); if (first.some((l) => l.trim())) pages.push(first);
    for (const cid of s.children || []) {
      const c = slides[cid];
      if (!c) { warnings.push('missing continuation slide'); continue; }
      const ls = slideLines(c); if (ls.some((l) => l.trim())) pages.push(ls);
    }
    parts[sid] = { name, color: s.color || null, pages, isTitle: name === 'Title' };
    return parts[sid];
  };

  const order = [];
  const refs = layout ? layout.slides || [] : Object.keys(slides).filter((k) => slides[k].group != null).map((k) => ({ id: k }));
  for (const ref of refs) {
    if (ref.disabled) continue;
    if (!slides[ref.id]) { warnings.push('layout points to a missing slide'); continue; }
    const p = partFor(ref.id);
    if (!p.pages.length) continue;
    order.push(ref.id);
  }
  // Parts that exist but are not in the order are kept (unused) so nothing is lost.
  for (const sid of Object.keys(slides)) if (slides[sid].group != null && !parts[sid]) partFor(sid);

  // Make part names unique where the same name means different text (e.g. two "Chorus" slides).
  const byName = {};
  for (const [sid, p] of Object.entries(parts)) {
    if (!p.pages.length) continue;
    const key = p.name;
    byName[key] = byName[key] || [];
    byName[key].push(sid);
  }
  for (const [name, sids] of Object.entries(byName)) {
    if (sids.length > 1) sids.forEach((sid, i) => { if (i) parts[sid].name = `${name} (${i + 1})`; });
  }

  const usable = Object.entries(parts).filter(([, p]) => p.pages.length);
  const lyricParts = usable.filter(([, p]) => !p.isTitle);
  const category = show.category === 'scripture' ? 'scripture' : show.category === 'presentation' ? 'slides' : 'song';
  if (!lyricParts.length) warnings.push('no words found');

  return {
    sourceId: id,
    file: fileName || null,
    title: (show.name || meta.title || '').trim() || (fileName || 'Untitled').replace(/\.show$/i, ''),
    artist: (meta.artist || meta.author || '').trim(),
    ccli: String(meta.CCLI || '').trim(),
    key: String(meta.key || '').trim(),
    copyright: String(meta.copyright || '').trim(),
    category,
    parts: Object.fromEntries(usable.map(([sid, p]) => [sid, { name: p.name, color: p.color, pages: p.pages, isTitle: p.isTitle }])),
    order: order.filter((sid) => parts[sid] && parts[sid].pages.length),
    warnings,
  };
}

const normTitle = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/\(.*?\)/g, ' ').replace(/[’'`]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

module.exports = { parseShow, cleanPartName, slideLines, normTitle };

/* ---------- turning songs into GH Song Book text ---------- */

// parsed FreeShow show -> GH Song Book text ("order:" line + [Section] blocks, blank line = new page)
function toSongBookText(parsed) {
  const parts = parsed.parts;
  const order = parsed.order.filter((k) => parts[k] && !parts[k].isTitle);
  const keys = order.length ? order : Object.keys(parts).filter((k) => !parts[k].isTitle);
  const seen = [];
  keys.forEach((k) => { if (!seen.includes(k)) seen.push(k); });
  const extra = Object.keys(parts).filter((k) => !seen.includes(k) && !parts[k].isTitle);
  const names = keys.map((k) => parts[k].name);
  const body = [];
  for (const k of [...seen, ...extra]) {
    body.push(`[${parts[k].name}]`);
    parts[k].pages.forEach((pg, i) => { if (i) body.push(''); body.push(...pg); });
    body.push('');
  }
  const needOrder = extra.length || names.join('|') !== seen.map((k) => parts[k].name).join('|');
  return (needOrder ? `order: ${names.join(', ')}\n\n` : '') + body.join('\n').trim() + '\n';
}

/* ---------- other files people bring ---------- */

// ChordPro: {title: …}, {start_of_chorus}, [G]inline chords
function parseChordPro(text, fileName) {
  let title = '', artist = '', key = '';
  const out = []; let section = null, n = { verse: 0 };
  const startSec = (name) => { section = name; out.push('', `[${name}]`); };
  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    const d = raw.match(/^\s*\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}\s*$/i);
    if (d) {
      const k = d[1].toLowerCase(), v = (d[2] || '').trim();
      if (k === 'title' || k === 't') title = v;
      else if (k === 'artist' || k === 'subtitle' || k === 'st') artist = artist || v;
      else if (k === 'key') key = v;
      else if (k === 'start_of_chorus' || k === 'soc') startSec(v || 'Chorus');
      else if (k === 'start_of_bridge' || k === 'sob') startSec(v || 'Bridge');
      else if (k === 'start_of_verse' || k === 'sov') startSec(v || `Verse ${++n.verse}`);
      else if (k === 'comment' || k === 'c' || k === 'ci') { if (/^(verse|chorus|bridge|pre|tag|intro|outro|ending|instrumental)/i.test(v)) startSec(v); }
      continue;
    }
    if (/^\s*#/.test(raw)) continue;
    const head = raw.match(/^\s*(verse\s*\d*|chorus\s*\d*|pre[\s-]*chorus\s*\d*|bridge\s*\d*|tag|intro|outro|ending)\s*:?\s*$/i);
    if (head) { startSec(head[1].trim()); continue; }
    if (!section && raw.trim()) startSec(`Verse ${++n.verse}`);
    if (!raw.includes('[')) { out.push(raw.replace(/\s+$/, '')); continue; }
    // inline [C]chords -> chord line above the words
    let chords = '', words = '';
    for (const m of raw.matchAll(/\[([^\]]*)\]|([^[]+)/g)) {
      if (m[1] !== undefined) { const pos = words.length; chords = chords.padEnd(pos, ' ') + (chords.length > pos ? ' ' : '') + m[1]; }
      else words += m[2];
    }
    if (chords.trim()) out.push(chords.replace(/\s+$/, ''));
    if (words.trim()) out.push(words.replace(/\s+$/, ''));
  }
  return { title: title || (fileName || 'Untitled').replace(/\.[^.]+$/, ''), artist, key, text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n' };
}

// Plain text: blocks separated by blank lines, optional "Verse 1" / "[Chorus]" headings
function parsePlainText(text, fileName) {
  const lines = String(text).replace(/\r/g, '').split('\n');
  let title = (fileName || 'Untitled').replace(/\.[^.]+$/, '');
  const out = []; let haveSec = false, n = 0, blank = true;
  for (const raw of lines) {
    const head = raw.match(/^\s*\[?\s*(verse\s*\d*|chorus\s*\d*|pre[\s-]*chorus\s*\d*|bridge\s*\d*|tag|intro|outro|ending)\s*\]?\s*:?\s*$/i);
    if (head) { out.push('', `[${head[1].replace(/\s+/g, ' ').trim()}]`); haveSec = true; blank = false; continue; }
    if (!raw.trim()) { blank = true; out.push(''); continue; }
    if (blank && !haveSec) { out.push('', `[Verse ${++n}]`); }
    if (blank && haveSec && out.length && !/^\[/.test(out[out.length - 1]) && out[out.length - 1] !== '') out.push('');
    blank = false;
    out.push(raw.replace(/\s+$/, ''));
  }
  return { title, artist: '', key: '', text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n' };
}

// Whatever was opened -> [{ title, artist, key, text, parts, category, warnings, file }]
function readAny(fileName, buffer, AdmZip) {
  const lower = fileName.toLowerCase();
  const asText = () => buffer.toString('utf8').replace(/^﻿/, '');
  const fromShow = (json, name) => {
    const p = parseShow(json, name);
    return { title: p.title, artist: p.artist, key: p.key, text: toSongBookText(p), category: p.category,
      parts: p.order.map((k) => p.parts[k] && p.parts[k].name).filter((x) => x && x !== 'Title'), warnings: [...new Set(p.warnings)], file: name, empty: !Object.values(p.parts).some((x) => !x.isTitle && x.pages.length) };
  };
  const fromJson = (json, name) => {
    if (Array.isArray(json) && json.length === 2 && json[1] && json[1].slides) return [fromShow(json, name)];
    if (json && json.shows && typeof json.shows === 'object') {
      const order = json.project && Array.isArray(json.project.shows) ? json.project.shows.filter((x) => !x.type || x.type === 'show').map((x) => x.id) : Object.keys(json.shows);
      const ids = [...new Set([...order, ...Object.keys(json.shows)])].filter((id) => json.shows[id]);
      return ids.map((id) => fromShow([id, json.shows[id]], (json.project && json.project.name) || name));
    }
    if (json && json.slides) return [fromShow(['x', json], name)];
    throw new Error(`${name}: not a FreeShow file`);
  };
  if (lower.endsWith('.zip') || ((lower.endsWith('.project') || lower.endsWith('.shows')) && buffer[0] === 0x50 && buffer[1] === 0x4b)) {
    const zip = new AdmZip(buffer);
    const out = [];
    for (const e of zip.getEntries()) {
      if (e.isDirectory) continue;
      const n = e.entryName.split('/').pop();
      if (/^data\.json$/i.test(n) || /\.(project|shows|show|json)$/i.test(n)) { try { out.push(...fromJson(JSON.parse(e.getData().toString('utf8')), n)); } catch (err) { /* not a show */ } }
      else if (/\.(cho|chordpro|crd|chopro|txt)$/i.test(n)) out.push(...readAny(n, e.getData(), AdmZip));
    }
    return out;
  }
  if (/\.(show|project|shows|json)$/i.test(lower)) return fromJson(JSON.parse(asText()), fileName);
  if (/\.(cho|chordpro|crd|chopro|pro)$/i.test(lower)) { const s = parseChordPro(asText(), fileName); return [{ ...s, category: 'song', parts: [], warnings: [], file: fileName }]; }
  if (/\.txt$/i.test(lower)) {
    const t = asText();
    const s = /\{\s*(title|t|soc|start_of_chorus)\s*[:}]/i.test(t) ? parseChordPro(t, fileName) : parsePlainText(t, fileName);
    return [{ ...s, category: 'song', parts: [], warnings: [], file: fileName }];
  }
  throw new Error(`${fileName}: GH Show can't read this kind of file`);
}

module.exports.toSongBookText = toSongBookText;
module.exports.parseChordPro = parseChordPro;
module.exports.parsePlainText = parsePlainText;
module.exports.readAny = readAny;
