// GH Show — voice command: listens on the microphone and puts a spoken Bible reference on the screen.
// Loaded after operator.js and uses its bibleItem, openSong, goLive and toast.
'use strict';
let voiceOn = false, voiceMicNow = null, voiceLast = { ref: '', at: 0 };

async function voiceMicOpen() {
  const id = cfg.voiceMic;
  // no noise or echo tricks: they are made for calls and can swallow parts of a sermon
  const audio = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true, ...(id ? { deviceId: { exact: id } } : {}) };
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio }); }
  catch (e) {
    if (id && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) throw new Error('The chosen microphone isn\'t connected. Pick another in ⚙ Settings → Voice command.');
    throw new Error('Can\'t use the microphone. Check it is plugged in and that Windows lets desktop apps use it.');
  }
  const ctx = new AudioContext({ sampleRate: 16000 });
  await ctx.audioWorklet.addModule('mic-worklet.js');
  const node = new AudioWorkletNode(ctx, 'gh-mic');
  node.port.onmessage = (e) => window.gh.voiceAudio(e.data);
  ctx.createMediaStreamSource(stream).connect(node);
  node.connect(ctx.destination);   // the worklet writes no sound out; this only keeps it running
  stream.getAudioTracks()[0].onended = () => voiceStop('The microphone was disconnected. Voice listening stopped.');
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
  voiceOn = true; voiceDraw('Starting…', 'warn');
  try {
    await window.gh.invoke('voice-start');
    const mic = await voiceMicOpen();
    if (!voiceOn) { mic.close(); return; }   // switched off while it was starting
    voiceMicNow = mic;
    voiceDraw();
    toast('Listening for Bible references.');
  } catch (e) { if (voiceOn) voiceStop(errText(e)); }
}

window.gh.on('voice', async (m) => {
  if (m.error) { if (voiceOn) voiceStop(m.error); return; }
  if (!voiceOn) return;
  if (!m.ref) { voiceDraw(`Heard: ${m.text}`); return; }
  // the same words again within a moment (an echo, or the reader repeating it) don't start the passage over
  if (m.ref === voiceLast.ref && Date.now() - voiceLast.at < 20000) return;
  voiceLast = { ref: m.ref, at: Date.now() };
  if (!cfg.voiceSendTo) { await voicePut(m.ref, m.verse); return; }
  // voice laptop: the church computer shows it
  try {
    await window.gh.invoke('voice-send', { ref: m.ref, verse: m.verse });
    voiceDraw(`Sent ${m.ref} to the church computer`);
  } catch (e) { voiceLast = { ref: '', at: 0 }; voiceDraw(`Couldn't send ${m.ref}`, 'bad'); toast(errText(e), 6000); }
});

// open a heard reference on this computer and, when it is safe to, put it on the screen
// (also used by operator.js when the voice laptop sends one)
async function voicePut(ref, verse) {
  const chip = (text, cls) => { if (voiceOn) voiceDraw(text, cls); };
  try {
    const item = await bibleItem(ref, cfg.voiceBible || 'NASB1995', '');
    $('bibRef').value = item.entry.ref;
    // over a Canva design or a file: the presentation stays where it is, underneath and in the middle
    if (verse && underKey()) { showOver(item); chip(`Showing ${item.title} · Esc to go back`); return; }
    const busy = stopped || loop || mode === 'media' || !!(liveSong && liveSong.kind === 'doc' && (mode === 'black' || mode === 'logo'));
    openSong(item);
    if (verse && !busy) { goLive(0); chip(`Showing ${item.title}`); }
    else { chip(`Opened ${item.title}, not shown`, 'warn'); toast(verse ? `${item.title} is ready. Click a verse to show it.` : `${item.title} is open. Click a verse to show it.`, 5000); }
  } catch (e) { voiceLast = { ref: '', at: 0 }; chip(`Couldn't open ${ref}`, 'bad'); toast(errText(e), 5000); }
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

async function drawVoiceSettings() {
  drawVoiceLink();
  const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  const mic = cfg.voiceMic || '';
  $('voiceMic').innerHTML = opt('', 'Computer\'s default microphone', mic) + inputs.map((d, i) => opt(d.deviceId, d.label || `Microphone ${i + 1}`, mic)).join('');
  $('voiceBible').innerHTML = bibleVersions.filter((v) => v.kind !== 'paste').map((v) => opt(v.abbr, v.abbr, cfg.voiceBible || 'NASB1995')).join('');
}

$('btnVoice').onclick = () => { if (voiceOn) { voiceStop(); toast('Voice listening is off.'); } else voiceStart(); };
$('voiceBible').onchange = async () => { cfg = await window.gh.invoke('set-config', { voiceBible: $('voiceBible').value }); };
$('voiceMic').onchange = async () => {
  cfg = await window.gh.invoke('set-config', { voiceMic: $('voiceMic').value });
  if (voiceOn) { voiceStop(); await voiceStart(); }
};
