/* APAI | js/engine/remediation.js
 * Owns: Remediation simulator (end of the engine).
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Remediation simulator ---------- */
function remediate(A, rates, st) {
  const edits = [], manual = [];
  // Only rules the reviewer has allowed may rewrite the document (see RULES). Everything else is listed for a person to fix.
  const has = rule => fixAllowed(rule, st) && A.findings.some(f => f.rule === rule);
  const allocOk = ['alloc-stated', 'alloc-subtotal', 'weight-amount', 'split-sum', 'split-breakdown'].some(r => fixAllowed(r, st));
  const push = (start, end, text, why) => edits.push({ start, end, text, why });
  const text = A.text;

  // Findings that carry their own replacement spans (names, TFN, spelling, grammar, pension)
  for (const f of A.findings) if (f.spans && f.fixable && fixAllowed(f.rule, st)) for (const s of f.spans) push(s.start, s.end, s.text, `${f.category}: ${f.found.replace(/ \(\d+(?: mentions|×)\)$/, '')} → ${s.text}`);

  // Portfolio allocation & risk
  const riskFix = A.rec && A.profile && A.profile.g !== undefined && (has('risk-over') || has('risk-under'));
  const newGrowth = {};
  A.groups.forEach((g, gi) => {
    const isRec = A.rec && A.rec.group === gi;
    const doRisk = isRec && riskFix;
    const needs = A.findings.some(f => f.group === gi) || (isRec && (riskFix || has('split-breakdown') || has('split-sum')));
    if (!needs) return;
    if (!allocOk) return;   // allocation figures are never rewritten unless the reviewer enables the stated-figure fixes; the finding is listed for a person
    const dec = Math.max(...g.entries.map(e => decimals(e.pct)));
    let newPct = null, why = '';
    if (doRisk) {
      if (!g.pure) manual.push(`${g.label || 'Portfolio'}: holds diversified or unclassified investments, so it can't be rebalanced to ${A.profile.g}% growth automatically.`);
      else {
        const target = dec ? Math.round(A.profile.g * 10) / 10 : Math.round(A.profile.g);
        const gi2 = g.entries.map((e, k) => e.gShare === 1 ? k : -1).filter(k => k >= 0), di = g.entries.map((e, k) => e.gShare === 0 ? k : -1).filter(k => k >= 0);
        if ((target > 0 && !gi2.length) || (target < 100 && !di.length)) manual.push(`${g.label || 'Portfolio'}: needs both growth and defensive holdings to reach ${target}% growth.`);
        else {
          newPct = g.entries.map(e => e.pct);
          const gn = largestRemainder(gi2.map(k => g.entries[k].pct), target, dec), dn = largestRemainder(di.map(k => g.entries[k].pct), r2(100 - target), dec);
          gi2.forEach((k, j) => { newPct[k] = gn[j]; }); di.forEach((k, j) => { newPct[k] = dn[j]; });
          why = `Rebalanced to ${target}% growth / ${r2(100 - target)}% defensive for the ${A.profile.name} profile`;
        }
      }
    }
    if (!newPct && g.totalAmt && g.weightErr && g.weightErr.length) { newPct = largestRemainder(g.entries.map(e => e.amt.value), 100, dec); why = 'Percentages recalculated from the dollar amounts'; }
    else if (!newPct && Math.abs(g.sum - 100) > st.allocTol) manual.push(`${g.label || 'Allocation'}: holdings add to ${g.sum}%, not 100%. Check the source figures; the tool never rescales holdings.`);
    const finalPct = newPct || g.entries.map(e => e.pct);
    if (newPct) g.entries.forEach((e, k) => { if (newPct[k] !== e.pct) push(e.start, e.end, String(newPct[k]), `${why}: ${e.name} ${e.pct}% → ${newPct[k]}%`); });
    if (doRisk && newPct && g.totalAmt) {
      const amts = largestRemainder(newPct, g.totalAmt, 0);
      g.entries.forEach((e, k) => { if (e.amt && amts[k] !== e.amt.value) push(e.amt.start, e.amt.end, fmtN(amts[k]), `${e.name} amount ${fmt$(e.amt.value)} → ${fmt$(amts[k])}`); });
    }
    const newSum = r2(finalPct.reduce((a, b) => a + b, 0));
    if (g.stated && g.stated.val !== newSum) push(g.stated.start, g.stated.end, String(newSum), `Stated total ${g.stated.val}% → ${newSum}%`);
    if (g.statedAmt && g.totalAmt && g.statedAmt.value !== g.totalAmt) push(g.statedAmt.start, g.statedAmt.end, fmtN(g.totalAmt), `Stated dollar total ${fmt$(g.statedAmt.value)} → ${fmt$(g.totalAmt)}`);
    for (const s of g.subs) { const ns = r2(s.entries.reduce((a, e) => a + finalPct[g.entries.indexOf(e)], 0)); if (ns !== s.stated.val) push(s.stated.start, s.stated.end, String(ns), `${s.label || 'Subtotal'} ${s.stated.val}% → ${ns}%`); }
    if (g.classified) newGrowth[gi] = r2(g.entries.reduce((a, e, k) => a + finalPct[k] * e.gShare, 0));
  });
  if (A.rec && A.rec.split && (riskFix || has('split-sum') || has('split-breakdown'))) {
    const s = A.rec.split;
    const ng = r2(riskFix ? A.profile.g : (A.rec.group !== null && newGrowth[A.rec.group] !== undefined ? newGrowth[A.rec.group] : s.g / (s.g + s.d) * 100));
    if (ng !== s.g) push(s.gs, s.ge, String(ng), `Stated growth split ${s.g}% → ${ng}%`);
    if (r2(100 - ng) !== s.d) push(s.ds, s.de, String(r2(100 - ng)), `Stated defensive split ${s.d}% → ${r2(100 - ng)}%`);
  }
  if (A.rec && A.rec.keyword && A.profile && (riskFix || has('risk-label')) && A.rec.keyword !== A.profile.name) {
    const newName = A.rec.name.replace(new RegExp(`\\b${escRe(A.rec.keyword)}\\b`, 'i'), A.profile.name);
    let i = -1;
    while ((i = text.indexOf(A.rec.name, i + 1)) >= 0) push(i, i + A.rec.name.length, newName, `Recommended portfolio renamed "${A.rec.name}" → "${newName}"`);
  }
  if (has('no-profile')) manual.push('Document the client\'s risk profile and test the recommendation against it.');

  // Contributions
  const C = A.contrib;
  let sg = C.sg ? C.sg.value : 0;
  if (has('sg-rate') && C.expectedSG !== undefined) { push(C.sg.start, C.sg.end, fmtN(C.expectedSG), `SG recalculated at ${rates.sg}%: ${fmt$(C.sg.value)} → ${fmt$(C.expectedSG)}`); sg = C.expectedSG; }
  let ss = C.ss ? C.ss.value : 0; const pdc = C.pdc ? C.pdc.value : 0;
  if (has('cc-cap')) {
    if (C.carryForward) manual.push('Concessional contributions rely on carry-forward: attach evidence of unused cap amounts and a TSB under $500,000.');
    else if (C.ss && rates.cc - sg - pdc >= 0) { const nss = rates.cc - sg - pdc; push(C.ss.start, C.ss.end, fmtN(nss), `Salary sacrifice ${fmt$(ss)} → ${fmt$(nss)} so concessional contributions equal the ${fmt$(rates.cc)} cap`); ss = nss; }
    else manual.push(`Concessional contributions exceed the ${fmt$(rates.cc)} cap and there is no salary sacrifice amount to reduce.`);
  }
  if (C.total && (C.ss || C.sg || C.pdc)) { const nt = (C.ss ? ss : 0) + (C.sg ? sg : 0) + (C.pdc ? pdc : 0); if (nt !== C.total.value) push(C.total.start, C.total.end, fmtN(nt), `Total concessional contributions ${fmt$(C.total.value)} → ${fmt$(nt)}`); }
  if (has('ncc-cap') && A.ncc) push(A.ncc.start, A.ncc.end, fmtN(A.ncc.target), `Non-concessional contribution ${fmt$(A.ncc.value)} → ${fmt$(A.ncc.target)}`);
  if (has('retire-mismatch')) push(A.retire.model.start, A.retire.model.end, String(A.retire.target.value), `Modelled retirement age ${A.retire.model.value} → ${A.retire.target.value}`);
  if ((has('fee-pct') || has('fee-mismatch')) && A.feeTruth) A.fees.forEach(f => { if (f.value !== A.feeTruth.value) push(f.start, f.end, fmtN(A.feeTruth.value), `Ongoing fee ${fmt$(f.value)} → ${fmt$(A.feeTruth.value)} (${A.feeTruth.basis})`); });

  // Anything not fixable automatically (or not allowed to be)
  for (const f of A.findings) if ((!f.fixable || !fixAllowed(f.rule, st)) && f.rule !== 'lang-more' && !['no-profile'].includes(f.rule)) manual.push(`${f.loc.page ? `Page ${f.loc.page}` : sectionShort(f.loc.text)}: ${f.issue}`);
  A.checklist.filter(c => c.status === 'missing').forEach(c => manual.push(`Draft the missing section: ${c.label} (${c.ref}).`));

  edits.sort((a, b) => a.start - b.start || b.end - a.end);
  const applied = []; let lastEnd = -1;
  for (const e of edits) { if (e.start >= lastEnd) { applied.push(e); lastEnd = e.end; } }
  let out = text;
  for (const e of [...applied].reverse()) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  const before = text.split('\n'), after = out.split('\n');
  const lineOf = idx => text.slice(0, idx).split('\n').length - 1;
  const changes = [];
  before.forEach((l, i) => { if (l !== after[i]) changes.push({ line: i + 1, before: l, after: after[i], why: [...new Set(applied.filter(e => lineOf(e.start) === i).map(e => e.why))] }); });
  return { text: out, applied, changes, manual: [...new Set(manual)] };
}
/* =============================== ENGINE END =============================== */
