const { app, BrowserWindow, ipcMain, screen, clipboard, session, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const argv = process.argv;
const kiosk = argv.includes('--kiosk');
// --hidden: for automated tests only. No window on screen, no Dock icon, and the app never takes focus.
const hidden = argv.includes('--hidden');
if (hidden && process.platform === 'darwin') app.dock && app.dock.hide();
const idleArg = (argv.find(a => a.startsWith('--idle=')) || '').split('=')[1];
// In kiosk mode the browser resets itself after two minutes without a touch, unless --idle=<seconds> says otherwise.
const idleMs = idleArg ? Number(idleArg) * 1000 : (kiosk ? 120000 : 0);
// A tab nobody looks at fades out and is let go after this many minutes (--fade=<minutes>, default 10).
const fadeArg = (argv.find(a => a.startsWith('--fade=')) || '').split('=')[1];
const fadeMs = (Number(fadeArg) > 0 ? Number(fadeArg) : 10) * 60000;

const START = pathToFileURL(path.join(__dirname, 'start.html')).href;
const GUEST_PRELOAD = path.join(__dirname, 'preload-guest.js');
const PARTITION = 'exhibit'; // no "persist:" prefix, so cookies and history vanish when the app quits

let win = null;

function allowed(url) {
  if (/^https?:\/\//i.test(url)) return true;
  if (url.startsWith(pathToFileURL(keepDir()).href + '/') && /\.mhtml?$/i.test(url.split(/[?#]/)[0])) return true;   // your kept copies
  const bare = url.split('#')[0].split('?')[0];
  return bare === START || bare === pathToFileURL(keptPagePath()).href || bare === pathToFileURL(bmPagePath()).href || bare === pathToFileURL(brPagePath()).href;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 720,
    minHeight: 480,
    backgroundColor: '#ffffff',
    title: 'Dangle Point',
    fullscreen: kiosk,
    kiosk,
    autoHideMenuBar: true,
    show: !hidden,
    webPreferences: {
      backgroundThrottling: !hidden,
      preload: path.join(__dirname, 'preload-host.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      additionalArguments: [
        `--start-url=${START}`,
        `--idle-ms=${idleMs}`,
        `--fade-ms=${fadeMs}`,
        ...(kiosk ? ['--kiosk-mode'] : [])
      ]
    }
  });

  win.webContents.on('will-attach-webview', (event, prefs, params) => {
    if (!allowed(params.src || START)) { event.preventDefault(); return; }
    delete prefs.preloadURL;
    prefs.preload = GUEST_PRELOAD;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
    params.partition = PARTITION;
  });

  win.loadFile(path.join(__dirname, 'index.html'));

  // The page's own cursor is hidden by CSS, so the renderer asks where the real one is.
  let last = { x: NaN, y: NaN, inside: false };
  const timer = setInterval(() => {
    if (!win || win.isDestroyed() || win.isMinimized() || !win.isVisible()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getContentBounds();
    const x = p.x - b.x, y = p.y - b.y;
    const inside = x >= 0 && y >= 0 && x < b.width && y < b.height;
    if (x !== last.x || y !== last.y || inside !== last.inside) {
      last = { x, y, inside };
      win.webContents.send('pointer', last);
    }
  }, 8);
  win.on('closed', () => { clearInterval(timer); win = null; });
}

app.whenReady().then(() => {
  const ses = session.fromPartition(PARTITION);
  // look like an ordinary, current Chrome: Google answers an old or unknown browser with its "unusual traffic"
  // page (429), so a search typed in the address bar never got through
  ses.setUserAgent(ses.getUserAgent().replace(/\s(Electron|dangle-browser)\/\S+/g, '').replace(/Chrome\/[\d.]+/, 'Chrome/158.0.0.0'));
  ses.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
    const h = d.requestHeaders;
    for (const k of Object.keys(h)) if (/^sec-ch-ua/i.test(k)) delete h[k];   // they would still say Chromium 130
    cb({ requestHeaders: h });
  });
  // if Google still asks "are you a robot", send the search on to DuckDuckGo instead of stopping there
  ses.webRequest.onBeforeRequest({ urls: ['https://www.google.com/sorry/*', 'https://google.com/sorry/*'] }, (d, cb) => {
    try {
      const cont = new URL(new URL(d.url).searchParams.get('continue') || '');
      const q = cont.searchParams.get('q');
      if (q && d.resourceType === 'mainFrame') return cb({ redirectURL: 'https://duckduckgo.com/?q=' + encodeURIComponent(q) });
    } catch (e) {}
    cb({});
  });
  ses.setPermissionRequestHandler((wc, permission, callback) => callback(false));
  // a page that answers 404 still loads; the status code is what says nothing is there
  ses.webRequest.onResponseStarted({ urls: ['http://*/*', 'https://*/*'] }, (d) => {
    if (d.resourceType !== 'mainFrame' || !d.webContentsId) return;
    statusOf.set(d.webContentsId, { url: d.url, code: d.statusCode });
    // 429 = too many requests: the page is there, the site just wants you to slow down (or prove you are a person)
    if (d.statusCode >= 400 && d.statusCode !== 429 && win && !win.isDestroyed()) win.webContents.send('guest-status', { wcId: d.webContentsId, url: d.url, code: d.statusCode });
  });
  ses.on('will-download', (event) => event.preventDefault());

  const template = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { role: 'editMenu' },
    { label: 'History', submenu: [
      { label: 'History', accelerator: 'CmdOrCtrl+Y', click: () => win && win.webContents.send('menu', 'history') },
      { label: 'Wayback Machine', accelerator: 'Shift+CmdOrCtrl+K', click: () => win && win.webContents.send('menu', 'kept') }] },
    { label: 'Bookmarks', submenu: [
      { label: 'Show Bookmarks Bar', accelerator: 'Shift+CmdOrCtrl+B', click: () => win && win.webContents.send('menu', 'bookmarks') },
      { label: 'All Bookmarks', accelerator: 'Alt+CmdOrCtrl+B', click: () => win && win.webContents.send('menu', 'allBookmarks') }] },
    { label: 'View', submenu: [
      // picks up edits to app.js / index.html / start.html; edits to main.js need a full restart
      { label: 'Reload App', accelerator: 'Shift+CmdOrCtrl+R', role: 'forceReload' },
      { label: 'Restart App (reads the profile again)', accelerator: 'Alt+CmdOrCtrl+R', click: () => { app.relaunch(); app.exit(0); } },
      { role: 'toggleDevTools' },
      { type: 'separator' }, { role: 'togglefullscreen' }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));

  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('web-contents-created', (event, contents) => {
  if (contents.getType() !== 'webview') return;
  contents.setWindowOpenHandler(({ url, disposition }) => {
    if (/^https?:\/\//i.test(url) && win && !win.isDestroyed()) win.webContents.send('open-url', url, disposition);
    return { action: 'deny' };
  });
  contents.on('dom-ready', () => {
    if (/^https?:/i.test(contents.getURL())) contents.executeJavaScriptInIsolatedWorld(DP_WORLD, [{ code: HOVER_CODE }]).catch((e) => console.error('hover check not injected:', e.message));
  });
  contents.on('will-navigate', (e, url) => { if (!allowed(url)) e.preventDefault(); });
  contents.on('will-redirect', (e, url) => { if (!allowed(url)) e.preventDefault(); });
});

ipcMain.on('copy', (event, text) => clipboard.writeText(String(text).slice(0, 5000)));

// ---------- the hover check, shared with the Chrome extension ----------
// The extension's own files (extension/shared.js, check.js, content.js) run here unchanged:
// check.js in this process, using the pages' session so the request looks like the browser's;
// shared.js + content.js inside every page, in a world of their own that the page's scripts can't reach.
const EXT = path.join(__dirname, 'extension');
const DP_WORLD = 1001;   // must match preload-guest.js
const extFile = (f) => fs.readFileSync(path.join(EXT, f), 'utf8');
let DPCheck = null;
const checker = () => DPCheck || (DPCheck = new Function('fetch', extFile('shared.js') + '\n' + extFile('check.js') + '\n;return DPCheck;')(
  (url, opts) => session.fromPartition(PARTITION).fetch(url, opts)));
// In this browser the page-side pieces wear the same look as the home page and the bookmarks: white paper,
// square corners, ink instead of blue, red yarn for what hangs. (The Chrome extension keeps its own look.)
const LOOK = `
    :host { --accent: #1B1B1D; --yarn: #A8182C; --yarn-dark: #6A0C19; --fuzz: rgba(168,24,44,.22);
      --paper-sh: 0 0 0 1px rgba(0,0,0,.06), 0 1px 2px rgba(0,0,0,.07), 0 12px 24px -12px rgba(0,0,0,.4); }
    @media (prefers-color-scheme: dark) { :host { --accent: #E8E8EA; --yarn: #D23A4E; --yarn-dark: #8E1A2B; --fuzz: rgba(210,58,78,.22);
      --paper-sh: 0 0 0 1px rgba(255,255,255,.06), 0 12px 24px -12px rgba(0,0,0,.8); } }
    .chip, .land, .hist { border: 0 !important; border-radius: 1px !important; box-shadow: var(--paper-sh) !important; }
    .chip.dead, .land.gone { outline: 1.5px dashed var(--gone); outline-offset: -1.5px; }
    .land { padding-top: 15px; }
    .land::before { content: ''; position: absolute; left: calc(var(--ox, 20px) - 4px); top: 4px; width: 8px; height: 8px; border-radius: 50%;
      background: radial-gradient(circle, rgba(30,30,34,.55) 0 2.2px, rgba(0,0,0,.12) 3px, transparent 4px); }
    .landthread, .thread { border-left: 0 !important; width: 3px !important; margin-left: -1.5px; border-radius: 1.5px;
      background: linear-gradient(90deg, var(--yarn), var(--yarn-dark)); box-shadow: 0 0 2px var(--fuzz); }
    .knot { background: var(--yarn); }
    .fly { border-left: 0 !important; width: 3px !important; margin-left: -1.5px; border-radius: 1.5px; background: linear-gradient(90deg, var(--yarn), var(--yarn-dark)); box-shadow: 0 0 2px var(--fuzz); }
    .fly::before { display: none; }
    .flyknot { background: var(--yarn); }
    button { border-radius: 1px; }
    .hist header, .hist footer { border-color: rgba(0,0,0,.08); }
`;
const electronLook = (code) => code
  .replace('</style>`;', LOOK + '</style>`;')
  .replace('hold = setTimeout(out, 3800);', 'hold = setTimeout(out, 1800);')   // the landing chip goes back up sooner
  // no string-pulling on links here (an extension experiment): a press on a link is always just a click, like Chrome
  .replace('pull = { a, x0: e.clientX, y0: e.clientY, rope: null };', 'void a;');   // the landing chip goes back up sooner
const hoverCode = () => `(function () {
  const chrome = { runtime: {
    lastError: undefined,
    sendMessage(m, cb) { window.__dpSend(m).then((r) => cb && cb(r), () => cb && cb({})); },
    onMessage: { addListener(fn) { window.__dpOn(fn); } }
  } };
${extFile('shared.js')}
${electronLook(extFile('content.js'))}
})();`;
let HOVER_CODE = hoverCode();
const checked = new Map();   // address -> { at, result }, for six hours, like the extension
async function hoverCheck(url) {
  const c = checked.get(url);
  if (c && Date.now() - c.at < 6 * 3600e3) return c.result;
  const r = await checker().check(url);
  if (r.state === 'dead' || (r.state === 'moved' && r.toFront)) r.archive = await checker().wayback(url);
  checked.set(url, { at: Date.now(), result: r });
  if (checked.size > 800) checked.delete(checked.keys().next().value);
  return r;
}
// a saved copy opens in the tab you are in (Back returns), not in a new one
const openInTab = (url) => { if (/^https:\/\//i.test(url) && win && !win.isDestroyed()) win.webContents.send('open-here', url); };
// ---------- Keep: your own copy of a page, as a file on this computer (same as the extension's) ----------
// One .mhtml file per copy in Downloads/Dangle Point/; the list of them lives in kept.json next to the app's settings.
// A link that isn't open is loaded in a window nobody sees, copied, and closed.
const keepDir = () => path.join(app.getPath('downloads'), 'Dangle Point');
const keptPath = () => path.join(app.getPath('userData'), 'kept.json');
let KEPT = null;
const keptList = () => KEPT || (KEPT = (() => { try { return JSON.parse(fs.readFileSync(keptPath(), 'utf8')); } catch (e) { return []; } })());
const saveKept = () => { try { fs.writeFileSync(keptPath(), JSON.stringify(keptList())); } catch (e) {} };
const sameUrl = (a, b) => String(a).split('#')[0].replace(/\/$/, '') === String(b).split('#')[0].replace(/\/$/, '');
const keptOf = (url) => { const k = keptList().filter(x => sameUrl(x.url, url) && fs.existsSync(x.file)).at(-1); return k ? { id: k.id, at: k.at } : null; };
// ---------- the demo profile: a browser someone has used for years ----------
// persona/profile.json (node persona/build.mjs): bookmarks, years of history, kept copies. Its times are moved so the
// last session ended five minutes ago. --profile=file.json picks another one; --no-profile starts empty.
const profArg = (argv.find(a => a.startsWith('--profile=')) || '').slice(10);
const PROFILE_FILE = argv.includes('--no-profile') ? '' : (profArg || path.join(__dirname, 'persona', 'profile.json'));
const PROFILE = (() => {
  if (!PROFILE_FILE) return null;
  try {
    const p = JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8'));
    const last = Math.max(...p.pages.map(x => x.born), ...p.events.map(e => e.born));
    const shift = Date.now() - 5 * 60e3 - last;
    p.pages.forEach(x => { x.born += shift; if (x.status === 'open' || x.status === 'left') x.status = 'closed'; });   // those sessions are over
    p.events.forEach(e => { e.born += shift; });
    (p.kept || []).forEach(k => { k.at += shift; if (k.changed) k.changed += shift; });
    (p.bookmarks || []).forEach(b => { b.saved += shift; });
    // hand-written visits for the demo (persona/extras.json): each becomes a page, and the page that pointed to it
    try {
      const ex = JSON.parse(fs.readFileSync(path.join(path.dirname(PROFILE_FILE), 'extras.json'), 'utf8'));
      let id = Math.max(...p.pages.map(x => x.id)) + 1, tab = Math.max(...p.pages.map(x => x.tab)) + 1;
      (ex.visits || []).forEach(v => {
        const at = Date.parse(v.at), t = tab++;
        let from = null;
        if (v.fromUrl) { from = id++; p.pages.push({ id: from, tab: t, url: v.fromUrl, title: v.fromTitle || v.fromUrl, born: at - 90e3, how: 'typed', from: null, via: '', prev: null, status: 'closed' }); }
        p.pages.push({ id: id++, tab: t, url: v.url, title: v.title || v.url, born: at, how: from ? 'link' : (v.how || 'typed'), from, via: v.via || '', prev: from, status: 'closed' });
      });
      p.pages.sort((a, b) => a.born - b.born);
    } catch (e) { /* no extras */ }
    p.visits = new Map();   // address -> { visits, last }
    p.pages.forEach(x => { const k = normUrl(x.url), v = p.visits.get(k) || { visits: 0, last: 0 }; v.visits++; v.last = Math.max(v.last, x.born); p.visits.set(k, v); });
    return p;
  } catch (e) { console.error('no profile loaded:', e.message); return null; }
})();
function normUrl(u) { return String(u).split('#')[0].replace(/^http:/, 'https:').replace(/\/\/www\./, '//').replace(/\/$/, ''); }
const profileKept = (url) => { const k = PROFILE && (PROFILE.kept || []).filter(x => sameUrl(x.url, url)).at(-1); return k ? { id: 'p' + k.id, at: k.at } : null; };
async function traceOf(url) {
  const past = (PROFILE && PROFILE.visits.get(normUrl(url))) || { visits: 0, last: 0 };
  const now = await askHost({ type: 'visits', url });
  return { visits: past.visits + (now.visits || 0), last: Math.max(past.last, now.last || 0), open: !!now.open };
}

async function keepCopy(url, sender, via) {
  let w = null;
  try {
    fs.mkdirSync(keepDir(), { recursive: true });
    let wc = sender, from = '';
    if (!sameUrl(sender.getURL(), url)) {
      from = sender.getTitle();
      w = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false } });
      await w.loadURL(url).catch(() => {});
      await new Promise(r => setTimeout(r, 1200));   // late images and fonts
      wc = w.webContents;
    }
    const title = wc.getTitle() || url, at = Date.now(), d = new Date(at), pad = (n) => String(n).padStart(2, '0');
    const base = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + '.' + pad(d.getMinutes()) + ' ' +
      (String(title).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'page');
    let file = path.join(keepDir(), base + '.mhtml');
    for (let n = 2; fs.existsSync(file); n++) file = path.join(keepDir(), base + ' (' + n + ').mhtml');
    await wc.savePage(file, 'MHTML');
    const list = keptList();
    const k = { id: (list.at(-1) || { id: 0 }).id + 1, url, title, at, file, size: fs.statSync(file).size, from, via: String(via || '').slice(0, 60), note: '' };
    list.push(k); saveKept();
    return { id: k.id, at, title };
  } catch (e) {
    return { error: String(e && e.message || e).slice(0, 120) };
  } finally {
    if (w && !w.isDestroyed()) w.destroy();
  }
}

// the app (app.js) holds the trace; pages ask it through here
const landings = new Map();   // guest webContents id -> where the pointer that opened it came from
const statusOf = new Map();   // guest webContents id -> HTTP status of its latest page
ipcMain.on('dp-landing', (e, wcId, info) => { landings.set(wcId, Object.assign({ at: Date.now() }, info)); });
let hostReq = 0;
const hostWait = new Map();
function askHost(m) {
  if (!win || win.isDestroyed()) return Promise.resolve({});
  const id = ++hostReq;
  win.webContents.send('dp-host-req', Object.assign({ id }, m));
  return new Promise((res) => { hostWait.set(id, res); setTimeout(() => { if (hostWait.delete(id)) res({}); }, 2000); });
}
ipcMain.on('dp-host-res', (e, id, r) => { const f = hostWait.get(id); if (f) { hostWait.delete(id); f(r || {}); } });

// a page that led nowhere: the last copy the Wayback Machine has, your own copy, and the bookmark it came from
ipcMain.handle('gone-info', async (e, url) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return {};
  const b = PROFILE && (PROFILE.bookmarks || []).find(x => sameUrl(x.url, url));
  const archive = await Promise.race([checker().wayback(url).catch(() => ({ none: true })), new Promise(r => setTimeout(() => r({ unsure: true }), 8000))]);
  // how this address was reached before it was gone: every earlier visit, newest first
  const byId = PROFILE ? new Map(PROFILE.pages.map(x => [x.id, x])) : new Map();
  const past = PROFILE ? PROFILE.pages.filter(x => normUrl(x.url) === normUrl(url) && x.status !== 'gone').map(x => {
    const f = x.how === 'link' && x.from ? byId.get(x.from) : null;
    return { born: x.born, how: x.how, via: x.via || '', from: f ? { title: f.title, url: f.url } : null };
  }).reverse() : [];
  return { archive, kept: keptOf(url) || profileKept(url), bookmark: b ? { title: b.title, folder: b.folder, saved: b.saved } : null, past };
});
// the window asks for the profile (bookmarks bar, History, the avatar) and for every kept copy
ipcMain.handle('profile', () => PROFILE ? { persona: PROFILE.persona, bookmarks: PROFILE.bookmarks, pages: PROFILE.pages, events: PROFILE.events } : null);
ipcMain.handle('kept-list', () => [
  ...keptList().filter(k => fs.existsSync(k.file)).map(k => ({ id: k.id, url: k.url, title: k.title, at: k.at, note: k.note || '', where: 'this computer' })),
  ...((PROFILE && PROFILE.kept) || []).map(k => ({ id: 'p' + k.id, url: k.url, title: k.title, at: k.at, note: k.note || '', where: 'Wayback Machine' }))
].sort((a, b) => b.at - a.at));
// Browsing: pages per year, the latest chains of links, when each bookmark stopped pointing. The years from the
// profile plus whatever was opened since the app started (the window sends those along).
const brPagePath = () => path.join(app.getPath('userData'), 'browsing.html');
ipcMain.handle('browsing-page', (e, now) => {
  const keep = (p) => ({ id: p.id, url: String(p.url), title: String(p.title || ''), born: +p.born, how: p.how, from: p.from || null, via: String(p.via || ''), status: p.status, code: p.code || '' });
  const pages = [...((PROFILE && PROFILE.pages) || []).map(keep), ...(Array.isArray(now) ? now : []).map(keep)].sort((a, b) => a.born - b.born);
  const data = { now: Date.now(), pages, bookmarks: (PROFILE && PROFILE.bookmarks) || [] };
  fs.writeFileSync(brPagePath(), fs.readFileSync(path.join(__dirname, 'browsing-page.html'), 'utf8').replace('/*DATA*/null', JSON.stringify(data).replace(/</g, '\\u003c')));
  return pathToFileURL(brPagePath()).href;
});
// All bookmarks, with what became of each, as a page in a tab (like chrome://bookmarks)
const bmPagePath = () => path.join(app.getPath('userData'), 'bookmarks.html');
ipcMain.handle('bookmarks-page', () => {
  if (!PROFILE) return '';
  const data = { checked: PROFILE.made || null, bookmarks: PROFILE.bookmarks || [] };
  fs.writeFileSync(bmPagePath(), fs.readFileSync(path.join(__dirname, 'bookmarks-page.html'), 'utf8').replace('/*DATA*/null', JSON.stringify(data).replace(/</g, '\\u003c')));
  return pathToFileURL(bmPagePath()).href;
});
// My kept copies, as a page in a tab: written fresh each time from the profile's copies and this computer's
const keptPagePath = () => path.join(app.getPath('userData'), 'kept-copies.html');
ipcMain.handle('kept-page', () => {
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
  const dir = PROFILE_FILE ? path.dirname(PROFILE_FILE) : __dirname;
  const items = [
    ...keptList().filter(k => fs.existsSync(k.file)).map(k => ({ url: k.url, title: k.title, at: k.at, note: k.note || '', folder: k.from ? k.from : '',
      state: 'local', shot: '', host: host(k.url), open: pathToFileURL(k.file).href })),
    ...((PROFILE && PROFILE.kept) || []).map(k => {
      const shot = k.shot && fs.existsSync(path.join(dir, k.shot)) ? pathToFileURL(path.join(dir, k.shot)).href : '';
      return { url: k.url, title: k.title, at: k.at, note: k.note || '', folder: k.folder || '', state: k.state || 'alive', shot, host: host(k.url), open: k.archive };
    })
  ].sort((a, b) => b.at - a.at);
  const page = fs.readFileSync(path.join(__dirname, 'kept-page.html'), 'utf8').replace('/*DATA*/null', JSON.stringify({ items }).replace(/</g, '\\u003c'));
  fs.writeFileSync(keptPagePath(), page);
  return pathToFileURL(keptPagePath()).href;
});
ipcMain.handle('open-kept', (e, id) => {
  const k = typeof id === 'string' ? PROFILE && (PROFILE.kept || []).find(x => 'p' + x.id === id) : keptList().find(x => x.id === id);
  if (!k) return;
  if (k.archive) openInTab(k.archive); else if (fs.existsSync(k.file) && win) win.webContents.send('open-kept', pathToFileURL(k.file).href);
});

ipcMain.handle('dp', async (event, m) => {
  if (!m || typeof m !== 'object') return {};
  const url = typeof m.url === 'string' && /^https?:\/\//i.test(m.url) ? m.url : null;
  switch (m.type) {
    case 'check': return url ? Object.assign({}, await hoverCheck(url), { kept: keptOf(url) || profileKept(url), trace: await traceOf(url) }) : { state: 'unsure' };
    case 'keep': return url ? keepCopy(url, event.sender, m.via) : { error: 'not a web page' };
    case 'openKept': {
      if (typeof m.id === 'string' && m.id[0] === 'p') {   // a copy from the profile: it lives in the Wayback Machine
        const k = PROFILE && (PROFILE.kept || []).find(x => 'p' + x.id === m.id);
        if (k && k.archive) { openInTab(k.archive); return {}; }
        return { error: 'no copy' };
      }
      const k = keptList().find(x => x.id === m.id);
      if (!k || !fs.existsSync(k.file)) return { error: 'the file was moved or deleted' };
      if (win && !win.isDestroyed()) win.webContents.send('open-kept', pathToFileURL(k.file).href);
      return {};
    }
    case 'openLibrary': fs.mkdirSync(keepDir(), { recursive: true }); shell.openPath(keepDir()); return {};
    case 'archive': return url ? checker().wayback(url) : { none: true };
    case 'saveCopy': {
      if (!url) return { error: 'refused' };
      const r = await checker().save(url);   // waits while the archive makes the copy; the chip says "saving…"
      if (r.url) { const c = checked.get(url); if (c) c.result.archive = r; }
      return r;
    }
    case 'openArchive': if (url && /^https:\/\/web\.archive\.org\//i.test(url)) openInTab(url); return {};
    case 'arrival': {
      // did a pointer just land on this page? the app said so when the page arrived (see app.js)
      let l = landings.get(event.sender.id);
      if (!l) { await new Promise(r => setTimeout(r, 400)); l = landings.get(event.sender.id); }
      landings.delete(event.sender.id);
      if (!l || Date.now() - l.at > 20000 || !l.from) return {};
      const st = statusOf.get(event.sender.id), code = l.code || (st && st.code >= 400 && st.code !== 429 && st.url === event.sender.getURL() ? st.code : 0);
      return { from: l.from, fromId: l.fromId, via: l.via, fx: l.fx, otherTab: l.otherTab, gone: !!code || !!l.gone, code: code || l.code };
    }
    case 'history': return askHost({ type: 'history', wcId: event.sender.id });
    case 'focusPage': askHost({ type: 'focusPage', id: m.id }); return {};
    case 'openMap': askHost({ type: 'openMap' }); return {};
    default: return {};   // clicks and copies are already traced by preload-guest.js; the cursor chips are the app's own
  }
});

app.on('window-all-closed', () => app.quit());

// ---------- dev only: reload by itself when a file changes (never in --kiosk) ----------
// app.js / index.html / start.html → the window reloads; extension/ hover files → the pages reload with the new code;
// main.js or a preload → the whole app restarts.
if (!kiosk && !app.isPackaged) {
  let t = 0;
  const changed = (file) => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (/^(main\.js|preload-(host|guest)\.js|(profile|extras)\.json)$/.test(file)) { app.relaunch(); app.exit(0); return; }
      if (/-page\.html$/.test(file)) return;   // read fresh each time the page is opened
      if (/^extension\//.test(file)) {
        HOVER_CODE = hoverCode(); DPCheck = null; checked.clear();
        require('electron').webContents.getAllWebContents().filter(w => w.getType() === 'webview').forEach(w => w.reload());
        return;
      }
      if (win && !win.isDestroyed()) win.webContents.reloadIgnoringCache();
    }, 250);
  };
  const watch = (dir, prefix, re) => { try { fs.watch(dir, (ev, f) => { if (f && re.test(f)) changed(prefix + f); }); } catch (e) {} };
  watch(__dirname, '', /^(main\.js|preload-(host|guest)\.js|app\.js|index\.html|start\.html)$/);
  watch(EXT, 'extension/', /^(shared|content|check)\.js$/);
  // a rebuilt profile (node persona/build.mjs) or a changed page template: start again so it is read fresh
  watch(path.join(__dirname, 'persona'), '', /^(profile|extras)\.json$/);
  watch(__dirname, '', /^(kept|bookmarks|browsing)-page\.html$/);
}

module.exports = { getWin: () => win };
