// Back up to the stand-in Apps Script and open the dialog.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  await h.closeDialogs();
  await h.js("document.getElementById('btnSettings').click()"); await h.wait(800);
  await h.js("document.getElementById('btnBackupOpen').click()"); await h.wait(600);
  await h.js("document.getElementById('bkNow').click()"); await h.wait(2500);
  await h.snap(ctx.operator, 'backup-dialog');
};
