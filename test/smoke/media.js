// Media: add files, cue a video, go live, clear; text style template; appearance; logo; shortcuts dialog.
const path = require('path');
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  await h.closeDialogs();
  await h.js(`window.gh.invoke('media-drop', { paths: ['/home/claude/bg/motion/motion-03-aurora.mp4', '/home/claude/bg/out/07-bokeh-gold.jpg', '/tmp/sound-test.mp4'], folder: 'Worship loops' }).then(r => { mediaLib = r; document.querySelector('[data-tab=media]').click(); drawMedia(); })`);
  await h.wait(5000);
  await h.snap(ctx.operator, 'media-tab');
  await h.js("document.querySelector('.mtile:nth-child(3)').click()"); await h.wait(800);
  await h.snap(ctx.operator, 'media-cued');
  h.key('Enter'); await h.wait(1500);
  await h.snap(h.projector(), 'media-live'); await h.snap(h.stage(), 'media-stage'); await h.snap(ctx.operator, 'media-live-operator');
  h.key('Escape'); await h.wait(1200); await h.snap(h.projector(), 'media-cleared');
  // style: Hymn template
  await h.js("document.querySelector('[data-tab=set]').click(); openSong(byId(setIds()[0]));"); await h.wait(300);
  await h.js("openStyle()"); await h.wait(800);
  await h.js("document.querySelector('[data-tpl=Hymn]').click()"); await h.wait(300);
  await h.snap(ctx.operator, 'style-dialog');
  await h.js("document.getElementById('stSave').click()"); await h.wait(300);
  h.key('Space'); await h.wait(1200); await h.snap(h.projector(), 'style-projector');
  // appearance light + keys
  await h.js("openAppearance(); setTheme({ mode: 'Dim', accent: '#7cc4ff' })"); await h.wait(500);
  await h.js("document.getElementById('appearDlg').close(); openKeys()"); await h.wait(400);
  await h.snap(ctx.operator, 'keys-dialog');
  await h.js("document.getElementById('keysDlg').close(); openLogo()"); await h.wait(400);
  await h.snap(ctx.operator, 'logo-dialog');
  await h.js("setTheme({ mode: 'Dark', accent: '#ffb35c' })");
};
