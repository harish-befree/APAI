/* APAI | js/engine/language.js
 * Owns: Language resources and the page map.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Language resources ---------- */
const COMMON_MISSPELL = Object.fromEntries(`recieve:receive reciept:receipt seperate:separate seperately:separately definately:definitely occured:occurred occurence:occurrence
accomodate:accommodate accomodation:accommodation acheive:achieve acheived:achieved beleive:believe benifit:benefit benifits:benefits benificiary:beneficiary
beneficary:beneficiary beneficairy:beneficiary benefical:beneficial calender:calendar commited:committed comission:commission comissions:commissions
existance:existence finacial:financial fincancial:financial finanical:financial goverment:government garantee:guarantee guarentee:guarantee immediatly:immediately
independant:independent liase:liaise maintainance:maintenance maintenence:maintenance neccessary:necessary necesary:necessary occassion:occasion persue:pursue
posession:possession prefered:preferred priviledge:privilege recomend:recommend recomended:recommended reccomend:recommend reccommend:recommend recommand:recommend
recomendation:recommendation reccomendation:recommendation refered:referred relevent:relevant retirment:retirement sucess:success superanuation:superannuation
superannutation:superannuation supperannuation:superannuation untill:until wich:which withdrawl:withdrawal withdrawel:withdrawal anual:annual annualy:annually
contibution:contribution contrubution:contribution concesional:concessional portfollio:portfolio porfolio:portfolio investmnet:investment invesment:investment
allocaton:allocation transfered:transferred strategey:strategy stratergy:strategy taht:that teh:the adn:and thier:their wiht:with becuase:because beacuse:because
alot:a lot aquire:acquire arguement:argument begining:beginning buisness:business catagory:category concensus:consensus dissapoint:disappoint enviroment:environment
foward:forward freind:friend grammer:grammar happend:happened knowlege:knowledge lenght:length managment:management noticable:noticeable occuring:occurring
paralell:parallel percieve:perceive publically:publicly questionaire:questionnaire recurrance:recurrence reffered:referred remeber:remember succesful:successful
suprise:surprise tendancy:tendency threshhold:threshold truely:truly usualy:usually vaccum:vacuum writting:writing adviced:advised advisory's:advisory`
  .split(/\s+/).filter(Boolean).map(p => p.split(':')));
const US_AU = { organization: 'organisation', organizations: 'organisations', color: 'colour', colors: 'colours', favor: 'favour', favorable: 'favourable', favorite: 'favourite',
  behavior: 'behaviour', behaviors: 'behaviours', center: 'centre', centers: 'centres', fulfill: 'fulfil', fulfillment: 'fulfilment', enroll: 'enrol', enrollment: 'enrolment',
  labor: 'labour', honor: 'honour', catalog: 'catalogue', defense: 'defence', offense: 'offence', advisor: 'adviser', advisors: 'advisers', judgement: null,
  analyze: 'analyse', analyzed: 'analysed', analyzing: 'analysing', paralyze: 'paralyse', counseling: 'counselling', traveling: 'travelling', modeling: 'modelling', modeled: 'modelled',
  canceled: 'cancelled', canceling: 'cancelling', labeled: 'labelled', aging: 'ageing', mold: 'mould', plow: 'plough', gray: 'grey', jewelry: 'jewellery', check: null };
const IZE_EXCEPT = new Set(['size', 'sizes', 'sized', 'sizing', 'seize', 'seized', 'seizes', 'seizing', 'prize', 'prizes', 'prized', 'capsize', 'maize', 'baize', 'citizen', 'citizens']);
function auSpelling(lw) {
  if (US_AU[lw]) return US_AU[lw];
  const m = /^([a-z]{3,})iz(e|ed|es|ing|ation|ations|er|ers)$/.exec(lw);
  if (m && !IZE_EXCEPT.has(lw)) return m[1] + 'is' + m[2];
  return null;
}
const URL_RE = /(?:https?:\/\/|www\.)[^\s)\]]+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|gov|edu|asn|id|info|co|io)(?:\.(?:au|nz|uk))?\b(?:\/[^\s)\]]*)?|\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/gi;
const DOMAIN_WORDS = new Set(`depreciable depreciating amortisable amortised assessable deductible deductibles indexable commutable commutation commuted concessionally
non-concessional preserved unpreserved unrestricted restricted reversion contributory contributions contributor recontribution recontributions withdrawable rolloverable lrba lrbas
bare bareholding custodian offset offsets refinance refinanced refinancing negatively positively geared gearing franking imputation grossed deeming deemed deductibility
audiologist audiologists conveyancer conveyancing valuer valuers quantity surveyor surveyors depreciator depreciators strata actuarial actuary
superannuation super concessional preservation paraplanner paraplanners rollover rollovers drawdown drawdowns rebalance rebalancing rebalanced
centrelink annuitant reversionary tpd smsf smsfs etf etfs mer icr franking franked geared gearing deductibility downsizer reinvestment indexation indexed decumulation
accumulation beneficiaries nominee nominees lapsing cashflow cashflows sg fy pa ato asic afsl acn abn tfn sis itaa gst rg soa soas roa roas fsg pds tmd ongoing licensee
licensees mda mdas platform platforms wrap nominations reweight reweighting insurer insurers underwritten underwriting premiums unitised unitized retiree retirees
salary sacrificed sacrificing concessionally tbc ttr abp abps aud centrelink's hostplus australiansuper netwealth macquarie vanguard ishares betashares cbus unisuper
aware insignia colonial mlc bt amp hub24 praemium asgard lifecycle mysuper glidepath fintech robo s961b s961g s961h s947b s947c s947d div subdiv reg regs ncc cc ccs
payg annum rata adhoc hoc bona fide quo versa alia circa per se ipso facto pari passu inter vivos timeframe timeframes financials scalable customisable
redemption redemptions onboarding offboarding outperform outperformed outperforming outperformance underperform underperformed underperforming underperformance
overweight underweight illiquid illiquidity liquidity volatility reinvest reinvested reinvesting deleveraging leveraged benchmarked benchmarking tranche tranches
subaccount subaccounts portfolio's grandfathered grandfathering unrealised realised preservable unpreserved lumpsum email emails online website webpage
standalone workflow timeframe's shortlisted shortlist`.split(/\s+/).filter(Boolean));
const ABBREV_BEFORE_DOT = /\b(?:e\.g|i\.e|p\.a|etc|vs|approx|incl|no|cf|s|ss|reg|regs|pty|ltd|mr|mrs|ms|dr|st|est|min|max|avg|sch|div|subdiv|para|pp|p|vol|ch|art|cl)\.$/i;

