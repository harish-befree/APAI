/* APAI | js/engine/core.js
 * Owns: Engine core: helpers, text utilities and shared constants used by every check.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ============================== ENGINE START ============================== */

// Fallback if the live ATO fetch fails. SG is legislated at 12% from 1 July 2025.
const BUILTIN_RATES = {
  '2024-25': { cc: 30000, ncc: 120000, sg: 11.5, tbc: 1900000 },
  '2025-26': { cc: 30000, ncc: 120000, sg: 12,   tbc: 2000000 },
  '2026-27': { cc: 32500, ncc: 130000, sg: 12,   tbc: 2100000 },
};
const DEFAULT_SETTINGS = {
  ccOverride: '', nccOverride: '', sgOverride: '', tbcOverride: '',
  riskTol: 15, riskTolV2: true, allocTol: 0.5, longSentence: 55, longV2: true, spellOn: true,
  profiles: { 'Defensive': 15, 'Conservative': 30, 'Moderately Conservative': 50, 'Moderate': 50, 'Balanced': 70, 'Growth': 85, 'High Growth': 95, 'Aggressive': 100 },
  ignoreNames: '', practicePeople: '', feedback: [], autofix: {}, licensee: null,
  aiProvider: 'off', aiUrl: 'http://localhost:11434', aiKey: '', claudeKey: '', aiConsent: false, aiModel: 'gemini-3.8-flash', libOn: true, aiCtx: 32768, aiMinutes: 10, aiFocus: true, aiDraftModel: '', aiDraftCtx: 32768, aiCriticModel: '', aiEmbedModel: 'gemini-embedding-001',
  aiRpm: 5, aiRpd: 20, aiTpm: 250000, aiTranche: 2,
};
// Standard minimum annual payment rates for account-based pensions (SIS Regs Sch 7)
const MIN_DRAWDOWN = [[65, 4], [75, 5], [80, 6], [85, 7], [90, 9], [95, 11], [Infinity, 14]];

function fyInfo(d = new Date()) {
  const start = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
  return { start, end: start + 1, key: `${start}-${String(start + 1).slice(-2)}`, label: `FY${start}/${start + 1}` };
}
function builtinRates(fy) {
  if (BUILTIN_RATES[fy.key]) return { ...BUILTIN_RATES[fy.key], known: true, keyUsed: fy.key };
  const k = Object.keys(BUILTIN_RATES).sort().pop();
  return { ...BUILTIN_RATES[k], known: false, keyUsed: k };
}
function parseAtoCaps(text, fy) {
  const y = fy.start, yy = String(fy.end).slice(-2), dash = '[–—-]';
  const inRange = (v, lo, hi) => v >= lo && v <= hi ? v : null;
  const num = s => parseFloat(s.replace(/,/g, ''));
  let cc = null, ncc = null;
  const ccPats = [
    new RegExp(`From 1 July ${y},? the (?:general )?concessional contributions cap is \\$([\\d,]+)`, 'i'),
    new RegExp(`${y}${dash}${yy}\\s*\\|?\\s*n/a\\s*\\|?\\s*All ages\\s*\\|?\\s*\\$([\\d,]+)`, 'i'),
  ];
  for (const p of ccPats) { const m = p.exec(text); if (m && (cc = inRange(num(m[1]), 20000, 60000))) break; }
  const nIdx = text.search(/non-concessional contributions cap/i);
  const nText = nIdx >= 0 ? text.slice(nIdx) : text;
  const nccPats = [
    new RegExp(`From 1 July ${y},? the non-concessional contributions cap is \\$([\\d,]+)`, 'i'),
    new RegExp(`${y}${dash}${yy}\\s*\\|?\\s*\\$([\\d,]+)`),
  ];
  for (const p of nccPats) { const m = p.exec(nText); if (m && (ncc = inRange(num(m[1]), 80000, 250000))) break; }
  return { cc, ncc };
}

const toNum = s => parseFloat(String(s).replace(/[$,\s]/g, ''));
const fmt$ = n => '$' + Math.round(n).toLocaleString('en-AU');
const fmtN = n => Math.round(n).toLocaleString('en-AU');
const r2 = n => Math.round(n * 100) / 100;
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const caseWord = w => `[${w[0].toUpperCase()}${w[0].toLowerCase()}]${escRe(w.slice(1))}`;
const decimals = n => { const s = String(n); return s.includes('.') ? s.split('.')[1].length : 0; };
const matchCase = (orig, repl) => orig === orig.toUpperCase() && orig.length > 1 ? repl.toUpperCase() : (orig[0] === orig[0].toUpperCase() ? repl[0].toUpperCase() + repl.slice(1) : repl);
function lev(a, b) {
  if (a === b) return 0; const m = a.length, n = b.length; if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}

