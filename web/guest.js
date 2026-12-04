// Dangle Point on the web: runs inside every page the demo shows (what preload-guest.js does in the app).
// It tells the browser what the visitor did, and hands links to it to follow.
(function () {
  'use strict';
  const send = (type, data) => { try { (window.__dpGuest || (() => {}))(type, data || {}); } catch (e) { /* page is going away */ } };
  const go = (u) => { try { window.__dpGo(u); } catch (e) { location.href = u; } };
  const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

  function describe(el) {
    if (!el || !el.closest) return { kind: 'blank' };
    const a = el.closest('a[href]');
    if (a) return { kind: 'link', text: clip(a.dataset.text || a.innerText || a.getAttribute('aria-label') || a.title, 40), href: /^https?:/i.test(a.href) ? a.href : '' };
    const b = el.closest('button,[role="button"],input[type="submit"],input[type="button"],summary');
    if (b) return { kind: 'button', text: clip(b.innerText || b.value || b.getAttribute('aria-label'), 30) };
    if (el.closest('input,textarea,select,[contenteditable="true"]')) return { kind: 'field' };
    if (el.closest('img,picture,svg,video,canvas')) return { kind: 'image' };
    return { kind: 'blank' };
  }

  addEventListener('click', (e) => {
    if (e.button !== 0) return;
    const d = describe(e.target);
    if (d.kind === 'link') {
      const a = e.target.closest('a[href]'), r = a.getBoundingClientRect();
      d.rect = { x: r.left, y: r.top, w: r.width, h: r.height };
      d.same = a.href.split('#')[0] === location.href.split('#')[0];
      if (a.hasAttribute('data-local')) { send('click', d); return; }   // a link inside the demo's own page (it handles it)
      const mod = e.metaKey || e.ctrlKey;
      e.preventDefault();
      if (d.href && ((a.target && a.target !== '_self') || mod || e.shiftKey)) { d.newTab = true; d.bg = mod && !e.shiftKey; send('click', d); return; }
      send('click', d);
      if (d.href && !d.same) go(d.href);
      return;
    }
    send('click', d);
  }, true);

  addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const d = describe(e.target);
    send('context', { href: d.href || '', text: d.text || '', selection: clip(String(getSelection()), 400) });
  }, true);

  let startY = null, scrollTimer = 0, lastScrollSent = 0;
  addEventListener('scroll', () => {
    if (startY === null) startY = scrollY;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      const n = Math.abs(scrollY - startY) / Math.max(1, innerHeight);
      startY = null;
      const now = Date.now();
      if (n >= 0.4 && now - lastScrollSent > 2500) { lastScrollSent = now; send('scroll', { n: Math.round(n * 10) / 10 }); }
    }, 700);
  }, { passive: true });

  let lastSel = '';
  addEventListener('mouseup', () => {
    setTimeout(() => {
      const s = clip(String(getSelection()), 60);
      if (s.length > 2 && s !== lastSel) { lastSel = s; send('select', { text: s }); } else if (!s) lastSel = '';
    }, 0);
  }, true);

  addEventListener('keydown', (e) => {
    if (e.key !== 'h' && e.key !== 'H') return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const t = e.target;
    if (t && t.closest && t.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"]')) return;
    send('hotkey', { key: 'h' });
  }, true);

  // the app's own pages ask for History and for a search the same way they do in the app
  addEventListener('dp-open-wall', () => send('openWall'));
  addEventListener('dp-open-web', () => send('openWall', { web: true }));
  addEventListener('dp-search', () => send('search', { q: document.documentElement.dataset.dpQuery || '' }));

  let typed = 0, typeTimer = 0;
  addEventListener('keydown', (e) => {
    const t = e.target;
    if (!(t && t.closest && t.closest('input,textarea,[contenteditable="true"]'))) return;
    if (e.key.length === 1 || e.key === 'Backspace') { typed++; clearTimeout(typeTimer); typeTimer = setTimeout(() => { send('type', { n: typed }); typed = 0; }, 1200); }
  }, true);
})();
