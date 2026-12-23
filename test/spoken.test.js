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
for (const [said, want] of yes) assert.strictEqual(hear(said), want, said);
for (const said of no) assert.strictEqual(hear(said), null, said);
console.log(`spoken references: ${yes.length + no.length} checks passed`);
