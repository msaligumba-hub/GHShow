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
let bibleVersions = [], loop = null;
let mediaLib = { folders: [], items: [] }, mFolder = 'All files', cue = null, liveMedia = null, mediaSeq = 0;
let qmsg = null, qmTimer = null, phones = null;   // loop = before-service countdown that is running
let vTime = null, vHold = 0, seekN = 0, seeking = false, bgCtl = null;   // the live video's time on the projector, for pause and the seek bar

/* ---------------- helpers ---------------- */

function toast(t, ms) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, ms || 2600); }
// a song edited on this computer only (not in GH Song Book) uses its local copy
const allSongs = () => [...(lib.songs || []).map((x) => (lib.songEdits && lib.songEdits[x.id]) || x), ...(lib.localSongs || [])];
const byId = (id) => allSongs().find((s) => s.id === id);
function ago(t) {
  if (!t) return 'never';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const allServices = () => [...(lib.schedule || []), ...(lib.localSchedule || [])];
function currentService() { return allServices().find((s) => s.id === serviceId) || null; }
// what is in the chosen service: GH Song Book's songs, then anything added on this computer (songs, verses, slides)
function extras() { return (lib.services && lib.services[serviceId] && lib.services[serviceId].extra) || []; }
function entryKey(x) { return typeof x === 'string' ? x : x.t === 'bible' ? `bible|${x.ref}|${x.a}|${x.b || ''}` : x.t === 'doc' ? `doc|${x.id}` : `slide|${x.id}`; }
// what this computer keeps for a service: extras, songs hidden here, its own order, and the day's media queue
const svx = (k = serviceId) => (lib.services && lib.services[k]) || {};
async function saveSvx(patch, k = serviceId) {
  lib.services = lib.services || {};
  lib.services[k] = { ...(lib.services[k] || {}), ...patch };
  await window.gh.invoke('save-library', { services: lib.services });
}
function setEntries(all) {
  const sv = currentService();
  const out = [], seen = new Set();
  (sv ? sv.ids : []).forEach((id) => { if (byId(id) && !seen.has(id)) { seen.add(id); out.push({ key: id, kind: 'song', id, fromSongBook: true }); } });
  extras().forEach((x, i) => {
    const key = entryKey(x);
    if (seen.has(key)) return; seen.add(key);
    if (typeof x === 'string') { if (byId(x)) out.push({ key, kind: 'song', id: x, extraIndex: i }); }
    else if (x.t === 'bible') out.push({ key, kind: 'bible', ref: x.ref, a: x.a, b: x.b, extraIndex: i });
    else if (x.t === 'slide' && slideById(x.id)) out.push({ key, kind: 'slide', id: x.id, extraIndex: i });
    else if (x.t === 'doc' && docById(x.id)) out.push({ key, kind: 'doc', id: x.id, extraIndex: i });
  });
  const hid = new Set(svx().hidden || []), order = svx().order || [];
  let list = all ? out : out.filter((e) => !hid.has(e.key));
  if (order.length) {
    const pos = new Map(order.map((k, i) => [k, i]));
    list = list.map((e, i) => ({ e, o: pos.has(e.key) ? pos.get(e.key) : 1e6 + i })).sort((a, b) => a.o - b.o).map((x) => x.e);
  }
  return list;
}
const docById = (id) => mediaLib.items.find((x) => x.id === id && x.type === 'doc');
// a PowerPoint, PDF or Word file: each slide or page is a picture, clicked through like a song
function docItem(x) {
  const n = (x.pages || []).length, word = x.src === 'PowerPoint' ? 'slide' : 'page';
  return {
    id: `doc|${x.id}`, kind: 'doc', title: x.name, sub: `${x.src || 'File'} · ${n} ${word}${n === 1 ? '' : 's'}`, entry: { t: 'doc', id: x.id },
    slides: (x.pages || []).map((p, i) => ({ part: x.name, label: `${word[0].toUpperCase() + word.slice(1)} ${i + 1}`, first: i === 0, key: '', lines: [], rows: [], doc: { url: p.url, n: i + 1, of: n, w: p.w, h: p.h, ppt: x.ppt && x.source ? x.id : undefined } })),
  };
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
  // a song added to a GH Song Book service goes into GH Song Book too, so the band sees it
  const sv = currentService();
  if (typeof entry === 'string' && sv && !sv.local && canEditSB() && !entry.startsWith('local-')) {
    try { await saveService({ ...sv, ids: [...(sv.ids || []), entry] }); drawSet(); toast('Added to this service in GH Song Book.'); return; }
    catch (e) { toast(errText(e) + ' Added on this computer only.'); }
  }
  await saveExtras([...extras(), entry]);
  drawSet(); if (!(sv && !sv.local && canEditSB())) toast('Added to this service on this computer.');
}
async function openEntry(e) {
  if (!e) return;
  if (e.kind === 'song') return openSong(byId(e.id));
  if (e.kind === 'bible') { try { openSong(await bibleItem(e.ref, e.a, e.b)); } catch (err) { toast(errText(err)); } return; }
  if (e.kind === 'slide') return openSong(slideItem(slideById(e.id)));
  if (e.kind === 'doc') return openSong(docItem(docById(e.id)));
}
/* ---------------- Arrange: this service's own order for a song ---------------- */
// Saved with the service on this computer only: { songId: [ { sig, skip } | { blank: true } ] }.
// A slide is found again by its label and first line, so small edits to the song don't lose the arrangement.
const sigOf = (sl) => `${sl.label}|${(sl.lines && sl.lines[0]) || ''}`;
function arrOf(id) { const sv = lib.services && lib.services[serviceId]; return (sv && sv.arr && sv.arr[id]) || null; }
async function saveArr(id, list) {
  lib.services = lib.services || {};
  const sv = { ...(lib.services[serviceId] || {}) }; sv.arr = { ...(sv.arr || {}) };
  if (list) sv.arr[id] = list; else delete sv.arr[id];
  lib.services[serviceId] = sv;
  await window.gh.invoke('save-library', { services: lib.services });
}
function applyArr(s, base) {
  const arr = serviceId && arrOf(s.id); if (!arr || !arr.length) return base;
  const bySig = new Map(); base.forEach((x) => { const k = sigOf(x); if (!bySig.has(k)) bySig.set(k, x); });
  const out = [], used = new Set();
  for (const a of arr) {
    if (a.blank) { out.push({ part: 'Blank', label: 'Blank', first: true, key: '', lines: [], rows: [], blank: true }); continue; }
    const x = bySig.get(a.sig); if (!x) continue;
    used.add(x); out.push(a.skip ? { ...x, skip: true } : x);
  }
  base.forEach((x) => { if (!used.has(x)) out.push(x); });   // new parts added to the song since: at the end
  // part keys (1, C, B…) go to the first time a part shows up in the new order
  const seen = new Set();
  return out.map((x) => { const f = !x.skip && !x.blank && !seen.has(x.part); if (f) seen.add(x.part); return x.first === f ? x : { ...x, first: f }; });
}
function songSlides(s) { return applyArr(s, S.buildSlides(s, { shift: shiftFor(s), maxLines: cfg.maxLines })); }
const arrList = (list) => list.map((x) => (x.blank ? { blank: true } : x.skip ? { sig: sigOf(x), skip: true } : { sig: sigOf(x) }));
let arranging = false, selIdx = -1;
async function setArr(list, msg) {
  if (!song || song.kind) return;
  if (!serviceId) { toast('Pick a service in the Set list tab first: an arrangement belongs to a service.'); return; }
  const base = S.buildSlides(song, { shift: shiftFor(song), maxLines: cfg.maxLines });
  const same = list.length === base.length && list.every((x, i) => !x.blank && !x.skip && sigOf(x) === sigOf(base[i]));
  await saveArr(song.id, same ? null : arrList(list));
  const wasLive = liveSong && liveSong.id === song.id, liveSl = wasLive && liveSlides[liveIdx];
  openSong(song);
  if (wasLive) { liveSlides = slides; const k = liveSl ? slides.findIndex((x) => x === liveSl || (sigOf(x) === sigOf(liveSl) && !x.blank)) : -1; if (k >= 0) liveIdx = k; send(); drawCards(); }
  drawSet(); if (msg) toast(msg);
}
function drawArrBar() {
  const ok = song && !song.kind, arr = ok && serviceId && arrOf(song.id);
  $('arrBtn').hidden = !ok;
  $('arrBtn').textContent = arranging ? '✓ Done arranging' : 'Arrange';
  $('arrBtn').classList.toggle('on', arranging);
  $('arrBar').hidden = !ok || !(arranging || arr);
  $('arrNote').textContent = arranging ? 'Arranging for this service only · drag a box to move it · right-click for repeat, skip and more · the song in GH Song Book does not change' : '↕ Arranged for this service';
  $('arrReset').hidden = !arr; $('arrSave').hidden = !arr || !canEditSB() || String(song.id).startsWith('local-');
  $('cards').classList.toggle('arranging', arranging);
}
function nextIdx(from, dir) { let i = from + dir; while (i >= 0 && i < liveSlides.length && liveSlides[i].skip) i += dir; return i; }
function shiftFor(s) {
  if (!s || s.kind) return 0;
  const sv = currentService();
  const want = sv && sv.keys ? sv.keys[s.id] : '';
  return want ? S.keyShift(s.key, want) : 0;
}
function keyFor(s) { if (!s || s.kind) return ''; const k = shiftFor(s); return s.key ? S.keyName(s.key, k) || s.key : ''; }
function bgObj(sl) {
  const st = sl && !sl.bible && !sl.slide ? songStyle(liveSong) : null;
  const bst = sl && sl.bible ? resolveStyle(cfg.bibleStyle) : null;
  const want = (sl && sl.bg) || (sl && sl.bible && (cfg.bibleBackground || (bst && bst.bg))) || (st && st.bg) || cfg.background;
  if (want && want.media) { const m = mediaLib.items.find((x) => x.id === want.media); if (m) return { type: m.type, url: m.url }; }
  const f = want && bgs.find((b) => b.file === want.file);
  return f ? { type: f.type, url: f.url } : null;
}

/* ---------------- a heard verse over a presentation ---------------- */

// A verse from the voice command sits on top of a live Canva design or PowerPoint, PDF or Word file.
// What is underneath stays where it was; Esc (or Next after the last verse) takes the verse away.
let over = null;   // { item, i, under }
function underKey() {
  if (stopped || loop) return null;
  if (mode === 'media') return liveMedia && liveMedia.type === 'canva' ? 'c:' + liveMedia.seq : null;
  return (mode === 'lyrics' || mode === 'clear') && liveSong && liveSong.kind === 'doc' && liveSlides[liveIdx] ? 'd:' + liveSong.id : null;
}
function reportVerse(sl) {
  if (sl && sl.bible && !practice) [sl.bible.a, sl.bible.b].forEach((x) => { if (x && x.fums) window.gh.invoke('bible-shown', { fums: x.fums }); });
}
function showOver(item) { over = { item, i: 0, under: underKey() }; send(); reportVerse(item.slides[0]); }
function endOver() { if (!over) return false; over = null; send(); return true; }
function stepOver(d) {
  const i = over.i + d;
  if (i >= over.item.slides.length) { endOver(); return; }
  if (i < 0) return;
  over.i = i; send(); reportVerse(over.item.slides[i]);
}

/* ---------------- sending to the screens ---------------- */

function send() {
  const sl = liveSlides[liveIdx];
  const nx = liveSlides[liveIdx + 1];
  const pm = mode === 'media' ? 'media' : sl ? mode : (mode === 'lyrics' ? 'clear' : mode);
  const projector = { mode: pm, lines: sl ? sl.lines : [], bible: sl && sl.bible, slide: sl && sl.slide, countdown: loop ? loop.label : '', bg: bgObj(sl), doc: (sl && sl.doc) || null, logo: logoObj(), style: styleFor(sl), media: pm === 'media' ? liveMedia : null, message: qmsg, textSize: cfg.textSize, transition: cfg.transition };
  const stage = {
    mode: projector.mode, song: liveSong ? liveSong.title : '', key: liveSong ? keyFor(liveSong) : '',
    size: cfg.stageSize, chords: cfg.stageChords !== false,
    part: stopped ? 'Not presenting' : sl ? (sl.doc ? `${sl.label} of ${sl.doc.of}` : sl.label) : '', rows: sl ? sl.rows : [], doc: (sl && sl.doc) || null,
    next: nx ? { label: nx.label, line: nx.lines[0] || '' } : nextSongPreview(),
    countdown: loop ? loop.label : '',
    logoMode: (cfg.logo || {}).stage || 'stage', logo: logoObj(),
    media: pm === 'media' && liveMedia ? liveMedia.name : '',
    message: stageMessage || (qmsg ? `${qmsg.icon || ''} ${qmsg.text}`.trim() : ''), stopped,
  };
  // a background video keeps its own pause and jumps (see vTarget)
  projector.bgCtl = bgCtl && projector.bg && projector.bg.type === 'video' && bgCtl.key === 'bg:' + projector.bg.url ? { state: bgCtl.state, seek: bgCtl.seek || null, nudge: bgCtl.nudge || 0 } : null;
  // anything else going live, or what was underneath going away, takes the verse with it
  if (over && over.under !== underKey()) over = null;
  const vs = over && over.item.slides[over.i];
  if (vs) {
    projector.over = { bible: vs.bible, style: styleFor(vs), bg: bgObj(vs), textSize: cfg.textSize };
    Object.assign(stage, { mode: 'lyrics', part: vs.label, rows: vs.rows || [], doc: null, media: '' });
  }
  drawPreview($('pvLive'), vs ? { ...projector, mode: 'lyrics', bible: vs.bible, doc: null, media: null } : projector);
  followPreview();
  $('btnStop').classList.toggle('on', stopped);
  $('btnStop').textContent = stopped ? '▶ Resume' : '■ Stop presenting';
  $('btnStop').title = stopped ? 'Bring back what was showing (Shift+Esc)' : 'Shift+Esc';
  $('liveMode').textContent = stopped ? 'Stopped' : ({ lyrics: '', clear: 'Text cleared', black: 'Black screen', logo: 'Logo', media: liveMedia && liveMedia.type === 'canva' ? 'Canva' : liveMedia && liveMedia.type === 'youtube' ? 'YouTube' : liveMedia && liveMedia.type === 'facebook' ? 'Facebook' : liveMedia && liveMedia.type === 'video' ? 'Video' : 'Picture' }[projector.mode] || '');
  const cv = pm === 'media' && liveMedia && liveMedia.type === 'canva';
  $('mediaCtl').hidden = !(pm === 'media' && liveMedia && (liveMedia.type === 'video' || isOnline(liveMedia) || cv));
  $('mPlay').hidden = !!cv; $('mBack').hidden = $('mFwd').hidden = !cv;
  $('mRestart').textContent = cv ? 'Start over' : 'Restart';
  if (pm === 'media' && liveMedia) { $('mediaName').textContent = liveMedia.name; $('mPlay').textContent = liveMedia.state === 'play' ? 'Pause' : 'Play'; }
  drawPlayBar();
  // the OBS lower third: lyrics only, with its own look
  const obs = cfg.obsStyle || {};
  const obsOn = !!sl && !sl.doc && !stopped && (pm === 'lyrics' || (obs.keepOnBlack !== false && (pm === 'black' || pm === 'logo')));
  const broadcast = { on: obsOn, lines: sl ? sl.lines : [], bible: sl && sl.bible, slide: sl && sl.slide, message: qmsg && qmsg.obs ? qmsg : null, style: obs };
  if (vs) Object.assign(broadcast, { on: true, lines: vs.lines || [], bible: vs.bible, slide: null });
  drawObsMini(!vs && wordsObs && wordsObs.key === obsKey() ? wordsObs.broadcast : broadcast);
  if (!practice) window.gh.show({ projector, stage, broadcast, position: { songId: liveSong && liveSong.id, title: liveSong && liveSong.title, idx: liveIdx, label: sl && sl.label, serviceId } });
  drawNext();
  drawChips();
  publishRemote(projector, pm);
}
// what phones see: the open item, its parts, the set list, and what is on the screen
let lastPub = null;
function publishRemote(projector, pm) {
  if (projector) lastPub = [projector, pm]; else if (lastPub) [projector, pm] = lastPub; else return;
  const it = liveSong || song;
  const list = setEntries();
  const idx = it && it === liveSong ? liveIdx : -1;
  const nx = nextSongPreview();
  window.gh.remoteState({
    mode: pm, media: liveMedia && liveMedia.name,
    live: liveSlides[liveIdx] && pm === 'lyrics' ? { lines: projector.doc ? [`${liveSong.title} · ${liveSlides[liveIdx].label}`] : projector.bible ? [projector.bible.ref, projector.bible.a.text] : projector.slide ? [projector.slide.heading, ...(projector.slide.details || [])] : projector.lines } : null,
    item: it ? { key: it.id, title: it.title, sub: it.kind ? it.sub : [it.artist, keyFor(it) && 'Key ' + keyFor(it)].filter(Boolean).join(' · '), slides: (it === liveSong ? liveSlides : slides).map((x) => ({ label: x.label, rows: x.rows })) } : null,
    liveIdx: idx, next: nx ? nx.label.replace(/^Next: /, '') : '',
    set: list.map((e) => ({ key: e.key, kind: e.kind, title: entryTitle(e), tag: e.kind === 'song' ? keyFor(byId(e.id)) : e.kind === 'bible' ? 'Bible' : e.kind === 'doc' ? 'File' : 'Slide' })),
    message: qmsg,
    // for the full phone remote: the item open on GH Show (it may not be live yet), and everything on the screens
    open: song ? { key: song.id, title: song.title || song.ref || '', kind: song.kind || 'song', isLive: song === liveSong, sub: song.kind ? song.sub || '' : [song.artist, keyFor(song) && 'Key ' + keyFor(song)].filter(Boolean).join(' · '),
      slides: slides.map((x) => ({ label: x.label, part: x.part, color: x.bible ? '#9db7ff' : x.slide ? '#8be3b1' : x.doc ? '#e0a6ff' : S.partColor(x.part || ''), text: x.blank ? '(blank)' : x.bible ? x.bible.a.text.slice(0, 90) : x.slide ? x.slide.heading || '' : x.doc ? `Page ${x.doc.n}` : (x.lines || []).slice(0, 2).join(' / '), skip: !!x.skip })) } : null,
    liveTitle: liveSong ? liveSong.title || liveSong.ref || '' : '', liveLabel: liveSlides[liveIdx] ? liveSlides[liveIdx].label : '',
    openLiveIdx: song && song === liveSong ? liveIdx : -1,
    stopped, canResume: !!(stopped && resumeState),
    liveMedia: liveMedia && !liveMedia.stopScreen ? { id: liveMedia.id, name: liveMedia.name, type: liveMedia.type, state: liveMedia.state } : null,
    cue: cue ? { id: cue.id, name: cue.name, type: cue.type } : null,
    bg: (cfg.background && cfg.background.type !== 'none') ? (cfg.background.media || ('bi:' + (cfg.background.file || ''))) : '',
    screens: { projector: !(cfg.outputsOff || {}).projector, stage: !(cfg.outputsOff || {}).stage },
    serviceName: (currentService() || {}).name || '', serviceDate: (currentService() || {}).date || '',
    note: remoteNote,
  });
  publishCatalog();
}
// songs, media and backgrounds for the phone remote; only sent when they change
let catalogSig = '', remoteNote = null;
// a short message for the phone that sent a command (it shows as a pop-up there)
function tellPhone(t) { remoteNote = { t: String(t).slice(0, 200), at: Date.now() }; publishRemote(); }
function publishCatalog() {
  if (!outline && !publishCatalog.loading) { publishCatalog.loading = true; window.gh.invoke('bible-outline').then((o) => { outline = o; catalogSig = ''; publishCatalog(); }).catch(() => {}); }
  const songsList = allSongs().map((s) => ({ id: s.id, t: s.title, a: s.artist || '', k: s.key || '' })).sort((a, b) => a.t.localeCompare(b.t));
  const mediaList = [...mediaLib.items, ...builtInMedia()].filter((x) => x.type !== 'doc').map((x) => ({ id: x.id, name: x.name, type: x.type, folder: x.folder || '', url: x.type === 'image' || x.type === 'youtube' ? x.url : '' }));
  const sig = songsList.length + ':' + mediaList.length + ':' + (lib.syncedAt || 0) + ':' + mediaList.map((x) => x.id).join(',').length + ':' + (outline ? outline.length : 0);
  if (sig === catalogSig) return; catalogSig = sig;
  window.gh.remoteCatalog({ songs: songsList, media: mediaList, folders: ['Built-in', ...mediaLib.folders], books: (outline || []).map((b) => ({ en: b.en, tl: b.tl, ch: b.ch })) });
}
function entryTitle(e) { return e.kind === 'song' ? (byId(e.id) || {}).title : e.kind === 'bible' ? e.ref : e.kind === 'doc' ? (docById(e.id) || {}).name : (slideById(e.id) || {}).title; }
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
  // the live preview plays a background video too, so it can follow pause and the seek bar
  const pb = el.querySelector('.pvbg'), bk = bg && bg.type === 'video' && el.id === 'pvLive' ? 'bg:' + bg.url : '';
  const bv = pb.querySelector('video.pvbgv');
  if (!bk) { if (bv) bv.remove(); }
  else if (!bv || bv.dataset.k !== bk) pb.innerHTML = `<video class="pvbgv" data-k="${esc(bk)}" src="${bg.url}" muted autoplay loop playsinline></video>`;
  if (bg && bg.type === 'image') el.querySelector('.pvbg').style.backgroundImage = `url("${bg.url}")`;
  const t = el.querySelector('.pvtext');
  t.classList.toggle('logo', p.mode === 'logo' || p.mode === 'media' || (p.mode === 'lyrics' && !!p.doc));
  if (p.mode === 'logo') { const L = p.logo || logoObj(); t.innerHTML = L.type === 'video' ? `<video src="${L.url}" muted autoplay loop></video>` : `<img src="${L.url}" alt="">`; }
  else if (p.mode === 'media' && p.media && p.media.type === 'canva' && canvaThumb(p.media.id)) t.innerHTML = `<img class="pvdoc" src="${canvaThumb(p.media.id)}" alt="">`;
  else if (p.mode === 'media' && p.media && (p.media.type === 'canva' || !p.media.url)) t.innerHTML = `<span class="pvweb"><b>${p.media.type === 'canva' ? 'Canva' : p.media.type === 'facebook' ? 'Facebook' : 'Online'}</b><small>${esc(p.media.name || '')}</small></span>`;
  else if (p.mode === 'lyrics' && p.doc) t.innerHTML = `<img class="pvdoc" src="${p.doc.url}" alt="">`;
  else if (p.mode === 'media' && p.media && p.media.type === 'video') {
    // keep the same video element, so it follows the projector instead of starting over on every update
    const k = 'm:' + p.media.id + '|' + p.media.seq, v = t.querySelector('video.pvlive');
    if (!v || v.dataset.k !== k) t.innerHTML = `<video class="pvlive" data-k="${esc(k)}" src="${p.media.url}" muted autoplay loop style="width:100%;height:100%;object-fit:contain"></video>`;
  }
  else if (p.mode === 'media' && p.media) t.innerHTML = `<img src="${p.media.url}" alt="" style="max-width:100%;max-height:100%">`;
  else if (p.mode === 'lyrics' && p.bible) t.innerHTML = `<small>${esc(p.bible.ref)}</small>` + [p.bible.a, p.bible.b].filter(Boolean).map((x) => `<span class="pvv">${esc(x.text)} <i>${esc(x.abbr)}</i></span>`).join('');
  else if (p.mode === 'lyrics' && p.slide) t.innerHTML = `<b class="pvh">${esc(p.slide.heading || '')}</b>` + (p.slide.details || []).map((l) => `<span>${esc(l)}</span>`).join('');
  else t.innerHTML = p.mode === 'lyrics' ? (p.lines || []).map((l) => `<span>${esc(l)}</span>`).join('') : '';
  t.classList.toggle('bible', !!(p.mode === 'lyrics' && p.bible));
}
// the words of a live Canva page or PowerPoint slide are read by the main process, which tells the small preview here
let wordsObs = null;
function obsKey() {
  if (mode === 'media') return liveMedia && liveMedia.type === 'canva' ? liveMedia.seq : null;
  const d = mode === 'lyrics' && liveSlides[liveIdx] && liveSlides[liveIdx].doc;
  return d && d.ppt ? `ppt:${d.ppt}:${d.n}` : null;
}
window.gh.on('obs-preview', (p) => { wordsObs = p; if (p.key === obsKey() && !over) drawObsMini(p.broadcast); });
window.gh.on('ppt-error', (e) => toast(`PowerPoint: ${e} The still picture is showing instead.`, 9000));
// the OBS lower third, small, beside Next (same look as the OBS link)
function drawObsMini(p) {
  const st = { ...OB_DEF, ...(p.style || {}) }, band = $('pvObsBand'), box = $('pvObs');
  const H = box.clientHeight || 90, px = Math.max(5, (st.px / 1080) * H);
  let html = '';
  if (p.on) {
    if (p.bible) html = (st.showRef === false ? '' : `<span style="font-size:.6em;color:#ffd39c">${esc(p.bible.ref)}</span>`) + `<span>${esc(p.bible.a.text)}</span>`;
    else if (p.slide) html = st.showSlides === false ? '' : `<span>${esc(p.slide.heading || '')}</span>`;
    else html = (p.lines || []).map((l) => `<span>${esc(l)}</span>`).join('');
  }
  band.innerHTML = html;
  const hex = (h, a) => { const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(h || ''); return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : `rgba(8,10,14,${a})`; };
  const a = (st.bandOpacity == null ? 72 : st.bandOpacity) / 100, top = st.pos === 'Top', m = (st.margin == null ? 5 : st.margin) + '%';
  Object.assign(band.style, {
    fontSize: px + 'px', fontFamily: `"${st.font}", Inter, sans-serif`, fontWeight: { Regular: 500, Bold: 700, Extra: 900 }[st.weight] || 700,
    color: st.color, textTransform: st.caps ? 'uppercase' : 'none',
    background: st.band === 'None' ? 'transparent' : st.band === 'Fade' ? `linear-gradient(to ${top ? 'bottom' : 'top'}, ${hex(st.bandColor, a)}, ${hex(st.bandColor, 0)})` : hex(st.bandColor, a),
    left: st.full || st.band === 'Fade' ? '0' : '4%', right: st.full || st.band === 'Fade' ? '0' : '4%',
    top: top ? (st.full || st.band === 'Fade' ? '0' : m) : 'auto', bottom: top ? 'auto' : (st.full || st.band === 'Fade' ? '0' : m),
    alignItems: { Left: 'flex-start', Center: 'center', Right: 'flex-end' }[st.align] || 'center', textAlign: (st.align || 'Center').toLowerCase(),
    textShadow: st.band === 'None' || st.band === 'Fade' ? '0 1px 2px rgba(0,0,0,.9)' : 'none',
  });
  $('pvObsMsg').textContent = p.message ? `${p.message.icon || ''} ${p.message.text}`.trim() : '';
}
function drawNext() {
  const nx = liveSlides[liveIdx + 1];
  const p = { mode: 'lyrics', lines: nx ? nx.lines : [], bible: nx && nx.bible, slide: nx && nx.slide, doc: nx && nx.doc, bg: bgObj(nx) };
  $('nextLabel').textContent = nx ? nx.label : (nextSongPreview() || { label: '—' }).label;
  drawPreview($('pvNext'), p);
}

