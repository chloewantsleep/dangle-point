(() => {
'use strict';
const host = window.host;
// What you did used to hang on the cursor all the time; now it stays out of sight until you ask for it
// (right click → Show History). "Hang Things on the Cursor" in the same menu brings the old way back.
let hangOn = false;
const $ = (id) => document.getElementById(id);

// ---------- helpers ----------
const short = (s, n = 20) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const START = host.startUrl;
const isStart = (u) => !!u && u.split('#')[0].split('?')[0] === START;
function hostPath(u) {
  if (/^file:.*\/kept-copies\.html/.test(String(u))) return 'Wayback Machine';   // pages main.js writes
  if (/^file:.*\/bookmarks\.html/.test(String(u))) return 'all bookmarks';
  if (/^file:.*\/browsing\.html/.test(String(u))) return 'browsing';
  try {
    const x = new URL(u);
    let p = x.pathname === '/' ? '' : x.pathname;
    try { p = decodeURIComponent(p); } catch (e) { /* keep raw */ }
    return x.hostname.replace(/^www\./, '') + p;
  } catch (e) { return String(u); }
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const safe = (fn) => { try { return fn(); } catch (e) { return false; } };
const hueOf = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; };
const EXPAND_SVG = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7 1.5h3.5V5M5 10.5H1.5V7M10.5 1.5L6.8 5.2M1.5 10.5l3.7-3.7"/></svg>';
const COLLAPSE_SVG = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 5H7V1.5M1.5 7H5v3.5M7 5l3.5-3.5M5 7l-3.5 3.5"/></svg>';
const XSVG = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 2l8 8M10 2l-8 8"/></svg>';
const PLUS = '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M7 2v10M2 7h10"/></svg>';

// each kind of interaction has its own hue, used on the hanging chip and in the list
const HUE = { open: 152, click: 216, look: 268, copy: 32, del: 352, paste: 188, undo: 44, zero: 215 };

// ---------- palette for the canvas (read from CSS so dark mode follows) ----------
const P = {};
function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  ['ink', 'muted', 'line', 'active', 'accent', 'on-accent', 'page', 'gone', 'yarn', 'yarn-dark', 'fuzz'].forEach(k => { P[k] = cs.getPropertyValue('--' + k).trim(); });
}
readPalette();
if (window.matchMedia) {
  const mq = matchMedia('(prefers-color-scheme: dark)');
  if (mq.addEventListener) mq.addEventListener('change', readPalette);
}

// ---------- canvas overlay: everything hanging from the pointer ----------
const cv = $('stage'), ctx = cv.getContext('2d');
let W = 0, H = 0, dpr = 1;
function resize() {
  W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = W * dpr; cv.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize); resize();

const FONT = '500 12.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, "PingFang SC", sans-serif';
const FONT_S = '500 10.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, "PingFang SC", sans-serif';
const TOP = 5;       // thread length above an ordinary chip
const PTR_TOP = 30;  // a chip reached through a link hangs on a longer arrow, with the link's words on it
const ptr = { x: W / 2, y: H / 2, inside: false };
const items = [];          // things physically hanging (or falling)
let history = [];          // every interaction, hanging or not
let ripple = null, lastActive = performance.now();
const MAX_HANG = 36;
const FULL = 4;            // only the newest few chips hang at full size; older ones shrink to beads on the string
let lastMove = performance.now(), fold = 0;   // fold: 0 hanging open, 1 gathered up while the cursor rests
const touch = () => { lastActive = performance.now(); };

function depth(it) { let d = 0; while (it.parent) { it = it.parent; d++; } return d; }
function related(a, b) {
  for (let p = a.parent; p; p = p.parent) if (p === b) return true;
  for (let p = b.parent; p; p = p.parent) if (p === a) return true;
  return false;
}
function kids(p) { return items.filter(i => i.attached && i.parent === p).length; }
const attached = () => items.filter(i => i.attached);
const live = () => items.filter(i => i.attached && !i.listing);
function anchorOf(p) {
  if (!p) return { x: ptr.x + 5, y: ptr.y + 17 };   // just under the arrow's tail
  return { x: p.x, y: p.y + p.ch / 2 - 2 };
}
function place(it) {
  let parent = null;
  const pref = it.pref; delete it.pref;
  if (pref && pref.attached && !pref.listing && kids(pref) < 2) parent = pref;   // a followed link hangs from the page it came from
  else {
    const cands = [null, ...live()].filter(p => kids(p) < 2);
    cands.sort((a, b) => (a ? depth(a) + 1 : 0) - (b ? depth(b) + 1 : 0) + (Math.random() - .5) * 1.2);
    parent = cands[0] || null;
  }
  const a = anchorOf(parent);
  Object.assign(it, {
    born: Date.now(), listing: false, parent, ax: (Math.random() * 2 - 1) * (parent ? parent.w * .32 : 10),
    attached: true, struck: false, bead: false, cw: it.w, ch: it.h,
    x: a.x, y: a.y + it.h / 2, px: a.x + (Math.random() - .5) * 6, py: a.y + it.h / 2 - 4
  });
  items.push(it);
  return it;
}
function drop(it) {
  it.attached = false;
  if (it.entry) it.entry.fallen = true;
  for (const k of items) {
    if (k.attached && k.parent === it) { k.parent = it.parent; k.ax = (Math.random() * 2 - 1) * (it.parent ? it.parent.w * .3 : 10); }
  }
}
function stick(label, icon, weight, o = {}) {
  touch(); lastMove = performance.now();
  ctx.font = FONT;
  const top = o.pointer ? PTR_TOP : TOP;
  const it = place({
    kind: 'tag', label, icon, weight, w: Math.ceil(ctx.measureText(label).width) + 34, h: top + 25, top,
    pointer: !!o.pointer, via: o.via || '', gone: !!o.gone, pref: o.parent || null
  });
  const at = activeTab();
  const h = { born: it.born, label, icon, weight, item: it, fallen: false, struck: false, page: (at && at.page) || null };
  it.entry = h;
  history.push(h);
  mapChanged();
  while (live().length > MAX_HANG) {          // the oldest leaf lets go once too much is hanging
    const leaves = live().filter(i => kids(i) === 0).sort((a, b) => (a.pointer - b.pointer) || (a.born - b.born));
    if (!leaves.length) break;
    drop(leaves[0]);
  }
  return it;
}

// ---------- tabs and pages ----------
const viewsEl = $('views'), tabbar = $('tabbar'), addr = $('addr');
const backBtn = $('back'), fwdBtn = $('fwd'), reloadBtn = $('reload');
let tabs = [], activeId = null, nextId = 1;
const activeTab = () => tabs.find(t => t.id === activeId) || null;

// ---------- pages and the pointers between them ----------
// Every page a tab lands on is one record. `from` is the page whose link pointed here.
// status: open (on screen) · left (navigated away, still behind Back) · closed (its tab was closed) · gone (the address led nowhere)
let pages = [], nextPage = 1;
function newPage(t, url, how, from, via, status) {
  if (t.page && t.page.status === 'open') t.page.status = 'left';
  const p = {
    id: nextPage++, tab: t.id, url, title: isStart(url) ? 'New Tab' : hostPath(url), born: Date.now(),
    how, from: from || null, via: via || '', status: status || 'open', chip: null,
    preset: !!(t.preset && !t.page),   // the page a default tab opens on: the browser's doing, not the visitor's
    prev: t.page || null   // the page this tab showed before, for navigations the page made on its own
  };
  pages.push(p);
  t.page = p;
  history.forEach(h => { if (!h.page) h.page = p; });
  pagesChanged();
  return p;
}
const dangling = (p) => p.status === 'closed' || p.status === 'gone';
function takePending(t, keepFlight) {
  const p = t.pending;
  t.pending = null;
  if (p && p.timer) clearTimeout(p.timer);
  if (p && p.flight && !keepFlight && !p.flight.end) p.flight.end = performance.now();   // went nowhere: let it fade
  return p && Date.now() - p.at < 20000 ? p : null;
}

function openTab(u, opts = {}) {
  const t = { id: nextId++, url: u, title: 'New Tab', ready: false, loading: false, page: null, pending: null, typed: false, histMove: false, seen: Date.now(), fade: 0 };
  if (opts.pending) t.pending = Object.assign({ at: Date.now(), started: true }, opts.pending);
  const wv = document.createElement('webview');
  wv.className = 'view';
  wv.setAttribute('partition', 'exhibit');
  wv.setAttribute('src', u);
  t.wv = wv;
  viewsEl.appendChild(wv);
  // like Chrome: a tab opened from a page goes right after that page's tab (after any it already opened);
  // ⌘T and the + button put it at the end
  const op = opts.opener && tabs.indexOf(opts.opener);
  if (op != null && op >= 0) {
    let at = op + 1;
    while (at < tabs.length && tabs[at].openerId === opts.opener.id) at++;
    t.openerId = opts.opener.id;
    tabs.splice(at, 0, t);
  } else tabs.push(t);
  wire(t);
  if (opts.background) { renderTabs(); }
  else { const was = activeId; switchTab(t.id, true); if (opts.opener) t.returnTo = was; }
  if (!opts.silent) stick(opts.label || 'opened a tab', 'open', 1);
  return t;
}
// Go somewhere in the tab you are in, like following a link: Back brings you back. (New tabs are only for
// links that ask for one, "Open Link in New Tab", ⌘T and the + button.)
function goHere(u, opts = {}) {
  const t = activeTab();
  if (!t) { openTab(u, opts); return; }
  takePending(t); t.histMove = false; t.typed = false;
  if (opts.pending) t.pending = Object.assign({ at: Date.now(), started: true }, opts.pending);
  hideGone(t);
  navigateTo(t, u);
  if (opts.label) stick(opts.label, 'open', .8);
}
function wire(t) {
  const wv = t.wv;
  wv.addEventListener('dom-ready', () => { t.ready = true; if (!t.wcId) t.wcId = safe(() => wv.getWebContentsId()); updateNav(); });
  wv.addEventListener('page-title-updated', (e) => {
    t.title = e.title || t.title; renderTabs();
    if (t.page && !isStart(t.page.url) && e.title) { t.page.title = e.title; pagesChanged(); }
  });
  wv.addEventListener('did-start-loading', () => { t.loading = true; renderTabs(); });
  wv.addEventListener('did-stop-loading', () => { t.loading = false; renderTabs(); updateNav(); });
  wv.addEventListener('did-start-navigation', (e) => {
    if (e.isMainFrame && !e.isInPlace) hideGone(t);
    if (e.isMainFrame && !e.isInPlace && t.pending) t.pending.started = true;
  });
  wv.addEventListener('did-navigate', (e) => {
    t.url = e.url;
    const pend = takePending(t, true);
    if (t.histMove) {
      // Back / Forward follows a pointer the tab already holds; no new page, the old one comes back on screen
      t.histMove = false;
      const old = pages.filter(p => p.tab === t.id && p.url === e.url).at(-1);
      if (old) { if (t.page && t.page.status === 'open') t.page.status = 'left'; old.status = 'open'; t.page = old; pagesChanged(); }
      else newPage(t, e.url, 'other');
      stick(isStart(e.url) ? 'came home' : 'visited ' + short(hostPath(e.url), 24), 'open', .6);
    } else if (isStart(e.url)) {
      const p = newPage(t, e.url, 'start');
      p.chip = stick('came home', 'open', .6);
    } else if (pend) {
      const from = pend.from;
      const p = newPage(t, e.url, 'link', from, pend.text);
      p.chip = stick('visited ' + short(hostPath(e.url), 24), 'open', 1.2, { pointer: true, via: pend.text, parent: from && from.chip });
      land(pend.flight, p.chip);
      tellLanding(t, p, pend);
    } else {
      const p = newPage(t, e.url, t.typed ? 'typed' : 'other');
      p.chip = stick('visited ' + short(hostPath(e.url), 24), 'open', 1.2);
    }
    t.typed = false;
    markGone(t);
    syncAddr(); updateNav(); renderTabs();
  });
  wv.addEventListener('did-navigate-in-page', (e) => {
    if (e.isMainFrame) { t.url = e.url; syncAddr(); updateNav(); }
  });
  wv.addEventListener('did-fail-load', (e) => {
    if (!e.isMainFrame || e.errorCode === -3) return;
    const url = e.validatedURL, pend = takePending(t, true);
    let p = t.page && t.page.url === url ? t.page : null;
    if (p) { p.status = 'gone'; pagesChanged(); }
    else p = newPage(t, url, pend ? 'link' : (t.typed ? 'typed' : 'other'), pend && pend.from, pend && pend.text, 'gone');
    t.typed = false;
    // a pointer whose address holds nothing: the arrow still hangs, the chip at its end is empty
    p.chip = stick('gone: ' + short(hostPath(url), 20), 'zero', .8,
      pend ? { pointer: true, gone: true, via: pend.text, parent: pend.from && pend.from.chip } : { gone: true });
    if (pend) land(pend.flight, p.chip, true);
    t.title = hostPath(url); renderTabs();
    showGone(t, p, 0, e.errorCode === -105 ? 'no server answers here' : e.errorCode === -102 ? 'the server refused' : e.errorDescription ? e.errorDescription.toLowerCase().replace(/^net::err_/, '').replace(/_/g, ' ') : 'it could not be reached');
  });
  wv.addEventListener('ipc-message', (e) => {
    if (e.channel === 'interaction') onGuest(t, e.args[0] || {});
  });
}
// ---------- the parts shared with the Chrome extension ----------
// The pages run the extension's content.js (see main.js). It asks the app, through main.js, where a pointer
// came from (the landing chip) and for everything done (the right-click list), and shows them the same way Chrome does.
function tellLanding(t, p, pend) {
  const wcId = t.wcId || safe(() => t.wv.getWebContentsId());
  if (!wcId || !p.from) return;
  const f = pend.flight, v = viewsEl.getBoundingClientRect();
  const fx = f ? (f.r.x + f.r.w / 2 - v.left) / Math.max(1, v.width) : undefined;
  host.landing(wcId, { from: p.from.title, fromId: p.from.id, via: p.via, fx, otherTab: p.from.tab !== p.tab });
}
const statusOf = new Map();   // webContents id -> the latest 404-like answer, which can come before the page itself
host.onGuestStatus(({ wcId, url, code }) => { statusOf.set(wcId, { url, code }); markGone(tabs.find(x => x.wcId === wcId)); });
function markGone(t) {
  // the page loaded, but its server said nothing is there (404 and the like)
  const s = t && statusOf.get(t.wcId || safe(() => t.wv.getWebContentsId()));
  const p = t && t.page;
  if (!s || !p || p.url !== s.url) return;
  if (p.status === 'gone') { if (!t.goneEl && s.code >= 400) showGone(t, p, p.code || s.code); return; }   // came back to it with Back
  const { url, code } = s;
  p.status = 'gone'; p.code = code;
  if (p.chip) { p.chip.gone = true; p.chip.label = 'gone: ' + short(hostPath(url), 20); if (p.chip.entry) p.chip.entry.label = p.chip.label; }
  pagesChanged();
  showGone(t, p, code);
}
// ---------- nothing at this address: Dangle Point's own page, over the site's 404 or the browser's error ----------
// An arrow from the page you came from reaches an address with nothing there. Under it: the link that pointed
// here, and whatever is left of it (your copy, the Wayback Machine's last copy).
const WHY = { 400: 'refused', 401: 'locked', 403: 'forbidden', 404: 'not found', 410: 'gone for good', 500: 'the server broke', 502: 'no answer behind the server', 503: 'unavailable' };
function showGone(t, p, code, reason) {
  hideGone(t);
  const g = el('div', 'gone'); t.goneEl = g; g.dataset.tab = t.id;
  const box = el('div', 'gone-in');
  // the scene, in two beats. POINT: an arrow leaves the page you came from and reaches for the address;
  // the page there dissolves. DANGLE: with nothing to hold, the end of the pointer drops and keeps swinging.
  // where the pointer came from, named as plainly as possible (a search page, the page with the link, the address bar)
  const fromName = p.from && !isStart(p.from.url) ? (p.from.title || hostPath(p.from.url))
    : p.how === 'typed' ? 'the address bar'
    : p.prev && !isStart(p.prev.url) ? (p.prev.title || hostPath(p.prev.url))
    : 'a new tab';
  const scene = el('div', 'gp');
  // the source is a pinned card; once its pointer has reached nothing, its line goes dashed, it loses its pin and falls
  const src = el('div', 'gp-src'); src.append(el('small', '', 'from'), el('span', '', short(fromName, 34)));
  const sbox = el('div', 'gp-sbox'); sbox.append(src);
  // the pointer: red yarn from the source to the address, sagging a little, as the List view draws a link followed
  const arrow = el('div', 'gp-arrow');
  arrow.innerHTML = '<svg class="gp-yarn" viewBox="0 0 100 16" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M0 2 C 30 13, 70 13, 100 2"/></svg>';
  // the address is a card. Pointed at, it turns into its status code (or, when no server answered, why) and its
  // line goes dashed
  const dst = el('div', 'gp-dst'), card = el('div', 'gp-card');
  card.append(el('i', 'gp-pin'), el('span', 'gp-was', short(hostPath(p.url), 44)));
  card.append(el('span', 'gp-code' + (code ? '' : ' words'), code ? String(code) : (reason || 'no server answers here')));
  dst.append(card);
  scene.append(sbox, arrow, dst);
  box.append(scene);   // (no headline: the scene says it)
  const left = el('div', 'gone-left', 'Looking for what is left of it…');
  box.append(left);
  g.append(box);
  viewsEl.append(g);
  g.classList.toggle('away', t.id !== activeId);
  stick('landed on nothing', 'zero', .6);
  // the page tells this story itself now: let the cursor's own flight line fade at once
  const now = performance.now(); flights.forEach(f => { f.end = Math.min(f.end || now, now) - HOLD; });
  host.goneInfo(p.url).then((r) => {
    if (t.goneEl !== g) return;
    left.textContent = '';
    // before it was gone: the ways here that used to work
    if (r.past && r.past.length) {
      const sec = el('div', 'gone-past');
      const yrs = r.past.map(v => new Date(v.born).getFullYear());
      // one line, folded: click it to see every visit
      const sum = el('button', 'gone-sum', 'You reached this page ' + r.past.length + (r.past.length === 1 ? ' time' : ' times') +
        (Math.min(...yrs) !== Math.max(...yrs) ? ', from ' + Math.min(...yrs) + ' to ' + Math.max(...yrs) : ', in ' + yrs[0]) + '. The last time, it was still there.');
      sum.type = 'button'; sum.setAttribute('aria-expanded', 'false');
      sec.append(sum);
      const ul = el('ul', 'gone-trail folded');
      sum.addEventListener('click', () => { const open = ul.classList.toggle('folded') === false; sum.setAttribute('aria-expanded', String(open)); });
      r.past.forEach((v) => {
        const li = el('li');
        li.append(el('time', '', new Date(v.born).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })));
        const d = el('div', 'gt');
        if (v.from) {
          d.append('followed ', el('b', 'via', '“' + short(v.via || 'a link', 40) + '”'), ' from ');
          const a = el('button', 'gt-from', short(v.from.title, 60)); a.type = 'button'; a.title = v.from.url;
          a.addEventListener('click', () => goHere(v.from.url, { label: 'went to where the pointer used to start' }));
          d.append(a);
        } else d.append(v.how === 'typed' ? 'typed the address' : 'opened it');
        li.append(d); ul.append(li);
      });
      sec.append(ul);
      left.before(sec);
    }
    // what is left: one quiet line of copies. Yours (kept on this computer) and the Wayback Machine's last (online)
    const rows = [];
    const a = r.archive || {};
    if (r.kept && r.kept.at) rows.push(['your copy · ' + new Date(r.kept.at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }), 'Kept on this computer', () => host.openKept(r.kept.id)]);
    if (a.url) rows.push(['Wayback Machine · ' + waybackWhen(a.ts).replace(/^(\w{3})\w*/, '$1'), 'The last copy the Wayback Machine saved', () => goHere(a.url, { label: 'opened the last copy of ' + short(hostPath(p.url), 16) })]);
    if (!rows.length) left.append(el('p', 'none', a.unsure ? 'Could not reach the Wayback Machine just now.' : 'Nobody kept a copy. It is gone.'));
    else {
      const line = el('p', 'gone-copies'); line.append(el('span', 'gc-l', 'Copies left'));
      rows.forEach(([text, tip, fn]) => { const b = el('button', 'gc', text + ' ↗'); b.type = 'button'; b.title = tip; b.addEventListener('click', fn); line.append(b); });
      left.append(line);
    }
  });
}
const waybackWhen = (ts) => ts ? new Date(Date.UTC(+ts.slice(0, 4), +ts.slice(4, 6) - 1, +ts.slice(6, 8))).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' }) : '';
function hideGone(t) { if (t && t.goneEl) { t.goneEl.remove(); t.goneEl = null; } }
host.onRequest((m) => {
  if (m.type === 'history') {
    const here = (tabs.find(x => x.wcId === m.wcId) || {}).page;
    const since = Date.now() - 2 * 86400e3;
    const now = pages.filter(p => !isStart(p.url) && (p.born > since || p.status === 'open')).map(p => ({
      id: p.id, title: p.title, url: p.url, born: p.born, how: p.how, via: p.via, status: p.status, code: p.code,
      from: p.from && !isStart(p.from.url) ? p.from.title : '',
      events: history.filter(h => h.page === p && h.item !== p.chip).map(h => ({ label: h.label, born: h.born, gone: !!(h.item && h.item.gone) }))
    }));
    // the profile's last sessions, so the list reads like a browser that was in use before you sat down
    const past = prof ? prof.pages.filter(p => p.born > since).map(p => ({
      id: 'h' + p.id, title: p.title, url: p.url, born: p.born, how: p.how, via: p.via, status: p.status, code: p.code,
      from: p.from ? (profPage.get(p.from) || {}).title || '' : '',
      events: (profEvents.get(p.id) || []).map(e => ({ label: e.label, born: e.born, gone: !!e.gone }))
    })) : [];
    return { here: here && here.id, pages: past.concat(now).sort((a, b) => a.born - b.born).slice(-60).reverse() };
  }
  if (m.type === 'visits') {
    const k = normUrl(m.url), mine = pages.filter(p => normUrl(p.url) === k && p.born < Date.now() - 1500);
    return { visits: mine.length, last: mine.length ? Math.max(...mine.map(p => p.born)) : 0,
      open: tabs.some(t => t.id !== activeId && normUrl(t.url || '') === k) };
  }
  if (m.type === 'focusPage' && typeof m.id === 'string') {
    const p = prof && profPage.get(Number(m.id.slice(1)));
    if (p) goHere(p.url, { label: 'went back to ' + short(p.title, 16) });
    return {};
  }
  if (m.type === 'focusPage') {
    const p = pages.find(x => x.id === m.id);
    if (!p) return {};
    const t = tabs.find(x => x.id === p.tab && x.page === p);
    if (t) switchTab(t.id); else goHere(p.url, { label: 'went back to ' + short(p.title, 16) });
    return {};
  }
  if (m.type === 'openMap') { showMap(); return {}; }
  return {};
});

