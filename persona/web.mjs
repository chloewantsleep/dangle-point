// Re-makes the browsing history in persona/profile.json (pages + events) as a web, not a list of bookmarks.
// Same bookmarks, same kept copies; around them, the pages one actually wanders through: Wikipedia articles,
// searches, repositories, talks. Sessions are walks along links, long ones sometimes, that branch into new tabs,
// and the same pages are reached again and again from different places over the years (cross-references).
// Fixed seed: the same run gives the same history. Usage: node persona/web.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.join(HERE, 'profile.json');
const prof = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const NOW = prof.made;

let seed = 20261127;
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const short = (s, n) => (s = String(s)).length > n ? s.slice(0, n - 1) + '…' : s;
const host = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch (e) { return u; } };
const wbMs = (ts) => Date.UTC(+ts.slice(0, 4), +ts.slice(4, 6) - 1, +ts.slice(6, 8));

// ---------- the web: topics, and the pages in each ----------
const W = (t) => ({ url: 'https://en.wikipedia.org/wiki/' + t, title: decodeURIComponent(t).replace(/_/g, ' ') + ' - Wikipedia' });
const S = (q) => ({ url: 'https://www.google.com/search?q=' + encodeURIComponent(q), title: q + ' - Google Search', search: q });
const U = (url, title) => ({ url, title });
const TOPICS = {
  hypertext: [W('Hypertext'), W('Hyperlink'), W('Memex'), W('Vannevar_Bush'), W('Ted_Nelson'), W('Transclusion'), W('Douglas_Engelbart'),
    W('The_Mother_of_All_Demos'), W('NLS_(computer_system)'), W('HyperCard'), W('Backlink'), W('Zettelkasten'), W('Commonplace_book'),
    U('https://www.youtube.com/watch?v=yJDv-zdhzMY', 'The Mother of All Demos, presented by Douglas Engelbart (1968) - YouTube'),
    S('memex vannevar bush'), S('ted nelson two way links'), S('hypertext history')],
  web: [W('World_Wide_Web'), W('Tim_Berners-Lee'), W('URL'), W('Uniform_Resource_Identifier'), W('HTTP_404'), W('List_of_HTTP_status_codes'),
    W('Web_browser'), W('Tab_(interface)'), W('Breadcrumb_navigation'), W('Mosaic_(web_browser)'), W('Netscape_Navigator'), W('Permalink'),
    U('https://www.w3.org/Provider/Style/URI', 'Cool URIs don’t change'), S('cool uris dont change'), S('http status codes')],
  archive: [W('Web_archiving'), W('Internet_Archive'), W('Wayback_Machine'), W('Archive.today'), W('Digital_preservation'), W('Bit_rot'),
    W('Software_rot'), W('Digital_dark_age'), U('https://github.com/iipc/awesome-web-archiving', 'iipc/awesome-web-archiving - GitHub'),
    U('https://archive.org/web/', 'Internet Archive: Wayback Machine'), S('how to archive a website'), S('link rot study percentage'), S('wayback machine save page')],
  memory: [W('Pointer_(computer_programming)'), W('Garbage_collection_(computer_science)'), W('Reference_counting'), W('Memory_safety'),
    W('Weak_reference'), W('Null_pointer'), S('dangling pointer vs memory leak'), S('use after free explained')],
  social: [W('Social_bookmarking'), W('Folksonomy'), W('Tag_(metadata)'), W('Web_2.0'), W('RSS'), W('Google_Reader'), W('Delicious_(website)'),
    W('Digg'), W('Tumblr'), W('GeoCities'), W('Vine_(service)'), W('Google%2B'), W('FriendFeed'), W('Storify'), W('Path_(social_network)'),
    S('google reader shutdown'), S('is delicious still around'), S('what happened to geocities')],
  wearables: [W('Wearable_computer'), W('Quantified_self'), W('Fitbit'), W('Pebble_(watch)'), W('Google_Glass'), W('Smartwatch'), S('google glass study participants'), S('pebble watch discontinued')],
  hci: [W('Human%E2%80%93computer_interaction'), W('Computer-supported_cooperative_work'), W('Ubiquitous_computing'), W('Mark_Weiser'),
    W('Calm_technology'), W('Lucy_Suchman'), W('Distributed_cognition'), W('Information_foraging'), W('Information_overload'), W('Bookmark_(digital)'),
    U('https://dl.acm.org/', 'ACM Digital Library'), U('https://scholar.google.com/scholar?q=link+rot+scholarly+references', 'link rot scholarly references - Google Scholar'),
    S('cscw bookmarks study'), S('seamful design'), S('slow technology hallnäs redström')],
  tools: [U('https://github.com/d3/d3', 'd3/d3 - GitHub'), U('https://github.com/processing/p5.js', 'processing/p5.js - GitHub'),
    U('https://github.com/openframeworks/openFrameworks', 'openframeworks/openFrameworks - GitHub'), U('https://observablehq.com/@d3/gallery', 'D3 gallery / Observable'),
    U('https://news.ycombinator.com/', 'Hacker News'), S('d3 force layout example'), S('p5js canvas rope physics'), S('verlet integration rope')]
};
// related topics: links run between these more often
const NEAR = { hypertext: ['web', 'archive', 'hci', 'memory'], web: ['hypertext', 'archive', 'memory'], archive: ['web', 'social', 'hypertext'],
  memory: ['web', 'hypertext', 'tools'], social: ['archive', 'hci', 'web'], wearables: ['hci', 'social'], hci: ['hypertext', 'social', 'wearables', 'tools'],
  tools: ['memory', 'hci', 'web'] };
