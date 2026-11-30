// A demo researcher profile for the Dangle Point exhibition: someone who has used this machine since 2014.
//
//   node persona/build.mjs            (after check.mjs and snaps.mjs have filled in checked.json)
//
// What is real: every bookmarked address, whether it still leads anywhere today (checked.json, from the
// extension's own checker), and the Wayback Machine copies (real captures, from the day each was "kept").
// What is made up: the lab, and the browsing: which pages were opened when, and which links
// were followed. It is generated with a fixed seed, so the same run gives the same history.
//
// Writes:
//   persona/dist/              the public website (index.html, persona.json, shots/)
//   persona/bookmarks.html     the bookmarks, to import into Chrome (Bookmarks → Import), with their old dates
//   persona/trace.json         the trace, for Dangle Point (side panel → Settings → Load a profile)
//   persona/profile.json       everything at once, for the Electron browser (bookmarks bar, History, profile)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.OUT || path.join(HERE, 'dist');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const marks = JSON.parse(fs.readFileSync(path.join(HERE, 'checked.json'), 'utf8'));
const NOW = Date.parse(process.env.NOW || '2026-11-22T18:00:00');

export const PERSONA = {
  name: 'Chloe Ni',
  role: 'Research in HCI and Design at Harvard GSD',
  lab: '',
  since: 2014,
  bio: 'Studies how people keep track of things online: bookmarks, tabs, “read later” piles, and what happens to them over the years. ' +
       'This machine has been in use since the first year of the PhD.'
};

// ---------- small helpers ----------
let seed = 20140106;
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const tsToMs = (ts) => ts ? Date.UTC(+ts.slice(0, 4), +ts.slice(4, 6) - 1, +ts.slice(6, 8), +ts.slice(8, 10) || 0, +ts.slice(10, 12) || 0) : null;
const host = (u) => { try { const x = new URL(u); return x.host.replace(/^www\./, '') + (x.pathname === '/' ? '' : decodeURIComponent(x.pathname)).replace(/\/$/, ''); } catch (e) { return u; } };
const short = (s, n) => (s = String(s || '')).length > n ? s.slice(0, n - 1) + '…' : s;
const titleOf = (b) => b.title.replace(/ \(Wikipedia\)$/, ' - Wikipedia');

// When each address stopped answering as itself: the last good Wayback capture, or never (still there).
for (const b of marks) {
  b.saved = Date.UTC(b.year, Math.floor(rnd() * 11), 1 + Math.floor(rnd() * 27), 10 + Math.floor(rnd() * 10));
  b.changed = (b.state === 'dead' || b.state === 'moved') ? (tsToMs(b.last) || Date.UTC(b.year, 11, 31)) : null;
  b.kind = b.state === 'dead' || (b.state === 'moved' && b.toFront) ? 'dead' : b.state === 'moved' ? 'moved' : b.state === 'unsure' ? 'unsure' : 'alive';
}

// ---------- what was kept, and the Wayback copy from that moment ----------
const KEEP = ['Mozilla Persona', 'Leap Motion developer portal', 'Google Glass', 'Storify', 'Jawbone UP', 'Google URL Shortener (goo.gl)',
  'Yahoo! Design Pattern Library', 'FriendFeed', 'Google+', 'Yahoo Answers', 'Link rot (Wikipedia)',
  'Bret Victor', 'Hover States', 'Nielsen Norman Group: 10 usability heuristics'];
// the first good capture on or after the day it was kept (never one from before)
async function closest(url, ts) {
  for (let t = 0; t < 4; t++) {
    try {
      const r = await fetch('https://web.archive.org/cdx/search/cdx?output=json&filter=statuscode:200&fl=timestamp&limit=1&from=' + ts + '&url=' + encodeURIComponent(url), { headers: { 'User-Agent': UA } });
      if (r.status === 429 || r.status >= 500) { await sleep(6000 * (t + 1)); continue; }
      return ((await r.json())[1] || [])[0] || null;
    } catch (e) { await sleep(4000 * (t + 1)); }
  }
  return null;
}