/* ---------------- going live ---------------- */

function goLive(i, fromSong) {
  const src = fromSong || song;
  if (!src) return;
  if (src.kind === 'canva') { canvaGo(i); return; }
  const changed = src !== liveSong || mode === 'media';
  if (src !== liveSong) { liveSong = src; liveSlides = fromSong ? songSlides(src) : slides; }
  if (i < 0 || i >= liveSlides.length) return;
  over = null;
  liveIdx = i;
  if (loop) endLoop(true);
  if (mode === 'media') { mode = 'lyrics'; liveMedia = null; drawMedia(); }
  if (stopped) { stopped = false; resumeState = null; mode = 'lyrics'; syncModeButtons(); }
  if (mode === 'clear') mode = 'lyrics';
  send(); drawCards(); drawSet(); if (changed) drawQueue();
  const b = liveSlides[i] && liveSlides[i].bible;
  if (b && !practice) [b.a, b.b].forEach((x) => { if (x && x.fums) window.gh.invoke('bible-shown', { fums: x.fums }); });
}
function next() {
  if (over) { stepOver(1); return; }
  if (stopped) { toast('Presenting is stopped. Click a part, or a song part key, to start again.'); return; }
  if (mode === 'media' && liveMedia && liveMedia.type === 'canva') { canvaStep(1); return; }
  if (mode === 'media') { toast('A picture or video is live. Press Esc to clear it, or click a part.'); return; }
  if (loop) { toast('The countdown is running. Click a part, or press Stop countdown, to end it.'); return; }
  if (stopped) { toast('Presenting is stopped. Click a part, or a song part key, to start again.'); return; }
  if (song && song.kind === 'canva') return canvaGo(0);
  if (song && song !== liveSong) return goLive(Math.max(0, slides.findIndex((x) => !x.skip)));
  if (!liveSong) { if (song) goLive(0); return; }
  if (mode === 'clear') { mode = 'lyrics'; send(); return; }
  if (pptLive()) return pptStep(1);
  const ni = nextIdx(liveIdx, 1);
  if (ni < liveSlides.length) goLive(ni);
  else nextSong();
}
function prev() {
  if (stopped) return;
  if (over) { stepOver(-1); return; }
  if (mode === 'media' && liveMedia && liveMedia.type === 'canva') { canvaStep(-1); return; }
  if (!liveSong) { if (song) goLive(0); return; }
  if (pptLive()) return pptStep(-1);
  const pi = nextIdx(liveIdx, -1);
  if (pi >= 0) goLive(pi);
  else nextSong(-1, true);   // from the first part, back to the end of the previous song
}
// a PowerPoint playing on the projector takes Next and Back itself, until it runs out of slides
const pptLive = () => !stopped && mode === 'lyrics' && !!(liveSlides[liveIdx] && liveSlides[liveIdx].doc && liveSlides[liveIdx].doc.ppt);
let pptBusy = false;
async function pptStep(d) {
  if (pptBusy) return;
  pptBusy = true;
  try {
    const r = practice ? null : await window.gh.invoke('ppt-step', { dir: d });
    if (!pptLive()) return;
    if (r && r.n && !r.end) { if (liveIdx !== r.n - 1) goLive(r.n - 1, liveSong); return; }
    const i = nextIdx(liveIdx, d);
    if (i >= 0 && i < liveSlides.length) goLive(i, liveSong); else await (d > 0 ? nextSong() : nextSong(-1, true));
  } finally { pptBusy = false; }
}
// the set-list item we are on: the live one if it is in this set list, otherwise the one open
function setPos(list) {
  const at = (x) => (x ? list.findIndex((e) => e.key === x.id) : -1);
  const li = at(liveSong);
  return li >= 0 ? li : at(song);
}
async function nextSong(delta = 1, toEnd = false) {
  const list = setEntries();
  if (!list.length) { toast('This service has no songs yet. Pick a service in the Set list tab.'); return; }
  const i = setPos(list);
  const n = i < 0 ? list[delta > 0 ? 0 : list.length - 1] : list[i + delta];
  if (!n) { toast(delta > 0 ? 'That was the last item in the set list.' : 'This is the first item in the set list.'); return; }
  if (stopped) { stopped = false; resumeState = null; }
  await openEntry(n);
  goLive(toEnd ? Math.max(0, slides.length - 1) : 0);
  drawSet();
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
}
// end of worship: words fade out, nothing is live, Space won't start the next song by accident
function stopItem() {
  const id = cfg.stopMedia && cfg.stopMedia.id;
  return id ? [...builtInMedia(), ...mediaLib.items].find((x) => x.id === id && (x.type === 'image' || x.type === 'video')) : null;
}
let resumeState = null;   // what was on the screens before Stop presenting, for Resume
function stopPresenting() {
  if (stopped) return resumePresenting();
  // everything ends: words, videos, the countdown and messages
  resumeState = liveSong || (liveMedia && !liveMedia.stopScreen) ? { liveSong, liveSlides, liveIdx, mode: mode === 'black' || mode === 'logo' ? 'lyrics' : mode, liveMedia: liveMedia && !liveMedia.stopScreen ? { ...liveMedia, state: 'pause', ...(mode === 'media' && vNow() ? { seek: { t: vNow().cur, n: ++seekN } } : {}) } : null } : null;
  liveSong = null; liveSlides = []; liveIdx = -1;
  stopped = true;
  if (loop) endLoop(true);
  clearTimeout(qmTimer); qmsg = null; $('btnQuick').classList.remove('on');
  stageMessage = ''; if ($('stageMsg')) $('stageMsg').value = ''; if ($('btnMsgClear')) $('btnMsgClear').hidden = true;
  if (cue) setCue(null);
  liveMedia = null;
  const want = cfg.stopShows || 'logo', item = want === 'media' ? stopItem() : null;
  if (item) {
    mode = 'media';
    liveMedia = { id: item.id, name: item.name, type: item.type, url: item.url, start: 'loop', state: 'play', loop: true, muted: !cfg.stopSound, stopScreen: true, seq: ++mediaSeq };
  } else mode = want === 'black' ? 'black' : want === 'logo' || want === 'media' ? 'logo' : 'clear';
  drawMedia();
  beforeBlack = beforeLogo = 'clear';
  syncModeButtons(); send(); drawCards(); drawSet();
  toast(resumeState ? 'Stopped presenting. Press Resume to bring it back.' : 'Stopped presenting.');
}
// bring back exactly what was showing before Stop presenting (a video comes back paused)
function resumePresenting() {
  const r = resumeState; stopped = false;
  if (r) {
    liveSong = r.liveSong; liveSlides = r.liveSlides; liveIdx = r.liveIdx;
    liveMedia = r.liveMedia ? { ...r.liveMedia, seq: ++mediaSeq } : null;
    mode = r.mode === 'media' && !liveMedia ? 'lyrics' : r.mode;
    if (liveSong && song !== liveSong && liveSong.id) { const s = liveSong.kind ? liveSong : byId(liveSong.id); if (s) openSong(s); }
  } else { liveMedia = null; mode = 'clear'; }
  resumeState = null; drawMedia(); syncModeButtons(); send(); drawCards(); drawSet();
  toast(r ? 'Resumed.' : 'Nothing to resume. Click a part to start.');
}
function setMode(m) {
  if (m === 'clear' && endOver()) return;   // Esc: back to the presentation
  if (m === 'black') { if (mode === 'black') mode = beforeBlack; else { beforeBlack = mode; mode = 'black'; } }
  else if (m === 'logo') { if (mode === 'logo') mode = beforeLogo; else { beforeLogo = mode === 'black' ? 'lyrics' : mode; mode = 'logo'; } }
  else if (m === 'clear') { if (mode === 'media') { liveMedia = null; mode = 'clear'; drawMedia(); } else mode = mode === 'clear' ? 'lyrics' : 'clear'; }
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
  slides = s.kind ? s.slides : songSlides(s);
  if (liveSong && liveSong.id === s.id) { liveSong = s; liveSlides = slides; }
  $('songTitle').textContent = s.title;
  const k = keyFor(s);
  $('songSub').textContent = s.kind ? s.sub || '' : [s.artist, k && 'Key ' + k].filter(Boolean).join(' · ');
  $('itemAdd').hidden = !s.kind || !s.entry || setEntries().some((e) => e.key === s.id);
  ['cvGo', 'cvRestart', 'cvEdit', 'cvRefresh'].forEach((id) => { $(id).hidden = s.kind !== 'canva'; });
  drawTplPick(); drawArrBar();
  if (selIdx >= slides.length) selIdx = -1;
  drawCards(); drawSet(); drawNext();
  publishRemote();   // phones see the newly opened item
}
// "Template" above a song: one click gives every slide of the song that look
function drawTplPick() {
  const ok = song && !song.kind, isBib = !!(song && song.kind === 'bible');
  $('songEditBtn').hidden = !ok;
  $('tplPickRow').hidden = $('tplEdit').hidden = !(ok || isBib);
  $('tplPickRow').title = isBib ? 'Template for all Bible verses' : 'Template for this song';
  $('tplPick').setAttribute('aria-label', isBib ? 'Template for all Bible verses' : 'Template for this song');
  $('tplEdit').title = isBib ? 'Change the font size and look of all Bible verses' : 'Change the look of this song';
  if (ok) $('songEditBtn').textContent = lib.songEdits && lib.songEdits[song.id] ? 'Edit song… (changed on this PC)' : 'Edit song…';
  if (!ok && !isBib) return;
  const own = isBib ? (isDefaultBible(cfg.bibleStyle) ? null : cfg.bibleStyle) : (cfg.songStyles || {})[song.id];
  const cur = !own ? '' : own.ref ? own.ref : '__own';
  const opt = (v, l) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
  $('tplPick').innerHTML = (isBib ? opt('', 'Default Bible look') + (own && !own.ref ? opt('__own', 'Own Bible look') : '')
    : opt('', 'Default (all songs)') + (own && !own.ref ? opt('__own', 'Own look for this song') : ''))
    + ((cfg.myTemplates || []).length ? `<optgroup label="My templates">${cfg.myTemplates.map((t) => opt(t.name, t.name)).join('')}</optgroup>` : '')
    + `<optgroup label="Built in">${STYLE_TPLS.map((t) => opt(t[0], t[0])).join('')}</optgroup>`;
}
$('tplPick').onchange = async () => {
  const v = $('tplPick').value; if (v === '__own') return;
  if (song && song.kind === 'bible') {
    cfg = await window.gh.invoke('set-config', { bibleStyle: v ? { ref: v } : { ...BIBLE_DEFAULT } });
    drawTplPick(); send(); toast(v ? `Bible verses now use ${v}.` : 'Bible verses use the default look.');
    return;
  }
  const ss = { ...(cfg.songStyles || {}) };
  if (v) ss[song.id] = { ref: v }; else delete ss[song.id];
  cfg = await window.gh.invoke('set-config', { songStyles: ss });
  drawTplPick(); send(); toast(v ? `"${song.title}" now uses ${v}.` : `"${song.title}" uses the default look.`);
};
$('tplEdit').onclick = () => openStyle(song && song.kind === 'bible' ? 'bible' : true);

