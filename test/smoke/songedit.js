// Edit song: split a slide at the cursor, save to GH Song Book (Admin), check the slides change.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx); await h.closeDialogs();
  await h.js("document.querySelector('[data-tab=set]').click(); openSong(byId(setIds()[0]))"); await h.wait(500);
  const before = await h.js('slides.length');
  await h.js("document.getElementById('songEditBtn').click()"); await h.wait(600);
  // put the cursor on the 2nd lyric line of the first verse and split
  await h.js(`(()=>{const t=document.getElementById('seText');const lines=t.value.split('\\n');let n=0,seen=0,pos=0;for(let i=0;i<lines.length;i++){const l=lines[i];if(l.trim()&&!/^\\[/.test(l)&&!GHSongs.isChordLine(l)){seen++;if(seen===3){break;}}pos+=l.length+1;}t.focus();t.setSelectionRange(pos,pos);document.getElementById('seSplit').click();})()`);
  await h.wait(300);
  console.log('[se] preview', await h.js("document.getElementById('seCount').textContent"));
  await h.snap(ctx.operator, 'songedit');
  await h.js("document.getElementById('seSave').click()"); await h.wait(3500);
  console.log('[se] slides before/after', before, await h.js('slides.length'), await h.js("slides.slice(0,3).map(x=>x.label+': '+x.lines.length).join(' | ')"));
};
