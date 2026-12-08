// Import dialog with a few FreeShow songs, saved to this computer only, then export check.
const fs = require('fs'), path = require('path'), AdmZip = require('adm-zip');
const I = require('../../src/freeshow-import');
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  await h.closeDialogs();
  const dir = '/home/claude/fsx/raw';
  const items = ['Agnus Dei.show', 'Build my Life.show', 'This Is Our God.show', 'Unnamed.show', 'Forever (Kari Jobe).show'].flatMap((f) => I.readAny(f, fs.readFileSync(path.join(dir, f)), AdmZip));
  await h.js(`document.getElementById('btnIE').click();
    ieRows = ${JSON.stringify(items)}.map(s => ({ s, bad: s.empty ? 'No words · skip' : '', on: !s.empty }));
    document.getElementById('iePrev').hidden = false; document.getElementById('ieToLocal').checked = true; drawImport();`);
  await h.wait(500); await h.snap(ctx.operator, 'import-preview');
  await h.js("document.getElementById('ieGo').click()"); await h.wait(1200);
  await h.snap(ctx.operator, 'import-done');
  await h.closeDialogs();
  await h.js("document.querySelector('[data-tab=songs]').click(); document.getElementById('search').value='agnus'; drawSongs(); document.querySelector('#songList li').click();");
  await h.wait(500); await h.snap(ctx.operator, 'import-song-open');
};