/* ---------------- edit a song (words, slides) ---------------- */
let seSong = null;
// the full text (with chords) behind the editor, even while chords are hidden
let seBase = '';
const seFull = () => ($('seChords').checked ? $('seText').value : S.mergeLyrics(seBase, $('seText').value));
function seDraw() {
  const max = +$('seMax').value || 4;
  let sl = [];
  try { sl = S.buildSlides({ key: $('seKey').value, text: seFull() }, { maxLines: max }); } catch (e) { /* half-typed */ }
  $('seCount').textContent = `${sl.length} slide${sl.length === 1 ? '' : 's'}`;
  $('sePrev').innerHTML = sl.map((x) => `<div class="c${x.lines.some((l) => l.length > 48) ? ' long' : ''}" style="--c:${S.partColor(x.part)}"><b>${esc(x.label)}</b>${x.lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>`).join('') || '<p class="muted small">No words yet.</p>';
}
function openSongEd() {
  if (!song || song.kind) return;
  seSong = song;
  $('seTitle').value = song.title || ''; $('seArtist').value = song.artist || ''; $('seKey').value = song.key || '';
  $('seText').value = song.text || ''; seBase = song.text || ''; $('seChords').checked = cfg.editChords !== false;
  if (!$('seChords').checked) $('seText').value = S.lyricsOnly(seBase);
  $('seMax').value = String(cfg.maxLines || 3);
  const local = String(song.id).startsWith('local-');
  const sb = !local && canEditSB();
  $('seWhere').innerHTML = local ? 'This song is on this computer only.'
    : sb ? 'Saved to GH Song Book, so the band sees the change in the Song Book app too.'
    : 'Saved on this computer only (only Leaders and Admins can change GH Song Book). ' + (lib.songEdits && lib.songEdits[song.id] ? '<a href="#" id="seRevert">Go back to the GH Song Book version</a>' : '');
  $('seErr').textContent = ''; $('seFindBox').hidden = true; $('seGrabbed').hidden = true;
  seDraw(); $('songEd').showModal(); $('seText').focus(); $('seText').setSelectionRange(0, 0); $('seText').scrollTop = 0;
}
$('songEditBtn').onclick = openSongEd;
$('seText').oninput = seDraw; $('seKey').oninput = seDraw;
// Alt+Enter (like FreeShow): split the slide where the cursor is
function altEnterSplit(el) {
  const r = S.splitAt(el.value, el.selectionStart);
  el.value = r.text; el.setSelectionRange(r.pos, r.pos); el.focus();
}
$('seText').addEventListener('keydown', (e) => { if (e.altKey && e.key === 'Enter') { e.preventDefault(); altEnterSplit($('seText')); seDraw(); } });
$('seChords').onchange = async () => {
  if ($('seChords').checked) $('seText').value = S.mergeLyrics(seBase, $('seText').value);
  else { seBase = $('seText').value; $('seText').value = S.lyricsOnly(seBase); }
  $('seSplit').title = 'Start a new slide at the cursor';
  cfg = await window.gh.invoke('set-config', { editChords: $('seChords').checked }); seDraw();
};
// lines per slide (Settings and Edit song): rebuild the open and live songs
async function setMaxLines(n) {
  cfg = await window.gh.invoke('set-config', { maxLines: n });
  if (song && !song.kind) { const keepLive = liveSong && liveSong.id === song.id; openSong(song); if (keepLive) { liveSong = null; goLive(Math.min(liveIdx, slides.length - 1)); } }
  if ($('seMax')) $('seMax').value = String(n); if ($('maxLinesSet')) $('maxLinesSet').value = String(n);
}
$('seMax').onchange = async () => { await setMaxLines(+$('seMax').value); seDraw(); };
$('maxLinesSet').onchange = () => setMaxLines(+$('maxLinesSet').value);
function seInsert(txt) {
  const t = $('seText'), a = t.selectionStart, b = t.selectionEnd, v = t.value;
  // put the cut at the start of the current line
  let ls = v.lastIndexOf('\n', a - 1) + 1;
  // keep a chord line with the words under it
  const pe = ls - 1, ps = v.lastIndexOf('\n', pe - 1) + 1;
  if (ls > 0 && $('seChords').checked && S.isChordLine(v.slice(ps, pe)) && v.slice(ps, pe).trim()) ls = ps;
  t.value = v.slice(0, ls) + txt + v.slice(ls); const p = ls + txt.length;
  t.setSelectionRange(p, p); t.focus(); seDraw();
}
$('seSplit').onclick = () => seInsert('\n');
$('seSection').onclick = () => { const n = (prompt('Section name (for example Verse 2, Chorus, Bridge, Tag):', 'Chorus') || '').trim(); if (n) seInsert(`\n[${n}]\n`); };
$('seCancel').onclick = () => $('songEd').close();
$('noChordsOnly').onchange = drawSongs;
const findChords = (site) => window.gh.invoke('find-chords', { title: $('seTitle').value, artist: $('seArtist').value, site });
$('seFind').onclick = async () => { await window.gh.invoke('chords-open', { title: $('seTitle').value, artist: $('seArtist').value }); $('seFindBox').hidden = false; };
$('seFindClose').onclick = () => { window.gh.invoke('chords-close'); $('seFindBox').hidden = true; };
window.gh.on('chords-closed', () => { $('seFindBox').hidden = true; });
// put a whole chord sheet into the song the way GH Show and GH Song Book expect it
function applySheet(raw, sourceNote) {
  const r = S.smartChordSheet(raw);
  if (!r.text.trim()) { toast('No chords found there. Open the song page (not the search list), or select the chords first.'); return; }
  const had = $('seText').value.trim();
  if (!$('seChords').checked) { $('seChords').checked = true; $('seChords').onchange(); }
  const replace = !had || confirm('Replace this song\'s words and chords with the chord sheet?\n\nCancel keeps what is here and adds the sheet at the end, so you can compare.');
  $('seText').value = replace ? r.text : had + '\n\n' + r.text;
  // the chords are now written in the sheet's key, so the song's key follows it
  if (r.key && (replace || !$('seKey').value.trim())) $('seKey').value = r.key;
  seDraw();
  $('seGrabbed').hidden = false;
  $('seGrabbed').innerHTML = `<span class="muted small">✓ ${r.parts} part${r.parts === 1 ? '' : 's'}${r.repeats ? `, ${r.repeats} repeat${r.repeats === 1 ? '' : 's'} put in the song order` : ''}${r.key ? ` · key ${esc(r.key)}` : ''}${r.capo ? ` · <b>capo ${esc(r.capo)}</b> on the sheet` : ''}${sourceNote ? ` · from ${esc(sourceNote)}` : ''}. Check the slides on the right, then Save.</span>`;
}
$('seGrab').onclick = async () => {
  try {
    const r = await window.gh.invoke('chords-grab');
    if (!r.text) { toast('Nothing to take yet. Open the song page in the Find chords window, or select the chords there.'); return; }
    applySheet(r.text, (r.title || '').replace(/\s*@\s*Ultimate-Guitar.*$/i, '').slice(0, 60));
  } catch (e) { toast(errText(e)); }
};
$('seFindBox').onclick = (e) => { const a = e.target.closest('[data-site]'); if (a) { e.preventDefault(); findChords(a.dataset.site); } };
// a chord sheet pasted from a website is turned into the Song Book format (chords above the words)
$('seText').addEventListener('paste', (e) => {
  const t = (e.clipboardData || {}).getData ? e.clipboardData.getData('text/plain') : '';
  if (!t || t.split('\n').length < 2) return;
  // a whole sheet (several parts) is tidied like the Find chords button; a few lines are just lined up
  if ((t.match(/^\s*\[?\s*(verse|chorus|bridge|pre[\s-]*chorus|intro|tag|outro)/gim) || []).length >= 2) { e.preventDefault(); applySheet(t, 'pasted'); return; }
  const conv = S.fromChordSheet(t);
  if (!$('seChords').checked) { $('seChords').checked = true; $('seChords').onchange(); }
  e.preventDefault();
  const el = $('seText'), a = el.selectionStart, b = el.selectionEnd;
  el.value = el.value.slice(0, a) + conv + el.value.slice(b); el.setSelectionRange(a + conv.length, a + conv.length); seDraw();
  toast('Pasted. Check the parts on the right, then Save.');
});
$('songEd').addEventListener('click', async (e) => {
  if (e.target.id !== 'seRevert') return; e.preventDefault();
  if (!confirm('Throw away the changes made on this computer and use the GH Song Book version?')) return;
  lib = await window.gh.invoke('song-revert', seSong.id); $('songEd').close(); afterSongEdit(seSong.id); toast('Back to the GH Song Book version.');
});
function afterSongEdit(id) {
  const s = byId(id); if (!s) return;
  if (liveSong && liveSong.id === id) { liveSong = s; liveSlides = songSlides(s); liveIdx = Math.min(liveIdx, liveSlides.length - 1); }
  openSong(s); drawSet(); drawSongs(); send();
}
$('seSave').onclick = async () => {
  const s = { ...seSong, title: $('seTitle').value.trim() || 'Untitled', artist: $('seArtist').value.trim(), key: $('seKey').value.trim(), text: seFull().replace(/\s+$/, '') + '\n' };
  const local = String(s.id).startsWith('local-');
  $('seErr').textContent = 'Saving…'; $('seSave').disabled = true;
  try {
    lib = await window.gh.invoke('song-save', { song: s, where: !local && canEditSB() ? 'songbook' : 'local' });
    $('songEd').close(); afterSongEdit(s.id); toast(!local && canEditSB() ? 'Song saved to GH Song Book.' : 'Song saved on this computer.');
  } catch (e) { $('seErr').textContent = errText(e); }
  $('seSave').disabled = false;
};
function drawCards() {
  const host = $('cards');
  if (!song) { host.innerHTML = '<div class="empty">Pick a song from the set list or the Songs tab.</div>'; return; }
  if (song.kind === 'canva') {
    const live = canvaLive(song.media);
    $('cvGo').textContent = live ? '↺ Start over' : '▶ Go live'; $('cvRestart').hidden = true;
    if (!slides.length) {
      const j = canvaJob[song.media.id];
      host.innerHTML = `<div class="empty">${j && j.error ? `Couldn't get the pages of this design: ${esc(j.error)}<br><button class="link" data-cvretry>Try again</button><br>You can still press ▶ Go live, then Space or Next part.` : `Getting the pages of this design${j && j.page ? `: page ${j.page}` : ''}… This needs internet and takes a few seconds a page.<br>You can press ▶ Go live already.`}</div>`;
      return;
    }
    host.innerHTML = slides.map((s, i) => {
      const on = live && i === canvaPos, nx = live ? i === canvaPos + 1 : false;
      return `<button class="card${on ? ' live' : nx ? ' next' : ''}" data-i="${i}" title="Show page ${i + 1} on the projector"><span class="h"><span class="dot" style="background:#7d2ae8"></span><b>${esc(s.label)}</b>${on ? '<span class="badge live">LIVE</span>' : nx ? '<span class="badge next">NEXT</span>' : ''}</span><span class="txt"><img class="docth" src="${s.canva.url}" alt="" loading="lazy"></span></button>`;
    }).join('');
    const lc = host.querySelector('.card.live'); if (lc) lc.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (!slides.length) { host.innerHTML = `<div class="empty">${song.kind === 'slide' ? 'This slide is empty. Edit it in the Slides tab.' : song.kind === 'doc' ? 'This file has no pages.' : 'This song has no words yet. Add them in GH Song Book.'}</div>`; return; }
  const isLive = liveSong === song;
  host.innerHTML = slides.map((s, i) => {
    const nxi = isLive ? (() => { let k = liveIdx + 1; while (k < slides.length && slides[k].skip) k++; return k; })() : slides.findIndex((x) => !x.skip);
    const live = isLive && i === liveIdx, nx = i === nxi;
    return `<button class="card${live ? ' live' : nx ? ' next' : ''}${s.skip ? ' skipped' : ''}${s.blank ? ' blank' : ''}${i === selIdx ? ' sel' : ''}" data-i="${i}"${arranging && !song.kind ? ' draggable="true"' : ''}>
      <span class="h"><span class="dot" style="background:${s.bible ? '#9db7ff' : s.slide ? '#8be3b1' : s.doc ? '#e0a6ff' : S.partColor(s.part)}"></span><b>${esc(s.label)}</b>
      ${s.key ? `<span class="key" title="Shortcut key">${esc(s.key)}</span>` : ''}
      ${s.skip ? '<span class="badge skip">SKIP</span>' : live ? '<span class="badge live">LIVE</span>' : nx ? '<span class="badge next">NEXT</span>' : ''}</span>
      <span class="txt">${s.blank ? '<i class="muted">Blank slide (instrumental, prayer…)</i>' : s.doc ? `<img class="docth" src="${s.doc.url}" alt="" loading="lazy">` : s.bible ? [s.bible.a, s.bible.b].filter(Boolean).map((x) => `<span class="vv"><i>${esc(x.abbr)}</i> ${esc(x.text)}</span>`).join('') : s.slide ? `<b>${esc(s.slide.heading || '')}</b>\n${esc((s.slide.details || []).join('\n'))}` : esc(s.lines.join('\n'))}</span></button>`;
  }).join('');
  const lc = host.querySelector('.card.live');
  if (lc) lc.scrollIntoView({ block: 'nearest' });
}
function drawServices() {
  const list = allServices().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const sel = $('service');
  if (!list.length) { sel.innerHTML = '<option value="">No services yet</option>'; serviceId = ''; return; }
  if (!list.some((s) => s.id === serviceId)) {
    const up = list.find((s) => String(s.date) >= today());
    serviceId = (up || list[list.length - 1]).id;
  }
  sel.innerHTML = list.map((s) => `<option value="${esc(s.id)}"${s.id === serviceId ? ' selected' : ''}>${esc(s.date)} · ${esc(s.name || 'Service')}${s.local ? ' (this PC)' : ''}</option>`).join('');
  drawQueue();
}
let setEditing = false;
function drawSet() {
  const list = setEntries();
  const sv = currentService();
  $('setEmpty').hidden = !!list.length;
  $('setEdit').hidden = !list.length && !(svx().hidden || []).length;
  $('setEdit').textContent = setEditing ? '✓ Done' : '✎ Edit list';
  $('setEdit').classList.toggle('on', setEditing);
  $('setCount').textContent = list.length ? `${list.length} item${list.length === 1 ? '' : 's'}` : '';
  $('setEditNote').hidden = !setEditing;
  if (setEditing) $('setEditNote').textContent = !sv || sv.local ? 'Use ↑ ↓ to change the order and × to take an item out.'
    : canEditSB() ? 'Use ↑ ↓ to change the order and × to take an item out. Songs from GH Song Book change there too, so the band sees it.'
    : "Use ↑ ↓ to change the order and × to take an item out. GH Song Book's songs are only hidden on this computer, because changing the service needs a leader's sign-in.";
  const hid = (svx().hidden || []).length;
  $('setUnhide').hidden = !hid; $('setUnhide').textContent = `Show ${hid} hidden song${hid === 1 ? '' : 's'}`;
  $('setList').classList.toggle('editing', setEditing);
  $('setList').innerHTML = list.map((e, i) => {
    const cur = (liveSong && liveSong.id === e.key) || (!liveSong && song && song.id === e.key);
    let title = '', sub = '', tag = '';
    if (e.kind === 'song') { const s = byId(e.id); title = s.title; sub = s.artist || ''; tag = keyFor(s); }
    else if (e.kind === 'bible') { title = e.ref; sub = [e.a, e.b].filter(Boolean).join(' · '); tag = 'Bible'; }
    else if (e.kind === 'doc') { const d = docItem(docById(e.id)); title = d.title; sub = d.sub; tag = 'File'; }
    else { const sl = slideById(e.id); title = sl.title; sub = `${sl.pages.length} page${sl.pages.length === 1 ? '' : 's'}`; tag = 'Slide'; }
    const tools = setEditing ? `<span class="etools"><button data-mv="-1" data-k="${esc(e.key)}" title="Move up" aria-label="Move ${esc(title)} up"${i === 0 ? ' disabled' : ''}>↑</button><button data-mv="1" data-k="${esc(e.key)}" title="Move down" aria-label="Move ${esc(title)} down"${i === list.length - 1 ? ' disabled' : ''}>↓</button><button class="rm" data-rmk="${esc(e.key)}" title="Take out of this service" aria-label="Remove ${esc(title)}">×</button></span>`
      : e.extraIndex !== undefined ? `<button class="rm" data-rmk="${esc(e.key)}" title="Remove from this service" aria-label="Remove ${esc(title)}">×</button>` : '';
    return `<li class="${cur && !setEditing ? 'cur' : ''} k-${e.kind}" data-key="${esc(e.key)}"><span class="n">${i + 1}</span><span class="t"><b>${esc(title)}${e.kind === 'song' && arrOf(e.id) ? ' <span class="arrtag" title="Arranged for this service">↕</span>' : ''}</b><small>${esc(sub)}</small></span>${tag && !setEditing ? `<span class="kchip">${esc(tag)}</span>` : ''}${tools}</li>`;
  }).join('');
}
// take one item out of the service: extras on this computer, GH Song Book songs there (leaders) or hidden here
async function removeFromSet(key) {
  const e = setEntries(true).find((x) => x.key === key); if (!e) return;
  const title = entryTitle(e) || 'this item';
  if (e.extraIndex !== undefined) { const list = extras().slice(); list.splice(e.extraIndex, 1); await saveExtras(list); drawSet(); toast(`Took "${title}" out of this service.`); return; }
  const sv = currentService(); if (!sv) return;
  if (sv.local || canEditSB()) {
    if (!sv.local && !confirm(`Take "${title}" out of this service in GH Song Book?\nThe band sees the change too. You can add it back from the Songs tab.`)) return;
    try { await saveService({ ...sv, ids: (sv.ids || []).filter((id) => id !== e.id) }); toast(`Took "${title}" out of this service${sv.local ? '' : ' in GH Song Book'}.`); return; }
    catch (err) { toast(errText(err) + ' Hidden on this computer instead.'); }
  }
  await saveSvx({ hidden: [...new Set([...(svx().hidden || []), key])] });
  drawSet(); if (sv.local || canEditSB()) return;
  toast(`Hid "${title}" on this computer. It is still in GH Song Book's service.`);
}
async function moveInSet(key, d) {
  const keys = setEntries().map((x) => x.key), i = keys.indexOf(key), j = i + d;
  if (i < 0 || j < 0 || j >= keys.length) return;
  [keys[i], keys[j]] = [keys[j], keys[i]];
  await saveSvx({ order: keys }); drawSet();
}
// when editing ends, GH Song Book gets the new song order too (leaders, or a service kept on this computer)
async function finishSetEdit() {
  const sv = currentService(); if (!sv || !(sv.local || canEditSB())) return;
  const shown = setEntries().filter((e) => e.fromSongBook).map((e) => e.id);
  const ids = [...shown, ...(sv.ids || []).filter((id) => !shown.includes(id))];
  if (ids.join() === (sv.ids || []).join()) return;
  try { await saveService({ ...sv, ids }); if (!sv.local) toast('New order saved to GH Song Book.'); } catch (err) { toast(errText(err) + ' The order is kept on this computer.'); }
}
function drawSongs() {
  const q = S.normTitle($('search').value);
  let list = allSongs();
  if (q) {
    const inTitle = list.filter((s) => S.normTitle(s.title + ' ' + s.artist).includes(q));
    const inWords = list.filter((s) => !inTitle.includes(s) && S.normTitle(s.text).includes(q));
    list = [...inTitle, ...inWords];
  } else list = [...list].sort((a, b) => a.title.localeCompare(b.title));
  if ($('noChordsOnly').checked) list = list.filter((s) => !S.hasChords(s.text));
  $('songCount').textContent = `${list.length} of ${allSongs().length} songs`;
  $('songList').innerHTML = list.slice(0, 250).map((s) => `<li data-id="${esc(s.id)}"><span class="t"><b>${esc(s.title)}${String(s.id).startsWith('local-') ? '<span class="local">this PC</span>' : ''}${S.hasChords(s.text) ? '' : '<span class="nochords" title="No chords yet: open it and use Edit song → Find chords">NO CHORDS</span>'}</b><small>${esc([s.artist, s.key && 'Key ' + s.key].filter(Boolean).join(' · '))}</small></span><button class="add" data-add="${esc(s.id)}" title="Add to this service" aria-label="Add ${esc(s.title)} to this service">+</button></li>`).join('');
}
/* the day's queue: the backgrounds, videos, Canva designs and files for this service, ready to cue */
const qKey = () => serviceId || 'day:' + today();
const queueIds = () => svx(qKey()).queue || [];
const anyMedia = (id) => (String(id).startsWith('bi:') ? builtInMedia() : mediaLib.items).find((x) => x.id === id);
const inQueue = (id) => queueIds().includes(id);
async function saveQueue(ids) { await saveSvx({ queue: ids, queueAt: Date.now() }, qKey()); drawQueue(); drawMedia(); drawFiles(); }
async function toggleQueue(id) {
  const x = anyMedia(id); if (!x) return;
  const on = inQueue(id);
  await saveQueue(on ? queueIds().filter((q) => q !== id) : [...queueIds(), id]);
  toast(on ? `Took "${x.name}" out of the queue.` : `"${x.name}" is in the queue.`);
}
const bgId = () => { const b = cfg.background; return !b || b.type === 'none' ? '' : b.media || 'bi:' + b.file; };
function bgName() { const b = cfg.background; if (!b || b.type === 'none') return 'None (black)'; const x = anyMedia(bgId()); return x ? x.name : 'None (black)'; }
async function setBackground(x) {
  const patch = !x ? { type: 'none' } : String(x.id).startsWith('bi:') ? { type: x.type, file: x.id.slice(3) } : { type: x.type, media: x.id };
  cfg = await window.gh.invoke('set-config', { background: patch });
  drawQueue(); drawMedia(); send();
  toast(x ? `Background: ${x.name}.` : 'No background: words on black.');
}
const KIND = { image: 'PHOTO', video: 'VIDEO', youtube: 'YOUTUBE', facebook: 'FACEBOOK', canva: 'CANVA', doc: 'FILE' };
function thumbHtml(x) {
  if (x.type === 'video') return `<video src="${x.url}" muted preload="metadata"></video>`;
  if (x.type === 'canva') return x.pages && x.pages.length ? `<img src="${x.pages[0].url}?${x.pagesAt || ''}" alt="" loading="lazy">` : '<span class="cvth">Canva</span>';
  if (x.type === 'facebook') return '<span class="fbth">f</span>';
  return x.url ? `<img src="${x.url}" alt="" loading="lazy">` : '';
}
function drawQueue() {
  const sv = currentService();
  $('qFor').textContent = sv ? `${sv.date} · ${sv.name || 'Service'}` : 'today';
  const items = queueIds().map(anyMedia).filter(Boolean), cur = bgId();
  $('queue').hidden = !items.length; $('qEmpty').hidden = !!items.length; $('qClear').hidden = !items.length;
  $('queue').innerHTML = items.map((x) => {
    const still = x.type === 'image' || x.type === 'video';
    const k = `doc|${x.id}`, dLive = x.type === 'doc' && mode !== 'media' && liveSong && liveSong.id === k, dOpen = x.type === 'doc' && song && song.id === k;
    return `<button class="qt${x.id === cur ? ' sel' : ''}${(cue && cue.id === x.id) || (dOpen && !dLive) ? ' cued' : ''}${(mode === 'media' && liveMedia && liveMedia.id === x.id) || dLive ? ' live' : ''}" data-qid="${esc(x.id)}" title="${esc(x.name)} · click to ${x.type === 'doc' ? 'open its pages' : 'cue it in Next'}, right-click for more">
      <span class="th">${thumbHtml(x)}</span><span class="qk">${KIND[x.type] || ''}</span>${still ? `<span class="qbg${x.id === cur ? ' on' : ''}" data-qbg="${esc(x.id)}" role="button" title="${x.id === cur ? 'This is the background behind the words' : 'Use as the background behind the words'}">BG</span>` : ''}<span class="qn">${esc(x.name)}</span></button>`;
  }).join('');
  if (!items.length) {
    const last = Object.entries(lib.services || {}).filter(([k, v]) => k !== qKey() && v && (v.queue || []).some(anyMedia)).sort((a, b) => (b[1].queueAt || 0) - (a[1].queueAt || 0))[0];
    $('qCopy').hidden = !last;
    if (last) { const n = last[1].queue.filter(anyMedia).length; $('qCopy').dataset.k = last[0]; $('qCopy').textContent = `Use the last queue (${n} item${n === 1 ? '' : 's'})`; }
  }
  $('bgNowName').textContent = bgName();
  $('bgNone').hidden = !cur;
}
function drawBgs() { drawQueue(); }
$('qClear').onclick = () => {
  const n = queueIds().length; if (!n) return;
  if (!confirm(`Take all ${n} item${n === 1 ? '' : 's'} out of today's queue? They stay in Media and Canva & files, so you can queue them again.`)) return;
  saveQueue([]); toast("Today's queue is empty.");
};
function drawChips() {
  const proj = displays.find((d) => d.role === 'projector'), st = displays.find((d) => d.role === 'stage');
  const w = cfg.outputsAsWindows;
  const off = cfg.outputsOff || {};
  $('chipProj').className = 'chip ' + (off.projector ? 'off' : proj || w ? 'ok' : 'bad');
  $('chipProj').lastChild.textContent = off.projector ? 'Projector off' : proj ? 'Projector' : w ? 'Projector (window)' : 'No projector screen';
  $('chipStage').className = 'chip ' + (off.stage ? 'off' : st || w ? 'ok' : 'warn');
  $('chipStage').lastChild.textContent = off.stage ? 'Stage off' : st ? 'Stage' : w ? 'Stage (window)' : 'No stage screen';
  if ($('onProj')) { $('onProj').checked = !off.projector; $('onStage').checked = !off.stage; }
  const synced = lib.syncedAt && cfg.signedIn;
  $('chipSync').className = 'chip ' + (synced ? 'ok' : 'warn');
  $('chipSync').lastChild.textContent = cfg.signedIn ? 'GH Song Book' : 'Song Book: sign in';
  $('sbCard').classList.toggle('ok', !!synced);
  $('sbInfo').textContent = cfg.signedIn ? `${lib.songs.length} songs · updated ${ago(lib.syncedAt)}` : 'Sign in under ⚙ Settings to load your songs';
  $('syncText').textContent = cfg.signedIn ? `Synced ${ago(lib.syncedAt)}` : 'Not signed in';
  const n = phones ? phones.devices.filter((d) => d.online).length : 0;
  $('chipPhones').className = 'chip ' + (n ? 'ok' : '');
  $('chipPhones').lastChild.textContent = n ? `${n} phone${n === 1 ? '' : 's'}` : 'No phones';
}

/* ---------------- settings ---------------- */

function drawSettings() {
  $('sbSignedIn').hidden = !cfg.signedIn; $('sbForm').hidden = !!cfg.signedIn;
  $('sbName').textContent = cfg.me ? `${cfg.me.name} (${cfg.me.role})` : '';
  $('asWindows').checked = !!cfg.outputsAsWindows;
  $('onProj').checked = !(cfg.outputsOff || {}).projector; $('onStage').checked = !(cfg.outputsOff || {}).stage;
  $('stopShows').value = cfg.stopShows || 'logo'; drawStopPick();
  $('maxLinesSet').value = String(cfg.maxLines || 3);
  drawBackupStatus(); drawBibleSettings(); drawVoiceSettings();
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
    if (liveSong) { const s = byId(liveSong.id); if (s) { liveSong = s; liveSlides = song && song.id === s.id ? slides : songSlides(s); } }
    drawServices(); drawSet(); drawSongs();
    if (!quiet) toast(`Synced ${lib.songs.length} songs from GH Song Book.`);
  } catch (e) {
    const msg = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    if (/sign in/i.test(msg)) cfg.signedIn = false;
    if (!quiet) toast(msg);
  } finally { $('btnSync').disabled = false; drawChips(); }
}

/* ---------------- Bible ---------------- */

const verseLabel = (ref, n, to) => `${String(ref).replace(/:[\d-]+$/, '')}:${n}${to ? '-' + to : ''}`;
async function bibleItem(ref, a, b) {
  const pa = await window.gh.invoke('bible-get', { abbr: a, ref });
  let pb = null;
  if (b && b !== a) { try { pb = await window.gh.invoke('bible-get', { abbr: b, ref }); } catch (e) { toast(errText(e)); } }
  const parsed = await window.gh.invoke('bible-parse', ref);
  const enRef = parsed ? parsed.label : ref;
  const copyright = [pa.copyright, pb && pb.copyright].filter(Boolean);
  // a long list in one verse (MBBTAG Ezra 2:3-20) is split by a blank line into a few slides with the same verse number
  const slides = pa.verses.flatMap((v) => {
    const w = pb && pb.verses.find((x) => x.n === v.n);
    const parts = String(v.text).split(/\n\n+/), wParts = w ? String(w.text).split(/\n\n+/) : [];
    return parts.map((text, k) => {
      const wt = !w ? '' : wParts.length === parts.length ? wParts[k] : k === 0 ? w.text : '';
      return {
        part: pa.ref, label: verseLabel(pa.ref, v.n, v.to) + (parts.length > 1 ? ` (${k + 1}/${parts.length})` : ''), key: '',
        lines: [text], rows: [{ c: '', w: text }, ...(wt ? [{ c: '', w: wt }] : [])],
        bible: { ref: verseLabel(pa.ref, v.n, v.to), refB: pb ? verseLabel(pb.ref, v.n, v.to) : '', a: { abbr: pa.abbr, text, fums: pa.fums }, b: wt ? { abbr: pb.abbr, text: wt, fums: pb.fums } : null, copyright },
      };
    });
  });
  slides.forEach((s, i) => { s.first = i === 0; });
  const stale = pa.stale || (pb && pb.stale);
  return { id: `bible|${enRef}|${a}|${b || ''}`, kind: 'bible', title: pb ? `${pa.ref} · ${pb.ref}` : pa.ref, sub: [a, pb && b].filter(Boolean).join(' + ') + (stale ? ' · saved copy (offline)' : ''), entry: { t: 'bible', ref: enRef, a, b: pb ? b : '' }, slides };
}
function drawBibleVersions() {
  const opt = (v, sel) => `<option value="${esc(v.abbr)}"${v.abbr === sel ? ' selected' : ''}>${esc(v.abbr)} · ${esc(v.name)}${v.kind === 'online' ? ' (online)' : v.kind === 'paste' ? ' (paste)' : ''}</option>`;
  $('bibMain').innerHTML = bibleVersions.map((v) => opt(v, cfg.bibleMain || 'KJV')).join('');
  $('bibSecond').innerHTML = '<option value="">None</option>' + bibleVersions.map((v) => opt(v, cfg.bibleSecond === undefined ? 'ADB' : cfg.bibleSecond)).join('');
  const online = bibleVersions.filter((v) => v.kind === 'online').map((v) => v.abbr);
  $('bibNote').textContent = `Built in, works offline: ${bibleVersions.filter((v) => v.kind === 'built-in').map((v) => v.abbr).join(', ')}.` + (online.length ? ` Online: ${online.join(', ')}.` : ' Add NASB, NKJV… under ⚙ Settings → Bibles.') + ` Paste: ${bibleVersions.filter((v) => v.kind === 'paste').map((v) => v.abbr).join(', ')} and others.`;
}
async function findVerse(refText) {
  const ref = (refText || $('bibRef').value).trim();
  if (!ref) return;
  $('bibMsg').textContent = 'Looking up…';
  try {
    const item = await bibleItem(ref, $('bibMain').value, $('bibSecond').value);
    openSong(item);
    $('bibRef').value = item.entry.ref;
    if (outline && item.entry.ref) { const m = item.entry.ref.match(/^(.*?)\s(\d+)(?::|$)/); const bk = m && outline.find((x) => x.en === m[1]); if (bk) { bb.book = bk.i; bb.ch = +m[2]; } }
    $('bibMsg').textContent = `${item.slides.length} verse${item.slides.length === 1 ? '' : 's'} ready. Click a verse or press Space to show it.`;
    $('bibRef').blur();   // so Space goes to the projector, not the box
  } catch (e) {
    const msg = errText(e);
    $('bibMsg').textContent = msg;
    if (/Paste a verse/.test(msg)) openPaste($('bibMain').value, ref);
  }
}
$('bibFind').onclick = () => findVerse();
// Browse: books → chapters → verses, so nobody has to type. Shift+click a second verse for a range.
let outline = null, bb = { book: null, ch: null, from: null };
const tlNames = () => { const v = (bibleVersions || []).find((x) => x.abbr === $('bibMain').value); return v && /tagalog|filipino/i.test(v.lang || ''); };
const bookName = (b) => (tlNames() ? b.tl : b.en);
async function drawBrowse() {
  if (!outline) { try { outline = await window.gh.invoke('bible-outline'); } catch (e) { $('bbBody').textContent = errText(e); return; } }
  const body = $('bbBody');
  $('bbBack').hidden = bb.book === null;
  if (bb.book === null) {
    $('bbTitle').textContent = 'Books'; $('bbHint').textContent = '';
    const list = (a, b) => outline.slice(a, b).map((x) => `<button data-bk="${x.i}" title="${esc(x.en)} · ${esc(x.tl)}">${esc(bookName(x))}</button>`).join('');
    body.innerHTML = `<div class="bbsec">OLD TESTAMENT</div><div class="bbbooks">${list(0, 39)}</div><div class="bbsec">NEW TESTAMENT</div><div class="bbbooks">${list(39, 66)}</div>`;
  } else if (bb.ch === null) {
    const b = outline[bb.book];
    $('bbTitle').textContent = bookName(b); $('bbHint').textContent = 'Chapter';
    body.innerHTML = `<div class="bbnums">${b.ch.map((n, i) => `<button data-ch="${i + 1}">${i + 1}</button>`).join('')}</div>`;
  } else {
    const b = outline[bb.book], n = b.ch[bb.ch - 1] || 0;
    $('bbTitle').textContent = `${bookName(b)} ${bb.ch}`; $('bbHint').textContent = 'Shift+click for a range';
    const sel = song && song.kind === 'bible' && song.entry && song.entry.ref;
    let lo = 0, hi = 0;
    if (sel) { const m = sel.match(/(\d+):(\d+)(?:-(\d+))?$/); if (m && +m[1] === bb.ch && sel.startsWith(b.en)) { lo = +m[2]; hi = +(m[3] || m[2]); } }
    body.innerHTML = `<button class="bbwhole" data-whole>Whole chapter</button><div class="bbnums">${Array.from({ length: n }, (_, i) => i + 1).map((v) => `<button data-vs="${v}" class="${v === lo || v === hi ? 'sel' : v > lo && v < hi ? 'in' : ''}">${v}</button>`).join('')}</div>`;
  }
}
$('bbBody').addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t) return;
  const b = bb.book !== null && outline[bb.book];
  if (t.dataset.bk) { bb = { book: +t.dataset.bk, ch: null, from: null }; if (outline[bb.book].ch.length === 1) bb.ch = 1; return drawBrowse(); }
  if (t.dataset.ch) { bb.ch = +t.dataset.ch; bb.from = null; return drawBrowse(); }
  if (t.dataset.whole !== undefined) { bb.from = null; await findVerse(`${b.en} ${bb.ch}`); return drawBrowse(); }
  if (t.dataset.vs) {
    const v = +t.dataset.vs;
    let ref;
    if (e.shiftKey && bb.from) ref = `${b.en} ${bb.ch}:${Math.min(bb.from, v)}-${Math.max(bb.from, v)}`;
    else { bb.from = v; ref = `${b.en} ${bb.ch}:${v}`; }
    await findVerse(ref); drawBrowse();
  }
});
$('bbBack').onclick = () => { if (bb.ch !== null && outline[bb.book].ch.length > 1) bb.ch = null; else bb = { book: null, ch: null, from: null }; drawBrowse(); };
$('bibMain').addEventListener('change', () => drawBrowse());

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
    bibleVersions = await window.gh.invoke('bible-versions');
    drawBibleVersions();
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
  const files = (bibleVersions || []).filter((v) => v.added);
  // credits for every version, since slides show none: built in and added from a file, online, pasted
  const seen = new Set();
  $('bibCredits').innerHTML = (bibleVersions || []).filter((v) => !seen.has(v.abbr) && seen.add(v.abbr) && (v.kind !== 'paste' || v.copyright))
    .map((v) => `<p><b>${esc(v.abbr)}</b> ${esc(v.name)}: ${esc(v.copyright || (v.kind === 'online' ? 'Copyright as given by API.Bible for this version.' : 'Public domain.'))}</p>`).join('');
  $('bibFileList').innerHTML = files.map((v) => `<div class="filebib"><b>${esc(v.abbr)}</b> ${esc(v.name)} <button class="link" data-rmbib="${esc(v.abbr)}" title="Take ${esc(v.abbr)} off this computer">Remove</button></div>`).join('');
}
$('bibFileAdd').onclick = async () => {
  $('bibFileMsg').textContent = 'Reading the file…';
  try {
    const r = await window.gh.invoke('bible-add-file', {});
    if (!r) { $('bibFileMsg').textContent = ''; return; }
    bibleVersions = r.versions;
    drawBibleVersions(); drawBibleSettings();
    $('bibFileMsg').textContent = `Added ${r.abbr} · ${r.name}: ${r.verses.toLocaleString()} verses in ${r.books} books.` + (r.versesMissing ? ` ${r.versesMissing} verses in a few lists and tables didn't come through in the file; pick another version for those.` : '');
  } catch (e) { $('bibFileMsg').textContent = errText(e); }
};
$('bibFileList').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-rmbib]');
  if (!b) return;
  bibleVersions = await window.gh.invoke('bible-remove-file', { abbr: b.dataset.rmbib });
  drawBibleVersions(); drawBibleSettings();
  $('bibFileMsg').textContent = `${b.dataset.rmbib} was taken off this computer.`;
});
$('apiFind').onclick = async () => {
  const k = $('apiKey').value.trim();
  if (!k || /^•+$/.test(k)) { if (!cfg.apiBibleKeySet) { $('apiMsg').textContent = 'Paste your API.Bible key first.'; return; } }
  $('apiMsg').textContent = 'Asking API.Bible…';
  try {
    apiList = await window.gh.invoke('bible-api-list', { key: /^•+$/.test(k) ? null : k });
    cfg.apiBibleKeySet = true;
    const want = /^(NASB|NASB95|NASB1995|NASB2020|NKJV|AMP|NLT|NIV|ESV|MBB|MBBTAG|ABTAG|ASD|ASND)/i;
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
  if (!silent && !stopped) stopPresenting();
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

/* ---------------- appearance ---------------- */

const THEMES = {
  Dark: { bg: '#14171c', panel: '#12151a', card: '#1a1e25', card2: '#1c2028', line: '#2c313b', line2: '#23272f', text: '#e8eaf0', mute: '#9aa1ad' },
  Dim: { bg: '#232733', panel: '#20242f', card: '#2a2f3c', card2: '#2d3240', line: '#3d4354', line2: '#343a49', text: '#eef0f5', mute: '#a9afbd' },
  Light: { bg: '#f6f7f9', panel: '#eef0f3', card: '#ffffff', card2: '#ffffff', line: '#d0d5dd', line2: '#dfe3e8', text: '#1b1e24', mute: '#5d6470' },
};
const ACCENTS = [['Amber', '#ffb35c'], ['Sky', '#7cc4ff'], ['Mint', '#5fd39a'], ['Rose', '#ff7aa2'], ['Violet', '#a98bff'], ['Teal', '#2fc4c4'], ['Coral', '#ff7f5c'], ['Gold', '#e6c15a']];
const lum = (h) => { const n = parseInt(String(h).slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
function applyTheme() {
  const t = cfg.theme || {}, v = THEMES[t.mode] || THEMES.Dark, r = document.documentElement.style;
  for (const [k, x] of Object.entries(v)) r.setProperty('--' + k, x);
  r.setProperty('--accent', t.accent || '#ffb35c');
  r.setProperty('--accentInk', lum(t.accent || '#ffb35c') > 0.55 ? '#1a1206' : '#ffffff');
  document.documentElement.classList.toggle('big', !!t.big);
  document.documentElement.classList.toggle('light', t.mode === 'Light');
}
async function setTheme(patch) { cfg = await window.gh.invoke('set-config', { theme: { ...(cfg.theme || {}), ...patch } }); applyTheme(); drawAppearance(); }
function drawAppearance() {
  const t = cfg.theme || {};
  $('apMode').innerHTML = ['Dark', 'Dim', 'Light'].map((m) => `<button class="${(t.mode || 'Dark') === m ? 'on' : ''}" data-m="${m}">${m}</button>`).join('');
  $('apColors').innerHTML = ACCENTS.map(([n, h]) => `<button class="${t.accent === h ? 'on' : ''}" data-c="${h}" title="${n}" aria-label="${n}" style="background:${h}"></button>`).join('');
  $('apCustom').value = t.accent || '#ffb35c'; $('apBig').checked = !!t.big; $('apPhones').checked = t.phones !== false;
}
function openAppearance() { drawAppearance(); $('appearDlg').showModal(); }
$('apMode').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) setTheme({ mode: b.dataset.m }); };
$('apColors').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) setTheme({ accent: b.dataset.c }); };
$('apCustom').onchange = () => setTheme({ accent: $('apCustom').value });
$('apBig').onchange = () => setTheme({ big: $('apBig').checked });
$('apPhones').onchange = () => setTheme({ phones: $('apPhones').checked });
$('apDone').onclick = () => $('appearDlg').close();

