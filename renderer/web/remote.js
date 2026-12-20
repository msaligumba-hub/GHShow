// GH Show phone remote: controls everything on GH Show over the church network.
'use strict';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let token = localStorage.getItem('ghshow.token') || '';
let role = 'remote', st = null, cat = { songs: [], media: [], folders: [] }, es = null, tab = 'live', msgType = 0, mFolder = '';

const MSG = [
  { icon: '🚗', label: 'Parking', tag: 'Plate number', text: (t) => `The owner of the car with plate ${t || '[PLATE]'}, please move your car. It is blocking the gate.` },
  { icon: '🙋', label: 'Ushers or team', tag: '', text: () => 'Ushers, please come to the back of the hall.' },
  { icon: '👶', label: 'Nursery', tag: 'Child number', text: (t) => `Parents of child #${t || '[NUMBER]'}, please come to the nursery.` },
  { icon: '📱', label: 'Find a person', tag: 'Name', text: (t) => `${t || '[NAME]'}, please check your phone or come to the welcome desk.` },
  { icon: '✏️', label: 'Custom', tag: '', text: () => '' },
];
// what each role may see
const TABS = { remote: ['live', 'set', 'songs', 'bible', 'media', 'more'], leader: ['live', 'set'], speaker: ['live'], nursery: ['more'] };

async function cmd(c, arg) {
  if (navigator.vibrate) navigator.vibrate(10);
  try {
    const r = await fetch('/api/cmd', { method: 'POST', body: JSON.stringify({ token, cmd: c, arg }) });
    const j = await r.json();
    if (j.error === 'signin') return signedOut();
    if (!j.ok) note(j.error);
  } catch (e) { note('Not connected. Check the Wi-Fi.'); }
}
function note(t) { const n = $('note'); n.textContent = t || ''; n.hidden = !t; clearTimeout(note.t); if (t) note.t = setTimeout(() => { n.hidden = true; }, 2600); }
function signedOut() { localStorage.removeItem('ghshow.token'); token = ''; if (es) es.close(); show('join'); }
function show(which) { $('join').hidden = which !== 'join'; $('app').hidden = which !== 'app'; }

function connect() {
  if (!token) { $('conn').textContent = 'Not connected'; return show('join'); }
  if (es) es.close();
  es = new EventSource('/api/events?token=' + encodeURIComponent(token));
  es.onopen = () => { $('dot').classList.add('on'); $('conn').textContent = ''; };
  es.onerror = async () => {
    $('dot').classList.remove('on'); $('conn').textContent = 'Reconnecting…';
    try { const r = await fetch('/api/events?token=' + encodeURIComponent(token), { method: 'HEAD' }); if (r.status === 401) signedOut(); } catch (e) { /* offline */ }
  };
  es.addEventListener('hello', (e) => {
    const h = JSON.parse(e.data); role = h.role;
    if (h.accent) document.documentElement.style.setProperty('--accent', h.accent);
    $('role').hidden = false; $('role').textContent = { remote: 'Full control', leader: 'Worship leader', speaker: 'Speaker', stage: 'Stage view', nursery: 'Messages' }[role] || role;
    if (role === 'stage') { location.href = '/stage'; return; }
    const allowed = TABS[role] || TABS.remote;
    document.querySelectorAll('#tabs button').forEach((b) => { b.hidden = !allowed.includes(b.dataset.t); });
    $('tabs').style.gridTemplateColumns = `repeat(${allowed.length},1fr)`;
    $('tabs').hidden = allowed.length < 2;
    $('ctl').hidden = role === 'nursery';
    document.querySelectorAll('#ctl .sm button').forEach((b) => { b.hidden = role === 'speaker' || (role === 'leader' && !['bPrevSong', 'bNextSong'].includes(b.id)); });
    setTab(allowed[0]);
    show('app'); draw();
  });
  es.addEventListener('state', (e) => { st = JSON.parse(e.data); draw(); });
  es.addEventListener('catalog', (e) => { cat = JSON.parse(e.data); drawSongs(); drawMedia(); drawBgs(); drawBrowse(); });
}

function setTab(t) {
  tab = t;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  ['live', 'set', 'songs', 'bible', 'media', 'more'].forEach((x) => { $('t-' + x).hidden = x !== t; });
  window.scrollTo(0, 0);
  if (t === 'live') { const l = document.querySelector('.tile.live'); if (l) l.scrollIntoView({ block: 'center' }); }
}