const NOT_SURNAME_RE = /^(?:allocated|pensions?|accounts?|based|income|incomes|retirement|transition|accumulation|phase|rollover|rollovers|contributions?|benefits?|policy|policies|insurance|balance|balances|payments?|funds?|will|estate|death|plan|plans|annuity|annuities|drawdown|minimum|maximum|withdrawals?|lump|sum|reserve|members?|options?|investments?|only|also|has|is|was|plus|currently|already|then|then|sole|joint|personal|death|tpd|trauma|cover|premium|premiums|salary|sacrifice|super|superannuation|ttr|smsf|nominations?|beneficiary|wrap|strategy|goals?|objectives?)$/i;
const NAME_STOP = new Set(`statement statements advice record records client clients scope section appendix part schedule portfolio portfolios
growth defensive balanced conservative moderate moderately high aggressive model models total asset assets allocation australian international
global equities equity listed unlisted property fixed interest cash insurance beneficiary beneficiaries nomination nominations binding non lapsing
projection projections cashflow flow recommended recommend recommendation recommendations proposed current existing new we our us you your
the this these that those if in as for from with to of on at by and or please note dear regards kind yours sincerely super superannuation
wrap macquarie australiansuper hostplus aware rest unisuper cbus colonial first state netwealth hub bt panorama amp north mlc insignia
vanguard betashares ishares magellan platinum charter hall retirement trust target market determination age fee fees ongoing advice product
disclosure guide financial services pty ltd limited group wealth partners advisory planning planner adviser advisers authorised authorized
representative representatives licensee licence license afsl asic ato corporations act privacy regulatory regulation tax taxation date signed signature
page table figure summary overview executive background objectives objective goals goal strategy strategies risk profile profiles investor
basis reasons conflicts conflict best interests duty warning warnings important information general personal australia sydney melbourne
brisbane perth adelaide hobart darwin canberra queensland victoria tasmania wales south east west zealand united states kingdom january
february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday
death tpd trauma life cover income protection salary sacrifice sg guarantee employer contribution contributions concessional deductible
pension account based transition transfer rollover balance cap caps preservation condition release centrelink medicare division
government federal reserve bank index cpi fund funds option options investment investments managed separately accounts share shares
market markets smsf trustee trustees deed company family discretionary unit estate power attorney enduring executor annual
confidential costs benefits replacement exit review reviewed prepared approved gross net after before taxable opportunities management
fact find about important here there their them they he she his her it its is are was were be been being not no yes all any direct
each every other such only also however therefore dollar dollars per cent percent year years month months week weeks day days word header footer document title`
  .split(/\s+/).filter(Boolean));
