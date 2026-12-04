// Dangle Point — runs inside every web page.
// 1. Hover a link for a moment and a chip drops down from it, saying whether the address still leads
//    somewhere, without opening it. A dead link shows its last copy in the Wayback Machine.
// 2. Tells the background which link was clicked (so the trace knows which words pointed where)
//    and what was copied. It never reads the page's text beyond a link's own words.
// 3. In exhibition mode, hangs the latest things you did from the cursor, as in the Dangle Point browser.
(() => {
  if (window.top !== window || window.__danglePoint) return;
  window.__danglePoint = true;

  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(m, (r) => { void chrome.runtime.lastError; res(r || {}); }); } catch (e) { res({}); }
  });
  const OWN_PREVIEW = /(^|\.)(wikipedia|wiktionary|wikimedia|wikivoyage|wikiquote|mediawiki)\.org$/.test(location.hostname);
  const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

  // ---------- one shadow root holds everything we draw, so the page's CSS can't touch it ----------
  const host = document.createElement('dangle-point');
  host.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    :host { --card: #FFFFFF; --ink: #171A20; --muted: #5E6674; --line: #D3D8DF; --accent: #1F4FE0; --gone: #C8364A; --page: #FFFFFF;
      --f: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, "PingFang SC", sans-serif; }
    @media (prefers-color-scheme: dark) {
      :host { --card: #232931; --ink: #E6E9EE; --muted: #8F99A8; --line: #3A424D; --accent: #86A2FF; --gone: #FF7A8A; --page: #1B2026; }
    }
    .chip { position: fixed; pointer-events: auto; max-width: 340px; min-width: 200px; padding: 9px 12px 10px; box-sizing: border-box;
      background: var(--card); color: var(--ink); border: 1px solid var(--line); border-radius: 10px;
      box-shadow: 0 1px 2px rgba(10,14,20,.12), 0 14px 32px -12px rgba(10,14,20,.45);
      font: 500 12.5px/1.35 var(--f); text-align: left; letter-spacing: normal;
      transform-origin: var(--ox, 20px) 0; animation: drop .32s cubic-bezier(.3,1.5,.5,1); }
    .chip.up { transform-origin: var(--ox, 20px) 100%; }
    @keyframes drop { from { transform: translateY(-6px) rotate(-3deg); opacity: 0; } to { transform: none; opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .chip { animation: none; } }
    .thread { position: fixed; width: 0; border-left: 1.5px solid var(--c, var(--muted)); pointer-events: none; }
    .knot { position: fixed; width: 5px; height: 5px; margin: -2.5px 0 0 -2.5px; border-radius: 50%; background: var(--c, var(--muted)); pointer-events: none; }
    .st { display: flex; align-items: center; gap: 7px; font-weight: 600; }
    .st i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
    .st small { font-weight: 500; color: var(--muted); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ln { margin-top: 3px; color: var(--muted); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ln b { color: var(--ink); font-weight: 500; }
    .st .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    .chip.dead .st .nm { text-decoration: line-through; text-decoration-color: var(--gone); }
    .ln .sw { color: var(--c); font-weight: 600; }
    .ln.err { color: var(--gone); white-space: normal; }
    button.q { color: var(--muted); border-color: transparent; padding: 3px 6px; }
    button.q:hover { background: none; color: var(--accent); border-color: var(--line); }
    .act { margin-top: 6px; display: flex; flex-wrap: wrap; gap: 6px; }
    button { all: unset; cursor: pointer; padding: 3px 9px; border-radius: 6px; font: 500 11.5px/1.4 var(--f); color: var(--accent); border: 1px solid var(--line); }
    button:hover { background: var(--accent); color: var(--page); border-color: var(--accent); }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    .chip.dead { border-color: var(--gone); border-style: dashed; }
    .spin { display: inline-block; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--muted); border-top-color: transparent; animation: sp .7s linear infinite; }
    @keyframes sp { to { transform: rotate(360deg); } }
    /* a pointer leaving: a line shoots from the link up and out through the top of the page */
    .fly { position: fixed; width: 0; border-left: 2px solid var(--accent); pointer-events: none; transform-origin: 50% 100%; }
    .fly::before { content: ''; position: absolute; left: -6px; top: -2px; border: 5px solid transparent; border-bottom: 8px solid var(--accent); border-top: 0; }
    .flyknot { position: fixed; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; border-radius: 50%; background: var(--accent); pointer-events: none; }
    /* a pointer landing: a thread drops in from the top of the page and a chip hangs from it */
    .landthread { position: fixed; top: 0; width: 0; border-left: 2px solid var(--c); pointer-events: none; transform-origin: 50% 0; }
    .land { position: fixed; pointer-events: auto; cursor: pointer; max-width: 320px; padding: 7px 11px 8px; box-sizing: border-box;
      background: var(--card); color: var(--ink); border: 1px solid var(--c); border-radius: 10px;
      box-shadow: 0 1px 2px rgba(10,14,20,.12), 0 14px 32px -12px rgba(10,14,20,.45);
      font: 500 12.5px/1.35 var(--f); text-align: left; letter-spacing: normal; transform-origin: var(--ox, 20px) 0; }
    .land.gone { border-style: dashed; }
    .land .st i { background: var(--c); }
    /* right click → Dangle-Point Map: a list that hangs where you clicked */
    .hist { position: fixed; pointer-events: auto; width: 340px; max-height: min(520px, 70vh); display: flex; flex-direction: column;
      background: var(--card); color: var(--ink); border: 1px solid var(--line); border-radius: 12px; box-sizing: border-box;
      box-shadow: 0 1px 2px rgba(10,14,20,.12), 0 18px 40px -14px rgba(10,14,20,.5); font: 500 12.5px/1.35 var(--f); text-align: left;
      transform-origin: var(--ox, 20px) 0; animation: drop .32s cubic-bezier(.3,1.5,.5,1); }
    .hist header { display: flex; align-items: baseline; gap: 8px; padding: 10px 12px 8px; border-bottom: 1px solid var(--line); }
    .hist header b { font-weight: 650; }
    .hist header small { color: var(--muted); font-size: 11.5px; flex: 1; }
    .hist .list { overflow: auto; padding: 4px 0 6px; overscroll-behavior: contain; }
    .hist .pg { position: relative; padding: 6px 12px 4px 26px; cursor: pointer; }
    .hist .pg:hover { background: color-mix(in srgb, var(--accent) 8%, transparent); }
    .hist .pg::before { content: ''; position: absolute; left: 13px; top: 12px; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
    .hist .pg.gone::before { background: var(--gone); }
    .hist .pg.closed::before { background: transparent; box-shadow: inset 0 0 0 1.5px var(--muted); }
    .hist .pg.here { box-shadow: inset 2px 0 0 var(--accent); }
    .hist .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
    .hist .pg.gone .t { color: var(--gone); }
    .hist .m { color: var(--muted); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .hist .m b { color: var(--ink); font-weight: 500; }
    .hist ul { list-style: none; margin: 3px 0 2px; padding: 0 0 0 9px; border-left: 1.5px solid var(--line); }
    .hist li { font-size: 11.5px; color: var(--ink); padding: 1px 0; display: flex; gap: 6px; }
    .hist li span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .hist li time { color: var(--muted); margin-left: auto; flex: none; font-variant-numeric: tabular-nums; }
    .hist li.gone span { color: var(--gone); }
    .hist footer { display: flex; gap: 6px; padding: 8px 12px 10px; border-top: 1px solid var(--line); }
    .hist .empty { padding: 14px 12px; color: var(--muted); }
    canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; }
    /* the Dangle Point look (the browser's): white paper, thin black lines, hard grey shadows, Geneva, red yarn for what hangs */
    :host { --card: #FFFFFF; --ink: #141414; --muted: #5C5C58; --line: #141414; --accent: #141414; --gone: #A8182C; --page: #FFFFFF;
      --yarn: #A8182C; --yarn-dark: #6A0C19; --fuzz: rgba(168,24,44,.22); --paper-sh: 0 0 0 1.2px #141414, 4px 4px 0 #9E9D97;
      --f: Geneva, "Helvetica Neue", Arial, sans-serif; }
    .chip, .land, .hist { border: 0 !important; border-radius: 5px !important; box-shadow: var(--paper-sh) !important; }
    .chip.dead, .land.gone { outline: 1.5px dashed var(--gone); outline-offset: -1.5px; box-shadow: none !important; }
    .land { padding-top: 15px; }
    .land::before { content: ''; position: absolute; left: calc(var(--ox, 20px) - 4px); top: 4px; width: 8px; height: 8px; border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, #fff 0 12%, #d3d6db 30%, #80858d 72%, #4a4e55); box-shadow: 1px 1.5px 1.5px rgba(0,0,0,.35); }
    .landthread, .thread, .fly { border-left: 0 !important; width: 2px !important; margin-left: -1px; border-radius: 1px;
      background: linear-gradient(90deg, var(--yarn), var(--yarn-dark)); box-shadow: 0 0 2px var(--fuzz); }
    .fly::before { display: none; }
    .knot, .flyknot { background: var(--yarn); }
    button { border-radius: 6px; }
    .hist header, .hist footer { border-color: #141414; }
  </style>`;
  (document.documentElement || document.body).appendChild(host);

  // dead links you've hovered stay marked on the page with a red wavy underline
  const mark = document.createElement('style');
  mark.textContent = 'a[data-dangle="dead"]{ text-decoration: underline wavy #C8364A !important; text-decoration-thickness: 1px !important; text-underline-offset: 3px !important; }'
    // a dead link's words come loose from the line and hang off it, pinned at their first letter
    + 'a[data-droop]{ display: inline-block !important; transform-origin: 0 45%; animation: dp-droop 1.6s cubic-bezier(.3,1.7,.45,1) forwards; }'
    + '@keyframes dp-droop { from { transform: none; } to { transform: rotate(var(--dp-droop, 4deg)) translateY(2px); } }'
    + '@media (prefers-reduced-motion: reduce) { a[data-droop]{ animation: none; transform: rotate(var(--dp-droop, 4deg)) translateY(2px); } }';
  (document.head || document.documentElement).appendChild(mark);

  // ---------- telling the trace what happened ----------
  // after a pull (see "point / dangle" below) the browser fires its own click; we swallow it and
  // follow the link ourselves once the string has gone taut, or not at all if it went slack
  let swallowUntil = 0, ourClick = null;
  addEventListener('click', (e) => {
    if (!ourClick && Date.now() < swallowUntil) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    const pulled = ourClick; ourClick = null;
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || !/^https?:/i.test(a.href)) return;
    const img = a.querySelector('img');
    const cx = pulled ? pulled.x : e.clientX;
    send({ type: 'click', href: a.href, text: clip(a.innerText || a.getAttribute('aria-label') || a.title || (img && img.alt), 60), fx: cx / innerWidth });
    if (!pulled && a.href.split('#')[0] !== location.href.split('#')[0]) leave(e.clientX, e.clientY);
  }, true);

  // ---------- pointers leaving and landing ----------
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function leave(x, y) {
    if (calm) return;
    close();
    const line = document.createElement('div'), knot = document.createElement('div');
    line.className = 'fly'; knot.className = 'flyknot';
    line.style.left = x + 'px'; line.style.top = '0px'; line.style.height = y + 'px';
    knot.style.left = x + 'px'; knot.style.top = y + 'px';
    root.append(line, knot);
    // the line grows up out of the link, then its tail follows it off the top of the page
    line.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 260, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' })
      .finished.then(() => {
        line.style.transformOrigin = '50% 0';
        return line.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], { duration: 320, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }).finished;
      }).then(() => { line.remove(); knot.remove(); }, () => {});
    knot.animate([{ opacity: 1, transform: 'scale(1.6)' }, { opacity: 1, transform: 'scale(1)', offset: .3 }, { opacity: 0 }], { duration: 700, fill: 'forwards' });
  }

  function land(r) {
    const W = innerWidth, x = Math.max(28, Math.min(W - 60, r.fx ? r.fx * W : W * .32));
    const c = r.gone ? 'var(--gone)' : 'var(--accent)', drop = 64;
    const thread = document.createElement('div'), chip = document.createElement('div');
    thread.className = 'landthread'; chip.className = 'land' + (r.gone ? ' gone' : '');
    thread.style.setProperty('--c', c); chip.style.setProperty('--c', c);
    thread.style.left = x + 'px'; thread.style.height = drop + 'px';
    const head = document.createElement('div'); head.className = 'st';
    const dot = document.createElement('i'), word = document.createElement('span'), why = document.createElement('small');
    word.textContent = r.gone ? 'Landed on nothing' : 'Pointed here';
    why.textContent = r.gone ? (r.code ? String(r.code) : 'gone') : (r.otherTab ? 'into a new tab' : '');
    head.append(dot, word, why); chip.appendChild(head);
    const ln = (parts) => { const d = document.createElement('div'); d.className = 'ln'; parts.forEach(q => { if (typeof q === 'string') d.append(q); else { const b = document.createElement('b'); b.textContent = q.b; d.append(b); } }); chip.appendChild(d); };
    ln(['from ', { b: DP.short(r.from, 46) }]);
    if (r.via) ln(['via “', { b: DP.short(r.via, 40) }, '”']);
    chip.title = 'Go back to the page that pointed here';
    root.append(thread, chip);
    const cw = chip.offsetWidth, left = Math.max(8, Math.min(W - cw - 8, x - 22));
    chip.style.left = left + 'px'; chip.style.top = drop + 'px';
    chip.style.setProperty('--ox', (x - left) + 'px');

    let gone = false, hold = 0, over = false;
    const out = () => {
      if (gone || over) return;
      gone = true;
      const up = { duration: 380, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' };
      chip.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(' + (-drop - chip.offsetHeight) + 'px)', opacity: 0 }], up);
      thread.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }], up).finished.then(() => { thread.remove(); chip.remove(); }, () => {});
    };
    chip.addEventListener('mouseenter', () => { over = true; clearTimeout(hold); });
    chip.addEventListener('mouseleave', () => { over = false; hold = setTimeout(out, 1200); });
    chip.addEventListener('click', () => { if (r.otherTab) send({ type: 'focusPage', id: r.fromId }); else history.back(); out(); });
    if (calm) { hold = setTimeout(out, 4200); return; }
    // the thread falls from the top of the page, the chip swings on it a little, settles, then is pulled back up
    thread.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 300, easing: 'cubic-bezier(.3,1.3,.5,1)' });
    chip.animate([
      { transform: 'translateY(' + (-drop - 40) + 'px) rotate(0deg)', opacity: 0 },
      { transform: 'translateY(0) rotate(-4deg)', opacity: 1, offset: .35 },
      { transform: 'rotate(2.5deg)', offset: .6 },
      { transform: 'rotate(-1deg)', offset: .8 },
      { transform: 'none' }], { duration: 900, easing: 'ease-out' });
    hold = setTimeout(out, 3800);
  }
  // ---------- right click → "Dangle-Point Map": the history as a list, where you clicked ----------
  let menuAt = null, hist = null;
  addEventListener('contextmenu', (e) => { menuAt = { x: e.clientX, y: e.clientY }; }, true);
  function closeHistory() { if (hist) { hist.remove(); hist = null; removeEventListener('pointerdown', outside, true); } }
  const outside = (e) => { if (hist && !e.composedPath().includes(hist)) closeHistory(); };
  async function showHistory() {
    closeHistory(); close();
    const r = await send({ type: 'history' });
    const W = innerWidth, Hh = innerHeight, at = menuAt || { x: W / 2 - 170, y: 80 };
    const box = document.createElement('div'); box.className = 'hist'; hist = box;
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
    const pages = (r && r.pages) || [];
    const head = el('header'); head.append(el('b', '', 'Dangle-Point Map'), el('small', '', pages.length ? pages.length + (pages.length === 1 ? ' page' : ' pages') + ', newest first' : ''));
    const x = el('button', '', '×'); x.title = 'Close'; x.onclick = closeHistory; head.append(x);
    const list = el('div', 'list');
    if (!pages.length) list.append(el('p', 'empty', 'Nothing traced yet. Follow a link and it will be listed here.'));
    for (const p of pages) {
      const row = el('div', 'pg' + (p.status === 'gone' ? ' gone' : '') + (p.status === 'closed' ? ' closed' : '') + (p.id === r.here ? ' here' : ''));
      row.append(el('div', 't', (p.status === 'gone' ? 'gone: ' : '') + DP.short(p.title, 60)));
      const m = el('div', 'm');
      const how = p.how === 'link' && p.from ? ['← ', { b: DP.short(p.from, 30) }].concat(p.via ? [' via “', { b: DP.short(p.via, 24) }, '”'] : [])
        : [p.how === 'typed' ? 'typed in' : 'opened'];
      how.forEach(q => { if (typeof q === 'string') m.append(q); else m.append(el('b', '', q.b)); });
      m.append(' · ' + DP.ago(p.born) + (p.status === 'gone' && p.code ? ' · ' + p.code : '') + (p.status === 'closed' ? ' · closed' : ''));
      row.append(m);
      if (p.events.length) {
        const ul = el('ul');
        p.events.slice(-8).reverse().forEach(e => { const li = el('li', e.gone ? 'gone' : ''); li.append(el('span', '', e.label), el('time', '', DP.hms(e.born).slice(0, 5))); ul.append(li); });
        if (p.events.length > 8) ul.append(el('li', '', '+ ' + (p.events.length - 8) + ' earlier'));
        row.append(ul);
      }
      row.title = p.url;
      row.onclick = () => { send({ type: 'focusPage', id: p.id }); closeHistory(); };
      list.append(row);
    }
    const foot = el('footer');
    const map = el('button', '', 'Expand to all'); map.onclick = () => { send({ type: 'openMap' }); closeHistory(); };
    foot.append(map);
    box.append(head, list, foot);
    root.append(box);
    const bw = box.offsetWidth, bh = box.offsetHeight;
    const left = Math.max(8, Math.min(W - bw - 8, at.x - 20)), top = at.y + 10 + bh < Hh - 8 ? at.y + 10 : Math.max(8, at.y - 10 - bh);
    box.style.left = left + 'px'; box.style.top = top + 'px'; box.style.setProperty('--ox', (at.x - left) + 'px');
    setTimeout(() => addEventListener('pointerdown', outside, true), 0);
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeHistory(); }, true);

  send({ type: 'arrival' }).then((r) => { if (r && r.from) land(r); });
  // a page whose server said nothing is here: the pointer, laid over it (with a way to see the site's own page)
  send({ type: 'isGone' }).then((r) => {
    if (!r || !r.id || !(chrome.runtime && chrome.runtime.getURL)) return;
    const f = document.createElement('iframe');
    f.src = chrome.runtime.getURL('gone.html?overlay=1&id=' + r.id);
    f.style.cssText = 'all: initial; position: fixed; inset: 0; width: 100vw; height: 100vh; border: 0; z-index: 2147483646; background: #fff;';
    document.documentElement.append(f);
    addEventListener('message', (e) => { if (e.source === f.contentWindow && e.data && e.data.dp === 'gone-close') f.remove(); });
  });
  addEventListener('copy', () => {
    const s = clip(String(getSelection()), 60);
    if (s) send({ type: 'copy', text: s });
  }, true);

  // ---------- the hover chip ----------
  const COLORS = { alive: 'hsl(152 55% 42%)', moved: 'hsl(36 85% 48%)', dead: 'var(--gone)', locked: 'hsl(268 50% 55%)', unsure: 'var(--muted)', checking: 'var(--muted)' };
  const WORD = { alive: 'Still there', moved: 'Moved', dead: 'Dangling', locked: 'Locked', unsure: 'Not sure', checking: 'Checking' };
  let cur = null, hoverTimer = 0, hideTimer = 0, mx = 0, my = 0;

  addEventListener('mousemove', (e) => { mx = e.clientX; my = e.clientY; }, { passive: true, capture: true });
  addEventListener('mouseover', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    if (cur && cur.a === a) { clearTimeout(hideTimer); return; }
    if (!/^https?:/i.test(a.href)) return;
    if (a.href.split('#')[0] === location.href.split('#')[0]) return;   // a jump within this page
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => open(a), 380);
  }, true);
  addEventListener('mouseout', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    if (e.relatedTarget && a.contains(e.relatedTarget)) return;
    clearTimeout(hoverTimer);
    if (cur && cur.a === a) scheduleHide();
  }, true);
  addEventListener('scroll', () => close(), { passive: true, capture: true });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); }, true);

  function scheduleHide() { clearTimeout(hideTimer); hideTimer = setTimeout(close, 260); }
  function close() {
    clearTimeout(hideTimer); clearTimeout(hoverTimer);
    if (!cur) return;
    cur.els.forEach(n => n.remove());
    cur = null;
  }

  function open(a) {
    close();
    if (pull && pull.rope) return;
    // the line of the link the cursor is on (a link can wrap over two lines)
    const rects = [...a.getClientRects()];
    const r = rects.find(q => my >= q.top - 2 && my <= q.bottom + 2) || rects[0] || a.getBoundingClientRect();
    if (!r || r.width === 0) return;
    const x = Math.max(r.left + 4, Math.min(r.right - 4, mx));
    const chip = document.createElement('div'), thread = document.createElement('div'), knot = document.createElement('div');
    chip.className = 'chip'; thread.className = 'thread'; knot.className = 'knot';
    chip.addEventListener('mouseenter', () => clearTimeout(hideTimer));
    chip.addEventListener('mouseleave', scheduleHide);
    root.append(thread, knot, chip);
    cur = { a, url: a.href, els: [chip, thread, knot], x, r };
    render({ state: 'checking' });
    checkOnce(a.href).then((res) => {
      if (res.state === 'dead') droop(a);
      if (!cur || cur.a !== a) return;
      if (res.off) { close(); return; }
      render(res);
    });
  }

  // Saving takes the archive 10–30 seconds. The chip says so while it waits; if you've moved on by then,
  // a small note in the corner says it's done.
  const saving = new Map();   // address -> 'saving' | { url, ts } | { error }
  const spinner = () => { const n = document.createElement('span'); n.className = 'spin'; return n; };
  function saveCopy(url, res) {
    saving.set(url, 'saving');
    if (cur && cur.url === url) render(res);
    send({ type: 'saveCopy', url }).then((r) => {
      saving.set(url, r && (r.url || r.error) ? r : { error: 'refused' });
      if (cur && cur.url === url) render(res);
      else if (r && r.url) note(url, r.url);
    });
  }
  // Keep: a private copy, as a file on this computer (see background.js)
  const kept = new Map();   // address -> 'keeping' | { id, at } | { error }
  function keepCopy(url, res, a) {
    kept.set(url, 'keeping');
    if (cur && cur.url === url) render(res);
    send({ type: 'keep', url, via: clip(a && (a.innerText || a.title), 60) }).then((r) => {
      kept.set(url, r && (r.id || r.error) ? r : { error: 'something went wrong' });
      if (cur && cur.url === url) render(res);
      else if (r && r.id) keptNote(r);
    });
  }
  function keptNote(r) {
    const n = document.createElement('div'); n.className = 'chip';
    n.style.left = '16px'; n.style.bottom = '16px'; n.style.top = 'auto';
    const head = document.createElement('div'); head.className = 'st';
    const dot = document.createElement('i'); dot.style.background = r.error ? 'var(--gone)' : 'var(--accent)';
    const w = document.createElement('span'); w.textContent = r.error ? 'Could not keep a copy' : 'Kept a copy';
    const why = document.createElement('small'); why.textContent = r.error ? r.error : DP.short(r.title || '', 40);
    head.append(dot, w, why); n.appendChild(head);
    if (!r.error) {
      const ln = document.createElement('div'); ln.className = 'ln'; ln.textContent = 'in Downloads / Dangle Point, only on this computer'; n.appendChild(ln);
      const act = document.createElement('div'); act.className = 'act';
      const o = document.createElement('button'); o.type = 'button'; o.textContent = 'Open my copy';
      o.addEventListener('click', () => { send({ type: 'openKept', id: r.id }); n.remove(); });
      const l = document.createElement('button'); l.type = 'button'; l.textContent = 'Wayback Machine';
      l.addEventListener('click', () => { send({ type: 'openLibrary' }); n.remove(); });
      act.append(o, l); n.appendChild(act);
    }
    root.appendChild(n);
    let t = setTimeout(() => n.remove(), 7000);
    n.addEventListener('mouseenter', () => clearTimeout(t));
    n.addEventListener('mouseleave', () => { t = setTimeout(() => n.remove(), 2000); });
  }
  function note(url, copy) {
    const n = document.createElement('div'); n.className = 'chip';
    n.style.left = '16px'; n.style.bottom = '16px'; n.style.top = 'auto';
    const head = document.createElement('div'); head.className = 'st';
    const dot = document.createElement('i'); dot.style.background = 'hsl(152 55% 42%)';
    const w = document.createElement('span'); w.textContent = 'Saved a copy';
    const why = document.createElement('small'); why.textContent = DP.short(DP.hostPath(url), 40);
    head.append(dot, w, why); n.appendChild(head);
    const act = document.createElement('div'); act.className = 'act';
    const o = document.createElement('button'); o.type = 'button'; o.textContent = 'Open saved copy';
    o.addEventListener('click', () => { send({ type: 'openArchive', url: copy }); n.remove(); });
    act.appendChild(o); n.appendChild(act);
    root.appendChild(n);
    let t = setTimeout(() => n.remove(), 7000);
    n.addEventListener('mouseenter', () => clearTimeout(t));
    n.addEventListener('mouseleave', () => { t = setTimeout(() => n.remove(), 2000); });
  }

  function render(res) {
    const { chip, x, r } = { chip: cur.els[0], x: cur.x, r: cur.r };
    const [, thread, knot] = cur.els;
    const st = res.state || 'unsure';
    chip.className = 'chip' + (st === 'dead' ? ' dead' : '');
    chip.style.setProperty('--c', COLORS[st]);
    thread.style.setProperty('--c', COLORS[st]); knot.style.setProperty('--c', COLORS[st]);
    chip.textContent = '';

    // two lines + buttons: [● where it goes] / [state · your history · copies]. The technical reason
    // (e.g. "answers · 200") is in the tooltip; long status words only appear while something is happening.
    const b = (t) => { const n = document.createElement('b'); n.textContent = t; return n; };
    const head = document.createElement('div'); head.className = 'st';
    const dot = document.createElement(st === 'checking' ? 'span' : 'i'); if (st === 'checking') dot.className = 'spin';
    const name = document.createElement('span'); name.className = 'nm';
    name.textContent = st === 'checking' || st === 'dead' || !res.title ? DP.short(DP.hostPath(res.finalUrl || cur.url), 48) : res.title;
    head.append(dot, name);
    head.title = (WORD[st] || st) + (res.reason ? ' — ' + res.reason : '') + '\n' + (res.finalUrl || cur.url);
    chip.appendChild(head);

    const line = (parts, cls) => { const d = document.createElement('div'); d.className = 'ln' + (cls ? ' ' + cls : ''); d.append(...parts); chip.appendChild(d); return d; };
    if (st === 'checking') return place();

    const meta = [];
    // green already says "still there"; only the other states get a word
    if (st !== 'alive') { const sw = document.createElement('b'); sw.className = 'sw'; sw.textContent = WORD[st] || st; meta.push(sw); }
    if (st !== 'alive' && res.reason) meta.push(res.reason);
    const t = res.trace || {};
    if (t.open) meta.push(t.fading ? 'open in a faded tab' : 'open in another tab');
    else if (t.visits) meta.push('visited ' + DP.ago(t.last) + (t.visits > 1 ? ' ×' + t.visits : ''));
    else meta.push('new to you');
    const arc = res.archive;
    const mine = kept.get(cur.url) || res.kept;
    const hasMine = !!(mine && mine.at);
    if (hasMine) meta.push('kept ' + DP.ago(mine.at));
    const sv = saving.get(cur.url);
    if (arc && arc.url) meta.push('Wayback ' + DP.waybackDate(arc.ts));
    else if (sv && sv.url) meta.push('Wayback just now');
    else if (arc && arc.none) meta.push('not in Wayback');
    const m = line([]);
    meta.forEach((p, i) => { if (i) m.append(' · '); m.append(p); });
    m.title = meta.map(p => typeof p === 'string' ? p : p.textContent).join(' · ');

    // what is happening right now, or what just went wrong
    const kv = kept.get(cur.url);
    if (kv === 'keeping') line([spinner(), ' keeping a copy on this computer…']);
    else if (kv && kv.error) line(['could not keep it: ' + kv.error], 'err');
    if (sv === 'saving') line([spinner(), ' saving to the Wayback Machine…']);
    else if (sv && sv.error) line([sv.error === 'busy' ? 'Wayback is busy, try again in a minute' : 'Wayback could not save it this time'], 'err');

    const act = document.createElement('div'); act.className = 'act';
    const btn = (label, fn, tip, quiet) => { const n = document.createElement('button'); n.type = 'button'; n.textContent = label; if (tip) n.title = tip; if (quiet) n.className = 'q';
      n.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); fn(); }); act.appendChild(n); };
    // open: your own copy first, then the archive's
    if (hasMine) btn('My copy', () => { send({ type: 'openKept', id: mine.id }); close(); }, 'Open the copy you kept on this computer');
    const copyUrl = arc && arc.url ? arc.url : sv && sv.url ? sv.url : '';
    if (copyUrl) btn('Wayback copy', () => { send({ type: 'openArchive', url: copyUrl }); close(); }, 'Open the copy saved in the Wayback Machine');
    else if (!(arc && arc.none) && (st === 'dead' || st === 'moved'))
      btn('Find a copy', () => send({ type: 'archive', url: cur.url }).then((w) => { if (cur) render(Object.assign({}, res, { archive: w && (w.url ? w : { none: true }) })); }), 'Look in the Wayback Machine');
    // make a copy: privately on this computer, or publicly in the Wayback Machine
    if (st !== 'dead' && !hasMine && kv !== 'keeping')
      btn(kv && kv.error ? 'Keep again' : 'Keep', () => keepCopy(cur.url, res, cur.a), 'Keep a copy on this computer (Downloads / Dangle Point)', true);
    if ((st === 'alive' || st === 'moved' || st === 'locked') && sv !== 'saving' && !(sv && sv.url))
      btn(sv && sv.error ? 'Wayback again' : 'Save to Wayback', () => saveCopy(cur.url, res), 'Ask the Wayback Machine to save a public copy (10–30 s)', true);
    if (act.childNodes.length) chip.appendChild(act);
    place();

    function place() {
    // hang it from the link: a short thread from under the cursor down to the chip
    const W = innerWidth, H = innerHeight;
    const cw = chip.offsetWidth, ch = chip.offsetHeight;
    // sites with their own link previews (Wikipedia's drops below the link): hang ours above instead
    const fits = { down: r.bottom + 12 + ch < H - 8, up: r.top - 12 - ch > 8 };
    const below = OWN_PREVIEW ? !fits.up : (fits.down || r.top < ch + 20);
    const left = Math.max(8, Math.min(W - cw - 8, x - 22));
    const top = below ? r.bottom + 12 : r.top - 12 - ch;
    chip.classList.toggle('up', !below);
    chip.style.left = left + 'px'; chip.style.top = top + 'px';
    chip.style.setProperty('--ox', (x - left) + 'px');
    const ty = below ? r.bottom + 1 : r.top - 12;
    thread.style.left = x + 'px'; thread.style.top = ty + 'px'; thread.style.height = '11px';
    knot.style.left = x + 'px'; knot.style.top = (below ? r.bottom + 1 : r.top - 1) + 'px';
    }
  }

  // ---------- point / dangle: every link is a string ----------
  // A plain click still works as always. Press on a link and pull, and a string comes out of it,
  // tied to the spot you pressed. Whether it can be pulled tight depends on what is at the other end:
  //   still there → the string goes taut (point). Let go and it snaps off the top of the page, and you follow it.
  //   dangling    → it never tightens; it sags, and when you let go it drops and hangs off the link (dangle).
  //   Escape while pulling → it winds back into the link.
  const checks = new Map();   // address -> promise of the background's answer
  function checkOnce(url) {
    if (!checks.has(url)) checks.set(url, send({ type: 'check', url }));
    return checks.get(url);
  }
  function droop(a) {
    a.dataset.dangle = 'dead';
    // only single-line links can tip over without breaking the text around them
    if (a.getClientRects().length === 1 && !a.dataset.droop) {
      a.style.setProperty('--dp-droop', (3 + Math.random() * 3).toFixed(1) + 'deg');
      a.dataset.droop = '1';
    }
  }

  const RC = matchMedia('(prefers-color-scheme: dark)').matches
    ? { alive: '#86A2FF', moved: '#E8A23A', locked: '#B48CF0', dead: '#FF7A8A', unsure: '#8F99A8', checking: '#8F99A8', card: '#232931', ink: '#E6E9EE', page: '#1B2026' }
    : { alive: '#1F4FE0', moved: '#C98414', locked: '#7E52C8', dead: '#C8364A', unsure: '#5E6674', checking: '#5E6674', card: '#FFFFFF', ink: '#171A20', page: '#FFFFFF' };
  // how much extra string there is beyond the straight distance: none means it pulls tight
  const SLACK = { alive: 0, locked: 6, moved: 14, unsure: 34, checking: 46 };
  const N = 30;
  const ropes = [];
  let pull = null, rc = null, rctx = null, rdpr = 1, rraf = 0, prevSelect = '';

  function ropeCanvas() {
    if (rc) return;
    rc = document.createElement('canvas');
    root.appendChild(rc);
    rctx = rc.getContext('2d');
    const size = () => { rdpr = Math.min(devicePixelRatio || 1, 2); rc.width = innerWidth * rdpr; rc.height = innerHeight * rdpr; };
    size(); addEventListener('resize', size);
  }
  function ropeAnchor(r) { const b = r.a.getBoundingClientRect(); return { x: b.left + r.ox, y: b.top + r.oy }; }

  function beginRope(p) {
    close(); clearTimeout(hoverTimer);
    ropeCanvas();
    const a = p.a, b = a.getBoundingClientRect();
    const line = [...a.getClientRects()].find(q => p.y0 >= q.top - 2 && p.y0 <= q.bottom + 2) || b;
    const ax = Math.max(line.left + 2, Math.min(line.right - 2, p.x0)), ay = line.bottom - 1;
    const r = { a, ox: ax - b.left, oy: ay - b.top, pts: [], L: 0, state: 'checking', res: {}, held: true,
      end: { x: p.x0, y: p.y0 }, fly: 0, retract: false, born: performance.now() };
    for (let i = 0; i < N; i++) r.pts.push({ x: ax, y: ay, px: ax, py: ay });
    r.check = checkOnce(a.href).then((res) => {
      res = res || {};
      r.res = res;
      r.state = res.off ? 'unsure' : (res.state || 'unsure');
      if (r.state === 'dead') droop(a);
      return r;
    });
    prevSelect = document.documentElement.style.userSelect;
    document.documentElement.style.userSelect = 'none';
    try { getSelection().removeAllRanges(); } catch (e) {}
    ropes.push(r);
    p.rope = r;
    if (!rraf) rraf = requestAnimationFrame(ropeStep);
  }

  async function releaseRope(p) {
    const r = p.rope;
    document.documentElement.style.userSelect = prevSelect;
    // the answer may still be on its way: keep holding the string where you let go, for a moment
    if (r.state === 'checking') await Promise.race([r.check, new Promise(res => setTimeout(res, 1600))]);
    if (r.state === 'checking') r.state = 'unsure';
    if (r.state === 'dead') {
      // nothing at the other end: let go and the string drops, and hangs from the link
      r.held = false;
      const A = ropeAnchor(r), d = Math.hypot(r.end.x - A.x, r.end.y - A.y);
      r.rest = Math.max(70, Math.min(190, d * .45 + 50));
      r.droppedAt = performance.now();
      const hanging = ropes.filter(q => q.state === 'dead' && !q.held && !q.retract);
      if (hanging.length > 8) hanging[0].retract = true;
      return;
    }
    // something there: the string snaps tight and shoots off the top of the page, and you follow it
    r.fly = performance.now(); r.flyFrom = { x: r.end.x, y: r.end.y };
    setTimeout(() => {
      ourClick = { x: r.flyFrom.x };
      r.a.click();
      ourClick = null;
      setTimeout(() => { r.retract = true; }, 700);   // still here (a new tab, or the page didn't leave)
    }, 300);
  }

  function cancelRope(r) {
    document.documentElement.style.userSelect = prevSelect;
    r.held = false; r.retract = true;
  }

  addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.pointerType === 'touch') return;
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || !/^https?:/i.test(a.href)) return;
    if (a.href.split('#')[0] === location.href.split('#')[0]) return;
    pull = { a, x0: e.clientX, y0: e.clientY, rope: null };
  }, true);
  addEventListener('pointermove', (e) => {
    if (!pull) return;
    if (!pull.rope) {
      if (Math.hypot(e.clientX - pull.x0, e.clientY - pull.y0) < 9) return;
      beginRope(pull);
    }
    pull.rope.end = { x: e.clientX, y: e.clientY };
  }, true);
  addEventListener('pointerup', () => {
    if (!pull) return;
    const p = pull; pull = null;
    if (!p.rope) return;   // a plain click: leave it alone
    swallowUntil = Date.now() + 400;
    releaseRope(p);
  }, true);
  addEventListener('pointercancel', () => { if (pull && pull.rope) cancelRope(pull.rope); pull = null; }, true);
  // links are draggable by default; while pulling a string, they aren't
  addEventListener('dragstart', (e) => { if (pull) e.preventDefault(); }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && pull && pull.rope) { cancelRope(pull.rope); pull = null; } }, true);

  function ropeStep() {
    const now = performance.now();
    for (let n = ropes.length - 1; n >= 0; n--) {
      const r = ropes[n];
      if (!r.a.isConnected) { ropes.splice(n, 1); continue; }
      const A = ropeAnchor(r), P = r.pts, last = P[N - 1];
      let pinEnd = r.held;
      if (r.fly) {
        // the free end rushes up and out through the top of the page
        const t = Math.min(1, (now - r.fly) / 300), e = t * t * (3 - 2 * t);
        r.end = { x: r.flyFrom.x, y: r.flyFrom.y + (-60 - r.flyFrom.y) * e };
        pinEnd = true;
      }
      const d = Math.hypot(r.end.x - A.x, r.end.y - A.y);
      let want;
      if (r.retract) want = 0;
      else if (r.fly) want = d;
      else if (r.held) want = r.state === 'dead' ? d + 90 + d * .35 : d + (SLACK[r.state] ?? 30);
      else want = r.rest;
      r.L += (want - r.L) * (r.retract ? .16 : .2);
      if (r.retract && r.L < 3) { ropes.splice(n, 1); continue; }
      // a plain string: points that keep moving the way they were, pulled down a little, held at fixed spacing
      const g = r.state === 'dead' ? .55 : .35;
      for (let i = 1; i < N; i++) {
        const q = P[i], vx = (q.x - q.px) * .97, vy = (q.y - q.py) * .97;
        q.px = q.x; q.py = q.y; q.x += vx; q.y += vy + g;
      }
      const seg = Math.max(r.L, .5) / (N - 1);
      for (let k = 0; k < 28; k++) {
        P[0].x = A.x; P[0].y = A.y;
        if (pinEnd && !r.retract) { last.x = r.end.x; last.y = r.end.y; }
        for (let i = 0; i < N - 1; i++) {
          const p1 = P[i], p2 = P[i + 1];
          const dx = p2.x - p1.x, dy = p2.y - p1.y, dd = Math.hypot(dx, dy) || .0001, diff = (dd - seg) / dd;
          const fixed1 = i === 0, fixed2 = i + 1 === N - 1 && pinEnd && !r.retract;
          if (fixed1 && fixed2) continue;
          const w1 = fixed1 ? 0 : fixed2 ? 1 : .5, w2 = fixed2 ? 0 : fixed1 ? 1 : .5;
          p1.x += dx * diff * w1; p1.y += dy * diff * w1;
          p2.x -= dx * diff * w2; p2.y -= dy * diff * w2;
        }
      }
      // a string pulled tight has no give: draw it toward the straight line between its two ends
      if (pinEnd && !r.retract && (r.fly || SLACK[r.state] === 0)) {
        const k = r.fly ? .6 : .35;
        for (let i = 1; i < N - 1; i++) {
          const t = i / (N - 1), q = P[i];
          q.x += (A.x + (last.x - A.x) * t - q.x) * k; q.y += (A.y + (last.y - A.y) * t - q.y) * k;
        }
      }
      if (r.fly && now - r.fly > 1400) ropes.splice(n, 1);
    }
    drawRopes(now);
    rraf = ropes.length ? requestAnimationFrame(ropeStep) : 0;
    if (!rraf && rctx) rctx.clearRect(0, 0, rc.width, rc.height);
  }

  const RFONT = '600 12px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif';
  function drawRopes(now) {
    const ctx = rctx;
    ctx.setTransform(rdpr, 0, 0, rdpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const r of ropes) {
      const P = r.pts, c = RC[r.state] || RC.unsure, taut = r.held && !r.fly && SLACK[r.state] === 0;
      ctx.strokeStyle = c; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.lineWidth = r.fly ? 2.4 : taut ? 2.2 : 1.6;
      ctx.beginPath(); ctx.moveTo(P[0].x, P[0].y);
      for (let i = 1; i < N - 1; i++) ctx.quadraticCurveTo(P[i].x, P[i].y, (P[i].x + P[i + 1].x) / 2, (P[i].y + P[i + 1].y) / 2);
      ctx.lineTo(P[N - 1].x, P[N - 1].y);
      ctx.stroke();
      // the knot where the string is tied to the link
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(P[0].x, P[0].y, 3, 0, Math.PI * 2); ctx.fill();
      if (r.retract) continue;
      const E = P[N - 1];
      if (r.state === 'dead') {
        // the loose end: an empty ring, tied to nothing
        ctx.setLineDash([3, 2.5]); ctx.lineWidth = 1.4;
        ctx.fillStyle = RC.page; ctx.beginPath(); ctx.arc(E.x, E.y + 5, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.setLineDash([]);
      } else if (!r.fly) {
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(E.x, E.y, taut ? 4 : 3, 0, Math.PI * 2); ctx.fill();
      }
      // a few words at the end of the string while you hold it, and briefly after a dead one drops
      let label = '';
      const res = r.res || {};
      if (r.held && !r.fly) {
        label = r.state === 'checking' ? 'pointing…'
          : r.state === 'dead' ? 'nothing at the end' + (res.reason ? ' · ' + res.reason : '')
          : r.state === 'moved' ? 'moved → ' + DP.short(DP.hostPath(res.finalUrl || r.a.href), 34)
          : r.state === 'locked' ? 'locked · ' + DP.short(res.title || DP.hostPath(r.a.href), 34)
          : '→ ' + DP.short(res.title || DP.hostPath(res.finalUrl || r.a.href), 40);
      } else if (r.state === 'dead' && r.droppedAt && now - r.droppedAt < 2600) label = 'nothing at the end';
      if (label) {
        const fade = r.held ? 1 : Math.max(0, 1 - (now - r.droppedAt - 1800) / 800);
        ctx.save(); ctx.globalAlpha = fade;
        ctx.font = RFONT; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        const tw = ctx.measureText(label).width, bx = Math.min(innerWidth - tw - 26, E.x + 12), by = E.y + (r.held ? 18 : 22);
        ctx.fillStyle = RC.card; ctx.strokeStyle = c; ctx.lineWidth = 1;
        if (r.state === 'dead') ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.roundRect(bx, by - 11, tw + 18, 22, 7); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = r.state === 'dead' ? c : RC.ink; ctx.fillText(label, bx + 9, by + .5);
        ctx.restore();
      }
    }
  }

  // ---------- exhibition mode: what you did hangs from the cursor ----------
  // The same physics as the Dangle Point browser: chips on threads, newest at full size, older ones
  // shrunk to beads, everything gathering up and fading while the cursor rests.
  let H = null;
  chrome.runtime.onMessage.addListener((m) => {
    if (m.type === 'historyList') showHistory();
    else if (m.type === 'kept') { if (m.r && m.r.id) kept.set(m.url, m.r); keptNote(m.r || { error: 'something went wrong' }); }
    else if (m.type === 'hanging') { if (m.on) startHanging(m.events); else stopHanging(); }
    else if (m.type === 'dangle' && H) H.stick(m.event);
  });
  send({ type: 'recent' }).then((r) => { if (r && r.hanging) startHanging(r.events); });

  function stopHanging() { if (H) { H.stop(); H = null; } }
  function startHanging(events) {
    if (H) return;
    const cv = document.createElement('canvas');
    root.appendChild(cv);
    const ctx = cv.getContext('2d');
    let W = 0, Hh = 0, dpr = 1, raf = 0, alive = true;
    const resize = () => { W = innerWidth; Hh = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2); cv.width = W * dpr; cv.height = Hh * dpr; };
    resize(); addEventListener('resize', resize);
    const FONT = '500 12.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif';
    const FONT_S = '500 10.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif';
    const P = {};
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    Object.assign(P, dark
      ? { ink: '#E6E9EE', muted: '#8F99A8', line: '#3A424D', card: '#2A3038', accent: '#86A2FF', on: '#0B1020', page: '#1B2026', gone: '#FF7A8A' }
      : { ink: '#171A20', muted: '#5E6674', line: '#BDC4CE', card: '#FFFFFF', accent: '#1F4FE0', on: '#FFFFFF', page: '#FFFFFF', gone: '#C8364A' });
    const items = [], seen = new Set();
    const ptr = { x: mx || W / 2, y: my || Hh / 3 };
    let lastMove = performance.now(), fold = 0;
    const onMove = (e) => { if (Math.abs(e.clientX - ptr.x) + Math.abs(e.clientY - ptr.y) > 2) lastMove = performance.now(); ptr.x = e.clientX; ptr.y = e.clientY; };
    addEventListener('mousemove', onMove, { passive: true, capture: true });

    const depth = (i) => { let d = 0; while (i.parent) { i = i.parent; d++; } return d; };
    const kids = (p) => items.filter(i => i.attached && i.parent === p).length;
    const live = () => items.filter(i => i.attached);
    const anchorOf = (p) => p ? { x: p.x, y: p.y + p.ch / 2 - 2 } : { x: ptr.x + 5, y: ptr.y + 17 };
    const related = (a, b) => { for (let p = a.parent; p; p = p.parent) if (p === b) return true; for (let p = b.parent; p; p = p.parent) if (p === a) return true; return false; };

    function stick(ev, quiet) {
      if (!ev || seen.has(ev.id)) return;
      seen.add(ev.id);
      if (!quiet) lastMove = performance.now();
      ctx.font = FONT;
      const top = ev.pointer ? 30 : 5;
      const label = ev.label.length > 34 ? ev.label.slice(0, 33) + '…' : ev.label;
      const w = Math.ceil(ctx.measureText(label).width) + 34, h = top + 25;
      // one chain: the newest hangs at the cursor and everything older hangs on below it,
      // so nothing in it can collide with anything else and swing sideways
      const old = live().find(i => !i.parent), a = anchorOf(null);
      const it = { ev, label, icon: ev.icon, pointer: !!ev.pointer, gone: !!ev.gone, via: ev.via || '', top, w, h, cw: w, ch: h,
        born: ev.born || Date.now(), parent: null, ax: 0, attached: true,
        x: a.x, y: a.y + h / 2, px: a.x + (Math.random() - .5) * 6, py: a.y + h / 2 - 4, weight: .8 };
      items.push(it);
      if (old) { old.parent = it; old.ax = (Math.random() * 2 - 1) * 8; }
      while (live().length > 12) {
        const leaf = live().filter(i => kids(i) === 0).sort((p, q) => (p.pointer - q.pointer) || (p.born - q.born))[0];
        if (!leaf) break;
        leaf.attached = false;
        items.forEach(k => { if (k.attached && k.parent === leaf) k.parent = leaf.parent; });
      }
    }
    // arriving on a page: only the last few come back, and they drop in one at a time, oldest first
    const back = (events || []).slice(-5);
    if (back.length) stick(back[0], true);
    back.slice(1).forEach((e, n) => setTimeout(() => { if (alive) stick(e, true); }, 260 + n * 220));

    function physics() {
      const att = live();
      att.slice().sort((a, b) => b.born - a.born).forEach((i, n) => { i.bead = n >= 4; });
      for (const i of items) {
        const tw = i.bead ? 12 : i.w, th = i.bead ? 16 : i.h;
        i.cw += (tw - i.cw) * .2; i.ch += (th - i.ch) * .2;
        const vx = (i.x - i.px) * .94, vy = (i.y - i.py) * .94;
        i.px = i.x; i.py = i.y; i.x += vx; i.y += vy + .5 + (i.attached ? i.weight * .12 : 0);
      }
      const order = att.slice().sort((a, b) => depth(a) - depth(b));
      for (let k = 0; k < 6; k++) {
        for (const i of order) {
          const a = anchorOf(i.parent); a.x += i.ax;
          const dx = i.x - a.x, dy = i.y - a.y, d = Math.hypot(dx, dy) || .001, rr = i.ch / 2;
          i.x = a.x + dx / d * rr; i.y = a.y + dy / d * rr;
        }
        for (let p = 0; p < att.length; p++) for (let q = p + 1; q < att.length; q++) {
          const A = att[p], B = att[q];
          if (related(A, B)) continue;
          const ox = (A.cw + B.cw) / 2 - Math.abs(A.x - B.x), oy = (A.ch + B.ch) / 2 - Math.abs(A.y - B.y);
          if (ox > 0 && oy > 0) {
            const s = Math.abs(A.x - B.x) > 2 ? Math.sign(A.x - B.x) : (A.born < B.born ? -1 : 1);
            const m = Math.min(ox, 6) * .12; A.x += s * m; B.x -= s * m;
          }
        }
      }
      for (let n = items.length - 1; n >= 0; n--) if (!items[n].attached && items[n].y > Hh + 200) items.splice(n, 1);
    }
    function step() {
      if (!alive) return;
      physics();
      draw();
      raf = requestAnimationFrame(step);
    }
    for (let n = 0; n < 240; n++) physics();

    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, Hh);
      const latest = live().at(-1);
      const still = performance.now() - lastMove > 650 || !!cur;   // resting, or reading a hover chip
      fold += ((still ? 1 : 0) - fold) * (still ? .07 : .3);
      const fs = 1 - .55 * fold, fa = 1 - .68 * fold, o = anchorOf(null);
      const order = items.slice().sort((a, b) => (a === latest) - (b === latest) || depth(b) - depth(a));
      for (const i of order) {
        const a = i.attached ? anchorOf(i.parent) : { x: i.x, y: i.y - i.ch / 2 };
        if (i.attached) a.x += i.ax;
        const want = i === latest ? 0 : Math.max(-1.1, Math.min(1.1, -Math.atan2(i.x - a.x, i.y - a.y) * .9));
        i.sr = i.sr === undefined ? want : i.sr + (want - i.sr) * .25;
        ctx.save();
        if (i.attached) { ctx.globalAlpha = fa; ctx.translate(o.x, o.y); ctx.scale(fs, fs); ctx.translate(-o.x, -o.y); }
        drawItem(i, i === latest, a.x, a.y, i.sr);
        ctx.restore();
      }
    }
    function drawItem(i, latest, x, y, rot) {
      const w = i.w, h = 24, x0 = -w / 2, y0 = i.top, lit = latest && !i.gone;
      const hue = 'hsl(' + (DP.HUE[i.icon] ?? 215) + ' 60% 52%)';
      ctx.translate(x, y); ctx.rotate(rot);
      if (i.bead && !latest) {
        ctx.strokeStyle = i.pointer ? (i.gone ? P.gone : P.accent) : P.muted; ctx.lineWidth = i.pointer ? 1.5 : 1;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 4); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 10, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = i.gone ? P.page : hue; ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = i.gone ? P.gone : P.page; ctx.stroke();
        return;
      }
      if (i.pointer) {
        ctx.strokeStyle = i.gone ? P.gone : P.accent; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(0, 1.5, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(0, y0 - 1.5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-4, y0 - 7); ctx.lineTo(0, y0 - 1); ctx.lineTo(4, y0 - 7); ctx.stroke();
        if (i.via) {
          ctx.font = FONT_S; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          const s = '“' + DP.short(i.via, 22) + '”';
          ctx.lineWidth = 3; ctx.strokeStyle = P.page; ctx.lineJoin = 'round';
          ctx.strokeText(s, 8, y0 / 2); ctx.fillStyle = P.muted; ctx.fillText(s, 8, y0 / 2);
        }
      } else {
        ctx.strokeStyle = P.muted; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, y0); ctx.stroke();
      }
      if (i.gone) {
        ctx.fillStyle = P.page; ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 8); ctx.fill();
        ctx.setLineDash([4, 3]); ctx.strokeStyle = P.gone; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.roundRect(x0 + .5, y0 + .5, w - 1, h - 1, 8); ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.shadowColor = 'rgba(10,14,20,.28)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
        ctx.fillStyle = lit ? P.accent : P.card; ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 8); ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = lit ? P.accent : P.line; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(x0 + .5, y0 + .5, w - 1, h - 1, 8); ctx.stroke();
      }
      ctx.fillStyle = lit ? P.on : i.gone ? P.gone : hue;
      ctx.beginPath(); ctx.arc(x0 + 14, y0 + h / 2, 4, 0, Math.PI * 2); ctx.fill();
      ctx.font = FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = lit ? P.on : i.gone ? P.muted : P.ink;
      ctx.fillText(i.label, x0 + 25, y0 + h / 2 + .5);
    }

    raf = requestAnimationFrame(step);
    H = {
      stick,
      stop() { alive = false; cancelAnimationFrame(raf); cv.remove(); removeEventListener('mousemove', onMove, true); removeEventListener('resize', resize); }
    };
  }
})();
