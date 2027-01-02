// GH Show — projector and stage screens. They only draw what the operator window sends.
'use strict';
const role = new URLSearchParams(location.search).get('role') || 'projector';
const $ = (id) => document.getElementById(id);
document.getElementById(role === 'stage' ? 'stage' : 'proj').hidden = false;

let bgKey = '', front = 'lyA', lastText = '';
const SIZE = { Small: 6, Medium: 7.5, Large: 9, 'Extra large': 11 };
const STYLE_SIZE = { S: 6, M: 7.5, L: 9, XL: 11 };
const WEIGHT = { Regular: 500, Bold: 700, Extra: 900 };
function applyStyle(el, st) {
  el.className = 'lyrics';
  for (const k of ['left', 'top', 'width', 'height', 'right', 'bottom', 'textAlign', 'alignItems']) el.style[k] = '';
  if (!st) return;
  el.style.fontFamily = `"${st.font}", "Segoe UI", Arial, sans-serif`;
  el.style.fontWeight = WEIGHT[st.weight] || 700;
  el.style.color = st.color || '#fff';
  el.style.textTransform = st.caps ? 'uppercase' : 'none';
  if (st.pos === 'Custom' && st.box) {
    // moved by hand in the text style editor (percent of the screen)
    el.classList.add('pos-custom');
    Object.assign(el.style, { left: st.box.x + '%', top: st.box.y + '%', width: st.box.w + '%', height: st.box.h + '%', right: 'auto', bottom: 'auto' });
  } else el.classList.add('pos-' + String(st.pos || 'Center').toLowerCase());
  if (st.align) { el.style.textAlign = st.align.toLowerCase(); el.style.alignItems = { Left: 'flex-start', Center: 'center', Right: 'flex-end' }[st.align] || ''; }
  if (st.eff === 'None') el.classList.add('eff-none'); else if (st.eff === 'Outline') el.classList.add('eff-outline');
}
let logoKey = '';
function setLogo(host, L) {
  if (!L) return;
  if (typeof L === 'string') L = { url: L, type: 'image' };
  const key = JSON.stringify(L);
  if (key === logoKey && host.id === 'logo') return;
  if (host.id === 'logo') logoKey = key;
  host.style.background = L.bg || '#000';
  host.classList.toggle('full', L.size === 'Full screen');
  const el = document.createElement(L.type === 'video' ? 'video' : 'img');
  if (L.type === 'video') { el.muted = true; el.loop = true; el.autoplay = true; }
  el.src = L.url; el.alt = '';
  host.replaceChildren(el);
}
// a picture or video shown full screen; videos keep playing across updates
let mediaKey = '', mediaEl = null, fadeT = null, frameTime = null, lastReport = '';
function showMedia(m) {
  const host = $('mediaL');
  if (!m) {
    if (!mediaKey) return;
    mediaKey = '';
    host.classList.remove('on');
    const el = mediaEl; mediaEl = null;
    if (el && el.tagName === 'IFRAME') { try { el.contentWindow.postMessage({ cmd: 'fade' }, '*'); } catch (e) { /* gone */ } }
    if (el && el.tagName === 'VIDEO') { let v = el.volume; clearInterval(fadeT); fadeT = setInterval(() => { v = Math.max(0, v - 0.08); el.volume = v; if (v <= 0) { clearInterval(fadeT); el.pause(); } }, 50); }
    setTimeout(() => { if (!mediaKey) host.replaceChildren(); }, 800);
    return;
  }
  const key = m.id + '|' + m.seq;
  if (key !== mediaKey) {
    mediaKey = key;
    clearInterval(fadeT);
    const yt = m.type === 'youtube' || m.type === 'facebook' || m.type === 'canva';
    const el = document.createElement(yt ? 'iframe' : m.type === 'video' ? 'video' : 'img');
    if (yt) {
      // GH Show's own web server hosts the player page, so YouTube sees a normal web address
      const web = new URLSearchParams(location.search).get('web') === '1';
      const base = location.protocol === 'file:' ? `http://127.0.0.1:${m.port || 5050}` : '';
      const page = m.type === 'canva' ? `canva.html?u=${encodeURIComponent(m.url)}` : m.type === 'facebook' ? `fb.html?href=${encodeURIComponent(m.href)}` : `yt.html?v=${encodeURIComponent(m.ytId)}&start=${m.ytStart || 0}`;
      el.src = `${base}/app/web/${page}&loop=${m.loop ? 1 : 0}&state=${m.state}&mute=${web || role === 'stage' ? 1 : 0}`;
      el.allow = 'autoplay; encrypted-media'; el.setAttribute('frameborder', '0');
    } else el.src = m.url;
    if (m.type === 'video') { el.loop = !!m.loop; el.playsInline = true; el.preload = 'auto'; el.volume = 1; el.muted = !!m.muted; }
    host.replaceChildren(el); mediaEl = el; frameTime = null;
    // a video that starts part way (Resume, or the OBS link opened while it plays)
    if (m.seek) {
      el.dataset.seek = String(m.seek.n);
      if (m.type === 'video') el.addEventListener('loadedmetadata', () => { el.currentTime = Math.min(m.seek.t, el.duration || m.seek.t); }, { once: true });
      else if (yt && m.type !== 'canva') el.addEventListener('load', () => { try { el.contentWindow.postMessage({ cmd: 'seek', t: m.seek.t }, '*'); } catch (e) { /* gone */ } }, { once: true });
    }
    requestAnimationFrame(() => host.classList.add('on'));
  }
  // the operator moved the seek bar
  if (mediaEl && m.seek && mediaEl.dataset.seek !== String(m.seek.n)) {
    mediaEl.dataset.seek = String(m.seek.n);
    const t = Math.max(0, +m.seek.t || 0);
    if (mediaEl.tagName === 'VIDEO') {
      const v = mediaEl;
      if (v.readyState >= 1) v.currentTime = Math.min(t, v.duration || t); else v.addEventListener('loadedmetadata', () => { v.currentTime = Math.min(t, v.duration || t); }, { once: true });
    } else if (mediaEl.tagName === 'IFRAME' && m.type !== 'canva') { try { mediaEl.contentWindow.postMessage({ cmd: 'seek', t }, '*'); } catch (e) { /* gone */ } }
  }
  if (mediaEl && mediaEl.tagName === 'IFRAME') {
    const k = m.state + '|' + (m.restart || 0) + '|' + (m.nudge || 0);
    if (mediaEl.dataset.k !== k) { const first = !mediaEl.dataset.k; mediaEl.dataset.k = k; if (!first) mediaEl.contentWindow.postMessage({ cmd: m.restart && m.restart > (+mediaEl.dataset.r || 0) ? 'restart' : m.state }, '*'); mediaEl.dataset.r = m.restart || 0; }
  }
  if (mediaEl && mediaEl.tagName === 'VIDEO') {
    if (m.state === 'play' && mediaEl.paused) mediaEl.play().catch(() => {});
    if (m.state === 'pause' && !mediaEl.paused) mediaEl.pause();
  }
}

