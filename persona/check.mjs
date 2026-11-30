// Asks every candidate address whether it still leads anywhere (with the extension's own checker), and asks
// the Wayback Machine for its oldest and newest copies. Writes persona/checked.json. Nothing here is made up.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { FOLDERS } from './candidates.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ext = (f) => fs.readFileSync(path.join(HERE, '..', 'extension', f), 'utf8');
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const DPCheck = new Function('fetch', ext('shared.js') + '\n' + ext('check.js') + '\n;return DPCheck;')(
  (url, o = {}) => fetch(url, Object.assign({}, o, { headers: Object.assign({ 'User-Agent': UA }, o.headers || {}) })));
async function snaps(url) {
  // CDX: the first and the last 200-status capture
  const q = (extra) => fetch('https://web.archive.org/cdx/search/cdx?output=json&filter=statuscode:200&fl=timestamp&url=' + encodeURIComponent(url) + extra, { headers: { 'User-Agent': UA } })
    .then(r => r.ok ? r.json() : []).then(j => (j[1] || [])[0] || null).catch(() => null);
  return { first: await q('&limit=1'), last: await q('&limit=-1') };
}
const out = [];
for (const [folder, items] of FOLDERS) {
  for (const [title, url, year] of items) {
    const r = await DPCheck.check(url).catch(e => ({ state: 'unsure', reason: String(e) }));
    const s = await snaps(url);
    out.push({ folder, title, url, year, state: r.state, reason: r.reason || '', toFront: !!r.toFront, finalUrl: r.finalUrl || '', first: s.first, last: s.last });
    console.log((r.state + (r.toFront ? '→front' : '')).padEnd(14), (s.last || '-').padEnd(15), title);
  }
}
fs.writeFileSync(path.join(HERE, 'checked.json'), JSON.stringify(out, null, 1));
