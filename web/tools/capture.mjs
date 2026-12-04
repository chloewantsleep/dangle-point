// Captures the demo's pages: run the app hidden with --remote-debugging-port=9341, then `node web/tools/capture.mjs`.
// For each page: a full-page picture (1000px wide, at most 4000px tall) and where every link on it sits.
import fs from 'fs';
import path from 'path';
const OUT = path.resolve('web/pages');
fs.mkdirSync(OUT, { recursive: true });
const PAGES = JSON.parse(fs.readFileSync('web/tools/pages.json', 'utf8'));
const W = (t) => new Promise(r => setTimeout(r, t));
const conn = async (url) => {
  const ws = new WebSocket(url); let id = 0; const pend = {};
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d.result || d.error); delete pend[d.id]; } };
  await new Promise(r => ws.onopen = r);
  const call = (method, params) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  return { call, ev: async (e) => (await call('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result.value, close: () => ws.close() };
};
const list = async () => (await (await fetch('http://127.0.0.1:9341/json')).json());
const host = await conn((await list()).find(x => x.type === 'page' && /index\.html/.test(x.url)).webSocketDebuggerUrl);
await W(4000);
const index = {};
for (const pg of PAGES) {
  await host.ev(`(()=>{const a=document.getElementById('addr');a.focus();a.value=${JSON.stringify(pg.url)};a.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));})()`);
  await W(6000);
  const t = (await list()).find(x => x.type === 'webview' && x.url.split('#')[0] === pg.url.split('#')[0]) || (await list()).find(x => x.type === 'webview' && !/start\.html|github\.com/.test(x.url));
  if (!t) { console.log('no target', pg.url); continue; }
  const g = await conn(t.webSocketDebuggerUrl);
  await g.call('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
  await W(1500);
  const info = await g.ev(`(()=>{ document.querySelectorAll('[role=dialog],.cookie,.banner,#siteNotice,.mw-dismissable-notice,.frb,.vector-sticky-header').forEach(e=>e.remove());
    const H = Math.min(4000, document.documentElement.scrollHeight);
    const links = [...document.querySelectorAll('a[href]')].filter(a => /^https?:/.test(a.href)).map(a => { const r = a.getBoundingClientRect();
      return { href: a.href.split('#')[0] === location.href.split('#')[0] ? '' : a.href, text: (a.innerText || a.title || '').trim().slice(0, 60), x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; })
      .filter(l => l.href && l.w > 2 && l.h > 2 && l.y < H);
    return { title: document.title, H, links }; })()`);
  // the page in pieces, one screen at a time (a guest view can't be made taller than the window): scroll, take a picture
  await g.ev(`document.querySelectorAll('*').forEach(e => { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') e.style.position = 'static'; }); 1`);
  const tiles = [];
  for (let y = 0; y < info.H; y += 800) {
    const at = await g.ev(`(scrollTo(0, ${y}), new Promise(r => setTimeout(() => r(scrollY), 350)))`);
    const shot = await g.call('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
    const f = pg.slug + '-' + tiles.length + '.jpg';
    fs.writeFileSync(path.join(OUT, f), Buffer.from(shot.data, 'base64'));
    tiles.push({ f, y: at });
    if (at < y) break;   // the last screen: the page ends here
  }
  index[pg.url] = { slug: pg.slug, title: info.title, h: info.H, tiles, links: info.links };
  console.log(pg.slug, info.title, info.H, info.links.length);
  g.close();
}
fs.writeFileSync(path.join(OUT, 'pages.json'), JSON.stringify(index));
process.exit(0);