function switchTab(id, quiet) {
  const t = tabs.find(x => x.id === id);
  if (!t) return;
  const changed = activeId !== id;
  if (changed) { const prev = tabs.find(x => x.id === activeId); if (prev) prev.returnTo = null; }
  activeId = id;
  t.seen = Date.now(); t.fade = 0;   // looked at again: back to full strength
  tabs.forEach(x => x.wv.classList.toggle('on', x.id === id));
  tabs.forEach(x => {
    if (!x.goneEl) return;
    x.goneEl.classList.toggle('away', x.id !== id);
    // coming back: the scene has already played; jump to its end instead of playing it again (the sway keeps going)
    if (x.id === id) x.goneEl.getAnimations({ subtree: true }).forEach(a => { if (a.effect && a.effect.getComputedTiming().iterations !== Infinity) a.finish(); });
  });
  renderTabs(); syncAddr(); updateNav();
  if (!quiet && changed) stick('switched to ' + short(t.title, 16), 'look', .4);
}
function closeTab(id, forgot) {
  const i = tabs.findIndex(t => t.id === id);
  if (i < 0) return;
  const t = tabs[i];
  dropTab(tabbar.querySelector('.tab[data-tab="' + id + '"]'));
  stick((forgot ? 'forgot ' : 'closed ') + short(t.title, 18), 'del', forgot ? .5 : 1);
  takePending(t);
  pages.forEach(p => { if (p.tab === t.id) { p.status = p.status === 'gone' ? 'gone' : 'closed'; if (forgot) p.faded = true; } });
  pagesChanged();
  tabs.splice(i, 1);
  hideGone(t);
  if (t.wv.parentNode) t.wv.parentNode.removeChild(t.wv);
  if (!tabs.length) openTab(START, { silent: true });
  else if (id === activeId) {
    const back = t.returnTo != null && tabs.find(x => x.id === t.returnTo);
    switchTab((back || tabs[Math.min(i, tabs.length - 1)]).id, true);
  }
  else renderTabs();
}
// the tab, as it was, lets go of the bar at one corner, hangs there a moment, then falls and is gone
function dropTab(node) {
  if (!node || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = node.getBoundingClientRect();
  const g = node.cloneNode(true); g.classList.add('tab-fall');
  Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  document.body.append(g);
  const D = Math.min(320, innerHeight * .4), s = Math.random() < .5 ? -1 : 1;
  g.style.transformOrigin = (s > 0 ? '8px' : (r.width - 8) + 'px') + ' 4px';
  g.animate([
    { transform: 'none', opacity: 1, easing: 'cubic-bezier(.4,0,.6,1)' },
    { transform: `rotate(${s * 14}deg)`, opacity: 1, offset: .28, easing: 'ease-in-out' },
    { transform: `rotate(${s * 9}deg)`, opacity: 1, offset: .4, easing: 'cubic-bezier(.5,0,1,.6)' },
    { transform: `translate(${s * 18}px, ${D}px) rotate(${s * 28}deg)`, opacity: 0, filter: 'blur(2px)' }],
    { duration: 950, fill: 'forwards' }).finished.then(() => g.remove(), () => g.remove());
}
function renderTabs() {
  tabbar.textContent = '';
  tabs.forEach(t => {
    const d = el('div', 'tab' + (t.id === activeId ? ' on' : ''));
    d.dataset.tab = t.id; d.style.setProperty('--fade', t.fade || 0);
    const fav = el('i', 'fav'); fav.style.setProperty('--h', hueOf(isStart(t.url) ? 'start' : hostPath(t.url).split('/')[0]));
    const x = el('span', 'x'); x.innerHTML = XSVG; x.title = 'Close';
    x.addEventListener('click', (e) => { e.stopPropagation(); closeTab(t.id); });
    d.append(fav, el('span', 'tt', (t.loading ? '… ' : '') + (t.title || 'New Tab')), x);
    d.addEventListener('click', () => { if (t.id !== activeId) switchTab(t.id); });
    tabbar.appendChild(d);
  });
  const nb = el('div', 'tab new'); nb.innerHTML = PLUS; nb.title = 'New tab';
  nb.addEventListener('click', () => openTab(START));
  tabbar.appendChild(nb);
  renderTree();
  const on = tabbar.querySelector('.tab.on');
  if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function syncAddr() {
  const t = activeTab();
  if (document.activeElement === addr) return;
  addr.value = t && !isStart(t.url) ? (/^file:.*\/kept-copies\.html/.test(t.url) ? 'Wayback Machine' : /^file:.*\/bookmarks\.html/.test(t.url) ? 'All Bookmarks' : /^file:.*\/browsing\.html/.test(t.url) ? 'History' : t.url) : '';
}
function updateNav() {
  const t = activeTab();
  backBtn.disabled = !(t && t.ready && safe(() => t.wv.canGoBack()));
  fwdBtn.disabled = !(t && t.ready && safe(() => t.wv.canGoForward()));
}
function navigateTo(t, u) { t.url = u; t.wv.setAttribute('src', u); safe(() => { if (t.ready) t.wv.loadURL(u); }); }
function normalize(v) {
  if (/^https?:\/\//i.test(v)) return v;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(v)) return 'https://' + v;
  return 'https://www.google.com/search?q=' + encodeURIComponent(v);
}
function goBack() { const t = activeTab(); if (t && t.ready && safe(() => t.wv.canGoBack())) { takePending(t); t.histMove = true; t.wv.goBack(); stick('went back', 'undo', .6); } }
function goForward() { const t = activeTab(); if (t && t.ready && safe(() => t.wv.canGoForward())) { takePending(t); t.histMove = true; t.wv.goForward(); stick('went forward', 'undo', .6); } }
function reload() { const t = activeTab(); if (t && t.ready) { safe(() => t.wv.reload()); stick('reloaded', 'undo', .5); } }
backBtn.addEventListener('click', goBack);
fwdBtn.addEventListener('click', goForward);
reloadBtn.addEventListener('click', reload);
addr.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const v = addr.value.trim(), t = activeTab();
  if (!v || !t) return;
  stick('typed ' + short(v, 18), 'paste', .6 + v.length * .02);
  if (e.altKey) { const n = openTab(normalize(v), { silent: true }); n.typed = true; addr.blur(); return; }
  takePending(t); t.typed = true; t.histMove = false;
  navigateTo(t, normalize(v));
  addr.blur();
});
addr.addEventListener('focus', () => { stick('looked at the address', 'look', .3); addr.select(); });
addr.addEventListener('blur', syncAddr);

// ---------- what the visitor does inside a page ----------
let lastBlank = 0;
function onGuest(t, m) {
  if (t.id !== activeId) return;
  touch(); t.seen = Date.now();
  if (m.type === 'hotkey' && m.key === 'h') { toggleWall(); return; }
  if (m.type === 'openWall') { openWall(!!m.web); return; }
  if (m.type === 'search' && m.q) {   // typed in the home page's box: the same as typing it in the address bar
    const v = String(m.q).trim().slice(0, 500);
    stick('typed ' + short(v, 18), 'paste', .6 + v.length * .02);
    takePending(t); t.typed = true; t.histMove = false;
    navigateTo(t, normalize(v));
    return;
  }
  if (m.type === 'click-prevented') { if (t.pending && t.pending.href === m.href) t.pending.prevented = true; return; }
  if (m.type === 'click') {
    ripple = { x: ptr.x, y: ptr.y, t: 0 };
    if (m.kind === 'link' && m.newTab) {
      // the address leaves this page and lands in a new tab; this page stays open behind it
      takePending(t);
      const f = m.rect ? launchFlight(m.rect, m.href) : null;
      openTab(m.href, { silent: !m.bg, label: 'opened a link in a background tab', background: !!m.bg, opener: t, pending: { from: t.page, text: m.text || '', flight: f } });
    }
    else if (m.kind === 'link' && m.href && !m.same) {
      // The page hands over an address. Draw it leaving the link; the chip comes when the page it points to arrives.
      takePending(t);
      const pend = { from: t.page, text: m.text || '', href: m.href, at: Date.now(), started: false };
      pend.timer = setTimeout(() => {   // nothing loaded: it was a script link, so it is only a click
        if (t.pending === pend && !pend.started) { t.pending = null; if (pend.flight && !pend.flight.end) pend.flight.end = performance.now(); stick('clicked ' + short(m.text || hostPath(m.href), 20), 'click', .8); }
      }, 2500);
      // a plain link the page didn't take over, and still nothing is loading: follow it, as Chrome would have
      const urlAt = t.url;
      pend.nudge = setTimeout(() => {
        if (t.pending === pend && !pend.started && !pend.prevented && t.url === urlAt && t.id === activeId) { pend.started = true; navigateTo(t, m.href); }
      }, 700);
      t.pending = pend;
      if (m.rect) pend.flight = launchFlight(m.rect, m.href);
    }
    else if (m.kind === 'link') stick('clicked ' + short(m.text || hostPath(m.href), 20), 'click', .8);
    else if (m.kind === 'button') stick('pressed ' + short(m.text || 'a button', 18), 'click', .7);
    else if (m.kind === 'image') stick('clicked an image', 'click', .5);
    else if (m.kind === 'field') stick('clicked a field', 'click', .4);
    else {
      const now = performance.now();
      if (now - lastBlank > 1500) stick('clicked nothing', 'zero', .3);
      lastBlank = now;
    }
  } else if (m.type === 'scroll') {
    stick('scrolled ' + m.n + ' screens', 'look', .3 + Math.min(m.n, 8) * .08);
  } else if (m.type === 'select') {
    stick('selected "' + short(m.text, 16) + '"', 'click', .5);
  } else if (m.type === 'type') {
    stick('typed ' + m.n + ' characters', 'paste', .4 + Math.min(m.n, 40) * .03);
  } else if (m.type === 'context') {
    showMenu({ href: m.href, text: m.text, selection: m.selection });
  }
}
host.onOpenHere((u) => goHere(u, { label: 'opened a saved copy' }));
host.onOpenKept((u) => goHere(u, { label: 'opened my kept copy' }));   // a file in Downloads/Dangle Point
host.onOpenUrl((u, how) => {
  // a link with target=_blank (or a middle-click): the pointer leaves this tab and lands in a new one
  const o = activeTab(), pend = o ? takePending(o, true) : null;
  openTab(u, { label: 'opened a tab from a link', background: how === 'background-tab', opener: o, pending: { from: pend ? pend.from : (o && o.page), text: pend ? pend.text : '', flight: pend && pend.flight } });
});

// ---------- right-click menu ----------
const cm = $('cm'), shield = $('shield');
let cmOpen = false, cmCtx = {};
const hasUndo = () => attached().some(i => !i.struck && !i.label.startsWith('undid'));
function showMenu(c) {
  cmCtx = c || {};
  const t = activeTab();
  const canB = !!(t && t.ready && safe(() => t.wv.canGoBack()));
  const canF = !!(t && t.ready && safe(() => t.wv.canGoForward()));
  const copyText = cmCtx.selection || cmCtx.href || '';
  const rows = [
    ['link', 'Open Link in New Tab', '', !!cmCtx.href],
    ['copy', cmCtx.selection ? 'Copy Selection' : (cmCtx.href ? 'Copy Link' : 'Copy'), '', !!copyText],
    '-',
    ['back', 'Back', '⌘[', canB],
    ['fwd', 'Forward', '⌘]', canF],
    ['reload', 'Reload', '⌘R', !!(t && t.ready)],
    '-',
    ['undo', 'Undo', '⌘Z', hasUndo()],
    '-',
    ['list', list ? 'Put Everything Back' : 'Show History', '', history.length > 0 && (!list || list.phase === 'shown')],
    ['hang', (hangOn ? '✓ ' : '') + 'Hang Things on the Cursor', '', true],
    ['letgo', 'Let Go of Everything', '', hangOn && live().length > 0]
  ];
  cm.textContent = '';
  rows.forEach(r => {
    if (r === '-') { cm.appendChild(document.createElement('hr')); return; }
    const d = el('div', 'ci' + (r[3] ? '' : ' off'));
    d.append(el('span', '', r[1]), el('span', '', r[2]));
    if (r[3]) d.addEventListener('click', () => runMenu(r[0]));
    cm.appendChild(d);
  });
  cm.hidden = false; shield.hidden = false;
  const r = cm.getBoundingClientRect();
  cm.style.left = Math.max(4, Math.min(ptr.x + 4, innerWidth - r.width - 8)) + 'px';
  cm.style.top = Math.max(4, Math.min(ptr.y + 4, innerHeight - r.height - 8)) + 'px';
  cmOpen = true;
}
function hideMenu() { cm.hidden = true; shield.hidden = true; cmOpen = false; }
function runMenu(cmd) {
  const c = cmCtx; hideMenu();
  if (cmd === 'link') { const o = activeTab(); openTab(c.href, { label: 'opened a link in a new tab', background: true, opener: o, pending: { from: o && o.page, text: c.text || '' } }); }
  else if (cmd === 'copy') {
    const txt = c.selection || c.href;
    host.copy(txt);
    stick('copied "' + short(txt, 16) + '"', 'copy', 1 + Math.min(txt.length, 60) * .02);
  }
  else if (cmd === 'back') goBack();
  else if (cmd === 'fwd') goForward();
  else if (cmd === 'reload') reload();
  else if (cmd === 'undo') cmdUndo();
  else if (cmd === 'list') {
    if (list) { closeList(); return; }
    showMap();
  }
  else if (cmd === 'letgo') letGo();
  else if (cmd === 'hang') hangOn = !hangOn;
}
shield.addEventListener('pointerdown', (e) => { e.preventDefault(); hideMenu(); stick('changed my mind', 'zero', .3); });
shield.addEventListener('contextmenu', (e) => { e.preventDefault(); hideMenu(); });
document.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!cmOpen) showMenu({}); });
cm.addEventListener('contextmenu', (e) => e.preventDefault());

