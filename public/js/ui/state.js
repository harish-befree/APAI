/* APAI | js/ui/state.js
 * Owns: UI state, settings storage and shared UI helpers.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ================================== UI ================================== */
const SAMPLE_SOA = `STATEMENT OF ADVICE (SOA) - CONFIDENTIAL
Client: Robert Taylor
Adviser: Sarah Nguyen, Authorised Representative of Example Wealth Pty Ltd (Australian Financial Services License 482910)
Date of advice: 15 September 2026

SECTION 1: SCOPE OF ADVICE
Superannuation rollover from AustralianSuper to Macquarie Wrap, contribution strategy and retirement projections.
Client assessed as Balanced risk profile (50% Growth / 50% Defensive). Target retirement age: 70 years.
Spouse Karen Taylor is financially dependent.

SECTION 2: BASIS OF ADVICE
Our recommendations are based on the information you provided in the fact find. If this information is incomplete or inaccurate, this advice may not be appropriate for you.
We have acted in your best interests in accordance with s961B of the Corporations Act.
Statement of Advice - Robert Taylor - Page 1 of 3

SECTION 3: PORTFOLIO ALLOCATION
We recommend transferring $540,000 to the High Growth Model Portfolio (82% Growth / 18% Defensive).
Proposed portfolio (Macquarie Wrap)
Investment\tAmount\tAllocation\tGrowth assets
Vanguard Australian Shares Index Fund\t$189,000\t35%\t100%
iShares International Equity Index Fund\t$189,000\t35%\t100%
Charter Hall Direct Property Fund\t$64,800\t12%\t100%
Macquarie Income Opportunities Fund\t$54,000\t10%\t0%
Macquarie Cash Management Account\t$43,200\t10%\t0%
Total\t$540,000\t102%

SECTION 4: PRODUCT REPLACEMENT
Costs and benefits of the rollover: no exit fees apply. Existing insurance cover in AustralianSuper will cease on rollover and is replaced within Macquarie Wrap before the transfer.

SECTION 5: INSURANCE & BENEFICIARY NOMINATIONS
We recommend David Miller maintain existing death cover with spouse Karen as nominated beneficiary.
Statement of Advice - David Miller - Page 2 of 3

SECTION 6: PROJECTIONS & CASHFLOW
Annual salary: $145,000
Recommended cashflow model assumes retirement at age 67.
Recommended annual salary sacrifice: $18,500 + SG of $16,675 = $35,175 total concessional contributions.
This strategy is a efficient way to recieve tax savings and the the client should review it annually.

SECTION 8: FEES
Ongoing advice fee: $4,050 p.a. (0.75% of $540,000).

SECTION 9: CONFLICTS OF INTEREST
Example Wealth receives no commissions from the recommended products and has no associations or relationships with the product issuers.

APPENDIX B: FEE SUMMARY
Ongoing advice fee of $3,500 p.a. applies from the first anniversary.
Statement of Advice - Robert Taylor - Page 3 of 3`;