// ---------- the browsing, 2014 until now (made up, but only ever through the real bookmarks) ----------
const FOLDER_YEARS = { 'Social & sharing (for the field study)': [2014, 2017], 'Wearables study 2015–2016': [2015, 2017] };
const VIA = ['see also', 'the original post', 'this thread', 'related work', 'here', 'the project page', 'a talk about it', '[12]', 'source', 'via', 'read more', 'the docs'];
const NOTE_QUOTES = ['the half-life of a link', 'nothing at this address', 'seams are a resource', 'keep a copy', 'read later', 'broken since', 'as we may think', 'trails of association'];
function buildTrace(kept) {
  const pages = [], events = [];
  let pid = 1, eid = 1, tab = 100;
  const addEv = (label, icon, page, extra) => events.push(Object.assign({ id: eid++, born: page.born + 4000 + Math.floor(rnd() * 90000), label, icon, page: page.id }, extra || {}));
  const usable = (b, t) => b.saved <= t && (!FOLDER_YEARS[b.folder] || (new Date(t).getUTCFullYear() <= FOLDER_YEARS[b.folder][1]));
  const visit = (b, t, how, from, via) => {
    const gone = b.kind === 'dead' && b.changed && t > b.changed;
    const moved = b.kind === 'moved' && b.changed && t > b.changed;
    const url = moved && b.finalUrl ? b.finalUrl : b.url;
    const p = { id: pid++, tab, url, title: gone ? host(b.url) : moved ? host(url) : titleOf(b), born: t, how, from: from ? from.id : null, via: via || '',
      prev: null, status: gone ? 'gone' : 'closed', code: gone ? (b.reason.match(/\d{3}$/) || ['no server'])[0] : undefined, mark: b.url };
    pages.push(p);
    addEv((gone ? 'gone: ' : 'visited ') + short(host(b.url), 26), gone ? 'zero' : 'open', p, { pageChip: true, pointer: how === 'link', via: p.via, gone });
    if (!gone) {
      const r = rnd();
      if (r < .35) addEv('looked at ' + short(p.title, 18), 'look', p);
      else if (r < .5) addEv('selected “' + short(pick(NOTE_QUOTES), 16) + '”', 'click', p);
      else if (r < .6) addEv('copied “' + short(pick(NOTE_QUOTES), 16) + '”', 'copy', p);
    }
    return p;
  };
  // sessions: more of them in term time, fewer in summer; a little busier every year
  for (let day = Date.UTC(2014, 0, 6); day < NOW - 86400e3 * .2; day += 86400e3) {
    const d = new Date(day), y = d.getUTCFullYear(), m = d.getUTCMonth();
    const rate = (.1 + (y - 2014) * .012) * (m === 6 || m === 7 ? .5 : 1) * (d.getUTCDay() % 6 === 0 ? .5 : 1) * (NOW - day < 20 * 86400e3 ? 4 : 1);
    if (rnd() > rate) continue;
    let t = day + (9 + Math.floor(rnd() * 13)) * 3600e3 + Math.floor(rnd() * 3600e3);
    const pool = marks.filter(b => usable(b, t));
    if (!pool.length) continue;
    tab++;
    let b = pick(pool), p = visit(b, t, rnd() < .5 ? 'typed' : 'other');
    for (let hop = Math.floor(rnd() * 4); hop > 0 && p.status !== 'gone'; hop--) {
      const near = pool.filter(x => x !== b && (x.folder === b.folder || rnd() < .25));
      if (!near.length) break;
      const nb = pick(near);
      t += 60000 + Math.floor(rnd() * 900000);
      const via = rnd() < .55 ? short(titleOf(nb).replace(/ - Wikipedia$/, '').toLowerCase(), 28) : pick(VIA);
      p = visit(nb, t, 'link', p, via); b = nb;
    }
  }
  // the days each copy was kept
  for (const k of kept) {
    const b = marks.find(x => x.title === k.title);
    tab++;
    const p = visit(b, k.at, 'other');
    p.status = 'closed'; p.title = titleOf(b);
    addEv('kept a copy of ' + short(titleOf(b), 18), 'copy', p);
  }
  pages.sort((a, b) => a.born - b.born); events.sort((a, b) => a.born - b.born);
  // the last few sessions are still open in tabs
  pages.slice(-4).forEach(p => { if (p.status !== 'gone') p.status = 'open'; });
  return { pages, events };
}