function cmdUndo() {
  const prev = attached().reverse().find(i => !i.struck && !i.label.startsWith('undid'));
  if (prev) { prev.struck = true; if (prev.entry) prev.entry.struck = true; stick('undid ' + short(prev.label, 16), 'undo', .8); }
}
function letGo() {
  const a = live();
  if (!a.length) return;
  a.forEach(i => { i.attached = false; i.parent = null; if (i.entry) i.entry.fallen = true; });
  setTimeout(() => stick('let go of ' + a.length + ' things', 'zero', .2 * a.length), 650);
}

// ---------- the reveal: everything hanging flies into its place in the panel ----------
// One panel holds both readings. Pages and the arrows between them are the pointers; under each page hang
// the things done there, with their times. Asked to show everything, each chip on the cursor flies into its
// own row (a page's own "visited" chip flies into that page). Put back, they fly home to the cursor.
let list = null;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const hms = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function openList() {
  if (list || !history.length) return;
  list = { phase: 'prep', its: [] };
  if (!pmap) openPointers(); else renderPointers();
  const box = pmap.scroll.getBoundingClientRect();
  const flying = [];
  for (const h of history) {
    const it = h.item, row = pmRows.get(h);
    if (it && row && it.attached && !it.listing && !h.fallen) flying.push({ it, row });
  }
  flying.forEach(({ it: i, row }) => {
    row.classList.add('pending');
    const r = row.getBoundingClientRect();
    i.listing = true; i.arrived = false;
    i.from = { x: i.dx ?? i.x, y: i.dy ?? i.y, rot: i.drot || 0 };
    i.to = { x: clamp(r.left + i.w / 2, box.left + i.w / 2 + 4, box.right - i.w / 2 - 4), y: clamp(r.top, box.top + 4, box.bottom - 26) - i.top, rot: 0 };
    i.row = row;
  });
  list.its = flying.map(o => o.it);
  list.phase = flying.length ? 'in' : 'shown';
  list.t0 = performance.now();
  renderHead();   // the tree's expand button turns into "put it back"
}
function closeList() {
  if (!list || list.phase !== 'shown') return;
  const box = pmap ? pmap.scroll.getBoundingClientRect() : { left: 0, right: innerWidth, top: 0, bottom: innerHeight };
  list.its.forEach(i => {
    if (!i.attached || !i.row.isConnected) return;
    const r = i.row.getBoundingClientRect();
    i.from = { x: clamp(r.left + i.w / 2, box.left + i.w / 2 + 4, box.right - i.w / 2 - 4), y: clamp(r.top, box.top + 4, box.bottom - 26) - i.top, rot: 0 };
    i.arrived = false; i.row.classList.add('pending');
  });
  list.phase = 'out'; list.t0 = performance.now();
  if (pmap) { pmap.w.style.transition = 'opacity .5s .25s'; pmap.w.style.opacity = '0'; }
  if (!list.its.length) finishList();
}
function finishList() {
  const n = list.its.length;
  list.its.forEach(i => {
    i.listing = false;
    const a = anchorOf(null);
    i.x = i.px = a.x + (Math.random() - .5) * 10;
    i.y = i.py = a.y + i.h / 2 + depth(i) * 6;
  });
  list = null;
  closePointers();
  renderTree();
  stick('looked back at ' + n + ' things', 'look', .3 * n);
}
function listPose(i, n) {
  const t = Math.min(1, Math.max(0, (performance.now() - list.t0 - Math.min(n, 30) * 45) / 650)), e = ease(t);
  const from = i.from;
  let to = i.to;
  if (list.phase === 'out') { const a = anchorOf(null); to = { x: a.x + i.ax * .3, y: a.y + depth(i) * 20, rot: 0 }; }
  if (t >= 1 && list.phase !== 'out') {
    if (!i.arrived) { i.arrived = true; i.row.classList.remove('pending'); }
    return null;
  }
  const lift = Math.sin(e * Math.PI) * (list.phase === 'in' ? -40 : 30);
  return {
    x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e + lift,
    rot: from.rot + (to.rot - from.rot) * e + Math.sin(e * Math.PI) * .4 * (n % 2 ? 1 : -1), done: t >= 1
  };
}
function pagesChanged() { mapChanged(); renderTree(); nudgeCheck(); }
// The map redraws whenever anything happens, except while chips are mid-flight into it (they aim at its rows);
// then it waits and redraws as soon as they land.
let mapTimer = 0;
function mapChanged() {
  if (!pmap) return;
  clearTimeout(mapTimer);
  mapTimer = setTimeout(function again() {
    if (!pmap) return;
    if (list && (list.phase === 'in' || list.phase === 'out')) { mapTimer = setTimeout(again, 200); return; }
    renderPointers();
    if (list) list.its.forEach(i => { const r = i.entry && pmRows.get(i.entry); if (r) i.row = r; });
  }, 120);
}

// ---------- the pointer map: every page as a box, every followed link as an arrow ----------
// One row per tab. A page sits one step right of the page that pointed to it.
// When the page at the end of an arrow is closed or never existed, the arrow stays: that is a dangling pointer.
let pmap = null, zTop = 70;
const NW = 200, NH = 46, GX = 56, GY = 30, PAD = 18;
function openPointers() {
  if (pmap || !pages.length) return;
  const w = el('div', 'win pm'); w.style.zIndex = ++zTop;
  const bar = el('div', 'bar'), x = el('span', 'x');
  x.innerHTML = XSVG; x.addEventListener('click', () => { if (list) closeList(); else closePointers(); });
  // zoom: − / + / Fit in the bar, ⌘ + scroll wheel, or pinch on the trackpad
  const zoom = el('div', 'pm-zoom');
  const zb = (label, title, fn) => { const b = el('button', '', label); b.type = 'button'; b.title = title; b.addEventListener('click', fn); zoom.append(b); return b; };
  zb('−', 'Zoom out', () => setZoom(pmap.z / 1.25));
  const zl = zb('100%', 'Back to 100%', () => setZoom(1));
  zb('+', 'Zoom in', () => setZoom(pmap.z * 1.25));
  zb('Fit', 'Fit everything in the window', () => { const b = pmap.box; if (b) setZoom(Math.min((scroll.clientWidth - 8) / b.offsetWidth, (scroll.clientHeight - 8) / b.offsetHeight)); });
  bar.append(el('b', '', 'Everything I Did'), zoom, x);
  const scroll = el('div', 'pm-scroll'), years = el('div', 'pm-years'), time = el('div', 'pm-time'), foot = el('div', 'foot');
  w.append(bar, scroll, years, time, foot);
  document.body.insertBefore(w, cm);
  pmap = { w, scroll, years, time, foot, first: true, z: 1, zl, range: defaultRange() };
  scroll.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;   // pinch arrives as ctrl + wheel
    e.preventDefault();
    const r = scroll.getBoundingClientRect(), mx = e.clientX - r.left + scroll.scrollLeft, my = e.clientY - r.top + scroll.scrollTop;
    const z0 = pmap.z;
    setZoom(z0 * Math.exp(-e.deltaY * .01));
    const k = pmap.z / z0;
    scroll.scrollLeft = mx * k - (e.clientX - r.left); scroll.scrollTop = my * k - (e.clientY - r.top);
  }, { passive: false });
  // drag the window by its bar
  bar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, .x')) return;
    const r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    bar.setPointerCapture(e.pointerId);
    const mv = (ev) => { w.style.left = Math.max(-r.width + 80, Math.min(innerWidth - 80, ev.clientX - dx)) + 'px'; w.style.top = Math.max(0, Math.min(innerHeight - 44, ev.clientY - dy)) + 'px'; };
    const up = () => { bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); };
    bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up);
  });
  renderPointers();
  const r0 = w.getBoundingClientRect();
  w.style.left = Math.max(16, (innerWidth - r0.width) / 2) + 'px';
  w.style.top = Math.max(40, (innerHeight - r0.height) / 2) + 'px';
}
function closePointers() { if (pmap) { pmap.w.remove(); pmap = null; } }
function setZoom(z) {
  if (!pmap) return;
  pmap.z = Math.max(.25, Math.min(3, z));
  pmap.zl.textContent = Math.round(pmap.z * 100) + '%';
  applyZoom();
}
function applyZoom() {
  const b = pmap && pmap.box;
  if (!b) return;
  b.style.transform = 'scale(' + pmap.z + ')';
  b.parentNode.style.width = b.offsetWidth * pmap.z + 'px'; b.parentNode.style.height = b.offsetHeight * pmap.z + 'px';
}

