// Dangle Point on the web: what the Electron app's main process and its <webview> tags do, done in a page.
// Loaded before app.js. It gives app.js the same `host` it has in the app, and a stand-in for <webview>:
// a frame that shows the demo's pages (pictures of real pages with their links laid over them), a search page,
// and a page for anything the demo doesn't hold. Addresses that are gone in the demo profile lead nowhere.
(function () {
  'use strict';
  const here = (p) => new URL(p, location.href).href;
  const START = here('start.html');
  const norm = (u) => String(u).split('#')[0].replace(/^http:/, 'https:').replace(/\/\/www\./, '//').replace(/\/$/, '');
  const same = (a, b) => norm(a) === norm(b);

  // ---------- the demo's data: the profile (moved so its last session ended five minutes ago) and the captured pages ----------
  const load = (f) => fetch(f).then(r => r.ok ? r.json() : null).catch(() => null);
  const ready = Promise.all([load('persona/profile.json'), load('web/pages/pages.json')]).then(([p, pages]) => {
    if (p) {
      const last = Math.max(...p.pages.map(x => x.born), ...p.events.map(e => e.born));
      const shift = Date.now() - 5 * 60e3 - last;
      p.pages.forEach(x => { x.born += shift; if (x.status === 'open' || x.status === 'left') x.status = 'closed'; });
      p.events.forEach(e => { e.born += shift; });
      (p.kept || []).forEach(k => { k.at += shift; if (k.changed) k.changed += shift; });
      (p.bookmarks || []).forEach(b => { b.saved += shift; });
    }
    DATA.profile = p; DATA.pages = pages || {};
    DATA.byUrl = new Map(Object.entries(DATA.pages).map(([u, v]) => [norm(u), Object.assign({ url: u }, v)]));
    // what is gone: pages the profile found nothing at, and bookmarks that point at nothing
    DATA.gone = new Map();
    if (p) {
      p.pages.forEach(x => { if (x.status === 'gone') DATA.gone.set(norm(x.url), x.code || 0); });
      (p.bookmarks || []).forEach(b => { if (b.kind === 'dead') DATA.gone.set(norm(b.url), DATA.gone.get(norm(b.url)) || 0); });
    }
    if (p) (p.goneNow || []).forEach(g => DATA.gone.set(norm(g.url), g.code));   // made-up pages that answer 404 today
    DATA.gone.delete(norm('https://github.com/chloewantsleep/dangle-point'));
    return DATA;
  });
  const DATA = { profile: null, pages: {}, byUrl: new Map(), gone: new Map() };
  window.dpDemo = { ready, DATA, norm };

  // pages the app writes for itself in Electron (All Bookmarks, Browsing, the Wayback page) read their data from here
  window.__dpPageData = {};

  const titleOf = (url) => {
    const c = DATA.byUrl.get(norm(url)); if (c) return c.title;
    const p = DATA.profile && DATA.profile.pages.find(x => same(x.url, url) && x.title && x.title !== x.url); if (p) return p.title;
    const b = DATA.profile && (DATA.profile.bookmarks || []).find(x => same(x.url, url)); if (b) return b.title;
    try { const u = new URL(url); return u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 ? u.pathname : ''); } catch (e) { return url; }
  };
  const shotOf = (url) => { const k = DATA.profile && (DATA.profile.kept || []).filter(x => same(x.url, url) && x.shot).at(-1); return k ? 'persona/' + k.shot : ''; };
  const archiveOf = (url) => {
    const p = DATA.profile; if (!p) return {};
    const k = (p.kept || []).filter(x => same(x.url, url) && x.archive).at(-1);
    if (k) { const ts = (k.archive.match(/\/web\/(\d{8,14})/) || [])[1] || ''; return { url: k.archive, ts }; }
    const b = (p.bookmarks || []).find(x => same(x.url, url) && x.last);
    if (b) return { url: 'https://web.archive.org/web/' + b.last + '/' + b.url, ts: b.last };
    return { none: true };
  };

  // where an address goes in the demo
  function route(url) {
    const u = String(url);
    if (u.startsWith(location.origin)) return { local: u };   // the app's own pages
    let m = u.match(/^https?:\/\/(?:www\.)?google\.[a-z.]+\/search\?(.*)$/i);
    if (m) { const q = new URLSearchParams(m[1]).get('q') || ''; return { local: here('web/search.html?q=' + encodeURIComponent(q)), title: q + ' - Search' }; }
    m = u.match(/^https?:\/\/web\.archive\.org\/web\/(\d{4,14})[a-z_]*\/(.+)$/i);
    if (m) {
      const orig = m[2], shot = shotOf(orig);
      return { local: here('web/copy.html?u=' + encodeURIComponent(orig) + '&ts=' + m[1] + (shot ? '&shot=' + encodeURIComponent(shot) : '')), title: 'Wayback Machine · ' + titleOf(orig) };
    }
    const c = DATA.byUrl.get(norm(u));
    if (c) return { local: here('web/page.html?u=' + encodeURIComponent(c.url)), title: c.title };
    if (DATA.gone.has(norm(u))) return { gone: true, code: DATA.gone.get(norm(u)) };
    return { local: here('web/elsewhere.html?u=' + encodeURIComponent(u) + '&t=' + encodeURIComponent(titleOf(u))), title: titleOf(u) };
  }

  // ---------- the stand-in for <webview> ----------
  let nextWc = 1;
  const statusCbs = [];
  class View extends HTMLElement {
    constructor() {
      super();
      this.wc = nextWc++; this.stack = []; this.at = -1; this.started = false;
      this.frame = document.createElement('iframe');
      this.frame.setAttribute('title', 'page');
      this.frame.style.cssText = 'display:block;width:100%;height:100%;border:0;background:#fff';
      this.frame.addEventListener('load', () => this.loaded());
    }
    connectedCallback() {
      if (!this.frame.isConnected) this.append(this.frame);
      if (!this.started && this.getAttribute('src')) this.go(this.getAttribute('src'), 'new');
    }
    setAttribute(k, v) {
      super.setAttribute(k, v);
      if (k === 'src' && this.isConnected && !this.started) this.go(v, 'new');
    }
    fire(type, props) { const e = new Event(type); Object.assign(e, props || {}); this.dispatchEvent(e); }
    getWebContentsId() { return this.wc; }
    getURL() { return this.stack[this.at] || ''; }
    canGoBack() { return this.at > 0; }
    canGoForward() { return this.at < this.stack.length - 1; }
    goBack() { if (this.canGoBack()) this.go(this.stack[--this.at], 'hist'); }
    goForward() { if (this.canGoForward()) this.go(this.stack[++this.at], 'hist'); }
    reload() { this.go(this.getURL(), 'hist'); }
    loadURL(u) { this.go(u, 'new'); }
    async go(url, how) {
      this.started = true;
      await ready;
      url = new URL(url, location.href).href;
      if (how === 'new') { this.stack = this.stack.slice(0, this.at + 1); this.stack.push(url); this.at = this.stack.length - 1; }
      this.want = url;
      this.fire('did-start-loading');
      this.fire('did-start-navigation', { url, isMainFrame: true, isInPlace: false });
      const r = route(url);
      this.route = r;
      if (r.gone) {
        this.frame.src = 'about:blank';
        setTimeout(() => {
          if (this.want !== url) return;
          if (!this.ready0) { this.ready0 = true; this.fire('dom-ready'); }
          if (r.code >= 400) {
            // the server answered, with an error: a page that is there, saying nothing is
            this.fire('did-navigate', { url, isMainFrame: true });
            this.fire('page-title-updated', { title: titleOf(url) });
            statusCbs.forEach(cb => cb({ wcId: this.wc, url, code: r.code }));
          } else this.fire('did-fail-load', { isMainFrame: true, errorCode: -105, validatedURL: url, errorDescription: 'net::ERR_NAME_NOT_RESOLVED' });
          this.fire('did-stop-loading');
        }, 450);
        return;
      }
      this.frame.src = r.local;
    }
    loaded() {
      const url = this.want, r = this.route;
      if (!url || !r || r.gone || this.frame.src === 'about:blank') return;
      const w = this.frame.contentWindow;
      try { w.__dpGuest = (type, data) => this.fire('ipc-message', { channel: 'interaction', args: [Object.assign({ type }, data || {})] }); w.__dpGo = (u) => this.go(u, 'new'); } catch (e) { /* not ours */ }
      if (!this.ready0) { this.ready0 = true; this.fire('dom-ready'); }
      this.fire('did-navigate', { url, isMainFrame: true });
      let title = r.title;
      try { title = title || w.document.title; } catch (e) { /* */ }
      this.fire('page-title-updated', { title: title || titleOf(url) });
      this.fire('did-stop-loading');
    }
  }
  customElements.define('dp-view', View);
  const make = document.createElement.bind(document);
  document.createElement = function (tag, o) { return String(tag).toLowerCase() === 'webview' ? make('dp-view', o) : make(tag, o); };

  // ---------- the host: what the Electron main process answers in the app ----------
  const pastOf = (url) => {
    const p = DATA.profile; if (!p) return [];
    const byId = new Map(p.pages.map(x => [x.id, x]));
    return p.pages.filter(x => norm(x.url) === norm(url) && x.status !== 'gone').map(x => {
      const f = x.how === 'link' && x.from ? byId.get(x.from) : null;
      return { born: x.born, how: x.how, via: x.via || '', from: f ? { title: f.title, url: f.url } : null };
    }).reverse();
  };
  const keptLocal = [];   // "Keep a copy" in the demo keeps a note of it here, for this visit only
  const noop = () => {};
  window.host = {
    onPointer: noop, onOpenHere: noop,
    onOpenUrl: (cb) => { window.__dpOpenUrl = (u) => cb(u, 'foreground-tab'); }, onMenu: noop, onRequest: noop, landing: noop,
    onOpenKept: (cb) => { window.__dpOpenKept = cb; },
    onGuestStatus: (cb) => statusCbs.push(cb),
    copy: (t) => { try { navigator.clipboard.writeText(String(t)); } catch (e) { /* */ } },
    profile: () => ready.then(() => DATA.profile ? { persona: DATA.profile.persona, bookmarks: DATA.profile.bookmarks, pages: DATA.profile.pages, events: DATA.profile.events } : null),
    keptList: () => ready.then(() => [
      ...keptLocal,
      ...((DATA.profile && DATA.profile.kept) || []).map(k => ({ id: 'p' + k.id, url: k.url, title: k.title, at: k.at, note: k.note || '', where: 'Wayback Machine' }))
    ].sort((a, b) => b.at - a.at)),
    goneInfo: (url) => ready.then(() => {
      const p = DATA.profile;
      const b = p && (p.bookmarks || []).find(x => same(x.url, url));
      const k = p && (p.kept || []).filter(x => same(x.url, url)).at(-1);
      return { archive: archiveOf(url), kept: k ? { id: 'p' + k.id, at: k.at } : null, bookmark: b ? { title: b.title, folder: b.folder, saved: b.saved } : null, past: pastOf(url) };
    }),
    browsingPage: (now) => ready.then(() => {
      const keep = (p) => ({ id: p.id, url: String(p.url), title: String(p.title || ''), born: +p.born, how: p.how, from: p.from || null, via: String(p.via || ''), status: p.status, code: p.code || '' });
      const pages = [...((DATA.profile && DATA.profile.pages) || []).map(keep), ...(Array.isArray(now) ? now : []).map(keep)].sort((a, b) => a.born - b.born);
      window.__dpPageData.browsing = { now: Date.now(), pages, bookmarks: (DATA.profile && DATA.profile.bookmarks) || [] };
      return here('browsing-page.html');
    }),
    bookmarksPage: () => ready.then(() => {
      window.__dpPageData.bookmarks = { checked: DATA.profile && DATA.profile.made || null, bookmarks: (DATA.profile && DATA.profile.bookmarks) || [] };
      return here('bookmarks-page.html');
    }),
    keptPage: () => ready.then(() => {
      const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
      const items = ((DATA.profile && DATA.profile.kept) || []).map(k => ({ url: k.url, title: k.title, at: k.at, note: k.note || '', folder: k.folder || '',
        state: k.state || 'alive', shot: k.shot ? here('persona/' + k.shot) : '', host: hostOf(k.url), open: k.archive })).sort((a, b) => b.at - a.at);
      window.__dpPageData.kept = { items };
      return here('kept-page.html');
    }),
    openKept: (id) => ready.then(() => {
      const k = DATA.profile && (DATA.profile.kept || []).find(x => 'p' + x.id === id);
      if (k && k.archive && window.__dpOpenUrl) window.__dpOpenUrl(k.archive);
    }),
    startUrl: START,
    idleMs: 0,
    fadeMs: 600000,
    kiosk: false,
    web: true
  };
})();
