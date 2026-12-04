// Dangle Point — background worker.
// It keeps the trace: every page you land on, which page's link pointed you there, and what you did
// on each page. It answers link checks for the hover chip, and lets tabs nobody looks at fade into a
// grey "Fading" group. Everything is stored in this browser only.
importScripts('shared.js', 'check.js');

const DEFAULTS = {
  hover: true,        // check links when you hover them
  hanging: false,     // hang what you do from the cursor on every page (exhibition mode)
  fade: true,         // put tabs nobody has looked at into a grey "Fading" group
  fadeMin: 30,        // minutes unseen before a tab starts fading
  letGo: false,       // close faded tabs after a while (off unless you turn it on)
  letGoMin: 240,      // minutes unseen before a faded tab is let go
  gonePage: true      // when an address leads nowhere, show the pointer (gone.html) instead of the error
};
const MAX_PAGES = 3000, MAX_EVENTS = 6000, HANG = 12;

// S.pages:  { id, tab, url, title, born, how: link|typed|other|open, from, via, prev, status: open|left|closed|gone, code, faded, fading }
// S.events: { id, born, label, icon, page, pageChip, pointer, via, gone }
// S.tabs:   { [tabId]: { page, seen, faded } }
// S.kept:   { id, url, title, at, from, via, file, dl, size, note }   your own copies, saved as files on this computer
let S = null;
const ready = load();

async function load() {
  const got = await chrome.storage.local.get('state');
  S = got.state || { pages: [], events: [], tabs: {}, next: 1, fadeGroups: {} };
  S.settings = Object.assign({}, DEFAULTS, S.settings);
  S.fadeGroups = S.fadeGroups || {};
  S.kept = S.kept || [];
}
let saveTimer = 0;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (S.pages.length > MAX_PAGES) S.pages.splice(0, S.pages.length - MAX_PAGES);
    if (S.events.length > MAX_EVENTS) S.events.splice(0, S.events.length - MAX_EVENTS);
    chrome.storage.local.set({ state: S });
  }, 250);
}

const byId = (id) => S.pages.find(p => p.id === id) || null;
const shownGone = {};   // tab -> the address whose "nothing at this address" page it was last shown
// "you, today": this day's browsing (or, after a demo profile was loaded, what was browsed since)
const youSince = () => Math.max(new Date().setHours(0, 0, 0, 0), S.youSince || 0);
const tabRec = (tabId) => S.tabs[tabId] || (S.tabs[tabId] = { page: null, seen: Date.now(), faded: false });
const pageOf = (tabId) => { const t = S.tabs[tabId]; return t && t.page ? byId(t.page) : null; };

function newPage(tabId, url, how, from, via, prev) {
  const rec = tabRec(tabId), cur = pageOf(tabId);
  if (cur && cur.status === 'open') cur.status = 'left';
  const p = {
    id: S.next++, tab: tabId, url, title: DP.hostPath(url), born: Date.now(),
    how, from: from || null, via: via || '', prev: prev || null, status: 'open'
  };
  S.pages.push(p);
  rec.page = p.id; rec.seen = Date.now();
  save();
  return p;
}

function addEvent(label, icon, pageId, extra) {
  const e = Object.assign({ id: S.next++, born: Date.now(), label, icon, page: pageId || null }, extra || {});
  S.events.push(e);
  save();
  if (S.settings.hanging) {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([t]) => {
      if (t) chrome.tabs.sendMessage(t.id, { type: 'dangle', event: e }).catch(() => {});
    });
  }
  return e;
}

// ---------- tracing where you go ----------
const lastClick = {};    // tabId -> { href, text, at }   (sent by the page when a link is clicked)
const pendingFrom = {};  // tabId -> { from, via, at }    (a new tab opened by a link in another tab)
const landing = {};     // tabId -> { page, fx }       (a page that just arrived by a link: its pointer lands once)
const lastStatus = {};
const keeping = new Set();  // tabs opened only to make a copy of a link: not part of the trace   // tabId -> { url, code }        (HTTP status of the latest main page response)

chrome.webNavigation.onCreatedNavigationTarget.addListener(async (d) => {
  await ready;
  const src = pageOf(d.sourceTabId), c = lastClick[d.sourceTabId];
  const fresh = c && Date.now() - c.at < 6000;
  pendingFrom[d.tabId] = { from: src && src.id, via: fresh ? c.text : '', fx: fresh ? c.fx : undefined, at: Date.now() };
});

