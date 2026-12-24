// GH Show — voice command: listens on the microphone and puts a spoken Bible reference on the screen.
// Loaded after operator.js and uses its bibleItem, openSong, goLive and toast.
'use strict';
let voiceNote = '';   // why the offline engine is standing in for ElevenLabs
let voiceOn = false, voiceMicNow = null, voiceLast = { ref: '', at: 0 };

// what this computer is playing: a Zoom caller, heard without a virtual cable (Windows)
async function computerSound() {
  let stream;
  try { stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
  catch (e) { throw new Error('Can\'t listen to this computer\'s sound. Pick a microphone in ⚙ Settings → Voice command.'); }
  stream.getVideoTracks().forEach((t) => { t.stop(); stream.removeTrack(t); });
  if (!stream.getAudioTracks().length) throw new Error('Windows did not give GH Show the computer\'s sound. Check the speakers are on and not muted.');
  return stream;
}

async function microphone(id) {
  // no noise or echo tricks: they are made for calls and can swallow parts of a sermon
  const audio = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true, ...(id ? { deviceId: { exact: id } } : {}) };
  try { return await navigator.mediaDevices.getUserMedia({ audio }); }
  catch (e) {
    if (id && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) throw new Error('The chosen microphone isn\'t connected. Pick another in ⚙ Settings → Voice command.');
    throw new Error('Can\'t use the microphone. Check it is plugged in and that Windows lets desktop apps use it.');
  }
}

async function voiceMicOpen() {
  const stream = cfg.voiceMic === 'computer' ? await computerSound() : await microphone(cfg.voiceMic);
  const ctx = new AudioContext({ sampleRate: 16000 });
  await ctx.audioWorklet.addModule('mic-worklet.js');
  const node = new AudioWorkletNode(ctx, 'gh-mic');
  node.port.onmessage = (e) => window.gh.voiceAudio(e.data);
  ctx.createMediaStreamSource(stream).connect(node);
  node.connect(ctx.destination);   // the worklet writes no sound out; this only keeps it running
  stream.getAudioTracks()[0].onended = () => voiceStop('The sound stopped (was the device unplugged or changed?). Voice listening stopped.');
  return { close: () => { node.port.onmessage = null; stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); ctx.close(); } };
}

function voiceDraw(text, cls) {
  $('btnVoice').classList.toggle('on', voiceOn);
  $('btnVoice').setAttribute('aria-pressed', voiceOn);
  $('chipVoice').hidden = !voiceOn;
  $('chipVoice').className = 'chip ' + (cls || 'ok');
  $('voiceHeard').textContent = text || 'Listening…';
  $('chipVoice').title = text || '';
}

function voiceStop(why) {
  voiceOn = false;
  if (voiceMicNow) voiceMicNow.close();
  voiceMicNow = null;
  window.gh.invoke('voice-stop');
  voiceDraw();
  if (why) toast(why, 6000);
}

async function voiceStart() {
  voiceOn = true; voiceNote = ''; voiceDraw('Starting…', 'warn');
  let mic = null;
  try {
    mic = await voiceMicOpen();   // first, while the click still counts for Windows
    if (voiceOn) await window.gh.invoke('voice-start');
    if (!voiceOn) { mic.close(); window.gh.invoke('voice-stop'); return; }   // switched off while it was starting
    voiceMicNow = mic;
    if (voiceNote) { voiceDraw('Listening offline, not ElevenLabs', 'warn'); toast(voiceNote, 9000); }
    else { voiceDraw(); toast('Listening for Bible references.'); }
  } catch (e) { if (mic) mic.close(); if (voiceOn) voiceStop(errText(e)); }
}

window.gh.on('voice', async (m) => {
  if (m.error) { if (voiceOn) voiceStop(m.error); return; }
  if (m.note) { voiceNote = m.note; voiceDraw('Listening offline, not ElevenLabs', 'warn'); toast(m.note, 9000); return; }
  if (!voiceOn) return;
  if (!m.ref && !m.version) { voiceDraw(`Heard: ${m.text}`); return; }
  const what = [m.ref, m.version].filter(Boolean).join(' in ');
  // the same words again within a moment (an echo, or the reader repeating it) don't start the passage over
  if (what === voiceLast.ref && Date.now() - voiceLast.at < 20000) return;
  voiceLast = { ref: what, at: Date.now() };
  if (!cfg.voiceSendTo) { await voicePut(m.ref, m.verse, m.version); return; }
  // voice laptop: the church computer shows it
  try {
    await window.gh.invoke('voice-send', { ref: m.ref, verse: m.verse, version: m.version });
    voiceDraw(`Sent ${what} to the church computer`);
  } catch (e) { voiceLast = { ref: '', at: 0 }; voiceDraw(`Couldn't send ${what}`, 'bad'); toast(errText(e), 6000); }
});

