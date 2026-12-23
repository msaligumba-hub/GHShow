// GH Show — the speech engine. Runs in its own process (utilityProcess) so listening never slows the screens.
// Silero VAD cuts the sound into sentences and Whisper writes them down, all on this computer (sherpa-onnx).
'use strict';
const path = require('path');

const port = process.parentPort;
let so, recognizer, vad, pending = new Float32Array(0);
const WINDOW = 512;
// while someone keeps talking, look at the last few seconds every so often instead of waiting for a pause
const EVERY = 2 * 16000, KEEP = 8 * 16000, LEAD = 16000 / 2;
let talk = [], talkLength = 0, sinceLook = 0, notBefore = 0, clipped = false;

function write(samples) {
  const stream = recognizer.createStream();
  stream.acceptWaveform({ sampleRate: 16000, samples });
  recognizer.decode(stream);
  return recognizer.getResult(stream).text.trim();
}

// keeps the last seconds of the sentence being said (and a moment from before it started)
function remember(chunk) {
  talk.push(chunk); talkLength += chunk.length;
  const speaking = vad.isDetected();
  const limit = speaking ? KEEP : LEAD;
  while (talk.length > 1 && talkLength - talk[0].length >= limit) { talkLength -= talk.shift().length; if (speaking) clipped = true; }
  if (!speaking) clipped = false;
  sinceLook = speaking ? sinceLook + chunk.length : 0;
}

function look() {
  // a slow computer looks less often, so it never falls behind
  if (sinceLook < EVERY || Date.now() < notBefore || !vad.isDetected()) return;
  sinceLook = 0;
  const audio = new Float32Array(talkLength);
  let at = 0;
  for (const c of talk) { audio.set(c, at); at += c.length; }
  const began = Date.now();
  const text = write(audio);
  notBefore = Date.now() + (Date.now() - began) * 2;
  if (text) port.postMessage({ type: 'text', text, partial: true, clipped });
}

function start(dir) {
  so = require('sherpa-onnx-node');
  recognizer = new so.OfflineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      // language '' lets Whisper tell English from Tagalog by itself
      whisper: { encoder: path.join(dir, 'encoder.int8.onnx'), decoder: path.join(dir, 'decoder.int8.onnx'), language: '', task: 'transcribe' },
      tokens: path.join(dir, 'tokens.txt'), numThreads: 2,
    },
  });
  vad = new so.Vad({ sileroVad: { model: path.join(dir, 'silero_vad.onnx'), threshold: 0.5, minSilenceDuration: 0.5, minSpeechDuration: 0.25, maxSpeechDuration: 12, windowSize: WINDOW }, sampleRate: 16000, numThreads: 1 }, 60);
}

function hear(samples) {
  const all = new Float32Array(pending.length + samples.length);
  all.set(pending); all.set(samples, pending.length);
  let i = 0;
  for (; i + WINDOW <= all.length; i += WINDOW) { const chunk = all.slice(i, i + WINDOW); vad.acceptWaveform(chunk); remember(chunk); }
  pending = all.slice(i);
  while (!vad.isEmpty()) {
    const segment = vad.front(false);   // false: Electron doesn't allow the engine's own memory to be handed over
    vad.pop();
    const text = write(segment.samples);
    talk = []; talkLength = 0; sinceLook = 0; clipped = false;
    // the end of a sentence is always reported, so the next one starts fresh
    port.postMessage({ type: 'text', text, at: segment.start / 16000, seconds: segment.samples.length / 16000 });
  }
  look();
}

port.on('message', ({ data }) => {
  try {
    if (data.type === 'start') { start(data.dir); port.postMessage({ type: 'ready' }); }
    else if (data.type === 'audio' && vad) hear(data.samples);
  } catch (e) { port.postMessage({ type: 'error', message: String((e && e.message) || e) }); }
});