// acronyms always read letter by letter (an SMSF, an SOA, a PDS, an ABN): everything else (TTR, NCC, BDBN) may be read as letters or as the words they stand for, so only consistency is checked
const FIXED_ARTICLE = new Set(['SMSF', 'SOA', 'ROA', 'PDS', 'FSG', 'ABN', 'ACN', 'TFN', 'ATO', 'ASIC', 'AFSL', 'ETF', 'MER', 'ICR', 'ABP', 'SG', 'TPD', 'CGT', 'GST', 'FBT', 'AML', 'APRA', 'SIS', 'RG', 'AR', 'FDS', 'LRBA']);
function needsAn(w) {
  if (/^[A-Z][A-Z0-9]{1,5}s?$/.test(w)) return /^[AEFHILMNORSX]/.test(w);
  const lw = w.toLowerCase();
  if (/^(?:hour|honest|honou?r|heir)/.test(lw)) return true;
  if (/^un(?:in|im)/.test(lw)) return true;                     // "an uninvested", "an unintended": the "un" is said "uh"
  if (/^(?:uni(?!n)|use|usu|uti|ura|ure|euro|eu|one|once|ubiq|u[bcfhjkqrstn][aeiou])/.test(lw)) return false;
  return /^[aeiou]/.test(lw);
}

/* ---------- Page map ---------- */
const PAGE_MARK_RE = /^\s*(?:.{0,100}?\bpage\s+(\d{1,4})(?:\s*(?:of|\/)\s*\d{1,4})?|(\d{1,4})\s*(?:of|\/)\s*\d{1,4}|[-–]\s*(\d{1,4})\s*[-–])\s*$/i;
function buildPageMap(lines, meta) {
  if (meta && Array.isArray(meta.pageOfLine) && meta.pageOfLine.length === lines.length) return { pages: meta.pageOfLine, source: meta.pageSource, markers: new Set() };
  const marks = [];
  lines.forEach((l, i) => { if (l.length <= 140) { const m = PAGE_MARK_RE.exec(l); if (m) marks.push({ i, n: +(m[1] || m[2] || m[3]) }); } });
  if (marks.length) {
    const pages = new Array(lines.length).fill(null);
    if (marks[0].i < 3) {
      let cur = null, mi = 0;
      for (let i = 0; i < lines.length; i++) { if (mi < marks.length && marks[mi].i === i) { cur = marks[mi].n; mi++; } pages[i] = cur; }
    } else {
      let s = 0;
      for (const m of marks) { for (let i = s; i <= m.i; i++) pages[i] = m.n; s = m.i + 1; }
      for (let i = s; i < lines.length; i++) pages[i] = marks[marks.length - 1].n + 1;
    }
    return { pages, source: '"Page X of Y" footer lines in the text', markers: new Set(marks.map(m => m.i)) };
  }
  if (lines.some(l => l.includes('\f'))) {
    let p = 1; const pages = lines.map(l => { const v = p; p += (l.match(/\f/g) || []).length; return v; });
    return { pages, source: 'page-break characters in the text', markers: new Set() };
  }
  return { pages: null, source: null, markers: new Set() };
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
function parseDateAt(s) {
  let m = /\b(\d{1,2})(?:st|nd|rd|th)?[ \t]+(January|February|March|April|May|June|July|August|September|October|November|December)[ \t,]+(\d{4})\b/i.exec(s);
  if (m) return { d: +m[1], mo: MONTHS.indexOf(m[2].toLowerCase()) + 1, y: +m[3], raw: m[0], index: m.index };
  m = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/.exec(s);
  if (m) return { d: +m[1], mo: +m[2], y: +m[3], raw: m[0], index: m.index };
  return null;
}
const validDate = x => x.mo >= 1 && x.mo <= 12 && x.d >= 1 && x.d <= new Date(x.y, x.mo, 0).getDate();
const ageAt = (dob, on) => on.getFullYear() - dob.y - ((on.getMonth() + 1 < dob.mo || (on.getMonth() + 1 === dob.mo && on.getDate() < dob.d)) ? 1 : 0);