chrome.webRequest.onHeadersReceived.addListener((d) => {
  if (d.frameId === 0 && d.tabId >= 0) lastStatus[d.tabId] = { url: DP.norm(d.url), code: d.statusCode };
}, { urls: ['<all_urls>'], types: ['main_frame'] });

chrome.webNavigation.onCommitted.addListener(async (d) => {
  if (d.frameId !== 0 || !DP.isWeb(d.url) || keeping.has(d.tabId)) return;
  await ready;
  const tq = d.transitionQualifiers || [], tt = d.transitionType, now = Date.now();
  const cur = pageOf(d.tabId);

  // a redirect right after landing is the same visit, not a new page
  if ((tq.includes('server_redirect') || tq.includes('client_redirect')) && cur && now - cur.born < 15000) {
    cur.url = d.url; cur.title = DP.hostPath(d.url); applyStatus(d.tabId, cur); save(); return;
  }
  if (tt === 'reload' && cur && DP.norm(cur.url) === DP.norm(d.url)) { tabRec(d.tabId).seen = now; return; }
  if (tq.includes('forward_back')) {
    // Back / Forward follows a pointer the tab already holds: the old page comes back
    const old = S.pages.slice().reverse().find(p => p.tab === d.tabId && DP.norm(p.url) === DP.norm(d.url));
    if (old) {
      if (cur && cur.status === 'open') cur.status = 'left';
      old.status = 'open'; tabRec(d.tabId).page = old.id;
      addEvent('went back to ' + DP.short(old.title, 18), 'undo', old.id);
      return;
    }
  }

  const pend = pendingFrom[d.tabId]; delete pendingFrom[d.tabId];
  const click = lastClick[d.tabId]; delete lastClick[d.tabId];
  const clickText = click && now - click.at < 10000 ? click.text : '';
  let p;
  if (pend && now - pend.at < 30000) { p = newPage(d.tabId, d.url, 'link', pend.from, pend.via); landing[d.tabId] = { page: p.id, fx: pend.fx }; }
  else if (tt === 'link' || tt === 'form_submit') { p = newPage(d.tabId, d.url, 'link', cur && cur.id, clickText); landing[d.tabId] = { page: p.id, fx: clickText ? click.fx : undefined }; }
  else if (tt === 'typed' || tt === 'generated' || tt === 'keyword' || tq.includes('from_address_bar')) p = newPage(d.tabId, d.url, 'typed');
  else p = newPage(d.tabId, d.url, 'other', null, '', cur && cur.id);
  applyStatus(d.tabId, p);
  addEvent((p.status === 'gone' ? 'gone: ' : 'visited ') + DP.short(DP.hostPath(d.url), 26), p.status === 'gone' ? 'zero' : 'open', p.id,
    { pageChip: true, pointer: p.how === 'link', via: p.via, gone: p.status === 'gone' });
});

function applyStatus(tabId, p) {
  const s = lastStatus[tabId];
  if (s && s.url === DP.norm(p.url) && s.code >= 400) { p.status = 'gone'; p.code = s.code; }
}

