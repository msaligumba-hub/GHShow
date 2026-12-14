// Bible look: the Template picker above a passage, font size from Text style, and the three church versions.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  const fs = require('fs'), path = require('path');
  const log = (m) => fs.appendFileSync(path.join(ctx.out, 'biblestyle.txt'), m + '\n');
  const proj = () => (h.projector() ? h.projector().webContents.executeJavaScript(`(() => { const t = document.querySelector('#bCols .bt'), b = document.getElementById('bib');
    if (!t) return null; const cs = getComputedStyle(t), cc = getComputedStyle(document.getElementById('bCols'));
    return { fontPx: Math.round(parseFloat(cs.fontSize)), font: cc.fontFamily.split(',')[0], caps: cc.textTransform, align: cc.textAlign, cls: b.className }; })()`) : Promise.resolve('no projector'));
  await h.closeDialogs();
  log('versions: ' + JSON.stringify(await h.js("window.gh.invoke('bible-versions').then(v => v.map(x => x.abbr + ':' + x.kind + ':' + x.lang))")));
  log('bibleStyle at start: ' + JSON.stringify(await h.js('cfg.bibleStyle')));
  await h.js("document.querySelector('[data-tab=bible]').click(); document.getElementById('bibMain').value='KJV'; document.getElementById('bibMain').dispatchEvent(new Event('change')); document.getElementById('bibSecond').value=''; document.getElementById('bibSecond').dispatchEvent(new Event('change')); document.getElementById('bibRef').value='John 3:16'; document.getElementById('bibFind').click();");
  await h.wait(1200);
  log('template row hidden: ' + await h.js("document.getElementById('tplPickRow').hidden") + ', edit look hidden: ' + await h.js("document.getElementById('tplEdit').hidden") + ', edit song hidden: ' + await h.js("document.getElementById('songEditBtn').hidden"));
  log('template picked: ' + await h.js("document.getElementById('tplPick').value + ' | ' + [...document.getElementById('tplPick').options].map(o => o.text).join(', ')"));
  h.key('Space'); await h.wait(1500);
  log('projector default: ' + JSON.stringify(await proj()));
  await h.snap(h.projector(), 'biblestyle-default');
  // pick Big and Bold for all Bible verses
  await h.js("{ const s = document.getElementById('tplPick'); s.value = 'Big and Bold'; s.onchange(); }"); await h.wait(1500);
  log('after Big and Bold: ' + JSON.stringify(await proj()) + ' cfg ' + JSON.stringify(await h.js('cfg.bibleStyle')));
  await h.snap(h.projector(), 'biblestyle-bigbold');
  // Edit look… opens Text style on "All Bible verses"; type a size and Save
  await h.js("document.getElementById('tplEdit').click()"); await h.wait(800);
  log('edit look opens on: ' + await h.js("document.getElementById('stWhere').value") + ' preview: ' + await h.js("document.querySelector('#stPrev .stbox').textContent"));
  await h.snap(ctx.operator, 'biblestyle-editor');
  await h.js("{ const p = document.getElementById('stPx'); p.value = 60; p.oninput(); document.getElementById('stSave').click(); }"); await h.wait(1500);
  log('after size 60: ' + JSON.stringify(await proj()));
  await h.js("document.getElementById('tplEdit').click()"); await h.wait(500);
  await h.js("{ const p = document.getElementById('stPx'); p.value = 120; p.oninput(); document.querySelector('#stAlign [data-v=Left]').click(); document.getElementById('stSave').click(); }"); await h.wait(1500);
  log('after size 120 + Left: ' + JSON.stringify(await proj()));
  await h.snap(h.projector(), 'biblestyle-120');
  // a long passage still fits the screen
  await h.js("document.getElementById('bibRef').value='Psalm 119:176'; document.getElementById('bibFind').click();"); await h.wait(1000);
  h.key('Space'); await h.wait(1500);
  log('one verse, size 120: ' + JSON.stringify(await proj()));
  // back to the default look
  await h.js("{ const s = document.getElementById('tplPick'); s.value = ''; s.onchange(); }"); await h.wait(1200);
  log('after Default: ' + JSON.stringify(await proj()) + ' cfg ' + JSON.stringify(await h.js('cfg.bibleStyle')));
  // songs keep their own template picker
  await h.js("openSong(lib.songs[0])"); await h.wait(500);
  log('song template label: ' + await h.js("document.getElementById('tplPickRow').title + ' | ' + document.getElementById('tplPick').options[0].text + ' | edit song hidden ' + document.getElementById('songEditBtn').hidden"));
  // NASB1995 is built in: no pasting, the church's own text, no credit line on the slide
  await h.js("document.querySelector('[data-tab=bible]').click(); document.getElementById('bibMain').value='NASB1995'; document.getElementById('bibMain').dispatchEvent(new Event('change'));"); await h.wait(1200);
  await h.js("document.getElementById('bibRef').value='John 3:16'; document.getElementById('bibFind').click();"); await h.wait(1200);
  log('NASB1995: ' + await h.js("document.getElementById('bibMsg').textContent + ' | paste open ' + document.getElementById('pasteDlg').open"));
  h.key('Space'); await h.wait(1500);
  log('NASB1995 projector: ' + await h.projector().webContents.executeJavaScript("document.querySelector('.bcol .bt').textContent.slice(0,80) + ' | copyright [' + document.getElementById('bCopy').textContent + ']'"));
  await h.snap(h.projector(), 'biblestyle-nasb1995');
  await h.js("document.getElementById('bibRef').value='Genesis 1:16'; document.getElementById('bibFind').click();"); await h.wait(1200);
  h.key('Space'); await h.wait(1200);
  log('NASB1995 Gen 1:16: ' + await h.projector().webContents.executeJavaScript("document.querySelector('.bcol .bt').textContent"));
  await h.snap(h.projector(), 'biblestyle-nasb-brackets');
  log('versions after: ' + JSON.stringify(await h.js("window.gh.invoke('bible-versions').then(v => v.filter(x => x.kind !== 'built-in').map(x => x.abbr + ' · ' + x.name))")));
  // ASND is built in: Tagalog next to KJV, with Biblica's credit line, and a joined verse (Levitico 11:4-8)
  await h.js("document.getElementById('bibMain').value='ASND'; document.getElementById('bibMain').dispatchEvent(new Event('change')); document.getElementById('bibSecond').value='KJV'; document.getElementById('bibSecond').dispatchEvent(new Event('change'));"); await h.wait(1500);
  await h.js("document.getElementById('bibRef').value='Juan 3:16'; document.getElementById('bibFind').click();"); await h.wait(1500);
  h.key('Space'); await h.wait(1500);
  log('ASND + KJV: ' + await h.js("document.getElementById('bibMsg').textContent") + ' | ' + await h.projector().webContents.executeJavaScript("document.getElementById('bRef').textContent + ' | ' + [...document.querySelectorAll('#bCols .bt')].map(t => t.textContent.slice(0, 60)).join(' || ') + ' | ' + document.getElementById('bCopy').textContent"));
  await h.snap(h.projector(), 'biblestyle-asnd');
  await h.js("document.getElementById('bibSecond').value=''; document.getElementById('bibSecond').dispatchEvent(new Event('change'));"); await h.wait(1500);
  await h.js("document.getElementById('bibRef').value='Levitico 11:4-6'; document.getElementById('bibFind').click();"); await h.wait(1500);
  h.key('Space'); await h.wait(1200);
  await h.snap(h.projector(), 'biblestyle-asnd-joined');
  log('ASND Levitico 11:5: ' + await h.js("document.getElementById('bibMsg').textContent + ' | ' + slides.map(s => s.label).join(', ')"));
};