/* ---------------- text style ---------------- */

const STYLE_TPLS = [
  ['Classic', 'Everyday songs', { size: 'L', weight: 'Bold', font: 'Inter', pos: 'Center', eff: 'Shadow', color: '#ffffff', caps: false }],
  ['Big and Bold', 'Big rooms, far seats', { size: 'XL', weight: 'Extra', font: 'Inter', pos: 'Center', eff: 'Outline', color: '#ffffff', caps: false }],
  ['Modern Caps', 'Upbeat worship', { size: 'M', weight: 'Extra', font: 'Montserrat', pos: 'Center', eff: 'Shadow', color: '#ffffff', caps: true }],
  ['Hymn', 'Hymns, slow songs', { size: 'L', weight: 'Bold', font: 'Merriweather', pos: 'Center', eff: 'Shadow', color: '#fff1c9', caps: false }],
  ['Scripture', 'Bible verses', { size: 'M', weight: 'Regular', font: 'Merriweather', pos: 'Left', eff: 'None', color: '#fff1c9', caps: false }],
  ['Lower Third', 'Over video', { size: 'M', weight: 'Bold', font: 'Inter', pos: 'Lower', eff: 'None', color: '#ffffff', caps: false }],
  ['Gold Glory', 'Celebration, Easter', { size: 'L', weight: 'Extra', font: 'Montserrat', pos: 'Center', eff: 'Shadow', color: '#ffcf6b', caps: false }],
  ['Calm', 'Prayer, ministry time', { size: 'M', weight: 'Regular', font: 'Inter', pos: 'Center', eff: 'Shadow', color: '#bfe3ff', caps: false }],
  ['Youth', 'Youth service', { size: 'XL', weight: 'Extra', font: 'Space Grotesk', pos: 'Left', eff: 'Outline', color: '#ffffff', caps: true }],
  ['Top Line', 'Busy backgrounds', { size: 'M', weight: 'Bold', font: 'Space Grotesk', pos: 'Top', eff: 'Shadow', color: '#ffffff', caps: false }],
];
const BUNDLED_FONTS = ['Inter', 'Montserrat', 'Merriweather', 'Space Grotesk'];
const WEIGHT = { Regular: 500, Bold: 700, Extra: 900 };
// a template is found by name among the built-in ones and the team's own
function tplByName(n) {
  const mine = (cfg.myTemplates || []).find((t) => t.name === n); if (mine) return { ...mine.style, tpl: n };
  const b = STYLE_TPLS.find((t) => t[0] === n); return b ? { ...b[2], tpl: n } : null;
}
function resolveStyle(st) { return st && st.ref ? tplByName(st.ref) || cfg.textStyle : st; }
function songStyle(s) { return resolveStyle((s && cfg.songStyles && cfg.songStyles[s.id]) || null) || resolveStyle(cfg.textStyle); }
function styleFor(sl) {
  if (sl && sl.bible) return resolveStyle(cfg.bibleStyle);
  if (sl && sl.slide) return resolveStyle(cfg.textStyle);
  return songStyle(liveSong);
}
let stDraft = null, sysFonts = null, stBase = null;   // stBase: the team template being edited, if any
const isMyTpl = (n) => (cfg.myTemplates || []).some((t) => t.name === n);
async function loadFonts() {
  if (sysFonts) return sysFonts;
  try { const list = await window.queryLocalFonts(); sysFonts = [...new Set(list.map((f) => f.family))].sort((a, b) => a.localeCompare(b)); }
  catch (e) { sysFonts = ['Arial', 'Calibri', 'Cambria', 'Georgia', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana']; }
  return sysFonts;
}
// GH Show's own Bible look (same as DEFAULT_CONFIG.bibleStyle in main.js)
const BIBLE_DEFAULT = { tpl: 'Scripture', size: 'S', weight: 'Regular', font: 'Merriweather', pos: 'Center', eff: 'Shadow', color: '#fff1c9', caps: false };
const isDefaultBible = (st) => !st || (!st.ref && Object.keys(BIBLE_DEFAULT).every((k) => k === 'tpl' || st[k] === BIBLE_DEFAULT[k]) && !st.px && !st.box && !st.bg && (!st.align || st.align === 'Center') && !st.scale);
// the Bible look to start editing from (Scripture when none was chosen yet)
function bibleDraft() { const st = resolveStyle(cfg.bibleStyle); return st ? st : { ...STYLE_TPLS[4][2], tpl: STYLE_TPLS[4][0] }; }
const ST_SAMPLE = { song: ['Amazing grace! How sweet the sound', 'That saved a wretch like me!'], bible: ['John 3:16', 'For God so loved the world, that He gave His only begotten Son…'] };
function cssStyle(st, scale) {
  const shadow = st.eff === 'Shadow' ? 'text-shadow:0 2px 6px rgba(0,0,0,.8),0 0 14px rgba(0,0,0,.45);' : st.eff === 'Outline' ? '-webkit-text-stroke:1px rgba(0,0,0,.9);paint-order:stroke fill;' : '';
  return `font-family:"${st.font}",sans-serif;font-weight:${WEIGHT[st.weight] || 700};color:${st.color};font-size:${(st.px ? st.px * 0.227 : ({ S: 14, M: 18, L: 22, XL: 28 }[st.size] || 22)) * (scale || 1)}px;${st.caps ? 'text-transform:uppercase;' : ''}${shadow}line-height:1.2`;
}
function drawStyle() {
  const st = stDraft;
  $('stTpls').innerHTML = STYLE_TPLS.map(([n, use, x]) => `<button class="tpl${st.tpl === n ? ' on' : ''}" data-tpl="${n}"><span class="tt"><span style="${cssStyle(x, 0.8)}">${x.caps ? 'GRACE' : 'Grace'}</span></span><span class="n">${n}</span><small>${use}</small></button>`).join('');
  const seg = (host, opts, key) => { $(host).innerHTML = opts.map((o) => `<button class="${st[key] === o ? 'on' : ''}" data-k="${key}" data-v="${o}">${o}</button>`).join(''); };
  seg('stSize', ['S', 'M', 'L', 'XL'], 'size'); seg('stWeight', ['Regular', 'Bold', 'Extra'], 'weight'); seg('stPos', ['Top', 'Center', 'Lower', 'Left', 'Custom'], 'pos'); seg('stEff', ['None', 'Shadow', 'Outline'], 'eff');
  if (!st.align) st.align = st.pos === 'Left' ? 'Left' : 'Center';
  seg('stAlign', ['Left', 'Center', 'Right'], 'align');
  if (document.activeElement !== $('stPx')) $('stPx').value = effPx(st);
  const mine = cfg.myTemplates || [];
  $('stMine').innerHTML = mine.length ? mine.map((t) => `<button class="tpl${st.tpl === t.name ? ' on' : ''}" data-mytpl="${esc(t.name)}"><span class="tt"${t.style.bg ? ' style="background:#24324f"' : ''}><span style="${cssStyle(t.style, 0.8)}">${t.style.caps ? 'GRACE' : 'Grace'}</span></span><span class="n">${esc(t.name)}</span><small>${songsUsing(t.name)} song${songsUsing(t.name) === 1 ? '' : 's'}</small><span class="del" data-deltpl="${esc(t.name)}" role="button" title="Delete this template">✕</span></button>`).join('') : '<p class="muted small">None yet. Change the look, then click "Save as my template…". You can use it on any song.</p>';
  if (stBase && !isMyTpl(stBase)) stBase = null;
  $('stUpdTpl').hidden = !stBase; $('stUpdName').textContent = stBase || '';
  $('stBg').checked = !!st.bg;
  $('stColors').innerHTML = [['White', '#ffffff'], ['Cream', '#fff1c9'], ['Gold', '#ffcf6b'], ['Sky', '#bfe3ff']].map(([n, h]) => `<button class="swatch${st.color === h ? ' on' : ''}" data-color="${h}" title="${n}" aria-label="${n}" style="width:36px;height:36px;padding:0;border-radius:50%;background:${h};border:3px solid ${st.color === h ? 'var(--accent)' : 'var(--line)'}"></button>`).join('') + `<button data-caps="1" class="${st.caps ? 'on' : ''}">ALL CAPS</button>`;
  const q = $('stFontSearch').value.trim().toLowerCase();
  const favs = cfg.favoriteFonts || [];
  const all = [...new Set([...favs, ...BUNDLED_FONTS, ...(sysFonts || [])])].filter((f) => !q || f.toLowerCase().includes(q)).slice(0, 300);
  $('stFonts').innerHTML = all.map((f) => `<button class="${st.font === f ? 'on' : ''}" data-font="${esc(f)}"><span style="font-family:'${esc(f)}'">${esc(f)}</span><small class="${favs.includes(f) ? 'fav' : ''}" data-fav="${esc(f)}" title="Favorite">${favs.includes(f) ? '★' : '☆'}</small><small>${BUNDLED_FONTS.includes(f) ? 'Built in' : ''}</small></button>`).join('');
  const box = $('stPrev').querySelector('.stbox');
  const sample = ST_SAMPLE[$('stWhere').value === 'bible' ? 'bible' : 'song'], spans = box.querySelectorAll('span');
  spans.forEach((x, i) => { if (sample[i] !== undefined) x.textContent = sample[i]; });
  box.classList.toggle('custom', st.pos === 'Custom');
  const al = st.align ? `;text-align:${st.align.toLowerCase()};align-items:${{ Left: 'flex-start', Center: 'center', Right: 'flex-end' }[st.align]}` : '';
  if (st.pos === 'Custom' && st.box) { box.setAttribute('style', `left:${st.box.x}%;top:${st.box.y}%;width:${st.box.w}%;height:${st.box.h}%;justify-content:center` + al + ';' + cssStyle(st, 1.1 * (st.scale || 1))); return; }
  box.setAttribute('style', ({ Top: 'left:8%;right:8%;top:6%;align-items:center;text-align:center', Center: 'left:8%;right:8%;top:50%;transform:translateY(-50%);align-items:center;text-align:center', Lower: 'left:4%;right:4%;bottom:6%;align-items:center;text-align:center;background:rgba(0,0,0,.5)', Left: 'left:7%;width:55%;top:50%;transform:translateY(-50%);align-items:flex-start;text-align:left' }[st.pos] || '') + al + ';' + cssStyle(st, 1.1 * (st.scale || 1)));
}
const songsUsing = (n) => Object.values(cfg.songStyles || {}).filter((x) => x && x.ref === n).length;
// where each preset puts the words, as a box (percent), for when someone starts dragging
const PRESET_BOX = { Top: { x: 8, y: 5, w: 84, h: 40 }, Center: { x: 8, y: 20, w: 84, h: 60 }, Lower: { x: 4, y: 68, w: 92, h: 27 }, Left: { x: 7, y: 20, w: 55, h: 60 } };
(function dragBox() {
  const prev = $('stPrev'); let drag = null;
  prev.addEventListener('pointerdown', (e) => {
    const box = e.target.closest('.stbox'); if (!box) return;
    if (stDraft.pos !== 'Custom') { stDraft.box = { ...(PRESET_BOX[stDraft.pos] || PRESET_BOX.Center) }; stDraft.pos = 'Custom'; stDraft.tpl = 'Custom'; drawStyle(); }
    const r = prev.getBoundingClientRect();
    drag = { resize: !!e.target.closest('.stgrip'), sx: e.clientX, sy: e.clientY, b: { ...stDraft.box }, r };
    prev.setPointerCapture(e.pointerId); e.preventDefault();
  });
  prev.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = ((e.clientX - drag.sx) / drag.r.width) * 100, dy = ((e.clientY - drag.sy) / drag.r.height) * 100, b = drag.b;
    const c = (v, lo, hi) => Math.round(Math.min(hi, Math.max(lo, v)) * 10) / 10;
    stDraft.box = drag.resize ? { x: b.x, y: b.y, w: c(b.w + dx, 15, 100 - b.x), h: c(b.h + dy, 10, 100 - b.y) } : { x: c(b.x + dx, 0, 100 - b.w), y: c(b.y + dy, 0, 100 - b.h), w: b.w, h: b.h };
    stDraft.tpl = 'Custom'; drawStyle();
  });
  const end = () => { drag = null; };
  prev.addEventListener('pointerup', end); prev.addEventListener('pointercancel', end);
})();
async function openStyle(forSong) {
  const where = forSong === 'bible' ? 'bible' : song && !song.kind && (forSong || (cfg.songStyles && cfg.songStyles[song.id])) ? 'song' : 'all';
  $('stWhere').value = where;
  stDraft = { ...(where === 'bible' ? bibleDraft() : where === 'song' ? songStyle(song) : resolveStyle(cfg.textStyle)) };
  stBase = isMyTpl(stDraft.tpl) ? stDraft.tpl : null;
  drawStyle(); $('styleDlg').showModal();
  await loadFonts(); drawStyle();
}
$('stWhere').onchange = () => {
  const w = $('stWhere').value;
  if (w === 'song' && (!song || song.kind)) { toast('Open a song first to give it its own style.'); $('stWhere').value = 'all'; return; }
  stDraft = { ...(w === 'bible' ? bibleDraft() : w === 'song' ? songStyle(song) : resolveStyle(cfg.textStyle)) };
  stBase = isMyTpl(stDraft.tpl) ? stDraft.tpl : null;
  drawStyle();
};
$('stTpls').onclick = (e) => { const b = e.target.closest('[data-tpl]'); if (!b) return; const t = STYLE_TPLS.find((x) => x[0] === b.dataset.tpl); stDraft = { ...t[2], tpl: t[0] }; stBase = null; drawStyle(); };
for (const id of ['stSize', 'stWeight', 'stPos', 'stEff', 'stAlign']) $(id).onclick = (e) => {
  const b = e.target.closest('[data-k]'); if (!b) return;
  stDraft[b.dataset.k] = b.dataset.v; stDraft.tpl = 'Custom';
  if (b.dataset.k === 'size') { delete stDraft.px; delete stDraft.scale; }
  if (b.dataset.k === 'pos' && b.dataset.v === 'Custom' && !stDraft.box) stDraft.box = { ...PRESET_BOX.Center };
  if (b.dataset.k === 'pos' && b.dataset.v !== 'Custom') stDraft.align = b.dataset.v === 'Left' ? 'Left' : 'Center';
  drawStyle();
};
// a typed size (pixels on a 1080p screen); the S/M/L/XL buttons clear it
const PRESET_PX = { S: 65, M: 81, L: 97, XL: 119 };
const effPx = (st) => Math.round(st.px || (PRESET_PX[st.size] || 97) * (st.scale || 1));
$('stPx').oninput = () => { const v = Math.round(+$('stPx').value); if (!(v >= 20 && v <= 300)) return; stDraft.px = v; delete stDraft.scale; stDraft.size = 'Custom'; stDraft.tpl = 'Custom'; drawStyle(); };
$('stPx').onchange = () => { $('stPx').blur(); drawStyle(); };
$('stBg').onchange = () => { if ($('stBg').checked) stDraft.bg = cfg.background ? { ...cfg.background } : null; else delete stDraft.bg; drawStyle(); };
$('stMine').onclick = async (e) => {
  const d = e.target.closest('[data-deltpl]');
  if (d) { e.stopPropagation(); const n = d.dataset.deltpl, used = songsUsing(n); if (!confirm(`Delete the template "${n}"?${used ? ` ${used} song${used === 1 ? '' : 's'} using it will go back to the default look.` : ''}`)) return;
    const ss = { ...(cfg.songStyles || {}) }; for (const k of Object.keys(ss)) if (ss[k] && ss[k].ref === n) delete ss[k];
    cfg = await window.gh.invoke('set-config', { myTemplates: (cfg.myTemplates || []).filter((t) => t.name !== n), songStyles: ss }); drawStyle(); drawTplPick(); send(); return; }
  const b = e.target.closest('[data-mytpl]'); if (b) { stDraft = { ...tplByName(b.dataset.mytpl) }; stBase = b.dataset.mytpl; drawStyle(); }
};
const cleanStyle = (st) => { const x = { ...st }; delete x.tpl; delete x.ref; return x; };
$('stSaveTpl').onclick = async () => {
  const n = (prompt('Name for this template (for example "Sunday main" or "Christmas"):', stDraft.tpl && stDraft.tpl !== 'Custom' ? stDraft.tpl + ' copy' : '') || '').trim().slice(0, 40);
  if (!n) return;
  if (STYLE_TPLS.some((t) => t[0] === n)) { toast('That name is used by a built-in template. Pick another name.'); return; }
  const list = (cfg.myTemplates || []).filter((t) => t.name !== n);
  cfg = await window.gh.invoke('set-config', { myTemplates: [...list, { name: n, style: cleanStyle(stDraft) }] });
  stDraft.tpl = n; stBase = n; drawStyle(); drawTplPick(); toast(`Saved the template "${n}". Pick it for any song with "Template" above the song.`);
};
$('stUpdTpl').onclick = async () => {
  const n = stBase; if (!n) return; stDraft.tpl = n;
  cfg = await window.gh.invoke('set-config', { myTemplates: (cfg.myTemplates || []).map((t) => (t.name === n ? { name: n, style: cleanStyle(stDraft) } : t)) });
  drawStyle(); send(); toast(`Updated "${n}" for all ${songsUsing(n)} song${songsUsing(n) === 1 ? '' : 's'} using it.`);
};
$('stColors').onclick = (e) => { const c = e.target.closest('[data-color]'); if (c) { stDraft.color = c.dataset.color; stDraft.tpl = 'Custom'; } if (e.target.closest('[data-caps]')) { stDraft.caps = !stDraft.caps; stDraft.tpl = 'Custom'; } drawStyle(); };
$('stFonts').onclick = async (e) => {
  const fav = e.target.closest('[data-fav]');
  if (fav) { const f = fav.dataset.fav, list = cfg.favoriteFonts || []; cfg = await window.gh.invoke('set-config', { favoriteFonts: list.includes(f) ? list.filter((x) => x !== f) : [f, ...list] }); drawStyle(); return; }
  const b = e.target.closest('[data-font]'); if (b) { stDraft.font = b.dataset.font; stDraft.tpl = 'Custom'; drawStyle(); }
};
$('stFontSearch').oninput = drawStyle;
$('stReset').onclick = () => { const t = STYLE_TPLS[$('stWhere').value === 'bible' ? 4 : 0]; stDraft = { ...t[2], tpl: t[0] }; drawStyle(); };
$('stCancel').onclick = () => $('styleDlg').close();
$('stSave').onclick = async () => {
  const w = $('stWhere').value;
  // a template picked without changes is kept as a link, so updating the template updates this too
  const val = tplByName(stDraft.tpl) && JSON.stringify(cleanStyle(tplByName(stDraft.tpl))) === JSON.stringify(cleanStyle(stDraft)) ? { ref: stDraft.tpl } : stDraft;
  if (w === 'bible') cfg = await window.gh.invoke('set-config', { bibleStyle: val });
  else if (w === 'song') cfg = await window.gh.invoke('set-config', { songStyles: { ...(cfg.songStyles || {}), [song.id]: val } });
  else cfg = await window.gh.invoke('set-config', { textStyle: val });
  drawTplPick();
  $('styleDlg').close(); send(); toast('Text style saved.');
};

