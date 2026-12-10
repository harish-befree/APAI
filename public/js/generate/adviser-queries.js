/* APAI | js/generate/adviser-queries.js
 * Owns: Adviser queries: missing facts, conflicts, ambiguities, stale items.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

// ===== v99: Adviser queries (missing facts, conflicts, ambiguities, stale items) =====
const QRY = (() => {
  const PRI = ['Blocks the SOA', 'Needed before ATP', 'Can be assumed'];
  const STAT = ['Open', 'Sent', 'Answered', 'Not needed'];
  const KEY_Q = 'apa:qstate', KEY_R = 'apa:qrules';
  let qs = store.get(KEY_Q) || { items: {}, log: [], adviser: '' };
  let qr = store.get(KEY_R) || { off: {}, pri: {}, custom: [] };
  qs.items = qs.items || {}; qs.log = qs.log || []; qr.off = qr.off || {}; qr.pri = qr.pri || {}; qr.custom = qr.custom || [];
  const saveS = () => store.set(KEY_Q, qs), saveR = () => store.set(KEY_R, qr);
  const SUPER = /super|pension|retire|transition|SMSF|centrelink/i, ROLL = /rollover|consolidat|pension|transition|estate|SMSF/i;
  const A = (re) => ({ re, label: re ? re.source.replace(/\\\//g, '/').replace(/\|/g, ', ').replace(/\\/g, '') : 'every advice' });
  // Rule table. test(c) returns false (nothing missing), true (one query) or an array of subjects (one query each).
  const RULES = [
    { id: 'areas', area: 'Scope', item: 'Strategies requested', pri: 0, when: null, test: c => !c.areas.length, q: 'Which strategies or areas of advice has the adviser asked for? The request names none that the tool could read.', def: 'Cannot be assumed: the scope of advice must be set before the SOA is drafted.', fact: 'Advice requested' },
    { id: 'goals', area: 'Client', item: 'Goals and objectives', pri: 0, when: null, test: c => !c.F.objectives.length, q: 'What are the client\'s goals and objectives for this advice, in the client\'s own words?', def: 'Cannot be assumed: goals drive the basis for advice (s961B).', fact: 'Goal' },
    { id: 'risk', area: 'Client', item: 'Risk profile', pri: 0, when: null, test: c => !c.field('riskProfile'), q: 'What is the client\'s confirmed risk profile, and what date was the questionnaire completed?', def: 'Cannot be assumed: do not issue the SOA until the profile is confirmed.', fact: 'Risk profile' },
    { id: 'dob', area: 'Client', item: 'Date of birth / age', pri: 0, when: null, test: c => !c.field('dob') && !c.field('age'), q: 'What is each client\'s date of birth?', def: 'Cannot be assumed: age sets caps, preservation and eligibility.', fact: 'Date of birth' },
    { id: 'marital', area: 'Client', item: 'Marital status', pri: 1, when: null, test: c => !c.field('marital'), q: 'What is each client\'s marital or relationship status?', def: 'Use the status on the SOA request, if one is stated.', fact: 'Marital status' },
    { id: 'deps', area: 'Client', item: 'Dependants', pri: 1, when: null, test: c => !c.field('dependants'), q: 'Does the client have any dependants (number and ages)?', def: 'Assume none, and say so in the SOA.', fact: 'Dependants' },
    { id: 'occ', area: 'Client', item: 'Occupation and employment', pri: 1, when: null, test: c => !c.field('occupation'), q: 'What is the client\'s occupation and employment status?', def: 'Use the occupation on the SOA request, if one is stated.', fact: 'Occupation' },
    { id: 'income', area: 'Cash flow', item: 'Income', pri: 1, when: null, test: c => !c.field('salary') && !c.F.incomes.length, q: 'What is the client\'s annual income (salary, rental, other)?', def: 'Cannot be assumed if the advice depends on contributions, debt or insurance needs.', fact: 'Salary', upg: A(/insurance|contributions|debt|cash/i) },
    { id: 'exp', area: 'Cash flow', item: 'Expenses', pri: 1, when: /cash flow|retire|pension|debt/i, test: c => c.hasArea(/cash flow|retire|pension|debt/i) && !c.F.expenses.length, q: 'What are the client\'s annual living expenses?', def: 'Use the figure on the SOA request, or flag the budget as an estimate.', fact: 'Living expenses' },
    { id: 'fee', area: 'Fees', item: 'Advice fee and payment method', pri: 1, when: null, test: c => !c.F.amounts || (!c.has(/\b(advice|adviser|ongoing|initial|upfront|ad[- ]valorem|service|implementation) fees?\b/i) && !Object.keys(c.F.amounts || {}).length), q: 'What are the agreed initial and ongoing advice fees, and are they paid from the product or by direct debit? Is the fee consent signed?', def: 'Cannot be assumed: the fee disclosure and consent must match the SOA.', fact: 'Advice fee' },
    { id: 'id', area: 'Client', item: 'Identity verification (VOI)', pri: 1, when: null, test: c => !c.has(/100[- ]point|verification of identity|\bVOI\b|driver'?s? licen[cs]e|passport|medicare card/i), q: 'Has the client\'s identity been verified (100 points / VOI) and is the certified copy on file?', def: 'Hold the ATP until the VOI is on file.', fact: 'Identity verified' },
    { id: 'resid', area: 'Client', item: 'Tax residency', pri: 2, when: null, test: c => !c.has(/resident|citizen|visa/i), q: 'Is the client an Australian tax resident (citizenship or visa status)?', def: 'Assume Australian resident for tax purposes and state it as an assumption.', fact: 'Tax residency' },
    { id: 'retage', area: 'Retirement', item: 'Intended retirement age', pri: 1, when: /retire|transition|pension|rollover|contribution|centrelink/i, test: c => c.hasArea(/retire|transition|pension|rollover|contribution|centrelink/i) && !c.field('retireAge'), q: 'At what age does each client intend to retire (or start the pension)?', def: 'Assume preservation age or Age Pension age, and state it as an assumption.', fact: 'Retirement age', upg: A(/retire|transition|pension/i) },
    { id: 'retinc', area: 'Retirement', item: 'Retirement income need', pri: 1, when: /retire|pension|transition/i, test: c => c.hasArea(/retire|pension|transition/i) && !c.has(/(retirement|desired|target|required|annual)\s+(income|budget)|income\s+(need|required|goal|target)/i) && !c.F.expenses.length, q: 'What annual income does the client need in retirement (after tax, in today\'s dollars)?', def: 'Use the ASFA comfortable standard and label it as a general benchmark.', fact: 'Retirement income need' },
    { id: 'nofund', area: 'Super', item: 'Super / pension accounts held', pri: 0, when: SUPER, test: c => c.hasArea(SUPER) && !c.funds.length, q: 'Which super and pension accounts does the client hold today (fund, member number, balance)?', def: 'Cannot be assumed: the SOA must show the existing position.', fact: 'Super accounts' },
    { id: 'bal', area: 'Super', item: 'Balance of each fund', pri: 0, when: SUPER, test: c => c.hasArea(SUPER) ? c.funds.filter(f => !f.balance).map(f => f.fund) : false, q: s => `What is the current balance of ${s}? (a recent statement is needed)`, def: 'Cannot be assumed.', fact: s => `${s} balance` },
    { id: 'comp', area: 'Super', item: 'Taxable and tax-free components', pri: 1, when: SUPER, test: c => c.hasArea(SUPER) && c.funds.length && !c.has(/tax[- ]?free (component|portion|amount|:)|taxable (component|portion)|untaxed element|taxed element/i) ? c.funds.map(f => f.fund) : false, q: s => `What are the taxable (taxed / untaxed) and tax-free components of ${s}, as at the latest statement?`, def: 'Assume 100% taxable (taxed element), and show the effect on tax in the SOA.', fact: s => `${s} components`, upg: A(ROLL) },
    { id: 'pres', area: 'Super', item: 'Preservation status', pri: 2, when: SUPER, test: c => c.hasArea(SUPER) && c.funds.length && !c.has(/preserv|unrestricted non|restricted non/i), q: 'What is the preservation status of each fund (preserved, restricted non-preserved, unrestricted non-preserved)?', def: 'Assume preserved until a condition of release is met.', fact: 'Preservation status', upg: A(/pension|transition|retire/i) },
    { id: 'memno', area: 'Super', item: 'Member / account numbers', pri: 1, when: SUPER, test: c => c.hasArea(SUPER) && c.funds.length && !c.has(/member (no|number|id)|account (no|number)|\bUSI\b/i), q: 'What is the member or account number for each fund?', def: 'Cannot be assumed: the rollover form needs them.', fact: 'Member numbers' },
    { id: 'bene', area: 'Super', item: 'Death benefit nominations', pri: 1, when: SUPER + '|estate', test: c => c.hasArea(/super|pension|retire|transition|SMSF|estate/i) && !c.has(/beneficiar|nominat|\bBDBN\b|binding death|non[- ]lapsing|reversionary/i), q: 'What death benefit nominations are held in each fund (binding, non-binding, non-lapsing, reversionary), who are the nominees and what percentages? When does each expire?', def: 'Assume none held, and tell the client that a rolled-over fund\'s nomination is lost.', fact: 'Death benefit nominations', upg: A(ROLL) },
    { id: 'fundins', area: 'Super', item: 'Insurance held inside each fund', pri: 0, when: /rollover|consolidat/i, test: c => c.hasArea(/rollover|consolidat/i) && !c.ins.some(i => i.fund) && !c.has(/insurance (held|within|inside|in) (the |this )?(fund|super)|default cover|cover (will|would) (be )?(lost|cease)/i), q: 'Does any fund being closed hold insurance (type, sum insured, premium)? Will the cover be lost, and does the client want to keep it?', def: 'Cannot be assumed: cover lost on rollover is a significant disadvantage to disclose.', fact: 'Insurance inside funds' },
    { id: 'contrib', area: 'Super', item: 'Contribution history and total super balance', pri: 1, when: /contribution|retire|transition|rollover|pension/i, test: c => c.hasArea(/contribution|retire|transition|pension/i) && !c.has(/concessional|contribution cap|carry[- ]forward|total super balance|\bTSB\b/i), q: 'What concessional and non-concessional contributions have been made this year and in the prior five years, and what was the total super balance at 30 June?', def: 'Cannot be assumed: cap space and bring-forward depend on it.', fact: 'Contribution history' },
    { id: 'fees', area: 'Super', item: 'Current fund fees and exit costs', pri: 1, when: /rollover|consolidat/i, test: c => c.hasArea(/rollover|consolidat/i) && !c.has(/exit (fee|cost)|admin(istration)? fee|investment fee|fees? (and|&) costs|buy[- ]sell spread|\bICR\b|indirect cost/i), q: 'What are the current fund\'s administration, investment and exit fees and any buy/sell spread?', def: 'Use the latest PDS fees and note the PDS date.', fact: 'Current fund fees' },
    { id: 'invopt', area: 'Super', item: 'Current investment options', pri: 2, when: /rollover|consolidat|pension|investment/i, test: c => c.hasArea(/rollover|consolidat|pension|investment/i) && !c.has(/investment option|asset allocation|\b(growth|balanced|conservative|high growth|MySuper)\b/i), q: 'Which investment options and allocation does the client hold in each fund today?', def: 'Show as "not provided" and compare on the recommended option only.', fact: 'Current investment options' },
    { id: 'inszero', area: 'Insurance', item: 'Existing cover', pri: 0, when: /insurance/i, test: c => c.hasArea(/insurance/i) && !c.ins.length, q: 'What personal insurance does the client hold today (type, owner, insurer, sum insured, premium)?', def: 'Cannot be assumed: the SOA must show existing cover.', fact: 'Existing insurance' },
    { id: 'inscover', area: 'Insurance', item: 'Cover amounts', pri: 0, when: /insurance/i, test: c => c.ins.filter(i => !i.amount).map(i => i.type + (i.fund ? ' (' + i.fund + ')' : '')), q: s => `What is the sum insured for ${s}?`, def: 'Cannot be assumed.', fact: s => `${s} sum insured` },
    { id: 'insprem', area: 'Insurance', item: 'Premium amount and frequency', pri: 0, when: /insurance/i, test: c => c.hasArea(/insurance/i) && !c.has(/premium/i), q: 'What is the premium for each policy, how often is it paid, and is it stepped or level?', def: 'Cannot be assumed: the replacement comparison needs it.', fact: 'Insurance premiums' },
    { id: 'insown', area: 'Insurance', item: 'Policy owner and structure', pri: 1, when: /insurance/i, test: c => c.hasArea(/insurance/i) && !c.has(/\bowner\b|owned by|policy owner|ownership/i), q: 'Who owns each policy (client, spouse, fund, business) and is it held inside or outside super?', def: 'Assume owned by the client, and state it as an assumption.', fact: 'Policy owner' },
    { id: 'inswait', area: 'Insurance', item: 'Waiting and benefit periods', pri: 1, when: /insurance/i, test: c => c.hasArea(/insurance/i) && !c.has(/waiting period|benefit period/i), q: 'What are the waiting and benefit periods on the income protection cover, and the TPD definition (own / any occupation)?', def: 'Cannot be assumed: they affect the cost and the comparison.', fact: 'Waiting and benefit periods' },
    { id: 'insuw', area: 'Insurance', item: 'Health, smoker status and underwriting', pri: 1, when: /insurance/i, test: c => c.hasArea(/insurance/i) && !c.has(/underwrit|smoker|health (history|declaration)|pre[- ]existing|medical/i), q: 'What are the client\'s smoker status and relevant health history, and is any existing cover loaded or excluded?', def: 'Cannot be assumed: it changes whether replacing cover is safe.', fact: 'Health and smoker status' },
    { id: 'debt', area: 'Debt', item: 'Liabilities', pri: 0, when: /debt/i, test: c => c.hasArea(/debt/i) && !c.F.liabilities.length, q: 'What debts does the client have (lender, balance, rate, repayment, term, security)?', def: 'Cannot be assumed.', fact: 'Liabilities' },
    { id: 'debtrate', area: 'Debt', item: 'Interest rate and term', pri: 1, when: /debt/i, test: c => c.hasArea(/debt/i) && c.F.liabilities.length && !c.has(/interest rate|\d(\.\d+)?\s?% ?p\.?a|fixed rate|variable rate|remaining term|\bterm\b/i), q: 'What are the interest rate, fixed or variable status, and remaining term on each loan?', def: 'Cannot be assumed.', fact: 'Loan rates and terms' },
    { id: 'invcur', area: 'Investment', item: 'Current investments', pri: 0, when: /investment portfolio|investment bond/i, test: c => c.hasArea(/investment portfolio|investment bond/i) && !c.F.assets.length, q: 'What investments does the client hold now (holding, value, cost base, ownership)?', def: 'Cannot be assumed.', fact: 'Current investments' },
    { id: 'cgt', area: 'Investment', item: 'Cost base and CGT position', pri: 1, when: /investment portfolio/i, test: c => c.hasArea(/investment portfolio/i) && !c.has(/cost base|\bCGT\b|capital gain/i), q: 'What is the cost base and unrealised gain for each holding to be sold?', def: 'Show tax on sale as "to be confirmed" and do not estimate.', fact: 'Cost base' },
    { id: 'invexp', area: 'Investment', item: 'Investment experience and time horizon', pri: 2, when: /investment|super rollover/i, test: c => c.hasArea(/investment/i) && !c.has(/investment experience|time horizon|timeframe|investment period/i), q: 'What is the client\'s investment experience and time horizon?', def: 'Use the horizon implied by the retirement age.', fact: 'Investment experience' },
    { id: 'will', area: 'Estate', item: 'Wills and powers of attorney', pri: 1, when: /estate/i, test: c => c.hasArea(/estate/i) && !c.has(/\bwill\b|power of attorney|\bEPOA\b|testament/i), q: 'Does the client have a current will and enduring power of attorney, and where are they held?', def: 'Assume none, and recommend a legal referral.', fact: 'Wills and POA' },
    { id: 'home', area: 'Centrelink', item: 'Home ownership and assessable assets', pri: 0, when: /centrelink/i, test: c => c.hasArea(/centrelink/i) && !c.has(/home ?owner|principal (place of )?residence|own(s|ed)? (their|the|a) home|\brent(s|ing)?\b/i), q: 'Is the client a homeowner or renter, and what are their assessable assets and income (including deemed income)?', def: 'Cannot be assumed: the assets test depends on it.', fact: 'Home ownership' },
    { id: 'clpay', area: 'Centrelink', item: 'Current Centrelink / DVA payments', pri: 1, when: /centrelink/i, test: c => c.hasArea(/centrelink/i) && !c.has(/age pension|deeming|assets test|income test|\bDVA\b|concession card/i), q: 'Does the client receive any Centrelink or DVA payment or hold a concession card today?', def: 'Assume none, and state it as an assumption.', fact: 'Centrelink status' },
    { id: 'smsf', area: 'SMSF', item: 'Trustee structure and deed', pri: 0, when: /SMSF/i, test: c => c.hasArea(/SMSF/i) && !c.has(/corporate trustee|individual trustee|trust deed|\bABN\b|\bdeed\b/i), q: 'What is the trustee structure (individual or corporate), who are the members, and is the trust deed current?', def: 'Cannot be assumed.', fact: 'SMSF trustee structure' },
    { id: 'smsfaud', area: 'SMSF', item: 'Audit and annual return status', pri: 1, when: /SMSF/i, test: c => c.hasArea(/SMSF/i) && !c.has(/auditor|audit report|annual return|financial statements/i), q: 'Are the SMSF\'s audit and annual return up to date?', def: 'Assume up to date, and state it as an assumption.', fact: 'SMSF compliance' },
    { id: 'aged', area: 'Aged care', item: 'Aged care assessment', pri: 0, when: /aged care/i, test: c => c.hasArea(/aged care/i) && !c.has(/\bACAT\b|\bACAS\b|\bRAD\b|\bDAP\b|aged care assessment/i), q: 'Has an aged care assessment been completed, and is a RAD or DAP being considered?', def: 'Cannot be assumed.', fact: 'Aged care assessment' },
  ];
  const ctx = () => {
    const F = state.F || { areas: [], funds: [], insurance: [], liabilities: [], incomes: [], expenses: [], assets: [], objectives: [], fields: [], warnings: [], pendingInvalid: [], advisers: [], persons: [] };
    const srcs = state.sources || [], text = srcs.map(d => d.text || '').join('\n');
    const areas = (F.areas || []).map(a => a.area || a);
    return { F, text, areas, funds: F.funds || [], ins: F.insurance || [], srcs,
      hasArea: re => areas.some(a => re.test(a)), has: re => re.test(text), field: k => (F.fields || []).find(f => f.key === k && !f.invalid),
      docNames: () => { const n = srcs.map(d => d.name); return n.length ? (n.length > 3 ? n.slice(0, 3).join(', ') + ` and ${n.length - 3} more` : n.join(', ')) : 'no documents'; } };
  };
  const eff = r => (qr.pri[r.id] !== undefined ? qr.pri[r.id] : r.pri);
  function build() {
    const c = ctx(), out = [], add = o => out.push(o);
    if (!state.sources.length) return out;
    RULES.forEach(r => {
      if (qr.off[r.id]) return;
      let res; try { res = r.test(c); } catch (e) { res = false; }
      if (!res) return;
      const subs = Array.isArray(res) ? res : [null];
      subs.forEach(s => {
        let pri = eff(r); if (r.upg && qr.pri[r.id] === undefined && r.upg.re.test(c.areas.join(' '))) pri = Math.min(pri, 0);
        add({ key: r.id + (s ? '|' + s : ''), rule: r.id, kind: 'Missing', area: r.area, item: r.item + (s ? ' · ' + s : ''), q: typeof r.q === 'function' ? r.q(s) : r.q, pri, src: `Not found in ${c.docNames()}`, quote: '', def: r.def, fact: typeof r.fact === 'function' ? r.fact(s) : r.fact });
      });
    });
    (qr.custom || []).forEach(x => { if (x.off) return; let hit = false; try { hit = new RegExp(x.kw, 'i').test(c.text); } catch (e) { hit = true; } if (!hit) add({ key: 'custom|' + x.id, rule: 'custom', kind: 'Missing', area: x.area || 'Other', item: x.item, q: x.q || `Please confirm: ${x.item}`, pri: x.pri === undefined ? 1 : x.pri, src: `Not found in ${c.docNames()} (looked for: ${x.kw})`, quote: '', def: x.def || 'Cannot be assumed.', fact: x.item }); });
    (c.F.fields || []).forEach(f => { if (f.conflicts && f.conflicts.length) add({ key: `conf|${f.key}|${f.person || ''}`, rule: 'conflict', kind: 'Conflict', area: 'Client', item: `${f.label}${f.person ? ' · ' + f.person : ''}`, q: `The documents disagree on ${f.label.toLowerCase()}${f.person ? ' for ' + f.person : ''}. Which is correct?`, pri: 0, src: `${f.src && f.src.doc}: "${f.display}"`, quote: f.conflicts.map(o => `${o.src && o.src.doc}: "${o.display}"`).join(' · '), def: `Use "${f.display}" (the first document read) only if the adviser confirms it.`, fact: f.label }); });
    (c.F.pendingInvalid || []).forEach(f => add({ key: `inv|${f.editKey}`, rule: 'invalid', kind: 'Ambiguity', area: 'Client', item: f.label + (f.person ? ' · ' + f.person : ''), q: `The value for ${f.label.toLowerCase()} could not be read ("${f.display}"). What is the correct value?`, pri: 1, src: `${(f.src && f.src.doc) || 'Added by you'}`, quote: String(f.display || ''), def: 'Cannot be assumed.', fact: f.label }));
    (c.F.warnings || []).forEach((w, i) => { if (w.kind === 'us-date') add({ key: `usd|${w.text}`, rule: 'usdate', kind: 'Ambiguity', area: 'Client', item: 'Date written month-first', q: `A date in ${w.src && w.src.doc} reads ${w.text}${w.person ? ' for ' + w.person : ''}. Is it day-first or month-first?`, pri: 1, src: `${w.src && w.src.doc}`, quote: w.text, def: 'Confirm against the ID before use.', fact: 'Date' }); else if (w.kind === 'other-name') add({ key: `oth|${(w.names || []).join('+')}`, rule: 'othername', kind: 'Conflict', area: 'Client', item: 'Other people named in the documents', q: `${w.src && w.src.doc} names ${(w.names || []).join(', ')}, who are not this client. Was the document reused from another file, and are they related parties?`, pri: 0, src: `${w.src && w.src.doc}`, quote: (w.names || []).join(', '), def: 'Cannot be assumed: facts may belong to another person.', fact: 'Related parties' }); });
    try { const P = GEN.state.plan; ((P && P.scopeConflicts) || []).forEach((t, i) => add({ key: `scope|${i}|${String(t).slice(0, 40)}`, rule: 'scope', kind: 'Conflict', area: 'Scope', item: 'Request contradicts itself', q: String(t), pri: 0, src: 'SOA request', quote: '', def: 'Cannot be assumed.', fact: 'Scope' })); } catch (e) { /* no plan yet */ }
    srcOld(c).forEach(o => add(o));
    return out;
  }
  function srcOld(c) {
    const out = [], now = Date.now();
    c.srcs.forEach(d => { if ((d.meta && d.meta.qry) || !/factfind|risk/.test(d.type || '')) return; const m = /(?:date|dated|completed|signed)[^\n\d]{0,25}(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/i.exec(d.text || ''); if (!m) return; const t = new Date(+m[3], +m[2] - 1, +m[1]).getTime(); if (t && now - t > 365 * 864e5) out.push({ key: `stale|${d.id}`, rule: 'stale', kind: 'Stale', area: 'Client', item: `${d.name} is over 12 months old`, q: `${d.name} is dated ${m[1]}/${m[2]}/${m[3]}. Has anything changed (circumstances, income, goals, risk profile)?`, pri: 1, src: d.name, quote: m[0], def: 'Ask the client to reconfirm before the ATP.', fact: 'Update' }); });
    return out;
  }
  // merge fired items with saved ones (so answered queries stay listed after the facts are in)
  function list() {
    const fired = build(), seen = new Set(), out = [];
    fired.forEach((f, ix) => { seen.add(f.key); const s = qs.items[f.key] || {}; out.push({ ...f, ...s, fired: true, snap: undefined, ord: ix }); });
    Object.keys(qs.items).forEach(k => { if (seen.has(k)) return; const s = qs.items[k]; if (s.snap && (s.status && s.status !== 'Open' || s.answer)) out.push({ ...s.snap, ...s, key: k, fired: false, ord: 1e6 + (s.order || 0) }); });
    out.sort((a, b) => a.pri - b.pri || a.ord - b.ord);
    out.forEach((o, i) => { o.no = i + 1; o.status = o.status || 'Open'; });
    return out;
  }
  const daysSince = t => t ? Math.floor((Date.now() - t) / 864e5) : 0;
  const chase = o => o.status === 'Sent' && daysSince(o.sentAt) >= 2;
  const open = o => o.status === 'Open' || o.status === 'Sent';
  function counts(L) { L = L || list(); return { blocks: L.filter(o => o.pri === 0 && open(o)).length, atp: L.filter(o => o.pri === 1 && open(o)).length, assume: L.filter(o => o.pri === 2 && open(o)).length, answered: L.filter(o => o.status === 'Answered').length, chase: L.filter(chase).length, total: L.length, open: L.filter(open).length }; }
  function patch(key, o, ch) {
    const cur = qs.items[key] || {}, base = list().find(x => x.key === key);
    const next = { ...cur, ...ch };
    if (base) next.snap = { kind: base.kind, area: base.area, item: base.item, q: base.q, pri: base.pri, src: base.src, quote: base.quote, def: base.def, fact: base.fact };
    next.order = next.order || Object.keys(qs.items).length + 1;
    qs.items[key] = next; saveS();
  }
  const fmtD = t => t ? new Date(t).toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
  const client = () => { const F = state.F; return F && F.persons && F.persons.length ? F.persons.join(' & ') : 'Client'; };
  const advName = () => qs.adviser || (state.F && state.F.advisers && state.F.advisers[0]) || '';
  function asText(L) {
    const lines = [`ADVISER QUERIES · ${client()} · ${fmtD(Date.now())}`, `Adviser: ${advName() || '(not named)'}`, ''];
    L.filter(open).forEach(o => { lines.push(`${o.no}. [${PRI[o.pri]}] ${o.area}: ${o.q}`, `   Source: ${o.src}${o.quote ? ' — ' + o.quote : ''}`, `   If no answer: ${o.def}`, `   Answer: `, ''); });
    return lines.join('\n');
  }
  function printSheet(L) {
    const rows = L.filter(open);
    let el = document.getElementById('qPrint'); if (!el) { el = document.createElement('div'); el.id = 'qPrint'; document.body.appendChild(el); }
    el.innerHTML = `<h1>Queries for the adviser</h1><p>${esc(client())} · Prepared ${esc(fmtD(Date.now()))} · Adviser: ${esc(advName() || '—')}</p>
      <table><thead><tr><th>No.</th><th>Priority</th><th>Area</th><th>Query and source</th><th>If no answer</th><th>Adviser's answer</th></tr></thead><tbody>
      ${rows.map(o => `<tr><td>${o.no}</td><td>${esc(PRI[o.pri])}</td><td>${esc(o.area)}</td><td><b>${esc(o.q)}</b><br><small>${esc(o.src)}${o.quote ? ' — ' + esc(o.quote) : ''}</small></td><td>${esc(o.def)}</td><td class="ans"></td></tr>`).join('')}</tbody></table>
      <p>Please reply with the answers and any updated documents. Answers will be recorded as adviser-confirmed.</p>`;
    document.body.classList.add('printing-q'); const done = () => { document.body.classList.remove('printing-q'); window.removeEventListener('afterprint', done); }; window.addEventListener('afterprint', done); setTimeout(() => window.print(), 50);
  }
  function record() {
    const L = list(), by = advName() || 'adviser', at = Date.now(), ans = L.filter(o => o.status === 'Answered' && (o.answer || '').trim());
    if (!ans.length) return 0;
    let changed = 0;
    const asm = o => /^Assumed:/.test(o.answer.trim());
    ans.forEach(o => { const prev = (qs.items[o.key] || {}).recorded; if (prev === o.answer.trim()) return; qs.log.unshift({ no: o.no, field: o.fact || o.item, old: prev || (o.quote ? o.quote : 'Not in the source documents'), neu: o.answer.trim(), by: asm(o) ? by + ' (assumption)' : by, at, key: o.key }); qs.items[o.key].recorded = o.answer.trim(); changed++; });
    const body = [`ADVISER RESPONSES AND AGREED ASSUMPTIONS`, `Confirmed by: ${by}`, `Recorded: ${fmtD(at)}`, '', ...ans.map(o => `${o.fact || o.item}: ${o.answer.trim().replace(/^Assumed:\s*/, '')}   (${asm(o) ? 'assumption, not confirmed by the adviser' : 'adviser-confirmed'}; query ${o.no}: ${o.q})`)].join('\n');
    const idx = state.sources.findIndex(d => d.meta && d.meta.qry);
    if (idx >= 0) state.sources.splice(idx, 1);
    addSource(`Adviser responses ${new Date(at).toISOString().slice(0, 10)}.txt`, body, { qry: true }, `Adviser-confirmed and agreed assumptions · ${ans.length} answer${ans.length === 1 ? '' : 's'} · ${by}`);
    const d = state.sources[state.sources.length - 1]; d.type = 'other'; d.typeLocked = true;
    saveS(); try { runAudit(); } catch (e) { try { computeFacts(); render(); } catch (e2) { /* ignore */ } }
    return changed;
  }
  const tag = o => `<span class="pill ${['crit', 'major', 'minor'][o.pri]}">${esc(PRI[o.pri])}</span>`;
  const kindTag = o => `<span class="qk">${esc(o.kind)}</span>`;
  function render() {
    const root = document.getElementById('qBody'); if (!root) return;
    const L = list(), c = counts(L);
    if (!state.sources.length) { root.innerHTML = `<p class="note">Add the source documents first. The tool then lists what is missing, what disagrees and what looks out of date, as questions for the adviser.</p>`; return; }
    const warnRules = RULES.filter(r => !r.when || true);
    root.innerHTML = `
    <div class="qtally"><div class="t0"><b>${c.blocks}</b><span>Block the SOA</span></div><div class="t1"><b>${c.atp}</b><span>Needed before ATP</span></div><div class="t2"><b>${c.assume}</b><span>Can be assumed</span></div><div class="t3"><b>${c.answered}</b><span>Answered</span></div><div class="t4${c.chase ? ' hot' : ''}"><b>${c.chase}</b><span>Chase (2+ days)</span></div></div>
    <div class="qbar"><label class="f qadv">Adviser answering<input type="text" id="qAdv" value="${esc(qs.adviser || '')}" placeholder="${esc((state.F && state.F.advisers && state.F.advisers[0]) || 'Adviser name')}"></label>
      <div class="qbtns"><button class="btn" id="qSendAll" ${c.open ? '' : 'disabled'}>Mark all as sent</button><button class="btn" id="qCopy" ${c.open ? '' : 'disabled'}>Copy as text</button><button class="btn" id="qPrintBtn" ${c.open ? '' : 'disabled'}><svg class="ico" aria-hidden="true"><use href="#i-printer"/></svg> Print list</button><button class="btn primary" id="qRec" ${c.answered ? '' : 'disabled'}>Record answers into the source documents</button></div></div>
    ${c.blocks ? `<div class="qbanner"><svg class="ico" aria-hidden="true"><use href="#i-lock"/></svg><span><b>The next step is locked.</b> ${c.blocks} quer${c.blocks === 1 ? 'y blocks' : 'ies block'} the SOA. Mark each one Answered or Not needed to continue.</span><button class="btn" id="qBypass">Continue without answers</button></div>` : ''}
    ${L.length ? `<div class="scroll"><table class="qtab"><thead><tr><th style="width:44px">No.</th><th style="width:132px">Priority</th><th>Query, source and evidence</th><th style="width:22%">If the adviser cannot answer</th><th style="width:26%">Status and answer</th></tr></thead><tbody>
    ${L.map(o => `<tr class="qrow${o.status === 'Answered' || o.status === 'Not needed' ? ' qdone' : ''}" data-q="${esc(o.key)}"><td>${o.no}</td><td>${tag(o)}<br>${kindTag(o)}</td>
      <td><b>${esc(o.area)}</b> · ${esc(o.item)}<p class="qq">${esc(o.q)}</p><small>Source: ${esc(o.src)}${o.quote ? ' — <i>' + esc(o.quote) + '</i>' : ''}</small></td>
      <td><span class="qdef">${esc(o.def)}</span>${o.fired ? '' : '<br><small>No longer detected as missing</small>'}</td>
      <td><div class="qst"><select data-qstat aria-label="Status for query ${o.no}">${STAT.map(s => `<option${s === o.status ? ' selected' : ''}>${s}</option>`).join('')}</select>${chase(o) ? `<span class="pill major">Chase · sent ${daysSince(o.sentAt)} days ago</span>` : o.status === 'Sent' ? `<small>Sent ${esc(fmtD(o.sentAt))}</small>` : ''}</div>
        <input type="text" data-qans value="${esc(o.answer || '')}" placeholder="Adviser's answer" aria-label="Answer for query ${o.no}"><button class="linkbtn" data-qdef>Use the suggested default</button>${o.recorded ? '<br><small class="qok">Recorded as adviser-confirmed</small>' : ''}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="note">Nothing is missing for the strategies requested. Nothing needs to go to the adviser.</p>'}
    <div class="card qcard"><div class="card-h"><h3>Next steps</h3></div><ol class="qsteps"><li>Print or copy the list and send it to the adviser, then mark the queries as sent.</li><li>Chase anything still unanswered after 2 days. The tally above flags it.</li><li>Enter each answer here, set the status to Answered, then record the answers. They become an adviser-confirmed source document, and the facts, audit and Generate pages use them.</li><li>Check the changes log below, then continue to ${state.settings && 0 ? '' : 'Generate or Audit'}.</li></ol></div>
    <div class="card qcard"><div class="card-h"><h3>Changes log</h3><small>Every adviser-supplied fact, with the old value, the new value and who confirmed it</small></div>
      ${qs.log.length ? `<div class="scroll"><table class="qtab"><thead><tr><th>When</th><th>Query</th><th>Fact</th><th>Old value</th><th>New value</th><th>Confirmed by</th></tr></thead><tbody>${qs.log.map(l => `<tr><td>${esc(fmtD(l.at))}</td><td>${l.no}</td><td>${esc(l.field)}</td><td>${esc(l.old)}</td><td>${esc(l.neu)}</td><td>${esc(l.by)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note" style="padding:0 16px 12px">Nothing recorded yet.</p>'}</div>
    <details class="card qcard" id="qRules"><summary class="card-h"><h3>Required-items rules</h3><small>${RULES.length} built-in checks · switch them off or change the priority · add your own</small></summary>
      <div class="scroll"><table class="qtab"><thead><tr><th style="width:56px">On</th><th>Area</th><th>Item</th><th style="width:170px">Priority</th><th>Applies when the request includes</th></tr></thead><tbody>
      ${RULES.map(r => `<tr data-rule="${r.id}"><td><input type="checkbox" data-rule-on ${qr.off[r.id] ? '' : 'checked'} aria-label="Use the rule ${esc(r.item)}"></td><td>${esc(r.area)}</td><td>${esc(r.item)}</td><td><select data-rule-pri aria-label="Priority for ${esc(r.item)}">${PRI.map((p, i) => `<option value="${i}"${i === eff(r) ? ' selected' : ''}>${p}</option>`).join('')}</select></td><td>${r.when ? esc((r.when.source || r.when).replace(/\\/g, '').replace(/\|/g, ', ')) : 'Every request'}</td></tr>`).join('')}
      ${qr.custom.map(x => `<tr data-custom="${esc(x.id)}"><td><input type="checkbox" data-c-on ${x.off ? '' : 'checked'} aria-label="Use your item ${esc(x.item)}"></td><td>${esc(x.area || 'Other')}</td><td>${esc(x.item)} <small>(yours · looks for: ${esc(x.kw)})</small></td><td>${PRI[x.pri === undefined ? 1 : x.pri]}</td><td><button class="linkbtn" data-c-del>Remove</button></td></tr>`).join('')}
      </tbody></table></div>
      <div class="qadd"><label class="f">Your item<input type="text" id="qcItem" placeholder="e.g. Existing pension drawdown amount"></label><label class="f">Word(s) to look for<input type="text" id="qcKw" placeholder="e.g. drawdown|minimum pension"></label><label class="f">Priority<select id="qcPri">${PRI.map((p, i) => `<option value="${i}"${i === 1 ? ' selected' : ''}>${p}</option>`).join('')}</select></label><button class="btn" id="qcAdd">Add item</button></div></details>`;
  }
  function genBanner() {
    const w = document.getElementById('genWin'); if (!w) return;
    const old = w.querySelector('.qbanner'); if (old) old.remove();
    const c = counts(); if (!state.sources.length || !c.blocks) return;
    const b = document.createElement('div'); b.className = 'qbanner'; b.innerHTML = `<svg class="ico" aria-hidden="true"><use href="#i-ask"/></svg><span><b>${c.blocks} adviser quer${c.blocks === 1 ? 'y still blocks' : 'ies still block'} the SOA.</b> You can keep drafting, but those facts must be confirmed before the SOA is issued.</span><a class="btn" href="#queries">Open the queries</a>`;
    w.insertBefore(b, w.firstChild);
  }
  function rail() {
    const c = counts(), t = !state.sources.length ? 'missing facts, conflicts' : c.total ? `${c.open} open${c.blocks ? ` · ${c.blocks} block` : ''}${c.chase ? ` · ${c.chase} chase` : ''}` : 'nothing to ask';
    document.querySelectorAll('[data-qsmall]').forEach(e => { e.textContent = t; });
    try { const nb = document.getElementById('nextBtn'); if (nb && V70.current === 'queries') { nb.disabled = !V70.canLeave('queries'); nb.title = nb.disabled ? 'Answer the queries that block the SOA, or use Continue without answers' : ''; } } catch (e) { /* shell not ready */ }
    document.querySelectorAll('.rail .mod[data-page="queries"]').forEach(m => { m.classList.remove('warn', 'crit', 'done'); m.classList.toggle('locked', !state.sources.length || !GATE.g.has('sources')); if (state.sources.length) m.classList.add(c.blocks ? 'crit' : c.open ? 'warn' : 'done'); });
  }
  const bind = () => {
    const root = document.getElementById('queriesWin'); if (!root) return;
    root.addEventListener('change', e => {
      const t = e.target, tr = t.closest('tr[data-q]');
      if (t.id === 'qAdv') { qs.adviser = t.value.trim(); saveS(); return; }
      if (tr && t.matches('[data-qstat]')) { const k = tr.dataset.q, ch = { status: t.value }; if (t.value === 'Sent' && !(qs.items[k] || {}).sentAt) ch.sentAt = Date.now(); if (t.value === 'Open') ch.sentAt = null; patch(k, null, ch); render(); rail(); return; }
      if (tr && t.matches('[data-qans]')) { const k = tr.dataset.q, v = t.value.trim(), ch = { answer: v }; if (v && ((qs.items[k] || {}).status || 'Open') !== 'Answered') { ch.status = 'Answered'; ch.answeredAt = Date.now(); } patch(k, null, ch); render(); rail(); return; }
      if (t.matches('[data-rule-on]')) { const id = t.closest('tr').dataset.rule; if (t.checked) delete qr.off[id]; else qr.off[id] = true; saveR(); render(); rail(); const d = document.getElementById('qRules'); if (d) d.open = true; return; }
      if (t.matches('[data-rule-pri]')) { const id = t.closest('tr').dataset.rule; qr.pri[id] = +t.value; saveR(); render(); rail(); const d = document.getElementById('qRules'); if (d) d.open = true; return; }
      if (t.matches('[data-c-on]')) { const x = qr.custom.find(z => z.id === t.closest('tr').dataset.custom); if (x) { x.off = !t.checked; saveR(); render(); rail(); const d = document.getElementById('qRules'); if (d) d.open = true; } }
    });
    root.addEventListener('click', e => {
      const t = e.target.closest('button'); if (!t) return;
      const tr = t.closest('tr[data-q]');
      if (t.id === 'qSendAll') { list().filter(o => o.status === 'Open').forEach(o => patch(o.key, null, { status: 'Sent', sentAt: Date.now() })); render(); rail(); return; }
      if (t.id === 'qCopy') { const txt = asText(list()); const done = () => TOAST.saved('List copied'); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, done); else { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (x) { /* ignore */ } ta.remove(); done(); } return; }
      if (t.id === 'qBypass') { const bl = list().filter(o => o.pri === 0 && open(o)); if (!bl.length) return; if (!confirm(`${bl.length} quer${bl.length === 1 ? 'y that blocks' : 'ies that block'} the SOA ${bl.length === 1 ? 'is' : 'are'} still open. Continue to Instructions anyway? This is recorded in the changes log.`)) return; const by = advName() || 'paraplanner', at = Date.now(); bl.forEach(o => qs.log.unshift({ no: o.no, field: o.fact || o.item, old: 'Open (blocks the SOA)', neu: 'Bypassed, not answered', by, at, key: o.key })); saveS(); GATE.add(GATE.g, 'queries'); if (GEN.setStep('intake')) V70.go('generate'); return; }
      if (t.id === 'qPrintBtn') { printSheet(list()); return; }
      if (t.id === 'qRec') { const n = record(); TOAST.saved(n ? `${n} answer${n === 1 ? '' : 's'} recorded as adviser-confirmed` : 'Nothing new to record'); render(); rail(); return; }
      if (tr && t.matches('[data-qdef]')) { const o = list().find(x => x.key === tr.dataset.q); if (o) { patch(o.key, null, { answer: o.def.indexOf('Cannot be assumed') === 0 ? '' : 'Assumed: ' + o.def, status: o.def.indexOf('Cannot be assumed') === 0 ? 'Open' : 'Answered', answeredAt: Date.now() }); render(); rail(); } return; }
      if (t.id === 'qcAdd') { const item = $('#qcItem').value.trim(), kw = $('#qcKw').value.trim(); if (!item || !kw) return; try { new RegExp(kw, 'i'); } catch (x) { TOAST.saved('That word list is not valid'); return; } qr.custom.push({ id: 'c' + Date.now(), item, kw, pri: +$('#qcPri').value, area: 'Other' }); saveR(); render(); rail(); const d = document.getElementById('qRules'); if (d) d.open = true; return; }
      if (t.matches('[data-c-del]')) { qr.custom = qr.custom.filter(z => z.id !== t.closest('tr').dataset.custom); saveR(); render(); rail(); const d = document.getElementById('qRules'); if (d) d.open = true; }
    });
  };
  const enter = () => { render(); rail(); };
  let bound = false; const bindOnce = () => { if (!bound && document.getElementById('queriesWin')) { bound = true; bind(); } };
  document.addEventListener('DOMContentLoaded', bindOnce); bindOnce();
  return { render, rail, enter, list, counts, genBanner, record, RULES, qs: () => qs, qr: () => qr };
})();

const ALTUI = (() => {
  let list = null;
  const cur = () => list || (list = altLoad());
  function render() {
    const el = $('#altBody'); if (!el) return; const L = list = altLoad(); const sm = document.getElementById('altSum'); if (sm) sm.textContent = `Alternative products (${L.length}): click to show or hide`;
    el.innerHTML = `<p class="note">${esc(ALT_NOTE)}</p>
      <div class="scroll"><table class="facts"><thead><tr><th style="min-width:150px">Product</th><th style="min-width:140px">Type</th><th style="min-width:220px">Features</th><th style="min-width:220px">Benefits</th><th></th></tr></thead><tbody>
      ${L.map((x, i) => `<tr><td><input type="text" data-altp="${i}" data-k="name" value="${esc(x.name)}" aria-label="Product name"></td><td><input type="text" data-altp="${i}" data-k="kind" value="${esc(x.kind || '')}" aria-label="Product type"></td><td><textarea data-altp="${i}" data-k="features" rows="2" aria-label="Features">${esc(x.features || '')}</textarea></td><td><textarea data-altp="${i}" data-k="benefits" rows="2" aria-label="Benefits">${esc(x.benefits || '')}</textarea></td><td><button class="xbtn" data-altdel="${i}">Remove</button></td></tr>`).join('')}
      </tbody></table></div>
      <div class="actions" style="margin-top:8px"><button class="btn" data-altadd="1">Add a product</button><button class="btn utility" data-altreset="1">Reset to the built-in list</button><span class="live" id="altMsg"></span></div>`;
  }
  const host = document.getElementById('altBody');
  if (host) {
    host.addEventListener('input', e => { const t = e.target; if (t.dataset.altp === undefined) return; const x = cur()[+t.dataset.altp]; if (x) { x[t.dataset.k] = t.value; altSave(list); } });
    host.addEventListener('click', e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.altdel !== undefined) { cur().splice(+t.dataset.altdel, 1); altSave(list); render(); }
      else if (t.dataset.altadd) { cur().push({ name: 'New product', kind: '', features: '', benefits: '' }); altSave(list); render(); }
      else if (t.dataset.altreset) { if (!confirm('Replace your list with the built-in list? Your edits to the list are lost.')) return; list = ALT_DEFAULTS.map(x => ({ ...x })); altSave(list); render(); }
    });
  }
  return { render };
})();

