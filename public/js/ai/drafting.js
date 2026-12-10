/* APAI | js/ai/drafting.js
 * Owns: Drafting engine, drafting assistant and precision check.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Drafting engine: supporting wording for each recommendation ---------- */
// Wording is built from vetted sentences. Figures come only from the client's facts, the SOA and the rates table.
// Anything the engine cannot know is left as [TBC: …] for the adviser to complete; the audit flags any left in.
const DRAFT_HEADINGS = { why: 'Why we recommend this', benefits: 'Benefits', risks: 'Risks and things to consider', costs: 'Costs', alternatives: 'Alternatives we considered', replacement: 'What you give up by changing products' };
const lowerFirst = t => t ? t[0].toLowerCase() + t.slice(1) : t;
function draftKinds(sg) {
  const t = sg.text, a = sg.areas, k = [];
  if (/salary[ \t-]+sacrific/i.test(t)) k.push('ss');
  else if (/personal[ \t]+(?:tax[- ])?deductible|concessional contribution/i.test(t) && !/non[- ]concessional/i.test(t)) k.push('pdc');
  if (/non[- ]concessional|after[- ]tax contribution/i.test(t)) k.push('ncc');
  if (/roll(?:ing)?[ \t-]?over|consolidat|transferr?\w*/i.test(t) && /super|fund|wrap|portfolio|account|platform/i.test(t)) k.push('rollover');
  if (a.includes('Personal insurance')) k.push('insurance');
  if (a.includes('Investment portfolio')) k.push('investment');
  if (a.includes('Transition to retirement')) k.push('ttr');
  else if (a.includes('Retirement income / pension')) k.push('abp');
  if (a.includes('Debt management')) k.push('debt');
  if (a.includes('Estate planning') && !k.includes('insurance')) k.push('estate');
  if (a.includes('Estate planning') && k.includes('insurance') && /nominat|beneficiar/i.test(t)) k.push('estate');
  return k.length ? [...new Set(k)].slice(0, 3) : ['generic'];
}
function draftFor(sg, A, F, rates, st, onlyMissing) {
  const fy = rates.fyLabel, cap = fmt$(rates.cc), ncc = fmt$(rates.ncc);
  const the = n => /^\[|^the /i.test(n) || !/(?:Portfolio|Option|Fund|Account|Trust)$/.test(n) ? n : `the ${n}`;
  const kinds = draftKinds(sg);
  const amtM = /\$[ \t]?([\d,]+(?:\.\d{1,2})?)/.exec(sg.text), amtV = amtM ? toNum(amtM[1]) : null, amt = amtM ? fmt$(amtV) : null;
  const calc = [];                                                   // figures the engine works out (allowed by the checker)
  const c$ = v => { calc.push(String(Math.round(v))); return fmt$(v); };
  const fee = A.fees.length ? `${fmt$(A.feeTruth ? A.feeTruth.value : A.fees[0].value)} a year` : '[TBC: ongoing advice fee]';
  const fld = key => F ? F.fields.find(f => f.key === key) : null;
  const age = (() => { const d = fld('dob'); if (d) return ageAt(parseDateAt(d.value), new Date()); const a = fld('age'); return a ? a.value : null; })();
  const salary = fld('salary') ? fld('salary').value : (A.contrib.salary ? A.contrib.salary.value : null);
  const rp = fld('riskProfile') ? fld('riskProfile').value : (A.profile ? { name: A.profile.name, growth: A.profile.g } : null);
  const goal = sg.goals.find(g => !/^\(/.test(g));
  const goalLine = goal ? `This supports the goal you told us about: ${lowerFirst(goal.replace(/\.$/, ''))}.` : '[TBC: which of your goals this strategy meets, in your words]';
  const fundsIn = (F ? F.funds.map(f => f.fund) : []).concat((sg.text.match(FUND_NAME_RE) || []).slice(1, 2)).filter(Boolean);
  const fundNames = [...new Set((sg.text.match(new RegExp(FUND_NAME_RE.source, 'g')) || []).map(x => x.trim()))];
  const fromFund = fundNames.find(f => (F ? F.funds : []).some(x => fundToken(x.fund) === fundToken(f))) || fundNames[0] || (F && F.funds[0] ? F.funds[0].fund : '[TBC: current fund]');
  const toFund = the(fundNames.find(f => f !== fromFund) || ((/to the ([A-Z][\w&' ]+?(?:Portfolio|Fund|Wrap|Option))/.exec(sg.text) || [])[1]) || '[TBC: new fund]');
  const loan = F ? F.liabilities.find(l => /home loan|mortgage/i.test(l.type)) : null;
  const cover = F ? F.insurance.filter(i => i.fund && fundToken(i.fund) === fundToken(fromFund)) : [];
  const sgAmt = salary ? Math.round(salary * rates.sg / 100) : null;
  const S = { why: [], benefits: [], risks: [], costs: [], alternatives: [], replacement: [] };
  const push = (k, ...xs) => xs.forEach(x => { if (x && !S[k].includes(x)) S[k].push(x); });
  push('why', /^(?:[A-Z][a-z]+(?: and [A-Z][a-z]+)?, )?(?:We|I)[ \t]+(?:strongly[ \t]+)?recommend/i.test(sg.text) ? sg.text.replace(/\.?$/, '.') : `Our recommendation: ${sg.text.replace(/\.?$/, '.')}`, goalLine);
  for (const kind of kinds) {
    if ((kind === 'ss' || kind === 'pdc') && amtV) {
      const sgV = sgAmt ?? (A.contrib.sg ? A.contrib.sg.value : null);
      if (sgV) {
        const tot = amtV + sgV, over = tot > rates.cc;
        push('risks', `With ${amt} of ${kind === 'ss' ? 'salary sacrifice' : 'personal deductible contributions'} and Super Guarantee of about ${c$(sgV)}, your concessional contributions would total about ${c$(tot)} a year. That is ${over ? `${c$(tot - rates.cc)} over` : `${c$(rates.cc - tot)} under`} the ${cap} cap for ${fy}.${over ? ' [TBC: reduce the amount, or confirm carry-forward eligibility]' : ''}`);
      }
    }
    if (kind === 'ncc' && amtV) push('risks', `Your contribution of ${amt} is ${amtV > rates.ncc ? `above the ${ncc} annual cap, so it relies on the bring-forward rule` : `within the ${ncc} annual cap`}.`);
    if (kind === 'investment' && A.rec && A.rec.g !== undefined && rp && rp.growth !== null && rp.growth !== undefined) {
      calc.push(String(A.rec.g), String(rp.growth));
      const diff = r2(A.rec.g - rp.growth);
      push('benefits', `The recommended portfolio has about ${A.rec.g}% growth assets. Your ${rp.name ? rp.name + ' ' : ''}risk profile targets about ${rp.growth}%.`);
      if (Math.abs(diff) > st.riskTol) push('risks', `This is ${diff > 0 ? 'more' : 'less'} growth than your risk profile suggests. [TBC: explain why this is appropriate for you, or adjust the portfolio]`);
    }
    if ((kind === 'abp' || kind === 'ttr') && age && A.pension && A.pension.bal) {
      const min = MIN_DRAWDOWN.find(([lim]) => age < lim)[1];
      push('risks', `At your age, the minimum payment on a balance of ${fmt$(A.pension.bal.value)} is about ${c$(A.pension.bal.value * min / 100)} a year.`);
    }
    if (kind === 'insurance' && F && F.insurance.length) push('why', `You currently hold ${F.insurance.map(i => `${i.type === 'TPD' ? 'TPD' : i.type.toLowerCase()} cover of ${fmt$(i.amount)}${i.fund ? ` in ${i.fund}` : ''}`).join(', ')}.`);
    if (kind === 'rollover' && amt) push('why', `${amt} will move from ${fromFund} to ${toFund}.`);
    if (kind === 'ss' || kind === 'pdc') {
      push('benefits', `${kind === 'ss' ? 'Salary sacrifice' : 'Personal deductible'} contributions are generally taxed at 15% in your super fund instead of at your marginal tax rate, which can reduce the total tax you pay.`,
        'Contributing more now is expected to increase your super balance at retirement. [TBC: projected benefit from the cash flow modelling]');
      push('risks', `These contributions count towards your concessional contributions cap of ${cap} for ${fy}, together with your employer's Super Guarantee contributions${sgAmt ? ` of about ${fmt$(sgAmt)} a year` : ''}. If your total concessional contributions exceed the cap, the excess is added to your assessable income and taxed at your marginal rate, less a 15% tax offset.`,
        'Money contributed to super is preserved. You generally cannot access it until you meet a condition of release, such as retiring after reaching your preservation age of 60.',
        (!salary || salary + rates.cc > 200000) ? 'If your income plus certain super contributions is more than $250,000 in a year, an extra 15% tax (Division 293 tax) applies to some or all of your concessional contributions.' : null);
      if (kind === 'ss') push('risks', 'Your take-home pay will fall by about [TBC: reduction in after-tax pay] a year.',
        'Salary sacrifice amounts are reportable employer super contributions. They are counted in some income tests, such as the Medicare levy surcharge and some government payments.',
        'Your employer must agree to the arrangement, and it can only apply to salary you have not yet earned. Your employer cannot reduce its Super Guarantee contributions because you salary sacrifice.');
      else push('risks', 'To claim the deduction, you must give your fund a valid notice of intent to claim a deduction, and receive its acknowledgement, before you lodge your tax return (or by the end of the following financial year, if earlier) and before you withdraw or roll over any of the money.');
      push('costs', 'There is no direct cost to set up these contributions. [TBC: any fee charged to implement this strategy]', `Our ongoing advice fee is ${fee}.`);
      push('alternatives', kind === 'ss' ? 'Personal deductible contributions: you could contribute from your after-tax pay and claim a tax deduction. This gives a similar tax result but needs a valid notice of intent. We prefer salary sacrifice because [TBC: reason].'
        : 'Salary sacrifice: your employer could pay part of your salary into super before tax. We prefer personal deductible contributions because [TBC: reason].',
        'Non-concessional (after-tax) contributions: these are not taxed when they enter super, but they do not reduce your income tax.',
        loan ? `Extra repayments on your ${loan.type.toLowerCase()} of ${fmt$(loan.amount)}: these save interest at your loan rate and the money stays accessible through redraw [TBC: if redraw is available]. We prefer super contributions because [TBC: reason].` : null);
    }
    if (kind === 'ncc') {
      push('benefits', 'No contributions tax is deducted, so the full amount is invested.', 'Earnings in super are taxed at no more than 15%, which may be lower than your marginal tax rate outside super.',
        'Once you move to the retirement phase, earnings on money supporting a retirement income stream are tax-free, within the transfer balance cap.');
      push('risks', `The non-concessional contributions cap is ${ncc} for ${fy}. You may be able to contribute up to ${fmt$(rates.ncc * 3)} under the bring-forward rule, depending on your age and your total super balance on 30 June last year. [TBC: confirm your total super balance and bring-forward eligibility]`,
        'If you exceed the cap, you can choose to withdraw the excess and 85% of its associated earnings; the associated earnings are taxed at your marginal rate. If you do not withdraw it, the excess is taxed at 47%.',
        'You can make non-concessional contributions until age 75 (up to 28 days after the end of the month you turn 75).',
        'Money contributed to super is preserved until you meet a condition of release, such as retiring after reaching your preservation age of 60.');
      push('costs', '[TBC: any contribution or transaction fees]', `Our ongoing advice fee is ${fee}.`);
      push('alternatives', 'Investing outside super in your own name: the money stays accessible, but earnings are taxed at your marginal rate. We prefer super because [TBC: reason].',
        loan ? `Extra repayments on your ${loan.type.toLowerCase()}: these save interest at your loan rate. We prefer a super contribution because [TBC: reason].` : null);
    }
    if (kind === 'rollover') {
      push('benefits', `[TBC: the specific benefits of ${toFund} for you, such as lower fees, investment choice or features you need, compared with ${fromFund}]`);
      if (/consolidat/i.test(sg.text) || (F && F.funds.length > 1)) push('benefits', 'Combining your super into one account means you pay one set of fees and have one account to manage.');
      push('replacement', cover.length ? `Your ${cover.map(c => `${c.type === 'TPD' ? 'TPD' : c.type.toLowerCase()} cover of ${fmt$(c.amount)}`).join(' and ')} held in ${fromFund} will end when the rollover is completed. [TBC: confirm that replacement cover is accepted in writing before the rollover, and compare premiums, definitions and exclusions]`
        : `[TBC: confirm whether any insurance cover held in ${fromFund} will end on rollover, and how it will be replaced]`,
        `Super funds cannot charge exit fees, but buy/sell spreads and transaction costs may apply. [TBC: costs of leaving ${fromFund}]`,
        'While your money is being transferred, it may be out of the market for a short time. During that time you could miss investment gains or avoid losses.',
        `You will lose access to the features of ${fromFund}, including [TBC: features you will lose].`,
        `Fees in ${fromFund}: [TBC: total annual fees]. Fees in ${toFund}: [TBC: total annual fees].`);
      push('costs', `[TBC: total annual fees in ${toFund}, including administration, investment and indirect costs]`, `Our ongoing advice fee is ${fee}.`);
      push('alternatives', `Staying in ${fromFund} and changing your investment option: [TBC: why this does not meet your needs as well].`);
    }
    if (kind === 'insurance') {
      push('benefits', 'This cover provides money for you or your family if you die or cannot work because of illness or injury. [TBC: how much each benefit pays and what it would be used for]');
      push('risks', 'Premiums usually rise as you get older if they are stepped. [TBC: stepped or level premiums]',
        'If the cover is held inside super, premiums are deducted from your super balance, which reduces your retirement savings.',
        'Do not cancel any existing cover until your new cover is confirmed in writing.',
        'A claim is assessed against the policy definitions and exclusions. You must take reasonable care not to make a misrepresentation when you apply.',
        'Death benefits paid from super to someone who is not a dependant for tax purposes, such as a financially independent adult child, may be taxed.');
      push('costs', 'Premium: [TBC: annual premium for each cover type, and whether it is paid inside or outside super].', `Our ongoing advice fee is ${fee}.`);
      push('alternatives', 'Holding the cover outside super: premiums are paid from your own money, and some definitions can be broader. [TBC: why the recommended structure was chosen]',
        'Less or no cover: [TBC: why this would not meet your needs].');
    }
    if (kind === 'investment') {
      const riskIssue = A.findings.some(f => /^risk-/.test(f.rule) || f.rule === 'src-risk');
      push('benefits', 'Your money is spread across a range of assets, which reduces the impact of any single investment performing poorly.',
        rp && !riskIssue ? `This portfolio is consistent with your ${rp.name || ''} risk profile${rp.growth !== null && rp.growth !== undefined ? `, which targets about ${rp.growth}% growth assets` : ''}.`.replace('your  risk', 'your risk') : `[TBC: how this portfolio fits your risk profile${rp ? ` (${rp.name || rp.growth + '% growth'})` : ''}]`);
      push('risks', 'The value of your investment will rise and fall. Growth assets, such as shares and property, can fall sharply in the short term, and you should expect negative returns in some years.',
        'Returns are not assured. Past performance is not a reliable indicator of future performance.',
        `This portfolio suits an investment timeframe of at least [TBC: minimum timeframe] years.`);
      push('costs', kinds.includes('rollover') ? null : '[TBC: investment and platform fees, as a percentage and in dollars]', 'Buy/sell spreads may apply when you invest or sell. [TBC: estimated cost]', `Our ongoing advice fee is ${fee}.`);
      push('alternatives', 'A more conservative portfolio: lower short-term volatility, but lower expected long-term returns. [TBC: why it was not preferred]',
        'Keeping your current investments: [TBC: why this does not meet your needs as well].');
    }
    if (kind === 'abp' || kind === 'ttr') {
      const min = age ? MIN_DRAWDOWN.find(([lim]) => age < lim)[1] : null;
      if (kind === 'abp') {
        push('benefits', 'Investment earnings on money supporting a retirement phase pension are tax-free.', 'Pension payments are tax-free from age 60.', 'You can choose how much to take each year, above the minimum, and can usually withdraw lump sums.');
        push('risks', `You must take at least the minimum payment each year${min ? `, which is ${min}% of your balance at your age` : ''}. [TBC: planned annual payment]`,
          'Your balance can run out if payments and market falls exceed investment returns. Your pension is not guaranteed for life.',
          `The amount you can move into retirement phase is limited by your transfer balance cap. The general cap is ${fmt$(rates.tbc)}; your personal cap may be lower. [TBC: your personal transfer balance cap]`,
          'Your pension balance is assessed under the Centrelink assets test and income is deemed under the income test. [TBC: effect on any Centrelink entitlement]');
      } else {
        push('benefits', 'A transition to retirement pension lets you draw an income from super while you keep working, for example to reduce your working hours. [TBC: how it supports your plans]');
        push('risks', 'Each year you must take between 4% and 10% of your account balance as payments.',
          'Investment earnings in a transition to retirement pension are taxed at up to 15%, the same as in accumulation, until you meet a condition of release such as retiring.',
          'You generally cannot take lump sums from a transition to retirement pension, and taking payments reduces the amount saved for retirement.');
      }
      push('costs', '[TBC: pension account fees]', `Our ongoing advice fee is ${fee}.`);
      push('alternatives', kind === 'abp' ? 'Keeping your money in accumulation: earnings stay taxed at up to 15%. [TBC: why a pension was preferred]' : 'Not starting a pension: your super keeps growing, but you have no extra income now. [TBC: why the pension was preferred]',
        kind === 'abp' ? 'A lifetime annuity: provides a guaranteed income for life, but you give up access to your capital. [TBC: why it was not preferred]' : null);
    }
    if (kind === 'debt') {
      push('benefits', 'Every extra dollar you repay saves interest at your loan rate of [TBC: interest rate]% a year, which is equivalent to a tax-free return at that rate on non-deductible debt.');
      push('risks', 'Money used to repay debt may be harder to access later, unless your loan has a redraw facility or an offset account.', 'Using your savings for debt repayment means they are not invested elsewhere, where returns could be higher or lower.');
      push('costs', '[TBC: any break or establishment fees]');
      push('alternatives', 'Extra super contributions: these may provide tax benefits, but the money is preserved until you meet a condition of release. [TBC: why debt repayment was preferred]');
    }
    if (kind === 'estate') {
      push('benefits', 'A binding death benefit nomination directs your super fund to pay your super to the people you nominate, as long as they are eligible to receive it.');
      push('risks', 'You can only nominate your dependants (for super purposes) or your legal personal representative (your estate).',
        'Binding nominations can lapse after three years unless your fund offers non-lapsing nominations. [TBC: lapsing or non-lapsing, and the renewal date]',
        'Your super does not automatically form part of your estate, so your will alone may not control who receives it.');
      push('costs', '[TBC: any cost of preparing the nomination or seeing a solicitor]');
      push('alternatives', 'A non-binding nomination: the trustee considers your wishes but makes the final decision. [TBC: why a binding nomination was preferred]');
    }
    if (kind === 'generic') { push('benefits', '[TBC: benefits of this recommendation for you]'); push('risks', '[TBC: risks and disadvantages]'); push('costs', `[TBC: costs]`, A.fees.length ? `Our ongoing advice fee is ${fee}.` : null); push('alternatives', '[TBC: other options considered and why they were not preferred]'); }
  }
  // Points from the External AI strategy review, kept separate so they are checked before use
  const rv = typeof STRAT !== 'undefined' && STRAT.results[sg.key];
  if (rv) {
    const take = (k, arr) => (Array.isArray(arr) ? arr : []).slice(0, 3).forEach(x => { let t = String(x).replace(/^Not in SOA:\s*/i, '').trim(); t = t.charAt(0).toUpperCase() + t.slice(1); if (t.length > 8) push(k, `${t.replace(/\.?$/, '.')} [TBC: from the External AI strategy review; confirm before use]`); });
    take('benefits', rv.advantages); take('risks', rv.disadvantages); take('costs', rv.costs); take('alternatives', rv.betterAlternatives);
  }
  const need = { why: !sg.evidence.goals, benefits: !sg.evidence.benefits, risks: !sg.evidence.risks, costs: !sg.evidence.costs, alternatives: !sg.evidence.alternatives, replacement: sg.evidence.replacement === false || (sg.evidence.replacement !== null && draftKinds(sg).includes('rollover')) };
  const order = ['why', 'benefits', 'risks', 'costs', 'alternatives', 'replacement'];
  const out = [];
  for (const k of order) {
    if (!S[k].length || (onlyMissing && !need[k] && k !== 'replacement')) continue;
    if (onlyMissing && k === 'replacement' && !need.replacement) continue;
    out.push(DRAFT_HEADINGS[k]);
    if (k === 'why') out.push(S[k].join(' '));
    else S[k].forEach(x => out.push('- ' + x));
    out.push('');
  }
  return { text: out.join('\n').trim() || 'The SOA already explains each part of this recommendation. Untick "Only draft what the SOA is missing" to draft all sections.', calc: calc.join(' ') };
}
// Checks a draft before it is used: grammar and spelling, absolute language, caps against the rates table, and any figure that does not come from the client's documents, the SOA or the rates.
const DRAFT_CONSTANTS = ['15', '47', '85', '250,000', '28', '75', '60', '4', '10', '3', '30', '17', '2', '1', '5', '6', '7', '9', '11', '14', '65', '80', '85', '90', '95'];
function checkDraft(text, A, F, rates, st, extraAllowed = '', spell) {
  const out = [];
  const numsIn = t => (String(t).match(/\$[ \t]?[\d,]+(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?(?=\s*%)|\b\d{2,}(?:,\d{3})*(?:\.\d+)?\b/g) || []).map(x => x.replace(/[$\s]/g, '').replace(/\.0+$/, ''));
  const allowedSrc = [A.text, F ? JSON.stringify({ fields: F.fields.map(f => f.display), funds: F.funds, ins: F.insurance, liab: F.liabilities, obj: F.objectives, amt: F.amounts }) : '', ratesBlock(), extraAllowed, String(rates.ncc * 3), String(Math.round(rates.cc)), String(rates.tbc)].join(' ');
  const allowed = new Set([...numsIn(allowedSrc), ...DRAFT_CONSTANTS].map(n => n.replace(/,/g, '')));
  const salary = F && F.fields.find(f => f.key === 'salary'); if (salary) allowed.add(String(Math.round(salary.value * rates.sg / 100)));
  const body = text.replace(/\[TBC:[^\]]*\]/g, '');
  const unverified = [...new Set(numsIn(body).filter(n => !allowed.has(n.replace(/,/g, '')) && !/^(?:19|20)\d\d$/.test(n)))];
  if (unverified.length) out.push({ level: 'warn', text: `Figures not found in the client's documents, the SOA or the rates table: ${unverified.map(n => /^\d/.test(n) && n.includes(',') ? '$' + n : n).join(', ')}. Check each before use.` });
  const ccM = /concessional contributions cap (?:of|is) \$([\d,]+)/i.exec(text.replace(/non[- ]concessional contributions cap (?:of|is) \$[\d,]+/gi, ''));
  if (ccM && toNum(ccM[1]) !== rates.cc) out.push({ level: 'error', text: `The concessional cap quoted (${fmt$(toNum(ccM[1]))}) differs from the ${rates.fyLabel} cap of ${fmt$(rates.cc)}.` });
  const nM = /non[- ]concessional contributions cap (?:of|is) \$([\d,]+)/i.exec(text);
  if (nM && toNum(nM[1]) !== rates.ncc) out.push({ level: 'error', text: `The non-concessional cap quoted (${fmt$(toNum(nM[1]))}) differs from the ${rates.fyLabel} cap of ${fmt$(rates.ncc)}.` });
  const lang = analyse(text, rates, st, spell ? { spell, spellName: 'dictionary' } : {}).findings.filter(f => f.kind === 'language' || f.rule === 'misleading');
  lang.forEach(f => out.push({ level: f.rule === 'misleading' ? 'error' : 'warn', text: `${f.rule === 'misleading' ? 'Absolute or misleading wording' : f.category}: ${f.issue} Found ${f.found}${f.expected && f.expected !== 'Rewrite this passage' ? `; suggest ${f.expected}` : ''}.` }));
  const third = text.replace(/\[TBC:[^\]]*\]/g, '').match(/\b(?:his|her|him|himself|herself|he|she|the client|the clients)\b/gi);
  if (third) out.push({ level: 'warn', text: `Third-person wording found (${[...new Set(third.map(w => w.toLowerCase()))].join(', ')}): the SOA speaks to the client, so use "you" and "your".` });
  const tbc = (text.match(/\[TBC:/g) || []).length;
  if (tbc) out.push({ level: 'info', text: `${tbc} item${tbc > 1 ? 's' : ''} marked [TBC: …] for the adviser to complete. The audit flags any left in the SOA.` });
  if (!out.some(o => o.level !== 'info')) out.unshift({ level: 'ok', text: 'No grammar, spelling, wording or figure problems found.' });
  return out;
}

/* ---------- Step 4: drafting assistant ---------- */
const DRAFT = { items: {}, onlyMissing: true, undo: [], status: '', nextKey: null, insertBusy: false };
const DRAFT_SYSTEM = `You are an experienced Australian paraplanner editing Statement of Advice wording for one recommendation.
Make the DRAFT clear, concise and effective (RG 175): plain Australian English, written to the client as "you", short sentences (under 25 words), active voice, any technical term briefly explained.
Strict rules:
- Use only facts and figures that appear in the DATA below (client facts, SOA section, CURRENT RATES, REFERENCE PASSAGES). Do not add any new number, rate, threshold, date, product name or product feature.
- Keep every [TBC: ...] marker unless the DATA answers it exactly. Never invent an answer to fill one.
- Never promise outcomes. Do not use "guaranteed", "risk-free", "will definitely", "safe" or similar.
- Keep the same headings, each on its own line, and keep bullet points starting with "- ".
- Statements about tax, caps, preservation, insurance and pensions must match CURRENT RATES and must not be weakened or removed.
- Make it specific to this client: use their goals, amounts, funds, cover and circumstances from DATA wherever they apply, instead of general statements.
Reply with JSON only: {"text":"the full revised draft"}`;
const draftHtml = (title, text) => {
  const head = new Set(Object.values(DRAFT_HEADINGS));
  let html = title ? `<h3>${esc(title)}</h3>` : '', inList = false;
  for (const l of text.split('\n')) {
    const t = l.trim();
    if (/^- /.test(t)) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${esc(t.slice(2))}</li>`; continue; }
    if (inList) { html += '</ul>'; inList = false; }
    if (!t) continue;
    html += head.has(t) ? `<h4>${esc(t)}</h4>` : `<p>${esc(t)}</p>`;
  }
  return html + (inList ? '</ul>' : '');
};
async function copyRich(html, plain, btn) {
  html = String(html).replace(/\[TBC[^\]]*\]/g, m => `<mark style="background:#ffe58a;color:#000">${m}</mark>`);
  try {
    if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
    else await navigator.clipboard.writeText(plain);
    if (btn) { const o = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = o; }, 1500); }
  } catch { if (btn) btn.textContent = 'Copy blocked by browser'; }
}
function draftChecks(key, extra) {
  const it = DRAFT.items[key];
  it.checks = checkDraft(it.text, state.A, state.F, effRates(), state.settings, `${extra || it.extra || ''} ${it.calc || ''}`, SPELL.status === 'ready' ? (w => SPELL.cache.get(w)) : null);
}
function draftGenerate(sg, force) {
  if (DRAFT.items[sg.key] && !force) return;
  const res = draftFor(sg, state.A, state.F, effRates(), state.settings, DRAFT.onlyMissing), text = res.text;
  DRAFT.items[sg.key] = { ...(DRAFT.items[sg.key] || {}), text, engineText: text, calc: res.calc, src: 'engine', inserted: (DRAFT.items[sg.key] || {}).inserted || false };
  draftChecks(sg.key);
}
function draftAll(force) { (state.A.strategies || []).forEach(sg => draftGenerate(sg, force)); DRAFT.status = `Drafted wording for ${state.A.strategies.length} recommendation${state.A.strategies.length === 1 ? '' : 's'}. Complete every [TBC: …] item and review before use.`; render(); }
async function draftPolish(key) {
  if (AI.task === 'draft') { aiStop(); return; }
  if (AI.task) return;
  if (!geminiReady()) { fillSettings(); setDlg.showModal(); $('#aiProvider').focus(); return; }
  const sg = state.A.strategies.find(x => x.key === key), it = DRAFT.items[key]; if (!sg || !it) return;
  const signal = aiBegin('draft'); DRAFT.polishing = key;
  const before = (it.text.match(/\[TBC:/g) || []).length;
  try {
    const d = stratDossier(sg);
    DRAFT.status = `External AI polishing the wording for ${sg.id}…`; setProg('draft', { label: `Polishing ${sg.id}`, est: Math.max(200, it.text.length), key }); render();
    const out = await aiComplete(DRAFT_SYSTEM, `DATA:\n${d.text}\n\nDRAFT:\n${it.text}`, { signal, ...writeOpts(), temperature: 0.2, onTick: t => { $('#draftStatus').textContent = tickText(`External AI polishing ${sg.id}`, t); updateProgUI(); } });
    let txt = out; try { const a = out.indexOf('{'), b = out.lastIndexOf('}'); txt = JSON.parse(out.slice(a, b + 1)).text || out; } catch { /* plain text */ }
    txt = String(txt).replace(/\r\n?/g, '\n').trim();
    if (txt.length < 40) throw new Error('the AI returned an empty draft');
    it.text = txt; it.src = 'ai'; it.extra = d.text;
    draftChecks(key, d.text);
    const after = (txt.match(/\[TBC:/g) || []).length;
    if (after < before) it.checks.unshift({ level: 'warn', text: `The AI removed ${before - after} [TBC: …] item${before - after > 1 ? 's' : ''}. Check it did not invent the missing information.` });
    DRAFT.status = `Polished ${sg.id}. Review the checks below the draft.`;
  } catch (err) { DRAFT.status = err.stopped ? 'Stopped. The previous draft is unchanged.' : `Polishing stopped: ${err.message}. The previous draft is unchanged.`; }
  DRAFT.polishing = null; aiEnd(); render();
}
function insertLines(at, add) {
  const lines = state.text.split('\n');
  DRAFT.undo.push({ text: state.text, meta: state.meta ? JSON.parse(JSON.stringify(state.meta)) : null, buf: state.docBuf });
  at = Math.max(0, Math.min(at, lines.length));
  const m = state.meta, keepPages = m && Array.isArray(m.pageOfLine) && m.pageOfLine.length === lines.length;
  lines.splice(at, 0, ...add);
  if (keepPages) {
    const pg = m.pageOfLine[Math.max(0, at - 1)] ?? null;
    m.pageOfLine.splice(at, 0, ...add.map(() => pg));
    if (Array.isArray(m.lineParas)) m.lineParas.splice(at, 0, ...add.map(() => null));
    if (m.headingLines) m.headingLines = m.headingLines.map(h => h >= at ? h + add.length : h);
    if (Number.isInteger(m.hfStart) && m.hfStart >= at) m.hfStart += add.length;
  }
  state.text = lines.join('\n');
}
function draftInsert(key) {
  const sg = state.A.strategies.find(x => x.key === key), it = DRAFT.items[key];
  if (!sg || !it) return;

  // Hard guard against duplicate insertion. The UI is disabled after insertion,
  // but this second guard also protects against double-clicks/race conditions.
  const alreadyLogged = (state.insertLog || []).some(x => x.key === key);
  if (it.inserted || alreadyLogged) {
    it.inserted = true;
    DRAFT.status = `${sg.id} has already been added to the SOA working copy. It was not added again.`;
    DRAFT.nextKey = null;
    render();
    return;
  }
  if (DRAFT.insertBusy) return;
  DRAFT.insertBusy = true;

  try {
    const ta = document.querySelector(`textarea[data-draft="${CSS.escape(key)}"]`);
    if (ta) it.text = ta.value;

    const draftText = String(it.text || '').trim();
    if (!draftText) {
      DRAFT.status = `There is no wording to insert for ${sg.id}.`;
      return;
    }

    // Extra content-level guard: if exactly the same draft is already present
    // in the working copy, do not create a second copy even if the item state
    // was lost during a re-audit.
    const normalise = s => String(s || '').replace(/\r\n?/g, '\n').replace(/\s+/g, ' ').trim();
    const needle = normalise(draftText);
    const haystack = normalise(state.text);
    if (needle && haystack.includes(needle)) {
      it.inserted = true;
      DRAFT.status = `${sg.id} has already been added to the SOA working copy. It was not added again.`;
      DRAFT.nextKey = null;
      return;
    }

    insertLines(sg.insertAt ?? sg.secEnd, ['', ...draftText.split('\n'), '']);
    DRAFT.undo[DRAFT.undo.length - 1].key = key;
    it.inserted = true;
    state.remediated = false;
    state.insertLog = (state.insertLog || []).filter(x => x.key !== key).concat([{
      key, id: sg.id, area: sg.areas.join(', ') || 'recommendation',
      first: (draftText.split('\n').find(l => l.trim()) || '').trim(), text: draftText,
      when: new Date().toLocaleString('en-AU')
    }]);

    // Find the next strategy that has not yet been inserted. The next card is
    // opened automatically after the re-audit and scrolled into view.
    const ordered = state.A.strategies || [];
    const idx = ordered.findIndex(x => x.key === key);
    const next = ordered.slice(Math.max(0, idx + 1)).find(x => {
      const item = DRAFT.items[x.key];
      return !(item && item.inserted) && !(state.insertLog || []).some(z => z.key === x.key);
    });
    DRAFT.nextKey = next ? next.key : null;
    DRAFT.status = `Inserted the wording for ${sg.id} into the SOA working copy. The current strategy is complete; moving to the next strategy.`;
    runAudit();
  } finally {
    DRAFT.insertBusy = false;
  }
}
// Insert every recommendation's draft in one go: drafts any that have not been drafted yet, skips ones already in the
// working copy or with nothing to add, and inserts from the bottom of the document up so each lands in its own section.
// One undo step reverses the whole batch.
// A recommendation sentence that sits inside wording APAI inserted is part of that draft, not a new recommendation
function inInsertedDraft(sg) {
  const n = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(), k = n(sg.text);
  return !!k && (state.insertLog || []).some(x => x.text && n(x.text).includes(k));
}
function draftInsertAll() {
  if (DRAFT.insertBusy || !state.A) return;
  const list = state.A.strategies || [];
  if (!list.length) { DRAFT.status = 'No recommendations were found in this SOA.'; render(); return; }
  DRAFT.insertBusy = true;
  try {
    const norm = s => String(s || '').replace(/\r\n?/g, '\n').replace(/\s+/g, ' ').trim();
    const nothingToAdd = s => /^The SOA already explains each part of this recommendation\b/.test(String(s || '').trim());
    const logged = new Set((state.insertLog || []).map(x => x.key));
    const hay = norm(state.text);
    const todo = [], skipped = { done: 0, empty: 0 };
    list.forEach((sg, idx) => {
      if (inInsertedDraft(sg)) return;
      if (!DRAFT.items[sg.key]) draftGenerate(sg, false);
      const it = DRAFT.items[sg.key]; if (!it) return;
      const ta = document.querySelector(`textarea[data-draft="${CSS.escape(sg.key)}"]`); if (ta) it.text = ta.value;   // keep any edits typed into the boxes
      const txt = String(it.text || '').trim();
      if (it.inserted || logged.has(sg.key) || (txt && hay.includes(norm(txt)))) { it.inserted = true; skipped.done++; return; }
      if (!txt || nothingToAdd(txt)) { skipped.empty++; return; }
      todo.push({ sg, it, txt, idx });
    });
    if (!todo.length) {
      const why = [skipped.done ? `${skipped.done} already in the working copy` : '', skipped.empty ? `${skipped.empty} where the SOA already covers each part` : ''].filter(Boolean).join(', ');
      DRAFT.status = why ? `Nothing new to insert: ${why}.` : 'Nothing new to insert: every draft is already in the working copy.';
      render(); return;
    }
    const undoAt = DRAFT.undo.length;
    // bottom-up, so inserting one draft never moves the insertion point of another; same section keeps recommendation order
    const at = s => s.insertAt ?? s.secEnd;
    todo.sort((a, b) => at(b.sg) - at(a.sg) || b.idx - a.idx);
    const when = new Date().toLocaleString('en-AU');
    for (const x of todo) {
      insertLines(at(x.sg), ['', ...x.txt.split('\n'), '']);
      x.it.inserted = true;
      state.insertLog = (state.insertLog || []).filter(z => z.key !== x.sg.key).concat([{ key: x.sg.key, id: x.sg.id, area: x.sg.areas.join(', ') || 'recommendation', first: (x.txt.split('\n').find(l => l.trim()) || '').trim(), text: x.txt, when }]);
    }
    const snap = DRAFT.undo[undoAt]; DRAFT.undo.length = undoAt; snap.keys = todo.map(x => x.sg.key); DRAFT.undo.push(snap);
    state.remediated = false; DRAFT.nextKey = null;
    const ids = todo.map(x => x.sg.id).reverse(), tbc = todo.reduce((a, x) => a + (x.txt.match(/\[TBC:/g) || []).length, 0);
    DRAFT.status = `Inserted ${todo.length} draft${todo.length === 1 ? '' : 's'} into the SOA working copy (${ids.join(', ')}).${skipped.done ? ` ${skipped.done} already there.` : ''}${skipped.empty ? ` ${skipped.empty} skipped: the SOA already covers each part.` : ''}${tbc ? ` Complete the ${tbc} [TBC] item${tbc === 1 ? '' : 's'} before issue.` : ''} "Undo last insert" removes this whole batch.`;
    runAudit();
  } finally { DRAFT.insertBusy = false; }
}
function draftUndo() {
  const u = DRAFT.undo.pop(); if (!u) return;
  state.text = u.text; state.meta = u.meta; if (u.buf !== undefined) state.docBuf = u.buf;
  const keys = u.keys || (u.key ? [u.key] : []);
  keys.forEach(k => { if (DRAFT.items[k]) DRAFT.items[k].inserted = false; });
  if (keys.length) state.insertLog = (state.insertLog || []).filter(x => !keys.includes(x.key));
  DRAFT.status = 'Undid the last insert.'; runAudit();
}
function renderDrafts() {
  const box = $('#draftBody'); if (!box) return;
  const list = (state.A && state.A.strategies) || [];
  $('#draftOnlyMissing').checked = DRAFT.onlyMissing;
  $('#draftUndo').disabled = !DRAFT.undo.length;
  { const ia = $('#draftInsertAll'); if (ia) { const left = list.filter(sg => !(DRAFT.items[sg.key] && DRAFT.items[sg.key].inserted) && !inInsertedDraft(sg)).length; ia.disabled = !list.length || !left || DRAFT.insertBusy; ia.textContent = list.length && !left ? 'All drafts inserted' : 'Insert all drafts into working copy'; } }
  const st = $('#draftStatus');
  if (!(AI.task === 'draft')) st.textContent = DRAFT.status || (list.length ? `${list.length} recommendation${list.length === 1 ? '' : 's'} found. Click "Draft wording" to start.` : '');
  const drafted = list.filter(sg => DRAFT.items[sg.key]), inserted = drafted.filter(sg => DRAFT.items[sg.key].inserted).length;
  const tbcLeft = drafted.reduce((a, sg) => a + (DRAFT.items[sg.key].text.match(/\[TBC:/g) || []).length, 0);
  $('#draftNext').innerHTML = AI.task === 'draft' || !drafted.length ? '' : inserted ? nextLine(`${inserted} draft${inserted > 1 ? 's' : ''} inserted into the working copy. Complete any [TBC] items, then copy the wording into Word or download the working copy.`, 'Copy all drafts for Word', 'copyDrafts')
    : nextLine(`complete the ${tbcLeft} [TBC] item${tbcLeft === 1 ? '' : 's'} and check each draft, then insert it into the working copy or copy it for Word.`, null, null);
  if (document.activeElement && document.activeElement.matches && document.activeElement.matches('textarea[data-draft]')) return;   // don't redraw while you are typing
  if (!list.length) { box.innerHTML = '<p class="note">No recommendations were found in this SOA.</p>'; return; }
  const ico = l => ({ ok: '✓', info: 'ℹ', warn: '!', error: '✗' })[l];
  const col = l => ({ ok: 'var(--ok)', info: 'var(--info)', warn: 'var(--major)', error: 'var(--crit)' })[l];
  box.innerHTML = list.map((sg, k) => {
    const it = DRAFT.items[sg.key];
    const miss = [['goals', 'goal link'], ['benefits', 'benefits'], ['risks', 'risks'], ['costs', 'costs'], ['alternatives', 'alternatives']].filter(([e]) => !sg.evidence[e]).map(x => x[1]);
    if (sg.evidence.replacement === false) miss.push('replacement comparison');
    const pg = sg.loc.page ? `Page ${sg.loc.page}` : sectionShort(sg.loc.text);
    return `<details class="dismissed draft-seq-card" data-draft-card="${esc(sg.key)}" style="padding:12px 0"${((DRAFT.nextKey && sg.key === DRAFT.nextKey) || (!DRAFT.nextKey && !list.some((x, j) => j < k && DRAFT.items[x.key] && DRAFT.items[x.key].inserted) && !(it && it.inserted))) ? ' open' : ''}>
      <summary>${esc(sg.id)} – ${esc(pg)} – ${esc(sg.areas.join(', ') || 'Recommendation')} – ${miss.length ? `SOA is missing: ${esc(miss.join(', '))}` : 'SOA covers each part'}${it && it.inserted ? ' – <span class="pill ai">Inserted</span>' : ''}</summary>
      <div class="srcgrid" style="margin-top:10px">
        <p class="note">${esc(sg.text)}</p>
        ${it ? `<textarea data-draft="${esc(sg.key)}" rows="${Math.min(22, Math.max(8, it.text.split('\n').length + 2))}" aria-label="Draft wording for ${esc(sg.id)}" style="min-height:0">${esc(it.text)}</textarea>
          <ul class="manual" style="list-style:none;padding-left:0">${(it.checks || []).map(c => `<li><b style="color:${col(c.level)}">${ico(c.level)}</b> ${esc(c.text)}</li>`).join('')}</ul>
          <div class="polprog" data-polprog="${esc(sg.key)}">${DRAFT.polishing === sg.key ? progHtml('draft') : ''}</div>
          <p class="note">Source: ${it.src === 'ai' ? 'writing engine, polished by the External AI' : 'writing engine'}. Figures come from the client's documents, the SOA and the ${esc(effRates().fyLabel)} rates table.</p>
          <div class="actions">
            <button class="btn" data-dpolish="${esc(sg.key)}"${AI.task && AI.task !== 'draft' ? ' disabled' : ''}>${DRAFT.polishing === sg.key ? 'Stop' : 'Polish with External AI'}</button>
            <button class="btn utility" data-dcheck="${esc(sg.key)}">Re-check</button>
            ${it.src === 'ai' ? `<button class="btn utility" data-drevert="${esc(sg.key)}">Back to engine draft</button>` : ''}
            <button class="btn" data-dcopy="${esc(sg.key)}">Copy for Word</button>
            <button class="btn primary" data-dinsert="${esc(sg.key)}"${it.inserted ? ' disabled' : ''}>${it.inserted ? 'Already added to working copy' : 'Insert into SOA working copy'}</button>
          </div>`
        : `<div class="actions"><button class="btn primary" data-dgen="${esc(sg.key)}">Draft wording</button></div>`}
      </div></details>`;
  }).join('');

  // After an insert/re-audit, move the user directly to the next strategy.
  // The DOM has just been rebuilt, so no manual scrolling is required.
  if (DRAFT.nextKey) {
    const nextKey = DRAFT.nextKey;
    requestAnimationFrame(() => {
      const card = document.querySelector(`[data-draft-card="${CSS.escape(nextKey)}"]`);
      if (card) {
        card.open = true;
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      DRAFT.nextKey = null;
    });
  }
}
$('#draftAllBtn').onclick = () => draftAll(false);
$('#draftOnlyMissing').onchange = e => { DRAFT.onlyMissing = e.target.checked; (state.A.strategies || []).forEach(sg => { const it = DRAFT.items[sg.key]; if (it && it.src === 'engine' && !it.inserted) draftGenerate(sg, true); }); render(); };
$('#draftUndo').onclick = draftUndo;
$('#draftInsertAll').onclick = e => { draftInsertAll(); e.target.blur(); };
$('#draftCopyAll').onclick = e => {
  const list = (state.A.strategies || []).filter(sg => DRAFT.items[sg.key]);
  if (!list.length) { DRAFT.status = 'Draft some wording first.'; render(); return; }
  copyRich(list.map(sg => draftHtml(`${sg.id}: ${sg.text}`, DRAFT.items[sg.key].text)).join(''), list.map(sg => `${sg.id}: ${sg.text}\n\n${DRAFT.items[sg.key].text}`).join('\n\n\n'), e.target);
};
$('#draftDownload').onclick = () => {
  const blob = new Blob([state.text], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `${state.A.docType.toLowerCase()}-working-copy-${(state.A.client ? state.A.client.names[0] : 'client').replace(/\s+/g, '-').toLowerCase()}.txt`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('#draftBody').addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.draft; if (k && DRAFT.items[k]) DRAFT.items[k].text = e.target.value; });
$('#draftBody').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset, sg = k => state.A.strategies.find(x => x.key === k);
  if (d.dgen) { draftGenerate(sg(d.dgen), true); render(); }
  if (d.dpolish) draftPolish(d.dpolish);
  if (d.dcheck) { draftChecks(d.dcheck); b.blur(); render(); }
  if (d.drevert) { const it = DRAFT.items[d.drevert]; it.text = it.engineText; it.src = 'engine'; draftChecks(d.drevert); render(); }
  if (d.dcopy) { const it = DRAFT.items[d.dcopy], s = sg(d.dcopy); copyRich(draftHtml('', it.text), it.text, b); }
  if (d.dinsert) { draftInsert(d.dinsert); b.blur(); }
});


/* ---------- Precision check against a remediated (tracked-changes) SOA ---------- */
// The reviewer's remediated Word file is the ground truth: every paragraph with an insertion or deletion is a change the reviewer wanted.
// Each live finding is matched to the paragraph it points at; the report shows which findings were acted on, which were ignored,
// and which changes no finding predicted, so each rule version can be scored (precision / recall) instead of judged by feel.
const PREC = { result: null, status: '' };
async function parseTrackedDocx(buf) {
  const zip = await readZip(buf);
  const docXml = await zip.read('word/document.xml');
  if (!docXml) throw new Error('word/document.xml not found');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const doc = new DOMParser().parseFromString(docXml, 'application/xml');
  const changed = []; let ins = 0, del = 0, total = 0;
  for (const p of doc.getElementsByTagNameNS(W, 'p')) {
    let orig = '', next = '', touched = false;
    const walk = (n, inIns, inDel) => {
      for (const c of n.childNodes) {
        if (c.nodeType !== 1) continue;
        const ln = c.localName;
        if (ln === 'ins') { touched = true; ins++; walk(c, true, inDel); continue; }
        if (ln === 'del' || ln === 'moveFrom') { touched = true; del++; walk(c, inIns, true); continue; }
        if (ln === 'moveTo') { touched = true; walk(c, true, inDel); continue; }
        if (ln === 't' || ln === 'delText') { const t = c.textContent; if (ln === 'delText' || inDel) orig += t; else if (inIns) next += t; else { orig += t; next += t; } continue; }
        if (ln === 'tab') { orig += inIns ? '' : ' '; next += inDel ? '' : ' '; continue; }
        if (['pPr', 'rPr', 'drawing', 'pict'].includes(ln)) continue;
        walk(c, inIns, inDel);
      }
    };
    walk(p, false, false); total++;
    if (touched && orig.trim() !== next.trim()) changed.push({ orig: orig.replace(/\s+/g, ' ').trim(), next: next.replace(/\s+/g, ' ').trim() });
  }
  return { changed, ins, del, paragraphs: total };
}
const precNorm = s => String(s || '').replace(/\u2028/g, ' ').toLowerCase().replace(/[^a-z0-9$%. ]+/g, ' ').replace(/\s+/g, ' ').trim();
function precOverlap(a, b) { const A = new Set(a.split(' ').filter(w => w.length >= 3)), B = new Set(b.split(' ').filter(w => w.length >= 3)); if (!A.size || !B.size) return 0; let n = 0; A.forEach(w => { if (B.has(w)) n++; }); return n / Math.min(A.size, B.size); }
function precisionReport(tracked) {
  const lines = state.text.split('\n');
  const live = state.A.findings.filter(f => !isDismissed(f));
  const changes = tracked.changed.map((c, k) => ({ ...c, k, norm: precNorm(c.orig), hits: [] }));
  const matched = [], unmatched = [];
  for (const f of live) {
    // text the finding points at: the located line (cell by cell for table rows), or the quoted text for whole-document findings
    const ln = f.loc && f.loc.line ? lines[f.loc.line - 1] || '' : '';
    const parts = (ln ? ln.split(/[\t\u2028]/) : []).map(precNorm).filter(p => p.length >= 12);
    if (!parts.length && f.found) parts.push(precNorm(String(f.found).replace(/^"|"$/g, '')));
    let best = null, bestS = 0;
    for (const c of changes) for (const p of parts) { const s = c.norm.includes(p) || p.includes(c.norm) ? 1 : precOverlap(p, c.norm); if (s > bestS) { bestS = s; best = c; } }
    if (best && bestS >= 0.6) { best.hits.push(f); matched.push({ f, c: best, s: bestS }); } else unmatched.push(f);
  }
  const unpredicted = changes.filter(c => !c.hits.length);
  PREC.result = { matched, unmatched, unpredicted, changes: changes.length, ins: tracked.ins, del: tracked.del, live: live.length };
}
function renderPrecision() {
  const el = $('#precisionBody'); if (!el) return;
  const r = PREC.result;
  if (!r) { el.innerHTML = `<details class="dismissed"><summary>Precision check: compare with the reviewer's remediated SOA</summary><p>Upload the remediated SOA saved with tracked changes. Every paragraph the reviewer changed is treated as a wanted change; each finding is then scored as acted on or not.</p><p><button class="btn" id="precBtn">Upload remediated SOA (.docx)</button> <input type="file" id="precInput" accept=".docx" class="hidden">${PREC.status ? ` <span class="muted">${esc(PREC.status)}</span>` : ''}</p></details>`; bindPrec(); return; }
  const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : 'n/a';
  const bySev = list => ['Critical Breach', 'Major Issue', 'Moderate Issue', 'Minor Issue'].map(s => `${s.split(' ')[0]} ${list.filter(f => (f.f || f).severity === s).length}`).join(' · ');
  const row = f => `<li><b>${esc(f.rule)}</b> ${esc(f.loc && f.loc.page ? 'p.' + f.loc.page : (f.loc && f.loc.text) || '')}: ${esc(String(f.issue).slice(0, 140))}</li>`;
  el.innerHTML = `<details class="dismissed" open><summary>Precision check against the remediated SOA: ${r.matched.length} of ${r.live} findings acted on (${pct(r.matched.length, r.live)}); ${r.changes - r.unpredicted.length} of ${r.changes} reviewer changes predicted (${pct(r.changes - r.unpredicted.length, r.changes)})</summary>
    <p>${r.ins} insertions and ${r.del} deletions across ${r.changes} changed paragraphs. Acted on: ${bySev(r.matched)}. Not acted on: ${bySev(r.unmatched)}. A finding the reviewer did not act on is either a false positive or a miss by the reviewer; a change no finding predicted is a candidate for a new rule.</p>
    <h3 style="font-size:13px;margin:8px 0 4px">Findings not acted on (${r.unmatched.length})</h3><ul>${r.unmatched.slice(0, 40).map(row).join('') || '<li>None</li>'}</ul>
    <h3 style="font-size:13px;margin:8px 0 4px">Reviewer changes no finding predicted (${r.unpredicted.length})</h3><ul>${r.unpredicted.slice(0, 30).map(c => `<li><b>Was:</b> ${esc(c.orig.slice(0, 140))}<br><b>Now:</b> ${esc(c.next.slice(0, 140))}</li>`).join('') || '<li>None</li>'}</ul>
    <p><button class="btn" id="precBtn">Upload a different remediated SOA</button> <input type="file" id="precInput" accept=".docx" class="hidden"> <button class="btn" id="precClear">Clear</button></p></details>`;
  bindPrec();
}
function bindPrec() {
  const b = $('#precBtn'), i = $('#precInput'), c = $('#precClear');
  if (b && i) { b.onclick = () => i.click(); i.onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; PREC.status = `Reading ${f.name}…`; renderPrecision();
    try { const t = await parseTrackedDocx(await f.arrayBuffer()); if (!t.ins && !t.del) { PREC.status = `${f.name} has no tracked changes. Save the remediated SOA with Track Changes on.`; PREC.result = null; } else { precisionReport(t); PREC.status = ''; } }
    catch (err) { PREC.status = `Could not read ${f.name}: ${err.message}`; PREC.result = null; }
    renderPrecision(); }; }
  if (c) c.onclick = () => { PREC.result = null; PREC.status = ''; renderPrecision(); };
}