// each bookmark joins the topic it belongs to
const topicOf = (b) => {
  const t = (b.title + ' ' + b.url + ' ' + b.folder).toLowerCase();
  if (/wayback|archive|perma|link rot|flash/.test(t)) return 'archive';
  if (/dangling|pointer/.test(t)) return 'memory';
  if (/xanadu|hypertext|as we may|memex|million dollar/.test(t)) return 'hypertext';
  if (/social|sharing|delicious|google\+|vine|storify|posterous|friendfeed|path|reader|yahoo|goo\.gl|geocities/.test(t)) return 'social';
  if (/glass|pebble|fitbit|jawbone|band|leap|wear/.test(t)) return 'wearables';
  if (/d3|p5|processing|openframeworks|observable|figma|etherpad|parse|code\.google|are\.na|material|persona/.test(t)) return 'tools';
  return 'hci';
};

// ---------- the nodes and links of the web ----------
const nodes = [], byUrl = new Map();
const add = (n, topic) => { if (byUrl.has(n.url)) return byUrl.get(n.url); n.topic = topic; n.out = []; nodes.push(n); byUrl.set(n.url, n); return n; };
for (const [tp, list] of Object.entries(TOPICS)) list.forEach(n => add(Object.assign({}, n), tp));
const marks = prof.bookmarks;
for (const b of marks) {
  const n = add({ url: b.url, title: b.title.replace(/ \(Wikipedia\)$/, ' - Wikipedia') }, topicOf(b));
  n.mark = b;
  // a dead bookmark goes dead some time after its last good copy; a moved one leads somewhere else from then on
  if (b.kind === 'dead') n.deadFrom = b.last ? wbMs(b.last) + 30 * 86400e3 : Date.UTC(2017, 0, 1);
  n.from = b.saved - 400 * 86400e3;   // you don't come across it long before you save it
}
// links: dense inside a topic, some to the topics around it, a few anywhere; searches link to what they find
for (const n of nodes) {
  for (const m of nodes) {
    if (m === n) continue;
    let p = m.topic === n.topic ? .34 : (NEAR[n.topic] || []).includes(m.topic) ? .07 : .012;
    if (n.search) p = m.topic === n.topic && !m.search ? .55 : 0;
    if (m.search) p = 0;   // nothing links to a search page; you type it
    if (rnd() < p) n.out.push(m);
  }
}
// a few hubs everything seems to lead to
const hubs = ['https://en.wikipedia.org/wiki/Hypertext', 'https://en.wikipedia.org/wiki/Link_rot', 'https://en.wikipedia.org/wiki/Internet_Archive',
  'https://en.wikipedia.org/wiki/World_Wide_Web', 'https://en.wikipedia.org/wiki/Dangling_pointer'].map(u => byUrl.get(u)).filter(Boolean);
for (const n of nodes) if (!n.search) for (const h of hubs) if (h !== n && rnd() < .22 && !n.out.includes(h)) n.out.push(h);

