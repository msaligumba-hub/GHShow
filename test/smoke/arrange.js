// Arrange: move, repeat, skip, blank for this service only; next() follows; song text unchanged.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx); await h.closeDialogs();
  await h.js("document.querySelector('[data-tab=set]').click(); openSong(byId(setIds()[1]))"); await h.wait(500);
  const text0 = await h.js('song.text');
  const labels = () => h.js("slides.map(x=>x.label+(x.skip?'(skip)':'')).join(' | ')");
  console.log('[ar] start', await labels());
  await h.js("document.getElementById('arrBtn').click()"); await h.wait(300);
  // drag slide 0 to position 2 via the move helper
  await h.js("arrMove(0, 2)"); await h.wait(600);
  console.log('[ar] after move', await labels());
  const menu = async (i, a) => { await h.js(`document.querySelectorAll('#cards .card')[${i}].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:600,clientY:400}))`); await h.wait(200); await h.js(`document.querySelector('.menu [data-a=${a}]').click()`); await h.wait(600); };
  await menu(1, 'rep'); console.log('[ar] after repeat', await labels());
  await menu(3, 'skip'); console.log('[ar] after skip', await labels());
  await menu(0, 'blank'); console.log('[ar] after blank', await labels());
  await h.snap(ctx.operator, 'arrange');
  // keyboard: arrow moves selection, Alt+arrow moves box
  await h.js("selIdx=0; drawCards()");
  ctx.operator.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Right' }); await h.wait(200);
  console.log('[ar] selIdx after Right', await h.js('selIdx'));
  await h.js("document.getElementById('arrBtn').click()"); await h.wait(300);
  // present through: next skips the skipped one
  await h.js("goLive(0)"); const seq = [];
  for (let k = 0; k < 6; k++) { seq.push(await h.js("liveSlides[liveIdx].label")); await h.js('next()'); await h.wait(150); }
  console.log('[ar] presenting', seq.join(' > '));
  console.log('[ar] song text unchanged', (await h.js('byId(song.id).text')) === text0, '| set tag', await h.js("!!document.querySelector('#setList .arrtag')"));
  await h.snap(ctx.operator, 'arrange-done');
  await h.js("window.confirm=()=>true; document.getElementById('arrReset').click()"); await h.wait(600);
  console.log('[ar] after reset', await labels());
};
