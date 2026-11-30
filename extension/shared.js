// Small helpers shared by every part of Dangle Point: the background worker, the side panel,
// the map, and the script that runs inside each web page.
var DP = (function () {
  const short = (s, n = 20) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

  // "en.wikipedia.org/wiki/Link_rot" — how an address is shown everywhere
  function hostPath(u) {
    try {
      const x = new URL(u);
      let p = x.pathname === '/' ? '' : x.pathname;
      try { p = decodeURIComponent(p); } catch (e) { /* keep raw */ }
      return x.hostname.replace(/^www\./, '') + p;
    } catch (e) { return String(u || ''); }
  }

  // the same address with the #fragment removed, so one page is one page
  const norm = (u) => { try { const x = new URL(u); x.hash = ''; return x.href; } catch (e) { return String(u || ''); } };
  const isWeb = (u) => /^https?:\/\//i.test(u || '');

  const hueOf = (s) => { let h = 0; s = String(s || ''); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; };

  // each kind of thing that dangles has its own hue
  const HUE = { open: 152, click: 216, look: 268, copy: 32, del: 352, paste: 188, undo: 44, zero: 215 };

  const hms = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  function ago(ms) {
    const s = (Date.now() - ms) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    const d = Math.round(s / 86400);
    return d === 1 ? 'yesterday' : d + ' days ago';
  }
  // Wayback timestamps look like 20190314093000
  function waybackDate(ts) {
    const m = String(ts || '').match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return '';
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  return { short, hostPath, norm, isWeb, hueOf, HUE, hms, ago, waybackDate };
})();
