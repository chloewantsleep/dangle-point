// The side panel: every page you went to, hanging from the page whose link pointed you there,
// with what you did on each page dangling under it. It redraws whenever the trace changes.
(async () => {
  const $ = (id) => document.getElementById(id);
  const tree = $('tree'), opened = new Set();
  let S = await View.load();

  async function render() {
    const keep = document.scrollingElement.scrollTop;
    const pages = View.visible(S), ids = new Set(pages.map(p => p.id));
    const here = await View.hereId(S);
    const kidsOf = new Map(), roots = [];
    for (const p of pages) {
      const par = View.parentOf(p, ids);
      if (par) { if (!kidsOf.has(par)) kidsOf.set(par, []); kidsOf.get(par).push(p); }
      else roots.push(p);
    }
    const { m: evOf, hanging } = View.eventsByPage(S, ids);

    const node = (p) => {
      const li = document.createElement('li');
      li.className = 'tn ' + p.status + (p.how === 'link' ? ' ptr' : '');
      li.appendChild(View.nodeEl(S, p, here, { cut: true }));
      const evs = evOf.get(p.id);
      if (evs && evs.length) li.appendChild(View.eventsEl(evs, hanging, { all: opened.has(p.id), keep: 3, onMore: () => { opened.add(p.id); render(); } }));
      const ks = kidsOf.get(p.id);
      if (ks) { const ul = document.createElement('ul'); ul.className = 'kids'; ks.forEach(k => ul.appendChild(node(k))); li.appendChild(ul); }
      return li;
    };
    tree.textContent = '';
    if (!roots.length) {
      const e = document.createElement('p'); e.className = 'empty';
      e.textContent = 'Nothing traced yet. Open a page and follow a link: the page you land on will hang here, under the page that pointed to it.';
      tree.appendChild(e);
    } else {
      const ul = document.createElement('ul'); ul.className = 'roots';
      roots.forEach(r => ul.appendChild(node(r)));
      tree.appendChild(ul);
    }
    const c = View.counts(S, pages);
    const count = $('count'); count.textContent = '';
    const add = (t, cls) => { const s = document.createElement('span'); s.textContent = t; if (cls) s.className = cls; count.appendChild(s); };
    const pl = (n, one, many) => n + ' ' + (n === 1 ? one : many);
    add(pl(c.pages, 'page', 'pages')); add(pl(c.pointers, 'link followed', 'links followed')); add(pl(c.things, 'thing done', 'things done'));
    if (c.dangling) add(c.dangling + ' dangling', 'dang');
    $('span').textContent = 'Last two days, and everything still open';
    document.scrollingElement.scrollTop = keep;
    const cur = tree.querySelector('.node.here');
    if (cur && !render.done) { cur.scrollIntoView({ block: 'center' }); render.done = true; }
  }

  // settings
  const st = () => Object.assign({ hover: true, fade: true, fadeMin: 30, letGo: false, letGoMin: 240, hanging: false }, S.settings);
  function showSettings() {
    const s = st();
    $('hover').checked = s.hover; $('fade').checked = s.fade; $('letGo').checked = s.letGo; $('hanging').checked = s.hanging;
    $('fadeMin').value = String(s.fadeMin); $('letGoMin').value = String(s.letGoMin);
    $('fadeMin').disabled = !s.fade; $('letGoMin').disabled = !s.letGo;
  }
  const patch = (p) => chrome.runtime.sendMessage({ type: 'settings', patch: p });
  ['hover', 'fade', 'letGo', 'hanging'].forEach(k => $(k).addEventListener('change', () => patch({ [k]: $(k).checked })));
  ['fadeMin', 'letGoMin'].forEach(k => $(k).addEventListener('change', () => patch({ [k]: Number($(k).value) })));

  $('map').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('map.html') }));
  $('profile').addEventListener('change', async () => {
    const f = $('profile').files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const r = await chrome.runtime.sendMessage({ type: 'loadProfile', data });
      $('profmsg').textContent = r && r.error ? r.error : 'Loaded ' + (data.persona || 'the profile') + ': ' + r.pages + ' pages, ' + r.kept + ' kept copies.';
    } catch (e) { $('profmsg').textContent = 'That file is not a Dangle Point profile.'; }
    $('profile').value = '';
  });
  $('expand').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('map.html') }));
  $('library').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('kept.html') }));
  // clearing can't be undone, so it asks once more in place
  let armed = 0;
  $('clear').addEventListener('click', () => {
    if (!armed) {
      $('clear').textContent = 'Click again to clear everything';
      armed = setTimeout(() => { armed = 0; $('clear').textContent = 'Clear the trace'; }, 3000);
      return;
    }
    clearTimeout(armed); armed = 0; $('clear').textContent = 'Clear the trace';
    chrome.runtime.sendMessage({ type: 'clear' });
  });

  View.subscribe((s) => { S = s; showSettings(); render(); });
  chrome.tabs.onActivated.addListener(() => render());
  showSettings();
  render();
})();