chrome.webNavigation.onErrorOccurred.addListener(async (d) => {
  if (d.frameId !== 0 || !DP.isWeb(d.url) || keeping.has(d.tabId) || /ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/.test(d.error)) return;
  await ready;
  // the address led nowhere: a pointer with nothing at its end
  let p = pageOf(d.tabId);
  if (!p || DP.norm(p.url) !== DP.norm(d.url)) {
    const pend = pendingFrom[d.tabId]; delete pendingFrom[d.tabId];
    const cur = pageOf(d.tabId), click = lastClick[d.tabId]; delete lastClick[d.tabId];
    p = pend ? newPage(d.tabId, d.url, 'link', pend.from, pend.via)
      : click ? newPage(d.tabId, d.url, 'link', cur && cur.id, click.text)
      : newPage(d.tabId, d.url, 'typed');
  }
  p.status = 'gone'; p.code = d.error.replace(/^net::ERR_/, '').toLowerCase().replace(/_/g, ' ');
  addEvent('gone: ' + DP.short(DP.hostPath(d.url), 24), 'zero', p.id, { pageChip: true, pointer: p.how === 'link', via: p.via, gone: true });
  // instead of Chrome's error page, the pointer itself (once: coming Back to this address leaves Chrome's page alone)
  const last = shownGone[d.tabId];
  if (S.settings.gonePage !== false && !(last && last.url === DP.norm(d.url) && Date.now() - last.at < 60000)) {
    shownGone[d.tabId] = { url: DP.norm(d.url), at: Date.now() };
    chrome.tabs.update(d.tabId, { url: chrome.runtime.getURL('gone.html?id=' + p.id) }).catch(() => {});
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (!info.title || keeping.has(tabId)) return;
  await ready;
  const p = pageOf(tabId);
  if (p && DP.norm(p.url) === DP.norm(tab.url) && info.title !== tab.url) { p.title = info.title; save(); }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  await ready;
  const rec = tabRec(tabId), p = pageOf(tabId);
  rec.seen = Date.now();
  if (rec.faded) { await bringBack(tabId); }
  else if (p) addEvent('looked at ' + DP.short(p.title, 18), 'look', p.id);
  save();
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if (keeping.has(tabId)) return;
  await ready;
  const rec = S.tabs[tabId], p = pageOf(tabId);
  if (p) addEvent((rec && rec.forgot ? 'forgot ' : 'closed ') + DP.short(p.title, 18), 'del', p.id);
  S.pages.forEach(q => {
    if (q.tab !== tabId || q.status === 'gone') return;
    q.status = 'closed'; q.fading = false;
    if (rec && rec.forgot) q.faded = true;
  });
  delete S.tabs[tabId];
  save();
});

chrome.tabs.onReplaced.addListener(async (added, removed) => {
  await ready;
  if (S.tabs[removed]) { S.tabs[added] = S.tabs[removed]; delete S.tabs[removed]; }
  S.pages.forEach(p => { if (p.tab === removed) p.tab = added; });
  save();
});

// ---------- forgetting: tabs nobody looks at fade into a grey group ----------
chrome.alarms.create('fade', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(async (a) => { if (a.name === 'fade') { await ready; fadeTick(); } });

async function fadeGroup(windowId) {
  const gid = S.fadeGroups[windowId];
  if (gid === undefined) return null;
  try { const g = await chrome.tabGroups.get(gid); return g.windowId === windowId ? gid : null; } catch (e) { return null; }
}
async function fadeTick() {
  if (!S.settings.fade && !S.settings.letGo) return;
  const now = Date.now(), all = await chrome.tabs.query({});
  const fadeMs = S.settings.fadeMin * 60000, letGoMs = S.settings.letGoMin * 60000;
  const toFade = {};
  for (const t of all) {
    if (keeping.has(t.id)) continue;
    const rec = tabRec(t.id);
    if (t.active) { rec.seen = now; continue; }
    if (t.pinned || t.audible) continue;
    const age = now - rec.seen, mine = await fadeGroup(t.windowId);
    if (S.settings.fade && !rec.faded && age > fadeMs && t.groupId === -1) (toFade[t.windowId] = toFade[t.windowId] || []).push(t);
    if (S.settings.letGo && age > letGoMs && (rec.faded || !S.settings.fade) && (t.groupId === -1 || t.groupId === mine)) {
      rec.forgot = true;
      chrome.tabs.remove(t.id).catch(() => {});
    }
  }
  for (const [win, list] of Object.entries(toFade)) {
    const ids = list.map(t => t.id);
    let gid = await fadeGroup(+win);
    try {
      if (gid !== null) await chrome.tabs.group({ groupId: gid, tabIds: ids });
      else {
        gid = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId: +win } });
        await chrome.tabGroups.update(gid, { title: 'Fading', color: 'grey', collapsed: true });
        S.fadeGroups[win] = gid;
      }
      list.forEach(t => {
        const rec = tabRec(t.id), p = pageOf(t.id);
        rec.faded = true;
        if (p) { p.fading = true; addEvent('let ' + DP.short(p.title, 16) + ' fade', 'zero', p.id); }
      });
    } catch (e) { /* the window may have closed */ }
  }
  save();
}
async function bringBack(tabId) {
  const rec = tabRec(tabId), p = pageOf(tabId);
  rec.faded = false; rec.seen = Date.now();
  try {
    const t = await chrome.tabs.get(tabId);
    if (t.groupId !== -1 && t.groupId === await fadeGroup(t.windowId)) await chrome.tabs.ungroup(tabId);
  } catch (e) { /* gone already */ }
  if (p) { p.fading = false; addEvent('brought back ' + DP.short(p.title, 16), 'undo', p.id); }
}

