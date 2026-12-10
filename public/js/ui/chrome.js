/* APAI | js/ui/chrome.js
 * Owns: Page chrome: theme, header, drag and drop, settings dialog, licensee pack and printed report.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Light / dark mode ---------- */
function setTheme(t, save) {
  document.documentElement.setAttribute('data-theme', t);
  const b = $('#themeToggle'); if (b) { b.setAttribute('aria-checked', String(t === 'dark')); b.title = `Switch to ${t === 'light' ? 'dark' : 'light'} mode`; }
  if (save) { try { localStorage.setItem('apa:theme', t); } catch { /* storage unavailable */ } }
}
setTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark', false);
$('#fxLow').checked = document.documentElement.getAttribute('data-fx') === 'low';
function fxStatus() {
  const el = $('#fxStatus'); if (!el) return;
  const mm = q => window.matchMedia && matchMedia(q).matches, low = document.documentElement.getAttribute('data-fx') === 'low';
  const canBlur = CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
  el.textContent = low ? 'Glass effects are off because "Reduce visual effects" is ticked.'
    : !canBlur ? 'This browser cannot blur behind elements, so glass shows without the blur. Use a current version of Chrome or Edge.'
    : `Glass effects are on: the header turns see-through and blurred as the page scrolls behind it.${mm('(prefers-reduced-motion: reduce)') ? ' Animations are off because Windows is set to reduce animations.' : ''}${mm('(prefers-reduced-transparency: reduce)') ? ' Windows is set to reduce transparency; tick the box above if you prefer solid panels.' : ''} If the header still looks solid, check that Chrome's "Use graphics acceleration when available" is on (Settings > System).`;
}
fxStatus();
$('#fxLow').onchange = e => { const low = e.target.checked; if (low) document.documentElement.setAttribute('data-fx', 'low'); else document.documentElement.removeAttribute('data-fx'); try { localStorage.setItem('apa:fx', low ? 'low' : 'full'); } catch { /* storage unavailable */ } fxStatus(); };
$('#themeToggle').onclick = () => setTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light', true);

/* ---------- Header: solid at the top, translucent with a blur once content scrolls behind it ---------- */
(function () {
  const hdr = document.querySelector('.brandbar') || document.createElement('div'), sec = document.querySelector('header.top') || document.createElement('div');
  const pageY = () => Math.max(window.scrollY || 0, (document.scrollingElement || document.documentElement).scrollTop || 0, document.body.scrollTop || 0);
  let ticking = false, last = null, idle = null;
  const onScroll = e => {
    const t = e && e.target && e.target.nodeType === 1 && !e.target.closest('dialog') ? e.target.scrollTop : 0;
    document.documentElement.classList.add('is-scrolling'); clearTimeout(idle);
    idle = setTimeout(() => document.documentElement.classList.remove('is-scrolling'), 160);
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false; const now = pageY() > 6 || t > 6; if (now !== last) { hdr.classList.toggle('scrolled', now); last = now; }
      const past = sec.getBoundingClientRect().bottom <= hdr.getBoundingClientRect().bottom + 2;
      if (past !== hdr.classList.contains('has-gear')) { hdr.classList.toggle('has-gear', past); const g = document.getElementById('bbGear'); if (g) g.tabIndex = past ? 0 : -1; if (!past && window.closeBbMenu) window.closeBbMenu(); }
    });
  };
  document.addEventListener('scroll', onScroll, { passive: true, capture: true }); window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
})();

/* ---------- Drag and drop: every place that takes files also accepts dropped files ---------- */
const DROP_ZONES = [
  ['#srcCard', '#srcInput', 'Drop the fact find, SOA request and statements here'],
  ['#soaCard', '#soaDirect', 'Drop the SOA or ROA here'],
  ['#auditDlg', '#fileInput', 'Drop the SOA or ROA here'],
  ['#libDlg', '#libInput', 'Drop reference files here'],
  ['#tplHubWin', '#tplHubInput', 'Drop all your template files here'],
  ['#fbRulesZone', '#fbImport', 'Drop an APAI rules file (.json) here'],
];
function dropToast(msg) {
  document.querySelectorAll('.drop-toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'drop-toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  (document.querySelector('dialog[open]') || document.body).appendChild(t); setTimeout(() => t.remove(), 5000);
}
function fileAccepted(input, f) {
  const acc = (input.accept || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  if (!acc.length) return true;
  const n = f.name.toLowerCase(), t = (f.type || '').toLowerCase();
  return acc.some(a => a.startsWith('.') ? n.endsWith(a) : a.endsWith('/*') ? t.startsWith(a.slice(0, -1)) : t === a);
}
function deliverFiles(input, files) {
  const ok = files.filter(f => fileAccepted(input, f)), bad = files.filter(f => !fileAccepted(input, f));
  const use = input.multiple ? ok : ok.slice(0, 1);
  if (!use.length) { dropToast(`Not accepted here: ${bad.map(f => f.name).join(', ')}. This area takes ${input.accept.split(',').filter(a => a.trim().startsWith('.')).join(' ')} files.`); return; }
  const dt = new DataTransfer(); use.forEach(f => dt.items.add(f));
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  const notes = [];
  if (bad.length) notes.push(`Skipped ${bad.map(f => f.name).join(', ')} (not a supported file type).`);
  if (!input.multiple && ok.length > 1) notes.push(`Only one file is used here, so ${ok[0].name} was used.`);
  dropToast(notes.length ? notes.join(' ') : `Received ${use.length === 1 ? use[0].name : `${use.length} files`}.`);
}
const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
let dragDepth = 0;
// Never let the browser open a dropped file and lose the session
window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('dragenter', e => { if (!hasFiles(e)) return; dragDepth++; document.body.classList.add('dragging-files'); });
window.addEventListener('dragleave', e => { if (!hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) document.body.classList.remove('dragging-files'); });
window.addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging-files');
  document.querySelectorAll('.drop-over').forEach(z => z.classList.remove('drop-over'));
  if (!e.__handled) dropToast('Drop files onto Step 1 (source documents) or Step 2 (SOA / ROA), or into the reference library.');
});
document.addEventListener('click', e => { const b = e.target.closest('[data-browse]'); if (b) { const inp = document.getElementById(b.dataset.browse); if (inp) inp.click(); } });
for (const [zoneSel, inputSel, label] of DROP_ZONES) {
  const zone = document.querySelector(zoneSel), input = document.querySelector(inputSel);
  if (!zone || !input) continue;
  zone.setAttribute('data-dropzone', ''); zone.setAttribute('data-drop-label', label);
  zone.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; zone.classList.add('drop-over'); });
  zone.addEventListener('dragleave', e => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('drop-over'); });
  zone.addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); e.__handled = true; zone.classList.remove('drop-over');
    // a dialog on top takes the drop; page sections underneath don't
    const openDlg = document.querySelector('dialog[open]');
    if (openDlg && !openDlg.contains(zone)) return;
    deliverFiles(input, Array.from(e.dataTransfer.files));
  });
}