/* ---------------- media ---------------- */

const builtInMedia = () => bgs.map((b) => ({ id: 'bi:' + b.file, name: b.name, type: b.type, url: b.url, folder: 'Built-in', builtIn: true, file: b.file }));
// photos and videos (Canva designs and files have their own tab); All files includes the built-in backgrounds
const isPlain = (x) => x.type !== 'canva' && x.type !== 'doc';
let mQuery = '';
function mediaItems(folder, raw) {
  let l = folder === 'Built-in' ? builtInMedia() : mediaLib.items.filter((x) => isPlain(x) && (folder === 'All files' || x.folder === folder));
  if (folder === 'All files') l = [...l, ...builtInMedia()];
  if (raw) return l;
  const t = cfg.mediaFilter || 'all';
  if (t === 'image') l = l.filter((x) => x.type === 'image');
  else if (t === 'video') l = l.filter((x) => x.type !== 'image');
  const q = mQuery.trim().toLowerCase();
  if (q) l = l.filter((x) => String(x.name).toLowerCase().includes(q));
  return l;
}
function drawMedia() {
  const folders = ['All files', 'Built-in', ...mediaLib.folders];
  if (!folders.includes(mFolder)) mFolder = 'All files';
  $('mFolders').innerHTML = folders.map((f) => `<button class="${f === mFolder ? 'on' : ''}" data-f="${esc(f)}">${f === 'YouTube' ? '▶' : '📁'} ${esc(f === 'Built-in' ? 'Built-in backgrounds' : f)} <small>${mediaItems(f).length}</small></button>`).join('') + '<button class="new" id="mNewFolder">+ New folder</button>';
  $('mDrop').hidden = mFolder === 'YouTube' || mFolder === 'Facebook';
  $('mGrid').classList.toggle('big', cfg.mediaTiles === 'big');
  document.querySelectorAll('[data-mt]').forEach((b) => b.classList.toggle('on', (cfg.mediaFilter || 'all') === b.dataset.mt));
  document.querySelectorAll('[data-mv]').forEach((b) => b.classList.toggle('on', (cfg.mediaTiles || 'small') === b.dataset.mv));
  $('mFolderName').textContent = mFolder === 'Built-in' ? 'Built-in backgrounds' : mFolder;
  const own = !['All files', 'Built-in'].includes(mFolder);
  $('mRename').hidden = $('mDelFolder').hidden = !own;
  $('mAddLabel').textContent = `+ Add files to ${own ? mFolder : 'a folder'}`;
  const items = mediaItems(mFolder), cur = bgId();
  $('mGrid').innerHTML = items.length ? items.map((x) => `<button class="mtile${cue && cue.id === x.id ? ' cued' : ''}${liveMedia && liveMedia.id === x.id ? ' live' : ''}" data-mid="${esc(x.id)}" title="${esc(x.name)} · right-click for more">
      <span class="th">${x.type === 'facebook' ? '<span class="fbth">f</span>' : x.type === 'video' ? `<video src="${x.url}" muted preload="metadata"></video>` : `<img src="${x.url}" alt="" loading="lazy">`}<span class="k${x.type === 'youtube' ? ' yt' : x.type === 'facebook' ? ' fb' : ''}">${KIND[x.type] || 'PHOTO'}</span>${x.sound ? '<span class="snd">🔊</span>' : ''}${x.id === cur ? '<span class="isbg" title="The background behind the words">BG</span>' : ''}</span>
      <span class="qb${inQueue(x.id) ? ' on' : ''}" data-q="${esc(x.id)}" role="button" title="${inQueue(x.id) ? 'In today\'s queue. Click to take it out.' : 'Put in today\'s queue'}" aria-label="${inQueue(x.id) ? 'Take out of' : 'Put in'} today's queue">${inQueue(x.id) ? '✓' : '＋'}</span>
      ${cfg.stopShows === 'media' && cfg.stopMedia && cfg.stopMedia.id === x.id ? '<span class="stopb" title="Shows after Stop presenting">■ STOP</span>' : ''}<b>${esc(x.name)}</b>${x.builtIn ? '' : `<span class="more" data-more="${esc(x.id)}" role="button" aria-label="More for ${esc(x.name)}">⋯</span>`}</button>`).join('')
    : `<p class="muted small">${mediaItems(mFolder, true).length ? 'Nothing here matches. Try All, or clear the search.' : 'No files here yet.'}</p>`;
  detectSounds();
}
// find out which videos have sound, so the operator is warned before they play in the room
let soundBusy = false;
async function detectSounds() {
  if (soundBusy) return;
  const todo = mediaLib.items.filter((i) => i.type === 'video' && i.sound === undefined);
  if (!todo.length) return;
  soundBusy = true;
  try {
    for (const x of todo) {
      const v = document.createElement('video'); v.muted = true; v.src = x.url;
      const has = await new Promise((res) => { v.onerror = () => res(false); v.onloadeddata = () => { v.play().then(() => setTimeout(() => { res((v.webkitAudioDecodedByteCount || 0) > 0); v.pause(); }, 700)).catch(() => res(false)); }; setTimeout(() => res(false), 5000); });
      mediaLib = await window.gh.invoke('media-update', { id: x.id, patch: { sound: has, duration: v.duration || 0 } });
      v.removeAttribute('src');
    }
  } finally { soundBusy = false; }
  drawMedia();
}
function setCue(x) {
  cue = x; setTimeout(() => publishRemote(), 0);
  if (x && x.type === 'canva' && !(song && song.kind === 'canva' && song.media.id === x.id)) openCanva(x);
  $('cueBox').hidden = !x; $('nextBox').hidden = !!x;
  if (x) {
    $('cueName').textContent = x.name; $('cueSound').hidden = !x.sound;
    const port = (phones && phones.port) || 5050;
    $('cuePv').innerHTML = isOnline(x)
      ? (cfg.serverOn === false ? '<p class="muted small" style="padding:10px">Online videos need GH Show\'s web server. Turn it on in ⚙ Settings → OBS and phones.</p>' : `<iframe src="http://127.0.0.1:${port}/app/web/${onlinePage(x)}&preview=1" allow="autoplay; encrypted-media" style="width:100%;aspect-ratio:16/9;border:0;display:block"></iframe>`)
      : x.type === 'video' ? `<video src="${x.url}" muted controls preload="auto"></video>` : `<img src="${x.url}" alt="">`;
    $('cueStart').querySelector('[value=bg]').hidden = isOnline(x);
    $('cueStart').value = x.type === 'image' || isOnline(x) ? 'play' : x.sound ? 'pause' : 'loop';
    $('cueMute').hidden = isOnline(x);
    $('cueStart').hidden = x.type === 'canva';
    $('cueYt').hidden = !isOnline(x); if (isOnline(x)) $('cueYt').textContent = x.type === 'canva' ? 'Plays from Canva, so it needs internet. Its pages are in the middle: click one to show it. After Go live, Space or Next part moves to the next page, and ‹ Back goes back.' : `Plays from ${x.type === 'facebook' ? 'Facebook' : 'YouTube'}, so it needs internet. The preview here is muted; press play in it to check the video before Go live.`;
    $('cueMute').textContent = '🔇 Preview muted';
  }
  drawMedia(); drawQueue(); drawFiles();
}
// click on a queued item: files open their pages in the middle, everything else is cued in Next
function useItem(x) {
  if (!x) return;
  if (x.type === 'doc') { openSong(docItem(x)); drawQueue(); return; }
  setCue(x);
}
/* ---------------- a Canva design's pages in the middle ---------------- */
let canvaPos = 0;              // page of the live Canva design, counted from 0
const canvaJob = {};           // id -> { page } while GH Show takes pictures of the pages, or { error }
function canvaItem(x) {
  const pages = x.pages || [];
  return {
    id: `canva|${x.id}`, kind: 'canva', media: x, title: x.name,
    sub: pages.length ? `Canva design · ${pages.length} page${pages.length === 1 ? '' : 's'} · click a page to show it` : 'Canva design',
    slides: pages.map((p, i) => ({ label: `Page ${i + 1}`, part: 'canva', lines: [], rows: [], canva: { url: p.url + '?' + (x.pagesAt || ''), n: i + 1, of: pages.length } })),
  };
}
// picture of the page the live design is on, for the Projector preview (only once its pages are known)
function canvaThumb(id) { const x = mediaLib.items.find((i) => i.id === id), pg = x && x.pages && x.pages[canvaPos]; return pg ? `${pg.url}?${x.pagesAt || ''}` : ''; }
const canvaLive = (x) => mode === 'media' && liveMedia && liveMedia.type === 'canva' && (!x || liveMedia.id === x.id);
function canvaPages(x, again) {
  if (!x || canvaJob[x.id] && !canvaJob[x.id].error) return;
  if (x.pages && !again) return;
  canvaJob[x.id] = { page: 0 };
  if (song && song.kind === 'canva' && song.media.id === x.id) drawCards();
  window.gh.invoke('canva-pages', { id: x.id }).then((r) => {
    delete canvaJob[x.id]; mediaLib = r;
  }).catch((e) => { canvaJob[x.id] = { error: errText(e) }; }).finally(() => {
    if (song && song.kind === 'canva' && song.media.id === x.id) { const y = mediaLib.items.find((i) => i.id === x.id); if (y) openSong(canvaItem(y)); else drawCards(); }
    drawFiles(); drawQueue(); canvaPv();
  });
}
window.gh.on('canva-progress', (p) => {
  if (!p || !canvaJob[p.id] || p.page == null) return;
  canvaJob[p.id].page = p.page;
  if (song && song.kind === 'canva' && song.media.id === p.id) drawCards();
});
function openCanva(x) { if (!x) return; openSong(canvaItem(x)); canvaPages(x); }
// show the design live (from its first page), then move to page i
async function canvaGo(i) {
  const x = song && song.kind === 'canva' ? song.media : null; if (!x) return;
  const of = slides.length;
  i = Math.max(0, of ? Math.min(i, of - 1) : i);
  if (!canvaLive(x)) {
    if (!goLiveMedia(x, 'play')) return;
    if (!i) return;
    toast(`Opening the design, then going to page ${i + 1}…`);
    await new Promise((r) => setTimeout(r, 5000));
    if (!canvaLive(x)) return;
  }
  endOver();
  const d = i - canvaPos; if (!d) return;
  canvaPos = i; drawCards(); canvaPv();
  try { const r = await window.gh.invoke('canva-step', { dir: d > 0 ? 1 : -1, times: Math.abs(d) }); if (!r || !r.done) toast('The Canva design is not on the projector screen.'); }
  catch (e) { toast(errText(e)); }
}
function canvaPv() { if (canvaLive()) drawPreview($('pvLive'), { mode: 'media', media: liveMedia, bg: bgObj(null), logo: logoObj() }); }
function canvaRestart() {
  if (!canvaLive()) return;
  liveMedia.seq = ++mediaSeq; canvaPos = 0; send(); drawCards();
}
$('cvGo').onclick = () => { if (song && song.kind === 'canva') { if (canvaLive(song.media)) canvaRestart(); else canvaGo(0); } };
$('cvRestart').onclick = canvaRestart;
$('cvEdit').onclick = () => { if (song && song.kind === 'canva') canvaEdit(song.media); };
$('cvRefresh').onclick = () => { if (song && song.kind === 'canva') canvaPages(song.media, true); };
async function canvaEdit(x) {
  try { await window.gh.invoke('canva-edit', { id: x.id }); toast('Canva opened in your web browser. When you are done changing the design, press Start over to show the new version, and Refresh pages for new pictures.', 9000); }
  catch (e) { toast(errText(e)); }
}
async function canvaStep(d) {
  if (over) { stepOver(d); return; }
  if (canvaLive()) { const n = song && song.kind === 'canva' && song.media.id === liveMedia.id ? slides.length : 0; canvaPos = Math.max(0, n ? Math.min(canvaPos + d, n - 1) : canvaPos + d); drawCards(); canvaPv(); }
  try { const r = await window.gh.invoke('canva-step', { dir: d }); if (!r || !r.done) toast('The Canva design is not on the projector screen.'); }
  catch (e) { toast(errText(e)); }
}
function goLiveCue() {
  if (!cue) return;
  const x = cue, how = $('cueStart').value;
  if (how === 'bg') {
    const patch = x.builtIn ? { background: { type: x.type, file: x.file } } : { background: { type: x.type, media: x.id } };
    window.gh.invoke('set-config', patch).then((c) => { cfg = c; drawBgs(); send(); });
    setCue(null); toast('Background changed.'); return;
  }
  if (goLiveMedia(x, how)) setCue(null);
}
function goLiveMedia(x, how) {
  if (isOnline(x) && !navigator.onLine) { toast(x.type === 'canva' ? 'This computer is offline, so Canva cannot play. Download the design from Canva as a PDF and add it under Canva & files.' : 'This computer is offline, so online videos cannot play.'); return false; }
  if (loop) endLoop(true);
  stopped = false; mode = 'media';
  liveMedia = { id: x.id, name: x.name, type: x.type, url: x.url, ytId: x.ytId, href: x.href, ytStart: x.start || 0, port: (phones && phones.port) || 5050, start: how, state: how === 'pause' ? 'pause' : 'play', loop: how === 'loop', seq: ++mediaSeq };
  if (x.type === 'canva') { canvaPos = 0; if (cue && cue.id === x.id) setCue(null); if (!(song && song.kind === 'canva' && song.media.id === x.id)) openCanva(x); }
  syncModeButtons(); send(); drawMedia(); drawQueue(); drawFiles(); drawCards();
  return true;
}
function mediaCmd(c) {
  if (c === 'restart' && canvaLive()) { endOver(); canvaRestart(); return; }
  if (c === 'toggle') { vToggle(); return; }
  if (mode !== 'media' || !liveMedia || liveMedia.type === 'canva' || (liveMedia.type !== 'video' && !isOnline(liveMedia))) return;
  if (c === 'restart') { liveMedia.seq = ++mediaSeq; liveMedia.restart = Date.now(); liveMedia.state = 'play'; delete liveMedia.seek; vTime = null; }
  send();
}
/* the live video, in front (Go live) or behind the words (BG): pause and a seek bar in Today's queue.
   The projector reports where it is; without a projector screen the small Projector preview is the clock. */
