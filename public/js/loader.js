/* APAI | js/loader.js
 * Owns: start-up. Loads the knowledge base and template data, asks the local server
 * which API keys it holds (yes / no only, never the keys), then runs the app files in
 * the fixed order below.
 * Boundary: the only file index.html loads directly (apart from js/theme.js).
 * Exposes two read-only globals to the app files:
 *   APAI_DATA   = { knowledge: { library, admin, insuranceEarlier }, soaKit }
 *   APAI_CONFIG = { server, claude, gemini }
 * To add a file: create it, then add it to FILES at the point where its dependencies
 * have already loaded.
 */
(function () {
  'use strict';

  const KNOWLEDGE = {
    library: 'knowledge/paraplanning-training-program.md',
    admin: 'knowledge/administration-level-1.md',
    insuranceEarlier: 'knowledge/insurance-advanced-earlier-edition.md',
  };
  const SOA_KIT = 'assets/soa-template-kit.json';

  // Load order matters: a file may only use what earlier files define while it loads.
  const FILES = [
    // Engine: pure analysis, no page access
    'js/engine/core.js',
    'js/engine/rules.js',
    'js/engine/language.js',
    'js/engine/source-facts.js',
    'js/engine/analyse.js',
    'js/engine/remediation.js',
    'js/engine/docx-reader.js',
    // UI foundations
    'js/ui/state.js',
    'js/ui/ato-rates.js',
    'js/ui/spelling.js',
    // AI: every provider call goes through the local server
    'js/ai/providers.js',
    'js/ai/library.js',
    'js/ai/review.js',
    'js/ai/drafting.js',
    // Audit screens
    'js/ui/audit.js',
    'js/ui/documents.js',
    'js/ui/findings.js',
    'js/ui/chrome.js',
    // Keys boundary, then start
    'js/server-keys.js',
    'js/boot.js',
    // Output and SOA / ROA generation
    'js/output/soa-docx.js',
    'js/generate/template-learn.js',
    'js/generate/scope-alternatives.js',
    'js/gates.js',
    'js/generate/generator.js',
    // App shell
    'js/shell/router.js',
    'js/shell/practice.js',
    'js/shell/templates-hub.js',
    'js/generate/adviser-queries.js',
    'js/ui/tbc-highlight.js',
  ];

  const get = async (url, as) => {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${url}: ${r.status} ${r.statusText}`);
    return as === 'json' ? r.json() : r.text();
  };

  const fail = err => {
    console.error(err);
    const d = document.createElement('div');
    d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;inset:auto 16px 16px 16px;z-index:99999;padding:14px 16px;border-radius:10px;background:#7f1d1d;color:#fff;font:14px/1.4 system-ui,sans-serif';
    d.textContent = `APAI could not start: ${err.message}. Start it with "py server.py" in the APAI folder and open http://localhost:8765.`;
    document.body.appendChild(d);
  };

  (async () => {
    const names = Object.keys(KNOWLEDGE);
    const [texts, soaKit, config] = await Promise.all([
      Promise.all(names.map(k => get(KNOWLEDGE[k]))),
      get(SOA_KIT, 'json'),
      get('/api/config', 'json').catch(() => ({ server: false, claude: false, gemini: false })),
    ]);
    const knowledge = {};
    names.forEach((k, i) => { knowledge[k] = texts[i]; });
    window.APAI_DATA = Object.freeze({ knowledge: Object.freeze(knowledge), soaKit: Object.freeze(soaKit) });
    window.APAI_CONFIG = Object.freeze({ server: !!config.server, claude: !!config.claude, gemini: !!config.gemini });

    await new Promise((resolve, reject) => {
      let left = FILES.length;
      FILES.forEach(src => {
        const s = document.createElement('script');
        s.src = src;
        s.async = false; // run in list order
        s.onload = () => { if (--left === 0) resolve(); };
        s.onerror = () => reject(new Error(`could not load ${src}`));
        document.body.appendChild(s);
      });
    });
  })().catch(fail);
})();