function draw() {
  if (!st) return;
  // what is on the screen
  const pv = $('pv'), m = st.mode, onScreen = st.live && m === 'lyrics' && !st.stopped;
  pv.classList.toggle('live', !!(onScreen || (m === 'media' && st.liveMedia)));
  $('pvSt').textContent = st.stopped ? 'STOPPED' : m === 'black' ? 'BLACK' : m === 'logo' ? 'LOGO' : m === 'media' ? 'MEDIA' : onScreen ? 'LIVE' : 'CLEAR';
  $('pvText').innerHTML = st.stopped ? (st.canResume ? 'Stopped · press Resume to bring it back' : 'Stopped') : m === 'media' ? esc(st.liveMedia ? st.liveMedia.name : 'Picture or video')
    : m === 'black' ? 'Black screen' : m === 'logo' ? 'Logo' : onScreen ? st.live.lines.map((l) => `<div>${esc(l)}</div>`).join('') : '<span class="muted">Nothing on the screen</span>';
  $('liveWhat').textContent = st.liveTitle ? `On the screen: ${st.liveTitle}${st.liveLabel ? ' · ' + st.liveLabel : ''}` : '';
  $('hTitle').textContent = st.serviceName ? `${st.serviceName}` : 'GH Show';
  $('mediaCtl').hidden = !(m === 'media' && st.liveMedia && st.liveMedia.type !== 'image') || role !== 'remote';
  $('cueRow').hidden = !st.cue || role !== 'remote'; if (st.cue) $('cueName').textContent = `In Next: ${st.cue.name}`;
  // the open item
  const o = st.open;
  $('openTitle').textContent = o ? o.title : 'Nothing open';
  $('openSub').textContent = o ? o.sub || '' : 'Pick something in the Set list.';
  $('previewNote').hidden = !o || o.isLive || !o.slides.length;
  const leader = role === 'leader';
  $('tiles').hidden = leader;
  if (o && !leader) {
    const li = st.openLiveIdx;
    let nx = li >= 0 ? li + 1 : o.slides.findIndex((x) => !x.skip);
    while (nx >= 0 && nx < o.slides.length && o.slides[nx].skip) nx++;
    $('tiles').innerHTML = tilesHtml(o, li) || '<p class="muted small">No slides.</p>';
  }
  // worship leader: words and chords of the open song
  $('leaderBox').hidden = !leader;
  if (leader && st.item) $('leaderBox').innerHTML = st.item.slides.map((s, i) => `<button class="part${i === st.liveIdx ? ' cur' : ''}" data-goto="${i}"><b>${esc(s.label.toUpperCase())}</b><div class="chord">${(s.rows || []).map((r) => (r.c ? `<div class="c">${esc(r.c)}</div>` : '') + `<div class="w">${esc(r.w)}</div>`).join('')}</div></button>`).join('');
  // Bible results stay on the Bible tab
  const isBib = o && o.kind === 'bible';
  if (tab === 'bible' && bb.ch) drawBrowse();
  $('bRes').hidden = !isBib;
  if (isBib) $('bTiles').innerHTML = tilesHtml(o, st.openLiveIdx);
  // live on/off and the screens
  const live = !st.stopped;
  $('liveBtn').textContent = live ? '● LIVE · tap to stop' : '▶ Off · tap to resume';
  $('liveBtn').className = live ? 'liveon' : 'liveoff';
  if (st.screens) { $('qScrP').textContent = 'Projector ' + (st.screens.projector ? 'on' : 'off'); $('qScrP').classList.toggle('off', !st.screens.projector); $('qScrS').textContent = 'Stage ' + (st.screens.stage ? 'on' : 'off'); $('qScrS').classList.toggle('off', !st.screens.stage); }
  $('liveBtn').parentElement.hidden = role !== 'remote';
  // a message from GH Show for this phone
  // (a message that was already there when the phone connected is not shown)
  if (draw.noteAt === undefined) draw.noteAt = st.note ? st.note.at : 0;
  else if (st.note && st.note.at > draw.noteAt) { note(st.note.t); draw.noteAt = st.note.at; }
  // control bar
  document.querySelectorAll('[data-cmd]').forEach((b) => b.classList.toggle('on', b.dataset.cmd === m && !st.stopped));
  $('bStop').textContent = st.stopped ? '▶ Resume' : 'Stop'; $('bStop').classList.toggle('on', !!st.stopped);
  // set list
  $('svcName').textContent = st.serviceDate ? `· ${st.serviceDate}` : '';
  const liveKey = st.item && st.openLiveIdx >= 0 ? o.key : (st.item ? st.item.key : '');
  $('setList').innerHTML = (st.set || []).map((x) => `<li class="${x.key === liveKey && st.liveIdx >= 0 ? 'cur' : o && x.key === o.key ? 'open' : ''}" data-open="${esc(x.key)}"><span class="t"><b>${esc(x.title || '')}</b><small>${esc({ song: 'Song', bible: 'Bible', slide: 'Slide', doc: 'File' }[x.kind] || '')}</small></span>${x.tag ? `<span class="kchip">${esc(x.tag)}</span>` : ''}<button data-showfirst="${esc(x.key)}">Show</button></li>`).join('') || '<li class="muted small">No service picked on GH Show.</li>';
  // screens
  if (st.screens) { $('scrP').textContent = st.screens.projector ? 'On' : 'Off'; $('scrP').classList.toggle('on', st.screens.projector); $('scrS').textContent = st.screens.stage ? 'On' : 'Off'; $('scrS').classList.toggle('on', st.screens.stage); }
  drawMedia(); drawBgs();
}