function isPlayable(m) { return !!m && (m.type === 'video' || m.type === 'youtube' || m.type === 'facebook'); }
function liveKey() { return liveMedia ? 'm:' + liveMedia.id + '|' + liveMedia.seq : ''; }
// what the bar controls right now: { kind: 'media' | 'bg', key, name, ctl } or null
function vTarget() {
  if (stopped) return null;
  if (mode === 'media') return isPlayable(liveMedia) ? { kind: 'media', key: liveKey(), name: liveMedia.name, ctl: liveMedia } : null;
  if (mode !== 'lyrics' && mode !== 'clear') return null;
  const sl = liveSlides[liveIdx], bg = bgObj(sl);
  if (!bg || bg.type !== 'video' || (sl && sl.doc)) return null;
  const key = 'bg:' + bg.url;
  if (!bgCtl || bgCtl.key !== key) bgCtl = { key, state: 'play' };
  const it = [...builtInMedia(), ...mediaLib.items].find((x) => x.url === bg.url);
  return { kind: 'bg', key, name: it ? it.name : 'Background video', ctl: bgCtl };
}
// where the live video is: { key, cur, dur, paused, at, src }, or null
function vNow(tg) { tg = tg || vTarget(); return tg && vTime && vTime.key === tg.key ? vTime : null; }
function fmtT(sec) { sec = Math.max(0, Math.floor(sec || 0)); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); }
function drawPlayBar() {
  const tg = vTarget();
  $('qPlay').hidden = !tg;
  if (!tg) return;
  const t = vNow(tg), dur = t && t.dur > 0 && isFinite(t.dur) ? t.dur : 0;
  const paused = t ? t.paused : tg.ctl.state !== 'play';
  $('qpBadge').textContent = tg.kind === 'bg' ? 'BACKGROUND' : 'ON SCREEN';
  $('qpName').textContent = tg.name || 'Video';
  $('qpToggle').textContent = paused ? '▶ Play' : '❚❚ Pause';
  if (tg.kind === 'media') $('mPlay').textContent = paused ? 'Play' : 'Pause';
  const sk = $('qpSeek'), at = seeking ? +sk.value : t ? t.cur : 0;
  sk.disabled = $('qpBack').disabled = $('qpFwd').disabled = !dur;
  if (dur) { sk.max = String(dur); if (!seeking) sk.value = String(t.cur); }
  sk.style.setProperty('--pct', (dur ? Math.min(100, (at / dur) * 100) : 0) + '%');
  $('qpTime').textContent = dur ? `${fmtT(at)} / ${fmtT(dur)}` : t ? fmtT(at) : '–:––';
  $('qPlay').title = t ? '' : 'The time shows once the video has started.';
}
// the video element in the small Projector preview for what the bar controls
function previewVideo(tg) {
  if (!tg) return null;
  const box = $('pvLive');
  const v = tg.kind === 'media' ? box.querySelector('.pvtext video.pvlive') : box.querySelector('.pvbg video.pvbgv');
  return v && v.dataset.k === tg.key ? v : null;
}
// the preview does what the projector is told: pause, play and jumps
function followCtl(v, c) {
  if (!v || !c) return;
  if (c.seek && v.dataset.seek !== String(c.seek.n)) {
    v.dataset.seek = String(c.seek.n);
    const t = c.seek.t, go = () => { v.currentTime = Math.min(t, v.duration || t); };
    if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
  }
  if (c.state === 'pause' && !v.paused) v.pause(); else if (c.state === 'play' && v.paused && !v.ended) v.play().catch(() => {});
}
function followPreview() { const tg = vTarget(); if (tg) followCtl(previewVideo(tg), tg.ctl); }
// keep the preview in step with the projector's reports
function syncPreviewVideo() {
  const tg = vTarget(), v = previewVideo(tg), t = vNow(tg);
  if (!v || !t || t.src === 'preview') return;
  if (v.readyState >= 1 && Math.abs(v.currentTime - t.cur) > 1) v.currentTime = t.cur;
  if (t.paused && !v.paused) v.pause(); else if (!t.paused && v.paused) v.play().catch(() => {});
}
function vToggle() {
  const tg = vTarget(); if (!tg) return;
  const t = vNow(tg), paused = t ? t.paused : tg.ctl.state !== 'play';
  tg.ctl.state = paused ? 'play' : 'pause'; tg.ctl.nudge = Date.now();
  if (t) { t.paused = !paused; vHold = Date.now() + 700; }
  send(); followPreview();
}
function seekTo(sec) {
  const tg = vTarget(); if (!tg) return;
  const t = vNow(tg), dur = t ? t.dur : 0;
  sec = Math.max(0, dur > 0 ? Math.min(sec, dur - 0.3) : sec);
  tg.ctl.seek = { t: sec, n: ++seekN };
  if (t) t.cur = sec;
  vHold = Date.now() + 900;   // the next report may still be from before the jump
  send(); followPreview();
}
function seekBy(d) { const t = vNow(); if (t) seekTo(t.cur + d); }
window.gh.on('media-time', (t) => {
  if (t && vTime && t.key === vTime.key && Date.now() < vHold) return;
  vTime = t ? { ...t, at: Date.now(), src: 'projector' } : null;
  drawPlayBar(); syncPreviewVideo();
});
// no word from the projector (screen turned off, practice mode, OBS only): the preview keeps the time
setInterval(() => {
  const tg = vTarget(); if (!tg) return;
  if (vTime && vTime.key === tg.key && vTime.src === 'projector' && Date.now() - vTime.at < 1500) return;
  if (Date.now() < vHold) return;
  const v = previewVideo(tg);
  if (v && v.readyState >= 1) vTime = { key: tg.key, cur: v.currentTime, dur: isFinite(v.duration) ? v.duration : 0, paused: v.paused, at: Date.now(), src: 'preview' };
  drawPlayBar();
}, 500);
$('qpToggle').onclick = () => vToggle();
$('qpBack').onclick = () => seekBy(-10);
$('qpFwd').onclick = () => seekBy(10);
$('qpSeek').addEventListener('input', () => { seeking = true; drawPlayBar(); });
$('qpSeek').addEventListener('change', (e) => { seeking = false; seekTo(+e.target.value); e.target.blur(); });
$('mPlay').onclick = () => vToggle();
$('mBack').onclick = () => canvaStep(-1);
$('mFwd').onclick = () => canvaStep(1);
$('mRestart').onclick = () => mediaCmd('restart');
$('cueGo').onclick = goLiveCue;
$('cueRemove').onclick = () => setCue(null);
$('cueMute').onclick = () => { const v = $('cuePv').querySelector('video'); if (!v) return; v.muted = !v.muted; $('cueMute').textContent = v.muted ? '🔇 Preview muted' : '🔊 Preview on'; };
$('mFolders').onclick = async (e) => {
  if (e.target.closest('#mNewFolder')) { const n = prompt('Name for the new folder (for example Christmas):'); if (n) { try { mediaLib = await window.gh.invoke('media-folder', { action: 'add', name: n }); mFolder = n.trim(); drawMedia(); } catch (err) { toast(errText(err)); } } return; }
  const b = e.target.closest('[data-f]'); if (b) { mFolder = b.dataset.f; drawMedia(); }
};
$('mRename').onclick = async () => { const n = prompt('New name for this folder:', mFolder); if (n && n !== mFolder) { mediaLib = await window.gh.invoke('media-folder', { action: 'rename', name: mFolder, to: n }); mFolder = n.trim(); drawMedia(); } };
$('mDelFolder').onclick = async () => { const n = mediaItems(mFolder, true).length; if (!confirm(`Delete the folder "${mFolder}"${n ? ` and the ${n} file${n === 1 ? '' : 's'} in it` : ''}? Files are removed from GH Show only; your original files stay where they were.`)) return; mediaLib = await window.gh.invoke('media-folder', { action: 'delete', name: mFolder }); mFolder = 'All files'; drawMedia(); };
const addTarget = () => (['All files', 'Built-in'].includes(mFolder) ? (mediaLib.folders[0] || 'Backgrounds') : mFolder);
$('mAdd').onclick = async () => { const r = await window.gh.invoke('media-add', { folder: addTarget() }); if (r) { mediaLib = r; drawMedia(); toast(`Added ${r.added.length} file${r.added.length === 1 ? '' : 's'}.`); } };
const isOnline = (x) => !!x && (x.type === 'youtube' || x.type === 'facebook' || x.type === 'canva');
const onlinePage = (x) => (x.type === 'canva' ? `canva.html?u=${encodeURIComponent(x.url)}` : x.type === 'facebook' ? `fb.html?href=${encodeURIComponent(x.href)}` : `yt.html?v=${encodeURIComponent(x.ytId)}&start=${x.start || 0}`);
// YouTube and Facebook links: nothing is downloaded; the video plays from YouTube when it goes live
function openYt() { $('ytLink').value = ''; $('ytName').value = ''; $('ytErr').textContent = ''; $('ytDlg').showModal(); setTimeout(() => $('ytLink').focus(), 50); }
$('mYt').onclick = openYt;
$('mType').onclick = async (e) => { const b = e.target.closest('[data-mt]'); if (!b) return; cfg = await window.gh.invoke('set-config', { mediaFilter: b.dataset.mt }); drawMedia(); };
$('mSearch').addEventListener('input', () => { mQuery = $('mSearch').value; drawMedia(); });
document.querySelector('.mview').onclick = async (e) => { const b = e.target.closest('[data-mv]'); if (!b) return; cfg = await window.gh.invoke('set-config', { mediaTiles: b.dataset.mv }); drawMedia(); };
$('ytCancel').onclick = () => $('ytDlg').close();
$('ytLink').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('ytAdd').click(); });
$('ytAdd').onclick = async () => {
  $('ytErr').textContent = 'Adding…';
  try {
    const r = await window.gh.invoke('media-youtube', { link: $('ytLink').value, name: $('ytName').value.trim(), folder: ['All files', 'Built-in'].includes(mFolder) ? '' : mFolder });
    mediaLib = r; const x = mediaLib.items.find((i) => i.id === r.added[0].id);
    mFolder = x.folder; $('ytDlg').close(); setCue(x); toast(`Added "${x.name}". It is cued: check it in Next, then Go live.`);
  } catch (e) { $('ytErr').textContent = errText(e); }
};
// messages from the YouTube player (errors, video ended)
window.addEventListener('message', (e) => {
  const m = e.data || {}; if (!m.ghyt) return;
  if (m.error) toast(m.error);
});
$('mAddFolder').onclick = async () => { const r = await window.gh.invoke('media-add', { wholeFolder: true }); if (r) { mediaLib = r; mFolder = r.added[0] ? r.added[0].folder : mFolder; drawMedia(); toast(`Added ${r.added.length} file${r.added.length === 1 ? '' : 's'}.`); } };
$('mDrop').ondragover = (e) => { e.preventDefault(); $('mDrop').classList.add('over'); };
$('mDrop').ondragleave = () => $('mDrop').classList.remove('over');
$('mDrop').ondrop = async (e) => {
  e.preventDefault(); $('mDrop').classList.remove('over');
  const paths = [...e.dataTransfer.files].map((f) => window.gh.pathFor(f)).filter(Boolean);
  if (!paths.length) return;
  const r = await window.gh.invoke('media-drop', { paths, folder: addTarget() });
  mediaLib = r; drawMedia(); toast(`Added ${r.added.length} file${r.added.length === 1 ? '' : 's'}.`);
};
function showMenu(x, at, fromQueue) {
  if (!x) return;
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  const m = document.createElement('div'); m.className = 'menu';
  m.style.left = Math.min(at.x, innerWidth - 220) + 'px'; m.style.top = Math.min(at.y, innerHeight - 200) + 'px';
  const builtIn = String(x.id).startsWith('bi:'), still = x.type === 'image' || x.type === 'video', own = x.type === 'canva' || x.type === 'doc';
  const qi = queueIds().indexOf(x.id);
  const isStop = (cfg.stopShows === 'media') && cfg.stopMedia && cfg.stopMedia.id === x.id;
  m.innerHTML = (qi >= 0 ? '<button data-a="q">Take out of today\'s queue</button>' : '<button data-a="q">Put in today\'s queue</button>')
    + (fromQueue && qi > 0 ? '<button data-a="ql">Move earlier in the queue</button>' : '')
    + (fromQueue && qi >= 0 && qi < queueIds().length - 1 ? '<button data-a="qr">Move later in the queue</button>' : '')
    + (x.type === 'doc' ? '<button data-a="set">Add to this service\'s set list</button>' : '')
    + (x.type === 'doc' && x.src === 'PowerPoint' ? `<button data-a="ppt">${x.ppt ? '✓ Plays in PowerPoint' : 'Play in PowerPoint (keeps effects)'}</button>` : '')
    + (x.type === 'canva' ? '<button data-a="cvpages">Show its pages</button><button data-a="cvedit">Edit in Canva ↗</button>' : '')
    + (still ? `<button data-a="bg">${bgId() === x.id ? '✓ The background now' : 'Use as background'}</button>` : '')
    + (still ? `<button data-a="stop">${isStop ? '✓ Shown after Stop presenting' : 'Show after Stop presenting'}</button>` : '')
    + (builtIn ? '' : `${own ? '' : '<button data-a="move">Move to folder…</button>'}<button data-a="rename">Rename…</button><button data-a="del">Remove from GH Show</button>`);
  document.body.appendChild(m);
  const close = () => { m.remove(); document.removeEventListener('click', close, true); };
  setTimeout(() => document.addEventListener('click', close, true), 0);
  m.onclick = async (e) => {
    const a = e.target.dataset.a; close();
    if (a === 'q') toggleQueue(x.id);
    if (a === 'ql' || a === 'qr') { const q = queueIds().slice(), j = qi + (a === 'ql' ? -1 : 1); [q[qi], q[j]] = [q[j], q[qi]]; saveQueue(q); }
    if (a === 'set') addToService({ t: 'doc', id: x.id });
    if (a === 'ppt') {
      if (!x.source) { toast(`Remove "${x.name}" and add the file again, then choose Play in PowerPoint.`, 9000); return; }
      mediaLib = await window.gh.invoke('media-update', { id: x.id, patch: { ppt: !x.ppt } });
      if (song && song.id === `doc|${x.id}`) openSong(docItem(docById(x.id)));
      drawFiles(); drawQueue();
      toast(x.ppt ? `"${x.name}" shows as still pictures.` : `"${x.name}" now plays in PowerPoint. Click a slide to show it.`);
    }
    if (a === 'cvpages') openCanva(x);
    if (a === 'cvedit') canvaEdit(x);
    if (a === 'bg' && bgId() !== x.id) setBackground(x);
    if (a === 'stop') {
      if (isStop) { cfg = await window.gh.invoke('set-config', { stopShows: 'logo' }); toast('Stop presenting shows the logo again.'); }
      else { cfg = await window.gh.invoke('set-config', { stopShows: 'media', stopMedia: { id: x.id } }); toast(`"${x.name}" shows when you press Stop presenting.`); }
      drawMedia(); if (stopped) { const r = resumeState; stopped = false; stopPresenting(); resumeState = r; }
    }
    if (a === 'move') { const f = prompt(`Move "${x.name}" to which folder?\n${mediaLib.folders.join(', ')}`, x.folder); if (f) { mediaLib = await window.gh.invoke('media-update', { id: x.id, patch: { folder: f.trim() } }); drawMedia(); } }
    if (a === 'rename') { const n = prompt('New name:', x.name); if (n) { mediaLib = await window.gh.invoke('media-update', { id: x.id, patch: { name: n } }); drawMedia(); drawFiles(); drawQueue(); drawSet(); } }
    if (a === 'del' && confirm(`Remove "${x.name}" from GH Show?${x.type === 'doc' ? ' Your original file stays where it was.' : ''}`)) {
      if (cue && cue.id === x.id) setCue(null);
      if (song && (song.id === `doc|${x.id}` || song.id === `canva|${x.id}`)) { song = null; slides = []; $('songTitle').textContent = ''; $('songSub').textContent = ''; drawCards(); }
      mediaLib = await window.gh.invoke('media-remove', { id: x.id });
      if (qi >= 0) await saveQueue(queueIds().filter((q) => q !== x.id));
      drawMedia(); drawFiles(); drawQueue(); drawSet();
    }
  };
}
$('mGrid').onclick = (e) => {
  const qb = e.target.closest('[data-q]');
  if (qb) { e.stopPropagation(); toggleQueue(qb.dataset.q); return; }
  const more = e.target.closest('[data-more]');
  if (more) { e.stopPropagation(); showMenu(mediaLib.items.find((i) => i.id === more.dataset.more), { x: e.clientX, y: e.clientY }); return; }
  const t = e.target.closest('[data-mid]'); if (!t) return;
  const x = [...builtInMedia(), ...mediaLib.items].find((i) => i.id === t.dataset.mid);
  if (x) setCue(x);
};
$('mGrid').oncontextmenu = (e) => { const t = e.target.closest('[data-mid]'); if (!t) return; const x = [...mediaLib.items, ...builtInMedia()].find((i) => i.id === t.dataset.mid); if (!x) return; e.preventDefault(); showMenu(x, { x: e.clientX, y: e.clientY }); };

/* ---------------- Canva & files ---------------- */

function drawFiles() {
  const row = (x, thumb, sub) => `<li data-fid="${esc(x.id)}" class="${(cue && cue.id === x.id) || (liveMedia && liveMedia.id === x.id) || (song && (song.id === `doc|${x.id}` || song.id === `canva|${x.id}`)) ? 'cur' : ''}">${thumb}<span class="t"><b>${esc(x.name)}</b><small>${esc(sub)}</small></span>
    <button class="qadd${inQueue(x.id) ? ' on' : ''}" data-q="${esc(x.id)}" title="${inQueue(x.id) ? 'In today\'s queue. Click to take it out.' : 'Put in today\'s queue'}">${inQueue(x.id) ? '✓ Queued' : '＋ Queue'}</button><button class="add" data-fmore="${esc(x.id)}" title="More" aria-label="More for ${esc(x.name)}">⋯</button></li>`;
  const cv = mediaLib.items.filter((x) => x.type === 'canva'), dc = mediaLib.items.filter((x) => x.type === 'doc');
  $('cvList').innerHTML = cv.map((x) => row(x, x.pages && x.pages.length ? `<img class="fth" src="${x.pages[0].url}?${x.pagesAt || ''}" alt="">` : '<span class="fth cvth">Canva</span>', `Canva design${x.pages ? ` · ${x.pages.length} page${x.pages.length === 1 ? '' : 's'}` : ''} · plays from the internet`)).join('');
  $('docList').innerHTML = dc.map((x) => row(x, `<img class="fth" src="${x.url}" alt="">`, docItem(x).sub)).join('');
}
async function addCanva() {
  const link = $('cvLink').value.trim();
  if (!link) { $('cvLink').focus(); return; }
  $('cvAdd').disabled = true; $('cvMsg').classList.remove('err'); $('cvMsg').textContent = 'Adding…';
  try {
    const r = await window.gh.invoke('canva-add', { link });
    mediaLib = r; const x = r.added[0];
    $('cvLink').value = '';
    await saveQueue([...queueIds(), x.id]);
    $('cvMsg').textContent = `Added "${x.name}" and put it in today's queue.${r.wasEdit ? ' That was an edit link, so GH Show uses the view link instead: in Canva, set Share → Access to "Anyone with the link" so the projector can open it.' : ''}`;
  } catch (e) { $('cvMsg').classList.add('err'); $('cvMsg').textContent = errText(e); }
  finally { $('cvAdd').disabled = false; }
}
$('cvAdd').onclick = addCanva;
$('cvLink').addEventListener('keydown', (e) => { if (e.key === 'Enter') addCanva(); });
async function addDocs(paths) {
  const r = await window.gh.invoke('doc-add', paths ? { paths } : {});
  if (!r) return;
  mediaLib = r;
  const ids = [...r.added.map((x) => x.id), ...(r.toMedia || []).map((x) => x.id)];
  if (ids.length) await saveQueue([...queueIds(), ...ids.filter((id) => !inQueue(id))]);
  drawMedia(); drawFiles();
  const msg = [];
  if (r.added.length) msg.push(`Added ${r.added.map((x) => `"${x.name}"`).join(', ')} and put ${r.added.length === 1 ? 'it' : 'them'} in today's queue.`);
  if ((r.toMedia || []).length) msg.push(`${r.toMedia.length} photo or video file${r.toMedia.length === 1 ? '' : 's'} went to the Media tab and the queue.`);
  if (r.errors.length) msg.push(...r.errors);
  $('fMsg').hidden = !msg.length; $('fMsg').textContent = msg.join(' ');
  $('fMsg').classList.toggle('err', !!r.errors.length && !r.added.length);
  if (r.added.length === 1) openSong(docItem(docById(r.added[0].id)));
}
$('fDrop').onclick = () => addDocs();
$('fDrop').ondragover = (e) => { e.preventDefault(); $('fDrop').classList.add('over'); };
$('fDrop').ondragleave = () => $('fDrop').classList.remove('over');
$('fDrop').ondrop = (e) => {
  e.preventDefault(); $('fDrop').classList.remove('over');
  const paths = [...e.dataTransfer.files].map((f) => window.gh.pathFor(f)).filter(Boolean);
  if (paths.length) addDocs(paths);
};
window.gh.on('doc-progress', (p) => {
  if (!p) return;
  $('fMsg').hidden = false; $('fMsg').classList.remove('err');
  $('fMsg').textContent = p.of ? `Getting "${p.name}" ready: page ${p.page} of ${p.of}…` : `Opening "${p.name}"… A big PowerPoint can take a minute.`;
});
const filesClick = (e) => {
  const q = e.target.closest('[data-q]');
  if (q) { e.stopPropagation(); toggleQueue(q.dataset.q); return; }
  const more = e.target.closest('[data-fmore]');
  if (more) { e.stopPropagation(); showMenu(mediaLib.items.find((i) => i.id === more.dataset.fmore), { x: e.clientX, y: e.clientY }); return; }
  const li = e.target.closest('[data-fid]'); if (li) useItem(mediaLib.items.find((i) => i.id === li.dataset.fid));
};
const filesMenu = (e) => { const li = e.target.closest('[data-fid]'); if (!li) return; e.preventDefault(); showMenu(mediaLib.items.find((i) => i.id === li.dataset.fid), { x: e.clientX, y: e.clientY }); };
['cvList', 'docList'].forEach((id) => { $(id).addEventListener('click', filesClick); $(id).addEventListener('contextmenu', filesMenu); });

/* ---------------- logo ---------------- */

function logoObj() {
  const L = cfg.logo || {};
  const m = L.id && L.id !== 'seal' ? mediaLib.items.find((x) => x.id === L.id) : null;
  return { url: m ? m.url : logo, type: m ? m.type : 'image', size: L.size || 'Centered', bg: L.bg || '#000000' };
}
function drawLogo() {
  const L = cfg.logo || {};
  const list = [{ id: 'seal', name: 'Church seal', type: 'image', url: logo }, ...mediaLib.items.filter((x) => x.folder === 'Logos')];
  const cur = L.id || 'seal';
  $('lgList').innerHTML = list.map((x) => `<button class="lgitem${x.id === cur ? ' on' : ''}" data-lg="${esc(x.id)}"><span class="lt" style="background:${L.bg || '#000'}">${x.type === 'video' ? `<video src="${x.url}" muted autoplay loop></video>` : `<img src="${x.url}" alt="">`}</span><b>${esc(x.name)}</b>${x.id === cur ? '<span class="kchip">In use</span>' : ''}</button>`).join('');
  const o = logoObj();
  $('lgPrev').className = 'lgprev' + (o.size === 'Full screen' ? ' full' : '');
  $('lgPrev').style.background = o.bg;
  $('lgPrev').innerHTML = o.type === 'video' ? `<video src="${o.url}" muted autoplay loop></video>` : `<img src="${o.url}" alt="">`;
  $('lgSize').innerHTML = ['Centered', 'Full screen'].map((x) => `<button class="${o.size === x ? 'on' : ''}" data-sz="${x}">${x}</button>`).join('');
  $('lgBg').innerHTML = [['Black', '#000000'], ['Navy', '#0b1230'], ['Charcoal', '#1d2027'], ['White', '#ffffff']].map(([n, h]) => `<button class="${o.bg === h ? 'on' : ''}" data-bgc="${h}" title="${n}" aria-label="${n}" style="background:${h}"></button>`).join('');
  $('lgStage').value = L.stage || 'stage';
}
async function setLogo(patch) { cfg = await window.gh.invoke('set-config', { logo: { ...(cfg.logo || {}), ...patch } }); drawLogo(); send(); }
function openLogo() { drawLogo(); $('logoDlg').showModal(); }
$('lgList').onclick = (e) => { const b = e.target.closest('[data-lg]'); if (b) setLogo({ id: b.dataset.lg }); };
$('lgSize').onclick = (e) => { const b = e.target.closest('[data-sz]'); if (b) setLogo({ size: b.dataset.sz }); };
$('lgBg').onclick = (e) => { const b = e.target.closest('[data-bgc]'); if (b) setLogo({ bg: b.dataset.bgc }); };
$('lgStage').onchange = () => setLogo({ stage: $('lgStage').value });
$('lgAdd').onclick = async () => { const r = await window.gh.invoke('media-add', { folder: 'Logos' }); if (r && r.added.length) { mediaLib = r; await setLogo({ id: r.added[0].id }); drawMedia(); } };
$('lgDone').onclick = () => $('logoDlg').close();

/* ---------------- shortcut editor ---------------- */

function drawKeys() {
  const groups = [...new Set(ACTIONS.map((a) => a[0]))];
  $('kGroups').innerHTML = groups.map((g) => `<div><h3>${g}</h3><ul>${ACTIONS.filter((a) => a[0] === g).map(([, id, label, def]) => `<li data-act="${id}" class="${listenFor === id ? 'listen' : ''}"><span>${esc(label)}</span>${(listenFor === id ? ['…'] : ((cfg.keys || {})[id] || def)).map((c) => `<span class="kc">${esc(keyLabel(c))}</span>`).join('')}</li>`).join('')}</ul></div>`).join('');
}
function openKeys() { listenFor = null; $('kMsg').hidden = true; drawKeys(); $('keysDlg').showModal(); }
$('kGroups').onclick = (e) => { const li = e.target.closest('[data-act]'); if (!li) return; listenFor = li.dataset.act; $('kMsg').hidden = false; $('kMsg').textContent = `Press a key for "${ACTIONS.find((a) => a[1] === listenFor)[2]}" — or Esc to cancel.`; drawKeys(); };
async function captureKey(e) {
  e.preventDefault(); e.stopPropagation();
  const c = comboOf(e);
  if (!c) return;
  const id = listenFor; listenFor = null;
  if (c === 'Escape') { $('kMsg').hidden = true; drawKeys(); return; }
  if (/^[1-9]$/.test(c)) { $('kMsg').textContent = 'Number keys 1–9 are kept for Verse 1–9. Pick another key.'; drawKeys(); return; }
  const keys = { ...(cfg.keys || {}) };
  const owner = [...keymap()].find(([k, a]) => k === c && a !== id);
  let note = '';
  if (owner) {
    const [, oid] = owner; const def = ACTIONS.find((a) => a[1] === oid)[3];
    keys[oid] = (keys[oid] || def).filter((k) => k !== c);
    note = ` It was used by "${ACTIONS.find((a) => a[1] === oid)[2]}", which no longer has it.`;
  }
  keys[id] = [c];
  cfg = await window.gh.invoke('set-config', { keys });
  $('kMsg').textContent = `${keyLabel(c)} is now "${ACTIONS.find((a) => a[1] === id)[2]}".${note}`;
  drawKeys();
}
$('kReset').onclick = async () => { cfg = await window.gh.invoke('set-config', { keys: {} }); listenFor = null; $('kMsg').hidden = false; $('kMsg').textContent = 'All shortcuts are back to the defaults.'; drawKeys(); };
$('kDone').onclick = () => { listenFor = null; $('keysDlg').close(); };

/* ---------------- updates from GitHub ---------------- */

let upd = null;
function drawUpdate(st) {
  if (st) upd = st; st = upd || {};
  $('updCur').textContent = 'This computer has version ' + (st.current || '?');
  $('updState').textContent = {
    dev: 'Updates work in the installed app only.', idle: 'Not checked yet.', checking: 'Checking GitHub…', none: 'GH Show is up to date.',
    available: `Version ${st.version} is available.`, downloading: `Downloading version ${st.version || ''}… ${st.percent || 0}%`,
    ready: `Version ${st.version} is downloaded. It installs when you restart GH Show.`, error: st.message || 'Could not check for updates.',
  }[st.state] || '—';
  $('updBar').hidden = st.state !== 'downloading'; $('updPct').style.width = (st.percent || 0) + '%';
  $('updNotes').hidden = !st.notes || !['available', 'downloading', 'ready'].includes(st.state); $('updNotes').textContent = st.notes ? "What's new: " + st.notes : '';
  $('updDownload').hidden = st.state !== 'available';
  $('updInstall').hidden = st.state !== 'ready';
  $('updCheck').disabled = st.state === 'checking' || st.state === 'downloading';
  $('updAuto').checked = cfg.autoUpdate !== false;
  $('chipUpdate').hidden = st.state !== 'ready';
  $('chipUpdate').textContent = st.state === 'ready' ? `⬆ Update ready · ${st.version}` : '';
}
async function installUpdate() {
  const busy = mode === 'media' || (liveSong && mode === 'lyrics' && !stopped);
  if (!confirm(`Restart GH Show now to install version ${upd.version}?\n\n${busy ? 'Something is on the projector right now. The screens go dark for about half a minute.\n\n' : ''}Your songs, settings and service stay as they are.`)) return;
  await window.gh.invoke('clean-exit');
  await window.gh.invoke('update-install');
}
window.gh.on('update', drawUpdate);
$('updCheck').onclick = async () => drawUpdate(await window.gh.invoke('update-check'));
$('updDownload').onclick = async () => drawUpdate(await window.gh.invoke('update-download'));
$('updInstall').onclick = installUpdate;
$('chipUpdate').onclick = installUpdate;
$('updAuto').onchange = async () => { cfg = await window.gh.invoke('set-config', { autoUpdate: $('updAuto').checked }); };