const ATO_PAGES = [
  'https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/contributions-caps',
  'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/concessional-contributions-cap',
  'https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/non-concessional-contributions-cap',
];
const RELAYS = [
  ...((window.APAI_CONFIG && window.APAI_CONFIG.server) ? [{ name: 'local server', wrap: u => '/api/fetch?url=' + encodeURIComponent(u) }] : []),
  { name: 'direct', wrap: u => u },
  { name: 'allorigins.win', wrap: u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u) },
  { name: 'corsproxy.io', wrap: u => 'https://corsproxy.io/?url=' + encodeURIComponent(u) },
  { name: 'codetabs.com', wrap: u => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u) },
];
// Spelling: Typo.js (Hunspell-compatible) with an Australian English dictionary, downloaded once and run in a background worker
const TYPO_URLS = ['https://cdn.jsdelivr.net/npm/typo-js@1.2.4/typo.js', 'https://cdn.jsdelivr.net/npm/typo-js@1.2.3/typo.js', 'https://cdn.jsdelivr.net/gh/cfinke/Typo.js@master/typo/typo.js'];
const DICTS = [
  { name: 'Australian English dictionary', aff: 'https://cdn.jsdelivr.net/npm/dictionary-en-au@2/index.aff', dic: 'https://cdn.jsdelivr.net/npm/dictionary-en-au@2/index.dic' },
  { name: 'Australian English dictionary', aff: 'https://cdn.jsdelivr.net/npm/dictionary-en-au@3/index.aff', dic: 'https://cdn.jsdelivr.net/npm/dictionary-en-au@3/index.dic' },
  { name: 'British English dictionary', aff: 'https://cdn.jsdelivr.net/npm/dictionary-en-gb@2/index.aff', dic: 'https://cdn.jsdelivr.net/npm/dictionary-en-gb@2/index.dic' },
  { name: 'English dictionary', aff: 'https://cdn.jsdelivr.net/npm/typo-js@1.2.4/dictionaries/en_US/en_US.aff', dic: 'https://cdn.jsdelivr.net/npm/typo-js@1.2.4/dictionaries/en_US/en_US.dic' },
];

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/\u2028/g, ' ').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function dotRing() { let s = ''; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 - Math.PI / 2; s += `<circle cx="${(15 + Math.cos(a) * 11).toFixed(2)}" cy="${(15 + Math.sin(a) * 11).toFixed(2)}" r="${(0.8 + 1.8 * i / 7).toFixed(2)}" fill="currentColor" fill-opacity="${(0.3 + 0.7 * i / 7).toFixed(2)}"/>`; } return `<svg class="rr-ring" viewBox="0 0 30 30" aria-hidden="true"><g>${s}</g></svg>`; }
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const CLAUDE_MODELS = { fast: 'claude-haiku-5-5', reason: 'claude-opus-5-5', all: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2'] };   // v98: Provider B is Claude; fast model for extraction and checks, strongest for strategy review, drafting and the critic
function loadSettings() {
  const s = store.get('apa:settings');
  // One-time move to the 15% allowed variance: earlier versions saved 5% as the default
  if (s && !s.longV2) { if (s.longSentence === undefined || +s.longSentence === 45) s.longSentence = 55; s.longV2 = true; store.set('apa:settings', s); }
  if (s && !s.riskTolV2) { if (s.riskTol === undefined || +s.riskTol === 5) s.riskTol = 15; s.riskTolV2 = true; store.set('apa:settings', s); }
  if (s && s.licensee && s.licensee.rates) for (const [k, v] of Object.entries(s.licensee.rates)) BUILTIN_RATES[k] = { ...(BUILTIN_RATES[k] || {}), ...v };
  if (s && !s.geminiV1) { // v64: local AI servers were removed; only external AI providers remain
    s.aiProvider = 'off'; delete s.aiUrl; s.aiConsent = false;
    ['aiModel', 'aiDraftModel', 'aiCriticModel'].forEach(k => { if (!/^gemini/i.test(s[k] || '')) s[k] = k === 'aiModel' ? 'gemini-3.8-flash' : ''; });
    s.aiEmbedModel = 'gemini-embedding-001'; if ((+s.aiCtx || 0) < 32768) s.aiCtx = 32768; if ((+s.aiDraftCtx || 0) < 32768) s.aiDraftCtx = 32768; s.geminiV1 = true; store.set('apa:settings', s);
  }
  if (s && !s.qwenV1) { // v92: Llama 3.1 8B replaced by Qwen3 4B as the local default
    ['aiModel', 'aiDraftModel', 'aiCriticModel'].forEach(k => { if (/^llama3/i.test(s[k] || '')) s[k] = 'qwen3:4b'; });
    s.qwenV1 = true; store.set('apa:settings', s);
  }
  if (s && !s.geminiV2) { // v67: older 2.5 models are retired for new keys
    ['aiModel', 'aiDraftModel', 'aiCriticModel'].forEach(k => { if (/gemini-2\./i.test(s[k] || '')) s[k] = k === 'aiModel' ? 'gemini-3.8-flash' : ''; });
    s.geminiV2 = true; store.set('apa:settings', s);
  }
  if (s && !s.claudeV1) { // v98: Provider B changed from the old provider to Claude; the old key and model are dropped and the data-sharing confirmation must be given again
    if (s.aiProvider === 'grok') { s.aiProvider = 'claude'; s.aiConsent = false; }
    ['aiModel', 'aiDraftModel', 'aiCriticModel'].forEach(k => { if (/^grok/i.test(s[k] || '')) s[k] = k === 'aiModel' ? (s.aiProvider === 'claude' ? CLAUDE_MODELS.fast : 'gemini-3.8-flash') : ''; });
    delete s.grokKey; s.claudeV1 = true; store.set('apa:settings', s);
  }
  return s ? { ...DEFAULT_SETTINGS, ...s, profiles: { ...DEFAULT_SETTINGS.profiles, ...(s.profiles || {}) } } : structuredClone(DEFAULT_SETTINGS);
}
const state = { origText: SAMPLE_SOA, insertLog: [], fixNotes: [], settings: loadSettings(), base: null, text: SAMPLE_SOA, meta: null, docName: null, A: null, R: null, reA: null, remediated: false, filter: 'ALL', group: 'ALL', pendingDoc: null, soaData: null, soaDataStatus: '', soaCrossChecks: [], soaAiProgress: null, showAll: {} };
