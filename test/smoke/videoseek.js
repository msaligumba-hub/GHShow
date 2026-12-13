// Live video: the pause button and seek bar in Today's queue follow the projector, and the projector follows them.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  const fs = require('fs'), path = require('path');
  const log = (m) => fs.appendFileSync(path.join(ctx.out, 'videoseek.txt'), m + '\n');
  const proj = () => h.projector().webContents.executeJavaScript("(() => { const v = document.querySelector('#mediaL video'); return v ? { t: v.currentTime, paused: v.paused } : null; })()");
  await h.closeDialogs();
  const vid = process.env.GHSHOW_TEST_VIDEO || '/home/claude/harness/test.webm';
  await h.js(`window.gh.invoke('media-drop', { paths: [${JSON.stringify(vid)}], folder: 'Worship loops' }).then(r => { mediaLib = r; drawMedia(); })`);
  await h.wait(3000);
  await h.js("goLiveMedia(mediaLib.items.find(x => x.type === 'video'), 'play')");
  await h.wait(2500);
  log('bar shown: ' + await h.js("!document.getElementById('qPlay').hidden") + ' · ' + await h.js("document.getElementById('qpTime').textContent"));
  log('projector playing: ' + JSON.stringify(await proj()));
  await h.snap(ctx.operator, 'videoseek-playing');
  await h.js("document.getElementById('qpToggle').click()"); await h.wait(1200);
  log('after Pause: ' + JSON.stringify(await proj()) + ' · button ' + await h.js("document.getElementById('qpToggle').textContent"));
  await h.js("{ const s = document.getElementById('qpSeek'); s.value = 40; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); }"); await h.wait(1500);
  log('after seek to 40: ' + JSON.stringify(await proj()) + ' · ' + await h.js("document.getElementById('qpTime').textContent"));
  await h.js("document.getElementById('qpToggle').click()"); await h.wait(1500);
  log('after Play: ' + JSON.stringify(await proj()));
  h.key('Left', ['shift']); await h.wait(1200);
  log('after Shift+Left: ' + JSON.stringify(await proj()));
  await h.snap(ctx.operator, 'videoseek-seeked'); await h.snap(h.projector(), 'videoseek-projector');
  h.key('Escape', ['shift']); await h.wait(1200); h.key('Escape', ['shift']); await h.wait(2500);
  log('after Stop and Resume: ' + JSON.stringify(await proj()));
};
