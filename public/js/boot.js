/* APAI | js/boot.js
 * Owns: Boot: starts the app once every file has loaded.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Boot ---------- */
(async function boot() {
  const fy = fyInfo(), b = builtinRates(fy);
  state.base = { fy, cc: b.cc, ncc: b.ncc, sg: b.sg, tbc: b.tbc, known: b.known, keyUsed: b.keyUsed, ccSrc: 'loading', nccSrc: 'loading', via: null, at: null };
  runAudit();
  spellInit();
  await libLoad();
  await libSeedBuiltin();
  await memLoad();
  renderLib();
  updateSampleButton();
  state.base = await loadRates(false);
  runAudit();
})();