/* ---------- Gear menu: the secondary header's actions, available once it has scrolled away ---------- */
(function () {
  const gear = document.getElementById('bbGear'), menu = document.getElementById('bbMenu'); if (!gear || !menu) return;
  const ICON = {
    toggleRemediate: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M18 3v4h-4M6 21v-4h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    libBtn: '<path d="M5 4h4v16H5zM10 4h4v16h-4zM15.5 5l3.6-1 3 15.5-3.6 1z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
    printNote: '<path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
    openSettings: '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  };
  ICON.openAudit = '<path d="M12 3 4 6v6c0 4.5 3.2 7.6 8 9 4.8-1.4 8-4.5 8-9V6l-8-3z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m8.5 12 2.5 2.5 4.5-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>';
  const ITEMS = ['openAudit', 'toggleRemediate', 'libBtn', 'printNote', 'openSettings'];
  const build = () => {
    menu.innerHTML = '';
    for (const id of ITEMS) {
      const src = document.getElementById(id); if (!src || src.classList.contains('hidden') || src.hidden) continue;
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.dataset.for = id;
      b.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${ICON[id]}</svg><span>${esc(src.textContent.trim())}</span>${src.getAttribute('aria-pressed') === 'true' ? '<span class="on">On</span>' : ''}`;
      b.disabled = src.disabled;
      b.onclick = () => {
        close(); const y = window.scrollY; src.click();
        const keep = () => { if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y); };
        keep(); requestAnimationFrame(keep); setTimeout(keep, 120);                  // hold the page still behind the dialog
        const dlg = document.querySelector('dialog[open]');
        if (dlg) dlg.addEventListener('close', () => { if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y); if (false) gear.focus({ preventScroll: true }); }, { once: true });
      };
      menu.appendChild(b);
    }
  };
  const open = () => { build(); menu.classList.add('open'); gear.setAttribute('aria-expanded', 'true'); const f = menu.querySelector('button'); if (f) f.focus({ preventScroll: true }); };
  const close = () => { if (!menu.classList.contains('open')) return; menu.classList.remove('open'); gear.setAttribute('aria-expanded', 'false'); };
  window.closeBbMenu = close;
  gear.onclick = e => { e.stopPropagation(); menu.classList.contains('open') ? close() : open(); };
  document.addEventListener('click', e => { if (!menu.contains(e.target) && e.target !== gear) close(); });
  menu.addEventListener('keydown', e => {
    const items = [...menu.querySelectorAll('button:not([disabled])')], i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); close(); gear.focus({ preventScroll: true }); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus({ preventScroll: true }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus({ preventScroll: true }); }
    else if (e.key === 'Tab') close();
  });
})();

/* ---------- Silky scrolling: the page glides to where the wheel sends it, like a swipe on a phone ---------- */
(function () {
  const root = document.documentElement;
  const off = () => root.getAttribute('data-fx') === 'low' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let target = window.scrollY, current = window.scrollY, raf = 0, last = 0, ours = 0;
  const maxY = () => Math.max(0, root.scrollHeight - window.innerHeight);
  // an inner area that can still scroll in this direction keeps the wheel (tables, lists, text boxes)
  const innerScrolls = (el, dy) => {
    for (let n = el; n && n !== document.body && n !== root; n = n.parentElement) {
      if (n.tagName === 'TEXTAREA' || n.tagName === 'SELECT') return true;
      const oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1 && ((dy > 0 && n.scrollTop + n.clientHeight < n.scrollHeight - 1) || (dy < 0 && n.scrollTop > 0))) return true;
    }
    return false;
  };
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; last = 0; target = current = window.scrollY; };
  const step = t => {
    const dt = last ? Math.min(64, t - last) : 16.7; last = t;
    current += (target - current) * (1 - Math.pow(1 - 0.09, dt / 16.7));     // the same glide on fast and slow screens
    if (Math.abs(target - current) < 0.5) current = target;
    ours++; window.scrollTo(0, current);
    if (current !== target) raf = requestAnimationFrame(step); else { raf = 0; last = 0; }
  };
  window.addEventListener('wheel', e => {
    if (e.ctrlKey || e.defaultPrevented || off() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (document.querySelector('dialog[open]') || innerScrolls(e.target, e.deltaY)) return;
    e.preventDefault();
    const d = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY;
    if (!raf) target = current = window.scrollY;
    target = Math.max(0, Math.min(maxY(), target + d));
    if (!raf) raf = requestAnimationFrame(step);
  }, { passive: false });
  // keyboard, scrollbar, touch and links move the page directly: hand over at once
  ['keydown', 'mousedown', 'touchstart'].forEach(ev => window.addEventListener(ev, () => { if (raf) stop(); }, { passive: true }));
  window.addEventListener('scroll', () => { if (ours) { ours--; return; } if (!raf) target = current = window.scrollY; }, { passive: true });
  window.addEventListener('resize', () => { target = Math.min(target, maxY()); });
})();

/* ---------- Settings dialog ---------- */
const setDlg = { showModal() { aiMark(false, aiNotReadyReason()); fillSettings(); V70.go('rates'); }, close() { V70.back(); } };
function fillSettings() {
  const s = state.settings, b = state.base;
  renderRulePolicy(); $('#packMsg').textContent = s.licensee ? licenseePackSummary(s.licensee) : 'No pack loaded.';
  ['ccOverride', 'nccOverride', 'sgOverride', 'tbcOverride', 'riskTol', 'allocTol', 'longSentence', 'ignoreNames', 'practicePeople'].forEach(k => { $('#' + k).value = s[k] ?? ''; });
  renderFbRules();
  $('#spellOn').checked = !!s.spellOn;
  $('#aiDraftModel').value = s.aiDraftModel || ''; $('#aiDraftCtx').value = String(s.aiDraftCtx || 8192); $('#aiCriticModel').value = s.aiCriticModel || ''; $('#aiEmbedModel').value = /^(gemini-embedding-001|nomic-embed-text)$/.test(s.aiEmbedModel || '') ? '' : (s.aiEmbedModel || '');
  $('#aiCtx').value = String(s.aiCtx || 8192); $('#aiMinutes').value = s.aiMinutes || 10; $('#aiFocus').checked = s.aiFocus !== false;
  $('#aiRpm').value = s.aiRpm || 5; $('#aiRpd').value = s.aiRpd ?? 20; $('#aiTpm').value = s.aiTpm ?? 250000; $('#aiTranche').value = String(s.aiTranche || 2);
  govLoad(); const L0 = govLimits(); $('#aiUsage').textContent = `Requests used today: ${GOV.count}${L0.rpd ? ` of ${L0.rpd}` : ''}.`;
  $('#aiProvider').value = ['gemini', 'claude', 'ollama', 'openai'].includes(s.aiProvider) ? s.aiProvider : 'off'; $('#aiUrl').value = s.aiUrl || 'http://localhost:11434'; $('#aiUrl').disabled = !['ollama', 'openai'].includes(s.aiProvider); $('#aiKey').value = s.aiKey || ''; $('#claudeKey').value = s.claudeKey || ''; $('#aiConsent').checked = !!s.aiConsent; $('#aiModel').value = s.aiModel || ''; $('#aiTestOut').textContent = ''; setTimeout(() => MODELUI.auto(), 0);
  $('#profileInputs').innerHTML = Object.entries(s.profiles).map(([k, v]) => `<label class="f">${esc(k)} (growth %)<input type="number" min="0" max="100" data-profile="${esc(k)}" value="${v}"></label>`).join('');
  const src = x => ({ live: 'live ATO fetch', cached: 'cached ATO fetch', builtin: 'built-in table', loading: 'loading…' }[x]);
  $('#rateDetail').textContent = b ? `${b.fy.label}: concessional ${fmt$(b.cc)} (${src(b.ccSrc)}), non-concessional ${fmt$(b.ncc)} (${src(b.nccSrc)}), SG ${b.sg}% and transfer balance cap ${fmt$(b.tbc)} (built-in table). Leave overrides blank to use these.` : '';
}
$('#openSettings').onclick = () => { setDlg.showModal(); };
$('#aiTest').onclick = async e => { const b = e.currentTarget; b.classList.add('busy'); try { await aiTest(e); } finally { b.classList.remove('busy'); } };
$('#libBtn').onclick = () => { LIB.status = ''; renderLib(); V70.go('knowledge'); };
$('#libOn').onchange = e => { state.settings.libOn = e.target.checked; store.set('apa:settings', state.settings); };
$('#libSearchBtn').onclick = () => libAsk(false);
$('#libAskBtn').onclick = () => libAsk(true);
$('#libQ').addEventListener('keydown', e => { if (e.key === 'Enter') libAsk(true); });
$('#libInput').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  const done = [], errs = [];
  for (const f of files) {
    LIB.status = `Reading ${f.name}…`; renderLib();
    try { const r = await readAnyFile(f); done.push(`${f.name} (${await libAdd(f.name, r.text)} passages)`); }
    catch (err) { errs.push(`${f.name}: ${err.message}`); }
  }
  libBuildIndex();
  LIB.status = [done.length ? `Added ${done.join(', ')}.` : '', errs.length ? `Could not read ${errs.join('; ')}.` : ''].filter(Boolean).join(' ');
  renderLib();
};
$('#libBody').addEventListener('click', async e => {
  const b = e.target.closest('button[data-libdel]'); if (!b) return;
  const d = LIB.docs.find(x => x.id === b.dataset.libdel); if (!d || d.builtin) return;
  LIB.docs = LIB.docs.filter(x => x.id !== d.id);
  if (LIB.persistent) { try { await idb.del(d.id); } catch { /* ignore */ } }
  libBuildIndex(); LIB.results = null; LIB.answer = null; LIB.status = `Removed ${d.name}.`; renderLib();
});
$('#libBody').addEventListener('click', e => {
  if (!e.target.closest('#libExportMine')) return;
  const mine = LIB.docs.filter(d => !d.builtin); if (!mine.length) return;
  const out = [`<!-- APAI export of ${mine.length} user file${mine.length === 1 ? '' : 's'}, ${new Date().toISOString().slice(0, 10)}. Text is rebuilt from saved passages: layout may differ from the originals. -->`];
  for (const d of mine) {
    out.push(`\n\n# FILE: ${d.name}\n`); let last = null;
    for (const c of d.chunks) { if (c.heading && c.heading !== last) { out.push(`\n## ${c.heading}\n`); last = c.heading; } out.push(c.text + '\n'); }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/markdown;charset=utf-8' }));
  a.download = `APAI-my-knowledge-files-${new Date().toISOString().slice(0, 10)}.md`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  LIB.status = `Exported ${mine.length} file${mine.length === 1 ? '' : 's'} (${mine.reduce((n, d) => n + d.chunks.length, 0)} passages).`; renderLib();
});
$('#libBody').addEventListener('click', async e => {
  if (!e.target.closest('#libClearMine')) return;
  const mine = LIB.docs.filter(d => !d.builtin); if (!mine.length) return;
  if (!confirm(`Remove all ${mine.length} files you added? APAI's built-in knowledge stays. This cannot be undone.`)) return;
  const ids = new Set(mine.map(d => d.id));
  LIB.docs = LIB.docs.filter(d => d.builtin);
  if (LIB.persistent) { try { for (const d of mine) await idb.del(d.id); } catch { /* ignore */ } }
  for (const k of [...MEM.vecs.keys()]) { if (ids.has(k.split(':')[0])) { MEM.vecs.delete(k); if (MEM.db) { try { await memDb.req('vec', 'readwrite', st => st.delete(k)); } catch { /* ignore */ } } } }
  libBuildIndex(); LIB.results = null; LIB.answer = null; LIB.status = `Removed ${mine.length} files.`; renderLib();
});
$('#aiReview').onclick = aiReview;
$('#aiTriage').onclick = aiTriage;
$('#aiProvider').onchange = e => {
  const v = e.target.value, on = v !== 'off', local = v === 'ollama' || v === 'openai'; ['aiKey', 'claudeKey', 'aiModel', 'aiConsent'].forEach(i => { $('#' + i).disabled = !on; });
  const u = $('#aiUrl'); u.disabled = !local;
  if (v === 'ollama' && (!u.value || /:1234\b/.test(u.value))) u.value = 'http://localhost:11434';
  if (v === 'openai' && (!u.value || /:11434\b/.test(u.value))) u.value = 'http://localhost:1234';
  const pre = local ? /^(?!gemini|claude)/i : v === 'claude' ? /^claude/i : /^gemini/i;
  if (on) { if (!pre.test($('#aiModel').value)) $('#aiModel').value = local ? (v === 'ollama' ? 'qwen3:4b' : '') : v === 'claude' ? CLAUDE_MODELS.fast : 'gemini-3.8-flash'; ['aiDraftModel', 'aiCriticModel'].forEach(i => { if (!pre.test($('#' + i).value)) $('#' + i).value = ''; }); if (local && /^(gemini|models\/)/i.test($('#aiEmbedModel').value)) $('#aiEmbedModel').value = ''; $('#aiModel').placeholder = local ? 'e.g. qwen3:4b (Test connection lists the installed models)' : "Blank = the provider's default model";  ['aiCtx', 'aiDraftCtx'].forEach(i => { const c = $('#' + i); if (local && +c.value > 16384) c.value = '8192'; if (!local && +c.value < 32768) c.value = '32768'; if (v === 'claude' && +c.value < 131072) c.value = '131072'; }); }
  MODELUI.auto();
};
$('#refreshRates').onclick = refreshRates;
$('#autofixReset').onclick = () => { state.settings.autofix = {}; renderRulePolicy(); };
const autofixSetAll = on => { document.querySelectorAll('[data-autofix]').forEach(i => { i.checked = on; }); autofixCount(); };
$('#autofixAll').onclick = () => autofixSetAll(true);
$('#autofixNone').onclick = () => autofixSetAll(false);
function autofixCount() { const boxes = [...document.querySelectorAll('[data-autofix]')], el = $('#autofixCount'); if (el) el.textContent = `${boxes.filter(i => i.checked).length} of ${boxes.length} rules may rewrite the simulated copy`; }
document.addEventListener('change', e => { if (e.target.matches && e.target.matches('[data-autofix]')) autofixCount(); });
$('#packImport').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const p = JSON.parse(await f.text()); if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('the file is not a rule pack'); applyLicenseePack(p); $('#packMsg').textContent = licenseePackSummary(p); renderRulePolicy(); runAudit(); }
  catch (err) { $('#packMsg').textContent = `Could not load ${f.name}: ${err.message}`; } };
$('#packTemplate').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(licenseePackTemplate(), null, 2)], { type: 'application/json' })); a.download = 'apai-licensee-pack-template.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
$('#packClear').onclick = () => { state.settings.licensee = null; store.set('apa:settings', state.settings); $('#packMsg').textContent = 'Pack removed. Rate years it added stay until the page is reloaded.'; runAudit(); };
$('#saveSettings').onclick = () => {
  const s = state.settings;
  ['ccOverride', 'nccOverride', 'sgOverride', 'tbcOverride', 'ignoreNames', 'practicePeople'].forEach(k => { s[k] = $('#' + k).value; });
  s.riskTol = Math.max(0, +$('#riskTol').value || 0); s.allocTol = Math.max(0, +$('#allocTol').value || 0); s.longSentence = Math.max(15, +$('#longSentence').value || 55);
  s.spellOn = $('#spellOn').checked;
  s.aiProvider = $('#aiProvider').value; s.aiUrl = $('#aiUrl').value.trim().replace(/\/+$/, '') || 'http://localhost:11434'; s.aiKey = $('#aiKey').value.trim(); s.claudeKey = $('#claudeKey').value.trim(); s.aiConsent = $('#aiConsent').checked; s.aiModel = $('#aiModel').value.trim() || (s.aiProvider === 'claude' ? CLAUDE_MODELS.fast : s.aiProvider === 'ollama' ? 'llama3.1:8b' : s.aiProvider === 'openai' ? '' : 'gemini-3.8-flash');
  s.aiDraftModel = $('#aiDraftModel').value.trim(); s.aiDraftCtx = +$('#aiDraftCtx').value || 8192; s.aiCriticModel = $('#aiCriticModel').value.trim(); s.aiEmbedModel = $('#aiEmbedModel').value.trim() || (s.aiProvider === 'ollama' ? 'nomic-embed-text' : 'gemini-embedding-001'); MEM.qvec.clear();
  s.aiFocus = $('#aiFocus').checked; s.aiCtx = +$('#aiCtx').value || 8192; s.aiMinutes = Math.min(60, Math.max(1, +$('#aiMinutes').value || 10));
  s.aiRpm = Math.min(1000, Math.max(1, +$('#aiRpm').value || 5)); s.aiRpd = Math.max(0, +$('#aiRpd').value || 0); s.aiTpm = Math.max(0, +$('#aiTpm').value || 0); s.aiTranche = Math.min(4, Math.max(1, +$('#aiTranche').value || 2));
  document.querySelectorAll('[data-profile]').forEach(i => { s.profiles[i.dataset.profile] = Math.min(100, Math.max(0, +i.value || 0)); });
  s.autofix = s.autofix || {}; document.querySelectorAll('[data-autofix]').forEach(i => { const def = ruleMeta(i.dataset.autofix).autofix === 'safe'; if (i.checked === def) delete s.autofix[i.dataset.autofix]; else s.autofix[i.dataset.autofix] = i.checked; });
  store.set('apa:settings', s); setDlg.close(); TOAST.saved('Settings saved');
  if (!s.spellOn && SPELL.worker) { SPELL.worker.terminate(); SPELL.worker = null; SPELL.status = 'off'; }
  if (s.spellOn) spellInit();
  runAudit();
};
$('#resetSettings').onclick = () => { state.settings = structuredClone(DEFAULT_SETTINGS); fillSettings(); };
document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => { const d = b.closest('dialog'); if (d) d.close(); else V70.back(); }; });

