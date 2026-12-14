// MBBTAG built in: version list, Tagalog beside KJV with the PBS credit line, fixed list chapters, the lists added from the church's Missing Verses file (shown a part at a time).
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  const fs = require('fs'), path = require('path');
  const log = (m) => fs.appendFileSync(path.join(ctx.out, 'mbbtag.txt'), m + '\n');
  await h.closeDialogs();
  log('versions: ' + JSON.stringify(await h.js("window.gh.invoke('bible-versions').then(v => v.map(x => x.abbr + ':' + x.kind))")));
  const find = async (main, second, ref) => {
    await h.js(`document.querySelector('[data-tab=bible]').click(); document.getElementById('bibMain').value=${JSON.stringify(main)}; document.getElementById('bibMain').dispatchEvent(new Event('change')); document.getElementById('bibSecond').value=${JSON.stringify(second)}; document.getElementById('bibSecond').dispatchEvent(new Event('change'));`); await h.wait(1200);
    await h.js(`document.getElementById('bibRef').value=${JSON.stringify(ref)}; document.getElementById('bibFind').click();`); await h.wait(1200);
    return h.js("document.getElementById('bibMsg').textContent + ' | ' + (song && song.kind === 'bible' ? slides.map(s => s.label).join(', ') : '') + ' | paste open ' + document.getElementById('pasteDlg').open");
  };
  log('Juan 3:16 MBBTAG+KJV: ' + await find('MBBTAG', 'KJV', 'Juan 3:16'));
  h.key('Space'); await h.wait(1500);
  log('projector: ' + await h.projector().webContents.executeJavaScript("document.getElementById('bRef').textContent + ' | ' + [...document.querySelectorAll('#bCols .bt')].map(t => t.textContent.slice(0, 70)).join(' || ') + ' | ' + document.getElementById('bCopy').textContent"));
  await h.snap(h.projector(), 'mbbtag-projector');
  log('Mateo 1:18-21: ' + await find('MBBTAG', '', 'Mateo 1:18-21'));
  log('Lucas 3:21-23: ' + await find('MBBTAG', '', 'Lucas 3:21-23'));
  log('Ezra 2:5: ' + await find('MBBTAG', '', 'Ezra 2:5'));
  log('Ezra 2 (whole chapter): ' + await find('MBBTAG', 'KJV', 'Ezra 2'));
  log('Bilang 7:12: ' + await find('MBBTAG', 'KJV', 'Bilang 7:12'));
  h.key('Space'); await h.wait(1500);
  const proj = () => h.projector().webContents.executeJavaScript("document.getElementById('bRef').textContent + ' | lines ' + [...document.querySelectorAll('#bCols .bt')].map(t => t.textContent.split('\\n').length + ' size ' + t.style.fontSize).join(' || ') + ' | ' + document.querySelector('#bCols .bt').textContent.slice(0, 120).replace(/\\n/g, ' / ')");
  log('projector 7:12 part 1: ' + await proj());
  await h.snap(h.projector(), 'mbbtag-list1');
  await h.js('next()'); await h.wait(1500);
  log('projector 7:12 part 2: ' + await proj());
  await h.snap(h.projector(), 'mbbtag-list2');
  log('Ezra 2:5 alone: ' + await find('MBBTAG', '', 'Ezra 2:5'));
  h.key('Space'); await h.wait(1500);
  log('projector Ezra 2:3-20: ' + await proj());
  await h.snap(h.projector(), 'mbbtag-ezra');
  log('1 Cronica 11:30: ' + await find('MBBTAG', '', '1 Cronica 11:30'));
  log('Nehemias 7:8-73: ' + await find('MBBTAG', '', 'Nehemias 7:8-73'));
  log('Mga Bilang 33:50-56: ' + await find('MBBTAG', '', 'Bilang 33:50-56'));
  log('Awit 23 (whole chapter): ' + await find('MBBTAG', 'ASND', 'Awit 23'));
  log('Settings file list: "' + await h.js("drawBibleSettings(), document.getElementById('bibFileList').textContent") + '"');
};