/* ---------------- OBS lower third ---------------- */

const OB_DEF = { font: 'Inter', px: 46, weight: 'Bold', color: '#ffffff', caps: false, band: 'Box', bandColor: '#080a0e', bandOpacity: 72, pos: 'Bottom', align: 'Center', margin: 5, full: false, showRef: true, showSlides: true, keepOnBlack: true };
let obSaveT = null;
function obStyle() { return { ...OB_DEF, ...(cfg.obsStyle || {}) }; }
async function obSet(patch) {
  cfg.obsStyle = { ...obStyle(), ...patch };
  drawObs(); send();   // the preview and OBS change right away
  clearTimeout(obSaveT); obSaveT = setTimeout(async () => { cfg = await window.gh.invoke('set-config', { obsStyle: cfg.obsStyle }); }, 400);
}
function drawObs() {
  const st = obStyle();
  const seg = (host, opts, key) => { $(host).innerHTML = opts.map(([v, l]) => `<button class="${st[key] === v ? 'on' : ''}" data-ok="${key}" data-ov="${v}">${l}</button>`).join(''); };
  seg('obWeight', [['Regular', 'Regular'], ['Bold', 'Bold'], ['Extra', 'Extra']], 'weight');
  seg('obBand', [['Box', 'Box'], ['Fade', 'Fade'], ['None', 'No band']], 'band');
  seg('obPos', [['Bottom', 'Bottom'], ['Top', 'Top']], 'pos');
  seg('obAlign', [['Left', 'Left'], ['Center', 'Center'], ['Right', 'Right']], 'align');
  if (document.activeElement !== $('obPx')) $('obPx').value = st.px;
  $('obBandColor').value = st.bandColor; $('obOpacity').value = st.bandOpacity; $('obMargin').value = st.margin;
  $('obFull').checked = !!st.full; $('obKeep').checked = st.keepOnBlack !== false; $('obRef').checked = st.showRef !== false; $('obSlides').checked = st.showSlides !== false;
  $('obColors').innerHTML = [['White', '#ffffff'], ['Cream', '#fff1c9'], ['Gold', '#ffcf6b'], ['Sky', '#bfe3ff']].map(([n, h]) => `<button data-obcolor="${h}" title="${n}" aria-label="${n}" style="width:36px;height:36px;padding:0;border-radius:50%;background:${h};border:3px solid ${st.color === h ? 'var(--accent)' : 'var(--line)'}"></button>`).join('') + `<button data-obcaps="1" class="${st.caps ? 'on' : ''}">ALL CAPS</button>`;
  const fonts = [...new Set([...(cfg.favoriteFonts || []), ...BUNDLED_FONTS, st.font, ...(sysFonts || [])])];
  if ($('obFont').options.length !== fonts.length) $('obFont').innerHTML = fonts.map((f) => `<option>${esc(f)}</option>`).join('');
  $('obFont').value = st.font;
}
function sizeObPrev() { const box = $('obPrev').parentElement; $('obPrev').style.transform = `scale(${box.clientWidth / 1920})`; }
async function openObs() {
  const port = (phones && phones.port) || 5050;
  $('obPrev').src = `http://127.0.0.1:${port}/broadcast?sample=1&checker=1`;
  drawObs(); $('obsDlg').showModal(); requestAnimationFrame(sizeObPrev);
  await loadFonts(); drawObs();
}
window.addEventListener('resize', () => { if ($('obsDlg').open) sizeObPrev(); });
$('btnObsLook').onclick = () => { $('phonesDlg').close(); openObs(); };
$('obDone').onclick = () => { $('obsDlg').close(); $('obPrev').src = 'about:blank'; };
$('obsDlg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ok]'); if (b) return obSet({ [b.dataset.ok]: b.dataset.ov });
  const c = e.target.closest('[data-obcolor]'); if (c) return obSet({ color: c.dataset.obcolor });
  if (e.target.closest('[data-obcaps]')) obSet({ caps: !obStyle().caps });
});
$('obPx').oninput = () => { const v = Math.round(+$('obPx').value); if (v >= 20 && v <= 200) obSet({ px: v }); };
$('obFont').onchange = () => obSet({ font: $('obFont').value });
$('obBandColor').oninput = () => obSet({ bandColor: $('obBandColor').value });
$('obOpacity').oninput = () => obSet({ bandOpacity: +$('obOpacity').value });
$('obMargin').oninput = () => obSet({ margin: +$('obMargin').value });
$('obFull').onchange = () => obSet({ full: $('obFull').checked });
$('obKeep').onchange = () => obSet({ keepOnBlack: $('obKeep').checked });
$('obRef').onchange = () => obSet({ showRef: $('obRef').checked });
$('obSlides').onchange = () => obSet({ showSlides: $('obSlides').checked });

/* ---------------- quick messages ---------------- */

const QM = [
  { icon: '🚗', label: 'Parking', hint: 'A car is blocking or has its lights on', tag: 'Plate number', text: (t) => `The owner of the car with plate ${t || '[PLATE]'}, please move your car. It is blocking the gate.` },
  { icon: '🙋', label: 'Ushers or team', hint: 'Call ushers, sound team or medic', tag: '', text: () => 'Ushers, please come to the back of the hall.' },
  { icon: '👶', label: 'Nursery', hint: 'Call a parent to the nursery', tag: 'Child number', text: (t) => `Parents of child #${t || '[NUMBER]'}, please come to the nursery.` },
  { icon: '📱', label: 'Find a person', hint: 'Someone is looking for them', tag: 'Name', text: (t) => `${t || '[NAME]'}, please check your phone or come to the welcome desk.` },
  { icon: '✏️', label: 'Custom message', hint: 'Type anything you need', tag: '', text: () => '' },
];
let qmType = 0;
const qmLog = [];
function drawQuick() {
  $('qmTypes').innerHTML = QM.map((q, i) => `<button class="${i === qmType ? 'sel' : ''}" data-q="${i}"><span style="font-size:18px">${q.icon}</span><span><b>${q.label}</b><br><small class="muted">${q.hint}</small></span></button>`).join('');
  const q = QM[qmType];
  $('qmTagRow').hidden = !q.tag; $('qmTagLabel').textContent = q.tag;
  $('qmText').value = q.text($('qmTag').value.trim());
  $('qmLog').textContent = qmLog.length ? 'This service: ' + qmLog.slice(-4).map((x) => `${x.kind} ${x.at}`).join(' · ') : '';
}
function showQuick(m) {
  clearTimeout(qmTimer);
  qmsg = { text: m.text, icon: m.icon || '', pos: m.pos || 'bottom', obs: !!m.obs };
  qmLog.push({ kind: m.kind || 'Message', at: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) });
  const secs = m.secs === undefined ? 60 : +m.secs;
  if (secs > 0) qmTimer = setTimeout(clearQuick, secs * 1000);
  $('btnQuick').classList.add('on'); send();
}
function clearQuick() { clearTimeout(qmTimer); qmsg = null; $('btnQuick').classList.remove('on'); send(); }
function openQuick() { $('qmTag').value = ''; drawQuick(); $('quickDlg').showModal(); }
$('btnQuick').onclick = openQuick;
$('qmTypes').onclick = (e) => { const b = e.target.closest('[data-q]'); if (b) { qmType = +b.dataset.q; $('qmTag').value = ''; drawQuick(); } };
$('qmTag').oninput = () => { $('qmText').value = QM[qmType].text($('qmTag').value.trim()); };
$('qmCancel').onclick = () => $('quickDlg').close();
$('qmShow').onclick = () => { const text = $('qmText').value.trim(); if (!text) return; showQuick({ text, icon: QM[qmType].icon, kind: QM[qmType].label, pos: $('qmPos').value, secs: $('qmFor').value, obs: $('qmObs').checked }); $('quickDlg').close(); };
$('qmClear').onclick = () => { clearQuick(); $('quickDlg').close(); };

/* ---------------- phones, OBS and the worship leader ---------------- */

async function drawPhones(info) {
  phones = info || await window.gh.invoke('phones-info');
  const a = phones.addresses[0];
  $('phQr').src = phones.qr || ''; $('phQr').hidden = !phones.qr;
  $('phAddr').textContent = a ? a.url.replace('http://', '') + '/r' : 'No network found';
  $('phPin').innerHTML = String(phones.pin || '').split('').map((d) => `<span>${d}</span>`).join('');
  $('phAllow').checked = !!phones.allowNew;
  $('phObsLyrics').checked = !!phones.obsLyrics; $('phObsMain').checked = !!phones.obsMain;
  $('phObsL').textContent = a ? a.url + '/broadcast' : '—'; $('phObsM').textContent = a ? a.url + '/projector' : '—';
  $('phErr').textContent = phones.error || (phones.addresses.length > 1 ? `This computer has ${phones.addresses.length} network connections; if a link doesn't open, try: ${phones.addresses.slice(1).map((x) => x.url.replace('http://', '')).join(', ')}` : '');
  $('phDevices').innerHTML = phones.devices.length ? phones.devices.map((d) => `<li><span class="on${d.online ? ' y' : ''}" title="${d.online ? 'Connected now' : 'Not connected'}"></span><span class="t"><b>${esc(d.name)}</b><small>${d.online ? 'Connected now' : 'Last seen ' + ago(d.lastSeen)}</small></span>
    <select data-dev="${esc(d.id)}" aria-label="Role for ${esc(d.name)}">${[['remote', 'Full control'], ['leader', 'Worship leader'], ['speaker', 'Speaker'], ['stage', 'Stage view'], ['nursery', 'Messages']].map(([v, l]) => `<option value="${v}"${d.role === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <button data-rmdev="${esc(d.id)}">Remove</button></li>`).join('') : '<li class="muted small">No phones yet. Scan the QR code with a phone on the church Wi-Fi.</li>';
  $('phFollow').checked = !!phones.followLeader;
  $('phFollowNote').textContent = phones.leaderReady ? 'When a Leader uses Lead mode in GH Song Book, the projector moves to the same song and part.' : 'Instant leader mode is not set up in GH Song Book yet (an Admin does it in GH Song Book Settings).';
  drawChips();
}
async function phonesSet(patch) { await drawPhones(await window.gh.invoke('phones-set', patch)); }
$('btnPhones').onclick = async () => { $('settings').close(); await drawPhones(); $('phonesDlg').showModal(); };
$('btnObsPhones').onclick = async () => { await drawPhones(); $('phonesDlg').showModal(); };
$('phDone').onclick = () => $('phonesDlg').close();
$('phNewPin').onclick = () => phonesSet({ newPin: true });
$('phAllow').onchange = () => phonesSet({ phonesAllowNew: $('phAllow').checked });
$('phObsLyrics').onchange = () => phonesSet({ obsLyrics: $('phObsLyrics').checked });
$('phObsMain').onchange = () => phonesSet({ obsMain: $('phObsMain').checked });
$('phFollow').onchange = () => phonesSet({ followLeader: $('phFollow').checked });
$('phonesDlg').addEventListener('click', (e) => { const c = e.target.closest('[data-copy]'); if (c) { window.gh.invoke('copy-text', $(c.dataset.copy).textContent); toast('Link copied.'); } });
$('phDevices').addEventListener('change', async (e) => { const s = e.target.closest('[data-dev]'); if (s) drawPhones(await window.gh.invoke('device-set', { id: s.dataset.dev, role: s.value })); });
$('phDevices').addEventListener('click', async (e) => { const b = e.target.closest('[data-rmdev]'); if (b && confirm('Remove this phone? It will need the PIN to connect again.')) drawPhones(await window.gh.invoke('device-set', { id: b.dataset.rmdev, remove: true })); });
window.gh.on('phones', (info) => { phones = { ...(phones || {}), ...info }; if ($('phonesDlg').open) drawPhones({ ...info, qr: phones.qr }); else drawChips(); });

// commands from phones
window.gh.on('remote-cmd', async ({ cmd, arg, from }) => {
  const media = (id) => [...mediaLib.items, ...builtInMedia()].find((x) => x.id === id);
  if (cmd === 'next') next();
  else if (cmd === 'prev') prev();
  else if (cmd === 'goto' && arg && typeof arg === 'object') {   // a slide of a given item (the open one, or the live one)
    if (song && arg.key === song.id) goLive(+arg.i);
    else if (liveSong && arg.key === liveSong.id) { openSong(liveSong); goLive(+arg.i); }
    else { const e = setEntries().find((x) => x.key === arg.key); if (e) { await openEntry(e); goLive(+arg.i); } }
  }
  else if (cmd === 'goto') { const it = liveSong || song; if (it && it !== song) openSong(it); goLive(+arg); }
  else if (cmd === 'preview') { const e = setEntries().find((x) => x.key === arg); if (e) await openEntry(e); else { const s = byId(arg); if (s) openSong(s); } }
  else if (cmd === 'nextSong') nextSong(1);
  else if (cmd === 'prevSong') nextSong(-1);
  else if (cmd === 'stop') stopPresenting();
  else if (cmd === 'bible' && arg) { $('bibRef').value = String(arg).slice(0, 60); await findVerse(String(arg)); if (!(song && song.kind === 'bible')) tellPhone($('bibMsg').textContent || 'That verse was not found.'); }
  else if (cmd === 'voiceShow' && arg && (arg.ref || arg.version)) await voicePut(arg.ref ? String(arg.ref).slice(0, 60) : null, !!arg.verse, arg.version ? String(arg.version).slice(0, 20) : null);   // heard by the voice laptop
  else if (cmd === 'bibleShow' && arg && arg.ref) {   // phone Bible list: load the chapter, show the verse tapped (Next goes on to the next verse)
    const vnum = (sl) => +((sl.label.match(/(\d+)(?:-\d+)?(?:\s*\(\d+\/\d+\))?$/) || [])[1] || 0);
    if (!(song && song.kind === 'bible' && song.entry && song.entry.ref === String(arg.ref))) { await findVerse(String(arg.ref)); }
    if (song && song.kind === 'bible') { const i = song.slides.findIndex((x) => vnum(x) === +arg.v); goLive(i >= 0 ? i : 0); }
    else tellPhone($('bibMsg').textContent || 'That chapter was not found.');
  }
  else if (cmd === 'canvaAdd' && arg && arg.link) {
    try {
      const r = await window.gh.invoke('canva-add', { link: String(arg.link).slice(0, 600) });
      mediaLib = r; const x = r.added[0]; drawMedia();
      if (!inQueue(x.id)) await saveQueue([...queueIds(), x.id]);
      catalogSig = ''; publishCatalog();
      if (arg.show) { goLiveMedia(x, 'play'); tellPhone(`Showing "${x.name}". Next and Back turn the pages.`); }
      else tellPhone(`Added "${x.name}" to Media and today's queue.${r.wasEdit ? ' In Canva, set Share → Access to "Anyone with the link".' : ''}`);
    } catch (e) { tellPhone(errText(e)); }
  }
  else if (cmd === 'addSong' && arg) { await addToService(String(arg)); }
  else if (cmd === 'mediaLive') { const x = media(arg); if (x) goLiveMedia(x, x.type === 'video' ? (x.sound ? 'play' : 'loop') : 'play'); }
  else if (cmd === 'mediaCue') { const x = media(arg); if (x) setCue(x); }
  else if (cmd === 'cueGo') goLiveCue();
  else if (cmd === 'mediaToggle') mediaCmd('toggle');
  else if (cmd === 'mediaRestart') mediaCmd('restart');
  else if (cmd === 'bg') { await setBackground(arg ? media(arg) : null); }
  else if (cmd === 'screen' && arg && (arg.role === 'projector' || arg.role === 'stage')) setScreenOn(arg.role, !!arg.on);
  else if (cmd === 'open') { const e = setEntries().find((x) => x.key === arg); if (e) { await openEntry(e); goLive(0); } }
  else if (cmd === 'clear' || cmd === 'black' || cmd === 'logo') setMode(cmd);
  else if (cmd === 'message' && arg && arg.text) { showQuick({ text: String(arg.text).slice(0, 300), icon: arg.icon, kind: arg.kind, pos: 'bottom', secs: 60, obs: false }); toast(`Message from ${from.name}: ${String(arg.text).slice(0, 60)}`); }
  else if (cmd === 'clearMessage') clearQuick();
});

// the worship leader in GH Song Book moved to a song or part
window.gh.on('leader', async (d) => {
  if (!cfg.followLeader && !(phones && phones.followLeader)) return;
  const s = byId(String(d.song)); if (!s) return;
  if (!song || song.id !== s.id) openSong(s);
  // GH Song Book names a split part "Verse · 2": go to the first slide of that split
  const m = String(d.sec || '').match(/^(.*?)(?:\s*·\s*(\d+))?$/);
  const want = (m ? m[1] : '').trim().toLowerCase(), pg = m && m[2] ? +m[2] - 1 : 0;
  let i = slides.findIndex((x) => x.part.toLowerCase() === want && (x.page || 0) === pg && x.pageFirst !== false);
  if (i < 0) i = slides.findIndex((x) => x.first && x.part.toLowerCase() === want);
  if (i < 0) i = 0;
  const cur = liveSong === song && liveSlides[liveIdx];
  if (cur && cur.part.toLowerCase() === want && (cur.page || 0) === pg) return;   // already there
  goLive(i);
});
window.gh.on('leader-status', (st) => { $('chipLeader').hidden = !st.message; $('chipLeader').className = 'chip ' + (st.ok ? 'ok' : 'warn'); $('chipLeader').lastChild.textContent = st.ok ? 'Following leader' : st.message; });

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

$('cards').addEventListener('click', (e) => {
  if (e.target.closest('[data-cvretry]') && song && song.kind === 'canva') { canvaPages(song.media, true); return; }
  const c = e.target.closest('.card'); if (!c) return;
  if (arranging && song && !song.kind) { selIdx = +c.dataset.i; drawCards(); return; }
  selIdx = -1; goLive(+c.dataset.i);
});
$('arrBtn').onclick = () => {
  if (!arranging && !serviceId) { toast('Pick a service in the Set list tab first: an arrangement belongs to a service.'); return; }
  arranging = !arranging; selIdx = arranging ? Math.max(0, liveSong === song ? liveIdx : 0) : -1;
  drawArrBar(); drawCards(); if (!arranging) toast(arrOf(song.id) ? 'Arrangement saved for this service.' : 'Back to the song\'s own order.');
};
$('arrReset').onclick = async () => { if (confirm('Go back to the song\'s own order for this service?')) { arranging = false; await setArr(S.buildSlides(song, { shift: shiftFor(song), maxLines: cfg.maxLines }), 'Back to the song\'s own order.'); drawArrBar(); } };
// Leader: make this arrangement the song's order in GH Song Book (skipped parts left out, blanks not saved)
$('arrSave').onclick = async () => {
  const keep = slides.filter((x) => !x.blank && !x.skip);
  const names = []; keep.forEach((x, i) => { if (x.first || !keep[i - 1] || keep[i - 1].part !== x.part) names.push(x.part); });
  if (!confirm(`Save this order to the song in GH Song Book for everyone?\n\norder: ${names.join(', ')}\n\nParts are saved in order; slides moved inside a part, skipped slides and blank slides are not.`)) return;
  const lines = song.text.split('\n'); const oi = lines.findIndex((l) => /^\s*order\s*:/i.test(l));
  const text = oi >= 0 ? lines.map((l, i) => (i === oi ? 'order: ' + names.join(', ') : l)).join('\n') : 'order: ' + names.join(', ') + '\n' + song.text;
  try { await saveSongText(text, 'Song order saved'); await saveArr(song.id, null); arranging = false; openSong(byId(song.id) || song); drawSet(); } catch (e) { toast(errText(e)); }
};
// drag a box to move it
let dragFrom = -1;
$('cards').addEventListener('dragstart', (e) => { const c = e.target.closest('.card'); if (!c || !arranging) return; dragFrom = +c.dataset.i; e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); });
$('cards').addEventListener('dragover', (e) => { if (dragFrom < 0) return; const c = e.target.closest('.card'); if (!c) return; e.preventDefault(); $('cards').querySelectorAll('.dropat').forEach((x) => x.classList.remove('dropat')); c.classList.add('dropat'); });
$('cards').addEventListener('dragend', () => { dragFrom = -1; $('cards').querySelectorAll('.dropat,.dragging').forEach((x) => x.classList.remove('dropat', 'dragging')); });
$('cards').addEventListener('drop', async (e) => {
  const c = e.target.closest('.card'); if (dragFrom < 0 || !c) return; e.preventDefault();
  const to = +c.dataset.i, from = dragFrom; dragFrom = -1; if (to === from) { drawCards(); return; }
  const list = slides.slice(); const [m] = list.splice(from, 1); list.splice(to, 0, m); selIdx = to;
  await setArr(list);
});
async function arrMove(i, to) { const list = slides.slice(); const [m] = list.splice(i, 1); list.splice(Math.max(0, Math.min(list.length, to)), 0, m); selIdx = Math.max(0, Math.min(list.length - 1, to)); await setArr(list); }

/* ---------------- one slide: right-click menu and double-click quick edit ---------------- */
const songSlide = (i) => (song && !song.kind ? slides[i] : null);
async function saveSongText(text, msg) {
  const s = { ...song, text: text.replace(/\s+$/, '') + '\n' };
  const local = String(s.id).startsWith('local-'), toSB = !local && canEditSB();
  lib = await window.gh.invoke('song-save', { song: s, where: toSB ? 'songbook' : 'local' });
  afterSongEdit(s.id);
  toast((msg || 'Saved') + (toSB ? ' · saved to GH Song Book.' : ' · saved on this computer.'));
}
let slEdIdx = -1;
function openSlideEdit(i) {
  const sl = songSlide(i); if (!sl) return;
  slEdIdx = i;
  $('slEdTitle').textContent = `Edit ${sl.label}`;
  $('slEdText').value = sl.rows.filter((r) => r.w.trim()).map((r) => r.w.trim()).join('\n');
  $('slEdWhere').textContent = String(song.id).startsWith('local-') || !canEditSB() ? 'Saved on this computer.' : 'Saved to GH Song Book too.';
  $('slEdErr').textContent = '';
  $('slEd').showModal(); $('slEdText').focus();
}
$('slEdCancel').onclick = () => $('slEd').close();
// Alt+Enter in the quick edit splits this slide in two right away
$('slEdText').addEventListener('keydown', (e) => { if (e.altKey && e.key === 'Enter') { e.preventDefault(); altEnterSplit($('slEdText')); $('slEdSave').click(); } });
$('slEdSave').onclick = async () => {
  const sl = songSlide(slEdIdx); if (!sl) return;
  // keep the original spacing of lines that weren't touched
  const orig = S.lyricsOnly(song.text.split('\n').slice(sl.range[0], sl.range[1] + 1).join('\n')).split('\n');
  const ed = $('slEdText').value.replace(/\s+$/, '').split('\n').map((l) => { const o = orig.find((x) => x.trim() === l.trim()); return o !== undefined ? o : l; }).join('\n');
  try { await saveSongText(S.editSlide(song.text, sl, ed), `${sl.label} changed`); $('slEd').close(); }
  catch (e) { $('slEdErr').textContent = errText(e); }
};
$('cards').addEventListener('dblclick', (e) => { const c = e.target.closest('.card'); if (arranging) return; if (c && songSlide(+c.dataset.i) && !songSlide(+c.dataset.i).blank) { e.preventDefault(); openSlideEdit(+c.dataset.i); } });

