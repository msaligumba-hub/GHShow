'use strict';
const assert = require('assert');
const { tidy, withCanva } = require('../src/canvatext');

// shadow layers repeat a title; only the title and two more lines go on the lower third
assert.deepStrictEqual(
  tidy(['GOD’S PEOPLE,', 'GOD’S OWN  POSSESSION', 'GOD’S PEOPLE,', ' ', 'Preparing God’s People', 'for His Divine Assignment']),
  ['GOD’S PEOPLE,', 'GOD’S OWN POSSESSION', 'Preparing God’s People']);
assert.deepStrictEqual(tidy(undefined), []);
// it stays a lower third: later lines are added only while 180 characters are enough, and a long one is cut between words
const long = 'word '.repeat(60).trim();
assert.deepStrictEqual(tidy([long, 'Jeremiah 3:15']), [`${'word '.repeat(36).trim()}…`]);
assert.deepStrictEqual(tidy(['Title', 'x'.repeat(170), 'Jeremiah 3:15']), ['Title', 'x'.repeat(170)]);
assert.deepStrictEqual(tidy(['after My own\nheart']), ['after My own heart']);

const off = { on: false, lines: [], bible: null, slide: null, style: {} };
const canva = { mode: 'media', media: { type: 'canva' } };
assert.deepStrictEqual(withCanva(off, canva, ['Jeremiah 3:15']), { ...off, on: true, lines: ['Jeremiah 3:15'] });
// left alone: nothing read, another picture live, a heard verse on top, slide text turned off
assert.strictEqual(withCanva(off, canva, []), off);
assert.strictEqual(withCanva(off, { mode: 'media', media: { type: 'video' } }, ['a']), off);
assert.strictEqual(withCanva(off, { mode: 'logo', media: null }, ['a']), off);
assert.strictEqual(withCanva(off, { ...canva, over: {} }, ['a']), off);
const hidden = { ...off, style: { showSlides: false } };
assert.strictEqual(withCanva(hidden, canva, ['a']), hidden);

console.log('canvatext: all tests passed');
