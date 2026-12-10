/* APAI | js/engine/source-facts.js
 * Owns: Source documents: classification, request structure, tables and fact extraction.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Source documents: classification & fact extraction ---------- */
const DOC_TYPES = [['factfind', 'Fact find'], ['request', 'SOA request / advice brief'], ['risk', 'Risk profile questionnaire'], ['super', 'Super / investment statement'],
  ['insurance', 'Insurance policy or quote'], ['income', 'Payslip / tax document'], ['soa', 'Statement / record of advice (SOA or ROA)'], ['other', 'Other supporting document']];
const TYPE_RANK = { factfind: 0, risk: 1, super: 2, insurance: 3, income: 4, request: 5, soa: 6, other: 7 };
const ADVICE_AREAS = [
  ['Super rollover / consolidation', /roll(?:ing)?[ \t-]?over|consolidat\w*/i],
  ['Super contributions', /salary[ \t-]+sacrific\w*|concessional contribution|non[- ]concessional|spouse contribution|co[- ]contribution|downsizer|\bNCC\b/i],
  ['Personal insurance', /insurance|life cover|death cover|\btpd\b|income protection|trauma|whole of life/i],
  ['Retirement planning', /retire(?:ment)?(?! income stream)/i],
  ['Transition to retirement', /transition to retirement|\bTTR\b/i],
  ['Retirement income / pension', /account[- ]based pension|\bABP\b|retirement income stream|allocated pension|\bannuit(?:y|ies)\b/i],
  ['Investment portfolio', /\binvest(?:ment|ing)? (?:portfolio|strategy)|asset allocation|model portfolio|managed account/i],
  ['Debt management', /\b(?:debt|mortgage|home loan|credit card|personal loan)\b/i],
  ['Estate planning', /estate planning|\bwills?\b|binding (?:death benefit )?nomination|beneficiar(?:y|ies)|power of attorney/i],
  ['Centrelink / Age Pension', /centrelink|age pension|services australia/i],
  ['SMSF', /\bSMSF\b|self[- ]managed super/i],
  ['Property / gearing', /investment property|\bLRBA\b|limited recourse|\bgear(?:ed|ing)\b|borrow(?:ing)? to invest|investment loan|margin loan|purchase (?:a |an )?(?:investment |residential |commercial )?property|rental (?:income|property)|take (?:out )?a loan|loan of \$/i],
  ['Investment bond', /investment bond|insurance bond|child ?builder|education bond/i],
  ['Aged care', /aged care|residential care|\bRAD\b/i],
  ['Cash flow / budgeting', /budget(?:ing)?|cash ?flow management|savings plan/i],
];
/* ---- v77: structure of an adviser request. Works out which part is the advice, the scope, the goals, the fees, the evidence list and the narrative requirements, so only the advice becomes recommendations ---- */
const REQ_ROLES = [
  ['nochange', /no[- ]change|retained products|retention/i],
  ['narrative', /narrative|mandatory (?:advice|rationale)|rationale/i],
  ['evidence', /document schedule|evidence|checklist/i],
  ['gaps', /\bgaps?\b|sign[- ]off|blocking|outstanding/i],
  ['scenarios', /scenario|alternatives?\b/i],
  ['fees', /\bfees?\b|remuneration|\bcosts?\b/i],
  ['objectives', /objectives?|\bgoals?\b/i],
  ['products', /product schedule|current (?:products?|holdings|position)|existing products/i],
  ['scope', /^\W*(?:\d+\.\s*)?scope\b|scope of advice/i],
  ['admin', /administration|case details|adviser and|client details|file note/i],
  ['advice', /^\W*(?:\d+\.\s*)?(?:advice request|adviser(?:'s)? instructions?|instructions?|recommendations?|strategy|strategies|advice required)\b/i],
  ['analysis', /analys|model+ing|centrelink|investment advice|transactions?|calculations?|refresh/i]
];
const REQ_ROLE_NOTE = { admin: 'Case details (adviser, dates, advice type, fees): fills the form, not a recommendation', scope: 'Scope table: sets scope in and out', objectives: 'Client goals: each recommendation is linked to one', products: 'Current product schedule: facts, not recommendations', scenarios: 'Scenarios to model: feed "Alternatives we considered"', analysis: 'Analysis and modelling requirements: prompts for the draft, not recommendations', fees: 'Fee details: fill the fee fields', evidence: 'Evidence list: used for the pre-issue checklist', narrative: 'Narrative requirements: prompts the draft must cover', gaps: 'Blocking gaps: used for the pre-issue checklist', nochange: 'No-change products: read as retain items', other: 'General text' };
const REQ_NAME_BAD = new Set(['to', 'confirm', 'and', 'or', 'cash', 'tbc', 'tba', 'na', 'not', 'supplied', 'complete', 'outstanding', 'required', 'adviser', 'advisor', 'client', 'clients', 'the', 'of', 'for', 'by', 'verify', 'update', 'provided', 'urgent', 'blocks', 'issue', 'unless']);
const REQ_ORG_RE = /\b(?:advice|advisory|advisers?|financial|wealth|group|partners|services|pty|ltd|limited|super|planning|capital|licensee|holdings|trust|fund|practice)\b/i;
function cleanPersonName(str) {
  const m = /^(?:(?:Dr|Mr|Mrs|Ms|Miss)\.?\s+)?([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){1,3})\b/.exec(String(str || '').trim());
  if (!m) return '';
  if (m[1].split(/\s+/).some(w => REQ_NAME_BAD.has(w.toLowerCase())) || REQ_ORG_RE.test(m[1])) return '';
  return m[1];
}
function longDateOf(str) {
  const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  let m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(str || '');
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return `${+m[1]} ${M[+m[2] - 1]} ${m[3]}`;
  m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b/i.exec(str || '');
  return m ? `${+m[1]} ${m[2].charAt(0).toUpperCase() + m[2].slice(1).toLowerCase()} ${m[3]}` : '';
}
/* ---- v96: form-style SOA request. Headings such as "Goals", "Recommended Strategy", "Adviser Fees", with every recommendation
   run together in one paragraph as "Daniel (1) … Emily (2) … Joint – (11) …". Only the numbered items are recommendations. ---- */
function formStructure(text) {
  const lines = String(text || '').split('\n').map(l => l.replace(/[\u2028\u00a0]+/g, ' ').replace(/\uFFFD/g, '').replace(/[ ]{2,}/g, ' ').trim());
  const HEAD = [['title', /^so?a request form$/i], ['adviser', /^adviser details$/i], ['summary', /^summary notes$/i], ['goals', /^goals?$/i],
    ['strategy', /^recommended strateg(?:y|ies)\s*[-–:]?$/i], ['alternative', /^alternative strateg(?:y|ies)\s*[-–:]?$/i], ['products', /^recommended products\b/i],
    ['replace', /^if you are replacing existing products\b/i], ['lost', /^lost benefits\b/i], ['bid', /^best interest duty$/i], ['notes', /^adviser notes\b/i],
    ['ongoing', /^ongoing adviser services\b/i], ['fees', /^adviser fees\b/i], ['comm', /^insurance commissions\b/i], ['attach', /^please attach\b/i], ['ack', /^by submitting a job request\b/i]];
  const blocks = []; let cur = { key: 'pre', lines: [] };
  for (const l of lines) {
    if (!l) continue;
    const h = HEAD.find(([, re]) => re.test(l.split('\t')[0].trim()));
    if (h) { blocks.push(cur); cur = { key: h[0], lines: [] }; if (/\t/.test(l)) cur.lines.push(l); } else cur.lines.push(l);
  }
  blocks.push(cur);
  const blk = k => blocks.filter(b => b.key === k).map(b => b.lines.join(' ')).join(' ').replace(/\s+/g, ' ').trim();
  const strat = blk('strategy'); if (!strat) return null;
  // ---- split the strategy paragraph at "(1)", "(2)" … (numbers must run in order, so a stray "(3)" inside a sentence is ignored)
  const mre = /(?:^|(?<=[.!?]\s))(?:([A-Z][A-Za-z&]*(?:\s+and\s+[A-Z][A-Za-z]*)?)\s*[–—-]?\s*)?\((\d{1,2})\)\s+(?=[A-Z])/g;
  const marks = []; let want = 1;
  for (const m of strat.matchAll(mre)) if (+m[2] === want) { marks.push({ at: m.index, end: m.index + m[0].length, owner: (m[1] || '').trim(), n: want }); want++; }
  if (marks.length < 2) return null;
  let tail = '';
  const segs = marks.map((m, k) => ({ owner: m.owner, n: m.n, text: strat.slice(m.end, k + 1 < marks.length ? marks[k + 1].at : strat.length).trim() }));
  // after the last item the paragraph carries the retirement analysis and the reasons: not recommendations
  const last = segs[segs.length - 1], tm = /(?<=[.!?]\s)(?:(?:[A-Z][A-Za-z]+\s+){0,2}(?:Needs\s+)?Analysis\s*:|Reasons?\b)/.exec(last.text);
  if (tm) { tail = last.text.slice(tm.index); last.text = last.text.slice(0, tm.index).trim(); }
  const rm = /(?:^|(?<=[.!?]\s))Reasons?\b\s*/.exec(tail), analysis = rm ? tail.slice(0, rm.index).trim() : tail, reasons = rm ? tail.slice(rm.index + rm[0].length).trim() : '';
  const sentences = s => String(s || '').split(/(?<=[.!?])\s+(?=[A-Z*(])/).map(x => x.trim()).filter(Boolean);
  // ---- people, adviser, practice
  const rowsOf = k => blocks.filter(b => b.key === k).flatMap(b => b.lines).filter(l => /\t/.test(l)).map(l => l.split('\t').map(c => c.trim()));
  const adm = [...rowsOf('pre'), ...rowsOf('adviser'), ...rowsOf('summary')], get = re => { const r = adm.find(x => re.test(x[0])); return r ? r.slice(1).filter(Boolean) : []; };
  const nameRow = get(/^name$/i), clientFull = nameRow.filter(n => /^[A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){1,3}$/.test(n));
  const clients = clientFull.map(n => n.split(' ')[0]);
  const adviser = cleanPersonName((get(/^adviser name$/i)[0] || '')), licenseeHint = get(/^licensee/i)[0] || get(/^practice name$/i)[0] || '';
  const riskRow = get(/^risk profile$/i);
  // ---- goals
  const cleanGoal = s => s.replace(/[\uFFFD]/g, '').replace(/^(?:[A-Z][a-z]+(?:\s+and\s+[A-Z][a-z]+)?),?\s+you\b/, 'You').replace(/\s+/g, ' ').trim();
  const goals = []; const gk = g => g.toLowerCase().replace(/[^a-z]+/g, '');
  sentences(blk('goals')).map(cleanGoal).filter(g => g.length >= 12 && /\b(?:would like|want|wish|aim|plan to|goal|objective)\b/i.test(g)).forEach(g => { if (!goals.some(x => gk(x) === gk(g))) goals.push(g); });
  // ---- items
  const items = segs.map(sg => {
    const gi = /\bGoal\s*:/i.exec(sg.text), title = gi ? sg.text.slice(0, gi.index).trim() : (sentences(sg.text)[0] || '');
    const after = gi ? sg.text.slice(gi.index + gi[0].length).trim() : sg.text;
    const di = after.search(/\b(?:Purchase Price\s*:|New level of Cover\s*:)/i);
    const detail = di >= 0 ? after.slice(di).trim() : '', main = di >= 0 ? after.slice(0, di).trim() : after;
    const sents = sentences(main), goalSent = sents.find(s => /\byou (?:would like|want|wish|are looking)|would like to\b/i.test(s)) || sents[0] || '';
    const recSents = sents.filter(s => s !== goalSent);
    return { n: sg.n, owner: sg.owner, title, goal: cleanGoal(goalSent), recSents, detail, raw: `(${sg.n}) ${sg.owner ? sg.owner + ': ' : ''}${sg.text}` };
  });
  items.forEach(it => { if (it.goal && !goals.some(x => gk(x) === gk(it.goal))) goals.push(it.goal); });
  // ---- fees and commissions
  const feeRows = rowsOf('fees'), money = s => { const m = /\$\s?([\d,]+(?:\.\d+)?)/.exec(s || ''); return m ? parseFloat(m[1].replace(/,/g, '')) : null; };
  const fees = { checks: [], initialGst: 'Including GST', ongoingGst: 'Including GST' }; let ongoingTotal = 0; const ongoingParts = [];
  feeRows.forEach(r => {
    const lab = r[0] || '', amt = r.slice(1).map(money).find(v => v !== null), txt = r.slice(1).join(' ');
    if (/plan preparation|initial/i.test(lab) && amt) fees.initial = String(amt);
    if (/implementation/i.test(lab) && amt) fees.implementation = String(amt);
    if (/^ongoing fee/i.test(lab) && amt) { const per = /per month|monthly/i.test(txt) ? 12 : /per (?:year|annum)|p\.?a/i.test(txt) ? 1 : /per quarter|quarterly/i.test(txt) ? 4 : 12, annual = Math.round(amt * per * 100) / 100; ongoingTotal += annual; ongoingParts.push(`${lab.replace(/^ongoing fee\s*[–-]?\s*/i, '') || 'Ongoing'}: $${amt.toLocaleString('en-AU', { minimumFractionDigits: 2 })} ${per === 12 ? 'per month' : per === 4 ? 'per quarter' : 'a year'} ($${Math.round(annual).toLocaleString('en-AU')} a year)${/from (.+?)\.?$/i.test(txt) ? ', from ' + /from (.+?)\.?$/i.exec(txt)[1] : ''}`); }
  });
  if (ongoingTotal) { fees.ongoing = String(Math.round(ongoingTotal)); fees.checks.push({ label: 'Ongoing fee', note: `${ongoingParts.join('; ')}. Total $${Math.round(ongoingTotal).toLocaleString('en-AU')} a year. The plan has one ongoing fee field, so confirm how the two parts are shown.` }); }
  const commRows = rowsOf('comm').filter(r => !/^insurance policy$/i.test(r[0]) && r.length > 1);
  if (commRows.length) fees.checks.push({ label: 'Insurance commissions', note: commRows.map(r => `${r[0]} (${r[1]}): upfront ${r[2] || 'n/a'}, ongoing ${r[3] || 'n/a'}`).join('; ') });
  const rev = /☒\s*([^☐|]+?)(?:\s*\||\s*☐|$)|\bX\s*☐\s*([^☐|]+?)(?:\s*\||$)/.exec(blocks.filter(b => b.key === 'ongoing').flatMap(b => b.lines).join(' '));
  if (rev) fees.checks.push({ label: 'Ongoing service', note: `Review frequency: ${(rev[1] || rev[2]).trim()}` });
  // ---- attachments checklist
  const checklist = rowsOf('attach').concat(blocks.filter(b => b.key === 'attach').flatMap(b => b.lines).filter(l => /^[☐☒☑]/.test(l)).map(l => l.replace(/^([☐☒☑])\s*/, '$1\t').split('\t').map(c => c.trim())))
    .filter(r => r.length >= 2 && /^[☐☒☑X]$/.test(r[0])).filter((r, i, a) => a.findIndex(x => x[1] === r[1]) === i).map(r => ({ item: r[1], detail: '', status: /☒|☑|^X$/.test(r[0]) ? 'Ticked on the request' : 'Not ticked on the request', kind: /☒|☑|^X$/.test(r[0]) ? 'done' : 'open' }));
  // ---- alternative strategy
  const altText = blk('alternative').replace(/^Reasons? for discounting alternative strateg(?:y|ies)\s*/i, ''), am = /may opt for ([^.]+?) instead of/i.exec(altText);
  const alternatives = altText ? [{ name: am ? am[1].replace(/^./, c => c.toUpperCase()) : 'Alternative strategy', outputs: `Not recommended. ${altText}` }] : [];
  // ---- products named in the products block, per owner
  const prodText = blk('products'), prodBy = {};
  prodText.split(/(?=\b(?:[A-Z][a-z]+|Self-Managed Super Fund)\s*:\s*(?:Existing|Proposed))/).forEach(seg => {
    const o = /^([A-Z][a-z]+|Self-Managed Super Fund)\s*:/.exec(seg); if (!o) return;
    prodBy[o[1]] = { existing: (/Existing:\s*(.+?)(?=\s+Proposed:|$)/i.exec(seg) || [])[1] || '', proposed: [...seg.matchAll(/Proposed:\s*(.+?)(?=\s+Proposed:|\s+Existing:|$)/gi)].map(x => x[1].trim()) };
  });
  // ---- names that are not the clients (a request copied from another client's file)
  const bid = blk('bid'), allTxt = [strat, reasons, analysis, bid].join(' '), stray = new Set(), cl = new Set(clients.map(c => c.toLowerCase()));
  const add = n => { if (n && !cl.has(n.toLowerCase()) && GIVEN_NAMES.has(n.toLowerCase()) && !NAME_STOP.has(n.toLowerCase()) && !COMMON_WORDS.has(n.toLowerCase()) && !String(adviser).toLowerCase().includes(n.toLowerCase())) stray.add(n); };
  for (const m of allTxt.matchAll(/(?:^|[\s*(])([A-Z][a-z]{2,})(?=,? by (?:making|rolling|contribut|salary))/g)) add(m[1]);
  for (const m of allTxt.matchAll(/\band ([A-Z][a-z]{2,}) (?:want|would like|wish|plan)\b/g)) { const n = m[1]; if (n && !cl.has(n.toLowerCase()) && !NAME_STOP.has(n.toLowerCase()) && !COMMON_WORDS.has(n.toLowerCase()) && !ORG_NOUNS.has(n.toLowerCase()) && !String(adviser).toLowerCase().includes(n.toLowerCase())) stray.add(n); }
  if (clients.length) for (const m of allTxt.matchAll(new RegExp(`(?:^|[\\s*(])([A-Z][a-z]{2,}) and (?:${clients.map(escRe).join('|')})\\b`, 'g'))) add(m[1]);
  const known = (strat.replace(/[^A-Za-z ]/g, ' ') + ' ' + prodText).toLowerCase();
  const strayFunds = [...new Set([...(reasons + ' ' + bid).matchAll(/\b([A-Z][A-Za-z]{2,}) Super Fund\b/g)].map(m => m[1]))].filter(f => !new RegExp(`\\b${f.toLowerCase()}\\b`).test(strat.slice(0, strat.length).toLowerCase().replace(reasons.toLowerCase(), '').replace(bid.toLowerCase(), '')) && !new RegExp(`\\b${f.toLowerCase()}\\b`).test(prodText.toLowerCase()));
  const warn = [];
  if (stray.size) warn.push(`it names ${[...stray].join(', ')}, who ${stray.size === 1 ? 'is' : 'are'} not ${clients.length ? clients.join(' or ') : 'a client'}`);
  if (strayFunds.length) warn.push(`it refers to ${strayFunds.map(f => f + ' Super Fund').join(', ')}, which is not in the recommendations or the products list`);
  const fmtLines = s => sentences(s);
  const sections = [
    { title: 'Recommended Strategy', role: 'advice', head: true, lines: items.map(i => i.raw) },
    { title: 'Goals', role: 'objectives', head: true, lines: goals },
    { title: 'Alternative Strategy', role: 'scenarios', head: true, lines: fmtLines(altText) },
    { title: 'Recommended products', role: 'products', head: true, lines: prodText ? [prodText] : [] },
    { title: 'Best interest reasons', role: 'narrative', head: true, lines: fmtLines(reasons).concat(fmtLines(bid.replace(/^The client will be in a better position[^…]*…\s*/i, ''))), warn: warn.length ? `Check before use: ${warn.join('; ')}. The paragraph may have been copied from another client's request.` : '' },
    { title: 'Retirement needs analysis', role: 'analysis', head: true, lines: fmtLines(analysis.replace(/^[^:]{0,40}Analysis\s*:\s*/i, '')) },
    { title: 'Attachments checklist', role: 'evidence', head: true, lines: checklist.map(c => c.item) },
    { title: 'Adviser fees and insurance commissions', role: 'fees', head: true, lines: fees.checks.map(c => c.note) }
  ];
  const adviceProse = items.map(i => `${i.title}. ${i.recSents.join(' ')} ${i.detail.slice(0, 200)}`).join(' ').replace(/\s+/g, ' ').trim();
  return { structured: true, form: { items, prodBy, warn, riskRow, analysis: fmtLines(analysis.replace(/^[^:]{0,40}Analysis\s*:\s*/i, '')) }, sections, adviceProse, scopeIn: [], scopeOut: [], retain: [], checklist, alternatives,
    narrative: fmtLines(analysis.replace(/^[^:]{0,40}Analysis\s*:\s*/i, '')).map(s => `Retirement analysis: ${s.replace(/[.]$/, '')}`), goals, clients, clientFull, fees, adviser, licenseeHint: licenseeHint || undefined, date: '', docType: 'SOA' };
}
function requestStructure(text) {
  const fm = formStructure(text); if (fm) return fm;   // v96: form-style request
  const raw = String(text || '').split('\n').map(l => l.replace(/\u2028/g, ' ').replace(/[  ]+/g, ' ').trim());
  const roleOf = h => { for (const [r, re] of REQ_ROLES) if (re.test(h)) return r; return 'other'; };
  const isHead = l => l && !/\t/.test(l) && l.length <= 70 && !/[.:;,!?]$/.test(l) && (/^\d{1,2}[.)]\s+[A-Z]/.test(l) || /^(?:advice request|adviser(?:'s)? instructions?|instructions? to (?:the )?paraplanner|scope(?: of advice)?)$/i.test(l));
  const sections = []; let cur = { title: '', role: 'other', head: false, lines: [] };
  for (const l of raw) { if (!l) continue; if (isHead(l)) { sections.push(cur); const t = l.replace(/^\d{1,2}[.)]\s+/, ''); cur = { title: t, role: roleOf(t), head: true, lines: [] }; } else cur.lines.push(l); }
  sections.push(cur);
  const out = { structured: false, sections, adviceProse: '', scopeIn: [], scopeOut: [], retain: [], checklist: [], alternatives: [], narrative: [], goals: [], clients: [], fees: { checks: [] }, adviser: '', date: '', docType: '' };
  out.structured = sections.filter(s => s.head && s.role !== 'other').length >= 3;
  if (!out.structured) return out;
  const by = r => sections.filter(s => s.role === r);
  const rowsOf = s => s.lines.filter(l => /\t/.test(l)).map(l => l.split('\t').map(c => c.trim()));
  const proseOf = s => s.lines.filter(l => !/\t/.test(l));
  const isHdr = r => !!r && /^(?:priority|objective|goal|#|product|scenario|requirement|item|gap|field|in scope|document|owner)/i.test(r[0]);
  const body = rows => (isHdr(rows[0]) ? rows.slice(1) : rows).filter(r => r[0]);
  // case details
  const adm = {};
  by('admin').forEach(s => body(rowsOf(s)).forEach(r => { adm[r[0].toLowerCase()] = { label: r[0], val: r[1] || '', status: r[2] || '' }; }));
  const pk = re => { const k = Object.keys(adm).find(x => re.test(x)); return k ? adm[k] : null; };
  const ad = pk(/^(?:financial )?advis[eo]r$|^prepared by$/);
  if (ad) { out.adviser = cleanPersonName(ad.val); const org = /^[^,;]+[,;]\s*(.+)$/.exec(ad.val); if (out.adviser && org) out.licenseeHint = org[1].trim(); }
  const md = pk(/meeting date|advice date|date of advice/);
  out.date = (md && longDateOf(md.val)) || longDateOf((/(?:meeting|advice) date[:\s]+([^\n]{6,30})/i.exec(text) || [])[1] || '') || longDateOf((/\bReview\s+(\d{1,2}\s+\w+\s+\d{4})/.exec(text) || [])[1] || '');
  const at = pk(/^advice type$|^document type$/);
  if (at) { out.docType = /\bROA\b|record of advice/i.test(at.val.replace(/prior-advice/i, '')) && !/treat as (?:soa|statement)/i.test(at.val) ? 'ROA' : 'SOA'; out.docTypeNote = at.val; out.docTypeCheck = /confirm|verify|unless/i.test(`${at.val} ${at.status}`); }
  const en = pk(/entities|^clients?$/);
  if (en) out.clients = ((en.val.split(';')[0].match(/\b[A-Z][a-z]+\b/g)) || []).filter(w => !REQ_NAME_BAD.has(w.toLowerCase()));
  if (!out.clients.length) { const m = /advice for ([A-Z][a-z]+) and ([A-Z][a-z]+)\b/.exec(text); if (m) out.clients = [m[1], m[2]]; }
  const nm2 = raw.map(l => /^((?:[A-Z][a-z]+ ){1,3}[A-Z][a-z]+) and ((?:[A-Z][a-z]+ ){1,3}[A-Z][a-z]+)\s*\|/.exec(l)).find(Boolean);
  out.clientFull = nm2 ? [nm2[1], nm2[2]] : [];
  // fees
  const osa = pk(/\bosa\b|ongoing (?:service|advice)/), adf = pk(/advice[- ]document fee|initial (?:advice )?fee/), split = pk(/split|licensee fee|remuneration/);
  const dollars = v => { const m = /\$\s?([\d,]+(?:\.\d+)?)/.exec(v || ''); return m ? m[1].replace(/,/g, '') : ''; };
  const gstOf = v => /(?:excl\w*|plus)\s+GST/i.test(v || '') ? 'Excluding GST' : /(?:incl\w*|inclusive of)\s+GST/i.test(v || '') ? 'Including GST' : '';
  const note = (x, lbl) => { if (x && (!/^\s*complete\s*$/i.test(x.status) || /not supplied|unknown|tbc/i.test(x.val))) out.fees.checks.push({ label: lbl, note: `${x.val}${x.status ? ` (${x.status})` : ''}` }); };
  if (osa) { out.fees.ongoing = dollars(osa.val); out.fees.ongoingGst = gstOf(osa.val); note(osa, osa.label); }
  if (adf) { out.fees.initial = dollars(adf.val); out.fees.initialGst = gstOf(adf.val); note(adf, adf.label); }
  if (split) note(split, split.label);
  // scope table: In scope | Out of scope
  by('scope').forEach(s => rowsOf(s).forEach(r => { if (/^in scope$/i.test(r[0])) return; if (r[0]) out.scopeIn.push(r[0]); if (r[1]) out.scopeOut.push(r[1]); }));
  by('objectives').forEach(s => body(rowsOf(s)).forEach(r => { const t = (r[1] || r[0] || '').replace(/\.$/, ''); if (t) out.goals.push(t); }));
  by('nochange').forEach(s => body(rowsOf(s)).forEach(r => out.retain.push(r)));
  const kind = st => /BLOCKS?\s+ISSUE/i.test(st) ? 'issue' : /BLOCKS?\s+IMPLEMENTATION/i.test(st) ? 'implementation' : /POST[- ]IMPLEMENTATION/i.test(st) ? 'post' : /^\s*(?:COMPLETE|PROVIDED)\b/i.test(st) ? 'done' : 'open';
  by('evidence').forEach(s => body(rowsOf(s)).forEach(r => out.checklist.push({ item: r[0], detail: r[1] || '', status: r[2] || '', kind: kind(r[2] || '') })));
  by('gaps').forEach(s => body(rowsOf(s)).forEach(r => { const st = r[3] || r[r.length - 1] || ''; if (!out.checklist.some(c => c.item.toLowerCase() === r[0].toLowerCase())) out.checklist.push({ item: r[0], detail: `Owner: ${r[1] || 'not stated'}${r[2] ? ` · ${r[2]}` : ''}`, status: st, kind: kind(st) }); }));
  by('scenarios').forEach(s => body(rowsOf(s)).forEach(r => out.alternatives.push({ name: r[0], outputs: r[1] || '' })));
  by('narrative').forEach(s => proseOf(s).forEach(l => out.narrative.push(l.replace(/^[\-•·▪]\s*/, '').replace(/\.$/, ''))));
  out.adviceProse = by('advice').map(s => proseOf(s).join(' ')).join(' ').replace(/\s+/g, ' ').trim();
  return out;
}
const REQ_AMOUNTS = [
  ['salarySacrifice', 'Salary sacrifice', /salary[ \t-]+sacrific\w*(?:(?!\bSG\b|super[ \t]+guarantee|employer|personal[ \t]+(?:tax|deduct))[^\n$]){0,40}\$[ \t]?([\d,]+)/i],
  ['ncc', 'Non-concessional contribution', /non[- ]concessional[^\n$]{0,40}\$[ \t]?([\d,]+)/i],
  ['rollover', 'Rollover / transfer amount', /(?:roll(?:ing)?[ \t-]?over|transferr?\w*|consolidat\w*)[^\n$]{0,60}\$[ \t]?([\d,]+)/i],
  ['life', 'Life cover', /\b(?:life|death)[ \t]+(?:cover|insurance|benefit)[^\n$]{0,30}\$[ \t]?([\d,]+)/i],
  ['tpd', 'TPD cover', /\bTPD\b[^\n$]{0,30}\$[ \t]?([\d,]+)/i],
  ['ip', 'Income protection', /income protection[^\n$]{0,40}\$[ \t]?([\d,]+)/i],
  ['fee', 'Ongoing advice fee', /(?:ongoing[ \t]+(?:advice[ \t]+|service[ \t]+)?fees?|\bOSA\b)[^\n$]{0,40}\$[ \t]?([\d,]+)/i],
  ['drawdown', 'Pension payments', /(?:drawdown|pension (?:payments?|income))[^\n$]{0,40}\$[ \t]?([\d,]+)/i],
];
const FUND_NAME_RE = /\b(AustralianSuper|Australian Retirement Trust|Hostplus|UniSuper|Cbus|Aware Super|HESTA|Rest Super|Netwealth|HUB24|Insignia|BT Panorama|Colonial First State|Macquarie Wrap|Mercer Super|Spirit Super|Telstra Super|Vision Super|Care Super|CareSuper|Legalsuper|Prime Super|Qantas Super|MLC|AMP|(?:[A-Z][A-Za-z&'+]*[ \t]){1,3}(?:Super(?:annuation)?(?:[ \t]Fund)?|Wrap|Master Trust|Retirement Fund|Pension Fund|Super Fund))\b/;
const PRODUCT_ONE_RE = /\b(MyNorth(?:[ \t]Pension)?|Challenger(?:[ \t]annuity)?)\b/;
const PRODUCT_NAME_RE = /\b(MyNorth(?:[ \t]Pension)?|Challenger(?:[ \t]annuity)?)\b/g;   // products named in advice requests (kept out of FUND_NAME_RE so they are not read as fund balances)
const FUND_GENERIC = new Set(['super', 'superannuation', 'fund', 'retirement', 'account', 'pension', 'the', 'master', 'trust', 'my', 'your', 'australian', 'wrap']);
const fundToken = name => { const w = String(name).split(/\s+/).filter(x => x.length >= 3 && !FUND_GENERIC.has(x.toLowerCase())); return w[0] || (String(name).length >= 4 ? String(name).split(/\s+/)[0] : null); };
const moneyOf = s => {
  const m = /\$[ \t]?([\d,]+(?:\.\d{1,2})?)[ \t]*(k|m|million)?\b/i.exec(s) || /\b(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?)\b/.exec(s);
  if (!m) return null; let v = toNum(m[1]);
  if (/^k$/i.test(m[2] || '')) v *= 1000; if (/^m/i.test(m[2] || '')) v *= 1e6;
  return v;
};
const fmtDate = d => `${String(d.d).padStart(2, '0')}/${String(d.mo).padStart(2, '0')}/${d.y}`;
function classifyDoc(name, text) {
  // v95: every type is scored the same way, so a document is read for what it is, not for the first label it happens to contain.
  // The file name and the opening lines (the title) count most; then the vocabulary the document uses throughout.
  // An insurance quote or illustration asks for date of birth, occupation and income too, so those labels alone never make it a fact find.
  const nm = String(name).toLowerCase(), whole = String(text).toLowerCase(), body = whole.slice(0, 8000), head = (nm + ' ' + body.slice(0, 400));
  const T = {
    request: /soa request|advice request|paraplanning request|paraplanner (?:request|instructions?)|advice brief|strategy brief|instructions? to (?:the )?paraplanner|statement of advice request/,
    factfind: /fact ?find|client data form|client questionnaire|personal financial profile|client profile form|discovery form|review questionnaire|client review (?:form|questionnaire)|annual review (?:form|questionnaire)|review (?:fact ?find|data form)|review (?:questions|meeting (?:form|notes))|client (?:review|meeting) (?:agenda|preparation)/,
    risk: /risk profil(?:e|ing) questionnaire|risk tolerance questionnaire|investor profile questionnaire|risk profiler|your (?:risk )?score/,
    insurance: /insurance (?:quote|quotation|illustration|proposal|application|policy|schedule)|(?:life|tpd|trauma|income protection|death|personal) (?:insurance |cover )?(?:quote|quotation|illustration|proposal)|\b(?:quote|quotation|illustration|proposal|pre-?assessment)\b[^\n]{0,60}(?:life|tpd|trauma|income protection|cover|premium)|policy schedule|certificate of currency|\b(?:tal|zurich|aia|metlife|resolution life|clearview|mlc|neos|bt|pnp|asteron|mercer)\b[^\n]{0,30}(?:quote|illustration|proposal|policy)|(?:quote|illustration)\b/,
    super: /member statement|annual statement|benefit statement|super(?:annuation)? statement|pension statement|account statement|portfolio valuation|holdings report|investment statement|transaction statement/,
    soa: /statement of advice(?! request)|record of advice|\b(?:soa|roa)\b(?![ _-]*(?:request|brief|instruction))|\bfinancial advice document\b|\badvice document\b/,
    income: /payslip|pay slip|notice of assessment|tax return|income statement|payment summary|group certificate|ato (?:income|assessment)/
  };
  const sc = { request: 0, factfind: 0, risk: 0, insurance: 0, super: 0, income: 0, soa: 0 }, titled = {};
  const firstLine = body.split('\n').find(l => l.trim()) || '';
  Object.keys(T).forEach(k => {
    if (T[k].test(nm)) { sc[k] += 6; titled[k] = true; } if (T[k].test(body.slice(0, 400))) { sc[k] += 5; titled[k] = true; }
    if (T[k].test(body)) sc[k] += 1; if (T[k].test(firstLine)) sc[k] += 4;
  });
  const distinct = re => new Set(whole.match(re) || []).size;
  const labels = distinct(/date of birth|marital status|relationship status|occupation|employer|dependants?|retirement age|annual income|total (?:assets|liabilities)|monthly expenses|resident status|tax resident|smoker/g);
  const cues = {
    insurance: distinct(/sum insured|premium|waiting period|benefit period|life cover|tpd cover|trauma cover|income protection|stepped premium|level premium|policy owner|life insured|occupation class|quote (?:number|reference|date)|quotation|indemnity|agreed value|commission|total (?:and|&) permanent|underwriting|loading|exclusion/g),
    super: distinct(/closing balance|opening balance|member number|withdrawal benefit|preserved|unrestricted non-preserved|investment option|contributions? (?:received|tax)|insurance premiums deducted|account balance|tax free component|taxable component/g),
    soa: distinct(/we recommend|our recommendations?|statement of advice|record of advice|best interests? duty|section 961b|basis (?:of|for) (?:our |the )?advice|financial services guide|scope of (?:the )?advice|your goals and objectives|alternative strategies|risks? of (?:the |this )?strateg|fees? and (?:other )?costs|authority to proceed|conflicts? of interest|general advice warning|implementation/g),
    income: distinct(/gross pay|net pay|\bytd\b|year to date|taxable income|tax withheld|pay period|superannuation guarantee|medicare levy|payg/g)
  };
  // A fact find carries many client-data labels, but it also has an insurance section and super tables, so the vocabulary only counts when the document has no title of its own for a different type
  const factTitled = !!titled.factfind || !!titled.request || !!titled.risk;
  // v96: insurance vocabulary only makes a quote when the document is about insurance. A client summary has an insurance section too, but also assets, liabilities, goals and personal details.
  const topics = distinct(/\b(?:personal (?:details|information)|assets?|liabilit(?:y|ies)|goals?|objectives?|income|expenses|superannuation|super fund|pension|dependants?|estate|risk profile|investments?|mortgage|home loan|retirement|employment)\b/g);
  const quoteSpecific = distinct(/quote number|quote reference|quotation|\bquote\b|illustration|proposal|application form|policy schedule|policy number|your premium (?:is|will)|premium (?:summary|calculation)|underwriting|acceptance terms|loading|exclusion/g);
  const multiTopic = topics >= 5 && quoteSpecific < 2 && !titled.insurance;
  if (cues.insurance >= 5 && !factTitled && !multiTopic) sc.insurance += 8; else if (cues.insurance >= 3 && !titled.factfind && labels < 5 && !multiTopic) sc.insurance += 4;
  if (multiTopic && Math.max(sc.factfind, sc.request, sc.risk, sc.super, sc.income) < 5) sc.factfind += 4 + Math.min(3, labels);
  if (cues.super >= 4 && !factTitled) sc.super += 8; else if (cues.super >= 3 && !titled.factfind && labels < 5) sc.super += 4;
  if (cues.income >= 3 && !factTitled) sc.income += 8;
  // v96: an advice document is full of insurance, super and fee vocabulary, so those cues must not decide its type. Title first, then its own vocabulary and size.
  if (!titled.request && !titled.factfind && !titled.risk) { if (cues.soa >= 5) sc.soa += 12; else if (cues.soa >= 3 && (titled.soa || whole.length > 60000)) sc.soa += 8; }
  if (sc.soa >= 6) { sc.insurance = Math.min(sc.insurance, 3); sc.super = Math.min(sc.super, 3); sc.income = Math.min(sc.income, 3); }
  const quoteWords = (whole.match(/\bquote\b|\bquotation\b|\billustration\b/g) || []).length;
  if (quoteWords >= 2 && !titled.factfind) sc.insurance += 3;
  if (labels >= 5 && Math.max(sc.insurance, sc.super, sc.income) < 5) sc.factfind += 3;   // a form full of client-data labels, with no other identity, is a fact find
  const best = Object.keys(sc).sort((x, y) => sc[y] - sc[x])[0];
  if (sc[best] > 0 && (best !== 'request' || sc.request >= sc.factfind)) return best;
  if (sc.factfind > 0) return 'factfind';
  return 'other';
}
function profileOf(v, st) {
  const kw = new RegExp(`\\b(${P_ALT})\\b`, 'i').exec(v), g = /(\d{1,3}(?:\.\d+)?)[ \t]*%[ \t]*growth/i.exec(v);
  if (!kw && !g) return null;
  const name = kw ? canonProfile(kw[1], st) : null;
  const growth = g ? +g[1] : (name && st.profiles[name] !== undefined ? st.profiles[name] : null);
  return { name, growth, stated: !!g };
}
const FACT_FIELDS = [
  { key: 'name', label: 'Client name', re: /^(?:(?:client|applicant|member|person|partner|spouse)[ \t]*\d?[ \t]*)?(?:full[ \t]+|legal[ \t]+)?names?$|^client[ \t]*\d?$/i,
    parse: v => { const t = v.replace(/\b(?:Mr|Mrs|Ms|Miss|Dr|Mx)\.?[ \t]+/g, '').trim(); return /^[A-Z][a-z'’-]+(?:[ \t]+[A-Z][a-z'’-]+){1,3}$/.test(t) && !/\b(?:Income|Type|Amount|Frequency|Description|Owner|Balance|Value|Asset|Assets|Rate|Expenses?|Total|Item|Category|Details|Liabilit(?:y|ies)|Debts?|Employer|Occupation|Status|Number|Date|Address)\b/.test(t) ? t : null; } },
  { key: 'dob', label: 'Date of birth', re: /date of birth|\bd\.?o\.?b\b/i, parse: v => { let d = parseDateAt(v); if (d && !validDate(d) && d.mo > 12 && d.d <= 12) d = { ...d, d: d.mo, mo: d.d };   // v95: a month-first date such as 06/24/1980 is read as 24/06/1980 (and still flagged as a data-entry error)
      return d && validDate(d) ? fmtDate(d) : null; } },
  { key: 'age', label: 'Age', re: /^(?:current[ \t]+)?age$/i, parse: v => { const n = parseInt(v, 10); return n >= 16 && n <= 110 ? n : null; } },
  { key: 'marital', label: 'Relationship status', re: /marital|relationship status/i, parse: v => { const m = /^(married|single|de ?facto|divorced|separated|widowed|partnered)/i.exec(v.trim()); return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : null; } },
  { key: 'dependants', label: 'Dependants', re: /^(?:number of[ \t]+)?(?:dependants?|dependent children|children)$/i, parse: v => /^\d{1,2}$/.test(v.trim()) ? +v.trim() : (/^(?:nil|none|no|0)$/i.test(v.trim()) ? 0 : null) },
  { key: 'occupation', label: 'Occupation', re: /^(?:occupation|job title|position|role)$/i, parse: v => v.trim().length >= 3 && v.trim().length <= 60 && !/\$|\d{3}/.test(v) && !/^(?:other|not recorded|none|n\/a|nil|unknown)$/i.test(v.trim()) ? v.trim() : null },
  { key: 'salary', label: 'Salary', re: /^(?:gross[ \t]+)?(?:annual[ \t]+)?(?:ordinary[ \t]+)?(?:base[ \t]+)?(?:salary|employment income|wages|income from employment|remuneration)(?:[ \t]*\(.*\))?(?:[ \t]*p\.?a\.?)?$/i,
    parse: v => { const m = moneyOf(v) || (/^\d{4,7}(?:\.\d+)?$/.test(v.trim()) ? parseFloat(v) : null); return m && m >= 5000 && m <= 2e6 ? m : null; }, money: true },
  { key: 'retireAge', label: 'Target retirement age', re: /retire/i, parse: v => { const m = /\b([4-7]\d|80)\b/.exec(v); return m && !/\$/.test(v) ? +m[1] : null; } },
  { key: 'riskProfile', label: 'Risk profile', re: /risk profile|investor profile|risk tolerance|risk category|risk rating|profile result|investor type/i, parse: (v, st) => profileOf(v, st) },
];
const FREE_FACTS = [
  ['dob', /\b(?:born(?: on)?|date of birth(?: is)?)[ \t:]+([^\n]{6,30})/i],
  ['salary', /\b(?:earns?|salary of|salary is|annual salary|gross salary)[ \t:]+(\$[ \t]?[\d,]+(?:k)?)/i],
  ['retireAge', /\b(?:retire|retirement)[^\n.]{0,25}?\bat[ \t]+(?:age[ \t]+)?(\d{2})\b/i],
  ['riskProfile', /\brisk profile[^\n.]{0,15}?(?:is|of|:|as|result)[ \t]*(?:an?[ \t]+)?([^\n.]{3,40})/i],
];
const OBJ_HEAD = /\b(?:goals?|objectives?|what (?:you|they|the client) want|priorities|needs and objectives|concerns)\b/i;
const REQ_HEAD = /\b(?:advice (?:required|requested|sought|needed)|scope(?: of advice)?|areas? of advice|strategies|strategy|instructions?|recommend(?:ations?)?|advice to (?:be )?(?:provided|included)|paraplanning)\b/i;
// What a goal is about, and what the SOA must contain to address it
const OBJ_CONCEPTS = [
  [/protect|look after|provide for|if (?:something|anything) (?:happens|were to happen)|pass(?:es)? away|die|illness|injur|sick|unable to work/i, /insurance|\bcover\b|\btpd\b|income protection|trauma|estate planning|binding (?:death benefit )?nomination/i],
  [/pay (?:off|down)|debt[- ]free|reduce (?:the |my |our )?(?:debt|loan|mortgage)|mortgage|home loan|credit card/i, /mortgage|home loan|\bdebt\b|\bloan\b|credit card/i],
  [/retire|stop work/i, /retire/i],
  [/income of|retirement income|live on|per (?:year|annum) in retirement/i, /retirement income|income (?:in|during) retirement|projection|cash ?flow|pension/i],
  [/tax/i, /\btax\b/i],
  [/estate|will\b|inheritance|leave (?:money|something) to|beneficiar/i, /estate|\bwills?\b|beneficiar|nomination/i],
  [/aged care/i, /aged care/i],
  [/centrelink|age pension/i, /centrelink|age pension/i],
  [/(?:save|saving) for|deposit|holiday|travel|renovat|car\b|education|school fees/i, /saving|cash ?flow|budget|surplus|goal/i],
];
const OBJ_STOP = new Set('want wants would like make sure have with that this they them their your from into about more less able also need needs over before after year years the and for are our can will been being some such what when which while into onto upon very'.split(' '));
const keywordsOf = t => [...new Set(String(t).toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(w => w.length >= 4 && !OBJ_STOP.has(w)))];

function labelValues(line) {
  if (line.includes('\t')) { const c = line.split('\t').map(s => s.trim()); if (c[0] && c.slice(1).some(Boolean)) return { label: c[0], values: c.slice(1).filter(Boolean) }; }
  const m = /^[ \t]*([A-Za-z][A-Za-z ()/'’&-]{1,50}?)[ \t]*[:–][ \t]*(\S.*)$/.exec(line);
  return m ? { label: m[1].trim(), values: [m[2].trim()] } : null;
}


/* ---- v78: fixed insurance rows, income and expenses ---- */
const INS_TYPES = [['Life', /^(?:life|death)/i], ['TPD', /tpd|permanent/i], ['Critical Illness', /critical|trauma/i], ['Income protection', /income protection|salary continuance|^ip$/i]];
const insKind = t => { const x = INS_TYPES.find(([, re]) => re.test(String(t || '').trim())); return x ? x[0] : null; };
const sameFirst = (a, b) => !!a && !!b && String(a).trim().split(/\s+/)[0].toLowerCase() === String(b).trim().split(/\s+/)[0].toLowerCase();
// Four cover rows per client (Life, TPD, Critical Illness, Income protection). A row with nothing found is a $0 placeholder, never a statement of "no cover".
function insuranceRows(F) {
  const people = F.persons && F.persons.length ? F.persons : [null], ins = F.insurance || [], rows = [], used = new Set();
  people.forEach(p => INS_TYPES.forEach(([T]) => {
    const hit = ins.filter(i => insKind(i.type) === T && i.owner && sameFirst(i.owner, p) || insKind(i.type) === T && !i.owner && people.length === 1);
    hit.forEach(h => { used.add(h); rows.push({ item: h, type: T, person: p }); });
    const loose = ins.filter(i => insKind(i.type) === T && !i.owner);
    if (!hit.length && !(people.length > 1 && loose.length)) rows.push({ placeholder: true, type: T, person: p });
  }));
  ins.filter(i => !used.has(i)).forEach(i => rows.push({ item: i, type: insKind(i.type) || i.type, person: i.owner || null, loose: true }));
  return rows;
}
const periodOf = t => {
  const m = /\b(?:per|a|each|every|\/)[ \t]*(week|wk|fortnight|fn|month|mth|annum|year|yr)\b|\b(weekly|fortnightly|monthly|annually|yearly)\b|\bp\.?[ \t]?(a|m|w|f)\.?(?=\s|$|[,;)])|\bpw\b|\bpf\b|\bpm\b|\bpa\b/i.exec(String(t || ''));
  if (!m) return null; const x = (m[1] || m[2] || m[3] || m[0]).toLowerCase();
  return /^(?:w|wk|week|weekly|pw)/.test(x) ? 'week' : /^(?:f|fn|fortnight|fortnightly|pf)/.test(x) ? 'fortnight' : /^(?:m|mth|month|monthly|pm)/.test(x) ? 'month' : 'year';
};
const PER_MULT = { week: 52, fortnight: 26, month: 12, year: 1 };
const annualOf = x => x && x.amount ? Math.round(x.amount * (PER_MULT[x.per] || 1)) : 0;
const INCOME_RE = /\b(age pension|aged pension|disability support pension|carer payment|centrelink(?: payments?)?|jobseeker|family tax benefit|pension (?:income|payments?|drawdowns?)|(?:account[- ]based|retirement|super(?:annuation)?|defined benefit|annuity|lifetime) (?:pension )?(?:income|payments?|drawdowns?)|annuity income|rental income|rent received|net rent|investment income|interest income|dividend income|part[- ]time (?:income|wages)|business income|partner'?s? income|spouse income|other income)\b/i;
const EXPENSE_RE = /\b(living expenses|household expenses|general living(?: costs)?|total (?:annual |monthly |living )?expenses|annual expenses|monthly expenses|annual budget|food and groceries|groceries|utilities|electricity|council rates|water rates|car (?:running )?(?:costs|expenses)|vehicle (?:costs|expenses)|medical (?:costs|expenses)|health(?:care)? (?:costs|expenses)|private health(?: insurance)?|home (?:and contents )?insurance|travel(?: and holidays)?|holidays|entertainment|clothing|telephone|internet|school fees|childcare|rent(?! (?:received|income))(?: paid)?|discretionary spending|lifestyle expenses|essential expenses)\b/i;
const NOT_INCOME_EXP = /\b(?:balance|account value|asset test|income test|deeming|threshold|limit|cap\b|premium|commission|fee\b|loan|mortgage|repayment|contribution|sum insured|cover amount)\b/i;
// A government payment above the couple's maximum rate is not a payment: it is a balance, a threshold or a figure from another row
const GOV_PAY_RE = /age pension|aged pension|centrelink|disability support|carer payment|jobseeker|family tax/i;
const incomePlausible = (type, amount, per) => !GOV_PAY_RE.test(type) || amount * (PER_MULT[per] || 1) <= 50000;
// One fact-find row -> {kind, type, amount, per} or null. Handles "Label: $x per month" and tab rows "Label | $x | monthly"
function incomeExpenseOf(line) {
  if (NOT_INCOME_EXP.test(line)) return null;
  const cells = line.includes('\t') ? line.split('\t').map(c => c.trim()).filter(Boolean) : [line.trim()];
  const label = cells[0] || '', rest = cells.slice(1).join(' ') || line;
  const kind = INCOME_RE.test(label) || (cells.length === 1 && INCOME_RE.test(line)) ? 'income' : (EXPENSE_RE.test(label) || (cells.length === 1 && EXPENSE_RE.test(line))) ? 'expense' : null;
  if (!kind) return null;
  const mm = /\$[ \t]?([\d,]+(?:\.\d{2})?)/.exec(cells.length > 1 ? rest : line.slice(Math.max(0, line.search(kind === 'income' ? INCOME_RE : EXPENSE_RE))));
  if (!mm) return null; const amount = toNum(mm[1]); if (!(amount >= 20 && amount <= 5e6)) return null;
  const nm = (kind === 'income' ? INCOME_RE : EXPENSE_RE).exec(cells.length > 1 ? label : line)[1].replace(/\s+/g, ' ').replace(/^./, c => c.toUpperCase()).replace(/^Aged pension$/i, 'Age Pension');
  const per = periodOf(cells.length > 1 ? rest : line.slice(line.indexOf(mm[0])));
  if (!incomePlausible(nm, amount, per)) return null;
  return { kind, type: nm, amount, per };
}

/* ---- v95: table-aware reader for income, expenses, assets, liabilities, super tables and children ----
   A fact find lays these out as tables: a section heading, a header row of column names, then one row per item.
   This reads the column names (not a fixed word list), so any description is captured, and it cleans the labels. */
const TBL_SEC = [
  ['income', /^(?:cash ?flow )?(?:income|incomes|income sources?|sources of income|other income|annual income|income details)$/i],
  ['expenses', /^(?:cash ?flow )?(?:expenses?|expenditure|living expenses|annual expenses|household expenses|budget|expense details)$/i],
  ['assets', /^(?:lifestyle assets|assets|personal assets|non[- ]super(?:annuation)? assets|other assets|financial assets|assets owned|assets and investments|assets \/ investments|asset details|lifestyle \/ other assets)$/i],
  ['liabilities', /^(?:liabilities|debts|loans|liabilities and debts|debts and liabilities|borrowings|liability details)$/i],
  ['super', /^(?:accumulation(?: ?\/ ?| and | & )?(?:defined benefit )?funds?|super(?:annuation)? (?:funds?|accounts?|balances?)|retirement income streams?|defined benefit funds?|pensions?(?: and annuities)?|account[- ]based pensions?)$/i],
  ['portfolio', /^(?:investment portfolio|investment holdings|portfolio|managed investments|investment details)$/i],
  ['children', /^(?:children(?: ?\/ ?| and | & )?(?:dependants?|dependents?)|dependants?|dependents?|children)$/i],
  ['cashsum', /^cash ?flow summary$/i]
];
const TBL_COL = [   // column heading -> role (first match wins)
  ['code', /\b(?:code|ticker|apir|asx)\b/], ['units', /^units?$/], ['weight', /^(?:weight|proportion|allocation)\b/],
  ['annual', /\bannual|per annum|\bp\.?a\.?$|annually/], ['wk', /^weekly$/], ['fn', /^fortnightly$/], ['mo', /^monthly$/],
  ['freq', /^(?:frequency|freq|period|how often)\b/],
  ['rate', /interest rate|^rate\b|rate \(/], ['ltype', /p ?& ?i\b|interest only|repayment type|loan type|principal/],
  ['repay', /repayment|instal?ment|payment amount/], ['ded', /deductible/],
  ['taxfree', /tax[- ]free/], ['taxable', /taxable/], ['date', /date of balance|as at|\bdate\b/],
  ['balance', /balance|outstanding/], ['amount', /market value|current value|^value$|valuation|worth|amount|regular/],
  ['owner', /^(?:owner|client|owned by|held by|who|member)$/],
  ['rel', /^relationship$/], ['dob', /date of birth|^dob$/], ['age', /^age$/], ['dep', /dependent\??$|dependant\??$/],
  ['desc', /description|^item$|details|investment name|^fund$|^name$|loan|debt|asset|source|expense|income|account|product|provider/],
  ['type', /^type$|category|class/]
];
const colRole = h => { const x = String(h).toLowerCase().replace(/[^a-z0-9/&%?. ()]+/g, ' ').replace(/\s+/g, ' ').trim(); const r = TBL_COL.find(([, re]) => re.test(x)); return r ? r[0] : null; };
const tblNone = c => /^(?:none|not|nil|n\/a|-+)(?: recorded| held| applicable)?$/i.test(String(c).trim());
const tblMoney = s => { const m = /(\(?)-?\$?[ \t]?(\d[\d,]*(?:\.\d+)?)/.exec(String(s || '').replace(/−/g, '-')); if (!m || !/\d/.test(m[2])) return null; const v = parseFloat(m[2].replace(/,/g, '')); return isFinite(v) ? v : null; };
const tblHasMoney = s => /\$[ \t]?\d|\b\d{1,3}(?:,\d{3})+\b/.test(String(s));
const tblPeriod = s => {
  const x = String(s || '').toLowerCase();
  if (/fortnight/.test(x)) return { per: 'fortnight', mult: 26 }; if (/week/.test(x)) return { per: 'week', mult: 52 };
  if (/month/.test(x)) return { per: 'month', mult: 12 }; if (/quarter/.test(x)) return { per: 'year', mult: 4 };
  if (/half|six[- ]month|bi-?annual|semi/.test(x)) return { per: 'year', mult: 2 }; if (/year|annual|p\.?a\b|pa\b/.test(x)) return { per: 'year', mult: 1 };
  if (/daily|day/.test(x)) return { per: 'year', mult: 365 }; return null;
};
const tblTitle = s => String(s).trim().replace(/\s+/g, ' ').replace(/\b([A-Za-z][A-Za-z'’]*)\b/g, w => {
  if (/^[A-Z]{2,5}$/.test(w) && !/^(?:INVESTMENT|LOAN|HOME)$/.test(w)) return w;            // keep short acronyms (TPD, ATO, NAB)
  if (/^(?:and|of|the|in|for|to|on|a)$/i.test(w)) return w.toLowerCase();
  return w[0].toUpperCase() + w.slice(1).toLowerCase();
}).replace(/^./, c => c.toUpperCase());
// "Living Expenses - Home & Utilities" -> "Living Expenses: Home & Utilities";  "Groceries - Groceries" -> "Groceries";  "Other Income - Salary" -> "Salary"
function tblCleanLabel(raw, section) {
  let t = String(raw || '').replace(/[\u2028\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return { type: '', category: null };
  let parts = t.split(/\s+[-–—]\s+/).map(x => x.trim()).filter(Boolean);
  const norm = x => x.toLowerCase().replace(/[^a-z]+/g, '');
  const stripS = x => norm(x).replace(/(?:expenses?|incomes?|payments?|costs?)$/, '');
  let head = parts[0], tail = parts.length > 1 ? parts.slice(1).join(' - ') : null;
  if (tail && (norm(head) === norm(tail) || stripS(head) === stripS(tail) && stripS(head))) tail = null;
  if (tail && /^(?:other(?: (?:income|loans?|expenses?|assets?|debts?))?|income|expenses?|miscellaneous|general)$/i.test(head)) { head = tail; tail = null; }
  const fix = x => (/[a-z]/.test(x) ? x : tblTitle(x));        // ALL CAPS becomes Title Case; mixed case is kept as written
  head = fix(head); if (tail) tail = fix(tail).replace(/\b(Personal|Medical|Entertainment|Eating-out|Transport|Auto|Insurance|Financial|Home|Utilities)\b/g, w => w[0].toUpperCase() + w.slice(1));
  tail = tail ? tail.replace(/(^|[ &/-])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : null;
  return { type: tail ? `${head}: ${tail}` : head, category: tail || null };
}
function readTables(lines, persons, src) {
  const out = { incomes: [], expenses: [], assets: [], liabilities: [], funds: [], children: [], totals: [], found: {} };
  const first = n => String(n || '').trim().split(/\s+/)[0].toLowerCase();
  const ownerOf = c => {
    const x = String(c || '').replace(/[\u2028\u00a0]+/g, ' ').trim(); if (!x || tblNone(x)) return null;
    if (/^(?:joint|both|household|couple|jointly)$/i.test(x)) return 'Joint';
    const hit = persons.find(p => first(p) === first(x) || (x.length > 2 && p.toLowerCase().includes(x.toLowerCase())));
    return hit || (/^[A-Z][a-z'’-]+(?: [A-Z][a-z'’-]+){0,2}$/.test(x) ? x : null);
  };
  let sec = null, hdr = null, ded = null, curOwner = null, assetClass = null;
  const secFound = k => { out.found[k] = true; };
  lines.forEach((raw, i) => {
    const cells = String(raw).replace(/[\u2028\u00a0]+/g, ' ').split('\t').map(s => s.trim()), ne = cells.filter(Boolean);
    if (!ne.length) return;
    const text = ne.join(' ');
    // ----- headings (a single cell, short, no money)
    if (ne.length === 1 && !/\$/.test(text) && text.split(/\s+/).length <= 8 && !/[.!?]$/.test(text)) {
      if (tblNone(text)) return;                                                   // a lone "Not Recorded" row does not end the table
      const s = TBL_SEC.find(([, re]) => re.test(text));
      if (s) { sec = s[0]; hdr = null; ded = null; curOwner = null; assetClass = null; return; }
      if (sec === 'liabilities' && /^(?:non[- ]?)?deductible$/i.test(text)) { ded = !/^non/i.test(text); return; }
      if (sec === 'portfolio') { const o = ownerOf(text); if (o && persons.some(p => first(p) === first(o))) curOwner = o; else assetClass = text; return; }
      sec = null; hdr = null; return;
    }
    if (!sec || ne.length < 2) return;
    // ----- column header row: two or more recognised column names and no amounts
    if (!tblHasMoney(text) && !/\d/.test(text.replace(/\bp\.?a\.?\b/gi, ''))) {
      const roles = ne.map(colRole);
      if (roles.filter(Boolean).length >= 2 && roles.filter(Boolean).length >= ne.length - 1) { hdr = { cols: ne, roles }; return; }
    }
    if (!hdr) return;
    if (ne.every(c => tblNone(c) || /^\$?$/.test(c))) return;                      // "None Recorded" / "Not Recorded" placeholder rows
    const lbl = ne[0];
    // ----- total rows: kept to cross-check what was read
    if (/^(?:grand )?(?:sub-?)?total\b/i.test(lbl) || /^total\b/i.test(text)) {
      const m = ne.slice(1).map(tblMoney).filter(v => v !== null);
      if (m.length && sec !== 'super' && !/investment assets/i.test(lbl)) out.totals.push({ section: sec, label: lbl.replace(/:$/, ''), stated: m[m.length - 1], src: src(i), sub: ded === null ? null : ded ? 'deductible' : 'non-deductible' });
      return;
    }
    if (/^(?:net|surplus|deficit|shortfall)\b/i.test(lbl)) return;
    // ----- cash flow summary: Income / Expenses annual figures
    if (sec === 'cashsum') {
      const m = ne.slice(1).map(tblMoney).filter(v => v !== null);
      if (/^(?:income|expenses?)$/i.test(lbl) && m.length >= 2) out.totals.push({ section: /^inc/i.test(lbl) ? 'income' : 'expenses', label: 'Cash flow summary', stated: m[m.length - 1], src: src(i), summary: true });
      return;
    }
    // ----- map the row onto the header (cell by cell when the counts agree; otherwise by recognisable content)
    const row = {};
    if (ne.length === hdr.cols.length) hdr.roles.forEach((r, k) => { if (r && row[r] === undefined) row[r] = ne[k]; });
    else {
      let k = 0; const o = ownerOf(ne[0]); if (hdr.roles.includes('owner') && o) { row.owner = ne[0]; k = 1; }
      const money = ne.slice(k).filter(c => tblHasMoney(c) || /^-?\d[\d,.]*$/.test(c)), words = ne.slice(k).filter(c => !money.includes(c) && !/^[\d.]+%$/.test(c));
      row.desc = words[0]; if (words[1]) row.type = words[1]; if (money.length) { row.amount = money[0]; row.balance = money[money.length - 1]; if (money.length > 1) row.annual = money[money.length - 1]; }
      const pc = ne.find(c => /^[\d.]+%$/.test(c)); if (pc) row.rate = pc; const fq = ne.find(c => tblPeriod(c) && !tblHasMoney(c)); if (fq) row.freq = fq;
    }
    const owner = ownerOf(row.owner) || curOwner;
    let desc = row.desc || row.type || '', cat = row.desc && row.type ? row.type : null;
    if (!desc || tblNone(desc) || /^\$?[\d,.]+$/.test(desc)) return;
    const s = src(i);
    if (sec === 'income' || sec === 'expenses') {
      const regular = tblMoney(row.amount), annualStated = tblMoney(row.annual);
      let per = tblPeriod(row.freq), amount = regular;
      if (amount === null && annualStated !== null) { amount = annualStated; per = { per: 'year', mult: 1 }; }
      if (amount === null || amount <= 0) return;
      if (!per && annualStated) { const r = annualStated / amount, m = [[52, 'week'], [26, 'fortnight'], [12, 'month'], [1, 'year']].find(([mu]) => Math.abs(r - mu) < 0.02 * mu); per = m ? { per: m[1], mult: m[0] } : { per: 'year', mult: 1 }; }
      if (!per) per = { per: 'year', mult: 1 };
      let a = amount, p = per.per;
      if (per.mult !== PER_MULT[per.per]) { a = amount * per.mult; p = 'year'; }       // quarterly, half-yearly: stated as an annual figure
      const clean = tblCleanLabel(desc, sec), annual = Math.round(a * (PER_MULT[p] || 1));
      const item = { type: clean.type, category: clean.category || cat, amount: a, per: p, owner, annual, s: true, src: s };
      if (annualStated !== null && Math.abs(annualStated - annual) > Math.max(2, annual * 0.005)) item.note = `The document's own annual figure (${fmt$(annualStated)}) differs from ${fmt$(amount)} ${row.freq || ''} (${fmt$(annual)}).`.replace(/\s+\)/, ')');
      if (sec === 'income') { if (/\b(?:salary|wages?|employment)\b/i.test(clean.type)) item.salary = true; out.incomes.push(item); secFound('income'); }
      else { if (/mortgage|loan|repayment/i.test(desc)) item.debtService = true; out.expenses.push(item); secFound('expenses'); }
      return;
    }
    if (sec === 'assets' || sec === 'portfolio') {
      const v = tblMoney(row.amount ?? row.balance); if (v === null || v <= 0) return;
      let type = tblCleanLabel(desc, sec).type, category = cat ? tblTitle(cat) : (sec === 'portfolio' ? tblTitle(assetClass || 'Investment') : null);
      if (sec === 'portfolio') { category = `Investments: ${category.replace(/^Investments?:?\s*/i, '') || 'Portfolio'}`.replace(/: Portfolio$/, ''); if (row.code && !tblNone(row.code)) type += ` (${row.code})`; }
      if (/^life ?style$/i.test(category || '')) category = 'Lifestyle';
      out.assets.push({ type, category, amount: v, owner, units: row.units ? tblMoney(row.units) : undefined, s: true, src: s }); secFound('assets'); return;
    }
    if (sec === 'liabilities') {
      const bal = tblMoney(row.balance ?? row.amount); if (bal === null || bal <= 0) return;
      const rep = tblMoney(row.repay), repPer = tblPeriod(row.repay);
      const clean = tblCleanLabel(desc, sec), rate = row.rate && /\d/.test(row.rate) ? parseFloat(String(row.rate).replace(/[^\d.]/g, '')) : null;
      const lt = row.ltype && !tblNone(row.ltype) ? (/interest only|^io$/i.test(row.ltype) ? 'Interest only' : /p ?& ?i|principal/i.test(row.ltype) ? 'Principal & interest' : tblTitle(row.ltype)) : null;
      const dd = row.ded && !tblNone(row.ded) && !/^n\/a$/i.test(row.ded) ? row.ded : (ded === null ? null : ded ? 'Deductible' : 'Non-deductible');
      const item = { type: clean.type, amount: bal, owner, rate, loanType: lt, repayment: rep && rep > 0 ? rep : null, repaymentPer: rep && repPer ? repPer.per : null, deductible: dd, s: true, src: s };
      if (/investment|rental|margin/i.test(clean.type) && /^Non-deductible$/i.test(dd || '')) item.note = 'Listed as non-deductible, but an investment loan is normally tax deductible. Confirm with the client.';
      out.liabilities.push(item); secFound('liabilities'); return;
    }
    if (sec === 'super') {
      const bal = tblMoney(row.balance ?? row.amount); if (bal === null || bal < 1000) return;
      out.funds.push({ fund: tblCleanLabel(desc, sec).type, balance: bal, owner, asAt: row.date && !tblNone(row.date) ? row.date : undefined, taxable: tblMoney(row.taxable) ?? undefined, taxFree: tblMoney(row.taxfree) ?? undefined, s: true, src: s }); secFound('funds'); return;
    }
    if (sec === 'children') {
      if (!row.rel && !row.dob) return;
      out.children.push({ name: desc, relationship: row.rel || null, dob: row.dob || null, dependent: row.dep || null, src: s }); secFound('children');
    }
  });
  return out;
}

// Extract observations from one document. Every observation keeps its source (document, page, line).
function extractDocFacts(doc, st) {
  const lines = doc.text.replace(/\r\n?/g, '\n').split('\n');
  const pages = doc.meta && Array.isArray(doc.meta.pageOfLine) && doc.meta.pageOfLine.length === lines.length ? doc.meta.pageOfLine : buildPageMap(lines, null).pages;
  const src = i => ({ doc: doc.name, docId: doc.id, type: doc.type, page: pages ? pages[i] : null, line: i + 1 });
  const obs = [], funds = [], insurance = [], liabilities = [], incomes = [], expenses = [], objectives = [], requested = [], advisers = [], warnings = [], givenCol = [], surCol = [];
  let persons = [];
  const docFundM = FUND_NAME_RE.exec(doc.text.slice(0, 4000)); const docFund = docFundM ? docFundM[1].trim() : null;
  let mode = null, blanks = 0;
  lines.forEach((raw, i) => {
    const l = raw.replace(/\u00a0/g, ' '), t = l.trim();
    if (!t) { if (++blanks >= 2) mode = null; return; }
    blanks = 0;
    const words = t.split(/\s+/).length, headingLike = words <= 8 && !/[.!?]$/.test(t) && !/\$|\d{2,}/.test(t) && !l.includes('\t');
    if (headingLike && OBJ_HEAD.test(t)) { mode = 'obj'; return; }
    if (headingLike && REQ_HEAD.test(t)) { mode = 'req'; return; }
    if (headingLike && mode && !/^[-•*–]/.test(t) && (isHeadingText(t) || /:$/.test(t))) mode = null;
    const bullet = /^[-•*–]|^\d{1,2}[.)]\s/.test(t);
    if (mode && !bullet && labelValues(l) && FACT_FIELDS.some(f => f.re.test(labelValues(l).label))) mode = null;
    let item = t.replace(/^[-•*–\d.)\s]+/, '').replace(/\t+/g, ' – ').trim();
    // a table header row (Priority – Goal – Amount – Timeframe – Status) is not a goal; a trailing status cell is not part of the goal
    if (mode === 'obj' && (/^(?:priority|no\.?|#)\s*[–-]\s*(?:goal|objective)/i.test(item) || (/\b(?:goal|objective)s?\b/i.test(item) && /\b(?:timeframe|time frame|status|measure)\b/i.test(item) && l.includes('\t')))) return;
    item = item.replace(/\s*[–-]\s*(?:agreed|pending|complete[d]?|ongoing|not started|in progress|open|achieved|new|review|met|unmet)\s*$/i, '').trim();
    if (mode === 'obj' && item.length >= 8 && item.length <= 250) objectives.push({ text: item, src: src(i) });
    if (mode === 'req' && item.length >= 6 && item.length <= 250) requested.push({ text: item, src: src(i) });
    // Two-row fact-find tables: a header row of labels ("Date of Birth | Age | ANB | Date of Birth | Age | ANB") above a row of values; the n-th repeat of a label is the n-th client
    if (l.includes('\t') && !/\d/.test(t)) {
      const hc = l.split('\t').map(x => x.trim());
      const labelled = hc.filter(c => c && FACT_FIELDS.some(f => f.re.test(c)));
      if (labelled.length >= 1 || hc.some(c => /^given names?|^surname$|^family name$|^last name$/i.test(c))) if (hc.filter(Boolean).every(c => FACT_FIELDS.some(f => f.re.test(c)) || /^(?:anb|gender|sex|title|status|client|partner|preferred name|given names?\s*(?:\(s\))?|surname|family name|last name|first names?)$/i.test(c))) {
        let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
        const vr = j < lines.length && lines[j].includes('\t') ? lines[j].split('\t').map(x => x.trim()) : null;
        if (vr && !hc.filter(Boolean).every(c => vr[hc.indexOf(c)] === undefined)) {
          const seen = {};
          hc.forEach((c, k) => {
            if (!c || !vr[k]) return;
            if (/^given names?\s*(?:\(s\))?$|^first names?$|^christian names?$/i.test(c)) { givenCol.push(vr[k].trim()); return; }
            if (/^(?:surname|family name|last name)$/i.test(c)) { surCol.push(vr[k].trim()); return; }
            const f = FACT_FIELDS.find(f => f.re.test(c)); if (!f) return;
            const ord = (seen[f.key] = (seen[f.key] || 0) + 1);
            const val = f.parse(vr[k], st);
            if (f.key === 'dob' && val === null) { const um = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(vr[k]); if (um && +um[2] > 12 && +um[1] <= 12) warnings.push({ kind: 'us-date', text: vr[k], src: src(j), person: persons[ord - 1] || `Client ${ord}` }); }
            if (val === null || val === undefined) return;
            obs.push({ key: f.key, value: val, person: f.key === 'name' ? val : persons[ord - 1] || `Client ${ord}`, src: src(j) });
          });
        }
      }
    }
    // Labelled values (table rows or "Label: value")
    const lv = labelValues(l);
    if (lv && /^(?:(?:financial|your|senior|lead)[ \t]+)?(?:adviser|advisor|planner)(?:[ \t]+name)?$|^paraplanner$|^prepared by$|^authori[sz]ed representative$/i.test(lv.label)) lv.values.forEach(v => nameRuns(v).forEach(n => advisers.push(n.name)));
    if (lv) {
      for (const f of FACT_FIELDS) {
        if (!f.re.test(lv.label)) continue;
        lv.values.forEach((v, k) => {
          const val = f.parse(v, st);
          if (val === null || val === undefined) return;
          if (f.key === 'name') { if (!persons.includes(val)) persons.push(val); }
          obs.push({ key: f.key, value: val, person: f.key === 'name' ? val : (lv.values.length > 1 ? persons[k] || `Client ${k + 1}` : null), src: src(i) });
        });
        break;
      }
    } else {
      for (const [key, re] of FREE_FACTS) {
        const m = re.exec(l); if (!m) continue;
        const f = FACT_FIELDS.find(x => x.key === key), val = f.parse(m[1], st);
        if (val !== null && val !== undefined) obs.push({ key, value: val, person: null, src: src(i), free: true });
      }
    }
    // Super funds and balances
    if (!/contribution|fee|premium|insurance|cover\b/i.test(l)) {
      const fm = FUND_NAME_RE.exec(l) || (doc.type !== 'request' && PRODUCT_ONE_RE.exec(l)), money = moneyOf(l);
      if (money && money >= 1000 && (fm || (doc.type === 'super' && /closing balance|account balance|total balance|withdrawal (?:benefit|value)|your balance|portfolio value|total value|current balance/i.test(l)))) {
        const fund = fm ? fm[1].trim() : docFund || doc.name.replace(/\.[^.]+$/, '');
        if (!funds.some(x => x.fund === fund && x.balance === money)) funds.push({ fund, balance: money, src: src(i) });
      }
    }
    // Insurance cover
    const im = /\b(life|death|TPD|total (?:and|&) permanent disab\w*|income protection|salary continuance|trauma)\b[^\n$]{0,50}?\$[ \t]?([\d,]+)/i.exec(l);
    // "Life Style | Physical GOLD | $31,846" is an asset row, not life cover; a lump sum under $10,000 is a premium or commission
    const lumpOk = (t, a) => t === 'Income protection' ? a >= 300 : a >= 10000;
    if (im && !/premium|commission|life ?style|lifestyle|contents|jewell|vehicle/i.test(l.slice(0, im.index + im[0].length + 20)) && lumpOk(/^(?:life|death)/i.test(im[1]) ? 'Life' : /tpd|permanent/i.test(im[1]) ? 'TPD' : /trauma/i.test(im[1]) ? 'Trauma' : 'Income protection', toNum(im[2]))) {
      const type = /^(?:life|death)/i.test(im[1]) ? 'Life' : /tpd|permanent/i.test(im[1]) ? 'TPD' : /trauma/i.test(im[1]) ? 'Trauma' : 'Income protection';
      const fm = FUND_NAME_RE.exec(l);
      insurance.push({ type, amount: toNum(im[2]), fund: fm ? fm[1].trim() : (/inside|within|through|via|held in/i.test(l) ? docFund : null), owner: persons.find(n => new RegExp('\\b' + n.split(' ')[0] + '\\b').test(l)) || undefined, src: src(i) });
      const rest = l.slice(im.index + im[0].length), im2 = /\b(life|death|TPD|income protection|trauma)\b[^\n$]{0,30}?\$[ \t]?([\d,]+)/i.exec(rest);
      if (im2) insurance.push({ type: /^(?:life|death)/i.test(im2[1]) ? 'Life' : /tpd/i.test(im2[1]) ? 'TPD' : /trauma/i.test(im2[1]) ? 'Trauma' : 'Income protection', amount: toNum(im2[2]), fund: fm ? fm[1].trim() : (/inside|within|through|via|held in/i.test(l) ? docFund : null), src: src(i) });
    }
    // Liabilities
    const lm = /\b(home loan|mortgage|investment (?:property )?loan|personal loan|car loan|credit cards?|margin loan|HECS|HELP debt|line of credit|business loan)\b[^\n$]{0,40}\$[ \t]?([\d,]+)/i.exec(l);
    if (lm && !/\b(?:proposed|repayments?|payments?|final expenses|funeral|needs?)\b/i.test(l.slice(0, lm.index + lm[1].length + 1)) && !/\bpayments?\b/i.test(lm[0]) && !/centrelink|age pension|aged pension|jobseeker|carer payment/i.test(l)) {
      // a loan row usually carries repayment, rate and balance together: the balance is the largest dollar figure in the row
      const amts = (l.match(/\$[ \t]?[\d,]+(?:\.\d{2})?/g) || []).map(x => toNum(x.replace(/[$ \t]/g, ''))).filter(v => v > 0);
      const amt = l.includes('\t') && amts.length > 1 ? Math.max(...amts) : toNum(lm[2]);
      if (amt >= 500) liabilities.push({ type: lm[1].replace(/^./, c => c.toUpperCase()), amount: amt, src: src(i) });
    }
    // Income and expenses: fact-find, request and needs documents only (not statements or quotes)
    if (/^(?:factfind|request|risk|other|income)$/.test(doc.type) && !/^[A-Z ]{6,}$/.test(t)) {
      const ie = incomeExpenseOf(l);
      if (ie) (ie.kind === 'income' ? incomes : expenses).push({ type: ie.type, amount: ie.amount, per: ie.per, src: src(i) });
    }
  });
  // Advice areas: whole text of a request document; otherwise only the "advice required" items
  const reqStruct = doc.type === 'request' ? requestStructure(doc.text) : null;
  if (reqStruct && reqStruct.structured) { objectives.length = 0; reqStruct.goals.forEach(g => objectives.push({ text: g, src: src(Math.max(0, doc.text.split('\n').findIndex(x => x.includes(g)))) })); }
  const areaText = doc.type === 'request' ? (reqStruct && reqStruct.structured ? [reqStruct.adviceProse, ...reqStruct.scopeIn, ...reqStruct.retain.map(r => r[0])].join('\n') : doc.text) : requested.map(r => r.text).join('\n');
  const areas = ADVICE_AREAS.filter(([, re]) => re.test(areaText)).map(([area, re]) => {
    const ln = areaText.split('\n').findIndex(x => re.test(x));
    const r = doc.type === 'request' ? src(Math.max(0, doc.text.split('\n').findIndex(x => re.test(x)))) : (requested[Math.max(0, ln)] || {}).src;
    return { area, src: r || src(0) };
  });
  const amounts = {};
  // a structured request states its amounts in the advice itself: read only that, so a home-sale or questionnaire figure is not taken as a rollover
  const amtFor = key => key === 'rollover' && reqStruct && reqStruct.structured && reqStruct.adviceProse ? reqStruct.adviceProse : doc.text;
  if (doc.type === 'request') for (const [key, label, re] of REQ_AMOUNTS) { const amtText = amtFor(key), m = re.exec(amtText); if (m && !(key === 'rollover' && /contribut|home[- ]sale|proceeds|surplus|downsiz|questionnaire|\bNCC\b/i.test(m[0]))) { const a = { label, value: toNum(m[1]), src: src(Math.max(0, doc.text.split('\n').findIndex(x => x.includes(m[0].slice(0, 20))))) };
    const per = /^[^\n]{0,25}?\b(?:per|a|each|\/)[ \t]*(month|mth|fortnight|week|annum|year|p\.?a\.?)/i.exec(amtText.slice(m.index + m[0].length)); if (per) a.per = /month|mth/i.test(per[1]) ? 'month' : /fortnight/i.test(per[1]) ? 'fortnight' : /week/i.test(per[1]) ? 'week' : 'year';
    amounts[key] = a; } }
  // People referred to by first name in advice sentences ("Nicole by making a $5,000…", "Daniel and Brook want to retire"): compared with the SOA's client in the audit
  const given = new Map();
  for (const gm of doc.text.matchAll(/(?:^|[\n\t•\-–]\s*|\.\s+|,\s+)([A-Z][a-z]{2,})(?=,? (?:and|&) [A-Z][a-z]{2,}\b|, (?:we|you|by|your)\b| by (?:making|rolling|salary|contribut)| you (?:would|may|have|are|will|should|currently)| wants? to| would like)/g)) {
    const n = gm[1]; if (!GIVEN_NAMES.has(n.toLowerCase()) || NAME_STOP.has(n.toLowerCase())) continue; given.set(n, (given.get(n) || 0) + 1);
  }
  for (const gm of doc.text.matchAll(/(?:^|[\n\t•\-–]\s*|\.\s+)([A-Z][a-z]{2,})(?= by (?:making|rolling|salary|contribut)|,? and ([A-Z][a-z]{2,}) (?:want|would like|wish|plan))/g)) {
    for (const n of [gm[1], gm[2]].filter(Boolean)) { if (NAME_STOP.has(n.toLowerCase()) || ORG_NOUNS.has(n.toLowerCase()) || COMMON_WORDS.has(n.toLowerCase())) continue; given.set(n, (given.get(n) || 0) + 1); }
  }
  if (given.size) warnings.push({ kind: 'other-name', names: [...given.keys()], src: src(0) });
  // Fact finds that split the name into Given Name(s) and Surname rows: assemble the full legal name per column, in column order
  if (givenCol.length) {
    const assembled = givenCol.map((g, k) => { const sur = surCol[k] || surCol[surCol.length - 1] || ''; const nm = `${g} ${sur}`.replace(/\s+/g, ' ').trim(); return /^[A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){1,3}$/.test(nm) ? nm : null; }).filter(Boolean);
    const flk = n => { const w = n.split(' '); return (w[0] + ' ' + w[w.length - 1]).toLowerCase(); };
    persons = [...assembled, ...persons.filter(p => !assembled.some(a => flk(a) === flk(p)))];
    assembled.forEach(nm => obs.unshift({ key: 'name', value: nm, person: nm, src: src(0), legal: true }));
  }
  // "Client 1" / "Client 2" columns of this document are its first- and second-named clients
  obs.forEach(o => { const cm = /^Client (\d)$/.exec(o.person || ''); if (cm && persons[+cm[1] - 1]) o.person = persons[+cm[1] - 1]; });
  warnings.forEach(w => { const cm = /^Client (\d)$/.exec(w.person || ''); if (cm && persons[+cm[1] - 1]) w.person = persons[+cm[1] - 1]; });
  // Any date written month-first anywhere in the source ("06/24/1980") is a data-entry error that will be mis-read as a different date
  for (const dm of doc.text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) if (+dm[2] > 12 && +dm[1] <= 12 && !warnings.some(w => w.text === dm[0])) warnings.push({ kind: 'us-date', text: dm[0], src: src(doc.text.slice(0, dm.index).split('\n').length - 1) });
  // v95: table-aware reading of income, expenses, assets, debts, super tables and children. Where a document has such a table, it replaces the word-list guesses for that item type.
  const assets = [], checks = [];
  if (/^(?:factfind|request|risk|other|income)$/.test(doc.type)) {
    const TB = readTables(lines, persons, src);
    if (TB.found.income) { incomes.length = 0; incomes.push(...TB.incomes); TB.incomes.filter(x => x.salary && x.owner && x.owner !== 'Joint').forEach(x => obs.push({ key: 'salary', value: x.annual, person: x.owner, src: x.src })); }
    if (TB.found.expenses) { expenses.length = 0; expenses.push(...TB.expenses); }
    if (TB.found.liabilities) { liabilities.length = 0; liabilities.push(...TB.liabilities); }
    if (TB.found.funds) { funds.length = 0; funds.push(...TB.funds); }
    assets.push(...TB.assets);
    if (TB.children.length) obs.push({ key: 'dependants', value: TB.children.length, person: null, src: TB.children[0].src, evidence: 'children listed' });
    // each total the document states is compared with the sum of what was read
    const sumOf = (arr, f) => Math.round(arr.reduce((a, x) => a + f(x), 0));
    for (const t of TB.totals) {
      let computed = null;
      if (t.section === 'income' && TB.incomes.length) computed = sumOf(TB.incomes, x => x.annual);
      else if (t.section === 'expenses' && TB.expenses.length) computed = sumOf(TB.expenses, x => x.annual);
      else if (t.section === 'assets' && /assets/i.test(t.label)) computed = sumOf(TB.assets.filter(x => !/^Investments: /.test(x.category || '')), x => x.amount);
      else if (t.section === 'liabilities' && /deductible|liabilit|debt/i.test(t.label)) computed = sumOf(TB.liabilities.filter(x => !t.sub || (t.sub === 'deductible') === /^Deductible$/i.test(x.deductible || '')), x => x.amount);
      if (computed !== null) checks.push({ section: t.section, label: t.label, stated: t.stated, computed, ok: Math.abs(computed - t.stated) <= Math.max(2, t.stated * 0.002), src: t.src });
    }
  }
  // "you selected a Growth risk profile" under a heading "Risk Profile - Emily"
  let rpWho = null;
  lines.forEach((raw, i) => {
    const h = /^\s*risk profile\s*[-–]\s*([A-Za-z]+)\s*$/i.exec(raw); if (h) { rpWho = h[1]; return; }
    const m = /you (?:have )?selected an? ([A-Za-z ]{3,30}?) risk profile/i.exec(raw);
    if (m) { const v = profileOf(m[1], st); if (v && v.name) obs.push({ key: 'riskProfile', value: v, person: rpWho && !/^joint$/i.test(rpWho) ? (persons.find(p => p.split(' ')[0].toLowerCase() === rpWho.toLowerCase()) || rpWho) : null, src: src(i) }); }
  });
  return { persons, obs, funds, insurance, liabilities, incomes, expenses, assets, checks, objectives, requested, areas, amounts, advisers, warnings };
}

// Convert a local-AI extraction (JSON) into the same observation format
function aiToFacts(doc, j, st) {
  const out = { persons: [], obs: [], funds: [], insurance: [], liabilities: [], incomes: [], expenses: [], objectives: [], requested: [], areas: [], amounts: {} };
  if (!j || typeof j !== 'object') return out;
  const s = { doc: doc.name, docId: doc.id, type: doc.type, page: null, line: null, ai: true };
  const aiSrc = (x, fallback = s) => {
    const ev = x && typeof x === 'object' ? String(x.evidence || '').trim() : '';
    const pg = x && typeof x === 'object' && Number.isFinite(+x.page) ? +x.page : null;
    return ev || pg ? { ...fallback, page: pg, evidence: ev || null } : fallback;
  };
  const num = v => { const n = typeof v === 'number' ? v : toNum(String(v || '').replace(/[^\d.,]/g, '')); return isFinite(n) && n > 0 ? n : null; };
  // A document about one person ("TAL Quote - Emily.pdf") owns every nameless fact in it
  const docFirst = (GIVEN_NAMES.size ? String(doc.name).match(/\b[A-Z][a-z]{2,}\b/g) || [] : []).find(w => GIVEN_NAMES.has(w.toLowerCase())) || null;
  const named = (Array.isArray(j.clients) ? j.clients : []).map(c => FACT_FIELDS[0].parse(String((c && c.name) || ''), st)).filter(Boolean);
  const ownerFor = p => p || (named.length === 1 ? named[0] : null) || (docFirst ? out.persons.find(n => n.split(' ')[0] === docFirst) || docFirst : null);
  for (const c of Array.isArray(j.clients) ? j.clients : []) {
    if (!c || typeof c !== 'object') continue;
    const nm = FACT_FIELDS[0].parse(String(c.name || ''), st); if (nm) { out.persons.push(nm); out.obs.push({ key: 'name', value: nm, person: nm, src: s }); }
    const p = nm || ownerFor(null);
    const dob = c.dob ? FACT_FIELDS[1].parse(String(c.dob), st) : null; if (dob) out.obs.push({ key: 'dob', value: dob, person: p, src: s });
    if (num(c.age) && c.age >= 16 && c.age <= 110) out.obs.push({ key: 'age', value: Math.round(num(c.age)), person: p, src: s });
    if (c.occupation) out.obs.push({ key: 'occupation', value: String(c.occupation).slice(0, 60), person: p, src: s });
    if (num(c.salary) >= 5000) out.obs.push({ key: 'salary', value: num(c.salary), person: p, src: s });
    if (num(c.retirementAge) >= 40 && num(c.retirementAge) <= 80) out.obs.push({ key: 'retireAge', value: Math.round(num(c.retirementAge)), person: p, src: s });
  }
  if (j.maritalStatus) { const m = FACT_FIELDS[3].parse(String(j.maritalStatus), st); if (m) out.obs.push({ key: 'marital', value: m, person: null, src: s }); }
  if (j.dependants !== undefined && j.dependants !== null && /^\d+$/.test(String(j.dependants))) out.obs.push({ key: 'dependants', value: +j.dependants, person: null, src: s });
  if (j.riskProfile) { const rp = profileOf(`${j.riskProfile.name || ''} ${j.riskProfile.growth ? j.riskProfile.growth + '% growth' : ''}`, st); if (rp) out.obs.push({ key: 'riskProfile', value: rp, person: null, src: s }); }
  const evOf = x => String((x && typeof x === 'object' && x.evidence) || '');
  // Plausibility: a contribution, premium or insurance line is not a fund balance; a figure under $1,000 is not a balance
  const notFund = f => /employer (?:super|contribution)|\bSG\b|super(?:annuation)? guarantee|contribution|premium|insurance|commission|salary|income/i.test(`${f.fund} ${evOf(f)}`) || num(f.balance) < 1000;
  for (const f of Array.isArray(j.superFunds) ? j.superFunds : []) if (f && f.fund && num(f.balance) && !notFund(f)) out.funds.push({ fund: String(f.fund).slice(0, 60), balance: num(f.balance), owner: f.owner ? String(f.owner).slice(0, 80) : null, account: f.account ? String(f.account).slice(0, 80) : null, asAt: f.asAt ? String(f.asAt).slice(0, 30) : null, src: aiSrc(f) });
  // Plausibility: lump-sum cover under $10,000 is a premium or commission, not a sum insured; evidence that names a lifestyle asset, premium or commission is not cover
  const notCover = f => { const t = /life|death/i.test(f.type) ? 'Life' : /tpd/i.test(f.type) ? 'TPD' : /trauma/i.test(f.type) ? 'Trauma' : 'IP'; const a = num(f.amount), ev = evOf(f);
    if (/life ?style|premium|commission|per (?:year|annum|month)|p\.a\.|\bpa\b|gold|jewell|vehicle|contents|boat|caravan/i.test(ev)) return true;
    if (t !== 'IP' && a < 10000) return true; if (t === 'IP' && (a < 300 || a > 1500000)) return true; return false; };
  for (const f of Array.isArray(j.insurance) ? j.insurance : []) if (f && num(f.amount) && !notCover(f)) out.insurance.push({ type: /life|death/i.test(f.type) ? 'Life' : /tpd/i.test(f.type) ? 'TPD' : /trauma/i.test(f.type) ? 'Trauma' : 'Income protection', amount: num(f.amount), fund: f.fund || null, owner: f.owner ? String(f.owner).slice(0, 80) : null, src: aiSrc(f) });
  // Plausibility: proposed borrowings, needs-analysis items and repayment amounts are not existing debts; the balance is the largest figure in the evidence
  const INCOME_WORDS = /centrelink|age pension|aged pension|disability support|carer payment|jobseeker|pension (?:income|payment)|\bbenefit\b|allowance|salary|wages?|rental income|dividend|interest income/i;
  const notDebt = f => /proposed|new loan|final expenses|funeral|needs?|shortfall|repayment|payments?|monthly|per month|instal/i.test(`${f.type} ${evOf(f)}`) || INCOME_WORDS.test(String(f.type)) || num(f.amount) < 500;
  for (const f of Array.isArray(j.liabilities) ? j.liabilities : []) { if (!f || !f.type || !num(f.amount) || notDebt(f)) continue;
    const evAmts = (evOf(f).match(/\$[ \t]?[\d,]+(?:\.\d{2})?/g) || []).map(x => toNum(x.replace(/[$ \t]/g, ''))).filter(v => v >= num(f.amount)); if (evAmts.length && Math.max(...evAmts) > num(f.amount) * 5) f.amount = Math.max(...evAmts);
    out.liabilities.push({ type: String(f.type).slice(0, 40), amount: num(f.amount), owner: f.owner ? String(f.owner).slice(0, 80) : null, src: aiSrc(f) }); }
  // income and expenses the AI found; a "debt" that is really a Centrelink or pension payment is income
  const perOf = v => { const x = String(v || '').toLowerCase(); return /week/.test(x) ? 'week' : /fortnight/.test(x) ? 'fortnight' : /month/.test(x) ? 'month' : /year|annum|annual/.test(x) ? 'year' : null; };
  const ieOk = f => f && f.type && num(f.amount) >= 20 && !NOT_INCOME_EXP.test(`${f.type}`) && incomePlausible(String(f.type), num(f.amount), perOf(f.per) || periodOf(evOf(f)));
  for (const f of Array.isArray(j.income) ? j.income : []) if (ieOk(f)) out.incomes.push({ type: String(f.type).slice(0, 40), amount: num(f.amount), per: perOf(f.per) || periodOf(evOf(f)), owner: f.owner ? String(f.owner).slice(0, 80) : null, src: aiSrc(f) });
  for (const f of Array.isArray(j.expenses) ? j.expenses : []) if (ieOk(f)) out.expenses.push({ type: String(f.type).slice(0, 40), amount: num(f.amount), per: perOf(f.per) || periodOf(evOf(f)), owner: f.owner ? String(f.owner).slice(0, 80) : null, src: aiSrc(f) });
  for (const f of Array.isArray(j.liabilities) ? j.liabilities : []) if (f && f.type && num(f.amount) && INCOME_WORDS.test(String(f.type)) && !out.incomes.some(x => Math.round(x.amount) === Math.round(num(f.amount)))) out.incomes.push({ type: String(f.type).slice(0, 40), amount: num(f.amount), per: perOf(f.per) || periodOf(evOf(f)), owner: f.owner ? String(f.owner).slice(0, 80) : null, src: aiSrc(f) });
  const objText = o => typeof o === 'string' ? o : (o && (o.text || o.goal || o.objective || o.area || o.advice)) || '';
  for (const o of Array.isArray(j.objectives) ? j.objectives : []) if (objText(o).length >= 8) out.objectives.push({ text: objText(o).slice(0, 250), src: aiSrc(o) });
  for (const o of Array.isArray(j.requestedAdvice) ? j.requestedAdvice : []) if (objText(o).length >= 4) out.requested.push({ text: objText(o).slice(0, 250), src: aiSrc(o) });
  const rt = out.requested.map(r => r.text).join('\n');
  out.areas = ADVICE_AREAS.filter(([, re]) => re.test(rt)).map(([area]) => ({ area, src: s }));
  // Adviser instructions come only from the SOA request / advice brief or a needs analysis; a quote or statement corroborates but does not instruct
  const ra = /request|needs|brief|instruction/i.test(`${doc.type} ${doc.name}`) ? (j.requestedAmounts || {}) : {};
  for (const [key, label] of REQ_AMOUNTS) if (num(ra[key])) { out.amounts[key] = { label, value: num(ra[key]), src: s }; const pr = String((j.requestedPeriods || {})[key] || '').toLowerCase(); if (/month|fortnight|week|year/.test(pr)) out.amounts[key].per = pr.match(/month|fortnight|week|year/)[0]; }
  // facts the AI left ownerless in a one-person document belong to that person
  out.obs.forEach(o => { if (!o.person && ['dob', 'age', 'occupation', 'salary', 'retireAge'].includes(o.key)) o.person = ownerFor(null); });
  out.insurance.forEach(x => { if (!x.owner) x.owner = ownerFor(null); });
  return out;
}

// Merge all documents into one fact record. Fact find wins over other documents; disagreements are kept as conflicts.
function resolveFacts(docs, st, opts = {}) {
  const edits = opts.edits || {}, removed = opts.removed || new Set(), ai = opts.ai || {};
  const parts = [];
  for (const d of [...docs].sort((a, b) => TYPE_RANK[a.type] - TYPE_RANK[b.type])) {
    const rb = extractDocFacts(d, st);
    // External AI is a reconciliation layer: source-backed AI facts take precedence, while
    // deterministic extraction remains the fallback for facts the AI did not find.
    if (ai[d.id]) parts.push({ ...aiToFacts(d, ai[d.id], st), docName: d.name, docType: d.type });
    parts.push({ ...rb, docName: d.name, docType: d.type });
  }
  // Household facts have no owner: one row for the household, not one per client
  parts.forEach(p => (p.obs || []).forEach(o => { if (['marital', 'dependants'].includes(o.key)) o.person = null; }));
  const persons = [];
  parts.forEach(p => p.persons.forEach(n => { const fl = n.split(' ')[0] + ' ' + n.split(' ').pop(); if (!persons.some(x => x.split(' ')[0] + ' ' + x.split(' ').pop() === fl)) persons.push(n); }));
  const occ = s => String(s).toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  const same = (key, a, b) => key === 'salary' ? Math.abs(a - b) <= Math.max(1, b * 0.01) : key === 'riskProfile' ? (a.name === b.name && Math.abs((a.growth ?? -1) - (b.growth ?? -1)) <= 1)
    : key === 'name' ? (String(a).split(' ')[0].toLowerCase() === String(b).split(' ')[0].toLowerCase() && String(a).split(' ').pop().toLowerCase() === String(b).split(' ').pop().toLowerCase())   // "Emily Rochelle Foster" and "Emily Foster" are the same person (middle names are checked separately)
    : key === 'occupation' ? (occ(a) === occ(b) || occ(a).includes(occ(b)) || occ(b).includes(occ(a)) || occ(a) === 'other' || occ(b) === 'other')   // "Audiologist" vs "Principal Audiologist/Business Owner": one description, more detail
    : String(a).toLowerCase() === String(b).toLowerCase();
  const display = (key, v) => key === 'salary' ? fmt$(v) : key === 'riskProfile' ? `${v.name || 'Profile'}${v.growth !== null && v.growth !== undefined ? ` (${v.growth}% growth${v.stated ? '' : ', licensee default'})` : ''}` : String(v);
  const fields = [];
  for (const f of FACT_FIELDS) {
    const all = parts.flatMap(p => p.obs.filter(o => o.key === f.key));
    const groupsBy = new Map();
    for (const o of all) {
      let person = o.person;
      if (person && /^Client \d$/.test(person) && persons[+person.slice(-1) - 1]) person = persons[+person.slice(-1) - 1];   // "Client 1" in a fact-find table is the first-named client
      if (person && f.key !== 'name') { const pf = person.split(' ')[0]; const hit = persons.find(x => x.split(' ')[0] === pf); if (hit) person = hit; }
      if (f.key === 'name') person = persons.find(x => x.split(' ')[0] === o.value.split(' ')[0] && x.split(' ').pop() === o.value.split(' ').pop()) || o.value;
      if (!person && persons.length === 1) person = persons[0];
      // a fact with no owner from a document that names one client ("TAL Quote - Emily.pdf") belongs to that client
      if (!person && persons.length > 1 && o.src && o.src.doc) { const hit = persons.find(x => new RegExp(`\\b${escRe(x.split(' ')[0])}\\b`, 'i').test(String(o.src.doc))); if (hit) person = hit; }
      const k = person || '';
      if (!groupsBy.has(k)) groupsBy.set(k, []);
      groupsBy.get(k).push(o);
    }
    const PERSONAL = ['dob', 'age', 'occupation', 'salary', 'retireAge', 'name'];
    // an ownerless personal fact that equals one client's keyed fact is that client's; the rest are never compared across clients
    if (persons.length > 1 && groupsBy.has('') && PERSONAL.includes(f.key)) {
      const loose = groupsBy.get(''); groupsBy.delete('');
      const keep = [];
      for (const o of loose) { let owner = null; for (const [p, list] of groupsBy) if (p && list.some(x => same(f.key, x.value, o.value))) { owner = p; break; } if (owner) groupsBy.get(owner).push(o); else keep.push(o); }
      if (keep.length) groupsBy.set('', keep);
    }
    for (const [person, list0] of groupsBy) {
      // the same value from the same document (regex and local-AI extraction, or two mentions) is one observation
      const seen = new Set(), list = list0.filter(o => { const k = `${display(f.key, o.value)}|${o.src && o.src.doc}`; if (seen.has(k)) return false; seen.add(k); return true; });
      const best = list[0];
      const ek = `${f.key}|${person}`;
      let value = best.value, src = best.src, edited = false, invalid = false;
      if (edits[ek] !== undefined && edits[ek] !== '') { const pv = f.parse(String(edits[ek]), st); if (pv !== null && pv !== undefined) { value = pv; src = { doc: 'Edited by you', page: null }; edited = true; } else invalid = true; }
      const conflicts = edited || (!person && persons.length > 1 && PERSONAL.includes(f.key)) ? [] : list.slice(1).filter(o => !same(f.key, o.value, value)).map(o => ({ value: o.value, display: display(f.key, o.value), src: o.src }));
      fields.push({ key: f.key, label: f.label, person: person || null, value, display: display(f.key, value), src, conflicts, editKey: ek, edited, invalid });
    }
  }
  // A corrected name replaces the old one everywhere: identity check, summary, reconciliation and drafting
  const rename = new Map(fields.filter(f => f.key === 'name' && f.edited && f.person).map(f => [f.person, f.value]));
  fields.forEach(f => { if (f.person && rename.has(f.person)) f.person = rename.get(f.person); });
  // Once corrections leave a single client, person-specific facts that had no owner belong to that client
  const finalPersons = [...new Set(persons.map(n => rename.get(n) || n))];
  if (finalPersons.length === 1) fields.forEach(f => { if (!f.person && ['dob', 'age', 'occupation', 'salary', 'retireAge'].includes(f.key)) f.person = finalPersons[0]; });
  // If two documents named the same person differently and you corrected one, merge them into one person
  for (let i = fields.length - 1; i >= 0; i--) {
    const f = fields[i], j = fields.findIndex((g, k) => k < i && g.key === f.key && g.person === f.person);
    if (j < 0) continue;
    const keep = fields[j].edited || !f.edited ? fields[j] : f, drop = keep === f ? fields[j] : f;
    if (!keep.edited && !same(f.key, drop.value, keep.value)) keep.conflicts.push({ value: drop.value, display: drop.display, src: drop.src });
    fields.splice(fields.indexOf(drop), 1);
  }
  // Facts you added: if the documents already have that fact for that person, your value replaces it; otherwise it is added.
  // Anything that can't be understood is kept out of the checks and shown in red.
  const pendingInvalid = [];
  for (const [ek, raw] of Object.entries(edits)) {
    if (raw === '' || raw === undefined || fields.some(f => f.editKey === ek)) continue;
    const [key, ...pp] = ek.split('|'), person = pp.join('|') || null, fd = FACT_FIELDS.find(x => x.key === key); if (!fd) continue;
    const pv = fd.parse(String(raw), st), ok = pv !== null && pv !== undefined;
    const existing = fields.find(f => f.key === key && (f.person || null) === person);
    if (existing && ok) { Object.assign(existing, { value: pv, display: display(key, pv), src: { doc: 'Edited by you', page: null }, edited: true, conflicts: [], invalid: false, editKey: ek }); continue; }
    const item = { key, label: fd.label, person, value: pv, display: ok ? display(key, pv) : String(raw), src: { doc: 'Added by you', page: null }, conflicts: [], editKey: ek, edited: true, added: true };
    if (!ok) pendingInvalid.push({ ...item, invalid: true }); else fields.push(item);
  }
  fields.filter(f => f.key === 'name' && f.added).forEach(f => { if (!persons.includes(f.value)) persons.push(f.value); });
  // v95: a recognised date of birth always gives the age, calculated as at today. An age typed into the document goes stale, so it never wins over the date of birth.
  const today = new Date();
  for (const d of fields.filter(f => f.key === 'dob')) {
    const pd = parseDateAt(d.value); if (!pd || !validDate(pd)) continue;
    const calc = ageAt(pd, today); if (!(calc >= 0 && calc <= 120)) continue;
    const a = fields.find(f => f.key === 'age' && (f.person || null) === (d.person || null));
    if (a && a.edited) continue;
    const calcSrc = { doc: 'Calculated from date of birth', page: null };
    if (a) { if (a.value !== calc && !a.calc) a.note = `The document states ${a.value}, which is out of date. Recalculated from the date of birth as at today.`; Object.assign(a, { value: calc, display: String(calc), src: calcSrc, conflicts: [], calc: true }); }
    else fields.push({ key: 'age', label: 'Age', person: d.person || null, value: calc, display: String(calc), src: calcSrc, conflicts: [], editKey: `age|${d.person || ''}`, edited: false, invalid: false, calc: true });
  }
  fields.sort((x, y) => FACT_FIELDS.findIndex(f => f.key === x.key) - FACT_FIELDS.findIndex(f => f.key === y.key));
  const uniq = (arr, sig) => { const seen = new Set(); return arr.filter(x => { const k = sig(x); if (seen.has(k) || removed.has(k)) return false; seen.add(k); return true; }); };
  const collapsePreferred = (arr, matchFn) => {
    const out = [];
    for (const x of arr) {
      const i = out.findIndex(y => !(y.s && x.s && y.src && x.src && y.src.docId === x.src.docId) && matchFn(y, x));   // v95: two rows read from the same table are never the same item
      if (i < 0) { out.push(x); continue; }
      const cur = out[i], curAi = !!(cur.src && cur.src.ai), xAi = !!(x.src && x.src.ai);
      if (xAi && !curAi) out[i] = { ...x, conflicts: [{ value: cur.balance ?? cur.amount, src: cur.src }] };
      else if (xAi === curAi && (cur.balance ?? cur.amount) !== (x.balance ?? x.amount)) cur.conflicts = [...(cur.conflicts || []), { value: x.balance ?? x.amount, src: x.src }];
    }
    return out;
  };
  const normKey = x => String(x || '').toLowerCase().replace(/\W+/g, ' ').trim();
  // Contributions, premiums and commissions are not fund balances, whichever extractor produced them
  const NOT_FUND_RE = /employer (?:super|contribution)|\bSG\b|super(?:annuation)? guarantee|contribution|premium|insurance|commission|salary|income/i;
  parts.forEach(p => { p.funds = (p.funds || []).filter(f => !NOT_FUND_RE.test(String(f.fund)) && (f.balance === undefined || f.balance >= 1000)); });
  // Insurance in a quote or illustration is proposed cover, not existing cover: kept separately for corroborating the adviser's instructions
  const isQuoteDoc = p => /quote|illustration|proposal|pre-?assessment/i.test(`${p.docName || ''} ${p.docType || ''}`);
  const quotedInsurance = parts.flatMap(p => isQuoteDoc(p) ? (p.insurance || []).map(x => ({ ...x, quoted: true })) : []);
  parts.forEach(p => { if (isQuoteDoc(p)) p.insurance = []; });
  const funds = collapsePreferred(parts.flatMap(p => p.funds), (a, b) => {
    if (normKey(a.fund) !== normKey(b.fund)) return false;
    if (a.account && b.account && normKey(a.account) !== normKey(b.account)) return false;
    if (a.owner && b.owner && normKey(a.owner) !== normKey(b.owner)) return false;
    return true;
  });
  const insurance = collapsePreferred(parts.flatMap(p => p.insurance), (a, b) =>
    normKey(a.type) === normKey(b.type) && normKey(a.fund) === normKey(b.fund) && (!a.owner || !b.owner || normKey(a.owner) === normKey(b.owner))
  );
  const liabilities = collapsePreferred(parts.flatMap(p => p.liabilities), (a, b) =>
    normKey(a.type) === normKey(b.type) && (!a.owner || !b.owner || normKey(a.owner) === normKey(b.owner))
  );
    const ieKey = t => /centrelink|age pension|aged pension/i.test(String(t)) ? 'age pension' : normKey(t);
  const sameIE = (a, b) => ieKey(a.type) === ieKey(b.type) && (a.per || 'year') === (b.per || 'year') && (!a.owner || !b.owner || normKey(a.owner) === normKey(b.owner));
  // an AI-read figure that matches a code-read figure in size is the same item; the amount decides, not the wording
  const incomes = collapsePreferred(parts.flatMap(p => p.incomes || []), (a, b) => sameIE(a, b) || Math.round(annualOf(a)) === Math.round(annualOf(b)) && annualOf(a) > 0 || ieKey(a.type) === ieKey(b.type) && annualOf(a) > 0 && Math.abs(annualOf(a) - annualOf(b)) <= 0.005 * annualOf(b));
  const expenses = collapsePreferred(parts.flatMap(p => p.expenses || []), (a, b) => sameIE(a, b) || Math.round(annualOf(a)) === Math.round(annualOf(b)) && annualOf(a) > 0);
  const objectives = uniq(parts.flatMap(p => p.objectives), x => `obj|${x.text.toLowerCase().replace(/\W+/g, ' ').trim()}`).slice(0, 20);
  const requested = uniq(parts.flatMap(p => p.requested), x => `req|${x.text.toLowerCase().replace(/\W+/g, ' ').trim()}`).slice(0, 25);
  const areas = uniq(parts.flatMap(p => p.areas), x => `area|${x.area}`);
  const amounts = {};
  parts.forEach(p => { for (const [k, v] of Object.entries(p.amounts)) if (!amounts[k] && !removed.has(`amt|${k}`)) amounts[k] = v; });
  // Your corrections to list items (by the item's original signature) and items you added
  const listEdits = opts.listEdits || {}, manual = opts.manual || {};
  const edit = (x, sig) => {
    const e = listEdits[sig], y = { ...x, sig };
    if (!e) return y;
    y.src = { doc: 'Edited by you', page: null }; y.edited = true;
    for (const [k, v] of Object.entries(e)) {
      if (['balance', 'amount', 'value'].includes(k)) { const m = moneyOf(/\$/.test(v) ? v : '$' + String(v).trim()); if (m) y[k] = m; else (y.invalid = y.invalid || []).push(k); }
      else if (String(v).trim()) y[k] = String(v).trim();
    }
    return y;
  };
  const mk = (arr, sigFn) => arr.map(x => edit(x, sigFn(x)));
  const manualOf = key => (manual[key] || []).filter(x => !removed.has(x.sig)).map(x => edit({ ...x, src: { doc: 'Added by you', page: null } }, x.sig));
  const fundsE = mk(funds, x => `fund|${x.fund.toLowerCase()}|${Math.round(x.balance)}`).concat(manualOf('funds'));
  const insE = mk(insurance, x => `ins|${x.type}|${Math.round(x.amount)}|${(x.fund || '').toLowerCase()}`).concat(manualOf('insurance'));
  const assets = collapsePreferred(parts.flatMap(p => p.assets || []), (a, b) => normKey(a.type) === normKey(b.type) && Math.round(a.amount) === Math.round(b.amount) && (!a.owner || !b.owner || normKey(a.owner) === normKey(b.owner)));
  const ow = x => (x.owner || '').toLowerCase();
  const liabE = mk(liabilities, x => `liab|${x.type.toLowerCase()}|${Math.round(x.amount)}|${ow(x)}`).concat(manualOf('liabilities'));
  const incE = mk(incomes, x => `inc|${x.type.toLowerCase()}|${Math.round(x.amount)}|${ow(x)}|${x.per || ''}`).concat(manualOf('incomes'));
  const expE = mk(expenses, x => `exp|${x.type.toLowerCase()}|${Math.round(x.amount)}|${ow(x)}|${x.per || ''}`).concat(manualOf('expenses'));
  const astE = mk(assets, x => `ast|${x.type.toLowerCase()}|${Math.round(x.amount)}|${ow(x)}`).concat(manualOf('assets'));
  const objE = mk(objectives, x => `obj|${x.text.toLowerCase().replace(/\W+/g, ' ').trim()}`).concat(manualOf('objectives'));
  const amountsE = {};
  for (const [k, v] of Object.entries(amounts)) amountsE[k] = edit(v, `amt|${k}`);
  const F = { advisers: [...new Set(parts.flatMap(p => p.advisers || []))], warnings: parts.flatMap(p => p.warnings || []), docs: docs.map(d => ({ id: d.id, name: d.name, type: d.type })),
    quotedInsurance, persons: [...new Set(persons.map(n => rename.get(n) || n))].filter(n => !removed.has(`name|${n}`)), fields, pendingInvalid, funds: fundsE, insurance: insE, liabilities: liabE, incomes: incE, expenses: expE, assets: astE, checks: parts.flatMap(p => p.checks || []), objectives: objE, requested, areas, amounts: amountsE };
  F.summary = factSummary(F);
  return F;
}
function factSummary(F) {
  const get = (key, p) => F.fields.find(f => f.key === key && (p === undefined || f.person === p || !f.person));
  const people = F.persons.length ? F.persons : [null];
  const bits = people.map(p => {
    const dob = get('dob', p), age = get('age', p), occ = get('occupation', p), sal = get('salary', p), ra = get('retireAge', p);
    const a = dob ? ageAt(parseDateAt(dob.value), new Date()) : age ? age.value : null;
    return `${p || 'The client'}${a ? ` (${a})` : ''}${occ ? `, ${occ.value}` : ''}${sal ? `, salary ${sal.display}` : ''}${ra ? `, aiming to retire at ${ra.value}` : ''}`;
  });
  const out = [bits.join('; ') + '.'];
  const mar = get('marital'), dep = get('dependants');
  if (mar || dep) out.push(`${mar ? mar.value : ''}${mar && dep ? ', ' : ''}${dep ? `${dep.value} dependant${dep.value === 1 ? '' : 's'}` : ''}.`.replace(/^./, c => c.toUpperCase()));
  const rp = get('riskProfile'); if (rp) out.push(`Risk profile: ${rp.display}.`);
  if (F.funds.length) out.push(`Super and investments: ${F.funds.map(f => `${f.fund} ${fmt$(f.balance)}`).join(', ')}.`);
  if (F.insurance.length) out.push(`Existing cover: ${F.insurance.map(i => `${i.type} ${fmt$(i.amount)}${i.fund ? ` (${i.fund})` : ''}`).join(', ')}.`);
  if (F.liabilities.length) out.push(`Debts: ${F.liabilities.map(l => `${l.type} ${fmt$(l.amount)}`).join(', ')}.`);
  const who = x => x.owner && x.owner !== 'Joint' ? `${x.owner.split(' ')[0]} ` : '';
  if ((F.assets || []).length) out.push(`Other assets: ${F.assets.map(x => `${x.type} ${fmt$(x.amount)}`).join(', ')}.`);
  if ((F.incomes || []).length) out.push(`Income: ${F.incomes.map(x => `${who(x)}${x.type} ${fmt$(x.amount)}${x.per ? ' per ' + x.per : ''}`).join(', ')}.`);
  if ((F.expenses || []).length) out.push(`Expenses: ${F.expenses.map(x => `${x.type} ${fmt$(x.amount)}${x.per ? ' per ' + x.per : ''}`).join(', ')}.`);
  if (F.objectives.length) out.push(`Goals: ${F.objectives.slice(0, 5).map(o => o.text.replace(/\.$/, '')).join('; ')}.`);
  if (F.areas.length) out.push(`Advice requested: ${F.areas.map(a => a.area.toLowerCase()).join(', ')}.`);
  const amt = Object.values(F.amounts); if (amt.length) out.push(`Adviser instructions: ${amt.map(a => `${a.label.toLowerCase()} ${fmt$(a.value)}`).join(', ')}.`);
  return out.join(' ');
}
