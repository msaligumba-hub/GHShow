'use strict';
const assert = require('assert');
const { pptWant } = require('../src/pptshow');
const { withCanva } = require('../src/canvatext');

const doc = { ppt: 'd1', n: 3, of: 5 };
assert.deepStrictEqual(pptWant({ mode: 'lyrics', doc }), { id: 'd1', n: 3 });
// anything else on the screen puts PowerPoint out of sight
assert.strictEqual(pptWant({ mode: 'black', doc }), null);
assert.strictEqual(pptWant({ mode: 'clear', doc }), null);
assert.strictEqual(pptWant({ mode: 'lyrics', doc, over: {} }), null);        // a heard verse on top
assert.strictEqual(pptWant({ mode: 'lyrics', doc: { n: 1 } }), null);        // shown as pictures
assert.strictEqual(pptWant(undefined), null);

// the lower third shows the slide's words, like a Canva page
const off = { on: false, lines: [], style: {} };
assert.deepStrictEqual(withCanva(off, { mode: 'lyrics', doc }, ['Grace']).lines, ['Grace']);
assert.strictEqual(withCanva(off, { mode: 'black', doc }, ['Grace']), off);

console.log('pptshow: all tests passed');
