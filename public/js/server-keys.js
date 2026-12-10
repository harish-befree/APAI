/* APAI | js/server-keys.js
 * Owns: the API key boundary. API keys live only in the .env file read by server.py.
 * The browser never holds a real key: when the app runs on the local server, the key
 * fields in Settings show "set on the server" and can't be edited, and any key saved
 * in this browser by an earlier version is removed.
 * The placeholder below only tells the app's readiness checks that a key exists; the
 * server ignores whatever key the browser sends and uses its own.
 */
"use strict";

(() => {
  const C = window.APAI_CONFIG || {};
  if (!C.server) return;
  const MARK = 'server-managed';
  const s = state.settings;
  s.aiKey = C.gemini ? MARK : '';
  s.claudeKey = C.claude ? MARK : '';
  try { store.set('apa:settings', s); } catch (e) { /* storage unavailable */ }

  const lock = (id, has, envName) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = has ? MARK : '';
    el.readOnly = true;
    el.placeholder = has ? 'Set on the server' : `Add ${envName} to .env and restart the server`;
    el.title = has ? `Key comes from ${envName} in the .env file on the local server` : `No key yet: add ${envName} to the .env file, then restart the server`;
  };
  const apply = () => { lock('aiKey', C.gemini, 'GEMINI_API_KEY'); lock('claudeKey', C.claude, 'ANTHROPIC_API_KEY'); };
  apply();
  // The settings dialog refills the fields each time it opens.
  document.addEventListener('click', () => setTimeout(apply, 0), true);
})();
