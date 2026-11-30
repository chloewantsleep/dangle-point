// Finds out where a link leads without opening it: alive, moved, dead, locked or unsure.
// It asks the server for the page, reads only as far as the <title>, and stops.
// No cookies are sent, so the visitor's accounts are never involved.
// Runs in the background worker; check.test.js runs the same code in Node.
var DPCheck = (function () {
  // titles that mean "this page is not here", even when the server says 200 (a "soft 404")
  const SOFT = /(\b404\b|not found|page not found|no longer (available|exists)|does(n['’]t| not) exist|page (is )?unavailable|seite nicht gefunden|page introuvable)/i;

  function decode(s) {
    return String(s || '')
      .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
      .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  }

  async function probe(url, timeoutMs = 8000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(url, {
        method: 'GET', redirect: 'follow', credentials: 'omit', cache: 'no-store', signal: ctl.signal,
        headers: { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' }
      });
    } catch (e) {
      clearTimeout(timer);
      return ctl.signal.aborted ? { error: 'timeout' } : { error: 'network' };
    }
    let title = '';
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (type.includes('html') && res.body) {
      try {
        const reader = res.body.getReader(), dec = new TextDecoder();
        let txt = '';
        while (txt.length < 98304) {
          const { done, value } = await reader.read();
          if (done) break;
          txt += dec.decode(value, { stream: true });
          const m = txt.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
          if (m) { title = m[1]; break; }
          if (/<\/head>/i.test(txt)) break;
        }
        reader.cancel().catch(() => {});
      } catch (e) { /* the title is a bonus */ }
    }
    clearTimeout(timer);
    ctl.abort();
    return { code: res.status, finalUrl: res.url || url, redirected: !!res.redirected, title: decode(title).replace(/\s+/g, ' ').trim(), type };
  }

  // compare two addresses loosely: http/https, www, and a trailing slash don't count as moving
  const bare = (u) => {
    try { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '') + x.search).toLowerCase(); }
    catch (e) { return String(u).toLowerCase(); }
  };

  function classify(url, r) {
    if (r.error === 'timeout') return { state: 'unsure', reason: 'took too long to answer' };
    if (r.error) return { state: 'dead', reason: 'no server answers here' };
    const c = r.code, out = { code: c, title: r.title || '', finalUrl: r.finalUrl };
    if (c === 404) return Object.assign(out, { state: 'dead', reason: 'not found · 404' });
    if (c === 410) return Object.assign(out, { state: 'dead', reason: 'removed for good · 410' });
    if (c === 401 || c === 403 || c === 407) return Object.assign(out, { state: 'locked', reason: 'there, but closed to visitors · ' + c });
    if (c === 429) return Object.assign(out, { state: 'unsure', reason: 'too many requests · 429' });
    if (c >= 500) return Object.assign(out, { state: 'unsure', reason: 'the server failed · ' + c });
    if (c >= 400) return Object.assign(out, { state: 'dead', reason: 'refused · ' + c });
    if (r.title && SOFT.test(r.title)) return Object.assign(out, { state: 'dead', reason: 'the page says “' + DP.short(r.title, 30) + '”', soft: true });
    if (r.redirected && bare(r.finalUrl) !== bare(url)) {
      let toFront = false;
      try { const a = new URL(url), b = new URL(r.finalUrl); toFront = b.pathname.replace(/\/+$/, '') === '' && a.pathname.replace(/\/+$/, '') !== ''; } catch (e) { /* ignore */ }
      return Object.assign(out, { state: 'moved', toFront, reason: toFront ? 'sent to the front page instead' : 'now at ' + DP.short(DP.hostPath(r.finalUrl), 40) });
    }
    return Object.assign(out, { state: 'alive', reason: 'answers · ' + c });
  }

  // the Wayback Machine's closest saved copy of an address, if it has one
  async function wayback(url, timeoutMs = 9000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch('https://archive.org/wayback/available?url=' + encodeURIComponent(url), { credentials: 'omit', signal: ctl.signal });
      const j = await res.json();
      clearTimeout(timer);
      const s = j && j.archived_snapshots && j.archived_snapshots.closest;
      return s && s.available ? { url: String(s.url).replace(/^http:/, 'https:'), ts: s.timestamp } : { none: true };
    } catch (e) {
      clearTimeout(timer);
      return { error: true };
    }
  }

  // Save Page Now: asks the Wayback Machine to save the address now. It answers only once the copy is made
  // (often 10–30 seconds), by redirecting to it; the redirect's address is the new copy.
  async function save(url, timeoutMs = 90000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch('https://web.archive.org/save/' + url, { credentials: 'omit', redirect: 'follow', signal: ctl.signal });
      clearTimeout(timer);
      try { res.body && res.body.cancel(); } catch (e) {}
      const m = /\/web\/(\d{14})\//.exec(res.url || '');
      return m ? { url: res.url.replace(/^http:/, 'https:'), ts: m[1] } : { error: res.status === 429 ? 'busy' : 'refused' };
    } catch (e) {
      clearTimeout(timer);
      return { error: ctl.signal.aborted ? 'slow' : 'network' };
    }
  }

  return { probe, classify, wayback, save, check: async (url) => classify(url, await probe(url)) };
})();