// ---------- the timeline under the map: everything done, in the order it happened ----------
// A dot for each thing, coloured like its chip; a pointer is a small arrow, red when it pointed at nothing.
// Long pauses are folded into a short break, so a day reads as one strip. Hover a dot to light up its row
// in the map; click it to go there.
function renderTimeline() {
  const T = pmap.time;
  const keep = T.scrollLeft, atEnd = T.scrollLeft + T.clientWidth >= T.scrollWidth - 4;
  T.textContent = '';
  if (!history.length) return;
  const PX = 3, CAP = 46, L = 16;           // px per second, longest gap drawn, left margin
  const xs = []; let x = L;
  history.forEach((h, n) => {
    if (n) { const dt = (h.born - history[n - 1].born) / 1000; x += Math.min(CAP, Math.max(9, dt * PX)); xs.push({ x, gap: dt * PX > CAP ? dt : 0 }); }
    else xs.push({ x, gap: 0 });
  });
  const W = Math.max(x + L, T.clientWidth);
  const strip = el('div', 'tl-strip'); strip.style.width = W + 'px';
  const axis = el('div', 'tl-axis'); axis.style.width = (x - L) + 'px'; axis.style.left = L + 'px'; strip.append(axis);
  let lastLabel = -999;
  history.forEach((h, n) => {
    const { x: px, gap } = xs[n];
    if (gap) {
      const br = el('span', 'tl-gap', gap > 3600 ? Math.round(gap / 3600) + ' h' : Math.round(gap / 60) + ' min');
      br.style.left = (px - Math.min(CAP, 46) / 2) + 'px'; strip.append(br);
    }
    if (px - lastLabel > 90) { const lb = el('span', 'tl-time', hms(h.born).slice(0, 5)); lb.style.left = px + 'px'; strip.append(lb); lastLabel = px; }
    const it = h.item || {};
    const d = el('button', 'tl-dot' + (it.pointer ? ' ptr' : '') + (it.gone ? ' gone' : '') + (h.struck ? ' struck' : ''));
    d.type = 'button';
    d.style.left = px + 'px';
    d.style.setProperty('--h', HUE[h.icon] ?? 215);
    d.title = hms(h.born) + '  ' + h.label + (h.page ? '\non ' + h.page.title : '');
    const row = () => pmRows.get(h) || (h.page && h.page.chip && pmRows.get(h.page.chip.entry));
    d.addEventListener('mouseenter', () => { const r = row(); if (r) r.classList.add('tl-lit'); });
    d.addEventListener('mouseleave', () => { const r = row(); if (r) r.classList.remove('tl-lit'); });
    d.addEventListener('click', () => { const r = row(); if (r) { r.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); r.classList.add('tl-lit'); setTimeout(() => r.classList.remove('tl-lit'), 1400); } });
    strip.append(d);
  });
  T.append(strip);
  T.scrollLeft = atEnd || pmap.first !== false ? T.scrollWidth : keep;
}
let pmRows = new Map();   // history entry -> element in the map it flies into
const ROWH = 24, KEEP = 5;
function renderPointers() {
  const { scroll, foot } = pmap;
  const keepX = scroll.scrollLeft, keepY = scroll.scrollTop;
  pmRows = new Map();

  // what dangles from each page: everything still hanging, plus the last few let go
  const evOf = new Map();
  for (const h of history) {
    if (!h.page || (h.page.chip && h.item === h.page.chip)) continue;
    if (!evOf.has(h.page.id)) evOf.set(h.page.id, []);
    evOf.get(h.page.id).push(h);
  }
  const shownOf = new Map();
  for (const p of pages) {
    const evs = evOf.get(p.id) || [];
    const recent = new Set(evs.slice(-KEEP));
    const shown = p.mapOpen ? evs : evs.filter(h => recent.has(h) || (h.item && h.item.attached && !h.fallen));
    shownOf.set(p.id, { shown, hidden: evs.length - shown.length });
  }

  const laneIds = [...new Set(pages.map(p => p.tab))];
  const lane = new Map(laneIds.map((id, n) => [id, n]));
  const col = new Map(), lastCol = new Map();
  let cols = 0;
  for (const p of pages) {
    let c = lastCol.has(p.tab) ? lastCol.get(p.tab) + 1 : 0;
    if (p.from && col.has(p.from.id)) c = Math.max(c, col.get(p.from.id) + 1);
    col.set(p.id, c); lastCol.set(p.tab, c); cols = Math.max(cols, c + 1);
  }
  // each lane is as tall as its longest hanging list
  const laneY = [], LABEL = 16;
  let y = PAD;
  laneIds.forEach((id) => {
    const rows = Math.max(0, ...pages.filter(p => p.tab === id).map(p => { const s = shownOf.get(p.id); return s.shown.length + (s.hidden ? 1 : 0); }));
    laneY.push(y + LABEL);
    y += LABEL + NH + (rows ? 6 + rows * ROWH : 0) + GY;
  });
  const pos = (p) => ({ x: PAD + col.get(p.id) * (NW + GX), y: laneY[lane.get(p.tab)] });
  const Wd = PAD * 2 + cols * (NW + GX) - GX, Ht = y - GY + PAD;

  const box = el('div', 'pm-box'); box.style.width = Wd + 'px'; box.style.height = Ht + 'px';
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', Wd); svg.setAttribute('height', Ht); svg.setAttribute('class', 'pm-svg');
  svg.innerHTML = '<defs>' +
    '<marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="ah"/></marker>' +
    '<marker id="ahd" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9z" class="ahd"/></marker>' +
    '</defs>';
  const add = (tag, attrs, parent = svg) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); parent.appendChild(n); return n; };

  // lanes: one per tab, a quiet line through the pages it went through
  laneIds.forEach((id, n) => {
    const ly = laneY[n];
    const t = tabs.find(tt => tt.id === id);
    const label = add('text', { x: PAD, y: ly - 7, class: 'pm-lane' });
    label.textContent = 'Tab ' + id + (t ? '' : ' · closed');
    const mine = pages.filter(p => p.tab === id);
    if (mine.length > 1) {
      const a = pos(mine[0]), b = pos(mine.at(-1));
      add('line', { x1: a.x + NW / 2, y1: ly + NH / 2, x2: b.x + NW / 2, y2: ly + NH / 2, class: 'pm-track' });
    }
  });

  // arrows: every link followed
  let followed = 0, hanging = 0;
  for (const p of pages) {
    if (!p.from || p.how !== 'link' || !col.has(p.from.id)) continue;
    followed++;
    const d = dangling(p); if (d) hanging++;
    const a = pos(p.from), b = pos(p);
    const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x - 2, y2 = b.y + NH / 2;
    const mx = (x1 + x2) / 2;
    add('path', { d: `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`, class: 'pm-edge' + (d ? ' dangling' : ''), 'marker-end': d ? 'url(#ahd)' : 'url(#ah)' });
    add('circle', { cx: x1, cy: y1, r: 3, class: 'pm-tail' + (d ? ' dangling' : '') });
  }
  box.appendChild(svg);

  // pages, and what dangles under each
  const at = activeTab();
  for (const p of pages) {
    const q = pos(p);
    const n = el('div', 'pm-node ' + p.status + (at && at.page === p ? ' here' : ''));
    n.style.left = q.x + 'px'; n.style.top = q.y + 'px'; n.style.width = NW + 'px'; n.style.height = NH + 'px';
    const dot = el('i'); dot.style.setProperty('--h', hueOf(isStart(p.url) ? 'start' : hostPath(p.url).split('/')[0]));
    const tt = el('div', 'pm-tt');
    const via = p.how === 'link' && p.via ? '“' + short(p.via, 18) + '” · ' : p.how === 'typed' ? 'typed · ' : '';
    const where = isStart(p.url) ? 'new tab' : hostPath(p.url);
    tt.append(el('b', '', p.title), el('span', '', via + (p.status === 'gone' ? 'nothing at this address' : p.status === 'closed' ? (p.faded ? 'faded away · ' : 'freed · ') + where : where)));
    n.append(dot, tt);
    n.title = p.url + (p.how === 'typed' ? '\ntyped into the address bar' : '') + '\n' + hms(p.born);
    n.addEventListener('click', () => followPointer(p));
    const owner = tabs.find(tt => tt.page === p);
    if (owner) { n.dataset.tab = owner.id; n.style.setProperty('--fade', owner.fade || 0); }
    box.appendChild(n);
    if (p.chip && p.chip.entry) pmRows.set(p.chip.entry, n);

    const { shown, hidden } = shownOf.get(p.id);
    if (shown.length || hidden) {
      const ul = el('ul', 'pm-evs');
      ul.style.left = q.x + 'px'; ul.style.top = (q.y + NH + 2) + 'px'; ul.style.width = (NW - 14) + 'px';
      if (hidden) {
        const more = el('li', 'ev-more', '+' + hidden + ' earlier');
        more.addEventListener('click', () => { p.mapOpen = true; renderPointers(); });
        ul.appendChild(more);
      }
      shown.forEach(h => {
        const on = h.item && h.item.attached && !h.fallen;
        const row = el('li', 'ev' + (on ? '' : ' off') + (h.struck ? ' struck' : ''));
        const tag = el('span', 'ev-tag');
        const d = el('i'); d.style.setProperty('--h', HUE[h.icon] ?? 215);
        tag.append(d, el('span', '', h.label));
        row.append(el('span', 'ev-t', hms(h.born)), tag);
        ul.appendChild(row);
        pmRows.set(h, tag);
      });
      box.appendChild(ul);
    }
  }

  // the years before, as chosen on the bar under the map, sit above today
  const past = renderPastMap();
  const all = el('div', 'pm-all');
  let top = 0, Wall = Wd;
  if (past) {
    const h = el('div', 'pm-sec', 'Before you · ' + prof.persona.name + ' · ' + past.label); h.style.top = '0px'; all.append(h);
    past.box.style.top = '22px'; all.append(past.box);
    top = 22 + past.h + 18; Wall = Math.max(Wall, past.w);
    const h2 = el('div', 'pm-sec today', 'Today'); h2.style.top = top + 'px'; all.append(h2);
    top += 22;
  }
  box.style.top = top + 'px'; all.append(box);
  all.style.width = Wall + 'px'; all.style.height = (top + Ht) + 'px';
  const sizer = el('div', 'pm-sizer'); sizer.appendChild(all);
  all.style.transformOrigin = '0 0';
  scroll.textContent = ''; scroll.appendChild(sizer);
  pmap.box = all; applyZoom();
  renderYears();
  const tlFirst = !pmap.time.firstChild;
  renderTimeline();
  if (tlFirst) pmap.time.scrollLeft = pmap.time.scrollWidth;
  if (pmap.first) {
    pmap.first = false;
    const cur = box.querySelector('.pm-node.here');
    if (cur) { scroll.scrollLeft = Math.max(0, (cur.offsetLeft - 40) * pmap.z); scroll.scrollTop = Math.max(0, (top + cur.offsetTop - 60) * pmap.z); }
  } else { scroll.scrollLeft = keepX; scroll.scrollTop = keepY; }
  foot.textContent = '';
  const nh = history.filter(h => h.item && h.item.attached && !h.fallen).length;
  foot.append(el('span', '', history.length + ' things · ' + (hangOn ? nh + ' hanging · ' : '') + pages.length + ' pages · ' + followed + ' links followed'), el('span', hanging ? 'dang' : '', hanging + ' dangling'));
}
// ---------- the years before, in the map ----------
// The profile has 1,400 pages; the map shows only the stretch picked on the bar of months under it
// (a month, a drag across several, or one of the quick choices). At most PAST_MAX pages, the newest ones.
const PAST_MAX = 240;
const dayStart = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
function defaultRange() {
  if (!prof || !prof.pages.length) return null;
  return { from: dayStart(prof.pages.at(-1).born), to: Date.now(), name: 'last day' };
}
function renderPastMap() {
  if (!prof || !pmap.range) return null;
  const { from, to } = pmap.range;
  let ps = prof.pages.filter(p => p.born >= from && p.born <= to);
  const cut = Math.max(0, ps.length - PAST_MAX);
  ps = ps.slice(cut);
  pmap.pastCount = { shown: ps.length, cut };
  if (!ps.length) return null;
  const ids = new Set(ps.map(p => p.id));
  const evsOf = (p) => (profEvents.get(p.id) || []).filter(e => !/^(visited|looked at) /.test(e.label));
  const laneIds = [...new Set(ps.map(p => p.tab))];
  const lane = new Map(laneIds.map((id, n) => [id, n]));
  const col = new Map(), lastCol = new Map(); let cols = 0;
  ps.forEach(p => {
    let c = lastCol.has(p.tab) ? lastCol.get(p.tab) + 1 : 0;
    if (p.how === 'link' && ids.has(p.from) && col.has(p.from)) c = Math.max(c, col.get(p.from) + 1);
    col.set(p.id, c); lastCol.set(p.tab, c); cols = Math.max(cols, c + 1);
  });
  const LABEL = 16, SHOWN = 3, laneY = []; let y = PAD;
  laneIds.forEach(id => {
    const rows = Math.max(0, ...ps.filter(p => p.tab === id).map(p => { const n = evsOf(p).length; return pmap.pastOpen && pmap.pastOpen.has(p.id) ? n : Math.min(n, SHOWN) + (n > SHOWN ? 1 : 0); }));
    laneY.push(y + LABEL); y += LABEL + NH + (rows ? 6 + rows * ROWH : 0) + GY;
  });
  const pos = (p) => ({ x: PAD + col.get(p.id) * (NW + GX), y: laneY[lane.get(p.tab)] });
  const W = PAD * 2 + cols * (NW + GX) - GX, H = y - GY + PAD;
  const box = el('div', 'pm-box past'); box.style.width = W + 'px'; box.style.height = H + 'px';
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('class', 'pm-svg');
  svg.innerHTML = '<defs><marker id="pah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="ah"/></marker>' +
    '<marker id="pahd" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9z" class="ahd"/></marker></defs>';
  const add = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); svg.appendChild(n); return n; };
  laneIds.forEach((id, n) => {
    const mine = ps.filter(p => p.tab === id), ly = laneY[n];
    const d = new Date(mine[0].born);
    add('text', { x: PAD, y: ly - 7, class: 'pm-lane' }).textContent = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) + ' · ' + clock(mine[0].born);
    if (mine.length > 1) { const a = pos(mine[0]), b = pos(mine.at(-1)); add('line', { x1: a.x + NW / 2, y1: ly + NH / 2, x2: b.x + NW / 2, y2: ly + NH / 2, class: 'pm-track' }); }
  });
  let followed = 0, dang = 0;
  ps.forEach(p => {
    if (p.how !== 'link' || !ids.has(p.from)) return;
    const q = profPage.get(p.from), g = p.status === 'gone';
    followed++; if (g) dang++;
    const a = pos(q), b = pos(p), x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x - 2, y2 = b.y + NH / 2, mx = (x1 + x2) / 2;
    add('path', { d: `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`, class: 'pm-edge' + (g ? ' dangling' : ''), 'marker-end': g ? 'url(#pahd)' : 'url(#pah)' });
    add('circle', { cx: x1, cy: y1, r: 3, class: 'pm-tail' + (g ? ' dangling' : '') });
  });
  box.append(svg);
  ps.forEach(p => {
    const q = pos(p), g = p.status === 'gone';
    const n = el('div', 'pm-node ' + (g ? 'gone' : 'was'));
    n.style.left = q.x + 'px'; n.style.top = q.y + 'px'; n.style.width = NW + 'px'; n.style.height = NH + 'px';
    const dot = el('i'); dot.style.setProperty('--h', hueOf(hostPath(p.url).split('/')[0]));
    const via = p.how === 'link' && p.via ? '“' + short(p.via, 18) + '” · ' : p.how === 'typed' ? 'typed · ' : '';
    const tt = el('div', 'pm-tt'); tt.append(el('b', '', p.title), el('span', '', via + (g ? 'nothing at this address' + (p.code ? ' · ' + p.code : '') : clock(p.born))));
    n.append(dot, tt); n.title = p.url;
    n.addEventListener('click', () => goHere(p.url, { label: 'went back to ' + short(p.title, 16) }));
    box.append(n);
    const evs = evsOf(p);
    if (evs.length) {
      const open = pmap.pastOpen && pmap.pastOpen.has(p.id), shown = open ? evs : evs.slice(-SHOWN);
      const ul = el('ul', 'pm-evs'); ul.style.left = q.x + 'px'; ul.style.top = (q.y + NH + 2) + 'px'; ul.style.width = (NW - 14) + 'px';
      if (shown.length < evs.length) {
        const more = el('li', 'ev-more', '+' + (evs.length - shown.length) + ' earlier');
        more.addEventListener('click', () => { (pmap.pastOpen = pmap.pastOpen || new Set()).add(p.id); renderPointers(); });
        ul.append(more);
      }
      shown.forEach(e => {
        const row = el('li', 'ev off'); const tag = el('span', 'ev-tag'); const d = el('i'); d.style.setProperty('--h', HUE[e.icon] ?? 215);
        tag.append(d, el('span', '', e.label)); row.append(el('span', 'ev-t', clock(e.born)), tag); ul.append(row);
      });
      box.append(ul);
    }
  });
  const f = new Date(ps[0].born), l = new Date(ps.at(-1).born);
  const fmt = (d) => d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  const label = (fmt(f) === fmt(l) ? fmt(f) : fmt(f) + ' – ' + fmt(l)) + ' · ' + ps.length + ' pages · ' + followed + ' links followed' + (dang ? ' · ' + dang + ' dangling' : '');
  return { box, w: W, h: H, label };
}
// the bar of months under the map: how much was opened each month since the start; drag or click to choose what the map shows
function renderYears() {
  const Y = pmap.years;
  Y.textContent = '';
  if (!prof || !prof.pages.length) { Y.hidden = true; return; }
  const first = new Date(prof.pages[0].born), now = new Date();
  const months = [];
  for (let y = first.getFullYear(), m = first.getMonth(); y < now.getFullYear() || (y === now.getFullYear() && m <= now.getMonth()); m++) {
    if (m === 12) { m = 0; y++; }
    months.push({ y, m, from: new Date(y, m, 1).getTime(), to: new Date(y, m + 1, 1).getTime() - 1, n: 0, gone: 0 });
  }
  const idx = (ms) => { const d = new Date(ms); return (d.getFullYear() - months[0].y) * 12 + d.getMonth() - months[0].m; };
  prof.pages.forEach(p => { const o = months[idx(p.born)]; if (o) { o.n++; if (p.status === 'gone') o.gone++; } });
  const max = Math.max(...months.map(o => o.n));
  const left = el('div', 'py-left');
  left.append(el('b', '', 'Before you'));
  const set = (r) => { pmap.range = r; pmap.pastOpen = null; renderPointers(); };
  const last = prof.pages.at(-1).born;
  const quick = [['Last day', () => ({ from: dayStart(last), to: Date.now(), name: 'last day' })],
    ['Last week', () => ({ from: dayStart(last) - 6 * 86400e3, to: Date.now(), name: 'last week' })],
    ['Last month', () => ({ from: dayStart(last) - 29 * 86400e3, to: Date.now(), name: 'last month' })],
    ['Hide', () => null]];
  const qs = el('div', 'py-quick');
  quick.forEach(([label, fn]) => {
    const b = el('button', '', label); b.type = 'button';
    const r = fn(); if ((r && pmap.range && r.name === pmap.range.name) || (!r && !pmap.range)) b.setAttribute('aria-pressed', 'true');
    b.addEventListener('click', () => set(fn())); qs.append(b);
  });
  left.append(qs);
  const info = el('span', 'py-info');
  if (pmap.range && pmap.pastCount) info.textContent = pmap.pastCount.shown ? (pmap.pastCount.cut ? 'showing the newest ' + pmap.pastCount.shown + ' of ' + (pmap.pastCount.shown + pmap.pastCount.cut) + ' pages · pick a shorter stretch to see all' : '') : 'nothing opened then';
  left.append(info);
  const bars = el('div', 'py-bars');
  let lastYear = -1;
  months.forEach((o, i) => {
    const b = el('div', 'py-m');
    const on = pmap.range && o.to >= pmap.range.from && o.from <= pmap.range.to;
    if (on) b.classList.add('on');
    const h = o.n ? 4 + Math.round(Math.sqrt(o.n / max) * 30) : 1;
    const bar = el('i'); bar.style.height = h + 'px'; b.append(bar);
    if (o.gone) b.append(el('u'));
    if (o.y !== lastYear) { b.append(el('span', 'py-y', String(o.y))); lastYear = o.y; b.classList.add('yr'); }
    b.title = new Date(o.from).toLocaleDateString([], { month: 'long', year: 'numeric' }) + ' · ' + o.n + ' pages' + (o.gone ? ' · ' + o.gone + ' led nowhere' : '');
    b.dataset.i = i;
    bars.append(b);
  });
  // drag across months to pick a stretch; a click picks one month
  let a0 = -1;
  const at = (e) => { const t = e.target.closest('.py-m'); return t ? Number(t.dataset.i) : -1; };
  const paint = (i0, i1) => [...bars.children].forEach((c, i) => c.classList.toggle('on', i >= Math.min(i0, i1) && i <= Math.max(i0, i1)));
  bars.addEventListener('pointerdown', (e) => { a0 = at(e); if (a0 < 0) return; bars.setPointerCapture(e.pointerId); paint(a0, a0); });
  bars.addEventListener('pointermove', (e) => {
    if (a0 < 0) return;
    const r = bars.getBoundingClientRect(), i = Math.max(0, Math.min(months.length - 1, Math.floor((e.clientX - r.left) / r.width * months.length)));
    paint(a0, i); bars.dataset.end = i;
  });
  bars.addEventListener('pointerup', () => {
    if (a0 < 0) return;
    const a1 = bars.dataset.end !== undefined ? Number(bars.dataset.end) : a0; delete bars.dataset.end;
    const i0 = Math.min(a0, a1), i1 = Math.max(a0, a1); a0 = -1;
    set({ from: months[i0].from, to: months[i1].to, name: i0 + '-' + i1 });
  });
  Y.append(left, bars);
}
function followPointer(p) {
  // a page still on screen in some tab: go there. Anything else: dereference the old address again.
  const t = tabs.find(tt => tt.page === p);
  if (t) { switchTab(t.id); return; }
  goHere(p.url, { label: (dangling(p) ? 'followed a dangling pointer to ' : 'went back to ') + short(p.title, 14), pending: { from: p.from, text: p.via } });
}

// ---------- the moment a link hands over its address ----------
// The link is outlined; its address lifts off and travels on a thread to the address bar, and waits there
// until the page it points to has arrived. Then an arrow runs from the address down to the new chip under
// the cursor, and the link's outline stays behind as a dashed ghost: the old page is gone, the pointer is not.
const flights = [];
const FLY = 520, HOLD = 250, FADE = 320, WAIT = 12000, MARK = 260;   // MARK: how long the clicked link stays marked
function launchFlight(rect, href) {
  const v = viewsEl.getBoundingClientRect();
  const label = '→ ' + short(hostPath(href), 36);
  ctx.font = FONT;
  const f = { r: { x: v.left + rect.x, y: v.top + rect.y, w: rect.w, h: rect.h }, label, w: Math.ceil(ctx.measureText(label).width) + 22, t0: performance.now(), end: 0, chip: null, gone: false };
  flights.push(f);
  return f;
}
function land(f, chip, gone) {
  if (!f || f.end) return;
  f.chip = chip; f.gone = !!gone;
  f.end = Math.max(performance.now(), f.t0 + FLY) + HOLD;   // hold, then fade
}
function drawFlights() {
  const now = performance.now(), ar = addr.getBoundingClientRect();
  for (let n = flights.length - 1; n >= 0; n--) {
    const f = flights[n], e = now - f.t0;
    if (!f.end && e > WAIT) f.end = now;
    if (f.end && now > f.end + FADE) { flights.splice(n, 1); continue; }
    const fade = f.end ? 1 - Math.max(0, Math.min(1, (now - f.end) / FADE)) : 1;
    const arrived = !!f.chip;
    const col = f.gone ? P.gone : P.accent;
    const sx = f.r.x + f.r.w / 2, sy = f.r.y;
    const ex = ar.left + 14 + f.w / 2, ey = ar.top + ar.height / 2;
    const cx = (sx + ex) / 2, cy = Math.min(sy, ey) - 30 - Math.abs(sx - ex) * .08;
    const k = ease(Math.max(0, Math.min(1, (e - 100) / FLY)));
    const bz = (u) => ({ x: (1 - u) * (1 - u) * sx + 2 * (1 - u) * u * cx + u * u * ex, y: (1 - u) * (1 - u) * sy + 2 * (1 - u) * u * cy + u * u * ey });
    ctx.save();
    ctx.globalAlpha = fade;
    // the clicked link: a quick mark, gone almost at once
    const mk = 1 - Math.min(1, e / MARK);
    if (mk > 0) {
      ctx.save(); ctx.globalAlpha = fade * mk; ctx.strokeStyle = P.yarn || col; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(f.r.x, f.r.y + f.r.h + 2); ctx.lineTo(f.r.x + f.r.w, f.r.y + f.r.h + 2); ctx.stroke();
      ctx.restore();
    }
    // the address goes up to the address bar on a length of red yarn (as on the home page and in the bookmarks)
    const yarnPath = () => { ctx.beginPath(); ctx.moveTo(sx, sy - 2); for (let u = .04; u <= k; u += .04) { const q = bz(u); ctx.lineTo(q.x, q.y); } const q = bz(k); ctx.lineTo(q.x, q.y); };
    const h = bz(k);
    ctx.lineCap = 'round';
    ctx.strokeStyle = P.fuzz || 'rgba(168,24,44,.22)'; ctx.lineWidth = 4.6; yarnPath(); ctx.stroke();
    ctx.strokeStyle = P.yarn || col; ctx.lineWidth = 2.6; yarnPath(); ctx.stroke();
    ctx.strokeStyle = P['yarn-dark'] || col; ctx.globalAlpha = fade * .4; ctx.setLineDash([1.4, 3.6]); yarnPath(); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = fade; ctx.lineCap = 'butt';
    // once the page has arrived: an arrow from the address down to the chip that now hangs for it
    const c = f.chip;
    if (hangOn && c && c.attached && !c.listing && c.dx !== undefined) {
      const top = c.top || TOP, rot = c.drot || 0;
      const tx = c.dx - Math.sin(rot) * (top - 1), ty = c.dy + Math.cos(rot) * (top - 1);
      const bx = h.x, by = h.y + 12;
      const grow = Math.min(1, (now - (f.end - HOLD)) / 400);
      const qx = bx + (tx - bx) * grow, qy = by + (ty - by) * grow;
      ctx.strokeStyle = col; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(bx, by);
      ctx.bezierCurveTo(bx, by + 60 * grow, qx, qy - 60 * grow, qx, qy); ctx.stroke();
      if (grow >= 1) {
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(qx - 4.5, qy - 8); ctx.lineTo(qx + 4.5, qy - 8); ctx.closePath(); ctx.fill();
      }
    }
    // the address itself: a small white paper tag threaded on the yarn through a punched hole, a little askew
    ctx.translate(h.x, h.y); ctx.rotate(-.025);
    ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
    ctx.fillStyle = P.active; ctx.fillRect(-f.w / 2, -13, f.w, 28);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = f.gone ? P.gone : 'rgba(0,0,0,.08)'; ctx.lineWidth = 1; if (f.gone) ctx.setLineDash([4, 3]);
    ctx.strokeRect(-f.w / 2 + .5, -12.5, f.w - 1, 27); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(30,30,34,.55)'; ctx.beginPath(); ctx.arc(0, -8, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = f.gone ? P.gone : P.ink; ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(f.label, 0, 3.5);
    ctx.restore();
  }
}

