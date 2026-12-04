// My kept copies: every page kept with "Keep a copy", newest first, grouped by day.
// Each copy can be opened offline, shown in Finder, given a note, and asked whether its original still exists.
(async () => {
  const $ = (id) => document.getElementById(id);
  const list = $('list'), q = $('q');
  const status = new Map();   // kept id -> result of checking the original again
  // (the trace, read straight from storage, and read again whenever it changes)
  const View = {
    load: async () => (await chrome.storage.local.get('state')).state || { pages: [], events: [], tabs: {}, settings: {}, kept: [] },
    subscribe: (fn) => chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.state) fn(c.state.newValue || {}); })
  };
  let S = await View.load();
  const send = (m) => chrome.runtime.sendMessage(m);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const day = (ms) => new Date(ms).toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const size = (b) => !b ? '' : b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';

  function render() {
    const kept = (S.kept || []).slice().sort((a, b) => b.at - a.at);   // newest first
    const words = q.value.trim().toLowerCase();
    const shown = words ? kept.filter(k => [k.title, k.url, k.note, k.from, k.via].join(' ').toLowerCase().includes(words)) : kept;
    const np = kept.filter(k => k.publish).length;
    $('pubn').textContent = np ? np + ' marked to publish' : '';
    $('n').textContent = words ? shown.length + ' of ' + kept.length : kept.length + (kept.length === 1 ? ' copy' : ' copies');
    // don't redraw under someone typing a note
    const typing = document.activeElement && document.activeElement.tagName === 'TEXTAREA' ? document.activeElement.dataset.id : null;
    if (typing) return;
    list.textContent = '';
    if (!kept.length) {
      list.append(el('p', 'empty', 'Nothing kept yet. Hover a link and choose “Keep a copy”, or right-click a page → Dangle Point: keep a copy of this page.'));
      return;
    }
    if (!shown.length) { list.append(el('p', 'empty', 'Nothing matches “' + q.value + '”.')); return; }
    let lastDay = '';
    for (const k of shown) {
      const d = day(k.at);
      if (d !== lastDay) { list.append(el('h2', '', d)); lastDay = d; }
      const st = status.get(k.id);
      const card = el('article', 'k' + (st && st.state === 'dead' ? ' dead' : ''));
      card.append(el('div', 't', k.title || DP.hostPath(k.url)));
      const u = el('div', 'u'); const a = el('a', '', k.url); a.href = k.url; a.target = '_blank'; a.rel = 'noreferrer'; u.append(a); card.append(u);
      const m = el('div', 'm');
      m.append(el('span', '', 'kept ' + new Date(k.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })));
      if (k.from) { const f = el('span'); f.append('from ', el('b', '', DP.short(k.from, 40))); if (k.via) f.append(' via “', el('b', '', DP.short(k.via, 30)), '”'); m.append(f); }
      if (k.size) m.append(el('span', '', size(k.size)));
      if (st) m.append(el('span', 'st ' + (st.state === 'alive' ? 'alive' : st.state === 'dead' ? 'dead' : ''),
        st.state === 'checking' ? 'checking the original…' : st.state === 'alive' ? 'original still there' : st.state === 'dead' ? 'original is gone · your copy is what is left' : 'original: ' + (st.reason || st.state)));
      card.append(m);
      const note = el('textarea'); note.placeholder = 'A note: why you kept it, what to remember…'; note.value = k.note || ''; note.dataset.id = k.id;
      let t = 0;
      note.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => send({ type: 'noteKept', id: k.id, note: note.value }), 500); });
      note.addEventListener('blur', () => { clearTimeout(t); send({ type: 'noteKept', id: k.id, note: note.value }); });
      card.append(note);
      const act = el('div', 'act');
      const btn = (label, cls, fn) => { const b = el('button', 'btn' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.addEventListener('click', fn); act.append(b); return b; };
      const err = el('div', 'err');
      btn('Open my copy', 'primary', async () => { const r = await send({ type: 'openKept', id: k.id }); err.textContent = r && r.error ? 'Could not open it: ' + r.error : ''; });
      btn('Show in Finder', '', () => chrome.downloads.show(k.dl));
      btn('Is the original still there?', '', async () => {
        status.set(k.id, { state: 'checking' }); render();
        const r = await send({ type: 'check', url: k.url });
        status.set(k.id, r && r.state ? r : { state: 'unsure', reason: 'could not check' }); render();
      });
      // publish: this copy (its picture, title, link, where you found it and your note) goes on the public website
      const pub = el('label', 'pub' + (k.publish ? ' on' : ''));
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!k.publish;
      cb.addEventListener('change', () => send({ type: 'publishKept', id: k.id, on: cb.checked }));
      pub.append(cb, ' Publish on my website');
      pub.title = 'Its picture, title, link, where you found it and your note will be public.';
      act.append(pub);
      btn('Remove from list', 'quiet', () => { if (confirm('Remove this from the list? The file stays in Downloads / Dangle Point.')) send({ type: 'forgetKept', id: k.id }); });
      card.append(act, err);
      list.append(card);
    }
  }
  q.addEventListener('input', render);
  $('export').addEventListener('click', async () => {
    const r = await send({ type: 'exportSite' });
    $('exmsg').textContent = r && r.error ? r.error : 'Saved archive.json with ' + r.n + (r.n === 1 ? ' copy' : ' copies') + ' in Downloads / Dangle Point. Next: build the website from it.';
  });
  View.subscribe((s) => { S = s; render(); });
  render();
})();
