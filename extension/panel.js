// The side panel: History's List, as the Dangle Point browser draws it. TODAY is this day's browsing: each page
// hangs from the page whose link led to it, says which link that was (← "via", typed, new tab) and how many times
// the address turns up in the trace (×N), with what was done on it on a grey thread. Earlier days are folded below.
// "Expand to all" opens History, all of it, with its List, Web and Page views.
(async () => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const tree = $('tree');
  const load = async () => (await chrome.storage.local.get('state')).state || { pages: [], events: [], tabs: {}, settings: {} };
  let S = await load();
  const open = new Set(), seen = new Map(), evSeen = new Map();
  // an animation that started before a redraw carries on where it was (the panel redraws on every change)
  const goOn = (node, cls, t0, ms) => { const dt = performance.now() - t0; if (dt < ms) { node.classList.add(cls); node.style.setProperty('--ago', -dt + 'ms'); } };
  const dayStart = () => Math.max(new Date().setHours(0, 0, 0, 0), S.youSince || 0);
  const KEEP = (e) => !e.pageChip && !/^(visited|came home|switched to) /.test(e.label);

  function counts() {
    const n = new Map();
    S.pages.forEach(p => { const k = DP.norm(p.url).replace(/\/$/, ''); n.set(k, (n.get(k) || 0) + 1); });
    return (url) => n.get(DP.norm(url).replace(/\/$/, '')) || 0;
  }
  function howLine(p, byId, past) {
    const from = p.from && byId.get(p.from);
    const how = p.how === 'link' ? '← “' + DP.short(p.via || 'a link', 22) + '”' + (from && from.tab !== p.tab ? ' · new tab' : '') : p.how === 'typed' ? 'typed' : DP.hostPath(p.url);
    if (p.status === 'gone') return how + ' · nothing at this address';
    if (p.status === 'closed' && !past) return how + (p.faded ? ' · faded away' : ' · cut');
    return how;
  }

  // one day's pages as trees: a page hangs under the page whose link led to it (or the page before it, when it moved on by itself)
  function trees(pages, opts) {
    const byId = new Map(S.pages.map(p => [p.id, p])), ids = new Set(pages.map(p => p.id)), n = counts();
    const parentOf = (p) => p.how === 'link' ? (ids.has(p.from) ? p.from : null) : p.how === 'other' ? (ids.has(p.prev) ? p.prev : null) : null;
    const kids = new Map(), roots = [];
    pages.forEach(p => { const par = parentOf(p); if (par) { if (!kids.has(par)) kids.set(par, []); kids.get(par).push(p); } else roots.push(p); });
    const evOf = new Map();
    S.events.forEach(e => { if (e.page && ids.has(e.page) && KEEP(e)) { if (!evOf.has(e.page)) evOf.set(e.page, []); evOf.get(e.page).push(e); } });
    const hanging = new Set(S.events.slice(-12).map(e => e.id));
    const node = (p) => {
      const li = el('li', 'tn ' + p.status + (p.id === opts.here ? ' here' : '') + (p.how === 'link' ? ' ptr' : ''));
      if (!opts.past) {
        let s = seen.get(p.id);
        if (!s) seen.set(p.id, s = { st: p.status, t: opts.first ? -1e9 : performance.now(), drop: 0 });
        else if (s.st !== 'gone' && p.status === 'gone') s.drop = performance.now();
        s.st = p.status;
        goOn(li, 'tn-new', s.t, 1600);
        if (s.drop) goOn(li, 'tn-drop', s.drop, 1200);
      }
      const box = el('div', 'tn-box'), tt = el('div', 'tt');
      tt.append(el('b', '', p.title || DP.hostPath(p.url)), el('span', '', howLine(p, byId, opts.past) + (opts.past ? ' · ' + new Date(p.born).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '')));
      box.append(el('i'), tt);
      const c = n(p.url); if (c > 1) box.append(el('span', 'tn-n', '×' + c));
      box.title = p.url;
      box.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'focusPage', id: p.id }));
      li.append(box);
      const evs = evOf.get(p.id) || [];
      if (evs.length) {
        const shown = open.has(p.id) ? evs : evs.slice(-3), ul = el('ul', 'evs');
        if (shown.length < evs.length) { const more = el('li', 'ev-more', '+' + (evs.length - shown.length) + ' earlier'); more.addEventListener('click', () => { open.add(p.id); render(); }); ul.append(more); }
        shown.forEach(e => {
          const row = el('li', 'ev' + (opts.past || !hanging.has(e.id) ? ' off' : ''));
          if (!opts.past) { if (!evSeen.has(e.id)) evSeen.set(e.id, opts.first ? -1e9 : performance.now()); goOn(row, 'ev-new', evSeen.get(e.id), 950); }
          const tag = el('span', 'ev-tag'); tag.append(el('i'), el('span', '', e.label));
          row.append(el('span', 'ev-t'), tag); ul.append(row);
        });
        li.append(ul);
      }
      const ks = kids.get(p.id);
      if (ks) { const ul = el('ul', 'tn-kids'); ks.forEach(k => ul.append(node(k))); li.append(ul); }
      return li;
    };
    const ul = el('ul', 'tn-roots'); roots.forEach(r => ul.append(node(r)));
    return ul;
  }

  let first = true;
  async function render() {
    const keep = tree.scrollTop;
    let here = null;
    try { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); here = t && S.tabs[t.id] ? S.tabs[t.id].page : null; } catch (e) { /* */ }
    const t0 = dayStart(), web = S.pages.filter(p => DP.isWeb(p.url));
    const today = web.filter(p => p.born >= t0), before = web.filter(p => p.born < t0);
    tree.textContent = '';
    // one line under the title bar: TODAY on the left, a small Expand to all on the right
    const head = el('div', 'tr-head'), t = el('div', 'tr-title');
    const x = el('button', 'tr-expand', 'Expand to all'); x.type = 'button'; x.title = 'All of History: List · Web · Page';
    x.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'openHistory' }));
    t.append(el('b', 'tr-today-l', 'Today'), x); head.append(t); tree.append(head);
    if (today.length) tree.append(trees(today, { here, first }));
    else tree.append(el('p', 'empty', 'Nothing yet today. Open a page and follow a link: the page you land on hangs here, under the page that pointed to it.'));
    // the days before, folded, newest first
    if (before.length) {
      const past = el('div', 'past'), h = el('div', 'past-h');
      const days = new Map();
      before.forEach(p => { const k = new Date(p.born).toDateString(); if (!days.has(k)) days.set(k, []); days.get(k).push(p); });
      const yrs = new Set(before.map(p => new Date(p.born).getFullYear())).size;
      h.append(el('b', '', 'Before'), el('span', '', days.size + (days.size === 1 ? ' day' : ' days') + (yrs > 1 ? ' over ' + yrs + ' years' : '')));
      past.append(h);
      [...days.entries()].reverse().slice(0, 30).forEach(([k, ps], i) => {
        const d = el('details', 'pday'); if (open.has(k)) d.open = true;
        const s = el('summary'), g = ps.filter(p => p.status === 'gone').length;
        s.append(el('span', 'pday-d', new Date(ps[0].born).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: new Date(ps[0].born).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined })),
          el('span', 'pday-n', ps.length + (ps.length === 1 ? ' page' : ' pages')));
        if (g) s.append(el('span', 'dang', g + ' dangling'));
        d.append(s);
        d.addEventListener('toggle', () => { if (d.open) { open.add(k); if (!d.querySelector('.tn-roots')) d.append(trees(ps, { past: true })); } else open.delete(k); });
        if (d.open) d.append(trees(ps, { past: true }));
        past.append(d); void i;
      });
      tree.append(past);
    }
    tree.scrollTop = keep;
    first = false;
  }

  // settings
  const st = () => Object.assign({ hover: true, fade: true, fadeMin: 30, letGo: false, letGoMin: 240, gonePage: true }, S.settings);
  function showSettings() {
    const s = st();
    ['hover', 'fade', 'letGo', 'gonePage'].forEach(k => { $(k).checked = s[k] !== false; });
    $('fadeMin').value = String(s.fadeMin); $('letGoMin').value = String(s.letGoMin);
    $('fadeMin').disabled = !s.fade; $('letGoMin').disabled = !s.letGo;
  }
  const patch = (p) => chrome.runtime.sendMessage({ type: 'settings', patch: p });
  ['hover', 'fade', 'letGo', 'gonePage'].forEach(k => $(k).addEventListener('change', () => patch({ [k]: $(k).checked })));
  ['fadeMin', 'letGoMin'].forEach(k => $(k).addEventListener('change', () => patch({ [k]: Number($(k).value) })));
  $('library').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('kept.html') }));
  $('profile').addEventListener('change', async () => {
    const f = $('profile').files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const r = await chrome.runtime.sendMessage({ type: 'loadProfile', data });
      $('msg').textContent = r && r.error ? r.error : 'Loaded ' + (data.persona && data.persona.name || 'the profile') + ': ' + r.pages + ' pages, ' + r.kept + ' kept copies.';
    } catch (e) { $('msg').textContent = 'That file is not a Dangle Point profile.'; }
    $('profile').value = '';
  });
  let armed = 0;   // clearing can't be undone, so it asks once more in place
  $('clear').addEventListener('click', () => {
    if (!armed) { $('clear').textContent = 'Click again to clear'; armed = setTimeout(() => { armed = 0; $('clear').textContent = 'Clear the trace'; }, 3000); return; }
    clearTimeout(armed); armed = 0; $('clear').textContent = 'Clear the trace';
    chrome.runtime.sendMessage({ type: 'clear' });
  });

  let tm = 0;
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'local' || !c.state) return;
    clearTimeout(tm); tm = setTimeout(() => { S = c.state.newValue || S; showSettings(); render(); }, 120);
  });
  chrome.tabs.onActivated.addListener(() => render());
  showSettings();
  render();
})();
