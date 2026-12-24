// GH Show — voice command: starts the speech engine and turns what it hears into Bible references.
'use strict';
const fs = require('fs');
const path = require('path');
const { findSpoken, findVersion } = require('./spoken');
const bible = require('./bible');
const eleven = require('./eleven');

const FILES = ['encoder.int8.onnx', 'decoder.int8.onnx', 'tokens.txt', 'silero_vad.onnx'];

function setupVoice({ utilityProcess, dir, outline, tell, engine = () => ({}), connect = eleven.connect }) {
  let online = null, run = 0;      // online: the ElevenLabs connection, when that engine is chosen
  let child = null, last = null;   // last: the sentence before, for a reference said over a pause
  let shown = null;                // what this sentence has already brought up while it was still being said
  const place = (r) => `${r.book} ${r.chapter}:${r.from}`;

  function stop() {
    run++;
    if (online) { online.stop(); online = null; }
    if (child) { const c = child; child = null; c.kill(); }
    last = null; shown = null;
  }

  // ElevenLabs when chosen; if it can't be used, the offline engine takes over and says why
  async function start() {
    stop();
    const mine = run, { name, key, language } = engine();
    if (name !== 'elevenlabs') return offline();
    let why = 'Add the ElevenLabs API key in ⚙ Settings → Voice command.';
    if (key) {
      try {
        const link = await connect({
          key, language,
          // (its sentences carry no times: the clock is close enough to join two that follow each other)
          onText: ({ text, partial }) => { if (mine === run) heard({ text, partial, at: Date.now() / 1000 - 4, seconds: 4 }); },
          onFail: (message) => { if (mine !== run) return; online = null; tell({ note: `${message} Using the offline engine instead.` }); offline().catch((e) => tell({ error: e.message })); },
        });
        if (mine !== run) { link.stop(); return false; }
        online = link;
        return true;
      } catch (e) { why = e.message; }
    }
    if (mine !== run) return false;
    tell({ note: `${why} Using the offline engine instead.` });
    return offline();
  }

  function offline() {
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
    let v = findVersion(text);
    if (partial) {
      // mid-sentence, only act once the speaker has moved on by two words: before that "verse 1" may be
      // on its way to "verse 16", or a range may not be finished
      // When the start of the sentence has been cut off, a name right at the edge may have lost its "First" or "New"
      if (clipped && r && r.start < 2) r = null;
      if (clipped && v && v.start < 2) v = null;
      if (r && (r.from === null || r.after < 2)) return;
      bring(text, r, v);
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
    shown = already;
    if (!bring(text, r, v)) {
      // nothing new: say what was heard, unless it is already on the screen since mid-sentence
      if (!already) tell({ text, ref: null, verse: false });
    }
    shown = null;
  }

  // tells the operator about a new reference, or a new version for the one asked about; true when there was either
  function bring(text, r, v) {
    const version = v ? v.abbr : null;
    if (r && (!shown || shown.place !== place(r) || (version && version !== shown.version))) {
      shown = { place: place(r), version };
      tell({ text, ref: bible.refLabel(r, 'English'), verse: r.from !== null, version });
      return true;
    }
    // "let's read that in the King James": the verse on the screen, in another version
    if (!r && v && v.asked && (!shown || shown.version !== version)) {
      shown = { place: shown && shown.place, version };
      tell({ text, ref: null, verse: false, version });
      return true;
    }
    return !!(r && shown);
  }

  return {
    start, stop,
    audio(samples) {
      if (!(samples instanceof Float32Array)) return;
      if (online) online.audio(samples);
      else if (child) child.postMessage({ type: 'audio', samples });
    },
  };
}

module.exports = { setupVoice, FILES };
