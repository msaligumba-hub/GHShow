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
function setIds() {
  const sv = currentService();
  const extra = (lib.services && lib.services[serviceId] && lib.services[serviceId].extra) || [];
  return [...(sv ? sv.ids : []), ...extra].filter((id, i, a) => byId(id) && a.indexOf(id) === i);
}
function shiftFor(s) {
  const sv = currentService();
  const want = sv && sv.keys ? sv.keys[s.id] : '';
  return want ? S.keyShift(s.key, want) : 0;
}
function keyFor(s) { const k = shiftFor(s); return s.key ? S.keyName(s.key, k) || s.key : ''; }
function bgObj() {
  const f = cfg.background && bgs.find((b) => b.file === cfg.background.file);
  return f ? { type: f.type, url: f.url } : null;
}

/* ---------------- sending to the screens ---------------- */

function send() {
  const sl = liveSlides[liveIdx];
  const nx = liveSlides[liveIdx + 1];
  const projector = { mode: sl ? mode : (mode === 'lyrics' ? 'clear' : mode), lines: sl ? sl.lines : [], bg: bgObj(), logo, textSize: cfg.textSize, transition: cfg.transition };
  const stage = {
    mode: projector.mode, song: liveSong ? liveSong.title : '', key: liveSong ? keyFor(liveSong) : '',
    part: stopped ? 'Not presenting' : sl ? sl.label : '', rows: sl ? sl.rows : [],
    next: nx ? { label: nx.label, line: nx.lines[0] || '' } : nextSongPreview(),
    message: stageMessage, stopped,
  };
  drawPreview($('pvLive'), projector);
  $('liveMode').textContent = stopped ? 'Stopped' : ({ lyrics: '', clear: 'Text cleared', black: 'Black screen', logo: 'Logo' }[projector.mode] || '');
  if (!practice) window.gh.show({ projector, stage, position: { songId: liveSong && liveSong.id, title: liveSong && liveSong.title, idx: liveIdx, label: sl && sl.label, serviceId } });
  drawNext();
  drawChips();
}
function nextSongPreview() {
  const ids = setIds();
  const i = liveSong ? ids.indexOf(liveSong.id) : -1;
  const n = i >= 0 ? byId(ids[i + 1]) : null;
  return n ? { label: 'Next song: ' + n.title, line: '' } : null;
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
  else t.innerHTML = p.mode === 'lyrics' ? (p.lines || []).map((l) => `<span>${esc(l)}</span>`).join('') : '';
}
function drawNext() {
  const nx = liveSlides[liveIdx + 1];
  const p = { mode: 'lyrics', lines: nx ? nx.lines : [], bg: bgObj() };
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
  if (stopped) { stopped = false; mode = 'lyrics'; syncModeButtons(); }
  if (mode === 'clear') mode = 'lyrics';
  send(); drawCards(); drawSet();
}
function next() {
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
function nextSong(delta = 1) {
  const ids = setIds();
  const cur = (liveSong || song);
  let i = cur ? ids.indexOf(cur.id) : -1;
  const n = byId(ids[i + delta]);
  if (!n) { toast(delta > 0 ? 'That was the last song in the set list.' : 'This is the first song.'); return; }
  openSong(n);
  goLive(0);
}
function jumpToPart(test, label) {
  const target = song || liveSong;
  if (!target) return;
  if (target !== song) openSong(target);
  const firsts = slides.map((s, i) => ({ s, i })).filter(({ s }) => s.first && test(s.part));
  if (!firsts.length) { toast(`No ${label} in this song.`); return; }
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
  song = s;
  slides = S.buildSlides(s, { shift: shiftFor(s), maxLines: cfg.maxLines });
  if (liveSong && liveSong.id === s.id) { liveSong = s; liveSlides = slides; }
  $('songTitle').textContent = s.title;
  const k = keyFor(s);
  $('songSub').textContent = [s.artist, k && 'Key ' + k].filter(Boolean).join(' · ');
  drawCards(); drawSet(); drawNext();
}
function drawCards() {
  const host = $('cards');
  if (!song) { host.innerHTML = '<div class="empty">Pick a song from the set list or the Songs tab.</div>'; return; }
  if (!slides.length) { host.innerHTML = '<div class="empty">This song has no words yet. Add them in GH Song Book.</div>'; return; }
  const isLive = liveSong === song;
  host.innerHTML = slides.map((s, i) => {
    const live = isLive && i === liveIdx, nx = isLive ? i === liveIdx + 1 : i === 0;
    return `<button class="card${live ? ' live' : nx ? ' next' : ''}" data-i="${i}">
      <span class="h"><span class="dot" style="background:${S.partColor(s.part)}"></span><b>${esc(s.label)}</b>
      ${s.key ? `<span class="key" title="Shortcut key">${esc(s.key)}</span>` : ''}
      ${live ? '<span class="badge live">LIVE</span>' : nx ? '<span class="badge next">NEXT</span>' : ''}</span>
      <span class="txt">${esc(s.lines.join('\n'))}</span></button>`;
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
  const ids = setIds();
  $('setEmpty').hidden = !!ids.length;
  $('setList').innerHTML = ids.map((id, i) => {
    const s = byId(id); const k = keyFor(s);
    const cur = (liveSong && liveSong.id === id) || (!liveSong && song && song.id === id);
    return `<li class="${cur ? 'cur' : ''}" data-id="${esc(id)}"><span class="n">${i + 1}</span><span class="t"><b>${esc(s.title)}</b><small>${esc(s.artist || '')}</small></span>${k ? `<span class="kchip">${esc(k)}</span>` : ''}</li>`;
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
  drawBackupStatus();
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
$('setList').addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) openSong(byId(li.dataset.id)); });
$('songList').addEventListener('click', async (e) => {
  const add = e.target.closest('[data-add]');
  if (add) {
    if (!serviceId) { toast('Pick a service first.'); return; }
    lib.services = lib.services || {};
    const sv = lib.services[serviceId] = lib.services[serviceId] || { extra: [] };
    if (!setIds().includes(add.dataset.add)) sv.extra.push(add.dataset.add);
    await window.gh.invoke('save-library', { services: lib.services });
    drawSet(); toast('Added to this service on this computer.');
    return;
  }
  const li = e.target.closest('li'); if (li) openSong(byId(li.dataset.id));
});
$('search').addEventListener('input', drawSongs);
document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  $('tabSet').hidden = b.dataset.tab !== 'set'; $('tabSongs').hidden = b.dataset.tab !== 'songs';
  if (b.dataset.tab === 'songs') $('search').focus();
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
  drawServices(); drawSet(); drawSongs(); drawBgs(); drawCards(); drawChips();
  const r = init.recovery;
  if (r && r.position && r.position.songId && byId(r.position.songId)) {
    if (r.position.serviceId) { serviceId = r.position.serviceId; drawServices(); drawSet(); }
    mode = 'logo'; $('btnLogo').classList.add('on'); send();
    $('recWhat').textContent = `${r.position.title}${r.position.label ? ' · ' + r.position.label : ''}`;
    $('recovery').showModal();
    $('recGo').onclick = () => { $('recovery').close(); const s = byId(r.position.songId); openSong(s); mode = 'lyrics'; $('btnLogo').classList.remove('on'); goLive(Math.min(r.position.idx || 0, slides.length - 1)); };
    $('recLogo').onclick = () => { $('recovery').close(); openSong(byId(r.position.songId)); $('btnLogo').classList.add('on'); };
    $('recFresh').onclick = () => { $('recovery').close(); mode = 'lyrics'; $('btnLogo').classList.remove('on'); send(); };
    $('recovery').addEventListener('cancel', () => { openSong(byId(r.position.songId)); $('btnLogo').classList.add('on'); }); // Esc = stay on logo
  } else {
    const first = byId(setIds()[0]);
    if (first) openSong(first);
    send();
  }
  if (cfg.signedIn) sync(true);
  else setTimeout(() => { $('btnSettings').click(); }, 400);
  setInterval(() => sync(true), 3 * 60 * 1000);
  setInterval(drawChips, 30 * 1000);
})();
