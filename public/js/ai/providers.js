/* APAI | js/ai/providers.js
 * Owns: AI providers, model lists and the request governor. Calls go to the local server, which adds the API keys.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- External AI second opinion (cloud: sends text to the provider) ---------- */
const AI = { verdicts: new Map(), words: new Map(), busy: false, status: '', task: null, ctrl: null };
// Only one local-AI task runs at a time. Each task gets a stop signal; the same button that started it stops it.
function aiBegin(task) { AI.task = task; AI.busy = true; AI.ctrl = new AbortController(); return AI.ctrl.signal; }
function aiEnd() { AI.task = null; AI.busy = false; AI.ctrl = null; AI.prog = null; }
function aiStop() { if (AI.ctrl) AI.ctrl.abort(); }
addEventListener('unhandledrejection', e => { if (AI.task) { console.warn('AI task released after an unhandled error', e.reason); aiEnd(); try { render(); } catch (x) { /* ignore */ } } });
const fKey = f => `${f.rule}|${f.found}|${String(f.issue).slice(0, 80)}`;
const aiOf = f => AI.verdicts.get(fKey(f));
// Findings can be dismissed by you (remembered rule, or this document only) or by the External AI
const normFound = t => String(t || '').replace(/\s*\(\d+(?: mentions|×)\)$/, '').replace(/^"|"$/g, '').trim().toLowerCase();
const userRuleFor = f => (state.settings.feedback || []).find(r => r.rule === f.rule && (!r.match || r.match === normFound(f.found)) && (!r.section || r.section === String(f.loc.text).toLowerCase()));
const dismissal = f => {
  const r = userRuleFor(f); if (r) return { by: 'you', reason: r.reason || 'Not an issue', ruleId: r.id, scope: r.section ? `in "${r.section}" sections` : 'for this text' };
  const sd = state.sessionDismiss && state.sessionDismiss.get(fKey(f)); if (sd !== undefined) return { by: 'you', reason: sd || 'Not an issue', session: true, scope: 'this document only' };
  const v = aiOf(f); if (v && v.verdict === 'false_positive') return { by: 'External AI', reason: v.reason || 'false positive', ai: true };
  return null;
};
const isDismissed = f => !!dismissal(f);
const AI_RULES = new Set(['src-objective', 'src-scope', 'src-fund-missing', 'src-debt', 'src-dependants', 'dict-spell', 'alloc-sum', 'alloc-stated', 'alloc-subtotal', 'weight-amount', 'split-breakdown', 'risk-over', 'risk-under', 'risk-label', 'no-profile',
  'foreign-name', 'name-typo', 'misleading', 'placeholder', 'g-agree', 'g-repeat', 'g-a-an', 'g-an-a', 'g-their-is', 'g-there-noun', 'g-its', 'g-lower-start', 'g-no-space', 'g-duplicate', 'g-brackets', 'bad-date', 'age-dob']);
