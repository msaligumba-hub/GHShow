// NLT (current text) and NLT1996 (first edition) built in from the church's files: side by side, the Numbers tables,
// the repaired 2 Samuel 19:41, Revelation verses the 1996 file ran together, joined verses, and the credits list.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  const fs = require('fs'), path = require('path');
  const log = (m) => fs.appendFileSync(path.join(ctx.out, 'nlt.txt'), m + '\n');
  await h.closeDialogs();
  log('versions: ' + JSON.stringify(await h.js("window.gh.invoke('bible-versions').then(v => v.filter(x => /NLT|NASB|TPT/.test(x.abbr)).map(x => x.abbr + ':' + x.kind + ':' + x.name))")));
  const find = async (main, second, ref) => {
    await h.js(`document.querySelector('[data-tab=bible]').click(); document.getElementById('bibMain').value=${JSON.stringify(main)}; document.getElementById('bibMain').dispatchEvent(new Event('change')); document.getElementById('bibSecond').value=${JSON.stringify(second)}; document.getElementById('bibSecond').dispatchEvent(new Event('change'));`); await h.wait(1200);
    await h.js(`document.getElementById('bibRef').value=${JSON.stringify(ref)}; document.getElementById('bibFind').click();`); await h.wait(1200);
    return h.js("document.getElementById('bibMsg').textContent + ' | ' + (song && song.kind === 'bible' ? slides.map(s => s.label).join(', ') : '') + ' | paste open ' + document.getElementById('pasteDlg').open");
  };
  const proj = () => h.projector().webContents.executeJavaScript("document.getElementById('bRef').textContent + ' | ' + [...document.querySelectorAll('#bCols .bt')].map(t => t.textContent.replace(/\\n/g, ' / ').slice(0, 160)).join(' || ') + ' | credit [' + document.getElementById('bCopy').textContent + ']'");
  log('John 3:16 NLT+NLT1996: ' + await find('NLT', 'NLT1996', 'John 3:16'));
  h.key('Space'); await h.wait(1500);
  log('projector: ' + await proj());
  await h.snap(h.projector(), 'nlt-both');
  log('Genesis 1:2 NLT+NLT1996: ' + await find('NLT', 'NLT1996', 'Genesis 1:2'));
  h.key('Space'); await h.wait(1500);
  log('projector: ' + await proj());
  log('Numbers 1:20-24 NLT: ' + await find('NLT', '', 'Numbers 1:20-24'));
  h.key('Space'); await h.wait(1500);
  log('projector 1:20: ' + await proj());
  await h.snap(h.projector(), 'nlt-numbers1');
  await h.js('next()'); await h.wait(1500);
  log('projector next: ' + await proj());
  log('Numbers 2:3 NLT1996: ' + await find('NLT1996', '', 'Numbers 2:3'));
  h.key('Space'); await h.wait(1500);
  log('projector 2:3: ' + await proj());
  await h.snap(h.projector(), 'nlt1996-numbers2');
  log('2 Samuel 19:41 NLT: ' + await find('NLT', '', '2 Samuel 19:41'));
  h.key('Space'); await h.wait(1500);
  log('projector: ' + await proj());
  log('Revelation 1:1-3 NLT1996: ' + await find('NLT1996', '', 'Revelation 1:1-3'));
  log('Job 36:16-21 NLT1996: ' + await find('NLT1996', '', 'Job 36:16-21'));
  log('Matthew 17:20-21 NLT: ' + await find('NLT', '', 'Matthew 17:20-21'));
  log('Leviticus 25:33 NLT1996: ' + await find('NLT1996', '', 'Leviticus 25:33'));
  h.key('Space'); await h.wait(1500);
  log('projector: ' + await proj());
  log('Credits: ' + await h.js("drawBibleSettings(), document.getElementById('bibCredits').innerText.split('\\n').filter(l => /NLT|NASB/.test(l)).join(' || ')"));
};