// ---------- pictures of the kept copies (Wayback captures from the day they were kept) ----------
function startChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-persona-'));
  const proc = spawn(CHROME, ['--headless=new', '--user-data-dir=' + profile, '--remote-debugging-pipe', '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let next = 1, buf = ''; const wait = new Map();
  proc.stdio[4].on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\0')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); if (m.id && wait.has(m.id)) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); } } });
  const cdp = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = next++; wait.set(id, { res, rej }); proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0'); });
  return { cdp, stop: () => { proc.kill(); setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 500); } };
}
async function picture(cdp, url, full, thumb) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId: s } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  try {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, s);
    await cdp('Page.enable', {}, s);
    await cdp('Page.navigate', { url }, s);
    await sleep(9000);
    const r = await cdp('Runtime.evaluate', { expression: 'Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)', returnByValue: true }, s);
    const h = Math.min(5200, Math.max(900, r.result.value || 900));
    const a = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 70, captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1280, height: h, scale: 1 } }, s);
    fs.writeFileSync(full, Buffer.from(a.data, 'base64'));
    const b = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 70, clip: { x: 0, y: 0, width: 1280, height: 840, scale: .4 } }, s);
    fs.writeFileSync(thumb, Buffer.from(b.data, 'base64'));
  } finally { await cdp('Target.closeTarget', { targetId }).catch(() => {}); }
}

// ---------- run ----------
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const kept = [];
for (const title of KEEP) {
  const b = marks.find(x => x.title === title);
  if (!b || !b.first) { console.log('  (no Wayback copy) ' + title); continue; }
  // kept a few months after saving the bookmark, and always while the page was still there
  let at = b.saved + (30 + Math.floor(rnd() * 200)) * 86400e3;
  const first = tsToMs(b.first), last = tsToMs(b.last);
  at = Math.max(first + 86400e3, Date.UTC(2014, 1, 1), Math.min(at, (b.changed || NOW) - 20 * 86400e3, last || NOW));   // the machine is from 2014
  const want = new Date(at).toISOString().slice(0, 10).replace(/-/g, '');
  const ts = await closest(b.url, want); await sleep(1500);
  if (!ts) { console.log('  (no good capture near ' + want + ') ' + title); continue; }
  const keptAt = tsToMs(ts) + 6 * 3600e3;
  if (b.saved > keptAt - 20 * 86400e3) b.saved = keptAt - (20 + Math.floor(rnd() * 60)) * 86400e3;   // saved before it was kept
  const slug = (b.title + '-' + ts).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
  kept.push({ id: slug, title: b.title, url: b.url, folder: b.folder, at: keptAt, ts,
    copy: 'https://web.archive.org/web/' + ts + '/' + b.url, note: '' });
  console.log('  keep ' + ts + ' ' + title);
}
const notes = {
  'Storify': 'Collected tweets from the field study here. All of it is gone now; this copy and my CSVs are what is left.',
  'Google+': 'Participants 4, 9 and 11 used Circles to sort people. The address now leads to the announcement that it closed.',
  'Mozilla Persona': 'A login system that kept no record of where you logged in. Shut down 2016.',
  'Link rot (Wikipedia)': 'For the lit review: “a link that no longer resolves… may be called broken or dead.”',
  'Hover States': 'Reference for the exhibition: links as places you can look into before you go.',
  'Google URL Shortener (goo.gl)': 'Every short link in my 2016 slides went through this. They all dangle now.'
};
kept.forEach(k => { k.note = notes[k.title] || ''; });

