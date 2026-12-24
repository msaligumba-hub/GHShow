// Checks for finding Bible references in speech. Run: npm test
'use strict';
const assert = require('assert');
const B = require('../src/bible');
const { findSpoken } = require('../src/spoken');

const dir = B.builtInDir('', false);
const outline = B.getOutline(dir, 'KJV');
const hear = (t) => { const r = findSpoken(t, (i) => outline[i]); return r ? B.refLabel(r, 'English') : null; };

const yes = [
  ['John chapter 3 verse 16.', 'John 3:16'],
  ['John 3:16', 'John 3:16'],
  ['John chapter three verse sixteen', 'John 3:16'],
  ['Turn with me to 1 Corinthians 13, verse 4.', '1 Corinthians 13:4'],
  ['Turn with me to first Corinthians thirteen verse four', '1 Corinthians 13:4'],
  ["Let's read Psalm 23 verse 1.", 'Psalms 23:1'],
  ['Psalm one hundred nineteen verse one hundred five', 'Psalms 119:105'],
  ['Romans 828.', 'Romans 8:28'],
  ['Philippians 4-13.', 'Philippians 4:13'],
  ['Philippians 413', 'Philippians 4:13'],
  ['Our text today is Ephesians chapter 2 verses 8 to 9.', 'Ephesians 2:8-9'],
  ['Ephesians 2.8-9.', 'Ephesians 2:8-9'],
  ['Juan tres disiseis', 'John 3:16'],
  ['Juan tres, disi sais.', 'John 3:16'],
  ['Basahin natin ang Mateo kapitulo anim, talata tatlumpu at tatlo.', 'Matthew 6:33'],
  ["sa Mga Awit kabanata dalawampu't tatlo talata isa", 'Psalms 23:1'],
  ['Unang Corinto labintatlo talata apat', '1 Corinthians 13:4'],
  ['Mga Taga-Roma walo dalawampu at walo', 'Romans 8:28'],
  ['Second Timothy 1 7', '2 Timothy 1:7'],
  ['Jude verse 24', 'Jude 1:24'],
  ['Open to Genesis chapter 1', 'Genesis 1'],
  ['not John 3:16 but Romans 5:8', 'Romans 5:8'],
];
const no = [
  'John told me he has 3 children and 16 cousins',
  'I have a job 3 days a week',
  'Mark my words, 2 or 3 things',
  'He is 16 today',
  'Corinthians 13 verse 4',            // which Corinthians?
  'John chapter 30 verse 2',           // John has 21 chapters
  'John 3 verse 99',
  'The book of Romans is wonderful',
  'Kumusta kayong lahat',
  'Acts 2 things happened',
];
// names the engine got wrong, as it wrote them
for (const [said, want] of [
  ['Nemaia Chapter 1 verse 2.', 'Nehemiah 1:2'], ['Safaina Chapter 1 verse 2', 'Zephaniah 1:2'], ['Haguey Chapter 1 vs 2', 'Haggai 1:2'],
  ['Sacharyachapter 1 verse 2.', 'Zechariah 1:2'], ['Nuham Chapter 1 verse 2', 'Nahum 1:2'], ['turn with me to limitations chapter 3 verse 22', 'Lamentations 3:22'],
  ['File in verse 2.', 'Philemon 1:2'], ['Judeverse 2', 'Jude 1:2'], ['Habakukku chapter 2 verse 4', 'Habakkuk 2:4'], ['First Korintians chapter 13 verse 4', '1 Corinthians 13:4'],
]) assert.strictEqual(hear(said), want, said);
// and nothing guessed from ordinary talk
for (const said of [
  'we are in chapter 3 verse 4', 'look at this chapter 2 verse 1', 'the same chapter 5 verse 6', 'turn to chapter 3 verse 16', 'in our last chapter 1 verse 2',
  'read along at verse 2', 'the universe verse 2', 'my favorite chapter 1 verse 2', 'another chapter 2 verse 3', 'please open your Bible chapter 3 verse 3',
  'the whole chapter 4 verse 2', 'as he said chapter 1 verse 2', 'and again chapter 1 verse 2', 'sisters chapter 1 verse 2', 'the closing chapter 1 verse 2', 'today we study chapter 2 verse 5', 'Nemaia chapter 1', 'brothers and sisters chapter 1 verse 2', 'the closing verse 3',
]) assert.strictEqual(hear(said), null, said);
for (const [said, want] of yes) assert.strictEqual(hear(said), want, said);
for (const said of no) assert.strictEqual(hear(said), null, said);
// mid-sentence: nothing until the speaker is two words past the reference
const { setupVoice } = require('../src/voice');
const fs = require('fs'), os = require('os'), path = require('path');
const { FILES } = require('../src/voice');
(async () => {
  const models = fs.mkdtempSync(path.join(os.tmpdir(), 'ghv-'));
  FILES.forEach((f) => fs.writeFileSync(path.join(models, f), ''));
  let say; const told = [];
  const child = { on: (ev, fn) => { if (ev === 'message') say = fn; }, postMessage: () => say({ type: 'ready' }), kill() {} };
  const voice = setupVoice({ utilityProcess: { fork: () => child }, dir: models, outline: () => outline, tell: (m) => told.push(m.ref) });
  await voice.start();
  const part = (text) => say({ type: 'text', text, partial: true });
  const end = (text) => say({ type: 'text', text, at: 0, seconds: 5 });
  part('John chapter 3 verse 1'); part('Romans 8 verses 28 to');
  assert.deepStrictEqual(told, []);
  part('John 3:16 tells us'); part('John 3:16 tells us that God');
  assert.deepStrictEqual(told, ['John 3:16']);
  end('John 3:16 tells us that God so loved the world.');
  assert.deepStrictEqual(told, ['John 3:16'], 'not shown twice');
  end('Now Romans 5:8.');
  assert.deepStrictEqual(told, ['John 3:16', 'Romans 5:8']);
  say({ type: 'text', text: 'John 1:9 if we confess', partial: true, clipped: true });   // was "First John"
  assert.strictEqual(told.length, 2, 'a clipped window edge is ignored');
  told.length = 0;
  const heard = [];
  const two = setupVoice({ utilityProcess: { fork: () => child }, dir: models, outline: () => outline, tell: (m) => heard.push(`${m.ref} ${m.version}`) });
  await two.start();
  part('Romans 5:8 in the'); part('Romans 5:8 in the King James'); end('Romans 5:8 in the King James.');
  assert.deepStrictEqual(heard.splice(0), ['Romans 5:8 null', 'Romans 5:8 KJV']);
  end("Let's read that in the NLT.");
  assert.deepStrictEqual(heard.splice(0), ['null NLT']);
  fs.rmSync(models, { recursive: true, force: true });
  console.log('mid-sentence listening: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
// a version asked for by name
const { findVersion } = require('../src/spoken');
const ask = (t) => { const v = findVersion(t); return v ? `${v.abbr}${v.asked ? '' : ' (mention)'}` : null; };
for (const [said, want] of [
  ['John 3:16 in the King James', 'KJV'], ['read it in the New King James Version', 'NKJV'], ["let's read that in the NLT", 'NLT'],
  ['Let us read from the N.L.T.', 'NLT'], ['New American Standard please', 'NASB1995'], ['the American Standard Version', 'ASV'],
  ['basahin natin sa Tagalog', 'MBBTAG'], ['in the Ang Dating Biblia', 'ADB'], ['the Berean Bible', 'BSB'],
  ['King James was a king of England', 'KJV (mention)'], ['ang salita ng Diyos ay buhay', null], ['we have new life and a new living hope', null],
]) assert.strictEqual(ask(said), want, said);
console.log(`spoken references: ${yes.length + no.length} checks passed`);
