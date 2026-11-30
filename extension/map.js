// The map: one row per tab, one box per page, a blue arrow for every link followed.
// A page sits one step right of the page that pointed to it. Under each page hang the things done there.
// When the page at the end of an arrow is closed, faded away or never existed, the arrow stays and turns red.
(async () => {
  const scroll = document.getElementById('scroll');
  const NW = 210, NH = 44, GX = 60, GY = 34, PAD = 22, ROWH = 24, KEEP = 5, LABEL = 18;
  const opened = new Set();
  let S = await View.load(), first = true;

  function render() {
    const keepX = scroll.scrollLeft, keepY = scroll.scrollTop;
    const pages = View.visible(S), ids = new Set(pages.map(p => p.id));
    const { m: evOf, hanging } = View.eventsByPage(S, ids);
    const c = View.counts(S, pages);
    const count = document.getElementById('count'); count.textContent = '';
    const add = (t, cls) => { const s = document.createElement('span'); s.textContent = t; if (cls) s.className = cls; count.appendChild(s); };
    const pl = (n, one, many) => n + ' ' + (n === 1 ? one : many);
    add(pl(c.pages, 'page', 'pages')); add(pl(c.pointers, 'link followed', 'links followed')); add(pl(c.things, 'thing done', 'things done')); add(c.dangling + ' dangling', c.dangling ? 'dang' : '');

    scroll.textContent = '';
    if (!pages.length) {
      const e = document.createElement('p'); e.className = 'empty';
      e.textContent = 'Nothing traced yet. Browse for a while with Dangle Point on, follow a few links, close a tab or two, then come back here.';
      scroll.appendChild(e);
      return;
    }

    // how many rows hang under each page
    const shownN = (p) => {
      const evs = evOf.get(p.id) || [];
      if (opened.has(p.id) || evs.length <= KEEP) return evs.length;
      const kept = evs.filter((e, n) => n >= evs.length - KEEP || hanging.has(e.id)).length;
      return kept + 1;   // + the "earlier" line
    };
    // lanes: one per tab, in the order they first appear
    const laneIds = [...new Set(pages.map(p => p.tab))];
    const lane = new Map(laneIds.map((id, n) => [id, n]));
    const col = new Map(), lastCol = new Map();
    let cols = 0;
    for (const p of pages) {
      let k = lastCol.has(p.tab) ? lastCol.get(p.tab) + 1 : 0;
      if (p.from && col.has(p.from)) k = Math.max(k, col.get(p.from) + 1);
      col.set(p.id, k); lastCol.set(p.tab, k); cols = Math.max(cols, k + 1);
    }
    const laneY = [];
    let y = PAD;
    laneIds.forEach((id) => {
      const rows = Math.max(0, ...pages.filter(p => p.tab === id).map(shownN));
      laneY.push(y + LABEL);
      y += LABEL + NH + (rows ? 6 + rows * ROWH : 0) + GY;
    });
    const pos = (p) => ({ x: PAD + col.get(p.id) * (NW + GX), y: laneY[lane.get(p.tab)] });
    const Wd = PAD * 2 + cols * (NW + GX) - GX, Ht = y - GY + PAD;

    const box = document.createElement('div'); box.className = 'box';
    box.style.width = Wd + 'px'; box.style.height = Ht + 'px';
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'edges'); svg.setAttribute('width', Wd); svg.setAttribute('height', Ht);
    svg.innerHTML = '<defs>' +
      '<marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="ah"/></marker>' +
      '<marker id="ahd" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9z" class="ahd"/></marker></defs>';
    const el = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); svg.appendChild(n); return n; };

    const tabN = new Map(laneIds.map((id, n) => [id, n + 1]));
    laneIds.forEach((id, n) => {
      const ly = laneY[n];
      const t = el('text', { x: PAD, y: ly - 8, class: 'lane' });
      t.textContent = 'Tab ' + tabN.get(id) + (S.tabs[id] ? '' : ' · closed');
      const mine = pages.filter(p => p.tab === id);
      if (mine.length > 1) {
        const a = pos(mine[0]), b = pos(mine.at(-1));
        el('line', { x1: a.x + NW / 2, y1: ly + NH / 2, x2: b.x + NW / 2, y2: ly + NH / 2, class: 'track' });
      }
    });
    const byId = new Map(pages.map(p => [p.id, p]));
    for (const p of pages) {
      if (p.how !== 'link' || !p.from || !byId.has(p.from)) continue;
      const d = View.dangling(p), a = pos(byId.get(p.from)), b = pos(p);
      const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x - 2, y2 = b.y + NH / 2, mx = (x1 + x2) / 2;
      el('path', { d: `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`, class: 'edge' + (d ? ' dangling' : ''), 'marker-end': d ? 'url(#ahd)' : 'url(#ah)' });
      el('circle', { cx: x1, cy: y1, r: 3, class: 'tail' + (d ? ' dangling' : '') });
    }
    box.appendChild(svg);

    let n = 0;
    for (const p of pages) {
      const q = pos(p);
      const node = View.nodeEl(S, p, null);
      node.style.left = q.x + 'px'; node.style.top = q.y + 'px'; node.style.width = NW + 'px'; node.style.height = NH + 'px';
      if (first) node.style.setProperty('--n', n++);
      else node.style.animation = 'none';
      box.appendChild(node);
      const evs = evOf.get(p.id);
      if (evs && evs.length) {
        const ul = View.eventsEl(evs, hanging, { all: opened.has(p.id), keep: KEEP, keepHanging: true, onMore: () => { opened.add(p.id); render(); } });
        ul.style.left = q.x + 'px'; ul.style.top = (q.y + NH + 2) + 'px'; ul.style.width = (NW - 14) + 'px';
        if (first) ul.style.setProperty('--n', n++); else ul.style.animation = 'none';
        box.appendChild(ul);
      }
    }
    scroll.appendChild(box);
    if (first) {
      // open on the newest page, not on an empty corner
      const newest = pages.reduce((a, b) => (b.born > a.born ? b : a)), q = pos(newest);
      scroll.scrollLeft = Math.max(0, q.x - 80); scroll.scrollTop = Math.max(0, q.y - 120);
      first = false;
    }
    else { scroll.scrollLeft = keepX; scroll.scrollTop = keepY; }
  }

  View.subscribe((s) => { S = s; render(); });
  render();
})();
