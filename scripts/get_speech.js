// Downloads the voice command's speech models into assets/speech (run by the GitHub build, or: npm run speech).
// Whisper base, multilingual (OpenAI, MIT) and Silero VAD (MIT), both packaged by sherpa-onnx (Apache 2.0).
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const FROM = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models';
const out = path.join(__dirname, '..', 'assets', 'speech');
const whisper = { 'encoder.int8.onnx': 'base-encoder.int8.onnx', 'decoder.int8.onnx': 'base-decoder.int8.onnx', 'tokens.txt': 'base-tokens.txt' };

async function download(name, to) {
  const r = await fetch(`${FROM}/${name}`);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  fs.writeFileSync(to, Buffer.from(await r.arrayBuffer()));
}

(async () => {
  const have = [...Object.keys(whisper), 'silero_vad.onnx'].every((f) => fs.existsSync(path.join(out, f)));
  if (have) return console.log('Voice files are already in assets/speech.');
  fs.mkdirSync(out, { recursive: true });
  const tar = 'sherpa-onnx-whisper-base.tar.bz2';
  console.log('Downloading the voice files (about 200 MB)…');
  await download(tar, path.join(out, tar));
  // run inside the folder: Windows' tar reads "C:\…" as a remote computer
  execFileSync('tar', ['-xjf', tar], { cwd: out });
  const from = path.join(out, 'sherpa-onnx-whisper-base');
  for (const [to, f] of Object.entries(whisper)) fs.renameSync(path.join(from, f), path.join(out, to));
  fs.rmSync(from, { recursive: true, force: true });
  fs.rmSync(path.join(out, tar));
  await download('silero_vad.onnx', path.join(out, 'silero_vad.onnx'));
  console.log('Voice files are ready in assets/speech.');
})().catch((e) => { console.error(e.message); process.exit(1); });
