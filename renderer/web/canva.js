// Shows one Canva design full screen, from Canva's own embed page (needs internet).
// GH Show's main window presses Canva's Next and Back for the operator.
(function () {
  var q = new URLSearchParams(location.search), u = q.get('u') || '';
  var ok = /^https:\/\/www\.canva\.com\/design\/[\w-]+(\/[\w-]+)?\/view\?embed$/.test(u) || /^http:\/\/127\.0\.0\.1:\d+\//.test(u);
  var err = document.getElementById('err');
  if (!ok) { err.textContent = 'This is not a Canva design link.'; err.style.display = 'flex'; return; }
  if (!navigator.onLine) { err.textContent = "This computer is offline, so the Canva design can't load."; err.style.display = 'flex'; }
  document.getElementById('f').src = u;
})();