/* ---------- Header actions ---------- */
$('#toggleRemediate').onclick = () => { state.remediated = !state.remediated; render(); };
$('#filter').onchange = e => { state.filter = e.target.value; render(); };
$('#groupFilter').onchange = e => { state.group = e.target.value; render(); };

$('#copyRem').onclick = async () => {
  try { await navigator.clipboard.writeText(state.R.text); $('#copyRem').textContent = 'Copied'; } catch { $('#copyRem').textContent = 'Copy blocked by browser'; }
  setTimeout(() => { $('#copyRem').textContent = 'Copy remediated text'; }, 1800);
};
$('#loadRem').onclick = () => {
  // The original Word file stays attached: downloads still compare it with the final text, so these fixes remain tracked changes.
  state.fixNotes = (state.fixNotes || []).concat((state.R.changes || []).map(c => ({ after: c.after, why: c.why })));
  state.text = state.R.text; state.remediated = false; runAudit(); window.scrollTo({ top: 0 });
};
/* ---------- Licensee pack: rates, risk profiles, headings, approved products and per-rule overrides in one JSON file ---------- */
function applyLicenseePack(p) {
  const s = state.settings;
  s.licensee = p;
  if (p.profiles && typeof p.profiles === 'object') Object.assign(s.profiles, p.profiles);
  if (p.riskTol !== undefined && !isNaN(+p.riskTol)) s.riskTol = +p.riskTol;
  if (p.longSentence && !isNaN(+p.longSentence)) s.longSentence = +p.longSentence;
  const merge = (cur, add) => { const have = new Set(String(cur || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean)); const extra = String(Array.isArray(add) ? add.join(', ') : add || '').split(',').map(x => x.trim()).filter(x => x && !have.has(x.toLowerCase())); return [String(cur || '').trim(), ...extra].filter(Boolean).join(', '); };
  if (p.ignoreNames) s.ignoreNames = merge(s.ignoreNames, p.ignoreNames);
  if (p.practicePeople) s.practicePeople = merge(s.practicePeople, p.practicePeople);
  if (p.rates && typeof p.rates === 'object') for (const [k, v] of Object.entries(p.rates)) BUILTIN_RATES[k] = { ...(BUILTIN_RATES[k] || {}), ...v };
  store.set('apa:settings', s);
}
function licenseePackSummary(p) {
  const unknown = Object.keys(p.rules || {}).filter(id => !RULES[id]);
  return `Loaded "${p.name || 'unnamed pack'}"${p.version ? ' ' + p.version : ''}: ${Object.keys(p.rules || {}).length} rule overrides${unknown.length ? ` (unknown rule ids ignored: ${unknown.join(', ')})` : ''}, ${(p.approvedProducts || []).length} approved products, ${Object.keys(p.rates || {}).length} rate years, ${Object.keys(p.headings || {}).length} heading patterns.`;
}
function licenseePackTemplate() {
  const s = state.settings;
  return { name: 'Your licensee', version: '1.0', profiles: s.profiles, riskTol: s.riskTol, longSentence: s.longSentence, practicePeople: s.practicePeople, ignoreNames: s.ignoreNames,
    rates: { '2026-27': { ...BUILTIN_RATES['2026-27'] } }, approvedProducts: ['Example Platform', 'Example Super Fund'],
    headings: { summary: 'advice summary|summary of advice', alternatives: 'alternatives considered', benefits: 'why this benefits you', risks: 'things you should consider', costs: 'costs and fees' },
    rules: { 'g-long': { sev: 'Minor Issue' }, 'ip-agreed-value': { off: true }, 'strat-gaps': { conf: 'medium' } } };
}
function renderRulePolicy() {
  const s = state.settings, el = $('#rulePolicy'); if (!el) return;
  const fixable = Object.entries(RULES).filter(([, m]) => m.autofix !== 'never');
  el.innerHTML = `<table class="rtab"><thead><tr><th>Rule</th><th>Reference</th><th>Confidence</th><th>May rewrite the document</th></tr></thead><tbody>${fixable.map(([id, m]) => { const on = fixAllowed(id, s); return `<tr><td>${esc(m.title)}<br><small>${esc(id)}</small></td><td><small>${esc(m.ref)}</small></td><td>${esc(m.conf)}</td><td><label class="live"><input type="checkbox" data-autofix="${esc(id)}"${on ? ' checked' : ''}> ${m.autofix === 'safe' ? 'on by default (typographic)' : 'off by default (changes a fact)'}</label></td></tr>`; }).join('')}</tbody></table>`;
  autofixCount();
  const cat = $('#rulesCatalogue'); if (cat) cat.innerHTML = `<table class="rtab"><thead><tr><th>Rule</th><th>Default severity</th><th>Confidence</th><th>Auto-fix</th><th>Applies to</th><th>Reference</th></tr></thead><tbody>${Object.entries(RULES).map(([id, m]) => `<tr><td>${esc(m.title)}<br><small>${esc(id)}</small></td><td>${esc(m.sev || '')}</td><td>${esc(m.conf)}</td><td>${esc(m.autofix)}</td><td>${esc(m.docs)}</td><td><small>${esc(m.ref)}</small></td></tr>`).join('')}</tbody></table>`;
}


