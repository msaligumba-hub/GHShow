// GH Show — the speech engine. Runs in its own process (utilityProcess) so listening never slows the screens.
// Silero VAD cuts the sound into sentences and Whisper writes them down, all on this computer (sherpa-onnx).
'use strict';
const path = require('path');

const port = process.parentPort;
let so, recognizer, vad, pending = new Float32Array(0);
const WINDOW = 512;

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
  for (; i + WINDOW <= all.length; i += WINDOW) vad.acceptWaveform(all.slice(i, i + WINDOW));
  pending = all.slice(i);
  while (!vad.isEmpty()) {
    const segment = vad.front(false);   // false: Electron doesn't allow the engine's own memory to be handed over
    vad.pop();
    const stream = recognizer.createStream();
    stream.acceptWaveform({ sampleRate: 16000, samples: segment.samples });
    recognizer.decode(stream);
    const text = recognizer.getResult(stream).text.trim();
    if (text) port.postMessage({ type: 'text', text, at: segment.start / 16000, seconds: segment.samples.length / 16000 });
  }
}

port.on('message', ({ data }) => {
  try {
    if (data.type === 'start') { start(data.dir); port.postMessage({ type: 'ready' }); }
    else if (data.type === 'audio' && vad) hear(data.samples);
  } catch (e) { port.postMessage({ type: 'error', message: String((e && e.message) || e) }); }
});
