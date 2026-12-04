// Builds the web demo of Dangle Point into web/dist (for GitHub Pages): `node web/build.mjs`.
// The browser's own files go in unchanged; web/host.js stands in for Electron (loaded before app.js), and
// web/guest.js goes into every page the browser shows (what preload-guest.js does in the app).
import fs from 'fs';
import path from 'path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'web', 'dist');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.writeFileSync(path.join(OUT, f), s); };
const copy = (f, to = f) => { fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true }); fs.cpSync(path.join(ROOT, f), path.join(OUT, to), { recursive: true }); };
const guest = (s, src) => s.replace('</body>', `<script src="${src}"></script>\n</body>`);

// the window: host.js first, then the app
write('index.html', read('index.html')
  .replace('<script src="app.js"></script>', '<script src="web/host.js"></script>\n<script src="app.js"></script>'));
copy('app.js');
// the pages the browser shows itself
// (its Design system link opens the real GitHub page in a new browser tab, not a tab of the demo)
write('start.html', guest(read('start.html'), 'web/guest.js').replace('<a href="https://github.com/chloewantsleep/dangle-point" target="_blank"', '<a data-local href="https://github.com/chloewantsleep/dangle-point" target="_blank"'));
['browsing-page.html', 'bookmarks-page.html', 'kept-page.html'].forEach(f => write(f, guest(read(f), 'web/guest.js')));
// History's three views are frames of the window, not pages in a tab
['wall.html', 'wall.trails-version.html'].forEach(f => copy(f));
// the demo's own pages and the pictures of real pages
['host.js', 'guest.js', 'page.html', 'search.html', 'elsewhere.html', 'copy.html'].forEach(f => copy('web/' + f));
fs.mkdirSync(path.join(OUT, 'web/pages'), { recursive: true });
fs.readdirSync(path.join(ROOT, 'web/pages')).filter(f => /\.(jpg|json)$/.test(f)).forEach(f => copy('web/pages/' + f));
// the profile, with the hand-written visits merged in as main.js does (their page answers 404 today)
const p = JSON.parse(read('persona/profile.json'));
try {
  const ex = JSON.parse(read('persona/extras.json'));
  let id = Math.max(...p.pages.map(x => x.id)) + 1, tab = Math.max(...p.pages.map(x => x.tab)) + 1;
  p.goneNow = [];
  (ex.visits || []).forEach(v => {
    const at = Date.parse(v.at), t = tab++;
    let from = null;
    if (v.fromUrl) { from = id++; p.pages.push({ id: from, tab: t, url: v.fromUrl, title: v.fromTitle || v.fromUrl, born: at - 90e3, how: 'typed', from: null, via: '', prev: null, status: 'closed' }); }
    p.pages.push({ id: id++, tab: t, url: v.url, title: v.title || v.url, born: at, how: from ? 'link' : (v.how || 'typed'), from, via: v.via || '', prev: from, status: 'closed' });
    if (!p.goneNow.some(g => g.url === v.url)) p.goneNow.push({ url: v.url, code: 404 });
  });
  p.pages.sort((a, b) => a.born - b.born);
} catch (e) { /* no extras */ }
write('persona/profile.json', JSON.stringify(p));
copy('persona/dist/shots');
write('.nojekyll', '');
const size = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
console.log('web/dist:', (size(OUT) / 1e6).toFixed(1) + ' MB');
