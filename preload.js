// GH Show — the small, safe bridge between the windows and the main process.
'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const INVOKE = ['init', 'set-config', 'save-library', 'signin', 'signout', 'sync', 'displays', 'identify', 'open-data-folder', 'clean-exit', 'reload', 'backup-now', 'backup-list', 'backup-pick-folder', 'backup-open-drive', 'backup-restore', 'import-pick', 'import-commit', 'export', 'bible-versions', 'bible-parse', 'bible-get', 'bible-next', 'bible-shown', 'bible-api-list', 'bible-set-online', 'bible-add-file', 'bible-remove-file', 'bible-paste', 'bible-prepare', 'media-list', 'media-add', 'media-drop', 'media-folder', 'media-update', 'media-remove', 'bible-outline', 'chords-open', 'chords-grab', 'chords-close', 'find-chords', 'song-save', 'song-revert', 'service-save', 'service-delete', 'update-status', 'update-check', 'update-download', 'update-install', 'media-youtube', 'phones-info', 'phones-set', 'device-set', 'copy-text', 'doc-add', 'canva-add', 'canva-step', 'canva-pages', 'canva-edit', 'ppt-step', 'voice-start', 'voice-stop', 'voice-link', 'voice-send'];
const LISTEN = ['show', 'displays', 'backup-status', 'phones', 'remote-cmd', 'leader', 'leader-status', 'update', 'chords-closed', 'doc-progress', 'canva-progress', 'media-time', 'voice', 'obs-preview', 'ppt-error'];

contextBridge.exposeInMainWorld('gh', {
  invoke: (ch, data) => { if (!INVOKE.includes(ch)) throw new Error('blocked: ' + ch); return ipcRenderer.invoke(ch, data); },
  show: (payload) => ipcRenderer.send('show', payload),
  // microphone sound for the voice command
  voiceAudio: (samples) => ipcRenderer.send('voice-audio', samples),
  remoteState: (st) => ipcRenderer.send('remote-state', st),
  remoteCatalog: (c) => ipcRenderer.send('remote-catalog', c),
  // the projector says where the live video is (for the pause button and seek bar)
  mediaTime: (t) => ipcRenderer.send('media-time', t),
  // file paths for drag-and-drop into the Media tab
  pathFor: (file) => { try { return webUtils.getPathForFile(file); } catch (e) { return ''; } },
  on: (ch, fn) => { if (!LISTEN.includes(ch)) throw new Error('blocked: ' + ch); ipcRenderer.on(ch, (e, data) => fn(data)); },
});
