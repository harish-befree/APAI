/* APAI | js/ai/review.js
 * Owns: Strategy suitability review and the cognitive layer (planner / executor / critic).
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Step 3: strategy suitability review with the External AI ---------- */
const STRAT = { results: {}, chats: {}, busy: false, status: '' };
const BID_STEPS = [
  ['a', "s961B(2)(a): identified the client's objectives, financial situation and needs disclosed through instructions"],
  ['b', 's961B(2)(b): identified the subject matter of the advice and the relevant circumstances'],
  ['c', 's961B(2)(c): made reasonable inquiries where information was incomplete or inaccurate'],
  ['e', 's961B(2)(e): investigated and assessed products that could meet the objectives (if a product is recommended)'],
  ['f', "s961B(2)(f): based all judgements on the client's relevant circumstances"],
  ['g', 's961B(2)(g): took any other step reasonably needed in the best interests of the client'],
];
const STRAT_SYSTEM = `You are a senior Australian financial advice compliance reviewer. You assess EACH recommended strategy listed under STRATEGIES (from one Statement of Advice) against:
the best interests duty (Corporations Act s961B and its safe harbour steps), appropriate advice (s961G), conflicts priority (s961J), the SOA content rules (s947B/s947C, RG 175) and, for replacements, s947D.
Use only the CLIENT FACTS, each strategy's SOA SECTION, CURRENT RATES and REFERENCE PASSAGES given. These are more up to date than your training. Never invent client facts or figures. If information needed for a judgement is missing, say "insufficient information" for that point.
Think about this client specifically: age and preservation, cash flow, contribution caps and tax, insurance that may be lost, debt, dependants, time horizon, risk profile, fees versus benefit, and whether a simpler or cheaper option would meet the goal.
"advantages", "disadvantages" and "costs" should include points the SOA states and points it leaves out; mark omitted ones by starting them with "Not in SOA:".
Be concise: at most 6 working steps per strategy, each under 30 words; at most 4 items per list, each under 20 words.
Reason step by step BEFORE you decide. Reply with JSON only, one object per strategy in the same order, with "working" FIRST so the reasoning comes before the verdict; each fact or rule step must carry a "quote" copied word for word from the material:
{"strategies":[{"id":"S1","working":[{"n":1,"kind":"fact|rule|calculation|inference","text":"","quote":""}],"verdict":"appropriate|questionable|not_appropriate|insufficient_information","reasoning":"under 80 words","linkedGoals":[""],"advantages":[""],"disadvantages":[""],"costs":[""],
"alternativesConsidered":"yes|no|partly","betterAlternatives":[""],"safeHarbour":{"a":"met|partly|not met|unclear","b":"","c":"","e":"","f":"","g":""},
"soaGaps":[""],"questionsForAdviser":[""],"confidence":"high|medium|low"}]}`;
const STRAT_CHAT_SYSTEM = `You are a senior Australian financial advice compliance reviewer discussing one strategy from a Statement of Advice with a paraplanner.
Use only the information provided (client facts, SOA section, current rates, reference passages and your earlier assessment). Say so if the information is not there. Cite reference passages like [R1].
Use Australian English, be specific to this client, and keep answers under 150 words. Reply with JSON only: {"answer":"..."}`;
function clientFactsText() {
  const F = state.F;
  return F ? `CLIENT SUMMARY: ${F.summary}\nCLIENT FACTS:\n${F.fields.map(f => `- ${f.label}${f.person ? ` (${f.person})` : ''}: ${f.display}`).join('\n')}\nGOALS:\n${F.objectives.map(o => `- ${o.text}`).join('\n') || '- none recorded'}\nADVICE REQUESTED: ${F.areas.map(a => a.area).join(', ') || 'not recorded'}\nADVISER INSTRUCTIONS: ${Object.values(F.amounts).map(a => `${a.label} ${fmt$(a.value)}`).join(', ') || 'none'}`
    : 'CLIENT FACTS: no source documents were uploaded. Use only what the SOA says about the client.';
}
const feesText = () => state.A.fees.map(f => fmt$(f.value) + ' p.a.').join(', ');
function stratDossier(sg) {
  const wctx = writeOpts().ctx, ref = libBlock(`${sg.text} ${sg.areas.join(' ')}`, aiBudget(wctx).ref);
  const ev = Object.entries(sg.evidence).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${v ? 'found' : 'not found'}`).join(', ');
  return { text: `${ratesBlock()}\n\n${clientFactsText()}\n\nSOA ONGOING FEES QUOTED: ${feesText() || 'none found'}\n\n${ref.text ? ref.text + '\n\n' : ''}STRATEGY ${sg.id} (${sg.areas.join(', ') || 'general'}): ${sg.text}\n\nSOA SECTION CONTAINING IT:\n${sg.section.slice(0, aiBudget(wctx).section)}\n\nAUTOMATED CHECK OF THE SOA SECTION: ${ev}`, refs: ref.used };
}
// One tranche of strategies shares a single copy of the rates, client facts and fees, so each request carries the
// shared material once and only the strategy-specific text per strategy. Fewer, slightly larger requests.
function trancheMaterial(sgs) {
  const wctx = writeOpts().ctx, B = aiBudget(wctx), perRef = Math.max(600, Math.floor(B.ref / Math.max(1, sgs.length)));
  const parts = sgs.map((sg, i) => {
    const ref = libBlock(`${sg.text} ${sg.areas.join(' ')}`, perRef);
    const ev = Object.entries(sg.evidence).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${v ? 'found' : 'not found'}`).join(', ');
    const sid = `S${i + 1}`;
    return { sg, sid, refs: ref.used, text: `STRATEGY ${sid} (${sg.areas.join(', ') || 'general'}): ${sg.text}\nSOA SECTION FOR ${sid}:\n${sg.section.slice(0, B.section)}\nAUTOMATED CHECK OF THE SECTION: ${ev}${ref.text ? `\nREFERENCE PASSAGES FOR ${sid}:\n${ref.text}` : ''}` };
  });
  return { shared: `${ratesBlock()}\n\n${clientFactsText()}\n\nSOA ONGOING FEES QUOTED: ${feesText() || 'none found'}`, parts };
}
const trancheSize = () => claudeOn() ? 4 : Math.min(4, Math.max(1, +state.settings.aiTranche || 2));
const tranchesOf = list => { const T = trancheSize(), out = []; for (let i = 0; i < list.length; i += T) out.push(list.slice(i, i + T)); return out; };
const idOf = x => String(x && x.id || '').trim().toUpperCase();
async function stratReviewAll() {
  if (AI.task === 'strat' || AI.task === 'chat') { aiStop(); return; }
  if (AI.task) return;
  if (!geminiReady()) { fillSettings(); setDlg.showModal(); $('#aiProvider').focus(); return; }
  const list = state.A.strategies.filter(sg => !STRAT.results[sg.key]);
  if (!list.length) { STRAT.status = state.A.strategies.length ? 'All strategies have been reviewed.' : 'No recommendations were found in this SOA.'; render(); return; }
  const signal = aiBegin('strat'); STRAT.busy = true; let done = 0, k = 0;
  const tranches = tranchesOf(list);
  try {
    for (const tr of tranches) {
      ++k;
      if (govLeft() < 1) throw govQuotaError(`today's request allowance is used up; ${govResetText()}`);
      STRAT.status = ' ';
      setProg('strat', { label: `Reviewing tranche ${k} of ${tranches.length} (${tr.map(x => x.id).join(', ')}). Strategy`, done, total: list.length, phase: null }); render();
      await memWarm(tr.map(sg => `${sg.text} ${sg.areas.join(' ')}`));
      const M = trancheMaterial(tr);
      const out = await aiComplete(STRAT_SYSTEM, `${M.shared}\n\nSTRATEGIES:\n${M.parts.map(p => p.text).join('\n\n')}`, { signal, ...writeOpts() });
      const j = jsonObj(out) || {};
      const arr = Array.isArray(j.strategies) ? j.strategies : (j.verdict ? [{ ...j, id: 'S1' }] : []);
      M.parts.forEach((p, i) => {
        let r = arr.find(x => idOf(x) === p.sid) || arr[i];
        if (!r || typeof r !== 'object') r = { verdict: 'insufficient_information', reasoning: 'The AI reply could not be read for this strategy.' };
        r = { ...r }; delete r.id;
        r.verdict = String(r.verdict || '').toLowerCase().replace(/[\s-]+/g, '_');
        r.working = verifyWorking(r.working, `${M.shared}\n${p.text}`);
        r.refs = p.refs.map(x => `${x.docName}${x.heading ? ` – ${x.heading}` : ''}`);
        STRAT.results[p.sg.key] = r;
      });
      done += tr.length;
      runAudit();                                     // show each tranche's assessments as soon as they are ready
    }
    STRAT.status = `${aiLabel()} reviewed ${list.length} strateg${list.length === 1 ? 'y' : 'ies'} in ${tranches.length} request${tranches.length === 1 ? '' : 's'}. Its views are opinions to check, not compliance sign-off.`;
  } catch (err) {
    const total = state.A.strategies.length, dn = state.A.strategies.filter(x => STRAT.results[x.key]).length;
    STRAT.status = `${err.stopped ? 'Stopped' : `Strategy review ${err.quota ? 'paused' : 'stopped'}: ${err.message}`}. ${dn} of ${total} strateg${total === 1 ? 'y' : 'ies'} reviewed so far ${dn === 1 ? 'is' : 'are'} kept; click "Resume review" to continue.`;
  }
  STRAT.busy = false; aiEnd();
  runAudit();
}
async function stratAsk(key, q) {
  const sg = state.A.strategies.find(x => x.key === key); if (!sg || !q.trim() || AI.task) return;
  if (!geminiReady()) { fillSettings(); setDlg.showModal(); return; }
  const chat = STRAT.chats[key] = STRAT.chats[key] || [];
  const signal = aiBegin('chat'); setProg('chat', { label: `Answering your question about ${sg.id}` });
  chat.push({ q, a: null }); STRAT.busy = true; render();
  try {
    await memWarm([`${sg.text} ${sg.areas.join(' ')}`]);
    const d = stratDossier(sg), prior = STRAT.results[key] ? JSON.stringify(STRAT.results[key]) : 'none yet';
    const history = chat.slice(0, -1).map(c => `Paraplanner: ${c.q}\nReviewer: ${c.a}`).join('\n');
    const out = await aiComplete(STRAT_CHAT_SYSTEM, `${d.text}\n\nYOUR EARLIER ASSESSMENT: ${prior}\n\n${history ? 'CONVERSATION SO FAR:\n' + history + '\n\n' : ''}PARAPLANNER'S QUESTION: ${q}`, { signal, ...writeOpts(), onTick: t => { $('#stratStatus').textContent = tickText('External AI answering', t); } });
    let ans = out; try { const a = out.indexOf('{'), b = out.lastIndexOf('}'); ans = JSON.parse(out.slice(a, b + 1)).answer || out; } catch { /* plain text */ }
    chat[chat.length - 1].a = String(ans);
  } catch (err) { chat[chat.length - 1].a = err.stopped ? '(Stopped)' : `Could not answer: ${err.message}.`; }
  STRAT.busy = false; aiEnd(); render();
}
function renderStrategies() {
  const box = $('#stratBody'); if (!box) return;
  const A = state.remediated ? state.reA : state.A, list = A.strategies || [];
  const reviewed = list.filter(sg => STRAT.results[sg.key]).length, allDone = list.length > 0 && reviewed === list.length;
  $('#stratRun').disabled = !list.length || (!!AI.task && !STRAT.busy) || (allDone && !STRAT.busy);
  renderDeepBtn();
  $('#stratRun').textContent = STRAT.busy ? (AI.task === 'chat' ? 'Stop answer' : 'Stop review') : !geminiReady() ? 'Set up External AI review'
    : allDone ? 'All strategies reviewed' : reviewed ? `Resume review (${reviewed} of ${list.length} done)` : 'Review strategies with External AI';
  $('#stratStatus').textContent = STRAT.status || (list.length ? `${list.length} recommended strateg${list.length === 1 ? 'y' : 'ies'} found.${state.F ? '' : ' Upload source documents in step 1 so goals and facts can be linked.'}` : '');
  const flagged = list.filter(sg => STRAT.results[sg.key] && /questionable|not_appropriate|insufficient/.test(STRAT.results[sg.key].verdict)).length;
  const gapsN = (A.findings || []).filter(f => f.rule === 'strat-gaps').length;
  $('#stratNext').innerHTML = STRAT.busy || !list.length ? '' : reviewed ? nextLine(flagged ? `${flagged} strateg${flagged > 1 ? 'ies need' : 'y needs'} adviser follow-up. Draft the supporting wording in Step 4.` : 'the reviewed strategies appear supported. Draft any missing explanations in Step 4.', 'Open drafting assistant', 'draft')
    : gapsN ? nextLine(`${gapsN} recommendation${gapsN > 1 ? 's are' : ' is'} missing explanations. Review them with the External AI, or draft the wording in Step 4.`, 'Open drafting assistant', 'draft') : '';
  if (!list.length) { box.innerHTML = '<p class="note">No recommendations were found. The review looks for sentences such as "We recommend…" or "Recommended…".</p>'; return; }
  const chip = (ok, label) => ok === null ? '' : `<span class="pill ${ok ? 'ai' : 'crit'}" style="margin:0 6px 6px 0">${ok ? '✓' : '✗'} ${esc(label)}</span>`;
  const ul = (title, arr) => arr && arr.length ? `<div><h3>${esc(title)}</h3><ul class="manual">${arr.map(x => `<li>${/^Not in SOA:/i.test(x) ? `<b>Not in SOA:</b>${esc(x.replace(/^Not in SOA:/i, ''))}` : esc(x)}</li>`).join('')}</ul></div>` : '';
  const vClass = v => v === 'appropriate' ? 'ai' : v === 'not_appropriate' ? 'crit' : v === 'questionable' ? 'major' : 'mod';
  const vText = v => ({ appropriate: 'Appears appropriate', questionable: 'Questionable', not_appropriate: 'May not be appropriate', insufficient_information: 'Insufficient information' })[v] || 'Not assessed';
  box.innerHTML = list.map((sg, k) => {
    const r = STRAT.results[sg.key], chat = STRAT.chats[sg.key] || [];
    const pg = sg.loc.page ? `Page ${sg.loc.page}` : sectionShort(sg.loc.text);
    return `<details class="dismissed" style="padding:12px 0"${k < 3 ? ' open' : ''}>
      <summary>${esc(sg.id)} – ${esc(pg)} – ${esc(sg.areas.join(', ') || 'Recommendation')}${r ? ` – <span class="pill ${vClass(r.verdict)}">${esc(vText(r.verdict))}</span>` : ''}</summary>
      <div class="srcgrid" style="margin-top:10px">
        <p class="summary">${esc(sg.text)}</p>
        <div>${chip(sg.evidence.benefits, 'Benefits explained')}${chip(sg.evidence.risks, 'Disadvantages / risks')}${chip(sg.evidence.costs, 'Costs')}${chip(sg.evidence.alternatives, 'Alternatives considered')}${chip(sg.evidence.goals, 'Linked to client goals')}${chip(sg.evidence.replacement, 'Replacement compared')}</div>
        ${sg.goals.length ? `<p class="note">Goals this appears to address: ${esc(sg.goals.join('; '))}</p>` : ''}
        ${r ? `<div><h3>External AI assessment${r.confidence ? ` (confidence: ${esc(r.confidence)})` : ''}</h3><p class="summary">${esc(r.reasoning || '')}</p></div>
          <div class="twocol">${ul('Advantages', r.advantages)}${ul('Disadvantages and risks', r.disadvantages)}${ul('Costs', r.costs)}${ul('Better or cheaper alternatives to consider', r.betterAlternatives)}${ul('Gaps in the SOA', r.soaGaps)}${ul('Questions for the adviser', r.questionsForAdviser)}</div>
          ${r.agent ? agentTrailHtml(sg.key, r.agent) : workingHtml(r.working)}
          ${r.safeHarbour ? `<div><h3>Best interests duty: safe harbour steps</h3><div class="scroll"><table class="facts"><tbody>${BID_STEPS.map(([k2, label]) => `<tr><td>${esc(label)}</td><td><b>${esc((r.safeHarbour[k2] || 'unclear'))}</b></td></tr>`).join('')}
            <tr><td>Alternatives considered in the SOA</td><td><b>${esc(r.alternativesConsidered || 'unclear')}</b></td></tr></tbody></table></div></div>` : ''}
          ${r.refs && r.refs.length ? `<p class="note">Library passages used: ${esc(r.refs.join('; '))}</p>` : ''}` : ''}
        ${chat.length ? `<div><h3>Discussion</h3>${chat.map(c => `<p class="summary"><b>You:</b> ${esc(c.q)}<br><b>Reviewer:</b> ${c.a === null ? 'thinking…' : esc(c.a)}</p>`).join('')}</div>` : ''}
        <div class="actions"><input type="text" data-stratq="${esc(sg.key)}" placeholder="Ask about this strategy, e.g. is salary sacrifice better than a personal deductible contribution here?" style="flex:1;min-width:260px" aria-label="Question about ${esc(sg.id)}">
          <button class="btn" data-stratask="${esc(sg.key)}">Ask</button></div>
      </div></details>`;
  }).join('');
}
$('#stratRun').onclick = stratReviewAll;
$('#stratBody').addEventListener('click', e => {
  const b = e.target.closest('button[data-stratask]'); if (!b) return;
  const inp = [...document.querySelectorAll('input[data-stratq]')].find(x => x.dataset.stratq === b.dataset.stratask);
  if (inp && inp.value.trim()) { const q = inp.value; inp.value = ''; stratAsk(b.dataset.stratask, q); }
});
$('#stratBody').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.dataset.stratq) { const q = e.target.value; e.target.value = ''; stratAsk(e.target.dataset.stratq, q); }
});

