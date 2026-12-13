// A background video behind the words: Today's queue bar pauses and moves it on the projector and in the preview.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  const fs = require('fs'), path = require('path');
  const log = (m) => fs.appendFileSync(path.join(ctx.out, 'bgvideo.txt'), m + '\n');
  const proj = () => (h.projector() ? h.projector().webContents.executeJavaScript("(() => { const v = [...document.querySelectorAll('#bg video')].pop(); return v ? { t: +v.currentTime.toFixed(1), paused: v.paused } : null; })()") : Promise.resolve('no projector'));
  const pv = () => h.js("(() => { const v = document.querySelector('#pvLive video'); return v ? { t: +v.currentTime.toFixed(1), paused: v.paused } : null; })()");
  const bar = () => h.js("(document.getElementById('qPlay').hidden ? 'hidden' : document.getElementById('qpBadge').textContent + ' ' + document.getElementById('qpName').textContent + ' ' + document.getElementById('qpTime').textContent + ' ' + document.getElementById('qpToggle').textContent)");
  await h.closeDialogs();
  await h.js("(async () => { const b = bgs.find(x => x.type === 'video'); cfg = await window.gh.invoke('set-config', { background: { type: 'video', file: b.file } }); mode = 'clear'; syncModeButtons(); drawBgs(); send(); })()");
  await h.wait(2500);
  log('bar: ' + await bar()); log('projector bg: ' + JSON.stringify(await proj()) + ' preview: ' + JSON.stringify(await pv()));
  await h.js("document.getElementById('qpToggle').click()"); await h.wait(1200);
  log('after Pause: ' + await bar() + ' | projector ' + JSON.stringify(await proj()) + ' preview ' + JSON.stringify(await pv()));
  await h.js("{ const s = document.getElementById('qpSeek'); s.value = 30; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); }"); await h.wait(1500);
  log('after seek 30: ' + await bar() + ' | projector ' + JSON.stringify(await proj()) + ' preview ' + JSON.stringify(await pv()));
  h.key('K'); await h.wait(1500);
  log('after K (play): ' + await bar() + ' | projector ' + JSON.stringify(await proj()) + ' preview ' + JSON.stringify(await pv()));
  await h.snap(ctx.operator, 'bgvideo-operator');
  // now a video in front, from the queue path
  await h.js("goLiveMedia(builtInMedia().find(x => x.type === 'video'), 'loop')"); await h.wait(2000);
  log('front video: ' + await bar());
  await h.js("document.getElementById('qpToggle').click()"); await h.wait(1200);
  const front = () => (h.projector() ? h.projector().webContents.executeJavaScript("(() => { const v = document.querySelector('#mediaL video'); return v ? { t: +v.currentTime.toFixed(1), paused: v.paused } : null; })()") : Promise.resolve('no projector'));
  log('front after Pause: ' + await bar() + ' | projector ' + JSON.stringify(await front()) + ' preview ' + JSON.stringify(await h.js("(() => { const v = document.querySelector('#pvLive .pvtext video'); return v ? { t: +v.currentTime.toFixed(1), paused: v.paused } : null; })()")));
  await h.js("{ const s = document.getElementById('qpSeek'); s.value = 45; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); }"); await h.wait(1500);
  log('front after seek 45: ' + await bar() + ' | projector ' + JSON.stringify(await front()) + ' preview ' + JSON.stringify(await h.js("(() => { const v = document.querySelector('#pvLive .pvtext video'); return v ? { t: +v.currentTime.toFixed(1), paused: v.paused } : null; })()")));
  await h.snap(ctx.operator, 'bgvideo-front');
};