// ---------- the panel: pointers between pages, and what dangles from each page ----------
// Mode 2 shows it all the time, with no tab bar. Mode 1 shows it only while everything is laid out.
// A page reached through a link hangs under the page that held the link (blue arrow). A typed address or a
// new tab starts its own root, because nothing pointed there. Cutting a page closes it; the arrow into it stays.
// Under each page, on a thin grey thread, hang the things done there: solid while the chip is still on the
// cursor, dashed once it has been let go.
let mode = 1;
const treeEl = $('tree'), dpBtn = $('dp');
let rowEls = new Map();   // history entry -> the element it flies into
const SHOW = 3;           // actions shown per page before "+N earlier"
function setMode(m) {
  if (m === mode) return;
  mode = m;
  document.body.classList.toggle('m2', m === 2);   // the tree slides out from the right (CSS), or back in
  dpBtn.setAttribute('aria-pressed', String(m === 2));
  renderTree();
  stick(m === 2 ? 'switched to the tree' : 'switched to tabs', 'look', .3);
}
dpBtn.addEventListener('click', () => toggleWall());
function refreshAll() {
  pastEl = null; pastOpen.clear();
  tabs.forEach(t => { const s = statusOf.get(t.wcId); if (s) markGone(t); });
  renderTree(); treeEl.scrollTop = 0;
  if (pmap) { pmap.first = true; renderPointers(); }
  const b = treeEl.querySelector('.tr-today'); if (b) { b.classList.remove('spun'); void b.offsetWidth; b.classList.add('spun'); }
}
function renderHead() {
  const head = treeEl.querySelector('.tr-head');
  if (!head) return;
  const nd = pages.filter(p => p.how === 'link' && dangling(p)).length;
  const np = pages.filter(p => p.how === 'link').length;
  const hanging = history.filter(h => h.item && h.item.attached && !h.fallen).length;
  head.textContent = '';
  void hanging; void nd; void np;
  // the side panel is History's List, kept up to date as the visitor browses: one line under the title bar,
  // Today on the left and a small "Expand to all" on the right, which grows it into the whole card
  const t = el('div', 'tr-title');
  const b = el('button', 'tr-expand', 'Expand to all'); b.type = 'button'; b.title = 'All of History: List · Web · Page (H)';
  b.addEventListener('click', () => openWall(false, treeEl.closest('.tr-win')));
  t.append(el('b', 'tr-today-l', 'Today'), b);
  head.append(t);
}
// the side panel's cards say what the List view's cards say: which link led there (or typed, or a new tab),
// and how many times that page turns up across the years
let seenN = null, seenNFor = null;
function timesSeen(url) {
  const k = (u) => String(u).split('#')[0].replace(/\/$/, '');
  if (seenNFor !== prof) { seenNFor = prof; seenN = new Map(); (prof ? prof.pages : []).forEach(p => seenN.set(k(p.url), (seenN.get(k(p.url)) || 0) + 1)); }
  return (seenN.get(k(url)) || 0) + pages.filter(p => k(p.url) === k(url)).length;
}
function howLine(p, otherTab, past) {
  if (isStart(p.url)) return 'new tab';
  const how = p.how === 'link' ? '← “' + short(p.via || 'a link', 22) + '”' + (otherTab ? ' · new tab' : '') : p.how === 'typed' ? 'typed' : hostPath(p.url);
  if (p.status === 'gone') return how + ' · nothing at this address';
  if (p.status === 'closed' && !past) return how + (p.faded ? ' · faded away' : ' · cut');
  return how;
}
function countTag(url, n) { n = n ?? timesSeen(url); return n > 1 ? el('span', 'tn-n', '×' + n) : null; }
// what the side panel has already shown, so only what is new comes in with a movement
// (the panel is drawn afresh on every change: a movement already under way carries on where it was)
const tnSeen = new Map(), evSeen = new WeakMap();
const goOn = (node, cls, t0, ms) => { const dt = performance.now() - t0; if (dt < ms) { node.classList.add(cls); node.style.setProperty('--ago', -dt + 'ms'); } };
function renderTree() {
  if (mode !== 2) return;
  const keep = treeEl.scrollTop;
  rowEls = new Map();
  const ids = new Set(pages.map(p => p.id));
  const kidsOf = new Map(), roots = [];
  const parentOf = (p) => {
    if (p.how === 'link') return p.from && ids.has(p.from.id) ? p.from : null;
    if (p.how === 'other') return p.prev && ids.has(p.prev.id) ? p.prev : null;   // the page moved itself on
    return null;                                                                      // typed or a new tab: a new root
  };
  for (const p of pages) {
    const par = parentOf(p);
    if (par) { if (!kidsOf.has(par.id)) kidsOf.set(par.id, []); kidsOf.get(par.id).push(p); }
    else roots.push(p);
  }
  const evOf = new Map();
  for (const h of history) {
    if (!h.page) continue;
    if (h.page.chip && h.item === h.page.chip) continue;   // a page's own chip is the page box itself
    if (!evOf.has(h.page.id)) evOf.set(h.page.id, []);
    evOf.get(h.page.id).push(h);
  }
  const at = activeTab(), here = at && at.page;
  const node = (p) => {
    const li = el('li', 'tn ' + p.status + (p === here ? ' here' : '') + (p.how === 'link' ? ' ptr' : ''));
    li.dataset.pid = 's' + p.id;   // (the same id the History card gives this page: Open flies it there)
    // a new page drops in on its yarn; one that has just turned out to point at nothing jolts
    let seen = tnSeen.get(p.id);
    if (!seen) tnSeen.set(p.id, seen = { st: p.status, t: performance.now(), drop: 0 });
    else if (seen.st !== 'gone' && p.status === 'gone') seen.drop = performance.now();
    seen.st = p.status;
    goOn(li, 'tn-new', seen.t, 1600);
    if (seen.drop) goOn(li, 'tn-drop', seen.drop, 1200);
    const box = el('div', 'tn-box');
    const dot = el('i'); dot.style.setProperty('--h', hueOf(isStart(p.url) ? 'start' : hostPath(p.url).split('/')[0]));
    const where = isStart(p.url) ? 'new tab' : hostPath(p.url);
    const how = p.how === 'link' && p.via ? '“' + short(p.via, 16) + '” · ' : p.how === 'typed' ? 'typed · ' : '';
    const sub = p.status === 'gone' ? how + 'nothing at this address' : p.status === 'closed' ? how + (p.faded ? 'faded away · ' : 'cut · ') + where : how + where;
    void sub;
    const tt = el('div', 'tt'); tt.append(el('b', '', p.title), el('span', '', howLine(p, p.from && p.from.tab !== p.tab)));
    box.append(dot, tt);
    const cn = countTag(p.url); if (cn) box.append(cn);
    box.title = p.url + '\n' + hms(p.born);
    const owner = tabs.find(t => t.page === p);
    if (owner) {
      const cut = el('span', 'cut'); cut.innerHTML = XSVG; cut.title = 'Cut';
      cut.addEventListener('click', (e) => { e.stopPropagation(); closeTab(owner.id); });
      box.appendChild(cut);
    }
    box.addEventListener('click', () => followPointer(p));
    if (owner) { box.dataset.tab = owner.id; box.style.setProperty('--fade', owner.fade || 0); }
    li.appendChild(box);
    if (p.chip && p.chip.entry) rowEls.set(p.chip.entry, box);

    // what dangles from this page
    const evs = evOf.get(p.id) || [];
    if (evs.length) {
      const all = p.open;
      const shown = all ? evs : evs.slice(-SHOW);
      const ul = el('ul', 'evs');
      if (shown.length < evs.length) {
        const more = el('li', 'ev-more', '+' + (evs.length - shown.length) + ' earlier');
        more.addEventListener('click', () => { p.open = true; renderTree(); });
        ul.appendChild(more);
      }
      shown.forEach(h => {
        const on = h.item && h.item.attached && !h.fallen;
        const row = el('li', 'ev' + (on ? '' : ' off') + (h.struck ? ' struck' : ''));
        if (!evSeen.has(h)) evSeen.set(h, performance.now());
        goOn(row, 'ev-new', evSeen.get(h), 950);
        const tag = el('span', 'ev-tag');
        const d = el('i'); d.style.setProperty('--h', HUE[h.icon] ?? 215);
        tag.append(d, el('span', '', h.label));
        row.append(el('span', 'ev-t', hms(h.born)), tag);
        ul.appendChild(row);
        rowEls.set(h, tag);
      });
      li.appendChild(ul);
    }

    const ks = kidsOf.get(p.id);
    if (ks) { const ul = el('ul', 'tn-kids'); ks.forEach(k => ul.appendChild(node(k))); li.appendChild(ul); }
    return li;
  };
  treeEl.textContent = '';
  const head = el('div', 'tr-head');
  const ul = el('ul', 'tn-roots');
  roots.forEach(r => ul.appendChild(node(r)));
  treeEl.append(head, ul);
  if (prof) treeEl.append(pastTree());
  renderHead();
  treeEl.scrollTop = keep;
  const cur = treeEl.querySelector('.tn.here > .tn-box');
  // bring the page being looked at into the panel's view (only the panel scrolls: scrollIntoView would also move the window)
  if (cur) { const r = cur.getBoundingClientRect(), v = treeEl.getBoundingClientRect(), top = v.top + 90;
    if (r.top < top) treeEl.scrollTop += r.top - top; else if (r.bottom > v.bottom - 12) treeEl.scrollTop += r.bottom - v.bottom + 12; }
}

// ---------- the years before: the profile's own trees, one day at a time ----------
// Built once and kept (1,400 pages); a day's tree is only drawn when it is opened.
let pastEl = null;
const pastOpen = new Set();
function pastTree() {
  if (pastEl) return pastEl;
  pastEl = el('section', 'past');
  const days = new Map();
  prof.pages.forEach(p => { const k = new Date(p.born).toDateString(); if (!days.has(k)) days.set(k, []); days.get(k).push(p); });
  const keys = [...days.keys()].reverse();
  const years = new Set(prof.pages.map(p => new Date(p.born).getFullYear())).size;
  const h = el('div', 'past-h');
  h.append(el('b', '', 'Before you'), el('span', '', prof.persona.name + ' · ' + keys.length + ' days over ' + years + ' years'));
  pastEl.append(h);
  let shown = 0;
  const addDays = (n) => {
    keys.slice(shown, shown + n).forEach((k, i) => {
      const ps = days.get(k);
      const d = el('details', 'pday');
      const gone = ps.filter(p => p.status === 'gone').length;
      const sm = el('summary');
      sm.append(el('span', 'pday-d', shortDay(ps[0].born)), el('span', 'pday-n', ps.length + (ps.length === 1 ? ' page' : ' pages')));
      if (gone) sm.append(el('span', 'dang', gone + ' dangling'));
      d.append(sm);
      d.addEventListener('toggle', () => { if (d.open) { pastOpen.add(k); if (d.children.length === 1) d.append(pastDay(ps)); } else pastOpen.delete(k); });
      if (shown + i === 0 || pastOpen.has(k)) d.open = true;
      more.before(d);
    });
    shown += n;
    more.hidden = shown >= keys.length;
    more.textContent = 'Show older days · ' + (keys.length - shown);
  };
  const more = el('button', 'past-more'); more.type = 'button';
  more.addEventListener('click', () => addDays(30));
  pastEl.append(more);
  addDays(30);
  return pastEl;
}
function shortDay(ms) {
  const d = new Date(ms), t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((t - new Date(ms).setHours(0, 0, 0, 0)) / 86400e3);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString([], Object.assign({ weekday: 'short', month: 'short', day: 'numeric' }, d.getFullYear() === t.getFullYear() ? {} : { year: 'numeric' }));
}
function pastDay(ps) {
  const ids = new Set(ps.map(p => p.id)), kids = new Map(), roots = [];
  ps.forEach(p => {
    const par = p.how === 'link' ? p.from : p.how === 'other' ? p.prev : null;
    if (par && ids.has(par)) { if (!kids.has(par)) kids.set(par, []); kids.get(par).push(p); } else roots.push(p);
  });
  const node = (p) => {
    const li = el('li', 'tn ' + p.status + (p.how === 'link' ? ' ptr' : '')); li.dataset.pid = 'p' + p.id;
    const box = el('div', 'tn-box');
    const dot = el('i'); dot.style.setProperty('--h', hueOf(hostPath(p.url).split('/')[0]));
    const how = p.how === 'link' && p.via ? '“' + short(p.via, 16) + '” · ' : p.how === 'typed' ? 'typed · ' : '';
    void how;
    const tt = el('div', 'tt'); tt.append(el('b', '', p.title), el('span', '', howLine(p, false, true) + ' · ' + clock(p.born)));
    box.append(dot, tt); box.title = p.url;
    const cn = countTag(p.url, (seenN && seenN.get(String(p.url).split('#')[0].replace(/\/$/, ''))) || timesSeen(p.url)); if (cn) box.append(cn);
    box.addEventListener('click', () => goHere(p.url, { label: 'went back to ' + short(p.title, 16) }));
    li.append(box);
    const evs = (profEvents.get(p.id) || []).filter(e => !/^(visited|looked at) /.test(e.label))   // the page box already says it was visited;
    if (evs.length) {
      const ul = el('ul', 'evs');
      evs.slice(-3).forEach(e => { const row = el('li', 'ev off'); const tag = el('span', 'ev-tag'); const d = el('i'); d.style.setProperty('--h', HUE[e.icon] ?? 215); tag.append(d, el('span', '', e.label)); row.append(el('span', 'ev-t', clock(e.born)), tag); ul.append(row); });
      if (evs.length > 3) ul.prepend(el('li', 'ev-more', '+' + (evs.length - 3) + ' earlier'));
      li.append(ul);
    }
    const ks = kids.get(p.id);
    if (ks) { const ul = el('ul', 'tn-kids'); ks.forEach(k => ul.append(node(k))); li.append(ul); }
    return li;
  };
  const ul = el('ul', 'tn-roots'); roots.forEach(r => ul.append(node(r)));
  return ul;
}

// ---------- pointer from the main process, shaking, keyboard ----------
let dir = 0, travel = 0, flips = [];
host.onPointer((p) => {
  const dx = p.x - ptr.x, dy = p.y - ptr.y;
  ptr.x = p.x; ptr.y = p.y; ptr.inside = p.inside;
  if (Math.abs(dx) + Math.abs(dy) > 2) { touch(); lastMove = performance.now(); }
  if (dx) {
    const s = Math.sign(dx);
    if (s === dir) travel += Math.abs(dx);
    else { if (travel > 50) flips.push(performance.now()); dir = s; travel = Math.abs(dx); }
    const now = performance.now();
    flips = flips.filter(t => now - t < 700);
    if (flips.length >= 5) {                       // a hard shake loses the oldest hanging thing
      const leaf = live().filter(i => kids(i) === 0).sort((a, b) => (a.pointer - b.pointer) || (a.born - b.born))[0];   // pointers hold on longest
      if (leaf) drop(leaf);
      flips = [];
    }
  }
});
// ---------- the profile: whose browser this is, their bookmarks, their history ----------
// main.js loads persona/profile.json (years of use, moved so the last session ended a few minutes ago).
let prof = null;
const profPage = new Map(), profEvents = new Map();
function normUrl(u) { return String(u).split('#')[0].replace(/^http:/, 'https:').replace(/\/\/www\./, '//').replace(/\/$/, ''); }
const bmbar = $('bmbar'), meBtn = $('me');
let popEl = null, veil = null;
const dayName = (ms) => {
  const d = new Date(ms), today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - new Date(d).setHours(0, 0, 0, 0)) / 86400e3);
  const long = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  return diff === 0 ? 'Today · ' + long : diff === 1 ? 'Yesterday · ' + long : long;
};
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const favOf = (url) => { const f = el('i', 'fav'); f.style.setProperty('--h', hueOf(hostPath(url).split('/')[0])); return f; };

host.profile().then((p) => {
  if (!p) { document.body.classList.add('noprof'); return; }
  prof = p;
  p.pages.forEach(x => profPage.set(x.id, x));
  p.events.forEach(e => { if (!e.page) return; const a = profEvents.get(e.page) || []; a.push(e); profEvents.set(e.page, a); });
  renderBookmarks(); renderMe(); renderTree();
});
host.onMenu((what) => {
  if (what === 'history') openBrowsing('#history');
  else if (what === 'kept') openKeptWin();
  else if (what === 'bookmarks') document.body.classList.toggle('nobm');
  else if (what === 'allBookmarks') openAllBookmarks();
});

// History's side panel hangs from the History button like the profile card from its avatar: red yarn down to a
// steel pin through the card's top edge, right under the button
function hangSide(drop) {
  document.querySelectorAll('.side-tie, .side-pin').forEach(n => n.remove());
  const win = document.querySelector('.tr-win'); if (!win || mode !== 2) return;
  const w = win.getBoundingClientRect(); if (w.width < 40) return;
  const r = dpBtn.getBoundingClientRect(), bx = r.left + r.width / 2;
  const x = Math.max(w.left + 24, Math.min(w.right - 18, bx)), y0 = r.bottom - 3, y1 = w.top + 10;
  const NS = 'http://www.w3.org/2000/svg', tie = document.createElementNS(NS, 'svg'); tie.setAttribute('class', 'bmm-tie side-tie');
  const x0 = Math.min(bx, x) - 30, tw = Math.abs(bx - x) + 60, h = Math.max(1, y1 - y0);
  tie.setAttribute('width', tw); tie.setAttribute('height', h); Object.assign(tie.style, { width: tw + 'px', height: h + 'px', left: x0 + 'px', top: y0 + 'px' });
  const ax = bx - x0, cx = x - x0;
  // (a little slack in it: a filter on a dead-straight line has no width to work in, and draws nothing)
  const d = `M ${ax.toFixed(1)} 0 C ${(ax + 3).toFixed(1)} ${(h * .55).toFixed(1)}, ${(cx + 3).toFixed(1)} ${(h * .45).toFixed(1)}, ${cx.toFixed(1)} ${h.toFixed(1)}`;
  for (const c of ['yf', 'ys', 'yt']) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', c); tie.append(p); }
  const pin = el('i', 'bmm-tie wall-pin side-pin'); pin.style.left = (x - 5) + 'px'; pin.style.top = (y1 - 5) + 'px';
  document.body.append(tie, pin);
  if (!drop || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // it drops onto the yarn, swings a little, and settles
  win.style.transformOrigin = (x - w.left) + 'px 0';
  tie.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)' }], { duration: 160, easing: 'ease-in' });
  pin.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 140, fill: 'backwards' });
  win.animate([
    { transform: 'translateY(-60px) rotate(-2deg)', opacity: 0, easing: 'cubic-bezier(.5,0,.9,.6)' },
    { transform: 'translateY(8px) rotate(1.2deg)', opacity: 1, offset: .5, easing: 'ease-in-out' },
    { transform: 'translateY(-2px) rotate(-.5deg)', offset: .75 }, { transform: 'none' }], { duration: 900, delay: 120, fill: 'backwards' });
}
addEventListener('resize', () => hangSide());
function closePop() { const sw = treeEl && treeEl.closest('.tr-win');
  if (popEl && popEl.classList.contains('wall-pop') && sw && sw.style.visibility === 'hidden') {
    const w = popEl; w.style.pointerEvents = 'none'; popEl = null;
    if (!sideMorph(sw, w, true)) { w.remove(); sw.style.visibility = ''; document.querySelectorAll('.side-tie, .side-pin').forEach(n => n.style.visibility = ''); }
  }
  if (popEl && popEl.classList.contains('wall-pop') && !matchMedia('(prefers-reduced-motion: reduce)').matches) { const w = popEl; w.style.pointerEvents = 'none'; w.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(' + Math.round(innerHeight * .45) + 'px) rotate(3deg)', opacity: 0 }], { duration: 420, easing: 'cubic-bezier(.5,0,.9,.5)', fill: 'forwards' }).finished.then(() => w.remove(), () => w.remove()); popEl = null; } if (popEl) popEl.remove(); if (veil) veil.remove(); popEl = veil = null; document.querySelectorAll('.bmm-tie:not(.nudge-tie):not(.nudge-pin):not(.side-tie):not(.side-pin), .bmi-fallen').forEach(t => t.remove()); bmbar.querySelectorAll('.bmf.on').forEach(b => b.classList.remove('on')); }
function openPop(anchor, node, alignRight) {
  closePop();
  // a clear sheet over the pages, so a click anywhere (even inside a page) closes the menu
  veil = el('div', 'veil'); veil.addEventListener('mousedown', closePop); document.body.append(veil);
  popEl = node; popEl.classList.add('pop'); document.body.append(popEl);
  const r = anchor.getBoundingClientRect(), w = popEl.offsetWidth;
  popEl.style.top = (r.bottom + 4) + 'px';
  popEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, alignRight ? r.right - w : r.left)) + 'px';
}
function openBookmark(b, e) {
  closePop();
  if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1)) {
    openTab(b.url, { label: 'opened bookmark ' + short(b.title, 18) + ' in a new tab', background: !e.shiftKey });
    return;
  }
  const t = activeTab();
  stick('opened bookmark ' + short(b.title, 18), 'open', .8);
  if (!t) { openTab(b.url, { silent: true }); return; }
  takePending(t); t.typed = true; t.histMove = false;
  navigateTo(t, b.url);
}

