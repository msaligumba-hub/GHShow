// Space, chorus, logo, stop presenting.
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  await h.snap(ctx.operator, '1-operator-start'); await h.closeDialogs();
  h.key('Space'); await h.wait(1500);
  await h.snap(ctx.operator, '2-operator-live'); await h.snap(h.projector(), '2-projector'); await h.snap(h.stage(), '2-stage');
  h.key('C'); await h.wait(1200);
  await h.snap(h.projector(), '3-projector-chorus'); await h.snap(h.stage(), '3-stage-chorus');
  h.key('Escape', ['shift']); await h.wait(1200);
  await h.snap(h.projector(), '4-projector-stopped');
  h.key('Space'); await h.wait(800); await h.snap(h.projector(), '5-projector-space-after-stop');
};
