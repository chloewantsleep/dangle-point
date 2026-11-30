// Fills in Wayback copies for entries in checked.json that don't have them yet, slowly (the archive rate-limits).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const F = path.join(HERE, 'checked.json'), list = JSON.parse(fs.readFileSync(F, 'utf8'));
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function cdx(url, extra) {
  for (let t = 0; t < 4; t++) {
    try {
      const r = await fetch('https://web.archive.org/cdx/search/cdx?output=json&filter=statuscode:200&fl=timestamp&url=' + encodeURIComponent(url) + extra, { headers: { 'User-Agent': UA } });
      if (r.status === 429 || r.status >= 500) { await sleep(8000 * (t + 1)); continue; }
      const j = await r.json(); return { ok: true, ts: (j[1] || [])[0] || null };
    } catch (e) { await sleep(5000 * (t + 1)); }
  }
  return { ok: false, ts: null };
}
for (const e of list) {
  if (e.last && e.first) continue;
  const a = await cdx(e.url, '&limit=1'); await sleep(1500);
  const b = await cdx(e.url, '&limit=-1'); await sleep(1500);
  if (a.ok && b.ok) { e.first = a.ts; e.last = b.ts; e.snapChecked = true; }
  console.log((a.ok && b.ok ? 'ok ' : 'FAIL') + ' ' + String(e.first || '-').padEnd(15) + String(e.last || '-').padEnd(15) + e.title);
  fs.writeFileSync(F, JSON.stringify(list, null, 1));
}
