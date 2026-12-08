// GH Show — projector and stage screens. They only draw what the operator window sends.
'use strict';
const role = new URLSearchParams(location.search).get('role') || 'projector';
const $ = (id) => document.getElementById(id);
document.getElementById(role === 'stage' ? 'stage' : 'proj').hidden = false;

let bgKey = '', front = 'lyA', lastText = '';
const SIZE = { Small: 6, Medium: 7.5, Large: 9, 'Extra large': 11 };

function setBackground(bg) {
  const key = bg ? bg.type + '|' + bg.url : 'none';
  if (key === bgKey) return;
  bgKey = key;
  const host = $('bg');
  const old = [...host.children];
  if (bg && bg.url) {
    const el = document.createElement(bg.type === 'video' ? 'video' : 'img');
    if (bg.type === 'video') { el.muted = true; el.loop = true; el.autoplay = true; el.playsInline = true; }
    el.src = bg.url;
    const ready = () => { requestAnimationFrame(() => el.classList.add('on')); setTimeout(() => old.forEach((o) => o.remove()), 900); };
    if (bg.type === 'video') el.addEventListener('playing', ready, { once: true }); else el.addEventListener('load', ready, { once: true });
    el.addEventListener('error', () => { el.remove(); }, { once: true });
    host.appendChild(el);
    if (bg.type === 'video') el.play().catch(() => {});
  } else {
    old.forEach((o) => { o.classList.remove('on'); setTimeout(() => o.remove(), 900); });
  }
}

// shrink the words until every line fits on the screen
function fit(el, baseVh) {
  let size = baseVh;
  el.style.fontSize = size + 'vh';
  const box = el.getBoundingClientRect();
  let guard = 0;
  while (guard++ < 40 && (el.scrollHeight > box.height + 1 || [...el.children].some((c) => c.scrollWidth > box.width + 1)) && size > 3) {
    size -= 0.25;
    el.style.fontSize = size + 'vh';
  }
}

function showProjector(p) {
  setBackground(p.mode === 'black' ? null : p.bg);
  $('black').classList.toggle('on', p.mode === 'black');
  $('logo').classList.toggle('on', p.mode === 'logo');
  if (p.logo) $('logoImg').src = p.logo;
  // Bible verses and announcement slides have their own layouts
  const isBible = p.mode === 'lyrics' && p.bible, isSlide = p.mode === 'lyrics' && p.slide;
  showBible(isBible ? p.bible : null, p);
  showSlide(isSlide ? p.slide : null, p);
  const cd = $('cd');
  if (p.countdown) { $('cdT').textContent = p.countdown; cd.hidden = false; } else cd.hidden = true;
  const text = p.mode === 'lyrics' && !isBible && !isSlide ? (p.lines || []).join('\n') : '';
  const cut = p.transition === 'Cut';
  if (text !== lastText) {
    lastText = text;
    const cur = $(front), next = $(front === 'lyA' ? 'lyB' : 'lyA');
    [cur, next].forEach((x) => x.classList.toggle('cut', cut));
    next.replaceChildren(...(p.lines || []).map((l) => { const s = document.createElement('span'); s.textContent = l; return s; }));
    if (text) { fit(next, SIZE[p.textSize] || 9); next.classList.add('on'); }
    cur.classList.remove('on');
    front = next.id;
  }
  const m = $('msg');
  if (p.message) { m.textContent = p.message; m.hidden = false; } else m.hidden = true;
}

