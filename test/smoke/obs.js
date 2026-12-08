const { BrowserWindow } = require('electron');
module.exports = async (ctx) => { const h = require('./helpers')(ctx); await h.closeDialogs();
 await h.js("document.querySelector('[data-tab=set]').click(); openSong(byId(setIds()[0])); goLive(1)"); await h.wait(600);
 await h.js("document.getElementById('btnObsPhones').click()"); await h.wait(1000); await h.snap(ctx.operator,'obs-phones');
 await h.js("document.getElementById('btnObsLook').click()"); await h.wait(1500);
 await h.js("document.querySelector('[data-ok=band][data-ov=Fade]').click(); document.querySelector('[data-ok=align][data-ov=Left]').click(); const i=document.getElementById('obPx'); i.value='52'; i.oninput()"); await h.wait(1200);
 await h.snap(ctx.operator,'obs-look');
 // projector changes style; OBS unaffected
 await h.js("setMode('black')"); await h.wait(500);
 const ob = new BrowserWindow({ width: 960, height: 540, show: false, backgroundColor: '#00aa00' });
 await ob.loadURL('http://127.0.0.1:5050/broadcast'); await h.wait(1200);
 await ob.webContents.capturePage().then((i) => require('fs').writeFileSync(ctx.out + '/obs-black.png', i.toPNG()));
 await h.wait(1500); console.log('[obs] opacity', await ob.webContents.executeJavaScript("getComputedStyle(document.getElementById('band')).opacity+' '+document.getElementById('band').className+' '+getComputedStyle(document.getElementById('band')).color")); await ob.webContents.capturePage().then((i) => require('fs').writeFileSync(ctx.out + '/obs-black2.png', i.toPNG())); console.log('[obs] text on OBS while projector black:', await ob.webContents.executeJavaScript("document.getElementById('band').textContent.slice(0,40)"));
 await h.js("setMode('black'); setMode('clear')"); await h.wait(800);
 console.log('[obs] after clear:', JSON.stringify(await ob.webContents.executeJavaScript("document.getElementById('band').className")));
 ob.destroy(); await h.js("document.getElementById('obDone').click()");
};
