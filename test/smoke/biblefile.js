// Bible added from a file (MBBTAG): Settings → Bibles → Add a Bible file. Needs GHSHOW_BIBLE_FILE pointing at the church's file.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  const fs = require('fs'), path = require('path');
  const log = (m) => fs.appendFileSync(path.join(ctx.out, 'biblefile.txt'), m + '\n');
  await h.closeDialogs();
  const file = process.env.GHSHOW_BIBLE_FILE;
  const before = await h.js("window.gh.invoke('bible-versions').then(v => v.filter(x => /MBB/.test(x.abbr)).map(x => x.abbr + ':' + x.kind))");
  log('before: ' + JSON.stringify(before));
  const r = await h.js(`window.gh.invoke('bible-add-file', { file: ${JSON.stringify(file)} }).then(r => { bibleVersions = r.versions; drawBibleVersions(); drawBibleSettings(); return { abbr: r.abbr, name: r.name, verses: r.verses, books: r.books, fixed: r.chaptersFixed, missing: r.versesMissing }; })`);
  log('added: ' + JSON.stringify(r));
  log('after: ' + JSON.stringify(await h.js("bibleVersions.filter(x => /MBB/.test(x.abbr)).map(x => x.abbr + ':' + x.kind + ':' + x.lang)")) + ' | settings list: ' + await h.js("document.getElementById('bibFileList').textContent"));
  const find = async (main, second, ref) => {
    await h.js(`document.querySelector('[data-tab=bible]').click(); document.getElementById('bibMain').value=${JSON.stringify(main)}; document.getElementById('bibMain').dispatchEvent(new Event('change')); document.getElementById('bibSecond').value=${JSON.stringify(second)}; document.getElementById('bibSecond').dispatchEvent(new Event('change'));`); await h.wait(1200);
    await h.js(`document.getElementById('bibRef').value=${JSON.stringify(ref)}; document.getElementById('bibFind').click();`); await h.wait(1200);
    return h.js("document.getElementById('bibMsg').textContent + ' | ' + (song && song.kind === 'bible' ? slides.map(s => s.label).join(', ') : '')");
  };
  log('Juan 3:16 MBBTAG+KJV: ' + await find('MBBTAG', 'KJV', 'Juan 3:16'));
  h.key('Space'); await h.wait(1500);
  log('projector: ' + await h.projector().webContents.executeJavaScript("document.getElementById('bRef').textContent + ' | ' + [...document.querySelectorAll('#bCols .bt')].map(t => t.textContent.slice(0, 70)).join(' || ') + ' | ' + document.getElementById('bCopy').textContent"));
  await h.snap(h.projector(), 'biblefile-mbbtag');
  log('Mateo 1:18-21: ' + await find('MBBTAG', '', 'Mateo 1:18-21'));
  log('Mateo 1:5: ' + await find('MBBTAG', '', 'Mateo 1:5'));
  log('Bilang 1:46-48: ' + await find('MBBTAG', '', 'Bilang 1:46-48'));
  log('Ezra 2:5 (left out of the file): ' + await find('MBBTAG', '', 'Ezra 2:5'));
  log('Lucas 3:21-23: ' + await find('MBBTAG', '', 'Lucas 3:21-23'));
  log('ASND still built in: ' + await find('ASND', '', 'Juan 3:16'));
  await h.js("document.querySelector('[data-rmbib=MBBTAG]').click()"); await h.wait(800);
  log('after Remove: ' + JSON.stringify(await h.js("bibleVersions.filter(x => /MBB/.test(x.abbr)).map(x => x.abbr + ':' + x.kind)")) + ' | ' + await h.js("document.getElementById('bibFileMsg').textContent"));
};
