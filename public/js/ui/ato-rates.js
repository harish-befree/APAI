/* APAI | js/ui/ato-rates.js
 * Owns: ATO caps and rates (built-in and live).
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- ATO rates ---------- */
async function fetchText(url) {
  for (const relay of RELAYS) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 9000);
    try {
      const r = await fetch(relay.wrap(url), { signal: ctl.signal, cache: 'no-store' }); clearTimeout(timer);
      if (!r.ok) continue;
      const t = await r.text();
      if (t && t.length > 1000 && /concessional/i.test(t)) return { text: t, via: relay.name };
    } catch { clearTimeout(timer); }
  }
  return null;
}
function htmlToText(h) {
  try { const d = new DOMParser().parseFromString(h, 'text/html'); d.querySelectorAll('script,style,noscript').forEach(n => n.remove()); return (d.body ? d.body.textContent : h).replace(/\s+/g, ' '); }
  catch { return h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); }
}
async function loadRates(force = false) {
  const fy = fyInfo(), base = builtinRates(fy), key = 'apa:rates:' + fy.key;
  const out = { fy, cc: base.cc, ncc: base.ncc, sg: base.sg, tbc: base.tbc, known: base.known, keyUsed: base.keyUsed, ccSrc: 'builtin', nccSrc: 'builtin', via: null, at: null };
  if (!force) {
    const c = store.get(key);
    if (c && Date.now() - c.at < 7 * 864e5) return { ...out, cc: c.cc ?? out.cc, ncc: c.ncc ?? out.ncc, ccSrc: c.cc ? 'cached' : 'builtin', nccSrc: c.ncc ? 'cached' : 'builtin', via: c.via, at: c.at };
  }
  let cc = null, ncc = null, via = null;
  for (const url of ATO_PAGES) {
    if (cc && ncc) break;
    const r = await fetchText(url); if (!r) continue;
    const p = parseAtoCaps(htmlToText(r.text), fy);
    if (!cc && p.cc) { cc = p.cc; via = r.via; }
    if (!ncc && p.ncc) { ncc = p.ncc; via = via || r.via; }
  }
  if (cc) { out.cc = cc; out.ccSrc = 'live'; }
  if (ncc) { out.ncc = ncc; out.nccSrc = 'live'; }
  out.via = via; out.at = Date.now();
  if (cc || ncc) store.set(key, { cc, ncc, via, at: out.at });
  return out;
}
function effRates() {
  const b = state.base, s = state.settings, r = { ...b, fyLabel: b.fy.label, manual: [] };
  const ov = (field, key) => { if (s[key] !== '' && s[key] !== null && s[key] !== undefined && !isNaN(+s[key]) && +s[key] > 0) { r[field] = +s[key]; r.manual.push(field); } };
  ov('cc', 'ccOverride'); ov('ncc', 'nccOverride'); ov('sg', 'sgOverride'); ov('tbc', 'tbcOverride');
  const lbl = src => ({ live: 'live ATO fetch', cached: 'cached ATO fetch', builtin: r.known ? 'built-in table' : `built-in FY${r.keyUsed} table`, loading: 'built-in table' }[src]);
  r.ccSrcLabel = r.manual.includes('cc') ? 'manual override' : lbl(b.ccSrc);
  return r;
}
