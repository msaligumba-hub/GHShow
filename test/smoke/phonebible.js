// Phone remote: Bible browse and results on the Bible tab, Live on/off, Canva link (error path offline).
const { BrowserWindow } = require('electron'); const fs = require('fs');
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx); await h.closeDialogs();
  const info = await h.js("window.gh.invoke('phones-set', { phonesAllowNew: true })");
  await h.js("document.querySelector('[data-tab=set]').click(); openSong(byId(setIds()[0])); goLive(1)"); await h.wait(500);
  const ph = new BrowserWindow({ width: 390, height: 844, show: true }); const pj = (js) => ph.webContents.executeJavaScript(js);
  await ph.loadURL('http://127.0.0.1:' + info.port + '/r'); await h.wait(700);
  await pj(`document.getElementById('jName').value='M';document.getElementById('jPin').value='${info.pin}';document.getElementById('jGo').click()`); await h.wait(2000);
  await pj("document.querySelector('[data-t=bible]').click()"); await h.wait(300);
  await pj("document.querySelector('[data-bk=\"42\"]').click()"); await h.wait(200);
  await pj("document.querySelector('[data-ch=\"3\"]').click()"); await h.wait(200);
  await pj("document.querySelector('[data-vs=\"16\"]').click()"); await h.wait(2000);
  console.log('[pbb] tab', await pj("tab"), '| results', await pj("document.getElementById('bTiles').children.length"), await pj("document.getElementById('bResTitle').textContent"));
  await pj("document.querySelector('#bTiles .tile').click()"); await h.wait(800);
  console.log('[pbb] after tap', await h.js("JSON.stringify({live: liveSong && liveSong.id, idx: liveIdx, mode})"), '| phone tab', await pj('tab'));
  fs.writeFileSync(ctx.out + '/pbb-bible.png', (await ph.webContents.capturePage()).toPNG());
  await pj("document.querySelector('[data-t=live]').click()"); await h.wait(300);
  await pj("document.getElementById('liveBtn').click()"); await h.wait(700);
  console.log('[pbb] live off', await h.js('stopped'), await pj("document.getElementById('liveBtn').textContent"));
  fs.writeFileSync(ctx.out + '/pbb-off.png', (await ph.webContents.capturePage()).toPNG());
  await pj("document.getElementById('liveBtn').click()"); await h.wait(700);
  console.log('[pbb] live on', await h.js('stopped'));
  await pj("document.querySelector('[data-t=media]').click(); document.getElementById('cvLink').value='https://www.canva.com/design/DAGtest123/abcdEFGH/view'; document.getElementById('cvShow').click()"); await h.wait(4000);
  console.log('[pbb] canva note', await pj("document.getElementById('note').textContent"));
  fs.writeFileSync(ctx.out + '/pbb-media.png', (await ph.webContents.capturePage()).toPNG());
  ph.destroy();
};
