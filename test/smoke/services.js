module.exports = async (ctx) => { const h = require('./helpers')(ctx); await h.closeDialogs();
 // fill media with ~24 pictures
 const fs=require('fs'), path=require('path'); const dir='/home/claude/ghshow/assets/backgrounds'; const pics=fs.readdirSync(dir).filter(f=>/jpg$/.test(f)).map(f=>path.join(dir,f));
 await h.js(`window.gh.invoke('media-drop',{paths:${JSON.stringify([...pics,...pics])},folder:'Test backgrounds'}).then(r=>{mediaLib=r; mFolder='Test backgrounds'; drawMedia();})`);
 await h.js("document.querySelector('[data-tab=media]').click()"); await h.wait(1200);
 await h.snap(ctx.operator,'media-small');
 await h.js("document.querySelector('[data-mv=big]').click()"); await h.wait(800); await h.snap(ctx.operator,'media-big');
 await h.js("document.querySelector('[data-mv=small]').click()"); await h.wait(300);
 // new service
 await h.js("document.querySelector('[data-tab=set]').click(); document.getElementById('svcNew').click()"); await h.wait(500);
 await h.js("document.getElementById('svcDate').value='2026-12-20'; document.getElementById('svcName').value='Christmas Service'; const s=document.getElementById('svcCopy'); s.selectedIndex=1"); await h.snap(ctx.operator,'svc-dialog');
 await h.js("document.getElementById('svcSave').click()"); await h.wait(4000);
 console.log('[svc] after create', await h.js("JSON.stringify(currentService() && {date:currentService().date,name:currentService().name,n:(currentService().ids||[]).length,local:!!currentService().local})"));
 const sid = await h.js("byId(lib.songs[20].id) && lib.songs[20].id");
 await h.js(`addToService('${sid}')`); await h.wait(4000);
 console.log('[svc] after add', await h.js("(currentService().ids||[]).length"), await h.js("setEntries().length"));
 await h.snap(ctx.operator,'svc-set');
 await h.js("document.getElementById('svcEdit').click()"); await h.wait(300);
 await h.js("window.confirm=()=>true; document.getElementById('svcDelete').click()"); await h.wait(4000);
 console.log('[svc] after delete exists?', await h.js("allServices().some(s=>s.name==='Christmas Service')"));
 console.log('[svc] stop btn', await h.js("!!document.getElementById('btnStop')"));
};
