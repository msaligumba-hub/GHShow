// GH Show phone remote. Runs in the phone's browser; talks to GH Show over the church network.
'use strict';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let token = localStorage.getItem('ghshow.token') || '';
let role = 'remote', st = null, es = null, tab = 'remote', msgType = 0;

const MSG = [
  { icon: '🚗', label: 'Parking', tag: 'Plate number', text: (t) => `The owner of the car with plate ${t || '[PLATE]'}, please move your car. It is blocking the gate.` },
  { icon: '🙋', label: 'Ushers or team', tag: '', text: () => 'Ushers, please come to the back of the hall.' },
  { icon: '👶', label: 'Nursery', tag: 'Child number', text: (t) => `Parents of child #${t || '[NUMBER]'}, please come to the nursery.` },
  { icon: '📱', label: 'Find a person', tag: 'Name', text: (t) => `${t || '[NAME]'}, please check your phone or come to the welcome desk.` },
  { icon: '✏️', label: 'Custom', tag: '', text: () => '' },
];

async function cmd(c, arg) {
  try {
    const r = await fetch('/api/cmd', { method: 'POST', body: JSON.stringify({ token, cmd: c, arg }) });
    const j = await r.json();
    if (j.error === 'signin') return signedOut();
    if (!j.ok) note(j.error);
  } catch (e) { note('Not connected. Check the Wi-Fi.'); }
}
function note(t) { $('note').textContent = t || ''; clearTimeout(note.t); if (t) note.t = setTimeout(() => { $('note').textContent = ''; }, 4000); }
function signedOut() { localStorage.removeItem('ghshow.token'); token = ''; if (es) es.close(); show('join'); }
function show(which) { $('join').hidden = which !== 'join'; $('main').hidden = which !== 'main'; $('tabs').hidden = which !== 'main' || role === 'stage'; }

function connect() {
  if (!token) { $('conn').textContent = 'Not connected'; return show('join'); }
  if (es) es.close();
  es = new EventSource('/api/events?token=' + encodeURIComponent(token));
  es.onopen = () => { $('dot').classList.add('on'); $('conn').textContent = 'Connected'; };
  es.onerror = async () => {
    $('dot').classList.remove('on'); $('conn').textContent = 'Reconnecting…';
    try { const r = await fetch('/api/events?token=' + encodeURIComponent(token), { method: 'HEAD' }); if (r.status === 401) signedOut(); } catch (e) { /* offline */ }
  };
  es.addEventListener('hello', (e) => {
    const h = JSON.parse(e.data);
    role = h.role;
    if (h.accent) document.documentElement.style.setProperty('--accent', h.accent);
    $('role').hidden = false; $('role').textContent = { remote: 'Remote', leader: 'Worship leader', speaker: 'Speaker', stage: 'Stage view', nursery: 'Messages' }[role] || role;
    if (role === 'stage') { location.href = '/stage'; return; }
    show('main'); draw();
  });
  es.addEventListener('state', (e) => { st = JSON.parse(e.data); draw(); });
}

function draw() {
  if (!st) return;
  const speaker = role === 'speaker', leader = role === 'leader', msgOnly = role === 'nursery';
  const pv = $('pv');
  pv.classList.toggle('off', !st.live || st.mode !== 'lyrics');
  $('pvLive').hidden = !(st.live && st.mode !== 'clear');
  $('pvText').innerHTML = st.mode === 'black' ? 'Black screen' : st.mode === 'logo' ? 'Logo' : st.mode === 'media' ? esc(st.media || 'Picture or video') : st.live ? (st.live.lines || []).map((l) => `<div>${esc(l)}</div>`).join('') : 'Nothing on the screen';
  const it = st.item;
  $('title').textContent = it ? it.title : 'Nothing open';
  $('sub').textContent = it ? [it.sub, st.next ? 'Next: ' + st.next : ''].filter(Boolean).join(' · ') : '';
  $('parts').innerHTML = it ? it.slides.map((s, i) => `<button class="${i === st.liveIdx ? 'on' : ''}" data-goto="${i}">${esc(s.label)}</button>`).join('') : '';
  $('parts').hidden = speaker || msgOnly;
  $('bigBtns').hidden = msgOnly;
  $('screenBtns').hidden = speaker || leader || msgOnly;
  $('bMsg').hidden = speaker || leader;
  $('setBox').hidden = speaker || msgOnly || (tab !== 'songs' && tab !== 'remote');
  $('set').innerHTML = (st.set || []).map((x) => `<li class="${it && x.key === it.key ? 'cur' : ''}" data-open="${esc(x.key)}"><span>${esc(x.title)}</span><small>${esc(x.tag || '')}</small></li>`).join('');
  // worship leader: the words and chords of the open song, tap a part to show it
  $('leaderBox').hidden = !leader;
  if (leader && it) $('leaderBox').innerHTML = it.slides.map((s, i) => `<div class="part${i === st.liveIdx ? ' cur' : ''}" data-goto="${i}"><b>${esc(s.label.toUpperCase())}</b><div class="chord">${(s.rows || []).map((r) => (r.c ? `<div class="c">${esc(r.c)}</div>` : '') + `<div class="w">${esc(r.w)}</div>`).join('')}</div></div>`).join('');
  if (tab === 'stage' && st.item) { /* stage tab just opens the stage page */ }
}

document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-goto]'); if (g) return cmd('goto', +g.dataset.goto);
  const o = e.target.closest('[data-open]'); if (o) return cmd('open', o.dataset.open);
  const c = e.target.closest('[data-cmd]'); if (c) return cmd(c.dataset.cmd);
});
$('bNext').onclick = () => cmd('next');
$('bPrev').onclick = () => cmd('prev');
$('tabs').onclick = (e) => {
  const b = e.target.closest('[data-t]'); if (!b) return;
  if (b.dataset.t === 'stage') { location.href = '/stage'; return; }
  tab = b.dataset.t; document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
  if (tab === 'songs') $('setBox').scrollIntoView({ behavior: 'smooth' }); else window.scrollTo({ top: 0, behavior: 'smooth' });
};

// quick messages
function drawTypes() {
  $('types').innerHTML = MSG.map((m, i) => `<button class="${i === msgType ? 'on' : ''}" data-t="${i}">${m.icon} ${esc(m.label)}</button>`).join('');
  const m = MSG[msgType];
  $('mTag').hidden = !m.tag; $('mTag').placeholder = m.tag;
  $('mText').value = m.text($('mTag').value.trim());
}
$('bMsg').onclick = () => { $('sheet').hidden = false; drawTypes(); };
$('types').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { msgType = +b.dataset.t; $('mTag').value = ''; drawTypes(); } };
$('mTag').oninput = () => { $('mText').value = MSG[msgType].text($('mTag').value.trim()); };
$('mCancel').onclick = () => { $('sheet').hidden = true; };
$('mSend').onclick = () => { const text = $('mText').value.trim(); if (!text) return; cmd('message', { text, icon: MSG[msgType].icon, kind: MSG[msgType].label }); $('sheet').hidden = true; note('Message sent to the screen.'); };
$('mClear').onclick = () => { cmd('clearMessage'); $('sheet').hidden = true; };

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
connect();
