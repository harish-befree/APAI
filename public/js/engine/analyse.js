/* APAI | js/engine/analyse.js
 * Owns: Analysis: senior-reviewer checks and the main analyse() pass.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ================================ ANALYSE ================================ */
// The SOA's own date: a labelled advice date, otherwise the letter date near the top. Never the date of birth.
function findAdviceDate(text) {
  const lab = /(?:date of advice|advice date|(?:soa|roa) date|date prepared|prepared on)[ \t]*:?[ \t]*([^\n]{6,40})/im.exec(text);
  if (lab) { const d = parseDateAt(lab[1]); if (d && validDate(d)) return { d, idx: lab.index, m: lab }; }
  const head = text.split('\n').slice(0, 120).join('\n');
  const bare = /^[ \t]*date[ \t]*:[ \t]*([^\n]{6,40})/im.exec(head);
  if (bare) { const d = parseDateAt(bare[1]); if (d && validDate(d)) return { d, idx: bare.index, m: bare }; }
  const let_ = /^[ \t]*(\d{1,2}(?:st|nd|rd|th)?[ \t]+(?:January|February|March|April|May|June|July|August|September|October|November|December),?[ \t]+\d{4})[ \t]*$/m.exec(head);
  if (let_) { const d = parseDateAt(let_[1]); if (d && validDate(d)) return { d, idx: let_.index, m: let_ }; }
  const dated = /(?<!(?:previous|prior|earlier|original|last)\b[^\n]{0,25})\bdated[ \t]+([^\n]{6,40})/i.exec(text);
  if (dated) { const d = parseDateAt(dated[1]); if (d && validDate(d)) return { d, idx: dated.index, m: dated }; }
  return null;
}
/* ---------- Senior-reviewer checks (own function: new rules are added here, not inside analyse) ---------- */
function seniorChecks(c) {
  const { text, lines, starts, where, add, scan, cellsOf, lineAt, hfStart, pm, F, A, nameTokens, rates, adv0, st } = c;
  {
    const body = i => i < hfStart && !pm.markers.has(i);
    const docLoc = { text: 'Whole document', line: null, page: null };
    const firstAt = re => { const m = re.exec(text); return m ? m.index : -1; };
    const locOf = re => { const i = firstAt(re); return i >= 0 ? where(i) : docLoc; };
    const hasRe = re => re.test(text);
    const sentenceAt = idx => { const ls = text.lastIndexOf('\n', idx) + 1, le = text.indexOf('\n', idx); return text.slice(ls, le < 0 ? text.length : le); };
    const K = { report: 'Senior reviewer checks' };

    // 15.1 Alt-text leaked into the body (\"A grey background with small dots AI-generated content may be incorrect\")
    scan(/\b(?:AI-generated content may be incorrect|Description automatically generated|automatically generated description)\b/gi, m => {
      add({ ...K, rule: 'alt-text-leak', category: 'Template remnant', loc: where(m.index), issue: "Word's automatic picture description (alt text) has leaked into the document text.",
        found: `"${sentenceAt(m.index).trim().slice(0, 120)}"`, expected: 'Remove the alt text sentence; keep only the intended caption', severity: 'Major Issue', ref: 'RG 175: SOA must be clear and professional' });
    });

    // 15.2 Defined-benefit scheme rolled over without a defined-benefit discussion
    const DB_RE = /\b(?:PSS(?!ap)|CSS|PSSdb|MilitarySuper|Military Super|DFRDB|SASS|SSS|State Super(?:annuation)? Scheme|ESSSuper|Emergency Services Super|QSuper Defined|Gold State|West State|UniSuper Defined|Defined Benefit Division|EISS|Local Government Super Defined|Triple S)\b/g;
    for (const m of text.matchAll(DB_RE)) {
      if (!body(lineAt(m.index))) continue;
      const ctxT = text.slice(Math.max(0, m.index - 160), m.index + 160);
      if (!/roll(?:ing)?[ \t-]?over|transfer|consolidat|close|exit|withdraw/i.test(ctxT)) continue;
      const discussed = /defined[- ]benefit/i.test(text) && /(?:lifetime|indexed|guaranteed)[^\n.]{0,40}pension|actuar|employer[- ]funded|preserved benefit|exit (?:benefit|value)/i.test(text);
      add({ ...K, rule: 'db-rollover', category: 'Defined-benefit scheme', loc: where(m.index),
        issue: `"${m[0]}" is (or may be) a defined-benefit scheme. Rolling a defined-benefit interest out of the scheme forfeits an employer-guaranteed, often indexed benefit and is irreversible.${discussed ? ' The SOA mentions defined benefits; confirm the comparison is on file.' : ' The SOA does not discuss the defined-benefit nature of the interest.'}`,
        found: `"${sentenceAt(m.index).trim().slice(0, 120)}"`, expected: 'A defined-benefit vs rollover comparison (exit value, accrued multiple, indexed pension forgone, insurance) and an explicit statement of what is given up, or confirmation that the interest is an accumulation account',
        severity: discussed ? 'Major Issue' : 'Critical Breach', ref: 'Corporations Act s961B(2)(e)-(f), s947D; RG 175 (product replacement)' });
      break;
    }

    // 15.3 A superannuation interest replaced with a non-super product
    const badRepl = [];
    scan(/\b[Rr]eplacing[ \t]+([^\n]{3,90}?)[ \t]+with[ \t]+([^\n]{3,120}?)[ \t]+(?:will|would|may|results?)\b/g, m => {
      const from = m[1], to = m[2];
      const superFrom = /\bsuper\b|superannuation|\bPSS\b|\bCSS\b|pension|\bSMSF\b/i.test(from), superTo = /\bsuper\b|superannuation|\bSMSF\b|pension|retirement|self[- ]managed/i.test(to);
      if (superFrom && !superTo) badRepl.push({ from, to, idx: m.index });
    });
    if (badRepl.length) add({ ...K, rule: 'replace-non-super', category: 'Product replacement', loc: where(badRepl[0].idx),
      issue: `${badRepl.length === 1 ? 'A superannuation interest is' : badRepl.length + ' superannuation interests are'} shown as replaced by a non-superannuation product (${[...new Set(badRepl.map(b => b.to))].join('; ')}). If the money is in fact rolled into the SMSF, the comparison names the wrong replacement product; if not, the loss of concessional tax treatment must be explained.`,
      found: badRepl.map(b => `Replacing ${b.from} with ${b.to}`).join(' | '), expected: 'The replacement product named in each comparison must be the superannuation fund the balance is rolled into (e.g. the SMSF), with the SMSF investments listed separately', severity: 'Major Issue', ref: 'Corporations Act s947D (replacement of product)' });

    // 15.4 Same loan / amount, different interest rate in different places (figure registry)
    const rateBy = new Map();
    lines.forEach((l, i) => {
      if (!body(i)) return;
      for (const s of l.split(/(?<=[.!?])\s+/)) {
        if (!/interest|\brate\b|\bp\.?a\.?\b/i.test(s)) continue;
        const am = /\$[ \t]?([\d,]{6,})/.exec(s), pr = /(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(?:p\.?a\.?|per annum|interest)?/i.exec(s);
        if (!am || !pr || !/loan|borrow|mortgage|lend|interest/i.test(s)) continue;
        const amt = toNum(am[1]), rate = parseFloat(pr[1]); if (amt < 10000 || rate <= 0 || rate > 25) continue;
        if (!rateBy.has(amt)) rateBy.set(amt, []);
        const list = rateBy.get(amt); if (!list.some(x => x.rate === rate)) list.push({ rate, idx: starts[i] + l.indexOf(s) + pr.index, s });
      }
    });
    // loan-summary tables: "Initial loan amount | $677,000" and "Indicative Variable Interest Rate | 5.75% p.a." in the same table belong together
    { let k = 0; while (k < lines.length) { if (!body(k) || !cellsOf(lines[k])) { k++; continue; } let e = k; while (e + 1 < lines.length && cellsOf(lines[e + 1])) e++;
        let amt = null, rate = null, ridx = null;
        for (let i = k; i <= e; i++) { const cc = cellsOf(lines[i]); if (!cc || cc.length < 2) continue; const lab = cc[0].t, rest = cc.slice(1).map(x => x.t).join(' ');
          if (/loan amount|amount borrowed|^(?:initial |total |proposed )?(?:loan|borrowing)$/i.test(lab)) { const m = /\$\s?([\d,]{6,})/.exec(rest); if (m) amt = toNum(m[1]); }
          if (/interest rate/i.test(lab)) { const m = /(\d{1,2}(?:\.\d{1,2})?)\s*%/.exec(rest); if (m) { rate = parseFloat(m[1]); ridx = starts[i] + cc[1].at; } } }
        if (amt && rate) { if (!rateBy.has(amt)) rateBy.set(amt, []); const list = rateBy.get(amt); if (!list.some(x => x.rate === rate)) list.push({ rate, idx: ridx, s: 'table' }); }
        k = e + 1; } }
    for (const [amt, list] of rateBy) if (list.length > 1) add({ ...K, rule: 'rate-registry', category: 'Internal inconsistency', loc: where(list[1].idx),
      issue: `The ${fmt$(amt)} loan is quoted with different interest rates in different places (${list.map(x => x.rate + '%').join(' vs ')}).`,
      found: list.map((x, k) => `${x.rate}% (${where(x.idx).page ? 'p.' + where(x.idx).page : sectionShort(where(x.idx).text)})`).join(' vs '), expected: 'One rate for the loan throughout, matching the lender quote and the projection assumptions', severity: 'Major Issue', ref: 'RG 175: SOA figures must be accurate and not misleading' });

    // 15.5 Division 293 and the notice of intent for personal deductible contributions
    const salaries = []; for (const sm of text.matchAll(/\b(?:salary|income|remuneration|package)\b[^\n$]{0,40}\$[ \t]?([\d,]{6,})\b(?![^\n]{0,15}(?:per month|p\.?m\b|monthly|fortnight|week))/gi)) { const v = toNum(sm[1]); if (v >= 100000 && v <= 5e6) salaries.push({ v, idx: sm.index }); }
    if (F && F.fields) for (const f of F.fields.filter(x => x.key === 'salary' && typeof x.value === 'number')) salaries.push({ v: f.value, idx: -1 });
    const concRec = /\b(?:personal deductible|salary sacrifice|concessional contribution)\b/i.test(text) && /\bwe recommend\b/i.test(text);
    const hiEarner = salaries.find(s => s.v >= 230000);
    if (concRec && hiEarner && !/div(?:ision)?\.?\s*293/i.test(text)) add({ ...K, rule: 'div293', category: 'Tax consequence not disclosed', loc: hiEarner.idx >= 0 ? where(hiEarner.idx) : docLoc,
      issue: `Income of ${fmt$(hiEarner.v)} plus concessional contributions is likely to exceed the $250,000 Division 293 threshold, but the SOA does not mention the additional 15% tax on concessional contributions.`,
      found: `${fmt$(hiEarner.v)} income; concessional contributions recommended`, expected: 'Explain Division 293 tax (15% on concessional contributions above the $250,000 income + contributions threshold) and its effect on the net benefit of the contribution strategy', severity: 'Moderate Issue', ref: 'ITAA 1997 Div 293; Corporations Act s961B(2)(f)' });
    if (/personal deductible|claim a (?:personal )?tax deduction for (?:personal |your )?(?:super )?contribution/i.test(text) && !/notice of intent|s\.?\s?290-170|section 290-170|\bNOI\b|intent to claim/i.test(text))
      add({ ...K, rule: 'noi-missing', category: 'Implementation step missing', loc: locOf(/personal deductible/i),
        issue: 'A personal deductible contribution is recommended, but the SOA never tells the client to lodge a notice of intent to claim a deduction (s290-170) and receive the fund\'s acknowledgement before claiming or starting a pension.',
        found: 'Notice of intent not mentioned', expected: 'Instruction to lodge the s290-170 notice of intent with the fund and obtain written acknowledgement before lodging the tax return or commencing a pension', severity: 'Moderate Issue', ref: 'ITAA 1997 s290-170; ATO guidance on personal super contributions' });

    // 15.6 SMSF establishment pack
    const smsfRec = /(?:establish(?:ing|ment)?|set(?:ting)? up|commenc\w*)[^\n.]{0,40}\b(?:self[- ]managed super(?:annuation)? fund|SMSF)\b|newly[- ]established[^\n.]{0,40}(?:super fund|SMSF)/i.test(text);
    if (smsfRec) {
      const need = [
        ['trustee structure (individual vs corporate trustee) and why', /(?:individual|corporate)[ \t]+trustee/i],
        ['an investment strategy that considers insurance for members (SIS reg 4.09)', /investment strategy[^\n]{0,200}insur|insur[^\n]{0,120}investment strategy|insurance needs of the member/i],
        ['liquidity with a single large asset / loan', /liquid/i],
        ['the trustee declaration (within 21 days)', /trustee declaration/i],
        ['ATO registration: ABN, TFN, electronic service address', /electronic service address|\bESA\b|register(?:ed|ation)?[^\n.]{0,40}\b(?:ATO|ABN)\b/i],
        ['sole purpose test and trustee responsibilities', /sole purpose|trustee (?:responsibilit|dut|obligation)/i],
        ['the ongoing cost of running the SMSF (accounting, audit, ASIC, levy)', /(?:audit|accounting|administration)[^\n.]{0,60}(?:fee|cost)|supervisory levy|SMSF[^\n.]{0,40}(?:running|ongoing) cost/i],
      ].filter(([, re]) => !re.test(text)).map(([lbl]) => lbl);
      if (need.length) add({ ...K, rule: 'smsf-pack', category: 'SMSF establishment', loc: locOf(/self[- ]managed super|SMSF/i),
        issue: `An SMSF is recommended but the SOA does not cover: ${need.join('; ')}.`, found: `${need.length} of 7 SMSF establishment points missing`, expected: 'Each point addressed in the SMSF recommendation or its risks/implementation section', severity: need.length >= 3 ? 'Major Issue' : 'Moderate Issue', ref: 'SIS Act s52, s104A; SIS Reg 4.09; ATO SMSF trustee obligations' });
    }
    // 15.7 LRBA checklist
    if (/\bLRBA\b|limited recourse borrowing/i.test(text)) {
      const need = [
        ['single acquirable asset', /single acquirable asset/i],
        ['the holding (bare) trust / custodian', /bare trust|holding trust|custodian|custody trust/i],
        ['arm\'s-length terms where a related party lends (PCG 2016/5 safe harbour)', /arm'?s[- ]length|safe harbour|PCG 2016\/5|related[- ]party (?:loan|lender)/i],
        ['borrowed money cannot be used to improve the asset', /(?:cannot|can\'t|must not|not permitted|not able)[^\n.]{0,60}improv/i],
        ['lender recourse limited to the asset and any personal guarantee required', /guarantee/i],
        ['servicing the loan from fund cash flow (contributions, rent) and the liquidity risk if a member dies or leaves', /servic(?:e|ing) the loan|repayments?[^\n.]{0,60}(?:rent|contributions)|cash ?flow[^\n.]{0,60}(?:repay|loan)/i],
      ].filter(([, re]) => !re.test(text)).map(([lbl]) => lbl);
      if (need.length) add({ ...K, rule: 'lrba-pack', category: 'LRBA requirements', loc: locOf(/\bLRBA\b|limited recourse borrowing/i),
        issue: `A limited recourse borrowing arrangement is recommended but the SOA does not address: ${need.join('; ')}.`, found: `${need.length} of 6 LRBA points missing`, expected: 'Each point addressed in the LRBA recommendation, risks or implementation section', severity: need.length >= 3 ? 'Major Issue' : 'Moderate Issue', ref: 'SIS Act s67A-67B; SMSFR 2012/1; PCG 2016/5' });
    }

    // 15.8 Insurance structural rules
    const structOk = m => { const s = sentenceAt(m.index); return !cellsOf(s) && !/\b(?:cannot|can't|can no longer|not|no longer|unable|prohibited|not permitted|not available|since 1 July 2014)\b/i.test(s) && !/\u2028/.test(s); };
    scan(/\b(?:super(?:annuation)?|SMSF)[- ]owned\b[^\n]{0,80}\btrauma\b|\btrauma\b[^\n.]{0,50}\b(?:held|owned|funded|paid)\b[^\n.]{0,25}\b(?:inside|within|through|via|in)\b[^\n.]{0,12}\b(?:super|SMSF)/gi, m => {
      if (!structOk(m)) return;
      add({ ...K, rule: 'trauma-in-super', category: 'Insurance structure', loc: where(m.index), issue: 'Trauma (critical illness) cover cannot be held inside superannuation for policies commenced on or after 1 July 2014.',
        found: `"${sentenceAt(m.index).trim().slice(0, 120)}"`, expected: 'Trauma cover owned personally (self-owned), premiums paid from after-tax income', severity: 'Major Issue', ref: 'SIS Regulation 4.07D; conditions of release' });
    });
    scan(/\bown[- ]occupation\b[^\n.]{0,60}\b(?:inside|within|through|via|in)\b[^\n.]{0,12}\b(?:super|SMSF)|\b(?:super|SMSF)[- ]owned\b[^\n]{0,80}\bown[- ]occupation\b/gi, m => {
      if (!structOk(m)) return;
      add({ ...K, rule: 'ownocc-in-super', category: 'Insurance structure', loc: where(m.index), issue: 'Own-occupation TPD cover cannot be held inside superannuation for policies commenced on or after 1 July 2014.',
        found: `"${sentenceAt(m.index).trim().slice(0, 120)}"`, expected: 'Any-occupation TPD inside super, or own-occupation TPD owned personally (or a linked structure)', severity: 'Major Issue', ref: 'SIS Regulation 4.07D' });
    });
    if (/agreed value/i.test(text) && /\b(?:apply for|recommend)[^\n.]{0,80}income protection/i.test(text) && !/indemnity/i.test(text))
      add({ ...K, rule: 'ip-agreed-value', category: 'Insurance structure', loc: locOf(/agreed value/i), issue: 'Agreed-value income protection is referred to, but new income protection policies issued since 1 October 2021 are indemnity-based (APRA IDII measures).',
        found: '"agreed value"', expected: 'Describe the recommended policy as indemnity (benefit based on pre-claim earnings) unless an existing pre-2021 agreed-value policy is being retained', severity: 'Moderate Issue', ref: 'APRA individual disability income insurance sustainability measures' });

    // 15.9 Ongoing fee consent / FDS wording
    const ongoingFee = A.fees.length || (A.productFees || []).some(f => /ongoing/i.test(f.row || '') && false) || /fee for services?[^\n]{0,20}ongoing|ongoing (?:advice|service|adviser) fee/i.test(text);
    if (ongoingFee && !/consent|fee disclosure statement|\bFDS\b|ongoing fee arrangement|renew(?:al|ed)? (?:notice|the arrangement)/i.test(text))
      add({ ...K, rule: 'fee-consent', category: 'Fee disclosure', loc: locOf(/fee for services?[^\n]{0,20}ongoing|ongoing (?:advice|service|adviser) fee/i),
        issue: 'An ongoing advice fee is charged, but the SOA does not explain that the arrangement requires the client\'s written consent (and annual renewal) and that services are provided for the fee.', found: 'Ongoing fee without consent wording', expected: 'A sentence on the ongoing fee arrangement: amount, period, services provided, written consent and annual renewal (fee consent form)', severity: 'Moderate Issue', ref: 'Corporations Act Pt 7.7A Div 3 (ss962-962Z); DBFO fee consent requirements' });

    // 15.10 Scoped-out advice areas with no reason recorded
    lines.forEach((l, i) => {
      if (!body(i)) return;
      const c = cellsOf(l); if (!c || !c.some(x => /reason[^\t]{0,30}(?:scoped out|excluded|not (?:covered|included))/i.test(x.t))) return;
      for (let k = i + 1; k < Math.min(lines.length, i + 15) && lines[k].trim(); k++) {
        const r = cellsOf(lines[k]); if (!r) break;
        if (r[0].t && r.length >= 2 && !r.slice(1).some(x => x.t.trim())) add({ ...K, rule: 'scope-no-reason', category: 'Scope of advice', loc: where(starts[k]),
          issue: `"${r[0].t}" is scoped out of the advice but no reason is recorded.`, found: `${r[0].t}: (blank)`, expected: 'The client-agreed reason for excluding each advice area (RG 244)', severity: 'Moderate Issue', ref: 'RG 244; Corporations Act s961B(2)(b)(i)' });
      }
    });

    // 15.11a Middle names: the SOA's full name must match the legal name recorded in the fact find (nominations, insurance ownership and trust deeds use it)
    if (F && F.fields) for (const f of F.fields.filter(x => x.key === 'name' && x.value.split(' ').length >= 3)) {
      const [first, ...rest] = f.value.split(' '), last = rest.pop(), mid = rest.join(' ');
      const re = new RegExp(`\\b${escRe(first)}\\s+([A-Z][a-z'’-]+(?:\\s+[A-Z][a-z'’-]+)?)\\s+${escRe(last)}\\b`, 'g');
      const seen = new Map();
      for (const m of text.matchAll(re)) { if (lineAt(m.index) >= hfStart || m[1] === last) continue; if (!seen.has(m[1])) seen.set(m[1], m.index); }
      for (const [soaMid, idx] of seen) if (soaMid.toLowerCase() !== mid.toLowerCase()) add({ ...K, rule: 'middle-name', category: 'Client identity & privacy', loc: where(idx),
        issue: `The SOA gives ${first}'s full name as "${first} ${soaMid} ${last}", but the fact find records the legal name as "${f.value}".`, found: `${first} ${soaMid} ${last}`, expected: `${f.value} (${f.src.doc}${f.src.page ? ', page ' + f.src.page : ''}), or correct the fact find`, severity: 'Major Issue', ref: 'RG 175: SOA must be accurate; nominations and policy ownership use the legal name' });
    }
    // 15.11 Other clients' names in the source pack (SOA request / fact find reused from another file)
    if (F && F.warnings) {
      const known = new Set([...nameTokens]); (A.practice || []).forEach(p => p.toLowerCase().split(/\s+/).forEach(t => known.add(t))); (A.adviserNames || []).forEach(a => a.name.toLowerCase().split(/\s+/).forEach(t => known.add(t)));
      for (const w of F.warnings) {
        if (w.kind === 'us-date') add({ ...K, rule: 'src-us-date', report: 'Source documents', category: 'Source data quality', loc: docLoc, issue: `A date in ${w.src.doc} is written month-first (${w.text})${w.person ? ` for ${w.person}` : ''}. It will be read as a different date and may already have been copied wrongly.`,
          found: w.text, expected: `dd/mm/yyyy (${w.text.replace(/^(\d{1,2})\/(\d{1,2})\//, '$2/$1/')}) confirmed against ID`, severity: 'Moderate Issue', ref: 'Corporations Act s961B(2)(c) (reasonable inquiries)' });
        if (w.kind === 'other-name') { const unknown = w.names.filter(n => !known.has(n.toLowerCase()) && !new RegExp(`\\b${escRe(n)}\\b`).test(text)); if (unknown.length) add({ ...K, rule: 'src-foreign-name', report: 'Source documents', category: 'Client identity & privacy', loc: docLoc,
          issue: `${w.src.doc} refers to people who are not this client or anyone named in the SOA: ${unknown.join(', ')}. The document may have been reused from another client's file, and its facts and instructions may belong to someone else.`,
          found: unknown.join(', '), expected: `Only ${A.client ? A.client.names.join(' & ') : 'the client'} and their declared related parties`, severity: 'Major Issue', ref: 'Privacy Act 1988 APP 6; Corporations Act s961B(2)(c)' }); }
      }
    }

    /* ---- v54 additions: table model, figure registry, projection consistency, 1 July rate changes ---- */
    // Table model: runs of table rows with a header row, a caption (the nearest line of prose above) and typed cells. Checks below reason per column / per row label.
    const TABLES = [];
    { let cur = null;
      lines.forEach((l, i) => {
        const cs = i < hfStart && !pm.markers.has(i) ? cellsOf(l) : null;
        if (cs) { if (!cur) { let k = i - 1; while (k >= 0 && !lines[k].trim()) k--; cur = { from: i, to: i, rows: [], caption: k >= 0 && !cellsOf(lines[k]) ? lines[k].trim().slice(0, 100) : '' }; TABLES.push(cur); } cur.to = i; cur.rows.push({ i, cells: cs.map(x => x.t.replace(/\u2028/g, ' ')), at: cs.map(x => x.at) }); }
        else if (l.trim()) cur = null;
      });
    }
    const numIn = t => { const m = /^\(?\$?\s*(-?[\d,]+(?:\.\d+)?)\)?$/.exec(String(t).trim()); return m ? toNum(m[1]) : null; };
    const rowsLabelled = re => { const out = []; for (const T of TABLES) for (const r of T.rows) if (re.test(r.cells[0].replace(/^[>\s]+/, ''))) out.push({ T, r, nums: r.cells.slice(1).map(numIn) }); return out; };
    A.tables = TABLES.map(T => ({ from: T.from + 1, to: T.to + 1, caption: T.caption, header: T.rows[0] ? T.rows[0].cells.slice(0, 8) : [], rows: T.rows.length }));
    const near = (a, b, tol = 0.005) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * tol);
    const pageOf = i => where(starts[i]);

    // Figure registry: one named figure, one value. Each source is {value, idx, label}; two distinct values for the same key is one finding with every place listed.
    const REG = new Map();
    const reg = (key, human, value, idx, label) => { if (!REG.has(key)) REG.set(key, { human, items: [] }); REG.get(key).items.push({ value, idx, label }); };
    const FUND_TOK = [['pss', /\bPSS\b/], ['art', /Australian Retirement Trust|\bART\b/], ['ausuper', /Australian ?Super(?!annuation guarantee)\b/i]];
    const fundKey = t => { const f = FUND_TOK.find(([, re]) => re.test(t)); return f ? f[0] : null; };
    for (const T of TABLES) {
      const status = T.rows.find(r => /^status$/i.test(r.cells[0])), bal = T.rows.find(r => /^fund balance$/i.test(r.cells[0])), head = T.rows.find(r => /^product name$/i.test(r.cells[0]));
      if (bal && head) bal.cells.forEach((cell, k) => { if (!k) return; const v = numIn(cell), key = fundKey(head.cells[k] || ''); if (v && key && (!status || /existing/i.test(status.cells[k] || ''))) reg('bal:' + key, `Balance of ${head.cells[k].replace(/\s+/g, ' ')}`, v, bal.i, 'product comparison'); });
      for (const r of T.rows) { const key = fundKey(r.cells[0]); if (!key || T.rows[0] === r) continue; const amts = r.cells.slice(1).map(numIn).filter(v => v && v >= 1000); if (amts.length === 1 && !/fee|cost|premium|%/i.test(r.cells.join(' '))) reg('bal:' + key, `Balance of ${r.cells[0].replace(/\s+/g, ' ')}`, amts[0], r.i, T.caption || 'table'); }
    }
    // Adviser fees: the adviser-service table, the cash-flow projections and the SOA request must agree
    const advFees = []; for (const x of rowsLabelled(/fee for services?|ongoing (?:advice|service|adviser) fee/i)) for (const n of x.nums) if (n && n >= 500 && !/total/i.test(x.r.cells[0])) advFees.push({ v: n, idx: x.r.i });
    const projFees = rowsLabelled(/^ongoing fees?$/i).map(x => ({ v: x.nums.find(n => n), idx: x.r.i })).filter(x => x.v);
    for (const p of projFees) if (advFees.length && !advFees.some(a => near(a.v, p.v, 0.01))) reg('advfee', 'Ongoing adviser fee', p.v, p.idx, 'cash-flow projection');
    if (projFees.length) for (const a of advFees) reg('advfee', 'Ongoing adviser fee', a.v, a.idx, 'adviser-service table');
    for (const [key, h] of REG) {
      const distinct = []; for (const it of h.items) if (!distinct.some(d => near(d.value, it.value))) distinct.push(it);
      if (key === 'advfee') { const adv = h.items.filter(i => /adviser-service/.test(i.label)); const bad = h.items.filter(i => /projection/.test(i.label) && !adv.some(a => near(a.value, i.value, 0.01))); if (!bad.length) continue; }
      else if (distinct.length < 2) continue;
      const locs = h.items.map(i => pageOf(i.idx ?? 0));
      add({ ...K, rule: 'figure-registry', category: 'Internal inconsistency', loc: pageOf(distinct[1].idx), issue: `${h.human} is quoted with different values in different places.`,
        found: distinct.map(d => `${fmt$(d.value)} (${d.label}${pageOf(d.idx).page ? ', p.' + pageOf(d.idx).page : ''})`).join(' vs '), expected: 'One figure throughout, matching the product statement or quote', severity: 'Major Issue', ref: 'RG 175: SOA figures must be accurate and not misleading' });
    }

    // Projection consistency: the projections must model what the SOA recommends
    { const recPdc = new Set(); for (const m of text.matchAll(/\$\s?([\d,]{3,})\s+(?:Personal\s+Deductible|personal\s+deductible)/g)) { const li = lineAt(m.index); if (body(li) && !cellsOf(lines[li])) recPdc.add(toNum(m[1])); }
      const projPdc = rowsLabelled(/^personal (?:regular )?concessional contributions(?: regular)?$/i).map(x => ({ v: x.nums.find(n => n), idx: x.r.i })).filter(x => x.v);
      const seen = new Set();
      if (recPdc.size) for (const p of projPdc) { if (seen.has(p.v) || [...recPdc].some(r => near(r, p.v))) continue; seen.add(p.v);
        add({ ...K, rule: 'projection-mismatch', category: 'Projection vs recommendation', loc: pageOf(p.idx), issue: `The projections model ${fmt$(p.v)} a year of personal concessional contributions, but the SOA recommends ${[...recPdc].map(fmt$).join(' / ')}.`,
          found: fmt$(p.v), expected: [...recPdc].map(fmt$).join(' or '), severity: 'Major Issue', ref: 'RG 175; Corporations Act s947B(2)(f) (projections must reflect the advice)' }); }
      // Rollover amounts in the projections must equal the balances of the funds being rolled over (or a combination of them)
      const exist = [...REG.entries()].filter(([k]) => /^bal:/.test(k)).map(([, h]) => h.items[0].value);
      const subsets = []; for (let m = 1; m < (1 << Math.min(exist.length, 8)); m++) { let s = 0; exist.forEach((v, k) => { if (m & (1 << k)) s += v; }); subsets.push(s); }
      const roll = rowsLabelled(/^rollover in$/i).map(x => ({ v: x.nums.find(n => n), idx: x.r.i })).filter(x => x.v);
      const seenR = new Set();
      if (exist.length) for (const r of roll) { if (seenR.has(r.v) || subsets.some(s => near(s, r.v, 0.002))) continue; seenR.add(r.v);
        add({ ...K, rule: 'projection-mismatch', category: 'Projection vs recommendation', loc: pageOf(r.idx), issue: `The projections roll ${fmt$(r.v)} into the SMSF, which does not equal any fund balance, or combination of balances, quoted in the SOA (${exist.map(fmt$).join(', ')}).`,
          found: fmt$(r.v), expected: 'The balance(s) of the fund(s) being rolled over, as at the same date', severity: 'Major Issue', ref: 'RG 175; Corporations Act s947B(2)(f)' }); }
    }

    // 1 July rate changes inside the advice period: an SOA written shortly before 1 July that recommends contributions, a pension or a loan must say what changes
    if (adv0 && rates && rates.fy) {
      const ad = new Date(adv0.d.y, adv0.d.mo - 1, adv0.d.d), nj = new Date(rates.fy.end, 6, 1), days = Math.round((nj - ad) / 864e5), nk = `${rates.fy.end}-${String(rates.fy.end + 1).slice(-2)}`, nb = BUILTIN_RATES[nk];
      if (nb && days >= 0 && days <= 150 && /contribut|pension|transfer balance|salary sacrifice/i.test(text)) {
        const diffs = [['cc', 'concessional cap', fmt$], ['ncc', 'non-concessional cap', fmt$], ['tbc', 'general transfer balance cap', fmt$], ['sg', 'SG rate', v => v + '%']].filter(([f]) => nb[f] !== rates[f]).map(([f, l, fm]) => `${l} ${fm(rates[f])} → ${fm(nb[f])}`);
        if (diffs.length && !new RegExp(`1 July ${rates.fy.end}`, 'i').test(text.replace(/\b1 July 20\d\d\)?\s+(?:Age|\()/g, ''))) add({ ...K, rule: 'rates-change-inside', category: 'Statutory figures', loc: docLoc,
          issue: `The advice is dated ${adv0.d.raw || ''}, ${days} days before 1 July ${rates.fy.end}, when statutory figures change (${diffs.join('; ')}). The SOA does not say which year's limits apply to the recommended contributions and timing.`.replace(', ,', ','),
          found: 'No reference to the 1 July change', expected: 'State the FY' + rates.fy.label.slice(2) + ' and FY' + nk.replace('-', '/20') + ' limits and when each recommended contribution is made (before or after 30 June)', severity: 'Moderate Issue', ref: 'ITAA 1997 Div 291-292; Div 294; SGAA 1992' });
      }
    }

    // Licensee pack: approved product list
    const pack = (st && st.licensee) || null;
    if (pack && Array.isArray(pack.approvedProducts) && pack.approvedProducts.length) for (const T of TABLES) {
      const status = T.rows.find(r => /^status$/i.test(r.cells[0])), head = T.rows.find(r => /^product name$/i.test(r.cells[0])); if (!status || !head) continue;
      status.cells.forEach((s, k) => { if (!k || !/recommended/i.test(s)) return; const nm = (head.cells[k] || '').replace(/\s+/g, ' ').trim(); if (nm && !pack.approvedProducts.some(p => nm.toLowerCase().includes(String(p).toLowerCase())))
        add({ ...K, rule: 'product-not-approved', category: 'Approved product list', loc: pageOf(head.i), issue: `"${nm}" is recommended but is not on the ${pack.name || 'licensee'} approved product list.`, found: nm, expected: 'A product on the approved list, or documented approval for the exception', severity: 'Major Issue', ref: 'Licensee policy; Corporations Act s961B(2)(f)' }); });
    }
  }
}

function analyse(rawText, rates, st, ctx = {}) {
  const text = String(rawText).replace(/\r\n?/g, '\n');
  // Statutory figures are judged as at the SOA's own date: an SOA written in March 2026 is right to quote 2025-26 caps
  const adv0 = findAdviceDate(text);
  let rateBasis = { label: rates.fyLabel, why: 'the current financial year' };
  if (adv0 && rates.fy) {
    const afy = fyInfo(new Date(adv0.d.y, adv0.d.mo - 1, adv0.d.d));
    if (afy.key !== rates.fy.key && BUILTIN_RATES[afy.key]) {
      const b = BUILTIN_RATES[afy.key], man = rates.manual || [];
      rates = { ...rates, cc: man.includes('cc') ? rates.cc : b.cc, ncc: man.includes('ncc') ? rates.ncc : b.ncc, sg: man.includes('sg') ? rates.sg : b.sg, tbc: man.includes('tbc') ? rates.tbc : b.tbc,
        fy: afy, fyLabel: afy.label, ccSrcLabel: 'built-in table, as at the SOA date' };
      rateBasis = { label: afy.label, why: `the SOA's date (${adv0.d.raw || ''})`.replace(' ()', '') };
    }
  }
  const lines = text.split('\n');
  const meta = ctx.meta || {};
  const today = ctx.today || new Date();
  const starts = []; { let o = 0; for (const l of lines) { starts.push(o); o += l.length + 1; } }
  const lineAt = idx => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= idx) lo = mid; else hi = mid - 1; } return lo; };
  const pm = buildPageMap(lines, meta);
  const hfStart = Number.isInteger(meta.hfStart) && meta.pageOfLine && meta.pageOfLine.length === lines.length ? meta.hfStart : Infinity;
  const headingSet = new Set(meta.pageOfLine && meta.pageOfLine.length === lines.length && meta.headingLines ? meta.headingLines : []);
  const isHeadingLine = i => headingSet.has(i) || isHeadingText(lines[i]);
  const headingLines = []; lines.forEach((l, i) => { if (!pm.markers.has(i) && isHeadingLine(i)) headingLines.push(i); });
  const where = idx => {
    const ln = lineAt(idx);
    if (ln >= hfStart) return { text: 'Word header / footer', line: null, page: 'Header/footer' };
    if (pm.markers.has(ln)) return { text: 'Page footer', line: ln + 1, page: pm.pages ? pm.pages[ln] : null };
    let h = null; for (const hl of headingLines) { if (hl <= ln) h = hl; else break; }
    return { text: h === null ? 'Document header' : lines[h].trim().replace(/:$/, ''), line: ln + 1, page: pm.pages ? pm.pages[ln] : null };
  };
  const join = (a, b) => ({ text: `${sectionShort(a.text)} vs ${sectionShort(b.text)}`, line: a.line, page: a.page === b.page ? a.page : [a.page, b.page].filter(v => v !== null && v !== undefined).join(' & ') || null });
  const findings = [];
  const add = f => findings.push({ fixable: false, group: undefined, kind: 'compliance', ...f });
  const whereLine = ln => where(lines.slice(0, Math.max(0, Math.min(ln, lines.length))).reduce((a, l) => a + l.length + 1, 0));
  const g1 = re => { const m = re.exec(text); return m ? { value: toNum(m[1]), start: m.indices[1][0], end: m.indices[1][1], idx: m.index } : null; };
  const lineText = idx => lines[lineAt(idx)];
  const A = { text, lines, findings, client: null, foreign: [], groups: [], rec: null, profile: null, contrib: {}, ncc: null, retire: {}, fees: [], feeTruth: null,
    checklist: [], scope: [], spellWords: [], uncertainWords: [], strategies: [], practice: [], pageSource: pm.source, hasPages: !!pm.pages, docType: 'SOA', whereLine };
  const fy = rates.fyLabel;
  const ignore = new Set(String(st.ignoreNames || '').split(/[,;\n]/).map(s => s.trim().toLowerCase()).filter(Boolean));

  const head = lines.slice(0, 8).join(' ');
  A.docType = /record of advice|\bROA\b/i.test(head) ? 'ROA' : /statement of advice|\bSOA\b/i.test(head) ? 'SOA' : (/record of advice/i.test(text) ? 'ROA' : 'SOA');

  /* ---------- Scope: which components exist ---------- */
  const PENSION_RE = /account[- ]based pension|\bABP\b|allocated pension|transition to retirement|\bTTR\b|pension (?:account|balance|drawdown|payments?)|retirement income stream/i;
  const has = {
    super: /\b(?:superannuation|super fund|concessional|salary sacrific\w*|super(?:annuation)? guarantee)\b|\bSG\b/i.test(text),
    pension: PENSION_RE.test(text),
    projections: /projection|cash ?flow|modell?ed|forecast|retirement (?:age|modelling)/i.test(text),
    insurance: /\b(?:life|death|tpd|trauma|income protection)\b[^\n]{0,25}\b(?:cover|insurance|policy|benefit)/i.test(text),
    fees: /\b(?:fees?|remuneration|commissions?)\b/i.test(text),
  };

  /* ---------- 0. Practice people: settings, source documents, the cover letter / header / footer, and sign-offs ---------- */
  const practice = new Set(String(st.practicePeople || '').split(/[,;\n]/).map(x => x.trim()).filter(x => x.split(/\s+/).length >= 2));
  if (ctx.facts && ctx.facts.advisers) ctx.facts.advisers.forEach(n => practice.add(n));
  const mainIdx = lines.findIndex((l, i) => i > 1 && i < hfStart && isHeadingLine(i) && MAIN_HEAD_RE.test(l.trim()));
  let zoneEnd = mainIdx > 0 ? mainIdx : (pm.pages ? lines.length : Math.min(lines.length, 40));
  if (pm.pages) { const p3 = pm.pages.findIndex(pg => typeof pg === 'number' && pg > 2); if (p3 >= 0) zoneEnd = Math.min(zoneEnd, p3); }
  const autoPractice = new Set();
  lines.forEach((l, i) => {
    const zone = i < zoneEnd || i >= hfStart;
    const prev = []; for (let k = i - 1; k >= 0 && prev.length < 4; k--) if (lines[k].trim()) prev.push(lines[k].trim());
    const signed = prev.some(t => SIGNOFF_RE.test(t));
    if (!zone && !signed) return;
    for (const n of nameRuns(l)) {
      if (CLIENT_CUE_RE.test(l.slice(0, n.col))) continue;                       // "Prepared for Karen Miller" stays a client-context name
      const win = [lines[i - 1] || '', l, lines[i + 1] || '', lines[i + 2] || ''].join(' ');
      if (signed || PRACTICE_CUE_RE.test(win) || ORG_LINE_RE.test(l.replace(n.name, ''))) autoPractice.add(n.name);
    }
  });
  A.practice = [];
  const isPracticeName = nm => A.practice.some(pn => { const a = pn.toLowerCase().split(/\s+/), b = nm.toLowerCase().split(/\s+/); return nm.toLowerCase() === pn.toLowerCase() || (b.includes(a[0]) && b.includes(a[a.length - 1])); });

  /* ---------- 1. Client identity & privacy ---------- */
  const nameTokens = new Set();
  const cm = findClient(text, meta, ctx.facts);
  if (cm) {
    const raw = cm.raw.replace(/\([^)]*\)/g, '').replace(/\b(?:Mr|Mrs|Ms|Miss|Dr|Mx|Prof)\.?\s+/g, '').trim();
    let parts = raw.split(/\s*(?:&|\band\b|,|\/|\+)\s*/).map(s => s.trim()).filter(Boolean);
    const lastSurname = parts.length ? parts[parts.length - 1].split(/\s+/).pop() : '';
    const lastHasSurname = parts.length && parts[parts.length - 1].split(/\s+/).length > 1;
    parts = parts.map(p => p.split(/\s+/).length === 1 && lastHasSurname ? `${p} ${lastSurname}` : p);
    const surnames = new Set(parts.filter(p => p.includes(' ')).map(p => p.split(/\s+/).pop()));
    const firsts = parts.map(p => p.split(/\s+/)[0]);
    const tokens = new Set(parts.flatMap(p => p.split(/\s+/)));
    // first names used in the greeting (often a short form such as Nick for Nicholas) count as the client's names too
    const aliases = (cm.aliases || []).filter(a => !tokens.has(a));
    aliases.forEach(a => tokens.add(a));
    tokens.forEach(t => nameTokens.add(t.toLowerCase()));
    const declared = new Set(), relatedFirst = new Set();
    lines.forEach(l => { const r = ROLE_LINE_RE.exec(l); if (r) nameRuns(r[1]).forEach(n => { declared.add(n.name); if (/adviser|advisor|planner|paraplanner|prepared by|reviewed by|approved by|authori|representative/i.test(l)) autoPractice.add(n.name); }); });
    // Adviser identity: every name introduced as the adviser / authorised representative / preparer. More than one distinct adviser is a template-residue defect.
    const ADV_RE = /(?:\b[Pp]repared [Bb]y\b|\b[Yy]our (?:[Ff]inancial )?(?:[Aa]dviser|[Pp]lanner)\b(?: is|,)?|\b[Aa]dviser(?: [Nn]ame)?\b|\b[Aa]uthorised [Rr]epresentative\b|\b[Bb]enefits?(?: are| were)? received by\b|\b[Ff]inancial (?:[Aa]dviser|[Pp]lanner)\b)[ \t:,]*(?:(?:Mr|Mrs|Ms|Dr)\.? )?([A-Z][a-z]+(?:[ ][A-Z][a-z]+){1,2})\b|\b([A-Z][a-z]+(?:[ ][A-Z][a-z]+){1,2}),? (?:an? |is an? |as an? |your )?(?:[Aa]uthorised [Rr]epresentative|[Ff]inancial [Aa]dviser|[Ff]inancial [Pp]lanner|AR (?:No|Number)\b)/g;
    A.adviserNames = [];
    for (const am of text.matchAll(ADV_RE)) {
      const nm = (am[1] || am[2]).trim(), ws = nm.split(' ');
      if (ws.some(x => ORG_NOUNS.has(x.toLowerCase()) || COMMON_WORDS.has(x.toLowerCase()) || NAME_STOP.has(x.toLowerCase())) || clientFLSet(parts).has(nm.toLowerCase()) || parts.some(p => p.split(' ')[0] === ws[0])) continue;
      if (!A.adviserNames.some(a => a.name === nm)) A.adviserNames.push({ name: nm, idx: am.index + am[0].indexOf(nm) });
      autoPractice.add(nm);
    }
    if (A.adviserNames.length > 1) {
      const locs = A.adviserNames.map(a => where(a.idx));
      add({ rule: 'adviser-name', report: 'SOA narrative', category: 'Adviser identity', loc: locs[1],
        issue: `The SOA names more than one adviser: ${A.adviserNames.map((a, k) => `${a.name} (${locs[k].page ? 'p.' + locs[k].page : sectionShort(locs[k].text)})`).join(', ')}. One is probably left over from the template or another client's file.`,
        found: A.adviserNames.slice(1).map(a => a.name).join(', '), expected: `${A.adviserNames[0].name} (the adviser named first, on the cover) throughout, with the matching AR number`,
        severity: 'Major Issue', ref: 'Corporations Act s947B(2)(a)/s947C(2)(a) (providing entity); s947B(2)(d) (remuneration)' });
    }
    const clientFL = new Set(parts.map(x => x.toLowerCase()));
    A.practice = [...new Set([...practice, ...autoPractice])].filter(n => !clientFL.has(n.toLowerCase()) && !parts.some(x => x.split(' ')[0] === n.split(' ')[0] && x.split(' ').pop() === n.split(' ').pop()));
    A.practice.forEach(n => n.split(/\s+/).forEach(t => nameTokens.add(t.toLowerCase())));
    const rel = ['spouse', 'partner', 'wife', 'husband', 'son', 'daughter', 'child', 'children', 'dependant', 'dependent', 'beneficiary', 'grandchild', 'mother', 'father', 'sister', 'brother'];
    const relRe = new RegExp(`\\b(?:${rel.map(caseWord).join('|')})\\b[ \\t,:]*(?:is[ \\t]+|named[ \\t]+)?([A-Z][a-z]+(?:[ \\t]+[A-Z][a-z]+)?)`, 'g');
    let r;
    while ((r = relRe.exec(text))) {
      const w = r[1].split(/[ \t]+/);
      if (NAME_STOP.has(w[0].toLowerCase())) continue;
      if (w.length === 1) relatedFirst.add(w[0]); else if (surnames.has(w[w.length - 1])) declared.add(r[1]);
    }
    [...declared, ...relatedFirst].forEach(n => n.split(' ').forEach(t => nameTokens.add(t.toLowerCase())));
    A.client = { aliases, names: parts, surnames: [...surnames], declared: [...declared], relatedFirst: [...relatedFirst], line: cm.index !== null ? lineAt(cm.index) + 1 : null, source: cm.source };
    const foreign = new Map(), nearMiss = new Map(), nameForms = new Set();
    const STREET_WORD = /^(?:Street|St|Road|Rd|Avenue|Ave|Drive|Court|Ct|Crescent|Cres|Place|Pl|Parade|Pde|Way|Lane|Close|Grove|Terrace|Tce|Boulevard|Highway|Circuit|Esplanade|Square)$/;
    lines.forEach((l, i) => {
      if (i === A.client.line - 1 || ROLE_LINE_RE.test(l)) return;
      for (const n of nameRuns(l)) {
        const w = n.name.split(' '); const first = w[0], last = w[w.length - 1];
        n.name.split(' ').forEach(t => nameTokens.add(t.toLowerCase()));
        if (ignore.has(n.name.toLowerCase())) continue;
        if (STREET_WORD.test(last)) continue;                                    // "Smith Street": an address, not a person
        if (/\b(?:property|rental|rent|loan|mortgage|home|house|unit|land|farm|block|residence|apartment)\b[^\t\n]{0,25}[-–:][ ]*$/i.test(l.slice(0, n.col))) continue;   // "Investment Property - Mount Gambier": a place
        const span = { start: starts[i] + n.col, end: starts[i] + n.end };
        if (parts.includes(n.name) || declared.has(n.name) || isPracticeName(n.name)) continue;
        // "Darren Allocated pension": a client or related-party first name followed only by ordinary financial words is the client's first name, not a second person
        if (w.length >= 2 && new Set([...parts.map(x => x.split(' ')[0]), ...aliases, ...relatedFirst, ...[...declared].map(x => x.split(' ')[0])]).has(first) && w.slice(1).every(x => NAME_STOP.has(x.toLowerCase()) || NOT_SURNAME_RE.test(x))) continue;
        // Same first and last name as the client but with or without a middle name: the same person (noted once, as Minor)
        const flHit = parts.find(pn => { const pw = pn.split(' '); return pw[0] === first && pw[pw.length - 1] === last && pn !== n.name; });
        if (flHit) { nameForms.add(n.name); nameForms.add(flHit); continue; }
        // In a "Prepared for / Client / Dear" position, any other name that is not the client is a wrong-client leak, even with the same surname
        if (CLIENT_CUE_RE.test(l.slice(0, n.col)) && !w.some(x => ORG_NOUNS.has(x.toLowerCase()) || COMMON_WORDS.has(x.toLowerCase()))) { if (!foreign.has(n.name)) foreign.set(n.name, { name: n.name, spans: [] }); foreign.get(n.name).spans.push(span); continue; }
        // Near-miss spelling of the client's own name (e.g. "Robert Tayler" or "Robret Taylor")
        const target = parts.find(p => { const [pf, ...pr] = p.split(' '); const pl = pr[pr.length - 1];
          return (first === pf && last !== pl && lev(last.toLowerCase(), pl.toLowerCase()) <= 2) || (last === pl && first !== pf && lev(first.toLowerCase(), pf.toLowerCase()) <= (pf.length >= 7 ? 2 : 1) && !relatedFirst.has(first)); });
        if (target) { if (!nearMiss.has(n.name)) nearMiss.set(n.name, { name: n.name, target, spans: [] }); nearMiss.get(n.name).spans.push(span); continue; }
        if (w.every(x => tokens.has(x)) && w.length < Math.max(...parts.map(pn => pn.split(' ').length)) && parts.some(pn => pn.split(' ')[0] === first && pn.split(' ').pop() === last)) { nameForms.add(n.name); parts.filter(pn => pn.split(' ')[0] === first).forEach(pn => nameForms.add(pn)); continue; }
        if (w.every(x => tokens.has(x)) || surnames.has(last) || (!surnames.size && tokens.has(first))) continue;
        if (!looksLikePerson(n, l)) continue;
        if (!foreign.has(n.name)) foreign.set(n.name, { name: n.name, spans: [] });
        foreign.get(n.name).spans.push(span);
      }
    });
    const others = [...declared, ...[...relatedFirst].filter(f => ![...declared, ...parts].some(d => d.split(' ')[0] === f))].filter((n, i, a) => a.indexOf(n) === i && !parts.includes(n));
    const knownList = parts.join(' & ') + (others.length ? `. Declared parties: ${others.join(', ')}` : '');
    for (const f of foreign.values()) {
      A.foreign.push(f);
      add({ rule: 'foreign-name', report: 'SOA narrative', category: 'Client identity & privacy', loc: where(f.spans[0].start),
        issue: `"${f.name}" is not the client or a declared related party. Possible cross-client data carried over from another file.`,
        found: `${f.name}${f.spans.length > 1 ? ` (${f.spans.length} mentions)` : ''}`, expected: `Client: ${knownList}`,
        severity: 'Critical Breach', ref: 'Privacy Act 1988 APP 6 & APP 11', ...(parts.length === 1 ? { fixable: true, spans: f.spans.map(s => ({ ...s, text: parts[0] })) } : { fixable: false, note: 'Joint clients: choose which client was meant, then replace the name by hand.' }) });
    }
    if (nameForms.size) add({ rule: 'name-format', report: 'SOA narrative', category: 'Client identity & privacy', loc: { text: 'Whole document', line: null, page: null },
      issue: "The client's name appears with and without a middle name. A middle name is not required, but keep the name consistent and use the full legal name where it matters (for example nominations and insurance ownership).",
      found: [...nameForms].join(' / '), expected: 'One consistent form of the name', severity: 'Minor Issue', ref: 'RG 175: SOA must be accurate' });
    for (const f of nearMiss.values()) {
      add({ rule: 'name-typo', report: 'SOA narrative', category: 'Client identity & privacy', loc: where(f.spans[0].start),
        issue: `"${f.name}" looks like a misspelling of the client's name.`, found: `${f.name}${f.spans.length > 1 ? ` (${f.spans.length} mentions)` : ''}`,
        expected: f.target, severity: 'Major Issue', ref: 'RG 175: SOA must be accurate', fixable: true, spans: f.spans.map(s => ({ ...s, text: f.target })) });
    }
    const fileNames = clientFromFileName(meta.fileName);
    if (fileNames && cm.source !== 'file name') {
      const fSur = new Set(fileNames.map(n => n.split(' ').pop().toLowerCase()));
      const dSur = [...surnames].map(x => x.toLowerCase());
      if (dSur.length && !dSur.some(x => fSur.has(x))) add({ rule: 'file-client', report: 'Word document', category: 'Client identity & privacy', loc: { text: 'File name', line: null, page: null },
        issue: 'The file name refers to a different client from the one named in the document.', found: `File: ${meta.fileName}`, expected: `A file name for ${parts.join(' & ')}`,
        severity: 'Critical Breach', ref: 'Privacy Act 1988 APP 11 (wrong-client document)' });
    }
  } else {
    A.practice = [...new Set([...practice, ...autoPractice])];
    add({ rule: 'no-client', report: 'SOA narrative', category: 'Client identity & privacy', loc: { text: 'Document header', line: 1, page: pm.pages ? pm.pages[0] : null },
      issue: 'The client could not be identified from a "Client:" line, a "Prepared for" block, the file name or the letter greeting, so the identity check could not run.', found: 'Client not identified',
      expected: 'Client name(s) near the top of the document', severity: 'Major Issue', ref: 'Client identification' });
  }

  /* ---------- 2. Portfolio allocation (portfolio-level, not per investment) ---------- */
  const cellsOf = l => {
    const pipes = (l.match(/\|/g) || []).length;
    if (!(pipes >= 2 || l.includes('\t'))) return null;
    const parts = l.split(pipes >= 2 ? '|' : '\t');
    const cells = []; let pos = 0;
    parts.forEach((part, k) => {
      const lead = part.length - part.trimStart().length; const t = part.trim();
      const edge = pipes >= 2 && (k === 0 || k === parts.length - 1) && !t;
      if (!edge) cells.push({ t, at: pos + lead });
      pos += part.length + 1;
    });
    return cells.filter(c => c.t).length >= 2 ? cells : null;
  };
  const context = i => { for (let k = i - 1; k >= Math.max(0, i - 3); k--) { const t = lines[k].trim(); if (t && !cellsOf(lines[k]) && !pm.markers.has(k)) return t.replace(/[:|]+$/, '').trim(); } return null; };
  const entriesOf = (l, i) => {
    const out = [];
    const re = /([A-Za-z][A-Za-z &/'().\-–]{1,80}?)[ \t]*[:=\-–]?[ \t]*(?:\$[ \t]?([\d,]+(?:\.\d{1,2})?)[ \t]*[(,–-]?[ \t]*)?(\d{1,3}(?:\.\d+)?)[ \t]*%/dg;
    let m;
    while ((m = re.exec(l))) {
      const name = m[1].replace(/^[\s\-–•*]+/, '').replace(/[\s(\-–.:/&]+$/, '').trim();
      const pctEnd = m.indices[3][1] + 1;
      const after = l.slice(pctEnd, pctEnd + 40);
      if (ATTR_AFTER_RE.test(after) || !isItemName(name)) continue;
      let amt = m[2] ? { value: toNum(m[2]), start: starts[i] + m.indices[2][0], end: starts[i] + m.indices[2][1] } : null;
      if (!amt) { const am = /^[ \t]*\)?[ \t]*[(,–-]?[ \t]*\$[ \t]?([\d,]+(?:\.\d{1,2})?)/d.exec(after); if (am) amt = { value: toNum(am[1]), start: starts[i] + pctEnd + am.indices[1][0], end: starts[i] + pctEnd + am.indices[1][1] }; }
      out.push({ name, pct: parseFloat(m[3]), start: starts[i] + m.indices[3][0], end: starts[i] + m.indices[3][1], line: i + 1, amt, ...classifyItem(name, st) });
    }
    if (!out.length) {
      const re2 = /(\d{1,3}(?:\.\d+)?)[ \t]*%[ \t]+(?:in[ \t]+|to[ \t]+|into[ \t]+)?([A-Za-z][A-Za-z &/'-]{2,50})/dg;
      while ((m = re2.exec(l))) {
        const name = m[2].replace(/\b(?:and|with|plus)\b.*$/i, '').trim();
        if (!isItemName(name) || /^(?:growth|defensive)/i.test(name)) continue;
        out.push({ name, pct: parseFloat(m[1]), start: starts[i] + m.indices[1][0], end: starts[i] + m.indices[1][1], line: i + 1, amt: null, ...classifyItem(name, st) });
      }
    }
    return out;
  };
  const groups = [], riskCols = [];
  const mkGroup = (entries, label, extra = {}) => {
    const sum = r2(entries.reduce((a, e) => a + e.pct, 0));
    const classified = entries.every(e => e.gShare !== null && e.gShare !== undefined);
    const pure = classified && entries.every(e => e.gShare === 0 || e.gShare === 1);
    const growth = classified ? r2(entries.reduce((a, e) => a + e.pct * e.gShare, 0)) : null;
    const def = classified ? r2(entries.reduce((a, e) => a + e.pct * (1 - e.gShare), 0)) : null;
    return { entries, label, sum, classified, pure, growth, def, stated: null, statedAmt: null, subs: [], from: entries[0].line - 1, to: entries[entries.length - 1].line - 1, ...extra };
  };
  const cellVal = t => {
    const p = /^\(?(\d{1,3}(?:\.\d+)?)\s*%\)?$/.exec(t); if (p) return { kind: 'pct', v: parseFloat(p[1]), num: p[1] };
    const a = /^\$[ \t]?([\d,]+(?:\.\d{1,2})?)$|^(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?)$/.exec(t); if (a) return { kind: 'amt', v: toNum(a[1] || a[2]), num: a[1] || a[2] };
    return null;
  };
  // A row is a grand total, a subtotal (e.g. "Growth total", "Total defensive", "Growth assets") or a holding
  const totalKind = name => {
    const n = String(name).trim().replace(/:$/, '');
    if (/^(?:grand\s+|overall\s+|portfolio\s+)?total(?:\s+(?:portfolio|allocation|assets?|investments?|holdings|value|balance|%))?$|^total portfolio/i.test(n)) return 'grand';
    if (/\btotals?\b|\bsub[- ]?totals?\b/i.test(n) || PURE_SPLIT_RE.test(n)) return 'sub';
    return null;
  };
  // If holdings add to about 200% (or more), look for unlabelled rows that equal the sum of the rows before
  // or after them: those are subtotals or a grand total, not holdings.
  const splitSelfSums = entries => {
    const tol = Math.max(st.allocTol, 0.1), total = entries.reduce((a, e) => a + e.pct, 0);
    if (Math.abs(total - 100) <= st.allocTol || total < 150) return null;
    const attempt = list => {
      const keep = [], subs = []; let run = [], grand = null;
      for (const e of list) {
        const rs = run.reduce((a, x) => a + x.pct, 0), ks = keep.reduce((a, x) => a + x.pct, 0);
        if (run.length >= 2 && Math.abs(e.pct - rs) <= tol) { subs.push({ label: e.name, stated: { val: e.pct, start: e.start, end: e.end }, sum: r2(rs), entries: run }); run = []; }
        else if (keep.length >= 2 && Math.abs(e.pct - ks) <= tol && Math.abs(e.pct - 100) <= 1) grand = e;
        else { keep.push(e); run.push(e); }
      }
      const ks = keep.reduce((a, x) => a + x.pct, 0);
      return (subs.length || grand) && Math.abs(ks - 100) <= Math.max(st.allocTol, 1) ? { keep, subs, grand } : null;
    };
    const fwd = attempt(entries); if (fwd) return fwd;
    const back = attempt([...entries].reverse());
    return back ? { keep: back.keep.reverse(), subs: back.subs, grand: back.grand } : null;
  };
  const shortLabel = t => t && t.length <= 60 ? t : null;
  const grandChecks = [];
  const processTable = T => {
    let header = null; const rows = []; let totals = null; const subRows = []; const extraTotals = [];
    T.lines.forEach(({ i, cells }) => {
      if (cells.every(c => !c.t || /^:?-{2,}:?$/.test(c.t))) return;
      const vals = cells.slice(1).map(c => { const v = cellVal(c.t); if (!v) return null; const off = c.t.indexOf(v.num); return { ...v, start: starts[i] + c.at + off, end: starts[i] + c.at + off + v.num.length }; });
      const name = cells[0].t;
      if (!vals.some(Boolean)) { if (!rows.length) header = cells.slice(1).map(c => c.t); return; }
      const tk = totalKind(name);
      if (tk === 'grand') { if (!totals) totals = vals; else extraTotals.push({ vals, line: i + 1 }); return; }
      if (tk === 'sub') { subRows.push({ name, vals, pos: rows.length, line: i + 1 }); return; }
      rows.push({ name, vals, line: i + 1 });
    });
    if (rows.length < 2) return;
    const nameHead = T.lines.length && header ? (T.lines.find(x => cellsOf(lines[x.i]))?.cells[0]?.t || '') : '';
    if (/fee|cost|charge|premium|return|performance|tax/i.test(nameHead) || rows.filter(r => /fee|cost|premium|charge|return/i.test(r.name)).length > rows.length / 2) return;
    // Economic / return assumption tables ("Domestic Equity 7.20% | 3.40% growth | 3.80% income | 75% franking") are rates, not an allocation that must sum to 100%
    const tCtx = context(T.from) || '';
    if (/assumption|economic|return|yield|rate of|projection|earning/i.test(tCtx) || (header && header.some(h => /franking|yield|return|earning/i.test(h)))) return;
    const ncol = Math.max(...rows.map(r => r.vals.length), header ? header.length : 0);
    const kinds = [];
    for (let c = 0; c < ncol; c++) {
      const h = header ? header[c] || '' : '';
      const cv = rows.map(r => r.vals[c]).filter(Boolean);
      if (!cv.length) kinds[c] = 'other';
      else if (cv.every(v => v.kind === 'amt')) kinds[c] = 'amt';
      else if (cv.every(v => v.kind === 'pct')) {
        if (h && ATTR_H.test(h) && !/alloc|weight|% of portfolio|portfolio %/i.test(h)) kinds[c] = /growth/i.test(h) ? 'growthAttr' : /defensive/i.test(h) ? 'defAttr' : 'attr';
        else if (h && WEIGHT_H.test(h)) kinds[c] = 'weight';
        else kinds[c] = 'weight?';
      } else kinds[c] = 'other';
    }
    kinds.forEach((k, c) => {   // a "Risk profile" / benchmark column in the allocation table is the document's own target
      const h = header ? header[c] || '' : '';
      if (k !== 'attr' || !/risk\s*profile|benchmark|strategic|target\s+alloc/i.test(h)) return;
      const es = rows.filter(r => r.vals[c] && r.vals[c].v !== 0).map(r => ({ pct: r.vals[c].v, ...classifyItem(r.name, st) }));
      if (es.length < 2 || !es.every(e => e.gShare !== null && e.gShare !== undefined)) return;
      const sum = r2(es.reduce((a, e) => a + e.pct, 0));
      if (Math.abs(sum - 100) <= st.allocTol + 0.5) riskCols.push({ growth: r2(es.reduce((a, e) => a + e.pct * e.gShare, 0)), label: h.trim(), line: T.from });
    });
    const amtCols = kinds.map((k, c) => k === 'amt' ? c : -1).filter(c => c >= 0);
    const unsure = kinds.map((k, c) => k === 'weight?' ? c : -1).filter(c => c >= 0);
    const colSum = c => rows.reduce((a, r) => a + (r.vals[c] ? r.vals[c].v : 0), 0);
    if (unsure.length) {
      if (unsure.length === 1 && !kinds.includes('weight')) kinds[unsure[0]] = Math.abs(colSum(unsure[0]) - 100) <= 40 ? 'weight' : 'attr';
      else unsure.forEach(c => { kinds[c] = Math.abs(colSum(c) - 100) <= 15 ? 'weight' : 'attr'; });
    }
    const weightCols = kinds.map((k, c) => k === 'weight' ? c : -1).filter(c => c >= 0);
    const itemish = rows.filter(r => isItemName(r.name) || ITEM_RE.test(r.name)).length >= rows.length / 2 || (header && header.some(h => /alloc|weight|% of portfolio/i.test(h)));
    if (!itemish || !weightCols.length) return;
    const gCol = kinds.indexOf('growthAttr'), dCol = kinds.indexOf('defAttr');
    const label = shortLabel(context(T.from)) || (/alloc|asset/i.test(context(T.from) || '') ? 'Asset allocation' : 'Allocation table');
    for (const c of weightCols) {
      const left = amtCols.filter(a => a < c).pop(), ac = left !== undefined ? left : amtCols.find(a => a > c);
      const rowIdx = rows.map((r, k) => r.vals[c] ? k : -1).filter(k => k >= 0);
      let entries = rows.filter(r => r.vals[c]).map(r => {
        let cls = classifyItem(r.name, st);
        if (gCol >= 0 && r.vals[gCol]) cls = { cls: 'attr', gShare: r.vals[gCol].v / 100 };
        else if (dCol >= 0 && r.vals[dCol]) cls = { cls: 'attr', gShare: 1 - r.vals[dCol].v / 100 };
        const av = ac !== undefined ? r.vals[ac] : null;
        return { name: r.name, pct: r.vals[c].v, start: r.vals[c].start, end: r.vals[c].end, line: r.line, amt: av ? { value: av.v, start: av.start, end: av.end } : null, ...cls };
      });
      if (entries.length < 2) continue;
      // Labelled subtotal rows: match each to the run of holdings before it (or after it, for heading-style rows)
      const subs = [];
      const colSubs = subRows.filter(x => x.vals[c]);
      colSubs.forEach((x, k) => {
        const prevPos = k ? colSubs[k - 1].pos : 0, nextPos = k < colSubs.length - 1 ? colSubs[k + 1].pos : rows.length;
        const runOf = (a, b) => entries.filter((e, j) => rowIdx[j] >= a && rowIdx[j] < b);
        const v = x.vals[c].v, before = runOf(prevPos, x.pos), after = runOf(x.pos, nextPos);
        const sum = es => r2(es.reduce((a, e) => a + e.pct, 0));
        const run = before.length && Math.abs(sum(before) - v) <= st.allocTol ? before : after.length && Math.abs(sum(after) - v) <= st.allocTol ? after : (before.length ? before : after);
        if (/growth/i.test(x.name)) run.forEach(e => { if (e.gShare === null) Object.assign(e, { cls: 'growth', gShare: 1 }); });
        if (/defensive|income/i.test(x.name)) run.forEach(e => { if (e.gShare === null) Object.assign(e, { cls: 'defensive', gShare: 0 }); });
        subs.push({ label: x.name, stated: { val: v, start: x.vals[c].start, end: x.vals[c].end }, sum: sum(run), entries: run });
      });
      let statedGrand = totals && totals[c] ? { val: totals[c].v, start: totals[c].start, end: totals[c].end } : null;
      const self = splitSelfSums(entries);
      if (self) { entries = self.keep; subs.push(...self.subs); if (self.grand && !statedGrand) statedGrand = { val: self.grand.pct, start: self.grand.start, end: self.grand.end }; }
      const col = header ? header[c] : null;
      const g = mkGroup(entries, col && !/^(?:%|allocation|weight)$/i.test(col) ? `${label} (${col})` : label, { col, context: label, table: true });
      g.subs = subs;
      if (statedGrand) g.stated = statedGrand;
      if (totals && ac !== undefined && totals[ac]) g.statedAmt = { value: totals[ac].v, start: totals[ac].start, end: totals[ac].end };
      if (ac !== undefined) {
        const hold = r2(entries.reduce((a, e) => a + (e.amt ? e.amt.value : 0), 0));
        const own = subRows.find(x => x.vals[ac] && Math.abs(x.vals[ac].v - hold) <= 1);
        if (own && (!g.statedAmt || Math.abs(g.statedAmt.value - hold) > 1)) {
          if (g.statedAmt) extraTotals.unshift({ vals: totals, line: null });          // the table's Total row is the overall total
          g.statedAmt = { value: own.vals[ac].v, start: own.vals[ac].start, end: own.vals[ac].end };
        }
      }
      g.from = T.from; g.to = T.to;
      groups.push(g);
      // a later "Total" row: the overall total of this and the previous account(s); it must equal their totals added up
      for (const x of extraTotals) {
        const v = ac !== undefined && x.vals[ac] ? x.vals[ac] : x.vals.find(Boolean); if (!v) continue;
        const prior = groups.filter(q => q.table && q.statedAmt).map(q => q.statedAmt.value);
        let okSum = false; for (let k = 2; k <= prior.length && !okSum; k++) okSum = Math.abs(prior.slice(-k).reduce((a, b) => a + b, 0) - v.v) <= 1;
        if (!okSum && prior.length >= 2) grandChecks.push({ v, sums: prior.slice(-2) });
      }
    }
  };
  {
    let blk = null, tbl = null;
    const openBlk = i => {
      let label = context(i), sub = null;
      if (label && /^(?:growth|defensive|income)(?:\s+assets?)?$/i.test(label)) { sub = label; let k = i - 1; while (k > 0 && lines[k].trim() !== sub) k--; label = context(k) || label; }
      return { subs: [{ label: sub, entries: [], stated: null }], from: i, to: i, label, blanks: 0, stated: null, statedAmt: null };
    };
    const closeBlk = () => {
      if (!blk) return;
      const subsWith = blk.subs.filter(s => s.entries.length);
      const all = subsWith.flatMap(s => s.entries);
      if (all.length >= 2) {
        const sumOf = es => es.reduce((a, e) => a + e.pct, 0);
        const each100 = subsWith.length >= 2 && subsWith.every(s => Math.abs(sumOf(s.entries) - 100) <= st.allocTol);
        if (each100) subsWith.forEach(s => groups.push(mkGroup(s.entries, s.label || blk.label, { context: blk.label })));
        else {
          const self = splitSelfSums(all);
          const g = mkGroup(self ? self.keep : all, blk.label, { context: blk.label, stated: blk.stated, statedAmt: blk.statedAmt });
          g.subs = subsWith.filter(s => s.stated).map(s => ({ label: s.label, stated: s.stated, sum: r2(sumOf(s.entries)), entries: s.entries })).concat(self ? self.subs : []);
          if (self && self.grand && !g.stated) g.stated = { val: self.grand.pct, start: self.grand.start, end: self.grand.end };
          groups.push(g);
        }
      }
      blk = null;
    };
    const closeTbl = () => { if (tbl) { processTable(tbl); tbl = null; } };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i], t = l.trim();
      const cells = cellsOf(l);
      if (cells) { closeBlk(); if (!tbl) tbl = { lines: [], from: i, to: i }; tbl.lines.push({ i, cells }); tbl.to = i; continue; }
      closeTbl();
      if (pm.markers.has(i)) continue;
      if (!t) { if (blk && ++blk.blanks > 1) closeBlk(); continue; }
      if (i >= hfStart || isHeadingLine(i)) { closeBlk(); continue; }
      if (/%/.test(l) && (/sub[- ]?total/i.test(l) || /^\s*[-•*]?\s*(?:(?:growth|defensive|income)(?:\s+assets?)?\s+totals?|total\s+(?:growth|defensive|income))\b/i.test(l))) {
        if (blk) { const m = /(\d{1,3}(?:\.\d+)?)\s*%/d.exec(l); if (m) blk.subs[blk.subs.length - 1].stated = { val: +m[1], start: starts[i] + m.indices[1][0], end: starts[i] + m.indices[1][1] }; }
        continue;
      }
      if (/^\s*[-•*]?\s*(?:grand\s+)?total\b/i.test(l) && /%|\$/.test(l)) {
        const pm2 = /(\d{1,3}(?:\.\d+)?)\s*%/d.exec(l), am = /\$[ \t]?([\d,]+(?:\.\d{1,2})?)/d.exec(l);
        const stated = pm2 ? { val: +pm2[1], start: starts[i] + pm2.indices[1][0], end: starts[i] + pm2.indices[1][1] } : null;
        const statedAmt = am ? { value: toNum(am[1]), start: starts[i] + am.indices[1][0], end: starts[i] + am.indices[1][1] } : null;
        if (blk) { blk.stated = stated; blk.statedAmt = statedAmt; blk.to = i; closeBlk(); }
        else { const last = groups[groups.length - 1]; if (last && !last.stated && i - last.to <= 2) { last.stated = stated; last.statedAmt = last.statedAmt || statedAmt; } }
        continue;
      }
      const es = entriesOf(l, i);
      if (es.length) { if (!blk) blk = openBlk(i); blk.subs[blk.subs.length - 1].entries.push(...es); blk.to = i; blk.blanks = 0; continue; }
      if (blk && /%/.test(l) && /\b(?:growth|defensive)\b/i.test(l) && l.length < 90) continue;
      if (blk && t.split(/\s+/).length <= 8 && !/[.!?]$/.test(t)) { blk.subs.push({ label: t.replace(/:$/, ''), entries: [], stated: null }); blk.blanks = 0; continue; }
      closeBlk();
    }
    closeBlk(); closeTbl();
  }
  groups.forEach((g, gi) => {
    const loc = where(g.entries[0].start);
    const label = g.label || 'Portfolio allocation';
    if (Math.abs(g.sum - 100) > st.allocTol) {
      add({ rule: 'alloc-sum', group: gi, report: 'Portfolio / CALM', category: 'Arithmetic error', loc,
        issue: `${label}: the portfolio's ${g.entries.length} holdings add up to ${g.sum}% of the total, not 100%.`,
        found: g.entries.map(x => `${x.name} ${x.pct}%`).join(' + ') + ` = ${g.sum}%`,
        expected: `100% of the total portfolio (currently ${g.sum > 100 ? 'over' : 'under'} by ${r2(Math.abs(g.sum - 100))}%)`,
        severity: 'Moderate Issue', ref: 'RG 175: SOA figures must be accurate and not misleading', fixable: true });
    }
    if (g.stated && Math.abs(g.stated.val - g.sum) > st.allocTol) {
      add({ rule: 'alloc-stated', group: gi, report: 'Portfolio / CALM', category: 'Arithmetic error', loc: where(g.stated.start),
        issue: `${label}: the stated portfolio total does not match the sum of its holdings.`, found: `Stated total ${g.stated.val}%`, expected: `Holdings sum to ${g.sum}%`,
        severity: 'Moderate Issue', ref: 'RG 175: SOA figures must be accurate and not misleading', fixable: true });
    }
    for (const s of g.subs) if (Math.abs(s.stated.val - s.sum) > st.allocTol) {
      add({ rule: 'alloc-subtotal', group: gi, report: 'Portfolio / CALM', category: 'Arithmetic error', loc: where(s.stated.start),
        issue: `${s.label || 'Subtotal'}: the subtotal does not match its holdings.`, found: `${s.label || 'Subtotal'} ${s.stated.val}%`, expected: `Holdings sum to ${s.sum}%`,
        severity: 'Moderate Issue', ref: 'RG 175: SOA figures must be accurate', fixable: true });
    }
    const withAmt = g.entries.filter(e => e.amt);
    if (withAmt.length === g.entries.length) {
      const tot = withAmt.reduce((a, e) => a + e.amt.value, 0); g.totalAmt = tot;
      const dec = Math.max(...g.entries.map(e => decimals(e.pct)));
      const tol = Math.max(st.allocTol, 0.5 * 10 ** -dec + 0.05);
      g.weightErr = g.entries.filter(e => Math.abs(e.pct - e.amt.value / tot * 100) > tol);
      if (g.weightErr.length) {
        add({ rule: 'weight-amount', group: gi, report: 'Portfolio / CALM', category: 'Arithmetic error', loc: where(g.weightErr[0].start),
          issue: `${label}: ${g.weightErr.length} holding${g.weightErr.length > 1 ? 's show a percentage' : ' shows a percentage'} that does not match its dollar amount as a share of the ${fmt$(tot)} portfolio.`,
          found: g.weightErr.map(e => `${e.name}: ${e.pct}% (${fmt$(e.amt.value)})`).join('; '),
          expected: g.weightErr.map(e => `${e.name}: ${r2(e.amt.value / tot * 100)}%`).join('; '),
          severity: 'Moderate Issue', ref: 'RG 175: SOA figures must be accurate', fixable: true });
      }
      if (g.statedAmt && Math.abs(g.statedAmt.value - tot) > 1) {
        add({ rule: 'amount-total', group: gi, report: 'Portfolio / CALM', category: 'Arithmetic error', loc: where(g.statedAmt.start),
          issue: `${label}: the stated dollar total does not equal the sum of the holdings.`, found: `Stated ${fmt$(g.statedAmt.value)}`, expected: `Holdings sum to ${fmt$(tot)}`,
          severity: 'Moderate Issue', ref: 'RG 175: SOA figures must be accurate', fixable: true });
      }
    }
  });
  A.groups = groups;
  for (const gc of grandChecks) add({ rule: 'amount-grand', report: 'Portfolio / CALM', category: 'Arithmetic error', loc: where(gc.v.start),
    issue: 'The overall total does not equal the account totals added together.', found: `Stated ${fmt$(gc.v.v)}`, expected: `Accounts total ${fmt$(gc.sums.reduce((a, b) => a + b, 0))} (${gc.sums.map(fmt$).join(' + ')})`,
    severity: 'Moderate Issue', ref: 'RG 175: SOA figures must be accurate' });

  /* ---------- 3. Risk profile alignment ---------- */
  const profRes = [
    new RegExp(`\\b(${P_ALT})[ \\t]+(?:risk[ \\t]+)?(?:profile|investor)\\b`, 'i'),
    new RegExp(`\\brisk[ \\t]+profile[ \\t]*(?:is|of|:|-|–|=)?[ \\t]*(?:assessed[ \\t]+as[ \\t]+)?(?:an?[ \\t]+)?(${P_ALT})\\b`, 'i'),
  ];
  let pmm = null;
  for (const re of profRes) { const m = re.exec(text); if (m && (!pmm || m.index < pmm.index)) pmm = m; }
  const pctProf = /risk[ \t]+profile[^.\n%]{0,40}?(\d{1,3}(?:\.\d+)?)[ \t]*%[ \t]*growth|(\d{1,3}(?:\.\d+)?)[ \t]*%[ \t]*growth[^.\n]{0,30}?risk[ \t]+profile/i.exec(text);
  if (pctProf && (!pmm || pctProf.index < pmm.index)) {
    const g = +(pctProf[1] || pctProf[2]);
    A.profile = { name: `${g}% growth`, g, d: r2(100 - g), stated: true, idx: pctProf.index };
  } else if (pmm) {
    const name = canonProfile(pmm[1], st);
    const sm = /(\d{1,3}(?:\.\d+)?)\s*%\s*growth[^\n\d]{0,20}?(\d{1,3}(?:\.\d+)?)\s*%\s*defensive/i.exec(lineText(pmm.index));
    const defG = st.profiles[name];
    A.profile = { name, g: sm ? +sm[1] : defG, d: sm ? +sm[2] : (defG !== undefined ? 100 - defG : undefined), stated: !!sm, idx: pmm.index };
  }
  const chg = new RegExp(`\\b(?:change|changing|move|moving|adjust|adjusting|switch|switching|reduce|reducing|increase|increasing|update|updating)[ \\t]+(?:your[ \\t]+)?risk[ \\t]+profile[ \\t]+from[ \\t]+(?:an?[ \\t]+|the[ \\t]+)?(?:\\d{1,3}(?:\\.\\d+)?[ \\t]*%[ \\t]*growth|${P_ALT})[^\\n.]{0,20}?[ \\t]to[ \\t]+(?:an?[ \\t]+|the[ \\t]+)?(?:(\\d{1,3}(?:\\.\\d+)?)[ \\t]*%[ \\t]*growth|(${P_ALT}))`, 'i').exec(text);
  if (chg) {
    const g2 = chg[1] !== undefined ? +chg[1] : st.profiles[canonProfile(chg[2], st)];
    if (g2 !== undefined) A.profile = { name: chg[1] !== undefined ? `${g2}% growth (recommended change)` : `${canonProfile(chg[2], st)} (recommended change)`, g: g2, d: r2(100 - g2), stated: true, idx: chg.index, changed: true };
  }
  if (riskCols.length) {
    const rc = riskCols[0], rcAt = starts[Math.min(rc.line, starts.length - 1)] || 0;
    if (!A.profile || !A.profile.stated) A.profile = { name: A.profile ? A.profile.name : `${rc.growth}% growth`, g: rc.growth, d: r2(100 - rc.growth), stated: true, src: `"${rc.label}" column of the allocation table`, idx: A.profile ? A.profile.idx : rcAt };
    else if (Math.abs(A.profile.g - rc.growth) > st.riskTol) add({ rule: 'profile-table', report: 'Portfolio / CALM', category: 'Internal inconsistency', loc: join(where(A.profile.idx), where(rcAt)),
      issue: `The risk profile is stated as ${A.profile.g}% growth, but the "${rc.label}" column of the allocation table totals ${rc.growth}% growth.`, found: `${A.profile.g}% growth (text) vs ${rc.growth}% growth (table)`, expected: 'One documented target allocation for the client\'s risk profile',
      severity: 'Moderate Issue', ref: 'RG 175: SOA figures must be accurate' });
  }
  const recPats = [
    /\b(?:[Rr]ecommend\w*|[Pp]ropos\w*|[Aa]dvis\w*|[Ss]uggest\w*)\b[^\n.]{0,160}?\b((?:[A-Z][A-Za-z&+'-]*[ \t]+){0,5}?(?:Portfolio|Fund|Option))\b/d,
    /\b(?:[Ss]witch\w*|[Tt]ransfer\w*|[Ii]nvest\w*|[Rr]oll(?:ing)?[ \t-]?over)\b[^\n.]{0,160}?\b((?:[A-Z][A-Za-z&+'-]*[ \t]+){0,5}?(?:Portfolio|Fund|Option))\b/d,
  ];
  let rm = null;
  for (const re of recPats) { rm = re.exec(text); if (rm) break; }
  if (rm && lineAt(rm.indices[1][0]) < hfStart) {
    const name = rm[1].trim();
    const start = rm.indices[1][0], end = start + name.length;
    const recLine = lineAt(start);
    const kwM = new RegExp(`\\b(${P_ALT})\\b`, 'i').exec(name);
    const after = text.slice(end, starts[recLine] + lines[recLine].length);
    const sp = /^\s*\(\s*(\d{1,3}(?:\.\d+)?)\s*%\s*growth[^\d\n]{0,20}?(\d{1,3}(?:\.\d+)?)\s*%\s*defensive/di.exec(after);
    const split = sp ? { g: +sp[1], d: +sp[2], gs: end + sp.indices[1][0], ge: end + sp.indices[1][1], ds: end + sp.indices[2][0], de: end + sp.indices[2][1] } : null;
    const REC_WORD = /recommend|propos|new|target|model|suggest|after/i, CUR_WORD = /current|existing|before/i;
    let gi = groups.findIndex(g => g.col && REC_WORD.test(g.col) && !CUR_WORD.test(g.col));
    if (gi < 0) gi = groups.findIndex(g => (g.context || g.label) && REC_WORD.test(g.context || g.label) && !CUR_WORD.test((g.col || '') + (g.context || g.label)));
    let positional = false;
    if (gi < 0) { gi = groups.findIndex(g => g.from >= recLine); positional = true; }
    if (gi < 0 && groups.length) { gi = groups.length - 1; positional = true; }
    let grp = gi >= 0 ? groups[gi] : null;
    // a holdings table found only by position must carry the recommended product's name, otherwise it belongs to another recommendation
    // ("retain your Direct Managed Fund" must not be scored against the children's investment bond table further down)
    if (grp && positional && !split && !((grp.context || '') + ' ' + (grp.label || '')).toLowerCase().includes(name.toLowerCase())) { grp = null; gi = -1; }
    const tableBased = !!(grp && grp.col && !split);
    const inCtx = tableBased && ((grp.context || '') + ' ' + (grp.label || '')).toLowerCase().includes(name.toLowerCase());
    const dispName = tableBased && !inCtx ? 'asset allocation' : name;   // never attach a name scraped from nearby text to a table that does not carry it
    const keyword = kwM && dispName === name ? canonProfile(kwM[1], st) : null;
    let g, gSource;
    if (split) { g = split.g; gSource = 'stated in SOA'; }
    else if (grp && grp.classified && grp.sum) { g = r2(grp.growth / grp.sum * 100); gSource = tableBased ? `from the "${grp.col}" column${grp.pure ? '' : ' (estimated)'}` : grp.pure ? 'from the holdings' : 'estimated from the holdings'; }
    else if (keyword && st.profiles[keyword] !== undefined) { g = st.profiles[keyword]; gSource = `licensee default for "${keyword}"`; }
    A.rec = { name, dispName, start, end, keyword, split, group: gi >= 0 ? gi : null, g, gSource, idx: rm.index };
    const loc = where(start);
    if (split && Math.abs(split.g + split.d - 100) > st.allocTol) {
      add({ rule: 'split-sum', report: 'Portfolio / CALM', category: 'Arithmetic error', loc, issue: `${name}: the stated growth/defensive split does not total 100%.`,
        found: `${split.g}% growth + ${split.d}% defensive = ${r2(split.g + split.d)}%`, expected: '100%', severity: 'Moderate Issue', ref: 'RG 175: SOA figures must be accurate', fixable: true });
    }
    if (split && grp && grp.pure && (Math.abs(split.g - grp.growth) > st.allocTol || Math.abs(split.d - grp.def) > st.allocTol)) {
      add({ rule: 'split-breakdown', report: 'Portfolio / CALM', category: 'Internal inconsistency', loc, issue: `${name}: the stated growth/defensive split differs from the holdings that make up the portfolio.`,
        found: `Stated ${split.g}% growth / ${split.d}% defensive`, expected: `Holdings give ${grp.growth}% growth / ${grp.def}% defensive`,
        severity: 'Moderate Issue', ref: 'RG 175: SOA figures must be accurate', fixable: true });
    }
    const recText = lines[recLine] || '';
    const investmentAdvice = groups.length > 0 || /portfolio|invest|asset allocation|managed fund|\bgrowth\b|defensive/i.test(recText);
    const insuranceOnly = /insurance|\bcover\b|premium|\bTPD\b|income protection|trauma/i.test(recText) && !/portfolio|invest|asset allocation/i.test(recText);
    if (!A.profile && investmentAdvice && !insuranceOnly) {
      add({ rule: 'no-profile', report: 'SOA narrative', category: 'Risk alignment', loc, issue: `A portfolio is recommended (${name}) but no client risk profile is documented.`,
        found: 'Risk profile not stated', expected: 'Documented risk profile that the recommendation is tested against', severity: 'Major Issue', ref: 'Corporations Act s961B, s961G' });
    } else if (A.profile && A.profile.g !== undefined && g !== undefined) {
      const diff = r2(g - A.profile.g), P = A.profile;
      const expected = `${P.name}: ${P.g}% growth / ${P.d}% defensive (${P.stated ? 'as documented' + (P.src ? ' in the ' + P.src : '') : 'licensee default'}, ±${st.riskTol}%)`;
      const both = join(where(P.idx), loc);
      if (diff > st.riskTol) add({ rule: 'risk-over', report: 'Portfolio / CALM', category: 'Risk alignment', loc: both,
        issue: `Recommended ${dispName} carries ${diff}% more growth assets than the client's documented ${P.name} profile, beyond the allowed variance of ±${st.riskTol}%.`, found: `${dispName}: ${g}% growth (${gSource})`, expected,
        severity: 'Major Issue', ref: 'Corporations Act s961B (best interests), s961G (appropriate advice)', fixable: true });
      else if (diff < -st.riskTol) add({ rule: 'risk-under', report: 'Portfolio / CALM', category: 'Risk alignment', loc: both,
        issue: `Recommended ${dispName} is ${Math.abs(diff)}% below the client's ${P.name}${/growth$/i.test(P.name) ? '' : ' growth'} target, beyond the allowed variance of ±${st.riskTol}%, and may not support their objectives.`, found: `${dispName}: ${g}% growth (${gSource})`, expected,
        severity: 'Moderate Issue', ref: 'Corporations Act s961G (appropriate advice)', fixable: true });
      else if (keyword && keyword !== P.name && st.profiles[keyword] !== undefined && st.profiles[keyword] !== P.g) add({ rule: 'risk-label', report: 'Portfolio / CALM', category: 'Risk alignment', loc,
        issue: `The portfolio is named "${keyword}" but the client is documented as ${P.name}.`, found: name, expected: `A ${P.name} portfolio, or a documented reason for the difference`,
        severity: 'Moderate Issue', ref: 'RG 175: SOA must not be misleading', fixable: true });
    }
  }

  /* ---------- 4. Superannuation contributions (only if the SOA covers super) ---------- */
  const amt = '\\$[ \\t]?([\\d,]+(?:\\.\\d{1,2})?)';
  const C = A.contrib;
  if (has.super) {
    C.ss = g1(new RegExp(`${amt}[ \\t]+(?:of|in|via|through|by[ \\t]+way[ \\t]+of)[ \\t]+(?:annual[ \\t]+)?salary[ \\t-]+sacrific`, 'id')) || g1(new RegExp(`salary[ \\t-]+sacrific\\w*(?:(?!\\bSG\\b|super[ \\t]+guarantee|employer|personal[ \\t]+(?:tax|deduct))[^\\n$]){0,40}${amt}`, 'id'));
    C.sg = g1(new RegExp(`${amt}[ \\t]+(?:of|in)[ \\t]+(?:\\bSG\\b|[Ss]uper(?:annuation)?[ \\t]+[Gg]uarantee)`, 'd')) || g1(new RegExp(`(?:\\bSG\\b|[Ss]uper(?:annuation)?[ \\t]+[Gg]uarantee|[Ee]mployer[ \\t]+(?:super[ \\t]+)?contributions?)(?:(?!salary[ \\t-]+sacrific|personal[ \\t]+(?:tax|deduct))[^\\n$]){0,30}${amt}`, 'd'));
    C.pdc = g1(new RegExp(`${amt}[ \\t]+(?:of|in)[ \\t]+personal[ \\t]+(?:tax[- ])?(?:deductible|concessional)`, 'id')) || g1(new RegExp(`personal[ \\t]+(?:tax[- ])?(?:deductible|concessional)[ \\t]+contributions?(?:(?!salary[ \\t-]+sacrific|\\bSG\\b|super[ \\t]+guarantee|employer)[^\\n$]){0,30}${amt}`, 'id'));
    C.total = g1(new RegExp(`${amt}[^\\n$]{0,20}total[ \\t]+concessional`, 'id')) || g1(new RegExp(`total[ \\t]+concessional[^\\n$]{0,40}${amt}`, 'id'));
    C.salary = g1(new RegExp(`(?:salary|remuneration|employment income)(?![ \\t-]*sacrific)[^\\n$]{0,25}${amt}`, 'id'));
    C.carryForward = /carry[- ]?forward|unused concessional (?:contributions )?cap/i.test(text);
    const comps = [['Salary sacrifice', C.ss], ['SG', C.sg], ['Personal deductible', C.pdc]].filter(x => x[1]);
    const compSum = comps.reduce((a, [, v]) => a + v.value, 0);
    if (C.salary && C.sg && C.salary.value >= 10000 && C.salary.value <= 250000) {
      const exp = C.salary.value * rates.sg / 100;
      if (exp - C.sg.value > Math.max(2, exp * 0.01)) {
        C.expectedSG = Math.round(exp);
        add({ rule: 'sg-rate', report: 'Superannuation', category: 'Superannuation Guarantee', loc: where(C.sg.idx),
          issue: `SG is calculated at ${r2(C.sg.value / C.salary.value * 100)}% of salary, below the ${fy} minimum of ${rates.sg}%.`,
          found: `${fmt$(C.sg.value)} (${r2(C.sg.value / C.salary.value * 100)}% of ${fmt$(C.salary.value)})`,
          expected: `${fmt$(exp)} (${rates.sg}% of ${fmt$(C.salary.value)}, assuming salary is ordinary time earnings)`,
          severity: 'Moderate Issue', ref: 'Superannuation Guarantee (Administration) Act 1992', fixable: true });
      }
    }
    if (C.total && comps.length >= 2 && Math.abs(C.total.value - compSum) > 1) {
      add({ rule: 'cc-total', report: 'Superannuation', category: 'Arithmetic error', loc: where(C.total.idx), issue: 'Stated total concessional contributions do not equal the sum of their components.',
        found: `Stated total ${fmt$(C.total.value)}`, expected: comps.map(([k, v]) => `${k} ${fmt$(v.value)}`).join(' + ') + ` = ${fmt$(compSum)}`,
        severity: 'Moderate Issue', ref: 'RG 175: SOA figures must be accurate', fixable: true });
    }
    const ccReported = C.total ? C.total.value : (comps.length ? compSum : null);
    const ccTrue = comps.length ? compSum - (C.sg ? C.sg.value : 0) + (C.expectedSG ?? (C.sg ? C.sg.value : 0)) : ccReported;
    if (ccReported !== null && Math.max(ccReported, ccTrue) > rates.cc) {
      const worst = Math.max(ccReported, ccTrue);
      add({ rule: 'cc-cap', report: 'Superannuation', category: 'Contribution caps', loc: where(C.total ? C.total.idx : comps[0][1].idx),
        issue: `Concessional contributions exceed the ${fy} cap of ${fmt$(rates.cc)} by ${fmt$(worst - rates.cc)}.` + (C.carryForward ? ' Carry-forward is mentioned; confirm eligibility.' : ''),
        found: `${fmt$(ccReported)} p.a.` + (comps.length ? ` (${comps.map(c => c[0]).join(' + ')})` : '') + (ccTrue !== ccReported ? `; ${fmt$(ccTrue)} with SG at ${rates.sg}%` : ''),
        expected: C.carryForward ? `≤ ${fmt$(rates.cc)} plus documented unused cap amounts (TSB under $500,000 at the prior 30 June)` : `≤ ${fmt$(rates.cc)} general cap (${fy}, ${rates.ccSrcLabel})`,
        severity: C.carryForward ? 'Major Issue' : 'Critical Breach', ref: 'ITAA 1997 Div 291 (excess concessional contributions)', fixable: true });
    }
    A.ncc = g1(new RegExp(`(?:non[- ]concessional|after[- ]tax|personal non[- ]deductible)[ \\t]+contributions?[^\\n$]{0,40}${amt}`, 'id')) || g1(new RegExp(`${amt}[^\\n$]{0,25}non[- ]concessional`, 'id'));
    if (A.ncc) {
      const bf = /bring[- ]forward/i.test(text), v = A.ncc.value;
      if ((!bf && v > rates.ncc) || v > rates.ncc * 3) {
        A.ncc.target = bf ? rates.ncc * 3 : rates.ncc;
        add({ rule: 'ncc-cap', report: 'Superannuation', category: 'Contribution caps', loc: where(A.ncc.idx), issue: `Non-concessional contribution exceeds the ${fy} ${bf ? 'three-year bring-forward limit' : 'annual cap'}.`,
          found: fmt$(v), expected: `≤ ${fmt$(A.ncc.target)} (${bf ? '3 × ' : ''}${fmt$(rates.ncc)} ${fy} cap${bf ? '' : ', or document bring-forward eligibility'})`,
          severity: 'Critical Breach', ref: 'ITAA 1997 Div 292 (excess non-concessional contributions)', fixable: true });
      } else if (bf && v > rates.ncc) {
        add({ rule: 'ncc-bf', report: 'Superannuation', category: 'Contribution caps', loc: where(A.ncc.idx), issue: 'Contribution relies on the bring-forward rule. Eligibility (age and total super balance) must be evidenced.',
          found: `${fmt$(v)} (above the ${fmt$(rates.ncc)} annual cap)`, expected: `TSB and age evidence supporting up to ${fmt$(rates.ncc * 3)}`, severity: 'Moderate Issue', ref: 'ITAA 1997 s292-85 (bring-forward)' });
      }
    }
  }

  /* ---------- 5. Client age & dates ---------- */
  const adviceDateM = adv0 ? adv0.m : null;
  const adviceDate = adv0 ? adv0.d : null;
  A.rateBasis = rateBasis;
  A.ratesUsed = { cc: rates.cc, ncc: rates.ncc, sg: rates.sg, tbc: rates.tbc, fyLabel: rates.fyLabel, short: String(rates.fyLabel).replace(/^FY(\d{4})\/\d\d(\d\d)$/, 'FY$1/$2'), src: rates.ccSrcLabel };
  const refDate = adviceDate && validDate(adviceDate) ? new Date(adviceDate.y, adviceDate.mo - 1, adviceDate.d) : today;
  const dobM = /(?:date of birth|\bD\.?O\.?B\.?|born(?: on)?)[ \t]*:?[ \t]*([^\n]{6,40})/i.exec(text);
  const dob = dobM ? parseDateAt(dobM[1]) : null;
  // all dates of birth (a joint SOA has one per client, often in one table row)
  const dobs = [];
  for (const dm2 of text.matchAll(/(?:date of birth|\bD\.?O\.?B\.?)[^\n]*/gi)) for (const x of dm2[0].matchAll(/\b\d{1,2}\/\d{1,2}\/\d{4}\b|\b\d{1,2}(?:st|nd|rd|th)?[ \t]+(?:January|February|March|April|May|June|July|August|September|October|November|December)[ \t,]+\d{4}\b/gi)) { const d = parseDateAt(x[0]); if (d && validDate(d)) dobs.push(d); }
  // a stated age: "you are 55", "aged 55", "(age 55)", "Age: 55" or an Age row in a table, never "is 28 days" or "aged 60+"
  const ageRe = /(?:\byou are[ \t]+|\byou're[ \t]+|(?<!\b(?:or|once|until|when|from|after|before|reach|reached|turn|turns|over|under|below|above|least)[ \t]+)\baged[ \t]+|^[ \t]*age[ \t]*[:\t][ \t]*|\(age[ \t]+|current age[ \t:]+)(\d{2})\b(?![ \t]*(?:\+|%|days?|weeks?|months?|or (?:over|older|more)|and (?:over|older)|years? (?:of )?(?:service|term)))|\b(\d{2})[- ]year[- ]old\b/dgim;
  let clientAge = null;
  for (const ageM of text.matchAll(ageRe)) {
    // the sentence this age sits in: a projected or assumed age ("commence a pension on 1 July 2043 (Age 60)", "retire at age 60") is not the client's current age
    const lineStart = text.lastIndexOf('\n', ageM.index) + 1, sentStart = Math.max(lineStart, text.lastIndexOf('. ', ageM.index) + 1), before = text.slice(sentStart, ageM.index);
    if (/retire|preservation|pension age|eligib|condition of release|commence|assum|project|expect|when you (?:are|turn|reach)|until|at age|by age|\b(?:1 July|30 June) \d{4}|\b20[3-9]\d\b|\b2[1-9]\d\d\b/i.test(before)) continue;
    clientAge = { value: +(ageM[1] || ageM[2]), idx: ageM.index }; break; }
  if (dob && validDate(dob)) {
    const dAge = ageAt(dob, refDate), dAges = (dobs.length ? dobs : [dob]).map(d => ageAt(d, refDate));
    if (clientAge && !dAges.some(a => Math.abs(a - clientAge.value) <= 1)) {
      add({ rule: 'age-dob', report: 'SOA narrative', category: 'Client details', loc: where(clientAge.idx), issue: 'The stated age does not match the date of birth at the advice date.',
        found: `Age ${clientAge.value}`, expected: `Age ${dAge} (born ${dob.raw})`, severity: 'Moderate Issue', ref: 'RG 175: SOA must be accurate' });
    }
    if (!clientAge) clientAge = { value: dAge, idx: dobM.index, fromDob: true };
  }
  const dateRe = /\b(\d{1,2})(?:st|nd|rd|th)?[ \t]+(January|February|March|April|May|June|July|August|September|October|November|December)[ \t,]+(\d{4})\b|\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/gi;
  let dm;
  while ((dm = dateRe.exec(text))) {
    const x = dm[1] ? { d: +dm[1], mo: MONTHS.indexOf(dm[2].toLowerCase()) + 1, y: +dm[3] } : { d: +dm[4], mo: +dm[5], y: +dm[6] };
    if (!validDate(x)) add({ rule: 'bad-date', report: 'SOA narrative', category: 'Dates', loc: where(dm.index), issue: 'This date does not exist.',
      found: dm[0], expected: 'A valid calendar date (dates are read as day/month/year)', severity: 'Moderate Issue', ref: 'RG 175: SOA must be accurate' });
  }
  if (adviceDate && validDate(adviceDate) && refDate > new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)) {
    add({ rule: 'future-date', report: 'SOA narrative', category: 'Dates', loc: where(adviceDateM.index), issue: 'The advice date is in the future.',
      found: adviceDate.raw, expected: `On or before ${today.toLocaleDateString('en-AU')}`, severity: 'Moderate Issue', ref: 'RG 175: SOA must be accurate' });
  }

  /* ---------- 6. Retirement projections (only if present) ---------- */
  const R = A.retire;
  R.target = g1(/(?:target|desired|planned|intended|preferred|expected)[ \t]+retirement[ \t]+age[^\d\n]{0,12}(\d{2})\b/id) || g1(/(?:wish(?:es)?|wants?|plans?|intends?|would like|hopes?)[ \t]+to[ \t]+retire[ \t]+(?:at[ \t]+)?(?:age[ \t]+)?(\d{2})\b/id);
  R.model = g1(/(?:models?|modell?ed|projections?|projected|projects|assumes?|assumed|assumption|cash[ \t]?flow)[^\n]{0,40}?retire(?:ment|s)?[ \t]*(?:age[ \t]*(?:of[ \t]*)?|at[ \t]*(?:age[ \t]*)?|from[ \t]*(?:age[ \t]*)?)(\d{2})\b/id);
  if (R.model && R.target && R.model.start === R.target.start) R.model = null;
  if (R.target && R.model && R.target.value !== R.model.value) {
    add({ rule: 'retire-mismatch', report: 'Cashflow projections', category: 'Modelling assumptions', loc: where(R.model.idx),
      issue: `Projections model retirement at ${R.model.value}, but the client's documented target is ${R.target.value}.`, found: `Age ${R.model.value}`,
      expected: `Age ${R.target.value} (client's documented target, ${sectionShort(where(R.target.idx).text)})`, severity: 'Major Issue', ref: 'Corporations Act s961B(2), s961G', fixable: true });
  }
  if (clientAge && R.target && R.target.value < clientAge.value && !/already retired|has retired|is retired/i.test(text)) {
    add({ rule: 'retire-past', report: 'Cashflow projections', category: 'Modelling assumptions', loc: where(R.target.idx), issue: `The target retirement age (${R.target.value}) is below the client's current age (${clientAge.value}).`,
      found: `Target ${R.target.value}, current age ${clientAge.value}`, expected: 'A target retirement age above the current age, or a note that the client has retired', severity: 'Moderate Issue', ref: 'Corporations Act s961B(2)' });
  }
  const earliest = [R.target, R.model].filter(Boolean).sort((a, b) => a.value - b.value)[0];
  if (earliest && earliest.value < 60 && has.super) {
    add({ rule: 'preservation', report: 'Cashflow projections', category: 'Modelling assumptions', loc: where(earliest.idx),
      issue: `Retirement at ${earliest.value} is before preservation age (60). Super is not accessible without another condition of release.`, found: `Age ${earliest.value}`,
      expected: 'Age 60 or later, or a documented non-super funding source until then', severity: 'Moderate Issue', ref: 'SIS Regulations 1994 Sch 1 (conditions of release)' });
  }

  /* ---------- 7. Pension (only if present) ---------- */
  if (has.pension) {
    const P = {};
    P.bal = g1(/(?:commenc\w*|start\w*|purchas\w*|establish\w*|roll(?:ing)?[ \t-]?over|transferr?\w*)[^\n$]{0,40}\$[ \t]?([\d,]+)[^\n]{0,50}(?:account[- ]based pension|\bABP\b|pension|\bTTR\b|income stream)/id)
         || g1(/(?:pension|\bABP\b|\bTTR\b|income stream)[^\n$]{0,25}(?:balance|commencement (?:amount|value)|account balance|of|with)[^\n$]{0,10}\$[ \t]?([\d,]+)/id);
    const dr = /(?:drawdown|draw down|pension (?:payments?|income|drawdown)|income stream payments?|annual pension|pension of|regular (?:pension )?(?:payments?|withdrawals?|income))[^\n$%]{0,30}\$[ \t]?([\d,]+(?:\.\d{1,2})?)([ \t]*(?:per month|a month|monthly|p\.?m\.?\b|per fortnight|fortnightly|a fortnight|per week|weekly|per quarter|quarterly))?/di.exec(text);
    if (dr) {
      const freqTxt = dr[2] || text.slice(dr.indices[1][1], dr.indices[1][1] + 30).split('\n')[0];          // "$190.67<tab>Fortnightly" in a table row
      const fm = /\b(fortnight|week|quarter|month|year|annual|p\.?a\.?)/i.exec(freqTxt);
      const mult = !fm ? 1 : /fortnight/i.test(fm[1]) ? 26 : /week/i.test(fm[1]) ? 52 : /quarter/i.test(fm[1]) ? 4 : /month/i.test(fm[1]) ? 12 : 1;
      P.draw = { value: toNum(dr[1]) * mult, raw: toNum(dr[1]), mult, start: dr.indices[1][0], end: dr.indices[1][1], idx: dr.index };
    }
    // only compare a payment with a balance stated close to it (several pensions in one SOA must not be mixed up)
    if (P.bal && P.draw && Math.abs(lineAt(P.draw.idx) - lineAt(P.bal.start)) > 3) P.draw = null;
    const isTTR = /transition to retirement|\bTTR\b/i.test(text);
    if (P.bal && P.draw && P.bal.value > 0) {
      const rate = r2(P.draw.value / P.bal.value * 100);
      if (clientAge) {
        const min = MIN_DRAWDOWN.find(([lim]) => clientAge.value < lim)[1];
        if (rate < min) add({ rule: 'pension-min', report: 'Pension', category: 'Minimum drawdown', loc: where(P.draw.idx),
          issue: `Pension payments of ${rate}% p.a. are below the ${min}% minimum for a client aged ${clientAge.value}.`,
          found: `${fmt$(P.draw.value)} p.a. on ${fmt$(P.bal.value)} (${rate}%)`, expected: `≥ ${fmt$(Math.ceil(P.bal.value * min / 100 / 10) * 10)} p.a. (${min}% at age ${clientAge.value})`,
          severity: 'Major Issue', ref: 'SIS Regulations 1994 Sch 7 (minimum annual payments)', fixable: true, spans: [{ start: P.draw.start, end: P.draw.end, text: fmtN(Math.ceil(P.bal.value * min / 100 / 10) * 10 / P.draw.mult) }] });
      }
      if (isTTR && rate > 10) add({ rule: 'ttr-max', report: 'Pension', category: 'TTR maximum', loc: where(P.draw.idx),
        issue: `Transition-to-retirement payments of ${rate}% exceed the 10% annual maximum.`, found: `${fmt$(P.draw.value)} p.a. (${rate}%)`, expected: `≤ ${fmt$(P.bal.value * 0.1)} p.a. (10%)`,
        severity: 'Major Issue', ref: 'SIS Regulations 1994 (TTR income stream 10% maximum)', fixable: true, spans: [{ start: P.draw.start, end: P.draw.end, text: fmtN(Math.floor(P.bal.value * 0.1 / P.draw.mult)) }] });
    }
    if (P.bal && !isTTR && P.bal.value > rates.tbc) add({ rule: 'tbc', report: 'Pension', category: 'Transfer balance cap', loc: where(P.bal.idx),
      issue: `The pension commencement amount exceeds the ${fy} general transfer balance cap.`, found: fmt$(P.bal.value),
      expected: `≤ ${fmt$(rates.tbc)} (or the client's lower personal TBC)`, severity: 'Major Issue', ref: 'ITAA 1997 Div 294 (transfer balance cap)' });
    A.pension = P;
  }

  /* ---------- 8. Fees (only if quoted) ---------- */
  const feeRe = /ongoing[ \t]+(?:advice[ \t]+|service[ \t]+|adviser[ \t]+)?fees?\b[^\n$]{0,50}\$[ \t]?([\d,]+(?:\.\d{1,2})?)/gid;
  let fm;
  const fum = g1(/(?:transferr?\w*|invest\w*|roll(?:ing)?[ \t-]?over|consolidat\w*|portfolio value|balance of)[^\n$]{0,30}\$[ \t]?([\d,]+)/id);
  A.productFees = [];
  const seenFeeLines = new Set();
  while ((fm = feeRe.exec(text))) {
    const li = lineAt(fm.index), ln = lines[li], cells = cellsOf(ln);
    if (cells) {
      // A product-comparison table row ("Total ongoing fees | $1,775.93 (0.83%) | $265.82 (0.95%) | …"): each column is a different product,
      // so the dollar figure is reconciled against that column's own balance row, never against a figure from elsewhere in the document.
      if (seenFeeLines.has(li)) continue; seenFeeLines.add(li);
      let balRow = null, hdrRow = null;
      for (let k = li - 1; k >= 0 && lines[k].trim(); k--) { const c = cellsOf(lines[k]); if (!c) break; if (!balRow && /^(?:(?:fund|account|portfolio|investment|current|total)\s+)?(?:balance|value|amount|fum)\b/i.test(c[0].t)) balRow = c; hdrRow = c; }
      cells.forEach((c, k) => {
        if (!k) return;
        const dm = /\$[ \t]?([\d,]+(?:\.\d{1,2})?)/.exec(c.t), pmm = /(\d+(?:\.\d+)?)\s*%/.exec(c.t);
        if (!dm) return;
        const pf = { value: toNum(dm[1]), idx: starts[li] + c.at + dm.index, pct: pmm ? parseFloat(pmm[1]) : null, product: hdrRow && hdrRow[k] ? hdrRow[k].t.replace(/\u2028/g, ' ') : `column ${k + 1}`, row: cells[0].t };
        const bm = balRow && balRow[k] && /\$[ \t]?([\d,]+)/.exec(balRow[k].t);
        if (bm) pf.fum = toNum(bm[1]);
        if (pf.pct && pf.fum) { pf.exp = Math.round(pf.fum * pf.pct / 100); if (Math.abs(pf.value - pf.exp) > Math.max(1, pf.exp * 0.01)) add({ rule: 'fee-pct', report: 'Fee disclosure', category: 'Product fees', loc: where(pf.idx),
          issue: `${cells[0].t} for ${pf.product}: the dollar figure does not equal ${pf.pct}% of that column's balance ${fmt$(pf.fum)}.`, found: `${fmt$(pf.value)} (${pf.pct}%)`, expected: `${fmt$(pf.exp)} p.a. (${pf.pct}% × ${fmt$(pf.fum)})`,
          severity: 'Moderate Issue', ref: 'Corporations Act s947D (product replacement costs); RG 175 (accurate figures)', fixable: true }); }
        A.productFees.push(pf);
      });
      continue;
    }
    const f = { value: toNum(fm[1]), start: fm.indices[1][0], end: fm.indices[1][1], idx: fm.index };
    // a percentage is only reconciled against a dollar base quoted in the same sentence ("0.8% of your portfolio of $500,000"); never a figure borrowed from another part of the document
    const pf = /(\d+(?:\.\d+)?)\s*%\s*(?:p\.?a\.?\s*)?(?:of|on)\s*(?:(?:funds?|assets?)\s*under\s*advice\s*(?:of\s*)?|(?:your|the)\s*(?:balance|portfolio|account|investment)(?:\s*value)?\s*of\s*)?\$[ \t]?([\d,]+)/i.exec(ln);
    if (pf) { f.pct = parseFloat(pf[1]); f.fum = toNum(pf[2]); f.exp = Math.round(f.fum * f.pct / 100); }
    else { const p = /(\d+(?:\.\d+)?)\s*%\s*(?:p\.?a\.?)?/.exec(ln); if (p) f.pct = parseFloat(p[1]); }
    A.fees.push(f);
  }
  A.fees.forEach(f => {
    if (f.exp && Math.abs(f.value - f.exp) > Math.max(1, f.exp * 0.005)) add({ rule: 'fee-pct', report: 'Fee disclosure', category: 'Fee disclosure', loc: where(f.idx),
      issue: `The ongoing advice fee dollar amount does not equal ${f.pct}% of ${fmt$(f.fum)}.`, found: `${fmt$(f.value)} p.a.`, expected: `${fmt$(f.exp)} p.a. (${f.pct}% × ${fmt$(f.fum)})`,
      severity: 'Moderate Issue', ref: 'Corporations Act s947B/s947C (remuneration disclosure)', fixable: true });
  });
  if (A.fees.length) {
    const anchor = A.fees.find(f => f.exp);
    A.feeTruth = anchor ? { value: anchor.exp, basis: `${anchor.pct}% × ${fmt$(anchor.fum)}` } : { value: A.fees[0].value, basis: 'first quoted figure' };
    const distinct = [...new Set(A.fees.map(f => f.value))];
    if (distinct.length > 1) {
      const locs = A.fees.map(f => where(f.idx));
      add({ rule: 'fee-mismatch', report: 'Fee disclosure', category: 'Fee disclosure', loc: { text: [...new Set(locs.map(l => sectionShort(l.text)))].join(' vs '), line: locs[0].line, page: [...new Set(locs.map(l => l.page).filter(v => v !== null && v !== undefined))].join(' & ') || null },
        issue: 'The ongoing advice fee is quoted with different amounts in different parts of the document.',
        found: A.fees.map((f, k) => `${fmt$(f.value)} (${locs[k].page ? 'p.' + locs[k].page : sectionShort(locs[k].text)})`).join(' vs '),
        expected: `${fmt$(A.feeTruth.value)} p.a. throughout (${A.feeTruth.basis})`, severity: 'Major Issue', ref: 'Corporations Act s947B/s947C; Pt 7.7A Div 3', fixable: true });
    }
  }

  /* ---------- 9. General document checks ---------- */
  const scan = (re, fn) => { re.lastIndex = 0; let m; while ((m = re.exec(text))) fn(m); };
  scan(/\[[^\]\n]{0,40}(?:client|name|insert|date|amount|tbc|tba|xx|adviser|fund|value|figure)[^\]\n]{0,40}\]|<<[^>\n]{1,40}>>|\{\{[^}\n]{1,40}\}\}|\bX{2,}\b|\$X+\b|\bTB[CA]\b|lorem ipsum|\binsert (?:client|name|date|amount|figure|here)\b|\?\?{1,}|\[(?:TBC|TBA|CONFIRM)\b[^\]\n]*\]/gi, m => {
    add({ rule: 'placeholder', report: 'SOA narrative', category: 'Template remnant', loc: where(m.index), issue: 'Template placeholder or unfinished text left in the document.',
      found: m[0], expected: 'Completed, client-specific content', severity: 'Boilerplate', ref: 'RG 175: SOA must be tailored to the client' });
  });
  scan(/\b(?:risk[- ]free|no risk|without (?:any )?risk|can(?:not|'t) lose|guaranteed (?:returns?|income|growth|to (?:grow|increase|outperform))|will (?:definitely|certainly) (?:grow|increase|outperform|rise)|100% safe|no chance of (?:a )?loss|capital is (?:fully )?protected|safe investment)\b/gi, m => {
    const before = text.slice(Math.max(0, m.index - 80), m.index), sentence = before.split(/[.!?\n]/).pop();
    if (NEGATION_RE.test(sentence) || /^no\b/i.test(m[0]) && /\b(?:is|are|there is)\s*$/i.test(sentence)) return;   // "returns are not guaranteed", "no investment is risk-free"
    add({ rule: 'misleading', report: 'SOA narrative', category: 'Misleading statement', loc: where(m.index), issue: 'Absolute or guaranteed-outcome language that may mislead the client about risk.',
      found: `"${m[0]}"`, expected: 'Balanced description of risk and possible outcomes', severity: 'Major Issue', ref: 'Corporations Act s1041H; ASIC Act s12DA' });
  });
  const fyKeyIn = t => {
    const m = /\b(20\d\d)[ \t]*[–—/-][ \t]*(?:20)?(\d\d)\b/.exec(t);
    if (m) { const y = +m[1]; if (m[2] === String(y + 1).slice(-2)) return `${y}-${m[2]}`; }
    const f = /\b(?:from|since|on|as (?:of|at)|after)[ \t]+1(?:st)?[ \t]+July,?[ \t]+(20\d\d)\b/i.exec(t);   // "From 1 July 2025" = 2025-26
    return f ? `${+f[1]}-${String(+f[1] + 1).slice(-2)}` : null;
  };
  const QUOTES = [
    ['cc', 'concessional contributions cap', /(?<!non[- ])\bconcessional contributions? cap\b[^.\n$]{0,40}\$[ \t]?([\d,]+)()/dgi, 'ITAA 1997 s291-20'],
    ['ncc', 'non-concessional contributions cap', /\bnon[- ]concessional contributions? cap\b[^.\n$]{0,40}\$[ \t]?([\d,]+)()/dgi, 'ITAA 1997 s292-85'],
    ['sg', 'Super Guarantee rate', /(?:super(?:annuation)? guarantee|\bSG\b)(?: rate)?[^.\n%$]{0,25}?(\d{1,2}(?:\.\d{1,2})?)[ \t]*%()/dgi, 'SGAA 1992 s19'],
    ['tbc', 'general transfer balance cap', /\btransfer balance cap\b[^.\n$]{0,30}\$[ \t]?([\d,.]+)[ \t]*(m(?:illion)?\b)?/dgi, 'ITAA 1997 s294-35'],
  ];
  for (const [field, label, re, ref] of QUOTES) scan(re, m => {
    const v = field === 'tbc' && m[2] ? toNum(m[1]) * 1e6 : toNum(m[1]);
    const from = Math.max(text.lastIndexOf('.', m.index), text.lastIndexOf('\n', m.index)) + 1, toE = text.slice(m.index).search(/[.\n](?:\s|$)/), sentence = text.slice(from, toE < 0 ? undefined : m.index + toE);
    const key = fyKeyIn(sentence), current = !key || key === rates.fy.key;
    if (!key && /\b(?:was|were|previously|last (?:financial )?year|prior year|until 30 june|before 1 july|used to be|increased from)\b/i.test(sentence)) return;   // a historical figure without a year: can't tell
    const exp = current ? rates[field] : (BUILTIN_RATES[key] || {})[field];
    if (exp === undefined || Math.abs(v - exp) < 0.01) return;
    const show = x => field === 'sg' ? `${x}%` : fmt$(x);
    add({ rule: 'quoted-rate', report: 'SOA narrative', category: 'Statutory figures', loc: where(m.index),
      issue: `The ${label} quoted for ${current ? rates.fyLabel : `FY${key.replace('-', '/20')}`} is incorrect.`, found: show(v), expected: `${show(exp)} (${current ? `${rates.fyLabel}, ${rates.ccSrcLabel || 'rates table'}` : `FY${key.replace('-', '/20')} built-in table`})`,
      severity: 'Moderate Issue', ref, fixable: current && field !== 'tbc',
      spans: current && field !== 'tbc' ? [{ start: m.indices[1][0], end: m.indices[1][1], text: field === 'sg' ? String(exp) : fmtN(exp) }] : undefined });
  });
  scan(/\b(?:TFN|tax file number)\b[^\n\d]{0,15}((?:\d[ -]?){8}\d?)\b/gid, m => {
    add({ rule: 'tfn', report: 'SOA narrative', category: 'Client identity & privacy', loc: where(m.index), issue: 'A tax file number appears in the advice document.',
      found: 'TFN ' + m[1].replace(/\d(?=[\d -]{3})/g, '•'), expected: 'No TFN in the SOA', severity: 'Critical Breach', ref: 'Privacy (Tax File Number) Rule 2015', fixable: true,
      spans: [{ start: m.indices[1][0], end: m.indices[1][1], text: '[removed]' }] });
  });
  scan(/\bABN\b[:\s]*((?:\d[ \t]*){11})/gi, m => {
    const d = m[1].replace(/\D/g, '').split('').map(Number); d[0] -= 1;
    const W = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
    if (d.reduce((a, v, k) => a + v * W[k], 0) % 89 !== 0) add({ rule: 'abn', report: 'SOA narrative', category: 'Licensee details', loc: where(m.index),
      issue: 'The ABN fails the ATO check-digit test.', found: `ABN ${m[1].trim()}`, expected: 'A valid 11-digit ABN', severity: 'Moderate Issue', ref: 's947B(2)/s947C(2) (providing entity details)' });
  });
  scan(/\b(?:AFSL|AFS Licen[cs]e|Australian Financial Services Licen[cs]e)(?:[ \t]+(?:No\.?|Number|#))?[:\s]*(\d{3,9})\b/gi, m => {
    if (m[1].length !== 6 || /^0+$/.test(m[1])) add({ rule: 'afsl', report: 'SOA narrative', category: 'Licensee details', loc: where(m.index),
      issue: 'The AFSL number does not look valid.', found: m[0].trim(), expected: 'A 6-digit AFSL number that matches the ASIC register', severity: 'Moderate Issue', ref: 's947B(2)/s947C(2) (providing entity details)' });
  });
  if (meta.docx) {
    const d = meta.docx;
    if (d.tracked) add({ rule: 'tracked', report: 'Word document', category: 'Document hygiene', loc: { text: 'Whole document', line: null, page: null },
      issue: `The Word file contains ${d.tracked} unaccepted tracked change${d.tracked > 1 ? 's' : ''}. The client may see superseded wording.`, found: `${d.tracked} tracked changes`,
      expected: 'All changes accepted or rejected before issue', severity: 'Major Issue', ref: 'RG 175: final advice document' });
    if (d.comments) add({ rule: 'comments', report: 'Word document', category: 'Document hygiene', loc: { text: 'Whole document', line: null, page: null },
      issue: `The Word file contains ${d.comments} reviewer comment${d.comments > 1 ? 's' : ''}.`, found: `${d.comments} comments`, expected: 'Comments resolved and deleted before issue',
      severity: 'Major Issue', ref: 'Privacy Act 1988 APP 11; RG 175' });
  }

  /* ---------- 10. Language & drafting ---------- */
  const lang = [];
  const addLang = f => lang.push({ kind: 'language', report: 'SOA narrative', category: 'Language & drafting', severity: 'Minor Issue', fixable: !!f.spans, ...f });
  const spellHits = new Map(), candidates = new Map();
  const sentences = new Map();
  const boiler = new Set();
  headingLines.filter(h => BOILER_RE.test(lines[h].trim())).forEach(h => { let e = headingLines.find(x => x > h); e = Math.min(e === undefined ? lines.length : e, hfStart); for (let k = h; k < e; k++) boiler.add(k); });
  A.boilerLines = boiler.size;
  lines.forEach((l, i) => {
    if (pm.markers.has(i) || !l.trim()) return;
    const isTable = !!cellsOf(l) || !!(meta.lineParas && meta.lineParas[i] && meta.lineParas[i].row) || l.includes('\u2028'), heading = isHeadingLine(i), off = starts[i];
    // Spelling
    const wr = /\p{L}[\p{L}'’]*\p{L}|\p{L}/gu; let w;
    // web addresses, e-mail addresses and file names are never spell-checked (www.reia.asn.au is not a misspelling of "rein")
    const urlSpans = []; for (const u of l.matchAll(URL_RE)) urlSpans.push([u.index, u.index + u[0].length]);
    while ((w = wr.exec(l))) {
      if (urlSpans.some(([a, b]) => w.index >= a && w.index < b)) continue;
      let word = w[0].replace(/’/g, "'").replace(/'s$/, ''); if (word.length < 3) continue;
      if (/[^\x00-\x7F]/.test(word)) continue;   // café, résumé, naïve: accented words are not typos
      const lw = word.toLowerCase();
      const before = l.slice(0, w.index).trimEnd();
      const span0 = { start: off + w.index, end: off + w.index + word.length };
      if (lw === 'license' && /\b(?:services|a|the|your|our|driver'?s|this|financial)[ \t]*$/i.test(before)) { const k = 'au:license'; if (!spellHits.has(k)) spellHits.set(k, { word, repl: 'licence', type: 'au', spans: [] }); spellHits.get(k).spans.push({ ...span0, text: matchCase(word, 'licence') }); continue; }
      if (/[A-Z]/.test(word.slice(1)) || DOMAIN_WORDS.has(lw) || ignore.has(lw) || nameTokens.has(lw) || NAME_STOP.has(lw)) continue;
      const sentenceStart = !before || /[.!?:•\-–*(]$/.test(before) || heading;
      if (word[0] === word[0].toUpperCase() && !sentenceStart) continue;
      const span = { start: off + w.index, end: off + w.index + word.length };
      const fix = COMMON_MISSPELL[lw] || null;
      const au = !fix ? auSpelling(lw) : null;
      if (fix) { const k = 'fix:' + lw; if (!spellHits.has(k)) spellHits.set(k, { word, repl: fix, type: 'common', spans: [] }); spellHits.get(k).spans.push({ ...span, text: matchCase(word, fix) }); continue; }
      if (au) { const k = 'au:' + lw; if (!spellHits.has(k)) spellHits.set(k, { word, repl: au, type: 'au', spans: [] }); spellHits.get(k).spans.push({ ...span, text: matchCase(word, au) }); continue; }
      // Dictionary check only for lowercase, non-contracted words: capitalised words are names (funds, managers, suburbs)
      if (word[0] !== word[0].toLowerCase() || word.includes("'")) continue;
      const key = lw;
      if (!candidates.has(key)) candidates.set(key, []);
      candidates.get(key).push(span);
    }
    if (isTable || heading || i >= hfStart) return;
    // Grammar & punctuation
    const rule = (id, re, test, msg, fixFn) => { re.lastIndex = 0; let m; while ((m = re.exec(l))) { if (test && !test(m)) continue; const repl = fixFn ? fixFn(m) : null;
      addLang({ rule: 'g-' + id, loc: where(off + m.index), issue: msg(m), found: `"${m[0].trim()}"`, expected: repl !== null ? `"${repl.trim()}"` : 'Rewrite this passage',
        ref: 'RG 175: clear, concise and effective', spans: repl !== null ? [{ start: off + m.index, end: off + m.index + m[0].length, text: repl }] : undefined }); } };
    rule('repeat', /\b([A-Za-z]+)[ \t]+\1\b/gi, m => !/^(?:that|had|is|do|very|bye|no|so)$/i.test(m[1]), m => `Repeated word "${m[1]}".`, m => m[1]);
    rule('a-an', /\b([Aa])[ \t]+([A-Za-z][\w-]*)/g, m => { if (/^[A-Z]{2,6}s?$/.test(m[2]) && !FIXED_ARTICLE.has(m[2])) return false; const pre = l.slice(Math.max(0, m.index - 12), m.index); return !/\b(?:option|scenario|part|section|appendix|class|schedule|table|figure|plan|type|grade|series)[ \t]*$/i.test(pre) && m[1] === 'a' || (m[1] === 'A' && /^[a-z]/.test(m[2])) ? needsAn(m[2]) : false; }, m => `Use "an" before "${m[2]}".`, m => `${m[1] === 'A' ? 'An' : 'an'} ${m[2]}`);
    rule('an-a', /\b([Aa]n)[ \t]+([A-Za-z][\w-]*)/g, m => !(/^[A-Z]{2,6}s?$/.test(m[2]) && !FIXED_ARTICLE.has(m[2])) && !needsAn(m[2]), m => `Use "a" before "${m[2]}".`, m => `${m[1][0] === 'A' ? 'A' : 'a'} ${m[2]}`);
    rule('of-have', /\b(could|should|would|must|might)[ \t]+of\b/gi, null, m => `"${m[1]} of" should be "${m[1]} have".`, m => `${m[1]} have`);
    rule('their-is', /\b([Tt]heir)[ \t]+(is|are|was|were|will be|has been)\b/g, null, () => '"their" is used where "there" is needed.', m => `${m[1][0] === 'T' ? 'There' : 'there'} ${m[2]}`);
    rule('there-noun', /\b([Tt]here)[ \t]+(super|superannuation|fund|funds|portfolio|balance|account|pension|investments?|objectives?|goals?|circumstances|insurance|beneficiar(?:y|ies)|adviser|family)\b/g, null, () => '"there" is used where "their" is needed.', m => `${m[1][0] === 'T' ? 'Their' : 'their'} ${m[2]}`);
    rule('its', /\b([Ii]t['’]s)[ \t]+(own|value|balance|performance|investments?|returns?|fees?|members?|objective)\b/g, null, () => '"it\'s" (it is) is used where the possessive "its" is needed.', m => `${m[1][0] === 'I' ? 'Its' : 'its'} ${m[2]}`);
    rule('was-were', /\b(you|we|they)[ \t]+was\b/gi, null, m => `"${m[1]} was" should be "${m[1]} were".`, m => `${m[1]} were`);
    rule('agree', /(?<!\b(?:in|of|within|from|to|for|across|on|into|with|by|at|throughout|under|about|over|between|among|than)[ \t]+)\b(the|your|our)[ \t]+(client|adviser|fund|portfolio|strategy|recommendation|product|platform|policy)[ \t]+(have|are|were|do)\b/gi, null, m => `Singular "${m[2]}" takes a singular verb.`, m => `${m[1]} ${m[2]} ${({ have: 'has', are: 'is', were: 'was', do: 'does' })[m[3].toLowerCase()]}`);
    rule('space-before', /([A-Za-z0-9)])[ \t]+([,;:!?]|\.(?!\.))(?=\s|$)/g, null, () => 'Space before punctuation.', m => `${m[1]}${m[2]}`);
    rule('double-punct', /([A-Za-z0-9)])([,;:])\2+|([A-Za-z)])\.\.(?!\.)/g, null, () => 'Doubled punctuation.', m => m[1] ? `${m[1]}${m[2]}` : `${m[3]}.`);
    rule('no-space', /\b([a-z]{2,})([,;])([A-Za-z]{2,})\b|\b([a-z]{3,})\.([A-Z][a-z]+)\b/g, null, () => 'Missing space after punctuation.', m => m[1] ? `${m[1]}${m[2]} ${m[3]}` : `${m[4]}. ${m[5]}`);
    rule('lower-start', /([.!?])[ \t]+([a-z][a-z]+)\b/g, m => !ABBREV_BEFORE_DOT.test(l.slice(0, m.index + 1)) && !/\d$/.test(l.slice(0, m.index)), m => `Sentence starts with a lowercase letter ("${m[2]}").`, m => `${m[1]} ${m[2][0].toUpperCase()}${m[2].slice(1)}`);
    // Brackets, long and duplicate sentences
    const stripped = l.replace(/\((?:[a-z]|[ivx]{1,4}|\d{1,2})\)/gi, ' ').replace(/(?:^|[\s;:])(?:[a-z]|[ivx]{1,4}|\d{1,2})\)(?=\s)/gi, ' ');
    const opens = (stripped.match(/\(/g) || []).length, closes = (stripped.match(/\)/g) || []).length;
    if (boiler.has(i)) return;                         // standard wording: spelling and grammar checked above, style checks relaxed
    if (opens !== closes) addLang({ rule: 'g-brackets', loc: where(off), issue: 'Unbalanced brackets in this paragraph.', found: `${opens} "(" vs ${closes} ")"`, expected: 'Matching opening and closing brackets', ref: 'RG 175: clear, concise and effective' });
    for (const s of l.split(/(?<=[.!?])\s+(?=[A-Z])/)) {
      const n = s.split(/\s+/).filter(Boolean).length;
      if (n > st.longSentence) addLang({ rule: 'g-long', loc: where(off + l.indexOf(s)), issue: `Sentence of ${n} words may be hard for the client to follow.`, found: `"${s.slice(0, 80)}…"`, expected: `Split into shorter sentences (under ${st.longSentence} words)`, ref: 'RG 175: clear, concise and effective' });
      const norm = s.toLowerCase().replace(/\s+/g, ' ').trim();
      if (n >= 10) { if (!sentences.has(norm)) sentences.set(norm, []); sentences.get(norm).push({ idx: off + l.indexOf(s), line: i }); }
    }
  });
  // Standard paragraphs repeat legitimately (e.g. once per joint client), so only flag a repeat within a few lines: a copy-paste slip.
  for (const [norm, occ] of sentences) for (let k = 1; k < occ.length; k++) if (occ[k].line - occ[k - 1].line <= 3) {
    addLang({ rule: 'g-duplicate', loc: where(occ[k].idx), issue: 'The same sentence is repeated within a few lines.', found: `"${norm.slice(0, 80)}${norm.length > 80 ? '…' : ''}"`, expected: 'Remove the repeated sentence', ref: 'RG 175: clear, concise and effective' });
    break;
  }
  for (const h of spellHits.values()) addLang({ rule: h.type === 'au' ? 'au-spell' : 'spell', category: h.type === 'au' ? 'Australian spelling' : 'Spelling',
    loc: where(h.spans[0].start), issue: h.type === 'au' ? `US spelling "${h.word}"; Australian advice documents use "${h.repl}".` : `Misspelling of "${h.repl}".`,
    found: `${h.word}${h.spans.length > 1 ? ` (${h.spans.length}×)` : ''}`, expected: h.repl, ref: h.type === 'au' ? 'Australian English (Macquarie Dictionary)' : 'Spelling', spans: h.spans });
  A.spellWords = [...candidates.keys()];
  if (ctx.spell) {
    for (const [word, spans] of candidates) {
      const r = ctx.spell(word);
      if (!r) continue;
      // A word used the same way 3+ times is a deliberate term, not a typo
      if (spans.length >= 3) continue;
      const ai = ctx.aiWord ? ctx.aiWord(word) : null;
      if (!r.bad && r.uncertain) {
        A.uncertainWords.push({ word, context: lineText(spans[0].start).trim().slice(0, 240) });
        if (!ai || ai.verdict !== 'misspelled') continue;
        const corr = ai.correction && /^[a-z' -]+$/i.test(ai.correction) ? ai.correction : null;
        addLang({ rule: 'ai-spell', category: 'Spelling', loc: where(spans[0].start), issue: `External AI flags "${word}" as a misspelling${ai.reason ? `: ${ai.reason}` : '.'}`,
          found: word, expected: corr || 'Check spelling', ref: 'Spelling (External AI review)', spans: corr ? spans.map(s => ({ ...s, text: matchCase(word, corr) })) : undefined });
        continue;
      }
      if (!r.bad) continue;
      const repl = r.sugg && r.sugg[0];
      addLang({ rule: 'dict-spell', category: 'Spelling', loc: where(spans[0].start), issue: `"${word}" looks like a misspelling of "${repl}".`,
        found: `${word}${spans.length > 1 ? ` (${spans.length}×)` : ''}`, expected: repl ? `${repl}${r.sugg.length > 1 ? ` (or ${r.sugg.slice(1, 3).join(', ')})` : ''}` : 'Check spelling, or add to the ignore list in Settings',
        ref: 'Spelling', spans: repl ? spans.map(s => ({ ...s, text: matchCase(word, repl) })) : undefined });
    }
  }
  const LANG_CAP = 80;
  lang.slice(0, LANG_CAP).forEach(f => findings.push(f));
  if (lang.length > LANG_CAP) findings.push({ kind: 'language', rule: 'lang-more', report: 'SOA narrative', category: 'Language & drafting', severity: 'Minor Issue', loc: { text: 'Whole document', line: null, page: null },
    issue: `${lang.length - LANG_CAP} further language findings were not listed.`, found: `${lang.length} total`, expected: 'Proofread the full document', ref: 'RG 175: clear, concise and effective', fixable: false });

  /* ---------- 12. Reconcile the SOA with the client's source documents ---------- */
  const F = ctx.facts;
  if (F && F.docs.length) {
    const srcL = s => s ? `${s.doc}${s.page ? `, page ${s.page}` : ''}${s.ai ? ' (External AI)' : ''}` : 'source documents';
    const rec = o => add({ report: 'Source reconciliation', category: 'Fact find vs SOA', ...o });
    const fld = key => F.fields.filter(f => f.key === key);
    const wholeDoc = { text: 'Whole document', line: null, page: null };
    const firstIdx = re => { const m = re.exec(text); return m ? where(m.index) : wholeDoc; };
    const isSOA = A.docType === 'SOA';
    // Client identity
    if (A.client && F.persons.length && A.client.source !== 'fact find') {
      const fl = n => { const w = n.toLowerCase().split(/\s+/); return w[0] + ' ' + w[w.length - 1]; };
      const fSet = new Set(F.persons.map(fl)), fSur = new Set(F.persons.map(n => n.split(' ').pop().toLowerCase()));
      for (const n of A.client.names.filter(n => n.includes(' '))) if (!fSet.has(fl(n))) {
        const diffClient = !fSur.has(n.split(' ').pop().toLowerCase());
        rec({ rule: 'src-name', loc: A.client.line ? { text: 'Document header', line: A.client.line, page: pm.pages ? pm.pages[A.client.line - 1] : null } : wholeDoc,
          issue: diffClient ? `The SOA is for "${n}", but the source documents are for a different client.` : `The client's name in the SOA ("${n}") differs from the fact find.`,
          found: n, expected: `${F.persons.join(' & ')} (${srcL(fld('name')[0] && fld('name')[0].src)})`, severity: diffClient ? 'Critical Breach' : 'Major Issue', ref: diffClient ? 'Privacy Act 1988 APP 11 (wrong-client advice)' : 'RG 175: SOA must be accurate' });
      }
    }
    // Date of birth and age
    const fDob = fld('dob'), dobHandled = new Set();
    const soaDobs = (dobs.length ? dobs : dob && validDate(dob) ? [dob] : []).map(fmtDate);
    if (soaDobs.length && fDob.length) {
      // one finding per client: the SOA's date of birth is checked against that client's fact-find value first, then against any other source that disagrees with the fact find
      let dobUsed = false;
      for (const f of fDob) {
        if (f.person) dobHandled.add(f.person);
        const who = f.person ? `${f.person.split(' ')[0]}'s` : 'the';
        if (soaDobs.includes(f.value)) continue;
        const alt = f.conflicts.find(c => soaDobs.includes(c.value));
        if (alt) rec({ rule: 'src-dob', loc: where(dobM.index), issue: `${who} date of birth in the SOA agrees with ${srcL(alt.src)} but not with ${srcL(f.src)}. The sources disagree, so confirm which is correct before the SOA is issued.`,
          found: alt.value, expected: `${f.value} per ${srcL(f.src)} (or correct the fact find)`, severity: 'Major Issue', ref: 'Corporations Act s961B(2)(b)-(c); RG 175: SOA must be accurate', srcRefs: [f.src, alt.src] });
        else if (!dobUsed || fDob.length > 1) rec({ rule: 'src-dob', loc: where(dobM.index), issue: `${who} date of birth in the SOA does not match the source documents.`, found: soaDobs.join(' / '),
          expected: `${f.value}, ${srcL(f.src)}${f.conflicts.length ? ` (${f.conflicts.map(c => `${c.value} per ${srcL(c.src)}`).join('; ')})` : ''}`, severity: 'Major Issue', ref: 'Corporations Act s961B(2)(b); RG 175: SOA must be accurate' });
        dobUsed = true;
      }
    }
    if (clientAge && !clientAge.fromDob) {
      const ages = fDob.map(f => ({ a: ageAt(parseDateAt(f.value), refDate), f })).concat(fld('age').map(f => ({ a: f.value, f })));
      if (ages.length && !ages.some(x => Math.abs(x.a - clientAge.value) <= 1)) rec({ rule: 'src-age', loc: where(clientAge.idx), issue: 'The client age in the SOA does not match the source documents.',
        found: `Age ${clientAge.value}`, expected: ages.map(x => `Age ${x.a}${x.f.person ? ` (${x.f.person})` : ''}, ${srcL(x.f.src)}`).join('; '), severity: 'Moderate Issue', ref: 'RG 175: SOA must be accurate' });
    }
    // Salary
    const soaSal = g1(/(?:salary|remuneration|employment income)(?![ \t-]*sacrific)[^\n$]{0,25}\$[ \t]?([\d,]+(?:\.\d{1,2})?)/id), fSal = fld('salary');
    if (soaSal && fSal.length && !fSal.some(f => Math.abs(f.value - soaSal.value) <= Math.max(1, f.value * 0.01))) {
      rec({ rule: 'src-salary', loc: where(soaSal.idx), issue: 'The salary used in the SOA differs from the source documents. SG, contribution caps and cash flow may all be wrong.',
        found: fmt$(soaSal.value), expected: fSal.map(f => `${f.display}${f.person ? ` (${f.person})` : ''}, ${srcL(f.src)}`).join('; '), severity: 'Major Issue', ref: 'Corporations Act s961B(2)(b), s961G' });
    }
    // Risk profile
    const fRp = fld('riskProfile')[0];
    if (fRp && A.profile) {
      const pName = A.profile.name.replace(/\s*\(recommended change\)$/, '');
      const numeric = /% growth$/.test(pName);                        // a profile given only as a growth figure: compare the figures
      const nameDiff = fRp.value.name && pName && !numeric && fRp.value.name.toLowerCase() !== pName.toLowerCase();
      const gDiff = fRp.value.growth !== null && fRp.value.growth !== undefined && A.profile.g !== undefined && Math.abs(fRp.value.growth - A.profile.g) > st.riskTol;
      const shown = `${A.profile.name}${A.profile.g !== undefined && !/^\d+(?:\.\d+)?% growth/.test(A.profile.name) ? ` (${A.profile.g}% growth)` : ''}`;
      if ((nameDiff || gDiff) && A.profile.changed) rec({ rule: 'src-risk-change', loc: where(A.profile.idx), issue: 'The SOA recommends a different risk profile from the one recorded in the source documents. Check that the reasons for the change are explained and that the client has agreed to it.',
        found: shown, expected: `${fRp.display}, ${srcL(fRp.src)}`, severity: 'Moderate Issue', ref: 'Corporations Act s961B(2)(b), s961G' });
      else if (nameDiff || gDiff) rec({ rule: 'src-risk', loc: where(A.profile.idx), issue: 'The risk profile in the SOA differs from the risk profile in the source documents.',
        found: shown, expected: `${fRp.display}, ${srcL(fRp.src)}`, severity: 'Major Issue', ref: 'Corporations Act s961B(2)(b), s961G' });
    } else if (fRp && !A.profile && !findings.some(f => f.rule === 'no-profile') && (A.rec || groups.length)) {
      rec({ rule: 'src-risk-missing', loc: wholeDoc, issue: 'The source documents record a risk profile, but the SOA does not state one.', found: 'No risk profile in SOA',
        expected: `${fRp.display}, ${srcL(fRp.src)}`, severity: 'Major Issue', ref: 'Corporations Act s961B(2)(b)' });
    }
    // Retirement age goal
    const fRa = fld('retireAge')[0];
    if (fRa && R.target && R.target.value !== fRa.value) rec({ rule: 'src-retire', loc: where(R.target.idx), issue: "The SOA's target retirement age differs from the client's goal in the source documents.",
      found: `Age ${R.target.value}`, expected: `Age ${fRa.value}, ${srcL(fRa.src)}`, severity: 'Major Issue', ref: 'Corporations Act s961B(2)(b)' });
    else if (fRa && !R.target && R.model && R.model.value !== fRa.value) rec({ rule: 'src-retire', loc: where(R.model.idx), issue: "Projections model a retirement age that differs from the client's goal in the source documents.",
      found: `Age ${R.model.value}`, expected: `Age ${fRa.value}, ${srcL(fRa.src)}`, severity: 'Major Issue', ref: 'Corporations Act s961B(2)(b), s961G' });
    // Funds, balances and insurance held in funds being rolled over
    for (const f of F.funds) {
      const tok = fundToken(f.fund); if (!tok) continue;
      const re = new RegExp(`\\b${escRe(tok)}\\b`);
      const hits = lines.map((l, i) => re.test(l) ? i : -1).filter(i => i >= 0 && i < hfStart);
      if (!hits.length) { if (isSOA) rec({ rule: 'src-fund-missing', loc: wholeDoc, issue: `${f.fund} (in the source documents) is not mentioned in the SOA. Existing holdings may not have been considered.`,
        found: 'Not mentioned', expected: `${f.fund} ${fmt$(f.balance)}, ${srcL(f.src)}`, severity: 'Moderate Issue', ref: 'Corporations Act s961B(2)(b)(ii), s961B(2)(e)' }); continue; }
      const amts = hits.flatMap(i => [...lines[i].matchAll(/\$[ \t]?([\d,]{4,}(?:\.\d{1,2})?)/g)].map(m => ({ v: toNum(m[1]), i })));
      if (amts.length && !amts.some(a => Math.abs(a.v - f.balance) <= Math.max(1000, f.balance * 0.02))) {
        const near = amts.reduce((a, b) => Math.abs(b.v - f.balance) < Math.abs(a.v - f.balance) ? b : a);
        rec({ rule: 'src-balance', loc: where(starts[near.i]), issue: `The ${f.fund} balance in the SOA differs from the source documents.`, found: fmt$(near.v),
          expected: `${fmt$(f.balance)}, ${srcL(f.src)}`, severity: 'Moderate Issue', ref: 'RG 175: SOA figures must be accurate' });
      }
      const rolled = hits.some(i => /roll(?:ing)?[ \t-]?over|transferr?\w*|consolidat\w*|clos(?:e|ing)|switch\w*/i.test(lines[i]));
      const cover = F.insurance.filter(x => x.fund && fundToken(x.fund) === tok);
      if (rolled && cover.length && !/(?:insurance|cover)[^.\n]{0,100}(?:cease|lost|lose|cancel|terminat|retain|maintain|replace|transfer|keep)/i.test(text)) {
        rec({ rule: 'src-ins-roll', loc: where(starts[hits[0]]), issue: `The SOA rolls over ${f.fund}, but the source documents show insurance held in that fund. The SOA must explain what happens to that cover.`,
          found: 'Effect on existing cover not explained', expected: cover.map(c => `${c.type} ${fmt$(c.amount)}`).join(', ') + ` in ${f.fund} (${srcL(cover[0].src)})`,
          severity: 'Major Issue', ref: 'Corporations Act s947D (product replacement); s961B' });
      }
    }
    // Requested advice areas
    for (const a of F.areas) {
      const re = (ADVICE_AREAS.find(x => x[0] === a.area) || [])[1];
      if (re && !re.test(text)) rec({ rule: 'src-scope', loc: wholeDoc, issue: `Advice on "${a.area.toLowerCase()}" was requested but the SOA neither addresses it nor states it is out of scope.`,
        found: 'Not addressed', expected: `Address it, or record it as excluded from scope (requested in ${srcL(a.src)})`, severity: 'Major Issue', ref: 'Corporations Act s961B(2)(b)(i); RG 175 (scoping advice)' });
    }
    // Adviser instructions vs SOA amounts
    for (const [key, ins] of Object.entries(F.amounts)) {
      const re = REQ_AMOUNTS.find(x => x[0] === key)[2], gre = new RegExp(re.source, 'gi');
      // first match outside a table row: product-comparison tables quote product fees and sums insured per column, not the adviser's figure
      let m = null; for (const mm of text.matchAll(gre)) { if (!cellsOf(lines[lineAt(mm.index)])) { m = mm; break; } }
      if (!m) m = new RegExp(re.source, 'i').exec(text);
      // an instruction given per month/fortnight/week is accepted in the SOA at the same rate or annualised
      const mult = { month: 12, fortnight: 26, week: 52, year: 1 }[ins.per || 'year'] || 1, okVals = [ins.value, Math.round(ins.value * mult)];
      const near = (a, b) => Math.abs(a - b) <= Math.max(1, b * 0.005);
      if (key === 'fee') {
        // the adviser's fee lives in the adviser-service / remuneration table ("Fee for Services – Ongoing | n/a | $2,200.00 | …") or in prose, never in the product-comparison table
        const cand = [];
        lines.forEach((l, i) => { if (i >= hfStart) return; const c = cellsOf(l); if (!c || !/fee for services?|ongoing (?:advice|service|adviser) fee|adviser (?:service )?fee|advice fee|ongoing fee/i.test(c[0].t) || /^total ongoing fees/i.test(c[0].t)) return;
          for (const x of c.slice(1)) { const dm = /\$[ \t]?([\d,]+(?:\.\d{1,2})?)/.exec(x.t); if (dm) cand.push({ v: toNum(dm[1]), idx: starts[i] + x.at + dm.index }); } });
        A.fees.forEach(f => cand.push({ v: f.value, idx: f.idx }));
        if (cand.length) {
          if (!cand.some(x => okVals.some(y => near(x.v, y)))) rec({ rule: 'src-instruction', loc: where(cand[0].idx), issue: `The SOA's ${ins.label.toLowerCase()} differs from the adviser's instructions.`,
            found: [...new Set(cand.map(x => fmt$(x.v)))].join(' / '), expected: `${fmt$(ins.value)}${ins.per && ins.per !== 'year' ? ` per ${ins.per} (${fmt$(Math.round(ins.value * mult))} p.a.)` : ''}, ${srcL(ins.src)}`, severity: 'Moderate Issue', ref: 'Internal: paraplanning instructions' });
          continue;
        }
      }
      if (m) { const v = toNum(m[1]); if (!okVals.some(x => near(v, x))) rec({ rule: 'src-instruction', loc: where(m.index), issue: `The SOA's ${ins.label.toLowerCase()} differs from the adviser's instructions.`,
        found: fmt$(v), expected: `${fmt$(ins.value)}${ins.per && ins.per !== 'year' ? ` per ${ins.per} (${fmt$(Math.round(ins.value * mult))} p.a.)` : ''}, ${srcL(ins.src)}`, severity: 'Moderate Issue', ref: 'Internal: paraplanning instructions' }); }
      else if (['salarySacrifice', 'ncc', 'life', 'tpd', 'ip', 'drawdown'].includes(key)) rec({ rule: 'src-instruction-missing', loc: wholeDoc, issue: `The adviser instructed ${ins.label.toLowerCase()} of ${fmt$(ins.value)}, but no amount for it appears in the SOA.`,
        found: 'Not found', expected: `${fmt$(ins.value)}, ${srcL(ins.src)}`, severity: 'Moderate Issue', ref: 'Internal: paraplanning instructions' });
    }
    // Circumstances and objectives that the SOA should consider
    if (isSOA) {
      for (const l of F.liabilities) {
        const re = /credit/i.test(l.type) ? /credit card|debt/i : /hecs|help/i.test(l.type) ? /hecs|help debt|debt/i : /mortgage|home loan|loan|debt/i;
        if (!re.test(text)) rec({ rule: 'src-debt', loc: wholeDoc, issue: `The ${l.type.toLowerCase()} in the source documents is not considered in the SOA.`, found: 'Not mentioned',
          expected: `${l.type} ${fmt$(l.amount)}, ${srcL(l.src)}`, severity: 'Moderate Issue', ref: 'Corporations Act s961B(2)(b), s961B(2)(e)' });
      }
      const dep = fld('dependants')[0];
      if (dep && dep.value > 0 && has.insurance && !/dependa?nt|dependent|child|children|kids|son|daughter/i.test(text)) rec({ rule: 'src-dependants', loc: wholeDoc,
        issue: 'The client has dependants, but the SOA does not mention them in the insurance or estate advice.', found: 'Dependants not mentioned', expected: `${dep.value} dependant${dep.value > 1 ? 's' : ''}, ${srcL(dep.src)}`,
        severity: 'Moderate Issue', ref: 'Corporations Act s961B(2)(b)' });
      for (const o of F.objectives.slice(0, 10)) {
        const concepts = OBJ_CONCEPTS.filter(([re]) => re.test(o.text));
        let addressed;
        if (concepts.length) addressed = concepts.every(([, soaRe]) => soaRe.test(text));
        else {
          const kws = keywordsOf(o.text); if (kws.length < 2) continue;
          addressed = kws.filter(k => new RegExp(`\\b${escRe(k.slice(0, Math.max(4, Math.min(6, k.length - 1))))}`, 'i').test(text)).length / kws.length >= 0.4;
        }
        if (!addressed) rec({ rule: 'src-objective', loc: wholeDoc, issue: "One of the client's goals in the source documents does not appear to be addressed in the SOA.",
          found: `"${o.text.slice(0, 120)}"`, expected: `Address the goal or explain why it is out of scope (${srcL(o.src)})`, severity: 'Moderate Issue', ref: 'Corporations Act s961B(2)(b), s961G' });
      }
    }
    // Source documents that disagree with each other
    for (const f of F.fields.filter(x => x.conflicts.length && !(x.key === 'dob' && x.person && dobHandled.has(x.person)))) rec({ rule: 'src-conflict', report: 'Source documents', category: 'Conflicting source data', loc: wholeDoc,
      issue: `The source documents disagree on ${f.label.toLowerCase()}${f.person ? ` for ${f.person}` : ''}. Confirm the correct figure before relying on it.`,
      found: [`${f.display} (${srcL(f.src)})`, ...f.conflicts.map(c => `${c.display} (${srcL(c.src)})`)].join(' vs '), expected: 'One confirmed figure, recorded in the fact find',
      severity: 'Moderate Issue', ref: 'Corporations Act s961B(2)(c) (reasonable inquiries)', srcRefs: [f.src, ...f.conflicts.map(c => c.src)].filter(Boolean) });
  }

  /* ---------- 13. Recommended strategies: grouped recommendations + shared evidence map ---------- */
  // v33 change: a recommendation is not automatically an isolated "section".
  // Real SOAs commonly put several recommendation sentences under one strategy
  // and then provide collective Benefits, Risks, Costs and Alternatives sections.
  // We therefore build recommendation groups first, then resolve evidence at the
  // group level before creating any finding or remediation trigger.
  const STRAT_RE = /(?:\b(?:we|I)[ \t]+(?:strongly[ \t]+)?(?:recommend|suggest|advise)\b|\bour recommendation\b|\bit is recommended\b|^[ \t]*[-•*]?[ \t]*recommended\b|^[ \t]*recommendation[ \t]*\d*[:.–-])/i;
  const secBounds = ln => { let s = 0, e = lines.length; for (const h of headingLines) { if (h <= ln) s = h; else { e = h; break; } } return [s, Math.min(e, hfStart)]; };
  const secOf = h => { const [s, e] = secBounds(h); return lines.slice(s, e).join('\n'); };
  const headingAt = h => String(lines[h] || '').replace(/\s+/g, ' ').trim();
  const hp = (st && st.licensee && st.licensee.headings) || {};
  const hpTest = (k, t) => { try { return !!hp[k] && new RegExp(hp[k], 'i').test(t); } catch { return false; } };
  const headingKind = h => {
    const t = headingAt(h).toLowerCase();
    for (const k of ['benefits', 'risks', 'costs', 'alternatives']) if (hpTest(k, t)) return k;
    if (/benefit|advantage/.test(t)) return 'benefits';
    if (/risk|disadvantage|consequence|things to consider|important consideration/.test(t)) return 'risks';
    if (/cost|fee|fees|charges|premium/.test(t)) return 'costs';
    if (/alternative|options? considered|strategies considered|why we did not|not recommended/.test(t)) return 'alternatives';
    if (/recommend|what we (?:have )?recommend|strategy|strategies|advice strategy|recommended action/.test(t)) return 'strategy';
    return null;
  };
  const evidenceHeadings = {
    benefits: headingLines.filter(h => headingKind(h) === 'benefits'),
    risks: headingLines.filter(h => headingKind(h) === 'risks'),
    costs: headingLines.filter(h => headingKind(h) === 'costs'),
    alternatives: headingLines.filter(h => headingKind(h) === 'alternatives')
  };
  const riskText = evidenceHeadings.risks.map(secOf).join('\n');
  const altText = evidenceHeadings.alternatives.map(secOf).join('\n');
  const EV = {
    benefits: /\bbenefit|advantage|this (?:will|should|can) (?:help|allow|enable|provide)|so that you|helps? you|tax (?:saving|benefit)|save you|improv|grow your|protect/i,
    risks: /\brisks?\b|disadvantage|downside|drawback|trade-?off|however,|you (?:will|may) not be able|cannot access|preserv(?:ed|ation)|volatil|could (?:lose|fall|reduce)|reduce your (?:take[- ]home|cash ?flow)|consequence/i,
    costs: /\bfees?\b|\bcosts?\b|\bMER\b|\bICR\b|premium|% ?p\.?a\.?|\$[\d,]+[^\n.]{0,20}(?:p\.?a\.?|per annum|a year|annually)/i,
    alternatives: /alternative|we (?:also )?considered|other options?|instead of|rather than|compared (?:to|with)|we did not recommend|not recommended because|option(?:s)? (?:we )?(?:did not|didn't)/i,
  };

  const strategyEvidenceText = (kind, group) => {
    const chunks = [];
    const seen = new Set();
    const addChunk = (label, txt) => {
      const v = String(txt || '').trim();
      if (!v) return;
      const key = v.slice(0, 3000);
      if (seen.has(key)) return;
      seen.add(key); chunks.push(`[${label}]\n${v}`);
    };

    // 1. The complete parent recommendation block, including child recommendations.
    addChunk('strategy group', group.text);

    // 2. Explicit evidence sections that belong to the same advice area.
    // Match on fund/product/provider names and area concepts. This is deliberately
    // conservative: a generic "Benefits" heading alone is not enough.
    const tokens = [];
    const addToken = x => {
      const t = String(x || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
      if (t.length >= 5) tokens.push(t);
    };
    group.items.forEach(sg => {
      addToken(sg.text);
      (sg.areas || []).forEach(addToken);
    });
    const areaTerms = {
      'Super contributions': /contribution|salary sacrifice|personal deductible|non[- ]concessional|super/i,
      'Retirement income / pension': /pension|retirement phase|account based pension|drawdown/i,
      'Transition to retirement': /transition to retirement|TTR/i,
      'Investment portfolio': /investment|portfolio|managed fund|ETF|share|asset/i,
      'Personal insurance': /insurance|life|TPD|income protection|trauma/i,
      'Debt management': /debt|mortgage|loan|offset/i,
      'Estate planning': /estate|beneficiar|nomination|will/i
    };
    const areaRes = group.areas.flatMap(a => areaTerms[a] ? [areaTerms[a]] : []).filter(Boolean);
    const productTokens = [];
    group.items.forEach(sg => {
      const found = String(sg.text).match(FUND_NAME_RE);
      if (found) found.forEach(addToken);
    });
    for (const h of evidenceHeadings[kind] || []) {
      const txt = secOf(h);
      const low = txt.toLowerCase();
      const relevantProduct = productTokens.some(t => low.includes(t));
      const relevantArea = areaRes.some(re => re.test(txt));
      // Costs can legitimately be in a fee table whose wording does not repeat the
      // recommendation. Keep it if it is inside the same broad advice area or
      // explicitly names a relevant product.
      if (relevantProduct || relevantArea || (kind === 'costs' && /fee|cost|charge|premium/i.test(headingAt(h)))) {
        addChunk(`${kind} heading: ${headingAt(h)}`, txt);
      }
    }

    // 3. Existing global evidence headings can support several child recommendations
    // when the wording clearly names the same strategy/product. This fixes collective
    // "Benefits of our advice" and "Alternatives we considered" structures.
    if (kind === 'benefits' || kind === 'alternatives' || kind === 'risks' || kind === 'costs') {
      const all = evidenceHeadings[kind] || [];
      for (const h of all) {
        const txt = secOf(h);
        if (areaRes.some(re => re.test(txt)) || productTokens.some(t => txt.toLowerCase().includes(t))) addChunk(`${kind} related evidence`, txt);
      }
    }
    return chunks.join('\n\n');
  };

  const recommendationCandidates = [];
  lines.forEach((l, i) => {
    if (i >= hfStart || pm.markers.has(i) || isHeadingLine(i)) return;
    for (const sent of l.split(/(?<=[.!?])\s+(?=[A-Z])/)) {
      if (sent.length < 25 || !STRAT_RE.test(sent)) continue;
      // Modelling assumptions ("Recommended cashflow model assumes…") are not strategies.
      if (!/\b(?:we|I)[ \t]+(?:strongly[ \t]+)?(?:recommend|suggest|advise)\b/i.test(sent) && /\b(?:cash ?flow model|projections?|assum(?:es|ed|ption)|modell?ed)\b/i.test(sent)) continue;
      // Table labels and figure rows ("Recommended cover  $1,500,000 …", "Recommended insurance cover") are not recommendations
      if (!/\b(?:we|I)[ \t]+(?:strongly[ \t]+)?(?:recommend|suggest|advise)\b/i.test(sent) && (/^\s*recommended\b/i.test(sent) || (l.includes('\t') && !/[.!?]\s*$/.test(sent)))) continue;
      const areas = ADVICE_AREAS.filter(([, re]) => re.test(sent)).map(a => a[0]);
      if (!areas.length && !/\$[ \t]?\d/.test(sent)) continue;
      // Advice to seek other advice, implementation notes and modelling assumptions ("we recommend you consult Centrelink", "we recommend that you update the fund's investment strategy before…") are not strategies
      if (/\b(?:we|I)[ \t]+(?:strongly[ \t]+)?(?:recommend|suggest|advise)[ \t]+(?:that[ \t]+)?(?:you|the trustees?)[ \t]+(?:consult|seek|obtain|speak|contact|confirm|check|discuss|update|review|read|refer|engage)\b/i.test(sent)) continue;
      const [s, e] = secBounds(i), sec = lines.slice(s, e).join('\n');
      const secHead = headingAt(s);
      recommendationCandidates.push({ sent: sent.trim(), line: i, start: starts[i] + Math.max(0, l.indexOf(sent)), areas, secStart: s, secEnd: e, sec,
        summary: /\b(?:summary|overview|at a glance|in brief|key recommendations|what we recommend|our advice in brief)\b/i.test(secHead) || /assumption/i.test(secHead) || hpTest('summary', secHead.toLowerCase()) });
    }
  });
  // Advice-summary bullets and assumption-page restatements are pointers to the detailed recommendation, not separate strategies:
  // each is matched to the later detailed sentence it summarises (same client, amounts, products and advice area) and inherits that strategy's evidence.
  const contentTokens = s => new Set(String(s).toLowerCase().replace(/[^a-z0-9$%,. ]/g, ' ').split(/\s+/).map(t => t.replace(/[.,]+$/, '')).filter(t => (t.length >= 4 && !STOP_TOKENS.has(t)) || /^\$?[\d,]{3,}$/.test(t)));
  const simOf = (a, b) => { const A = contentTokens(a), B = contentTokens(b); if (!A.size || !B.size) return 0; let n = 0; for (const t of A) if (B.has(t)) n++; return n / Math.min(A.size, B.size); };
  A.summaryPointers = [];
  const detailCands = recommendationCandidates.filter(c => !c.summary);
  for (const c of recommendationCandidates.filter(c => c.summary)) {
    let best = null, bestS = 0;
    for (const d of detailCands) { if (d === c) continue; const shared = c.areas.filter(a => d.areas.includes(a)).length; const s = simOf(c.sent, d.sent) + (shared ? 0.25 : 0) + (shared && c.areas.length === d.areas.length && shared === c.areas.length ? 0.1 : 0); if (s > bestS) { bestS = s; best = d; } }
    if (best && bestS >= 0.45) { c.pointer = best; (best.summaryRefs = best.summaryRefs || []).push({ sent: c.sent, line: c.line }); A.summaryPointers.push({ from: c.sent.slice(0, 120), line: c.line + 1, to: best.sent.slice(0, 120), toLine: best.line + 1, score: Math.round(bestS * 100) / 100 }); }
  }
  const pointerCount = recommendationCandidates.filter(c => c.pointer).length;
  recommendationCandidates.splice(0, recommendationCandidates.length, ...recommendationCandidates.filter(c => !c.pointer));
  A.summaryPointerCount = pointerCount;

  // Group recommendations that are part of the same recommendation block. A new
  // advice-area heading or a long gap starts a new group. Evidence headings do not.
  const groupBreak = h => {
    const t = headingAt(h).toLowerCase();
    return /^(?:insurance|personal insurance|super(?:annuation)?|super and pension|pension|retirement|investments?|investment portfolio|estate|estate planning|debt|cash flow|tax|recommendation(?:s)?|advice strategy|strategy(?:ies)?)/i.test(t)
      || /new recommendation|separate recommendation|next recommendation/i.test(t);
  };
  const strategyGroups = [];
  let g = null;
  for (const c of recommendationCandidates) {
    const priorHeadings = headingLines.filter(h => h <= c.line);
    const lastHeading = priorHeadings.length ? priorHeadings[priorHeadings.length - 1] : 0;
    const distance = g ? c.line - g.lastLine : Infinity;
    const hasBreak = g && headingLines.some(h => h > g.lastLine && h < c.line && groupBreak(h));
    if (!g || distance > 90 || hasBreak) {
      g = { id: `G${strategyGroups.length + 1}`, firstLine: c.line, lastLine: c.line, parentHeading: lastHeading, items: [], areas: [], text: '' };
      strategyGroups.push(g);
    }
    g.items.push(c);
    g.lastLine = c.line;
    g.areas.push(...c.areas);
  }
  strategyGroups.forEach(group => {
    group.areas = [...new Set(group.areas)];
    const start = Math.max(0, group.firstLine - 3);
    // Include the recommendation block and nearby evidence headings, but stop before
    // the next major advice-area section. This gives the group its natural context.
    let end = Math.min(hfStart, group.lastLine + 120);
    for (const h of headingLines) {
      if (h <= group.lastLine) continue;
      if (h >= end) break;
      const ht = headingAt(h);
      if (groupBreak(h) && h > group.lastLine + 5) { end = h; break; }
    }
    group.text = lines.slice(start, end).join('\n');
  });

  A.strategies = [];
  const keySeen = new Map();
  strategyGroups.forEach(group => {
    const groupGoals = [];
    group.items.forEach(c => {
      const areaRes = c.areas.map(a => ADVICE_AREAS.find(x => x[0] === a)?.[1]).filter(Boolean);
      const mentioned = t => areaRes.some(re => re.test(t));
      let goals;
      if (F && F.objectives.length) {
        goals = F.objectives.filter(o => {
          const cpts = OBJ_CONCEPTS.filter(([re]) => re.test(o.text));
          return cpts.length ? cpts.some(([, soaRe]) => soaRe.test(c.sent + '\n' + group.text)) : keywordsOf(o.text).filter(k => group.text.toLowerCase().includes(k.slice(0, 5))).length >= 2;
        }).map(o => o.text);
      } else {
        goals = /\bobjectives?\b|\bgoals?\b|you (?:want|wish|would like)|to help you|meets? your/i.test(group.text) ? ['(goal referred to in this strategy group)'] : [];
      }
      goals.forEach(x => { if (!groupGoals.includes(x)) groupGoals.push(x); });

      const replacing = /roll(?:ing)?[ \t-]?over|switch|replac|transferr?\w*|clos(?:e|ing)/i.test(c.sent);
      const sg = {
        secEnd: group.lastLine,
        line: c.line,
        groupId: group.id,
        id: 'S' + (A.strategies.length + 1),
        key: (k => { const n = (keySeen.get(k) || 0) + 1; keySeen.set(k, n); return n > 1 ? `${k}#${n}` : k; })(c.sent.toLowerCase().replace(/\s+/g, ' ').slice(0, 200)),
        text: c.sent,
        loc: where(c.start),
        areas: c.areas,
        section: group.text.slice(0, 5000),
        groupText: group.text.slice(0, 8000),
        goals,
        evidence: { benefits: false, risks: false, costs: false, alternatives: false, goals: false, replacement: replacing ? null : null },
        evidenceSource: {},
        groupSize: group.items.length,
        groupRecommendationIds: []
      };
      A.strategies.push(sg);
    });
  });
  // Where a draft for each recommendation goes: straight after that recommendation's own block (its "why this benefits you",
  // "things to consider" and "alternatives" rows), before the next heading or the next recommendation, never at the group's end
  {
    const recLines = [...new Set(recommendationCandidates.map(c => c.line))].sort((a, b) => a - b);
    A.strategies.forEach(sg => {
      const ln = sg.line, nextRec = recLines.find(x => x > ln) ?? Infinity, lim = Math.min(hfStart, lines.length, ln + 200);
      let k = ln + 1;
      // a short label after a blank line ("Recommended insurance cover", "Daniel") starts the next block too
      // (not when the text before it ends in a colon: "set up as follows:" then "Recommended loan facility" is one block)
      const prevText = j => { for (let q = j - 1; q > ln; q--) if (lines[q].trim()) return lines[q].trim(); return ''; };
      const label = j => { const s = lines[j].replace(/\t/g, ' ').trim(); return !!s && !lines[j - 1].trim() && s.split(/\s+/).length <= 6 && !/[.!?:;,]$/.test(s) && !/\d/.test(s) && !/:$/.test(prevText(j)); };
      while (k < lim && k < nextRec && !isHeadingLine(k) && !pm.markers.has(k) && !(k > ln + 1 && label(k))) k++;
      while (k > ln + 1 && !lines[k - 1].trim()) k--;           // stop before the blank lines that lead into the next block
      sg.insertAt = k;
    });
  }

  // Resolve evidence once per group, then share it with every child recommendation.
  // A shared evidence block is valid evidence for each recommendation unless the text
  // expressly limits itself to another strategy/product.
  strategyGroups.forEach(group => {
    const children = A.strategies.filter(sg => sg.groupId === group.id);
    const groupAreas = [...new Set(children.flatMap(sg => sg.areas))];
    group.areas = groupAreas;
    const groupGoals = [...new Set(children.flatMap(sg => sg.goals))];
    const areaRes = groupAreas.map(a => ADVICE_AREAS.find(x => x[0] === a)?.[1]).filter(Boolean);
    const mentioned = t => areaRes.some(re => re.test(t));
    const replacingAny = children.some(sg => /roll(?:ing)?[ \t-]?over|switch|replac|transferr?\w*|clos(?:e|ing)/i.test(sg.text));
    const evidence = {};

    for (const kind of ['benefits', 'risks', 'costs', 'alternatives']) {
      const txt = strategyEvidenceText(kind, { ...group, items: children });
      evidence[kind] = EV[kind].test(txt) || (kind === 'risks' && (EV.risks.test(riskText) || mentioned(riskText))) || (kind === 'alternatives' && (EV.alternatives.test(altText) || mentioned(altText)));
      group[`evidence_${kind}`] = txt.slice(0, 9000);
    }
    evidence.goals = groupGoals.length > 0 || /\bobjectives?\b|\bgoals?\b|you (?:want|wish|would like)|to help you|meets? your/i.test(group.text);
    evidence.replacement = replacingAny ? /compar|existing (?:fund|product|policy|platform)|costs? and benefits?|exit fee|will cease|lose|lost|cover/i.test(group.text + '\n' + text) ? true : false : null;

    children.forEach(sg => {
      sg.goals = groupGoals;
      sg.evidence = { ...evidence };
      sg.evidenceSource = {
        benefits: group.evidence_benefits,
        risks: group.evidence_risks,
        costs: group.evidence_costs,
        alternatives: group.evidence_alternatives,
        goals: group.text.slice(0, 5000),
        replacement: group.text.slice(0, 5000)
      };
      sg.groupRecommendationIds = children.map(x => x.id);

      const miss = [];
      if (!sg.evidence.risks) miss.push('disadvantages or risks');
      if (!sg.evidence.costs && sg.areas.some(a => /rollover|Investment|insurance|pension|Transition/i.test(a))) miss.push('costs');
      if (!sg.evidence.alternatives && A.docType === 'SOA') miss.push('alternatives considered');
      if (!sg.evidence.goals) miss.push('which client goal it meets');
      if (miss.length) add({ rule: 'strat-gaps', report: 'Strategy review', category: 'Basis of advice', loc: sg.loc,
        issue: `Strategy ${sg.id} (${(sg.areas[0] || 'recommendation').toLowerCase()}): the SOA does not explain ${miss.join(', ').replace(/, ([^,]*)$/, ' or $1')}.`,
        found: `"${sg.text.slice(0, 140)}${sg.text.length > 140 ? '…' : ''}"`, expected: `Explain ${miss.join(', ')} for this strategy`,
        severity: miss.includes('disadvantages or risks') ? 'Major Issue' : 'Moderate Issue', ref: 'Corporations Act s947B(2)(b), s961B, s961G; RG 175 (explaining the basis of advice)' });
      const ai = ctx.stratAI && ctx.stratAI[sg.key];
      if (ai && /not_appropriate|questionable|insufficient/.test(ai.verdict)) add({ rule: 'strat-ai', report: 'Strategy review (External AI)', category: 'Suitability', loc: sg.loc,
        issue: `External AI ${ai.verdict === 'not_appropriate' ? 'considers strategy ' + sg.id + ' may not be appropriate' : ai.verdict === 'questionable' ? 'questions the suitability of strategy ' + sg.id : 'found too little information to assess strategy ' + sg.id}: ${String(ai.reasoning || '').slice(0, 220)}`,
        found: `"${sg.text.slice(0, 120)}${sg.text.length > 120 ? '…' : ''}"`, expected: (ai.questionsForAdviser && ai.questionsForAdviser[0]) ? `Adviser to confirm: ${ai.questionsForAdviser[0]}` : 'Adviser to confirm the basis for this strategy',
        severity: ai.verdict === 'not_appropriate' ? 'Major Issue' : 'Moderate Issue', ref: 'Corporations Act s961B, s961G (External AI opinion: verify)' });
    });
  });

  /* ---------- 14. Checks learned from reviewer comments (generic: any licensee, any template) ---------- */
  {
    const P = meta.pageOfLine && meta.pageOfLine.length === lines.length ? meta.pageOfLine : null;
    const body = i => i < hfStart && !pm.markers.has(i);
    const docLoc = { text: 'Whole document', line: null, page: null };
    // prose sentences with their positions (tables are checked separately)
    const sents = [];
    lines.forEach((l, i) => {
      if (!body(i) || !l.trim() || cellsOf(l)) return;
      let o = 0;
      for (const s of l.split(/(?<=[.!?])\s+/)) { const k = l.indexOf(s, o); if (k < 0) continue; sents.push({ s, idx: starts[i] + k, line: i }); o = k + s.length; }
    });
    const firstSent = re => { for (const x of sents) { const m = re.exec(x.s); if (m) return { ...x, m }; } return null; };
    const recSents = sents.filter(x => /\b(?:we recommend|we have recommended|recommend(?:ed|s)? (?:that )?you|our recommendation)\b/i.test(x.s));
    const addW = f => add({ kind: 'language', report: 'SOA narrative', category: 'Language & drafting', severity: 'Minor Issue', fixable: !!f.spans, ref: 'RG 175: an SOA must be clear, concise and effective', ...f });
    const short = (s, n = 140) => `"${s.length > n ? s.slice(0, n) + '…' : s}"`;

    // 14.1 Page references: past the last page, a placeholder, or a named section that is on another page
    const tocIdx = lines.findIndex(l => /^\s*(?:table of )?contents\s*$/i.test(l));
    const tocPage = new Map(); let tocEnd = tocIdx;
    if (tocIdx >= 0) for (let i = tocIdx + 1; i < Math.min(lines.length, tocIdx + 160); i++) {
      const m = /^(.{3,100}?)\t+(\d{1,3})\s*$/.exec(lines[i]);
      if (m) { tocPage.set(m[1].trim().toLowerCase().replace(/\s+/g, ' '), +m[2]); tocEnd = i; } else if (tocPage.size && lines[i].trim()) break;
    }
    const pageNums = P ? P.filter(Number.isFinite) : [];
    const totalPages = Math.max(pageNums.length ? Math.max(...pageNums) : 0, ...tocPage.values(), 0);
    const headAt = new Map(); headingLines.forEach(h => { if (h <= tocEnd) return; const t = lines[h].trim().toLowerCase().replace(/\s+/g, ' '); if (!headAt.has(t)) headAt.set(t, []); headAt.get(t).push(h); });
    let pageRefs = 0;
    for (const x of sents) {
      if (pageRefs >= 8) break;
      for (const m of x.s.matchAll(/\bpages?[ \t]+(\d{1,3})\b(?![ \t]*(?:of|\/)[ \t]*\d)/gi)) {
        const n = +m[1], at = x.idx + m.index, numAt = at + m[0].lastIndexOf(m[1]);
        if (totalPages && n > totalPages) {
          add({ rule: 'page-ref', report: 'SOA narrative', category: 'Cross-references', loc: where(at), issue: `This refers to page ${n}, but the document has ${totalPages} pages. Page references are often left behind when sections move.`,
            found: `page ${n}`, expected: `A page within the document, or the section name instead of a page number`, severity: 'Moderate Issue', ref: 'RG 175: an SOA must be clear, concise and effective' });
          pageRefs++; continue;
        }
        const before = x.s.slice(0, m.index + m[0].length);
        const q = /[“"‘]([^”"’]{4,80})[”"’](?:[ \t]+section)?[ \t]+on[ \t]+page[ \t]+\d+$/i.exec(before) || /(?:refer to|see)[ \t]+(?:the[ \t]+)?([A-Z][^.,;:“”"]{3,70}?)[ \t]+(?:section[ \t]+)?on[ \t]+page[ \t]+\d+$/i.exec(before);
        if (!q) continue;
        const name = q[1].trim(), key = name.toLowerCase().replace(/\s+/g, ' ');
        const est = P && headAt.has(key) ? headAt.get(key).map(h => P[h]).filter(Number.isFinite) : [];
        if (est.some(e => Math.abs(e - n) <= 1)) continue;                              // a section with this name is on (or next to) that page
        // the contents page is Word's own numbering, but only if it agrees with where the section actually is (otherwise the contents page is out of date)
        const toc = tocPage.get(key), tocOk = toc !== undefined && (!est.length || est.some(e => Math.abs(e - toc) <= 1));
        const fromToc = tocOk && toc !== n, want = fromToc ? toc : est.length === 1 && Math.abs(est[0] - n) >= 2 ? est[0] : undefined;
        if (want === undefined) continue;
        add({ rule: 'page-ref', report: 'SOA narrative', category: 'Cross-references', loc: where(at), issue: `"${name}" is on page ${want}${fromToc ? ' (per the contents page)' : ''}, not page ${n}.`,
          found: `page ${n}`, expected: `page ${want}`, severity: 'Minor Issue', ref: 'RG 175: an SOA must be clear, concise and effective', fixable: true, spans: [{ start: numAt, end: numAt + m[1].length, text: String(want) }] });
        pageRefs++;
      }
    }
    for (const x of sents) {
      const m = /\b(?:page|pg\.?)[ \t]*(?:x{1,3}|\?{1,3}|_{2,}|#|no\.?)(?=[\s.,;:)]|$)/i.exec(x.s);
      if (m) { add({ rule: 'page-ref', report: 'SOA narrative', category: 'Cross-references', loc: where(x.idx + m.index), issue: 'A page reference has been left as a placeholder.', found: m[0], expected: 'The page number, or the section name', severity: 'Moderate Issue', ref: 'RG 175: an SOA must be clear, concise and effective' }); break; }
    }

    // 14.2 Pension type: a non-commutable (TTR) pension described as an account-based pension; take-home pay; the outdated "allocated pension"
    const ncapN = (text.match(/\bnon[- ]commutable\b|\bNCAP\b|transition[- ]to[- ]retirement|\bTTR\b/gi) || []).length;
    const abpRecommended = recSents.some(x => /\baccount[- ]based pension\b/i.test(x.s) && !/non[- ]commutable|NCAP|transition|TTR/i.test(x.s));
    // a heading, or a short title line ("Account-based pensions – General") that isn't styled as a heading
    const abpHead = lines.findIndex((l, h) => body(h) && h > tocEnd && /^account[- ]based pensions?\b/i.test(l.trim()) && (isHeadingLine(h) || (l.trim().split(/\s+/).length <= 8 && !/[.!?:]$/.test(l.trim()) && !cellsOf(l))));
    if (ncapN >= 3 && !abpRecommended && abpHead >= 0) add({ rule: 'pension-type', report: 'Pension', category: 'Product consistency', loc: where(starts[abpHead]),
      issue: 'The advice is about a non-commutable (transition-to-retirement) pension, but this section describes account-based pensions in general.', found: `"${lines[abpHead].trim()}"`,
      expected: 'Information about the recommended pension type', severity: 'Moderate Issue', ref: 'RG 175: an SOA must be accurate and relevant to the advice' });
    const thp = firstSent(/\b(?:after[- ]tax[ \t]+)?take[- ]home(?:[ \t]+pay)?\b/i);
    const notWorking0 = /\b(?:you|he|she)(?:[ \t]+(?:are|is|have[ \t]+been|has[ \t]+been))?(?:[ \t]+(?:currently|now))?[ \t]+(?:receiv\w+[ \t]+(?:an?[ \t]+)?incapacity[ \t]+(?:payments?|benefits?)|unable[ \t]+to[ \t]+work|not[ \t]+(?:currently[ \t]+)?(?:working|employed)|unemployed|retired)\b|\bon[ \t]+incapacity[ \t]+(?:payments?|benefits?)\b|^(?:employment status|work status|occupation)\t+(?:retired|unemployed|not working|on incapacity)/im.test(text);
    if (thp && (/\bpension\b/i.test(thp.s) || notWorking0)) add({ rule: 'pension-type', report: 'Pension', category: 'Product consistency', loc: where(thp.idx + thp.m.index),
      issue: notWorking0 ? 'The client is not working, so their income is not "take-home pay" (for example, it is pension or incapacity payments).' : 'Pension payments are described as take-home pay.', found: thp.m[0], expected: 'The actual source of income, for example pension payments', severity: 'Minor Issue', ref: 'RG 175: an SOA must be accurate' });
    const alloc = [...text.matchAll(/(?<!non[- ]commutable[ \t]+)\ballocated[ \t]+pensions?\b/g)].filter(m => lineAt(m.index) < hfStart);   // lowercase, general use only
    if (alloc.length) add({ rule: 'term-allocated', report: 'Pension', category: 'Terminology', loc: where(alloc[0].index), issue: '"Allocated pension" is an outdated term. These are now account-based pensions.',
      found: `${alloc[0][0]}${alloc.length > 1 ? ` (${alloc.length}×)` : ''}`, expected: 'account-based pension', severity: 'Minor Issue', ref: 'RG 175: an SOA must be clear and accurate', fixable: true,
      spans: alloc.map(m => ({ start: m.index, end: m.index + m[0].length, text: (/^A/.test(m[0]) ? 'Account-based pension' : 'account-based pension') + (/s$/i.test(m[0]) ? 's' : '') })) });

    // 14.3 Keeping the existing fund or platform, but switch/replacement wording, buy/sell costs or CGT on a buy-only
    const retain = /\b(?:keep|retain|remain[ \t]+(?:in|with)|continue[ \t]+(?:with|in|to[ \t]+use))[ \t]+(?:your[ \t]+)?(?:existing|current)[ \t]+(?:super(?:annuation)?|fund|platform|account|wrap|investment)/i.test(text);
    const switching = recSents.some(x => /\b(?:roll[ -]?over|rolling[ \t]+over|switch\w*|replac\w+|transfer\w*)\b[^.]{0,80}\b(?:to|into)\b/i.test(x.s) && !/in[- ]?specie/i.test(x.s));
    if (retain && !switching) {
      const w = firstSent(/what(?:'s|’s| is) important to you when it comes to choosing (?:the right |a )?(?:super(?:annuation)? fund|product|platform)|reasons? for (?:switching|replacing) (?:your )?(?:fund|product)/i);
      if (w) add({ rule: 'retain-switch', report: 'SOA narrative', category: 'Product consistency', loc: where(w.idx), issue: 'Product-switch wording appears, but the advice keeps the existing fund or platform.',
        found: short(w.s), expected: 'Remove the switching wording, or explain what is changing', severity: 'Moderate Issue', ref: 'RG 175: an SOA must be relevant to the advice' });
    }
    if (/in[- ]?specie/i.test(text)) {
      const bm = /\bbuy[ \t]?costs?\b|\bbuy\/sell(?:[ \t]+spread)?\b|\bpurchasing[ \t]+(?:the[ \t]+)?investments\b/i.exec(text);
      if (bm && lineAt(bm.index) < hfStart) add({ rule: 'inspecie-costs', report: 'SOA narrative', category: 'Transaction costs', loc: where(bm.index),
        issue: 'Investments move by in-specie transfer, yet buy or sell costs are described. Check whether any investment is actually bought or sold.', found: bm[0], expected: 'Costs that match an in-specie transfer', severity: 'Moderate Issue', ref: 'RG 175: costs must be accurate' });
    }
    if (retain && !switching && !recSents.some(x => /\b(?:sell|sale|sold|redeem|dispos|switch|rebalanc)/i.test(x.s))) {
      const cg = firstSent(/\b(?:capital gains tax|CGT)\b[^.]{0,80}\b(?:may|will|could)\b/i);
      if (cg) add({ rule: 'cgt-no-sale', report: 'SOA narrative', category: 'Tax', loc: where(cg.idx), issue: 'Capital gains tax is mentioned, but nothing is sold under this advice (a CGT event needs a disposal).',
        found: short(cg.s), expected: 'Remove, or explain which disposal triggers CGT', severity: 'Minor Issue', ref: 'ITAA 1997 s104-10 (CGT event A1 requires a disposal)' });
    }

    // 14.4 Deductible contributions (and salary sacrifice) are concessional, never non-concessional
    const DEDUCT = /\b(?:personal(?:ly)?[ \t]+deductible|tax[- ]deductible|claim(?:ing)?[ \t]+(?:a[ \t]+)?(?:tax[ \t]+)?deduction|notice[ \t]+of[ \t]+intent|PDCC|salary[ \t]+sacrific\w*)\b/i;
    const CONDITIONAL = /\b(?:if|unless|without|otherwise|not[ \t]+(?:lodge|claim)|do[ \t]+not|does[ \t]+not|did[ \t]+not)\b/i;
    const secOf2 = i => { let h = -1; for (const y of headingLines) { if (y <= i) h = y; else break; } return h; };
    for (const x of sents) {
      // "We refer to this strategy as a non-concessional contribution", in a section that relies on claiming a tax deduction
      const names = /\b(?:refer[ \t]+to[ \t]+(?:this|it)(?:[ \t]+strategy)?[ \t]+as|(?:this|it)[ \t]+is[ \t]+(?:called[ \t]+|known[ \t]+as[ \t]+)?|treated[ \t]+as|counts?[ \t]+as)[ \t]+an?[ \t]+non[- ]concessional/i.test(x.s);
      const equates = /(?:deductible|PDCC|salary[ \t]+sacrific\w*)[^.]{0,80}\b(?:is|are|as|called|known[ \t]+as|treated[ \t]+as|counts?[ \t]+as)\b[^.]{0,15}\bnon[- ]concessional/i.test(x.s) && !/\b(?:and|or)[ \t]+non[- ]concessional/i.test(x.s);
      const sec = secOf2(x.line), sameSec = sents.filter(y => secOf2(y.line) === sec && y !== x);
      const deductHere = sameSec.some(y => DEDUCT.test(y.s) && !/\bnon[- ]concessional\b/i.test(y.s.replace(/\bif you do not\b[^.]*/i, '')) ) || sameSec.some(y => /notice[ \t]+of[ \t]+intent/i.test(y.s));
      if (!CONDITIONAL.test(x.s) && (equates || (names && deductHere))) {
        add({ rule: 'contrib-type', report: 'Superannuation', category: 'Contribution type', loc: where(x.idx), issue: 'A tax-deductible contribution (or salary sacrifice) is described as non-concessional. These are concessional contributions and count towards the concessional cap.',
          found: short(x.s), expected: 'concessional contribution', severity: 'Major Issue', ref: 'ITAA 1997 s290-150 and s291-25 (concessional contributions)' });
        break;
      }
    }

    // a personal deductible contribution explained as salary sacrifice (made by the employer, "sacrificed" from salary)
    {
      const i0 = sents.findIndex(x => /\bpersonal[ \t]+deductible\b/i.test(x.s) && /\b(?:is|are)\b[^.]{0,40}\bcontribution/i.test(x.s));
      if (i0 >= 0) {
        const win = sents.slice(i0, i0 + 3).filter(x => x.line - sents[i0].line <= 1).map(x => x.s).join(' ');
        if (/\b(?:made|paid)[ \t]+by[ \t]+your[ \t]+employer\b|\bsacrific\w*/i.test(win) && !/\bunlike\b|\brather than\b|\bnot[ \t]+(?:made|paid)[ \t]+by\b/i.test(win))
          add({ rule: 'contrib-type', report: 'Superannuation', category: 'Contribution type', loc: where(sents[i0].idx), issue: 'A personal deductible contribution is explained as salary sacrifice. The client makes a personal deductible contribution from their own after-tax money and then claims a deduction; salary sacrifice is paid by the employer before tax.',
            found: short(win, 160), expected: 'An explanation that matches the contribution type recommended', severity: 'Major Issue', ref: 'ITAA 1997 s290-150 (personal deductible contributions); s290-60 (employer contributions)' });
      }
    }

    // 14.5 A client under 60 starting an account-based pension: the SOA must say it starts after age 60 (or which condition of release applies)
    if (clientAge && clientAge.value < 60) {
      const PEN = /\b(?:account[- ]based[ \t]+pension|allocated[ \t]+pension|retirement[- ]phase[ \t]+pension|\bABP\b|\bNCAP\b|non[- ]commutable|transition[- ]to[- ]retirement|\bTTR\b)/i;
      const START = /\b(?:commence|start|open|establish|begin|set[ \t]+up)\w*\b/i;
      const headStart = headingLines.filter(h => body(h) && h > tocEnd && START.test(lines[h]) && PEN.test(lines[h])).map(h => ({ s: lines[h].trim(), idx: starts[h] }));
      const st0 = [...recSents.filter(x => START.test(x.s) && PEN.test(x.s)), ...headStart][0];
      // only a "60" that says when the pension starts counts ("As you reach age 60, pension income is tax-free" is a tax point, not a start date)
      const AT60 = /\b(?:turn(?:s|ing)?|reach(?:es|ing)?|reached|attain\w*)[ \t]+(?:age[ \t]+)?60\b|\b60th[ \t]+birthday\b|once[ \t]+(?:you|he|she)[ \t]+(?:are|is)[ \t]+60\b|condition[ \t]+of[ \t]+release[^.]{0,40}\b(?:met|satisf)/i;
      const timed = sents.some(x => AT60.test(x.s) && (START.test(x.s) || /\b(?:from|after|once|when|on)\b[^.]{0,40}\b(?:\d{1,2}[ \t]+\w+[ \t]+20\d\d|\d{1,2}\/\d{1,2}\/20\d\d)/i.test(x.s)));
      if (st0 && !timed)
        add({ rule: 'pension-under60', report: 'Pension', category: 'Condition of release', loc: where(st0.idx), issue: `The client is ${clientAge.value}, but the SOA recommends starting a pension without saying it starts after they turn 60, or which condition of release applies.`,
          found: short(st0.s), expected: 'The start date (after age 60) or the condition of release relied on', severity: 'Major Issue', ref: 'SIS Regulations 1994 Sch 1 (conditions of release)' });
    }

    // 14.6 The client is not working, yet the SOA refers to their salary, SG or employer contributions
    const notWorking = firstSent(/\b(?:you|he|she)(?:[ \t]+(?:are|is|have[ \t]+been|has[ \t]+been))?(?:[ \t]+(?:currently|now))?[ \t]+(?:receiv\w+[ \t]+(?:an?[ \t]+)?incapacity[ \t]+(?:payments?|benefits?)|unable[ \t]+to[ \t]+work|not[ \t]+(?:currently[ \t]+)?(?:working|employed)|unemployed|retired)\b|\bon[ \t]+incapacity[ \t]+(?:payments?|benefits?)\b/i)
      || firstSent(/\byour\b[^.\n]{0,25}\bincapacity[ \t]+(?:payments?|income|benefits?|pension)\b/i)
      || (() => { const m = /^(?:employment status|work status|occupation)\t+(retired|unemployed|not working|on incapacity[^\t\n]*)/im.exec(text) || /^[^\t\n]*\bincapacity[ \t]+(?:payments?|pension|benefits?|income)\b[^\n]*\t\$?[ \t]?[1-9]/im.exec(text);
                  return m && lineAt(m.index) < hfStart ? { s: m[0], idx: m.index, line: lineAt(m.index), m: [m[1] || 'incapacity payment'] } : null; })();
    if (notWorking) {
      const emp = firstSent(/\byour[ \t]+(?:employer(?:['’]s)?(?:[ \t]+super(?:annuation)?)?[ \t]+contributions?|SG[ \t]+contributions?|super(?:annuation)?[ \t]+guarantee(?:[ \t]+contributions?)?|employment[ \t]+income)\b/i);   // "your salary" alone is too generic; a salary figure in a table still counts
      const tab = /^(?:salary|wages?|employment income|employer contributions?|SG(?: contributions?)?)\t+\$?[ \t]?[1-9]/im.exec(text);
      const hit = emp ? { idx: emp.idx, what: emp.m[0] } : tab && lineAt(tab.index) < hfStart ? { idx: tab.index, what: tab[0].split('\t')[0] } : null;
      if (hit) add({ rule: 'circumstances', report: 'SOA narrative', category: 'Client circumstances', loc: where(hit.idx), issue: `The SOA says the client is not working ("${notWorking.m[0]}"), but refers to ${hit.what.toLowerCase()}.`,
        found: hit.what, expected: 'Wording consistent with the client’s circumstances', severity: 'Moderate Issue', ref: 'Corporations Act s961B(2)(b) (the client’s relevant circumstances)' });
      const ret = /^(?:employment status|occupation|work status|employment)\t+retired\b/im.exec(text);
      if (ret && /incapacity/i.test(text.slice(Math.max(0, notWorking.idx - 5), notWorking.idx + 200))) add({ rule: 'circumstances', report: 'SOA narrative', category: 'Client circumstances', loc: where(ret.index),
        issue: 'The client is shown as retired, but the SOA also says they receive incapacity payments.', found: 'Retired', expected: 'The client’s actual status (for example, on incapacity payments)', severity: 'Moderate Issue', ref: 'Corporations Act s961B(2)(b)' });
    }

    // 14.7 Footnote markers without a note, and notes without a marker
    const noteSyms = new Set(); lines.forEach((l, i) => { const m = body(i) && /^\s*(\*{1,3}|†|‡)\s*\S/.exec(l); if (m) noteSyms.add(m[1]); });
    const markAt = new Map();
    lines.forEach((l, i) => { if (!body(i) || /^\s*[*†‡]/.test(l) || /\*\*\w[^*]*\*\*/.test(l)) return; for (const m of l.matchAll(/(?<=[\w$%)\]])(\*{1,3}|†|‡)(?=[\s,.;:)]|$)/g)) if (!markAt.has(m[1])) markAt.set(m[1], starts[i] + m.index); });
    for (const [sym, at] of markAt) if (!noteSyms.has(sym)) add({ rule: 'footnote', report: 'SOA narrative', category: 'Cross-references', loc: where(at), issue: `A "${sym}" marker has no matching note explaining it.`,
      found: sym, expected: `A note starting with "${sym}" that explains the marked figure`, severity: 'Minor Issue', ref: 'RG 175: an SOA must be clear' });
    for (const sym of noteSyms) if (!markAt.has(sym)) { const li = lines.findIndex((l, i) => body(i) && l.trimStart().startsWith(sym)); add({ rule: 'footnote', report: 'SOA narrative', category: 'Cross-references', loc: where(starts[li]),
      issue: `A note starts with "${sym}", but nothing in the document is marked with it.`, found: short(lines[li].trim(), 80), expected: `The figure or word the note explains, marked with "${sym}"`, severity: 'Minor Issue', ref: 'RG 175: an SOA must be clear' }); }

    // 14.8 A point that repeats another point in the same section (not just nearby lines)
    const STOPW = new Set('the a an and or of to in for with on your you we our is are be will this that it as by at from can may has have not also any its their they these those which such into than then over more'.split(' '));
    const clientTok = new Set([...(A.client ? A.client.names.flatMap(n => n.split(/\s+/)) : []), ...((A.client && A.client.aliases) || [])].map(x => x.toLowerCase()));
    const bag = s => new Set(s.toLowerCase().replace(/[^a-z0-9$%\s]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOPW.has(w) && !clientTok.has(w)));
    const secOf = i => { let h = -1; for (const x of headingLines) { if (x <= i) h = x; else break; } return h; };
    const bySec = new Map();
    sents.forEach(x => { if (boiler.has(x.line) || x.s.split(/\s+/).length < 6 || /^[*+^†‡#]/.test(x.s.trim()) || /:\s*$/.test(x.s) || isHeadingLine(x.line)) return; const k = secOf(x.line); if (!bySec.has(k)) bySec.set(k, []); bySec.get(k).push({ ...x, b: bag(x.s) }); });
    // parallel statements are deliberate: different figures, contrasting words, or the same sentence for each client in a joint SOA
    const OPP = [['growth', 'defensive'], ['before', 'after'], ['increase', 'decrease'], ['minimum', 'maximum'], ['higher', 'lower'], ['more', 'less'], ['existing', 'recommended'], ['current', 'proposed'], ['buy', 'sell'], ['gain', 'loss'], ['income', 'expenses']];
    const nums = t => (t.match(/\d+(?:[.,]\d+)*/g) || []).join('|');
    const words = t => new Set(t.toLowerCase().match(/[a-z]+/g) || []);
    const clientRe = clientTok.size ? new RegExp(`\\b(?:${[...clientTok].map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi') : null;
    const parallel = (a, b) => {
      if (nums(a) !== nums(b)) return true;
      const cov = t => ['life', 'tpd', 'trauma', 'income protection', 'death', 'total and permanent'].filter(k => t.toLowerCase().includes(k)).join('|');
      if (cov(a) !== cov(b)) return true;                                          // the same wording for different cover types
      const wa = words(a), wb = words(b);
      if (OPP.some(([x, y]) => (wa.has(x) && wb.has(y) && !wa.has(y)) || (wa.has(y) && wb.has(x) && !wa.has(x)))) return true;
      // the words that differ name a different client, product or advice area: "Emily… PSS Super Fund" / "Daniel… Australian Super", "review your insurance" / "review your superannuation"
      const diff = [...wa].filter(w => !wb.has(w)).concat([...wb].filter(w => !wa.has(w)));
      if (diff.some(w => clientTok.has(w) || DOMAIN_NOUN_RE.test(w))) return true;
      if (diff.includes('non') || diff.includes('not')) return true;                                           // "Lapsing" / "Non-Lapsing"
      // the differing words are proper nouns (a child's name, a product tier): parallel labels, not a repeated point
      const caps = t => new Set((t.match(/(?<![.!?]\s|^)\b[A-Z][a-z]+\b/g) || []).map(w => w.toLowerCase()));
      const ca = caps(a), cb = caps(b); if (diff.some(w => ca.has(w) || cb.has(w))) return true;
      if (a.trim().split(/\s+/).length < 8 || b.trim().split(/\s+/).length < 8) return true;                // short labels are not "points"
      // labelled list items ("Contribution Payment Options – You will lose the ability to make employer contributions" / "… Salary Sacrifice contributions") are one list, item by item
      const lab = t => { const m = /^([^–:]{3,60})[–:]\s*(.+)$/.exec(t.trim()); return m ? [m[1].trim().toLowerCase(), m[2]] : null; };
      const la = lab(a), lb = lab(b);
      if (la && lb && la[0] === lb[0] && la[1].toLowerCase() !== lb[1].toLowerCase() && diff.some(w => w.length >= 4)) return true;
      return clientRe && a.replace(clientRe, '#') === b.replace(clientRe, '#');
    };
    const leadIn = ln => { for (let k = ln - 1; k >= Math.max(0, ln - 40); k--) { const t = lines[k].trim(); if (/:$/.test(t) || isHeadingLine(k)) return t.toLowerCase(); } return ''; };
    let reps = 0;
    for (const list of bySec.values()) for (let a = 0; a < list.length && reps < 6; a++) for (let c = a + 1; c < list.length && reps < 6; c++) {
      const X = list[a].b, Y = list[c].b; if (X.size < 4 || Y.size < 4 || list[a].s === list[c].s) continue;
      let inter = 0; X.forEach(w => { if (Y.has(w)) inter++; });
      const jac = inter / (X.size + Y.size - inter), contained = inter / Math.min(X.size, Y.size);
      // a near-copy, or a later point whose content is (almost) all contained in an earlier one
      // restating a point is a fault in lists of benefits, reasons, risks or things to consider
      const h = secOf(list[c].line), listSec = h >= 0 && /benefit|why|reason|advantage|things to consider|consider|consequence|risk|disadvantage/i.test(lines[h]);
      // the same list repeated under a different lead-in ("Replacing PSS … will result in the following benefits being lost:" / "Replacing AustralianSuper …") is one list per product, not a copy-paste slip
      if (leadIn(list[a].line) !== leadIn(list[c].line)) continue;
      if ((jac >= 0.6 || (listSec && contained >= 0.8 && Y.size <= X.size)) && !parallel(list[a].s, list[c].s)) {
        addW({ rule: 'g-repeat-point', loc: where(list[c].idx), issue: 'This point largely repeats an earlier point in the same section.', found: short(list[c].s, 110), expected: `Merge with: ${short(list[a].s, 90)}` });
        reps++; break;
      }
    }

    // 14.9 Personal insurance: premium structure, income protection benefit type, and the 60% upfront commission cap
    if (has.insurance) {
      const coverRec = recSents.filter(x => /\b(?:life|death|tpd|total and permanent|trauma|income protection)\b/i.test(x.s) && /\b(?:apply|take[ \t]+out|establish|purchase|obtain|new|replace|increase|commence|implement|acquire)\w*/i.test(x.s) && !/\b(?:maintain|retain|keep|continue)\b/i.test(x.s));
      if (coverRec.length && !/\bstepped\b|\blevel[ \t]+premiums?\b|\bpremiums?[^.\n]{0,40}\blevel\b|\bvariable[ \t]+age[- ]stepped\b|\bhybrid[ \t]+premium/i.test(text))
        add({ rule: 'ins-premium-type', report: 'SOA narrative', category: 'Insurance details', loc: where(coverRec[0].idx), issue: 'The premium structure (stepped or level) is not stated for the recommended cover.',
          found: 'Premium structure not stated', expected: 'Stepped or level premiums, and how the premium will change over time', severity: 'Moderate Issue', ref: 'RG 175: costs of the recommended products' });
      if (coverRec.some(x => /income protection/i.test(x.s)) && !/\bindemnity\b|\bagreed[ \t]+(?:value|benefit)\b/i.test(text))
        add({ rule: 'ins-ip-benefit', report: 'SOA narrative', category: 'Insurance details', loc: where(coverRec.find(x => /income protection/i.test(x.s)).idx), issue: 'The income protection benefit type (for example, indemnity) is not stated.',
          found: 'Benefit type not stated', expected: 'The benefit type and how the monthly benefit is worked out', severity: 'Minor Issue', ref: 'RG 175: product features relevant to the advice' });

    }

    // commissions tables: "Product <tab> premium <tab> commission (rate%)" rows, under an "Initial" or "Ongoing" heading
    let kind = null, commFlags = 0;
    lines.forEach((l, i) => {
      if (!body(i) || commFlags >= 3) return;
      if (/^\s*(?:initial|upfront)[ \t]+commissions?\b/i.test(l)) kind = 'initial'; else if (/^\s*ongoing[ \t]+commissions?\b/i.test(l)) kind = 'ongoing';
      if (!kind || !l.includes('\t')) return;
      const m = /\$[ \t]?([\d,]+(?:\.\d{1,2})?)[^\t$]*\t+[^\t$]*\$[ \t]?([\d,]+(?:\.\d{1,2})?)(?:[ \t]*\((\d{1,3}(?:\.\d+)?)[ \t]*%\))?/.exec(l);
      if (!m || /^total/i.test(l.trim())) return;
      const prem = toNum(m[1]), comm = toNum(m[2]), stated = m[3] !== undefined ? +m[3] : null; if (!(prem > 0)) return;
      const rate = comm / prem * 100, max = kind === 'initial' ? 66 : 22;
      if (rate > max + 0.5) { add({ rule: 'ins-commission', report: 'Fee disclosure', category: 'Commission', loc: where(starts[i]), issue: `The ${kind} commission is ${r2(rate)}% of the premium; the legal maximum is ${kind === 'initial' ? '60%' : '20%'} (${max}% including GST). If two years of commission have been added together, show the first year only.`,
          found: `${fmt$(comm)} on ${fmt$(prem)}`, expected: `At most ${fmt$(prem * max / 100)} (${max}% including GST)`, severity: 'Major Issue', ref: 'Corporations Act s963BA; ASIC Corporations (Life Insurance Commissions) Instrument 2017/510' }); commFlags++; }
      else if (stated !== null && Math.abs(stated - rate) > 1) { add({ rule: 'ins-commission', report: 'Fee disclosure', category: 'Commission', loc: where(starts[i]), issue: `The stated commission rate (${stated}%) does not match the dollar figures (${r2(rate)}% of the premium).`,
          found: `${fmt$(comm)} on ${fmt$(prem)} (${stated}%)`, expected: `${r2(rate)}%, or the correct dollar amount`, severity: 'Moderate Issue', ref: 'Corporations Act s947B(2)(d) (remuneration disclosure)' }); commFlags++; }
    });

    // 14.10 Wording errors any reviewer would correct, and inconsistent advice dates
    const ageYrs = [...text.matchAll(/\bage(?:[ \t]+of)?[ \t]+(\d{2})[ \t]+years?[ \t]+old\b/gi)].filter(m => lineAt(m.index) < hfStart);
    if (ageYrs.length) addW({ rule: 'g-age-years', loc: where(ageYrs[0].index), issue: `"Age ${ageYrs[0][1]} years old" says the age twice.`, found: `${ageYrs[0][0]}${ageYrs.length > 1 ? ` (${ageYrs.length}×)` : ''}`, expected: `age ${ageYrs[0][1]}`,
      spans: ageYrs.map(m => ({ start: m.index, end: m.index + m[0].length, text: (/^A/.test(m[0]) ? 'Age ' : 'age ') + m[1] })) });
    for (const m of text.matchAll(/\b([Yy])ou should that\b/g)) { if (lineAt(m.index) >= hfStart) continue;
      addW({ rule: 'g-should-that', loc: where(m.index), issue: '"You should that" is missing a verb.', found: m[0], expected: `${m[1] === 'Y' ? 'We' : 'we'} recommend that you`, spans: [{ start: m.index, end: m.index + m[0].length, text: `${m[1] === 'Y' ? 'We' : 'we'} recommend that you` }] }); }
    const standDates = [];
    lines.forEach((l, i) => { if (!body(i) || i > 250) return; const m = /^[ \t]*(\d{1,2}(?:st|nd|rd|th)?[ \t]+(?:January|February|March|April|May|June|July|August|September|October|November|December),?[ \t]+\d{4})[ \t]*$/.exec(l); if (m) { const d = parseDateAt(m[1]); if (d && validDate(d)) standDates.push({ d, i, raw: m[1] }); } });
    const keyOf = d => `${d.y}-${d.mo}-${d.d}`, distinct = [...new Map(standDates.map(x => [keyOf(x.d), x])).values()];
    if (distinct.length > 1) {
      const t = x => new Date(x.d.y, x.d.mo - 1, x.d.d).getTime();
      if (Math.abs(t(distinct[1]) - t(distinct[0])) < 62 * 864e5) add({ rule: 'advice-date', report: 'SOA narrative', category: 'Dates', loc: join(where(starts[distinct[0].i]), where(starts[distinct[1].i])),
        issue: 'The SOA shows more than one advice date.', found: distinct.map(x => x.raw).join(' / '), expected: 'One advice date throughout', severity: 'Moderate Issue', ref: 'RG 175: an SOA must be accurate' });
    }

    // 14.11 The client's surname misspelt on its own ("Manolav" for "Manolov")
    if (A.client && A.client.surnames.length) {
      const seen = new Map();
      lines.forEach((l, i) => { if (!body(i)) return; for (const m of l.matchAll(/\b[A-Z][a-z]{3,}\b/g)) { const w = m[0]; if (!seen.has(w)) seen.set(w, []); seen.get(w).push(starts[i] + m.index); } });
      for (const sn of A.client.surnames) {
        if (sn.length < 5) continue;
        for (const [w, idxs] of seen) {
          if (w === sn || w[0] !== sn[0] || Math.abs(w.length - sn.length) > 1 || lev(w.toLowerCase(), sn.toLowerCase()) !== 1) continue;
          const otherPeople = new Set([...(A.practice || []), ...((A.client && A.client.declared) || [])].flatMap(n => n.toLowerCase().split(/\s+/)));
          // next to the client's first name ("Manolav, Stoyan" / "Stoyan Manolav") it is clearly the surname, however often it appears
          const firstNames = (A.client.names || []).map(n => n.split(/\s+/)[0]).concat(A.client.aliases || []);
          const besideFirst = idxs.some(s0 => firstNames.some(fn => new RegExp(`^${w},?[ \\t]+${fn}\\b`).test(text.slice(s0, s0 + w.length + fn.length + 3)) || text.slice(Math.max(0, s0 - fn.length - 2), s0).trim() === fn));
          if (otherPeople.has(w.toLowerCase()) || (idxs.length > 3 && !besideFirst) || (typeof SPELL !== 'undefined' && SPELL.dict && typeof SPELL.dict.check === 'function' && SPELL.dict.check(w))) continue;
          if (findings.some(f => f.rule === 'name-typo' && f.found.includes(w))) continue;
          add({ rule: 'name-typo', report: 'SOA narrative', category: 'Client identity & privacy', loc: where(idxs[0]), issue: `"${w}" looks like a misspelling of the client's surname "${sn}".`,
            found: `${w}${idxs.length > 1 ? ` (${idxs.length}×)` : ''}`, expected: sn, severity: 'Major Issue', ref: 'RG 175: an SOA must be accurate', fixable: true, spans: idxs.map(s0 => ({ start: s0, end: s0 + w.length, text: sn })) });
        }
      }
    }

    // 14.12 A Product Disclosure Statement listed for a product the SOA doesn't otherwise mention
    const pdsLines = []; lines.forEach((l, i) => {
      if (!body(i) || i <= tocEnd || !/\bPDS\b|product disclosure statement/i.test(l)) return;
      const first = l.split('\t')[0].trim();
      if (/[.!?]$/.test(first) || first.split(/\s+/).length > 12 || /^(?:the|a|an|this|that|been|we|you|i|please|if|managed)\b/i.test(first)) return;   // a sentence, not a list entry
      if (/(?:\bPDS|product disclosure statements?)\s*(?:\(.*\))?$/i.test(first)) pdsLines.push(i);
    });
    const pdsSet = new Set(pdsLines); let pdsFlags = 0;
    for (const i of pdsLines) {
      if (pdsFlags >= 3) break;
      const name = lines[i].split('\t')[0].replace(/^(?:web[ \t]+)?updates?[ \t]*[-–:][ \t]*|^(?:supplementary|additional information|incorporated|reference guide)\b[^-–]*[-–][ \t]*/i, '').replace(/\b(?:PDS|Product Disclosure Statements?|and|the|for|incorporating|including|IBR|guide|booklet|SPDS)\b/gi, ' ').replace(/[–—\-:()]+/g, ' ').replace(/\s+/g, ' ').trim();
      const key = (name.split(' ').find(w => /^[A-Z]/.test(w)) || '').replace(/['’]s$/, '');      // the provider, e.g. "BT", "HESTA", "Bendigo"
      if (!key || key.length < 2 || /^(?:Super|Superannuation|Personal|Pension|Investment|Retirement|Insurance|Life|Product|Financial|Services?|Guide|Target|Market)$/i.test(key)) continue;
      const re = new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      const elsewhere = lines.some((l, j) => body(j) && !pdsSet.has(j) && j > tocEnd && re.test(l));
      if (!elsewhere) { add({ rule: 'pds-list', report: 'SOA narrative', category: 'Product consistency', loc: where(starts[i]), issue: `A PDS is listed for "${key}", but the SOA doesn't otherwise mention this product.`,
        found: short(lines[i].trim(), 90), expected: 'Only PDSs for products in the advice (and every recommended product has one)', severity: 'Moderate Issue', ref: 'Corporations Act s1012A (PDS for recommended products)' }); pdsFlags++; }
    }

    // 14.13 Retirement or pension advice for someone 60 or over, with no Centrelink / Age Pension consideration
    if (clientAge && clientAge.value >= 60 && (has.pension || recSents.some(x => /\bretire/i.test(x.s))) && !/centrelink|age pension|services australia|social security|seniors health card|\bCSHC\b/i.test(text))
      add({ rule: 'centrelink', report: 'SOA narrative', category: 'Missing content', loc: docLoc, issue: 'Retirement or pension advice for a client aged 60 or over, with no Centrelink or Age Pension consideration.',
        found: 'No Centrelink or Age Pension section', expected: 'The effect of the advice on Age Pension or other Centrelink entitlements, or why it does not apply', severity: 'Moderate Issue', ref: 'Corporations Act s961B(2)(b) (relevant circumstances)' });
  }

  /* ---------- 11. Checklist & scope ---------- */
  const replacing = /\b(?:roll(?:ing)?[ \t-]?over|switch(?:ing)?|replac\w+|transferr?\w*)\b/i.test(text) && /\b(?:fund|super|product|platform|wrap|policy)\b/i.test(text);
  const soaItems = [
    ['Scope of advice', /scope of (?:the |this |our )?advice|\bscope\s*:/i, 'RG 175 (scoping advice)'],
    ['Basis of advice and reasons', /basis of (?:the |this |our )?advice|reasons? (?:for|why)|why (?:this|our|we)|appropriate for you/i, 's947B(2)/s947C(2)'],
    ['Fees and remuneration disclosed', /\b(?:fees?|remuneration|commissions?)\b[^\n]{0,80}(?:\$|\bnil\b|\bno\b)/i, 's947B(2)/s947C(2)'],
    ['Conflicts, interests and associations', /conflicts? of interest|associations? (?:or|and) relationships?|interests,? associations/i, 's947B(2)/s947C(2)'],
    ['Best interests duty addressed', /best interests?/i, 's961B'],
    ['Incomplete or inaccurate information warning', /incomplete (?:or|and(?:\/or)?) inaccurate|inaccurate (?:or|and) incomplete/i, 's961H'],
    ['Product replacement costs and benefits', /product replacement|costs? and benefits?|(?:insurance|cover)[^.\n]{0,60}(?:cease|lost|terminat|cancel)|exit fees?/i, 's947D', !replacing],
    ['Providing entity and authorisation', /authori[sz](?:ed|ation)|\bAFSL\b|licensee|ASIC (?:no|number)|representative number/i, 's947B(2)/s947C(2)'],
  ];
  const roaItems = [
    ['Advice provided', /recommend|advice/i, 's946B'],
    ['Reference to the earlier SOA', /(?:previous|prior|original|earlier|last|most recent|initial)[^\n]{0,30}(?:statement of advice|\bSOA\b|advice document)|(?:statement of advice|\bSOA\b)[^\n]{0,40}(?:dated|provided|issued|presented|prepared)/i, 's946B'],
    ['Fees and remuneration disclosed', /\b(?:fees?|remuneration|commissions?)\b[^\n]{0,80}(?:\$|\bnil\b|\bno\b)/i, 's946B'],
    ['Conflicts, interests and associations', /conflicts?|associations? (?:or|and) relationships?|interests,? associations|benefits? (?:we|I|the adviser|your adviser) (?:may )?receive/i, 's946B'],
    ['Product replacement costs and benefits', /product replacement|costs? and benefits?|(?:insurance|cover)[^.\n]{0,60}(?:cease|lost|terminat|cancel)|exit fees?/i, 's947D', !replacing],
  ];
  A.checklist = (A.docType === 'ROA' ? roaItems : soaItems).map(([label, re, ref, na]) => ({ label, ref, status: na ? 'na' : (re.test(text) ? 'ok' : 'missing') }));
  A.scope = [
    ['Portfolio / CALM allocation', groups.length > 0 || !!A.rec, groups.length ? `${groups.length} portfolio${groups.length > 1 ? 's' : ''}` : ''],
    ['Superannuation & contributions', has.super, ''],
    ['Pension / retirement income', has.pension, ''],
    ['Cashflow / retirement projections', has.projections, ''],
    ['Personal insurance', has.insurance, ''],
    ['Fee disclosure', has.fees, A.fees.length ? `${A.fees.length} ongoing fee quote${A.fees.length > 1 ? 's' : ''}` : ''],
    ['Source documents (fact find, request, statements)', !!(F && F.docs.length), F && F.docs.length ? `${F.docs.length} document${F.docs.length > 1 ? 's' : ''}` : ''],
    ['Your practice (not checked as client names)', A.practice.length > 0, A.practice.join(', ')],
  ].map(([label, present, note]) => ({ label, present, note, skipText: /^Source/.test(label) ? 'none uploaded in step 1, reconciliation skipped' : /^Your practice/.test(label) ? 'no adviser or practice names recognised' : 'not in this document, skipped' }));

  seniorChecks({ text, lines, starts, where, add, scan, cellsOf, lineAt, hfStart, pm, F, A, nameTokens, rates, adv0, st });

  // Order: severity, then position
  const rank = { 'Critical Breach': 0, 'Major Issue': 1, 'Moderate Issue': 2, 'Minor Issue': 3, 'Boilerplate': 5 };
  // Rule metadata: confidence, auto-fix mode and document-type scope; licensee pack can retune severity or switch a rule off
  const pack = (st && st.licensee && st.licensee.rules) || {};
  for (let k = findings.length - 1; k >= 0; k--) {
    const f = findings[k], m = ruleMeta(f.rule), o = pack[f.rule] || {};
    if (o.off || (m.docs && A.docType && !m.docs.split(' ').includes(A.docType) && !/^(?:g-|spell|au-spell|dict-spell|ai-)/.test(f.rule))) { findings.splice(k, 1); continue; }
    f.conf = o.conf || m.conf; f.fixMode = m.autofix; if (o.sev) f.severity = o.sev;
    f.legal = m.ref; f.fixAllowed = fixAllowed(f.rule, st);
    if (!fixAllowed(f.rule, st)) f.fixable = false;
  }
  findings.sort((a, b) => (rank[a.severity] - rank[b.severity]) || (CONF_RANK[a.conf] - CONF_RANK[b.conf]) || ((a.loc.line ?? 1e9) - (b.loc.line ?? 1e9)));
  findings.forEach((f, k) => { f.id = k + 1; });
  return A;
}
function clientFromFileName(fn) {
  if (!fn) return null;
  const base = fn.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ');
  const m = /([A-Z][A-Za-z'’-]+),\s*((?:Mr|Mrs|Ms|Dr)\.?\s+)?([A-Z][a-z]+(?:\s*(?:&|and|,)\s*[A-Z][a-z]+)*)/.exec(base);
  if (!m || NAME_STOP.has(m[1].toLowerCase())) return null;
  return m[3].split(/\s*(?:&|\band\b|,)\s*/).filter(Boolean).map(f => `${f} ${m[1]}`);
}
function findClient(text, meta, facts) {
  let m = /^[ \t]*(?:Clients?|Client\(s\)|Client names?|Joint clients|Prepared (?:specifically )?for|Names? of clients?)[ \t]*:[ \t]*(\S.+)$/im.exec(text);
  if (m) return { raw: m[1], index: m.index, source: 'Client line' };
  m = /^[ \t]*(?:Prepared (?:specifically )?for|Clients?|Client\(s\))[ \t]*:?[ \t]*\n(?:[ \t]*\n)?[ \t]*((?:(?:Mr|Mrs|Ms|Dr)\.?\s+)?[A-Z][a-z]+[^\n]{2,80})$/m.exec(text);
  if (m && (nameRuns(m[1]).length || /^(?:(?:Mr|Mrs|Ms|Dr)\.?\s+)?[A-Z][a-z]+(?:\s*(?:&|and)\s*[A-Z][a-z]+)*\s+[A-Z][a-z]+/.test(m[1]))) return { raw: m[1], index: m.index, source: '"Prepared for" block' };
  const greet = /^[ \t]*Dear[ \t]+([A-Z][a-z]+(?:[ \t]*(?:&|and|,)[ \t]*[A-Z][a-z]+)*)/m.exec(text);
  const aliases = greet ? greet[1].split(/\s*(?:&|\band\b|,)\s*/).filter(f => f && !TITLE_RE.test(f) && !/^(?:Sir|Madam|Client|Clients|Member|Members|Investor)$/.test(f)) : [];
  m = /^[ \t]*Prepared (?:specifically )?for[ \t]+(?!:)((?:(?:Mr|Mrs|Ms|Miss|Dr|Mx|Prof)\.?[ \t]+)?[A-Z][^\n]{2,140})$/m.exec(text);
  if (m) {
    // drop entities (trustee companies, SMSFs, trusts): only people are clients
    const people = m[1].split(/\s*(?:&|\band\b)\s*/).map(x => x.trim()).filter(x => x && !/\b(?:Fund|Pty|Ltd|Limited|Trust|Superannuation|SMSF|Super|Company|Trustees?|Family)\b/.test(x));
    const raw = people.join(' & ');
    if (raw && nameRuns(raw.replace(/\b(?:Mr|Mrs|Ms|Miss|Dr|Mx|Prof)\.?\s+/g, '')).length) return { raw, index: m.index, source: '"Prepared for" line', aliases };
  }
  if (facts && facts.persons && facts.persons.length) return { raw: facts.persons.join(' & '), index: null, source: 'fact find', aliases };
  const fn = clientFromFileName(meta && meta.fileName);
  if (fn) return { raw: fn.join(' & '), index: null, source: 'file name' };
  m = /^[ \t]*Dear[ \t]+([A-Z][a-z]+(?:[ \t]*(?:&|and|,)[ \t]*[A-Z][a-z]+)*)/m.exec(text);
  if (m) {
    const firsts = m[1].split(/\s*(?:&|\band\b|,)\s*/).filter(f => f && !TITLE_RE.test(f) && !/^(?:Sir|Madam|Client|Clients|Member|Members|Investor)$/.test(f));
    if (firsts.length) {
      const full = firsts.map(f => { const r = new RegExp(`\\b${f}[ \\t]+((?:Mc|Mac|O['’])?[A-Z][a-z]+)\\b`).exec(text); return r && !NAME_STOP.has(r[1].toLowerCase()) ? `${f} ${r[1]}` : f; });
      return { raw: full.join(' & '), index: m.index, source: 'letter greeting' };
    }
  }
  return null;
}
function sectionShort(s) { const m = /^((?:SECTION|Section|PART|Part|APPENDIX|Appendix|SCHEDULE|Schedule)[ \t]+[\w.]+)/.exec(s); return m ? m[1] : s; }