const TPLUI = (() => {
  let pending = null, msg = '';
  const roleSel = (i, v) => `<select data-tplrole="${i}" aria-label="Used for">${TPL_ROLES.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const fieldsHtml = sc => sc.fields.length ? sc.fields.map(f => { const t = tplFieldTarget(f); return `<span class="tag" title="${t ? 'Filled with the ' + esc(t) : 'No matching data: it will show as [TBC]'}">${esc(f)} → ${t ? esc(t) : '[TBC]'}</span>`; }).join(' ') : '<small>none</small>';
  const mapTable = v => `<div class="scroll"><table class="facts tplmap"><thead><tr><th>Heading in your template</th><th>Used for</th><th>Fixed wording kept</th><th>Fields found</th><th>Tables</th></tr></thead><tbody>${v.sections.map((sc, i) => `<tr><td><b>${esc(sc.title)}</b>${sc.level ? `<small>heading level ${sc.level}</small>` : ''}</td><td>${roleSel(i, sc.role)}</td><td>${sc.fixed.length ? `${sc.fixed.length} paragraph${sc.fixed.length === 1 ? '' : 's'}` : '<small>none</small>'}</td><td>${fieldsHtml(sc)}</td><td>${sc.tables.length ? sc.tables.map(t => `<small>${esc(t.join(' | '))}</small>`).join('<br>') : '<small>none</small>'}</td></tr>`).join('')}</tbody></table></div>`;
  const meta = v => `<div class="tplmeta"><span class="tag">${v.sections.length} heading${v.sections.length === 1 ? '' : 's'}</span><span class="tag">${v.fields.length} field${v.fields.length === 1 ? '' : 's'}</span><span class="tag">Font ${esc(v.styles.font)} ${esc(v.styles.size)} pt</span><span class="tag"><span class="swatch" style="background:#${esc(v.accent)}"></span>Accent #${esc(v.accent)}</span><span class="tag">${v.redacted} paragraph${v.redacted === 1 ? '' : 's'} with client details left out</span>${v.headerFooter ? `<span class="tag" title="${esc(v.headerFooter)}">Header / footer kept</span>` : ''}</div>`;
  function render() {
    const el = $('#tplBody'); if (!el) return; const saved = TPL.get(), v = pending || saved;
    const intro = `<p class="note">One template only. APAI reads its headings, order, tables, fields, fixed wording, fonts and styles. <b>Client names, amounts, dates, addresses and identifiers in the file are never kept</b>, so a completed SOA works as well as a blank one. Generated SOAs are then built inside this file's own styles, header and footer.</p>`;
    const pick = label => `<label class="btn${v ? ' utility' : ' primary'}" for="tplFile">${label}</label><input type="file" id="tplFile" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" class="hidden">`;
    if (!v) { el.innerHTML = intro + `<div class="actions" style="margin-top:8px">${pick('Choose a Word template (.docx)')}<span class="live">${esc(msg)}</span></div>`; return; }
    if (pending) { el.innerHTML = intro + `<div class="callout know" style="margin:10px 0"><b class="h">Check what was read</b><p>Name the template, check what each heading is used for, then save${saved ? '. Saving replaces “' + esc(saved.name) + '”' : ''}.</p></div>
      <label class="f">Template name<input type="text" id="tplName" value="${esc(pending.name)}" placeholder="e.g. Practice SOA template"></label>${meta(pending)}${mapTable(pending)}
      <div class="actions" style="margin-top:10px"><button class="btn primary" data-tpl="save">Save template</button><button class="btn" data-tpl="cancel">Cancel</button>${pick('Choose a different file')}<span class="live">${esc(msg)}</span></div>`; return; }
    const miss = TPL.missing(saved);
    el.innerHTML = intro + `<div class="actions" style="justify-content:space-between;margin-top:10px"><div><b>${esc(saved.name)}</b> <small class="note">${esc(saved.fileName || '')} · learned ${esc(new Date(saved.learnedAt).toLocaleDateString('en-AU'))}</small></div>
      <label class="live"><input type="checkbox" data-tpl="enabled" ${saved.enabled !== false ? 'checked' : ''}> Use this template for generated SOAs</label></div>${meta(saved)}${mapTable(saved)}
      ${miss.length ? `<p class="note">Not in your template, so added at the end of each SOA and marked [TBC]: ${miss.map(r => esc((TPL_ROLES.find(x => x[0] === r) || [, r])[1])).join(', ')}. Change a heading's "Used for" above to place one.</p>` : '<p class="note">Your template covers every section RG 175 expects.</p>'}
      <div class="actions" style="margin-top:10px"><input type="text" id="tplRename" value="${esc(saved.name)}" aria-label="Template name" style="max-width:260px"><button class="btn utility" data-tpl="rename">Rename</button>${pick('Replace template')}<button class="btn" data-tpl="delete">Delete template</button><span class="live">${esc(msg)}</span></div>`;
  }
  async function pickFile(file) {
    if (!file) return; msg = '';
    if (!/\.docx$/i.test(file.name)) { msg = 'Choose a Word .docx file.'; render(); return; }
    try { msg = 'Reading…'; render(); pending = await TPL.learn(await file.arrayBuffer(), file.name); msg = ''; if (!pending.sections.length) { pending = null; msg = 'No headings or text were found in that file.'; } }
    catch (e) { pending = null; msg = `Could not read the template: ${e.message}`; }
    render();
  }
  const root = () => $('#tplBody');
  document.addEventListener('change', e => {
    const t = e.target; if (!t.closest || !t.closest('#tplBody')) return;
    if (t.id === 'tplFile') { const f = t.files[0]; t.value = ''; pickFile(f); return; }
    if (t.dataset.tplrole !== undefined) { const v = pending || TPL.get(); if (v) { v.sections[+t.dataset.tplrole].role = t.value; if (!pending) { TPL.save(); render(); if (typeof GEN !== 'undefined') GEN.render(); } else render(); } return; }
    if (t.dataset.tpl === 'enabled') { const v = TPL.get(); if (v) { v.enabled = t.checked; TPL.save(); render(); if (typeof GEN !== 'undefined') GEN.render(); } }
  });
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('#tplBody [data-tpl]'); if (!b || b.tagName === 'INPUT') return; const a = b.dataset.tpl;
    if (a === 'save' && pending) { const nm = ($('#tplName') || {}).value; pending.name = (nm || '').trim() || pending.name; const ok = TPL.set(pending); pending = null; msg = ok ? 'Template saved.' : 'Saved for this session only: the file is too large for the browser to keep. It will need learning again next time.'; render(); if (typeof GEN !== 'undefined') GEN.render(); }
    else if (a === 'cancel') { pending = null; msg = ''; render(); }
    else if (a === 'rename') { const v = TPL.get(), nm = ($('#tplRename') || {}).value.trim(); if (v && nm) { v.name = nm; TPL.save(); msg = 'Renamed.'; render(); if (typeof GEN !== 'undefined') GEN.render(); } }
    else if (a === 'delete') { if (confirm('Delete the learned template? Generated SOAs go back to the standard layout.')) { TPL.remove(); msg = 'Template deleted.'; render(); if (typeof GEN !== 'undefined') GEN.render(); } }
  });
  const flash = () => { const c = $('#tplCard'); if (!c) return; c.scrollIntoView({ block: 'center', behavior: 'smooth' }); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); };
  render();
  return { render, flash, learn: f => pickFile(f), state: () => ({ pending, msg }) };
})();

goTo = function (sel) { const p = ({ '#logBody': 'audit', '#checkCard': 'checklist', '#draftCard': 'drafting', '#stratCard': 'strategies', '#remCard': 'remediation', '#srcCard': 'sources', '#soaCard': 'final-soa', '#verdict': 'audit' })[sel]; if (p) V70.go(p); setTimeout(() => { const el = document.querySelector(sel); if (el) el.scrollIntoView({ block: 'start' }); }, 500); };
collapseDefault = () => false;
V70.init();
