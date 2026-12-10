/* APAI | js/gates.js
 * Owns: Workflow gates. A step only opens once the gates before it are passed: sources loaded, adviser queries resolved, final SOA marked. Changing the source documents resets every gate.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

const GATE = (() => {
  const r = new Set(), g = new Set(); let sig = null;
  const cur = () => state.sources.filter(d => !(d.meta && d.meta.qry)).map(d => d.id + ':' + (d.text || '').length).join('|');
  const check = () => { if (!state.sources.length) { r.clear(); g.clear(); sig = null; return; } if (sig !== null && sig !== cur()) { r.clear(); g.clear(); sig = null; } };
  const add = (set, k) => { check(); if (k !== 'sources' && !set.has('sources')) return; if (k === 'sources') sig = cur(); set.add(k); };
  const has = (set, k) => { check(); return set.has(k); };
  return { r, g, check, add, has };
})();