function tilesHtml(o, li) {
  let nx = li >= 0 ? li + 1 : o.slides.findIndex((x) => !x.skip);
  while (nx >= 0 && nx < o.slides.length && o.slides[nx].skip) nx++;
  return o.slides.map((x, i) => `<button class="tile${i === li ? ' live' : i === nx && !st.stopped ? ' next' : ''}${x.skip ? ' skip' : ''}" data-i="${i}"><b><i style="background:${x.color}"></i>${esc(x.label)}${i === li ? '<em>LIVE</em>' : i === nx && !st.stopped ? '<em>NEXT</em>' : ''}</b><span>${esc(x.text)}</span></button>`).join('');
}
// Bible: books → chapters → verses
let bb = { book: -1, ch: 0 };
function drawBrowse() {
  const books = cat.books || [];
  $('bBack').hidden = bb.book < 0;
  if (!books.length) { $('bBrowse').innerHTML = '<p class="muted small">Loading the books…</p>'; return; }
  $('bHint').hidden = !!bb.ch;
  if (bb.book < 0) {
    $('bBrowseTitle').textContent = 'Bible';
    const list = (a, b) => books.slice(a, b).map((x, i) => `<button data-bk="${a + i}">${esc(x.en)}</button>`).join('');
    $('bBrowse').innerHTML = `<div class="sec">OLD TESTAMENT</div><div class="bks">${list(0, 39)}</div><div class="sec">NEW TESTAMENT</div><div class="bks">${list(39, 66)}</div>`;
  } else if (!bb.ch) {
    const b = books[bb.book]; $('bBrowseTitle').textContent = b.en;
    $('bBrowse').innerHTML = `<div class="nums">${b.ch.map((n, i) => `<button data-ch="${i + 1}">${i + 1}</button>`).join('')}</div>`;
  } else {
    const b = books[bb.book], n = b.ch[bb.ch - 1] || 0, ref = `${b.en} ${bb.ch}`; $('bBrowseTitle').textContent = ref;
    // the verse on the screen now, if it is from this chapter
    let lv = 0; const o = st && st.open;
    if (o && o.kind === 'bible' && st.openLiveIdx >= 0 && (o.title || '').startsWith(ref)) lv = +((o.slides[st.openLiveIdx].label.match(/(\d+)(?:-\d+)?(?:\s*\(\d+\/\d+\))?$/) || [])[1] || 0);
    $('bBrowse').innerHTML = `<div class="small muted" style="margin:4px 0 8px">Tap a verse to show it. Next goes on to the next verse.</div><div class="nums">${Array.from({ length: n }, (_, i) => `<button data-vs="${i + 1}" class="${i + 1 === lv ? 'live' : ''}">${i + 1}</button>`).join('')}</div>`;
  }
}
function drawSongs() {
  const q = $('sq').value.trim().toLowerCase();
  const inSet = new Set((st && st.set || []).map((x) => x.key));
  const list = (cat.songs || []).filter((s) => !q || (s.t + ' ' + s.a).toLowerCase().includes(q)).slice(0, 150);
  $('songList').innerHTML = list.map((s) => `<li data-song="${esc(s.id)}"><span class="t"><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span>${s.k ? `<span class="kchip">${esc(s.k)}</span>` : ''}${inSet.has(s.id) ? '<span class="kchip">in set</span>' : `<button data-add="${esc(s.id)}">+ Set</button>`}</li>`).join('') || '<li class="muted small">No songs found.</li>';
}
function drawMedia() {
  const folders = ['', ...(cat.folders || [])];
  $('mFolders').innerHTML = folders.map((f) => `<button class="${f === mFolder ? 'on' : ''}" data-mf="${esc(f)}">${esc(f || 'All')}</button>`).join('');
  const items = (cat.media || []).filter((x) => !mFolder || x.folder === mFolder);
  const liveId = st && st.liveMedia && st.liveMedia.id, cueId = st && st.cue && st.cue.id;
  $('mGrid').innerHTML = items.map((x) => `<button class="mtile${x.id === liveId ? ' live' : x.id === cueId ? ' cued' : ''}" data-m="${esc(x.id)}">${x.url ? `<img src="${esc(x.url)}" alt="" loading="lazy">` : `<span class="ph">${{ video: '▶', youtube: '▶', facebook: 'f', canva: 'C' }[x.type] || '▣'}</span>`}<span class="k">${esc(String(x.type).toUpperCase())}</span><span class="n">${esc(x.name)}</span></button>`).join('') || '<p class="muted small">No media.</p>';
}
function drawBgs() {
  const items = (cat.media || []).filter((x) => x.type === 'image' || x.type === 'video');
  const cur = st && st.bg;
  $('bgGrid').innerHTML = `<button class="mtile${!cur ? ' bgon' : ''}" data-bg=""><span class="ph">✕</span><span class="n">None (black)</span></button>` + items.map((x) => `<button class="mtile${x.id === cur ? ' bgon' : ''}" data-bg="${esc(x.id)}">${x.url ? `<img src="${esc(x.url)}" alt="" loading="lazy">` : '<span class="ph">▶</span>'}<span class="n">${esc(x.name)}</span></button>`).join('');
}