/* ---------- Printed audit report: a designed document built from the audit data and printed in its own frame ----------
   Nothing from the app screen is printed. The report is the file note for the client file: verdict, what was checked and with which figures,
   every open finding, every dismissal with its reason, required content, and a reviewer sign-off. */
const SEV_LABEL = { 'Critical Breach': 'Critical', 'Major Issue': 'Major', 'Moderate Issue': 'Moderate', 'Minor Issue': 'Minor', 'Boilerplate': 'Boilerplates and placeholders' };
const sevLabel = s => SEV_LABEL[s] || 'Information';
const sevCls = s => ({ Critical: 'crit', Major: 'major', Moderate: 'mod', Minor: 'minor' })[sevLabel(s)] || 'info';
const docWord = A => A.docType === 'ROA' ? 'Record of Advice' : 'Statement of Advice';
const rClient = A => A.client ? A.client.names.join(' & ') : 'client not identified';
function reportTitle() {
  const A = state.remediated ? state.reA : state.A;
  return `${isSample() ? 'SAMPLE – ' : ''}APAI audit report – ${rClient(A)} – ${A.docType === 'ROA' ? 'ROA' : 'SOA'} – ${new Date().toISOString().slice(0, 10)}`;
}
const rShort = (t, n) => { t = String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const rFirst = t => String(t || '').split(/(?<=[.!?])\s+/)[0];
const rWhere = l => { const pg = l && l.page ? `Page ${l.page}` : '', sec = l && l.text && !/^whole document$/i.test(l.text) ? rShort(sectionShort(l.text), 56) : ''; return [pg, sec].filter(Boolean).join(' · ') || 'Whole document'; };
const rDate = (d, t) => d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) + (t ? ', ' + d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) : '');
const cssStr = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ') + '"';

