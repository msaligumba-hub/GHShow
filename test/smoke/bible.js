// Bible tab: Juan 3:16-17 KJV + ADB side by side, a slide, and the countdown loop.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  await h.closeDialogs();
  await h.js("document.querySelector('[data-tab=bible]').click(); document.getElementById('bibRef').value='Juan 3:16-17'; document.getElementById('bibFind').click();");
  await h.wait(1200);
  await h.snap(ctx.operator, 'bible-operator');
  h.key('Space'); await h.wait(1500);
  await h.snap(h.projector(), 'bible-projector'); await h.snap(h.stage(), 'bible-stage');
  await h.js("document.getElementById('itemAdd').click()"); await h.wait(500);
  // a slide
  await h.js(`document.querySelector('[data-tab=slides]').click(); document.getElementById('btnNewSlide').click();
    document.getElementById('sdTemplate').value='announcement'; document.getElementById('sdTemplate').onchange();
    document.getElementById('sdTitle').value='Youth Camp 2027';
    document.querySelector('.pgH').value='Youth Camp 2027'; document.querySelector('.pgD').value='[DATE] · [PLACE]\\nSign up at the welcome desk';`);
  await h.wait(300); await h.snap(ctx.operator, 'slide-editor');
  await h.js("document.getElementById('sdSave').click()"); await h.wait(800);
  h.key('Space'); await h.wait(1200);
  await h.snap(h.projector(), 'slide-projector');
  // countdown
  await h.js("document.getElementById('btnLoop').click()"); await h.wait(300);
  await h.js("const d=new Date(Date.now()+5*60000);document.getElementById('lpTime').value=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');document.getElementById('lpStart').click()");
  await h.wait(1500);
  await h.snap(ctx.operator, 'loop-operator'); await h.snap(h.projector(), 'loop-projector');
  await h.js("document.querySelector('[data-tab=set]').click()"); await h.wait(300); await h.snap(ctx.operator, 'set-with-items');
};