// ---------- a folder opens as a thread with its bookmarks tied on ----------
// Every time a folder opens: the thread drops from the folder button and every bookmark drops onto it,
// a knot on the thread: point. A dead bookmark slips off its knot and swings on a short red string: dangle.
// Then it decays as far as it has had time to: time since the archive last saw anything at that address
// (or since it was saved, if never archived). A year or so: barely. Seven: nearly gone. Eight or more:
// it falls off the string and vanishes, and only the string is left hanging (hover it for what was there).
const YEAR = 365.25 * 24 * 3600e3;
const wbMs = (ts) => Date.UTC(+ts.slice(0, 4), +ts.slice(4, 6) - 1, +ts.slice(6, 8));
function decayOf(b) {
  const since = b.last ? wbMs(b.last) : b.saved;
  const yrs = Math.max(0, (Date.now() - since) / YEAR);
  return { yrs, d: Math.max(0, Math.min(1, (yrs - 1) / 7)), vanish: yrs >= 8 };
}
const HANG = (deg, d = 0) => `rotate(${deg}deg) translateY(${4 * d}px)`;
// A copy of the bookmark leaves the menu at the spot where it hung and falls to the bottom of the window.
// Resolves as soon as it has left (so the menu can close up behind it); the copy lands and fades on its own.
function dropToFloor(body, keep, n = 0, onClick) {
  const rb = body.getBoundingClientRect();
  const g = el('div', 'bmi dead bmi-fallen');
  g.append(body.cloneNode(true));
  g.firstChild.style.cssText = '';
  g.style.left = rb.left + 'px'; g.style.top = rb.top + 'px'; g.style.width = rb.width + 'px';
  document.body.append(g);
  body.style.visibility = 'hidden';
  const gh = g.offsetHeight, D = Math.max(40, innerHeight - 6 - rb.top - gh);
  const tilt = (Math.random() < .5 ? -1 : 1) * (7 + Math.random() * 6);
  const t = Math.round(380 + Math.sqrt(D) * 22);
  // each lands a little apart from the last, and lies a little askew
  const dx = (n % 2 ? 1 : -1) * (30 + n * 46) + (Math.random() - .5) * 30, lie = (Math.random() - .5) * 7;
  // falling, faster and faster, turning a little; a hard landing; one bounce; flat on the floor
  const land = g.animate([
    { transform: 'translate(0, 0) rotate(0deg)', opacity: .7, easing: 'cubic-bezier(.5,0,1,.5)' },
    { transform: `translate(${dx * .8}px, ${D}px) rotate(${tilt}deg)`, opacity: .9, offset: .72, easing: 'cubic-bezier(0,.5,.5,1)' },
    { transform: `translate(${dx * .92}px, ${D - 22}px) rotate(${tilt * .35}deg)`, offset: .86, easing: 'cubic-bezier(.5,0,1,.5)' },
    { transform: `translate(${dx}px, ${D}px) rotate(${lie}deg)`, offset: .96 },
    { transform: `translate(${dx}px, ${D}px) rotate(${lie}deg)`, opacity: .9 }], { duration: t / .72, fill: 'forwards' });
  if (keep) {
    // it stays where it fell, and can still be picked up (clicked) until the folder closes
    land.finished.then(() => { g.classList.add('on-floor'); if (onClick) g.addEventListener('click', onClick); }, () => {});
    return { finished: new Promise(res => setTimeout(res, 260)) };
  }
  land.finished.then(() => g.animate([
    { opacity: .9, filter: 'blur(0px)', transform: `translate(${dx}px, ${D}px) rotate(${lie}deg)` },
    { opacity: 0, filter: 'blur(3px)', transform: `translate(${dx}px, ${D + 4}px) rotate(${lie}deg) scaleY(.9)` }],
    { duration: 6000, delay: 2000, easing: 'cubic-bezier(.3,0,.6,1)', fill: 'forwards' }).finished).then(() => g.remove(), () => g.remove());
  return { finished: new Promise(res => setTimeout(res, 260)) };
}
// the fork: a second length of yarn that leaves the main one just above the first forked card,
// bends out to the right, and runs on down through the holes of the forked cards
const FORK_GAP = 112, FORK_DX = 64; // DX: the forked cards still overlap the main yarn a little
function forkYarn(m, rope, rows) {
  const NS = 'http://www.w3.org/2000/svg';
  const first = rows[0], last = rows[rows.length - 1];
  // the fork starts just under the card above, in the open, where it can be seen
  const prev = first.previousElementSibling && first.previousElementSibling.classList.contains('bmi') ? first.previousElementSibling : null;
  const y1 = first.offsetTop + 8, y0 = prev ? prev.offsetTop + prev.offsetHeight + 6 : Math.max(0, y1 - FORK_GAP - 20), yEnd = last.offsetTop + last.offsetHeight - 12;
  const x0 = 150 + rope._xAt(y0), x1 = 150 + FORK_DX;
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'bmm-yarn bmm-fork');
  const h = Math.round(yEnd - y0);
  svg.setAttribute('width', 470); svg.setAttribute('height', h); svg.style.top = y0 + 'px'; svg.style.height = h + 'px';
  const Y = (y) => (y - y0).toFixed(1);
  // it leaves the yarn going down, and comes into the card going down: one long, even S, already straight
  // well before it reaches the first card's top edge
  // it leaves the main yarn at a slant (as a strand pulled off it would), and gravity bends it down; below,
  // it hangs in its own slow, slight curve, and the cards follow it
  const yA = y1 - 24, h0 = yA - y0;
  const sway = (y) => 3.5 * Math.sin((y - yA) / 260 * Math.PI) ;
  let d = `M ${x0.toFixed(1)} 0 C ${(x0 + (x1 - x0) * .3).toFixed(1)} ${Y(y0 + h0 * .4)}, ${x1} ${Y(yA - h0 * .55)}, ${x1} ${Y(yA)}`;
  for (let y = yA + 8; y <= yEnd + 8; y += 8) d += ` L ${(x1 + sway(y)).toFixed(1)} ${Y(y)}`;
  for (const c of ['yf', 'ys', 'yt']) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', c); svg.appendChild(p); }
  rope.after(svg);
  rows.forEach(row => { row.querySelector('.bmi-in').style.translate = (FORK_DX + sway(row.offsetTop + 8)).toFixed(1) + 'px 0'; });
  return svg;
}
// a length of red yarn hanging down, in a slow, slight curve (the same every time for the same seed).
// svg._xAt(y) says how far it has wandered from straight at that height, so cards can hang along it.
function yarn(h, cls, seed, amp = 7) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', cls);
  svg.setAttribute('width', 60); svg.setAttribute('height', Math.max(1, Math.round(h))); svg.style.height = Math.round(h) + 'px';
  const ph = (Math.sin(seed * 12.9898) * 43758.5453) % 1 * 6.283, len = 300 + (seed % 5) * 40;
  const xAt = (y) => amp * Math.sin(y / len * 6.283 * .5 + ph) * Math.min(1, y / 120);
  let d = '';
  for (let y = 0; y <= h + 8; y += 8) d += (y ? ' L ' : 'M ') + (30 + xAt(y)).toFixed(1) + ' ' + y;
  for (const c of ['yf', 'ys', 'yt']) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', c); svg.appendChild(p); }
  svg._xAt = xAt;
  return svg;
}
function hangFolder(f, btn, m) {
  // the page behind goes out of focus, from just under the bookmarks bar down
  if (veil) { veil.classList.add('blur'); veil.style.setProperty('--veil-top', bmbar.getBoundingClientRect().bottom + 'px'); }
  const full = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  // line the rope up under the folder icon
  const r = btn.getBoundingClientRect(), pr = m.getBoundingClientRect();
  const left = Math.max(8, Math.min(innerWidth - pr.width - 8, r.left + 16 - 150));
  m.style.left = left + 'px';
  const tie = yarn(pr.top - r.bottom + 10, 'bmm-tie', 1, 0);
  tie.style.left = (left + 120) + 'px'; tie.style.top = (r.bottom - 4) + 'px';
  document.body.append(tie);
  // the rope runs on down through the folder, behind the cards, and a little past the last one
  // the moved (orange) and unsure (grey) ones no longer hang on the line they were tied to: they hang on a fork
  // that branches off the yarn to the right. Give the branch room to bend away before its first card.
  const forked = [...m.querySelectorAll('.bmi.moved, .bmi.unsure')];
  if (forked.length) forked[0].style.marginTop = FORK_GAP + 'px';
  const rope = yarn(m.scrollHeight + 30, 'bmm-yarn', f.length); m.prepend(rope);
  // each card hangs where the yarn is at the height of its hole
  m.querySelectorAll('.bmi').forEach((row) => { row.querySelector('.bmi-in').style.translate = rope._xAt(row.offsetTop + 8).toFixed(1) + 'px 0'; });
  const fork = forked.length ? forkYarn(m, rope, forked) : null;
  const head = m.querySelector('.bmm-h');
  const rows = [...m.querySelectorAll('.bmi')];
  const dead = rows.filter(row => row.classList.contains('dead'));
  const mon = (ms) => new Date(ms).toLocaleDateString([], { month: 'short', year: 'numeric' });
  let vanishedN = 0;
  const countVanished = () => {
    vanishedN++;
    const span = head.lastChild, rest = dead.length - vanishedN, em = span.querySelector('em');
    if (em) em.textContent = rest ? rest + ' dangling' : '';
    let g = span.querySelector('.gone-n');
    if (!g) { g = el('span', 'gone-n'); span.append(g); }
    g.textContent = (rest ? ' · ' : '') + vanishedN + ' vanished';
  };
  const decayed = (d) => ({ opacity: 1 - .7 * d, filter: `blur(${(1.3 * d).toFixed(2)}px) grayscale(${d.toFixed(2)})` });
  const endState = (row, dc) => {
    row.querySelector('.bmi-in').style.transform = HANG(16 + 8 * dc.d, dc.d);
    Object.assign(row.querySelector('.bmi-body').style, decayed(dc.d));
  };
  const vanish = (row, onFloor) => {
    const b = row._b;
    row.style.height = row.offsetHeight + 'px';
    row.classList.add('vanished');
    row.querySelector('.bmi-in').style.transform = 'none';
    row.addEventListener('click', (e) => {
      e.stopImmediatePropagation();
      if (b.last) { closePop(); goHere('https://web.archive.org/web/' + b.last + '/' + b.url, { label: 'opened the last copy of ' + short(b.title, 14) }); }
    }, true);
    if (onFloor) { row.title = b.title + ' — fell off the yarn; it is lying on the floor below.'; countVanished(); return; }
    row.title = b.title + ' — vanished. It had dangled since ' + mon(b.last ? wbMs(b.last) : b.saved) + (b.last ? ' (the last copy). Click to open that copy.' : ', and was never archived.');
    countVanished();
  };
  if (!full) {
    dead.forEach(row => { const dc = decayOf(row._b); if (dc.vanish) vanish(row); else endState(row, dc); });
    return;
  }
  // 1. the rope drops out of the folder and on down; the fork grows out of it when the yarn gets there
  if (fork) fork.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)' }],
    { duration: 380 + forked.length * 42, delay: 120 + rows.indexOf(forked[0]) * 42, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'backwards' });
  tie.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 120, easing: 'ease-in' });
  rope.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.02)', offset: .85 }, { transform: 'scaleY(1)' }], { duration: 260 + rows.length * 42, delay: 100, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'backwards' });
  head.animate([{ transform: 'translateY(-12px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, delay: 140, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'backwards' });
  // 2. it runs on down, and each bookmark drops onto it in turn and swings a little before it settles.
  //    A dead one lands on the thread like the others, for a moment.
  const step = 42;
  rows.forEach((row, i) => {
    const at = 200 + i * step, dead = row.classList.contains('dead');
    const inner = row.querySelector('.bmi-in');
    const skew = inner.style.getPropertyValue('--r') || '0deg';
    const on = dead ? 'rotate(0deg) translateY(0px)' : `rotate(${skew})`;
    inner.animate([
      { transform: dead ? 'rotate(0deg) translateY(-14px)' : `translateY(-14px) rotate(${skew})`, opacity: 0 },
      { transform: on, opacity: 1 }], { duration: 560, delay: at, easing: 'ease-out', fill: dead ? 'both' : 'backwards' });
  });
  // 3. the dead ones slip off their knots and swing on their strings, a long time, before they come to rest
  const settled = 200 + rows.length * step + 560;
  // a long folder: the dangling ones are at the bottom, out of sight. Bring them into view before they slip.
  if (dead.length) setTimeout(() => {
    const lastDead = dead[dead.length - 1];
    if (m.isConnected && lastDead.offsetTop + lastDead.offsetHeight + 30 > m.scrollTop + m.clientHeight) m.scrollTo({ top: m.scrollHeight, behavior: 'smooth' });
  }, settled - 300);
  // the moved ones (orange) still point somewhere, just not where they were tied: they hang on, but loosely,
  // swinging a while and coming to rest a little crooked
  rows.filter(row => row.classList.contains('moved')).forEach((row, n) => {
    const inner = row.querySelector('.bmi-in'), skew = parseFloat(inner.style.getPropertyValue('--r')) || 0;
    const rest = (n % 2 ? -1 : 1) * 4;
    const swing = [skew, rest];
    inner.animate(swing.map((a, i) => ({ transform: `rotate(${a}deg)`, easing: 'ease-in-out' })), { duration: 700, delay: settled - 300 + n * 160, fill: 'forwards' })
      .finished.then((an) => { if (!row.isConnected) return; inner.style.setProperty('--r', rest + 'deg'); an.cancel(); }, () => {});
  });
  dead.forEach((row, n) => {
    const inner = row.querySelector('.bmi-in'), body = row.querySelector('.bmi-body');
    const dc = decayOf(row._b), rest = 3 + 4 * dc.d, skew = parseFloat(inner.style.getPropertyValue('--r')) || 0;
    const slip = settled + (dead.length - 1 - n) * 220; // the bottom one first, then up
    // its torn hole won't hold it still: it swings on the yarn about where its weight settles it, wide at first, less and less
    const swing = [skew, rest];
    const hang = inner.animate(swing.map((a, i) => ({ transform: HANG(a, 0), easing: i ? 'ease-in-out' : 'cubic-bezier(.5,0,.9,.6)' })),
      { duration: 700, delay: slip, fill: 'forwards' });
    hang.finished.then(() => {
      if (!row.isConnected) return;
      inner.getAnimations().forEach(a => a !== hang && a.cancel());
      inner.style.transform = HANG(rest); hang.cancel();
      // 4. the hole tears through: it drops straight off the yarn to the floor of the window,
      //    lies there a while, and slowly is gone. Its place on the yarn stays empty (the yarn does not move).
      dropToFloor(body, false, n);
      vanish(row);
    }).catch(() => {});
  });
}

function renderBookmarks() {
  bmbar.textContent = '';
  const folders = [...new Set(prof.bookmarks.map(b => b.folder))];
  folders.forEach((f) => {
    const items = prof.bookmarks.filter(b => b.folder === f);
    const btn = el('button', 'bmf'); btn.type = 'button';
    btn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><path d="M1.8 4.2c0-.8.6-1.4 1.4-1.4h3l1.4 1.6h5.2c.8 0 1.4.6 1.4 1.4v6.1c0 .8-.6 1.4-1.4 1.4H3.2c-.8 0-1.4-.6-1.4-1.4z"/></svg>';
    btn.append(el('span', '', f));
    const nd = items.filter(b => b.kind === 'dead').length;
    if (nd) { const c = el('em', 'bmf-n', String(nd)); c.title = nd + ' of these point at nothing now'; btn.append(c); }
    btn.addEventListener('click', () => {
      if (btn.classList.contains('on')) { closePop(); return; }
      const m = el('div', 'bmm');
      // the folder, how many, how many point at nothing now
      const head = el('div', 'bmm-h'); head.append(el('b', '', f), el('span', '', items.length + (nd ? ' · ' : '')));
      if (nd) head.lastChild.append(el('em', '', nd + ' dangling'));
      m.append(head);
      const mon = (ms) => new Date(ms).toLocaleDateString([], { month: 'short', year: 'numeric' });
      const wb = (ts) => new Date(Date.UTC(+ts.slice(0, 4), +ts.slice(4, 6) - 1, +ts.slice(6, 8))).toLocaleDateString([], { month: 'short', year: 'numeric' });
      // green on top, orange in the middle, then the unsure, the dangling at the bottom
      const RANK = { alive: 0, moved: 1, unsure: 2, dead: 3 };
      // and among the dangling, the longest dangling lowest, so the bottom of a folder is where things vanish
      items.slice().sort((a, c) => ((RANK[a.kind || 'alive'] ?? 0) - (RANK[c.kind || 'alive'] ?? 0)) || (a.kind === 'dead' && c.kind === 'dead' ? decayOf(a).yrs - decayOf(c).yrs : 0)).forEach((b) => {
        const k = b.kind || 'alive';
        const row = el('div', 'bmi ' + k); row.tabIndex = 0; row.setAttribute('role', 'button');
        row.title = b.url;
        const dot = el('span', 'bmi-dot');
        const tx = el('div', 'bmi-tx');
        tx.append(el('span', 'tt', b.title));
        const meta = el('div', 'bmi-m');
        meta.append('saved ' + mon(b.saved) + ' · ');
        if (k === 'dead') {
          meta.append(el('span', 'why', b.reason || 'nothing there'));
          if (b.last) {
            meta.append(' · ');
            const a = el('a', 'wb', 'last copy ' + wb(b.last) + ' ↗'); a.href = '#';
            a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); closePop(); goHere('https://web.archive.org/web/' + b.last + '/' + b.url, { label: 'opened the last copy of ' + short(b.title, 14) }); });
            meta.append(a);
          } else meta.append(' · ', el('span', 'never', 'never archived'));
        } else if (k === 'moved') meta.append(el('span', 'why', 'now goes to ' + (b.now || 'somewhere else')));
        else if (k === 'unsure') meta.append(el('span', 'why', 'not sure: ' + (b.reason || 'no clear answer')));
        else meta.append(el('span', 'why', 'still there'));
        tx.append(meta);
        // inner: what swings. A dead one hangs from its knot on a short string (bmi-str) with the body under it
        const inner = el('div', 'bmi-in'), body = el('div', 'bmi-body'); body.append(dot, tx);
        // each card hangs a little askew on the yarn, the same way each time
        const sk = Math.sin((b.title.length * 7.1 + b.saved / 8.64e7) * 12.9898) * 43758.5453;
        inner.style.setProperty('--r', ((sk - Math.floor(sk)) * 5 - 2.5).toFixed(2) + 'deg');
        if (k === 'dead') inner.append(el('i', 'bmi-str'));
        inner.append(body);
        row.append(inner);
        row._b = b;
        row.addEventListener('click', (e) => openBookmark(b, e));
        row.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); openBookmark(b, e); } });
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter') openBookmark(b); });
        m.append(row);
      });
      openPop(btn, m);
      btn.classList.add('on');
      hangFolder(f, btn, m);
    });
    bmbar.append(btn);
  });
  const all = el('button', 'bmf bmall'); all.type = 'button';
  all.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><path d="M1.8 4.2c0-.8.6-1.4 1.4-1.4h3l1.4 1.6h5.2c.8 0 1.4.6 1.4 1.4v6.1c0 .8-.6 1.4-1.4 1.4H3.2c-.8 0-1.4-.6-1.4-1.4z"/></svg>';
  all.append(el('span', '', 'All Bookmarks'));
  all.addEventListener('click', openAllBookmarks);
  bmbar.append(all);
}

