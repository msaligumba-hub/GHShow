// Checks the voice laptop -> church computer link against the real network server. Run: npm test
'use strict';
const assert = require('assert');
const os = require('os');
const { ShowServer } = require('../src/server');
const L = require('../src/voicelink');

(async () => {
  assert.strictEqual(L.address(' 192.168.1.20 '), 'http://192.168.1.20:5050');
  assert.strictEqual(L.address('http://192.168.1.20:6000/r'), 'http://192.168.1.20:6000');
  assert.throws(() => L.address('two words'));
  let config = { phonePin: '4321', phonesAllowNew: true, devices: [] };
  const got = [];
  const server = new ShowServer({ appDir: os.tmpdir(), bgDir: os.tmpdir(), mediaDir: os.tmpdir(), getConfig: () => config, saveConfig: (p) => { config = { ...config, ...p }; }, onCommand: (c) => got.push(c) });
  server.start(5391);
  await new Promise((r) => server.server.once('listening', r));
  try {
    await assert.rejects(L.pair('127.0.0.1:5391', '0000'), /PIN/);
    const { url, token } = await L.pair('127.0.0.1:5391', '4321');
    await L.send(url, token, 'John 3:16', true);
    assert.deepStrictEqual([got[0].cmd, got[0].arg], ['voiceShow', { ref: 'John 3:16', verse: true, version: null }]);
    config.devices[0].role = 'speaker';
    await assert.rejects(L.send(url, token, 'John 3:16', true), /not allowed/);
    config.devices = [];
    await assert.rejects(L.send(url, token, 'John 3:16', true), /Connect it again/);
  } finally { server.stop(); }
  await assert.rejects(L.send('http://127.0.0.1:5391', 'x', 'John 3:16', true), /reach/);
  console.log('voice link: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