// the projector tells the operator where the live video is, for the pause button and the seek bar
window.addEventListener('message', (e) => {
  const d = e.data;
  if (d && d.ghyt && typeof d.time === 'number' && mediaEl && mediaEl.tagName === 'IFRAME' && e.source === mediaEl.contentWindow) frameTime = { cur: d.time, dur: +d.duration || 0, paused: !!d.paused };
});
if (role === 'projector' && window.gh.mediaTime) {
  setInterval(() => {
    let t = null, key = '';
    if (mediaKey && mediaEl) {
      key = 'm:' + mediaKey;
      if (mediaEl.tagName === 'VIDEO') t = { cur: mediaEl.currentTime, dur: isFinite(mediaEl.duration) ? mediaEl.duration : 0, paused: mediaEl.paused };
      else if (mediaEl.tagName === 'IFRAME') t = frameTime;
    } else if (bgVid && bgVid.isConnected) {
      key = bgVid.dataset.k;
      t = { cur: bgVid.currentTime, dur: isFinite(bgVid.duration) ? bgVid.duration : 0, paused: bgVid.paused };
    }
    if (!t) { if (lastReport && !key) { lastReport = ''; window.gh.mediaTime(null); } return; }
    lastReport = key;
    window.gh.mediaTime({ key, ...t });
  }, 400);
}