const TITLE_RE = /^(?:Mr|Mrs|Ms|Miss|Dr|Mx|Prof|Sir|Dame)\.?$/;
// Common given names: a capitalised pair is only treated as a person if it starts with one of these or has a person cue (Mr, Dear, spouse…)
const GIVEN_NAMES = new Set(`aaron adam adrian aidan alan albert alex alexander alice alison amanda amber amelia amy andrea andrew angela anita ann anna anne annette anthony april arthur ashley audrey barbara barry ben benjamin beth betty beverley bill billy blake bob bonnie brad bradley brandon brenda brendan brett brian bridget brooke bruce bryan caitlin cameron carl carmel carol caroline carolyn catherine charles charlie charlotte cheryl chloe chris christina christine christopher claire colin connor craig cynthia dale damian dan daniel danielle darren dave david dean deborah debra denise dennis derek diana diane donald donna doris dorothy douglas dylan edward eileen elaine eleanor elizabeth ella ellen emily emma eric erin ethan evelyn fiona frances frank fred gail gary gavin geoff geoffrey george georgia gerald glen glenda glenn gloria gordon grace graham grant greg gregory hannah harold harry harvey hayden heather helen henry holly howard hugh ian isabella isaac jack jackson jacob jacqueline jake james jamie jan jane janet janice jarrod jason jean jeff jeffrey jennifer jenny jeremy jessica jill jim joan joanne joe joel john jonathan jordan joseph josh joshua joy joyce judith judy julia julie justin karen kate katherine kathleen kathryn kathy katie kayla keith kelly ken kenneth kerry kevin kim kimberley kirsty kristy kylie lachlan laura lauren lawrence leanne lee leigh leonard leslie liam lily linda lindsay lisa lois lorraine louise lucas lucy luke lynette lynn madison maria marie marilyn mark martin mary matilda matt matthew maureen megan melanie melissa michael michelle mick mitchell monica natalie nathan neil nicholas nicole noah norma norman oliver olivia pamela patricia patrick paul pauline peter phillip philip rachel ralph raymond rebecca renee rhonda richard rob robert robyn rodney roger ronald rose ross russell ruth ryan sally samantha samuel sandra sara sarah scott sean shane shannon sharon shaun sheila shirley simon sophia sophie stacey stephanie stephen steve steven stuart susan suzanne tamara tanya teresa terry thomas tim timothy tina todd tom tony tracey travis trevor troy valerie vanessa victoria vincent virginia walter warren wayne wendy william zach zoe
anh arjun chen deepak ganesh hao harish hung kumar lakshmi li ling mei mohammed muhammad nguyen priya raj rajesh ravi sanjay sunita wei xin yan ying`.split(/\s+/).filter(Boolean));
const ORG_AFTER_RE = /^[ \t]+(?:Fund|Funds|Trust|Portfolio|Capital|Investments?|Asset|Assets|Management|Partners|Group|Ltd|Limited|Pty|Wealth|Securities|Advisers?|Advisory|Super|Option|Index|ETF|Global|Australia|Australian|Equity|Equities|Income|Bond|Bonds|Property|Infrastructure|Opportunities|Absolute|Return|Growth|Balanced|Road|Rd|Street|St|Avenue|Ave|Drive|Dr|Lane|Place|Court|Parade)\b/;
const PERSON_CUE_RE = /(?:\b(?:Mr|Mrs|Ms|Miss|Dr|Mx|Dear|spouse|partner|wife|husband|son|daughter|child|beneficiary|beneficiaries|client|clients|nominated|named)\.?[ \t,:]*)$/i;
// Context cues for people who belong to the practice (adviser, paraplanner, staff, licensee)
const PRACTICE_CUE_RE = /\b(?:financial (?:adviser|advisor|planner)|senior (?:financial )?adviser|adviser|advisor|planner|paraplanner|(?:corporate )?authori[sz]ed representative|AR (?:no\.?|number)|AR|AFSL|AFS licen[cs]ee|licensee|director|principal|managing director|client services|practice manager|phone|ph|mobile|mob|tel|email|ABN)\b|@|www\.|\bPty\.? Ltd\b|\bLimited\b|\b[EeTtMmPp]:[ \t]*[\d(+]/;
const ORG_LINE_RE = /\b(?:wealth|financial|planning|advisory|advisers|partners|group|capital|consulting|services|private|super)\b/i;
const CLIENT_CUE_RE = /\b(?:prepared (?:specifically )?for|statement of advice for|record of advice for|clients?|dear|attention|attn)\b[^\n]{0,15}$/i;
const SIGNOFF_RE = /^(?:yours (?:sincerely|faithfully|truly)|kind regards|regards|warm regards|best regards|many thanks|thank you)[,.!]?$/i;
const MAIN_HEAD_RE = /scope of (?:the |this |our )?advice|summary of (?:our )?(?:advice|recommendations)|executive summary|our recommendations|introduction|about this (?:document|advice)|table of contents|^contents$|^section 1\b|^1\.?\s+[A-Z]|your (?:current )?(?:situation|circumstances)|personal details/i;
// Standard sections where style checks (long or repeated sentences) are relaxed
const BOILER_RE = /important information|disclaimer|general advice warning|financial services guide|\bFSG\b|privacy|glossary|definitions|appendi|terms and conditions|complaints|acknowledg|authority to proceed|consent|declaration|warnings?$/i;
const NEGATION_RE = /\b(?:not|no|never|nor|without|isn't|aren't|wasn't|cannot|can't|neither|none|nothing)\b[^.!?\n]*$/i;
function looksLikePerson(n, line) {
  const w = n.name.split(' ');
  if (w.length > 3 || ADDRESS_RE.test(n.name) || /\b(?:Rd|St|Ave|Dr|Hwy|Pde|Tce|Cres|Ct|Pl)$/.test(n.name)) return false;
  if (ORG_AFTER_RE.test(line.slice(n.end, n.end + 30)) || /\d[ \t]*$/.test(line.slice(0, n.col))) return false;
  // "Client Service Agreement", "Foster Family Super Fund": a run holding a document, product or organisation noun is not a person
  if (w.some(x => ORG_NOUNS.has(x.toLowerCase()))) return false;
  if (GIVEN_NAMES.has(w[0].toLowerCase())) return true;
  // without a known given name, a cue word alone ("client", "partner") is accepted only when the run looks like a personal name (two or three plain words, none a common noun)
  return PERSON_CUE_RE.test(line.slice(Math.max(0, n.col - 30), n.col)) && w.length >= 2 && !w.some(x => COMMON_WORDS.has(x.toLowerCase()));
}
const ORG_NOUNS = new Set(`agreement agreements fund funds account accounts policy policies trust trusts statement statements bond bonds loan loans property properties service services
plan plans pension pensions portfolio portfolios insurance cover protection advice fee fees report reports summary strategy strategies investment investments adviser advisers licensee
scheme schemes trustee trustees company companies pty ltd limited bank cma group financial wealth capital management managed income growth balanced conservative equity equities
shares cash retirement lifetime platform wrap allocation asset assets liability liabilities estate death benefit benefits nomination nominations deed deeds document documents checklist
table section appendix request quote quotes commission commissions premium premiums contribution contributions rollover rollovers offset mortgage super superannuation smsf lrba
childbuilder encompass protection accelerated flexible lifeplan elevate everyday essentials choice select priority accumulation`.split(/\s+/));
const COMMON_WORDS = new Set(`agreement service client clients review reviews meeting meetings note notes date dates time annual monthly ongoing initial final draft summary advice cover
life total permanent disability trauma critical illness income protection waiting period benefit term level stepped premium premiums standard plus basic`.split(/\s+/));
const clientFLSet = parts => new Set(parts.map(x => x.toLowerCase()));