function reportModel(all) {
  const A = state.remediated ? state.reA : state.A, r = A.ratesUsed || effRates(), s = state.settings, F = state.F, now = new Date();
  const list = A.findings.filter(f => !isDismissed(f)), dis = A.findings.filter(isDismissed);
  const chosen = all ? list : (state.printList || list);
  const cnt = k => list.filter(f => sevLabel(f.severity) === k).length;
  const counts = { Critical: cnt('Critical'), Major: cnt('Major'), Moderate: cnt('Moderate'), Minor: cnt('Minor'), 'Boilerplates and placeholders': cnt('Boilerplates and placeholders') };
  const missing = A.checklist.filter(c => c.status === 'missing');
  const ss = scopeStatus(A, list);
  const rem = !!state.remediated;
  const head = rem ? 'Remediated copy (simulation): this is not the adviser’s document'
    : counts.Critical ? 'Critical issues found' : (counts.Major || counts.Moderate) ? 'Issues need review' : missing.length ? 'Required content missing' : counts.Minor ? 'Minor drafting issues only' : counts['Boilerplates and placeholders'] ? 'Placeholders still to complete' : 'No issues found';
  const level = counts.Critical ? 'crit' : (counts.Major || counts.Moderate || missing.length) ? 'warn' : 'ok';
  const adv = A.adviserNames && A.adviserNames.length ? A.adviserNames[0].name : (A.practice && A.practice[0]) || '';
  const d = state.meta && state.meta.docx;
  const strat = A.strategies || [], stratDone = strat.filter(sg => STRAT.results[sg.key]);
  const jul = A.findings.find(f => /1 July/.test(f.issue || '') && /statutory/i.test(f.category || ''));
  const base = state.base || {}, liveOk = base.ccSrc === 'live' || base.ccSrc === 'cached';
  const fy = (r.short || r.fyLabel || '').replace(/^FY(\d{4})\/(\d\d)(\d\d)$/, 'FY$1/$3');
  const figs = { fy, cc: fmt$(r.cc), ncc: fmt$(r.ncc), sg: r.sg + '%', tbc: fmt$(r.tbc),
    basis: `Figures as at ${A.rateBasis ? A.rateBasis.why : 'the current year'}. Source: ${r.src || r.ccSrcLabel || 'APAI built-in rates table'}.${liveOk ? '' : ' A live ATO check was not completed when this audit ran.'}${jul ? ` Limits change on 1 July (see finding #${jul.id}).` : ''}` };
  const meta = [
    ['Document reviewed', `${state.docName || 'Pasted text'} (${docWord(A)})${d && d.pageCount ? `, ${d.pageCount} pages` : ''}`],
    ['Adviser named', adv || 'Not identified'],
    ['Source documents', F && F.docs.length ? F.docs.map(x => x.name).join('; ') : 'None supplied'],
    ['Areas checked', `${ss.filter(x => x.present).length} of ${ss.length} areas present in the document`],
    ['Strategy review', strat.length ? (stratDone.length ? `${stratDone.length} of ${strat.length} recommendations reviewed with External AI` : `${strat.length} recommendations found; AI strategy review not run`) : 'No recommendations found'],
    ['External AI', !geminiReady() ? 'Not used' : (AI.verdicts.size || AI.words.size) ? `External AI review: ${AI.verdicts.size} finding verdicts, ${AI.words.size} word checks` : 'Not run for this report (available)'],
    ['Spelling', SPELL.status === 'ready' ? (SPELL.name || 'Dictionary') : 'Dictionary not loaded: dictionary spelling not checked'],
    ['Licensee pack', s.licensee ? `${s.licensee.name || 'Unnamed'} ${s.licensee.version || ''}`.trim() : 'None (APAI built-in defaults)'],
    ['Review run', rDate(now, true)],
  ];
  return { A, list, chosen, dis, counts, missing, ss, head, level, meta, figs, strat, stratDone, rem, now, all };
}

function reportFindingsHtml(M) {
  const { A, chosen } = M, out = [], by = k => chosen.filter(f => sevLabel(f.severity) === k);
  const idCats = new Set(['Client identity & privacy', 'Adviser identity']);
  const related = f => idCats.has(f.category) ? M.list.filter(g => g !== f && g.category === f.category).map(g => '#' + g.id) : [];
  const card = f => {
    const ai = aiOf(f), notes = [f.conf ? `Confidence: ${f.conf}` : '', state.confirmed.has(fKey(f)) ? 'Confirmed by reviewer' : '', ai && ai.verdict === 'real' ? 'External AI agrees' : ai && ai.verdict === 'unsure' ? 'External AI unsure' : ''].filter(Boolean), rel = related(f);
    return `<article class="fc ${sevCls(f.severity)}"><header><span class="n">#${esc(f.id)}</span><span class="chip ${sevCls(f.severity)}">${sevLabel(f.severity)}</span><h3>${esc(f.category || f.report)}</h3><span class="where">${esc(rWhere(f.loc))}</span></header>
      <p class="iss">${esc(f.issue)}</p>
      ${(f.found || f.expected) ? `<div class="fe"><div class="fb"><b>Found</b><p>${esc(rShort(f.found, 420))}</p></div><div class="eb"><b>Expected</b><p>${esc(rShort(f.expected, 420))}</p></div></div>` : ''}
      <footer>${f.ref ? `<span>Reference: ${esc(f.ref)}</span>` : ''}${notes.map(n => `<span>${esc(n)}</span>`).join('')}${rel.length ? `<span>See also ${esc(rel.join(', '))}</span>` : ''}</footer></article>`;
  };
  for (const k of ['Critical', 'Major', 'Moderate']) { const fs = by(k); if (fs.length) out.push(`<h2 class="sec">${k} findings <small>${fs.length}</small></h2>${fs.map(card).join('')}`); }
  const boilList = chosen.filter(f => f.severity === 'Boilerplate'), lite = chosen.filter(f => f.severity !== 'Boilerplate' && !['Critical', 'Major', 'Moderate'].includes(sevLabel(f.severity)));
  if (lite.length) {
    const groups = new Map();
    for (const f of lite) { const k = (String(f.found).length <= 60 && String(f.expected).length <= 60 && f.found) ? `${f.rule}|${f.found}|${f.expected}` : 'u' + f.id; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
    const rows = [...groups.values()].map(g => { const f = g[0], pages = [...new Set(g.map(x => x.loc && x.loc.page ? 'p.' + x.loc.page : '').filter(Boolean))];
      return `<tr><td class="num">${g.map(x => '#' + esc(x.id)).join(', ')}</td><td>${esc(g.length > 1 ? (pages.length ? pages.join(', ') + (g.length > pages.length ? ` (${g.length} places)` : '') : `${g.length} places`) : rWhere(f.loc))}</td>
        <td>${esc(rFirst(f.issue))}<small>${esc(f.category || '')}${f.conf ? ` · confidence ${esc(f.conf)}` : ''}</small></td>
        <td>${f.found ? `<span class="fx">${esc(rShort(f.found, 110))}</span>${f.expected ? ` → <span class="ex">${esc(rShort(f.expected, 110))}</span>` : ''}` : ''}</td></tr>`; }).join('');
    out.push(`<h2 class="sec">Minor and drafting findings <small>${lite.length}</small></h2><p class="mut">Identical fixes are combined; the numbers match the audit log.</p><table class="lt"><thead><tr><th>#</th><th>Where</th><th>Issue</th><th>Found → expected</th></tr></thead><tbody>${rows}</tbody></table>`);
  }
  if (boilList.length) out.push(`<h2 class="sec">Boilerplates and placeholders <small>${boilList.length}</small></h2><p class="mut">Template text or [TBC] items still to be completed by the adviser. They are listed separately and do not count as Major or Minor issues.</p><table class="lt"><thead><tr><th>#</th><th>Where</th><th>Placeholder</th></tr></thead><tbody>${boilList.map(f => `<tr><td class="num">#${esc(f.id)}</td><td>${esc(rWhere(f.loc))}</td><td>${esc(rShort(f.found, 140))}</td></tr>`).join('')}</tbody></table>`);
  if (!chosen.length) out.push('<p class="mut">No open findings.</p>');
  return out.join('');
}

function reportHtml(all) {
  const M = reportModel(all), { A, list, dis, counts, missing, figs } = M, title = reportTitle(), client = rClient(A);
  const fixFirst = list.filter(f => ['Critical', 'Major'].includes(sevLabel(f.severity)));
  const tile = (k, cls) => `<div class="tile ${cls}${counts[k] ? '' : ' zero'}"><b>${counts[k]}</b><span>${k}</span></div>`;
  const chk = A.checklist.filter(c => c.status !== 'na');
  const stratHtml = M.stratDone.length ? M.stratDone.map(sg => { const r = STRAT.results[sg.key], vt = ({ appropriate: 'Appears appropriate', questionable: 'Questionable', not_appropriate: 'May not be appropriate', insufficient_information: 'Insufficient information' })[r.verdict] || 'Not assessed';
    const li = (t, a) => a && a.length ? `<p class="sl"><b>${t}:</b> ${a.map(x => esc(x)).join('; ')}</p>` : '';
    return `<article class="fc info"><header><span class="n">${esc(sg.id)}</span><span class="chip info">${esc(vt)}</span><h3>${esc((sg.areas || []).join(', ') || 'Recommendation')}</h3><span class="where">${esc(sg.loc.page ? 'Page ' + sg.loc.page : sectionShort(sg.loc.text))}</span></header><p class="iss">${esc(rShort(sg.text, 320))}</p>${r.reasoning ? `<p class="iss">${esc(r.reasoning)}</p>` : ''}${li('Gaps in the SOA', r.soaGaps)}${li('Questions for the adviser', r.questionsForAdviser)}</article>`; }).join('')
    : `<p class="mut">${M.strat.length ? `${M.strat.length} recommendations were found. The AI strategy review (Step 3) was not run for this report.` : 'No recommendations were found to review.'}</p>`;
  const precHtml = typeof PREC !== 'undefined' && PREC.result ? `<h2 class="sec">Precision check</h2><p>${PREC.result.matched.length} of ${PREC.result.live} findings were acted on in the reviewer’s remediated SOA; ${PREC.result.unmatched.length} were not acted on and ${PREC.result.unpredicted.length} reviewer changes were not predicted by a finding.</p>` : '';
  const css = `
@page { size: A4; margin: 20mm 14mm 18mm;
  @top-left { content: ${cssStr('APAI audit report · ' + client)}; font: 8pt 'Segoe UI', Calibri, Arial, sans-serif; color: #64748b; }
  @top-right { content: ${cssStr([state.docName, new Date().toISOString().slice(0, 10)].filter(Boolean).join(' · '))}; font: 8pt 'Segoe UI', Calibri, Arial, sans-serif; color: #64748b; }
  @bottom-left { content: ${cssStr('Confidential: contains client information · APAI ' + APAI_VERSION)}; font: 8pt 'Segoe UI', Calibri, Arial, sans-serif; color: #64748b; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt 'Segoe UI', Calibri, Arial, sans-serif; color: #64748b; } }
@page :first { @top-left { content: none; } @top-right { content: none; } }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html { hyphens: manual; } body { margin: 0; font: 9.5pt/1.42 'Segoe UI', Calibri, Arial, sans-serif; color: #0f172a; font-variant-numeric: tabular-nums; overflow-wrap: break-word; }
.cover { border-left: 5px solid #0d7c86; padding: 2mm 0 2mm 6mm; margin-bottom: 7mm; }
.eyebrow { font-size: 8.5pt; letter-spacing: .14em; text-transform: uppercase; color: #0d7c86; font-weight: 700; margin: 0 0 2mm; }
.cover h1 { font-size: 23pt; line-height: 1.15; margin: 0 0 2mm; color: #0f2747; }
.cover .sub { color: #475569; font-size: 10pt; margin: 0; }
.sample { border: 2px solid #b4233a; color: #b4233a; font-weight: 700; text-align: center; padding: 2mm; margin-bottom: 4mm; }
.verdict { border: 1px solid; border-radius: 6px; padding: 4mm 5mm; margin-bottom: 5mm; break-inside: avoid; }
.verdict.crit { background: #fdecee; border-color: #e7a3ad; } .verdict.warn { background: #fff5e6; border-color: #f0c78c; } .verdict.ok { background: #e9f7ef; border-color: #9fd6b6; }
.verdict h2 { margin: 0 0 3mm; font-size: 14pt; color: #0f2747; }
.tiles { display: flex; gap: 3mm; flex-wrap: wrap; } .tile { flex: 1; min-width: 24mm; background: #fff; border: 1px solid #cbd5e1; border-top-width: 4px; border-radius: 4px; padding: 2mm 3mm; text-align: center; }
.tile b { display: block; font-size: 18pt; line-height: 1.1; } .tile span { font-size: 8.5pt; color: #475569; }
.tile.crit { border-top-color: #b4233a; } .tile.major { border-top-color: #c2610c; } .tile.mod { border-top-color: #a16207; } .tile.minor { border-top-color: #2563a8; } .tile.zero b { color: #94a3b8; }
.verdict p { margin: 3mm 0 0; }
h2.sec { font-size: 12.5pt; color: #0f2747; border-bottom: 2px solid #0d7c86; padding-bottom: 1mm; margin: 7mm 0 3mm; break-after: avoid; } h2.sec small { font-weight: 400; color: #64748b; font-size: 9pt; margin-left: 2mm; }
.mut { color: #475569; margin: 1mm 0 3mm; }
ol.fix { margin: 0; padding-left: 5mm; } ol.fix li { margin: 1mm 0; }
table { width: 100%; border-collapse: collapse; } th, td { text-align: left; vertical-align: top; padding: 1.6mm 2.4mm; border-bottom: 1px solid #e2e8f0; }
table.rec th { width: 27%; font-weight: 600; color: #475569; background: #f8fafc; } table.rec { break-inside: auto; } tr { break-inside: avoid; }
table.fg { margin: 2mm 0; } table.fg th { background: #0f2747; color: #fff; font-weight: 600; text-align: center; } table.fg td { text-align: center; font-weight: 700; font-size: 10.5pt; border: 1px solid #cbd5e1; }
.basis { color: #475569; font-size: 8.8pt; margin: 1mm 0 0; }
.fc { border: 1px solid #cbd5e1; border-left-width: 5px; border-radius: 5px; padding: 3mm 4mm; margin: 0 0 3.5mm; break-inside: avoid; }
.fc.crit { border-left-color: #b4233a; } .fc.major { border-left-color: #c2610c; } .fc.mod { border-left-color: #a16207; } .fc.minor, .fc.info { border-left-color: #2563a8; }
.fc header { display: flex; align-items: baseline; gap: 2.5mm; flex-wrap: wrap; margin-bottom: 1.5mm; } .fc h3 { margin: 0; font-size: 10.5pt; color: #0f2747; flex: 1; }
.n { font-weight: 700; color: #475569; } .where { color: #475569; font-size: 8.8pt; }
.chip { display: inline-block; font-size: 8pt; font-weight: 700; padding: .3mm 2.2mm; border-radius: 99px; border: 1px solid; text-transform: uppercase; letter-spacing: .04em; }
.chip.crit { color: #b4233a; background: #fdecee; border-color: #e7a3ad; } .chip.major { color: #9a4a08; background: #fff1e0; border-color: #f0c78c; } .chip.mod { color: #854d0e; background: #fef9c3; border-color: #e6d36a; } .chip.minor, .chip.info { color: #1d4f8c; background: #e8f1fb; border-color: #a9c7ea; }
.iss { margin: 0 0 2mm; } .sl { margin: 1mm 0; font-size: 9pt; }
.fe { display: flex; gap: 3mm; } .fe > div { flex: 1; border-radius: 4px; padding: 2mm 3mm; } .fe p { margin: .5mm 0 0; white-space: pre-wrap; }
.fb { background: #fdf2f3; border: 1px solid #f0c3c9; } .eb { background: #effaf4; border: 1px solid #b7e0c6; } .fe b { font-size: 8pt; text-transform: uppercase; letter-spacing: .06em; color: #475569; }
.fc footer { margin-top: 2mm; font-size: 8.5pt; color: #475569; display: flex; gap: 4mm; flex-wrap: wrap; }
table.lt th { background: #f1f5f9; color: #334155; font-size: 8.8pt; } table.lt { font-size: 9pt; } table.lt th:nth-child(1), table.lt td.num { width: 13%; } table.lt th:nth-child(2) { width: 17%; } table.lt th:nth-child(3) { width: 30%; } table.lt td.num { font-weight: 600; } table.lt small { display: block; color: #64748b; font-size: 8pt; }
.fx { color: #9f1239; } .ex { color: #065f46; font-weight: 600; }
.checks { columns: 2; column-gap: 8mm; margin: 0; padding: 0; list-style: none; } .checks li { break-inside: avoid; margin: 0 0 1.2mm; font-size: 9pt; } .checks .ok { color: #065f46; font-weight: 700; } .checks .no { color: #b4233a; font-weight: 700; }
.missbox { background: #fdecee; border: 1px solid #e7a3ad; border-radius: 5px; padding: 3mm 4mm; margin-bottom: 3mm; break-inside: avoid; } .missbox ul { margin: 1mm 0 0; padding-left: 5mm; }
.sign { margin-top: 8mm; border: 1px solid #94a3b8; border-radius: 6px; padding: 4mm 5mm; break-inside: avoid; } .sign h2 { margin: 0 0 3mm; font-size: 12.5pt; color: #0f2747; }
.sign .line { margin: 4mm 0; } .sign .box { border: 1px solid #cbd5e1; border-radius: 4px; height: 24mm; margin-top: 1mm; } .caveat { font-size: 8.5pt; color: #475569; font-style: italic; margin: 3mm 0 0; }`;
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>
  ${isSample() ? '<div class="sample">SAMPLE DATA – NOT A CLIENT DOCUMENT. The built-in sample SOA was audited, not an original SOA / ROA.</div>' : ''}
  <section class="cover"><p class="eyebrow">APAI audit report</p><h1>${esc(client)}</h1><p class="sub">${esc(docWord(A))} · ${esc(state.docName || 'pasted text')} · reviewed ${esc(rDate(M.now))} · APAI ${esc(APAI_VERSION)}</p></section>
  <section class="verdict ${M.level}"><h2>${esc(M.head)}</h2>
    <div class="tiles">${tile('Critical', 'crit')}${tile('Major', 'major')}${tile('Moderate', 'mod')}${tile('Minor', 'minor')}${tile('Boilerplates and placeholders', 'minor')}<div class="tile${missing.length ? '' : ' zero'}"><b>${missing.length}</b><span>Missing content</span></div><div class="tile zero"><b>${dis.length}</b><span>Not an issue</span></div></div>
    <p>${M.all ? `This report lists all ${list.length} open findings.` : `This report lists ${M.chosen.length} of ${list.length} open findings (a filtered view, not the full audit).`}</p></section>
  ${fixFirst.length ? `<h2 class="sec" style="margin-top:0">Fix before issue <small>${fixFirst.length} critical and major</small></h2><ol class="fix">${fixFirst.map(f => `<li><b>#${esc(f.id)}</b> <span class="chip ${sevCls(f.severity)}">${sevLabel(f.severity)}</span> ${esc(f.category || f.report)}: ${esc(rShort(rFirst(f.issue), 150))} <span class="mut">(${esc(rWhere(f.loc))})</span></li>`).join('')}</ol>` : ''}
  <h2 class="sec">Audit record</h2>
  <table class="rec"><tbody>${M.meta.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
  <h2 class="sec" style="font-size:11pt;border-bottom:0;margin-bottom:1mm">Statutory figures used</h2>
  <table class="fg"><thead><tr><th>Financial year</th><th>Concessional cap</th><th>Non-concessional cap</th><th>SG rate</th><th>Transfer balance cap</th></tr></thead><tbody><tr><td>${esc(figs.fy)}</td><td>${esc(figs.cc)}</td><td>${esc(figs.ncc)}</td><td>${esc(figs.sg)}</td><td>${esc(figs.tbc)}</td></tr></tbody></table><p class="basis">${esc(figs.basis)}</p>
  <h2 class="sec">Findings</h2>${A.hasPages ? `<p class="mut">Page numbers come from ${esc(A.pageSource)}.</p>` : ''}
  ${reportFindingsHtml(M)}
  <h2 class="sec">Required content (RG 175)</h2>
  ${missing.length ? `<div class="missbox"><b>${missing.length} required section${missing.length > 1 ? 's' : ''} not found</b><ul>${missing.map(c => `<li>${esc(c.label)} <span class="mut">(${esc(c.ref)})</span></li>`).join('')}</ul></div>` : '<p class="mut">Every required section was found.</p>'}
  <ul class="checks">${chk.map(c => `<li><span class="${c.status === 'ok' ? 'ok' : 'no'}">${c.status === 'ok' ? '✓' : '✗'}</span> ${esc(c.label)}</li>`).join('')}</ul>
  <h2 class="sec">Strategy review</h2>${stratHtml}${precHtml}
  <h2 class="sec">Marked not an issue <small>${dis.length}</small></h2>
  ${dis.length ? `<table class="lt"><thead><tr><th>#</th><th>Where</th><th>Issue</th><th>Dismissed by and reason</th></tr></thead><tbody>${dis.map(f => { const dd = dismissal(f); return `<tr><td class="num">#${esc(f.id)}</td><td>${esc(rWhere(f.loc))}</td><td>${esc(rShort(rFirst(f.issue), 200))}</td><td>${esc(dd.by)}${dd.scope ? ' (' + esc(dd.scope) + ')' : ''}: ${esc(dd.reason || 'no reason given')}</td></tr>`; }).join('')}</tbody></table>` : '<p class="mut">None.</p>'}
  <section class="sign"><h2>Reviewer sign-off</h2>
    <p class="line">Reviewer: ______________________________&nbsp;&nbsp;&nbsp;&nbsp;Date: ________________</p>
    <p class="line">Outcome:&nbsp;&nbsp; ☐ Approved&nbsp;&nbsp;&nbsp; ☐ Approved after changes&nbsp;&nbsp;&nbsp; ☐ Returned to adviser</p>
    <p class="line" style="margin-bottom:0">Actions agreed:</p><div class="box"></div>
    <p class="caveat">Automated checks support, and do not replace, paraplanner and compliance review. Each finding was produced by a rule with the stated confidence; confirm before treating any finding as a breach. Printed ${esc(rDate(M.now, true))} by APAI ${esc(APAI_VERSION)}. Document text stays on this computer.</p></section>
</body></html>`;
}

function printReport(all) {
  const fr = document.createElement('iframe'); fr.setAttribute('aria-hidden', 'true'); fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(fr);
  const doc = fr.contentDocument; doc.open(); doc.write(reportHtml(all)); doc.close();
  const t0 = document.title; document.title = reportTitle();   // the browser names the PDF from the title
  let done = false; const finish = () => { if (done) return; done = true; document.title = t0; setTimeout(() => fr.remove(), 500); };
  fr.contentWindow.addEventListener('afterprint', finish, { once: true }); setTimeout(finish, 120000);
  setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { finish(); } }, 300);
}
