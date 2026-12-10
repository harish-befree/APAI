/* APAI | js/ui/audit.js
 * Owns: Audit view: scope status, next action, privacy indicator and AI progress.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Audit ---------- */
function runAudit() {
  computeFacts();
  const r = effRates(), st = state.settings, ctx = { meta: state.meta, ...spellCtx(), aiWord: w => AI.words.get(w), facts: state.F, stratAI: STRAT.results };
  state.A = analyse(state.text, r, st, ctx);
  state.R = remediate({ ...state.A, findings: state.A.findings.filter(f => !isDismissed(f)) }, r, st);
  state.reA = analyse(state.R.text, r, st, ctx);
  render();
  const words = [...new Set([...state.A.spellWords, ...state.reA.spellWords])];
  spellCheck(words).then(changed => { if (changed) runAudit(); });
}

const sevClass = s => s === 'Critical Breach' ? 'crit' : s === 'Major Issue' ? 'major' : s === 'Moderate Issue' ? 'mod' : s === 'Boilerplate' ? 'boil' : 'minor';
const locHtml = l => {
  const page = l.page !== null && l.page !== undefined && l.page !== '' ? (typeof l.page === 'number' || /^\d+$/.test(l.page) ? `Page ${l.page}` : /&/.test(l.page) ? `Pages ${l.page}` : l.page) : null;
  return page ? `<b>${esc(page)}</b><small>${esc(l.text)}</small>` : esc(l.text);
};