// ---------- link checks for the hover chip ----------
const cache = new Map();   // address -> { at, result }
const KEEP_MS = 6 * 3600e3;
async function check(url) {
  const key = DP.norm(url);
  let c = cache.get(key);
  if (!c || Date.now() - c.at > KEEP_MS) {
    const r = await DPCheck.check(url);
    // only a link that no longer leads anywhere sends its address to the Wayback Machine on its own
    if (r.state === 'dead' || (r.state === 'moved' && r.toFront)) r.archive = await DPCheck.wayback(url);
    c = { at: Date.now(), result: r };
    cache.set(key, c);
    if (cache.size > 800) cache.delete(cache.keys().next().value);
  }
  return Object.assign({}, c.result, { trace: traceOf(key), kept: keptOf(url) });
}
function traceOf(key) {
  const mine = S.pages.filter(p => DP.norm(p.url) === key);
  if (!mine.length) return { visits: 0 };
  const last = mine[mine.length - 1];
  const open = mine.find(p => p.status === 'open' || p.status === 'left');
  return { visits: mine.length, last: last.born, open: !!(open && S.tabs[open.tab]), fading: mine.some(p => p.fading && p.status !== 'closed') };
}

// ---------- messages from pages, the side panel and the map ----------
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  handle(m, sender).then(reply, (e) => reply({ error: String(e && e.message || e) }));
  return true;
});
async function handle(m, sender) {
  await ready;
  const tabId = sender.tab && sender.tab.id;
  switch (m.type) {
    case 'click':
      if (tabId !== undefined) lastClick[tabId] = { href: m.href, text: DP.short(m.text, 60), fx: Number(m.fx) || undefined, at: Date.now() };
      return {};
    case 'copy': {
      const p = pageOf(tabId);
      addEvent('copied “' + DP.short(m.text, 16) + '”', 'copy', p && p.id);
      return {};
    }
    case 'check':
      if (!S.settings.hover) return { off: true };
      return check(m.url);
    case 'archive':
      return DPCheck.wayback(m.url);
    case 'saveCopy': {
      // Save Page Now, in the background; the hover chip shows "saving…" until the copy exists
      const r = await DPCheck.save(m.url);
      if (r.url) {
        const p = pageOf(tabId);
        addEvent('saved a copy of ' + DP.short(DP.hostPath(m.url), 16), 'copy', p && p.id);
        const c = cache.get(DP.norm(m.url));
        if (c) c.result.archive = r;
      }
      return r;
    }
    case 'openArchive':
      chrome.tabs.create({ url: m.url, index: sender.tab ? sender.tab.index + 1 : undefined });
      return {};
    case 'recent':
      return { hanging: S.settings.hanging, events: S.events.slice(-HANG) };
    case 'settings':
      Object.assign(S.settings, m.patch || {});
      save();
      if ('hanging' in (m.patch || {})) {
        const all = await chrome.tabs.query({});
        all.forEach(t => chrome.tabs.sendMessage(t.id, { type: 'hanging', on: S.settings.hanging, events: S.events.slice(-HANG) }).catch(() => {}));
      }
      if ('fade' in (m.patch || {}) || 'fadeMin' in (m.patch || {})) fadeTick();
      return S.settings;
    case 'focusPage': return focusPage(m.id);
    case 'keep': return keepCopy(m.url, tabId, m.via);
    case 'openKept': return openKept(m.id);
    case 'showKept': { const k = S.kept.find(x => x.id === m.id); if (k && k.dl) chrome.downloads.show(k.dl); return {}; }
    case 'noteKept': { const k = S.kept.find(x => x.id === m.id); if (k) { k.note = String(m.note || '').slice(0, 4000); save(); } return {}; }
    case 'publishKept': { const k = S.kept.find(x => x.id === m.id); if (k) { k.publish = !!m.on; save(); } return {}; }
    case 'exportSite': return exportSite();
    case 'loadProfile': {
      S.youSince = Date.now();   // what is browsed from now on is "you, today"; the profile's years come before
      // someone's years of browsing (persona/trace.json), moved in time so their last session ends just now
      const d = m.data || {};
      if (!Array.isArray(d.pages) || !Array.isArray(d.events)) return { error: 'That file is not a Dangle Point profile.' };
      const last = Math.max(...d.pages.map(p => p.born), ...d.events.map(e => e.born));
      const shift = Date.now() - 5 * 60000 - last;
      S.pages = d.pages.map(p => Object.assign({}, p, { born: p.born + shift, status: p.status === 'open' || p.status === 'left' ? 'closed' : p.status }));
      S.events = d.events.map(e => Object.assign({}, e, { born: e.born + shift }));
      S.next = Math.max(0, ...S.pages.map(p => p.id), ...S.events.map(e => e.id)) + 1;
      S.tabs = {};
      S.kept = (d.kept || []).map((k, n) => Object.assign({ file: '', note: '' }, k, { id: n + 1, at: k.at + shift }));
      await seedOpenTabs();
      save();
      return { pages: S.pages.length, kept: S.kept.length };
    }
    case 'forgetKept': { S.kept = S.kept.filter(x => x.id !== m.id); save(); return {}; }
    case 'openLibrary':
      chrome.tabs.create({ url: chrome.runtime.getURL('kept.html'), index: sender.tab ? sender.tab.index + 1 : undefined });
      return {};
    case 'openMap':
      chrome.tabs.create({ url: chrome.runtime.getURL('history.html'), index: sender.tab ? sender.tab.index + 1 : undefined });
      return {};
    case 'history': {
      // everything done, newest page first; each page says where it came from and what was done on it
      const since = Date.now() - 2 * 86400e3;
      const pages = S.pages.filter(p => p.born > since || p.status === 'open').slice(-60).reverse();
      const here = pageOf(tabId);
      return { here: here && here.id, pages: pages.map(p => {
        const from = p.from && byId(p.from);
        return { id: p.id, title: p.title, url: p.url, born: p.born, how: p.how, via: p.via, status: p.status, code: p.code,
          from: from ? from.title : '', events: S.events.filter(e => e.page === p.id && !e.pageChip).map(e => ({ label: e.label, born: e.born, gone: !!e.gone })) };
      }) };
    }
    case 'arrival': {
      // the page asks, once, whether a pointer just landed on it; a reload or a later visit gets nothing
      const l = tabId !== undefined && landing[tabId]; delete landing[tabId];
      const p = l && byId(l.page);
      if (!p || Date.now() - p.born > 20000 || pageOf(tabId) !== p) return {};
      const from = p.from && byId(p.from);
      if (!from) return {};
      return { from: from.title, fromId: from.id, via: p.via, fx: l.fx, gone: p.status === 'gone', code: p.code, otherTab: from.tab !== p.tab };
    }
    // ----- History, all of it (history.html hosts the browser's List, Web and Page views) -----
    case 'wallData': {
      // what was done on each page (not the visit itself: the page's card already says that)
      const keepEv = (e) => !e.pageChip && !/^(visited|looked at|came home|went back|went forward|switched to) /.test(e.label);
      const evOf = new Map();
      S.events.forEach(e => { if (e.page && keepEv(e)) { const a = evOf.get(e.page) || []; a.push({ born: e.born, label: e.label }); evOf.set(e.page, a); } });
      const you = youSince();
      const idOf = (p) => (p.born >= you ? 's' : 'p') + p.id;
      return { visits: S.pages.filter(p => DP.isWeb(p.url)).map(p => {
        const f = p.from && byId(p.from);
        return { id: idOf(p), tab: (p.born >= you ? 's' : 'p') + p.tab, url: p.url, title: p.title, born: p.born, how: p.how,
          from: f ? idOf(f) : null, via: p.via || '', status: p.status, code: p.code || '', evs: evOf.get(p.id) || [] };
      }) };
    }
    case 'browsingData': {
      const pages = S.pages.filter(p => DP.isWeb(p.url)).map(p => ({ id: p.id, url: p.url, title: p.title || '', born: p.born, how: p.how, from: p.from || null, via: p.via || '', status: p.status, code: p.code || '' }));
      return { now: Date.now(), pages, bookmarks: [] };
    }
    // ----- nothing at this address (gone.html) -----
    case 'goneInfo': {
      const p = byId(Number(m.id)); if (!p) return {};
      const f = p.from && byId(p.from), prev = p.prev && byId(p.prev);
      const past = S.pages.filter(x => x.id !== p.id && DP.norm(x.url) === DP.norm(p.url) && x.status !== 'gone').map(x => {
        const xf = x.how === 'link' && x.from ? byId(x.from) : null;
        return { born: x.born, how: x.how, via: x.via || '', from: xf ? { title: xf.title, url: xf.url } : null };
      }).reverse();
      const k = S.kept.filter(x => DP.norm(x.url) === DP.norm(p.url)).at(-1);
      const archive = await Promise.race([DPCheck.wayback(p.url).catch(() => ({ none: true })), new Promise(r => setTimeout(() => r({ unsure: true }), 8000))]);
      return { url: p.url, how: p.how, code: p.code || '', from: f ? f.title || DP.hostPath(f.url) : prev ? prev.title || DP.hostPath(prev.url) : '',
        past, kept: k ? { id: k.id, at: k.at } : null, archive };
    }
    case 'isGone': {
      // a page asks whether its server said nothing is here (404 and the like): then the pointer is laid over it
      const p = tabId !== undefined && pageOf(tabId);
      return p && p.status === 'gone' && S.settings.gonePage !== false && DP.norm(p.url) === DP.norm(sender.url || '') ? { id: p.id } : {};
    }
    case 'openUrl': chrome.tabs.update(tabId, { url: m.url }).catch(() => {}); return {};
    case 'openHistory':
      chrome.tabs.create({ url: chrome.runtime.getURL('history.html' + (m.view ? '?view=' + m.view : '')) });
      return {};
    case 'clear':
      S.pages = []; S.events = []; S.tabs = {};
      await seedOpenTabs();
      save();
      return {};
  }
  return {};
}
async function focusPage(id) {
  const p = byId(id);
  if (!p) return {};
  if (p.status === 'open' && S.tabs[p.tab]) {
    try {
      const t = await chrome.tabs.update(p.tab, { active: true });
      await chrome.windows.update(t.windowId, { focused: true });
      return {};
    } catch (e) { /* the tab is gone after all */ }
  }
  // follow the old pointer again; if the page is gone, go to the archive's latest copy instead
  const url = p.status === 'gone' ? 'https://web.archive.org/web/2/' + p.url : p.url;
  const t = await chrome.tabs.create({ url });
  pendingFrom[t.id] = { from: p.from, via: p.via, at: Date.now() };
  return {};
}

