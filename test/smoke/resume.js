module.exports = async (ctx) => {
  const h = require('./helpers')(ctx); await h.closeDialogs();
  await h.js("document.querySelector('[data-tab=set]').click(); openSong(byId(setIds()[0])); goLive(2)"); await h.wait(600);
  const before = await h.js("liveSlides[liveIdx].label");
  await h.js("document.getElementById('btnStop').click()"); await h.wait(600);
  console.log('[resume] stopped', await h.js("stopped+' '+mode+' '+document.getElementById('btnStop').textContent"));
  await h.js("document.getElementById('btnStop').click()"); await h.wait(800);
  console.log('[resume] back', before, '->', await h.js("stopped+' '+mode+' '+(liveSlides[liveIdx]||{}).label+' '+document.getElementById('btnStop').textContent"));
  await h.snap(h.projector(), 'resume-proj');
};
