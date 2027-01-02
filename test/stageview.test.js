// The stage screen's text size and chords setting, drawn by renderer/output.js with a stand-in page.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const el = () => ({
  kids: [], style: {}, className: '', textContent: '', hidden: false, clientHeight: 100, clientWidth: 100, scrollHeight: 0, scrollWidth: 0,
  classList: { list: new Set(), add() {}, remove() {}, toggle(n, on) { if (on) this.list.add(n); else this.list.delete(n); } },
  appendChild(c) { this.kids.push(c); }, replaceChildren(...c) { this.kids = c; }, firstChild: null,
});
const els = {};
let show;
const ctx = {
  location: { search: '?role=stage' }, URLSearchParams, setInterval() {}, setTimeout, clearTimeout,
  document: { getElementById: (id) => els[id] || (els[id] = Object.assign(el(), { classList: Object.assign(el().classList, { list: new Set() }) })), createElement: el },
  window: { addEventListener() {}, gh: { on: (n, fn) => { if (n === 'show') show = fn; } } },
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'output.js'), 'utf8'), ctx);

const base = { mode: 'lyrics', rows: [{ c: 'G    D', w: 'Amazing grace' }] };
const drawn = () => els.sRows.kids.map((k) => k.textContent);
const size = () => parseFloat(els.sRows.style.fontSize);

show({ ...base });
assert.deepStrictEqual(drawn(), ['G    D', 'Amazing grace'], 'chords show unless turned off');
assert.strictEqual(size(), 6, 'Normal size is what it was');
assert.ok(!els.sRows.classList.list.has('plain'));

show({ ...base, chords: false });
assert.deepStrictEqual(drawn(), ['Amazing grace'], 'chords off: words only');
assert.ok(els.sRows.classList.list.has('plain'), 'words wrap when there are no chords to line up');

show({ ...base, size: 'Large' });
assert.strictEqual(size(), 9);
show({ ...base, size: 'Extra large' });
assert.strictEqual(size(), 12);

// still shrinks when a slide would not fit
els.sRows.scrollHeight = 500;
show({ ...base, size: 'Extra large' });
assert.ok(size() < 2.2);

console.log('stage view: all checks passed');
