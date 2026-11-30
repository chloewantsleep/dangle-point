// Reading the trace and drawing its pieces. Shared by the side panel and the map.
var View = (function () {
  const HANG = 12;                 // the latest things done count as still hanging (solid); older ones are let go (dashed)
  const WINDOW = 2 * 86400e3;      // show the last two days, plus anything still open
  const XSVG = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 2l8 8M10 2l-8 8"/></svg>';

  async function load() {
    const { state } = await chrome.storage.local.get('state');
    return state || { pages: [], events: [], tabs: {}, settings: {} };
  }
  function subscribe(fn) {
    let t = 0;
    chrome.storage.onChanged.addListener((c, area) => {
      if (area !== 'local' || !c.state) return;
      clearTimeout(t);
      t = setTimeout(() => fn(c.state.newValue || { pages: [], events: [], tabs: {}, settings: {} }), 120);
    });
  }
  const isLive = (S, p) => (p.status === 'open' || p.status === 'left') && S.tabs[p.tab];
  function visible(S) {
    const now = Date.now();
    return S.pages.filter(p => now - p.born < WINDOW || isLive(S, p));
  }
  // A page reached through a link hangs under the page that held it. A page that moved on by itself hangs
  // under the page before it. A typed address, or a tab that was already open, starts its own root.
  function parentOf(p, ids) {
    if (p.how === 'link') return p.from && ids.has(p.from) ? p.from : null;
    if (p.how === 'other') return p.prev && ids.has(p.prev) ? p.prev : null;
    return null;
  }
  function eventsByPage(S, ids) {
    const hanging = new Set(S.events.slice(-HANG).map(e => e.id));
    const m = new Map();
    for (const e of S.events) {
      if (!e.page || !ids.has(e.page) || e.pageChip) continue;   // a page's own "visited" is the page itself
      if (!m.has(e.page)) m.set(e.page, []);
      m.get(e.page).push(e);
    }
    return { m, hanging };
  }
  const dangling = (p) => p.status === 'closed' || p.status === 'gone';

  function subtitle(p) {
    const via = p.how === 'link' && p.via ? '“' + DP.short(p.via, 18) + '” · ' : p.how === 'typed' ? 'typed · ' : '';
    const where = DP.hostPath(p.url);
    if (p.status === 'gone') return via + 'nothing here' + (p.code ? ' · ' + p.code : '');
    if (p.status === 'closed') return via + (p.faded ? 'faded away · ' : 'closed · ') + where;
    if (p.fading) return via + 'fading · ' + where;
    return via + where;
  }
  function nodeEl(S, p, here, opts = {}) {
    const n = document.createElement('div');
    n.className = 'node ' + p.status + (p.fading && p.status !== 'closed' ? ' fading' : '') + (p.id === here ? ' here' : '');
    const dot = document.createElement('i');
    dot.style.setProperty('--h', DP.hueOf(DP.hostPath(p.url).split('/')[0]));
    const tt = document.createElement('div'); tt.className = 'tt';
    const b = document.createElement('b'); b.textContent = p.title || DP.hostPath(p.url);
    const s = document.createElement('span'); s.textContent = subtitle(p);
    tt.append(b, s);
    n.append(dot, tt);
    n.title = p.url + '\n' + DP.hms(p.born) + (p.status === 'gone' ? '\nClick to open the latest saved copy in the Wayback Machine' : '');
    if (opts.cut && isLive(S, p) && p.status === 'open') {
      const c = document.createElement('button'); c.className = 'cut'; c.type = 'button'; c.title = 'Close this tab'; c.innerHTML = XSVG;
      c.addEventListener('click', (e) => { e.stopPropagation(); chrome.tabs.remove(p.tab).catch(() => {}); });
      n.appendChild(c);
    }
    n.tabIndex = 0;
    const go = () => chrome.runtime.sendMessage({ type: 'focusPage', id: p.id });
    n.addEventListener('click', go);
    n.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    return n;
  }
  function eventsEl(list, hanging, opts = {}) {
    const ul = document.createElement('ul'); ul.className = 'evs' + (opts.cls ? ' ' + opts.cls : '');
    const keep = opts.keep ?? 3;
    let shown = list;
    if (!opts.all && list.length > keep) {
      shown = opts.keepHanging ? list.filter((e, n) => n >= list.length - keep || hanging.has(e.id)) : list.slice(-keep);
    }
    if (shown.length < list.length) {
      const more = document.createElement('li'); more.className = 'ev-more';
      more.textContent = '+' + (list.length - shown.length) + ' earlier';
      more.addEventListener('click', () => opts.onMore && opts.onMore());
      ul.appendChild(more);
    }
    for (const e of shown) {
      const li = document.createElement('li'); li.className = 'ev' + (hanging.has(e.id) ? '' : ' off');
      const t = document.createElement('span'); t.className = 'ev-t'; t.textContent = DP.hms(e.born);
      const tag = document.createElement('span'); tag.className = 'ev-tag';
      const d = document.createElement('i'); d.style.setProperty('--h', DP.HUE[e.icon] ?? 215);
      const l = document.createElement('span'); l.textContent = e.label;
      tag.append(d, l); li.append(t, tag); ul.appendChild(li);
    }
    return ul;
  }
  function counts(S, pages) {
    const ptrs = pages.filter(p => p.how === 'link');
    return { pages: pages.length, pointers: ptrs.length, dangling: ptrs.filter(dangling).length, things: S.events.length };
  }
  async function hereId(S) {
    try {
      const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      return t && S.tabs[t.id] ? S.tabs[t.id].page : null;
    } catch (e) { return null; }
  }
  return { load, subscribe, visible, parentOf, eventsByPage, nodeEl, eventsEl, counts, hereId, dangling, isLive };
})();
