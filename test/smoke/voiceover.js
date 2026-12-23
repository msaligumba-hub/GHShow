// A heard verse over a PowerPoint/PDF file and over Canva: Esc (or Next after the last verse) goes back.
// GHSHOW_PDF=<a PDF with 3 pages> for the file part.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  await h.closeDialogs();
  await h.js("window.gh.invoke('set-config', { outputsAsWindows: true }).then((c) => { cfg = c; })");
  await h.js("window.gh.invoke('phones-set', {})");
  await h.wait(2500);
  const P = () => h.projector().webContents.executeJavaScript("({ over: document.getElementById('over').classList.contains('on'), ref: document.querySelector('#ovBib .bref').textContent, page: ([...document.querySelectorAll('#doc img')].pop() || {}).src?.slice(-16) || '', frame: !!document.querySelector('#mediaL iframe'), sameFrame: !!document.querySelector('#mediaL iframe')?.dataset.mark })");
  const O = () => h.js("({ open: song && song.title, live: liveSong && liveSong.title, idx: liveIdx, mode, over: !!over })");
  const show = async (what) => console.log('OVER', what, JSON.stringify(await O()), JSON.stringify(await P()));
  const hear = async (ref) => { await h.js(`voicePut('${ref}', true)`); await h.wait(1200); };

  await h.js(`window.gh.invoke('doc-add', { paths: [${JSON.stringify(process.env.GHSHOW_PDF)}] }).then(async () => { mediaLib = await window.gh.invoke('media-list'); const d = mediaLib.items.find((x) => x.type === 'doc'); openSong(docItem(d)); goLive(1); })`);
  await h.wait(3000);
  await show('file page 2');
  await hear('John 3:16'); await show('verse heard'); await h.snap(h.projector(), 'over-projector'); await h.snap(ctx.operator, 'over-operator');
  h.key('Escape'); await h.wait(900); await show('Esc');
  await hear('Romans 8:28-29'); await show('two verses');
  h.key('Space'); await h.wait(900); await show('Next');
  h.key('Space'); await h.wait(900); await show('Next after last');
  h.key('Space'); await h.wait(900); await show('Next in file');
  await h.js("goLiveMedia({ id: 'cv', name: 'Test design', type: 'canva', url: 'https://www.canva.com/design/x/view?embed' }, 'play')"); await h.wait(1500);
  await h.projector().webContents.executeJavaScript("document.querySelector('#mediaL iframe').dataset.mark = '1'");
  await show('canva live');
  await hear('Psalm 23:1'); await show('verse over canva');
  h.key('Escape'); await h.wait(900); await show('Esc');
};
