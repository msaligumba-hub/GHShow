// GH Show — talking to GH Song Book (the shared Google Apps Script web app).
// Sign in with a band member's name and PIN once; GH Show keeps only the session token, never the PIN.
'use strict';

const DEFAULT_URL = 'https://script.google.com/macros/s/AKfycbzHJ1nCp32RX5uFpd57ysRrXBnD_y5KRf5rePBWbXH8ql1OT7HNBcBvn3nReH3AQElj/exec';

async function call(url, opts) {
  let r;
  try { r = await fetch(url, { redirect: 'follow', ...opts }); }
  catch (e) { throw new Error("Can't reach GH Song Book. Check the internet connection."); }
  const text = await r.text().catch(() => '');
  let j = null; try { j = JSON.parse(text); } catch (e) { /* not JSON: Google sent a page instead */ }
  if (!j) throw new Error(explain(r.status, text));
  return j;
}

// Google answers with a web page instead of data when the Apps Script failed; say what it means
function explain(status, text) {
  const t = String(text || '');
  const plain = t.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  if (/authori[sz]|permission/i.test(plain)) return 'GH Song Book needs permission to use Google Drive. In Apps Script, choose authorizeDrive at the top and click Run once, then Deploy → New version.';
  if (/too large|exceeded|limit/i.test(plain)) return 'The backup was too large for Google. Try again; pictures will be left out.';
  if (status === 413) return 'The backup was too large for Google.';
  if (/sign in|accounts\.google/i.test(plain)) return 'The GH Song Book web app is not shared with "Anyone". Check its deployment settings.';
  const m = plain.match(/(?:Error|Exception)[:\s][^.]{0,160}/i);
  return 'GH Song Book sent an unexpected reply' + (m ? ': ' + m[0].trim() : status && status !== 200 ? ` (error ${status}).` : '.');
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
