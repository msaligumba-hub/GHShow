// Find chords window: take the chord sheet from the page and tidy it into the song.
const { BrowserWindow } = require('electron');
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx); await h.closeDialogs();
  await h.js("document.querySelector('[data-tab=set]').click(); openSong(byId(setIds()[2])); openSongEd()"); await h.wait(500);
  await h.js("document.getElementById('seFind').click()"); await h.wait(800);
  const w = BrowserWindow.getAllWindows().find((x) => x.getTitle().startsWith('Find chords') || /ultimate/.test(x.webContents.getURL()));
  console.log('[fc] window', !!w, w && w.webContents.getURL().slice(0, 60));
  const sheet = `Key: D\nCapo: 2\n[Intro]\nD  G  D\n\n[Verse 1]\nD            G\nFirst verse line here\nA           D\nSecond verse line here\n\n[Chorus]\nG        D\nChorus line one\nA          D\nChorus line two (x2)\n\n[Verse 2]\nD          G\nAnother verse line\n\n[Chorus]\n\n[Bridge]\nBm     G\nBridge line`;
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<title>Test Song Chords by Test @ Ultimate-Guitar.Com</title><body><nav>Print Transpose</nav><pre>${sheet.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre></body>`));
  await h.wait(500);
  await h.js("window.confirm = () => true; document.getElementById('seGrab').click()"); await h.wait(800);
  console.log('[fc] text', JSON.stringify(await h.js("document.getElementById('seText').value.slice(0,80)")));
  console.log('[fc] note', await h.js("document.getElementById('seGrabbed').textContent"), '| key', await h.js("document.getElementById('seKey').value"));
  await h.snap(ctx.operator, 'findchords');
  await h.js("document.getElementById('seFindClose').click(); document.getElementById('seCancel').click()");
};
