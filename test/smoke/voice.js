// Voice command: feed recorded speech as the microphone, e.g. electron . --use-fake-device-for-media-stream
// --use-file-for-fake-audio-capture=speech.wav ("John chapter three verse sixteen", then "… First Corinthians 13 verse 4").
module.exports = async (ctx) => {
  const h = require('./helpers')(ctx);
  await h.closeDialogs();
  const state = () => h.js("({ on: voiceOn, chip: document.getElementById('voiceHeard').textContent, live: liveSong && liveSong.title, slide: liveSlides[liveIdx] && liveSlides[liveIdx].bible && liveSlides[liveIdx].bible.ref, abbr: liveSlides[liveIdx] && liveSlides[liveIdx].bible && liveSlides[liveIdx].bible.a.abbr, toast: document.getElementById('toast').textContent })");
  await h.js("document.getElementById('btnVoice').click()");
  let was = '';
  for (let i = 0; i < 30; i++) {
    await h.wait(1000);
    const s = JSON.stringify(await state());
    if (s !== was) { console.log(i + 's', s); was = s; }
    if (i === 11) { await h.snap(ctx.operator, 'voice-operator'); await h.snap(h.projector(), 'voice-projector'); }
  }
  await h.js("document.getElementById('btnSettings').click()"); await h.wait(800);
  await h.js("document.getElementById('voiceMic').scrollIntoView({block:'center'})"); await h.wait(300);
  await h.snap(ctx.operator, 'voice-settings');
  await h.closeDialogs();
  await h.js("document.getElementById('btnVoice').click()"); await h.wait(500);
  console.log('off', JSON.stringify(await state()));
};