const GEMINI_BASE = (window.APAI_CONFIG && window.APAI_CONFIG.server) ? '/api/gemini' : 'https://generativelanguage.googleapis.com/v1beta';
const geminiKey = () => String(state.settings.aiKey || '').replace(/[^\x21-\x7e]/g, '');
const CLAUDE_BASE = (window.APAI_CONFIG && window.APAI_CONFIG.server) ? '/api/claude' : 'https://api.anthropic.com/v1';
const claudeKey = () => String(state.settings.claudeKey || '').replace(/[^\x21-\x7e]/g, '');
const claudeOn = () => state.settings.aiProvider === 'claude';
const claudeHeaders = k => ({ 'x-api-key': k, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'content-type': 'application/json' });
function isLocalUrl(u) { try { const h = new URL(u).hostname.replace(/^\[|\]$/g, ''); return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.localhost'); } catch { return false; } }
const localProv = () => state.settings.aiProvider === 'ollama' || state.settings.aiProvider === 'openai';
const localReady = () => localProv() && isLocalUrl(state.settings.aiUrl || '') && !!(state.settings.aiModel || '').trim();
const localName = () => state.settings.aiProvider === 'ollama' ? 'Ollama' : 'local AI server';
const geminiReady = () => localProv() ? localReady() : (state.settings.aiProvider === 'gemini' ? !!(state.settings.aiKey || '').trim() : state.settings.aiProvider === 'claude' ? !!claudeKey() : false) && !!state.settings.aiConsent;
const aiVendor = () => 'the external AI provider';
async function claudeErr(r) {
  let m = ''; try { const j = await r.json(); m = (j.error && (j.error.message || j.error)) || j.message || ''; if (typeof m !== 'string') m = JSON.stringify(m); } catch { /* no body */ }
  if (r.status === 401) return `The AI provider rejected the API key. Check it in Rates & settings. ${m}`.trim();
  if (r.status === 400 && /credit balance|billing/i.test(m)) return `The AI provider says the account has no credit left. Add credit or check billing on the account. ${m}`.trim();
  if (r.status === 403) return `The AI provider refused the request (403). ${m || 'The key may lack access to this model'}`;
  if (r.status === 404 || (r.status === 400 && /model/i.test(m))) return `The AI provider does not know that model. Check the model name in Rates & settings. ${m}`.trim();
  if (r.status === 413) return 'The request was too large for the AI provider. Choose a smaller context size in Rates & settings.';
  if (r.status === 429) return `The AI provider's rate limit was reached. ${m || 'Wait a minute and try again'}`.trim();
  if (r.status === 529) return 'The AI provider is overloaded at the moment. Try again in a minute.';
  return `The AI provider returned ${r.status}${m ? ': ' + m : ''}`;
}
const geminiWait = (ms, signal) => new Promise(res => { const t = setTimeout(res, ms); if (signal) signal.addEventListener('abort', () => { clearTimeout(t); res(); }, { once: true }); });
async function geminiErr(r) {
  let m = ''; try { const j = await r.json(); m = (j.error && j.error.message) || ''; } catch { /* no body */ }
  if (r.status === 400 && /api key/i.test(m)) return 'The AI provider rejected the API key. Check it in Rates & settings';
  if (r.status === 401 || r.status === 403) return `The AI provider refused the request (${r.status}). ${m || 'Check the API key and that the API is enabled for it'}`;
  if (r.status === 404) return `The AI provider does not know that model. Check the model name in Rates & settings. ${m}`.trim();
  if (r.status === 429) {
    const kind = /per\s*day|PerDay|daily/i.test(m) ? 'daily request allowance' : /token/i.test(m) ? 'tokens-per-minute allowance' : /per\s*minute|PerMinute/i.test(m) ? 'requests-per-minute allowance' : 'rate limit or quota';
    const wait = (m.match(/retry (?:in|after) ([\d.]+)s/i) || [])[1];
    return `The AI provider's ${kind} was reached${wait ? ` (it asks you to wait ${Math.ceil(wait)}s)` : ''}. Wait a minute, lower the allowances in Rates & settings, switch to Local AI (Ollama), or use a paid key (free keys are tightly limited).${m ? ' Provider said: ' + m.slice(0, 400) : ''}`;
  }
  return `The AI provider returned ${r.status}${m ? ': ' + m : ''}`;
}
/* ---------- v98: model lists. Loaded when Settings opens or a key is pasted, cached per provider, shown in a real dropdown (never filtered by the text already in the box) ---------- */
const MODELUI = (() => {
  const KEY = 'apa:modelLists', FRESH = 6 * 3600 * 1000, PROVS = ['gemini', 'claude', 'ollama', 'openai'];
  const FALLBACK = { gemini: ['gemini-3.8-flash'], claude: CLAUDE_MODELS.all, ollama: [], openai: [] };
  let cache = {}; try { cache = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { cache = {}; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* storage full: the list is kept for this session */ } };
  const prov = () => { const p = ($('#aiProvider') || {}).value; return PROVS.includes(p) ? p : null; };
  const ver = n => { const m = String(n).match(/(\d+(?:[.-]\d+)*)/); return m ? parseFloat(m[1].replace(/-/g, '.')) || 0 : 0; };
  const sortIds = ids => Array.from(new Set(ids)).sort((a, b) => ver(b) - ver(a) || a.localeCompare(b));
  const mine = (p, n) => p === 'claude' ? /^claude/i.test(n) : p === 'gemini' ? /^gemini/i.test(n) : !!n;
  const setStatus = (t, bad) => { const el = $('#aiModelsStatus'); if (el) { el.textContent = t || ''; el.classList.toggle('bad', !!bad); } };
  function list(p) {
    const c = cache[p], base = c && c.ids && c.ids.length ? c.ids : (FALLBACK[p] || []);
    const saved = ['aiModel', 'aiDraftModel', 'aiCriticModel'].map(k => String(($('#' + k) || {}).value || state.settings[k] || '').trim()).filter(n => n && mine(p, n));
    return Array.from(new Set([...base, ...saved]));
  }
  function set(p, ids) { const s = sortIds(ids); if (s.length) { cache[p] = { ids: s, at: Date.now() }; save(); setStatus(`${s.length} models loaded from the provider. Click the arrow to choose one.`); } return s; }
  async function fetchList(p) {
    const s = state.settings;
    if (p === 'gemini') {
      const key = String($('#aiKey').value || s.aiKey || '').replace(/[^\x21-\x7e]/g, ''); if (!key) throw new Error('add your Provider A key');
      const r = await fetch(`${GEMINI_BASE}/models?pageSize=200&key=${encodeURIComponent(key)}`); if (!r.ok) throw new Error(await geminiErr(r));
      const j = await r.json(); return (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, '')).filter(n => /^gemini/.test(n));
    }
    if (p === 'claude') {
      const key = String($('#claudeKey').value || s.claudeKey || '').replace(/[^\x21-\x7e]/g, ''); if (!key) throw new Error('add your Provider B key');
      const r = await fetch(`${CLAUDE_BASE}/models?limit=100`, { headers: claudeHeaders(key) }); if (!r.ok) throw new Error(await claudeErr(r));
      const j = await r.json(); return (j.data || []).map(m => m.id).filter(n => /^claude/i.test(n));
    }
    const base = String($('#aiUrl').value || s.aiUrl || '').replace(/\/+$/, ''); if (!isLocalUrl(base)) throw new Error('enter a localhost address first');
    if (p === 'ollama') { const r = await fetch(base + '/api/tags'); if (!r.ok) throw new Error('the local server answered ' + r.status); const j = await r.json(); return (j.models || []).map(m => m.name); }
    const r = await fetch(base + '/v1/models'); if (!r.ok) throw new Error('the local server answered ' + r.status); const j = await r.json(); return (j.data || []).map(m => m.id);
  }
  let busy = false;
  async function refresh(p) {
    if (busy) return; busy = true; setStatus('Loading the model list…');
    try { const ids = await fetchList(p); if (!ids.length) throw new Error('the provider returned no usable models'); set(p, ids); }
    catch (e) { const n = list(p).length; setStatus(`Could not load the live list (${e.name === 'TypeError' ? 'no connection to the provider' : e.message}). ${n ? 'Showing the built-in list. You can also type a model name.' : 'Type a model name.'}`, true); }
    finally { busy = false; }
  }
  function auto(force) {
    const p = prov(); if (!p) { setStatus(''); return; }
    const c = cache[p];
    if (!force && c && c.ids && c.ids.length && Date.now() - c.at < FRESH) { setStatus(`${c.ids.length} models available (loaded ${new Date(c.at).toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit' })}). Click the arrow to choose one.`); return; }
    const hasKey = p === 'gemini' ? !!String($('#aiKey').value || state.settings.aiKey || '').trim() : p === 'claude' ? !!String($('#claudeKey').value || state.settings.claudeKey || '').trim() : isLocalUrl(String($('#aiUrl').value || state.settings.aiUrl || ''));
    if (!hasKey) { setStatus(`Add your ${p === 'gemini' ? 'Provider A' : p === 'claude' ? 'Provider B' : 'local server'} ${p === 'gemini' || p === 'claude' ? 'key' : 'address'} to load the full list. Showing the built-in list; you can also type a model name.`); return; }
    return refresh(p);
  }
  // the dropdown panel
  const close = () => { document.querySelectorAll('.combo-list').forEach(l => { l.hidden = true; }); document.querySelectorAll('.combo input').forEach(i => i.setAttribute('aria-expanded', 'false')); };
  function open(combo, filter) {
    const inp = combo.querySelector('input'), box = combo.querySelector('.combo-list'), p = prov();
    close(); if (!p) return;
    const cur = inp.value.trim(), all = list(p), q = String(filter || '').toLowerCase();
    let ids = q ? all.filter(m => m.toLowerCase().includes(q)) : all; if (q && !ids.length) ids = all;
    const items = (inp.id === 'aiModel' ? [] : ['']).concat(ids);
    box.innerHTML = items.length ? items.map(m => `<div role="option" class="combo-opt${m === cur ? ' on' : ''}" data-v="${esc(m)}">${m ? esc(m) : '<i>Default for this provider</i>'}</div>`).join('') : '<div class="combo-empty">No models listed yet. Type a model name.</div>';
    box.hidden = false; inp.setAttribute('aria-expanded', 'true');
    const on = box.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function pick(opt) {
    const combo = opt.closest('.combo'), inp = combo.querySelector('input'); inp.value = opt.dataset.v;
    inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); close(); inp.focus();
  }
  document.addEventListener('mousedown', e => {
    const b = e.target.closest && e.target.closest('.combo-btn'), o = e.target.closest && e.target.closest('.combo-opt');
    if (o) { e.preventDefault(); pick(o); return; }
    if (b) { e.preventDefault(); const c = b.closest('.combo'), l = c.querySelector('.combo-list'); if (l.hidden) open(c); else close(); return; }
    if (!(e.target.closest && e.target.closest('.combo'))) close();
  });
  document.addEventListener('focusin', e => { const i = e.target; if (i && i.matches && i.matches('.combo input')) open(i.closest('.combo')); });
  document.addEventListener('input', e => {
    const i = e.target; if (!i || !i.matches) return;
    if (i.matches('.combo input') && e.isTrusted) open(i.closest('.combo'), i.value);
    if (i.matches('#aiKey, #claudeKey, #aiUrl')) { clearTimeout(auto.t); const v = String(i.value || '').trim(); if (i.id === 'aiUrl' ? isLocalUrl(v) : v.length > 20) auto.t = setTimeout(() => auto(true), 800); }
  });
  document.addEventListener('keydown', e => {
    const i = e.target; if (!i || !i.matches || !i.matches('.combo input')) return;
    const combo = i.closest('.combo'), box = combo.querySelector('.combo-list');
    if (e.key === 'Escape') { close(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (box.hidden) open(combo);
      const opts = Array.from(box.querySelectorAll('.combo-opt')); if (!opts.length) return;
      let k = opts.findIndex(o => o.classList.contains('hi')); opts.forEach(o => o.classList.remove('hi'));
      k = e.key === 'ArrowDown' ? Math.min(opts.length - 1, k + 1) : Math.max(0, k - 1); opts[k].classList.add('hi'); opts[k].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && !box.hidden) { const h = box.querySelector('.combo-opt.hi'); if (h) { e.preventDefault(); pick(h); } else close(); }
  });
  document.addEventListener('click', e => { if (e.target && e.target.id === 'aiRefreshModels') auto(true); });
  return { list, set, auto, refresh };
})();
/* ---------- Request governor: keeps every AI call inside the allowances of a free key ---------- */
// Spaces requests evenly to the per-minute limit, keeps a rolling input-token window, and counts requests per
// provider day (quotas reset at midnight US Pacific time) so a review pauses before the daily allowance is gone.
const GOV = { times: [], toks: [], day: '', count: 0 };
const govDay = () => new Date(Date.now() - 8 * 3600000).toISOString().slice(0, 10);
function govLoad() { const d = govDay(); if (GOV.day === d) return; const r = store.get('apa:aiUsage') || {}; GOV.day = d; GOV.count = r.day === d ? (+r.count || 0) : 0; }
function govSave() { store.set('apa:aiUsage', { day: GOV.day, count: GOV.count }); }
const govLimits = () => ({ rpm: Math.max(1, +state.settings.aiRpm || 5), rpd: Math.max(0, +state.settings.aiRpd || 0), tpm: Math.max(0, +state.settings.aiTpm || 0) });
function govLeft() { if (localProv() || claudeOn()) return Infinity; govLoad(); const L = govLimits(); return L.rpd ? Math.max(0, L.rpd - GOV.count) : Infinity; }
const aiLabel = () => localProv() ? 'Local AI' : 'External AI';
const govResetText = () => 'it resets at midnight US Pacific time (about 7 pm AEST / 6 pm AEST during daylight saving)';
function govQuotaError(msg) { const e = new Error(msg); e.quota = true; return e; }
async function govWait(tokens, signal, onWait) {
  govLoad(); const L = govLimits();
  if (L.rpd && GOV.count >= L.rpd) throw govQuotaError(`today's request allowance (${L.rpd}) set in Rates & settings is used up; ${govResetText()}. Raise the allowance there if your key allows more, or switch the provider to Local AI (Ollama) to continue without limits`);
  for (;;) {
    const now = Date.now();
    GOV.times = GOV.times.filter(t => now - t < 60000); GOV.toks = GOV.toks.filter(x => now - x.t < 60000);
    const used = GOV.toks.reduce((a, x) => a + x.n, 0), gap = Math.ceil(60000 / L.rpm);
    let wait = 0;
    if (GOV.times.length >= L.rpm) wait = Math.max(wait, 60000 - (now - GOV.times[0]) + 500);
    if (GOV.times.length) wait = Math.max(wait, gap - (now - GOV.times[GOV.times.length - 1]));        // even spacing: no bursts
    if (L.tpm && GOV.toks.length && used + tokens > L.tpm) wait = Math.max(wait, 60000 - (now - GOV.toks[0].t) + 500);
    if (wait <= 0) break;
    if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (onWait) onWait(wait);
    await geminiWait(Math.min(wait, 5000), signal);
  }
  const t = Date.now(); GOV.times.push(t); GOV.toks.push({ t, n: tokens }); GOV.count++; govSave(); renderPrivacy();
}
const estTokens = (...txt) => Math.ceil(txt.join('').length / 3.5) + 256;
// Streams the reply so slow (CPU-only) machines don't hit a timeout while the model is still working.
// Gives up only if the overall time limit passes, or the model goes silent for 2 minutes after it starts answering.
// AI health shown as a dot on the header pill: green after a successful AI call, red and blinking after a failure, with the reason on hover
const AIST = { state: 'idle', msg: '', at: 0 };
function aiMark(ok, msg) { AIST.state = ok ? 'ok' : 'err'; AIST.msg = msg || ''; AIST.at = Date.now(); aiDot(); }
function aiDot() {
  const bb = document.getElementById('bbBadge'); if (!bb) return;
  let d = bb.querySelector('.aidot'); if (!d) { d = document.createElement('span'); d.className = 'aidot'; bb.insertBefore(d, bb.firstChild); }
  d.className = 'aidot ' + AIST.state;
  const t = AIST.state === 'ok' ? `AI is working. Last successful request at ${new Date(AIST.at).toLocaleTimeString('en-AU')}.` : AIST.state === 'err' ? `AI problem: ${AIST.msg}` : '';
  d.title = t; if (t) bb.title = (bb.title || '').split(' | ')[0] + ' | ' + t;
  let c = document.getElementById('aiErrChip');
  if (!c) { c = document.createElement('button'); c.type = 'button'; c.id = 'aiErrChip'; c.className = 'aierr'; c.addEventListener('click', aiGoSettings); bb.parentNode.insertBefore(c, bb); }
  d.onclick = AIST.state === 'err' ? aiGoSettings : null; d.style.cursor = AIST.state === 'err' ? 'pointer' : '';
  if (AIST.state === 'err') {
    c.textContent = `${localProv() ? 'Local AI' : 'External AI'} error`; c.title = `${AIST.msg} Click to choose the AI provider in Rates & settings.`;
    if (AIST.shown !== AIST.at) {   // flash once per new failure, not every time the header redraws
      AIST.shown = AIST.at; clearTimeout(aiDot.t); c.style.display = 'inline-flex'; c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash');
      aiDot.t = setTimeout(() => { c.style.display = 'none'; AIST.hidden = AIST.at; }, 20000);   // the red dot stays; the card fades after 20 seconds
    } else c.style.display = AIST.hidden === AIST.at ? 'none' : 'inline-flex';
  } else { clearTimeout(aiDot.t); c.style.display = 'none'; }
}
function aiGoSettings() {
  if (typeof V70 !== 'undefined') V70.go('rates');
  setTimeout(() => { const el = document.getElementById('aiProvider'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); el.classList.add('hl'); setTimeout(() => el.classList.remove('hl'), 3000); } }, 350);
}
function aiNotReadyReason() {
  const s = state.settings, p = s.aiProvider || 'off';
  if (p === 'off' || !p) return 'AI is switched off. Choose an External AI or Local AI provider in Rates & settings.';
  if (localProv()) return !isLocalUrl(s.aiUrl || '') ? 'Local AI needs a localhost address (Rates & settings).' : !(s.aiModel || '').trim() ? 'Choose a model for Local AI in Rates & settings.' : 'Local AI is not ready. Check that the server is running (Rates & settings, Test connection).';
  if (!(p === 'claude' ? claudeKey() : (s.aiKey || '').trim())) return 'Add the External AI key in Rates & settings.';
  if (!s.aiConsent) return 'Confirm in Rates & settings that you may send this material to the External AI provider.';
  return 'AI is not ready.';
}
function jsonUsable(t) { t = String(t || ''); const a = t.search(/[{[]/); if (a < 0) return false; const close = t[a] === '{' ? '}' : ']', b = t.lastIndexOf(close); if (b < a) return false; try { JSON.parse(t.slice(a, b + 1)); return true; } catch (e) { return false; } }
async function aiComplete(system, user, opts = {}) {
  if (AIST.state === 'err') { AIST.state = 'idle'; AIST.msg = ''; aiDot(); }   // a stale error is cleared when a new request starts; a new failure marks it again
  try {
    let r = await aiComplete0(system, user, opts);
    // Provider B has no JSON mode: a reply that does not parse is asked for again once, so every step gets usable JSON
    if (claudeOn() && opts.json !== false && !jsonUsable(r) && !(opts.signal && opts.signal.aborted)) r = await aiComplete0(system, user + '\n\nYour previous reply was not valid, complete JSON. Reply again with the complete JSON only: no commentary and no code fences.', opts);
    aiMark(true); return r;
  }
  catch (e) { if (!e.stopped && !(e && e.name === 'AbortError')) { const m = String(e && e.message || e); aiMark(false, /failed to fetch|networkerror|load failed/i.test(m) ? `${m}. ${localProv() ? 'Is the local AI server running at ' + (state.settings.aiUrl || 'the address in Rates & settings') + '?' : 'Check the internet connection and the key in Rates & settings.'}` : m); } throw e; }
}
async function aiComplete0(system, user, opts = {}) {
  const s = state.settings;
  const isClaude = s.aiProvider === 'claude', isLocal = localProv(), isOllama = s.aiProvider === 'ollama';
  if (s.aiProvider !== 'gemini' && !isClaude && !isLocal) throw new Error('AI is switched off. Choose an External AI or Local AI provider in Rates & settings');
  if (isLocal && !isLocalUrl(s.aiUrl || '')) throw new Error('only a localhost AI server is allowed for Local AI, so client data never leaves this computer (Rates & settings)');
  if (isLocal && !(s.aiModel || '').trim()) throw new Error(`choose a model for ${localName()} in Rates & settings (Test connection lists the installed models)`);
  if (!isLocal && !(isClaude ? claudeKey() : (s.aiKey || '').trim())) throw new Error(`add your ${isClaude ? 'Provider B' : 'Provider A'} API key in Rates & settings`);
  if (!isLocal && !s.aiConsent) throw new Error('confirm in Rates & settings that you are authorised to send this material to the external AI provider');
  const ctl = new AbortController(), t0 = Date.now();
  const limitMs = Math.max(1, +s.aiMinutes || 10) * 60000;
  let reason = '', chars = 0, lastData = 0;
  const watchdog = setInterval(() => {
    const now = Date.now();
    if (opts.onTick) opts.onTick({ secs: Math.round((now - t0) / 1000), chars, writing: chars > 0 });
    if (AI.prog) { AI.prog.phase = { chars, writing: chars > 0 }; updateProgUI(); }
    if (!chars && now - t0 > limitMs) { reason = `no answer within ${Math.round(limitMs / 60000)} minute${Math.round(limitMs / 60000) === 1 ? '' : 's'}`; ctl.abort(); }
    else if (chars && now - t0 > limitMs * 3) { reason = `the answer was still being written after ${Math.round(limitMs * 3 / 60000)} minutes`; ctl.abort(); }
    else if (lastData && now - lastData > 120000) { reason = 'the model stopped responding for 2 minutes'; ctl.abort(); }
  }, 1000);
  if (opts.signal) {
    if (opts.signal.aborted) { clearInterval(watchdog); const e = new Error('stopped by you'); e.stopped = true; throw e; }
    opts.signal.addEventListener('abort', () => { reason = 'stopped'; ctl.abort(); }, { once: true });
  }
  const okName = n => isLocal ? !!(n || '').trim() : isClaude ? /^claude/i.test(n || '') : /^gemini/i.test(n || '');
  const model = String(okName(opts.model) ? opts.model : okName(s.aiModel) ? s.aiModel : (isClaude ? CLAUDE_MODELS.fast : 'gemini-3.8-flash')).trim().replace(/^models\//, '');
  if (isLocal) { // Local AI: no request allowances, streamed from the server on this computer
    const base = String(s.aiUrl).replace(/\/+$/, '');
    const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
    let lout = '';
    try {
      const r = await fetch(base + (isOllama ? '/api/chat' : '/v1/chat/completions'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
        body: JSON.stringify(isOllama ? { model, stream: true, think: false, keep_alive: '30m', ...(opts.json === false ? {} : { format: 'json' }), options: { temperature: opts.temperature ?? 0, num_ctx: opts.ctx || +s.aiCtx || 8192, ...(opts.maxTokens ? { num_predict: opts.maxTokens } : {}) }, messages }
          : { model, temperature: opts.temperature ?? 0, stream: true, ...(opts.json === false ? {} : { response_format: { type: 'json_object' } }), ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}), messages }) });
      if (!r.ok) { let m = ''; try { const j = await r.json(); m = (j.error && (j.error.message || j.error)) || ''; if (typeof m !== 'string') m = JSON.stringify(m); } catch { /* no body */ } throw new Error(`${localName()} returned ${r.status}${r.status === 404 ? ` (is the model "${model}" installed? Ollama: ollama pull ${model})` : ''}${m ? ': ' + m : ''}`); }
      const reader = r.body.getReader(), dec = new TextDecoder();
      let buf = '';
      const take = line => {
        line = line.trim(); if (!line) return;
        if (!isOllama) { if (!line.startsWith('data:')) return; line = line.slice(5).trim(); if (line === '[DONE]') return; }
        let j; try { j = JSON.parse(line); } catch { return; }
        if (j.error) throw new Error(`${localName()} reported: ${typeof j.error === 'string' ? j.error : (j.error.message || JSON.stringify(j.error))}`);
        const piece = isOllama ? (j.message && j.message.content) || '' : ((j.choices && j.choices[0] && (j.choices[0].delta || j.choices[0].message)) || {}).content || '';
        lout += piece; chars = lout.length;
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        lastData = Date.now();
        buf += dec.decode(value, { stream: true });
        const parts = buf.split('\n'); buf = parts.pop();
        parts.forEach(take);
      }
      take(buf);
      return lout;
    } catch (err) {
      if (err.name === 'TypeError') throw new Error(`could not reach ${base}. Check the server is running and allows this page (Ollama: set OLLAMA_ORIGINS=*; LM Studio: turn on CORS)`);
      if (err.name === 'AbortError' && reason === 'stopped') { const e = new Error('stopped by you'); e.stopped = true; e.partial = lout; throw e; }
      if (err.name === 'AbortError') { const e = new Error(`${localName()} took too long (${reason || 'timed out'}). Try a smaller model, a smaller context size or a longer time limit in Rates & settings`); e.partial = lout; throw e; }
      throw err;
    } finally { clearInterval(watchdog); }
  }
  // Provider B (Claude Messages API): system prompt is a top-level field, max_tokens is required, the reply streams as server-sent events
  const claudeBody = () => ({ model, stream: true, max_tokens: opts.maxTokens ? Math.min(64000, opts.maxTokens + 4096) : 16000, system, messages: [{ role: 'user', content: user }], ...(AI.noTemperature ? {} : { temperature: opts.temperature ?? 0 }) });
  // Some Gemini models reject a separate system/developer instruction ("Developer instruction is not enabled for this model").
  // When that happens the instructions are folded into the user message and the request is sent again. The choice is remembered for the session.
  const foldSystem = () => ({ contents: [{ role: 'user', parts: [{ text: `${system}\n\n---\n\n${user}` }] }] });
  const geminiBody = () => ({ ...(AI.noSystemInstruction ? foldSystem() : { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }] }),
    generationConfig: { temperature: opts.temperature ?? 0, ...(opts.json === false || AI.noJsonMime ? {} : { responseMimeType: 'application/json' }), ...(opts.maxTokens ? { maxOutputTokens: opts.maxTokens + 8192 } : {}) } });
  let out = '', finish = '';
  try {
    let r;
    if (!isClaude) await govWait(estTokens(system, user), ctl.signal, ms => { const t = { secs: Math.round((Date.now() - t0) / 1000), chars: 0, writing: false, waiting: Math.ceil(ms / 1000) }; if (opts.onTick) opts.onTick(t); if (AI.prog) { AI.prog.phase = t; updateProgUI(); } });
    for (let attempt = 0; ; attempt++) {
      r = await fetch(isClaude ? `${CLAUDE_BASE}/messages` : `${GEMINI_BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(geminiKey())}`, { method: 'POST', signal: ctl.signal,
        headers: isClaude ? claudeHeaders(claudeKey()) : { 'Content-Type': 'application/json' }, body: JSON.stringify(isClaude ? claudeBody() : geminiBody()) });
      if (r.ok) break;
      if (isClaude && r.status === 400 && attempt < 2) { const m = await r.clone().text().catch(() => ''); if (!AI.noTemperature && /temperature/i.test(m)) { AI.noTemperature = true; continue; } }
      if (!isClaude && r.status === 400 && attempt < 3) {
        const m = await r.clone().text().catch(() => '');
        if (!AI.noSystemInstruction && /(developer|system)[_ ]?instruction/i.test(m)) { AI.noSystemInstruction = true; continue; }
        if (!AI.noJsonMime && /response_?mime_?type|json mode|responseMimeType/i.test(m)) { AI.noJsonMime = true; continue; }
      }
      if (isClaude && (r.status === 429 || r.status === 529 || r.status >= 500) && attempt < 4) { const ra = Math.min(60, +r.headers.get('retry-after') || 0); await geminiWait(Math.max(ra * 1000, 4000 * (attempt + 1)), ctl.signal); if (ctl.signal.aborted) throw new DOMException('Aborted', 'AbortError'); continue; }
      if (r.status === 429) {
        const m = await r.clone().text().catch(() => '');
        if (/per\s*day|PerDay|daily|RequestsPerDay/i.test(m)) { const L = govLimits(); if (L.rpd) { GOV.count = Math.max(GOV.count, L.rpd); govSave(); renderPrivacy(); } throw govQuotaError(`the provider says the daily request allowance for this model is used up; ${govResetText()}. Choose another model or switch to Local AI (Ollama) in Rates & settings, or resume after the reset`); }
        if (attempt < 3) { await govWait(0, ctl.signal); await geminiWait(15000 * (attempt + 1), ctl.signal); if (ctl.signal.aborted) throw new DOMException('Aborted', 'AbortError'); continue; }
      }
      if (r.status >= 500 && attempt < 3) { await geminiWait(4000 * 2 ** attempt, ctl.signal); if (ctl.signal.aborted) throw new DOMException('Aborted', 'AbortError'); continue; }
      throw new Error(await (isClaude ? claudeErr : geminiErr)(r));
    }
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = '';
    const take = line => {
      line = line.trim(); if (!line || !line.startsWith('data:')) return; line = line.slice(5).trim(); if (line === '[DONE]') return;
      let j; try { j = JSON.parse(line); } catch { return; }
      if (j.error) throw new Error(`The AI provider reported: ${j.error.message || (typeof j.error === 'string' ? j.error : JSON.stringify(j.error))}`);
      if (isClaude) {
        if (j.type === 'content_block_delta' && j.delta && j.delta.type === 'text_delta' && typeof j.delta.text === 'string') out += j.delta.text;
        else if (j.type === 'message_delta' && j.delta && j.delta.stop_reason) finish = /^(?:end_turn|stop_sequence)$/.test(j.delta.stop_reason) ? 'STOP' : j.delta.stop_reason === 'max_tokens' ? 'MAX_TOKENS' : j.delta.stop_reason;
        chars = out.length; return;
      }
      if (j.promptFeedback && j.promptFeedback.blockReason) throw new Error(`The AI provider blocked the request (${j.promptFeedback.blockReason})`);
      const c = j.candidates && j.candidates[0]; if (!c) return;
      if (c.finishReason) finish = c.finishReason;
      for (const p of (c.content && c.content.parts) || []) if (typeof p.text === 'string' && !p.thought) out += p.text;
      chars = out.length;
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      lastData = Date.now();
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n'); buf = parts.pop();
      parts.forEach(take);
    }
    take(buf);
    if (!out.trim() && finish && finish !== 'STOP') throw new Error(`The AI provider returned no text (${finish})`);
    return out;
  } catch (err) {
    if (err.name === 'TypeError') throw new Error(`could not reach the AI provider (${err.message}). Check the internet connection, that a VPN, proxy, firewall or ad blocker is not blocking ${isClaude ? 'api.anthropic.com' : 'generativelanguage.googleapis.com'}, and that the key has no stray characters`);
    if (err.name === 'AbortError' && reason === 'stopped') { const e = new Error('stopped by you'); e.stopped = true; e.partial = out; throw e; }
    if (err.name === 'AbortError') { const e = new Error(`The AI took too long (${reason || 'timed out'}). Try a faster model or a longer time limit in Rates & settings`); e.partial = out; throw e; }
    throw err;
  } finally { clearInterval(watchdog); }
}
// How much text to send per request, scaled to the context size (roughly 3 characters per token, leaving room for the prompt and the answer)
// Writing tasks (strategy review, discussion, drafting, summaries) can use a stronger model and a larger context than fast extraction
const writeOpts = () => ({ model: state.settings.aiDraftModel || (claudeOn() ? CLAUDE_MODELS.reason : undefined), ctx: +state.settings.aiDraftCtx || 8192 });
function aiBudget(ctxIn) { const ctx = ctxIn || +state.settings.aiCtx || 8192; return { doc: Math.max(5000, (ctx - 2500) * 3), ref: ctx <= 4096 ? 1500 : ctx <= 8192 ? 3500 : 6000, section: ctx <= 4096 ? 1800 : 3500 }; }
const tickText = (label, t) => `${label}: ${t.waiting ? `waiting ${fmtDur(t.waiting * 1000)} to stay inside the request allowance` : t.writing ? `writing the answer (${t.chars} characters)` : 'reading'}… ${fmtDur(t.secs * 1000)}`;
function parseAiJson(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}'), a2 = t.indexOf('['), b2 = t.lastIndexOf(']');
  let j = null;
  try { j = JSON.parse(t.slice(a, b + 1)); } catch { try { j = JSON.parse(t.slice(a2, b2 + 1)); } catch { return []; } }
  return Array.isArray(j) ? j : (j.results || j.items || []);
}
const AI_SYSTEM = `You check automated findings from an Australian financial advice (SOA/ROA) compliance tool. The tool uses pattern matching, so many findings are false positives.
For each item of type "finding": answer "real" if the document text really contains that error, "false_positive" if it does not, or "unsure".
Allocation tables: rows such as "Growth total", "Defensive total", "Total" or "Subtotal" are totals, not holdings. A portfolio is correct if its holdings (excluding totals) add to 100% within rounding. Separate portfolios (e.g. existing vs proposed, or one per client) are each checked on their own.
Grammar: judge the whole sentence; for example "the managers in your portfolio are" is correct because the subject is "managers".
Repeated paragraphs for each joint client are normal.
Source conflicts (two documents give different values for the same fact): answer "real" only if every passage refers to the same person AND the same concept (for example both are that person's current date of birth, or both are the age they intend to retire). Answer "false_positive" if a passage is about a different person, a projected age, an illustrative quote figure, or a different concept, and say which in the reason. If one document appears to hold a typo (a transposed day and month, a US-format date), answer "real" and say which one.
Projection and registry findings: answer "real" only if the quoted figures describe the same item.
For each item of type "word": answer "misspelled" (and give "correction") only if it is a genuine misspelling of an English word; answer "ok" for names, fund or product names, places, Latin terms, abbreviations and industry jargon.
CURRENT RATES and REFERENCE PASSAGES, when provided, are more up to date than your training: use them instead of your own knowledge and cite them like [R1] in the reason.
Reply with JSON only, no other text: {"results":[{"id":"...","verdict":"...","reason":"under 15 words","correction":""}]}`;
['src-conflict', 'src-dob', 'src-age', 'src-retire', 'src-instruction', 'figure-registry', 'projection-mismatch', 'strat-gaps', 'adviser-name', 'middle-name', 'foreign-name', 'src-foreign-name', 'rates-change-inside'].forEach(r => AI_RULES.add(r));
// v98: Provider B verifies every finding and must quote the document. A dismissal is accepted only when the quoted passage is really in the text.
const aiSystem = () => claudeOn() ? AI_SYSTEM.replace(/Reply with JSON only[\s\S]*$/, `Items marked "checkedByCode": true are exact checks computed by code (arithmetic, check digits, dates, figure matching, registers). Answer "real" for them unless the context clearly shows the code misread the document. Never answer "false_positive" for them because a figure merely looks plausible.
Every answer must be backed by the document. In "evidence" copy, word for word, the shortest passage (under 25 words) from the item's context, found text or the reference passages that proves your verdict. If no passage supports your verdict, answer "unsure" and leave "evidence" empty.
In "reason" explain your reasoning in one or two plain sentences (under 40 words).
Reply with JSON only, no other text: {"results":[{"id":"...","verdict":"real|false_positive|unsure|misspelled|ok","reason":"...","evidence":"","correction":""}]}`) : AI_SYSTEM;
const normQ = t => String(t == null ? '' : t).toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
const evidenceOk = (ev, hay) => { const e = normQ(ev).replace(/^["'\[\s]+|["'\]\s.]+$/g, ''); return e.length >= 6 && normQ(hay).includes(e); };
function srcPassages(f) {
  // the exact passages behind a source-conflict finding: two or more quotes, each with its document and page, for the AI to adjudicate
  const out = [];
  for (const r of (f.srcRefs || []).slice(0, 5)) { const d = state.sources.find(x => x.name === r.doc); if (!d || !r.line) continue; const ls = d.text.split('\n'); out.push(`[${r.doc}${r.page ? ', page ' + r.page : ''}] ${ls.slice(Math.max(0, r.line - 3), r.line + 1).join(' | ').replace(/\s+/g, ' ').slice(0, 420)}`); }
  return out.join('\n');
}
function aiContext(f, A) {
  const sp = srcPassages(f); if (sp) return sp;
  if (f.group !== undefined && A.groups[f.group]) { const g = A.groups[f.group]; return A.lines.slice(Math.max(0, g.from - 1), Math.min(A.lines.length, g.to + 2)).join('\n').slice(0, 1800); }
  if (!f.loc.line) return '';
  return A.lines.slice(Math.max(0, f.loc.line - 2), f.loc.line + 1).join('\n').slice(0, 900);
}
// Triage: one prompt reviews up to 12 minor findings (language, spelling, repeats) at once, one line of context each, so a reviewer sees the real ones first
async function aiTriage() {
  if (AI.task) return;
  if (!geminiReady()) { fillSettings(); setDlg.showModal(); $('#aiProvider').focus(); return; }
  const A = state.A, list = A.findings.filter(f => f.severity === 'Minor Issue' && AI_RULES.has(f.rule) && !AI.verdicts.has(fKey(f)) && !isDismissed(f));
  if (!list.length) { AI.status = 'No minor findings left to triage.'; render(); return; }
  const signal = aiBegin('review'); let done = 0, dis = 0;
  try {
    for (let k = 0; k < list.length; k += 12) {
      const batch = list.slice(k, k + 12).map((f, j) => ({ id: 't' + j, f, item: { id: 't' + j, type: 'finding', issue: f.issue, found: String(f.found).slice(0, 160), context: (f.loc.line ? A.lines[f.loc.line - 1] || '' : '').replace(/\s+/g, ' ').slice(0, 260) } }));
      AI.status = `Triaging minor findings: ${Math.min(k + 12, list.length)} of ${list.length}…`; render();
      const text = await aiComplete(aiSystem(), `${ratesBlock()}\n\nITEMS:\n${JSON.stringify({ items: batch.map(b => b.item) })}`, { signal });
      for (const r of parseAiJson(text)) { const b = batch.find(x => x.id === String(r.id)); if (!b) continue; const v = { verdict: String(r.verdict || '').toLowerCase().replace(/[\s-]+/g, '_'), reason: String(r.reason || '').slice(0, 160), correction: '' }; AI.verdicts.set(fKey(b.f), v); done++; if (v.verdict === 'false_positive') dis++; }
      runAudit();
    }
    AI.status = `Triaged ${done} minor finding${done === 1 ? '' : 's'}: ${dis} dismissed as false positives, ${done - dis} kept.`;
  } catch (err) { AI.status = `${err.stopped ? 'Stopped' : 'Triage stopped: ' + err.message}. ${done} reviewed so far are kept.`; }
  aiEnd(); runAudit();
}
async function aiReview() {
  if (AI.task === 'review') { aiStop(); return; }
  if (AI.task) return;
  if (!geminiReady()) { fillSettings(); setDlg.showModal(); $('#aiProvider').focus(); return; }
  const A = state.A, all = claudeOn();   // Provider B verifies every finding; the other providers review only the ambiguous ones
  const hi = f => f.severity === 'Critical Breach' || f.severity === 'Major Issue';
  const items = [];
  A.findings.filter(f => (all || AI_RULES.has(f.rule)) && !AI.verdicts.has(fKey(f)) && !(all && isDismissed(f))).slice(0, all ? 100000 : 40)
    .forEach(f => items.push({ id: 'f' + items.length, key: fKey(f), type: 'finding', high: hi(f), issue: f.issue, found: f.found, expected: f.expected, context: aiContext(f, A), ...(all ? { rule: f.rule, severity: f.severity, checkedByCode: !AI_RULES.has(f.rule) } : {}) }));
  A.uncertainWords.filter(u => !AI.words.has(u.word)).slice(0, all ? 300 : 40).forEach(u => items.push({ id: 'w' + items.length, word: u.word, type: 'word', context: u.context }));
  if (!items.length) { AI.status = all ? 'Every finding has already been verified.' : 'Nothing ambiguous left to review.'; render(); return; }
  const signal = aiBegin('review');
  let done = 0, dismissed = 0, confirmed = 0, words = 0, unsure = 0;
  try {
    const BATCH = all ? 8 : (+state.settings.aiCtx || 8192) <= 4096 ? 4 : 10;         // larger batches: fewer requests against a daily allowance
    // Provider B: the serious findings go to the stronger model first, the rest to the fast model
    const groups = all ? [items.filter(x => x.high), items.filter(x => !x.high)] : [items], batches = [];
    groups.forEach((g, gi) => { for (let k = 0; k < g.length; k += BATCH) batches.push({ list: g.slice(k, k + BATCH), strong: all && gi === 0 }); });
    for (const { list: batch, strong } of batches) {
      AI.status = ' ';
      setProg('review', { label: 'Reviewing finding', plural: 'Reviewing findings', done, total: items.length, batch: batch.length, phase: null }); render();
      const ref = libBlock(batch.map(x => [x.issue, x.found, x.word, x.context].filter(Boolean).join(' ')).join(' '), aiBudget().ref);
      const text = await aiComplete(aiSystem(), `${ratesBlock()}\n\n${ref.text ? ref.text + '\n\n' : ''}ITEMS:\n${JSON.stringify({ items: batch.map(({ key, high, ...x }) => x) })}`, { signal, ...(strong && writeOpts().model ? { model: writeOpts().model } : {}) });
      for (const r of parseAiJson(text)) {
        const it = batch.find(x => x.id === String(r.id)); if (!it) continue;
        const v = { verdict: String(r.verdict || '').toLowerCase().replace(/[\s-]+/g, '_'), reason: String(r.reason || '').slice(0, all ? 260 : 160), correction: String(r.correction || '').trim() };
        if (it.type === 'finding' && all) {
          const quoted = evidenceOk(r.evidence, [it.context, it.found, it.expected, it.issue, ref.text].join(' '));
          if (v.verdict === 'false_positive' && (it.checkedByCode || !quoted)) { v.reason = (it.checkedByCode ? 'The AI disagrees, but this is an exact check made by code, so it is kept for a person to look at. ' : 'No quoted passage from the document supports dismissing it, so it is kept. ') + v.reason; v.verdict = 'unsure'; }
          else if (v.verdict === 'real' && !quoted) v.reason += ' (no passage quoted)';
          else if (quoted && r.evidence) v.reason += ` Quoted: "${String(r.evidence).trim().slice(0, 140)}"`;
          v.quote = quoted ? String(r.evidence).trim().slice(0, 200) : '';
        }
        if (it.type === 'finding') { AI.verdicts.set(it.key, v); if (v.verdict === 'false_positive') dismissed++; else if (v.verdict === 'real') confirmed++; else unsure++; }
        else { AI.words.set(it.word, v); if (v.verdict === 'misspelled') words++; }
        done++;
      }
      runAudit();                                     // show each batch's verdicts straight away
    }
    AI.status = all ? `External AI verified ${done} item${done === 1 ? '' : 's'}: ${confirmed} confirmed, ${dismissed} dismissed with a quoted passage, ${unsure} kept for a person to check, ${words} extra misspelling${words === 1 ? '' : 's'} found.`
      : `External AI reviewed ${done} item${done === 1 ? '' : 's'}: ${dismissed} dismissed as false positives, ${confirmed} confirmed, ${words} extra misspelling${words === 1 ? '' : 's'} found.`;
  } catch (err) {
    AI.status = `${err.stopped ? 'Stopped' : `External AI review stopped: ${err.message}`}. ${done} item${done === 1 ? '' : 's'} reviewed so far ${done === 1 ? 'is' : 'are'} kept; click "Continue AI review" to do the rest.`;
  }
  aiEnd();
  runAudit();
}
async function aiTest() {
  try { await aiTest0(); } finally {
    const t = ($('#aiTestOut') || {}).textContent || '';
    if (/^Connected/i.test(t) || /^(?:OK|Works|Success)/i.test(t)) aiMark(true); else if (/^Failed/i.test(t)) aiMark(false, t.replace(/^Failed:\s*/i, ''));
  }
}
async function aiTest0() {
  const out = $('#aiTestOut'), key = $('#aiKey').value.trim();
  out.textContent = 'Testing…';
  try {
    if ($('#aiProvider').value === 'off') { out.textContent = 'Choose a provider first.'; return; }
    if (['ollama', 'openai'].includes($('#aiProvider').value)) {
      const prov = $('#aiProvider').value, url = $('#aiUrl').value.trim().replace(/\/+$/, '');
      if (!isLocalUrl(url)) throw new Error('only localhost addresses are allowed for Local AI');
      const r = await fetch(url + (prov === 'ollama' ? '/api/tags' : '/v1/models'));
      if (!r.ok) throw new Error(`the server returned ${r.status}`);
      const j = await r.json();
      const models = prov === 'ollama' ? (j.models || []).map(m => m.name) : (j.data || []).map(m => m.id);
      MODELUI.set(prov, models);
      if (models.length && !models.includes($('#aiModel').value.trim())) $('#aiModel').value = models.find(m => !/embed/i.test(m)) || models[0];
      if (!models.length) { out.textContent = prov === 'ollama' ? 'Connected, but no models are installed. Run "ollama pull qwen3:4b" and test again.' : 'Connected, but no models are loaded.'; return; }
      if (prov !== 'ollama') { out.textContent = `Connected. Models: ${models.slice(0, 8).join(', ')}. Click Save to keep it.`; return; }
      const model = $('#aiModel').value.trim() || models[0], ctx = +$('#aiCtx').value || 8192;
      out.textContent = `Connected. Measuring the speed of ${model} (loading the model can take a minute the first time)…`;
      const g = await (await fetch(url + '/api/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt: 'List three Australian capital cities, comma separated.', stream: false, keep_alive: '30m', options: { num_predict: 40, num_ctx: Math.min(ctx, 8192), temperature: 0 } }) })).json();
      if (g.error) throw new Error(g.error);
      const tps = g.eval_count && g.eval_duration ? g.eval_count / (g.eval_duration / 1e9) : 0;
      let where = '';
      try { const ps = await (await fetch(url + '/api/ps')).json(); const m = (ps.models || []).find(x => x.name === model || x.model === model) || (ps.models || [])[0];
        if (m && m.size) { const gpu = Math.round(100 * (m.size_vram || 0) / m.size); where = gpu >= 95 ? 'running on the GPU' : gpu <= 5 ? 'running on the CPU only' : `${gpu}% on the GPU, the rest on the CPU`; } } catch { /* older Ollama */ }
      const verdict = tps >= 15 ? 'Fast enough for all features.' : tps >= 6 ? 'Usable. Expect about 1–3 minutes per document or strategy.'
        : 'Slow. Expect several minutes per request. For speed, choose a smaller context size and a smaller model (ollama pull qwen3:1.7b), or raise the time limit. With an NVIDIA graphics card, Ollama uses it automatically once the latest driver is installed.';
      out.textContent = `Connected. ${model}: ${tps ? tps.toFixed(1) + ' tokens per second' : 'speed unknown'}${where ? ', ' + where : ''}. ${verdict} Models installed: ${models.slice(0, 8).join(', ')}. Click Save to keep it.`; return;
    }
    if ($('#aiProvider').value === 'claude') {
      const ck = $('#claudeKey').value.replace(/[^\x21-\x7e]/g, ''); if (!ck) throw new Error('paste your Provider B API key first');
      const CH = claudeHeaders(ck);
      const r0 = await fetch(`${CLAUDE_BASE}/models?limit=100`, { headers: CH }); if (!r0.ok) throw new Error(await claudeErr(r0));
      const j0 = await r0.json(); const ids = MODELUI.set('claude', (j0.data || []).map(m => m.id).filter(n => /^claude/i.test(n)));
      let use0 = ($('#aiModel').value || CLAUDE_MODELS.fast).trim().replace(/^models\//, '');
      if (ids.length && !ids.includes(use0)) { const c = ids.filter(n => /haiku/i.test(n)); use0 = (c.length ? c : ids)[0]; $('#aiModel').value = use0; }
      const rm = ($('#aiDraftModel').value || CLAUDE_MODELS.reason).trim(), note = ids.length && !ids.includes(rm) ? ` Note: the reasoning model "${rm}" is not available to this key; choose another in the reasoning model list.` : '';
      const t1 = Date.now();
      const g0 = await fetch(`${CLAUDE_BASE}/messages`, { method: 'POST', headers: CH, body: JSON.stringify({ model: use0, max_tokens: 64, messages: [{ role: 'user', content: 'List three Australian capital cities, comma separated.' }] }) });
      if (!g0.ok) throw new Error(await claudeErr(g0));
      out.textContent = `Connected. ${use0} answered in ${((Date.now() - t1) / 1000).toFixed(1)} seconds. Models available to this key: ${ids.slice(0, 12).join(', ')}.${note} Click Save to keep it.`; return;
    }
    if (!key) throw new Error('paste your Provider A API key first');
    const H = {}, K = '&key=' + encodeURIComponent(key.replace(/[^\x21-\x7e]/g, ''));
    const r = await fetch(`${GEMINI_BASE}/models?pageSize=200${K}`, { headers: H });
    if (!r.ok) throw new Error(await geminiErr(r));
    const j = await r.json();
    const models = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, '')).filter(n => /^gemini/.test(n));
    MODELUI.set('gemini', models);
    const model = ($('#aiModel').value || 'gemini-3.8-flash').trim().replace(/^models\//, '');
    let use = model;
    if (models.length && !models.includes(use)) {
      const ver = n => (n.match(/(\d+(?:\.\d+)?)/) || [0, 0])[1] * 1;
      const flash = models.filter(n => /flash/.test(n) && !/lite|image|live|tts|preview|exp|thinking|audio/.test(n)).sort((a, b) => ver(b) - ver(a));
      if (!flash.length) { out.textContent = `Key accepted, but "${model}" is not available to it. Models you can use: ${models.slice(0, 12).join(', ')}.`; return; }
      use = flash[0]; $('#aiModel').value = use;
    }
    const t0 = Date.now();
    const g = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(use)}:generateContent?${K.slice(1)}`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'List three Australian capital cities, comma separated.' }] }], generationConfig: { temperature: 0 } }) });
    if (!g.ok) throw new Error(await geminiErr(g));
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    out.textContent = `Connected. ${use}${use !== model ? ` (chosen because "${model}" is not available to your key; click Save to keep it)` : ''} answered in ${secs} seconds. Models available to this key: ${models.slice(0, 12).join(', ')}.`;
  } catch (err) { out.textContent = `Failed: ${err.name === 'TypeError' ? (['ollama', 'openai'].includes($('#aiProvider').value) ? 'could not reach the local server (is it running, and does it allow this page? Ollama: set OLLAMA_ORIGINS=*; LM Studio: turn on CORS)' : 'could not reach the AI provider (' + err.message + '). A VPN, proxy, firewall or ad blocker may be blocking generativelanguage.googleapis.com') : err.message}`; }
}