// ---------- start ----------
async function seedOpenTabs() {
  // tabs that were already open before Dangle Point started have no history: each is its own root
  const all = await chrome.tabs.query({});
  for (const t of all) {
    if (!DP.isWeb(t.url) || pageOf(t.id) || keeping.has(t.id)) continue;
    const p = newPage(t.id, t.url, 'open');
    p.title = t.title || p.title;
  }
}
chrome.runtime.onInstalled.addListener(async (d) => {
  await ready;
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  await seedOpenTabs();
  save();
  if (d.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('about.html') });
});
chrome.runtime.onStartup.addListener(async () => {
  await ready;
  // a new browser session: old tab numbers mean nothing now
  S.pages.forEach(p => { if (p.status === 'open' || p.status === 'left') p.status = 'closed'; p.fading = false; });
  S.tabs = {}; S.fadeGroups = {};
  await seedOpenTabs();
  save();
});
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

// ---------- dev only: reload by itself when a file changes ----------
// Only when loaded unpacked from a folder ("Load unpacked"); an installed copy never does this.
// Every second it re-reads its own files; when one differs, the extension reloads and the tab you were
// looking at is refreshed, so the hover chip picks up the new code too.
const DEV_FILES = ['manifest.json', 'background.js', 'shared.js', 'check.js', 'content.js', 'pages.css', 'panel.html', 'panel.js', 'panel.css',
  'history.html', 'history.js', 'gone.html', 'gone.js', 'gone.css', 'about.html', 'kept.html', 'kept.js'];
