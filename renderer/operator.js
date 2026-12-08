// GH Show — the operator window.
'use strict';
const S = window.GHSongs;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let cfg = {}, lib = { songs: [], schedule: [], services: {} }, bgs = [], logo = '', displays = [];
let serviceId = '';           // chosen service (GH Song Book schedule id)
let song = null;              // song open in the middle
let slides = [];              // its projector pages
let liveSong = null, liveSlides = [], liveIdx = -1;
let mode = 'lyrics';          // lyrics | clear | black | logo
let beforeBlack = 'lyrics', beforeLogo = 'lyrics';
let practice = false, stopped = false, stageMessage = '', chorusCycle = 0, lastKey = '';
let bibleVersions = [], loop = null;   // loop = before-service countdown that is running

/* ---------------- helpers ---------------- */

function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2600); }
const allSongs = () => [...(lib.songs || []), ...(lib.localSongs || [])];
const byId = (id) => allSongs().find((s) => s.id === id);
function ago(t) {
  if (!t) return 'never';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function currentService() { return (lib.schedule || []).find((s) => s.id === serviceId) || null; }
// what is in the chosen service: GH Song Book's songs, then anything added on this computer (songs, verses, slides)
function extras() { return (lib.services && lib.services[serviceId] && lib.services[serviceId].extra) || []; }
function entryKey(x) { return typeof x === 'string' ? x : x.t === 'bible' ? `bible|${x.ref}|${x.a}|${x.b || ''}` : `slide|${x.id}`; }
function setEntries() {
  const sv = currentService();
  const out = [], seen = new Set();
  (sv ? sv.ids : []).forEach((id) => { if (byId(id) && !seen.has(id)) { seen.add(id); out.push({ key: id, kind: 'song', id, fromSongBook: true }); } });
  extras().forEach((x, i) => {
    const key = entryKey(x);
    if (seen.has(key)) return; seen.add(key);
    if (typeof x === 'string') { if (byId(x)) out.push({ key, kind: 'song', id: x, extraIndex: i }); }
    else if (x.t === 'bible') out.push({ key, kind: 'bible', ref: x.ref, a: x.a, b: x.b, extraIndex: i });
    else if (x.t === 'slide' && slideById(x.id)) out.push({ key, kind: 'slide', id: x.id, extraIndex: i });
  });
  return out;
}
function setIds() { return setEntries().filter((e) => e.kind === 'song').map((e) => e.id); }
const slideById = (id) => (lib.slides || []).find((x) => x.id === id);
async function saveExtras(list) {
  lib.services = lib.services || {};
  lib.services[serviceId] = { ...(lib.services[serviceId] || {}), extra: list };
  await window.gh.invoke('save-library', { services: lib.services });
}
async function addToService(entry) {
  if (!serviceId) { toast('Pick a service first (Set list tab).'); return; }
  const key = entryKey(entry);
  if (setEntries().some((e) => e.key === key)) { toast('Already in this service.'); return; }
  await saveExtras([...extras(), entry]);
  drawSet(); toast('Added to this service on this computer.');
}
async function openEntry(e) {
  if (!e) return;
  if (e.kind === 'song') return openSong(byId(e.id));
  if (e.kind === 'bible') { try { openSong(await bibleItem(e.ref, e.a, e.b)); } catch (err) { toast(errText(err)); } return; }
  if (e.kind === 'slide') return openSong(slideItem(slideById(e.id)));
}
function shiftFor(s) {
  if (!s || s.kind) return 0;
  const sv = currentService();
  const want = sv && sv.keys ? sv.keys[s.id] : '';
  return want ? S.keyShift(s.key, want) : 0;
}
function keyFor(s) { if (!s || s.kind) return ''; const k = shiftFor(s); return s.key ? S.keyName(s.key, k) || s.key : ''; }
function bgObj(sl) {
  const want = (sl && sl.bg) || (sl && sl.bible && cfg.bibleBackground) || cfg.background;
  const f = want && bgs.find((b) => b.file === want.file);
  return f ? { type: f.type, url: f.url } : null;
}

/* ---------------- sending to the screens ---------------- */

function send() {
  const sl = liveSlides[liveIdx];
  const nx = liveSlides[liveIdx + 1];
  const projector = { mode: sl ? mode : (mode === 'lyrics' ? 'clear' : mode), lines: sl ? sl.lines : [], bible: sl && sl.bible, slide: sl && sl.slide, countdown: loop ? loop.label : '', bg: bgObj(sl), logo, textSize: cfg.textSize, transition: cfg.transition };
  const stage = {
    mode: projector.mode, song: liveSong ? liveSong.title : '', key: liveSong ? keyFor(liveSong) : '',
    part: stopped ? 'Not presenting' : sl ? sl.label : '', rows: sl ? sl.rows : [],
    next: nx ? { label: nx.label, line: nx.lines[0] || '' } : nextSongPreview(),
    countdown: loop ? loop.label : '',
    message: stageMessage, stopped,
  };
  drawPreview($('pvLive'), projector);
  $('liveMode').textContent = stopped ? 'Stopped' : ({ lyrics: '', clear: 'Text cleared', black: 'Black screen', logo: 'Logo' }[projector.mode] || '');
  if (!practice) window.gh.show({ projector, stage, position: { songId: liveSong && liveSong.id, title: liveSong && liveSong.title, idx: liveIdx, label: sl && sl.label, serviceId } });
  drawNext();
  drawChips();
}
function entryTitle(e) { return e.kind === 'song' ? (byId(e.id) || {}).title : e.kind === 'bible' ? e.ref : (slideById(e.id) || {}).title; }
function nextSongPreview() {
  const list = setEntries();
  const i = liveSong ? list.findIndex((e) => e.key === liveSong.id) : -1;
  const n = i >= 0 ? list[i + 1] : null;
  return n ? { label: 'Next: ' + entryTitle(n), line: '' } : null;
}
function drawPreview(el, p) {
  el.classList.toggle('black', p.mode === 'black');
  const bg = p.bg;
  el.querySelector('.pvbg').style.backgroundImage = bg && bg.type === 'image' ? `url("${bg.url}")` : 'none';
  el.querySelector('.pvbg').style.background = bg && bg.type === 'video' ? '#10203a' : '';
  if (bg && bg.type === 'image') el.querySelector('.pvbg').style.backgroundImage = `url("${bg.url}")`;
  const t = el.querySelector('.pvtext');
  t.classList.toggle('logo', p.mode === 'logo');
  if (p.mode === 'logo') t.innerHTML = logo ? `<img src="${logo}" alt="">` : 'Logo';
  else if (p.mode === 'lyrics' && p.bible) t.innerHTML = `<small>${esc(p.bible.ref)}</small>` + [p.bible.a, p.bible.b].filter(Boolean).map((x) => `<span class="pvv">${esc(x.text)} <i>${esc(x.abbr)}</i></span>`).join('');
  else if (p.mode === 'lyrics' && p.slide) t.innerHTML = `<b class="pvh">${esc(p.slide.heading || '')}</b>` + (p.slide.details || []).map((l) => `<span>${esc(l)}</span>`).join('');
  else t.innerHTML = p.mode === 'lyrics' ? (p.lines || []).map((l) => `<span>${esc(l)}</span>`).join('') : '';
  t.classList.toggle('bible', !!(p.mode === 'lyrics' && p.bible));
}
function drawNext() {
  const nx = liveSlides[liveIdx + 1];
  const p = { mode: 'lyrics', lines: nx ? nx.lines : [], bible: nx && nx.bible, slide: nx && nx.slide, bg: bgObj(nx) };
  $('nextLabel').textContent = nx ? nx.label : (nextSongPreview() || { label: '—' }).label;
  drawPreview($('pvNext'), p);
}

/* ---------------- going live ---------------- */

function goLive(i, fromSong) {
  const src = fromSong || song;
  if (!src) return;
  if (src !== liveSong) { liveSong = src; liveSlides = fromSong ? S.buildSlides(src, { shift: shiftFor(src), maxLines: cfg.maxLines }) : slides; }
  if (i < 0 || i >= liveSlides.length) return;
  liveIdx = i;
  if (loop) endLoop(true);
  if (stopped) { stopped = false; mode = 'lyrics'; syncModeButtons(); }
  if (mode === 'clear') mode = 'lyrics';
  send(); drawCards(); drawSet();
  const b = liveSlides[i] && liveSlides[i].bible;
  if (b && !practice) [b.a, b.b].forEach((x) => { if (x && x.fums) window.gh.invoke('bible-shown', { fums: x.fums }); });
}
function next() {
  if (loop) { toast('The countdown is running. Click a part, or press Stop countdown, to end it.'); return; }
  if (stopped) { toast('Presenting is stopped. Click a part, or a song part key, to start again.'); return; }
  if (song && song !== liveSong) return goLive(0);
  if (!liveSong) { if (song) goLive(0); return; }
  if (mode === 'clear') { mode = 'lyrics'; send(); return; }
  if (liveIdx < liveSlides.length - 1) goLive(liveIdx + 1);
  else nextSong();
}
function prev() {
  if (stopped) return;
  if (!liveSong) return;
  if (liveIdx > 0) goLive(liveIdx - 1);
}
async function nextSong(delta = 1) {
  const list = setEntries();
  const cur = (liveSong || song);
  const i = cur ? list.findIndex((e) => e.key === cur.id) : -1;
  const n = list[i + delta];
  if (!n) { toast(delta > 0 ? 'That was the last item in the set list.' : 'This is the first item.'); return; }
  await openEntry(n);
  goLive(0);
}
function jumpToPart(test, label) {
  const target = song || liveSong;
  if (!target) return;
  if (target !== song) openSong(target);
  const firsts = slides.map((s, i) => ({ s, i })).filter(({ s }) => s.first && test(s.part));
  if (!firsts.length) { if (!target.kind) toast(`No ${label} in this song.`); return; }
  // pressing the same key again moves to the next one (Chorus → Chorus 2…)
  const names = [...new Set(firsts.map(({ s }) => s.part))];
  let pickName = names[0];
  if (lastKey === label && liveSong === song && liveSlides[liveIdx]) {
    const curName = liveSlides[liveIdx].part;
    const k = names.indexOf(curName);
    if (k >= 0) pickName = names[(k + 1) % names.length];
  }
  // prefer the next occurrence after where we are, so a repeated chorus goes forward
  const after = firsts.find(({ s, i }) => s.part === pickName && i > liveIdx && liveSong === song);
  const hit = after || firsts.find(({ s }) => s.part === pickName);
  lastKey = label;
  goLive(hit.i);
}
function syncModeButtons() {
  $('btnBlack').classList.toggle('on', mode === 'black');
  $('btnLogo').classList.toggle('on', mode === 'logo');
  $('btnClear').classList.toggle('on', mode === 'clear');
  $('btnStop').classList.toggle('on', stopped);
}
// end of worship: words fade out, nothing is live, Space won't start the next song by accident
function stopPresenting() {
  liveSong = null; liveSlides = []; liveIdx = -1;
  stopped = true;
  const want = cfg.stopShows || 'logo';
  mode = want === 'black' ? 'black' : want === 'logo' ? 'logo' : 'clear';
  beforeBlack = beforeLogo = 'clear';
  syncModeButtons(); send(); drawCards(); drawSet();
  toast('Stopped presenting. Click any part to start again.');
}
function setMode(m) {
  if (m === 'black') { if (mode === 'black') mode = beforeBlack; else { beforeBlack = mode; mode = 'black'; } }
  else if (m === 'logo') { if (mode === 'logo') mode = beforeLogo; else { beforeLogo = mode === 'black' ? 'lyrics' : mode; mode = 'logo'; } }
  else if (m === 'clear') mode = mode === 'clear' ? 'lyrics' : 'clear';
  syncModeButtons();
  send();
}
function setPractice(on) {
  practice = on;
  $('btnPractice').textContent = on ? 'Go live' : 'Practice';
  $('btnPractice').classList.toggle('on', on);
  $('practiceBar').hidden = !on;
  $('chips').hidden = on;
  if (!on) send();
}

/* ---------------- drawing ---------------- */

function openSong(s) {
  if (!s) return;
  song = s;
  slides = s.kind ? s.slides : S.buildSlides(s, { shift: shiftFor(s), maxLines: cfg.maxLines });
  if (liveSong && liveSong.id === s.id) { liveSong = s; liveSlides = slides; }
  $('songTitle').textContent = s.title;
  const k = keyFor(s);
  $('songSub').textContent = s.kind ? s.sub || '' : [s.artist, k && 'Key ' + k].filter(Boolean).join(' · ');
  $('itemAdd').hidden = !s.kind || !s.entry || setEntries().some((e) => e.key === s.id);
  drawCards(); drawSet(); drawNext();
}
function drawCards() {
  const host = $('cards');
  if (!song) { host.innerHTML = '<div class="empty">Pick a song from the set list or the Songs tab.</div>'; return; }
  if (!slides.length) { host.innerHTML = `<div class="empty">${song.kind === 'slide' ? 'This slide is empty. Edit it in the Slides tab.' : 'This song has no words yet. Add them in GH Song Book.'}</div>`; return; }
  const isLive = liveSong === song;
  host.innerHTML = slides.map((s, i) => {
    const live = isLive && i === liveIdx, nx = isLive ? i === liveIdx + 1 : i === 0;
    return `<button class="card${live ? ' live' : nx ? ' next' : ''}" data-i="${i}">
      <span class="h"><span class="dot" style="background:${s.bible ? '#9db7ff' : s.slide ? '#8be3b1' : S.partColor(s.part)}"></span><b>${esc(s.label)}</b>
      ${s.key ? `<span class="key" title="Shortcut key">${esc(s.key)}</span>` : ''}
      ${live ? '<span class="badge live">LIVE</span>' : nx ? '<span class="badge next">NEXT</span>' : ''}</span>
      <span class="txt">${s.bible ? [s.bible.a, s.bible.b].filter(Boolean).map((x) => `<span class="vv"><i>${esc(x.abbr)}</i> ${esc(x.text)}</span>`).join('') : s.slide ? `<b>${esc(s.slide.heading || '')}</b>\n${esc((s.slide.details || []).join('\n'))}` : esc(s.lines.join('\n'))}</span></button>`;
  }).join('');
  const lc = host.querySelector('.card.live');
  if (lc) lc.scrollIntoView({ block: 'nearest' });
}
function drawServices() {
  const list = [...(lib.schedule || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const sel = $('service');
  if (!list.length) { sel.innerHTML = '<option value="">No services yet</option>'; serviceId = ''; return; }
  if (!list.some((s) => s.id === serviceId)) {
    const up = list.find((s) => String(s.date) >= today());
    serviceId = (up || list[list.length - 1]).id;
  }
  sel.innerHTML = list.map((s) => `<option value="${esc(s.id)}"${s.id === serviceId ? ' selected' : ''}>${esc(s.date)} · ${esc(s.name || 'Service')}</option>`).join('');
}
function drawSet() {
  const list = setEntries();
  $('setEmpty').hidden = !!list.length;
  $('setList').innerHTML = list.map((e, i) => {
    const cur = (liveSong && liveSong.id === e.key) || (!liveSong && song && song.id === e.key);
    let title = '', sub = '', tag = '';
    if (e.kind === 'song') { const s = byId(e.id); title = s.title; sub = s.artist || ''; tag = keyFor(s); }
    else if (e.kind === 'bible') { title = e.ref; sub = [e.a, e.b].filter(Boolean).join(' · '); tag = 'Bible'; }
    else { const sl = slideById(e.id); title = sl.title; sub = `${sl.pages.length} page${sl.pages.length === 1 ? '' : 's'}`; tag = 'Slide'; }
    const rm = e.extraIndex !== undefined ? `<button class="rm" data-rm="${e.extraIndex}" title="Remove from this service" aria-label="Remove ${esc(title)}">×</button>` : '';
    return `<li class="${cur ? 'cur' : ''} k-${e.kind}" data-key="${esc(e.key)}"><span class="n">${i + 1}</span><span class="t"><b>${esc(title)}</b><small>${esc(sub)}</small></span>${tag ? `<span class="kchip">${esc(tag)}</span>` : ''}${rm}</li>`;
  }).join('');
}
function drawSongs() {
  const q = S.normTitle($('search').value);
  let list = allSongs();
  if (q) {
    const inTitle = list.filter((s) => S.normTitle(s.title + ' ' + s.artist).includes(q));
    const inWords = list.filter((s) => !inTitle.includes(s) && S.normTitle(s.text).includes(q));
    list = [...inTitle, ...inWords];
  } else list = [...list].sort((a, b) => a.title.localeCompare(b.title));
  $('songCount').textContent = `${list.length} of ${allSongs().length} songs`;
  $('songList').innerHTML = list.slice(0, 250).map((s) => `<li data-id="${esc(s.id)}"><span class="t"><b>${esc(s.title)}${String(s.id).startsWith('local-') ? '<span class="local">this PC</span>' : ''}</b><small>${esc([s.artist, s.key && 'Key ' + s.key].filter(Boolean).join(' · '))}</small></span><button class="add" data-add="${esc(s.id)}" title="Add to this service" aria-label="Add ${esc(s.title)} to this service">+</button></li>`).join('');
}
function drawBgs() {
  $('bgs').innerHTML = bgs.map((b) => `<button class="${cfg.background && cfg.background.file === b.file ? 'sel' : ''}" data-bg="${esc(b.file)}" title="${esc(b.name)}" style="${b.type === 'image' ? `background-image:url('${b.url}')` : ''}">${b.type === 'video' ? `<video src="${b.url}" muted loop autoplay playsinline></video>` : ''}<span>${b.type === 'video' ? '▶ ' : ''}${esc(b.name)}</span></button>`).join('') || '<span class="muted small">No backgrounds found.</span>';
}
function drawChips() {
  const proj = displays.find((d) => d.role === 'projector'), st = displays.find((d) => d.role === 'stage');
  const w = cfg.outputsAsWindows;
  $('chipProj').className = 'chip ' + (proj || w ? 'ok' : 'bad');
  $('chipProj').lastChild.textContent = proj ? 'Projector' : w ? 'Projector (window)' : 'No projector screen';
  $('chipStage').className = 'chip ' + (st || w ? 'ok' : 'warn');
  $('chipStage').lastChild.textContent = st ? 'Stage' : w ? 'Stage (window)' : 'No stage screen';
  const synced = lib.syncedAt && cfg.signedIn;
  $('chipSync').className = 'chip ' + (synced ? 'ok' : 'warn');
  $('chipSync').lastChild.textContent = cfg.signedIn ? 'GH Song Book' : 'Song Book: sign in';
  $('sbCard').classList.toggle('ok', !!synced);
  $('sbInfo').textContent = cfg.signedIn ? `${lib.songs.length} songs · updated ${ago(lib.syncedAt)}` : 'Sign in under ⚙ Settings to load your songs';
  $('syncText').textContent = cfg.signedIn ? `Synced ${ago(lib.syncedAt)}` : 'Not signed in';
}

/* ---------------- settings ---------------- */

function drawSettings() {
  $('sbSignedIn').hidden = !cfg.signedIn; $('sbForm').hidden = !!cfg.signedIn;
  $('sbName').textContent = cfg.me ? `${cfg.me.name} (${cfg.me.role})` : '';
  $('asWindows').checked = !!cfg.outputsAsWindows;
  $('stopShows').value = cfg.stopShows || 'logo';
  drawBackupStatus(); drawBibleSettings();
  $('screens').innerHTML = displays.map((d) => `<div class="screen"><b>${esc(d.label)}</b>
    <select data-screen="${d.id}" aria-label="Use ${esc(d.label)} for">
      <option value="none"${d.role === 'none' || d.role === 'operator' ? ' selected' : ''}>${d.primary ? 'Operator (this window)' : 'Not used'}</option>
      <option value="projector"${d.role === 'projector' ? ' selected' : ''}>Projector (lyrics)</option>
      <option value="stage"${d.role === 'stage' ? ' selected' : ''}>Stage (band)</option>
    </select></div>`).join('');
}
async function setScreen(id, role) {
  const patch = {};
  if (role === 'projector') { patch.projectorDisplay = id; if (cfg.stageDisplay === id) patch.stageDisplay = -1; }
  else if (role === 'stage') { patch.stageDisplay = id; if (cfg.projectorDisplay === id) patch.projectorDisplay = null; }
  else { if (cfg.projectorDisplay === id || displays.find((d) => d.id === id && d.role === 'projector')) patch.projectorDisplay = -999; if (cfg.stageDisplay === id || displays.find((d) => d.id === id && d.role === 'stage')) patch.stageDisplay = -1; }
  cfg = await window.gh.invoke('set-config', patch);
  displays = await window.gh.invoke('displays');
  drawSettings(); drawChips();
}

async function sync(quiet) {
  if (!cfg.signedIn) { if (!quiet) toast('Sign in to GH Song Book under ⚙ Settings first.'); return; }
  $('btnSync').disabled = true; $('syncText').textContent = 'Syncing…';
  try {
    lib = await window.gh.invoke('sync');
    if (song) { const s = byId(song.id); if (s) openSong(s); }
    if (liveSong) { const s = byId(liveSong.id); if (s) { liveSong = s; liveSlides = song && song.id === s.id ? slides : S.buildSlides(s, { shift: shiftFor(s), maxLines: cfg.maxLines }); } }
    drawServices(); drawSet(); drawSongs();
    if (!quiet) toast(`Synced ${lib.songs.length} songs from GH Song Book.`);
  } catch (e) {
    const msg = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    if (/sign in/i.test(msg)) cfg.signedIn = false;
    if (!quiet) toast(msg);
  } finally { $('btnSync').disabled = false; drawChips(); }
}

/* ---------------- Bible ---------------- */

const verseLabel = (ref, n) => `${String(ref).replace(/:[\d-]+$/, '')}:${n}`;
async function bibleItem(ref, a, b) {
  const pa = await window.gh.invoke('bible-get', { abbr: a, ref });
  let pb = null;
  if (b && b !== a) { try { pb = await window.gh.invoke('bible-get', { abbr: b, ref }); } catch (e) { toast(errText(e)); } }
  const parsed = await window.gh.invoke('bible-parse', ref);
  const enRef = parsed ? parsed.label : ref;
  const copyright = [pa.copyright, pb && pb.copyright].filter(Boolean);
  const slides = pa.verses.map((v, i) => {
    const w = pb && pb.verses.find((x) => x.n === v.n);
    return {
      part: pa.ref, label: verseLabel(pa.ref, v.n), first: i === 0, key: '',
      lines: [v.text], rows: [{ c: '', w: v.text }, ...(w ? [{ c: '', w: w.text }] : [])],
      bible: { ref: verseLabel(pa.ref, v.n), refB: pb ? verseLabel(pb.ref, v.n) : '', a: { abbr: pa.abbr, text: v.text, fums: pa.fums }, b: w ? { abbr: pb.abbr, text: w.text, fums: pb.fums } : null, copyright },
    };
  });
  const stale = pa.stale || (pb && pb.stale);
  return { id: `bible|${enRef}|${a}|${b || ''}`, kind: 'bible', title: pb ? `${pa.ref} · ${pb.ref}` : pa.ref, sub: [a, pb && b].filter(Boolean).join(' + ') + (stale ? ' · saved copy (offline)' : ''), entry: { t: 'bible', ref: enRef, a, b: pb ? b : '' }, slides };
}
function drawBibleVersions() {
  const opt = (v, sel) => `<option value="${esc(v.abbr)}"${v.abbr === sel ? ' selected' : ''}>${esc(v.abbr)} · ${esc(v.name)}${v.kind === 'online' ? ' (online)' : v.kind === 'paste' ? ' (paste)' : ''}</option>`;
  $('bibMain').innerHTML = bibleVersions.map((v) => opt(v, cfg.bibleMain || 'KJV')).join('');
  $('bibSecond').innerHTML = '<option value="">None</option>' + bibleVersions.map((v) => opt(v, cfg.bibleSecond === undefined ? 'ADB' : cfg.bibleSecond)).join('');
  const online = bibleVersions.filter((v) => v.kind === 'online').map((v) => v.abbr);
  $('bibNote').textContent = `Built in, works offline: ${bibleVersions.filter((v) => v.kind === 'built-in').map((v) => v.abbr).join(', ')}.` + (online.length ? ` Online: ${online.join(', ')}.` : ' Add NASB, NKJV… under ⚙ Settings → Bibles.') + ' Paste: TPT and others.';
}
async function findVerse(refText) {
  const ref = (refText || $('bibRef').value).trim();
  if (!ref) return;
  $('bibMsg').textContent = 'Looking up…';
  try {
    const item = await bibleItem(ref, $('bibMain').value, $('bibSecond').value);
    openSong(item);
    $('bibRef').value = item.entry.ref;
    $('bibMsg').textContent = `${item.slides.length} verse${item.slides.length === 1 ? '' : 's'} ready. Click a verse or press Space to show it.`;
    $('bibRef').blur();   // so Space goes to the projector, not the box
  } catch (e) {
    const msg = errText(e);
    $('bibMsg').textContent = msg;
    if (/Paste a verse/.test(msg)) openPaste($('bibMain').value, ref);
  }
}
$('bibFind').onclick = () => findVerse();
$('bibRef').addEventListener('keydown', (e) => { if (e.key === 'Enter') findVerse(); });
$('bibMain').onchange = async () => { cfg = await window.gh.invoke('set-config', { bibleMain: $('bibMain').value }); if (song && song.kind === 'bible') findVerse(song.entry.ref); };
$('bibSecond').onchange = async () => { cfg = await window.gh.invoke('set-config', { bibleSecond: $('bibSecond').value }); if (song && song.kind === 'bible') findVerse(song.entry.ref); };
$('bibNext').onclick = async () => {
  const cur = song && song.kind === 'bible' ? song.entry.ref : $('bibRef').value;
  const n = await window.gh.invoke('bible-next', { ref: cur });
  if (n) { await findVerse(n); goLive(0); } else toast('That was the last verse of the Bible.');
};
$('bibPaste').onclick = () => openPaste('TPT', $('bibRef').value);
$('bibPrepare').onclick = async () => {
  const refs = setEntries().filter((e) => e.kind === 'bible');
  if (!refs.length) { toast('Add verses to this service first.'); return; }
  const abbrs = [...new Set(refs.flatMap((e) => [e.a, e.b]).filter((a) => a && (bibleVersions.find((v) => v.abbr === a) || {}).kind === 'online'))];
  if (!abbrs.length) { toast('The verses in this service are all built in or pasted, so they already work offline.'); return; }
  $('bibMsg').textContent = 'Saving the online verses for this service…';
  const r = await window.gh.invoke('bible-prepare', { refs: refs.map((e) => e.ref), abbrs });
  $('bibMsg').textContent = r.missing.length ? `Saved ${r.ok}. Not available: ${r.missing.join(', ')}` : `Saved ${r.ok} passage${r.ok === 1 ? '' : 's'} on this computer. They will show even without internet.`;
};

// Paste a verse (TPT and other versions that can't be built in)
function openPaste(abbr, ref) {
  const pasted = bibleVersions.filter((v) => v.kind === 'paste');
  $('pvVersion').innerHTML = pasted.map((v) => `<option value="${esc(v.abbr)}"${v.abbr === abbr ? ' selected' : ''}>${esc(v.abbr)} · ${esc(v.name)}</option>`).join('') + '<option value="__new">Another version…</option>';
  if (!pasted.some((v) => v.abbr === abbr)) $('pvVersion').value = 'TPT';
  $('pvNewRow').hidden = true; $('pvRef').value = ref || ''; $('pvText').value = ''; $('pvErr').textContent = '';
  const v = pasted.find((x) => x.abbr === $('pvVersion').value);
  $('pvCopy').value = v ? v.copyright : '';
  $('pasteDlg').showModal(); (ref ? $('pvText') : $('pvRef')).focus();
}
$('pvVersion').onchange = () => { const nw = $('pvVersion').value === '__new'; $('pvNewRow').hidden = !nw; const v = bibleVersions.find((x) => x.abbr === $('pvVersion').value); $('pvCopy').value = v ? v.copyright : ''; };
$('pvCancel').onclick = () => $('pasteDlg').close();
$('pvSave').onclick = async () => {
  const nw = $('pvVersion').value === '__new';
  const abbr = nw ? $('pvAbbr').value.trim().toUpperCase() : $('pvVersion').value;
  if (!abbr) { $('pvErr').textContent = 'Type the version short name, e.g. MSG.'; return; }
  try {
    const r = await window.gh.invoke('bible-paste', { abbr, name: nw ? $('pvName').value.trim() || abbr : undefined, ref: $('pvRef').value, text: $('pvText').value, copyright: $('pvCopy').value.trim() });
    bibleVersions = await window.gh.invoke('bible-versions'); drawBibleVersions();
    $('pasteDlg').close();
    toast(`Saved ${abbr} ${r.ref} (${r.verses.length} verse${r.verses.length === 1 ? '' : 's'}).`);
    if ($('bibMain').value === abbr || $('bibSecond').value === abbr) findVerse(r.ref);
  } catch (e) { $('pvErr').textContent = errText(e); }
};

// Settings → Bibles (API.Bible key and versions)
let apiList = [];
function drawBibleSettings() {
  $('apiKey').value = cfg.apiBibleKeySet ? '••••••••••••' : '';
  const on = new Set((cfg.onlineBibles || []).map((b) => b.id));
  $('apiChosen').textContent = (cfg.onlineBibles || []).length ? 'Using: ' + cfg.onlineBibles.map((b) => b.abbr).join(', ') : 'No online versions chosen yet.';
  $('apiList').innerHTML = apiList.map((b) => `<label class="check"><input type="checkbox" data-bid="${esc(b.id)}" ${on.has(b.id) ? 'checked' : ''}> <b>${esc(b.abbr)}</b> ${esc(b.name)} <span class="muted small">${esc(b.lang)}</span></label>`).join('');
  $('apiSave').hidden = !apiList.length;
}
$('apiFind').onclick = async () => {
  const k = $('apiKey').value.trim();
  if (!k || /^•+$/.test(k)) { if (!cfg.apiBibleKeySet) { $('apiMsg').textContent = 'Paste your API.Bible key first.'; return; } }
  $('apiMsg').textContent = 'Asking API.Bible…';
  try {
    apiList = await window.gh.invoke('bible-api-list', { key: /^•+$/.test(k) ? null : k });
    cfg.apiBibleKeySet = true;
    const want = /^(NASB|NASB95|NASB1995|NASB2020|NKJV|AMP|NLT|NIV|ESV|MBBTAG|ABTAG)/i;
    apiList.sort((x, y) => (want.test(y.abbr) - want.test(x.abbr)) || x.lang.localeCompare(y.lang));
    $('apiMsg').textContent = `${apiList.length} versions are available with your key. Tick the ones to use (up to 3 copyrighted versions on the free plan).`;
    drawBibleSettings();
  } catch (e) { $('apiMsg').textContent = errText(e); }
};
$('apiSave').onclick = async () => {
  const ids = [...$('apiList').querySelectorAll('input:checked')].map((x) => x.dataset.bid);
  bibleVersions = await window.gh.invoke('bible-set-online', apiList.filter((b) => ids.includes(b.id)));
  cfg.onlineBibles = apiList.filter((b) => ids.includes(b.id));
  drawBibleVersions(); drawBibleSettings();
  $('apiMsg').textContent = 'Saved. The versions now appear in the Bible tab.';
};

/* ---------------- slides ---------------- */

const TEMPLATES = {
  welcome: { title: 'Welcome', pages: [{ heading: 'Welcome to Greater Heights', details: "We're glad you're here" }] },
  announcement: { title: 'Announcement', pages: [{ heading: '[EVENT NAME]', details: '[DATE] · [TIME]\n[PLACE]' }] },
  points: { title: 'Sermon points', pages: [{ heading: '[SERMON TITLE]', details: '' }, { heading: '1. [First point]', details: '' }, { heading: '2. [Second point]', details: '' }, { heading: '3. [Third point]', details: '' }] },
  offering: { title: 'Offering', pages: [{ heading: 'Tithes and Offerings', details: '' }] },
  silence: { title: 'Phones on silent', pages: [{ heading: 'Please silence your phones', details: 'Thank you, and enjoy the service' }] },
};
function slideItem(sl) {
  return {
    id: `slide|${sl.id}`, kind: 'slide', title: sl.title, sub: `Slide · ${sl.pages.length} page${sl.pages.length === 1 ? '' : 's'}`, entry: { t: 'slide', id: sl.id },
    slides: sl.pages.map((pg, i) => {
      const details = String(pg.details || '').split('\n').map((x) => x.trim()).filter(Boolean);
      return { part: sl.title, label: pg.heading || `${sl.title} · ${i + 1}`, first: i === 0, key: '', lines: [pg.heading, ...details].filter(Boolean),
        rows: [pg.heading, ...details].filter(Boolean).map((w) => ({ c: '', w })), slide: { heading: pg.heading || '', details }, bg: sl.bg || null };
    }),
  };
}
function drawSlides() {
  const list = lib.slides || [];
  $('slideList').innerHTML = list.length ? list.map((sl) => `<li data-sid="${esc(sl.id)}"><span class="t"><b>${esc(sl.title)}</b><small>${sl.pages.length} page${sl.pages.length === 1 ? '' : 's'}${sl.bg ? ' · own background' : ''}</small></span><button class="add" data-edit="${esc(sl.id)}" title="Edit" aria-label="Edit ${esc(sl.title)}">✎</button><button class="add" data-sadd="${esc(sl.id)}" title="Add to this service" aria-label="Add ${esc(sl.title)} to this service">+</button></li>`).join('')
    : '<li class="muted small" style="cursor:default">No slides yet. Make one with + New slide.</li>';
}
let editing = null;
function pageRow(pg) {
  return `<div class="pg"><input class="pgH" placeholder="Big text" value="${esc(pg.heading || '')}"><textarea class="pgD" rows="2" placeholder="Smaller lines (optional)">${esc(pg.details || '')}</textarea><button class="link pgX" title="Remove page">Remove</button></div>`;
}
function openSlideEditor(sl) {
  editing = sl ? JSON.parse(JSON.stringify(sl)) : { id: 'sl' + Date.now().toString(36), title: '', pages: [{ heading: '', details: '' }], bg: null };
  $('sdTitle').value = editing.title; $('sdTemplate').value = '';
  $('sdPages').innerHTML = editing.pages.map(pageRow).join('');
  $('sdBg').innerHTML = '<option value="">Same as the main background</option>' + bgs.map((b) => `<option value="${esc(b.file)}"${editing.bg && editing.bg.file === b.file ? ' selected' : ''}>${esc(b.name)}${b.type === 'video' ? ' (moving)' : ''}</option>`).join('');
  $('sdDelete').hidden = !sl;
  $('slideDlg').showModal(); $('sdTitle').focus();
}
function readEditor() {
  editing.title = $('sdTitle').value.trim() || 'Untitled slide';
  editing.pages = [...$('sdPages').querySelectorAll('.pg')].map((r) => ({ heading: r.querySelector('.pgH').value.trim(), details: r.querySelector('.pgD').value.trim() })).filter((p) => p.heading || p.details);
  if (!editing.pages.length) editing.pages = [{ heading: editing.title, details: '' }];
  const f = $('sdBg').value; const b = bgs.find((x) => x.file === f);
  editing.bg = b ? { type: b.type, file: b.file } : null;
}
$('sdTemplate').onchange = () => { const t = TEMPLATES[$('sdTemplate').value]; if (!t) return; if (!$('sdTitle').value) $('sdTitle').value = t.title; $('sdPages').innerHTML = t.pages.map(pageRow).join(''); };
$('sdAddPage').onclick = () => $('sdPages').insertAdjacentHTML('beforeend', pageRow({}));
$('sdPages').addEventListener('click', (e) => { if (e.target.closest('.pgX')) e.target.closest('.pg').remove(); });
$('sdCancel').onclick = () => $('slideDlg').close();
$('sdSave').onclick = async () => {
  readEditor();
  const list = (lib.slides || []).filter((x) => x.id !== editing.id);
  const i = (lib.slides || []).findIndex((x) => x.id === editing.id);
  list.splice(i >= 0 ? i : list.length, 0, editing);
  lib.slides = list;
  await window.gh.invoke('save-library', { slides: lib.slides });
  $('slideDlg').close(); drawSlides(); drawSet();
  openSong(slideItem(editing));
};
$('sdDelete').onclick = async () => {
  if (!confirm(`Delete the slide "${editing.title}"?`)) return;
  lib.slides = (lib.slides || []).filter((x) => x.id !== editing.id);
  await window.gh.invoke('save-library', { slides: lib.slides });
  $('slideDlg').close(); drawSlides(); drawSet();
};
$('btnNewSlide').onclick = () => openSlideEditor(null);
$('slideList').addEventListener('click', (e) => {
  const ed = e.target.closest('[data-edit]'); if (ed) return openSlideEditor(slideById(ed.dataset.edit));
  const ad = e.target.closest('[data-sadd]'); if (ad) return addToService({ t: 'slide', id: ad.dataset.sadd });
  const li = e.target.closest('li[data-sid]'); if (li) openSong(slideItem(slideById(li.dataset.sid)));
});

/* ---------------- before-service countdown loop ---------------- */

function openLoop() {
  const list = lib.slides || [];
  const chosen = new Set(cfg.loopSlides || list.map((x) => x.id));
  $('lpList').innerHTML = list.length ? list.map((sl) => `<label class="check"><input type="checkbox" data-lid="${esc(sl.id)}" ${chosen.has(sl.id) ? 'checked' : ''}> ${esc(sl.title)} <span class="muted small">${sl.pages.length} page${sl.pages.length === 1 ? '' : 's'}</span></label>`).join('') : '<p class="muted">Make some slides first (Welcome, announcements…).</p>';
  const d = new Date(Date.now() + 10 * 60000); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  $('lpTime').value = cfg.loopTime || `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  $('lpSecs').value = cfg.loopSecs || 8;
  $('loopDlg').showModal();
}
function endLoop(silent) {
  if (!loop) return;
  clearInterval(loop.timer); loop = null;
  $('loopBar').hidden = true;
  if (!silent) stopPresenting();
}
$('btnLoop').onclick = openLoop;
$('lpCancel').onclick = () => $('loopDlg').close();
$('lpStart').onclick = async () => {
  const ids = [...$('lpList').querySelectorAll('input:checked')].map((x) => x.dataset.lid);
  const pages = ids.map(slideById).filter(Boolean).flatMap((sl) => slideItem(sl).slides);
  if (!pages.length) { toast('Tick at least one slide.'); return; }
  const [hh, mm] = $('lpTime').value.split(':').map(Number);
  const end = new Date(); end.setHours(hh, mm, 0, 0);
  if (end < Date.now() - 60000) end.setDate(end.getDate() + 1);
  const secs = Math.max(3, Math.min(120, +$('lpSecs').value || 8));
  cfg = await window.gh.invoke('set-config', { loopSlides: ids, loopTime: $('lpTime').value, loopSecs: secs });
  $('loopDlg').close();
  if (loop) endLoop(true);
  const item = { id: 'loop', kind: 'slide', title: 'Before service', sub: 'Countdown loop', slides: pages };
  liveSong = item; liveSlides = pages; liveIdx = 0; stopped = false; mode = 'lyrics'; syncModeButtons();
  let tick = 0;
  loop = { end: +end, label: '', timer: null };
  const step = () => {
    const left = Math.max(0, Math.round((loop.end - Date.now()) / 1000));
    loop.label = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    $('loopLeft').textContent = loop.label;
    if (left <= 0) { endLoop(false); return; }
    if (tick && tick % secs === 0) liveIdx = (liveIdx + 1) % liveSlides.length;
    tick++;
    send();
  };
  $('loopBar').hidden = false;
  loop.timer = setInterval(step, 1000); step();
  openSong(item);
};
$('loopStop').onclick = () => endLoop(false);

/* ---------------- import and export ---------------- */

let ieRows = [];
const canEditSB = () => cfg.signedIn && cfg.me && /^(Admin|Leader)$/.test(cfg.me.role);
function drawImport() {
  const have = new Map(allSongs().map((s) => [S.normTitle(s.title), s]));
  const dup = $('ieDup').value;
  ieRows.forEach((r) => { r.existing = have.get(S.normTitle(r.s.title)) || null; });
  const nNew = ieRows.filter((r) => !r.existing && !r.bad).length, nDup = ieRows.filter((r) => r.existing).length;
  $('ieSum').textContent = ieRows.length ? `${ieRows.length} found · ${nNew} new · ${nDup} already here${ieRows.some((r) => r.bad) ? ' · ' + ieRows.filter((r) => r.bad).length + ' skipped' : ''}` : '';
  $('ieList').innerHTML = ieRows.map((r, i) => {
    const st = r.bad ? `<span class="st skip">${esc(r.bad)}</span>` : r.existing ? `<span class="st dup">Already here · ${dup === 'skip' ? 'keep mine' : dup === 'both' ? 'keep both' : 'replace'}</span>` : '<span class="st new">New</span>';
    return `<li><input type="checkbox" data-i="${i}" ${r.on ? 'checked' : ''} ${r.bad ? 'disabled' : ''} aria-label="Import ${esc(r.s.title)}"><b>${esc(r.s.title)}</b><span class="chips2">${(r.s.parts || []).slice(0, 5).map((p) => `<span>${esc(p)}</span>`).join('')}</span>${st}</li>`;
  }).join('');
  const n = ieRows.filter((r) => r.on).length;
  $('ieGo').textContent = `Import ${n} song${n === 1 ? '' : 's'}`;
  $('ieGo').disabled = !n;
}
async function pickImport(folder) {
  $('ieMsg').textContent = '';
  try {
    const r = await window.gh.invoke('import-pick', { folder });
    if (!r) return;
    const dupDefault = $('ieDup').value;
    ieRows = r.items.map((s) => ({ s, bad: s.empty ? 'No words · skip' : s.category === 'scripture' ? 'Scripture · skip' : '', on: false }));
    const have = new Set(allSongs().map((s) => S.normTitle(s.title)));
    ieRows.forEach((x) => { x.on = !x.bad && (!have.has(S.normTitle(x.s.title)) || dupDefault !== 'skip'); });
    $('iePrev').hidden = !ieRows.length;
    if (r.errors.length) toast(`${r.errors.length} file(s) could not be read: ${r.errors.slice(0, 2).join('; ')}`);
    if (!ieRows.length) $('ieSum').textContent = 'No songs found in those files.';
    $('ieToSB').disabled = !canEditSB();
    (canEditSB() ? $('ieToSB') : $('ieToLocal')).checked = true;
    drawImport();
  } catch (e) { toast(errText(e)); }
}
$('btnIE').onclick = () => { $('ieDlg').showModal(); $('ieToSB').disabled = !canEditSB(); };
$('ieDone').onclick = () => $('ieDlg').close();
$('ieFiles').onclick = () => pickImport(false);
$('ieFolder').onclick = () => pickImport(true);
$('ieDup').onchange = () => { const have = new Set(allSongs().map((s) => S.normTitle(s.title))); ieRows.forEach((r) => { if (!r.bad && have.has(S.normTitle(r.s.title))) r.on = $('ieDup').value !== 'skip'; }); drawImport(); };
$('ieAll').onclick = () => { ieRows.forEach((r) => { r.on = !r.bad; }); drawImport(); };
$('ieNone').onclick = () => { ieRows.forEach((r) => { r.on = false; }); drawImport(); };
$('ieList').addEventListener('change', (e) => { const c = e.target.closest('[data-i]'); if (c) { ieRows[+c.dataset.i].on = c.checked; drawImport(); } });
$('ieGo').onclick = async () => {
  const dup = $('ieDup').value, toSongBook = $('ieToSB').checked;
  const titles = new Set(allSongs().map((s) => S.normTitle(s.title)));
  const songs = [];
  for (const r of ieRows.filter((x) => x.on)) {
    const s = { title: r.s.title, artist: r.s.artist, key: r.s.key, text: r.s.text };
    if (r.existing) {
      if (dup === 'skip') continue;
      if (dup === 'replace') {
        if (String(r.existing.id).startsWith('local-') === toSongBook) { s.title = r.s.title; } else s.id = r.existing.id;
        if (s.id && r.existing.text && /^[^\[\n]*\b[A-G][#b]?(m|maj|sus|add|dim)?\d*\s{2,}/m.test(r.existing.text) && !confirm(`"${r.existing.title}" has chords now. Replacing it with the imported words removes those chords. Replace anyway?`)) continue;
      }
      if (dup === 'both') { let t = `${r.s.title} (imported)`, n = 2; while (titles.has(S.normTitle(t))) t = `${r.s.title} (imported ${n++})`; s.title = t; titles.add(S.normTitle(t)); }
    }
    songs.push(s);
  }
  if (!songs.length) { $('ieMsg').textContent = 'Nothing to import with these choices.'; return; }
  $('ieGo').disabled = true; $('ieMsg').textContent = `Importing ${songs.length}…`;
  try {
    lib = await window.gh.invoke('import-commit', { songs, toSongBook });
    drawServices(); drawSet(); drawSongs(); drawChips();
    $('ieMsg').textContent = `Imported ${songs.length} song${songs.length === 1 ? '' : 's'}${toSongBook ? ' into GH Song Book' : ' on this computer'}.`;
    ieRows = []; $('iePrev').hidden = true; $('ieSum').textContent = '';
  } catch (e) { $('ieMsg').textContent = errText(e); }
  finally { $('ieGo').disabled = false; }
};
$('exGo').onclick = async () => {
  const which = $('exWhich').value;
  const ids = which === 'service' ? setIds() : allSongs().map((s) => s.id);
  if (!ids.length) { $('exMsg').textContent = which === 'service' ? 'This service has no songs yet.' : 'No songs yet.'; return; }
  const format = document.querySelector('input[name=exf]:checked').value;
  const sv = currentService();
  try {
    const r = await window.gh.invoke('export', { format, ids, withChords: $('exChords').checked, name: which === 'service' && sv ? `${sv.date} ${sv.name}` : 'GH Show songs' });
    if (r) $('exMsg').textContent = `Exported ${r.count} song${r.count === 1 ? '' : 's'}.`;
  } catch (e) { $('exMsg').textContent = errText(e); }
};

/* ---------------- backups ---------------- */

const errText = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
function drawBackupStatus() {
  const b = cfg.lastBackup;
  const line = !b ? 'Not backed up yet.' : b.ok ? `Backed up ${ago(b.at)} to ${b.where.join(' and ')} · ${b.summary}` : `Last backup had a problem: ${b.message}`;
  $('bkLine').textContent = line;
  const ban = $('bkBanner');
  ban.className = 'banner ' + (!b ? '' : b.ok ? 'ok' : 'bad');
  ban.querySelector('.tick').textContent = !b ? '…' : b.ok ? '✓' : '!';
  $('bkTitle').textContent = !b ? 'Not backed up yet' : b.ok ? `Backed up to ${b.where.join(' and ')}` : 'Backup had a problem';
  $('bkSub').textContent = !b ? 'Press Back up now to make the first copy.' : b.ok ? `${new Date(b.at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · ${b.summary}` : b.message;
  $('bkAuto').checked = cfg.backupAuto !== false;
  $('bkKeep').value = String(cfg.backupKeep || 30);
  $('bkDir').textContent = cfg.backupDir || 'No folder chosen';
}
async function loadBackups() {
  const ul = $('bkList');
  if (!cfg.signedIn) { ul.innerHTML = '<li class="muted">Sign in to GH Song Book (⚙ Settings) to see backups in Google Drive.</li>'; return; }
  ul.innerHTML = '<li class="muted">Loading…</li>';
  try {
    const r = await window.gh.invoke('backup-list');
    $('bkDrive').hidden = !r.folderUrl; $('bkDrive').dataset.url = r.folderUrl || '';
    ul.innerHTML = r.backups.length ? r.backups.map((b) => `<li><div><b>${esc(new Date(b.at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</b><small>${esc(b.name.replace(/^GH Show [\d-]+ [\d-]+( - )?/, '').replace(/\.json$/, '') || 'Backup')} · ${Math.max(1, Math.round(b.size / 1024))} KB</small></div><button data-restore="${esc(b.id)}">Restore</button></li>`).join('') : '<li class="muted">No backups in Google Drive yet.</li>';
  } catch (e) { ul.innerHTML = `<li class="muted">${esc(errText(e))}</li>`; }
}
async function restore(arg) {
  if (!confirm('Replace the songs, slides and settings on this computer with this backup?\n\nA copy of what is here now is saved first, so this can be undone.')) return;
  try {
    const r = await window.gh.invoke('backup-restore', arg);
    if (!r) return;
    alert(`Restored: ${r.restored}.\nGH Show will now reload.`);
    window.gh.invoke('reload');
  } catch (e) { alert(errText(e)); }
}
$('btnBackupOpen').onclick = () => { $('settings').close(); drawBackupStatus(); $('backupDlg').showModal(); loadBackups(); };
$('bkDone').onclick = () => $('backupDlg').close();
$('bkNow').onclick = async () => {
  $('bkNow').disabled = true; $('bkNow').textContent = 'Backing up…';
  try { cfg.lastBackup = await window.gh.invoke('backup-now'); drawBackupStatus(); loadBackups(); }
  catch (e) { toast(errText(e)); }
  finally { $('bkNow').disabled = false; $('bkNow').textContent = 'Back up now'; }
};
$('bkAuto').onchange = async () => { cfg = await window.gh.invoke('set-config', { backupAuto: $('bkAuto').checked }); };
$('bkKeep').onchange = async () => { cfg = await window.gh.invoke('set-config', { backupKeep: +$('bkKeep').value }); };
$('bkPick').onclick = async () => { cfg = await window.gh.invoke('backup-pick-folder'); drawBackupStatus(); };
$('bkDrive').onclick = () => window.gh.invoke('backup-open-drive', $('bkDrive').dataset.url);
$('bkFile').onclick = () => restore({ fromFile: true });
$('bkList').addEventListener('click', (e) => { const b = e.target.closest('[data-restore]'); if (b) restore({ id: b.dataset.restore }); });
window.gh.on('backup-status', (r) => { cfg.lastBackup = r; drawBackupStatus(); if (!r.ok && r.message) toast('Backup: ' + r.message); });

/* ---------------- events ---------------- */

$('cards').addEventListener('click', (e) => { const c = e.target.closest('.card'); if (c) goLive(+c.dataset.i); });
$('btnNext').onclick = next;
$('btnPrev').onclick = prev;
$('btnNextSong').onclick = () => nextSong(1);
$('btnBlack').onclick = () => setMode('black');
$('btnLogo').onclick = () => setMode('logo');
$('btnClear').onclick = () => setMode('clear');
$('btnPractice').onclick = () => setPractice(!practice);
$('btnStop').onclick = stopPresenting;
$('stopShows').onchange = async () => { cfg = await window.gh.invoke('set-config', { stopShows: $('stopShows').value }); };
$('btnSync').onclick = () => sync(false);
$('service').onchange = () => { serviceId = $('service').value; drawSet(); if (song) openSong(song); };
$('setList').addEventListener('click', async (e) => {
  const rm = e.target.closest('[data-rm]');
  if (rm) { const list = extras().slice(); list.splice(+rm.dataset.rm, 1); await saveExtras(list); drawSet(); return; }
  const li = e.target.closest('li'); if (li) openEntry(setEntries().find((x) => x.key === li.dataset.key));
});
$('itemAdd').onclick = () => { if (!song || !song.kind) return; addToService(song.entry); $('itemAdd').hidden = true; };
$('songList').addEventListener('click', async (e) => {
  const add = e.target.closest('[data-add]');
  if (add) {
    if (!serviceId) { toast('Pick a service first.'); return; }
    await addToService(add.dataset.add);
    return;
  }
  const li = e.target.closest('li'); if (li) openSong(byId(li.dataset.id));
});
$('search').addEventListener('input', drawSongs);
document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  ['set', 'songs', 'bible', 'slides'].forEach((t) => { $('tab' + t[0].toUpperCase() + t.slice(1)).hidden = b.dataset.tab !== t; });
  if (b.dataset.tab === 'songs') $('search').focus();
  if (b.dataset.tab === 'bible') $('bibRef').focus();
});
$('bgs').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-bg]'); if (!b) return;
  const f = bgs.find((x) => x.file === b.dataset.bg);
  cfg = await window.gh.invoke('set-config', { background: { type: f.type, file: f.file } });
  drawBgs(); send();
});
$('transition').onchange = async () => { cfg = await window.gh.invoke('set-config', { transition: $('transition').value }); };
$('textSize').onchange = async () => { cfg = await window.gh.invoke('set-config', { textSize: $('textSize').value }); send(); };
$('btnMsg').onclick = () => { stageMessage = $('stageMsg').value.trim(); $('btnMsgClear').hidden = !stageMessage; send(); if (stageMessage) toast('Sent to the stage screen.'); };
$('stageMsg').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnMsg').click(); });
$('btnMsgClear').onclick = () => { stageMessage = ''; $('stageMsg').value = ''; $('btnMsgClear').hidden = true; send(); };

$('btnSettings').onclick = async () => { displays = await window.gh.invoke('displays'); drawSettings(); $('settings').showModal(); };
$('setDone').onclick = () => $('settings').close();
$('sbForm').onsubmit = async (e) => {
  e.preventDefault(); $('sbErr').textContent = '';
  try {
    cfg = await window.gh.invoke('signin', { name: $('sbUser').value, pin: $('sbPin').value });
    $('sbPin').value = ''; drawSettings(); await sync(false);
  } catch (err) { $('sbErr').textContent = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); }
};
$('btnSignOut').onclick = async () => { cfg = await window.gh.invoke('signout'); drawSettings(); drawChips(); };
$('btnSyncNow').onclick = () => sync(false);
$('screens').addEventListener('change', (e) => { const s = e.target.closest('[data-screen]'); if (s) setScreen(+s.dataset.screen, s.value); });
$('btnIdentify').onclick = () => window.gh.invoke('identify');
$('asWindows').onchange = async () => { cfg = await window.gh.invoke('set-config', { outputsAsWindows: $('asWindows').checked }); displays = await window.gh.invoke('displays'); drawChips(); };
$('btnData').onclick = () => window.gh.invoke('open-data-folder');
window.gh.on('displays', (d) => { displays = d; drawChips(); if ($('settings').open) drawSettings(); send(); });

// keyboard shortcuts (paused while typing)
document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  if (document.querySelector('dialog[open]')) return;
  const k = e.key;
  if (e.ctrlKey && (k === 'p' || k === 'P')) { e.preventDefault(); setPractice(!practice); return; }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const go = (fn) => { e.preventDefault(); fn(); };
  if (k === ' ' || k === 'ArrowRight' || k === 'ArrowDown') return go(next);
  if (k === 'ArrowLeft' || k === 'ArrowUp') return go(prev);
  if (k === 'PageDown') return go(() => nextSong(1));
  if (k === 'PageUp') return go(() => nextSong(-1));
  if (k === 'Home') return go(() => goLive(0));
  if (k === 'Escape' && e.shiftKey) return go(stopPresenting);
  if (k === 'Escape') return go(() => setMode('clear'));
  if (e.shiftKey && (k === 'B' || k === 'b')) return go(() => setMode('black'));
  const lk = k.toLowerCase();
  if (lk === 'l') return go(() => setMode('logo'));
  if (/^[1-9]$/.test(k)) return go(() => jumpToPart((n) => new RegExp('^verse\\s*' + k + '\\b', 'i').test(n) || (k === '1' && /^verse$/i.test(n)), 'Verse ' + k));
  const map = { c: [/^chorus/i, 'Chorus'], p: [/^pre[\s-]*chorus/i, 'Pre-Chorus'], b: [/^bridge/i, 'Bridge'], t: [/^tag/i, 'Tag'], e: [/^(ending|outro)/i, 'Ending'], i: [/^intro/i, 'Intro'], v: [/^verse/i, 'Verse'] };
  if (map[lk]) { const [re, label] = map[lk]; return go(() => jumpToPart((n) => re.test(n), label)); }
});

window.addEventListener('beforeunload', () => { window.gh.invoke('clean-exit'); });

/* ---------------- start ---------------- */

(async function start() {
  const init = await window.gh.invoke('init');
  cfg = init.config; lib = { songs: [], schedule: [], services: {}, ...init.library }; bgs = init.backgrounds; logo = init.logo; displays = init.displays;
  $('logo').src = logo; $('ver').textContent = 'Version ' + init.version;
  $('transition').value = cfg.transition || 'Fade'; $('textSize').value = cfg.textSize || 'Large';
  if (!cfg.background || !bgs.some((b) => b.file === cfg.background.file)) { if (bgs[0]) cfg = await window.gh.invoke('set-config', { background: { type: bgs[0].type, file: bgs[0].file } }); }
  bibleVersions = await window.gh.invoke('bible-versions');
  drawServices(); drawSet(); drawSongs(); drawBgs(); drawCards(); drawChips(); drawBibleVersions(); drawSlides();
  const r = init.recovery;
  if (r && r.position && r.position.songId && byId(r.position.songId) && !r.position.songId.includes('|')) {
    if (r.position.serviceId) { serviceId = r.position.serviceId; drawServices(); drawSet(); }
    mode = 'logo'; $('btnLogo').classList.add('on'); send();
    $('recWhat').textContent = `${r.position.title}${r.position.label ? ' · ' + r.position.label : ''}`;
    $('recovery').showModal();
    $('recGo').onclick = () => { $('recovery').close(); const s = byId(r.position.songId); openSong(s); mode = 'lyrics'; $('btnLogo').classList.remove('on'); goLive(Math.min(r.position.idx || 0, slides.length - 1)); };
    $('recLogo').onclick = () => { $('recovery').close(); openSong(byId(r.position.songId)); $('btnLogo').classList.add('on'); };
    $('recFresh').onclick = () => { $('recovery').close(); mode = 'lyrics'; $('btnLogo').classList.remove('on'); send(); };
    $('recovery').addEventListener('cancel', () => { openSong(byId(r.position.songId)); $('btnLogo').classList.add('on'); }); // Esc = stay on logo
  } else {
    const first = setEntries()[0];
    if (first) await openEntry(first);
    send();
  }
  if (cfg.signedIn) sync(true);
  else setTimeout(() => { $('btnSettings').click(); }, 400);
  setInterval(() => sync(true), 3 * 60 * 1000);
  setInterval(drawChips, 30 * 1000);
})();