// open a heard reference on this computer and, when it is safe to, put it on the screen
// (also used by operator.js when the voice laptop sends one)
async function voicePut(ref, verse, version) {
  const chip = (text, cls) => { if (voiceOn) voiceDraw(text, cls); };
  // the passage that is up (or opened and waiting), for "read that in the King James"
  const up = over ? over.item : liveSong && liveSong.kind === 'bible' ? liveSong : song && song.kind === 'bible' ? song : null;
  if (version && up && (!ref || ref === up.entry.ref)) { await voiceSwitch(up, version, chip); return; }
  if (!ref) { chip(`Heard ${version}, but there is no verse up`, 'warn'); return; }
  try {
    const usual = cfg.voiceBible || 'NASB1995';
    let item;
    try { item = await bibleItem(ref, voiceVersion(version) || usual, ''); }
    catch (e) {
      if (!version) throw e;
      item = await bibleItem(ref, usual, '');
      toast(`${version} isn't available for ${ref}, so it is in ${usual}.`, 6000);
    }
    $('bibRef').value = item.entry.ref;
    // over a Canva design or a file: the presentation stays where it is, underneath and in the middle
    if (verse && underKey()) { showOver(item); chip(`Showing ${item.title} · Esc to go back`); return; }
    const busy = stopped || loop || mode === 'media' || !!(liveSong && liveSong.kind === 'doc' && (mode === 'black' || mode === 'logo'));
    openSong(item);
    if (verse && !busy) { goLive(0); chip(`Showing ${item.title}`); }
    else { chip(`Opened ${item.title}, not shown`, 'warn'); toast(verse ? `${item.title} is ready. Click a verse to show it.` : `${item.title} is open. Click a verse to show it.`, 5000); }
  } catch (e) { voiceLast = { ref: '', at: 0 }; chip(`Couldn't open ${ref}`, 'bad'); toast(errText(e), 5000); }
}

// the name heard -> a version on this computer ("NIV" may be listed as "NIV11" by API.Bible)
function voiceVersion(name) {
  if (!name) return null;
  const v = bibleVersions.find((x) => x.abbr.toUpperCase() === name) || bibleVersions.find((x) => x.kind === 'online' && x.abbr.toUpperCase().startsWith(name));
  return v ? v.abbr : name;
}

// the same passage in another version, staying on the same verse
async function voiceSwitch(up, version, chip) {
  try {
    const item = await bibleItem(up.entry.ref, voiceVersion(version), '');
    const at = (i) => Math.max(0, Math.min(i, item.slides.length - 1));
    if (over && over.item === up) { over.item = item; over.i = at(over.i); send(); reportVerse(item.slides[over.i]); }
    else {
      const wasLive = liveSong === up, i = at(liveIdx);
      openSong(item);
      if (wasLive && !stopped && !loop && mode !== 'media') goLive(i);
    }
    chip(`Showing ${item.title} in ${item.entry.a}`);
  } catch (e) { voiceLast = { ref: '', at: 0 }; chip(`${version} isn't available`, 'bad'); toast(errText(e), 5000); }
}

function drawVoiceLink() {
  const to = cfg.voiceSendTo || '';
  $('voiceSendForm').hidden = !!to;
  $('voiceSendOff').hidden = !to;
  $('voiceSendMsg').textContent = to ? `Verses heard here are sent to ${to.replace('http://', '')} and are not shown on this computer.` : '';
}
$('voiceConnect').onclick = async () => {
  if (!$('voiceTo').value.trim()) { $('voiceSendMsg').textContent = 'Type the church computer\'s address first.'; return; }
  $('voiceSendMsg').textContent = 'Connecting…';
  try { cfg = await window.gh.invoke('voice-link', { to: $('voiceTo').value, pin: $('voicePin').value }); $('voicePin').value = ''; drawVoiceLink(); }
  catch (e) { $('voiceSendMsg').textContent = errText(e); }
};
$('voiceSendOff').onclick = async () => { cfg = await window.gh.invoke('voice-link', {}); drawVoiceLink(); };

function drawEngine() {
  $('voiceEngine').value = cfg.voiceEngine || 'offline';
  $('elevenBox').hidden = $('voiceEngine').value !== 'elevenlabs';
  $('elevenKey').value = '';
  $('voiceLanguage').value = cfg.voiceLanguage || 'en';
  $('elevenMsg').textContent = cfg.elevenKeySet ? 'A key is saved. Paste a new one to replace it.' : 'No key saved yet.';
}
// a change of engine or key takes hold at once
async function voiceRestart() { if (voiceOn) { voiceStop(); await voiceStart(); } }
$('voiceEngine').onchange = async () => { cfg = await window.gh.invoke('set-config', { voiceEngine: $('voiceEngine').value }); drawEngine(); await voiceRestart(); };
$('voiceLanguage').onchange = async () => { cfg = await window.gh.invoke('set-config', { voiceLanguage: $('voiceLanguage').value }); await voiceRestart(); };
$('elevenSave').onclick = async () => {
  const key = $('elevenKey').value.trim();
  if (!key) { $('elevenMsg').textContent = 'Paste the key first.'; return; }
  cfg = await window.gh.invoke('set-config', { elevenKey: key });
  drawEngine(); await voiceRestart();
};

async function drawVoiceSettings() {
  drawEngine();
  drawVoiceLink();
  const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  const mic = cfg.voiceMic || '';
  const computer = navigator.platform.startsWith('Win') || mic === 'computer' ? opt('computer', 'Listen to this computer\'s sound (Zoom calls)', mic) : '';
  $('voiceMic').innerHTML = opt('', 'Computer\'s default microphone', mic) + computer + inputs.map((d, i) => opt(d.deviceId, d.label || `Microphone ${i + 1}`, mic)).join('');
  $('voiceBible').innerHTML = bibleVersions.filter((v) => v.kind !== 'paste').map((v) => opt(v.abbr, v.abbr, cfg.voiceBible || 'NASB1995')).join('');
}

$('btnVoice').onclick = () => { if (voiceOn) { voiceStop(); toast('Voice listening is off.'); } else voiceStart(); };
$('voiceBible').onchange = async () => { cfg = await window.gh.invoke('set-config', { voiceBible: $('voiceBible').value }); };
$('voiceMic').onchange = async () => {
  cfg = await window.gh.invoke('set-config', { voiceMic: $('voiceMic').value });
  if (voiceOn) { voiceStop(); await voiceStart(); }
};