chrome.management.getSelf((me) => {
  if (!me || me.installType !== 'development') return;
  let last = null;
  setInterval(async () => {
    chrome.runtime.getPlatformInfo(() => {});   // an API call keeps the worker awake while watching
    try {
      const texts = await Promise.all(DEV_FILES.map(f => fetch(chrome.runtime.getURL(f), { cache: 'no-store' }).then(r => r.text())));
      let h = 5381;
      for (const t of texts) for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
      const sig = String(h);
      if (last && sig !== last) chrome.runtime.reload();
      last = sig;
    } catch (e) { /* a file mid-save: try again next second */ }
  }, 1000);
});
chrome.runtime.onInstalled.addListener(async (d) => {
  if (d.reason !== 'update') return;
  const me = await chrome.management.getSelf();
  if (me.installType !== 'development') return;
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (t && /^https?:/i.test(t.url || '')) chrome.tabs.reload(t.id);
});

// ---------- right click: the Dangle-Point Map, as a list ----------
function makeMenu() {
  const web = ['http://*/*', 'https://*/*'];
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'dp-history', title: 'Dangle Point: History, all of it', contexts: ['all'], documentUrlPatterns: web });
    chrome.contextMenus.create({ id: 'dp-keep-page', title: 'Dangle Point: keep a copy of this page', contexts: ['page', 'selection', 'image'], documentUrlPatterns: web });
    chrome.contextMenus.create({ id: 'dp-keep-link', title: 'Dangle Point: keep a copy of this link', contexts: ['link'], targetUrlPatterns: web, documentUrlPatterns: web });
    chrome.contextMenus.create({ id: 'dp-library', title: 'Dangle Point: my Wayback Machine', contexts: ['all'], documentUrlPatterns: web });
  });
}
chrome.runtime.onInstalled.addListener(makeMenu);
chrome.runtime.onStartup.addListener(makeMenu);
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || tab.id < 0) return;
  if (info.menuItemId === 'dp-history') chrome.tabs.create({ url: chrome.runtime.getURL('history.html'), index: tab.index + 1 });
  else if (info.menuItemId === 'dp-keep-page') keepCopy(tab.url, tab.id).then(r => chrome.tabs.sendMessage(tab.id, { type: 'kept', r, url: tab.url }).catch(() => {}));
  else if (info.menuItemId === 'dp-keep-link') keepCopy(info.linkUrl, tab.id, info.selectionText || '').then(r => chrome.tabs.sendMessage(tab.id, { type: 'kept', r, url: info.linkUrl }).catch(() => {}));
  else if (info.menuItemId === 'dp-library') chrome.tabs.create({ url: chrome.runtime.getURL('kept.html'), index: tab.index + 1 });
});

