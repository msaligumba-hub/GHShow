module.exports = async (ctx) => { const h = require('./helpers')(ctx); await h.closeDialogs();
 await h.js("document.querySelector('[data-tab=media]').click(); mFolder='Test backgrounds'; drawMedia()"); await h.wait(800);
 const p = await h.js("(()=>{const r=document.querySelectorAll('#mGrid .mtile')[4].getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/3]})()");
 ctx.operator.webContents.sendInputEvent({type:'mouseDown',x:Math.round(p[0]),y:Math.round(p[1]),button:'right',clickCount:1});
 ctx.operator.webContents.sendInputEvent({type:'mouseUp',x:Math.round(p[0]),y:Math.round(p[1]),button:'right',clickCount:1});
 ctx.operator.webContents.sendInputEvent({type:'contextMenu',x:Math.round(p[0]),y:Math.round(p[1])}); await h.wait(500);
 console.log('[ctx] menu', await h.js("(document.querySelector('.menu')||{}).textContent"));
 await h.snap(ctx.operator,'ctx-menu');
 await h.js("document.querySelector('.menu [data-a=stop]').click()"); await h.wait(500);
 console.log('[ctx] cfg', await h.js("cfg.stopShows+' '+JSON.stringify(cfg.stopMedia)"));
 await h.snap(ctx.operator,'ctx-after');
 await h.js("document.getElementById('btnStop').click()"); await h.wait(1200);
 console.log('[ctx] live', await h.js("mode+' '+(liveMedia&&liveMedia.name)"));
 // built-in right click
 await h.js("mFolder='Built-in'; drawMedia()"); await h.wait(300);
 await h.js("document.querySelectorAll('#mGrid .mtile')[0].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:100,clientY:500}))"); await h.wait(300);
 console.log('[ctx] builtin menu', await h.js("(document.querySelector('.menu')||{}).textContent"));
};
