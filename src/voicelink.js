// GH Show — the voice laptop's link to the church computer. The laptop listens; only the reference ("John 3:16")
// is sent, over the church network, using the same PIN sign-in as the phone remote.
'use strict';

// "192.168.1.20", "http://192.168.1.20:5050/r" -> "http://192.168.1.20:5050"
function address(text) {
  const m = String(text || '').trim().match(/^(?:http:\/\/)?([a-z0-9.-]+)(?::(\d{1,5}))?(?:\/.*)?$/i);
  if (!m) throw new Error('Type the church computer\'s address as GH Show shows it, for example 192.168.1.20:5050.');
  return `http://${m[1]}:${m[2] || 5050}`;
}

async function post(url, body) {
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) }); }
  catch (e) { throw new Error("Can't reach the church computer. Check that GH Show is open there, both are on the same network, and the address is right."); }
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ...j };
}

async function pair(to, pin) {
  const url = address(to);
  const r = await post(`${url}/api/join`, { pin: String(pin || '').trim(), name: 'Voice laptop' });
  if (!r.ok || !r.token) throw new Error(r.error || 'That computer did not answer like GH Show does.');
  return { url, token: r.token };
}

async function send(url, token, ref, verse, version) {
  const r = await post(`${url}/api/cmd`, { token, cmd: 'voiceShow', arg: { ref: ref || null, verse: !!verse, version: version || null } });
  if (r.status === 401) throw new Error('The church computer no longer knows this laptop. Connect it again in ⚙ Settings → Voice command.');
  if (!r.ok) throw new Error(r.error || 'The church computer did not accept the verse.');
  return true;
}

module.exports = { address, pair, send };