function renderMe() {
  const P = prof.persona;
  meBtn.hidden = false;
  meBtn.textContent = P.name.trim().charAt(0).toUpperCase();
  meBtn.title = P.name;
  meBtn.onclick = () => {
    if (popEl && popEl.classList.contains('mecard')) { closePop(); return; }
    // one paper card, hung by its top right corner from a red yarn that drops straight from the profile button
    const c = el('div', 'mecard me1');
    const days = new Set(prof.pages.map(p => new Date(p.born).toDateString())).size;
    const top = el('div', 'me-top');
    top.append(el('div', 'me-av', meBtn.textContent));
    const who = el('div'); who.append(el('b', '', P.name), el('span', '', P.role)); if (P.lab) who.append(el('span', '', P.lab)); top.append(who);
    c.append(top, el('p', 'me-since', 'Active since ' + P.since + ' · ' + days.toLocaleString() + ' days of browsing'));
    // each count is the door to what it counts
    const rows = el('div', 'me-rows');
    const row = (n, label, title, fn) => {
      const r = el('button', 'me-r'); r.type = 'button'; r.title = title;
      r.append(el('b', '', n.toLocaleString()), el('span', '', label), el('i', '', title + ' →'));
      r.addEventListener('click', () => { closePop(); fn(); }); rows.append(r); return r;
    };
    row(prof.bookmarks.length, 'bookmarks', 'All Bookmarks', openAllBookmarks);
    row(prof.pages.length + pages.length, 'pages visited', 'Browsing History', showMap);
    const kept = row((prof.kept || []).length || '—', 'kept copies', 'Wayback Machine', openKeptWin);
    host.keptList().then(k => { kept.querySelector('b').textContent = k.length; });
    c.append(rows);
    titlebar(c, P.name, closePop);
    openPop(meBtn, c, true);
    if (veil) { veil.classList.add('blur'); veil.style.setProperty('--veil-top', bmbar.getBoundingClientRect().bottom + 'px'); }
    const r = meBtn.getBoundingClientRect(), x = r.left + r.width / 2, PIN = 16;
    const y = bmbar.getBoundingClientRect().bottom + 26;
    c.style.top = y + 'px'; c.style.left = Math.max(8, x + PIN - c.offsetWidth) + 'px';
    const tie = yarn(y - r.bottom + 8, 'bmm-tie', 7, 1.4); tie.style.left = (x - 30) + 'px'; tie.style.top = (r.bottom - 3) + 'px';
    const pin = el('i', 'bmm-tie wall-pin'); pin.style.left = (x - 5) + 'px'; pin.style.top = (y + 5) + 'px';
    document.body.append(tie, pin);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    c.style.transformOrigin = (c.offsetWidth - PIN) + 'px 10px';
    tie.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 140, easing: 'ease-in' });
    pin.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 100, delay: 130, fill: 'backwards' });
    c.animate([
      { transform: 'translateY(-40px) rotate(4deg)', opacity: 0, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: 'translateY(5px) rotate(-3deg)', opacity: 1, offset: .45, easing: 'ease-in-out' },
      { transform: 'rotate(1.8deg)', offset: .68, easing: 'ease-in-out' },
      { transform: 'rotate(-.8deg)', offset: .86, easing: 'ease-in-out' },
      { transform: 'rotate(0deg)' }], { duration: 1000, delay: 100, fill: 'backwards' });
  };
}
// any menu made of .bmi cards hangs from its button the way a bookmark folder does (without the decay):
// the page behind blurs, a yarn drops from the button (slanting over if the menu can't sit right under it),
// runs down through the cards, and the cards drop onto it one by one
function hangMenu(btn, m, seed) {
  if (veil) { veil.classList.add('blur'); veil.style.setProperty('--veil-top', bmbar.getBoundingClientRect().bottom + 'px'); }
  const r = btn.getBoundingClientRect(), pr = m.getBoundingClientRect(), bx = r.left + r.width / 2;
  const left = Math.max(8, Math.min(innerWidth - pr.width - 8, bx - 150));
  m.style.left = left + 'px';
  const ropeX = left + 150, y0 = r.bottom - 4, y1 = m.getBoundingClientRect().top + 34;
  const NS = 'http://www.w3.org/2000/svg';
  const tie = document.createElementNS(NS, 'svg'); tie.setAttribute('class', 'bmm-tie');
  const x0 = Math.min(bx, ropeX) - 30, w = Math.abs(bx - ropeX) + 60, h = Math.max(1, y1 - y0);
  tie.setAttribute('width', w); tie.setAttribute('height', h); tie.style.width = w + 'px'; tie.style.height = h + 'px';
  tie.style.left = x0 + 'px'; tie.style.top = y0 + 'px';
  const ax = bx - x0, cx = ropeX - x0;
  const dpath = `M ${ax.toFixed(1)} 0 C ${ax.toFixed(1)} ${(h * .55).toFixed(1)}, ${cx.toFixed(1)} ${(h * .45).toFixed(1)}, ${cx.toFixed(1)} ${h.toFixed(1)}`;
  for (const c of ['yf', 'ys', 'yt']) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', dpath); p.setAttribute('class', c); tie.appendChild(p); }
  document.body.append(tie);
  // the menu's own yarn starts where the tie comes in (no stub above the join)
  const J = 34, rope = yarn(m.scrollHeight + 30 - J, 'bmm-yarn', seed); rope.style.top = J + 'px'; m.prepend(rope);
  const rows = [...m.querySelectorAll('.bmi')];
  rows.forEach((row) => { row.querySelector('.bmi-in').style.translate = rope._xAt(row.offsetTop + 8 - J).toFixed(1) + 'px 0'; });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  tie.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)' }], { duration: 160, easing: 'ease-in' });
  rope.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.02)', offset: .85 }, { transform: 'scaleY(1)' }], { duration: 260 + rows.length * 60, delay: 120, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'backwards' });
  rows.forEach((row, i) => {
    const inner = row.querySelector('.bmi-in'), skew = inner.style.getPropertyValue('--r') || '0deg';
    inner.animate([
      { transform: `translateY(-14px) rotate(${skew})`, opacity: 0 },
      { transform: `rotate(calc(${skew} * -1.6))`, opacity: 1, offset: .55 },
      { transform: `rotate(${skew})` }], { duration: 720, delay: 220 + i * 60, easing: 'ease-out', fill: 'backwards' });
  });
}

// a page-sized window inside the browser, like Chrome's History page but over the tabs
function sheet(title, onClose) {
  const w = el('div', 'win sheet'); w.style.zIndex = ++zTop;
  const bar = el('div', 'bar'), x = el('span', 'x'); x.innerHTML = XSVG; x.title = 'Close';
  bar.append(el('b', '', title), x);
  const body = el('div', 'sh-body');
  w.append(bar, body);
  const close = () => { w.remove(); if (onClose) onClose(); };
  x.addEventListener('click', close);
  document.body.append(w);
  return { w, bar, body, close };
}
// My kept copies is a page of its own, in a tab (main.js writes it fresh from every copy kept)
function openKeptWin() { openGenerated(host.keptPage(), 'opened my Wayback Machine'); }
// today's pages go along with the years before (ids moved out of the profile's way)
function browsingNow() {
  return pages.filter(p => !isStart(p.url) && !/^file:/.test(p.url) && !p.preset).map(p => ({ id: 1e6 + p.id, url: p.url, title: p.title, born: p.born, how: p.how,
    from: p.from && !isStart(p.from.url) ? 1e6 + p.from.id : null, via: p.via, status: p.status === 'gone' ? 'gone' : 'closed', code: p.code || '' }));
}
function openBrowsing(hash) {
  openGenerated(host.browsingPage(browsingNow()), 'looked at all my browsing', hash);
}
// ---------- asking to be looked at ----------
// The History button counts the links followed since History was last opened (red when one of them led nowhere).
let histSeenAt = Date.now(), lastNudgeN = 0, nudgeEl = null;
function sinceSeen() {
  const ps = pages.filter(p => p.how === 'link' && p.born > histSeenAt && !isStart(p.url));
  return { n: ps.length, gone: ps.filter(p => p.status === 'gone') };
}
function updateBadge() {
  const { n, gone } = sinceSeen();
  let b = dpBtn.querySelector('.dp-n');
  if (!n) { if (b) b.remove(); return; }
  if (!b) { b = el('em', 'dp-n'); dpBtn.append(b); }
  if (b.textContent !== String(n)) { b.textContent = n; b.animate([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(.3,1.6,.5,1)' }); }
  b.classList.toggle('dang', gone.length > 0);
}
// (the card that used to drop from History after a few links, "You just followed N links", is gone: the side panel
// already shows every link as it happens; only the count on the button is left)
function nudgeCheck() { updateBadge(); }
function closeNudge(now) {
  if (!nudgeEl) return;
  const { c, tie, pin } = nudgeEl; nudgeEl = null;
  if (now || matchMedia('(prefers-reduced-motion: reduce)').matches) { c.remove(); tie.remove(); pin.remove(); return; }
  c.style.pointerEvents = 'none';
  c.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-26px) rotate(3deg)', opacity: 0 }], { duration: 320, easing: 'ease-in', fill: 'forwards' })
    .finished.then(() => { c.remove(); tie.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], { duration: 140, fill: 'forwards' }).finished.then(() => tie.remove(), () => tie.remove()); pin.remove(); }, () => { c.remove(); tie.remove(); pin.remove(); });
}

// The Wall: all the history there is (the years before, and today), in a frame over the window
// the one door: History. Opens on your own trail of this visit, close up; zoom out for the years before, then the web
// What used to be the map window IS History's nearest level (You): this visit's pages, the links between them, and what was
// done on each. Only when things hang on the cursor does the old map window open, so the chips can fly into it.
function showMap() { if (hangOn) { if (!list) openList(); } else openWall(); }
// the wall comes down like a hanging scroll: a red yarn drops from the History button, the wall unrolls from
// the yarn's end to the floor, overshoots a little, and settles. The yarn stays, holding it up, while it is open.
// History (List · Web · Page) is one big paper card floating over the window, hung from the History button on a
// short red yarn through a steel pin. It drops onto the yarn, swings a little, and settles; closing, it falls off.
// Open: the side panel's card lifts off its pin and grows into the whole History card (and shrinks back into it on close).
// A copy of the side card does the moving; the real panel waits, hidden, until History goes away.
function sideOn() { const w = treeEl && treeEl.closest('.tr-win'); return w && document.body.classList.contains('m2') && w.getBoundingClientRect().width > 60 ? w : null; }
function sideMorph(src, fr, back, done) {
  if (!src || !sideOn() || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const a = src.getBoundingClientRect();
  const b = { left: parseFloat(fr.style.left), top: parseFloat(fr.style.top), width: parseFloat(fr.style.width), height: parseFloat(fr.style.height) };
  const g = src.cloneNode(true); g.classList.add('side-ghost'); g.style.visibility = 'visible';   // (ids kept so #tree's styles still apply; the copy comes later in the page, so lookups still find the real one)
  const small = { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' };
  const big = { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' };
  Object.assign(g.style, back ? big : small);
  document.body.append(g);
  src.style.visibility = 'hidden';
  document.querySelectorAll('.side-tie, .side-pin').forEach(n => n.style.visibility = 'hidden');
  const body = [...g.children].filter(n => !n.classList.contains('titlebar'));
  const ease = 'cubic-bezier(.65,0,.25,1)', ms = 620;
  if (!back) {
    // unpinned: a small lift, then it grows across the window with the list still on it (never a blank card);
    // the whole card loads underneath meanwhile, and once both are ready the visitor's own cards fly to their places on it
    fr.style.opacity = '0';
    const m = fr._morph = { g, grown: false, cards: null };
    g.animate([{ ...small, transform: 'none' }, { ...small, transform: 'translate(-6px,-10px) rotate(-1.2deg)', offset: .18 }, { ...big, transform: 'none' }], { duration: ms, easing: ease, fill: 'forwards' })
      .finished.then(() => { m.grown = true; done && done(); landWall(fr); });
    setTimeout(() => { if (fr._morph === m && !m.cards) { m.cards = []; landWall(fr); } }, 1800);   // (the card never said where: just cross over)
  } else {
    body.forEach(n => n.animate([{ opacity: 0 }, { opacity: 0, offset: .55 }, { opacity: 1 }], { duration: ms, fill: 'forwards' }));
    fr.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished.then(() => fr.remove(), () => fr.remove());
    g.animate([{ ...big }, { ...small }], { duration: ms, easing: ease, fill: 'forwards' })
      .finished.then(() => { src.style.visibility = ''; g.remove(); hangSide(true); done && done(); });
  }
  return true;
}
function landWall(fr) {
  const m = fr._morph; if (!m || !m.grown || !m.cards) return;
  fr._morph = null;
  const fb = fr.getBoundingClientRect(), fly = [];
  m.cards.forEach(c => {
    const li = m.g.querySelector('li.tn[data-pid="' + c.id + '"]'), box = li && li.querySelector(':scope > .tn-box');
    if (!box) return;
    const r = box.getBoundingClientRect(); if (r.height < 5 || r.bottom < fb.top || r.top > fb.bottom) return;
    const f = el('li', 'tn-fly ' + li.className.replace(/\b(tn-new|tn-drop)\b/g, '')); f.append(box.cloneNode(true));
    document.body.append(f);
    box.style.visibility = 'hidden';
    fly.push([f, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' },
      { left: fb.left + c.x + 'px', top: fb.top + c.y + 'px', width: c.w + 'px', height: c.h + 'px' }]);
  });
  // the list fades into the whole card, while its cards are carried across to the same pages there
  m.g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: 'ease-out', fill: 'forwards' }).finished.then(() => m.g.remove());
  fr.style.opacity = '';   // (already drawn underneath, at full strength: the list lifts off it, nothing shows through)
  fly.forEach(([f, a, b], i) => {
    Object.assign(f.style, a);
    f.animate([{ ...a, transform: 'none' }, { ...a, transform: 'translateY(-4px) rotate(-1deg)', offset: .15 }, { ...b, transform: 'none' }],
      { duration: 720, delay: i * 70, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' })
      .finished.then(() => f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }).finished)
      .then(() => f.remove(), () => f.remove());
  });
}
function hangWall(fr, top, still) {
  const r = dpBtn.getBoundingClientRect(), x = r.left + r.width / 2, L = parseFloat(fr.style.left) || 0;
  const tie = yarn(top - r.bottom + 8, 'bmm-tie wall-tie', 3, 1.6);   // (not dead straight: a filter on a zero-width line draws nothing)
  tie.style.left = (x - 30) + 'px'; tie.style.top = (r.bottom - 3) + 'px';
  const pin = el('i', 'bmm-tie wall-pin'); pin.style.left = (x - 5) + 'px'; pin.style.top = (top - 1) + 'px';
  document.body.append(tie, pin);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  tie.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 140, easing: 'ease-in' });
  pin.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 120, fill: 'backwards' });
  if (still) return;   // (it grew out of the side panel: it is already in place, only the yarn and pin arrive)
  fr.style.transformOrigin = (x - L) + 'px 0';
  fr.animate([
    { transform: 'translateY(-70px) rotate(-2.2deg)', opacity: 0, easing: 'cubic-bezier(.5,0,.9,.6)' },
    { transform: 'translateY(9px) rotate(1.3deg)', opacity: 1, offset: .5, easing: 'ease-in-out' },
    { transform: 'translateY(-3px) rotate(-.6deg)', offset: .75, easing: 'ease-in-out' },
    { transform: 'translateY(0) rotate(.2deg)', offset: .9 },
    { transform: 'none' }], { duration: 900, delay: 90, fill: 'backwards' });
}
function toggleWall() { if (popEl && popEl.classList.contains('wall-pop')) closePop(); else openWall(); }
// where each of List · Web · Page was left, while History is open (a fresh start each time it is opened)
let wallMem = {};
function openWall(web, from) {
  // every way in (Expand to all, the History button, H, the home page's History) opens it the same way: grown out of
  // the side panel, when the side panel is there to grow from
  if (from === undefined) from = sideOn();
  closePop();
  closeNudge(true);
  histSeenAt = Date.now(); lastNudgeN = 0; updateBadge();
  wallMem = {};
  const top = bmbar.getBoundingClientRect().bottom + 30, side = 28;
  const fr = document.createElement('iframe'); fr.className = 'wall-pop';
  fr.style.top = top + 'px'; fr.style.left = side + 'px'; fr.style.width = (innerWidth - 2 * side) + 'px'; fr.style.height = (innerHeight - top - 24) + 'px';
  // no veil to look through: the window stays as it is; a click outside the card puts it away
  veil = el('div', 'veil'); veil.addEventListener('mousedown', closePop); document.body.append(veil);
  fr.src = web ? 'wall.html' : 'wall.trails-version.html?you=1' + (from ? '&side=1' : '');
  popEl = fr; document.body.append(fr);
  if (!sideMorph(from, fr, false, () => hangWall(fr, top, true))) hangWall(fr, top);
  else if (web && fr._morph) fr._morph.cards = [];   // (the Web view has no trail for the cards to land on: just cross over)
  fr.addEventListener('load', () => { try { fr.contentWindow.focus(); } catch (e) {} });   // so H and Esc reach it
  stick('looked at history', 'look', .6);
}
function wallVisits() {
  // the things done on each page (not the visit itself: the page's strip already says that)
  const keep = (e) => !/^(visited|looked at|came home|went back|went forward|switched to) /.test(e.label);
  const past = prof ? prof.pages.map(p => ({ id: 'p' + p.id, tab: 'p' + p.tab, url: p.url, title: p.title, born: p.born, how: p.how, from: p.from != null ? 'p' + p.from : null, via: p.via || '', status: p.status, code: p.code || '',
    evs: (profEvents.get(p.id) || []).filter(keep).map(e => ({ born: e.born, label: e.label })) })) : [];
  const evNow = new Map();
  history.forEach(h => { if (h.page && h.label && keep(h)) { const a = evNow.get(h.page.id) || []; a.push({ born: h.born, label: h.label }); evNow.set(h.page.id, a); } });
  const now = pages.filter(p => !isStart(p.url) && !p.preset).map(p => ({ id: 's' + p.id, tab: 's' + p.tab, url: p.url, title: p.title, born: p.born, how: p.how, from: p.from ? 's' + p.from.id : null, via: p.via || '', status: p.status, code: p.code || '', evs: evNow.get(p.id) || [] }));
  return past.concat(now);
}
addEventListener('message', (e) => {
  const m = e.data;
  if (!m || !popEl || !popEl.classList.contains('wall-pop') || e.source !== popEl.contentWindow) return;
  if (m.dp === 'wall-ready') popEl.contentWindow.postMessage({ dp: 'wall-data', visits: wallVisits(), back: wallMem[m.view] || null }, '*');
  else if (m.dp === 'wall-state' && m.view) wallMem[m.view] = m.state;
  else if (m.dp === 'page-ready') popEl.contentWindow.postMessage({ dp: 'page-back', back: wallMem.page || null }, '*');
  else if (m.dp === 'wall-close') closePop();
  else if (m.dp === 'wall-you') { if (popEl._morph) { popEl._morph.cards = m.cards || []; landWall(popEl); } }
  // List · Web · Page are three ways of looking at the same thing, all in this one frame
  else if (m.dp === 'wall-history') { const fr = popEl; host.browsingPage(browsingNow()).then(u => { if (u && popEl === fr) fr.src = u; }); }
  else if (m.dp === 'wall-list') popEl.src = 'wall.trails-version.html';
  else if (m.dp === 'wall-web') popEl.src = 'wall.html';
  else if (m.dp === 'wall-open' && m.url) { closePop(); goHere(m.url, { label: 'went back to ' + short(m.title || hostPath(m.url), 14) + ' from the wall' }); }
});