function arrMenu(e, i, sl) {
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  const m = document.createElement('div'); m.className = 'menu';
  m.style.left = Math.min(e.clientX, innerWidth - 260) + 'px'; m.style.top = Math.min(e.clientY, innerHeight - 280) + 'px';
  const repeat = slides.filter((x) => x === sl || (sigOf(x) === sigOf(sl) && !x.blank)).length > 1;
  m.innerHTML = `<div class="mh">This service only</div>${sl.blank ? '' : '<button data-a="rep">Repeat after this</button>'}<button data-a="skip">${sl.skip ? 'Show again (stop skipping)' : 'Skip this slide'}</button><button data-a="start">Move to the start</button><button data-a="end">Move to the end</button><button data-a="blank">Add a blank slide after this</button>${sl.blank || repeat ? '<button data-a="rm">Remove this one</button>' : ''}`;
  document.body.appendChild(m);
  const close = () => { m.remove(); document.removeEventListener('click', close, true); };
  setTimeout(() => document.addEventListener('click', close, true), 0);
  m.onclick = async (ev) => {
    const a = (ev.target.closest('[data-a]') || {}).dataset; close(); if (!a) return;
    const list = slides.slice();
    if (a.a === 'rep') { list.splice(i + 1, 0, { ...sl, skip: false }); selIdx = i + 1; await setArr(list, `${sl.label} repeats after itself. Drag it where you want it.`); }
    if (a.a === 'skip') { list[i] = sl.skip ? { ...sl, skip: false } : { ...sl, skip: true }; await setArr(list, sl.skip ? `${sl.label} is back.` : `${sl.label} is skipped for this service.`); }
    if (a.a === 'start') await arrMove(i, 0);
    if (a.a === 'end') await arrMove(i, list.length);
    if (a.a === 'blank') { list.splice(i + 1, 0, { blank: true, part: 'Blank', label: 'Blank', lines: [], rows: [] }); selIdx = i + 1; await setArr(list, 'Blank slide added.'); }
    if (a.a === 'rm') { list.splice(i, 1); selIdx = Math.min(i, list.length - 1); await setArr(list); }
  };
}
let partCb = null;
function askPart(title, hint, cur, cb) {
  const names = [...new Set([...S.parseSong(song.text).sections.filter((x) => x.hasWords).map((x) => x.name), 'Verse 1', 'Verse 2', 'Verse 3', 'Pre-Chorus', 'Chorus', 'Bridge', 'Tag', 'Ending'])];
  $('partTitle').textContent = title; $('partHint').textContent = hint;
  $('partBtns').innerHTML = names.map((n) => `<button data-part="${esc(n)}" class="${n === cur ? 'sel' : ''}">${esc(n)}</button>`).join('');
  $('partName').value = ''; partCb = cb; $('partDlg').showModal();
}
$('partBtns').onclick = (e) => { const b = e.target.closest('[data-part]'); if (b) { $('partName').value = b.dataset.part; $('partBtns').querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b)); } };
$('partCancel').onclick = () => $('partDlg').close();
$('partOk').onclick = async () => { const n = $('partName').value.trim(); if (!n) return; $('partDlg').close(); try { await partCb(n); } catch (e) { toast(errText(e)); } };
$('partName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('partOk').click(); });

$('cards').addEventListener('contextmenu', (e) => {
  const c = e.target.closest('.card'); if (!c) return;
  const i = +c.dataset.i, sl = songSlide(i); if (!sl) return;
  e.preventDefault();
  if (arranging || sl.blank) return arrMenu(e, i, sl);
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  const m = document.createElement('div'); m.className = 'menu';
  m.style.left = Math.min(e.clientX, innerWidth - 240) + 'px'; m.style.top = Math.min(e.clientY, innerHeight - 260) + 'px';
  m.innerHTML = `<button data-a="arr">Arrange for this service…</button><button data-a="askip">Skip this slide (this service)</button><button data-a="edit">Edit words… <small class="muted">(double-click)</small></button><button data-a="dup">Duplicate slide</button><button data-a="copy">Duplicate as another part…</button><button data-a="move">Change part…</button><button data-a="song">Edit whole song…</button><button data-a="del">Delete slide</button>`;
  document.body.appendChild(m);
  const close = () => { m.remove(); document.removeEventListener('click', close, true); };
  setTimeout(() => document.addEventListener('click', close, true), 0);
  m.onclick = async (ev) => {
    const a = (ev.target.closest('[data-a]') || {}).dataset; close(); if (!a) return;
    try {
      if (a.a === 'arr') { if (!arranging) $('arrBtn').click(); }
      if (a.a === 'askip') { const list = slides.slice(); list[i] = { ...sl, skip: true }; await setArr(list, `${sl.label} is skipped for this service.`); }
      if (a.a === 'edit') openSlideEdit(i);
      if (a.a === 'song') openSongEd();
      if (a.a === 'dup') await saveSongText(S.duplicateSlide(song.text, sl), `${sl.label} duplicated`);
      if (a.a === 'copy') askPart('Duplicate as another part', `A copy of "${sl.label}" goes into the part you pick. A new part plays right after ${sl.part}.`, '', (n) => saveSongText(S.slideToPart(song.text, sl, n, true), `Copied to ${n}`));
      if (a.a === 'move') askPart('Change part', `"${sl.label}" moves into the part you pick.`, sl.part, (n) => (n === sl.part ? null : saveSongText(S.slideToPart(song.text, sl, n, false), `Moved to ${n}`)));
      if (a.a === 'del' && confirm(`Delete the slide "${sl.label}" from this song?`)) await saveSongText(S.deleteSlide(song.text, sl), `${sl.label} deleted`);
    } catch (err) { toast(errText(err)); }
  };
});
$('btnNext').onclick = next;
$('btnPrev').onclick = prev;
$('btnNextSong').onclick = () => nextSong(1);
$('btnPrevSong').onclick = () => nextSong(-1);
$('btnBlack').onclick = () => setMode('black');
$('btnLogo').onclick = () => setMode('logo');
$('btnClear').onclick = () => setMode('clear');
$('btnPractice').onclick = () => setPractice(!practice);
// turn a screen off (GH Show lets go of it, so Windows can use it) or back on
async function setScreenOn(role, on) {
  const off = { projector: false, stage: false, ...(cfg.outputsOff || {}) }; off[role] = !on;
  cfg = await window.gh.invoke('set-config', { outputsOff: off });
  drawChips(); if ($('settings').open) drawSettings();
  setTimeout(send, 800);   // the screen that came back shows what is live now
  toast(`${role === 'projector' ? 'Projector' : 'Stage'} screen ${on ? 'on' : 'off. Windows can use that screen now'}.`);
}
$('btnStop').onclick = stopPresenting;
$('chipProj').onclick = () => setScreenOn('projector', !!(cfg.outputsOff || {}).projector);
$('chipStage').onclick = () => setScreenOn('stage', !!(cfg.outputsOff || {}).stage);
$('onProj').onchange = () => setScreenOn('projector', $('onProj').checked);
$('onStage').onchange = () => setScreenOn('stage', $('onStage').checked);
$('stopShows').onchange = async () => { cfg = await window.gh.invoke('set-config', { stopShows: $('stopShows').value }); drawStopPick(); if (cfg.stopShows === 'media' && !stopItem()) openStopPick(); };
function drawStopPick() {
  $('stopPickRow').hidden = (cfg.stopShows || 'logo') !== 'media';
  const x = stopItem();
  $('stopName').textContent = x ? x.name : 'Nothing chosen yet (the logo shows instead)';
  $('stopThumb').innerHTML = !x ? '' : x.type === 'video' ? `<video src="${x.url}" muted autoplay loop playsinline></video>` : `<img src="${x.url}" alt="">`;
  $('stopSoundRow').hidden = !x || x.type !== 'video'; $('stopSound').checked = !!cfg.stopSound;
}
function openStopPick() {
  const items = [...mediaLib.items, ...builtInMedia()].filter((x) => x.type === 'image' || x.type === 'video');
  const cur = cfg.stopMedia && cfg.stopMedia.id;
  $('spGrid').innerHTML = items.map((x) => `<button class="mtile${x.id === cur ? ' cued' : ''}" data-sp="${esc(x.id)}" title="${esc(x.name)}"><span class="th">${x.type === 'video' ? `<video src="${x.url}" muted preload="metadata"></video>` : `<img src="${x.url}" alt="" loading="lazy">`}<span class="k">${x.type === 'video' ? 'VIDEO' : 'IMAGE'}</span></span><b>${esc(x.name)}</b></button>`).join('') || '<p class="muted">No pictures or videos yet. Add some in the Media tab.</p>';
  $('stopPick').showModal();
}
$('stopChoose').onclick = openStopPick;
$('spCancel').onclick = () => $('stopPick').close();
$('spGrid').onclick = async (e) => { const b = e.target.closest('[data-sp]'); if (!b) return; cfg = await window.gh.invoke('set-config', { stopMedia: { id: b.dataset.sp } }); $('stopPick').close(); drawStopPick(); toast('Saved. This shows after Stop presenting.'); };
$('stopSound').onchange = async () => { cfg = await window.gh.invoke('set-config', { stopSound: $('stopSound').checked }); };
$('btnSync').onclick = () => sync(false);
$('service').onchange = () => { serviceId = $('service').value; setEditing = false; drawSet(); drawQueue(); if (song) openSong(song); };

/* ---------------- services (schedules) ---------------- */
async function saveService(sv) {
  const r = await window.gh.invoke('service-save', sv);
  lib.schedule = r.schedule; lib.localSchedule = r.localSchedule; serviceId = r.id;
  drawServices(); drawSet(); return r;
}
function nextSunday() { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); return d.toISOString().slice(0, 10); }
let svcEditing = null;
function openSvc(edit) {
  const sv = edit ? currentService() : null;
  if (edit && !sv) { toast('Pick a service first.'); return; }
  svcEditing = sv;
  $('svcTitle').textContent = sv ? 'Edit service' : 'New service';
  $('svcSave').textContent = sv ? 'Save' : 'Create service';
  $('svcDate').value = sv ? sv.date : nextSunday();
  $('svcName').value = sv ? sv.name || '' : 'Sunday Service';
  $('svcCopyRow').hidden = !!sv;
  $('svcCopy').innerHTML = '<option value="">No songs yet (add them from the Songs tab)</option>' + allServices().slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 12).map((x) => `<option value="${esc(x.id)}">${esc(x.date)} · ${esc(x.name || 'Service')} (${(x.ids || []).length} songs)</option>`).join('');
  const sb = sv ? !sv.local : canEditSB();
  $('svcWhere').textContent = sb ? 'Saved in GH Song Book, so the band sees it in the Song Book app too.'
    : cfg.signedIn ? 'Saved on this computer only. Only Leaders and Admins can add services to GH Song Book.' : 'Saved on this computer only. Sign in to GH Song Book as a Leader to share it with the band.';
  $('svcDelete').hidden = !sv || (!sv.local && !canEditSB());
  $('svcErr').textContent = '';
  $('svcDlg').showModal();
}
$('svcNew').onclick = () => openSvc(false);
$('svcEdit').onclick = () => openSvc(true);
$('svcCancel').onclick = () => $('svcDlg').close();
$('svcSave').onclick = async () => {
  const date = $('svcDate').value, name = $('svcName').value.trim() || 'Service';
  if (!date) { $('svcErr').textContent = 'Pick a date.'; return; }
  $('svcErr').textContent = 'Saving…'; $('svcSave').disabled = true;
  try {
    if (svcEditing) await saveService({ ...svcEditing, date, name });
    else {
      const from = allServices().find((x) => x.id === $('svcCopy').value);
      await saveService({ date, name, ids: from ? from.ids || [] : [], keys: from ? from.keys || {} : {}, local: !canEditSB() });
    }
    $('svcDlg').close(); document.querySelector('[data-tab=set]').click();
    toast(svcEditing ? 'Service saved.' : `Made "${name}" for ${date}. Add songs from the Songs tab with +.`);
  } catch (e) { $('svcErr').textContent = errText(e); }
  $('svcSave').disabled = false;
};
$('svcDelete').onclick = async () => {
  const sv = svcEditing; if (!sv) return;
  if (!confirm(`Delete "${sv.name || 'Service'}" on ${sv.date}?${sv.local ? '' : ' It is removed from GH Song Book too.'}`)) return;
  try {
    const r = await window.gh.invoke('service-delete', { id: sv.id, local: !!sv.local });
    lib.schedule = r.schedule; lib.localSchedule = r.localSchedule; serviceId = '';
    drawServices(); drawSet(); $('svcDlg').close(); toast('Service deleted.');
  } catch (e) { $('svcErr').textContent = errText(e); }
};
$('setList').addEventListener('click', async (e) => {
  const rm = e.target.closest('[data-rmk]');
  if (rm) { e.stopPropagation(); await removeFromSet(rm.dataset.rmk); return; }
  const mv = e.target.closest('[data-mv]');
  if (mv) { e.stopPropagation(); await moveInSet(mv.dataset.k, +mv.dataset.mv); return; }
  if (setEditing) return;
  const li = e.target.closest('li'); if (li) openEntry(setEntries().find((x) => x.key === li.dataset.key));
});
$('setEdit').onclick = async () => { if (setEditing) { setEditing = false; await finishSetEdit(); } else setEditing = true; drawSet(); };
$('setUnhide').onclick = async () => { await saveSvx({ hidden: [] }); drawSet(); toast('Hidden songs are back in the list.'); };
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
  ['set', 'songs', 'bible', 'slides', 'media', 'files'].forEach((t) => { $('tab' + t[0].toUpperCase() + t.slice(1)).hidden = b.dataset.tab !== t; });
  if (b.dataset.tab === 'songs') $('search').focus();
  if (b.dataset.tab === 'bible') { $('bibRef').focus(); drawBrowse(); }
});
$('queue').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-qbg]');
  if (b) { e.stopPropagation(); const x = anyMedia(b.dataset.qbg); if (x && bgId() !== x.id) setBackground(x); return; }
  const t = e.target.closest('[data-qid]'); if (!t) return;
  useItem(anyMedia(t.dataset.qid));
});
$('queue').addEventListener('contextmenu', (e) => { const t = e.target.closest('[data-qid]'); if (!t) return; e.preventDefault(); showMenu(anyMedia(t.dataset.qid), { x: e.clientX, y: e.clientY }, true); });
$('qAdd').onclick = () => { document.querySelector('[data-tab=media]').click(); toast('Click ＋ on a photo or video to put it in the queue. Canva and files are in Canva & files.'); };
$('qCopy').onclick = async () => { const k = $('qCopy').dataset.k; await saveQueue(((lib.services[k] || {}).queue || []).filter(anyMedia)); toast('Queue copied. Take out what you don\'t need with right-click.'); };
$('bgNone').onclick = () => setBackground(null);
$('transition').onchange = async () => { cfg = await window.gh.invoke('set-config', { transition: $('transition').value }); };
$('textSize').onchange = async () => { cfg = await window.gh.invoke('set-config', { textSize: $('textSize').value }); send(); };
$('stageSize').onchange = async () => { cfg = await window.gh.invoke('set-config', { stageSize: $('stageSize').value }); send(); };
$('stageChords').onchange = async () => { cfg = await window.gh.invoke('set-config', { stageChords: $('stageChords').checked }); send(); };
$('btnMsg').onclick = () => { stageMessage = $('stageMsg').value.trim(); $('btnMsgClear').hidden = !stageMessage; send(); if (stageMessage) toast('Sent to the stage screen.'); };
$('stageMsg').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnMsg').click(); });
$('btnMsgClear').onclick = () => { stageMessage = ''; $('stageMsg').value = ''; $('btnMsgClear').hidden = true; send(); };

$('btnStyle').onclick = () => { $('settings').close(); openStyle(); };
$('btnAppearance').onclick = () => { $('settings').close(); openAppearance(); };
$('btnLogoSet').onclick = () => { $('settings').close(); openLogo(); };
$('btnKeys').onclick = () => { $('settings').close(); openKeys(); };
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

// keyboard shortcuts (paused while typing); the keys can be changed in Settings → Keyboard shortcuts
const ACTIONS = [
  ['MOVE AROUND', 'next', 'Next part', ['Space', 'ArrowRight', 'ArrowDown'], () => next()],
  ['MOVE AROUND', 'prev', 'Previous part', ['ArrowLeft', 'ArrowUp'], () => prev()],
  ['MOVE AROUND', 'nextSong', 'Next song or item', ['PageDown'], () => nextSong(1)],
  ['MOVE AROUND', 'prevSong', 'Previous song or item', ['PageUp'], () => nextSong(-1)],
  ['MOVE AROUND', 'first', 'First part of the song', ['Home'], () => goLive(0)],
  ['MOVE AROUND', 'help', 'Show all shortcuts', ['?'], () => openKeys()],
  ['JUMP TO A PART', 'chorus', 'Chorus (again for Chorus 2)', ['C'], () => jumpToPart((n) => /^chorus/i.test(n), 'Chorus')],
  ['JUMP TO A PART', 'verse', 'Verse (or 1–9 for Verse 1–9)', ['V'], () => jumpToPart((n) => /^verse/i.test(n), 'Verse')],
  ['JUMP TO A PART', 'pre', 'Pre-Chorus', ['P'], () => jumpToPart((n) => /^pre[\s-]*chorus/i.test(n), 'Pre-Chorus')],
  ['JUMP TO A PART', 'bridge', 'Bridge', ['B'], () => jumpToPart((n) => /^bridge/i.test(n), 'Bridge')],
  ['JUMP TO A PART', 'tag', 'Tag', ['T'], () => jumpToPart((n) => /^tag/i.test(n), 'Tag')],
  ['JUMP TO A PART', 'ending', 'Ending', ['E'], () => jumpToPart((n) => /^(ending|outro)/i.test(n), 'Ending')],
  ['JUMP TO A PART', 'intro', 'Intro', ['I'], () => jumpToPart((n) => /^intro/i.test(n), 'Intro')],
  ['SCREEN', 'clear', 'Clear text (keep background)', ['Escape'], () => setMode('clear')],
  ['SCREEN', 'stop', 'Stop presenting / Resume', ['Shift+Escape'], () => stopPresenting()],
  ['SCREEN', 'black', 'Black screen', ['Shift+B'], () => setMode('black')],
  ['SCREEN', 'logo', 'Logo', ['L'], () => setMode('logo')],
  ['SCREEN', 'practice', 'Practice mode on or off', ['Ctrl+P'], () => setPractice(!practice)],
  ['MEDIA AND MESSAGES', 'cueGo', 'Go live with what is in Next', ['Enter'], () => goLiveCue()],
  ['MEDIA AND MESSAGES', 'cueRemove', 'Remove from Next', ['Backspace'], () => setCue(null)],
  ['MEDIA AND MESSAGES', 'mediaPause', 'Pause or play the live video (or the background video)', ['K'], () => vToggle()],
  ['MEDIA AND MESSAGES', 'mediaBack', 'Live video: back 10 seconds', ['Shift+ArrowLeft'], () => seekBy(-10)],
  ['MEDIA AND MESSAGES', 'mediaFwd', 'Live video: forward 10 seconds', ['Shift+ArrowRight'], () => seekBy(10)],
  ['MEDIA AND MESSAGES', 'quick', 'Quick message', ['M'], () => openQuick()],
  ['MEDIA AND MESSAGES', 'quickClear', 'Clear the quick message', ['Shift+M'], () => clearQuick()],
];
function comboOf(e) {
  let k = e.key === ' ' ? 'Space' : e.key;
  if (k.length === 1) k = k.toUpperCase();
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(k)) return '';
  const named = k.length > 1 || /[A-Z0-9]/.test(k);
  return (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey && named ? 'Shift+' : '') + k;
}
function keymap() {
  const m = new Map();
  for (const [, id, , def] of ACTIONS) for (const c of ((cfg.keys || {})[id] || def)) m.set(c, id);
  return m;
}
const keyLabel = (c) => c.replace('Arrow', '').replace('Escape', 'Esc').replace('PageDown', 'PgDn').replace('PageUp', 'PgUp').replace('Right', '→').replace('Left', '←').replace('Up', '↑').replace('Down', '↓');
let listenFor = null;
document.addEventListener('keydown', (e) => {
  if (listenFor) return captureKey(e);
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  if (document.querySelector('dialog[open]')) return;
  if (song && !song.kind && slides.length && /^Arrow/.test(e.key) && (arranging || e.shiftKey) && !e.ctrlKey) {
    e.preventDefault();
    const cards = [...$('cards').querySelectorAll('.card')]; if (!cards.length) return;
    const cur = selIdx >= 0 ? selIdx : Math.max(0, liveSong === song ? liveIdx : 0);
    const top0 = cards[0].offsetTop, cols = Math.max(1, cards.filter((x) => x.offsetTop === top0).length);
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
    const to = Math.max(0, Math.min(slides.length - 1, cur + d));
    if (arranging && e.altKey) { arrMove(cur, to); return; }
    selIdx = to; drawCards(); if (cards[to]) cards[to].scrollIntoView({ block: 'nearest' }); return;
  }
  if (e.key === 'Enter' && selIdx >= 0 && song && !song.kind && !e.altKey) { e.preventDefault(); const i = selIdx; if (!arranging) selIdx = -1; goLive(i); return; }
  if (e.key === 'Escape' && arranging) { e.preventDefault(); $('arrBtn').click(); return; }
  const c = comboOf(e);
  if (!c) return;
  if (/^[1-9]$/.test(c)) { e.preventDefault(); const k = c; jumpToPart((n) => new RegExp('^verse\\s*' + k + '\\b', 'i').test(n) || (k === '1' && /^verse$/i.test(n)), 'Verse ' + k); return; }
  const id = keymap().get(c);
  if (!id) return;
  e.preventDefault();
  ACTIONS.find((a) => a[1] === id)[4]();
});

window.addEventListener('beforeunload', () => { window.gh.invoke('clean-exit'); });

/* ---------------- start ---------------- */

(async function start() {
  const init = await window.gh.invoke('init');
  cfg = init.config; lib = { songs: [], schedule: [], services: {}, ...init.library }; bgs = init.backgrounds; logo = init.logo; displays = init.displays;
  $('logo').src = logo; $('ver').textContent = 'Version ' + init.version;
  $('transition').value = cfg.transition || 'Fade'; $('textSize').value = cfg.textSize || 'Large';
  $('stageSize').value = cfg.stageSize || 'Normal'; $('stageChords').checked = cfg.stageChords !== false;
  if (!cfg.background || (cfg.background.file && !bgs.some((b) => b.file === cfg.background.file))) { if (bgs[0]) cfg = await window.gh.invoke('set-config', { background: { type: bgs[0].type, file: bgs[0].file } }); }
  bibleVersions = await window.gh.invoke('bible-versions');
  drawServices(); drawSet(); drawSongs(); drawBgs(); drawCards(); drawChips(); drawBibleVersions(); drawSlides();
  // media library, look, phones and updates
  try { mediaLib = await window.gh.invoke('media-list'); } catch (e) { /* empty library */ }
  applyTheme(); drawMedia(); drawFiles(); drawQueue(); drawSet();
  try { phones = await window.gh.invoke('phones-info'); } catch (e) { /* server off */ }
  drawChips();
  try { drawUpdate(await window.gh.invoke('update-status')); } catch (e) { /* ignore */ }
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
