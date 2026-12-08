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
  const text = p.mode === 'lyrics' ? (p.lines || []).join('\n') : '';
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

function showStage(s) {
  $('black').classList.toggle('on', s.mode === 'black');
  $('sSong').textContent = s.song || '';
  $('sKey').textContent = s.key ? 'Key ' + s.key : '';
  $('sKey').hidden = !s.key;
  $('sPart').textContent = s.stopped ? 'Not presenting' : s.mode === 'lyrics' ? s.part || '' : s.mode === 'logo' ? 'Logo on screen' : s.mode === 'clear' ? 'Words cleared' : '';
  const rows = $('sRows');
  rows.replaceChildren();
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
