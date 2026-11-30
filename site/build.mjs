// Builds the public research-archive website from the copies you marked "Publish" in My kept copies.
//
//   node site/build.mjs [path/to/archive.json]      (default: ~/Downloads/Dangle Point/archive.json)
//
// For each copy it opens your kept .mhtml file in a hidden Chrome, takes a full-page picture, and asks
// whether the original address still answers. Then it writes site/dist/: index.html, data.json and the
// pictures. Only what's listed in archive.json goes in, and never the file paths on this computer.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.argv[2] || path.join(os.homedir(), 'Downloads', 'Dangle Point', 'archive.json');
const OUT = process.env.OUT || path.join(HERE, 'dist');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const W = 1280, MAXH = 7000;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

if (!fs.existsSync(SRC)) { console.error('No archive.json at ' + SRC + '\nIn My kept copies, mark some copies "Publish", then press "Export for the website".'); process.exit(1); }
const archive = JSON.parse(fs.readFileSync(SRC, 'utf8'));

// the extension's own link checker, so the website says the same thing the hover chip does
const ext = (f) => fs.readFileSync(path.join(HERE, '..', 'extension', f), 'utf8');
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const DPCheck = new Function('fetch', ext('shared.js') + '\n' + ext('check.js') + '\n;return DPCheck;')(
  (url, o = {}) => fetch(url, Object.assign({}, o, { headers: Object.assign({ 'User-Agent': UA }, o.headers || {}) })));

// ---------- a hidden Chrome, driven over its DevTools pipe ----------
function startChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-site-'));
  const proc = spawn(CHROME, ['--headless=new', '--user-data-dir=' + profile, '--remote-debugging-pipe', '--no-first-run',
    '--no-default-browser-check', '--hide-scrollbars', '--window-size=' + W + ',900', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let next = 1, buf = '';
  const wait = new Map();
  proc.stdio[4].on('data', (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\0')) >= 0) {
      const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
      if (m.id && wait.has(m.id)) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); }
    }
  });
  const cdp = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const id = next++; wait.set(id, { res, rej });
    proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
  const stop = () => { proc.kill(); setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 500); };
  return { cdp, stop };
}

async function picture(cdp, file, outFull, outThumb) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId: s } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  try {
    await cdp('Page.enable', {}, s);
    await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: 900, deviceScaleFactor: 1, mobile: false }, s);
    await cdp('Page.navigate', { url: pathToFileURL(file).href }, s);
    await sleep(2500);
    const r = await cdp('Runtime.evaluate', { expression: 'Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)', returnByValue: true }, s);
    const h = Math.min(MAXH, Math.max(900, r.result.value || 900));
    const full = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 72, captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: h, scale: 1 } }, s);
    fs.writeFileSync(outFull, Buffer.from(full.data, 'base64'));
    const thumb = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 70, clip: { x: 0, y: 0, width: W, height: 840, scale: .4 } }, s);
    fs.writeFileSync(outThumb, Buffer.from(thumb.data, 'base64'));
    return h;
  } finally {
    await cdp('Target.closeTarget', { targetId }).catch(() => {});
  }
}

// ---------- build ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const { cdp, stop } = startChrome();
await sleep(800);
const items = [];
try {
  for (const c of archive.copies || []) {
    process.stdout.write('· ' + (c.title || c.url).slice(0, 60) + ' … ');
    if (!c.file || !fs.existsSync(c.file)) { console.log('file missing, skipped'); continue; }
    const key = 'c' + c.id;
    let h = 0;
    try { h = await picture(cdp, c.file, path.join(OUT, 'shots', key + '.jpg'), path.join(OUT, 'shots', key + '-t.jpg')); }
    catch (e) { console.log('no picture (' + e.message + '), skipped'); continue; }
    const now = await DPCheck.check(c.url).catch(() => ({ state: 'unsure' }));
    console.log(now.state);
    // public fields only: never the file path on this computer
    items.push({ id: key, url: c.url, title: c.title || '', at: c.at, from: c.from || '', via: c.via || '', note: c.note || '',
      h, now: { state: now.state, reason: now.reason || '', checked: Date.now() } });
  }
} finally { stop(); }

items.sort((a, b) => b.at - a.at);
const data = { built: Date.now(), items };
fs.writeFileSync(path.join(OUT, 'data.json'), JSON.stringify(data));
const page = fs.readFileSync(path.join(HERE, 'template.html'), 'utf8')
  .replace('/*DATA*/null', JSON.stringify(data).replace(/</g, '\\u003c'));
fs.writeFileSync(path.join(OUT, 'index.html'), page);
console.log('\n' + items.length + ' copies → ' + path.relative(process.cwd(), OUT) + '/index.html');
