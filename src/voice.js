// GH Show — voice command: starts the speech engine and turns what it hears into Bible references.
'use strict';
const fs = require('fs');
const path = require('path');
const { findSpoken } = require('./spoken');
const bible = require('./bible');

const FILES = ['encoder.int8.onnx', 'decoder.int8.onnx', 'tokens.txt', 'silero_vad.onnx'];

function setupVoice({ utilityProcess, dir, outline, tell }) {
  let child = null, last = null;   // last: the sentence before, for a reference said over a pause
  let shown = null;                // what this sentence has already brought up while it was still being said
  const place = (r) => `${r.book} ${r.chapter}:${r.from}`;

  function stop() { if (child) { const c = child; child = null; c.kill(); } last = null; shown = null; }

  function start() {
    stop();
    const missing = FILES.filter((f) => !fs.existsSync(path.join(dir, f)));
    if (missing.length) return Promise.reject(new Error("The voice files aren't installed. Install GH Show again (developers: run npm run speech)."));
    return new Promise((resolve, reject) => {
      const c = utilityProcess.fork(path.join(__dirname, 'listener.js'), [], { serviceName: 'GH Show voice' });
      child = c;
      c.on('message', (m) => {
        if (c !== child) return;
        if (m.type === 'ready') resolve(true);
        else if (m.type === 'text') heard(m);
        else if (m.type === 'error') { stop(); tell({ error: m.message }); reject(new Error(m.message)); }
      });
      c.on('exit', () => { reject(new Error('The voice engine could not start.')); if (c === child) { child = null; tell({ error: 'Voice listening stopped. Click Voice to start it again.' }); } });
      c.postMessage({ type: 'start', dir });
    });
  }

  function heard({ text, at, seconds, partial, clipped }) {
    const outlineOf = (i) => outline()[i];
    let r = findSpoken(text, outlineOf);
    if (partial) {
      // mid-sentence, only act once the speaker has moved on by two words: before that "verse 1" may be
      // on its way to "verse 16", or a range may not be finished
      // When the start of the sentence has been cut off, a name right at the edge may have lost its "First"
      if (r && clipped && r.start < 2) return;
      if (r && r.from !== null && r.after >= 2 && place(r) !== shown) { shown = place(r); tell({ text, ref: bible.refLabel(r, 'English'), verse: true }); }
      return;
    }
    const already = shown; shown = null;
    if (!text) return;
    // "John chapter 3" … "verse 16": try the two sentences together when they are close
    if ((!r || r.from === null) && last && at - last.end < 2.5) {
      const both = findSpoken(`${last.text} ${text}`, outlineOf);
      if (both && both.from !== null) r = both;
    }
    last = r && r.from !== null ? null : { text, end: at + seconds };
    if (already && r && place(r) === already) return;   // it is on the screen since mid-sentence
    tell({ text, ref: r ? bible.refLabel(r, 'English') : null, verse: !!(r && r.from !== null) });
  }

  return {
    start, stop,
    audio(samples) { if (child && samples instanceof Float32Array) child.postMessage({ type: 'audio', samples }); },
  };
}

module.exports = { setupVoice, FILES };
