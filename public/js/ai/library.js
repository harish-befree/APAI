/* APAI | js/ai/library.js
 * Owns: Reference library: built-in knowledge (loaded from /knowledge) and your own files, searched locally.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Reference library: your own reference files, saved in this browser and searched locally ---------- */
const LIB = { docs: [], chunks: [], index: null, persistent: true, status: '', results: null, answer: null, busy: false };
const LIB_STOP = new Set('a an and are as at be been but by can for from has have if in into is it its may must not of on or our such that the their then there these this to was were will with you your which who what when where how than also any all each per do does'.split(' '));
const libTokens = t => String(t).toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9$%]+/)
  .filter(w => w && (w.length > 1 || /\d/.test(w)) && !LIB_STOP.has(w)).map(w => w.length > 4 ? w.replace(/(?:ing|ed|es|s)$/, '') : w);
// Split a document into passages of roughly a paragraph or two, keeping the nearest heading with each
function chunkText(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const chunks = []; let heading = '', buf = [], len = 0;
  const flush = () => { const t = buf.join('\n').trim(); if (t.length >= 40) chunks.push({ heading, text: t }); buf = []; len = 0; };
  for (const raw of lines) {
    const t = raw.trim();
    if (t && (/^#{1,6}\s/.test(t) || (t.length <= 80 && isHeadingText(t)))) { flush(); heading = t.replace(/^#+\s*/, ''); continue; }
    if (!t) { if (len >= 600) flush(); else if (buf.length) buf.push(''); continue; }
    if (len + t.length > 1200 && len >= 300) flush();
    buf.push(t); len += t.length + 1;
  }
  flush();
  return chunks.flatMap(c => c.text.length <= 1600 ? [c] : (c.text.match(/[\s\S]{1,1200}(?:\s|$)/g) || []).map(x => ({ heading: c.heading, text: x.trim() })));
}
function libBuildIndex() {
  LIB.chunks = LIB.docs.flatMap(d => d.chunks.map((c, k) => ({ ...c, id: `${d.id}:${k}`, docId: d.id, docName: d.builtin ? 'APAI knowledge' : d.name, builtin: !!d.builtin, added: d.added })));
  const df = new Map(); let total = 0;
  for (const c of LIB.chunks) {
    c.tf = new Map();
    const toks = libTokens(`${c.heading} ${c.heading} ${c.docName} ${c.text}`);
    c.len = toks.length; total += toks.length;
    toks.forEach(w => c.tf.set(w, (c.tf.get(w) || 0) + 1));
    c.tf.forEach((_, w) => df.set(w, (df.get(w) || 0) + 1));
  }
  LIB.index = { N: LIB.chunks.length, df, avg: LIB.chunks.length ? total / LIB.chunks.length : 1 };
}
// BM25 keyword ranking
function libSearchBM25(q, k = 5) {
  if (!LIB.index || !LIB.chunks.length) return [];
  const { N, df, avg } = LIB.index, qt = [...new Set(libTokens(q))];
  return LIB.chunks.map(c => {
    let sc = 0;
    for (const w of qt) { const f = c.tf.get(w); if (!f) continue; const n = df.get(w); sc += Math.log(1 + (N - n + 0.5) / (n + 0.5)) * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * c.len / avg)); }
    return { c, sc };
  }).filter(x => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, k).map(x => ({ ...x.c, score: x.sc }));
}
const idb = {
  db: null,
  open() { return new Promise((res, rej) => { if (!self.indexedDB) return rej(new Error('no IndexedDB')); const r = indexedDB.open('aussieparaplanner-library', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('docs', { keyPath: 'id' }); r.onsuccess = () => { idb.db = r.result; res(); }; r.onerror = () => rej(r.error); }); },
  req(mode, fn) { return new Promise((res, rej) => { const r = fn(idb.db.transaction('docs', mode).objectStore('docs')); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  all() { return idb.req('readonly', s => s.getAll()); },
  put(d) { return idb.req('readwrite', s => s.put(d)); },
  del(id) { return idb.req('readwrite', s => s.delete(id)); },
};
async function libLoad() {
  try { await idb.open(); const all = await idb.all(); for (const d of all.filter(x => x.builtin)) { try { await idb.del(d.id); } catch { /* ignore */ } }   // older versions stored a copy: it is rebuilt from the page instead
    const dup = all.filter(x => !x.builtin && libIsBuiltinName(x.name));   // copies of textbooks that are now built in: they would override the current text
    for (const d of dup) { try { await idb.del(d.id); } catch { /* ignore */ } }
    if (dup.length) LIB.status = `${dup.length} file${dup.length === 1 ? '' : 's'} removed: ${dup.length === 1 ? 'it is' : 'they are'} already built into APAI, so the built-in text is used instead.`;
    LIB.docs = all.filter(x => !x.builtin && !libIsBuiltinName(x.name)).sort((a, b) => a.added < b.added ? -1 : 1); LIB.persistent = true; }
  catch { LIB.persistent = false; }
  libBuildIndex(); renderLib();
}
const APAI_VERSION = 'v74';
const BUILTIN_LIBRARY_NAME = 'Australian Paraplanning Complete Training 2026-27 (built-in)';
const BUILTIN_LIBRARY_ID = 'APAI_BUILTIN_PARAPLANNING_2026_27_V1';
const BUILTIN_LIBRARY_TEXT = APAI_DATA.knowledge.library;
const BUILTIN_ADMIN_TEXT = APAI_DATA.knowledge.admin;
const BUILTIN_INS_EARLIER_TEXT = APAI_DATA.knowledge.insuranceEarlier;
const BUILTIN_PARTS = [
  { id: BUILTIN_LIBRARY_ID, added: '2026-10-07T00:00:00.000Z', text: BUILTIN_LIBRARY_TEXT },
  { id: 'APAI_BUILTIN_ADMIN_V1', added: '2026-10-07T00:00:00.000Z', text: BUILTIN_ADMIN_TEXT },
  { id: 'APAI_BUILTIN_INSURANCE_EARLIER_V1', added: '2026-09-01T00:00:00.000Z', text: BUILTIN_INS_EARLIER_TEXT },   // earlier edition: dated older so the updated edition wins where they differ
];
const libNorm = n => String(n || '').replace(/\.(txt|md|docx|pdf)$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const BUILTIN_NAMES = new Set([
  ...[BUILTIN_LIBRARY_TEXT, BUILTIN_ADMIN_TEXT, BUILTIN_INS_EARLIER_TEXT].flatMap(t => [...t.matchAll(/^# (?:\d+\.\s*)?([^\n]+)/gm)].map(m => libNorm(m[1]))),
  ...['Admin and Implementation Basic Textbook', 'Paraplanning Admin', 'Insurance - Basic', 'Insurance Advanced', 'Insurance Advanced earlier edition', 'Insurance Advanced Updated', 'Australian Paraplanning Complete Training Program'].map(libNorm),
]);
const libIsBuiltinName = name => BUILTIN_NAMES.has(libNorm(name));
async function libSeedBuiltin() {
  for (const part of BUILTIN_PARTS) {
    if (LIB.docs.some(d => d.id === part.id)) continue;
    const chunks = chunkText(part.text);
    if (!chunks.length) continue;
    LIB.docs.unshift({ id: part.id, name: BUILTIN_LIBRARY_NAME, added: part.added, chars: part.text.length, chunks, builtin: true });
  }
  libBuildIndex();
}
async function libAdd(name, text) {
  if (libIsBuiltinName(name)) throw new Error('this textbook is already built into APAI');
  const chunks = chunkText(text);
  if (!chunks.length) throw new Error('no readable text');
  const d = { id: 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, added: new Date().toISOString(), chars: text.length, chunks };
  LIB.docs = LIB.docs.filter(x => x.name !== name);                       // re-uploading a file replaces the old version
  if (LIB.persistent) { try { for (const x of (await idb.all()).filter(x => x.name === name)) await idb.del(x.id); await idb.put(d); } catch { LIB.persistent = false; } }
  LIB.docs.push(d);
  return chunks.length;
}
function ratesBlock() {
  const r = effRates();
  return `CURRENT RATES used by the auditor for ${r.fyLabel} (these govern any statutory figure):
- Concessional contributions cap: ${fmt$(r.cc)} (${r.ccSrcLabel})
- Non-concessional contributions cap: ${fmt$(r.ncc)}; bring-forward up to ${fmt$(r.ncc * 3)}
- Super Guarantee rate: ${r.sg}%
- General transfer balance cap: ${fmt$(r.tbc)}
- Preservation age: 60
- Account-based pension minimum drawdown: under 65 4%, 65-74 5%, 75-79 6%, 80-84 7%, 85-89 9%, 90-94 11%, 95+ 14%; TTR maximum 10%`;
}
function libBlock(query, maxChars = 6000, force = false) {
  if ((!force && !state.settings.libOn) || !LIB.chunks.length) return { text: '', used: [] };   // asking the library directly never depends on the "use in reviews" switch
  const used = []; let size = 0;
  for (const p of libSearch(query, 8)) { if (size + p.text.length > maxChars) break; used.push(p); size += p.text.length; }
  if (!used.length) return { text: '', used };
  return { used, text: 'REFERENCE PASSAGES from the user\'s library (newer files override older ones; cite as [R1], [R2]…):\n' +
    used.map((p, k) => `[R${k + 1}] ${p.docName}${p.heading ? ` – ${p.heading}` : ''} (added ${p.added.slice(0, 10)}):\n${p.text}`).join('\n\n') };
}
const LIB_ANSWER_SYSTEM = `You answer questions for an Australian paraplanner. Answer using only the CURRENT RATES and REFERENCE PASSAGES provided, which are more up to date than your training.
Explain, do not just name the topic: say what it is, how it works, the key figures, rules or steps, and any trap a paraplanner should watch for, in 4 to 8 short sentences. Cite passages like [R1].
If they do not contain the answer, say "The library does not cover this" and do not guess. Use Australian English.
Reply with JSON only: {"answer":"..."}`;
async function libAsk(withAi) {
  if (withAi && AI.task === 'lib') { aiStop(); return; }
  const q = $('#libQ').value.trim(); if (!q) return;
  LIB.results = libSearch(q, withAi ? 6 : 10); LIB.answer = null; LIB.status = ''; renderLib();   // the passages, with their text, show straight away
  if (!withAi) return;
  if (!geminiReady()) { LIB.answer = 'Set up External AI in Rates & settings (API key and confirmation) to get a written answer. The matching passages from the library are shown below.'; renderLib(); return; }
  if (AI.task) { LIB.answer = aiBusyText() + ' The matching passages are shown below.'; renderLib(); return; }
  const signal = aiBegin('lib'); setProg('lib', { label: 'Answering from the library' }); LIB.busy = true; renderLib();
  try {
    const ref = libBlock(q, aiBudget().ref + 1500, true);
    LIB.results = ref.used.length ? ref.used : LIB.results;
    const out = await aiComplete(LIB_ANSWER_SYSTEM, `${ratesBlock()}\n\n${ref.text || 'REFERENCE PASSAGES: none matched.'}\n\nQUESTION: ${q}`, { signal, onTick: t => { const el = document.querySelector('#libBody .summary'); if (el && LIB.busy) el.textContent = tickText('External AI', t); } });
    let ans = out; try { const a = out.indexOf('{'), b = out.lastIndexOf('}'); ans = JSON.parse(out.slice(a, b + 1)).answer || out; } catch { /* plain text */ }
    LIB.answer = String(ans || '').trim() || 'The External AI returned no written answer. The matching passages below explain the topic in full.';
  } catch (err) { LIB.answer = err.stopped ? 'Stopped. The matching passages are still shown below.' : `External AI could not answer: ${err.message}. The matching passages are shown below.`; }
  LIB.busy = false; aiEnd(); renderLib();
}
function renderLib() {
  const box = $('#libBody'); if (!box) return;
  const nP = LIB.chunks.length; renderMem();
  const mine = LIB.docs.filter(d => !d.builtin), myP = mine.reduce((a, d) => a + d.chunks.length, 0);
  $('#libBtn').textContent = 'Add knowledge';
  $('#libStore').textContent = LIB.persistent ? (mine.length ? `${mine.length} file${mine.length === 1 ? '' : 's'} of yours (${myP} passage${myP === 1 ? '' : 's'}), saved in this browser on this computer. APAI's built-in knowledge is always active alongside them.` : "You have not added any files. APAI's built-in knowledge is always active.") : 'This browser blocks saved storage for local files, so the library lasts until the page is closed. Try Chrome or Edge.';
  $('#libOn').checked = !!state.settings.libOn;
  $('#libAskBtn').textContent = AI.task === 'lib' ? 'Stop' : 'Answer with External AI';
  box.innerHTML = `${LIB.status ? `<p class="live">${esc(LIB.status)}</p>` : ''}
    ${mine.length ? `<div class="actions" style="margin-bottom:6px"><button class="btn" id="libExportMine">Export my files (.md)</button>${mine.length > 1 ? `<button class="btn utility" id="libClearMine">Remove all ${mine.length} of my files</button>` : ''}<span class="note">Export saves everything you added as one Markdown file. Removing deletes only your files; built-in knowledge is not affected.</span></div>` : ''}
    ${mine.length ? `<div class="scroll"><table class="facts"><thead><tr><th>Your file</th><th>Passages</th><th>Added</th><th></th></tr></thead><tbody>
      ${mine.map(d => `<tr><td><b>${esc(d.name)}</b></td><td>${d.chunks.length}</td><td>${new Date(d.added).toLocaleDateString('en-AU')}</td><td><button class="xbtn" data-libdel="${d.id}">Remove</button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="note">Nothing added yet. Add your own ATO notes, licensee policies or paraplanning files and APAI will use them alongside its built-in knowledge.</p>'}
    ${LIB.answer !== null || LIB.busy ? `<div><h3 style="font-size:13px;margin:8px 0 4px;color:var(--muted)">Answer</h3><p class="summary" style="white-space:pre-wrap">${LIB.busy ? 'External AI is reading the matching passages…' : esc(LIB.answer)}</p></div>` : ''}
    ${LIB.results ? (LIB.results.length ? `<div><h3 style="font-size:13px;margin:8px 0 4px;color:var(--muted)">${LIB.answer !== null || LIB.busy ? 'Explanation from the library (the passages the answer is based on)' : 'Matching passages'}</h3>${LIB.results.map((p, k) => `<details class="dismissed" style="padding:8px 0"${k < 3 ? ' open' : ''}>
        <summary>[R${k + 1}] ${p.builtin ? 'APAI built-in knowledge' : esc(p.docName)}${p.heading ? ` – ${esc(p.heading)}` : ''}</summary><p class="summary" style="white-space:pre-wrap;margin-top:6px">${esc(p.text)}</p></details>`).join('')}</div>` : '<p class="note">No passages matched. Try different words.</p>') : ''}`;
}