/* ---------- Cognitive layer: vector memory, step-by-step reasoning, and a planner / executor / critic review ---------- */
// Everything here calls the external AI provider. Deterministic code (quote matching, arithmetic, figure checks)
// sits between the model's roles, so a finding has to be backed by words that really appear in the material.
const MEM = { vecs: new Map(), qvec: new Map(), cases: [], status: '', busy: false, db: null };
const memModel = () => (state.settings.aiEmbedModel || (state.settings.aiProvider === 'ollama' ? 'nomic-embed-text' : 'gemini-embedding-001')).trim().replace(/^models\//, '');
const memOk = () => (state.settings.aiProvider === 'gemini' && geminiReady()) || (state.settings.aiProvider === 'ollama' && isLocalUrl(state.settings.aiUrl || ''));
const memDb = {
  open() { return new Promise((res, rej) => { if (!self.indexedDB) return rej(new Error('no IndexedDB')); const r = indexedDB.open('apai-memory', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('vec', { keyPath: 'id' }); r.result.createObjectStore('cases', { keyPath: 'id' }); };
    r.onsuccess = () => { MEM.db = r.result; res(); }; r.onerror = () => rej(r.error); }); },
  req(store, mode, fn) { return new Promise((res, rej) => { const r = fn(MEM.db.transaction(store, mode).objectStore(store)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
};
const unit = a => { const v = Float32Array.from(a); let n = 0; for (let i = 0; i < v.length; i++) n += v[i] * v[i]; n = Math.sqrt(n) || 1; for (let i = 0; i < v.length; i++) v[i] /= n; return v; };
const dotv = (a, b) => { let s = 0; const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; };
async function memEmbed(texts, signal, kind) {
  if (!memOk()) throw new Error('vector memory needs External AI Provider A or Local AI (Ollama) set up in Rates & settings');
  if (state.settings.aiProvider === 'ollama') {
    const base = String(state.settings.aiUrl).replace(/\/+$/, ''), m0 = memModel();
    const post = async (path, body) => { const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`the embedding request returned ${r.status}${r.status === 404 ? `. Install the model first: ollama pull ${m0}` : ''}`); return r.json(); };
    const res = [];
    for (let i = 0; i < texts.length; i += 50) { const b = texts.slice(i, i + 50); const j = await post('/api/embed', { model: m0, input: b, keep_alive: '30m' }); if (!Array.isArray(j.embeddings) || j.embeddings.length !== b.length) throw new Error('Ollama returned an unexpected embedding response'); j.embeddings.forEach(e => res.push(unit(e))); }
    return res;
  }
  const m = memModel(), out = [], taskType = kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT';
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100);
    const body = JSON.stringify({ requests: batch.map(t => ({ model: 'models/' + m, content: { parts: [{ text: t }] }, taskType, outputDimensionality: 768 })) });
    let r;
    for (let attempt = 0; ; attempt++) {
      r = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(m)}:batchEmbedContents?key=${encodeURIComponent(geminiKey())}`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body });
      if (r.ok) break;
      if ((r.status === 429 || r.status >= 500) && attempt < 5) { await geminiWait(5000 * 2 ** Math.min(attempt, 3), signal); if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError'); continue; }
      throw new Error(await geminiErr(r));
    }
    const j = await r.json();
    if (!Array.isArray(j.embeddings) || j.embeddings.length !== batch.length) throw new Error('The AI provider returned an unexpected embedding response');
    j.embeddings.forEach(e => out.push(unit(e.values || [])));
  }
  return out;
}
async function memLoad() {
  try {
    await memDb.open();
    for (const r of await memDb.req('vec', 'readonly', s => s.getAll())) MEM.vecs.set(r.id, r);
    MEM.cases = await memDb.req('cases', 'readonly', s => s.getAll());
  } catch { /* memory then lasts only until the page is closed */ }
  renderMem();
}
const memFresh = c => { const r = MEM.vecs.get(c.id); return !!r && r.m === memModel() && r.n === c.text.length; };
async function memBuild() {
  if (MEM.busy) { MEM.stop = true; return; }
  if (AI.task) { MEM.status = 'Another External AI task is running. Wait for it to finish, then build the index.'; renderMem(); return; }
  if (!memOk()) { MEM.status = 'Vector memory needs External AI Provider A (API key and the data-sharing confirmation) or Local AI Ollama with an embedding model (ollama pull nomic-embed-text) set up in Rates & settings.'; renderMem(); return; }
  const todo = LIB.chunks.filter(c => !memFresh(c)); if (!todo.length) { MEM.status = 'The knowledge index is already up to date.'; renderMem(); return; }
  const signal = aiBegin('embed'); MEM.busy = true; MEM.stop = false; const t0 = Date.now(); let done = 0;
  try {
    for (let i = 0; i < todo.length; i += 50) {
      if (MEM.stop) break;
      const batch = todo.slice(i, i + 50);
      const vs = await memEmbed(batch.map(c => `${c.heading ? c.heading + '\n' : ''}${c.text}`.slice(0, 1800)), signal);
      for (let k = 0; k < batch.length; k++) { const rec = { id: batch[k].id, m: memModel(), n: batch[k].text.length, v: vs[k] }; MEM.vecs.set(rec.id, rec); if (MEM.db) { try { await memDb.req('vec', 'readwrite', s => s.put(rec)); } catch { /* keep in memory */ } } }
      done += batch.length;
      MEM.status = `Building the knowledge index: ${Math.floor(100 * done / todo.length)}% (${fmtDur(Date.now() - t0)} elapsed)…`; renderMem();
    }
    MEM.qvec.clear();
    MEM.status = MEM.stop ? 'Stopped. The rest still uses keyword search.' : `Knowledge index built with ${memModel()} in ${fmtDur(Date.now() - t0)}. Searches now combine keywords and meaning.`;
  } catch (err) { MEM.status = err.name === 'AbortError' ? 'Stopped.' : `Indexing stopped: ${err.message}.`; }
  MEM.busy = false; aiEnd(); renderMem();
}
// Search the library by keywords AND meaning. The query vector is fetched ahead of time with memWarm(); without it, keyword search is used.
async function memWarm(queries) {
  if (!memOk() || !MEM.vecs.size) return;
  const need = [...new Set(queries)].filter(q => q && !MEM.qvec.has(q)); if (!need.length) return;
  try { const vs = await memEmbed(need.map(q => q.slice(0, 1800)), undefined, 'query'); need.forEach((q, i) => MEM.qvec.set(q, vs[i])); if (MEM.qvec.size > 200) MEM.qvec.delete(MEM.qvec.keys().next().value); } catch { /* keyword search still works */ }
}
function libSearch(q, k = 5) {
  const bm = libSearchBM25(q, 30), qv = MEM.qvec.get(q);
  if (!qv || !MEM.vecs.size) return bm.slice(0, k);
  const sem = LIB.chunks.filter(memFresh).map(c => ({ c, s: dotv(qv, MEM.vecs.get(c.id).v) })).sort((a, b) => b.s - a.s).slice(0, 30);
  const rank = new Map(), byId = new Map(LIB.chunks.map(c => [c.id, c]));
  bm.forEach((x, i) => rank.set(x.id, (rank.get(x.id) || 0) + 1 / (60 + i)));
  sem.forEach((x, i) => rank.set(x.c.id, (rank.get(x.c.id) || 0) + 1 / (60 + i)));
  return [...rank.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map(([id, sc]) => ({ ...byId.get(id), score: sc }));
}
// Decision memory: what the practice has already ruled on, so the same question is not argued from scratch each time
async function memRecordCase(text, kind, extra = {}) {
  const rec = { id: 'C' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind, text: String(text).slice(0, 600), created: new Date().toISOString(), ...extra };
  MEM.cases.push(rec);
  if (memOk()) { try { rec.v = (await memEmbed([rec.text]))[0]; rec.m = memModel(); } catch { /* keyword recall only */ } }
  if (MEM.db) { try { await memDb.req('cases', 'readwrite', s => s.put(rec)); } catch { /* kept in memory */ } }
  renderMem();
}
async function memRecall(query, k = 3) {
  if (!MEM.cases.length) return [];
  const qt = new Set(libTokens(query)); let qv = null;
  if (memOk() && MEM.cases.some(c => c.v)) { try { qv = (await memEmbed([query.slice(0, 1800)], undefined, 'query'))[0]; } catch { /* keywords only */ } }
  return MEM.cases.map(c => {
    const ct = libTokens(c.text); const hit = ct.filter(w => qt.has(w)).length; const kw = hit / Math.sqrt((ct.length || 1) * (qt.size || 1));
    const sem = qv && c.v && c.m === memModel() ? dotv(qv, c.v) : 0;
    return { c, sc: Math.max(kw * 1.5, sem) };
  }).filter(x => x.sc >= 0.32).sort((a, b) => b.sc - a.sc).slice(0, k).map(x => x.c);
}
function renderMem() {
  const box = $('#memBody'); if (!box) return;
  const total = LIB.chunks.length, fresh = LIB.chunks.filter(memFresh).length, on = memOk();
  box.innerHTML = `<h3 style="font-size:13px;margin:0 0 4px">Vector memory (${state.settings.aiProvider === 'ollama' ? 'Ollama embeddings, on this computer' : 'external AI embeddings'})</h3>
    <p class="note" style="margin:0 0 6px">${on ? `${total && fresh === total ? 'The knowledge index is ready' : `The knowledge index is ${total ? Math.floor(100 * fresh / total) : 0}% built`} (${esc(memModel())}). ${MEM.cases.length} past decision${MEM.cases.length === 1 ? '' : 's'} remembered.` : 'Needs External AI Provider A set up in Rates & settings (Provider B has no embedding service here). Until then APAI uses keyword search only.'} Knowledge text is sent to the external AI provider to be indexed.</p>
    <div class="actions"><button class="btn" id="memBuild"${on ? '' : ' disabled'}>${MEM.busy ? 'Stop indexing' : fresh === total && total ? 'Re-check index' : 'Build knowledge index'}</button>
      <button class="btn utility" id="memClear"${MEM.cases.length ? '' : ' disabled'}>Forget remembered decisions</button></div>
    ${MEM.status ? `<p class="live" style="margin-top:6px">${esc(MEM.status)}</p>` : ''}`;
}
document.addEventListener('click', async e => {
  if (e.target.closest('#memBuild')) memBuild();
  if (e.target.closest('#memClear') && confirm('Forget every remembered adviser decision? Your saved rules in Rates & settings are not affected.')) {
    MEM.cases = []; if (MEM.db) { try { await memDb.req('cases', 'readwrite', s => s.clear()); } catch { /* ignore */ } } renderMem();
  }
});

/* ---- Evidence checks the model cannot talk its way past ---- */
const qNorm = t => String(t || '').toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^a-z0-9$%.,' ]+/g, ' ').replace(/\s+/g, ' ').trim();
function quoteOk(q, hay) {
  const n = qNorm(q); if (n.length < 12) return false;
  const h = qNorm(hay); if (h.includes(n)) return true;
  const w = n.split(' '); if (w.length < 5) return false;
  let hit = 0, tot = 0; for (let i = 0; i + 3 <= w.length; i++) { tot++; if (h.includes(w.slice(i, i + 3).join(' '))) hit++; }
  return tot > 0 && hit / tot >= 0.85;
}
function calcOk(text) {   // checks "a + b = c" and "a × b = c" written in a reasoning step; null when there is nothing to check
  const t = String(text).replace(/\$/g, '').replace(/(\d),(?=\d{3})/g, '$1'); let any = false, ok = true;
  for (const m of t.matchAll(/(\d+(?:\.\d+)?(?:\s*[+\-−]\s*\d+(?:\.\d+)?)+)\s*=\s*(-?\d+(?:\.\d+)?)/g)) {
    any = true; const tk = m[1].match(/\d+(?:\.\d+)?|[+\-−]/g); let v = +tk[0], op = '+';
    for (let i = 1; i < tk.length; i++) { if (/[+\-−]/.test(tk[i])) op = tk[i]; else v = op === '+' ? v + +tk[i] : v - +tk[i]; }
    if (Math.abs(v - +m[2]) > Math.max(1, Math.abs(+m[2]) * 0.005)) ok = false;
  }
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*[×*]\s*(\d+(?:\.\d+)?)\s*=\s*(\d+(?:\.\d+)?)/g)) { any = true; if (Math.abs(+m[1] * +m[2] - +m[3]) > Math.max(1, +m[3] * 0.005)) ok = false; }
  return any ? ok : null;
}
const jsonObj = t => { const a = String(t).indexOf('{'), b = String(t).lastIndexOf('}'); if (a < 0 || b < a) return null; try { return JSON.parse(String(t).slice(a, b + 1)); } catch { return null; } };
function verifyWorking(steps, hay) {
  return (Array.isArray(steps) ? steps : []).slice(0, 8).map((s, i) => {
    const kind = String(s && s.kind || 'inference').toLowerCase(), text = String(s && s.text || '').slice(0, 400), quote = String(s && s.quote || '').slice(0, 400);
    const needsQuote = kind === 'fact' || kind === 'rule';
    return { n: i + 1, kind, text, quote, quoteOk: quote ? quoteOk(quote, hay) : (needsQuote ? false : null), calc: kind === 'calculation' ? calcOk(`${text}`) : null };
  });
}

/* ---- Deep review in tranches: plan + execute in one request, one critic request, one revision request ---- */
// A tranche of strategies costs at most 4 requests (plan-and-execute, critic, revision, final critic), and the
// critic and revision requests are skipped when nothing needs them. Software still verifies every quote and sum.
const TRANCHE_SYSTEM = `You are a senior Australian financial advice compliance reviewer. You review each recommended strategy listed under STRATEGIES against the best interests duty (Corporations Act s961B safe harbour), appropriate advice (s961G), the SOA content rules (s947B/s947C, RG 175) and, for replacements, s947D.
For EACH strategy: first decide the 3 most important checks a senior reviewer would run for THIS client and THIS strategy (for example: a contribution cap against the client's income and totals; insurance that could be lost on a rollover; fees against the benefit; whether the risk level fits the client's age and goals; whether the SOA explains the disadvantages and alternatives). Do not repeat a check. Then answer each check.
Use only the MATERIAL given (client facts, current rates, reference passages and each strategy's SOA section). It is more current than your training. Never invent client facts or figures.
Answer each check in numbered steps BEFORE you conclude. Each step has a kind: "fact" (something the material says), "rule" (a rule or rate the material states), "calculation" (arithmetic written out like 18,500 + 16,675 = 35,175), or "inference". Every fact and rule step MUST carry a "quote" copied word for word from the material; never paraphrase inside a quote. A calculation uses only figures from the material.
Raise a concern only when verified quotes support it. If the material lacks what you need, use status "insufficient_information".
Be concise: at most 4 steps per check, each step under 30 words.
Reply with JSON only, strategies in the same order as given: {"strategies":[{"id":"S1","checks":[{"id":"C1","question":"","focus":"cap|tax|insurance|fees|risk|goals|replacement|other","steps":[{"n":1,"kind":"fact|rule|calculation|inference","text":"","quote":""}],"conclusion":"one sentence","status":"ok|concern|insufficient_information","severity":"minor|moderate|major","adviserQuestion":""}]}]}`;
const TRANCHE_CRITIC_SYSTEM = `You are the CRITIC in a review of strategies from an Australian Statement of Advice. Your job is to find errors, not to agree.
For each CONCERN you receive the strategy, the check and the reviewer's steps. Each quote has already been matched against the source material by software and is marked VERIFIED or NOT FOUND; arithmetic is marked CORRECT or WRONG.
Answer "supported" only if the concern follows from VERIFIED quotes, the arithmetic is right, and the conclusion does not claim more than the quotes show. Answer "overstated" if the concern is real but the severity is too high. Otherwise answer "unsupported" and name the faulty step.
Reply with JSON only: {"verdicts":[{"sid":"S1","cid":"C1","verdict":"supported|overstated|unsupported","objection":"under 30 words","faultyStep":0}]}`;
const TRANCHE_REVISE_SYSTEM = `You are a senior Australian financial advice compliance reviewer. Some of your earlier check answers were CHALLENGED. For each one, using only the MATERIAL, either revise the answer so that every fact and rule step carries a word-for-word quote from the material and the arithmetic is right, or withdraw the concern by answering status "ok" or "insufficient_information". At most 4 steps per check, each under 30 words.
Reply with JSON only: {"checks":[{"sid":"S1","cid":"C1","steps":[{"n":1,"kind":"fact|rule|calculation|inference","text":"","quote":""}],"conclusion":"one sentence","status":"ok|concern|insufficient_information","severity":"minor|moderate|major","adviserQuestion":""}]}`;
const DEFAULT_CHECKS = [
  { id: 'C1', question: 'Does the SOA link this strategy to a stated client goal and explain why it is appropriate for this client?', focus: 'goals' },
  { id: 'C2', question: 'Does the SOA explain the disadvantages, risks and costs of this strategy for this client?', focus: 'other' },
  { id: 'C3', question: 'Are any figures, limits or rates used in this strategy consistent with the current rates and the client facts?', focus: 'cap' },
];
function stepsText(steps) { return steps.map(s => `${s.n}. [${s.kind}] ${s.text}${s.quote ? ` | quote: "${s.quote}" → ${s.quoteOk ? 'VERIFIED' : 'NOT FOUND'}` : ''}${s.calc === null ? '' : ` | arithmetic ${s.calc ? 'CORRECT' : 'WRONG'}`}`).join('\n'); }
function gateCheck(ex, hay) {
  const reasons = [];
  if (ex.status === 'concern') {
    if (!ex.steps.some(s => (s.kind === 'fact' || s.kind === 'rule') && s.quoteOk)) reasons.push('no fact or rule step has a quote that appears in the material');
    ex.steps.filter(s => s.quote && !s.quoteOk).forEach(s => reasons.push(`step ${s.n}: the quote does not appear in the material`));
    ex.steps.filter(s => s.calc === false).forEach(s => reasons.push(`step ${s.n}: the arithmetic does not add up`));
  }
  return reasons;
}
function normExec(j, hay) {
  const ex = { steps: verifyWorking(j && j.steps, hay), conclusion: String(j && j.conclusion || '').slice(0, 400), status: String(j && j.status || 'insufficient_information').toLowerCase().replace(/[\s-]+/g, '_'), severity: String(j && j.severity || 'minor').toLowerCase(), adviserQuestion: String(j && j.adviserQuestion || '').slice(0, 300) };
  if (!['ok', 'concern', 'insufficient_information'].includes(ex.status)) ex.status = 'insufficient_information';
  if (!['minor', 'moderate', 'major'].includes(ex.severity)) ex.severity = 'minor';
  ex.gate = gateCheck(ex, hay);
  return ex;
}
const checkState = ex => ex.status === 'concern' ? 'concern' : ex.status === 'dropped' ? 'dropped' : ex.status === 'ok' ? (ex.steps.some(s => s.quoteOk) ? 'ok' : 'unconfirmed') : 'insufficient';
async function trancheDeep(sgs, signal, progress) {
  await memWarm(sgs.map(sg => `${sg.text} ${sg.areas.join(' ')}`));
  const M = trancheMaterial(sgs);
  const pasts = []; for (const sg of sgs) pasts.push(await memRecall(`${sg.areas.join(' ')} ${sg.text}`, 2));
  const caseLines = [...new Set(pasts.flat().map(c => c.text))];
  const casesText = caseLines.length ? 'PAST ADVISER DECISIONS from this practice (precedent: follow them unless the facts here differ):\n' + caseLines.map(t => `- ${t}`).join('\n') : '';
  const material = `MATERIAL:\n${M.shared}\n\n${casesText ? casesText + '\n\n' : ''}STRATEGIES:\n${M.parts.map(p => p.text).join('\n\n')}`;
  progress('planning and working through the checks (1 request)');
  const j = jsonObj(await aiComplete(TRANCHE_SYSTEM, material, { signal, ...writeOpts(), temperature: 0 })) || {};
  const arr = Array.isArray(j.strategies) ? j.strategies : [];
  const recs = M.parts.map((p, i) => {
    const hay = `${M.shared}\n${p.text}\n${casesText}`;
    const got = arr.find(x => idOf(x) === p.sid) || arr[i];
    let checks = got && Array.isArray(got.checks) ? got.checks.filter(c => c && c.question) : [];
    const planned = checks.length > 0; if (!planned) checks = DEFAULT_CHECKS.map(c => ({ ...c }));
    const results = checks.slice(0, 5).map((c, k) => ({ id: `C${k + 1}`, question: String(c.question).slice(0, 300), focus: String(c.focus || 'other'), revisions: 0, critic: null, state: '', dropped: '', ex: normExec(c, hay), sid: p.sid, hay }));
    return { sg: p.sg, sid: p.sid, planned, results, refs: p.refs, past: pasts[i] };
  });
  const all = recs.flatMap(r => r.results), sgOf = r => recs.find(x => x.sid === r.sid).sg;
  const critique = async rs => {                     // one request covers every concern in the tranche; the critic sees the verified steps, not the whole material
    if (!rs.length) return;
    progress(`critic checking ${rs.length} concern${rs.length === 1 ? '' : 's'} (1 request)`);
    const body = rs.map(r => `CONCERN ${r.sid}/${r.id}\nSTRATEGY: ${sgOf(r).text}\nCHECK: ${r.question}\nANSWER (status ${r.ex.status}, severity ${r.ex.severity}):\n${stepsText(r.ex.steps)}\nConclusion: ${r.ex.conclusion}`).join('\n\n');
    const cj = jsonObj(await aiComplete(TRANCHE_CRITIC_SYSTEM, body, { signal, model: state.settings.aiCriticModel || writeOpts().model, ctx: writeOpts().ctx, temperature: 0 })) || {};
    const vs = Array.isArray(cj.verdicts) ? cj.verdicts : [];
    rs.forEach(r => {
      const v = vs.find(x => String(x.sid || '').toUpperCase() === r.sid && String(x.cid || '').toUpperCase() === r.id);
      const verdict = v && ['supported', 'overstated', 'unsupported'].includes(String(v.verdict || '').toLowerCase()) ? String(v.verdict).toLowerCase() : 'unsupported';
      r.critic = { verdict, objection: String(v && v.objection || '').slice(0, 300), faultyStep: +(v && v.faultyStep) || 0 };
    });
  };
  const soften = r => { if (r.critic.verdict === 'overstated' && r.ex.severity !== 'minor') r.ex.severity = r.ex.severity === 'major' ? 'moderate' : 'minor'; };
  const challenged = [];
  all.filter(r => r.ex.status === 'concern' && r.ex.gate.length).forEach(r => challenged.push({ r, objection: `software check: ${r.ex.gate.join('; ')}` }));
  const toCritic = all.filter(r => r.ex.status === 'concern' && !r.ex.gate.length);
  await critique(toCritic);
  toCritic.forEach(r => { if (r.critic.verdict === 'unsupported') challenged.push({ r, objection: r.critic.objection || 'the critic found the concern unsupported' }); else soften(r); });
  if (challenged.length) {
    progress(`revising ${challenged.length} challenged check${challenged.length === 1 ? '' : 's'} (1 request)`);
    const body = `MATERIAL:\n${M.shared}\n\n${challenged.map(c => `CHALLENGED ${c.r.sid}/${c.r.id}\nSTRATEGY: ${sgOf(c.r).text}\nSOA SECTION:\n${sgOf(c.r).section.slice(0, 1500)}\nCHECK: ${c.r.question}\nYOUR ANSWER:\n${stepsText(c.r.ex.steps)}\nConclusion: ${c.r.ex.conclusion}\nCHALLENGE: ${c.objection}`).join('\n\n')}`;
    const rj = jsonObj(await aiComplete(TRANCHE_REVISE_SYSTEM, body, { signal, ...writeOpts(), temperature: 0 })) || {};
    const cs = Array.isArray(rj.checks) ? rj.checks : [];
    challenged.forEach(c => {
      c.r.revisions++;
      const nx = cs.find(x => String(x.sid || '').toUpperCase() === c.r.sid && String(x.cid || '').toUpperCase() === c.r.id);
      if (!nx) { c.r.dropped = c.objection; c.r.ex.status = 'dropped'; return; }
      c.r.ex = normExec(nx, c.r.hay);
      if (c.r.ex.status === 'concern' && c.r.ex.gate.length) { c.r.dropped = `software check: ${c.r.ex.gate.join('; ')}`; c.r.ex.status = 'dropped'; }
    });
    const again = challenged.map(c => c.r).filter(r => r.ex.status === 'concern');   // a revised concern must pass the critic once more; a second failure withdraws it
    await critique(again);
    again.forEach(r => { if (r.critic.verdict === 'unsupported') { r.dropped = r.critic.objection || 'the critic found the revised concern unsupported'; r.ex.status = 'dropped'; } else soften(r); });
  }
  all.forEach(r => { r.state = checkState(r.ex); delete r.hay; });
  const models = { plan: writeOpts().model || state.settings.aiModel, exec: writeOpts().model || state.settings.aiModel, critic: state.settings.aiCriticModel || writeOpts().model || state.settings.aiModel };
  return recs.map(rec => {
    const results = rec.results, concerns = results.filter(r => r.state === 'concern'), oks = results.filter(r => r.state === 'ok');
    const worst = concerns.some(r => r.ex.severity === 'major') ? 'major' : concerns.length ? 'moderate' : '';
    const verdict = concerns.length ? 'questionable' : oks.length * 2 >= results.length ? 'appropriate' : 'insufficient_information';
    return { sg: rec.sg, result: {
      verdict, confidence: concerns.length && concerns.every(r => r.critic && r.critic.verdict !== 'unsupported') ? 'medium' : oks.length === results.length ? 'medium' : 'low',
      reasoning: (concerns.length ? concerns.map(r => r.ex.conclusion) : results.map(r => r.ex.conclusion).filter(Boolean).slice(0, 2)).join(' ').split(/\s+/).slice(0, 80).join(' ') || 'The checks did not produce a usable conclusion.',
      soaGaps: concerns.map(r => `${r.ex.conclusion}${r.ex.severity === 'major' ? ' (major)' : ''}`), questionsForAdviser: concerns.map(r => r.ex.adviserQuestion).filter(Boolean),
      advantages: [], disadvantages: [], costs: [], betterAlternatives: [],
      refs: rec.refs.map(r => `${r.docName}${r.heading ? ` – ${r.heading}` : ''}`),
      agent: { planned: rec.planned, worst, results, past: rec.past.map(c => c.text), models, when: new Date().toISOString() },
    } };
  });
}
async function stratDeepAll() {
  if (AI.task === 'strat' && STRAT.busy) { aiStop(); return; }
  if (AI.task) return;
  if (!geminiReady()) { fillSettings(); setDlg.showModal(); $('#aiProvider').focus(); return; }
  const list = state.A.strategies.filter(sg => !(STRAT.results[sg.key] && STRAT.results[sg.key].agent));
  if (!list.length) { STRAT.status = state.A.strategies.length ? 'Every strategy already has a deep review.' : 'No recommendations were found in this SOA.'; render(); return; }
  const signal = aiBegin('strat'); STRAT.busy = true; let done = 0, k = 0;
  const tranches = tranchesOf(list), startCount = (govLoad(), GOV.count);
  try {
    for (const tr of tranches) {
      ++k;
      const left = govLeft();
      if (left < 2) throw govQuotaError(`only ${left} request${left === 1 ? '' : 's'} ${left === 1 ? 'is' : 'are'} left in today's allowance and the next tranche needs at least 2; ${govResetText()}. Raise the allowance in Rates & settings if your key allows more`);
      const ids = tr.map(x => x.id).join(', ');
      const progress = stage => { STRAT.status = ' '; setProg('strat', { label: `Deep review tranche ${k} of ${tranches.length} (${ids}): ${stage}. Strategy`, done, total: list.length }); renderStrategies(); };
      progress('starting');
      for (const o of await trancheDeep(tr, signal, progress)) STRAT.results[o.sg.key] = o.result;
      done += tr.length;
      runAudit();                                     // each tranche appears as soon as it is finished
    }
    const used = GOV.count - startCount;
    STRAT.status = `Deep review finished for ${list.length} strateg${list.length === 1 ? 'y' : 'ies'} in ${tranches.length} tranche${tranches.length === 1 ? '' : 's'}${localProv() ? '' : ` (${used} request${used === 1 ? '' : 's'})`}. Each concern is backed by quotes that were found in the document. These are opinions to check, not compliance sign-off.`;
  } catch (err) { STRAT.status = `${err.stopped ? 'Stopped' : `Deep review ${err.quota ? 'paused' : 'stopped'}: ${err.message}`}. Finished strategies are kept${err.quota ? '; click "Resume deep review" once the allowance allows' : ''}.`; }
  STRAT.busy = false; aiEnd(); runAudit();
}
function renderDeepBtn() {
  const b = $('#stratDeep'); if (!b) return;
  const list = (state.A && state.A.strategies) || [], deepDone = list.filter(sg => STRAT.results[sg.key] && STRAT.results[sg.key].agent).length;
  b.disabled = !list.length || (!!AI.task && !STRAT.busy) || (deepDone === list.length && !STRAT.busy);
  b.textContent = STRAT.busy && AI.task === 'strat' ? 'Stop deep review' : !geminiReady() ? 'Set up External AI for deep review' : deepDone && deepDone === list.length ? 'Deep review done' : deepDone ? `Resume deep review (${deepDone} of ${list.length} done)` : 'Deep review (plan, execute, critique)';
}
const trailIcon = s => ({ concern: '⚠', ok: '✓', unconfirmed: '?', insufficient: '–', dropped: '✗' })[s] || '•';
const trailLabel = s => ({ concern: 'Concern, backed by verified quotes', ok: 'No concern, backed by verified quotes', unconfirmed: 'No concern, but its quotes could not be verified', insufficient: 'Not enough information in the document', dropped: 'Concern withdrawn: not supported' })[s] || s;
function stepsHtml(steps) {
  if (!steps || !steps.length) return '';
  return `<ol class="manual" style="margin:6px 0 0">${steps.map(s => `<li><b>${esc(s.kind)}:</b> ${esc(s.text)}${s.quote ? `<br><span class="note">“${esc(s.quote)}” ${s.quoteOk ? '<b>✓ found in document</b>' : '<b>✗ not found in document</b>'}</span>` : ''}${s.calc === null || s.calc === undefined ? '' : ` <span class="note">${s.calc ? '✓ arithmetic checked' : '✗ arithmetic does not add up'}</span>`}</li>`).join('')}</ol>`;
}
function agentTrailHtml(key, a) {
  return `<div><h3>Reasoning trail (plan, execute, critique)</h3>
    <p class="note">${a.planned ? 'The planner chose these checks for this strategy.' : 'The planner’s reply could not be read, so three standard checks were used.'} Models: as configured in Rates &amp; settings.${a.past.length ? ` ${a.past.length} past adviser decision${a.past.length === 1 ? ' was' : 's were'} recalled.` : ''}</p>
    ${a.results.map(r => `<details style="margin:6px 0"><summary>${trailIcon(r.state)} <b>${esc(r.id)}</b> ${esc(r.question)} <span class="note">(${esc(trailLabel(r.state))}${r.revisions ? `; revised ${r.revisions}×` : ''})</span></summary>
      <p class="summary">${esc(r.ex.conclusion || '')}</p>${stepsHtml(r.ex.steps)}
      ${r.critic ? `<p class="note"><b>Critic:</b> ${esc(r.critic.verdict)}${r.critic.objection ? ` – ${esc(r.critic.objection)}` : ''}</p>` : ''}
      ${r.dropped ? `<p class="note"><b>Why it was withdrawn:</b> ${esc(r.dropped)}</p>` : ''}
      ${r.state === 'concern' ? `<div class="actions"><button class="btn" data-memcase="${esc(key)}|${esc(r.id)}|confirm">Agree: remember this</button><button class="btn utility" data-memcase="${esc(key)}|${esc(r.id)}|dismiss">Not a concern: remember this</button></div>` : ''}
    </details>`).join('')}</div>`;
}
function workingHtml(w) {
  if (!w || !w.length) return '';
  return `<div><h3>How the AI reasoned</h3>${stepsHtml(w)}<p class="note">Quotes are matched against the document by software. A step marked “not found” should not be relied on.</p></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-memcase]'); if (!b) return;
  const [key, id, kind] = b.dataset.memcase.split('|'), sg = state.A.strategies.find(x => x.key === key), r = STRAT.results[key], ck = r && r.agent && r.agent.results.find(x => x.id === id); if (!sg || !ck) return;
  memRecordCase(`Strategy (${sg.areas.join(', ') || 'general'}): "${sg.text.slice(0, 140)}". Check: ${ck.question} Concern: ${ck.ex.conclusion} Adviser decision: ${kind === 'confirm' ? 'agreed, a genuine concern' : 'not a concern for this practice'}.`, kind === 'confirm' ? 'agreed' : 'dismissed', { rule: 'strategy-check' });
  b.closest('.actions').innerHTML = `<span class="live">Remembered: ${kind === 'confirm' ? 'agreed' : 'not a concern'}. Future reviews will see this as precedent.</span>`;
});
$('#stratDeep').onclick = stratDeepAll;
