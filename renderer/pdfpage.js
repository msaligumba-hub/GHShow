// GH Show — a hidden window that draws the pages of a PDF as pictures (used by the Canva & files tab).
'use strict';
pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
let doc = null;
window.ghPdf = {
  async open(b64) {
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (doc) { try { await doc.destroy(); } catch (e) { /* closed */ } }
    doc = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
    return doc.numPages;
  },
  // page n (from 1), drawn as large as fits in maxW × maxH
  async page(n, maxW, maxH) {
    const pg = await doc.getPage(n);
    const v1 = pg.getViewport({ scale: 1 });
    const scale = Math.min(maxW / v1.width, maxH / v1.height);
    const vp = pg.getViewport({ scale });
    const c = document.getElementById('c');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    pg.cleanup();
    return { data: c.toDataURL('image/png'), w: c.width, h: c.height };
  },
};
