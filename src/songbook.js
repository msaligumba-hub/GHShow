// GH Show — talking to GH Song Book (the shared Google Apps Script web app).
// Sign in with a band member's name and PIN once; GH Show keeps only the session token, never the PIN.
'use strict';

const DEFAULT_URL = 'https://script.google.com/macros/s/AKfycbzHJ1nCp32RX5uFpd57ysRrXBnD_y5KRf5rePBWbXH8ql1OT7HNBcBvn3nReH3AQElj/exec';

async function call(url, opts) {
  let r;
  try { r = await fetch(url, { redirect: 'follow', ...opts }); }
  catch (e) { throw new Error("Can't reach GH Song Book. Check the internet connection."); }
  const j = await r.json().catch(() => null);
  if (!j) throw new Error('GH Song Book sent an unexpected reply.');
  return j;
}

async function signIn(url, name, pin) {
  const j = await call(url || DEFAULT_URL, { method: 'POST', body: JSON.stringify({ action: 'signin', name, pin }) });
  if (!j.ok) throw new Error(j.error || 'Sign-in failed.');
  return { token: j.token, me: j.me };
}

async function fetchAll(url, token) {
  const u = new URL(url || DEFAULT_URL);
  u.searchParams.set('token', token);
  const j = await call(u.toString(), { method: 'GET' });
  if (!j.ok) {
    const e = new Error(j.error === 'signin' ? 'Please sign in to GH Song Book again.' : j.error || 'Sync failed.');
    e.signin = j.error === 'signin';
    throw e;
  }
  return {
    me: j.me,
    songs: (j.songs || []).map((s) => ({ id: String(s.id), title: String(s.title || ''), artist: String(s.artist || ''), key: String(s.key || ''), text: String(s.text || '') })),
    schedule: j.schedule || [],
    setlist: j.setlist || [],
    firebase: j.firebase || null,
  };
}

// any signed-in action (backups, saving songs)
async function post(url, token, body) {
  const j = await call(url || DEFAULT_URL, { method: 'POST', body: JSON.stringify({ ...body, token }) });
  if (!j.ok) {
    const e = new Error(j.error === 'signin' ? 'Please sign in to GH Song Book again.' : j.error === 'unknown action' ? 'GH Song Book needs its Apps Script updated for this. See the GH Show README.' : j.error || 'Request failed.');
    e.signin = j.error === 'signin';
    throw e;
  }
  return j;
}

module.exports = { DEFAULT_URL, signIn, fetchAll, post };
