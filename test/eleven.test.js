// The ElevenLabs engine against a stand-in server that speaks the same messages. Run: npm test
'use strict';
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { WebSocketServer } = require('ws');
const E = require('../src/eleven');
const { setupVoice, FILES } = require('../src/voice');
const B = require('../src/bible');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  assert.ok(E.KEYTERMS.length <= 50 && E.KEYTERMS.every((t) => t.length <= 20), 'within ElevenLabs\' limits');
  assert.deepStrictEqual([...E.pcm16(new Float32Array([0, 1, -1, 2]))], [0, 0, 255, 127, 1, 128, 255, 127]);

  const q = (l) => new URL(E.liveUrl('ws://x', l)).searchParams;
  assert.deepStrictEqual([q().get('language_code'), q('en+fil').getAll('secondary_languages'), q('auto').get('language_code')], ['en', ['fil'], null]);

  const outline = B.getOutline(B.builtInDir('', false), 'KJV');
  const models = fs.mkdtempSync(path.join(os.tmpdir(), 'ghv-'));
  FILES.forEach((f) => fs.writeFileSync(path.join(models, f), ''));
  const server = new WebSocketServer({ port: 0, verifyClient: (i) => i.req.headers['xi-api-key'] === 'good' });
  await new Promise((r) => server.once('listening', r));
  const url = `ws://127.0.0.1:${server.address().port}`;
  let sock = null; const got = [];
  server.on('connection', (s) => { sock = s; s.on('message', (d) => got.push(JSON.parse(d))); s.send(JSON.stringify({ message_type: 'session_started' })); });
  const say = async (type, text) => { sock.send(JSON.stringify({ message_type: type, text })); await wait(60); };

  const told = [];
  let offlineStarts = 0;
  const child = { on: (ev, fn) => { if (ev === 'message') setTimeout(() => fn({ type: 'ready' })); }, postMessage() {}, kill() {} };
  const make = (key) => setupVoice({ utilityProcess: { fork: () => { offlineStarts++; return child; } }, dir: models, outline: () => outline,
    tell: (m) => told.push(m.note ? 'note' : m.ref), engine: () => ({ name: 'elevenlabs', key }), connect: (o) => E.connect({ ...o, url, retryWait: 20 }) });

  const voice = make('good');
  await voice.start();
  voice.audio(new Float32Array(1600)); await wait(60);
  assert.strictEqual(got[0].message_type, 'input_audio_chunk');
  assert.strictEqual(Buffer.from(got[0].audio_base_64, 'base64').length, 3200);
  await say('partial_transcript', 'Zephaniah chapter 3 verse 1');
  assert.deepStrictEqual(told, []);
  await say('partial_transcript', 'Zephaniah chapter 3 verse 17 the Lord');
  await say('committed_transcript', 'Zephaniah chapter 3 verse 17, the Lord your God.');
  assert.deepStrictEqual(told.splice(0), ['Zephaniah 3:17'], 'shown once');
  sock.close(); await wait(200);                           // the session ends: a new one is opened
  await say('committed_transcript', 'Romans 5:8.');
  assert.deepStrictEqual(told.splice(0), ['Romans 5:8']);
  await say('quota_exceeded');                             // out of credits: offline takes over
  await wait(60);
  assert.deepStrictEqual([told.splice(0), offlineStarts], [['note'], 1]);
  voice.stop();

  for (const key of ['wrong', '']) {                       // a bad or missing key: offline, and say why
    const v = make(key);
    await v.start();
    assert.deepStrictEqual(told.splice(0), ['note']);
    v.stop();
  }
  assert.strictEqual(offlineStarts, 3);
  server.close(); fs.rmSync(models, { recursive: true, force: true });
  console.log('ElevenLabs engine: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