// ---------- the walks ----------
const VIA = ['see also', 'the original post', 'related work', 'here', 'source', 'read more', 'the docs', '[1]', '[12]', 'archived copy', 'this thread'];
const QUOTES = ['the half-life of a link', 'nothing at this address', 'seams are a resource', 'keep a copy', 'read later', 'broken since', 'as we may think', 'trails of association', 'two-way links', 'the address outlives the page'];
const pages = [], events = [];
let pid = 1, eid = 1, tab = 1000;
const ev = (label, icon, p, at) => events.push({ id: eid++, born: at || p.born + 3000 + Math.floor(rnd() * 80000), label, icon, page: p.id });
const alive = (n, t) => !(n.deadFrom && t > n.deadFrom);
const reachable = (n, t) => !n.mark || n.from <= t;
function visit(n, t, how, from, tb) {
  const gone = !alive(n, t);
  const p = { id: pid++, tab: tb, url: n.url, title: gone ? host(n.url) : n.title, born: t, how, from: from ? from.id : null,
    via: from ? (rnd() < .6 ? short(n.title.replace(/ - (Wikipedia|GitHub|YouTube|Google Search)$/, '').toLowerCase(), 28) : pick(VIA)) : '', prev: null,
    status: gone ? 'gone' : 'closed' };
  if (gone) p.code = (n.mark && n.mark.reason && (n.mark.reason.match(/\d{3}$/) || [])[0]) || '404';
  pages.push(p); p.node = n;
  ev((gone ? 'gone: ' : 'visited ') + short(host(n.url), 26), gone ? 'zero' : 'open', p, t + 500);
  if (!gone) {
    const r = rnd();
    if (r < .22) ev('selected “' + short(pick(QUOTES), 18) + '”', 'click', p);
    else if (r < .32) ev('copied “' + short(pick(QUOTES), 18) + '”', 'copy', p);
    else if (r < .36) ev('scrolled ' + (2 + Math.floor(rnd() * 9)) + ' screens', 'look', p);
  }
  return p;
}
// wander on from a page: mostly on in the same tab; now and then a few links opened in new tabs, each a walk of its own
function wander(p, t, tb, depth, budget) {
  let cur = p;
  for (let hop = 0; hop < 40 && budget.n > 0; hop++) {
    if (cur.status === 'gone') return t;
    const outs = cur.node.out.filter(m => reachable(m, t));
    if (!outs.length) return t;
    // open a few in new tabs (more often from searches and hubs)
    if (depth < 3 && rnd() < (cur.node.search ? .45 : .18)) {
      const k = 1 + Math.floor(rnd() * (cur.node.search ? 3 : 2));
      for (let i = 0; i < k && budget.n > 0; i++) {
        const m = pick(outs); t += 8000 + Math.floor(rnd() * 40000);
        budget.n--;
        const q = visit(m, t, 'link', cur, ++tab);
        t = wander(q, t + 30000, tab, depth + 1, budget);
      }
    }
    // stop, or follow one on in this tab (a long trail now and then)
    if (rnd() < (hop < 2 ? .12 : .2)) return t;
    const m = pick(outs); t += 40000 + Math.floor(rnd() * 400000);
    budget.n--;
    cur = visit(m, t, 'link', cur, tb);
  }
  return t;
}
const starters = nodes.filter(n => n.search || n.mark || rnd() < .25);
for (let day = Date.UTC(2014, 0, 6); day < NOW - 86400e3 * .2; day += 86400e3) {
  const d = new Date(day), y = d.getUTCFullYear(), m = d.getUTCMonth();
  const rate = (.075 + (y - 2014) * .008) * (m === 6 || m === 7 ? .5 : 1) * (d.getUTCDay() % 6 === 0 ? .5 : 1) * (NOW - day < 20 * 86400e3 ? 3 : 1);
  if (rnd() > rate) continue;
  const t0 = day + (9 + Math.floor(rnd() * 13)) * 3600e3 + Math.floor(rnd() * 3600e3);
  const pool = starters.filter(n => reachable(n, t0));
  const n = pick(pool);
  const p = visit(n, t0, n.search || rnd() < .55 ? 'typed' : 'other', null, ++tab);
  wander(p, t0, tab, 0, { n: 4 + Math.floor(rnd() * 14) });
}
// the days the copies were kept
for (const k of prof.kept || []) {
  const n = byUrl.get(k.url) || add({ url: k.url, title: k.title }, 'archive');
  const p = visit(n, k.at, 'other', null, ++tab);
  p.status = 'closed'; p.title = n.title;
  ev('kept a copy of ' + short(n.title, 18), 'copy', p);
}
pages.sort((a, b) => a.born - b.born); events.sort((a, b) => a.born - b.born);
pages.slice(-4).forEach(p => { if (p.status !== 'gone') p.status = 'open'; });

prof.pages = pages.map(({ node, ...p }) => p);
prof.events = events;
fs.writeFileSync(FILE, JSON.stringify(prof));
const sites = new Set(pages.map(p => host(p.url))).size, urls = new Set(pages.map(p => p.url)).size;
const links = pages.filter(p => p.how === 'link').length, gone = pages.filter(p => p.status === 'gone').length;
const crossTab = pages.filter(p => p.how === 'link' && pages.find(q => q.id === p.from).tab !== p.tab).length;
console.log(pages.length + ' pages · ' + urls + ' addresses · ' + sites + ' sites · ' + links + ' links followed (' + crossTab + ' into new tabs) · ' + gone + ' landed on nothing · ' + events.length + ' things done');