// All Bookmarks opens over the page like a folder does: the page behind blurs, and every folder's yarn hangs
// side by side from under the bookmarks bar (bookmarks-page.html?pop, in a clear frame over the window)
function openAllBookmarks() {
  const wasOpen = popEl && popEl.classList.contains('bmall-pop');
  closePop();
  if (wasOpen) return;
  host.bookmarksPage().then((u) => {
    if (!u) return;
    const btn = bmbar.querySelector('.bmall');
    veil = el('div', 'veil blur'); veil.addEventListener('mousedown', closePop);
    veil.style.setProperty('--veil-top', bmbar.getBoundingClientRect().bottom + 'px');
    document.body.append(veil);
    const fr = document.createElement('iframe'); fr.className = 'bmall-pop';
    const top = bmbar.getBoundingClientRect().bottom;
    fr.style.top = top + 'px'; fr.style.height = (innerHeight - top) + 'px';
    fr.src = u + '?pop=1';
    popEl = fr; document.body.append(fr);
    if (btn) btn.classList.add('on');
    stick('looked at all bookmarks', 'open', .6);
    fr.addEventListener('load', () => { try { fr.contentWindow.focus(); } catch (e) {} });
  });
}
addEventListener('message', (e) => {
  const m = e.data;
  if (!m || !popEl || !popEl.classList.contains('bmall-pop') || e.source !== popEl.contentWindow) return;
  if (m.dp === 'bm-close') closePop();
  else if (m.dp === 'bm-open' && m.b) openBookmark(m.b, m.mods);
  else if (m.dp === 'bm-go' && m.url) { closePop(); goHere(m.url, { label: m.label || 'opened a last copy' }); }
});
function openGenerated(made, label, hash) {
  made.then((u) => {
    if (!u) return;
    const t = tabs.find(x => (x.url || '').split('#')[0] === u);
    const to = u + (typeof hash === 'string' ? hash : '');
    if (t) { switchTab(t.id); safe(() => { t.wv.loadURL(to); }); }   // already open in a tab: go there, fresh (the page is rewritten each time)
    else goHere(to, { label });
  });
}

addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  touch();
  if (mod && k === 't') { e.preventDefault(); openTab(START); }
  else if (mod && k === 'w') { e.preventDefault(); if (activeId) closeTab(activeId); }
  else if (mod && k === 'l') { e.preventDefault(); addr.focus(); }
  else if (mod && k === 'r') { e.preventDefault(); reload(); }
  else if (mod && k === '[') { e.preventDefault(); goBack(); }
  else if (mod && k === ']') { e.preventDefault(); goForward(); }
  else if (mod && k === 'z' && document.activeElement !== addr) { e.preventDefault(); cmdUndo(); }
  else if (mod && k === 'y') { e.preventDefault(); openBrowsing('#history'); }
  else if (k === 'h' && !mod && !e.altKey && document.activeElement !== addr) { e.preventDefault(); toggleWall(); }
  else if (k === 'escape') { if (popEl) closePop(); else if (cmOpen) hideMenu();  else if (document.activeElement === addr) addr.blur(); else if (list) closeList(); else if (pmap) closePointers(); }
});

// ---------- simulation and drawing ----------
function step() {
  const att = live();
  // the newest few hang at full size; the rest shrink to beads, easing so the chain doesn't jump
  att.slice().sort((a, b) => b.born - a.born).forEach((i, n) => { i.bead = n >= FULL; });
  for (const i of items) {
    if (i.listing) continue;
    const tw = i.bead ? 12 : i.w, th = i.bead ? 16 : i.h;
    i.cw += (tw - i.cw) * .2; i.ch += (th - i.ch) * .2;
  }
  for (const i of items) {
    if (i.listing) continue;
    const vx = (i.x - i.px) * .94, vy = (i.y - i.py) * .94;
    i.px = i.x; i.py = i.y; i.x += vx; i.y += vy + .5 + (i.attached ? i.weight * .12 : 0);
  }
  const order = att.slice().sort((a, b) => depth(a) - depth(b));
  for (let k = 0; k < 6; k++) {
    for (const i of order) {
      const a = anchorOf(i.parent); a.x += i.ax;
      const dx = i.x - a.x, dy = i.y - a.y, d = Math.hypot(dx, dy) || .001, r = i.ch / 2;
      i.x = a.x + dx / d * r; i.y = a.y + dy / d * r;
    }
    for (let p = 0; p < att.length; p++) for (let q = p + 1; q < att.length; q++) {
      const A = att[p], B = att[q];
      if (related(A, B)) continue;   // chips in one chain never push each other
      const ox = (A.cw + B.cw) / 2 - Math.abs(A.x - B.x), oy = (A.ch + B.ch) / 2 - Math.abs(A.y - B.y);
      if (ox > 0 && oy > 0) {
        // Push sideways only. When two chips sit almost on top of each other, the older one always goes left,
        // so the direction can't flip back and forth from frame to frame.
        const s = Math.abs(A.x - B.x) > 2 ? Math.sign(A.x - B.x) : (A.born < B.born ? -1 : 1);
        const m = Math.min(ox, 6) * .12;
        A.x += s * m; B.x -= s * m;
      }
    }
    for (const i of att) if (i.y + i.ch / 2 > H) { i.y = H - i.ch / 2; i.px = i.x - (i.x - i.px) * .5; }
  }
  for (let n = items.length - 1; n >= 0; n--) if (!items[n].attached && items[n].y > H + 200) items.splice(n, 1);

  try { draw(); } catch (err) { console.error('draw failed', err && err.message); }
  idleCheck();
  requestAnimationFrame(step);
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const latest = attached().at(-1);
  // When the cursor rests (reading), the chain gathers up toward the cursor and fades; moving lets it fall again.
  const still = performance.now() - lastMove > 650 && !list && !cmOpen;
  fold += ((still ? 1 : 0) - fold) * (still ? .07 : .3);
  const fs = 1 - .55 * fold, fa = 1 - .68 * fold, o = anchorOf(null);
  const order = items.filter(i => !i.listing).sort((a, b) => (a === latest) - (b === latest) || depth(b) - depth(a));
  for (const i of order) {
    const a = i.attached ? anchorOf(i.parent) : { x: i.x, y: i.y - i.ch / 2 };
    if (i.attached) a.x += i.ax;
    const want = i === latest ? 0 : Math.max(-1.1, Math.min(1.1, -Math.atan2(i.x - a.x, i.y - a.y) * .9));
    // ease the drawn angle toward the physics angle so a chip never snaps between frames
    const rot = i.sr === undefined ? want : i.sr + (want - i.sr) * .25;
    i.sr = rot;
    // hidden by default: the chain still hangs (invisibly) from the cursor, so "Show History"
    // can fly every chip out from there into its row
    if (!hangOn) { i.dx = a.x; i.dy = a.y; i.drot = rot; continue; }
    if (i.attached && fold > .002) {
      ctx.save();
      ctx.globalAlpha = fa;
      ctx.translate(o.x, o.y); ctx.scale(fs, fs); ctx.translate(-o.x, -o.y);
      drawItem(i, i === latest, a.x, a.y, rot);
      ctx.restore();
      i.dx = o.x + (a.x - o.x) * fs; i.dy = o.y + (a.y - o.y) * fs;
    } else {
      drawItem(i, i === latest, a.x, a.y, rot);
      i.dx = a.x; i.dy = a.y;
    }
    i.drot = rot;
  }
  if (list) {
    let allDone = true;
    list.its.forEach((i, n) => {
      if (!i.attached) return;
      const p = listPose(i, n); if (!p) return;
      if (!p.done) allDone = false;
      drawItem(i, list.phase === 'out' && i === latest, p.x, p.y, p.rot);
    });
    if (list.phase === 'in' && list.its.every(i => i.arrived || !i.attached)) list.phase = 'shown';
    else if (list.phase === 'out' && allDone) finishList();
  }
  drawFlights();
  if (ripple) {
    ripple.t++;
    const r = 4 + ripple.t * 2.2;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - ripple.t / 12);
    ctx.strokeStyle = P.accent; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ripple.x, ripple.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    if (ripple.t > 12) ripple = null;
  }
}

function drawItem(i, latest, x, y, rot) {
  const w = i.w, h = 24, x0 = -w / 2, y0 = i.top || TOP;
  const lit = latest && !i.gone;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  if (i.bead && !i.listing && !latest) {
    // an older chip, shrunk to a bead of its own colour; still on the string, still weighing it down
    const col = i.gone ? P.gone : 'hsl(' + (HUE[i.icon] ?? 215) + ' 60% 52%)';
    ctx.strokeStyle = i.pointer ? (i.gone ? P.gone : P.accent) : P.muted; ctx.lineWidth = i.pointer ? 1.5 : 1;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 4); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 10, 5.5, 0, Math.PI * 2);
    if (i.gone) { ctx.fillStyle = P.page; ctx.fill(); ctx.setLineDash([2, 2]); ctx.strokeStyle = P.gone; ctx.stroke(); ctx.setLineDash([]); }
    else { ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = P.page; ctx.stroke(); }
    if (i.struck) { ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-6, 10); ctx.lineTo(6, 10); ctx.stroke(); }
    ctx.restore();
    return;
  }
  if (i.pointer) {
    // an arrow from the page that held the link down to the page it pointed at
    ctx.strokeStyle = i.gone ? P.gone : P.accent; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 1.5, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(0, y0 - 1.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-4, y0 - 7); ctx.lineTo(0, y0 - 1); ctx.lineTo(4, y0 - 7); ctx.stroke();
    if (i.via) {
      ctx.font = FONT_S; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const s = '“' + short(i.via, 22) + '”';
      ctx.lineWidth = 3; ctx.strokeStyle = P.page; ctx.lineJoin = 'round';
      ctx.strokeText(s, 8, y0 / 2); ctx.fillStyle = P.muted; ctx.fillText(s, 8, y0 / 2);
    }
  } else {
    ctx.strokeStyle = P.muted; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, y0); ctx.stroke();
  }
  if (i.gone) {
    // nothing at this address: an empty, dashed chip
    ctx.fillStyle = P.page;
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 8); ctx.fill();
    ctx.setLineDash([4, 3]); ctx.strokeStyle = P.gone; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(x0 + .5, y0 + .5, w - 1, h - 1, 8); ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.shadowColor = 'rgba(10,14,20,.28)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    ctx.fillStyle = lit ? P.accent : P.active;
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 8); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = lit ? P.accent : P.line; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x0 + .5, y0 + .5, w - 1, h - 1, 8); ctx.stroke();
  }
  ctx.fillStyle = lit ? P['on-accent'] : i.gone ? P.gone : 'hsl(' + (HUE[i.icon] ?? 215) + ' 60% 52%)';
  ctx.beginPath(); ctx.arc(x0 + 14, y0 + h / 2, 4, 0, Math.PI * 2); ctx.fill();
  ctx.font = FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = lit ? P['on-accent'] : i.gone ? P.muted : P.ink;
  ctx.fillText(i.label, x0 + 25, y0 + h / 2 + .5);
  if (i.struck) { ctx.fillRect(x0 + 22, y0 + h / 2, w - 32, 1.5); }
  ctx.restore();
}

// ---------- forgetting: tabs nobody looks at fade, then let go ----------
// Nothing fades for the first tenth of the time. After that a tab thins out, and when it is gone
// completely the tab closes by itself. Its page stays in the panel, dashed, and any arrow into it turns red.
function fadeTick() {
  const now = Date.now(), start = host.fadeMs * .1;
  const forget = [];
  for (const t of tabs) {
    if (t.id === activeId || t.keep) { t.seen = now; t.fade = 0; }
    else t.fade = Math.max(0, Math.min(1, (now - t.seen - start) / (host.fadeMs - start)));
    document.querySelectorAll('[data-tab="' + t.id + '"]').forEach(n => n.style.setProperty('--fade', t.fade.toFixed(3)));
    if (t.fade >= 1) forget.push(t.id);
  }
  forget.forEach(id => closeTab(id, true));
}
setInterval(fadeTick, 1000);

// ---------- exhibition reset ----------
// the browser opens on two tabs: the home page in front, and this project's code (GitHub) behind it. The second one
// never fades away, and its first page is not counted as something the visitor did.
const REPO = 'https://github.com/chloewantsleep/dangle-point';
function openDefaultTabs() {
  openTab(START, { silent: true });
  const g = openTab(REPO, { silent: true, background: true });
  g.keep = true; g.preset = true;
}
function resetAll() {
  hideMenu();
  list = null;
  closePointers();
  items.length = 0; history = []; pages = []; flights.length = 0;
  tabs.forEach(t => { if (t.wv.parentNode) t.wv.parentNode.removeChild(t.wv); });
  tabs = []; activeId = null;
  openDefaultTabs();
  stick('opened the browser', 'open', 1);
  lastActive = performance.now();
}
function idleCheck() {
  if (!host.idleMs || performance.now() - lastActive < host.idleMs) return;
  const t = activeTab();
  const used = history.length > 1 || tabs.filter(x => !x.preset).length > 1 || (t && !isStart(t.url));
  if (used) resetAll(); else lastActive = performance.now();
}

// windows get a pinstriped title bar with a close box
function titlebar(win, title, onClose) {
  const tb = el('div', 'titlebar'); const x = el('i'); x.title = 'Close'; tb.append(x, el('span', '', title));
  x.addEventListener('click', (e) => { e.stopPropagation(); onClose(); });
  win.prepend(tb); return tb;
}

// ---------- start ----------
mode = 2; document.body.classList.add('m2');   // History's List lives in the side panel, always
setTimeout(() => hangSide(true), 400);
openDefaultTabs();
stick('opened the browser', 'open', 1);
requestAnimationFrame(step);
})();
