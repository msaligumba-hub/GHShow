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