// Where a working-copy line is, in terms a reader can find in Word: page number and the section heading above it
function docWhere(ln0) {
  const A = state.A; if (!A || typeof A.whereLine !== 'function' || ln0 < 0) return '';
  const l = A.whereLine(ln0);
  return typeof rWhere === 'function' ? rWhere(l) : [l.page ? `Page ${l.page}` : '', l.text].filter(Boolean).join(' · ');
}
function render() {
  const r = effRates(), b = state.base;
  const status = b.ccSrc === 'loading' ? 'loading' : (b.ccSrc === 'live' ? 'live' : b.ccSrc === 'cached' ? 'cached' : (b.known ? 'builtin' : 'stale'));
  const statusText = { loading: 'Fetching current caps from ato.gov.au…', live: `Live from ato.gov.au${b.via && b.via !== 'direct' ? ` via ${b.via}` : ''}`,
    cached: `ATO fetch cached ${b.at ? new Date(b.at).toLocaleDateString('en-AU') : ''}`, builtin: 'ATO fetch unavailable: using built-in table',
    stale: `No table row for ${b.fy.label}: using FY${b.keyUsed} values. Set overrides.` }[status];
  const spellText = { off: 'Spelling: dictionary off', loading: 'Spelling: downloading dictionary…', ready: `Spelling: ${SPELL.name}`, error: `Spelling: built-in word list only (${SPELL.error})` }[SPELL.status];
  // Short labels so the rate bar fits on one line; the full wording is in each tooltip
  const statusShort = { loading: 'ATO: fetching…', live: 'ATO: live rates', cached: `ATO: cached ${b.at ? new Date(b.at).toLocaleDateString('en-AU') : ''}`, builtin: 'ATO: built-in rates', stale: `ATO: FY${b.keyUsed} rates (check)` }[status];
  const spellShort = { off: 'Spelling: off', loading: 'Spelling: loading…', ready: /australian/i.test(SPELL.name || '') ? 'Spelling: AU dictionary' : `Spelling: ${String(SPELL.name || 'dictionary').replace(/ dictionary$/i, '')}`, error: 'Spelling: basic list' }[SPELL.status];
  const fyShort = b.fy.label.replace(/^FY(\d{4})\/\d\d(\d\d)$/, 'FY$1/$2');
  const ru = state.A && state.A.ratesUsed, shownRates = ru ? { ...r, cc: ru.cc, ncc: ru.ncc, sg: ru.sg, tbc: ru.tbc } : r;
  $('#rateBar').innerHTML = `<span title="${esc(statusText)}"><span class="dot ${status}"></span>${esc(statusShort)}</span>
    <span title="${ru && ru.short !== fyShort ? `Today is in ${esc(b.fy.label)}, but the audit checks figures as at the SOA's date, so it uses ${esc(ru.fyLabel)}` : `Financial year framework: ${esc(b.fy.label)}`}"><strong>${esc(ru ? ru.short : fyShort)}</strong>${ru && ru.short !== fyShort ? ' <small>(SOA date)</small>' : ''}</span>
    <span title="Concessional contributions cap${r.manual.includes('cc') ? ' (your override)' : ''}">Concessional <strong>${fmt$(shownRates.cc)}</strong>${r.manual.includes('cc') ? '*' : ''}</span>
    <span title="Non-concessional contributions cap${r.manual.includes('ncc') ? ' (your override)' : ''}">Non-concessional <strong>${fmt$(shownRates.ncc)}</strong>${r.manual.includes('ncc') ? '*' : ''}</span>
    <span title="Super Guarantee rate">SG <strong>${shownRates.sg}%</strong></span><span title="General transfer balance cap">TBC <strong>${fmt$(shownRates.tbc)}</strong></span>
    <span title="${esc(spellText)}"><span class="dot ${SPELL.status === 'ready' ? 'live' : SPELL.status === 'loading' ? 'loading' : SPELL.status === 'error' ? 'builtin' : ''}"></span>${esc(spellShort)}</span>
    <button class="rate-refresh${status === 'loading' ? ' spinning' : ''}" id="rateRefresh" title="Fetch the latest caps and rates from the ATO"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 13a8 8 0 0 0 14.3 4.9L20 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4 4v4h4M20 20v-4h-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>${dotRing()}Refresh rates</button>`;
  $('#rateRefresh').onclick = refreshRates;

  const rem = state.remediated, A = rem ? state.reA : state.A;
  const inGroup = f => state.group === 'ALL' || (state.group === 'LANGUAGE' ? f.kind === 'language' : f.kind !== 'language');
  const list = A.findings.filter(f => !isDismissed(f)), dismissedList = A.findings.filter(isDismissed);
  state.shown = new Map(A.findings.map(f => [String(f.id), f]));
  const count = s => list.filter(f => f.severity === s).length;
  const crit = count('Critical Breach'), major = count('Major Issue'), mod = count('Moderate Issue'), minor = count('Minor Issue'), boil = count('Boilerplate');
  const missing = A.checklist.filter(c => c.status === 'missing').length;
  const manualLeft = rem ? state.R.manual.length : 0;
  setShield();
  const v = $('#verdict');
  v.className = 'verdict ' + (crit ? 'crit' : (major || mod || missing) ? 'warn' : 'ok');
  const docLbl = A.docType === 'ROA' ? 'ROA' : 'SOA';
  const cn = A.client ? A.client.names.join(' & ') : 'unidentified client';
  const head = rem ? (list.length ? `Remediated copy: ${list.length} finding${list.length > 1 ? 's' : ''} still open` : manualLeft ? 'Remediated copy: automated findings resolved' : `Remediated ${docLbl} passes all automated checks`)
    : crit ? 'Audit complete: critical issues found' : (major || mod) ? 'Audit complete: issues need review' : missing ? 'Audit complete: required content missing' : minor ? 'Audit complete: minor drafting issues only' : boil ? 'Audit complete: placeholders still to complete' : 'Audit complete: no issues found';
  const cnt = (n, label, cls) => `<span class="${cls}${n ? '' : ' zero'}"><b>${n}</b> ${label}</span>`;
  const nx = nextAction(A, { crit, major, mod, minor, boil, missing, open: list.length, manualLeft });
  v.innerHTML = `${isSample() ? SAMPLE_WARN : ''}<p class="eyebrow">Review summary</p><div class="sum-top"><h2>${esc(head)}</h2><span class="sum-doc">${esc(docLbl)} for ${esc(cn)}${state.docName ? ` (${esc(state.docName)})` : ''}, checked against ${esc(A.rateBasis ? A.rateBasis.label : b.fy.label)} rates${A.rateBasis && /SOA/.test(A.rateBasis.why) ? ' (as at the SOA date)' : ''}</span></div>
    <div class="counts" aria-label="Findings by severity">${cnt(crit, 'Critical', 'c-crit')}${cnt(major, 'Major', 'c-major')}${cnt(mod, 'Moderate', 'c-mod')}${cnt(minor, 'Minor', 'c-minor')}${cnt(missing, 'Missing content', 'c-info')}${cnt(boil, 'Boilerplates and placeholders', 'c-boil')}${dismissedList.length ? `<span class="zero"><b>${dismissedList.length}</b> Not an issue</span>` : ''}</div>
    <div class="nextstep"><span><b>Next:</b> ${esc(nx.text)}</span>${nx.btn ? `<button class="btn primary" data-next="${nx.act}">${esc(nx.btn)}</button>` : ''}</div>
    <div id="sumProg"></div>
    ${rem ? `<p class="note">${state.R.applied.length} edits were applied to a copy and re-scanned. ${manualLeft ? `${manualLeft} item${manualLeft > 1 ? 's need' : ' needs'} a person to draft or evidence. ` : ''}The original is unchanged until you apply the fixes.</p>` : '<p class="note">Automated checks support, and do not replace, paraplanner and compliance review. Confirm each finding before treating it as a breach.</p>'}`;

  document.body.classList.toggle('is-sample', isSample()); renderSoaCard();
  const sx = $('#soaAiExtract'); if (sx) { const sv = AI.task ? null : savedSoaRunForText(); sx.textContent = AI.task === 'soaFacts' ? 'Stop extraction' : sv ? `Resume SOA extraction (${sv.done.length} of ${sv.total} parts saved)` : 'Extract SOA data with External AI'; }
  const sc = $('#soaCrossCheck'); if (sc) { sc.disabled = !state.soaData || !!AI.task && AI.task !== 'soaCheck'; sc.textContent = AI.task === 'soaCheck' ? 'Stop cross-check' : 'Cross-check SOA data'; }
  const sr = $('#soaRunScan'); if (sr) sr.disabled = !state.text.trim();
  renderSources();
  renderStrategies();
  renderDrafts();
  const ss = scopeStatus(A, list);
  $('#scope').innerHTML = ss.map(x => `<span class="${x.present ? 'on' : ''}"><i class="lvl ${x.level}" aria-hidden="true"></i><b>${esc(x.label)}</b>: ${esc(x.text)}</span>`).join('');
  const worst = ss.some(x => x.level === 'crit') ? 'crit' : ss.some(x => x.level === 'warn') ? 'warn' : 'ok';
  const names = lv => ss.filter(x => x.level === lv).map(x => x.label.replace(/ \(.*\)$/, '').replace(/ \/.*$/, ''));
  $('#scopeHead').innerHTML = `<i class="lvl ${worst}" aria-hidden="true"></i>${esc(worst === 'crit' ? `Needs attention: ${names('crit').join(', ')}` : worst === 'warn' ? `Check: ${names('warn').join(', ')}` : 'All areas in this document checked, no serious findings')}`;

  $('#logTitle').textContent = rem ? `Audit log: remediated copy (${list.length} open)` : `Audit log (${list.length} finding${list.length === 1 ? '' : 's'})`;
  const d = state.meta && state.meta.docx;
  $('#logSub').textContent = A.hasPages ? `Page numbers come from ${A.pageSource}${d ? `: ${d.pageCount} pages` : ''}.${d && !d.hasRendered ? ' Open and save the file in Word for exact page numbers.' : ''}` :
    'No page information in this text. Upload the .docx, or include the "Page X of Y" footer lines when pasting, to get page numbers.';
  const sevOk = f => state.filter === 'ALL' || (state.filter === 'CRIT_MAJOR' ? /Critical|Major/.test(f.severity) : f.severity === state.filter);
  const shown = list.filter(f => sevOk(f) && inGroup(f));
  const SEV_ORDER = [['Critical Breach', 'Critical'], ['Major Issue', 'Major'], ['Moderate Issue', 'Moderate'], ['Minor Issue', 'Minor']];
  const groupsHtml = SEV_ORDER.map(([sev, label]) => [label, shown.filter(f => f.severity === sev)])
    .concat([['Informational', shown.filter(f => f.severity !== 'Boilerplate' && !SEV_ORDER.some(([sv]) => sv === f.severity))], ['Boilerplates and placeholders', shown.filter(f => f.severity === 'Boilerplate')]])
    .filter(([, fs]) => fs.length)
    .map(([label, fs], gi, arr) => {
      // Critical is always shown. Major is open by default; lower groups open on request (or when they are all there is, or a filter selects them).
      const open = label === 'Critical' || state.filter !== 'ALL' || (state.logOpen[label] ?? (label === 'Major' || !arr.some(([l]) => l === 'Critical' || l === 'Major') && gi === 0));
      const headBtn = label === 'Critical' ? '' : ` <button class="linkbtn" data-sevgrp="${label}" aria-expanded="${open}">${open ? 'Hide' : `Show ${fs.length} ${label.toLowerCase()} finding${fs.length > 1 ? 's' : ''}`}</button>`;
      return `<tr class="sevhead"><td colspan="7">${esc(label)} (${fs.length})${headBtn}</td></tr>` + (!open ? '' : fs.map(f => {
      const ai = aiOf(f), conf = state.confirmed.has(fKey(f));
      const meta = [f.conf ? `Confidence: ${f.conf}` : '', !rem && f.fixable ? 'Auto-fix available in the simulation' : (f.fixMode === 'review' && !f.fixAllowed ? 'Auto-fix off for this rule (Settings)' : ''), conf ? 'Confirmed by you' : '', ai && ai.verdict === 'real' ? 'External AI agrees' : ai && ai.verdict === 'unsure' ? 'External AI unsure' : ''].filter(Boolean);
      return `<tr class="sev-${sevClass(f.severity)}">
          <td class="num">${f.id}</td>
          <td><b>${esc(f.report)}</b><small>${esc(f.category)}</small></td>
          <td class="loc">${locHtml(f.loc)}</td>
          <td>${esc(f.issue)}<small>${esc(f.ref)}</small></td>
          <td><span class="fig found">${esc(f.found)}</span></td>
          <td><span class="fig expected">${esc(f.expected)}</span></td>
          <td><span class="pill ${sevClass(f.severity)}">${esc(f.severity)}</span>${meta.map(m => `<small class="meta">${esc(m)}</small>`).join('')}${!rem ? `<div style="margin-top:6px;white-space:nowrap"><button class="xbtn" data-fb="${f.id}">Not an issue</button> <button class="xbtn" data-conf="${f.id}">${conf ? 'Unconfirm' : 'Confirm'}</button></div>` : ''}</td></tr>`;
    }).join(''));
    }).join('');
  const allOpenNow = ['Major', 'Moderate', 'Minor', 'Informational', 'Boilerplates and placeholders'].every(l => state.logOpen[l] === true);
  $('#logExpand').textContent = allOpenNow ? 'Collapse to critical and major' : 'Show all';
  state.printList = shown.filter(f => { const lab = f.severity === 'Boilerplate' ? 'Boilerplates and placeholders' : (SEV_ORDER.find(([sv]) => sv === f.severity) || [, 'Informational'])[1]; return lab === 'Critical' || state.filter !== 'ALL' || (state.logOpen[lab] ?? lab === 'Major'); });
  state.printCount = { shown: state.printList.length, all: list.length };
  $('#logBody').innerHTML = shown.length ? `<table>
      <thead><tr><th>#</th><th>Report / category</th><th>Location</th><th>Issue and reference</th><th>Figure / text found</th><th>Expected figure / source</th><th>Severity</th></tr></thead>
      <tbody>${groupsHtml}</tbody></table>` : `<div class="empty">${list.length ? 'No findings match these filters.' : rem ? 'No automated findings remain in the remediated copy.' : 'No automated findings. Check the content checklist below.'}</div>`;

  $('#dismissedBody').innerHTML = dismissedList.length ? `<details class="dismissed"><summary>${dismissedList.length} finding${dismissedList.length > 1 ? 's' : ''} marked as not an issue (not counted, not auto-fixed)</summary>
      <ul>${dismissedList.map(f => { const d = dismissal(f); return `<li><b>${esc(f.loc.page ? 'Page ' + f.loc.page : sectionShort(f.loc.text))}: ${esc(f.issue)}</b><br>Dismissed by ${esc(d.by)}${d.scope ? ` (${esc(d.scope)})` : ''}: ${esc(d.reason)} <button class="xbtn" data-restore="${f.id}">Restore</button></li>`; }).join('')}</ul></details>` : '';
  renderPrecision();
  $('#aiStatus').textContent = AI.status || (!geminiReady() ? '' : `External AI ready (${state.settings.aiModel}). Use the button to review ambiguous findings.`);
  $('#aiReview').disabled = !!AI.task && AI.task !== 'review';
  $('#aiTriage').disabled = !!AI.task;
  $('#aiReview').textContent = AI.task === 'review' ? 'Stop AI review' : !geminiReady() ? 'Set up External AI review' : (AI.verdicts.size || AI.words.size) ? 'Continue AI review' : (claudeOn() ? 'Verify every finding with External AI' : 'Ask External AI about ambiguous findings');
  $('#remCard').classList.toggle('hidden', !rem);
  if (rem) {
    const R = state.R, pages = buildPageMap(state.A.lines, state.meta).pages;
    const rank = { 'Critical Breach': 0, 'Major Issue': 1, 'Moderate Issue': 2, 'Minor Issue': 3, 'Boilerplate': 5 };
    const origAt = ln => state.A.findings.filter(f => f.loc.line === ln && !isDismissed(f));
    const stillAt = ln => state.reA.findings.filter(f => f.loc.line === ln);
    // An edit on a line with no finding of its own (e.g. a second mention of a wrong name) is linked to the finding it fixes
    const relatedTo = c => state.A.findings.filter(f => !isDismissed(f) && c.why.some(w => w.startsWith(f.category + ':')));
    const rows = R.changes.map(c => { const o = origAt(c.line), st2 = stillAt(c.line), left = o.filter(f => st2.some(x => x.rule === f.rule)), rel = o.length ? [] : relatedTo(c);
      const sev = o.length ? o : rel;
      return { c, o, left, rel, top: sev.length ? Math.min(...sev.map(f => rank[f.severity] ?? 4)) : 4 }; }).sort((x, y) => x.top - y.top || x.c.line - y.c.line);
    const sevName = r => ['Critical', 'Major', 'Moderate', 'Minor', 'Supporting change'][r];
    // Drafts inserted from the drafting assistant are changes to the uploaded SOA too: list them as insertions
    const tl = String(state.text || '').split('\n');
    const drafts = (state.insertLog || []).map(x => {
      const at = x.text ? String(state.text || '').indexOf(x.text) : -1;
      const ln = at >= 0 ? String(state.text).slice(0, at).split('\n').length - 1 : tl.findIndex(l => l.trim() && l.trim() === x.first);
      const body = x.text || (ln >= 0 ? (() => { const out = []; for (let k = ln; k < tl.length && (tl[k].trim() || (tl[k + 1] || '').trim() && out.length < 400); k++) out.push(tl[k]); return out.join('\n'); })() : x.first);
      return { x, ln, body, tbc: (String(body).match(/\[TBC:/g) || []).length };
    }).sort((a, b) => a.ln - b.ln);
    const draftHtml = drafts.length ? `<h3 style="font-size:14px;margin:4px 0 6px">Drafts inserted into the working copy (${drafts.length})</h3>
      <p class="note">Added from the drafting assistant. The Word download shows each one as a tracked insertion with an APAI comment.</p>
      <div class="diff">${drafts.map(({ x, ln, body, tbc }) => `<div class="diff-row">
          <header><b>Inserted</b>: ${esc(x.id)} (${esc(x.area)})${ln >= 0 ? ` · ${esc(docWhere(ln))}${(() => { const pv = tl.slice(0, ln).filter(s => s.trim()).pop(); return pv ? `, after “${esc(rShort(pv.replace(/\t/g, ' ').trim(), 60))}”` : ''; })()}` : ''}${x.when ? ` · ${esc(x.when)}` : ''}</header>
          <div class="dlabel">Inserted wording</div><pre class="ins">${esc(body)}</pre>
          <div class="dresult"><b>Result:</b> ${tbc ? `${tbc} [TBC] item${tbc === 1 ? '' : 's'} still to complete before issue.` : 'no [TBC] items left; review before issue.'}</div></div>`).join('')}</div>
      <h3 style="font-size:14px;margin:18px 0 6px">Automatic fixes (${rows.length})</h3>` : '';
    $('#remBody').innerHTML = draftHtml + `<div class="diff">${rows.length ? rows.map(({ c, o, left, rel, top }) => `<div class="diff-row">
          <header><b>${sevName(top)}</b>: ${esc(docWhere(c.line - 1) || 'Whole document')}</header>
          <div class="dlabel">Original wording</div><pre class="del">${esc(c.before)}</pre>
          <div class="dlabel">Suggested wording</div><pre class="ins">${esc(c.after)}</pre>
          <div class="dresult"><b>Result:</b> ${o.length ? (left.length ? `${o.length - left.length} of ${o.length} issue${o.length > 1 ? 's' : ''} resolved; still flagged: ${esc(left.map(f => f.issue).join('; ').slice(0, 200))}` : `issue${o.length > 1 ? 's' : ''} resolved: ${esc(o.map(f => f.issue).join('; ').slice(0, 220))}`) : rel.length ? `part of the fix for: ${esc(rel.map(f => f.issue).join('; ').slice(0, 200))}` : 'supports a fix elsewhere (for example a recalculated total).'}</div>
          ${c.why.length ? `<ul>${c.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</div>`).join('') : `<p class="note">No automatic edits were needed${drafts.length ? ' beyond the inserted drafts' : ''}.</p>`}</div>
      ${R.manual.length ? `<h3 style="font-size:14px;margin:18px 0 6px">Needs manual remediation (${R.manual.length})</h3><ul class="manual">${R.manual.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}`;
  }
  $('#checkTitle').textContent = A.docType === 'ROA' ? 'ROA content checklist' : 'RG 175 content checklist';
  $('#checks').innerHTML = A.checklist.map(c => `<div class="check ${c.status}"><span class="mark" aria-hidden="true">${c.status === 'ok' ? '✓' : c.status === 'missing' ? '!' : '–'}</span>
      <div><b>${esc(c.label)}</b><span>${c.status === 'ok' ? 'Found' : c.status === 'missing' ? 'Not found' : 'Not applicable'} (${esc(c.ref)})</span></div></div>`).join('');
  const btn = $('#toggleRemediate'); btn.setAttribute('aria-pressed', String(rem)); btn.textContent = rem ? `Viewing remediated ${docLbl}` : `Simulate remediated ${docLbl}`;
  applyCollapse(A);
  renderPrivacy();
  updateProgUI();
}

/* ---------- Scope status: green = checked and clear, yellow = findings or not cross-checked, red = critical finding or required content missing, grey = not applicable ---------- */
const AREA_TO_SCOPE = { 'Super rollover / consolidation': 'Superannuation & contributions', 'Super contributions': 'Superannuation & contributions', 'Personal insurance': 'Personal insurance',
  'Retirement planning': 'Cashflow / retirement projections', 'Transition to retirement': 'Pension / retirement income', 'Retirement income / pension': 'Pension / retirement income', 'Investment portfolio': 'Portfolio / CALM allocation' };
function scopeOf(f) {
  if (f.report === 'Portfolio / CALM' || f.rule === 'no-profile' || f.rule === 'src-risk') return 'Portfolio / CALM allocation';
  if (f.report === 'Superannuation' || f.rule === 'src-salary' || f.rule === 'src-balance' || f.rule === 'src-fund-missing') return 'Superannuation & contributions';
  if (f.report === 'Pension') return 'Pension / retirement income';
  if (f.report === 'Cashflow projections' || f.rule === 'src-retire') return 'Cashflow / retirement projections';
  if (f.report === 'Fee disclosure' || (f.rule === 'src-instruction' && /fee/i.test(f.issue))) return 'Fee disclosure';
  if (f.rule === 'src-ins-roll' || f.rule === 'src-dependants') return 'Personal insurance';
  if (f.report === 'Strategy review' || f.report === 'Strategy review (External AI)') { const sg = (state.A.strategies || []).find(x => f.issue.includes(`Strategy ${x.id} `) || f.issue.includes(`strategy ${x.id}`)); return sg && sg.areas[0] ? AREA_TO_SCOPE[sg.areas[0]] || null : null; }
  if (f.report === 'Source reconciliation' || f.report === 'Source documents') return 'Source documents (fact find, request, statements)';
  return null;
}
function scopeStatus(A, list) {
  const requested = new Set((state.F ? state.F.areas : []).map(a => AREA_TO_SCOPE[a.area]).filter(Boolean));
  return A.scope.map(sc => {
    const fs = list.filter(f => scopeOf(f) === sc.label);
    const c = fs.filter(f => f.severity === 'Critical Breach').length, mj = fs.filter(f => /Major|Moderate/.test(f.severity)).length;
    const base = sc.present ? `checked${sc.note ? `, ${sc.note}` : ''}` : sc.skipText;
    if (sc.present) return { ...sc, level: c ? 'crit' : mj ? 'warn' : 'ok', text: fs.length ? `${base}; ${fs.length} finding${fs.length > 1 ? 's' : ''}${c ? ` (${c} critical)` : ''}` : base };
    if (/^Fee disclosure/.test(sc.label)) return { ...sc, level: 'crit', text: 'not found. Fees and remuneration must be disclosed' };
    if (requested.has(sc.label)) return { ...sc, level: 'crit', text: 'requested in the source documents but not in this document' };
    if (/^Source/.test(sc.label)) return { ...sc, level: 'warn', text: 'none uploaded, so the SOA was not checked against the client\'s facts' };
    return { ...sc, level: 'na', text: sc.skipText };
  });
}

/* ---------- Next action: the user should never have to work out the next step ---------- */
function nextAction(A, c) {
  if (state.remediated) return c.open ? { text: `${c.open} finding${c.open > 1 ? 's remain' : ' remains'} in the remediated copy.`, btn: 'Review remaining issues', act: 'reviewAll' }
    : { text: `the remediated copy passes the automated checks${c.manualLeft ? `, with ${c.manualLeft} manual item${c.manualLeft > 1 ? 's' : ''} below` : ''}. Apply the fixes to the working copy.`, btn: 'Apply fixes to working copy', act: 'apply' };
  const cm = c.crit + c.major;
  if (cm) return { text: `${cm} critical and major issue${cm > 1 ? 's need' : ' needs'} attention${c.crit ? `, including ${c.crit} critical` : ''}.`, btn: 'Review critical and major issues', act: 'reviewCM' };
  if (!state.sources.length) return { text: "no critical or major issues in the SOA itself. Upload the fact find and SOA request to check it against the client's facts.", btn: 'Upload source documents', act: 'upload' };
  if (c.missing) return { text: `${c.missing} required disclosure${c.missing > 1 ? 's were' : ' was'} not found.`, btn: 'Review the content checklist', act: 'checklist' };
  const gaps = A.findings.filter(f => f.rule === 'strat-gaps' && !isDismissed(f)).length;
  if (gaps) return { text: `no critical or major issues. ${gaps} drafting improvement${gaps > 1 ? 's are' : ' is'} available for the recommendations.`, btn: 'Open drafting assistant', act: 'draft' };
  if (c.mod + c.minor) return { text: `no critical or major issues. ${c.mod + c.minor} moderate and minor item${c.mod + c.minor > 1 ? 's' : ''} to review.`, btn: 'Review remaining issues', act: 'reviewAll' };
  if (c.boil) return { text: `no other issues. ${c.boil} placeholder${c.boil > 1 ? 's are' : ' is'} still to complete before the document is issued.`, btn: 'Review placeholders', act: 'reviewAll' };
  return { text: 'no issues found by the automated checks. Confirm the content checklist, then sign off.', btn: 'Review the content checklist', act: 'checklist' };
}
const nextLine = (text, btn, act) => `<p class="nextline"><span><b>Next:</b> ${esc(text)}</span>${btn ? `<button class="btn" data-next="${act}">${esc(btn)}</button>` : ''}</p>`;
function goTo(sel) { const el = document.querySelector(sel); if (el) el.scrollIntoView({ block: 'start' }); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-next]'); if (!b) return;
  const act = b.dataset.next;
  if (act === 'reviewCM' || act === 'reviewAll') { state.filter = act === 'reviewCM' ? 'CRIT_MAJOR' : 'ALL'; state.group = 'ALL'; $('#filter').value = state.filter; $('#groupFilter').value = 'ALL'; render(); goTo('#logBody'); }
  else if (act === 'upload') $('#srcInput').click();
  else if (act === 'audit') $('#openAudit').click();
  else if (act === 'checklist') { state.collapse.check = false; render(); goTo('#checkCard'); }
  else if (act === 'draft') { state.collapse.draft = false; if (!Object.keys(DRAFT.items).length) draftAll(false); else render(); goTo('#draftCard'); }
  else if (act === 'strat') { state.collapse.strat = false; render(); goTo('#stratCard'); }
  else if (act === 'apply') $('#loadRem').click();
  else if (act === 'copyDrafts') $('#draftCopyAll').click();
});

/* ---------- Collapsible secondary sections (critical findings are never hidden: the summary and audit log always show) ---------- */
state.collapse = {};
function collapseDefault(k, A) {
  if (k === 'scope') return true;
  if (k === 'check') return !A.checklist.some(c => c.status === 'missing');
  if (k === 'strat') return !(Object.keys(STRAT.results).length || AI.task === 'strat' || AI.task === 'chat');
  if (k === 'draft') return !Object.keys(DRAFT.items).length;
  return false;
}
function collapseNote(k, A) {
  if (k === 'scope') { const on = A.scope.filter(x => x.present); return `${on.length} of ${A.scope.length} areas present.`; }
  if (k === 'check') { const ap = A.checklist.filter(c => c.status !== 'na'), ok = ap.filter(c => c.status === 'ok').length; return `${ok} of ${ap.length} required disclosures found${ap.length - ok ? `, ${ap.length - ok} missing` : ''}.`; }
  if (k === 'strat') { const n = (A.strategies || []).length, gaps = A.findings.filter(f => f.rule === 'strat-gaps').length, rv = (A.strategies || []).filter(x => STRAT.results[x.key]).length; return `${n} recommendation${n === 1 ? '' : 's'} found${gaps ? `, ${gaps} missing explanations` : ''}${rv ? `, ${rv} reviewed by the External AI` : ''}.`; }
  if (k === 'draft') { const n = (A.strategies || []).length, d = (A.strategies || []).filter(x => DRAFT.items[x.key]).length; return d ? `${d} of ${n} drafted.` : `Nothing drafted yet for ${n} recommendation${n === 1 ? '' : 's'}.`; }
  if (k === 'src') return state.sources.length ? `${state.sources.length} document${state.sources.length > 1 ? 's' : ''} used for the checks. ${state.F ? state.F.summary.slice(0, 160) + (state.F.summary.length > 160 ? '…' : '') : ''}` : 'No source documents yet.';
  if (k === 'rem') return `${state.R.applied.length} edits, ${state.R.manual.length} manual item${state.R.manual.length === 1 ? '' : 's'}.`;
  return '';
}
function applyCollapse(A) {
  document.querySelectorAll('[data-ckey]').forEach(sec => {
    const k = sec.dataset.ckey, c = state.collapse[k] ?? collapseDefault(k, A);
    sec.classList.toggle('collapsed', !!c);
    const btn = sec.querySelector('[data-collapse]'); if (btn) { btn.setAttribute('aria-expanded', String(!c)); btn.title = c ? 'Show this section' : 'Hide this section'; }
    const note = sec.querySelector('.cnote'); if (note) note.textContent = c ? collapseNote(k, A) : '';
  });
}
document.addEventListener('click', e => {
  // A click anywhere on a collapsible section's header bar toggles it, except on its own buttons and fields
  const hdr = e.target.closest('[data-ckey] > .card-h'); if (!hdr) return;
  if (e.target.closest('button:not([data-collapse]), a, input, select, textarea, label, [data-next]')) return;
  const b = hdr;
  const sec = b.closest('[data-ckey]'); state.collapse[sec.dataset.ckey] = !sec.classList.contains('collapsed'); render();
});

/* ---------- Privacy indicator ---------- */
function renderPrivacy() {
  const el = $('#privacy'); if (!el) return;
  const s0 = state.settings, prov = s0.aiProvider || 'off';
  const on = prov === 'gemini' || prov === 'claude', local = prov === 'ollama' || prov === 'openai';
  govLoad(); const L = govLimits();
  const usage = on && prov !== 'claude' ? `Requests today: ${GOV.count}${L.rpd ? ` of ${L.rpd}` : ''}` : '';
  el.className = 'privacy' + (on ? ' warn' : '');
  el.innerHTML = on ? `<span aria-hidden="true">⚠</span> External AI is on${geminiReady() ? '' : ' (not ready: key or confirmation missing)'}. Text from the document is sent to the external AI provider when you run an AI step${AI.task ? `, working on ${esc(aiTaskName())}` : ''}. ${usage}`
    : local ? `<span class="dot live" aria-hidden="true"></span>On this device. Local AI (${esc(localName())})${localReady() ? ' ready, no request limits' : ' not ready: set a localhost address and a model in Rates & settings'}${AI.task ? `, working on ${esc(aiTaskName())}` : ''}`
    : `<span class="dot live" aria-hidden="true"></span>On this device. External AI off`;
  el.title = on ? 'AI steps send text to the external AI provider you chose, using your API key. Requests are spaced to stay inside the allowances set in Rates & settings.'
    : local ? 'AI steps run on a model installed on this computer. Nothing is sent over the internet.'
    : 'Documents are analysed in this browser. The only downloads are the public ATO caps page, the spelling dictionary and the PDF reader.';
  const bt = $('#bbBadgeText'), bb = $('#bbBadge'); setTimeout(aiDot, 0);
  if (bt) bt.textContent = on ? 'AI Review' : local ? 'Local AI' : 'On this device';
  if (bb) { bb.classList.toggle('ext', on); bb.classList.toggle('loc', local); bb.title = on ? `External AI review is on. ${usage}` : local ? `${localName()} on this computer handles the AI steps. Nothing is uploaded` : 'Documents are read and checked in this browser; nothing is uploaded'; }
  document.querySelectorAll('.subtabs [data-tab="ext"]').forEach(b => { const t = b.childNodes[b.childNodes.length - 1]; if (t && t.nodeType === 3) t.textContent = local ? 'Summary · Local AI' : 'Summary · External AI'; });
}

/* ---------- AI progress: bar, count, elapsed and time left ---------- */
const AI_TASK_NAMES = { embed: 'indexing the reference library', facts: 'reading source documents', soaFacts: 'extracting SOA data', soaCheck: 'cross-checking SOA data', review: 'reviewing findings', strat: 'reviewing strategies', chat: 'answering a question', draft: 'polishing a draft', summary: 'writing the client summary', lib: 'answering from the library', genparse: 'reading the adviser instructions', genpolish: 'polishing the generated SOA', pagesum: 'writing a page summary' };
const AI_TASK_PAGE = { embed: 'knowledge', facts: 'sources', summary: 'sources', soaFacts: 'final-soa', soaCheck: 'final-soa', review: 'audit', strat: 'strategies', chat: 'strategies', draft: 'drafting', lib: 'knowledge', genparse: 'generate', genpolish: 'generate' };
const AI_PAGE_LABEL = { sources: 'Sources', 'final-soa': 'Final SOA', audit: 'Audit', strategies: 'Strategies', drafting: 'Drafting', knowledge: 'Knowledge', generate: 'Generate' };
const aiTaskName = () => AI_TASK_NAMES[AI.task] || 'a task';
// The one-line explanation used wherever a second task is refused: names the task and where to watch or stop it
const aiBusyText = () => { const pg = AI_TASK_PAGE[AI.task]; return `The AI is still ${aiTaskName()}${pg ? ` (its progress is on the ${AI_PAGE_LABEL[pg]} page, Work tab)` : ''}. Wait for it to finish, or press Stop on the orange chip at the top of the page.`; };
// Header chip: shows the running task on every page, jumps to it, and can stop it
function renderTaskChip() {
  let el = document.getElementById('aiTaskChip');
  if (!AI.task) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('span'); el.id = 'aiTaskChip'; el.className = 'tbpill ai-task-chip'; const anchor = document.getElementById('clearAllBtn'); if (anchor) anchor.before(el); else document.querySelector('header').appendChild(el); }
  const secs = AI.prog ? Math.round((Date.now() - AI.prog.start) / 1000) : 0;
  const stopping = el.dataset.stopping === '1';
  el.innerHTML = `<span class="dot loading"></span><button type="button" class="chip-go" title="Go to where this task is running">AI: ${esc(aiTaskName())}${secs ? ` · ${fmtDur(secs * 1000)}` : ''}</button><button type="button" class="chip-stop" title="Stop this task">${stopping ? 'Stopping…' : 'Stop'}</button>`;
  el.querySelector('.chip-go').onclick = () => { const pg = AI_TASK_PAGE[AI.task]; if (pg && typeof V70 !== 'undefined') { V70.go(pg); setTimeout(() => { const w = document.querySelector('.pagebody.on .subtabs button[data-tab="work"], .subtabs button[data-tab="work"]'); if (w) w.click(); }, 50); } };
  el.querySelector('.chip-stop').onclick = () => { aiStop(); el.dataset.stopping = '1'; setTimeout(() => { if (AI.task) { aiEnd(); try { render(); } catch (e) { /* ignore */ } } }, 8000); };   // a task that ignores the stop is released after 8s
}
setInterval(() => { try { renderTaskChip(); } catch (e) { /* ignore */ } }, 1000);
function progHtml(task) {
  const p = AI.prog; if (!p || p.task !== task) return '';
  const el = Date.now() - p.start;
  let pct = null, line = p.label, eta = null;
  if (task === 'facts') { const t = readTotals(); pct = t.pct; line = `${p.label}: ${t.pct}% of all documents read`; eta = t.eta; }
  else if (p.total) { pct = Math.floor(100 * p.done / p.total); const a = p.done + 1, b2 = Math.min(p.total, p.done + (p.batch || 1)); line = `${a === b2 ? p.label : (p.plural || p.label)} ${a === b2 ? a : `${a}–${b2}`} of ${p.total}`; eta = p.done > 0 ? el / p.done * (p.total - p.done) : null; }
  if (p.est && p.phase) {
    if (p.phase.writing && !p.firstAt) p.firstAt = Date.now();
    if (p.phase.writing) { pct = Math.min(95, Math.floor(100 * p.phase.chars / p.est)); const wr = Date.now() - p.firstAt; eta = p.phase.chars > 40 && wr > 2000 ? Math.max(0, (p.est - p.phase.chars) / (p.phase.chars / wr)) : null; line = `${p.label}: about ${pct}% written`; }
    else { pct = 0; line = `${p.label}: reading the draft and client data`; }
  }
  const phase = p.est ? '' : p.phase ? (p.phase.writing ? `, writing the answer (${p.phase.chars} characters)` : ', reading') : '';
  return `<div class="aiprog" role="status">${pct !== null ? `<div class="bar" aria-hidden="true"><i style="width:${pct}%"></i></div>` : ''}<small>${esc(line)}${phase}. ${fmtDur(el)} elapsed${eta ? `, about ${fmtDur(eta)} left` : ''}.</small></div>`;
}
function updateProgUI() {
  const map = { aiProg: ['review'], stratProg: ['strat', 'chat'], draftProg: ['draft'], srcProg: ['facts', 'summary'] };
  for (const [id, tasks] of Object.entries(map)) { const el = document.getElementById(id); if (el) el.innerHTML = tasks.map(progHtml).join(''); }
  document.querySelectorAll('[data-polprog]').forEach(el => { el.innerHTML = AI.prog && AI.prog.task === 'draft' && AI.prog.key === el.dataset.polprog ? progHtml('draft') : ''; });
  const sp = $('#sumProg'); if (sp) sp.innerHTML = AI.task && AI.prog ? `<p class="note" style="margin:0">External AI is ${esc(aiTaskName())}. You can keep reviewing while it runs.</p>${progHtml(AI.task)}` : '';
  renderPrivacy();
}
function setProg(task, p) { AI.prog = { task, start: AI.prog && AI.prog.task === task ? AI.prog.start : Date.now(), ...p }; updateProgUI(); }

async function refreshRates() {
  state.base = { ...state.base, ccSrc: 'loading', nccSrc: 'loading' }; render();
  state.base = await loadRates(true); runAudit(); fillSettings();
}
