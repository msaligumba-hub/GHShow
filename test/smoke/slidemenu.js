// Slide menu: duplicate, copy as another part, quick edit; Edit song with chords hidden; OBS mini preview.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx); await h.closeDialogs();
  await h.js("document.querySelector('[data-tab=set]').click(); openSong(byId(setIds()[1])); goLive(0)"); await h.wait(600);
  const labels = () => h.js("slides.map(x=>x.label).join(' | ')");
  console.log('[sm] start', await labels());
  const menu = async (i, a) => { await h.js(`document.querySelectorAll('#cards .card')[${i}].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:600,clientY:400}))`); await h.wait(200); await h.js(`document.querySelector('.menu [data-a=${a}]').click()`); await h.wait(300); };
  await menu(0, 'dup'); await h.wait(3000); console.log('[sm] after duplicate', await labels());
  await menu(0, 'copy'); await h.snap(ctx.operator, 'sm-part');
  await h.js("document.getElementById('partName').value='Tag'; document.getElementById('partOk').click()"); await h.wait(3000);
  console.log('[sm] after copy as Tag', await labels());
  await h.js("document.querySelectorAll('#cards .card')[1].dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))"); await h.wait(300);
  await h.js("const t=document.getElementById('slEdText'); t.value = t.value.split('\\n')[0] + '\\nA brand new second line'"); await h.snap(ctx.operator, 'sm-quick');
  await h.js("document.getElementById('slEdSave').click()"); await h.wait(3000);
  console.log('[sm] slide 2 now', await h.js("JSON.stringify(slides[1].lines)"));
  await h.js("openSongEd(); const c=document.getElementById('seChords'); c.checked=false; c.onchange()"); await h.wait(500);
  console.log('[sm] editor has chord lines?', await h.js("document.getElementById('seText').value.split('\\n').some(l=>l.trim()&&GHSongs.isChordLine(l))"));
  await h.snap(ctx.operator, 'sm-lyrics');
  await h.js("document.getElementById('seCancel').click(); goLive(2)"); await h.wait(800);
  await h.snap(ctx.operator, 'sm-right');
};