// ---------- Keep: your own copy of a page, as a file on this computer ----------
// Wayback copies are public and made by the archive's own visit. These are private and made by your browser,
// so a page you're logged in to is kept as you see it. Each is one .mhtml file (text, images and styles together)
// in Downloads/Dangle Point/, and the list remembers where you were when you kept it.
const keptOf = (url) => {
  const k = S.kept.filter(x => DP.norm(x.url) === DP.norm(url) && (x.file || x.archive)).at(-1);
  return k ? { id: k.id, at: k.at } : null;
};
const fileName = (title, at) => {
  const d = new Date(at), pad = (n) => String(n).padStart(2, '0');
  const stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + '.' + pad(d.getMinutes());
  const clean = String(title || 'page').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'page';
  return 'Dangle Point/' + stamp + ' ' + clean + '.mhtml';
};
async function blobToDataUrl(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return 'data:multipart/related;base64,' + btoa(bin);
}
const waitLoaded = (tabId, ms) => new Promise((res) => {
  const done = (ok) => { clearTimeout(t); chrome.tabs.onUpdated.removeListener(on); res(ok); };
  const on = (id, info) => { if (id === tabId && info.status === 'complete') done(true); };
  const t = setTimeout(() => done(false), ms);
  chrome.tabs.onUpdated.addListener(on);
  chrome.tabs.get(tabId).then(tb => { if (tb.status === 'complete' && tb.url !== 'about:blank') done(true); }, () => done(false));
});
async function capture(tabId) {
  const blob = await chrome.pageCapture.saveAsMHTML({ tabId });
  if (!blob) throw new Error('nothing captured');
  return blob;
}
async function keepCopy(url, fromTab, viaText) {
  if (!DP.isWeb(url)) return { error: 'not a web page' };
  const here = fromTab !== undefined ? pageOf(fromTab) : null;
  // the page itself, if it's the one you're on; otherwise open the link quietly in a tab of its own, copy it, close it
  let tabId = null, opened = false, title = '';
  try {
    if (fromTab !== undefined && here && DP.norm(here.url) === DP.norm(url)) tabId = fromTab;
    else {
      const src = fromTab !== undefined ? await chrome.tabs.get(fromTab).catch(() => null) : null;
      const t = await chrome.tabs.create({ url: 'about:blank', active: false, index: src ? src.index + 1 : undefined, windowId: src ? src.windowId : undefined });
      keeping.add(t.id); opened = true; tabId = t.id;
      await chrome.tabs.update(t.id, { url });
      await waitLoaded(t.id, 30000);
      await new Promise(r => setTimeout(r, 1200));   // late images and fonts
    }
    const tab = await chrome.tabs.get(tabId);
    title = tab.title || DP.hostPath(url);
    const blob = await capture(tabId);
    const at = Date.now();
    const dl = await chrome.downloads.download({ url: await blobToDataUrl(blob), filename: fileName(title, at), conflictAction: 'uniquify', saveAs: false });
    const k = { id: (S.kept.at(-1) || { id: 0 }).id + 1, url, title, at, size: blob.size, dl, file: '',
      from: here && DP.norm(here.url) !== DP.norm(url) ? here.title : (here && here.from && byId(here.from) ? byId(here.from).title : ''),
      via: here && DP.norm(here.url) !== DP.norm(url) ? DP.short(viaText || '', 60) : (here ? here.via : ''), note: '' };
    S.kept.push(k);
    const [item] = await chrome.downloads.search({ id: dl });
    if (item) k.file = item.filename;
    addEvent('kept a copy of ' + DP.short(title, 18), 'copy', here && here.id);
    save();
    return { id: k.id, at: k.at, title };
  } catch (e) {
    return { error: String(e && e.message || e).slice(0, 120) };
  } finally {
    if (opened && tabId !== null) { chrome.tabs.remove(tabId).catch(() => {}); setTimeout(() => keeping.delete(tabId), 2000); }
  }
}
chrome.downloads.onChanged.addListener(async (d) => {
  if (!d.filename && !d.state) return;
  await ready;
  const k = S.kept.find(x => x.dl === d.id);
  if (!k) return;
  if (d.filename) k.file = d.filename.current;
  if (d.state && d.state.current === 'interrupted') k.failed = true;
  save();
});
async function openKept(id) {
  const k = S.kept.find(x => x.id === id);
  if (!k) return { error: 'gone' };
  if (!k.file && k.archive) { await chrome.tabs.create({ url: k.archive }); return {}; }
  if (!k.file) { const [it] = await chrome.downloads.search({ id: k.dl }); if (it) k.file = it.filename; }
  if (!k.file) return { error: 'file not found' };
  const [it] = await chrome.downloads.search({ id: k.dl });
  if (it && it.exists === false) return { error: 'the file was moved or deleted' };
  await chrome.tabs.create({ url: 'file://' + encodeURI(k.file) });
  return {};
}

// ---------- the research archive website: only the copies you chose to publish ----------
// Writes Downloads/Dangle Point/archive.json. site/build.mjs (in the Dangle Point project) reads it, takes a
// full-page picture of each kept file, and builds the website. Nothing else of the trace goes into it.
async function exportSite() {
  const pub = S.kept.filter(k => k.publish && k.file);
  if (!pub.length) return { error: 'Nothing is marked “Publish” yet.' };
  const data = { made: Date.now(), copies: pub.map(k => ({ id: k.id, url: k.url, title: k.title, at: k.at, from: k.from || '', via: k.via || '', note: k.note || '', file: k.file })) };
  const json = JSON.stringify(data, null, 1);
  const url = 'data:application/json;base64,' + btoa(unescape(encodeURIComponent(json)));
  await chrome.downloads.download({ url, filename: 'Dangle Point/archive.json', conflictAction: 'overwrite', saveAs: false });
  return { n: pub.length };
}
