// Startup: everything the operator needs is loaded without clicking anything (media, theme, phones, updates).
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  await h.wait(1500);
  console.log('[startup]', await h.js("JSON.stringify({ media: mediaLib.items.length, folders: mediaLib.folders.length, phones: !!phones, upd: document.getElementById('updState').textContent, accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() })"));
};
