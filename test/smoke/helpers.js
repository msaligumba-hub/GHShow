// Helpers for the developer smoke tests (not part of the app).
const fs = require('fs'), path = require('path');
module.exports = (ctx) => {
  const { operator, outputs, out } = ctx;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const snap = async (w, name) => { if (w && !w.isDestroyed()) fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
  const key = (k, mods = []) => { for (const type of ['keyDown', 'char', 'keyUp']) operator.webContents.sendInputEvent({ type, keyCode: k, modifiers: mods }); };
  const js = (code) => operator.webContents.executeJavaScript(code);
  const closeDialogs = () => js("document.querySelectorAll('dialog[open]').forEach(d=>d.close());document.activeElement&&document.activeElement.blur();");
  return { wait, snap, key, js, closeDialogs, projector: () => outputs.projector, stage: () => outputs.stage };
};
