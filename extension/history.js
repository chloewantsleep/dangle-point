// History, all of it: hosts the browser's three views (views/list.html, web.html, page.html) and answers them
// the way the browser window does (see openWall in app.js): the visits, where each view was left, where to go.
(() => {
  const fr = document.getElementById('view');
  const q = new URLSearchParams(location.search);
  const mem = {};   // where each view was left, while this tab is open
  window.__dpPageData = {};   // the Page view reads its data from here
  fr.src = q.get('view') === 'web' ? 'views/web.html' : 'views/list.html?you=1';

  const ask = (m) => chrome.runtime.sendMessage(m);
  addEventListener('message', async (e) => {
    const m = e.data;
    if (!m || e.source !== fr.contentWindow) return;
    if (m.dp === 'wall-ready') fr.contentWindow.postMessage({ dp: 'wall-data', visits: (await ask({ type: 'wallData' })).visits || [], back: mem[m.view] || null }, '*');
    else if (m.dp === 'wall-state' && m.view) mem[m.view] = m.state;
    else if (m.dp === 'page-ready') fr.contentWindow.postMessage({ dp: 'page-back', back: mem.page || null }, '*');
    else if (m.dp === 'wall-close') { const t = await chrome.tabs.getCurrent(); if (t) chrome.tabs.remove(t.id); }
    else if (m.dp === 'wall-history') { window.__dpPageData.browsing = await ask({ type: 'browsingData' }); fr.src = 'views/page.html'; }
    else if (m.dp === 'wall-list') fr.src = 'views/list.html';
    else if (m.dp === 'wall-web') fr.src = 'views/web.html';
    else if (m.dp === 'wall-open' && m.url) chrome.tabs.create({ url: m.url });
  });
})();
