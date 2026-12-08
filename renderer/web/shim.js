// When the projector or stage page is opened in a browser (OBS Browser Source, a tablet),
// it gets its updates from GH Show's web server instead of from the app.
(function () {
  if (window.gh) return;
  const role = new URLSearchParams(location.search).get('role') || 'projector';
  const handlers = {};
  let es;
  const connect = () => {
    es = new EventSource('/events?role=' + encodeURIComponent(role));
    Object.keys(handlers).forEach((ch) => es.addEventListener(ch, (e) => handlers[ch](JSON.parse(e.data))));
  };
  window.gh = { on: (ch, fn) => { handlers[ch] = fn; if (es) es.addEventListener(ch, (e) => fn(JSON.parse(e.data))); } };
  document.documentElement.classList.add('web');
  setTimeout(connect, 0);
})();
