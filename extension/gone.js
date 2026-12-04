// Nothing at this address (gone.html): the background worker opens it in a tab whose address led nowhere, or lays it
// over a page whose server answered with an error. It asks the worker what is known about the page.
(async () => {
  const $ = (id) => document.getElementById(id);
  const q = new URLSearchParams(location.search), overlay = q.has('overlay');
  if (overlay) { $('own').hidden = false; $('own').addEventListener('click', () => parent.postMessage({ dp: 'gone-close' }, '*')); }
  const r = await chrome.runtime.sendMessage({ type: 'goneInfo', id: q.get('id') }) || {};
  const url = r.url || q.get('u') || '';
  document.title = DP.hostPath(url) || 'Nothing at this address';
  $('from').textContent = DP.short(r.from || (r.how === 'typed' ? 'the address bar' : 'a new tab'), 34);
  $('was').textContent = DP.short(DP.hostPath(url), 44);
  const code = r.code || '';
  $('code').textContent = /^\d+$/.test(String(code)) ? code : (code === 'name not resolved' || code === 'connection refused' || !code ? 'no server answers here' : code);
  if (!/^\d+$/.test(String(code))) $('code').classList.add('words');
  // before it was gone: how often it was reached, folded into one line
  const past = r.past || [];
  if (past.length) {
    const yrs = past.map(v => new Date(v.born).getFullYear()), lo = Math.min(...yrs), hi = Math.max(...yrs);
    $('past').hidden = false;
    $('sum').textContent = 'You reached this page ' + past.length + (past.length === 1 ? ' time' : ' times') + (lo !== hi ? ', from ' + lo + ' to ' + hi : ', in ' + lo) + '. The last time, it was still there.';
    $('sum').addEventListener('click', () => { const open = !$('trail').classList.toggle('folded'); $('sum').setAttribute('aria-expanded', String(open)); });
    past.forEach(v => {
      const li = document.createElement('li'), t = document.createElement('time'), d = document.createElement('div');
      t.textContent = new Date(v.born).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
      if (v.from) {
        d.append('followed “' + DP.short(v.via || 'a link', 40) + '” from ');
        const b = document.createElement('button'); b.type = 'button'; b.textContent = DP.short(v.from.title || DP.hostPath(v.from.url), 60); b.title = v.from.url;
        b.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'openUrl', url: v.from.url }));
        d.append(b);
      } else d.append(v.how === 'typed' ? 'typed the address' : 'opened it');
      li.append(t, d); $('trail').append(li);
    });
  }
  // what is left: your own copy, and the Wayback Machine's last
  const left = $('left'); left.textContent = '';
  const a = r.archive || {}, rows = [];
  if (r.kept) rows.push(['your copy · ' + new Date(r.kept.at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }), () => chrome.runtime.sendMessage({ type: 'openKept', id: r.kept.id })]);
  if (a.url) rows.push(['Wayback Machine · ' + DP.waybackDate(a.ts), () => chrome.runtime.sendMessage({ type: 'openUrl', url: a.url })]);
  if (!rows.length) { const p = document.createElement('p'); p.className = 'none'; p.textContent = a.unsure ? 'Could not reach the Wayback Machine just now.' : 'Nobody kept a copy. It is gone.'; left.append(p); return; }
  const line = document.createElement('p'); line.className = 'gone-copies';
  const l = document.createElement('span'); l.className = 'gc-l'; l.textContent = 'Copies left'; line.append(l);
  rows.forEach(([text, fn]) => { const b = document.createElement('button'); b.className = 'gc'; b.type = 'button'; b.textContent = text + ' ↗'; b.addEventListener('click', fn); line.append(b); });
  left.append(line);
})();
