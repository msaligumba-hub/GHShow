// GH Show — the small, safe bridge between the windows and the main process.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const INVOKE = ['init', 'set-config', 'save-library', 'signin', 'signout', 'sync', 'displays', 'identify', 'open-data-folder', 'clean-exit'];
const LISTEN = ['show', 'displays'];

contextBridge.exposeInMainWorld('gh', {
  invoke: (ch, data) => { if (!INVOKE.includes(ch)) throw new Error('blocked: ' + ch); return ipcRenderer.invoke(ch, data); },
  show: (payload) => ipcRenderer.send('show', payload),
  on: (ch, fn) => { if (!LISTEN.includes(ch)) throw new Error('blocked: ' + ch); ipcRenderer.on(ch, (e, data) => fn(data)); },
});
