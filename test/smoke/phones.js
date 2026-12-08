// Phones and OBS: join with the PIN, receive state, send next / message, roles; OBS pages served.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  const log = (...a) => console.log('[phones]', ...a);
  await h.closeDialogs();
  const info = await h.js("window.gh.invoke('phones-info')");
  log('addresses', JSON.stringify(info.addresses), 'pin', info.pin, 'qr', !!info.qr, 'err', info.error);
  const base = 'http://127.0.0.1:' + info.port;
  const bad = await (await fetch(base + '/api/join', { method: 'POST', body: JSON.stringify({ name: 'x', pin: '0000' }) })).json();
  log('wrong pin ->', JSON.stringify(bad));
  const j = await (await fetch(base + '/api/join', { method: 'POST', body: JSON.stringify({ name: 'Usher phone', pin: info.pin }) })).json();
  log('join ->', j.ok, j.role);
  // listen to state
  const ctrl = new AbortController(); let last = null, events = 0;
  (async () => { try { const r = await fetch(base + '/api/events?token=' + j.token, { signal: ctrl.signal }); const rd = r.body.getReader(); const d = new TextDecoder(); let b = '';
    for (;;) { const { value, done } = await rd.read(); if (done) break; b += d.decode(value, { stream: true }); let i; while ((i = b.indexOf('\n\n')) >= 0) { const blk = b.slice(0, i); b = b.slice(i + 2); events++; const m = blk.match(/^event: state\ndata: (.*)$/m); if (m) last = JSON.parse(m[1]); } } } catch (e) {} })();
  await h.js("document.querySelector('[data-tab=set]').click(); openSong(byId(setIds()[0])); goLive(0);"); await h.wait(800);
  log('state item', last && last.item && last.item.title, 'liveIdx', last && last.liveIdx, 'set', last && last.set.length);
  const cmd = (c, arg, tok = j.token) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify({ token: tok, cmd: c, arg }) }).then((r) => r.json());
  log('next', JSON.stringify(await cmd('next'))); await h.wait(600);
  log('liveIdx after next', last && last.liveIdx, 'lines', JSON.stringify(last && last.live));
  log('message', JSON.stringify(await cmd('message', { text: 'Owner of plate ABC 1234, please move your car.', icon: '🚗', kind: 'Parking' }))); await h.wait(900);
  await h.snap(h.projector(), 'phone-message-projector'); await h.snap(h.stage(), 'phone-message-stage'); await h.snap(ctx.operator, 'phone-message-operator');
  log('clearMessage', JSON.stringify(await cmd('clearMessage'))); await h.wait(400);
  // speaker role
  const dev = (await h.js("window.gh.invoke('phones-info')")).devices.find((d) => d.name === 'Usher phone');
  log('device online', dev.online);
  await h.js(`window.gh.invoke('device-set', { id: '${dev.id}', role: 'speaker' })`); await h.wait(300);
  log('speaker black ->', JSON.stringify(await cmd('black')), 'speaker next ->', JSON.stringify(await cmd('next')));
  // pages
  for (const p of ['/r', '/app/web/remote.js', '/broadcast', '/projector', '/stage', '/app/output.html?role=projector']) { const r = await fetch(base + p, { redirect: 'manual' }); log('GET', p, r.status, r.headers.get('location') || ''); }
  // dialogs
  await h.js("openQuick()"); await h.wait(400); await h.js("document.querySelector('[data-q=\"0\"]').click(); document.getElementById('qmTag').value='NBC 4521'; document.getElementById('qmTag').oninput()"); await h.wait(200);
  await h.snap(ctx.operator, 'quick-dialog');
  await h.js("document.getElementById('qmPos').value='top'; document.getElementById('qmShow').click()"); await h.wait(900);
  await h.snap(h.projector(), 'quick-top-projector');
  await h.js("clearQuick()");
  await h.js("document.getElementById('btnPhones').click()"); await h.wait(900);
  await h.snap(ctx.operator, 'phones-dialog');
  await h.js(`window.gh.invoke('device-set', { id: '${dev.id}', remove: true })`); await h.wait(300);
  log('removed; cmd ->', JSON.stringify(await cmd('next')));
  ctrl.abort();
};