const { cdp, stop } = startChrome();
await sleep(800);
try {
  for (const k of kept) {
    const f = path.join(OUT, 'shots', k.id + '.jpg'), t = path.join(OUT, 'shots', k.id + '-t.jpg');
    if (fs.existsSync(f) && !process.env.RESHOOT) continue;
    process.stdout.write('  picture ' + k.title + ' … ');
    try { await picture(cdp, 'https://web.archive.org/web/' + k.ts + 'if_/' + k.url, f, t); console.log('ok'); } catch (e) { console.log('failed: ' + e.message); }
  }
} finally { stop(); }

const trace = buildTrace(kept);
const B = marks.map(b => ({ folder: b.folder, title: b.title, url: b.url, saved: b.saved, kind: b.kind, state: b.state, reason: b.reason,
  now: b.kind === 'moved' ? host(b.finalUrl || '') : '', changed: b.changed, first: b.first, last: b.last }));
const pub = { persona: PERSONA, made: NOW, bookmarks: B, kept, pages: trace.pages.map(p => ({ id: p.id, url: p.url, title: p.title, born: p.born, how: p.how, from: p.from, via: p.via, status: p.status, code: p.code, mark: p.mark })),
  events: trace.events.map(e => ({ born: e.born, label: e.label, icon: e.icon, page: e.page, gone: !!e.gone })) };
fs.writeFileSync(path.join(OUT, 'persona.json'), JSON.stringify(pub));
fs.writeFileSync(path.join(OUT, 'index.html'), fs.readFileSync(path.join(HERE, 'template.html'), 'utf8').replace('/*DATA*/null', JSON.stringify(pub).replace(/</g, '\\u003c')));

// Chrome bookmarks, in the old Netscape format Chrome imports, with the dates they were saved
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const folders = [...new Set(marks.map(b => b.folder))];
fs.writeFileSync(path.join(HERE, 'bookmarks.html'), '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n' +
  folders.map(f => {
    const mine = marks.filter(b => b.folder === f), first = Math.min(...mine.map(b => b.saved));
    return '  <DT><H3 ADD_DATE="' + Math.floor(first / 1000) + '">' + esc(f) + '</H3>\n  <DL><p>\n' +
      mine.map(b => '    <DT><A HREF="' + esc(b.url) + '" ADD_DATE="' + Math.floor(b.saved / 1000) + '">' + esc(b.title) + '</A>\n').join('') + '  </DL><p>\n';
  }).join('') + '</DL><p>\n');

// the trace, in Dangle Point's own format (the extension shifts it so the last session ends "now")
fs.writeFileSync(path.join(HERE, 'trace.json'), JSON.stringify({ persona: PERSONA.name, made: NOW, pages: trace.pages.map(({ mark, ...p }) => p), events: trace.events,
  kept: kept.map((k, n) => ({ id: n + 1, url: k.url, title: k.title, at: k.at, from: '', via: '', note: k.note, archive: k.copy })) }));
fs.writeFileSync(path.join(HERE, 'profile.json'), JSON.stringify({ persona: PERSONA, made: NOW,
  // the Wearables study folder was deleted from the browser's bookmarks (2026-11-27)
  bookmarks: B.filter(b => b.folder !== 'Wearables study 2015–2016').map(b => ({ folder: b.folder, title: b.title, url: b.url, saved: b.saved, kind: b.kind, reason: b.reason || '', now: b.now || '', last: b.last || null })),
  pages: trace.pages.map(({ mark, ...p }) => p), events: trace.events,
  kept: kept.map((k, n) => { const b = marks.find(m => m.url === k.url) || {};
    return { id: n + 1, url: k.url, title: k.title, at: k.at, note: k.note, archive: k.copy, folder: k.folder || '', shot: 'dist/shots/' + k.id + '-t.jpg', state: b.kind || 'alive', changed: b.changed || null }; }) }));
console.log('\n' + marks.length + ' bookmarks · ' + kept.length + ' kept · ' + trace.pages.length + ' pages · ' + trace.events.length + ' things done');
console.log('→ ' + path.relative(process.cwd(), OUT) + '/index.html, persona/bookmarks.html, persona/trace.json');
