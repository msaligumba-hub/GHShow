// Phone page as a phone would see it, plus the OBS lyrics page.
const { BrowserWindow } = require('electron');
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  await h.closeDialogs();
  const info = await h.js("window.gh.invoke('phones-set', { phonesAllowNew: true })");
  const base = 'http://127.0.0.1:' + info.port;
  await h.js("document.querySelector('[data-tab=set]').click(); openSong(byId(setIds()[0])); goLive(1);"); await h.wait(600);
  const ph = new BrowserWindow({ width: 390, height: 844, show: false });
  await ph.loadURL(base + '/r'); await h.wait(800);
  await ph.webContents.capturePage().then((i) => require('fs').writeFileSync(ctx.out + '/phone-join.png', i.toPNG()));
  await ph.webContents.executeJavaScript(`document.getElementById('jName').value='Pastor phone';document.getElementById('jPin').value='${info.pin}';document.getElementById('jGo').click()`); await h.wait(1500);
  await ph.webContents.capturePage().then((i) => require('fs').writeFileSync(ctx.out + '/phone-remote.png', i.toPNG()));
  const devs = (await h.js("window.gh.invoke('phones-info')")).devices; const d = devs.find((x) => x.name === 'Pastor phone');
  await h.js(`window.gh.invoke('device-set', { id: '${d.id}', role: 'leader' })`); await h.wait(4500);
  await ph.webContents.capturePage().then((i) => require('fs').writeFileSync(ctx.out + '/phone-leader.png', i.toPNG()));
  const ob = new BrowserWindow({ width: 960, height: 540, show: false, backgroundColor: '#00ff00' });
  await ob.loadURL(base + '/broadcast'); await h.wait(1000); await h.js('send()'); await h.wait(800);
  await ob.webContents.capturePage().then((i) => require('fs').writeFileSync(ctx.out + '/obs-broadcast.png', i.toPNG()));
  await h.js(`window.gh.invoke('device-set', { id: '${d.id}', remove: true })`);
  ph.destroy(); ob.destroy();
};