// taps
document.addEventListener('click', (e) => {
  const t = (sel) => e.target.closest(sel);
  let b;
  if ((b = t('[data-t]'))) return setTab(b.dataset.t);
  if ((b = t('.tile[data-i]'))) return cmd('goto', { key: st.open.key, i: +b.dataset.i });
  if ((b = t('[data-bk]'))) { bb = { book: +b.dataset.bk, ch: (cat.books[+b.dataset.bk].ch.length === 1 ? 1 : 0) }; return drawBrowse(); }
  if ((b = t('[data-ch]'))) { bb.ch = +b.dataset.ch; return drawBrowse(); }
  if ((b = t('[data-vs]'))) { const ref = `${cat.books[bb.book].en} ${bb.ch}`; cmd('bibleShow', { ref, v: +b.dataset.vs }); addRecent(ref); return; }
  if ((b = t('[data-goto]'))) return cmd('goto', +b.dataset.goto);
  if ((b = t('[data-showfirst]'))) { e.stopPropagation(); cmd('goto', { key: b.dataset.showfirst, i: 0 }); return setTab('live'); }
  if ((b = t('[data-open]'))) { cmd('preview', b.dataset.open); return setTab('live'); }
  if ((b = t('[data-add]'))) { e.stopPropagation(); cmd('addSong', b.dataset.add); return note('Added to the service.'); }
  if ((b = t('[data-song]'))) { cmd('preview', b.dataset.song); return setTab('live'); }
  if ((b = t('[data-mf]'))) { mFolder = b.dataset.mf; return drawMedia(); }
  if ((b = t('[data-m]'))) { cmd('mediaLive', b.dataset.m); return note('Showing it now.'); }
  if ((b = t('[data-bg]'))) { cmd('bg', b.dataset.bg); return; }
  if ((b = t('[data-cmd]'))) return cmd(b.dataset.cmd);
});
// hold a media tile: put it in Next (cue) instead of showing it
let holdT = null;
document.addEventListener('touchstart', (e) => { const b = e.target.closest('[data-m]'); if (!b) return; holdT = setTimeout(() => { holdT = 'done'; cmd('mediaCue', b.dataset.m); note('Put in Next. Tap "Show it now" on the Live tab.'); }, 550); }, { passive: true });
document.addEventListener('touchend', (e) => { if (holdT === 'done') { e.preventDefault(); } clearTimeout(holdT); setTimeout(() => { holdT = null; }, 50); });
document.addEventListener('contextmenu', (e) => { const b = e.target.closest('[data-m]'); if (b) { e.preventDefault(); cmd('mediaCue', b.dataset.m); note('Put in Next.'); } });
document.addEventListener('click', (e) => { if (holdT === 'done' && e.target.closest('[data-m]')) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

$('bNext').onclick = () => cmd('next');
$('bPrev').onclick = () => cmd('prev');
$('bNextSong').onclick = () => cmd('nextSong');
$('bPrevSong').onclick = () => cmd('prevSong');
$('mToggle').onclick = () => cmd('mediaToggle');
$('mRestart').onclick = () => cmd('mediaRestart');
$('mClear').onclick = () => cmd('clear');
$('cueGo').onclick = () => cmd('cueGo');
$('sq').oninput = drawSongs;
$('scrP').onclick = () => cmd('screen', { role: 'projector', on: !(st && st.screens && st.screens.projector) });
$('scrS').onclick = () => cmd('screen', { role: 'stage', on: !(st && st.screens && st.screens.stage) });
// Bible
const recent = JSON.parse(localStorage.getItem('ghshow.bible') || '[]');
function drawRecent() { $('bRecent').innerHTML = recent.map((r) => `<button data-ref="${esc(r)}">${esc(r)}</button>`).join(''); }
function addRecent(ref) { const i = recent.indexOf(ref); if (i >= 0) recent.splice(i, 1); recent.unshift(ref); recent.splice(6); localStorage.setItem('ghshow.bible', JSON.stringify(recent)); drawRecent(); }
// a recent chapter chip opens that chapter in the list
function openChapter(ref) {
  const m = String(ref).match(/^(.*?)\s(\d+)$/); const i = m ? (cat.books || []).findIndex((x) => x.en === m[1]) : -1;
  if (i < 0) return false; bb = { book: i, ch: +m[2] }; drawBrowse(); return true;
}
function findBible(ref) {
  ref = String(ref || '').trim(); if (!ref) return;
  cmd('bible', ref); $('bRef').value = ref;
  note('Looking up ' + ref + '…');
}
$('bGo').onclick = () => findBible($('bRef').value);
$('bRef').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); findBible($('bRef').value); } });
$('bBack').onclick = () => { if (bb.ch && cat.books[bb.book].ch.length > 1) bb.ch = 0; else bb = { book: -1, ch: 0 }; drawBrowse(); };
// live on/off: Stop presenting / Resume, and the screens
$('liveBtn').onclick = () => cmd('stop');
$('qScrP').onclick = () => cmd('screen', { role: 'projector', on: !(st && st.screens && st.screens.projector) });
$('qScrS').onclick = () => cmd('screen', { role: 'stage', on: !(st && st.screens && st.screens.stage) });
// Canva
function canva(show) { const link = $('cvLink').value.trim(); if (!link) { $('cvLink').focus(); return; } cmd('canvaAdd', { link, show }); $('cvLink').value = ''; note(show ? 'Adding the design…' : 'Adding to Media…'); }
$('cvShow').onclick = () => canva(true);
$('cvAdd').onclick = () => canva(false);
$('bRecent').onclick = (e) => { const b = e.target.closest('[data-ref]'); if (b && !openChapter(b.dataset.ref)) findBible(b.dataset.ref); };
drawRecent();

