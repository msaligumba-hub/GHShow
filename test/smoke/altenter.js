module.exports = async (ctx) => {
  const h = require('./helpers')(ctx); await h.closeDialogs();
  await h.js("document.querySelector('[data-tab=set]').click(); openSong(byId(setIds()[3]))"); await h.wait(400);
  const n0 = await h.js('slides.length');
  await h.js("document.querySelectorAll('#cards .card')[1].dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))"); await h.wait(300);
  await h.js("const t=document.getElementById('slEdText'); t.focus(); t.setSelectionRange(t.value.indexOf('\\n')+1, t.value.indexOf('\\n')+1)");
  ctx.operator.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter', modifiers: ['alt'] });
  ctx.operator.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter', modifiers: ['alt'] });
  await h.wait(3500);
  console.log('[ae] slides', n0, '->', await h.js('slides.length'), await h.js("slides.slice(1,3).map(x=>x.label+': '+x.lines.join(' / ')).join(' || ')"), 'dialog open', await h.js("document.getElementById('slEd').open"));
};
