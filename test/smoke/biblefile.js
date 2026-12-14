// Settings → Bibles → Add a Bible file. MBBTAG is built in since 0.23.1, so adding the church's file again is refused
// with a clear message and the version list stays the same. Needs GHSHOW_BIBLE_FILE pointing at the church's file.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  const fs = require('fs'), path = require('path');
  const log = (m) => fs.appendFileSync(path.join(ctx.out, 'biblefile.txt'), m + '\n');
  await h.closeDialogs();
  const file = process.env.GHSHOW_BIBLE_FILE;
  const mbb = "window.gh.invoke('bible-versions').then(v => v.filter(x => /MBB/.test(x.abbr)).map(x => x.abbr + ':' + x.kind))";
  log('before: ' + JSON.stringify(await h.js(mbb)));
  log('add: ' + await h.js(`window.gh.invoke('bible-add-file', { file: ${JSON.stringify(file)} }).then(r => 'added ' + r.abbr, e => 'refused: ' + String(e.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))`));
  log('after: ' + JSON.stringify(await h.js(mbb)));
  log('bad file: ' + await h.js(`window.gh.invoke('bible-add-file', { file: ${JSON.stringify(path.join(__dirname, 'helpers.js'))} }).then(r => 'added ' + r.abbr, e => 'refused: ' + String(e.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))`));
};