// quick messages
function drawTypes() {
  $('types').innerHTML = MSG.map((m, i) => `<button class="${i === msgType ? 'on' : ''}" data-ty="${i}">${m.icon} ${esc(m.label)}</button>`).join('');
  const m = MSG[msgType];
  $('mTag').hidden = !m.tag; $('mTag').placeholder = m.tag;
  $('mText').value = m.text($('mTag').value.trim());
}
$('bMsg').onclick = () => { $('sheet').hidden = false; drawTypes(); };
$('types').onclick = (e) => { const b = e.target.closest('[data-ty]'); if (b) { msgType = +b.dataset.ty; $('mTag').value = ''; drawTypes(); } };
$('mTag').oninput = () => { $('mText').value = MSG[msgType].text($('mTag').value.trim()); };
$('mCancel').onclick = () => { $('sheet').hidden = true; };
$('mSend').onclick = () => { const text = $('mText').value.trim(); if (!text) return; cmd('message', { text, icon: MSG[msgType].icon, kind: MSG[msgType].label }); $('sheet').hidden = true; note('Message sent to the screen.'); };
$('mClearMsg').onclick = () => { cmd('clearMessage'); $('sheet').hidden = true; };

// joining with the PIN
$('jGo').onclick = async () => {
  $('jErr').textContent = '';
  try {
    const r = await fetch('/api/join', { method: 'POST', body: JSON.stringify({ name: $('jName').value, pin: $('jPin').value }) });
    const j = await r.json();
    if (!j.ok) { $('jErr').textContent = j.error; return; }
    token = j.token; localStorage.setItem('ghshow.token', token);
    connect();
  } catch (e) { $('jErr').textContent = "Can't reach GH Show. Make sure this phone is on the church Wi-Fi."; }
};
$('jName').value = localStorage.getItem('ghshow.name') || '';
$('jName').onchange = () => localStorage.setItem('ghshow.name', $('jName').value);
// keep the screen awake while the remote is open
async function wake() { try { if (navigator.wakeLock && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch (e) { /* not allowed */ } }
document.addEventListener('visibilitychange', wake); wake();
connect();
