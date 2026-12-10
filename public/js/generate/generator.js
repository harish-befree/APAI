/* APAI | js/generate/generator.js
 * Owns: Generate an SOA / ROA: intake, strategy map, draft by RG 175 section, output.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ============================== Generate an SOA / ROA: intake, strategy map, draft by RG 175 section, output ============================== */
// The draft is built from the client's facts (Step 1), the adviser's free-text instructions and the current rates. Figures come only from
// those sources; anything the adviser must supply is marked [TBC: …]. No projections are produced. The draft is then audited like any SOA.
/* v86: tidy wording before AI. Repeated client names in one sentence become a pronoun, plus safe punctuation fixes. Never touches [TBC] markers. */
function tidyText(text, names, pron) {
  let n = 0;
  const people = (names || []).map(full => { const parts = String(full).trim().split(/\s+/); return { full, first: parts[0], last: parts.length > 1 ? parts[parts.length - 1] : '' }; }).filter(p => p.first);
  const inTbc = (str, off) => { const o = str.lastIndexOf('[', off); return o >= 0 && str.indexOf(']', o) >= off; };
  const lines = String(text).split('\n').map(line => {
    if (!line.trim()) return line;
    // 1. repeated name + possessive in one sentence: "Pat commute and refresh Pat’s pension" -> "... refresh their pension"
    let out = line.split(/(?<=[.!?])\s+(?=[A-Z“"\[])/).map(sent => {
      const present = people.filter(p => new RegExp(`\\b${escRe(p.first)}\\b`).test(sent));
      if (present.length !== 1) return sent;
      const p = present[0], pr = (pron && pron[p.full]) || 'their';
      const re = new RegExp(`\\b${escRe(p.first)}(?:\\s+${p.last ? escRe(p.last) : '(?!)'})?[’']s\\b`, 'g');
      return sent.replace(re, (m, off) => {
        if (inTbc(sent, off)) return m;
        const before = sent.slice(0, off);
        if (!new RegExp(`\\b${escRe(p.first)}\\b`).test(before) || inTbc(before, before.length)) return m;
        n++; return pr;
      });
    }).join(' ');
    // 2. safe punctuation and repeated-word fixes outside [TBC] markers
    out = out.split(/(\[TBC[^\]]*\])/).map(part => /^\[TBC/.test(part) ? part : part
      .replace(/(\S) {2,}(?=\S)/g, (m, a) => { n++; return a + ' '; })
      .replace(/(\w) +([,;:.])(?=\s|$)/g, (m, a, b) => { n++; return a + b; })
      .replace(/\b([A-Za-z]{3,})\s+\1\b/gi, (m, w) => /^(?:that|had)$/i.test(w) ? m : (n++, w))
      .replace(/,{2,}/g, () => { n++; return ','; })).join('');
    return out;
  });
  return { text: lines.join('\n'), n };
}

const GEN = (() => {
  const KEY = 'apa:gen';
  const G = { step: 'intake', instructions: '', plan: null, sections: {}, status: '', busy: false, checks: {}, history: [], locked: false, final: null, docTpl: true };
  try { Object.assign(G, JSON.parse(localStorage.getItem(KEY) || '{}'), { busy: false }); } catch (e) { /* fresh */ }
  G.pron = G.pron || {};
  const tidyKeys = keys => { let c = 0; const names = (state.F && state.F.persons) || []; keys.forEach(k => { if (!G.sections[k]) return; const r = tidyText(G.sections[k], names, G.pron); if (r.text !== G.sections[k]) G.sections[k] = r.text; c += r.n; }); return c; };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ step: G.step, instructions: G.instructions, plan: G.plan, sections: G.sections, history: G.history, locked: G.locked, final: G.final, docTpl: G.docTpl, pron: G.pron })); } catch (e) { /* ignore */ } };
  const AREAS = ADVICE_AREAS.map(a => a[0]);
  const FEE_METHODS = ['Invoiced to the client', 'Deducted from the platform / product', 'Deducted from the super fund', 'Deducted from the pension account'];
  const FEE_GST = ['Including GST', 'Excluding GST'];
  const payerOptions = () => { const F = state.F, p = F && F.persons.length ? F.persons : []; return [`Client${p[0] ? ` (${p[0]})` : ''}`, `Partner${p[1] ? ` (${p[1]})` : ''}`, 'Joint']; };
  const toArea = t => { t = String(t || '').trim(); if (!t) return null; if (AREAS.includes(t)) return t; if (/retirement income|pension/i.test(t) && !/retirement planning/i.test(t)) return 'Retirement income / pension'; let hits = ADVICE_AREAS.filter(([, re]) => re.test(t)).map(a => a[0]); if (hits.length > 1) hits = hits.filter(h => h !== 'Retirement planning'); if (hits.length) return hits[0]; if (/\bproperty\b/i.test(t)) return 'Property / gearing'; if (/portfolio|allocation|invest/i.test(t)) return 'Investment portfolio'; if (/super(?:annuation)? contribution|contribut/i.test(t)) return 'Super contributions'; if (/retirement income|pension/i.test(t)) return 'Retirement income / pension'; if (/insurance/i.test(t)) return 'Personal insurance'; return null; };
  // Scope and exclusions are mutually exclusive: an area is in one list or the other, and everything starts as not covered
  function normalisePlan(P) {
    P.recs = P.recs || [];
    P.recs.forEach(r => { r.kind = r.kind === 'retain' ? 'retain' : 'recommend'; r.check = !!r.check; r.reason = r.reason || ''; r.rationale = r.rationale || ''; });
    P.setAside = P.setAside || []; P.feeChecks = P.feeChecks || []; P.checklist = P.checklist || []; P.alternatives = P.alternatives || []; P.narrative = P.narrative || []; P.goals = P.goals || []; P.date = P.date || '';
    P.scope = [...new Set((P.scope || []).map(toArea).filter(Boolean).concat((P.recs || []).map(r => r.area).filter(a => AREAS.includes(a))))];
    const out = new Set((P.exclusions || []).map(toArea).filter(Boolean)); P.scope.forEach(a => out.delete(a));
    AREAS.forEach(a => { if (!P.scope.includes(a)) out.add(a); });
    P.exclusions = AREAS.filter(a => out.has(a));
    // where each area came from, and where the request's out-of-scope list disagrees with a recommendation (the recommendation wins)
    P.scopeSrc = {}; P.recs.forEach((r, i) => { if (AREAS.includes(r.area)) (P.scopeSrc[r.area] = P.scopeSrc[r.area] || []).push(`${r.kind === 'retain' ? 'no change' : 'recommendation'} ${i + 1}`); }); (P.scopeTable || []).forEach(a => { (P.scopeSrc[a] = P.scopeSrc[a] || []).push('scope table'); });
    P.scopeConflicts = (P.scopeOutItems || []).filter(o => P.recs.some(r => r.kind !== 'retain' && r.area === o.area)).map(o => `The request lists "${o.item}" as out of scope, but recommendation ${P.recs.findIndex(r => r.kind !== 'retain' && r.area === o.area) + 1} is in ${o.area}. The recommendation wins, so ${o.area} stays in scope. Drag it across if the exclusion should apply.`);
    P.fees = Object.assign({ initial: '', ongoing: '', initialMethod: FEE_METHODS[0], initialGst: FEE_GST[0], initialPayer: 'Client', ongoingMethod: FEE_METHODS[1], ongoingGst: FEE_GST[0], ongoingPayer: 'Client' }, P.fees || {});
    ['initialMethod', 'ongoingMethod'].forEach(k => { if (!FEE_METHODS.includes(P.fees[k])) P.fees[k] = FEE_METHODS[k === 'initialMethod' ? 0 : 1]; });
    ['initialGst', 'ongoingGst'].forEach(k => { if (!FEE_GST.includes(P.fees[k])) P.fees[k] = FEE_GST[0]; });
    ['initialPayer', 'ongoingPayer'].forEach(k => { P.fees[k] = /partner/i.test(P.fees[k]) ? 'Partner' : /joint|both/i.test(P.fees[k]) ? 'Joint' : 'Client'; });
    // anything the source documents (SOA request) already say fills a blank field
    const F = state.F;
    if (F) { if (!P.fees.ongoing && F.amounts && F.amounts.fee) P.fees.ongoing = String(Math.round(F.amounts.fee.value)); if (!P.scope.length && F.areas && F.areas.length) { P.scope = [...new Set(F.areas.map(a => toArea(a.area)).filter(Boolean))]; P.exclusions = AREAS.filter(a => !P.scope.includes(a)); } }
    // adviser: the request, then the other source documents, then practice people in Settings, then blank with a warning
    if (!cleanPersonName(P.adviser)) { P.adviser = ''; P.adviserSrc = ''; }
    if (!P.adviser) {
      const fa = F && (F.advisers || []).map(cleanPersonName).find(Boolean);
      const pp = String(state.settings.practicePeople || '').split(/[,;\n]/).map(cleanPersonName).find(Boolean);
      if (fa) { P.adviser = fa; P.adviserSrc = 'the source documents'; } else if (pp) { P.adviser = pp; P.adviserSrc = 'practice people in Settings'; } else P.adviserSrc = 'not found';
    } else if (!P.adviserSrc) P.adviserSrc = 'the instructions';
    try {
      const pr = PR.cur();
      if (pr) {
        const adv = PR.orderedAdvisers(pr), nm = x => normQ(cleanPersonName(x) || x), mine = P.adviser ? nm(P.adviser) : '';
        let a = mine ? adv.find(x => nm(x.name) === mine) || adv.find(x => { const y = nm(x.name); return y && (y.includes(mine) || mine.includes(y)); }) : null;
        if (!a && adv.length && (!P.adviser || P.adviserSrc === 'practice people in Settings')) { a = adv[0]; P.adviser = a.name; P.adviserSrc = 'the practice adviser list (default adviser)'; }
        if (a) { if (!P.ar && a.ar) { P.ar = a.ar; P.arSrc = 'the practice adviser list'; } if (a.title && !P.adviserTitle) P.adviserTitle = a.title; }
        const d = pr.details || {};
        if (!P.licensee && d.name) { P.licensee = d.name + (d.afsl ? ' AFSL ' + d.afsl : '') + (d.abn ? ' ABN ' + d.abn : ''); P.licenseeNote = (d.afsl && d.abn) ? '' : 'From the practice details. Add the missing licence number or ABN under Templates.'; }
      }
    } catch (e) { /* the practice list is optional */ }
    P.normalised = true;
    return P;
  }
  const feeWords = t => { const o = {}; if (/deduct\w*[^.]{0,40}pension/i.test(t)) o.method = FEE_METHODS[3]; else if (/deduct\w*[^.]{0,40}(?:super|fund)/i.test(t) || (/deduct/i.test(t) && FUND_NAME_RE.test(t))) o.method = FEE_METHODS[2]; else if (/deduct\w*[^.]{0,40}(?:platform|product|wrap|account)/i.test(t)) o.method = FEE_METHODS[1]; else if (/invoice/i.test(t)) o.method = FEE_METHODS[0];
    if (/(?:excl\w*|plus|ex|net of)\s+GST/i.test(t)) o.gst = FEE_GST[1]; else if (/(?:incl\w*|inclusive of|with)\s+GST/i.test(t)) o.gst = FEE_GST[0];
    const p = /paid (?:by (?:the )?)?(client|partner|joint\w*|both)/i.exec(t); if (p) o.payer = /^joint|both/i.test(p[1]) ? 'Joint' : p[1]; return o; };
  const SAMPLE_INSTRUCTIONS = `Client: Robert Taylor, 58, and Sarah Taylor, 56. Adviser: Sarah Nguyen, Authorised Representative 001234567 of Befree Financial Services Pty Ltd AFSL 123456.
Scope: superannuation contributions, retirement income and investment portfolio. Not in scope: personal insurance, estate planning, Centrelink.
1. Recommend Robert salary sacrifice $15,000 a year into his AustralianSuper account to boost retirement savings and reduce tax, keeping total concessional contributions under the cap.
2. Recommend Robert roll over his Hostplus accumulation account into AustralianSuper to consolidate and reduce fees. Confirm insurance in Hostplus before closing.
3. Recommend Sarah commence an account-based pension from her Aware Super balance when she retires at 60, drawing the minimum.
4. Recommend both clients adopt the Balanced portfolio (70% growth) consistent with their risk profile.
Ongoing advice fee $3,300 a year including GST, deducted from the AustralianSuper account, paid by the client. Initial advice fee $2,200 plus GST, invoiced to the client, paid jointly. No commissions. Review annually.`;
  const amt = t => { const m = /\$[ \t]?([\d,]+(?:\.\d{1,2})?)/.exec(t); return m ? m[1].replace(/,/g, '') : ''; };
  const products = t => [...new Set([...(t.match(new RegExp(FUND_NAME_RE.source, 'g')) || []), ...(t.match(PRODUCT_NAME_RE) || [])].map(x => x.trim()))];
  const areaOf = t => { let hits = ADVICE_AREAS.filter(([, re]) => re.test(t)).map(a => a[0]); if (!hits.length && /portfolio|allocation|invest/i.test(t)) hits = ['Investment portfolio']; if (hits.length > 1) hits = hits.filter(h => h !== 'Retirement planning'); return hits[0] || 'Retirement planning'; };
  let curGoals = [];
  const goalFor = t => { const F = state.F; const pool = (F && F.objectives.length ? F.objectives.map(o => o.text) : []).concat(curGoals); if (!pool.length) return ''; const kw = keywordsOf(t); const best = pool.map(o => ({ o, n: keywordsOf(o).filter(k => kw.some(x => x.slice(0, 5) === k.slice(0, 5))).length })).sort((a, b) => b.n - a.n)[0]; return best && best.n ? best.o : ''; };
  const toks = t => String(t || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4);
  // The SOA speaks to the client: names and third-person pronouns in the adviser's notes become "you" and "your"
  function toYou(t) {
    let x = String(t || ''); const F = state.F, people = F && F.persons.length ? F.persons : [];
    const joint = new Set(people.map(p => p.split(' ')[0]).concat(G.plan ? G.plan.recs.map(r => r.person).filter(Boolean) : [])).size > 1;   // two clients: keep the names, "you" would not say who
    const firsts = [...new Set(people.map(p => p.split(' ')[0]).concat(G.plan ? G.plan.recs.map(r => r.person) : []).filter(n => n && /^[A-Z][a-z]+$/.test(n)))];
    (joint ? [] : firsts).forEach(n => { const e = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      x = x.replace(new RegExp(`^(\\s*)(?:We |I )?recommend(?:ed|s)?(?: that)?\\s+${e}\\s+`, 'i'), `$1${n}, we recommend you `);
      x = x.replace(new RegExp(`\\b${e}['’]s\\b(?!\\s+[A-Z][a-z])`, 'g'), 'your').replace(new RegExp(`\\b${e}\\b(?!,|['’]|\\s+[A-Z][a-z])`, 'g'), 'you'); });
    x = x.replace(/\bboth clients\b/gi, 'you both').replace(/\bthe clients\b/gi, 'you both').replace(/\bthe client\b/gi, 'you').replace(/\bclients\b/gi, 'you both');
    if (!joint) x = x.replace(/\b(his|her|their)\b(?=\s+[a-z$\d])/gi, m => m[0] === m[0].toUpperCase() ? 'Your' : 'your').replace(/\b(himself|herself|themselves)\b/gi, 'yourself').replace(/\b(him|them)\b/gi, m => m[0] === m[0].toUpperCase() ? 'You' : 'you').replace(/\b(he|she|they)\b(?=\s+(?:is|was|has|had|will|would|should|could|can|may|might|does|did|do)\b)/gi, m => m[0] === m[0].toUpperCase() ? 'You' : 'you').replace(/\byou (is|was|has)\b/gi, (m, v) => `you ${({ is: 'are', was: 'were', has: 'have' })[v.toLowerCase()]}`).replace(/\byou does\b/gi, 'you do');
    if (!joint) x = x.replace(/\b(he|she)\b/gi, m => m[0] === m[0].toUpperCase() ? 'You' : 'you');
    const V = { is: 'are', was: 'were', has: 'have', does: 'do', retires: 'retire', commences: 'commence', wants: 'want', needs: 'need', earns: 'earn', receives: 'receive', holds: 'hold', contributes: 'contribute', owns: 'own', works: 'work', lives: 'live', pays: 'pay', plans: 'plan', intends: 'intend', wishes: 'wish', prefers: 'prefer', requires: 'require', turns: 'turn', reaches: 'reach', starts: 'start', stops: 'stop', keeps: 'keep', makes: 'make', takes: 'take', continues: 'continue' };
    x = x.replace(/\b(you|you both)\s+(?:(\w+)\s+and\s+)?(\w+)\b/gi, (m, y, mid, v) => V[v.toLowerCase()] ? `${y} ${mid ? mid + ' and ' : ''}${V[v.toLowerCase()]}` : m);
    x = x.replace(/\byou\b([^.;:]*?)\band (has|is|was)\b/gi, (m, a, v) => `you${a}and ${({ has: 'have', is: 'are', was: 'were' })[v.toLowerCase()]}`);
    return x.replace(/\byou you\b/gi, 'you');
  }
  // a recommendation's heading: the action in the client's voice, without the "we recommend" lead-in
  const recTitle = r => { const t = toYou(r.text).replace(/^[A-Z][a-z]+(?: and [A-Z][a-z]+)?, we recommend you\s+/, '').replace(/^(?:we |i )?(?:have |has |had )?recommend(?:ed|s)?(?: that)?\s+(?:you(?: both)?\s+)?/i, '').replace(/^(?:also|further)\s+/i, '').replace(/\.$/, ''); const pm = r.person && t.startsWith(r.person + ' ') ? t.slice(r.person.length + 1) : null; const t2 = pm ? `${pm.charAt(0).toUpperCase() + pm.slice(1)} (${r.person})` : t; const c = t2.charAt(0).toUpperCase() + t2.slice(1); return c.length > 90 ? c.slice(0, 90).replace(/\s+\S*$/, '') + '…' : c; };
  const titleOf = t => t.replace(/^\s*\d+[.)]\s*/, '').replace(/^(?:we |i )?recommend(?:ed|s)?(?: that)?\s*/i, '').replace(/\.$/, '').trim().replace(/^./, c => c.toUpperCase()).slice(0, 110);
  // Rule-based reading of the adviser's instructions (no network). External AI can do a better job on messy notes.
  function parseLegacy(text) {
    const lines = text.split(/\n+/).map(l => l.trim().replace(/^[\-–—•*·▪o]+[\s\t]+/, '').replace(/\t+/g, ' | ').replace(/\s{2,}/g, ' ').trim()).filter(Boolean);
    const recs = [], scope = new Set(), excl = [];
    // "You – (4) Contribute into Super" style headings: a title for the detail line under it, not a recommendation of their own
    const headingLike = l => l.length < 90 && !/[.!?]\s*$/.test(l) && !/\$/.test(l) && !/recommend/i.test(l) && (/^(?:[A-Za-z][\w ]{0,24}\s*[–—-]\s*)?\(\d+\)\s+\S/.test(l) || /^[A-Z][^.!?:]{3,60}$/.test(l));
    const headingTitle = l => l.replace(/^[A-Za-z][\w ]{0,24}\s*[–—-]\s*(?=\(?\d)/, '').replace(/^\(?\d+[.)]?\)?\s*/, '').replace(/^[–—-]\s*/, '').trim().replace(/^./, c => c.toUpperCase());
    let pending = '';
    const flushHeading = () => { if (!pending) return; const h = pending; pending = ''; recs.push({ id: 'R' + (recs.length + 1), title: h.slice(0, 80), text: h, area: areaOf(h), amount: amt(h), product: products(h)[0] || '', replaces: '', goal: goalFor(h), person: '' }); };
    let adviser = '', ar = '', licensee = '', docType = /\bROA\b|record of advice/i.test(text) ? 'ROA' : 'SOA', fees = { initial: '', ongoing: '' };
    for (const l of lines) {
      const m = /[Aa]dvis[eo]r[:\s]+([A-Z][a-z]+(?: [A-Z][a-z]+)+)/.exec(l); if (m && !adviser) { const nm = cleanPersonName(m[1]); if (nm) adviser = nm; }
      const a = /(?:authorised representative|\bAR\b)[^\d]{0,12}(\d{5,})/i.exec(l); if (a) ar = a[1];
      const lic = /(?:of |licensee[:\s]+)([A-Z][\w&' ]+?(?:Pty Ltd|Limited|Ltd))(?:[^\n]*?AFSL\s*(\d+))?/i.exec(l); if (lic) licensee = lic[1] + (lic[2] ? ` AFSL ${lic[2]}` : '');
      if (/^scope|not in scope|excluded|out of scope/i.test(l)) {
        const parts = l.split(/(?:not in scope|excluded|out of scope)[^:]*:/i);
        const items = p => p.replace(/^scope[^:]*:/i, '').split(/,|;|\band\b/).map(x => x.trim().replace(/\.$/, '')).filter(x => x && x.length < 60);
        if (/^scope/i.test(parts[0])) items(parts[0]).forEach(x => scope.add(x));
        if (parts[1] !== undefined) items(parts[1]).forEach(x => excl.push(x));
      }
      const sent = re => { const m = re.exec(l); if (!m) return null; const a = l.lastIndexOf('.', m.index) + 1, b = l.indexOf('.', m.index + m[0].length); return { m, text: l.slice(a, b < 0 ? l.length : b + 1) }; };
      const so = sent(/ongoing[^$]{0,30}\$\s?([\d,]+)/i), fo = so && so.m; if (fo) { fees.ongoing = fo[1].replace(/,/g, ''); const w = feeWords(so.text); if (w.method) fees.ongoingMethod = w.method; if (w.gst) fees.ongoingGst = w.gst; if (w.payer) fees.ongoingPayer = w.payer; }
      const si = sent(/initial[^$]{0,30}\$\s?([\d,]+)/i), fi = si && si.m; if (fi) { fees.initial = fi[1].replace(/,/g, ''); const w = feeWords(si.text); if (w.method) fees.initialMethod = w.method; if (w.gst) fees.initialGst = w.gst; if (w.payer) fees.initialPayer = w.payer; }
      const isRec = /recommend|establish|commence|roll(?:ing)?\s?over|switch|contribut|salary sacrifice|consolidat|invest|adopt|take out|increase|reduce|purchas/i.test(l) && !/^scope|not in scope|^(?:ongoing|initial) (?:advice )?fee/i.test(l) && !/ \| /.test(l) && !/\b(?:BLOCKS? (?:ISSUE|IMPLEMENTATION)|OUTSTANDING|POST-IMPLEMENTATION|COMPLETE|ADVISER TO CONFIRM)\b/.test(l);
      if (isRec && headingLike(l)) { flushHeading(); pending = headingTitle(l); continue; }
      if (isRec) {
        const pr = products(l), rep = /roll(?:ing)?[ \t-]?over|switch|replac|transfer|consolidat/i.test(l);
        const title = pending || (t => t.length > 80 ? t.slice(0, 80).replace(/\s+\S*$/, '') + '…' : t)(titleOf(l).replace(/^(?:[A-Z][a-z]+, )?(?:we |i )?(?:have )?recommend(?:ed|s)?(?: that)?\s+(?:you(?: both)?\s+)?/i, '').replace(/ to (?:boost|reduce|consolidate|keep|confirm).*$/i, '').replace(/^./, c => c.toUpperCase()));
        pending = '';
        recs.push({ id: 'R' + (recs.length + 1), title, text: l.replace(/^\s*\d+[.)]\s*/, ''), area: areaOf(l), amount: amt(l), product: rep ? (pr[1] || pr[0] || '') : (pr[0] || ''), replaces: rep ? (pr.length > 1 ? pr[0] : '') : '', goal: goalFor(l), person: (/^([A-Z][a-z]+), we (?:have )?recommend/.exec(l) || /(Robert|Sarah|[A-Z][a-z]+)(?= (?:salary|roll|commence|start|contribute|adopt))/.exec(l) || [])[1] || '' });
      } else if (pending && l.length > 40) flushHeading();
    }
    flushHeading();
    recs.forEach(r => { r.kind = 'recommend'; if (!r.amount && !r.product) { r.check = true; r.reason = 'No amount or product found in this line'; } });
    if (!scope.size) recs.forEach(r => scope.add(r.area));
    return normalisePlan({ docType, adviser, ar, licensee, scope: [...scope], exclusions: excl, fees, recs, source: 'rules' });
  }
  /* ---- v77: read a structured request (headings and tables) into a plan ---- */
  const clientNames = st => { let n = (st.clients || []).slice(); const F = state.F; if (!n.length && F) n = F.persons.map(p => p.split(' ')[0]); return [...new Set(n)].filter(x => /^[A-Z][a-z]+$/.test(x)); };
  const VERB = '(?:contribute|commute|refresh|invest|roll(?:\\s?over)?|switch|commence|establish|consolidate|adopt|purchase|transfer|rebalance|increase|reduce|take out|cancel|replace|redirect|start|set up|open|close)';
  const areaFor = c => (/\bportfolio\b|\ballocation\b|\binvest(?:ment|ing)?\b/i.test(c) && !/contribut/i.test(c)) ? 'Investment portfolio' : (toArea(c) || areaOf(c));
  function parseStructured(text, st) {
    const names = clientNames(st); curGoals = (st.goals || []).slice();
    const recs = [], setAside = []; let aid = 0, noAuthority = false, lastPerson = '';
    const aside = (t, reason) => setAside.push({ id: 'A' + (++aid), text: t, reason });
    const personIn = t => names.find(n => new RegExp(`\\b${n}\\b`).test(t)) || '';
    const mk = o => { const r = Object.assign({ id: 'R' + (recs.length + 1), title: '', text: '', area: 'Retirement planning', amount: '', product: '', replaces: '', goal: '', person: '', kind: 'recommend', check: false, reason: '', rationale: '' }, o); r.title = r.title || titleOf(r.text); if (!r.goal) r.goal = r.kind === 'retain' ? (curGoals.find(g => /unchanged/i.test(g)) || '') : goalFor(r.text); recs.push(r); return r; };
    const ACT = new RegExp(`\\b${VERB}\\b|salary sacrifice|recommend`, 'i');
    const sentences = (st.adviceProse || '').split(/(?<=[.!?])\s+(?=[A-Z])/).map(x => x.trim()).filter(Boolean);
    for (const sn of sentences) {
      const bare = sn.replace(/[.!?]+$/, '').trim();
      if (/\bno implementation authority\b|\bnot (?:been )?authori[sz]ed\b|\bno authority\b/i.test(bare)) { noAuthority = true; aside(sn, 'Limitation: no implementation authority. It is stated under Next steps in the draft.'); continue; }
      if (/^(?:prepare|draft|produce|provide|write|complete|please)\b/i.test(bare)) { aside(sn, 'Instruction to the paraplanner, not advice to the client'); continue; }
      if (/^(?:no change to|retain|keep)\b/i.test(bare)) {
        bare.replace(/^(?:no change to|retain|keep)\s+/i, '').replace(/\s+unchanged$/i, '').split(/\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+/).map(x => x.trim()).filter(Boolean)
          .forEach(it => mk({ kind: 'retain', text: `We recommend no change to ${it}`, product: it, area: areaFor(it), person: personIn(it) }));
        continue;
      }
      const label = /^([^:]{0,90}):\s*(.+)$/.exec(bare);
      const hedged = !!(label && /under investigation|proposed|possible|consider|subject to|\bif\b/i.test(label[1]));
      const body = label && /recommend|advice|strategy|proposal/i.test(label[1]) ? label[2] : bare;
      if (!ACT.test(body)) { aside(sn, 'No action found in this sentence'); continue; }
      body.split(new RegExp(`,\\s+(?:and\\s+)?(?=${VERB}\\b)`, 'i')).map(c => c.trim().replace(/\.$/, '')).filter(Boolean).forEach(c0 => {
        const p0 = personIn(c0), inferred = !p0 && !!lastPerson, person = p0 || lastPerson; if (p0) lastPerson = p0;
        let c = c0; if (person) c = c.replace(new RegExp(`\\b${person}\\s+(?=(?:super|MyNorth|Challenger|pension|account|accumulation))`, 'g'), `${person}’s `);
        const pr = products(c), why = [], refresh = /\brefresh(?!ed)\b/i.test(c);
        if (hedged) why.push('Described as under investigation in the request');
        if (/\b(?:approximately|about|around)\b/i.test(c)) why.push('Amount is approximate');
        if (/most appropriate|eligible pathway|whichever|to be confirmed/i.test(c)) why.push('Pathway not yet chosen');
        if (inferred) why.push('Client taken from the previous action');
        if (!names.length) why.push('Client not identified');
        if (refresh) why.push('A refresh replaces the existing pension: confirm the replacement comparison');
        const lead = person ? `We recommend that ${person} ` : names.length ? `We recommend that ${names.join(' and ')} ` : 'We recommend that [TBC: client] ';
        mk({ text: `${lead}${c}`.replace(/\s+/g, ' '), area: areaFor(c), amount: amt(c), product: refresh && pr[0] ? `${pr[0]} (refreshed)` : (pr[0] || ''), replaces: refresh && pr[0] ? pr[0] : '', person, check: why.length > 0, reason: why.join('; ') });
      });
    }
    (st.retain || []).forEach(row => {
      const key = toks(row[0]), hit = recs.filter(r => r.kind === 'retain').map(r => ({ r, n: toks(r.product).filter(w => key.includes(w)).length })).sort((a, b) => b.n - a.n)[0];
      if (hit && hit.n > 0) hit.r.rationale = row[1] || '';
      else mk({ kind: 'retain', text: `We recommend no change to ${row[0]}`, product: row[0], area: areaFor(row[0]), person: personIn(row[0]), rationale: row[1] || '', check: true, reason: 'Listed in the no-change section but not named in the advice request' });
    });
    return { docType: 'SOA', adviser: '', ar: '', licensee: '', scope: [], exclusions: [], fees: { initial: '', ongoing: '' }, recs, setAside, noAuthority, source: 'rules' };
  }
  /* ---- v96: recommendations from a form-style request: one recommendation per numbered item ---- */
  function parseForm(st) {
    const F = st.form, names = (st.clients || []).slice(), recs = []; let aid = 0;
    const label = o => !o || /^(?:joint|smsf|both|client|spouse)$/i.test(o) ? (names.length ? names.join(' and ') : 'the clients') : o;
    const INSURERS = /\b(TAL|Zurich|AIA|MetLife|Resolution Life|Encompass|Clearview|MLC|NEOS|Asteron|BT|OnePath|Integrity)\b/;
    const tokens = s => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !['super', 'fund', 'superannuation', 'account', 'the', 'your', 'and', 'existing', 'proposed'].includes(w));
    const lowerFirst = s => s.replace(/^([A-Z])/, c => c.toLowerCase());
    const clauseOf = (s, owner) => {
      let c = s.replace(/[.]+$/, '').replace(/^(?:our )?recommendation\s*:\s*/i, '');
      c = c.replace(/^(?:[A-Z][a-z]+(?:\s+and\s+[A-Z][a-z]+)?,?\s+)?we (?:have )?recommend(?:ed)?(?: that)?\s+(?:you(?: both)?\s+)?/i, '');
      c = c.replace(new RegExp(`^(?:${[...names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'Joint', 'SMSF', 'Both'].join('|')})\\s+(?=[a-z])`), '');            // "Daniel apply for…" -> "apply for…"
      c = lowerFirst(c).replace(/\brollover(?=\s+(?:your|the)\b)/i, 'roll over');
      return c;
    };
    const areaOfItem = (t, owner) => /\bLRBA\b|investment property|purchas\w+\s+(?:a |an )?[\w ]{0,30}property/i.test(t) ? 'Property / gearing'
      : /investment bond|child ?builder/i.test(t) ? 'Investment bond' : /roll(?:ing)?\s?over|consolidat/i.test(t) ? 'Super rollover / consolidation'
      : /contribution|salary sacrific/i.test(t) ? 'Super contributions' : /insurance|life cover|\btpd\b|trauma|income protection/i.test(t) ? 'Personal insurance'
      : /bank account|\bCMA\b|share trade|trade account/i.test(t) ? (/SMSF/i.test(t) ? 'SMSF' : 'Investment portfolio') : areaFor(t);
    F.items.forEach(it => {
      const lbl = label(it.owner), person = names.find(n => n === it.owner) || '';
      const consider = /^consider\b/i.test(it.title);
      let groups;
      if (it.recSents.length > 1 && it.recSents.every(s => /\bwe (?:have )?recommend(?:ed)?\b/i.test(s))) groups = it.recSents.map(s => [s]);
      else if (it.recSents.length) groups = [it.recSents];
      else groups = [[null]];
      groups.forEach(g => {
        let clause;
        if (g[0] === null) clause = lowerFirst(it.title.replace(/^(\w+)\s+([A-Z][a-z]+ing)\b/, (m, a, b) => `${a} ${b.toLowerCase()}`)).replace(/^consider\s+/i, 'consider ');
        else clause = g.map(s => clauseOf(s, it.owner)).join(' and ').replace(/\band\s+make\b/i, 'and make');
        if (/^(?:review|consider)\b/i.test(clause) && g[0] !== null) clause = clause;
        const text = `We recommend that ${lbl} ${clause}`.replace(/\s+/g, ' ').trim().replace(/[.]*$/, '.');
        const rep = /roll(?:ing)?\s?over\s+(?:your\s+)?(.+?)\s+into\s+(?:your\s+)?(.+?)(?:[.,]|$)/i.exec(clause);
        const est = /establish\s+an?\s+(.+?)\s+in\s+the\s+name\b/i.exec(clause), ins = INSURERS.exec(clause + ' ' + it.detail), inv = /(Generation Life[^.]*?Investment Bond|\bChildBuilder[^.]*?Bond)/i.exec(clause);
        const product = rep ? rep[2].trim() : est ? est[1].trim() : inv ? inv[1].replace(/\s+for both.*$/i, '').trim() : ins ? ins[1] : /into your SMSF/i.test(clause) ? 'SMSF' : '';
        const price = /Purchase Price\s*:\s*\$([\d,]+)/i.exec(it.detail), amount = (price ? price[1] : ((/\$([\d,]+(?:\.\d+)?)/.exec(clause) || [])[1] || '')).replace(/,/g, '');
        const area = areaOfItem(clause + ' ' + it.title, it.owner), why = [];
        if (consider) why.push('Worded as “consider” in the request: confirm this is a firm recommendation');
        // cross-check with the products section of the same request
        const pb = F.prodBy[it.owner];
        if (pb && rep && pb.existing && !tokens(rep[1]).some(t => tokens(pb.existing).includes(t))) why.push(`Recommended Products lists ${pb.existing.trim()} as ${it.owner}'s existing fund, but this rolls over ${rep[1].trim()}`);
        if (pb && ins && pb.proposed.length && !pb.proposed.some(p => new RegExp(`\\b${ins[1]}\\b`, 'i').test(p)) && pb.proposed.some(p => INSURERS.test(p))) why.push(`This names ${ins[1]}, but Recommended Products lists ${pb.proposed.join(' / ')} for ${it.owner}`);
        recs.push({ id: 'R' + (recs.length + 1), title: titleOf(text), text, area, amount, product, replaces: rep ? rep[1].trim() : '', goal: it.goal, person, kind: 'recommend', check: why.length > 0, reason: why.join('; '), rationale: '', detail: it.detail, item: it.n });
      });
    });
    const setAside = [];
    return { docType: 'SOA', adviser: '', ar: '', licensee: '', scope: [], exclusions: [], fees: { initial: '', ongoing: '' }, recs, setAside, noAuthority: false, source: 'rules' };
  }
  // The structure of the request (adviser, date, fees, scope table, goals, evidence, scenarios, narrative) is read by code in every mode; only the recommendations come from the chosen reader
  // v103: standard order of recommendations, decided by the advice area (scope)
  const AREA_RANK = { 'Super rollover / consolidation': 1, 'SMSF': 1.2, 'Super contributions': 1.4, 'Transition to retirement': 2, 'Retirement planning': 3, 'Retirement income / pension': 3, 'Centrelink / Age Pension': 3, 'Aged care': 3, 'Investment portfolio': 4, 'Investment bond': 4, 'Personal insurance': 5, 'Estate planning': 6, 'Debt management': 7, 'Property / gearing': 8, 'Cash flow / budgeting': 9 };
  const STD_ORDER = 'Super, Retirement (TTR / TRIS / TRIP), Retirement (pension / ABP), Personal investments, Insurance, Estate planning, Debt management, Gearing, Cash flow';
  const rankOf = r => AREA_RANK[r.area] || 99;
  const stdIdx = recs => recs.map((r, i) => i).sort((a, b) => rankOf(recs[a]) - rankOf(recs[b]) || a - b);
  function remapRecs(idx) {
    const P = G.plan, old = P.recs; P.recs = idx.map(o => old[o]);
    const inv = {}; idx.forEach((o, n) => { inv[o + 1] = n + 1; });
    const mapKeys = obj => { if (!obj || typeof obj !== 'object') return obj; const out = {}; Object.keys(obj).forEach(k => { const m = /^rec(\d+)(.*)$/.exec(k); out[m && inv[+m[1]] ? 'rec' + inv[+m[1]] + m[2] : k] = obj[k]; }); return out; };
    G.sections = mapKeys(G.sections); G.checks = mapKeys(G.checks); P.recs.forEach((r, i) => { r.id = 'R' + (i + 1); });
  }
  function moveRec(from, to) {
    const P = G.plan; if (!P || from === to || from < 0 || to < 0 || from >= P.recs.length || to >= P.recs.length) return;
    const idx = P.recs.map((_, i) => i), m = idx.splice(from, 1)[0]; idx.splice(to, 0, m); remapRecs(idx); P.manualOrder = true; save(); render();
  }
  function sortRecs() { const P = G.plan; if (!P) return; remapRecs(stdIdx(P.recs)); P.manualOrder = false; save(); render(); }
  function applyStructure(P, st) {
    P.source = P.source || 'rules';
    P.recs = P.recs || [];
    if (!P.manualOrder) P.recs = stdIdx(P.recs).map(i => P.recs[i]);
    P.recs.forEach((r, i) => { r.id = 'R' + (i + 1); });
    if (st.structured) {
      if (st.adviser) { P.adviser = st.adviser; P.adviserSrc = 'the request'; }
      if (!P.licensee && st.licenseeHint) { P.licensee = st.licenseeHint; P.licenseeNote = 'Practice name only. Add the licence number.'; }
      if (st.date) P.date = st.date;
      if (st.docType) { P.docType = st.docType; P.docTypeNote = st.docTypeCheck ? st.docTypeNote : ''; }
      const f = st.fees || {}; P.fees = P.fees || {};
      ['ongoing', 'initial'].forEach(k => { if (f[k] && !P.fees[k]) P.fees[k] = f[k]; if (f[k + 'Gst'] && !P.fees[k + 'Gst']) P.fees[k + 'Gst'] = f[k + 'Gst']; });
      P.feeChecks = (f.checks || []).slice();
      P.checklist = st.checklist; P.alternatives = st.alternatives; P.narrative = st.narrative; P.goals = st.goals; P.clientNames = st.clientFull || [];
      if (P.noAuthority === undefined) P.noAuthority = /no implementation authority/i.test(st.adviceProse || '');
      const inAreas = (st.scopeIn || []).map(toArea).filter(Boolean);
      P.scope = [...new Set((P.scope || []).concat(inAreas))]; P.scopeTable = [...new Set(inAreas)];
      P.scopeOutItems = (st.scopeOut || []).map(it => ({ item: it, area: toArea(it) })).filter(x => x.area);
      P.setAside = (P.setAside || []).concat(st.sections.filter(sc => sc.head && sc.role !== 'advice' && sc.lines.length).map((sc, i) => ({ id: 'S' + i, section: sc.title, summary: true, count: sc.lines.length, reason: sc.warn || REQ_ROLE_NOTE[sc.role] || '' })));
    }
    P.normalised = false;
    return normalisePlan(P);
  }
  function parseLocal(text) {
    const st = requestStructure(text);
    const plan = st.form ? parseForm(st) : st.structured ? parseStructured(text, st) : parseLegacy(text);
    if (st.structured && !plan.recs.some(r => r.kind === 'recommend')) {
      const lg = parseLegacy(st.adviceProse || text);
      lg.recs.forEach(r => { r.check = true; r.reason = r.reason || 'Read with looser rules: confirm this is a recommendation'; plan.recs.push(r); });
    }
    return applyStructure(plan, st);
  }
  const PARSE_SYSTEM = `You turn an Australian financial adviser's request or free-text instructions into a structured plan for a Statement of Advice. Use only what the instructions and CLIENT FACTS say; never invent products, amounts or goals.
Only text that tells the paraplanner what advice to give becomes a recommendation. Never turn objectives, scenarios to model, fee details, evidence lists, narrative requirements, analysis requirements or gaps into recommendations. Split a compound sentence into single actions, one concrete action each. "No change to X" or "retain X" is kind "retain", one per product. Link each recommendation to the client goal it serves where the facts give one.
Set check true, with a short reason, when anything is uncertain: approximate amount, option not yet chosen, client inferred, or the request says "under investigation". List sentences you did not use in setAside with the reason.
Reply with JSON only: {"docType":"SOA|ROA","adviser":"","ar":"","licensee":"","scope":["advice area"],"exclusions":["area not covered"],"fees":{"initial":"2200","ongoing":"3300","initialMethod":"Invoiced to the client | Deducted from the platform / product | Deducted from the super fund | Deducted from the pension account","initialGst":"Including GST | Excluding GST","initialPayer":"Client | Partner | Joint","ongoingMethod":"same options","ongoingGst":"same options","ongoingPayer":"same options"},"recs":[{"id":"R1","kind":"recommend|retain","title":"short title","text":"We recommend …","area":"one of: ${AREAS.join(' | ')}","amount":"15000","product":"fund or product named","replaces":"product being replaced, if any","goal":"client goal in the client's words, or empty","person":"client first name or empty","check":false,"reason":""}],"setAside":[{"text":"sentence not used","reason":"why"}]}`;
  const chunkText = (t, n) => { const out = []; let cur = ''; for (const l of String(t).split('\n')) { if (cur && cur.length + l.length + 1 > n) { out.push(cur); cur = ''; } cur += (cur ? '\n' : '') + l; } if (cur) out.push(cur); return out; };
  // For a structured request only the parts that carry advice go to External AI: fewer tokens, and no tables to mistake for recommendations
  const aiPayload = st => st.sections.filter(sc => !sc.head || ['advice', 'scope', 'objectives', 'nochange'].includes(sc.role)).map(sc => (sc.head ? `## [${sc.role}] ${sc.title}\n` : '') + sc.lines.join('\n')).join('\n\n');
  async function parseAi() {
    if (AI.task) { G.status = aiBusyText(); render(); return; }
    if (!geminiReady()) { setDlg.showModal(); return; }
    if (G.locked && !confirm('The list is locked as final. Read again and replace it? Your current list is kept under Earlier readings.')) return;
    snapshot('Before the External AI reading');
    const st = requestStructure(G.instructions), parts = chunkText(st.structured ? aiPayload(st) : G.instructions, 14000);
    const signal = aiBegin('genparse'); G.busy = true; G.status = `Reading the request with External AI (${parts.length} request${parts.length === 1 ? '' : 's'})…`; render();
    try {
      const js = [];
      for (const [i, part] of parts.entries()) {
        G.status = `Reading the request with External AI: part ${i + 1} of ${parts.length}…`; render();
        const out = await aiComplete(PARSE_SYSTEM, `${clientFactsText()}\n\nADVISER INSTRUCTIONS${parts.length > 1 ? ` (part ${i + 1} of ${parts.length})` : ''}:\n${part}`, { signal, ...writeOpts() });
        const jj = jsonObj(out); if (!jj || !Array.isArray(jj.recs)) throw new Error('the reply could not be read'); js.push(jj);
      }
      const j = js[0];
      js.slice(1).forEach(x => { j.recs = j.recs.concat(x.recs); j.scope = (j.scope || []).concat(x.scope || []); j.exclusions = (j.exclusions || []).concat(x.exclusions || []); j.setAside = (j.setAside || []).concat(x.setAside || []); j.fees = Object.assign({}, x.fees || {}, j.fees || {}); ['adviser', 'ar', 'licensee'].forEach(k => { if (!j[k] && x[k]) j[k] = x[k]; }); });
      const seen = new Set();
      j.recs = j.recs.map(r => ({ id: '', title: String(r.title || titleOf(String(r.text || ''))).slice(0, 110), text: String(r.text || '').slice(0, 600), area: AREAS.includes(r.area) ? r.area : areaOf(String(r.text || '')), amount: String(r.amount || '').replace(/[^\d.]/g, ''), product: String(r.product || ''), replaces: String(r.replaces || ''), goal: String(r.goal || ''), person: String(r.person || ''), kind: r.kind === 'retain' ? 'retain' : 'recommend', check: !!r.check, reason: String(r.reason || ''), rationale: '' }))
        .filter(r => r.text && !seen.has(r.text.toLowerCase().slice(0, 70)) && seen.add(r.text.toLowerCase().slice(0, 70)));
      const local = st.form ? parseForm(st) : st.structured ? parseStructured(G.instructions, st) : null;
      if (local) {
        local.recs.filter(r => r.kind === 'retain').forEach(lr => { const k = toks(lr.product); const mine = j.recs.find(r => r.kind === 'retain' && toks(`${r.product} ${r.text}`).some(w => k.includes(w))); if (mine) mine.rationale = lr.rationale; else j.recs.push(Object.assign({}, lr, { check: true, reason: lr.reason || 'Found by the on-device reader, not by External AI' })); });
        if (!j.recs.some(r => r.kind === 'recommend')) j.recs = j.recs.concat(local.recs.filter(r => r.kind === 'recommend'));
        j.noAuthority = local.noAuthority;
      }
      j.docType = j.docType === 'ROA' ? 'ROA' : 'SOA'; j.scope = Array.isArray(j.scope) ? j.scope : []; j.exclusions = Array.isArray(j.exclusions) ? j.exclusions : []; j.fees = j.fees || {}; j.source = 'External AI';
      j.setAside = (j.setAside || []).map((x, i) => ({ id: 'A' + (i + 1), text: String(x.text || '').slice(0, 300), reason: String(x.reason || 'General text') })).filter(x => x.text);
      G.plan = applyStructure(j, st); G.step = 'map';
      const nChk = G.plan.recs.filter(r => r.check).length;
      G.status = `External AI read ${G.plan.recs.length} item${G.plan.recs.length === 1 ? '' : 's'}${nChk ? `, ${nChk} marked Check` : ''}. Review the list, then lock it as final.`;
    } catch (err) { G.status = err.stopped ? 'Stopped.' : `Could not read with External AI: ${err.message}. The on-device reading is used instead.`; G.plan = parseLocal(G.instructions); G.step = 'map'; }
    G.busy = false; aiEnd(); save(); render(); renderPrivacy();
  }
  /* ---- section composers (local, rule-based) ---- */
  const tbc = s => `[TBC: ${s}]`;
  const names = () => { const F = state.F; return F && F.persons.length ? F.persons : (G.plan && G.plan.clientNames && G.plan.clientNames.length ? G.plan.clientNames : [tbc('client name')]); };
  const fy = () => effRates().fyLabel;
  const today = () => new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
  function sgFromRec(r) {
    const pre = toYou(r.text.replace(/^\s*\d+[.)]\s*/, ''));
    const text = /^[A-Z][a-z]+, we recommend you/.test(pre) || /^we recommend that\b/i.test(pre) ? pre : `We recommend ${pre.replace(/^(?:we |i )?(?:have |has |had )?recommend(?:ed|s)?(?: that)?\s*/i, '').replace(/^that\s+/i, '').replace(/^(?:also|further)\s+/i, '')}`;
    return { id: r.id, key: r.id, text: text.replace(/\.?$/, '.'), areas: [r.area], goals: r.goal ? [r.goal] : [], evidence: { benefits: false, risks: false, costs: false, alternatives: false, goals: false, replacement: r.replaces ? false : null }, section: '', groupText: '', loc: { text: '' } };
  }
  function pseudoA() {
    const F = state.F, fee = G.plan && G.plan.fees && G.plan.fees.ongoing ? [{ value: +G.plan.fees.ongoing }] : [];
    const sal = F && F.fields.find(f => f.key === 'salary');
    return { fees: fee, feeTruth: null, contrib: { salary: sal ? { value: sal.value } : null, sg: null }, rec: null, profile: null, pension: null, findings: [], text: '' };
  }
  function compose() {
    const P = G.plan, F = state.F, r = effRates(), st = state.settings, S = {}, nm = names(), both = nm.join(' and ');
    const doc = P.docType === 'ROA' ? 'Record of Advice' : 'Statement of Advice';
    S.cover = [`${doc.toUpperCase()}`, `Prepared for ${both}`, `Prepared by ${P.adviser || tbc('adviser name')}, Authorised Representative ${P.ar || tbc('AR number')}`, `${P.licensee || tbc('licensee name and AFSL number')}`, `Date: ${P.date || today()}`, `Version: draft 1 (generated by APAI, for adviser review)`].join('\n');
    const asked = F && F.areas ? F.areas.map(a => toArea(a.area)).filter(a => a && P.exclusions.includes(a)) : [];
    S.scope = [`Scope of this advice`, `This ${doc} covers: ${P.scope.length ? P.scope.join(', ') : tbc('advice areas')}.`, asked.length ? `You also asked about ${asked.join(', ')}. This advice does not cover ${asked.length === 1 ? 'that area' : 'those areas'}; if you would like advice on ${asked.length === 1 ? 'it' : 'them'}, please tell us.` : `It does not cover any other area of your finances. ${tbc('confirm no other area was requested')}`, `Our advice is based on the information you gave us${F && state.sources.length ? ` in your ${[...new Set(state.sources.map(d => /request|brief|instruction/i.test(d.type + ' ' + d.name) ? 'advice request' : /fact/i.test(d.type + ' ' + d.name) ? 'fact find' : 'statements'))].join(', ').replace(/, ([^,]*)$/, ' and $1')}` : ''}. If anything in the "About you" section is wrong or incomplete, please tell us before acting on this advice, as it may change our recommendations.`, `This advice is current for 30 days from the date above. ${tbc('confirm the licensee\'s validity period')}`].join('\n');
    const facts = F ? F.fields.map(f => `${f.label}${f.person ? ` (${f.person})` : ''}: ${f.display}`) : [];
    S.about = [`About you`, F ? F.summary : tbc('client summary from the fact find'), ...facts.map(x => `- ${x}`), F && F.funds.length ? `Super and investments: ${F.funds.map(f => `${f.fund} ${fmt$(f.balance)}`).join('; ')}.` : '', F && F.liabilities.length ? `Debts: ${F.liabilities.map(l => `${l.type} ${fmt$(l.balance || l.amount || 0)}`).join('; ')}.` : '', F && F.insurance.length ? `Existing insurance: ${F.insurance.map(i => `${i.type || 'cover'} ${i.amount ? fmt$(i.amount) : ''} ${i.fund ? `(${i.fund})` : ''}`.trim()).join('; ')}.` : '', F ? (() => { const ph = insuranceRows(F).filter(r => r.placeholder); return ph.length ? `No cover recorded for ${[...new Set(ph.map(r => `${r.person ? r.person.split(' ')[0] + ' ' : ''}${r.type}`))].join(', ')}. ${tbc('shown as $0 in the fact find: check whether this cover is held')}` : ''; })() : '', F && (F.incomes || []).length ? `Other income: ${F.incomes.map(x => `${x.type} ${fmt$(x.amount)}${x.per ? ' per ' + x.per : ''}`).join('; ')}.` : '', F && (F.expenses || []).length ? `Expenses: ${F.expenses.map(x => `${x.type} ${fmt$(x.amount)}${x.per ? ' per ' + x.per : ''}`).join('; ')}.` : '', (P.checklist || []).filter(c => c.kind === 'issue').length ? tbc(`evidence still needed before this advice is issued: ${(P.checklist || []).filter(c => c.kind === 'issue').map(c => c.item).join('; ')}`) : ''].filter(Boolean).join('\n');
    S.goals = [`Your goals and objectives`, ...(F && F.objectives.length ? F.objectives.map(o => `- ${o.text}`) : (P.goals && P.goals.length) ? P.goals.map(g => `- ${g}`) : [`- ${tbc('each goal in the client\'s own words, from the fact find')}`]), `We have ranked these as you told us. ${tbc('confirm priority order and timeframe for each goal')}`].join('\n');
    const A = pseudoA();
    const addToBlock = (txt, key, items) => { if (!items.length) return txt; const H = DRAFT_HEADINGS[key], ls = txt.split('\n'), at = ls.findIndex(l => l.trim() === H), add = key === 'why' ? items : items.map(x => '- ' + x); if (at < 0) return `${txt}\n\n${H}\n${add.join('\n')}`; let j = at + 1; while (j < ls.length && ls[j].trim() !== '') j++; ls.splice(j, 0, ...add); return ls.join('\n'); };
    // what the request asked the draft to cover goes on the first recommendation: the contribution one when there is one
    const firstRec = (() => { const k = P.recs.findIndex(x => x.kind !== 'retain' && x.area === 'Super contributions'); return k >= 0 ? k : P.recs.findIndex(x => x.kind !== 'retain'); })();
    const bucket = { why: [], benefits: [], risks: [] };
    (P.narrative || []).forEach(n => { if (/no[- ]change|did not authori[sz]e/i.test(n)) return; const t = tbc(`cover: ${n}`); if (/\brisks?\b|\bcosts?\b|\btax\b|liquidity|centrelink|estate/i.test(n)) bucket.risks.push(t); else if (/portfolio|option|\baims?\b|benefit/i.test(n)) bucket.benefits.push(t); else bucket.why.push(t); });
    P.recs.forEach((rec, i) => {
      const head = `Recommendation ${i + 1}: ${recTitle(rec)}`;
      const meta = [rec.kind === 'retain' ? 'No change' : '', rec.amount ? `Amount: ${fmt$(+rec.amount)}` : '', rec.product ? `Product: ${rec.product}` : '', rec.replaces ? `Replaces: ${rec.replaces}` : '', rec.person ? `For: ${rec.person}` : ''].filter(Boolean).join(' · ') || `Advice area: ${rec.area}`;
      let body;
      if (rec.kind === 'retain') {
        const prod = rec.product || tbc('product');
        const goalLine = rec.goal ? `This supports the goal you told us about: ${rec.goal.replace(/^./, c => c.toLowerCase()).replace(/\.$/, '')}.` : tbc('which of your goals keeping this product meets, in your words');
        body = [DRAFT_HEADINGS.why, `We recommend no change to ${prod}. ${tbc('purpose of the product, current value, costs, allocation and beneficiary')}${rec.rationale ? ` ${tbc(`the request asks for: ${rec.rationale}`)}` : ''}`, goalLine, '',
          DRAFT_HEADINGS.benefits, `- ${tbc('what you keep by making no change')}`, '',
          DRAFT_HEADINGS.risks, `- ${tbc('risks of leaving it unchanged, including fees, Centrelink and estate effects')}`, '',
          DRAFT_HEADINGS.costs, `- ${tbc('current fees and costs of the product')}`, '',
          DRAFT_HEADINGS.alternatives, `- ${tbc('alternatives considered, such as replacing or cancelling it, and why they are not preferred')}`].join('\n');
      } else {
        const sg = sgFromRec(rec), d = draftFor(sg, A, F, r, st, false); body = d.text;
        if (i === firstRec) {
          body = addToBlock(body, 'why', bucket.why); body = addToBlock(body, 'benefits', bucket.benefits); body = addToBlock(body, 'risks', bucket.risks);
          if ((P.alternatives || []).length) body = addToBlock(body, 'alternatives', P.alternatives.map(x => `${x.name}: ${tbc('result, and why it is or is not preferred')}`));
        }
      }
      if (rec.check) body = addToBlock(body, 'why', [tbc(`confirm this recommendation: ${rec.reason || 'marked Check'}`)]);
      S['rec' + (i + 1)] = [head, meta, toYou(body)].filter(Boolean).join('\n');
    });
    const reps = P.recs.filter(x => x.replaces);
    if (reps.length) S.replacement = [`Replacing a product: what you give up`, `Under the Corporations Act we must tell you what you lose and gain when we recommend replacing one product with another.`, ...reps.map(x => `- ${x.replaces} to ${x.product || tbc('new product')}: fees now ${tbc(`total annual fees in ${x.replaces}`)} compared with ${tbc(`total annual fees in ${x.product || 'the new product'}`)}; insurance in ${x.replaces}: ${tbc('cover type, amount and premium, and whether it can be replaced')}; other benefits lost: ${tbc('any benefit you cannot buy again')}; exit or transaction costs: ${tbc('amount')}; tax consequences: ${tbc('any CGT or contributions-tax effect')}.`), `Do not close any existing account until the new account is open and any insurance you want to keep is in place.`].join('\n');
    const payer = w => w === 'Joint' ? 'paid jointly by you both' : w === 'Partner' ? `paid by ${nm[1] || 'your partner'}` : `paid by ${nm[0]}`;
    const feeLine = (label, amt, m, g, p) => `${label}: ${amt ? fmt$(+amt) : tbc(label.toLowerCase())} ${g === 'Excluding GST' ? 'plus GST' : 'including GST'}, ${m.charAt(0).toLowerCase() + m.slice(1)}, ${payer(p)}.`;
    S.fees = [`Fees, costs and how we are paid`, feeLine('Initial advice fee', P.fees.initial, P.fees.initialMethod, P.fees.initialGst, P.fees.initialPayer), feeLine('Ongoing advice fee (a year)', P.fees.ongoing, P.fees.ongoingMethod, P.fees.ongoingGst, P.fees.ongoingPayer), ...(P.feeChecks || []).map(c => tbc(`${c.label}: ${c.note}`)), /platform|product|super|pension/i.test(P.fees.ongoingMethod + P.fees.initialMethod) ? `A fee deducted from a product reduces the balance of that account, and the product issuer may charge for the deduction. ${tbc('name the account the fee is deducted from')}` : '', `Product and platform fees: ${tbc('administration, investment and other fees for each recommended product, in percentages and dollars')}.`, `Commissions: ${tbc('none, or the amount and who pays it')}. Other benefits: ${tbc('any benefit the adviser or licensee receives in connection with this advice')}.`].join('\n');
    S.conflicts = [`Associations, interests and conflicts`, `${P.licensee || tbc('licensee')} ${tbc('describe any ownership link with a product issuer, referral arrangement or other interest that could influence this advice, or state that there is none')}.`, `Where a conflict exists we have given priority to your interests.`].join('\n');
    S.risks = [`Important information and risks`, `The value of investments can go down as well as up, and returns are not guaranteed. Past performance is not a reliable indicator of future performance.`, `This advice does not include projections. Any figures are the amounts you told us, the product figures we have cited, or the ${fy()} statutory caps and rates: concessional cap ${fmt$(r.cc)}, non-concessional cap ${fmt$(r.ncc)}, Super Guarantee ${r.sg}%, general transfer balance cap ${fmt$(r.tbc)}.`, `Tax and superannuation law can change. ${tbc('any assumption about future law or rates')}`].join('\n');
    S.next = [`What happens next`, `1. Read this ${doc} and ask us about anything that is unclear.`, `2. If you agree, sign the Authority to Proceed. We then implement the recommendations in the order shown.`, `3. We will confirm each step in writing and review your plan ${tbc('review frequency, e.g. annually')}.`, ...(P.noAuthority ? ['This discussion did not authorise us to implement any recommendation. We will take no action until you sign the Authority to Proceed.'] : []), `You have received our Financial Services Guide. ${tbc('FSG version and date')} If you have a complaint, contact us first; if it is not resolved, you can contact the Australian Financial Complaints Authority (AFCA).`].join('\n');
    Object.keys(S).filter(k => !/^rec\d/.test(k)).forEach(k => { S[k] = toYou(S[k]); });
    S.sign = [`Adviser declaration`, `I, ${P.adviser || tbc('adviser name')}, confirm that this advice is based on your relevant personal circumstances and that I have acted in your best interests in giving it.`, `Signed: ______________________  Date: ${today()}`, `${P.adviser || tbc('adviser name')}, Authorised Representative ${P.ar || tbc('AR number')} of ${P.licensee || tbc('licensee and AFSL')}`].join('\n');
    return S;
  }
  const ORDER = () => ['cover', 'scope', 'about', 'goals', ...(G.plan ? G.plan.recs.map((_, i) => 'rec' + (i + 1)) : []), ...(G.sections.replacement ? ['replacement'] : []), 'fees', 'conflicts', 'risks', 'next', 'sign'];
  const TITLE = k => ({ cover: 'Cover', scope: 'Scope of advice (s947B/C, RG 175)', about: 'About you (s961B(2)(a))', goals: 'Goals and objectives', replacement: 'Replacement product comparison (s947D)', fees: 'Fees and costs (s947B(2)(d))', conflicts: 'Associations and conflicts (s947B(2)(e), s961J)', risks: 'Important information and risks', next: 'Next steps, FSG and complaints', sign: 'Adviser declaration' })[k] || `Recommendation ${k.slice(3)} (s961B, s961G)`;
  function build() { if (!G.plan || !G.plan.recs.length) { G.status = 'Add at least one recommendation to the strategy map first.'; render(); return; } G.sections = compose(); tidyKeys(Object.keys(G.sections)); G.checks = {}; G.step = 'draft'; G.status = `Drafted ${Object.keys(G.sections).length} sections from the facts and instructions. Edit any section, or polish with External AI.`; save(); render(); }
  function fullText() { return ORDER().filter(k => G.sections[k]).map(k => G.sections[k]).join('\n\n'); }
  const POLISH_SYSTEM = `You are an experienced Australian paraplanner writing a Statement of Advice that must comply with the Corporations Act 2001 (Pt 7.7: s947B, s947C, s947D; Pt 7.7A: s961B, s961G, s961J) and ASIC RG 175. Rewrite each DRAFT SECTION in clear, plain, client-facing Australian English, concise and accurate.
Rules: use only the facts and figures in the drafts, the CLIENT FACTS and the CURRENT RATES; never add figures, products or projections; keep every [TBC: …] marker exactly as written (you may move it); keep the first line as the section heading; no absolute promises ("will", "guaranteed"); keep lists as "- " lines.
Reply with JSON only: {"sections":[{"key":"","text":""}]}`;
  async function polish(keys) {
    if (AI.task) { G.status = aiBusyText(); render(); return; }
    if (!geminiReady()) { setDlg.showModal(); return; }
    keys = keys.filter(k => G.sections[k]); if (!keys.length) return;
    tidyKeys(keys); save();
    const tr = []; for (let i = 0; i < keys.length; i += 3) tr.push(keys.slice(i, i + 3));
    const signal = aiBegin('genpolish'); G.busy = true; let done = 0;
    try {
      for (const [n, t] of tr.entries()) {
        if (govLeft() < 1) throw govQuotaError(`today's request allowance is used up; ${govResetText()}`);
        G.status = `Polishing sections with External AI: tranche ${n + 1} of ${tr.length} (${t.map(TITLE).join(', ')})…`; render();
        const body = `${ratesBlock()}\n\n${clientFactsText()}\n\n${t.map(k => `DRAFT SECTION key=${k}:\n${G.sections[k]}`).join('\n\n')}`;
        const j = jsonObj(await aiComplete(POLISH_SYSTEM, body, { signal, ...writeOpts(), temperature: 0.2 })) || {};
        (Array.isArray(j.sections) ? j.sections : []).forEach(x => { const k = String(x.key || ''); if (G.sections[k] && String(x.text || '').trim().length > 40) { G.sections[k] = toYou(String(x.text).trim()); done++; } });
        save(); render();
      }
      G.status = `${aiLabel()} polished ${done} section${done === 1 ? '' : 's'} in ${tr.length} request${tr.length === 1 ? '' : 's'}. Read every section before use; [TBC] items still need the adviser.`;
    } catch (err) { G.status = err.stopped ? 'Stopped.' : `Polishing ${err.quota ? 'paused' : 'stopped'}: ${err.message}. ${done} section${done === 1 ? '' : 's'} updated.`; }
    G.busy = false; aiEnd(); save(); render(); renderPrivacy();
  }
  function docx(text) {
    const te = new TextEncoder(), W = `xmlns:w="${W_NS}"`, X = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const paras = text.split('\n').map((l, i, arr) => { const isHead = l && (i === 0 || !arr[i - 1]) && l.length < 90 && !/[.:]$/.test(l) && !/^- /.test(l); const t = l.replace(/^- /, '• '); return `<w:p>${isHead ? '<w:pPr><w:spacing w:before="240"/></w:pPr>' : ''}${t.split(/(\[TBC[^\]]*\])/).filter(x => x !== '').map(x => /^\[TBC/.test(x) ? `<w:r><w:rPr><w:color w:val="000000"/><w:highlight w:val="yellow"/></w:rPr><w:t xml:space="preserve">${X(x)}</w:t></w:r>` : `<w:r>${isHead ? '<w:rPr><w:b/><w:sz w:val="28"/></w:rPr>' : ''}<w:t xml:space="preserve">${X(x)}</w:t></w:r>`).join('') || '<w:r><w:t></w:t></w:r>'}</w:p>`; }).join('');
    const files = {
      '[Content_Types].xml': te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`),
      '_rels/.rels': te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
      'word/document.xml': te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${paras}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`),
    };
    return new Blob([storeZip(files)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }
  const fileStem = () => `${(G.plan && G.plan.docType) || 'SOA'}-draft-${names()[0].replace(/\[.*\]/, 'client').replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}`;
  function download(kind) {
    const text = fullText(); if (!text) return;
    let blob; if (kind === 'docx') { try { blob = soaDocx(G, G.plan, state.F); } catch (err) { console.warn('template docx failed, plain copy used', err); blob = docx(text); } } else blob = new Blob([text], { type: 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${fileStem()}.${kind}`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function sendToReview() {
    const text = fullText(); if (!text) return;
    const inp = $('#soaInput');
    try {
      const name = `${fileStem()}.docx`, buf = await soaDocx(G, G.plan, state.F).arrayBuffer();
      const res = await parseDocx(buf); res.meta.fileName = name;
      state.pendingDoc = { ...res, name }; inp.value = res.text;
      commitScanFromDialog();
    } catch (err) {
      console.warn('template handoff failed, text used', err);
      inp.value = text; state.pendingDoc = null; state.docName = null;
      commitScanFromDialog(); state.docName = `${fileStem()}.txt`;
    }
    render(); GATE.add(GATE.r, 'sources'); GATE.add(GATE.r, 'final-soa'); V70.go('audit');
  }
  /* ---- rendering ---- */
  const inp = (k, v, ph) => `<input type="text" data-plan="${k}" value="${esc(v || '')}" placeholder="${esc(ph || '')}">`;
  const sel = (k, opts, v) => `<select data-plan="${k}">${opts.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  const hash = t => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return h; };
  const clone = o => JSON.parse(JSON.stringify(o === undefined ? null : o));
  // every destructive step first saves what is there, so any earlier reading can be restored
  // the built-in samples are never kept as an earlier reading
  const isSampleText = t => { t = String(t || '').trim(); return !!t && (t === String(SAMPLE_INSTRUCTIONS).trim() || t === String(SAMPLE_REQUEST).trim()); };
  function snapshot(label) {
    if (!G.plan && !String(G.instructions || '').trim()) return;
    if (isSampleText(G.instructions)) return;
    const sig = hash(JSON.stringify([G.instructions, G.plan, G.sections])); if (G.history[0] && G.history[0].sig === sig) return;
    G.history.unshift({ id: Date.now().toString(36) + G.history.length, at: new Date().toISOString(), label, sig, instructions: G.instructions, plan: clone(G.plan), sections: clone(G.sections), n: G.plan ? G.plan.recs.length : 0 });
    G.history = G.history.slice(0, 6);
  }
  function restore(id) {
    const h = G.history.find(x => x.id === id); if (!h) return;
    snapshot('Before restoring an earlier reading');
    G.instructions = h.instructions; G.plan = clone(h.plan); G.sections = clone(h.sections) || {}; G.checks = {}; G.step = G.plan ? 'map' : 'intake'; G.status = `Restored: ${h.label}.`; save(); render();
  }
  const historyCard = () => !G.history.length ? '' : `<section class="card"><div class="card-b"><details class="dd" ${Date.now() - new Date(G.history[0].at).getTime() < 120000 ? 'open' : ''}><summary><span class="f" style="display:block">Earlier readings <span class="tag">${G.history.length}</span></span><span class="note">Every time the list or the instructions are about to be replaced, the current version is saved here.</span></summary><div style="margin-top:8px">${G.history.map(h => `<div class="aside"><span>${esc(h.label)} <small class="note">${esc(new Date(h.at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))} · ${h.n} item${h.n === 1 ? '' : 's'}</small></span><span class="actions" style="gap:6px"><button class="btn utility" data-gact="restore" data-id="${esc(h.id)}">Restore</button><button class="btn utility" data-gact="del-hist" data-id="${esc(h.id)}" title="Delete this earlier reading">Delete</button></span></div>`).join('')}<div class="actions" style="margin-top:8px"><button class="btn utility" data-gact="clear-hist">Delete all earlier readings</button></div></div></details></div></section>`;
  const requestDocs = () => state.sources.filter(d => d.type === 'request');
  const requestBlock = () => requestDocs().length ? `<div class="callout know" style="margin:0 0 12px"><b class="h">Request detected</b><p>${requestDocs().map(d => esc(d.name)).join(', ')} is classed as an SOA / advice request. Reading it fills the instructions above and builds the strategy map: only the advice becomes recommendations, and anything unsure is marked Check.</p></div><div class="actions" style="margin:0 0 12px"><button class="btn primary" data-gact="read-request" ${G.busy ? 'disabled' : ''}>Read request</button><span class="tag ok">Recommended</span><span class="note">${geminiReady() ? 'Uses External AI (one request per 14,000 characters; only the advice parts are sent).' : 'Uses the on-device reader.'}</span></div>` : '';
  const chip = (a, zone) => { const src = [...new Set((G.plan.scopeSrc && G.plan.scopeSrc[a]) || [])]; return `<button type="button" class="chip" draggable="true" data-area="${esc(a)}" data-zone="${zone}" title="Drag to the other list, or press to move it across">⠿ ${esc(a)}${src.length ? `<small>${esc(src.join(', '))}</small>` : ''}</button>`; };
  const scopeBoard = P => `<div class="scopeboard">${['scope', 'exclusions'].map(z => `<div class="zone" data-drop="${z}"><h4>${z === 'scope' ? 'In scope' : 'Not covered'} <span class="tag">${P[z].length} of ${AREAS.length}</span></h4><div class="zlist">${P[z].map(a => chip(a, z)).join('') || '<span class="note">Drop an area here</span>'}</div></div>`).join('')}</div><p class="note" style="margin:6px 0 0">Drag an area between the lists, or press it to move it across. Areas used by a recommendation start in scope, and the request's scope table adds the rest. Each area not covered must be named in the SOA (RG 175).</p>`;
  function moveArea(a, to) {
    const P = G.plan; if (!P || !AREAS.includes(a)) return;
    if (to === 'exclusions') { const used = P.recs.map((r, i) => ({ r, i })).filter(x => x.r.area === a && x.r.kind !== 'retain'); if (used.length && !confirm(`Recommendation ${used.map(x => x.i + 1).join(', ')} is in "${a}". Taking it out of scope leaves that recommendation outside the stated scope. Move it anyway?`)) return; }
    P.scope = AREAS.filter(x => x === a ? to === 'scope' : P.scope.includes(x)); P.exclusions = AREAS.filter(x => !P.scope.includes(x)); save(); render();
  }
  const asideCard = P => { const it = P.setAside || []; if (!it.length) return ''; const sen = it.filter(x => !x.summary), sec = it.filter(x => x.summary); return `<details class="dd" style="margin-top:12px"><summary><span class="f" style="display:block">Set aside as not recommendations <span class="tag">${it.length}</span></span><span class="note">General text, requirements and tables that were not turned into recommendations. Promote anything that was left out by mistake.</span></summary><div style="margin-top:8px">${sen.map(x => `<div class="aside"><span>${esc(x.text)} <small class="note">${esc(x.reason)}</small></span><button class="btn utility" data-gact="promote" data-id="${esc(x.id)}">Promote to recommendation</button></div>`).join('')}${sec.map(x => `<div class="aside"><span><b>${esc(x.section)}</b> <small class="note">${esc(x.reason)} (${x.count} line${x.count === 1 ? '' : 's'})</small></span></div>`).join('')}</div></details>`; };
  const checklistCard = P => { const c = P.checklist || []; if (!c.length) return ''; const n = k => c.filter(x => x.kind === k).length; return `<details class="dd" style="margin-top:12px"><summary><span class="f" style="display:block">Pre-issue checklist <span class="tag warnt">${n('issue')} block issue</span> <span class="tag">${n('implementation')} block implementation</span> <span class="tag ok">${n('done')} complete</span></span><span class="note">From the request's evidence list and blocking gaps. Items that block issue are flagged in the draft.</span></summary><div class="scroll" style="margin-top:8px"><table class="facts"><thead><tr><th>Item</th><th>Detail</th><th>Status</th></tr></thead><tbody>${c.map(x => `<tr><td>${esc(x.item)}</td><td>${esc(x.detail)}</td><td><span class="tag ${x.kind === 'done' ? 'ok' : x.kind === 'issue' ? 'warnt' : ''}">${esc(x.status || 'open')}</span></td></tr>`).join('')}</tbody></table></div></details>`; };
  const noticeBox = P => { const n = [...(P.scopeConflicts || [])]; if (P.docTypeNote) n.push(`Document type: ${P.docTypeNote}`); (P.feeChecks || []).forEach(c => n.push(`${c.label}: ${c.note}`)); if (P.licenseeNote) n.push(P.licenseeNote); return n.length ? `<div class="callout att" style="margin-bottom:12px"><b class="h">Check before drafting</b><ul class="manual">${n.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''; };
  const tplBanner = () => { const t = TPL.get(); return t ? `<div class="callout know tplb"><p><b>Built on your template “${esc(t.name)}”.</b> ${t.enabled === false ? 'It is switched off, so the standard layout is used.' : 'Headings, fixed wording, fonts and styles come from it when the Word file is made.'}</p><button class="btn utility" data-gact="goto-template">Manage template</button></div>`
    : `<div class="callout know tplb"><p><b>Have your own template?</b> Add it once under Templates and every SOA is built on it.</p><button class="btn" data-gact="goto-template">Upload it here</button></div>`; };
  const tplLine = () => { const t = TPL.active(); if (!t) return '<p class="note" style="margin-top:6px">Layout: standard. <button class="linkbtn" data-gact="goto-template">Learn your own template</button></p>'; const m = TPL.missing(t); return `<p class="note" style="margin-top:6px">Layout: your template “${esc(t.name)}”.${m.length ? ` Sections it does not have are added at the end and marked [TBC] so you can move them: ${m.map(r => (TPL_ROLES.find(x => x[0] === r) || [, r])[1]).join(', ')}.` : ''}</p>`; };
  /* ---- v80: reasons for scoped-out areas, alternative products, lock as final, summary and worksheet ---- */
  const LOCK_WARN = 'These changes are considered final and report shows the same, please review information before locking';
  const REASON_SYSTEM = `You are an experienced Australian paraplanner. Rewrite each REASON for an advice area being outside the scope of a Statement of Advice in clear, plain, client-facing Australian English, one or two sentences, polite and accurate.
Rules: use only what the draft reason, risk and when and the CLIENT FACTS say; do not invent reasons, products or figures; keep every [TBC: …] marker exactly as written; no absolute promises.
Reply with JSON only: {"reasons":[{"key":"","reason":"","risk":"","when":""}]}. Keep each REASON in the form "You have told me that …", each RISK to one or two sentences about what the client may miss, and WHEN short (for example "Upon your request.").`;
  const reasonsCard = P => {
    if (!P.exclusions.length) return '';
    const ask = askedExcluded(P, state.F), rest = P.exclusions.filter(a => !ask.includes(a));
    const rw = (t, w) => Math.max(1, Math.ceil(String(t || '').length / w));
    const row = (key, o, rest2) => `<tr><th scope="row">${esc(key)}${rest2 ? '' : ' <small class="note">(asked)</small>'}</th>
      <td><textarea ${rest2 ? 'data-exr-rest="reason"' : `data-exr="${esc(key)}" data-k="reason"`} rows="${rw(o.reason, 38)}" aria-label="Reasons for not addressing ${esc(key)}">${esc(o.reason)}</textarea></td>
      <td><textarea ${rest2 ? 'data-exr-rest="risk"' : `data-exr="${esc(key)}" data-k="risk"`} rows="${rw(o.risk, 46)}" aria-label="Risks of not addressing ${esc(key)}">${esc(o.risk)}</textarea></td>
      <td><textarea ${rest2 ? 'data-exr-rest="when"' : `data-exr="${esc(key)}" data-k="when"`} rows="${rw(o.when, 14)}" aria-label="When ${esc(key)} will be addressed">${esc(o.when)}</textarea></td></tr>`;
    const n = ask.length + (rest.length ? 1 : 0);
    return `<details class="dd exr-d" style="margin-top:12px"><summary><span class="f" style="display:block">Reasons for areas outside scope <span class="tag">${n}</span></span><span class="note">Pre-filled in the practice's usual wording; click to show, edit or let the AI suggest. Used in the SOA, the Advice summary and the worksheet.</span></summary>
      <div class="scroll" style="margin-top:6px"><table class="exr"><thead><tr><th>Goal or need</th><th>Reasons for not addressing</th><th>Risks of not addressing</th><th>When</th></tr></thead><tbody>${ask.map(a => row(a, scopeFor(P, a), false)).join('')}${rest.length ? row(`Other areas, not requested: ${rest.join(', ')}`, scopeRest(P), true) : ''}</tbody></table></div>
      <div class="actions" style="margin-top:6px"><button class="btn utility" data-gact="polish-reasons" ${G.busy ? 'disabled' : ''}>Suggest and polish with ${aiLabel()}</button><button class="btn utility" data-gact="reset-reasons">Reset to default wording</button></div></details>`;
  };
  async function polishReasons() {
    const P = G.plan; if (!P) return;
    if (AI.task) { G.status = aiBusyText(); render(); return; }
    if (!geminiReady()) { setDlg.showModal(); return; }
    const ask = askedExcluded(P, state.F);
    const items = ask.map(a => ({ key: a, ...scopeFor(P, a) })); if (P.exclusions.some(a => !ask.includes(a))) items.push({ key: '__rest', ...scopeRest(P) });
    if (!items.length) return;
    const signal = aiBegin('genpolish'); G.busy = true; G.status = `Writing the reasons with ${aiLabel()}…`; render();
    try {
      if (govLeft() < 1) throw govQuotaError(`today's request allowance is used up; ${govResetText()}`);
      const j = jsonObj(await aiComplete(REASON_SYSTEM, `${clientFactsText()}\n\n${items.map(x => `AREA key=${x.key}\nREASON: ${x.reason}\nRISK: ${x.risk}\nWHEN: ${x.when}`).join('\n\n')}`, { signal, ...writeOpts(), temperature: 0.2 })) || {}; let n = 0;
      (Array.isArray(j.reasons) ? j.reasons : []).forEach(x => { const k = String(x.key || ''), o = { reason: String(x.reason || '').trim(), risk: String(x.risk || '').trim(), when: String(x.when || '').trim() }; if (o.reason.length < 12 && o.risk.length < 12) return; const clean = Object.fromEntries(Object.entries(o).filter(([, v]) => v.length >= 4).map(([a, v]) => [a, toYou(v)])); if (k === '__rest') { P.notRequested = { ...scopeRest(P), ...clean }; n++; } else if (ask.includes(k)) { (P.exclusionReasons = P.exclusionReasons || {})[k] = { ...scopeFor(P, k), ...clean }; n++; } });
      G.status = n ? `${aiLabel()} wrote ${n} entr${n === 1 ? 'y' : 'ies'}. Read them before use.` : `${aiLabel()} answered but nothing usable came back. Try again.`;
    } catch (err) { G.status = err.stopped ? 'Stopped.' : `AI request ${err.quota ? 'paused' : 'failed'}: ${err.message}.`; }
    G.busy = false; aiEnd(); save(); render(); renderPrivacy();
  }
  async function suggestWhy(i, j) {
    const P = G.plan, r = P && P.recs[i], a = r && r.alts && r.alts[j]; if (!a) return;
    if (AI.task) { G.status = aiBusyText(); render(); return; }
    if (!geminiReady()) { setDlg.showModal(); return; }
    const d = altFind(a.name), signal = aiBegin('genpolish'); G.busy = true; G.status = `Suggesting a reason with ${aiLabel()}…`; render();
    try {
      const j2 = jsonObj(await aiComplete(`You are an experienced Australian paraplanner. In one or two plain sentences, say why the ALTERNATIVE product was not recommended compared with the RECOMMENDED product for this client. Use only the facts given; do not invent fees or features; if the facts do not support a reason, say what the adviser should compare. Reply with JSON only: {"why":""}`, `${clientFactsText()}\n\nRECOMMENDATION: ${recTitle(r)}\nCURRENT PRODUCT: ${r.replaces}\nRECOMMENDED: ${r.product || '(not chosen)'}\nALTERNATIVE: ${a.name}${d ? `\nALTERNATIVE FEATURES: ${d.features}\nALTERNATIVE BENEFITS: ${d.benefits}` : ''}`, { signal, ...writeOpts(), temperature: 0.2 })) || {};
      const w = String(j2.why || '').trim(); if (w.length > 12) { a.why = toYou(w); G.status = 'Reason suggested. Read it before use.'; } else G.status = `${aiLabel()} answered but nothing usable came back.`;
    } catch (err) { G.status = err.stopped ? 'Stopped.' : `AI request ${err.quota ? 'paused' : 'failed'}: ${err.message}.`; }
    G.busy = false; aiEnd(); save(); render(); renderPrivacy();
  }
  const altCard = P => {
    const reps = P.recs.map((r, i) => ({ r, i })).filter(x => x.r.replaces); if (!reps.length) return '';
    const L = altLoad();
    const nAlt = reps.reduce((a, x) => a + (x.r.alts || []).length, 0);
    return `<details class="dd" style="margin-top:12px"><summary><span class="f" style="display:block">Alternative products <span class="tag">${nAlt}</span></span><span class="note">A product change is recommended, so list the alternatives that were considered and why each was discounted. Names come from your list in Rates &amp; settings; check them against the current PDS.</span></summary><div style="margin-top:6px">
      ${reps.map(({ r, i }) => `<div class="altbox"><b>${i + 1}. ${esc(recTitle(r))}</b> <small class="note">Replaces ${esc(r.replaces)} with ${esc(r.product || '[TBC: recommended product]')}</small>
        ${(r.alts || []).map((a, j) => { const d = L.find(x => x.name.toLowerCase() === a.name.toLowerCase()); return `<div style="margin-top:8px"><div class="actions" style="justify-content:space-between"><b>${esc(a.name)}</b><button class="xbtn" data-gact="del-alt" data-i="${i}" data-j="${j}">Remove</button></div>
          ${d ? `<small class="note" style="display:block">Features: ${esc(d.features)}<br>Benefits: ${esc(d.benefits)}</small>` : '<small class="warnflag">Not in your product list, so features and benefits will show as [TBC].</small>'}
          <div class="srcgrid" style="grid-template-columns:2fr 1fr;margin-top:4px"><label class="f">Why it was discounted <button type="button" class="linkbtn" data-gact="suggest-why" data-i="${i}" data-j="${j}" ${G.busy ? 'disabled' : ''}>Suggest with ${aiLabel()}</button><textarea data-alt-i="${i}" data-alt-j="${j}" data-k="why" rows="1" style="width:100%" placeholder="e.g. Higher ongoing fees for the same investment menu">${esc(a.why || '')}</textarea></label><label class="f">Owner<input type="text" data-alt-i="${i}" data-alt-j="${j}" data-k="owner" value="${esc(a.owner === undefined ? (r.person || '') : a.owner)}"></label></div></div>`; }).join('')}
        <div class="actions" style="margin-top:8px"><select data-alt-add="${i}" aria-label="Add an alternative product"><option value="">Add an alternative product…</option>${L.filter(x => !(r.alts || []).some(a => a.name === x.name) && x.name.toLowerCase() !== String(r.product || '').toLowerCase()).map(x => `<option>${esc(x.name)}</option>`).join('')}</select></div></div>`).join('')}</div></details>`;
  };
  const sigNow = () => hash(JSON.stringify([G.plan, G.sections]));
  const tbcUnique = () => [...new Set((fullText().match(/\[TBC[^\]]*\]/g) || []))];
  const DOCS = { summary: ['Advice summary', 'Advice-summary'], adw: ['Advice development worksheet', 'Advice-development-worksheet'] };
  function buildDoc(kind) {
    const fin = G.final; if (!fin) return null;
    return soaDocx({ sections: fin.sections }, fin.plan, state.F, { custom: advCustom(kind, fin, state.F, fin.tbc || []), plain: !(TPL.active() && G.docTpl !== false) });
  }
  const docStem = kind => `${DOCS[kind][1]}-${names()[0].replace(/\[.*\]/, 'client').replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}`;
  function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
  // PDF: the same page as the preview, sent to the browser's print dialog (choose Save as PDF)
  function printDoc(kind) {
    let html = '';
    try { if (kind === 'soa') soaDocx(G, G.plan, state.F); else buildDoc(kind); html = docxToHtml(soaDocx.last.docXml, soaDocx.last.tpl ? TPL.active() : null); } catch (e) { G.status = 'The PDF could not be built. Download the Word file instead.'; render(); return; }
    const css = [...document.styleSheets].flatMap(ss => { try { return [...ss.cssRules]; } catch (e) { return []; } }).filter(r => /docpage/.test(r.cssText)).map(r => r.cssText).join('\n');
    const extra = '@page{size:A4;margin:14mm} html,body{background:#fff;margin:0} .docpage{box-shadow:none!important;max-width:none!important;padding:0!important} .docpage .pbk{break-after:page;border:0!important;margin:0!important;height:0} .docpage *{-webkit-print-color-adjust:exact;print-color-adjust:exact} .docpage table.d-t tr{break-inside:avoid} .docpage h1{break-after:avoid}';
    const f = document.createElement('iframe'); f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;left:-9999px;top:0;width:900px;height:600px;border:0';
    f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(kind === 'soa' ? fileStem() : docStem(kind))}</title><style>${css}\n${extra}</style></head><body>${html}</body></html>`;
    f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { /* blocked */ } setTimeout(() => f.remove(), 120000); };
    document.body.appendChild(f); G.status = 'The print dialog opens next. Choose "Save as PDF" as the printer.'; render();
  }
  const lockPanel = tb => {
    const fin = G.final;
    if (!fin) return `<div class="callout att" style="margin-bottom:12px"><b class="h">Lock as final</b><p>${esc(LOCK_WARN)}.</p><p><b>${tb}</b> open [TBC] item${tb === 1 ? '' : 's'} in the draft.</p><div class="actions"><button class="btn primary" data-gact="lock-final">Lock as final</button></div><p class="note" style="margin-top:6px">Locking unlocks the Advice summary and the Advice development worksheet, both built from the locked plan.</p></div>`;
    const changed = fin.sig !== sigNow(), tpl = TPL.active();
    const docRow = k => `<tr><td><b>${DOCS[k][0]}</b><small>${k === 'summary' ? 'Client-facing, about two pages' : 'Internal, seven steps'}</small></td><td><div class="actions" style="gap:6px"><button class="btn" data-gact="doc-preview" data-doc="${k}">Preview</button><button class="btn" data-gact="doc-docx" data-doc="${k}">Word (.docx)</button><button class="btn" data-gact="doc-pdf" data-doc="${k}">PDF</button></div></td></tr>`;
    return `<div class="callout know" style="margin-bottom:12px"><div class="actions" style="justify-content:space-between"><b class="h">Locked as final on ${esc(fin.lockedOn || '')}</b><button class="btn utility" data-gact="unlock-final">Unlock</button></div>
      <p>The summary and worksheet below use the locked plan${fin.tbc && fin.tbc.length ? `, with ${fin.tbc.length} open [TBC] item${fin.tbc.length === 1 ? '' : 's'} listed in the worksheet` : ''}.</p>
      ${changed ? '<p class="warnflag">The plan or draft has changed since it was locked. The documents still show the locked version. Unlock and lock again to include the changes.</p>' : ''}
      ${tpl ? `<label class="live"><input type="checkbox" data-doctpl ${G.docTpl !== false ? 'checked' : ''}> Use my template “${esc(tpl.name)}” for fonts, colours and styles</label>` : ''}
      <div class="scroll" style="margin-top:6px"><table class="facts"><thead><tr><th>Document</th><th>Open or download</th></tr></thead><tbody>${docRow('summary')}${docRow('adw')}</tbody></table></div></div>`;
  };
  const previewCard = () => { let html = '', note = '';
    const pk = G.preview === 'summary' || G.preview === 'adw' ? G.preview : 'soa';
    try { if (pk === 'soa') soaDocx(G, G.plan, state.F); else buildDoc(pk); const l = soaDocx.last; html = docxToHtml(l.docXml, TPL.active()).replace(/\[TBC[^\]]*\]/g, m => `<mark class="tbc">${m}</mark>`); note = l.tpl ? `Built on your template “${esc(l.tpl)}”.` : 'Standard layout.'; if (l.notes && l.notes.length) note += ` Added after your template's sections: ${esc(l.notes.join(', '))}.`; }
    catch (e) { console.warn('preview', e); html = '<p class="note">The preview could not be built. Download the Word file instead.</p>'; }
    return `<section class="card"><div class="card-h"><div><h2>Live preview${pk === 'soa' ? '' : ': ' + DOCS[pk][0]}</h2><p class="desc">The same content as the Word file. ${note} Highlighted [TBC] items are for the adviser to complete. Page breaks show as dashed lines.</p></div><div class="actions"><button class="btn" data-gact="preview-close">Back to edit</button>${pk === 'soa' ? '<button class="btn primary" data-gact="dl-docx">Download Word (.docx)</button>' : `<button class="btn primary" data-gact="doc-docx" data-doc="${pk}">Download Word (.docx)</button><button class="btn" data-gact="doc-pdf" data-doc="${pk}">PDF</button>`}</div></div><div class="card-b previewwrap">${html}</div></section>`; };
  const box = () => $('#genWin');
  function render() {
    const box = $('#genWin'); if (!box) return;
    if (!G._purged) { G._purged = true; const n = G.history.length; G.history = G.history.filter(h => !isSampleText(h.instructions)); if (G.history.length !== n) save(); }
    if (!canReach(G.step)) G.step = STEPS.find(canReach) || 'intake';
    if (G.plan && !G.plan.normalised) normalisePlan(G.plan);
    const F = state.F, P = G.plan, nSrc = state.sources.length, nFacts = F ? F.fields.length : 0, nGoals = F ? F.objectives.length : 0;
    const steps = '';
    let body = '';
    const GATE = `<section class="card"><div class="card-h"><div><h2>Upload the source documents first</h2><p class="desc">Instructions open once at least one source document (the fact find and, if you have it, the SOA request) has been added. Each step then opens in order: instructions, strategy map, draft, output.</p></div><div class="actions"><button class="btn primary" data-gact="sources">Open Source documents</button><button class="btn utility" data-gact="sample-src">Load sample fact find &amp; request</button></div></div></section>`;
    if (G.step === 'intake' && !nSrc) body = GATE;
    else if (G.step === 'intake') body = `
      <section class="card"><div class="card-h"><div><h2>Client facts</h2><p class="desc">The draft is built only from the facts in the source documents. Upload them on the Source documents page, or load the sample.</p></div>
        <div class="actions"><button class="btn" data-gact="sources">Open Source documents</button><button class="btn utility" data-gact="sample-src">Load sample fact find &amp; request</button></div></div>
        <div class="card-b"><div class="sumgrid"><div><b>${nSrc}</b><span>documents</span></div><div><b>${nFacts}</b><span>facts</span></div><div><b>${nGoals}</b><span>goals</span></div></div>${F ? `<p class="summary">${esc(F.summary)}</p>` : '<p class="note">No facts yet.</p>'}</div></section>
      <section class="card"><div class="card-h"><div><h2>Adviser instructions</h2><p class="desc">Free text: who the clients are, the scope, each recommendation with amounts and products, fees, anything excluded. External AI reads messy notes best; the rule-based reader works offline.</p></div>
        <div class="actions"><button class="btn utility" data-gact="clear-instr" title="Empty the instructions and the list">Clear</button><button class="btn utility" data-gact="sample-instr">Load sample instructions</button></div></div>
        <div class="card-b">${requestBlock()}<textarea id="genInstr" rows="12" style="width:100%;resize:vertical" placeholder="e.g. Recommend Robert salary sacrifice $15,000 a year into AustralianSuper…">${esc(G.instructions)}</textarea>
        
        <div class="actions" style="margin-top:10px"><button class="btn ${requestDocs().length ? '' : 'primary'}" data-gact="parse-local">Read instructions (on this device)</button><button class="btn" data-gact="parse-ai" ${G.busy ? 'disabled' : ''}>Read instructions with External AI</button></div>
        ${G.status ? `<p class="live" style="margin-top:8px">${esc(G.status)}</p>` : ''}</div></section>${historyCard()}`;
    else if (G.step === 'map') body = `
      <section class="card"><div class="card-h"><div><h2>Strategy map</h2><p class="desc">One row per recommendation. Each is tied to an advice area and a client goal; the draft follows this map exactly. Read from the instructions by ${esc(P.source || 'rules')}.</p></div>
        <div class="actions"><button class="btn utility" data-gact="lock" title="Once locked, reading again asks before replacing the list">${G.locked ? 'Unlock list' : 'Lock list as final'}</button><button class="btn" data-gact="add-rec">Add recommendation</button><button class="btn primary" data-gact="build">Build the draft</button></div></div>
        <div class="card-b">${noticeBox(P)}${G.locked ? '<p class="live">Locked as final.</p>' : ''}
          <div class="srcgrid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
            <label class="f">Document type<select data-plan="docType"><option value="SOA" ${P.docType === 'SOA' ? 'selected' : ''}>Statement of Advice</option><option value="ROA" ${P.docType === 'ROA' ? 'selected' : ''}>Record of Advice</option></select></label>
            <label class="f">Adviser${inp('adviser', P.adviser, 'name')}${P.adviserSrc ? `<small class="${P.adviserSrc === 'not found' ? 'warnflag' : 'note'}">${P.adviserSrc === 'not found' ? 'Not found in the request or the source documents. Enter the adviser, or add practice people in Settings.' : `From ${esc(P.adviserSrc)}`}</small>` : ''}</label><label class="f">AR number${inp('ar', P.ar, '')}</label><label class="f">Licensee and AFSL${inp('licensee', P.licensee, '')}</label><label class="f">Advice date${inp('date', P.date, 'e.g. 8 October 2026')}</label>
          </div>
          <div style="margin-top:12px">${scopeBoard(P)}</div>
          <h3 style="margin:16px 0 6px;font-size:14px">Advice fees (s947B(2)(d))</h3>
          <div class="srcgrid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">
            <label class="f">Initial advice fee ($)${inp('fees.initial', P.fees.initial, '')}</label>
            <label class="f">Initial fee: how it is paid${sel('fees.initialMethod', FEE_METHODS, P.fees.initialMethod)}</label>
            <label class="f">Initial fee: GST${sel('fees.initialGst', FEE_GST, P.fees.initialGst)}</label>
            <label class="f">Initial fee: paid by${sel('fees.initialPayer', payerOptions(), payerOptions().find(x => x.startsWith(P.fees.initialPayer)) || payerOptions()[0])}</label>
            <label class="f">Ongoing advice fee ($ a year)${inp('fees.ongoing', P.fees.ongoing, '')}</label>
            <label class="f">Ongoing fee: how it is paid${sel('fees.ongoingMethod', FEE_METHODS, P.fees.ongoingMethod)}</label>
            <label class="f">Ongoing fee: GST${sel('fees.ongoingGst', FEE_GST, P.fees.ongoingGst)}</label>
            <label class="f">Ongoing fee: paid by${sel('fees.ongoingPayer', payerOptions(), payerOptions().find(x => x.startsWith(P.fees.ongoingPayer)) || payerOptions()[0])}</label>
          </div>
          <p class="note" style="margin-top:6px">Fields are filled from the instructions and the SOA request where they say so (${esc(P.source || 'rules')}); change anything that is wrong.</p>
          <div class="rm-bar"><span class="note">${P.manualOrder ? 'Custom order (you moved a row).' : 'Standard order, set by the advice area:'} ${esc(STD_ORDER)}. Drag the grip on the left of a row, or use the arrows, to change it.</span><button type="button" class="btn" data-gact="rec-sort" ${P.manualOrder ? '' : 'disabled'}>Back to standard order</button></div>
          <div class="scroll" style="margin-top:8px"><table class="facts recmap"><colgroup><col style="width:6%"><col style="width:34%"><col style="width:23%"><col style="width:15%"><col style="width:19%"><col style="width:3%"></colgroup><thead><tr><th>#</th><th>Recommendation (as it will read)</th><th>Type, advice area and what it replaces</th><th>Amount and product</th><th>Goal it serves</th><th></th></tr></thead><tbody>
          ${P.recs.map((r, i) => `<tr data-rrow="${i}"><td class="num rm-grip"><span class="rm-h" draggable="true" data-recdrag="${i}" title="Drag up or down to reorder" aria-label="Drag to reorder recommendation ${i + 1}"></span><b>${i + 1}</b><span class="rm-mv"><button type="button" class="rm-b" data-gact="rec-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move recommendation ${i + 1} up" title="Move up">&#9650;</button><button type="button" class="rm-b" data-gact="rec-down" data-i="${i}" ${i === P.recs.length - 1 ? 'disabled' : ''} aria-label="Move recommendation ${i + 1} down" title="Move down">&#9660;</button></span></td><td>${r.check ? `<button type="button" class="chk" data-gact="uncheck" data-i="${i}" title="${esc(r.reason)}. Press to mark as checked.">Check</button> ` : ''}<textarea data-rec="${i}" data-k="text" rows="${Math.min(10, Math.max(4, Math.ceil(String(r.text).length / 55)))}" class="recbox" aria-label="Recommendation ${i + 1}">${esc(r.text)}</textarea>${r.check && r.reason ? `<small class="warnflag" style="display:block">${esc(r.reason)}</small>` : ''}${r.detail ? `<details style="margin-top:4px"><summary class="note" style="cursor:pointer">Details from the request</summary><small style="display:block;white-space:pre-wrap">${esc(r.detail)}</small></details>` : ''}</td>
            <td class="rm-what"><div class="rm-pair"><select data-rec="${i}" data-k="kind" aria-label="Type for recommendation ${i + 1}"><option value="recommend" ${r.kind !== 'retain' ? 'selected' : ''}>Recommend</option><option value="retain" ${r.kind === 'retain' ? 'selected' : ''}>Retain (no change)</option></select><select data-rec="${i}" data-k="area" aria-label="Advice area for recommendation ${i + 1}">${AREAS.map(a => `<option ${a === r.area ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
              <label class="rm-rep"><span>Replaces</span><input type="text" data-rec="${i}" data-k="replaces" value="${esc(r.replaces)}" placeholder="Nothing" aria-label="What recommendation ${i + 1} replaces"></label></td>
            <td class="rm-amt"><label><span>Amount ($)</span><input type="text" data-rec="${i}" data-k="amount" value="${esc(r.amount)}" aria-label="Amount for recommendation ${i + 1}"></label><label><span>Product</span><input type="text" data-rec="${i}" data-k="product" value="${esc(r.product)}" aria-label="Product for recommendation ${i + 1}"></label></td>
            <td><select data-rec="${i}" data-k="goal"><option value="">— choose —</option>${(() => { const pool = [...new Set([...(P.goals || []), ...(F ? F.objectives.map(o => o.text) : [])])]; return pool.map(t => `<option ${t === r.goal ? 'selected' : ''}>${esc(t)}</option>`).join('') + (r.goal && !pool.includes(r.goal) ? `<option selected>${esc(r.goal)}</option>` : ''); })()}</select></td>
            <td><button class="xbtn" data-gact="del-rec" data-i="${i}" title="Remove">×</button></td></tr>`).join('')}
          </tbody></table></div>
          ${G.status ? `<p class="live" style="margin-top:8px">${esc(G.status)}</p>` : ''}
          ${reasonsCard(P)}${altCard(P)}
          ${asideCard(P)}${checklistCard(P)}${(P.goals.length || P.alternatives.length || P.narrative.length) ? `<p class="note" style="margin-top:10px">Also read from the request for the draft: ${P.goals.length} goal${P.goals.length === 1 ? '' : 's'}, ${P.alternatives.length} scenario${P.alternatives.length === 1 ? '' : 's'} (Alternatives we considered) and ${P.narrative.length} narrative requirement${P.narrative.length === 1 ? '' : 's'}.</p>` : ''}
          <div class="callout att" style="margin-top:12px"><b class="h">Pay special attention</b><p>Every recommendation must map to a stated goal (s961B(2)(a)) and a product the client can hold. Rows without a goal are drafted with a [TBC] marker, and the audit will flag it. Rows marked Check are drafted with a [TBC: confirm] line.</p></div>
        </div></section>${historyCard()}`;
    else if (G.step === 'draft') body = `${tplBanner()}
      <section class="card"><div class="card-h"><div><h2>Draft by section</h2><p class="desc">The RG 175 skeleton filled from the facts, the map and the ${esc(fy())} rates. Edit any section; the text box is the draft. [TBC: …] marks what the adviser must supply.</p>${G.status ? `<p class="live">${esc(G.status)}</p>` : ''}<div id="genProg"></div></div>
        <div class="actions" style="align-items:center;flex-wrap:wrap"><button class="btn utility" data-gact="rebuild">Rebuild from the map</button><button class="btn" data-gact="tidy" title="Replaces a repeated client name in the same sentence with a pronoun and fixes simple punctuation. No AI is used.">Tidy wording</button>${((state.F && state.F.persons) || []).map(nm => `<label class="note" style="display:flex;gap:4px;align-items:center">${esc(nm.split(' ')[0])}:<select data-gpron="${esc(nm)}" aria-label="Pronoun for ${esc(nm)}">${[['their', 'their'], ['his', 'his'], ['her', 'her']].map(([v, l]) => `<option value="${v}"${(G.pron[nm] || 'their') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`).join('')}<button class="btn" data-gact="polish-all" ${G.busy ? 'disabled' : ''}>Polish all with ${aiLabel()}${localProv() ? '' : ` (${Math.ceil(ORDER().length / 3)} requests)`}</button><button class="btn primary" data-gact="to-output">Continue to output</button></div></div></section>
      ${ORDER().filter(k => G.sections[k]).map(k => { const ch = G.checks[k] || []; return `<section class="card" data-gsec="${k}"><div class="card-h"><div><h2>${esc(TITLE(k))}</h2></div><div class="actions"><button class="btn" data-gact="check" data-k="${k}">Check wording</button><button class="btn" data-gact="polish-one" data-k="${k}" ${G.busy ? 'disabled' : ''}>Polish with External AI</button></div></div>
        <div class="card-b"><textarea data-gsec-text="${k}" rows="${Math.min(22, Math.max(5, G.sections[k].split('\n').length + 1))}" style="width:100%;resize:vertical;font:13px/1.5 var(--mono)">${esc(G.sections[k])}</textarea>
        ${ch.length ? `<ul class="manual" style="margin-top:8px">${ch.map(c => `<li class="${c.level}">${esc(c.text)}</li>`).join('')}</ul>` : ''}</div></section>`; }).join('')}`;
    else if (G.step === 'output' && G.preview) body = previewCard();
    else if (G.step === 'output') { const text = fullText(), tb = (text.match(/\[TBC:/g) || []).length, words = text.split(/\s+/).filter(Boolean).length; body = `
      <section class="card"><div class="card-h"><div><h2>Output</h2><p class="desc">${words} words · ${ORDER().filter(k => G.sections[k]).length} sections · ${tb} item${tb === 1 ? '' : 's'} for the adviser. The draft is not advice until an adviser has reviewed and signed it.</p>${tplLine()}</div>
        <div class="actions"><button class="btn primary" data-gact="preview">Live preview</button><button class="btn" data-gact="dl-docx">Download Word (.docx)</button><button class="btn" data-gact="dl-txt">Download text</button><button class="btn" data-gact="copy">Copy all</button><button class="btn primary" data-gact="review">Audit this draft (send to Review)</button></div></div>
        <div class="card-b">${lockPanel(tb)}<div class="callout know" style="margin-bottom:12px"><b class="h">Did you know</b><p>Sending the draft to Review runs the same 111 rules on it. The shield turns green only once the generated document has been scanned, and every [TBC] left in it is flagged as a finding.</p></div>
        <pre style="white-space:pre-wrap;font:13px/1.55 var(--sans);margin:0;max-height:60vh;overflow:auto">${esc(text)}</pre></div></section>`; }
    if (typeof V70 !== 'undefined') V70.rail();
    box.innerHTML = `<div class="pg-h"><h1>Generate an ${P && P.docType === 'ROA' ? 'ROA' : 'SOA'}</h1>${G.final ? `<div class="callout know lockbar" style="margin:8px 0"><div class="actions" style="justify-content:space-between;align-items:center"><span><b>Locked as final on ${esc(G.final.lockedOn || '')}.</b> The draft is read-only. The Advice summary and the Advice development worksheet are ready on the Output step.</span><button class="btn primary" data-gact="unlock-final">Unlock to make changes</button></div></div>` : `<div class="callout know lockbar" style="margin:8px 0"><p style="margin:0"><b>Good to know:</b> the Advice summary and the Advice development worksheet (ADW) become available once you lock the SOA as final on the Output step. Finish and review the draft first, then lock it.</p></div>`}<p class="lead">Source documents → instructions → strategy map → draft by RG 175 section → output. Facts come from the source documents, actions from the adviser's instructions, caps from the rates table. No projections.</p></div>${steps}<div class="pagebody">${body}</div>`;
    if (!(window.CSS && CSS.supports && CSS.supports('field-sizing', 'content'))) box.querySelectorAll('textarea:not(#genInstr)').forEach(t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; });
    if (G.final) {   // locked: the draft cannot be edited until it is unlocked
      const BLOCK = /^(add-rec|build|clear-|del-|lock$|parse-|polish-|promote|read-request|rebuild|reset-reasons|restore|sample-|suggest-why|tidy|uncheck)/;
      box.querySelectorAll('.pagebody textarea, .pagebody input, .pagebody select, .pagebody button').forEach(el => {
        if (el.dataset.doctpl !== undefined || el.type === 'file' || el.closest('.lockbar')) return;
        const a = el.dataset.gact;
        if (el.tagName === 'BUTTON') { if (a && BLOCK.test(a)) { el.disabled = true; el.title = 'Locked as final. Unlock to make changes.'; } return; }
        if (el.type === 'checkbox' || el.tagName === 'SELECT') el.disabled = true; else el.readOnly = true;
      });
    }
  }
  async function readRequest() {
    const docs = requestDocs();
    if (!docs.length) { G.status = 'No source document is classed as an SOA / advice request. Set the document type on the Source documents page.'; render(); return; }
    if (G.locked && !confirm('The list is locked as final. Read the request again and replace it? Your current list is kept under Earlier readings.')) return;
    snapshot('Before reading the request');
    G.instructions = docs.map(d => d.text).join('\n\n'); save();
    if (geminiReady()) { await parseAi(); return; }
    G.plan = parseLocal(G.instructions); G.step = 'map';
    const nChk = G.plan.recs.filter(r => r.check).length;
    G.status = `Read ${G.plan.recs.length} item${G.plan.recs.length === 1 ? '' : 's'} on this device${nChk ? `, ${nChk} marked Check` : ''}. Review the list, then lock it as final.`; save(); render();
  }
  function onInput(e) {
    const t = e.target;
    if (t.id === 'genInstr') { G.instructions = t.value; save(); return; }
    if (t.dataset.gpron !== undefined) { G.pron[t.dataset.gpron] = t.value; save(); return; }
    if (t.dataset.doctpl !== undefined) { G.docTpl = t.checked; save(); return; }
    if (t.dataset.exr !== undefined && G.plan) { const er = (G.plan.exclusionReasons = G.plan.exclusionReasons || {}); const cur = typeof er[t.dataset.exr] === 'string' ? { reason: er[t.dataset.exr] } : (er[t.dataset.exr] || {}); cur[t.dataset.k] = t.value; er[t.dataset.exr] = cur; save(); return; }
    if (t.dataset.exrRest !== undefined && G.plan) { (G.plan.notRequested = G.plan.notRequested || {})[t.dataset.exrRest] = t.value; save(); return; }
    if (t.dataset.altAdd !== undefined && G.plan) { if (e.type !== 'change' || !t.value) return; const r = G.plan.recs[+t.dataset.altAdd]; if (r) { (r.alts = r.alts || []).push({ name: t.value, why: '', owner: r.person || '' }); save(); render(); } return; }
    if (t.dataset.altI !== undefined && G.plan) { const r = G.plan.recs[+t.dataset.altI], a = r && r.alts && r.alts[+t.dataset.altJ]; if (a) { a[t.dataset.k] = t.value; save(); } return; }
    if (t.dataset.scope && G.plan) { const a = t.value, inScope = t.dataset.scope === 'scope' ? t.checked : !t.checked; G.plan.scope = AREAS.filter(x => x === a ? inScope : G.plan.scope.includes(x)); G.plan.exclusions = AREAS.filter(x => !G.plan.scope.includes(x)); save(); const open = [...box().querySelectorAll('details.dd')].map(d => d.open); render(); box().querySelectorAll('details.dd').forEach((d, i) => { d.open = open[i]; }); return; }
    if (t.dataset.plan && G.plan) { const k = t.dataset.plan, v = t.value; if (k === 'fees.initial' || k === 'fees.ongoing') G.plan.fees[k.slice(5)] = v.replace(/[^\d.]/g, ''); else if (k.startsWith('fees.')) G.plan.fees[k.slice(5)] = /Payer$/.test(k) ? v.replace(/ \(.*\)$/, '') : v; else G.plan[k] = v; save(); return; }
    if (t.dataset.rec !== undefined && G.plan) { const r = G.plan.recs[+t.dataset.rec]; if (r) { r[t.dataset.k] = t.value; if (t.dataset.k === 'text') r.title = titleOf(t.value); save(); } return; }
    if (t.dataset.gsecText) { G.sections[t.dataset.gsecText] = t.value; save(); }
  }
  function onClick(e) {

    const ch = e.target.closest('.chip[data-area]'); if (ch) { moveArea(ch.dataset.area, ch.dataset.zone === 'scope' ? 'exclusions' : 'scope'); return; }
    const b = e.target.closest('[data-gact]'); if (!b) return; const a = b.dataset.gact;
    if (a === 'sources') V70.go('sources');
    else if (a === 'sample-src') { $('#srcSample').click(); setTimeout(render, 400); }
    else if (a === 'sample-instr') {
      if ((G.instructions.trim() || G.plan) && !confirm('Load the sample instructions? Your current instructions and list are saved under Earlier readings first, and the list stays as it is until you read again.')) return;
      snapshot('Before loading the sample'); G.instructions = SAMPLE_INSTRUCTIONS; G.status = 'Sample loaded. Your list is unchanged until you read the instructions again. Earlier readings can be restored below.'; save(); render();
    }
    else if (a === 'clear-instr') {
      if ((G.instructions.trim() || G.plan) && !confirm('Clear the instructions and the strategy list so you can start clean? Anything that is not the built-in sample is kept under Earlier readings first.')) return;
      snapshot('Before clearing'); G.instructions = ''; G.plan = null; G.sections = {}; G.checks = {}; G.locked = false; G.final = null; G.step = 'intake'; G.status = 'Cleared. Type the instructions, or read the request.'; save(); render();
    }
    else if (a === 'del-hist') { G.history = G.history.filter(h => h.id !== b.dataset.id); save(); render(); }
    else if (a === 'clear-hist') { if (confirm('Delete all earlier readings? This cannot be undone.')) { G.history = []; save(); render(); } }
    else if (a === 'read-request') readRequest();
    else if (a === 'restore') restore(b.dataset.id);
    else if (a === 'lock') { G.locked = !G.locked; G.status = G.locked ? 'List locked as final. Reading again asks first.' : 'List unlocked.'; save(); render(); }
    else if (a === 'uncheck') { const r = G.plan.recs[+b.dataset.i]; if (r) { r.check = false; save(); render(); } }
    else if (a === 'promote') { const P = G.plan, x = (P.setAside || []).find(y => y.id === b.dataset.id); if (x) { P.recs.push({ id: 'R' + (P.recs.length + 1), title: titleOf(x.text), text: x.text, area: toArea(x.text) || areaOf(x.text), amount: amt(x.text), product: products(x.text)[0] || '', replaces: '', goal: goalFor(x.text), person: '', kind: 'recommend', check: true, reason: 'Promoted by you from the set-aside list', rationale: '' }); P.setAside = P.setAside.filter(y => y !== x); save(); render(); } }
    else if (a === 'parse-local') { if (!G.instructions.trim()) { G.status = 'Type or paste the adviser instructions first.'; render(); return; } if (G.locked && !confirm('The list is locked as final. Read again and replace it? Your current list is kept under Earlier readings.')) return; snapshot('Before the on-device reading'); G.plan = parseLocal(G.instructions); G.step = 'map'; G.status = `Read ${G.plan.recs.length} recommendation${G.plan.recs.length === 1 ? '' : 's'} by rule. Check and edit the map before drafting.`; save(); render(); }
    else if (a === 'parse-ai') { if (!G.instructions.trim()) { G.status = 'Type or paste the adviser instructions first.'; render(); return; } parseAi(); }
    else if (a === 'add-rec') { G.plan.recs.push({ id: 'R' + (G.plan.recs.length + 1), title: '', text: 'We recommend ', area: AREAS[0], amount: '', product: '', replaces: '', goal: '', person: '' }); save(); render(); }
    else if (a === 'rec-up') moveRec(+b.dataset.i, +b.dataset.i - 1);
    else if (a === 'rec-down') moveRec(+b.dataset.i, +b.dataset.i + 1);
    else if (a === 'rec-sort') sortRecs();
    else if (a === 'del-rec') { G.plan.recs.splice(+b.dataset.i, 1); G.plan.recs.forEach((r, i) => { r.id = 'R' + (i + 1); }); save(); render(); }
    else if (a === 'build' || a === 'rebuild') build();
    else if (a === 'check') { const k = b.dataset.k; G.checks[k] = checkDraft(G.sections[k], { ...pseudoA(), text: G.sections[k] }, state.F, effRates(), state.settings, G.instructions); render(); }
    else if (a === 'polish-one') polish([b.dataset.k]);
    else if (a === 'polish-all') polish(ORDER());
    else if (a === 'tidy') { const c = tidyKeys(ORDER()); G.status = c ? `Tidied the wording: ${c} change${c === 1 ? '' : 's'} (repeated names became pronouns, simple punctuation fixed). Read the sections before use.` : 'Nothing to tidy: no repeated names or simple punctuation problems found.'; save(); render(); }
    else if (a === 'to-output') { G.step = 'output'; save(); render(); }
    else if (a === 'preview') { G.preview = true; render(); const w = box(); if (w) w.scrollIntoView({ block: 'start' }); }
    else if (a === 'preview-close') { G.preview = false; render(); }
    else if (a === 'goto-template') { V70.go('templates'); setTimeout(() => { if (typeof TPLHUB !== 'undefined') TPLHUB.flash('soa'); }, 250); }
    else if (a === 'polish-reasons') polishReasons();
    else if (a === 'reset-reasons') { if (G.plan) { delete G.plan.exclusionReasons; delete G.plan.notRequestedReason; delete G.plan.notRequested; save(); render(); } }
    else if (a === 'suggest-why') suggestWhy(+b.dataset.i, +b.dataset.j);
    else if (a === 'del-alt') { const r = G.plan.recs[+b.dataset.i]; if (r && r.alts) { r.alts.splice(+b.dataset.j, 1); save(); render(); } }
    else if (a === 'lock-final') {
      const tb = tbcUnique(), n = (fullText().match(/\[TBC/g) || []).length;
      if (!confirm(`${LOCK_WARN}.\n\n${n} [TBC] item${n === 1 ? ' is' : 's are'} still open${n ? ': they will be listed in the worksheet' : ''}.\n\nLock as final?`)) return;
      G.final = { at: new Date().toISOString(), lockedOn: new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }), sig: sigNow(), plan: clone(G.plan), sections: clone(G.sections), tbc: tb };
      G.status = 'Locked as final.'; save(); render();
    }
    else if (a === 'unlock-final') { G.final = null; G.status = 'Unlocked.'; save(); render(); }
    else if (a === 'doc-preview') { G.preview = b.dataset.doc; render(); const w = box(); if (w) w.scrollIntoView({ block: 'start' }); }
    else if (a === 'doc-docx') { try { saveBlob(buildDoc(b.dataset.doc), `${docStem(b.dataset.doc)}.docx`); } catch (err) { console.warn(err); G.status = 'The Word file could not be built.'; render(); } }
    else if (a === 'doc-pdf') printDoc(b.dataset.doc);
    else if (a === 'dl-docx') download('docx');
    else if (a === 'dl-txt') download('txt');
    else if (a === 'copy') { navigator.clipboard.writeText(fullText()).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy all'; }, 1500); }).catch(() => {}); }
    else if (a === 'review') sendToReview();
  }
  const win = document.getElementById('genWin');
  if (win) {
    win.addEventListener('input', onInput); win.addEventListener('change', onInput); win.addEventListener('click', onClick);
    win.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('.chip[data-area]'); if (!c) return; e.dataTransfer.setData('text/plain', c.dataset.area); e.dataTransfer.effectAllowed = 'move'; c.classList.add('drag'); });
    win.addEventListener('dragstart', e => { const h = e.target.closest && e.target.closest('[data-recdrag]'); if (!h) return; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-apai-rec', h.dataset.recdrag); e.dataTransfer.setData('text/plain', 'rec:' + h.dataset.recdrag); const tr = h.closest('tr'); if (tr) { tr.classList.add('rm-drag'); try { e.dataTransfer.setDragImage(tr, 10, 10); } catch (x) { /* ignore */ } } });
    win.addEventListener('dragover', e => { if (!e.dataTransfer || ![...e.dataTransfer.types].includes('application/x-apai-rec')) return; const tr = e.target.closest && e.target.closest('tr[data-rrow]'); if (!tr) return; e.preventDefault(); win.querySelectorAll('tr.rm-top,tr.rm-bot').forEach(x => x.classList.remove('rm-top', 'rm-bot')); const r = tr.getBoundingClientRect(); tr.classList.add(e.clientY < r.top + r.height / 2 ? 'rm-top' : 'rm-bot'); });
    win.addEventListener('drop', e => { if (!e.dataTransfer || ![...e.dataTransfer.types].includes('application/x-apai-rec')) return; const tr = e.target.closest && e.target.closest('tr[data-rrow]'); if (!tr) return; e.preventDefault(); const from = +e.dataTransfer.getData('application/x-apai-rec'); let to = +tr.dataset.rrow; const r = tr.getBoundingClientRect(); const after = e.clientY >= r.top + r.height / 2; if (after && to < from) to += 1; else if (!after && to > from) to -= 1; win.querySelectorAll('.rm-drag,.rm-top,.rm-bot').forEach(x => x.classList.remove('rm-drag', 'rm-top', 'rm-bot')); moveRec(from, Math.max(0, to)); });
    win.addEventListener('dragend', () => win.querySelectorAll('.rm-drag,.rm-top,.rm-bot').forEach(x => x.classList.remove('rm-drag', 'rm-top', 'rm-bot')));
    win.addEventListener('dragend', () => win.querySelectorAll('.drag,.over').forEach(x => x.classList.remove('drag', 'over')));
    win.addEventListener('dragover', e => { const z = e.target.closest && e.target.closest('[data-drop]'); if (z) { e.preventDefault(); z.classList.add('over'); } });
    win.addEventListener('dragleave', e => { const z = e.target.closest && e.target.closest('[data-drop]'); if (z && !z.contains(e.relatedTarget)) z.classList.remove('over'); });
    win.addEventListener('drop', e => { const z = e.target.closest && e.target.closest('[data-drop]'); if (!z) return; e.preventDefault(); z.classList.remove('over'); const a = e.dataTransfer.getData('text/plain'); if (a) moveArea(a, z.dataset.drop); });
  }
  const STEPS = ['intake', 'map', 'draft', 'output'], STEP_NAMES = { intake: 'Instructions', map: 'Strategy map', draft: 'Draft', output: 'Output & review' };
  const canReach = k => !(state.sources.length > 0 && GATE.has(GATE.g, 'sources') && GATE.has(GATE.g, 'queries')) ? false : k === 'intake' ? true : (k === 'map' && !!G.plan) || ((k === 'draft' || k === 'output') && !!Object.keys(G.sections).length);
  function setStep(k) { if (!canReach(k)) return false; G.step = k; G.preview = false; save(); render(); return true; }
  // Next does the work of the step when it has not been done yet: read the instructions, build the draft
  function next() {
    const i = STEPS.indexOf(G.step);
    if (G.step === 'intake') { if (!G.plan) { if (!G.instructions.trim() && requestDocs().length) { readRequest(); return; } if (!G.instructions.trim()) { G.status = 'Type or paste the adviser instructions first (or load the sample).'; render(); return; } G.plan = parseLocal(G.instructions); G.status = `Read ${G.plan.recs.length} recommendation${G.plan.recs.length === 1 ? '' : 's'} by rule. Check and edit the map before drafting.`; } setStep('map'); return; }
    if (G.step === 'map') { if (!Object.keys(G.sections).length) build(); else setStep('draft'); return; }
    if (i >= 0 && i < STEPS.length - 1) setStep(STEPS[i + 1]);
  }
  function prev() { const i = STEPS.indexOf(G.step); if (i > 0) setStep(STEPS[i - 1]); else V70.go('sources'); }
  const nextLabel = () => G.step === 'intake' ? (G.plan ? 'Strategy map →' : (!G.instructions.trim() && requestDocs().length ? 'Read request →' : 'Read instructions →')) : G.step === 'map' ? (Object.keys(G.sections).length ? 'Draft →' : 'Build the draft →') : G.step === 'draft' ? 'Output & review →' : 'Done';
  const canNext = () => G.step !== 'output' && !G.busy;
  return { render, state: G, buildDoc, printDoc, compose, parseLocal, parseLegacy, readRequest, requestDocs, snapshot, restore, fullText, toYou, recTitle, STEPS, STEP_NAMES, setStep, next, prev, nextLabel, canNext, canReach };
})();
