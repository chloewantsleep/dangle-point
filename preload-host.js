const { contextBridge, ipcRenderer } = require('electron');

const arg = (key) => {
  const hit = process.argv.find(a => a.startsWith(key + '='));
  return hit ? hit.slice(key.length + 1) : '';
};

contextBridge.exposeInMainWorld('host', {
  onPointer: (cb) => ipcRenderer.on('pointer', (event, p) => cb(p)),
  onOpenUrl: (cb) => ipcRenderer.on('open-url', (event, url, how) => cb(url, how)),
  onOpenHere: (cb) => ipcRenderer.on('open-here', (event, url) => cb(url)),
  onOpenKept: (cb) => ipcRenderer.on('open-kept', (event, url) => cb(url)),
  copy: (text) => ipcRenderer.send('copy', String(text)),
  // the in-page parts shared with the Chrome extension (landing chip, right-click list) ask the app through these
  landing: (wcId, info) => ipcRenderer.send('dp-landing', wcId, info),
  onGuestStatus: (cb) => ipcRenderer.on('guest-status', (event, s) => cb(s)),
  onRequest: (cb) => ipcRenderer.on('dp-host-req', async (event, m) => {
    let r = {};
    try { r = await cb(m); } catch (e) { r = {}; }
    ipcRenderer.send('dp-host-res', m.id, r);
  }),
  profile: () => ipcRenderer.invoke('profile'),
  keptList: () => ipcRenderer.invoke('kept-list'),
  goneInfo: (url) => ipcRenderer.invoke('gone-info', url),
  keptPage: () => ipcRenderer.invoke('kept-page'),
  bookmarksPage: () => ipcRenderer.invoke('bookmarks-page'),
  browsingPage: (now) => ipcRenderer.invoke('browsing-page', now),
  openKept: (id) => ipcRenderer.invoke('open-kept', id),
  onMenu: (cb) => ipcRenderer.on('menu', (event, what) => cb(what)),
  startUrl: arg('--start-url'),
  idleMs: Number(arg('--idle-ms')) || 0,
  fadeMs: Number(arg('--fade-ms')) || 600000,
  kiosk: process.argv.includes('--kiosk-mode')
});
