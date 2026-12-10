/* APAI | js/shell/router.js
 * Owns: App shell: router, rail state and page summaries.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ============================== v70 shell: router, rail state, page summaries ============================== */
const V70 = (() => {
  const order = ['sources', 'final-soa', 'audit', 'strategies', 'drafting', 'remediation', 'report'];
  const names = { home: 'Home', generate: 'Generate an SOA / ROA', sources: '1 · Source documents', 'final-soa': '2 · Final SOA / ROA', audit: '3 · Audit', strategies: '4 · Strategies', drafting: '5 · Drafting', remediation: '6 · Remediation', report: '7 · Report', knowledge: 'Knowledge', templates: 'Templates', checklist: 'RG 175 checklist', rates: 'Rates & settings', queries: '2 · Adviser queries' };
  const selPage = { '#logBody': 'audit', '#checkCard': 'checklist', '#draftCard': 'drafting', '#stratCard': 'strategies', '#remCard': 'remediation', '#srcCard': 'sources', '#soaCard': 'final-soa', '#verdict': 'audit' };
  let current = 'home', prev = 'home', pageFx = {}, mode = 'review';
  const app = $('#app'), wins = () => [...document.querySelectorAll('.win')];
  const locked = p => {
    GATE.check();
    if (p === 'queries') return !state.sources.length || !GATE.g.has('sources');
    if (p === 'generate') return !state.sources.length || !GATE.g.has('sources') || !GATE.g.has('queries');
    if (!order.includes(p) || p === 'sources') return false;
    const i = order.indexOf(p);
    if (!state.sources.length || !order.slice(0, i).every(s => GATE.r.has(s))) return true;
    return !state.userScanned && i > order.indexOf('audit');
  };
  const canLeave = p => { try { if (p === 'sources') return state.sources.length > 0; if (p === 'queries') return QRY.counts().blocks === 0; const i = order.indexOf(p); return i >= 0 && (i < order.indexOf('audit') || !!state.userScanned); } catch (e) { return true; } };
  const firstOpen = p => { if (p === 'generate' || p === 'queries') return !state.sources.length || !GATE.g.has('sources') ? 'sources' : 'queries'; const t = order.find(s => !GATE.r.has(s)) || 'sources'; return locked(t) ? (t === 'sources' ? 'sources' : 'audit') : t; };
  function pageOf(h) { h = (h || '').replace(/^#/, ''); if (/^F\d+$/.test(h)) return { page: 'audit', item: h }; return { page: names[h] ? h : 'home', item: null }; }
  function go(p) {
    if (p === 'home' && current !== 'home' && !confirm('Sure to go to the home page?')) return;
    if (location.hash.replace(/^#/, '') === p) show(); else location.hash = p;
  }
  function back() { go(prev && prev !== current ? prev : 'home'); }
  function show() {
    const { page: p, item } = pageOf(location.hash);
    if (locked(p)) { if (p === 'generate' || p === 'queries') mode = 'generate'; location.hash = firstOpen(p); return; }
    const entering = p !== current;
    if (entering) { prev = current; current = p; }
    app.classList.toggle('launch', p === 'home');
    if (p === 'generate' || p === 'queries') mode = 'generate'; else if (order.includes(p) && p !== 'sources') mode = 'review';
    document.querySelector('.rail .set-review').hidden = mode !== 'review';
    document.querySelector('.rail .set-gen').hidden = mode !== 'generate';
    wins().forEach(w => w.classList.toggle('on', w.dataset.page === p));
    document.querySelectorAll('.rail .mod[data-page]').forEach(a => a.classList.toggle('cur', a.dataset.page === p && !(p === 'generate' && mode === 'generate')));
    const modeName = p === 'home' ? '' : mode === 'generate' ? 'Generate' : 'Review';
    const parts = [['APAI', 'home']];
    if (modeName) parts.push([modeName, mode === 'generate' ? 'generate' : 'sources']);
    if (p === 'generate') parts.push([`${GEN.STEPS.indexOf(GEN.state.step) + 3} · ${GEN.STEP_NAMES[GEN.state.step]}`, null]);
    else if (p === 'sources' && mode === 'generate') parts.push(['1 · Source documents', null]);
    else if (p === 'queries' && mode === 'generate') parts.push(['2 · Adviser queries', null]);
    else if (p !== 'home') parts.push([names[p], p]);
    if (item) parts.push([item, null]);
    $('#crumb').innerHTML = parts.map(([t, h], i) => h && i < parts.length - 1 ? `<a class="arw c${i % 4 + 1}" href="#${h}">${esc(t)}</a>` : `<span class="arw c${i % 4 + 1}">${esc(t)}</span>`).join('');
    const i = order.indexOf(p);
    if (p === 'generate') {
      const gi = GEN.STEPS.indexOf(GEN.state.step), total = GEN.STEPS.length + 2;
      $('#navMid').innerHTML = `Step <b>${gi + 3}</b> of ${total} · ${esc(GEN.STEP_NAMES[GEN.state.step])}`;
      $('#nextBtn').disabled = !GEN.canNext(); $('#nextBtn').textContent = GEN.nextLabel();
      $('#backBtn').textContent = gi > 0 ? `← ${GEN.STEP_NAMES[GEN.STEPS[gi - 1]]}` : '← Adviser queries';
    } else if (p === 'queries' && mode === 'generate') {
      $('#navMid').innerHTML = `Step <b>2</b> of ${GEN.STEPS.length + 2} · Adviser queries`;
      $('#nextBtn').disabled = !canLeave('queries'); $('#nextBtn').title = canLeave('queries') ? '' : 'Answer the queries that block the SOA, or use Continue without answers'; $('#nextBtn').textContent = 'Instructions →'; $('#backBtn').textContent = '← Source documents';
    } else if (p === 'sources' && mode === 'generate') {
      $('#navMid').innerHTML = `Step <b>1</b> of ${GEN.STEPS.length + 2} · Source documents`;
      $('#nextBtn').disabled = !state.sources.length; $('#nextBtn').title = state.sources.length ? '' : 'Upload source documents first'; $('#nextBtn').textContent = 'Adviser queries →'; $('#backBtn').textContent = '← Home';
    } else {
      $('#navMid').innerHTML = i >= 0 ? `Step <b>${i + 1}</b> of ${order.length} · ${esc(names[p].replace(/^\d · /, ''))}` : '';
      $('#nextBtn').disabled = !(i >= 0 && i < order.length - 1) || !canLeave(p);
      $('#backBtn').textContent = i > 0 ? `← ${names[order[i - 1]].replace(/^\d · /, '')}` : '← Home';
      $('#nextBtn').textContent = i >= 0 && i < order.length - 1 ? `${names[order[i + 1]].replace(/^\d · /, '')} →` : 'Next →';
    }
    if (p === 'rates' && entering) { fillSettings(); if (typeof TPLUI !== 'undefined') TPLUI.render(); if (typeof ALTUI !== 'undefined') ALTUI.render(); if (typeof PRACUI !== 'undefined') PRACUI.render(); }
    if (p === 'templates' && entering && typeof TPLHUB !== 'undefined') TPLHUB.enter();
    if (p === 'knowledge') { try { renderLib(); } catch (e) { /* ignore */ } }
    if (p === 'generate' && typeof GEN !== 'undefined') GEN.render();
    try { if (p === 'queries') QRY.enter(); else if (p === 'generate') QRY.genBanner(); } catch (e) { /* queries not ready */ }
    if (item) { const row = document.querySelector(`[data-fid="${CSS.escape(item)}"]`); if (row) row.scrollIntoView({ block: 'center' }); }
    refreshSummaries(p);
    try { localStorage.setItem('apai:v70page', p); } catch (e) { /* private window */ }
  }
  function sevCounts(A) {
    const list = (A ? A.findings : []).filter(f => !isDismissed(f)), c = s => list.filter(f => f.severity === s).length;
    return { crit: c('Critical Breach'), major: c('Major Issue'), mod: c('Moderate Issue'), minor: c('Minor Issue'), boil: c('Boilerplate'), open: list.length, missing: A ? A.checklist.filter(x => x.status === 'missing').length : 0 };
  }
  function rail() {
    try { QRY.rail(); if (current === 'generate') QRY.genBanner(); } catch (e) { /* queries not ready */ }
    const A = state.A, c = sevCounts(A), sm = (k, t) => { const el = document.querySelector(`[data-small="${k}"]`); if (el) el.textContent = t; };
    const mod = k => document.querySelector(`.rail .mod[data-page="${k}"]`);
    sm('sources', state.sources.length ? `${state.sources.length} document${state.sources.length === 1 ? '' : 's'}${state.F && state.F.fields ? ` · ${state.F.fields.length} facts` : ''}` : 'fact find, request, statements');
    sm('final-soa', state.docName ? state.docName : isSample() ? 'sample SOA loaded' : 'the document to audit');
    sm('audit', state.userScanned ? `${c.crit} critical · ${c.major} major · ${c.mod} moderate` : 'not scanned yet');
    const sg = (A && A.strategies) || [], rv = sg.filter(x => STRAT.results[x.key]).length;
    sm('strategies', sg.length ? `${sg.length} found${rv ? ` · ${rv} reviewed` : ''}` : 'no recommendations found');
    const dn = Object.keys(DRAFT.items).length; sm('drafting', dn ? `${dn} draft${dn === 1 ? '' : 's'}` : 'wording for each gap');
    sm('remediation', state.remediated && state.R ? `${state.R.applied.length} fixes on a copy` : 'not run');
    sm('checklist', A ? `${A.checklist.filter(x => x.status !== 'missing').length} of ${A.checklist.length} found` : '');
    order.filter(p => p !== 'queries').forEach(p => { const m = mod(p); if (!m) return; m.classList.toggle('locked', locked(p)); m.classList.remove('done', 'warn', 'crit');
      if (p === 'sources' && state.sources.length) m.classList.add('done');
      if (p === 'final-soa' && state.docName && state.sources.length) m.classList.add('done');
      if (p === 'audit' && state.userScanned) m.classList.add(c.crit ? 'crit' : (c.major || c.mod || c.missing) ? 'warn' : 'done');
      if (p === 'strategies' && sg.length && rv === sg.length) m.classList.add('done');
      if (p === 'drafting' && dn) m.classList.add('done');
      if (p === 'remediation' && state.remediated) m.classList.add('done'); });
    const vb = $('#verdictBadge');
    if (vb) { if (state.userScanned && A) { const lv = c.crit ? 'crit' : (c.major || c.mod || c.missing) ? 'warn' : 'ok'; vb.className = 'badge verdictb ' + lv; vb.textContent = lv === 'crit' ? 'Verdict · Critical issues' : lv === 'warn' ? 'Verdict · Issues to review' : 'Verdict · No issues'; vb.hidden = false; } else vb.hidden = true; }
    const nb = $('#nextBtn'); if (nb && current !== 'generate' && current !== 'queries' && !(current === 'sources' && mode === 'generate')) { const i = order.indexOf(current); nb.disabled = !(i >= 0 && i < order.length - 1) || !canLeave(current); } if (nb && current === 'queries') nb.disabled = !canLeave('queries');
    if (typeof GEN !== 'undefined' && current === 'generate') {
      const gi = GEN.STEPS.indexOf(GEN.state.step), last = document.querySelector('#crumb span.arw:last-child');
      if (last && gi >= 0) last.textContent = `${gi + 3} · ${GEN.STEP_NAMES[GEN.state.step]}`;
      const nm = $('#navMid'); if (nm && gi >= 0) nm.innerHTML = `Step <b>${gi + 3}</b> of ${GEN.STEPS.length + 2} · ${esc(GEN.STEP_NAMES[GEN.state.step])}`;
      const bb = $('#backBtn'); if (bb) bb.textContent = gi > 0 ? `← ${GEN.STEP_NAMES[GEN.STEPS[gi - 1]]}` : '← Adviser queries';
      const nb3 = $('#nextBtn'); if (nb3) { nb3.textContent = GEN.nextLabel(); nb3.disabled = !GEN.canNext(); }
    }
    if (typeof GEN !== 'undefined') {
      const G = GEN.state, n = Object.keys(G.sections).length;
      if (current === 'sources' && mode === 'generate') { const nb2 = $('#nextBtn'); if (nb2) { nb2.disabled = !state.sources.length; nb2.title = state.sources.length ? '' : 'Upload source documents first'; } }
      const srcG = document.querySelector('.rail .set-gen .mod[data-page="sources"]'); if (srcG) srcG.classList.toggle('done', state.sources.length > 0);
      document.querySelectorAll('.rail .mod[data-gstep]').forEach(a => { const k = a.dataset.gstep; a.classList.toggle('cur', current === 'generate' && G.step === k && GEN.canReach(k) && !document.querySelector('.rail .mod[data-page="sources"].cur')); a.classList.toggle('locked', !GEN.canReach(k)); a.classList.toggle('done', (k === 'intake' && !!G.plan) || (k === 'map' && n > 0) || (k === 'draft' && n > 0)); });
      const gs = (k, t) => { const el = document.querySelector(`[data-gsmall="${k}"]`); if (el) el.textContent = t; };
      gs('intake', G.plan ? `${state.sources.length} document${state.sources.length === 1 ? '' : 's'} · instructions read` : state.sources.length ? `${state.sources.length} document${state.sources.length === 1 ? '' : 's'} · add instructions` : 'facts and instructions');
      gs('map', G.plan ? `${G.plan.recs.length} recommendation${G.plan.recs.length === 1 ? '' : 's'}` : 'one row per recommendation');
      gs('draft', n ? `${n} sections` : 'RG 175 sections');
      const s2 = document.querySelector('[data-small="sources2"]'); if (s2) s2.textContent = document.querySelector('[data-small="sources"]').textContent;
      if (current === 'generate') { $('#nextBtn').disabled = !GEN.canNext(); $('#nextBtn').textContent = GEN.nextLabel(); }
    }
  }
  /* ---- summaries: a rule-based one per page, and an External AI one on request ---- */
  const li = arr => arr.length ? `<ul class="sumlist">${arr.map(x => `<li>${x}</li>`).join('')}</ul>` : '';
  const grid = items => `<div class="sumgrid">${items.map(([n, l]) => `<div><b>${esc(String(n))}</b><span>${esc(l)}</span></div>`).join('')}</div>`;
  function local(p) {
    const A = state.A, F = state.F, c = sevCounts(A);
    if (p === 'sources') {
      if (!state.sources.length) return { html: '<p class="note">No source documents yet. Upload the fact find, request and statements, or load the sample.</p>', text: 'No source documents loaded.' };
      const conflicts = (A ? A.findings : []).filter(f => /^src-/.test(f.rule) && !isDismissed(f));
      const facts = F ? F.fields.slice(0, 12).map(f => `<b>${esc(f.label)}</b>${f.person ? ` (${esc(f.person)})` : ''}: ${esc(f.display)}`) : [];
      const goals = F ? F.objectives.map(o => esc(o.text)) : [];
      const text = `${F ? F.summary : ''} Facts: ${F ? F.fields.map(f => `${f.label}${f.person ? ' (' + f.person + ')' : ''}: ${f.display}`).join('; ') : ''}. Goals: ${F ? F.objectives.map(o => o.text).join('; ') : 'none'}. Advice areas: ${F ? F.areas.map(a => a.area).join(', ') : ''}. Conflicts: ${conflicts.map(f => f.issue).join('; ') || 'none'}.`;
      return { html: `${grid([[state.sources.length, 'documents'], [F ? F.fields.length : 0, 'facts found'], [goals.length, 'goals'], [conflicts.length, 'conflicts']])}<p class="summary">${esc(F ? F.summary : '')}</p><h3 style="margin:12px 0 4px">Key facts</h3>${li(facts)}${goals.length ? `<h3 style="margin:12px 0 4px">Goals</h3>${li(goals)}` : ''}${conflicts.length ? `<h3 style="margin:12px 0 4px">Conflicts between documents</h3>${li(conflicts.map(f => esc(f.issue)))}` : ''}`, text };
    }
    if (p === 'final-soa') {
      if (!A) return { html: '<p class="note">No document loaded.</p>', text: 'No document.' };
      const ss = scopeStatus(A, A.findings.filter(f => !isDismissed(f))), docLbl = A.docType === 'ROA' ? 'ROA' : 'SOA', cn = A.client ? A.client.names.join(' & ') : 'unidentified client';
      const items = ss.filter(x => x.present).map(x => `<b>${esc(x.label)}</b>: ${esc(x.text)}`);
      const text = `${docLbl} for ${cn}${state.docName ? ` (${state.docName})` : ''}. ${A.strategies.length} recommendations. Ongoing fees quoted: ${A.fees.map(f => fmt$(f.value)).join(', ') || 'none found'}. Sections present: ${ss.filter(x => x.present).map(x => x.label).join(', ')}. Not present: ${ss.filter(x => !x.present).map(x => x.label).join(', ') || 'none'}.`;
      return { html: `${grid([[docLbl, 'document type'], [A.strategies.length, 'recommendations'], [A.fees.length, 'fee figures'], [ss.filter(x => x.present).length + ' of ' + ss.length, 'areas present']])}<p class="summary"><b>${esc(docLbl)} for ${esc(cn)}</b>${state.docName ? ` · ${esc(state.docName)}` : ''}${isSample() ? ' · sample document' : ''}.</p><h3 style="margin:12px 0 4px">What the document contains</h3>${li(items)}`, text };
    }
    if (p === 'audit') {
      if (!state.userScanned) return { html: '<p class="note">Run the scan on the Audit page first.</p>', text: 'Not scanned yet.' };
      const list = A.findings.filter(f => !isDismissed(f)).slice(0, 8).map(f => `<span class="pill ${sevClass(f.severity)}">${esc(f.severity.replace(/ (Issue|Breach)$/, ''))}</span> ${esc(f.issue)}`);
      const head = c.crit ? 'Critical issues found' : (c.major || c.mod) ? 'Issues need review' : c.missing ? 'Required content missing' : c.minor ? 'Minor drafting issues only' : 'No issues found';
      const missing = A.checklist.filter(x => x.status === 'missing').map(x => esc(x.label || x.title || x.id));
      const text = `Verdict: ${head}. ${c.crit} critical, ${c.major} major, ${c.mod} moderate, ${c.minor} minor, ${c.missing} required items missing. Top findings: ${A.findings.filter(f => !isDismissed(f)).slice(0, 8).map(f => f.issue).join('; ')}.`;
      return { html: `${grid([[c.crit, 'critical'], [c.major, 'major'], [c.mod, 'moderate'], [c.minor, 'minor'], [c.missing, 'missing content']])}<p class="summary"><b>Verdict: ${esc(head)}.</b></p><h3 style="margin:12px 0 4px">Most serious findings</h3>${li(list)}${missing.length ? `<h3 style="margin:12px 0 4px">Required content not found</h3>${li(missing)}` : ''}`, text };
    }
    if (p === 'strategies') {
      const sg = (A && A.strategies) || [];
      if (!sg.length) return { html: '<p class="note">No recommendations were found in this document.</p>', text: 'No recommendations found.' };
      const vt = v => ({ appropriate: 'Appears appropriate', questionable: 'Questionable', not_appropriate: 'May not be appropriate', insufficient_information: 'Insufficient information' })[v] || 'Not reviewed';
      const rows = sg.map(x => { const r = STRAT.results[x.key], ev = Object.entries(x.evidence).filter(([, v]) => v === false).map(([k]) => k); return `<b>${esc(x.id)}</b> (${esc(x.areas.join(', ') || 'general')}): ${esc(x.text.slice(0, 140))}${x.text.length > 140 ? '…' : ''} — ${ev.length ? `missing: ${esc(ev.join(', '))}` : 'all explanations present'}${r ? ` · External AI: ${vt(r.verdict)}` : ''}`; });
      const text = rows.map(r => r.replace(/<[^>]+>/g, '')).join('\n');
      return { html: `${grid([[sg.length, 'recommendations'], [sg.filter(x => STRAT.results[x.key]).length, 'reviewed by External AI'], [sg.filter(x => Object.values(x.evidence).some(v => v === false)).length, 'with gaps']])}${li(rows)}`, text };
    }
    if (p === 'drafting') {
      const items = Object.values(DRAFT.items); if (!items.length) return { html: '<p class="note">No drafts yet. Use "Draft wording for all recommendations".</p>', text: 'No drafts yet.' };
      const tbc = items.reduce((n, it) => n + (String(it.text).match(/\[TBC/g) || []).length, 0);
      return { html: `${grid([[items.length, 'drafts'], [tbc, 'items marked [TBC] for the adviser'], [state.insertLog.length, 'inserted into the working copy']])}${li(items.map(it => esc(String(it.text).slice(0, 160)) + '…'))}`, text: `${items.length} drafts, ${tbc} [TBC] items. ${items.map(it => String(it.text).slice(0, 300)).join('\n')}` };
    }
    if (p === 'remediation') {
      if (!state.remediated || !state.R) return { html: '<p class="note">The simulation has not been run.</p>', text: 'Remediation not run.' };
      const cr = sevCounts(state.reA);
      return { html: `${grid([[state.R.applied.length, 'fixes applied to the copy'], [state.R.manual.length, 'need a person'], [cr.open, 'findings still open']])}${li(state.R.applied.slice(0, 10).map(a => esc(a.why || a.rule || String(a))))}`, text: `${state.R.applied.length} fixes applied, ${state.R.manual.length} manual items, ${cr.open} open findings remain.` };
    }
    if (p === 'report') {
      const parts = ['sources', 'final-soa', 'audit', 'strategies', 'drafting', 'remediation'].map(k => local(k).text).join('\n');
      return { html: `<p class="summary">${esc(local('audit').text)}</p><p class="note" style="margin-top:10px">The printed report carries the full detail: rules run, rates used, every open finding, every dismissal with its reason, External AI use and a sign-off block.</p>`, text: parts };
    }
    return { html: '', text: '' };
  }
  const extCache = {}, extNote = {};
  const keyFor = p => `${p}|${textHash(state.text || '')}|${state.sources.length}|${Object.keys(STRAT.results).length}|${Object.keys(DRAFT.items).length}|${state.remediated ? 1 : 0}`;
  function refreshSummaries(p) {
    const el = $(`#sum-local-${p}`); if (el) el.innerHTML = local(p).html;
    const ex = $(`#sum-ext-${p}`); if (ex) { const k = keyFor(p); ex.innerHTML = extCache[k] ? `<p class="summary" style="white-space:pre-wrap">${esc(extCache[k])}</p><p class="note">Written by the external AI from the on-device summary. Opinion to check.</p>` : extNote[p] ? `<p class="note${/^Could not|^The AI is still|^Nothing/.test(extNote[p]) ? ' warnflag' : ''}">${esc(extNote[p])}</p>` : '<p class="note">Not written yet. Click "Write summary with External AI" (1 request).</p>'; }
  }
  const PAGE_SUM_SYSTEM = `You write a short plain-English summary for an Australian paraplanner about one stage of an SOA/ROA review. Use only the DATA given; never invent facts, figures or findings. Australian English, under 130 words, specific to this client. Reply with JSON only: {"summary":"..."}`;
  async function extSummary(p) {
    if (AI.task) { alertNote(p, aiBusyText()); return; }
    if (!geminiReady()) { setDlg.showModal(); return; }
    const data = local(p).text; if (!data || data.length < 20) { alertNote(p, 'Nothing to summarise yet on this page.'); return; }
    const signal = aiBegin('pagesum'); alertNote(p, 'Writing the summary (1 request)…'); renderPrivacy();
    try {
      const out = await aiComplete(PAGE_SUM_SYSTEM, `STAGE: ${names[p]}\n${ratesBlock()}\n\nDATA:\n${data.slice(0, 9000)}`, { signal, ...writeOpts() });
      const j = jsonObj(out); extCache[keyFor(p)] = String((j && j.summary) || out).trim(); delete extNote[p];
    } catch (err) { alertNote(p, err.stopped ? 'Stopped before the summary was written.' : `Could not write the summary: ${err.message}`); aiEnd(); refreshSummaries(p); return; }
    aiEnd(); refreshSummaries(p); renderPrivacy();
  }
  function alertNote(p, msg) { extNote[p] = msg; const ex = $(`#sum-ext-${p}`); if (ex) ex.innerHTML = `<p class="note">${esc(msg)}</p>`; }
  function init() {
    const saved = (() => { try { return localStorage.getItem('apai:v70page'); } catch (e) { return null; } })();
    if (!location.hash && saved && names[saved]) location.hash = saved;
    addEventListener('hashchange', show);
    // every route to the home page asks first (logo, breadcrumb, Home button, Back to Home)
    document.addEventListener('click', e => { const a = e.target.closest('a[href="#home"]'); if (!a) return; e.preventDefault(); e.stopPropagation(); go('home'); }, true);
    // closing or reloading the tab: the browser shows its own Leave / Stay prompt (its wording cannot be changed)
    addEventListener('beforeunload', e => { if (window.__noWarn) return; const g = typeof GEN !== 'undefined' ? GEN.state : {}; if (state.sources.length || state.userScanned || g.plan || Object.keys(g.sections || {}).length) { e.preventDefault(); e.returnValue = 'Closing this tab may cause data loss'; return e.returnValue; } });
    { const hb = $('#homeBtn'); if (hb) hb.onclick = () => go('home'); }
    $('#clearAllBtn').onclick = () => $('#clearDlg').showModal();
    $('#clearGo').onclick = async () => {
      const keepSettings = !$('#clearSettingsToo').checked, keepLib = !$('#clearLibraryToo').checked;
      const keys = []; for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      keys.forEach(k => { if (keepSettings && k === 'apa:settings') return; if (keepLib && /^apa:lib|^apai:lib|knowledge/i.test(k)) return; try { localStorage.removeItem(k); } catch (e) { /* ignore */ } });
      try { sessionStorage.clear(); } catch (e) { /* ignore */ }
      if (!keepLib) { try { indexedDB.deleteDatabase('apai-memory'); } catch (e) { /* ignore */ } try { indexedDB.deleteDatabase('aussieparaplanner-library'); } catch (e) { /* ignore */ } }
      window.__noWarn = true; $('#clearDlg').close(); location.hash = 'home'; location.reload();
    };
    $('#backBtn').onclick = () => { if (current === 'generate') { if (GEN.state.step === 'intake') { go('queries'); return; }  GEN.prev(); show(); return; } if (current === 'queries' && mode === 'generate') { go('sources'); return; } if (current === 'sources' && mode === 'generate') { go('home'); return; } const i = order.indexOf(current); go(i > 0 ? order[i - 1] : 'home'); };
    $('#nextBtn').onclick = () => { if (current === 'generate') { GEN.next(); show(); return; } if (current === 'sources' && mode === 'generate') { if (!canLeave('sources')) return; GATE.add(GATE.g, 'sources'); go('queries'); return; } if (current === 'queries') { if (!canLeave('queries')) return; GATE.add(GATE.g, 'queries'); if (GEN.setStep('intake')) go('generate'); return; } const i = order.indexOf(current); if (i >= 0 && i < order.length - 1) { if (!canLeave(current)) return; GATE.add(GATE.r, current); go(order[i + 1]); } };
    document.querySelectorAll('.rail .mod[data-gstep]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); if (GEN.setStep(a.dataset.gstep)) { go('generate'); show(); } }));
    document.querySelectorAll('.subtabs').forEach(st => st.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { st.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); st.parentElement.querySelectorAll(':scope > .tab').forEach(t => t.classList.toggle('on', t.dataset.tab === b.dataset.tab)); if (b.dataset.tab !== 'work') refreshSummaries(current); })));
    document.addEventListener('click', e => { const b = e.target.closest('[data-extsum]'); if (b) extSummary(b.dataset.extsum); });
    ['#soaRunScan', '#runScan'].forEach(id => { const b = $(id); if (b) b.addEventListener('click', () => setTimeout(() => { if (state.userScanned && current !== 'audit') { if (current === 'final-soa') GATE.add(GATE.r, 'final-soa'); go('audit'); } }, 50)); });
    rail(); show();
  }
  return { go, back, show, rail, canLeave, refreshSummaries, local, init, get current() { return current; }, order, names };
})();
{ const _render = render; render = function () { _render.apply(this, arguments); try { V70.rail(); V70.refreshSummaries(V70.current); } catch (e) { console.warn('v70 shell', e); } }; }
/* v78: every "External AI" label follows the engine chosen in Rates & settings (Local AI or External AI), like the header badge */
const AILABELS = (() => {
  const SKIP = '#settingsDlg, .win[data-page="home"], .rail .mod[data-page="rates"], option, script, style, textarea, input, [data-keepai]';
  const seen = new WeakMap(); let mo = null, queued = false, last = null;
  const conv = (t, local) => local ? t.replace(/\bExternal AI\b/g, 'Local AI').replace(/\bthe external AI\b/g, 'the local AI').replace(/\bexternal AI\b/g, 'local AI') : t;
  const watch = () => { const root = document.getElementById('app'); if (root && mo) mo.observe(root, { childList: true, subtree: true, characterData: true }); };
  function run() {
    queued = false; const root = document.getElementById('app'); if (!root) return;
    const local = localProv(); last = local; if (mo) mo.disconnect();
    try {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => (/xternal AI/i.test(n.nodeValue) || seen.has(n)) && !(n.parentElement && n.parentElement.closest(SKIP)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
      const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
      for (const n of nodes) {
        const rec = seen.get(n); let base = n.nodeValue; if (rec && base === rec.shown) base = rec.orig;
        const out = conv(base, local); if (out !== n.nodeValue) n.nodeValue = out; seen.set(n, { orig: base, shown: out });
      }
      root.querySelectorAll('[title],[data-aiorig]').forEach(el => {
        if (el.closest(SKIP)) return; let base = el.getAttribute('title') || '';
        if (el.dataset.aiorig !== undefined && base === el.dataset.aishown) base = el.dataset.aiorig;
        if (!/xternal AI/i.test(base) && el.dataset.aiorig === undefined) return;
        const out = conv(base, local); if (out !== el.getAttribute('title')) el.setAttribute('title', out); el.dataset.aiorig = base; el.dataset.aishown = out;
      });
    } catch (e) { console.warn('AI labels', e); } finally { watch(); }
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  mo = new MutationObserver(queue); watch(); run();
  setInterval(() => { if (localProv() !== last) run(); }, 600);
  return { run };
})();

/* v79: the "Learn a template" card in Rates & settings */
