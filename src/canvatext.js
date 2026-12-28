// GH Show — the words on the Canva page that is live, for the OBS lower third.
'use strict';

// Runs inside Canva's frame. Canva keeps other pages' words loaded but sized zero, so only words with a size count.
// Words are cut into several spans, so whole paragraphs are read, top to bottom.
function readPage() {
  const seen = new Set();
  for (const s of document.querySelectorAll('main span')) {
    const r = s.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight) seen.add(s.closest('p') || s);
  }
  return [...seen].map((p) => ({ t: p.innerText, r: p.getBoundingClientRect() }))
    .sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left).map((x) => x.t);
}
const READ = `(${readPage})()`;

// the title and up to two more lines, as long as they stay a lower third (MAX characters);
// shadow layers repeat words, so each line is kept once
const MAX = 180;
function tidy(lines) {
  const out = [];
  let used = 0;
  for (let l of new Set((lines || []).map((x) => String(x).replace(/\s+/g, ' ').trim()).filter(Boolean))) {
    if (out.length === 3 || (out.length && used + l.length > MAX)) break;
    if (l.length > MAX) l = `${l.slice(0, MAX).replace(/\s+\S*$/, '')}…`;
    out.push(l); used += l.length;
  }
  return out;
}

// the lower third payload with the Canva words in it, or unchanged when they shouldn't show
function withCanva(broadcast, projector, lines) {
  const live = projector && projector.mode === 'media' && projector.media && projector.media.type === 'canva' && !projector.over;
  if (!live || !lines.length || (broadcast.style || {}).showSlides === false) return broadcast;
  return { ...broadcast, on: true, lines, bible: null, slide: null };
}

module.exports = { READ, tidy, withCanva };