let bibKey = '', sldKey = '';
function showBible(b, p) {
  const el = $('bib');
  const key = b ? JSON.stringify(b) + p.textSize : '';
  if (key === bibKey) return;
  bibKey = key;
  if (!b) { el.classList.remove('on'); return; }
  const swap = () => {
    $('bRef').textContent = b.b && b.refB && b.refB !== b.ref ? `${b.ref} · ${b.refB}` : b.ref;
    const cols = $('bCols');
    cols.className = 'bcols' + (b.b ? ' two' : '');
    cols.replaceChildren(...[b.a, b.b].filter(Boolean).map((x) => {
      const c = document.createElement('div'); c.className = 'bcol';
      const v = document.createElement('div'); v.className = 'bv'; v.textContent = x.abbr;
      const t = document.createElement('div'); t.className = 'bt'; t.textContent = x.text;
      c.append(v, t); return c;
    }));
    $('bCopy').textContent = (b.copyright || []).join('  ·  ');
    // largest size that fits
    const base = { Small: 4.4, Medium: 5.2, Large: 6, 'Extra large': 7 }[p.textSize] || 6;
    let size = b.b ? base * 0.8 : base;
    const fitOk = () => [...cols.querySelectorAll('.bt')].every((t) => t.scrollHeight <= cols.clientHeight - 30);
    let g = 0;
    do { cols.querySelectorAll('.bt').forEach((t) => { t.style.fontSize = size + 'vh'; }); size -= 0.2; } while (g++ < 60 && !fitOk() && size > 2);
    el.classList.add('on');
  };
  if (el.classList.contains('on')) { el.classList.remove('on'); setTimeout(swap, 250); } else swap();
}
function showSlide(sl, p) {
  const el = $('sld');
  const key = sl ? JSON.stringify(sl) : '';
  if (key === sldKey) return;
  sldKey = key;
  if (!sl) { el.classList.remove('on'); return; }
  $('sHead').textContent = sl.heading || '';
  $('sDet').replaceChildren(...(sl.details || []).map((l) => { const d = document.createElement('div'); d.textContent = l; return d; }));
  $('sHead').style.fontSize = (sl.details && sl.details.length ? 9 : 11) + 'vh';
  $('sDet').style.fontSize = '4.2vh';
  let g = 0, size = sl.details && sl.details.length ? 9 : 11;
  while (g++ < 40 && el.scrollHeight > el.clientHeight + 2 && size > 3) { size -= 0.3; $('sHead').style.fontSize = size + 'vh'; $('sDet').style.fontSize = Math.min(4.2, size * 0.5) + 'vh'; }
  el.classList.add('on');
}

function showStage(s) {
  $('black').classList.toggle('on', s.mode === 'black');
  $('sSong').textContent = s.song || '';
  $('sKey').textContent = s.key ? 'Key ' + s.key : '';
  $('sCd').hidden = !s.countdown; $('sCd').textContent = s.countdown ? 'Starts in ' + s.countdown : '';
  $('sKey').hidden = !s.key;
  $('sPart').textContent = s.stopped ? 'Not presenting' : s.mode === 'lyrics' ? s.part || '' : s.mode === 'logo' ? 'Logo on screen' : s.mode === 'clear' ? 'Words cleared' : '';
  const rows = $('sRows');
  rows.replaceChildren();
  rows.classList.toggle('plain', !(s.rows || []).some((r) => r.c));   // verses and slides wrap like normal text
  (s.mode === 'lyrics' ? s.rows || [] : []).forEach((r) => {
    if (r.c) { const c = document.createElement('div'); c.className = 'c'; c.textContent = r.c; rows.appendChild(c); }
    if (r.w) { const w = document.createElement('div'); w.className = 'w'; w.textContent = r.w; rows.appendChild(w); }
  });
  // size the chord sheet to fill the space
  let size = 6; rows.style.fontSize = size + 'vh';
  let g = 0;
  while (g++ < 60 && (rows.scrollHeight > rows.clientHeight + 1 || rows.scrollWidth > rows.clientWidth + 1) && size > 2) { size -= 0.2; rows.style.fontSize = size + 'vh'; }
  $('sNext').textContent = s.next ? s.next.label : '—';
  $('sNextLine').textContent = s.next && s.next.line ? s.next.line : '';
  const m = $('sMsg');
  if (s.message) { m.textContent = s.message; m.hidden = false; } else m.hidden = true;
}

function clock() {
  const d = new Date();
  $('sClock').textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
if (role === 'stage') { clock(); setInterval(clock, 5000); }

window.gh.on('show', (data) => { if (!data) return; role === 'stage' ? showStage(data) : showProjector(data); });
