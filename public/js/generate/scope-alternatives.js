/* APAI | js/generate/scope-alternatives.js
 * Owns: Scope-out reasons, alternative products, flow chart rows, summary and worksheet.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ============================== v80: scope-out reasons, alternative products, flow chart rows, summary and worksheet ============================== */
const DEF_NOT_REQ = { reason: 'Not requested and not relevant to the advice you sought.', risk: 'Because this area was not part of the advice you asked for, we have not assessed it, and your goals in this area may not be addressed.', when: 'Upon your request.' };
const DEF_SCOPE = {
  'Super rollover / consolidation': { reason: 'You have told me that you are happy with your current superannuation accounts and do not wish to consolidate or roll over any funds at this time.', risk: 'You may continue to pay more than one set of fees and insurance premiums, and may not be able to see and manage your super in one place.', when: 'Upon your request.' },
  'Super contributions': { reason: 'You have told me that you will be assessing your contributions towards super on your own, hence you do not require any advice in this area at this time.', risk: 'You may not be able to grow your super faster and accumulate more funds for retirement. Further, you might not be able to take advantage of the tax benefits available to you by contributing funds towards your super.', when: 'Upon your request.' },
  'Personal insurance': { reason: 'You have told me that you do not require advice on personal insurance at this time.', risk: 'By opting not to insure, you accept that any major health event or disability must be funded entirely from your own assets. This creates the risk of depleting your retirement capital faster than planned or reducing the final value of your estate, potentially causing financial stress for you or your family during an unforeseen crisis.', when: 'Upon your request.' },
  'Retirement planning': { reason: 'You have told me that you do not want advice on your overall retirement planning at this time.', risk: 'You may not have a clear picture of whether your assets and income will meet your retirement goals, and may miss steps that would improve your position.', when: 'Upon your request.' },
  'Transition to retirement': { reason: 'You have told me that you do not wish to consider a transition to retirement strategy at this time.', risk: 'You may miss the opportunity to reduce your work hours while keeping your income, or to build your super more tax-effectively before you retire.', when: 'Upon your request.' },
  'Retirement income / pension': { reason: 'You have told me that you are happy with how your retirement income is currently paid and do not require any advice in this area at this time.', risk: 'Your income stream may not be structured to meet your needs, to last as long as you need, or to be tax-effective.', when: 'Upon your request.' },
  'Investment portfolio': { reason: 'You have told me that you are happy with your current investment arrangements, hence you do not require any advice in this area at this time.', risk: 'You may not be optimising your ability to create wealth over the long term.', when: 'Upon your request.' },
  'Debt management': { reason: 'You have told me that you are happy with your current debt arrangements and its repayments and do not require personal advice in this area.', risk: 'Without appropriate advice on debt arrangements, you may pay more interest than you need to, or your liabilities may not be structured in the most tax-effective manner. This could mean you take longer than you desire to pay down your debts.', when: 'Upon your request.' },
  'Estate planning': { reason: 'You have told me that you are happy with your current estate planning arrangements, hence you do not require any advice in this area at this time.', risk: 'You may find that nobody will be legally able to manage your affairs if you are unable to attend to them personally, or that upon your death your estate assets may not be distributed as per your wishes.', when: 'Upon your request.' },
  'Centrelink / Age Pension': { reason: 'You have told me that you are happy with your current Centrelink arrangements and require no further advice in this area at the moment.', risk: 'Your assets might not be structured in a manner to maximise the Centrelink benefits you might be entitled to.', when: 'Upon your request.' },
  'SMSF': { reason: 'You have told me that you are managing your SMSF investments on your own and do not want any advice in this area at this time.', risk: 'By not reviewing your SMSF planning and investment needs, there is a risk that your superannuation arrangements might not be structured in the most appropriate or tax-effective manner to allow you to meet your income goals in retirement.', when: 'Upon your request.' },
  'Property / gearing': { reason: 'You have told me that you do not want advice on property or borrowing to invest at this time.', risk: 'You may not be using property or borrowing in the most effective way to meet your goals, or may be exposed to risks you have not considered.', when: 'Upon your request.' },
  'Investment bond': { reason: 'You have told me that you do not want to consider investment bonds at this time.', risk: 'You may miss a tax-effective way to invest for the long term, or for estate or education purposes.', when: 'Upon your request.' },
  'Aged care': { reason: 'You have told me that you do not need advice on aged care at this time.', risk: 'You may not be prepared for the costs and Centrelink rules of aged care, and may have to make decisions quickly in a time of crisis.', when: 'Upon your request.' },
  'Cash flow / budgeting': { reason: 'You have told me that you are managing your budget and cash flow on your own and do not require any advice in this area.', risk: 'This may impact your ability to meet both planned and unforeseen expenditure in the future and may mean that your cash flow management is not optimised, and you may not save as much as you could.', when: 'Upon your request.' },
};
const askedExcluded = (plan, F) => { const asked = F && F.areas ? F.areas.map(a => a.area) : []; return plan.exclusions.filter(a => asked.some(x => new RegExp(a.split(' / ')[0].split(' ')[0], 'i').test(x))); };
// stored reasons are {reason, risk, when}; an older plain string is the reason
function scopeFor(plan, area) {
  const d = DEF_SCOPE[area] || { reason: `You have told me that you do not want advice on ${String(area).toLowerCase()} at this time. [TBC: confirm reason]`, risk: '[TBC: risk of not addressing this area]', when: 'Upon your request.' };
  const st = (plan.exclusionReasons || {})[area], o = typeof st === 'string' ? { reason: st } : (st || {});
  return { reason: (o.reason || '').trim() || d.reason, risk: (o.risk || '').trim() || d.risk, when: (o.when || '').trim() || d.when };
}
function scopeRest(plan) { const o = plan.notRequested || {}; return { reason: (o.reason || plan.notRequestedReason || '').trim() || DEF_NOT_REQ.reason, risk: (o.risk || '').trim() || DEF_NOT_REQ.risk, when: (o.when || '').trim() || DEF_NOT_REQ.when }; }
// areas the client asked about get their own row; every other area is grouped as "not requested". Columns: goal or need, reasons, risks, when
function exclusionRows(plan, F) {
  const ask = askedExcluded(plan, F), rest = plan.exclusions.filter(a => !ask.includes(a));
  const who = F && F.persons && F.persons.length === 1 ? F.persons[0].split(' ')[0] : 'Joint';
  const rows = ask.map(a => { const o = scopeFor(plan, a); return [`${a}\nOwner: ${who}`, o.reason, o.risk, o.when]; });
  if (rest.length) { const o = scopeRest(plan); rows.push([`Other areas, not requested: ${rest.join(', ')}\nOwner: ${who}`, o.reason, o.risk, o.when]); }
  return rows;
}
const EXCL_HEAD = ['Goal or need', 'Reasons for not addressing', 'Risks of not addressing', 'When it will be addressed'], EXCL_W = [1000, 1450, 1650, 900];
const ALT_KEY = 'apa:altprod';
const ALT_NOTE = 'Product names and features are summarised from each provider’s public pages and are a starting point only. Check every feature, fee and eligibility rule against the current Product Disclosure Statement and Target Market Determination before it goes in advice. Edit anything here; your list is kept on this computer.';
const ALT_DEFAULTS = [
  { name: 'AustralianSuper', kind: 'Super and account-based pension', features: 'Accumulation and Choice Income account-based pension; pooled and member-directed investment options; insurance options; choice of pension payment frequency; Age Pension top-up support in Choice Income; consolidate other super before opening.', benefits: 'Large, low-complexity fund; tax-free earnings and payments from age 60 in retirement phase; advice fee can be deducted with the member’s consent.' },
  { name: 'Australian Retirement Trust (ART)', kind: 'Super and Retirement Income account', features: 'Retirement Income account with a choice of investment options and drawdown source; flexible payments; investment rebalancing 6 or 12 monthly; Lifetime Pension option.', benefits: 'Tax-free payments and earnings from age 60 in retirement phase; a retirement bonus has been offered on eligible transfers (confirm current terms and eligibility).' },
  { name: 'Netwealth', kind: 'Platform super and pension', features: 'Super Accelerator Core (low-cost menu) and Plus (broad menu: ASX and international securities, 600 to 800+ managed funds, managed accounts, term deposits, insurance through LifeWRAP); $10,000 minimum for Plus.', benefits: 'Wide investment choice with a low-cost core option; fee rewards on eligible menu investments; suits clients who need direct shares or managed accounts.' },
  { name: 'HUB24', kind: 'Platform super and pension', features: 'Super with Discover, Core and Choice menus; managed portfolios (160+ on the Choice menu) and 800+ managed funds; insurance options; super-to-pension and pension-refresh tracking; lifetime super account.', benefits: 'Broad menu with managed portfolios; useful where the strategy needs ASX securities or tracking of the move from super to pension.' },
  { name: 'MyNorth', kind: 'Platform super and pension', features: 'Super and Pension; 550+ managed funds, managed portfolios and ASX securities; Select and Choice menus; tiered administration fees; Guarantee option.', benefits: 'Tiered fees can suit larger balances; wide investment menu; optional guarantee feature.' },
  { name: 'Aware Super', kind: 'Super and retirement income', features: 'Accumulation and retirement income accounts; pooled investment options; insurance options. [TBC: confirm features from the current PDS]', benefits: '[TBC: confirm benefits from the current PDS]' },
  { name: 'Hostplus', kind: 'Super and pension', features: 'Accumulation and pension accounts; pooled investment options; insurance options. [TBC: confirm features from the current PDS]', benefits: '[TBC: confirm benefits from the current PDS]' },
  { name: 'HESTA', kind: 'Super and retirement income', features: 'Accumulation and retirement income accounts; pooled investment options; insurance options. [TBC: confirm features from the current PDS]', benefits: '[TBC: confirm benefits from the current PDS]' },
  { name: 'Cbus', kind: 'Super and retirement income', features: 'Accumulation and retirement income accounts; pooled investment options; insurance options. [TBC: confirm features from the current PDS]', benefits: '[TBC: confirm benefits from the current PDS]' },
  { name: 'Colonial First State (CFS)', kind: 'Platform super and pension', features: 'Platform super and pension with a range of managed funds and investment menus. [TBC: confirm features from the current PDS]', benefits: '[TBC: confirm benefits from the current PDS]' },
  { name: 'AMP Super', kind: 'Super and pension', features: 'Super and pension accounts with a range of investment options and insurance options. [TBC: confirm features from the current PDS]', benefits: '[TBC: confirm benefits from the current PDS]' },
];
function altLoad() { try { const j = JSON.parse(localStorage.getItem(ALT_KEY) || 'null'); if (Array.isArray(j) && j.length) return j; } catch (e) { /* defaults */ } return ALT_DEFAULTS.map(x => ({ ...x })); }
function altSave(l) { try { localStorage.setItem(ALT_KEY, JSON.stringify(l)); } catch (e) { /* ignore */ } }
const altFind = n => altLoad().find(x => x.name.toLowerCase() === String(n || '').toLowerCase());
// one row per alternative on a product-change recommendation; a recommendation with no alternative picked yet gets a [TBC] row
function altTableRows(plan) {
  const rows = [];
  plan.recs.filter(r => r.replaces).forEach(r => {
    const t = GEN.recTitle(r), alts = r.alts || [];
    if (!alts.length) rows.push([t, '[TBC: alternative product]', '[TBC: features and benefits]', '[TBC: why it was not recommended]', r.person || '[TBC: owner]']);
    alts.forEach(a => { const d = altFind(a.name); rows.push([t, a.name, d ? `Features: ${d.features}\nBenefits: ${d.benefits}` : '[TBC: features and benefits]', (a.why || '').trim() || '[TBC: why it was not recommended]', (a.owner || r.person || '').trim() || '[TBC: owner]']); });
  });
  return rows;
}
// Today / action / after-advice text for the flow chart
function flowRows(plan, F) {
  return plan.recs.map(r => {
    const who = r.person ? ` (${r.person})` : '', amt = r.amount ? fmt$(+r.amount) : '';
    const key = String(r.replaces || r.product || '').toLowerCase().split(' ')[0];
    const held = F && key ? F.funds.find(f => (!r.person || !f.owner || f.owner === r.person) && f.fund.toLowerCase().includes(key)) : null;
    const today = r.kind === 'retain' ? `${r.product || r.replaces || 'Existing arrangement'}${who}\nKeep as it is` : r.replaces ? `${r.replaces}${held ? ' ' + fmt$(held.balance) : ''}${who}` : '[TBC: current position]';
    const after = r.kind === 'retain' ? 'No change' : r.product ? `${r.product}${amt ? ' ' + amt : ''}${who}` : (r.goal ? `Goal met: ${r.goal}` : '[TBC: position after advice]');
    return { today, action: `${r.kind === 'retain' ? 'Keep: ' : ''}${GEN.recTitle(r)}${amt ? '\n' + amt : ''}`, after };
  });
}
// Advice summary (client-facing, two pages) and Advice development worksheet (internal, seven steps), built from the locked plan
// the worksheet is an internal working paper: [TBC] placeholders are dropped (a cell or line that held only a placeholder shows a dash)
function stripTbc(xml) {
  if (typeof xml !== 'string' || !/\[TBC/.test(xml)) return xml;
  const run = /<w:r><w:rPr>(?:(?!<\/w:rPr>).)*<w:highlight w:val="yellow"\/><\/w:rPr><w:t[^>]*>[^<]*\[TBC[^\]<]*\][^<]*<\/w:t><\/w:r>/g;
  return xml.replace(/<w:p>(?:(?!<\/w:p>).)*?<\/w:p>/gs, para => { if (!/\[TBC/.test(para)) return para; let q = para.replace(run, ''); if (!/<w:t[^>]*>[^<]*\S[^<]*<\/w:t>/.test(q)) q = q.replace('</w:p>', '<w:r><w:t>–</w:t></w:r></w:p>'); return q.replace(/\[TBC[^\]<]*\]/g, ''); });
}
function advCustom(kind, fin, F, tbc) {
  const plan = fin.plan;
  return c => {
    const { P, Sub, Bul, Tbl, Banner, Flow, Spacer, DB, nm, both, first, today, adviser, ar, entity, docType, people, disp, ownerOf, amtOf, recBlocks, fee$, gst, posTables } = c;
    const f = plan.fees, recs = plan.recs, out = [];
    const goals = F && F.objectives.length ? F.objectives.map(o => o.text) : (plan.goals && plan.goals.length ? plan.goals : ['[TBC: the client’s goals]']);
    const altRows = altTableRows(plan), hasAlts = altRows.length > 0;
    const feeTbl = () => Tbl(['Fee', 'Amount', 'GST', 'How it is paid', 'Paid by'], [['Initial advice fee', fee$(f.initial), gst(f.initialGst), f.initialMethod, f.initialPayer], ['Ongoing advice fee (a year)', fee$(f.ongoing), gst(f.ongoingGst), f.ongoingMethod, f.ongoingPayer]], [1400, 900, 900, 1000, 800]);
    const recTitle = r => (r.kind === 'retain' ? 'Keep: ' : '') + GEN.recTitle(r);
    if (kind === 'summary') {
      out.push(P('Advice summary', 'DRAFTMajorTitle'), P(`Prepared for ${nm.join(' & ')}`, 'DRAFTSectionHeading2'), DB(`${today}. Prepared by ${adviser}, Authorised Representative No. ${ar}, ${entity}.`),
        DB(`This is a short summary of the ${docType} dated ${today}. It does not replace the ${plan.docType}, which has the full reasons, risks and costs.`),
        Banner('Your goals'), ...goals.slice(0, 8).map(Bul), ...(goals.length > 8 ? [P(`and ${goals.length - 8} more, listed in the full ${docType}.`)] : []), Spacer(),
        Banner('What we recommend'), Tbl(['#', 'Recommendation', 'Amount', 'Why it helps you'], recs.map((r, i) => { const rb = recBlocks('rec' + (i + 1)); const clean = String(rb.why || '').replace(/\[TBC[^\]]*\]/g, '').replace(/\s{2,}/g, ' ').trim(), one = (clean.match(/^[^.]+\./) || [clean])[0].slice(0, 170); return [String(i + 1), recTitle(r), r.amount ? fmt$(+r.amount) : '–', r.goal ? `Helps you: ${r.goal}` : (one || '[TBC: why this helps]')]; }), [400, 2000, 800, 1800]),
        Spacer(), Banner('Your strategy at a glance'), Flow(flowRows(plan, F)), Spacer());
      if (hasAlts) out.push(Banner('Products we considered'), Tbl(['Recommendation', 'Alternative product', 'Features and benefits', 'Why it was not recommended', 'Owner'], altRows, [1000, 800, 1500, 1000, 700]), Spacer());
      out.push(Banner('What our advice costs'), feeTbl(), Spacer(), Banner('What our advice does not cover'), Tbl(EXCL_HEAD, exclusionRows(plan, F), EXCL_W), Spacer(),
        Banner('Next steps'), Tbl(['Step', 'Action'], [['1', `Read this summary and the full ${docType}`], ['2', 'Contact us with any questions before you proceed'], ['3', 'Sign the Authority to Proceed if you agree with the advice'], ['4', 'We carry out the advice and confirm each step with you']], [800, 4200]));
      return out;
    }
    const people2 = people.map(p => p ? first(p) : 'Client');
    const row = (label, key) => [label, ...people.map(p => disp(key, p))];
    out.push(P('Advice development worksheet', 'DRAFTMajorTitle'), P(`${nm.join(' & ')}`, 'DRAFTSectionHeading2'), DB(`Based on the ${docType} plan locked as final (${fin.lockedOn || today}). Prepared by ${adviser}. Internal working document: not for the client.`),
      Banner('Step 1: Client details and scope'),
      Tbl(['Personal information', ...people2], [row('Date of birth', 'dob'), row('Age', 'age'), row('Relationship status', 'marital'), row('Dependants', 'dependants'), row('Occupation', 'occupation'), row('Target retirement age', 'retireAge'), row('Risk profile', 'riskProfile')], people.length > 1 ? [1800, 1600, 1600] : [2500, 2500]),
      Spacer(), Tbl(['In scope', 'Out of scope'], [[plan.scope.length ? plan.scope.map(a => '- ' + a).join('\n') : '[TBC]', plan.exclusions.length ? plan.exclusions.map(a => '- ' + a).join('\n') : '–']], [2500, 2500]),
      Spacer(), Sub('Reasons for areas outside scope'), Tbl(EXCL_HEAD, exclusionRows(plan, F), EXCL_W),
      Banner('Step 2: Goals and objectives'), ...goals.map(Bul), Spacer(), Tbl(['Recommendation', 'Goal it serves'], recs.map(r => [recTitle(r), r.goal || '[TBC: goal]']), [2500, 2500]),
      Banner('Step 3: Current position'));
    out.push(...posTables(Sub).filter(x => x), Sub('Personal risk insurance'), F ? Tbl(['Cover', 'Owner / fund', 'Sum insured'], insuranceRows(F).map(r => r.placeholder ? [`${r.type}${r.person && people.length > 1 ? ' - ' + first(r.person) : ''}`, r.person ? first(r.person) : '', '$0 (none recorded) [TBC: confirm]'] : [`${r.item.type || 'Cover'}${r.person && people.length > 1 ? ' - ' + first(r.person) : ''}`, r.item.fund || (r.person ? first(r.person) : ''), fmt$(r.item.amount)]), [2500, 1250, 1250]) : P('[TBC: existing insurance]'));
    out.push(Banner('Step 4: Recommended strategy'),
      Tbl(['#', 'Recommendation', 'Area', 'Amount', 'Product', 'Replaces'], recs.map((r, i) => [String(i + 1), recTitle(r), r.area || '', r.amount ? fmt$(+r.amount) : '–', r.product || '–', r.replaces || '–']), [300, 1700, 800, 600, 900, 700]),
      Spacer(), Sub('Strategy flow'), Flow(flowRows(plan, F)), Spacer(),
      Banner('Step 5: Alternative products'),
      hasAlts ? Tbl(['Recommendation', 'Alternative product', 'Features and benefits', 'Why it was discounted', 'Owner'], altRows, [1000, 800, 1500, 1000, 700]) : P('No change of product is recommended, so there are no alternative products to record.'),
      Banner('Step 6: Implementation and costs'), feeTbl(), Spacer());
    const cl = plan.checklist || [];
    out.push(cl.length ? Tbl(['Item', 'Detail', 'Status'], cl.map(x => [x.item || x.text || '', x.detail || '', x.kind === 'done' ? 'Complete' : x.kind === 'issue' ? 'Blocks issue' : 'Blocks implementation']), [1800, 2300, 900]) : P('No pre-issue checklist items were read from the request.'),
      Spacer(), P('Implementation follows the Authority to Proceed. Lodge each form only after the matching recommendation is confirmed against this worksheet.'),
      Banner('Step 7: Review and sign-off'), Spacer(),
      Tbl(['Role', 'Name', 'Signature', 'Date'], [['Prepared by (paraplanner)', '', '', ''], ['Reviewed by (adviser)', adviser, '', ''], ['Approved by (compliance), if required', '', '', '']], [1500, 1300, 1300, 900]));
    return out.map(stripTbc);
  };
}