// a background video follows the operator's pause and seek bar
let bgVid = null;
function followBg(c) {
  const v = bgVid;
  if (!v || !c) return;
  if (c.seek && v.dataset.seek !== String(c.seek.n)) {
    v.dataset.seek = String(c.seek.n);
    const t = Math.max(0, +c.seek.t || 0), go = () => { v.currentTime = Math.min(t, v.duration || t); };
    if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
  }
  if (c.state === 'pause' && !v.paused) v.pause(); else if (c.state === 'play' && v.paused) v.play().catch(() => {});
}
function setBackground(bg) {
  const key = bg ? bg.type + '|' + bg.url : 'none';
  if (key === bgKey) return;
  bgVid = null;
  bgKey = key;
  const host = $('bg');
  const old = [...host.children];
  if (bg && bg.url) {
    const el = document.createElement(bg.type === 'video' ? 'video' : 'img');
    if (bg.type === 'video') { el.muted = true; el.loop = true; el.autoplay = true; el.playsInline = true; el.dataset.k = 'bg:' + bg.url; bgVid = el; }
    el.src = bg.url;
    let shown = false;
    const ready = () => { if (shown) return; shown = true; requestAnimationFrame(() => el.classList.add('on')); setTimeout(() => old.forEach((o) => o.remove()), 900); };
    // a paused background video never fires "playing", so its first frame counts too
    if (bg.type === 'video') { el.addEventListener('playing', ready, { once: true }); el.addEventListener('loadeddata', () => { if (el.paused) ready(); }, { once: true }); } else el.addEventListener('load', ready, { once: true });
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
  followBg(p.bgCtl);
  $('black').classList.toggle('on', p.mode === 'black');
  $('logo').classList.toggle('on', p.mode === 'logo');
  setLogo($('logo'), p.logo);
  showMedia(p.mode === 'media' ? p.media : null);
  // Bible verses and announcement slides have their own layouts
  const isBible = p.mode === 'lyrics' && p.bible, isSlide = p.mode === 'lyrics' && p.slide;
  showBible($('bib'), isBible ? p.bible : null, p);
  showOver(p.over || null, p.transition);
  showSlide(isSlide ? p.slide : null, p);
  showDoc(p.mode === 'lyrics' && p.doc ? p.doc : null, p.transition === 'Cut');
  const cd = $('cd');
  if (p.countdown) { $('cdT').textContent = p.countdown; cd.hidden = false; } else cd.hidden = true;
  const text = p.mode === 'lyrics' && !isBible && !isSlide && !p.doc ? (p.lines || []).join('\n') : '';
  const cut = p.transition === 'Cut';
  const key = text + '|' + JSON.stringify(p.style || null) + p.textSize;
  if (key !== lastText) {
    lastText = key;
    const cur = $(front), next = $(front === 'lyA' ? 'lyB' : 'lyA');
    next.replaceChildren(...(text ? p.lines || [] : []).map((l) => { const s = document.createElement('span'); s.textContent = l; return s; }));
    applyStyle(next, p.style);
    [cur, next].forEach((x) => x.classList.toggle('cut', cut));
    if (text) { fit(next, p.style ? (p.style.px ? p.style.px / 10.8 : (STYLE_SIZE[p.style.size] || 9) * (p.style.scale || 1)) : SIZE[p.textSize] || 9); next.classList.add('on'); }
    cur.classList.remove('on');
    front = next.id;
  }
  const m = $('msg');
  const qm = p.message && typeof p.message === 'object' ? p.message : p.message ? { text: p.message } : null;
  if (qm) { m.textContent = `${qm.icon || ''}  ${qm.text}`.trim(); m.classList.toggle('top', qm.pos === 'top'); m.hidden = false; } else m.hidden = true;
}

let sldKey = '', docKey = '';
// a verse heard by the voice command, over a Canva design or a file page that stays loaded underneath
function showOver(o, transition) {
  const el = $('over');
  el.classList.toggle('on', !!o);
  if (o) el.style.backgroundImage = o.bg && o.bg.type === 'image' ? `url("${o.bg.url}")` : '';
  showBible($('ovBib'), o ? o.bible : null, { ...(o || {}), transition });
}
// a page of a PowerPoint, PDF or Word file, full screen on black
function showDoc(d, cut) {
  const el = $('doc');
  const key = d ? d.url : '';
  if (key === docKey) return;
  docKey = key;
  el.classList.toggle('cut', !!cut);
  if (!d) { el.classList.remove('on'); setTimeout(() => { if (!docKey) el.replaceChildren(); }, 500); return; }
  const img = document.createElement('img'); img.alt = '';
  const old = [...el.children];
  img.onload = () => { requestAnimationFrame(() => img.classList.add('on')); setTimeout(() => old.forEach((o) => o.remove()), cut ? 0 : 400); };
  img.onerror = () => img.remove();
  img.src = d.url;
  el.appendChild(img); el.classList.add('on');
}
function showBible(el, b, p) {
  const part = (name) => el.querySelector('.' + name);
  const key = b ? JSON.stringify(b) + p.textSize + JSON.stringify(p.style || null) : '';
  if (key === (el.dataset.key || '')) return;
  el.dataset.key = key;
  if (!b) { el.classList.remove('on'); return; }
  const swap = () => {
    part('bref').textContent = b.b && b.refB && b.refB !== b.ref ? `${b.ref} · ${b.refB}` : b.ref;
    const cols = part('bcols');
    cols.className = 'bcols' + (b.b ? ' two' : '');
    const st = p.style || {};
    cols.style.fontFamily = st.font ? `"${st.font}", Georgia, serif` : '';
    cols.style.color = st.color || '#fff';
    cols.style.fontWeight = WEIGHT[st.weight] || 600;
    cols.style.textTransform = st.caps ? 'uppercase' : 'none';
    // Bible look from ⚙ Settings → Text style (All Bible verses) or the Template picker above a passage
    el.classList.remove('eff-none', 'eff-outline', 'bpos-top', 'bpos-lower', 'bpos-custom');
    for (const k of ['left', 'top', 'width', 'height', 'right', 'bottom']) el.style[k] = '';
    if (p.style) {
      if (st.eff === 'None') el.classList.add('eff-none'); else if (st.eff === 'Outline') el.classList.add('eff-outline');
      if (st.pos === 'Custom' && st.box) { el.classList.add('bpos-custom'); Object.assign(el.style, { left: st.box.x + '%', top: st.box.y + '%', width: st.box.w + '%', height: st.box.h + '%', right: 'auto', bottom: 'auto' }); }
      else if (st.pos === 'Top') el.classList.add('bpos-top');
      else if (st.pos === 'Lower') el.classList.add('bpos-lower');
    }
    const align = (st.align || (st.pos === 'Left' ? 'Left' : '')).toLowerCase();
    cols.style.textAlign = align;
    part('bref').style.textAlign = align;
    cols.replaceChildren(...[b.a, b.b].filter(Boolean).map((x) => {
      const c = document.createElement('div'); c.className = 'bcol';
      const v = document.createElement('div'); v.className = 'bv'; v.textContent = x.abbr;
      const t = document.createElement('div'); t.className = 'bt'; t.textContent = x.text;
      c.append(v, t); return c;
    }));
    part('bcopy').textContent = '';   // credits are listed in ⚙ Settings → Bibles, not on the slide (Mark, Dec 14 2026)
    // largest size that fits: the chosen size, made smaller only when the verse is too long
    const base = p.style ? (st.px ? st.px / 10.8 : (STYLE_SIZE[st.size] || 7.5) * (st.scale || 1)) : ({ Small: 4.4, Medium: 5.2, Large: 6, 'Extra large': 7 }[p.textSize] || 6);
    let size = b.b ? base * 0.8 : base;
    const fitOk = () => [...cols.querySelectorAll('.bt')].every((t) => t.scrollHeight <= cols.clientHeight - 30 && t.scrollWidth <= t.clientWidth + 1);
    let g = 0;
    do { cols.querySelectorAll('.bt').forEach((t) => { t.style.fontSize = size + 'vh'; }); size -= 0.2; } while (g++ < 80 && !fitOk() && size > 2);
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
  const showLogo = s.mode === 'logo' && s.logoMode === 'logo';
  $('stLogo').classList.toggle('on', showLogo);
  if (showLogo) setLogo($('stLogo'), s.logo);
  $('black').classList.toggle('on', s.mode === 'black' || (s.mode === 'logo' && s.logoMode === 'black'));
  $('sPart').textContent = s.media ? 'On screen: ' + s.media : s.stopped ? 'Not presenting' : s.mode === 'lyrics' ? s.part || '' : s.mode === 'logo' ? 'Logo on screen' : s.mode === 'clear' ? 'Words cleared' : '';
  const rows = $('sRows');
  rows.replaceChildren();
  const chords = s.chords !== false;
  rows.classList.toggle('plain', !(chords && (s.rows || []).some((r) => r.c)));   // verses and slides wrap like normal text
  const sd = $('sDoc'), showD = s.mode === 'lyrics' && s.doc;
  sd.hidden = !showD; rows.hidden = !!showD;
  if (showD && (!sd.firstChild || sd.firstChild.getAttribute('src') !== s.doc.url)) { const im = document.createElement('img'); im.src = s.doc.url; im.alt = ''; sd.replaceChildren(im); }
  (s.mode === 'lyrics' ? s.rows || [] : []).forEach((r) => {
    if (r.c && chords) { const c = document.createElement('div'); c.className = 'c'; c.textContent = r.c; rows.appendChild(c); }
    if (r.w) { const w = document.createElement('div'); w.className = 'w'; w.textContent = r.w; rows.appendChild(w); }
  });
  // size the chord sheet to fill the space
  let size = { Large: 9, 'Extra large': 12 }[s.size] || 6; rows.style.fontSize = size + 'vh';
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
