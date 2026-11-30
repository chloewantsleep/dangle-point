// Runs inside every page. It only reports what the visitor did, never page content beyond a few words of a label.
const { ipcRenderer, contextBridge } = require('electron');

// The hover check (the Chrome extension's content.js) runs in its own world, 1001; only it can ask the app to check a link.
try {
  contextBridge.exposeInIsolatedWorld(1001, '__dpSend', (m) => ipcRenderer.invoke('dp', m));
  // and the app can tell it things, e.g. "show the list of everything I did"
  let onMsg = null;
  ipcRenderer.on('dp-msg', (e, m) => { if (onMsg) onMsg(m); });
  contextBridge.exposeInIsolatedWorld(1001, '__dpOn', (fn) => { onMsg = fn; });
} catch (e) { /* older Electron: no hover check */ }

const send = (type, data) => {
  try { ipcRenderer.sendToHost('interaction', Object.assign({ type }, data || {})); } catch (e) { /* page is going away */ }
};
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

function describe(el) {
  if (!el || !el.closest) return { kind: 'blank' };
  const a = el.closest('a[href]');
  if (a) {
    const img = a.querySelector('img');
    return {
      kind: 'link',
      text: clip(a.innerText || a.getAttribute('aria-label') || a.title || (img && img.alt), 40),
      href: /^https?:/i.test(a.href) ? a.href : ''
    };
  }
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
    // where the link sits on screen, so the browser can draw the pointer leaving it
    const a = e.target.closest('a[href]'), r = a.getBoundingClientRect();
    d.rect = { x: r.left, y: r.top, w: r.width, h: r.height };
    d.same = a.href.split('#')[0] === location.href.split('#')[0];
    // A link opens in this tab, like any browser, so Back works. Only a link that asks for a new tab
    // (target=_blank) or a ⌘/Ctrl/Shift-click opens one; then stop the page's own scripts from routing it too.
    // Like Chrome: ⌘/Ctrl-click opens it in a background tab, ⌘⇧ or Shift in a tab you go to, target=_blank too.
    const mod = e.metaKey || e.ctrlKey;
    const wantsTab = (a.target && a.target !== '_self') || mod || e.shiftKey;
    if (d.href && wantsTab) {
      e.preventDefault();
      e.stopImmediatePropagation();
      d.newTab = true;
      d.bg = mod && !e.shiftKey;
    }
  }
  send('click', d);
}, true);

// middle-click a link: a background tab (Shift: go to it), like Chrome
addEventListener('auxclick', (e) => {
  if (e.button !== 1) return;
  const a = e.target.closest && e.target.closest('a[href]');
  if (!a || !/^https?:/i.test(a.href)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const d = describe(e.target), r = a.getBoundingClientRect();
  d.rect = { x: r.left, y: r.top, w: r.width, h: r.height };
  d.newTab = true; d.bg = !e.shiftKey;
  send('click', d);
}, true);
addEventListener('mousedown', (e) => { if (e.button === 1 && e.target.closest && e.target.closest('a[href]')) e.preventDefault(); }, true);   // no autoscroll on a link

// after the page's own handlers have run: did the page itself stop this link (to handle it with a script)?
addEventListener('click', (e) => {
  if (e.button !== 0) return;
  const a = e.target && e.target.closest && e.target.closest('a[href]');
  if (a && e.defaultPrevented) send('click-prevented', { href: a.href });
}, false);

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
    if (n >= 0.4 && now - lastScrollSent > 2500) {
      lastScrollSent = now;
      send('scroll', { n: Math.round(n * 10) / 10 });
    }
  }, 700);
}, { passive: true });

let lastSel = '';
addEventListener('mouseup', () => {
  setTimeout(() => {
    const s = clip(String(getSelection()), 60);
    if (s.length > 2 && s !== lastSel) { lastSel = s; send('select', { text: s }); }
    else if (!s) lastSel = '';
  }, 0);
}, true);

// H, anywhere on a page (not while typing): open History
addEventListener('keydown', (e) => {
  if (e.key !== 'h' && e.key !== 'H') return;
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const t = e.target;
  if (t && t.closest && t.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"]')) return;
  send('hotkey', { key: 'h' });
}, true);

// the app's own pages (History) can ask for the wall: a button there fires this event
addEventListener('dp-open-wall', () => { if (location.protocol === 'file:') send('openWall'); });
// the home page's search box: what was typed is left on the page's root element (pages and this script share the DOM)
addEventListener('dp-search', () => { if (location.protocol === 'file:') send('search', { q: document.documentElement.dataset.dpQuery || '' }); });
addEventListener('dp-open-web', () => { if (location.protocol === 'file:') send('openWall', { web: true }); });

let typed = 0, typeTimer = 0;
addEventListener('keydown', (e) => {
  const t = e.target;
  if (!(t && t.closest && t.closest('input,textarea,[contenteditable="true"]'))) return;
  if (e.key.length === 1 || e.key === 'Backspace') {
    typed++;
    clearTimeout(typeTimer);
    typeTimer = setTimeout(() => { send('type', { n: typed }); typed = 0; }, 1200);
  }
}, true);
