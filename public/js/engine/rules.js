/* APAI | js/engine/rules.js
 * Owns: Rule registry: every compliance check with its severity, legal reference, confidence and auto-fix policy.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Rule registry: every check declares its id, severity, legal reference, confidence, auto-fix policy and document types ---------- */
// autofix: 'safe' = typographic / certain, on by default; 'review' = changes a fact or figure, off unless the reviewer enables it; 'never' = the tool never rewrites it.
// conf: how often the check is right on real files (high >= 90%, medium 60-90%, low < 60%): used to order findings and to decide what the External AI triages.
const RULES = {
  'foreign-name': { title: 'Name that is not the client or a declared party', sev: 'Critical Breach', ref: 'Privacy Act 1988 APP 6 & 11', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'file-client': { title: 'File name refers to another client', sev: 'Critical Breach', ref: 'Privacy Act 1988 APP 11', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'db-rollover': { title: 'Defined-benefit scheme rolled over', sev: 'Critical Breach', ref: 'Corporations Act s961B(2)(e)-(f), s947D', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'adviser-name': { title: 'More than one adviser named', sev: 'Major Issue', ref: 'Corporations Act s947B(2)(a)', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'middle-name': { title: 'Full name differs from legal name in fact find', sev: 'Major Issue', ref: 'RG 175: SOA must be accurate', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'src-dob': { title: 'Date of birth differs from source', sev: 'Major Issue', ref: 'Corporations Act s961B(2)(b)-(c)', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'src-foreign-name': { title: 'Other client\'s name in the source pack', sev: 'Major Issue', ref: 'Privacy Act 1988 APP 6', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'replace-non-super': { title: 'Super replaced by non-super product', sev: 'Major Issue', ref: 'Corporations Act s947D', conf: 'high', autofix: 'never', docs: 'SOA' },
  'trauma-in-super': { title: 'Trauma cover inside super', sev: 'Major Issue', ref: 'SIS Reg 4.07D', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'ownocc-in-super': { title: 'Own-occupation TPD inside super', sev: 'Major Issue', ref: 'SIS Reg 4.07D', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'rate-registry': { title: 'Same loan, different rates', sev: 'Major Issue', ref: 'RG 175', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'figure-registry': { title: 'Same figure quoted differently', sev: 'Major Issue', ref: 'RG 175: SOA figures must be accurate', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'projection-mismatch': { title: 'Projection differs from recommendation', sev: 'Major Issue', ref: 'RG 175; Corporations Act s947B(2)', conf: 'medium', autofix: 'never', docs: 'SOA' },
  'rates-wrong-year': { title: 'Cap quoted for a different financial year', sev: 'Moderate Issue', ref: 'ITAA 1997; ATO caps', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'rates-change-inside': { title: 'Statutory figure changes inside the advice period', sev: 'Moderate Issue', ref: 'ATO caps; SG rate', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'div293': { title: 'Division 293 not mentioned', sev: 'Moderate Issue', ref: 'ITAA 1997 Div 293', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'noi-missing': { title: 'Notice of intent not mentioned', sev: 'Moderate Issue', ref: 'ITAA 1997 s290-170', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'smsf-pack': { title: 'SMSF establishment points missing', sev: 'Moderate Issue', ref: 'SIS Act s52, Reg 4.09', conf: 'medium', autofix: 'never', docs: 'SOA' },
  'lrba-pack': { title: 'LRBA points missing', sev: 'Moderate Issue', ref: 'SIS Act s67A-67B; PCG 2016/5', conf: 'medium', autofix: 'never', docs: 'SOA' },
  'ip-agreed-value': { title: 'Agreed-value IP referred to', sev: 'Moderate Issue', ref: 'APRA IDII measures', conf: 'low', autofix: 'never', docs: 'SOA ROA' },
  'fee-consent': { title: 'Ongoing fee without consent wording', sev: 'Moderate Issue', ref: 'Corporations Act Pt 7.7A Div 3', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'scope-no-reason': { title: 'Scoped-out area with no reason', sev: 'Moderate Issue', ref: 'RG 244', conf: 'high', autofix: 'never', docs: 'SOA' },
  'src-us-date': { title: 'Month-first date in source', sev: 'Moderate Issue', ref: 'Corporations Act s961B(2)(c)', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'alt-text-leak': { title: 'Word alt text left in the document', sev: 'Major Issue', ref: 'RG 175', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'strat-gaps': { title: 'Recommendation lacks an explanation', sev: 'Moderate Issue', ref: 'Corporations Act s947B(2)(b), s961B, s961G', conf: 'medium', autofix: 'never', docs: 'SOA' },
  'src-conflict': { title: 'Source documents disagree', sev: 'Moderate Issue', ref: 'Corporations Act s961B(2)(c)', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-instruction': { title: 'SOA differs from adviser instruction', sev: 'Moderate Issue', ref: 'Internal', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'fee-pct': { title: 'Fee dollar amount differs from the percentage', sev: 'Moderate Issue', ref: 'Corporations Act s947B/s947C, s947D', conf: 'medium', autofix: 'review', docs: 'SOA ROA' },
  'fee-mismatch': { title: 'Advice fee quoted differently', sev: 'Major Issue', ref: 'Corporations Act s947B/s947C', conf: 'medium', autofix: 'review', docs: 'SOA ROA' },
  'alloc-sum': { title: 'Holdings do not total 100%', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'alloc-stated': { title: 'Stated total differs from holdings', sev: 'Moderate Issue', ref: 'RG 175', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'alloc-subtotal': { title: 'Subtotal differs from holdings', sev: 'Moderate Issue', ref: 'RG 175', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'weight-amount': { title: 'Weights differ from dollar amounts', sev: 'Moderate Issue', ref: 'RG 175', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'risk-over': { title: 'Portfolio riskier than profile', sev: 'Major Issue', ref: 'Corporations Act s961B, s961G', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'risk-under': { title: 'Portfolio below profile', sev: 'Moderate Issue', ref: 'Corporations Act s961G', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'split-sum': { title: 'Growth + defensive does not total 100%', sev: 'Moderate Issue', ref: 'RG 175', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'split-breakdown': { title: 'Stated split differs from holdings', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'review', docs: 'SOA ROA' },
  'sg-rate': { title: 'SG rate wrong for the year', sev: 'Major Issue', ref: 'SGAA 1992', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'cc-cap': { title: 'Concessional cap exceeded', sev: 'Major Issue', ref: 'ITAA 1997 Div 291', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'ncc-cap': { title: 'Non-concessional cap exceeded', sev: 'Major Issue', ref: 'ITAA 1997 Div 292', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'pension-min': { title: 'Pension below minimum payment', sev: 'Major Issue', ref: 'SIS Reg Sch 7', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'ttr-max': { title: 'TTR payment above 10%', sev: 'Major Issue', ref: 'SIS Regulations', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'tbc': { title: 'Pension above transfer balance cap', sev: 'Major Issue', ref: 'ITAA 1997 Div 294', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'retire-mismatch': { title: 'Modelled retirement age differs', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'review', docs: 'SOA ROA' },
  'tfn': { title: 'Tax file number in the document', sev: 'Major Issue', ref: 'Privacy Act; TFN Rule', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'dict-spell': { title: 'Possible misspelling (dictionary)', sev: 'Minor Issue', ref: 'Spelling', conf: 'low', autofix: 'review', docs: 'SOA ROA' },
  'au-spell': { title: 'US spelling', sev: 'Minor Issue', ref: 'Australian English', conf: 'high', autofix: 'safe', docs: 'SOA ROA' },
  'spell': { title: 'Common misspelling', sev: 'Minor Issue', ref: 'Spelling', conf: 'high', autofix: 'safe', docs: 'SOA ROA' },
  'g-repeat-point': { title: 'Point repeats an earlier point', sev: 'Minor Issue', ref: 'RG 175', conf: 'low', autofix: 'never', docs: 'SOA' },
  'g-duplicate': { title: 'Sentence repeated', sev: 'Minor Issue', ref: 'RG 175', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'g-long': { title: 'Long sentence', sev: 'Minor Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'name-format': { title: 'Name with and without middle name', sev: 'Minor Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'footnote': { title: 'Footnote marker without a target', sev: 'Minor Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'abn': { title: 'ABN invalid', sev: 'Major Issue', ref: 'ABN check digit', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'advice-date': { title: 'Advice date missing or implausible', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'afsl': { title: 'AFSL missing or invalid', sev: 'Major Issue', ref: 'Corporations Act s912A', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'age-dob': { title: 'Stated age differs from date of birth', sev: 'Moderate Issue', ref: 'RG 175: SOA must be accurate', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'ai-spell': { title: 'Possible misspelling (External AI)', sev: 'Minor Issue', ref: 'Spelling', conf: 'low', autofix: 'review', docs: 'SOA ROA' },
  'amount-grand': { title: 'Overall total differs from accounts added together', sev: 'Moderate Issue', ref: 'RG 175', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'amount-total': { title: 'Stated dollar total differs from holdings', sev: 'Moderate Issue', ref: 'RG 175', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'bad-date': { title: 'Impossible date', sev: 'Moderate Issue', ref: 'RG 175', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'cc-total': { title: 'Concessional total differs from its parts', sev: 'Moderate Issue', ref: 'ITAA 1997 Div 291', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'centrelink': { title: 'Centrelink consideration', sev: 'Moderate Issue', ref: 'Social Security Act 1991', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'cgt-no-sale': { title: 'CGT discussed with no sale', sev: 'Moderate Issue', ref: 'ITAA 1997 Pt 3-1', conf: 'low', autofix: 'never', docs: 'SOA ROA' },
  'circumstances': { title: 'Client circumstances not described', sev: 'Moderate Issue', ref: 'Corporations Act s961B(2)(a)', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'comments': { title: 'Word comments left in document', sev: 'Moderate Issue', ref: 'RG 175', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'contrib-type': { title: 'Contribution type unclear', sev: 'Moderate Issue', ref: 'ITAA 1997 Div 290-292', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'future-date': { title: 'Date in the future', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'g-age-years': { title: 'Age written inconsistently', sev: 'Minor Issue', ref: 'RG 175', conf: 'medium', autofix: 'review', docs: 'SOA ROA' },
  'g-brackets': { title: 'Unbalanced brackets', sev: 'Minor Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'g-should-that': { title: 'Wording: "should that"', sev: 'Minor Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'ins-commission': { title: 'Insurance commission above cap or undisclosed', sev: 'Moderate Issue', ref: 'Corporations Act s963K', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'ins-ip-benefit': { title: 'Income protection benefit above 70% of income', sev: 'Moderate Issue', ref: 'Insurer underwriting rules', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'ins-premium-type': { title: 'Premium type (stepped/level) not stated', sev: 'Moderate Issue', ref: 'Corporations Act s947D', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'inspecie-costs': { title: 'In-specie transfer costs not disclosed', sev: 'Moderate Issue', ref: 'Corporations Act s947D', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'lang-more': { title: 'Further language findings not listed', sev: 'Minor Issue', ref: 'RG 175', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'misleading': { title: 'Absolute or guaranteed-outcome wording', sev: 'Major Issue', ref: 'Corporations Act s1041H; ASIC Act s12DA', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'name-typo': { title: 'Near-miss spelling of the client name', sev: 'Major Issue', ref: 'Privacy Act 1988 APP 10; RG 175', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'ncc-bf': { title: 'Non-concessional bring-forward not available', sev: 'Major Issue', ref: 'ITAA 1997 Div 292', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'no-client': { title: 'Client not identified', sev: 'Major Issue', ref: 'Client identification', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'no-profile': { title: 'No risk profile documented', sev: 'Major Issue', ref: 'Corporations Act s961B, s961G', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'page-ref': { title: 'Page reference wrong', sev: 'Minor Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'pds-list': { title: 'Product disclosure documents not listed', sev: 'Moderate Issue', ref: 'Corporations Act s947D', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'pension-type': { title: 'Pension type unclear', sev: 'Moderate Issue', ref: 'SIS Regulations', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'pension-under60': { title: 'Pension started before eligibility', sev: 'Major Issue', ref: 'SIS Reg 6.01', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'placeholder': { title: 'Template placeholder left in document', sev: 'Boilerplate', ref: 'RG 175', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'preservation': { title: 'Preservation age issue', sev: 'Major Issue', ref: 'SIS Reg 6.01', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'product-not-approved': { title: 'Product not on the approved list', sev: 'Major Issue', ref: 'Licensee policy', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'profile-table': { title: 'Risk profile text differs from allocation table', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'quoted-rate': { title: 'Statutory figure quoted wrongly', sev: 'Moderate Issue', ref: 'ATO caps; SGAA 1992', conf: 'high', autofix: 'review', docs: 'SOA ROA' },
  'retain-switch': { title: 'Retain vs switch inconsistent', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'retire-past': { title: 'Retirement date in the past', sev: 'Moderate Issue', ref: 'RG 175', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'risk-label': { title: 'Portfolio name differs from risk profile', sev: 'Moderate Issue', ref: 'Corporations Act s961G', conf: 'medium', autofix: 'review', docs: 'SOA ROA' },
  'src-age': { title: 'Age differs from source documents', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-balance': { title: 'Balance differs from source documents', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-debt': { title: 'Debt differs from source documents', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-dependants': { title: 'Dependants differ from source documents', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-fund-missing': { title: 'Fund in source documents not in SOA', sev: 'Moderate Issue', ref: 'Corporations Act s961B(2)(c)', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-ins-roll': { title: 'Rolled-over fund holds insurance not discussed', sev: 'Major Issue', ref: 'Corporations Act s947D', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'src-instruction-missing': { title: 'Adviser instruction not found in SOA', sev: 'Moderate Issue', ref: 'Internal', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-name': { title: 'Client name differs from source documents', sev: 'Major Issue', ref: 'Privacy Act 1988 APP 11', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
  'src-objective': { title: 'Client goal not addressed', sev: 'Moderate Issue', ref: 'Corporations Act s961B(2)(b), s961G', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-retire': { title: 'Retirement age differs from source documents', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-risk': { title: 'Risk profile differs from source documents', sev: 'Major Issue', ref: 'Corporations Act s961B, s961G', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-risk-change': { title: 'Risk profile changed without explanation', sev: 'Major Issue', ref: 'Corporations Act s961G', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-risk-missing': { title: 'Risk profile in source not in SOA', sev: 'Moderate Issue', ref: 'Corporations Act s961B', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-salary': { title: 'Salary differs from source documents', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'src-scope': { title: 'Requested advice not addressed or scoped out', sev: 'Major Issue', ref: 'Corporations Act s961B(2)(b)(i); RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'strat-ai': { title: 'External AI suitability opinion', sev: 'Moderate Issue', ref: 'Corporations Act s961B, s961G', conf: 'low', autofix: 'never', docs: 'SOA ROA' },
  'strategy-check': { title: 'Strategy check', sev: 'Moderate Issue', ref: 'RG 175', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'term-allocated': { title: '"Allocated pension" used for an account-based pension', sev: 'Moderate Issue', ref: 'SIS Regulations', conf: 'medium', autofix: 'never', docs: 'SOA ROA' },
  'tracked': { title: 'Tracked changes left in document', sev: 'Moderate Issue', ref: 'RG 175', conf: 'high', autofix: 'never', docs: 'SOA ROA' },
};
for (const id of ['space-before', 'double-punct', 'no-space', 'lower-start', 'of-have', 'was-were', 'repeat', 'their-is', 'there-noun', 'its', 'a-an', 'an-a']) RULES['g-' + id] = { title: 'Grammar and punctuation: ' + id.replace(/-/g, ' '), sev: 'Minor Issue', ref: 'RG 175', conf: 'high', autofix: 'safe', docs: 'SOA ROA' };
RULES['g-agree'] = { title: 'Subject-verb agreement', sev: 'Minor Issue', ref: 'RG 175', conf: 'medium', autofix: 'review', docs: 'SOA ROA' };
const CONF_RANK = { high: 0, medium: 1, low: 2 };
const ruleMeta = id => RULES[id] || RULES[String(id).replace(/^ai-/, '')] || { title: id, sev: null, ref: '', conf: 'medium', autofix: 'never', docs: 'SOA ROA' };
// Which rules may rewrite the document: 'safe' rules unless the reviewer switches them off; 'review' rules only when the reviewer switches them on; 'never' rules never
const fixAllowed = (id, st) => { const m = ruleMeta(id), o = st && st.autofix && st.autofix[id]; if (m.autofix === 'never') return false; if (o === true) return true; if (o === false) return false; return m.autofix === 'safe'; };

const DOMAIN_NOUN_RE = /^(?:employer|salary|sacrifice|personal|concessional|spouse|binding|lapsing|reversionary|beneficiary|splitting|transfer|platform|access|insurances?|super|superannuation|investments?|property|properties|pensions?|loans?|estate|cash|debts?|tax|centrelink|cover|portfolio|shares|bonds?|trust|retirement|contributions?|rollovers?|pss|css|smsf|lrba|tpd|trauma|life|income|offset|mortgage|children|child|wills?|nominations?)$/;
const STOP_TOKENS = new Set('this that with your into from will which would should could have been were they them their there what when where make made recommend recommended recommendation recommendations also than then over under about after before each both such only same other more most some very these those while being'.split(' '));
const ROLE_WORDS = 'Partner|Spouse|Joint client|Adviser|Advisor|Financial adviser|Financial planner|Planner|Paraplanner|Prepared by|Reviewed by|Approved by|Authorised by|Authorised representative|Representative|Accountant|Solicitor|Referrer|Referred by|Contact';
const ROLE_LINE_RE = new RegExp(`^[ \\t]*(?:${ROLE_WORDS})[ \\t]*:[ \\t]*(.+)$`, 'i');

function nameRuns(line) {
  const out = [];
  const re = /\b[A-Z][a-z]+(?:['’-][A-Z]?[a-z]+)*(?![A-Za-z])(?:[ ]+(?:Mc|Mac|O['’])?[A-Z][a-z]+(?:['’-][A-Z]?[a-z]+)*(?![A-Za-z]))+/g;   // spaces only: a tab is a table cell boundary
  let m;
  while ((m = re.exec(line))) {
    const words = []; const wr = /\S+/g; let w;
    while ((w = wr.exec(m[0]))) { const t = w[0].replace(/['’]s$/, ''); words.push({ t, i: m.index + w.index }); }
    let run = [];
    const flush = () => {
      if (run.length >= 2 && run.length <= 4) { const last = run[run.length - 1]; out.push({ name: run.map(x => x.t).join(' '), col: run[0].i, end: last.i + last.t.length }); }
      run = [];
    };
    for (const x of words) { if (NAME_STOP.has(x.t.toLowerCase()) || TITLE_RE.test(x.t)) flush(); else run.push(x); }
    flush();
  }
  return out;
}

const ADDRESS_RE = /^\s*(?:(?:unit|level|suite|shop|lot)\s+\w+,?\s*)?\d+[a-z]?(?:[-/]\d+[a-z]?)?\s+[A-Za-z'’ -]+?\s(?:Rd|Road|St|Street|Ave|Avenue|Dr|Drive|Crt|Ct|Court|Pl|Place|Pde|Parade|Hwy|Highway|Tce|Terrace|Cres|Crescent|Way|Lane|Ln|Blvd|Boulevard|Cl|Close|Cct|Circuit|Gr|Grove|Sq|Square|Esp|Esplanade)\b|\b(?:NSW|VIC|QLD|SA|WA|TAS|NT|ACT)\s+\d{4}\b|\bPO Box\b/i;
function isHeadingText(l) {
  const t = l.trim();
  if (!t || t.length > 90) return false;
  if (/^(?:SECTION|Section|PART|Part|APPENDIX|Appendix|SCHEDULE|Schedule)[ \t]+[0-9A-Z][\w.]*\b/.test(t)) return true;
  if (/[%$]/.test(t)) return false;
  if (ADDRESS_RE.test(t)) return false;
  if (/^(?:[1-9]|[1-2]\d)(?:\.\d+)*\.?[ \t]+[A-Z][^.!?:]{2,60}$/.test(t)) return true;
  const letters = t.replace(/[^A-Za-z]/g, '');
  return letters.length >= 4 && letters === letters.toUpperCase();
}

// Asset classes (used to classify growth vs defensive) and investment-type words (used to recognise holdings)
const ASSET_RE = /equit|\bshares?\b|propert|reit|infrastructure|alternative|private (?:equity|credit|markets)|emerging markets|hedge|commodit|fixed (?:interest|income)|\bbonds?\b|\bcash\b|term deposit|\bcredit\b|annuit|mortgage|\bgold\b/i;
const DEF_RE = /fixed (?:interest|income)|\bbonds?\b|\bcash\b|term deposit|\bcredit\b|annuit|mortgage|defensive|\bincome (?:fund|opportunities)|enhanced income/i;
const ITEM_RE = new RegExp(ASSET_RE.source + /|\bfunds?\b|\bindex\b|\betfs?\b|\btrust\b|\boption\b|\bportfolio\b|\bmda\b|managed account|\bholdings?\b|\binvestments?\b|\bsecurities\b/.source, 'i');
const NOT_ITEM_RE = /\b(?:rate|rates|returns?|fees?|yield|inflation|tax|cpi|salary|contributions?|target|total|sub-?total|profile|mer|icr|drawdown|premiums?|costs?)\b/i;
const PURE_SPLIT_RE = /^(?:growth|defensive|income)(?:\s+assets?)?$/i;
const ATTR_AFTER_RE = /^\s*\)?\s*(?:growth|defensive|income assets|p\.?\s?a\b|per annum|pa\b|fees?|mer|icr|returns?|yield|of (?:the |its )?(?:fund|assets|underlying)|in (?:growth|defensive)|allocated to (?:growth|defensive)|(?:equities|equity) exposure|franked|franking|p\.?m\b|of salary|of (?:your )?income)/i;
const WEIGHT_H = /alloc|weight|% ?of|proportion|portfolio|share of|split|propos|recommend|current|existing|target|new|^%$|percent/i;
const ATTR_H = /growth|defensive|fee|mer|icr|cost|return|yield|risk|income|distribution|buy|sell|spread|performance|p\.?a|franking|exposure|fund'?s/i;
const P_ALT = 'High Growth|Moderately Conservative|Aggressive|Balanced|Conservative|Moderate|Defensive|Growth';
// A holding name is a label, not a clause: "Additional investments and the" / "if an additional investment is more than" are prose fragments
const CLAUSE_RE = /\b(?:if|is|are|was|were|than|and|or|of|the|a|an|to|in|by|that|which|when|rule|while)\s*$|^\s*(?:if|when|where|while|because|although|unless)\b/i;
const isItemName = n => !!n && n.split(/\s+/).length <= 8 && !CLAUSE_RE.test(n) && !PURE_SPLIT_RE.test(n) && !NOT_ITEM_RE.test(n) && ITEM_RE.test(n);

function canonProfile(s, st) {
  const k = Object.keys(st.profiles).find(p => p.toLowerCase() === String(s).toLowerCase().replace(/\s+/g, ' '));
  return k || s;
}
function classifyItem(rawName, st) {
  // an investment / insurance bond is a tax wrapper around a portfolio option: classify the option, not the word "bond"
  const name = String(rawName).replace(/^.{0,60}?\b(?:investment|insurance|friendly society|education|child ?builder|lifebuilder)\s+bonds?\s*[-–:]\s*/i, '');
  const gd = /\b(\d{1,3})\s*\/\s*(\d{1,3})\b/.exec(name);   // "World 70/30 Portfolio": growth / defensive
  if (gd && +gd[1] + +gd[2] === 100 && /portfolio|fund|option|allocation|world/i.test(name)) return { cls: 'mixed', gShare: +gd[1] / 100 };
  const kw = new RegExp(`\\b(${P_ALT})\\b`, 'i').exec(name);
  if (kw && /fund|portfolio|option|index|trust|etf|mda|managed|diversified|mysuper|lifecycle/i.test(name) && !ASSET_RE.test(name)) {
    const k = canonProfile(kw[1], st);
    if (st.profiles[k] !== undefined) return { cls: 'mixed', gShare: st.profiles[k] / 100 };
  }
  if (DEF_RE.test(name)) return { cls: 'defensive', gShare: 0 };
  if (ASSET_RE.test(name)) return { cls: 'growth', gShare: 1 };
  return { cls: 'unknown', gShare: null };
}
function largestRemainder(vals, target, dec) {
  const s = 10 ** dec, sum = vals.reduce((a, b) => a + b, 0);
  const raw = vals.map(v => (sum ? v / sum : 1 / vals.length) * target * s);
  const fl = raw.map(Math.floor);
  let rem = Math.round(target * s) - fl.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - fl[i], i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < order.length && rem > 0; k++, rem--) fl[order[k][1]]++;
  return fl.map(v => v / s);
}
