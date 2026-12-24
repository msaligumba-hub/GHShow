// GH Show — the online speech engine: ElevenLabs Scribe, live. The sound goes to ElevenLabs as it is heard and
// comes back as words. Message names follow ElevenLabs' own client library (@elevenlabs/elevenlabs-js).
'use strict';
const WebSocket = require('ws');

const URL_LIVE = 'wss://api.elevenlabs.io/v1/speech-to-text/realtime';
// words to listen for: at most 50 of up to 20 characters. The names that were missed come first.
const KEYTERMS = ['Deuteronomy', 'Nehemiah', 'Ecclesiastes', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Hosea', 'Joel', 'Amos', 'Obadiah',
  'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Philemon', 'Leviticus', 'Chronicles', 'Corinthians', 'Galatians',
  'Ephesians', 'Philippians', 'Colossians', 'Thessalonians', 'Revelation', 'Samuel', 'Proverbs', 'Ezra', 'Esther', 'Titus', 'Jude', 'Ruth', 'Judges',
  'Romans', 'Hebrews', 'Psalms', 'chapter', 'verse'];

// why a connection was refused or ended, in words for the operator. Trying again won't help with these.
const FINAL = {
  auth_error: 'ElevenLabs did not accept the API key. Check it in ⚙ Settings → Voice command, and that it has the Speech to Text permission.',
  quota_exceeded: 'The ElevenLabs account is out of credits.',
  unaccepted_terms: 'ElevenLabs needs its terms accepted first: sign in at elevenlabs.io.',
};

// There is no accent setting; naming the language is what keeps accented English from being taken for another one.
// 'en' English only, 'en+fil' English with some Tagalog, 'auto' let ElevenLabs decide.
function liveUrl(base, language = 'en') {
  const q = new URLSearchParams({ model_id: 'scribe_v2_realtime', audio_format: 'pcm_16000', commit_strategy: 'vad', vad_silence_threshold_secs: '0.6' });
  for (const t of KEYTERMS) q.append('keyterms', t);
  if (language !== 'auto') q.set('language_code', 'en');
  if (language === 'en+fil') q.append('secondary_languages', 'fil');
  return `${base || URL_LIVE}?${q}`;
}

function pcm16(samples) {
  const b = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2);
  return b;
}

// onText({ text, partial }) as words arrive; onFail(message) when it can't go on. -> Promise of { audio, stop }
function connect({ key, url, language, onText, onFail, retryWait = 1000 }) {
  let ws = null, stopped = false, ready = false, tries = 0, timer = null;
  return new Promise((resolve, reject) => {
    let settled = false;
    const api = {
      audio(samples) {
        if (ready && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: pcm16(samples).toString('base64'), commit: false, sample_rate: 16000 }));
      },
      stop() { stopped = true; clearTimeout(timer); if (ws) ws.close(); },
    };
    const fail = (message) => {
      if (stopped) return;
      api.stop();
      if (!settled) { settled = true; reject(new Error(message)); } else onFail(message);
    };
    const open = () => {
      ready = false;
      const sock = ws = new WebSocket(liveUrl(url, language), { headers: { 'xi-api-key': key }, handshakeTimeout: 6000 });
      sock.on('message', (data) => {
        let m;
        try { m = JSON.parse(String(data)); } catch (e) { return; }
        if (m.message_type === 'session_started') { ready = true; tries = 0; if (!settled) { settled = true; resolve(api); } }
        else if (m.message_type === 'partial_transcript' || m.message_type === 'committed_transcript') {
          const text = String(m.text || '').trim();
          const partial = m.message_type === 'partial_transcript';
          if (text || !partial) onText({ text, partial });
        } else if (FINAL[m.message_type]) fail(FINAL[m.message_type]);
      });
      sock.on('unexpected-response', (req, res) => { res.resume(); if (res.statusCode === 401 || res.statusCode === 403) fail(FINAL.auth_error); else sock.terminate(); });
      sock.on('error', () => { /* "close" follows */ });
      sock.on('close', () => {
        if (stopped || sock !== ws) return;
        ready = false;
        // a session ends after a while, or the internet hiccups: open a new one, a few times at most
        if (!settled || ++tries > 3) return fail('Can\'t reach ElevenLabs. Check the internet connection.');
        timer = setTimeout(open, retryWait * tries);
      });
    };
    open();
  });
}

module.exports = { connect, liveUrl, pcm16, KEYTERMS };
