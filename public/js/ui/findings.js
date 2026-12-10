/* APAI | js/ui/findings.js
 * Owns: Audit log, findings actions, audit dialog and remediated documents.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Audit log groups ---------- */
state.logOpen = {};
$('#logBody').addEventListener('click', e => { const b = e.target.closest('button[data-sevgrp]'); if (!b) return; state.logOpen[b.dataset.sevgrp] = b.getAttribute('aria-expanded') !== 'true'; render(); });
$('#logExpand').onclick = () => { const allOpen = ['Major', 'Moderate', 'Minor', 'Informational'].every(l => state.logOpen[l] === true); ['Moderate', 'Minor', 'Informational'].forEach(l => { state.logOpen[l] = !allOpen; }); state.logOpen.Major = true; render(); };

/* ---------- Print: choose what goes into the audit note ---------- */
$('#printNote').onclick = () => {
  const c = state.printCount || { shown: 0, all: 0 }, filt = $('#filter').selectedOptions[0].textContent, grp = $('#groupFilter').selectedOptions[0].textContent;
  const A = state.remediated ? state.reA : state.A;
  $('#printDlgTitle').textContent = `Print audit report – ${A && A.client ? A.client.names.join(' & ') : 'client not identified'}`;
  $('#printShownLabel').textContent = `Only what is shown now: ${c.shown} of ${c.all} findings (severity: ${filt}; ${grp.toLowerCase()}; collapsed groups left out).`;
  $('#printAllLabel').textContent = `All ${c.all} findings.`;
  $('#printDlg').showModal();
};
$('#printGo').onclick = () => {
  const all = (document.querySelector('input[name="printScope"]:checked') || {}).value === 'all';
  $('#printDlg').close(); printReport(all);
};

/* ---------- "Not an issue" and "Confirm" on findings ---------- */
Object.assign(state, { sessionDismiss: new Map(), confirmed: new Set(), fbTarget: null });
const NAME_RULES = new Set(['foreign-name', 'name-typo', 'src-name']), WORD_RULES = new Set(['dict-spell', 'ai-spell', 'spell', 'au-spell']);
const addToList = (field, value) => { const cur = String(state.settings[field] || '').split(',').map(x => x.trim()).filter(Boolean); if (!cur.some(x => x.toLowerCase() === value.toLowerCase())) cur.push(value); state.settings[field] = cur.join(', '); };
function fbOpen(f) {
  state.fbTarget = f;
  const raw = String(f.found).replace(/\s*\(\d+(?: mentions|×)\)$/, '').replace(/^"|"$/g, '').trim();
  const opts = NAME_RULES.has(f.rule) ? [['practice', `${raw} is part of our practice (adviser, paraplanner or staff). Remember for every document.`], ['third', `${raw} is a known third party, such as a solicitor or accountant. Remember for every document.`], ['session', 'Ignore it in this document only.']]
    : WORD_RULES.has(f.rule) ? [['word', `Add "${raw}" to the dictionary for every document.`], ['session', 'Ignore it in this document only.']]
    : [['match', 'Do not flag this exact text again, in any document.'], ['section', `Do not flag this kind of finding in "${sectionShort(f.loc.text)}" sections, in any document.`], ['session', 'Ignore it in this document only.']];
  $('#fbWhat').textContent = `${f.issue} Found: ${f.found}`;
  $('#fbOpts').innerHTML = opts.map(([v, label], k) => `<label class="live" style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="fbOpt" value="${v}"${k === 0 ? ' checked' : ''}> <span>${esc(label)}</span></label>`).join('');
  $('#fbReason').value = '';
  $('#fbDlg').showModal();
}
$('#fbSave').onclick = () => {
  const f = state.fbTarget; if (!f) return;
  const opt = (document.querySelector('input[name="fbOpt"]:checked') || {}).value, reason = $('#fbReason').value.trim();
  const raw = String(f.found).replace(/\s*\(\d+(?: mentions|×)\)$/, '').replace(/^"|"$/g, '').trim();
  const st = state.settings, rule = x => { st.feedback = (st.feedback || []).concat([{ id: 'r' + Date.now().toString(36), rule: f.rule, label: f.issue.slice(0, 120), reason, added: new Date().toISOString(), ...x }]); };
  let msg = '';
  if (opt === 'practice') { addToList('practicePeople', raw); msg = `${raw} added to practice people.`; }
  else if (opt === 'third' || opt === 'word') { addToList('ignoreNames', raw); msg = `"${raw}" will no longer be flagged.`; }
  else if (opt === 'match') { rule({ match: normFound(f.found) }); msg = 'Rule saved: this exact text will not be flagged again.'; }
  else if (opt === 'section') { rule({ section: String(f.loc.text).toLowerCase() }); msg = `Rule saved for "${sectionShort(f.loc.text)}" sections.`; }
  else { state.sessionDismiss.set(fKey(f), reason); msg = 'Dismissed for this document.'; }
  if (opt !== 'session') store.set('apa:settings', st);
  if (opt !== 'practice' && opt !== 'third' && opt !== 'word') memRecordCase(`Finding (${f.rule}): ${String(f.issue).slice(0, 200)} Found: ${String(f.found).slice(0, 80)}. Adviser decision: dismissed${opt === 'session' ? ' for one document' : ' and saved as a rule'}${reason ? '. Reason: ' + reason : ''}.`, 'dismissed', { rule: f.rule });
  AI.status = msg; $('#fbDlg').close(); runAudit();
};
$('#logBody').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !state.shown) return;
  const f = state.shown.get(b.dataset.fb || b.dataset.conf); if (!f) return;
  if (b.dataset.fb) fbOpen(f);
  if (b.dataset.conf) { const k = fKey(f); state.confirmed.has(k) ? state.confirmed.delete(k) : state.confirmed.add(k); render(); }
});
$('#dismissedBody').addEventListener('click', e => {
  const b = e.target.closest('button[data-restore]'); if (!b || !state.shown) return;
  const f = state.shown.get(b.dataset.restore), d = f && dismissal(f); if (!d) return;
  if (d.ruleId) { state.settings.feedback = state.settings.feedback.filter(r => r.id !== d.ruleId); store.set('apa:settings', state.settings); }
  else if (d.session) state.sessionDismiss.delete(fKey(f));
  else if (d.ai) AI.verdicts.delete(fKey(f));
  runAudit();
});
function renderFbRules() {
  const box = $('#fbRules'), rules = state.settings.feedback || [];
  box.innerHTML = rules.length ? `<ul class="manual">${rules.map(r => `<li>${esc(r.label)} <small>(${r.section ? `in "${esc(r.section)}" sections` : `text: "${esc(r.match)}"`}${r.reason ? `; ${esc(r.reason)}` : ''})</small> <button class="xbtn" data-rmrule="${r.id}">Remove</button></li>`).join('')}</ul>` : '<p class="note">No learned rules yet.</p>';
}
$('#fbRules').addEventListener('click', e => {
  const b = e.target.closest('button[data-rmrule]'); if (!b) return;
  state.settings.feedback = (state.settings.feedback || []).filter(r => r.id !== b.dataset.rmrule); store.set('apa:settings', state.settings); renderFbRules(); runAudit();
});
$('#fbExport').onclick = () => {
  const s0 = state.settings, data = { app: 'APAI', kind: 'learned-rules', version: 1, exported: new Date().toISOString(), practicePeople: s0.practicePeople || '', ignoreNames: s0.ignoreNames || '', feedback: s0.feedback || [] };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = `apai-learned-rules-${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('#fbImport').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (d.app !== 'APAI') throw new Error('not an APAI rules file');
    String(d.practicePeople || '').split(',').map(x => x.trim()).filter(Boolean).forEach(x => addToList('practicePeople', x));
    String(d.ignoreNames || '').split(',').map(x => x.trim()).filter(Boolean).forEach(x => addToList('ignoreNames', x));
    const have = new Set((state.settings.feedback || []).map(r => `${r.rule}|${r.match || ''}|${r.section || ''}`));
    const add = (Array.isArray(d.feedback) ? d.feedback : []).filter(r => r && r.rule && !have.has(`${r.rule}|${r.match || ''}|${r.section || ''}`));
    state.settings.feedback = (state.settings.feedback || []).concat(add);
    store.set('apa:settings', state.settings);
    $('#practicePeople').value = state.settings.practicePeople; $('#ignoreNames').value = state.settings.ignoreNames; renderFbRules();
    $('#fbMsg').textContent = `Imported ${add.length} rule${add.length === 1 ? '' : 's'} and the name lists.`; runAudit();
  } catch (err) { $('#fbMsg').textContent = `Could not import: ${err.message}.`; }
};

/* ---------- Audit dialog ---------- */
const auditDlg = $('#auditDlg'), input = $('#soaInput');
let previewTimer;
function currentMeta() { return state.pendingDoc && input.value === state.pendingDoc.text ? state.pendingDoc.meta : null; }
function livePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    if (!input.value.trim()) { $('#livePreview').textContent = 'Paste text or upload a file to see a live preview.'; return; }
    const A = analyse(input.value, effRates(), state.settings, { meta: currentMeta(), ...spellCtx(), facts: state.F });
    const c = s => A.findings.filter(f => f.severity === s).length;
    $('#livePreview').textContent = `Live scan: ${A.findings.length} findings (${c('Critical Breach')} critical, ${c('Major Issue')} major, ${c('Moderate Issue')} moderate, ${c('Minor Issue')} minor). ${A.docType} for ${A.client ? A.client.names.join(' & ') : 'unidentified client'}.`;
    if (state.pendingDoc && !currentMeta()) $('#fileInfo').textContent = 'Text edited after upload: Word page numbers and document checks no longer apply.';
  }, 250);
}
$('#openAudit').onclick = () => {
  input.value = state.text; state.pendingDoc = state.meta ? { text: state.text, meta: state.meta, name: state.docName, buf: state.docBuf } : null;
  $('#fileInfo').textContent = state.docName ? `Loaded ${state.docName}` : ''; updateSampleButton(); livePreview(); auditDlg.showModal(); input.focus();
};
input.addEventListener('input', () => { state.userScanned = false; setShield(); livePreview(); });
function updateSampleButton() {
  const b = $('#loadSample'); if (!b) return;
  const loaded = input.value === SAMPLE_SOA && !state.pendingDoc;
  b.textContent = loaded ? 'Sample SOA loaded' : 'Load sample SOA';
  b.disabled = loaded;
  b.title = loaded ? 'The built-in sample SOA is currently loaded.' : 'Replace the current SOA text with the built-in sample.';
}
$('#loadSample').onclick = () => { input.value = SAMPLE_SOA; state.pendingDoc = null; state.userScanned = false; setShield(); $('#fileInfo').textContent = ''; updateSampleButton(); livePreview(); };
$('#clearInput').onclick = () => { input.value = ''; state.pendingDoc = null; state.userScanned = false; setShield(); $('#fileInfo').textContent = ''; updateSampleButton(); livePreview(); input.focus(); };
input.addEventListener('input', updateSampleButton);
$('#fileInput').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  $('#fileInfo').textContent = `Reading ${f.name}…`;
  try {
    if (/\.docx$/i.test(f.name)) {
      const res = await parseDocx(await f.arrayBuffer());
      res.meta.fileName = f.name;
      state.pendingDoc = { ...res, name: f.name }; input.value = res.text;
      const dx = res.meta.docx;
      $('#fileInfo').textContent = `Loaded ${f.name}: ${dx.pageCount} page${dx.pageCount > 1 ? 's' : ''} (${res.meta.pageSource})${dx.tracked ? `, ${dx.tracked} tracked changes` : ''}${dx.comments ? `, ${dx.comments} comments` : ''}${res.meta.hfStart !== undefined ? ', header/footer text included' : ''}.`;
    } else if (/\.pdf$/i.test(f.name)) {
      const res = await parsePdf(await f.arrayBuffer());
      res.meta.fileName = f.name;
      state.pendingDoc = { ...res, name: f.name }; input.value = res.text;
      $('#fileInfo').textContent = `Loaded ${f.name}: ${res.meta.pdf.pageCount} page PDF${res.meta.pdf.scanned ? '. This PDF looks scanned, so little text could be read' : ''}. Tracked changes and comments can only be checked in the Word file.`;
    } else if (/\.doc$/i.test(f.name)) {
      $('#fileInfo').textContent = 'Old .doc files are not supported. Save it as .docx or PDF first.'; return;
    } else { const t = await f.text(); input.value = t; state.pendingDoc = { text: t, meta: { fileName: f.name }, name: f.name }; $('#fileInfo').textContent = `Loaded ${f.name}`; }
    state.userScanned = false; setShield(); updateSampleButton(); livePreview();
  } catch (err) { $('#fileInfo').textContent = `Could not read ${f.name}: ${err.message}`; }
};
function commitScanFromDialog() {
  if (state.sources.length) state.collapse.src = true;
  const meta = currentMeta();
  if (input.value !== state.text) { AI.verdicts.clear(); AI.words.clear(); AI.status = ''; STRAT.results = {}; STRAT.chats = {}; STRAT.status = ''; DRAFT.items = {}; DRAFT.undo = []; DRAFT.status = ''; state.sessionDismiss.clear(); state.confirmed.clear(); state.soaData = null; state.soaCrossChecks = []; state.soaDataStatus = ''; state.soaAiProgress = null; }
  if (input.value !== state.text) { state.origText = input.value; state.insertLog = []; state.fixNotes = []; }
  state.text = input.value; state.meta = meta; state.docName = meta ? state.pendingDoc.name : null; state.docBuf = meta && state.pendingDoc ? (state.pendingDoc.buf || null) : null; state.remediated = false;
  state.userScanned = true;
  auditDlg.close(); runAudit();
}
$('#runScan').onclick = commitScanFromDialog;


/* ---------- Step 2: direct upload, sample warning ---------- */
const isSample = () => state.text === SAMPLE_SOA && !state.docName;
const SAMPLE_WARN = `<div class="sample-warn" role="alert"><b>"Sample SOA" is being audited instead of an original SOA / ROA.</b> Every finding, figure and name here (Robert Taylor, Balanced 50% growth) comes from the built-in sample, which contains deliberate errors. Please upload the original file.</div>`;
$('#soaPaste').onclick = () => $('#openAudit').click();
$('#soaRunScan').onclick = () => { if (!state.text.trim()) { $('#openAudit').click(); return; } state.userScanned = true; runAudit(); };
$('#soaAiExtract').onclick = extractSoaData;
$('#soaCrossCheck').onclick = crossCheckSoaData;
$('#soaDirect').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  state.userScanned = false; setShield();
  $('#soaBody').insertAdjacentHTML('afterbegin', `<p class="live" id="soaReading">Reading ${esc(f.name)}...</p>`);
  await $('#fileInput').onchange({ target: { files: [f], value: '' } });
  if (state.pendingDoc && state.pendingDoc.name === f.name && input.value === state.pendingDoc.text) $('#runScan').click();
  else { const m = $('#soaReading'); if (m) m.textContent = $('#fileInfo').textContent || 'Could not read that file.'; }
};
function renderSoaCard() {
  const b = $('#soaBody'); if (!b) return;
  const A = state.A, can = !!state.docBuf, n = state.R ? remChangeCount() : 0;
  b.innerHTML = `${isSample() ? SAMPLE_WARN : `<p class="note" style="margin-bottom:10px">Reviewing: <b>${esc(state.docName || 'pasted text')}</b> (${esc(A.docType)}).</p>`}
    <div class="actions">
      <button class="btn primary" id="soaBodyRunScan">Run scan now</button>
      <button class="btn" id="soaBodyExtract">${AI.task === 'soaFacts' ? 'Stop extraction' : 'Extract SOA data with External AI'}</button>
      <button class="btn" id="soaBodyCross"${state.soaData ? '' : ' disabled'}>${AI.task === 'soaCheck' ? 'Stop cross-check' : 'Cross-check SOA data'}</button>
    </div>`;
  const remHtml = `<div class="actions">
      ${can ? `<button class="btn primary" data-remact="docx"${n ? '' : ' disabled'}>Download Remediated ${esc(A.docType)} (Word, tracked changes)</button>
      <button class="btn" data-remact="docxclean"${n ? '' : ' disabled'}>Clean copy (no tracked changes)</button>`
      : `<button class="btn primary" data-remact="tdocx"${n ? '' : ' disabled'}>Download Remediated ${esc(A.docType)} (Word, tracked changes, text only)</button>
      <button class="btn" data-remact="tdocxclean"${n ? '' : ' disabled'}>Clean Word copy (text only)</button>`}
      <button class="btn utility" data-remact="print">Print / PDF (text only)</button>
      <label class="live"><input type="checkbox" id="remHighlight" checked> Highlight changes in print</label>
    </div>
    <p class="note" id="remDocStatus" style="margin-top:8px">${can ? `${n} change${n === 1 ? '' : 's'} compared with your uploaded file: automatic fixes (including any already applied to the working copy) and drafts inserted from Step 4. Each comes in as a tracked change with an APAI comment.` : `This ${state.docName ? 'file is not a Word .docx' : 'text was pasted'}, so the Word file is rebuilt from the text (no logo, tables or fonts). Upload the original .docx in this step to keep the full layout.`}</p>`;
  const rd = $('#remDocs'); if (rd) rd.innerHTML = `<h3 style="margin:0 0 8px;font-size:14px">Download the remediated ${esc(A.docType)}</h3>${remHtml}`;
  renderSoaData();
  bindSoaBodyActions();
}

// Step 2 body actions are rebuilt with the card so they remain usable after every scan/render.
function bindSoaBodyActions() {
  const rs = $('#soaBodyRunScan'); if (rs) rs.onclick = () => { state.userScanned = true; runAudit(); };
  const ex = $('#soaBodyExtract'); if (ex) ex.onclick = extractSoaData;
  const cc = $('#soaBodyCross'); if (cc) cc.onclick = crossCheckSoaData;
}

/* ---------- Remediated documents ---------- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const remName = () => `${isSample() ? 'SAMPLE - ' : ''}Remediated ${state.A.docType}${state.A.client ? ' - ' + state.A.client.names.join(' & ') : ''}`;
const xe = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function storeZip(files) {
  const te = new TextEncoder(), parts = [], cds = []; let off = 0;
  for (const [name, data] of Object.entries(files)) {
    const nb = te.encode(name), crc = crc32(data), lh = new Uint8Array(30 + nb.length), l = new DataView(lh.buffer);
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint32(14, crc, true); l.setUint32(18, data.length, true); l.setUint32(22, data.length, true); l.setUint16(26, nb.length, true); lh.set(nb, 30);
    cds.push({ nb, crc, len: data.length, off }); parts.push(lh, data); off += lh.length + data.length;
  }
  const cs = off;
  for (const c of cds) { const h = new Uint8Array(46 + c.nb.length), d = new DataView(h.buffer); d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint32(16, c.crc, true); d.setUint32(20, c.len, true); d.setUint32(24, c.len, true); d.setUint16(28, c.nb.length, true); d.setUint32(42, c.off, true); h.set(c.nb, 46); parts.push(h); off += h.length; }
  const eo = new Uint8Array(22), ed = new DataView(eo.buffer); ed.setUint32(0, 0x06054b50, true); ed.setUint16(8, cds.length, true); ed.setUint16(10, cds.length, true); ed.setUint32(12, off - cs, true); ed.setUint32(16, cs, true); parts.push(eo);
  const out = new Uint8Array(off + 22); let q = 0; for (const a of parts) { out.set(a, q); q += a.length; } return out;
}
/* ---------- Remediated Word file: the fixes applied to your original .docx (as tracked changes or clean) ---------- */
// Only the changed text is touched. Everything else in the file (styles, tables, images, headers, footers) is copied unchanged.
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', XML_NS = 'http://www.w3.org/XML/1998/namespace';
const DOCX_SKIP = new Set(['pPr', 'rPr', 'del', 'moveFrom', 'instrText', 'delText', 'drawing', 'pict', 'AlternateContent', 'object', 'footnoteReference', 'endnoteReference', 'commentReference']);
const wAttr = (el, n) => el ? (el.getAttributeNS(W_NS, n) ?? el.getAttribute('w:' + n)) : null;
const wKids = (el, n) => Array.from(el.childNodes).filter(c => c.nodeType === 1 && c.localName === n);
// The characters of a paragraph in reading order, each tied to its text node and offset, read the same way as the importer
function paraChars(p) {
  const out = [];
  const walk = node => {
    for (const n of node.childNodes) {
      if (n.nodeType !== 1 || DOCX_SKIP.has(n.localName)) continue;
      const ln = n.localName;
      if (ln === 't') { const s = n.textContent; for (let i = 0; i < s.length; i++) out.push({ ch: s[i], t: n, o: i }); }
      else if (ln === 'tab') out.push({ ch: '\t', el: n });
      else if (ln === 'noBreakHyphen') out.push({ ch: '-', el: n });
      else if (ln === 'br') { if (wAttr(n, 'type') !== 'page') out.push({ ch: ' ', el: n }); }
      else if (ln !== 'lastRenderedPageBreak') walk(n);
    }
  };
  walk(p);
  return out;
}
// Same whitespace rules as the importer: body paragraphs ("p") and table cells / headers ("cell")
function normChars(chars, mode) {
  const kept = []; let prev = null;
  for (const c of chars) {
    let ch = c.ch;
    if (mode === 'cell') { if (/\s/.test(ch)) ch = ' '; } else if (ch === '\u00a0') ch = ' ';
    if (ch === ' ' && prev === ' ') continue;
    if (mode !== 'cell' && ch === '\t' && prev === '\t') continue;
    kept.push({ ...c, ch }); prev = ch;
  }
  while (kept.length && /\s/.test(kept[kept.length - 1].ch)) kept.pop();
  if (mode === 'cell') while (kept.length && /\s/.test(kept[0].ch)) kept.shift();
  return kept;
}
const unitText = chars => chars.map(c => c.ch).join('');
// Body blocks in the same order as the importer's lines
function docxUnits(doc) {
  const units = [];
  const walk = el => {
    for (const n of el.childNodes) {
      if (n.nodeType !== 1) continue;
      if (n.localName === 'p') units.push({ kind: 'p', el: n, block: n });
      else if (n.localName === 'tbl') { for (const tr of wKids(n, 'tr')) units.push({ kind: 'tr', el: tr, cells: wKids(tr, 'tc'), block: n }); units.push({ kind: 'gap', block: n }); }
      else if (n.localName === 'sdt') { const c = wKids(n, 'sdtContent')[0]; if (c) walk(c); }
      else if (n.localName === 'customXml') walk(n);
    }
  };
  walk(doc.getElementsByTagNameNS(W_NS, 'body')[0]);
  return units;
}
function cellChars(tc) {
  const out = [];
  for (const p of tc.getElementsByTagNameNS(W_NS, 'p')) { const k = normChars(paraChars(p), 'cell'); if (!k.length) continue; if (out.length) out.push({ ch: ' ', virtual: true, p }); out.push(...k); }
  return out;
}
// Give every run a single content element, so a run can be split cleanly
function splitRuns(container) {
  for (const r of Array.from(container.getElementsByTagNameNS(W_NS, 'r'))) {
    const content = Array.from(r.childNodes).filter(c => c.nodeType === 1 && c.localName !== 'rPr');
    if (content.length <= 1) continue;
    const rPr = wKids(r, 'rPr')[0];
    for (const c of content) { const nr = r.ownerDocument.createElementNS(W_NS, 'w:r'); if (rPr) nr.appendChild(rPr.cloneNode(true)); nr.appendChild(c.cloneNode(true)); r.parentNode.insertBefore(nr, r); }
    r.parentNode.removeChild(r);
  }
}
let trackId = 9000;
const trackDate = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const mkW = (doc, name) => doc.createElementNS(W_NS, 'w:' + name);
const tracked = (doc, name) => { const el = mkW(doc, name); el.setAttributeNS(W_NS, 'w:id', String(++trackId)); el.setAttributeNS(W_NS, 'w:author', 'APAI'); el.setAttributeNS(W_NS, 'w:date', trackDate()); return el; };
const runOf = n => { let r = n; while (r && r.localName !== 'r') r = r.parentNode; return r; };
function newRun(doc, refRun, text, asDeleted, bold) {
  const r = mkW(doc, 'r');
  const rPr = refRun && wKids(refRun, 'rPr')[0];
  if (rPr) r.appendChild(rPr.cloneNode(true)); else if (bold) { const p = mkW(doc, 'rPr'); p.appendChild(mkW(doc, 'b')); r.appendChild(p); }
  String(text).split('\t').forEach((piece, i) => {
    if (i) r.appendChild(mkW(doc, 'tab'));
    if (piece) { const t = mkW(doc, asDeleted ? 'delText' : 't'); t.setAttributeNS(XML_NS, 'xml:space', 'preserve'); t.textContent = piece; r.appendChild(t); }
  });
  return r;
}
// Replace characters [a, b) of a unit with newMid, as tracked changes or directly
function applyRegion(doc, chars, a, b, newMid, track, fallbackPara) {
  const dels = chars.slice(a, b).filter(c => c.t);
  const byNode = new Map();
  for (const c of dels) { if (!byNode.has(c.t)) byNode.set(c.t, []); byNode.get(c.t).push(c.o); }
  let ref = null, insertBefore = null, insertParent = null;
  for (const [t, offs] of byNode) {
    const s = Math.min(...offs), e = Math.max(...offs) + 1, run = runOf(t), parent = run.parentNode, txt = t.textContent;
    ref = ref || run;
    const before = s > 0 ? newRun(doc, run, txt.slice(0, s)) : null, after = e < txt.length ? newRun(doc, run, txt.slice(e)) : null;
    let delEl = null;
    if (track) { delEl = tracked(doc, 'del'); delEl.appendChild(newRun(doc, run, txt.slice(s, e), true)); }
    [before, delEl, after].filter(Boolean).forEach(x => parent.insertBefore(x, run));
    insertParent = parent; insertBefore = after || run.nextSibling;
    parent.removeChild(run);
  }
  if (!newMid) return true;
  if (!insertParent) {                                   // pure insertion: split at the insertion point
    const at = chars[a], prevC = chars[a - 1];
    if (at && at.t) {
      const run = runOf(at.t), txt = at.t.textContent, parent = run.parentNode;
      ref = run;
      if (at.o > 0) { parent.insertBefore(newRun(doc, run, txt.slice(0, at.o)), run); const rest = newRun(doc, run, txt.slice(at.o)); parent.insertBefore(rest, run); parent.removeChild(run); insertParent = parent; insertBefore = rest; }
      else { insertParent = parent; insertBefore = run; }
    } else if (at && at.el) { const run = runOf(at.el); ref = run; insertParent = run.parentNode; insertBefore = run; }
    else if (prevC && (prevC.t || prevC.el)) { const run = runOf(prevC.t || prevC.el); ref = run; insertParent = run.parentNode; insertBefore = run.nextSibling; }
    else { insertParent = (at && at.p) || (prevC && prevC.p) || fallbackPara; insertBefore = null; }
  }
  const nr = newRun(doc, ref, newMid);
  let node = nr;
  if (track) { node = tracked(doc, 'ins'); node.appendChild(nr); }
  insertParent.insertBefore(node, insertBefore);
  return true;
}
// The smallest changed span between two strings, widened to whole words so tracked changes read naturally
function diffRegion(o, n) {
  let p = 0; const max = Math.min(o.length, n.length);
  while (p < max && o[p] === n[p]) p++;
  let s = 0; while (s < max - p && o[o.length - 1 - s] === n[n.length - 1 - s]) s++;
  while (p > 0 && /[\w$%.,'’]/.test(o[p - 1])) p--;
  while (s > 0 && /[\w$%.,'’]/.test(o[o.length - s])) s--;
  return { a: p, b: o.length - s, mid: n.slice(p, n.length - s) };
}
// Line-level diff (longest common subsequence), with matching runs of deletions and insertions paired as replacements
// Myers' O((N+M)D) diff: returns eq / del / ins steps in order, or null if more than maxD lines differ
function myersDiff(A, B, maxD) {
  const N = A.length, M = B.length, max = N + M, off = max + 1, V = new Int32Array(2 * max + 3), trace = [];
  let D = -1;
  outer: for (let d = 0; d <= Math.min(max, maxD); d++) {
    trace.push(V.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = (k === -d || (k !== d && V[off + k - 1] < V[off + k + 1])) ? V[off + k + 1] : V[off + k - 1] + 1, y = x - k;
      while (x < N && y < M && A[x] === B[y]) { x++; y++; }
      V[off + k] = x;
      if (x >= N && y >= M) { D = d; break outer; }
    }
  }
  if (D < 0) return null;
  const out = []; let x = N, y = M;
  for (let d = D; d >= 0; d--) {
    const w = trace[d], get = kk => w[kk + d + 1], k = x - y;
    const pk = (k === -d || (k !== d && get(k - 1) < get(k + 1))) ? k + 1 : k - 1;
    const px = d === 0 ? 0 : get(pk), py = d === 0 ? 0 : px - pk;
    while (x > px && y > py) { x--; y--; out.push({ op: 'eq', i: x, j: y }); }
    if (d > 0) { if (x === px) { y--; out.push({ op: 'ins', j: y }); } else { x--; out.push({ op: 'del', i: x }); } }
  }
  return out.reverse();
}
function lineDiff(a, b) {
  const n = a.length, m = b.length; let h = 0;
  while (h < n && h < m && a[h] === b[h]) h++;
  let t = 0; while (t < n - h && t < m - h && a[n - 1 - t] === b[m - 1 - t]) t++;
  const A = a.slice(h, n - t), B = b.slice(h, m - t), N = A.length, M = B.length, ops = [];
  for (let k = 0; k < h; k++) ops.push({ op: 'eq', i: k, j: k });
  // Pair runs of deletions and insertions as replacements; identical lines are never a replacement
  let dq = [], iq = [];
  const flush = () => { const k = Math.min(dq.length, iq.length); for (let x = 0; x < k; x++) ops.push(A[dq[x] - h] === B[iq[x] - h] ? { op: 'eq', i: dq[x], j: iq[x] } : { op: 'rep', i: dq[x], j: iq[x] }); dq.slice(k).forEach(x => ops.push({ op: 'del', i: x })); iq.slice(k).forEach(y => ops.push({ op: 'ins', j: y })); dq = []; iq = []; };
  if (N * M > 6e6) {
    // Long documents: Myers' diff, whose cost grows with the number of changed lines rather than the document's length
    const edits = myersDiff(A, B, 3000);
    if (edits) { for (const e of edits) { if (e.op === 'eq') { flush(); ops.push({ op: 'eq', i: h + e.i, j: h + e.j }); } else if (e.op === 'del') dq.push(h + e.i); else iq.push(h + e.j); } flush(); }
    else for (let k = 0; k < Math.max(N, M); k++) ops.push(k < N && k < M ? (A[k] === B[k] ? { op: 'eq', i: h + k, j: h + k } : { op: 'rep', i: h + k, j: h + k }) : k < N ? { op: 'del', i: h + k } : { op: 'ins', j: h + k });
  }
  else {
    const W = M + 1, dp = new Uint32Array((N + 1) * W);
    for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) dp[i * W + j] = A[i] === B[j] ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
    let i = 0, j = 0;
    while (i < N || j < M) {
      if (i < N && j < M && A[i] === B[j]) { flush(); ops.push({ op: 'eq', i: h + i, j: h + j }); i++; j++; }
      else if (j < M && (i >= N || dp[i * W + j + 1] >= dp[(i + 1) * W + j])) { iq.push(h + j); j++; }
      else { dq.push(h + i); i++; }
    }
    flush();
  }
  for (let k = 0; k < t; k++) ops.push({ op: 'eq', i: n - t + k, j: m - t + k });
  return ops;
}
// Zip writing (deflate via the browser's CompressionStream; CRC-32 from crc32 above)
async function deflateRaw(u8) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); }
async function writeZip(entries) {
  const parts = [], central = []; let offset = 0;
  for (const e of entries) {
    const name = new TextEncoder().encode(e.name), crc = crc32(e.data), comp = await deflateRaw(e.data);
    const useComp = comp.length < e.data.length, body = useComp ? comp : e.data, method = useComp ? 8 : 0;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true); lh.setUint16(12, 0x21, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, body.length, true); lh.setUint32(22, e.data.length, true); lh.setUint16(26, name.length, true);
    parts.push(new Uint8Array(lh.buffer), name, body);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true); ch.setUint16(14, 0x21, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, body.length, true); ch.setUint32(24, e.data.length, true); ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
// Word comments signed "APAI": one per changed paragraph (with the reason) and one per inserted block (drafts)
const COMMENTS_CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml', COMMENTS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments';
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships', CT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const xparse = x => new DOMParser().parseFromString(x, 'application/xml');
async function addWordComments(zip, changed, xml, list) {
  if (!list.length) return 0;
  let cdoc = changed['word/comments.xml'] || (zip.files['word/comments.xml'] ? xparse(await zip.read('word/comments.xml')) : null);
  const isNew = !cdoc;
  if (isNew) cdoc = xparse(`<w:comments xmlns:w="${W_NS}"/>`);
  const used = [...cdoc.getElementsByTagNameNS(W_NS, 'comment'), ...xml.getElementsByTagNameNS(W_NS, 'commentRangeStart')].map(c => +wAttr(c, 'id') || 0);
  let id = Math.max(0, ...used) + 1;
  for (const c of list) {
    const cid = String(id++);
    const ce = mkW(cdoc, 'comment');
    ce.setAttributeNS(W_NS, 'w:id', cid); ce.setAttributeNS(W_NS, 'w:author', 'APAI'); ce.setAttributeNS(W_NS, 'w:initials', 'APAI'); ce.setAttributeNS(W_NS, 'w:date', trackDate());
    const p = mkW(cdoc, 'p'), r = mkW(cdoc, 'r'), t = mkW(cdoc, 't'); t.setAttributeNS(XML_NS, 'xml:space', 'preserve'); t.textContent = c.text;
    r.appendChild(t); p.appendChild(r); ce.appendChild(p); cdoc.documentElement.appendChild(ce);
    const rs = mkW(xml, 'commentRangeStart'); rs.setAttributeNS(W_NS, 'w:id', cid);
    const pPr = wKids(c.first, 'pPr')[0]; c.first.insertBefore(rs, pPr ? pPr.nextSibling : c.first.firstChild);
    const re = mkW(xml, 'commentRangeEnd'); re.setAttributeNS(W_NS, 'w:id', cid); c.last.appendChild(re);
    const rr = mkW(xml, 'r'), cr = mkW(xml, 'commentReference'); cr.setAttributeNS(W_NS, 'w:id', cid); rr.appendChild(cr); c.last.appendChild(rr);
  }
  changed['word/comments.xml'] = cdoc;
  const ct = changed['[Content_Types].xml'] || xparse(await zip.read('[Content_Types].xml'));
  if (!Array.from(ct.documentElement.childNodes).some(n => n.nodeType === 1 && n.getAttribute('PartName') === '/word/comments.xml')) {
    const o = ct.createElementNS(CT_NS, 'Override'); o.setAttribute('PartName', '/word/comments.xml'); o.setAttribute('ContentType', COMMENTS_CT); ct.documentElement.appendChild(o); changed['[Content_Types].xml'] = ct;
  }
  const relName = 'word/_rels/document.xml.rels', rels = changed[relName] || xparse(await zip.read(relName));
  const relList = Array.from(rels.getElementsByTagNameNS(REL_NS, 'Relationship'));
  if (!relList.some(r => r.getAttribute('Type') === COMMENTS_REL)) {
    const ids = new Set(relList.map(r => r.getAttribute('Id'))); let k = 1; while (ids.has('rId' + k)) k++;
    const rel = rels.createElementNS(REL_NS, 'Relationship'); rel.setAttribute('Id', 'rId' + k); rel.setAttribute('Type', COMMENTS_REL); rel.setAttribute('Target', 'comments.xml'); rels.documentElement.appendChild(rel); changed[relName] = rels;
  }
  return list.length;
}
// Why each line changed, and which drafts were inserted, for the APAI comments
function remediationNotes() {
  const why = new Map();
  const addWhy = (line, w) => { if (line === undefined) return; why.set(line, [...new Set([...(why.get(line) || []), ...(w || [])])]); };
  (state.fixNotes || []).forEach(n => addWhy(n.after, n.why));
  ((state.R && state.R.changes) || []).forEach(c => addWhy(c.after, c.why));
  const txt = String(state.text || ''), pos = x => { const i = x.text ? txt.indexOf(x.text) : -1; return i < 0 ? Infinity : i; };
  return { why, inserts: [...(state.insertLog || [])].sort((a, b) => pos(a) - pos(b) || (parseInt(String(a.id).replace(/\D/g, ''), 10) || 0) - (parseInt(String(b.id).replace(/\D/g, ''), 10) || 0)) };
}
const fixComment = (notes, line) => { const w = notes.why.get(line); return `APAI: ${w && w.length ? w.join('; ') : 'wording updated to resolve an audit finding'}. Tracked as a change: review, then accept or reject.`; };
const insertComment = (notes, lines) => {
  const n = s => String(s || '').replace(/\s+/g, ' ').trim(), block = n(lines.join(' '));
  // the "Our recommendation: …" line is unique to each draft; fall back to the whole text when it is not there
  const key = lines.map(l => l.trim()).find(l => /^Our recommendation:/i.test(l));
  // identical wording (one recommendation per client) has one draft each: take the next one not yet commented
  const used = notes._used || (notes._used = new Set());
  const pick = f => notes.inserts.find(x => !used.has(x) && f(x)) || notes.inserts.find(f);
  const hit = (key && pick(x => x.text && n(x.text).includes(n(key))))
    || (block.length >= 60 && pick(x => x.text && (n(x.text).includes(block) || block.includes(n(x.text).slice(0, 400)))));
  if (hit) used.add(hit);
  return hit ? `APAI: Updated. Supporting wording for ${hit.id} (${hit.area}) was inserted from the APAI drafting assistant on ${hit.when} and is tracked as a change. Complete any [TBC] items and review before issue.`
    : 'APAI: Text added. Tracked as a change: review, then accept or reject.';
};
async function buildRemediatedDocx(buf, finalText, track, notes) {
  notes = notes || { why: new Map(), inserts: [] };
  const cmts = [];                                     // comments to add (tracked copies only)
  let block = null;                                    // the run of consecutive inserted paragraphs
  const zip = await readZip(buf), parsed = await parseDocx(buf);
  const orig = parsed.text.split('\n'), fin = String(finalText).replace(/\r\n?/g, '\n').split('\n');
  const hfO = Number.isInteger(parsed.meta.hfStart) ? parsed.meta.hfStart : orig.length;
  const hfFi = fin.indexOf('WORD HEADER AND FOOTER TEXT'), hfF = hfO < orig.length && hfFi >= 0 ? hfFi : fin.length;
  const xml = new DOMParser().parseFromString(await zip.read('word/document.xml'), 'application/xml');
  const units = docxUnits(xml);
  if (units.length !== hfO) throw new Error('the Word file layout could not be matched to the audited text');
  const failed = []; let applied = 0;
  const ops = lineDiff(orig.slice(0, hfO), fin.slice(0, hfF));
  const body = xml.getElementsByTagNameNS(W_NS, 'body')[0];
  let anchor = null;                                       // block after which new paragraphs go
  const isHead = t => Object.values(DRAFT_HEADINGS).includes(t.trim()) || isHeadingText(t);
  const newPara = text => {
    const p = mkW(xml, 'p');
    if (track) { const pPr = mkW(xml, 'pPr'), rPr = mkW(xml, 'rPr'); rPr.appendChild(tracked(xml, 'ins')); pPr.appendChild(rPr); p.appendChild(pPr); }
    if (text) { const r = newRun(xml, null, text, false, isHead(text)); if (track) { const ins = tracked(xml, 'ins'); ins.appendChild(r); p.appendChild(ins); } else p.appendChild(r); }
    const after = anchor ? anchor.nextSibling : body.firstChild;
    const sect = Array.from(body.childNodes).find(c => c.localName === 'sectPr');
    body.insertBefore(p, after && after !== null ? after : (sect || null));
    anchor = p;
  };
  // One comment per inserted draft: the line comparison can split a draft where its blank lines meet blank paragraphs
  // already in the file, so a blank original paragraph does not end the block; a new draft's opening line does
  const draftStarts = new Set((notes.inserts || []).map(x => String(x.first || '').trim()).filter(Boolean));
  for (const o of ops) {
    if (o.op !== 'ins' && !(o.op === 'eq' && block && !String(orig[o.i] || '').trim())) block = null;
    if (o.op === 'ins' && block && block.lines.some(l => l.trim()) && draftStarts.has(String(fin[o.j] || '').trim())) block = null;
    if (o.op === 'eq') { anchor = units[o.i].block; continue; }
    if (o.op === 'ins') {
      newPara(fin[o.j]); applied++;
      if (track && anchor && anchor.localName === 'p') { if (!block) { block = { first: anchor, last: anchor, lines: [] }; cmts.push(block); } block.last = anchor; block.lines.push(fin[o.j]); }
      continue;
    }
    const u = units[o.i];
    if (o.op === 'del') {
      anchor = u.block;
      if (u.kind !== 'p') { if (u.kind === 'tr') failed.push(`Remove table row: "${orig[o.i].slice(0, 80)}"`); continue; }
      if (track) {
        for (const r of Array.from(u.el.getElementsByTagNameNS(W_NS, 'r'))) { if (r.parentNode.localName === 'del') continue; for (const t of wKids(r, 't')) { const d = mkW(xml, 'delText'); d.setAttributeNS(XML_NS, 'xml:space', 'preserve'); d.textContent = t.textContent; r.replaceChild(d, t); } const del = tracked(xml, 'del'); r.parentNode.insertBefore(del, r); del.appendChild(r); }
        let pPr = wKids(u.el, 'pPr')[0]; if (!pPr) { pPr = mkW(xml, 'pPr'); u.el.insertBefore(pPr, u.el.firstChild); }
        let rPr = wKids(pPr, 'rPr')[0]; if (!rPr) { rPr = mkW(xml, 'rPr'); pPr.appendChild(rPr); }
        rPr.appendChild(tracked(xml, 'del'));
        cmts.push({ first: u.el, last: u.el, text: 'APAI: text removed to resolve an audit finding. Tracked as a change: review, then accept or reject.' });
      } else u.el.parentNode.removeChild(u.el);
      applied++; continue;
    }
    // replacement
    anchor = u.block;
    const oldT = orig[o.i], newT = fin[o.j];
    if (oldT === newT) continue;                           // unchanged paragraph: never rewrite it
    if (u.kind === 'p') {
      splitRuns(u.el);
      const chars = normChars(paraChars(u.el), 'p');
      if (unitText(chars) !== oldT) { failed.push(`Change: "${oldT.slice(0, 60)}" to "${newT.slice(0, 60)}"`); continue; }
      const r = diffRegion(oldT, newT); applyRegion(xml, chars, r.a, r.b, r.mid, track, u.el); applied++;
      if (track) cmts.push({ first: u.el, last: u.el, text: fixComment(notes, newT) });
    } else if (u.kind === 'tr') {
      const oc = oldT.split('\t'), nc = newT.split('\t');
      if (oc.length !== nc.length || oc.length !== u.cells.length) { failed.push(`Table row: "${oldT.replace(/\t/g, ' | ').slice(0, 80)}" to "${newT.replace(/\t/g, ' | ').slice(0, 80)}"`); continue; }
      let ok = true;
      u.cells.forEach((tc, k) => {
        if (oc[k] === nc[k]) return;
        splitRuns(tc);
        const chars = cellChars(tc);
        if (unitText(chars) !== oc[k]) { ok = false; return; }
        const r = diffRegion(oc[k], nc[k]); applyRegion(xml, chars, r.a, r.b, r.mid, track, tc.getElementsByTagNameNS(W_NS, 'p')[0]);
      });
      if (ok) { applied++; const fp = u.cells.map((tc, k) => oc[k] !== nc[k] ? tc.getElementsByTagNameNS(W_NS, 'p')[0] : null).filter(Boolean); if (track && fp.length) cmts.push({ first: fp[0], last: fp[fp.length - 1], text: fixComment(notes, newT) }); }
      else failed.push(`Table row: "${oldT.replace(/\t/g, ' | ').slice(0, 80)}"`);
    } else { newPara(newT); applied++; }
  }
  // Header, footer and document title changes
  const changed = { 'word/document.xml': xml };
  const hfOld = orig.slice(hfO + 1), hfNew = fin.slice(hfF + 1);
  const hfParts = Object.keys(zip.files).filter(nm => /^word\/(?:header|footer)\d*\.xml$/.test(nm));
  for (let k = 0; k < Math.min(hfOld.length, hfNew.length); k++) {
    const o = hfOld[k], n = hfNew[k]; if (o === n) continue;
    if (/^Document (?:title|subject): /.test(o)) {
      const tag = /^Document (title|subject)/.exec(o)[1], core = changed['docProps/core.xml'] || new DOMParser().parseFromString(await zip.read('docProps/core.xml'), 'application/xml');
      const el = core.getElementsByTagNameNS('*', tag)[0]; if (el) { el.textContent = n.replace(/^Document (?:title|subject): /, ''); changed['docProps/core.xml'] = core; applied++; } continue;
    }
    let hit = false;
    for (const nm of hfParts) {
      const part = changed[nm] || new DOMParser().parseFromString(await zip.read(nm), 'application/xml');
      for (const p of Array.from(part.getElementsByTagNameNS(W_NS, 'p'))) {
        if (unitText(normChars(paraChars(p), 'cell')) !== o) continue;
        splitRuns(p); const chars = normChars(paraChars(p), 'cell'), r = diffRegion(o, n);
        applyRegion(part, chars, r.a, r.b, r.mid, track, p); changed[nm] = part; hit = true;
      }
    }
    if (hit) applied++; else failed.push(`Header/footer: "${o.slice(0, 60)}" to "${n.slice(0, 60)}"`);
  }
  cmts.forEach(c => { if (c.lines) c.text = insertComment(notes, c.lines); });
  const commented = track ? await addWordComments(zip, changed, xml, cmts.filter(c => c.first && c.last)) : 0;
  // Write the file: changed parts re-serialised (with their XML declaration), everything else copied byte for byte
  const ser = new XMLSerializer(), entries = [], DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const enc = d => new TextEncoder().encode(DECL + ser.serializeToString(d).replace(/^\s*<\?xml[^>]*\?>\s*/, ''));
  for (const nm of Object.keys(zip.files)) entries.push({ name: nm, data: changed[nm] ? enc(changed[nm]) : await zip.bytes(nm) });
  for (const nm of Object.keys(changed)) if (!zip.files[nm]) entries.push({ name: nm, data: enc(changed[nm]) });
  const blob = await writeZip(entries);
  // Self-check: read the new file back and compare it with the intended text
  const back = (await parseDocx(await blob.arrayBuffer())).text.split('\n').filter(l => l.trim()), want = fin.filter(l => l.trim());
  const missList = want.filter(l => !back.includes(l)), missing = missList.length;
  return { blob, applied, failed, verified: missing === 0, missing, missingText: missList.slice(0, 3).map(l => `"${l.replace(/\t/g, ' ').trim().slice(0, 50)}…"`), commented };
}

/* ---------- Remediated documents: always the original uploaded document compared with the final text ---------- */
// Final text = the working copy (fixes already applied, drafts inserted) plus any pending automatic fixes.
const finalText = () => (state.R && state.R.text) || state.text;
const cutHF = arr => { const k = arr.indexOf('WORD HEADER AND FOOTER TEXT'); return k >= 0 ? arr.slice(0, k) : arr; };
function remChangeCount() {
  const o = String(state.origText || state.text).split('\n'), f = String(finalText()).split('\n');
  return lineDiff(o, f).filter(x => x.op !== 'eq').length;
}
// For PDFs and pasted text: a new Word file built from the text, each change tracked and commented by APAI
function buildTextDocxDiff(track, notes) {
  const orig = cutHF(String(state.origText || state.text).split('\n')), fin = cutHF(String(finalText()).split('\n'));
  const ops = lineDiff(orig, fin), date = trackDate(); let id = 700000, cid = 0;
  const run = (t, tag, bold) => { const parts = String(t).split('\t').map((x, i) => (i ? '<w:tab/>' : '') + (x ? `<w:${tag} xml:space="preserve">${xe(x)}</w:${tag}>` : '')).join(''); return parts ? `<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}${parts}</w:r>` : ''; };
  const T = (n, inner) => `<w:${n} w:id="${++id}" w:author="APAI" w:date="${date}">${inner}</w:${n}>`;
  const head = t => isHeadingText(t) || Object.values(DRAFT_HEADINGS).includes(t.trim());
  const paras = [], comments = [];
  const comment = (fi, li, text) => { const c = ++cid; comments.push(`<w:comment w:id="${c}" w:author="APAI" w:initials="APAI" w:date="${date}"><w:p><w:r><w:t xml:space="preserve">${xe(text)}</w:t></w:r></w:p></w:comment>`); paras[fi].start.push(`<w:commentRangeStart w:id="${c}"/>`); paras[li].end.push(`<w:commentRangeEnd w:id="${c}"/><w:r><w:commentReference w:id="${c}"/></w:r>`); };
  const P = (pPr, body) => { paras.push({ pPr, body, start: [], end: [] }); return paras.length - 1; };
  if (isSample()) P('', run('SAMPLE DATA - NOT A CLIENT DOCUMENT', 't', true));
  for (const o of ops) {
    if (o.op === 'eq') { P('', run(orig[o.i], 't', head(orig[o.i]))); continue; }
    if (o.op === 'del') { if (!track) continue; const k = P(`<w:pPr><w:rPr>${T('del', '')}</w:rPr></w:pPr>`, T('del', run(orig[o.i], 'delText', head(orig[o.i])))); comment(k, k, 'APAI: text removed to resolve an audit finding. Tracked as a change: review, then accept or reject.'); continue; }
    if (o.op === 'ins') {
      const t = fin[o.j]; P(track ? `<w:pPr><w:rPr>${T('ins', '')}</w:rPr></w:pPr>` : '', track ? T('ins', run(t, 't', head(t))) : run(t, 't', head(t)));
      continue;
    }
    const oldT = orig[o.i], newT = fin[o.j], r = diffRegion(oldT, newT), b = head(newT);
    const k = P('', run(oldT.slice(0, r.a), 't', b) + (track ? (r.b > r.a ? T('del', run(oldT.slice(r.a, r.b), 'delText', b)) : '') + (r.mid ? T('ins', run(r.mid, 't', b)) : '') : run(r.mid, 't', b)) + run(oldT.slice(r.b), 't', b));
    if (track) comment(k, k, fixComment(notes, newT));
  }
  // comments for blocks of inserted paragraphs (drafts)
  if (track) {
    const blocks = []; let cur = null;
    ops.forEach(o => { if (o.op === 'ins') { if (!cur) { cur = { lines: [] }; blocks.push(cur); } cur.lines.push(fin[o.j]); } else cur = null; });
    let pi = isSample() ? 1 : 0, bi = 0; cur = null; const ranges = [];
    ops.forEach(o => { if (o.op === 'del' && !track) return; if (o.op === 'ins') { if (!cur) { cur = { f: pi, l: pi, lines: blocks[bi++].lines }; ranges.push(cur); } cur.l = pi; } else cur = null; pi++; });
    ranges.forEach(rg => comment(rg.f, rg.l, insertComment(notes, rg.lines)));
  }
  const body = paras.map(p => `<w:p>${p.pPr}${p.start.join('')}${p.body}${p.end.join('')}</w:p>`).join('');
  const te = new TextEncoder(), W = `xmlns:w="${W_NS}"`, list = comments.filter(Boolean);
  const files = {
    '[Content_Types].xml': te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${CT_NS}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${list.length ? `<Override PartName="/word/comments.xml" ContentType="${COMMENTS_CT}"/>` : ''}</Types>`),
    '_rels/.rels': te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
    'word/document.xml': te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}</w:body></w:document>`),
  };
  if (list.length) {
    files['word/_rels/document.xml.rels'] = te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${COMMENTS_REL}" Target="comments.xml"/></Relationships>`);
    files['word/comments.xml'] = te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments ${W}>${list.join('')}</w:comments>`);
  }
  return { out: storeZip(files), changes: ops.filter(o => o.op !== 'eq').length, commented: list.length };
}
const WORD_VIEW_TIP = 'In Word, choose Review > All Markup to see the changes inline (Simple Markup shows only a red line in the margin), and Review > Show Comments for the APAI notes.';
async function downloadRemediated(track) {
  const set = m => { document.querySelectorAll('#remDocStatus').forEach(x => { x.textContent = m; }); };
  const save = (data, suffix) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })); a.download = `${remName()}${suffix}.docx`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); return a.download; };
  const notes = remediationNotes();
  try {
    if (state.docBuf) {
      set('Building the remediated Word file...');
      const r = await buildRemediatedDocx(state.docBuf.slice(0), finalText(), track, notes);
      const name = save(r.blob, track ? ' (tracked changes)' : ' (clean)');
      set(`Downloaded "${name}": ${r.applied} change${r.applied === 1 ? '' : 's'} compared with your uploaded file${track ? `, each tracked, with ${r.commented} APAI comment${r.commented === 1 ? '' : 's'}` : ''}. Re-read check: ${r.verified ? 'every change is in place.' : `${r.missing} paragraph${r.missing === 1 ? '' : 's'} did not read back as expected; find ${r.missing === 1 ? 'it' : 'them'} in Word with Ctrl+F: ${(r.missingText || []).join(', ')}${r.missing > 3 ? ' and others' : ''}.`}${r.failed.length ? ` Not applied (${r.failed.length}): ${r.failed.slice(0, 4).join('; ')}${r.failed.length > 4 ? '; ...' : ''}. Make these by hand.` : ''} ${track ? WORD_VIEW_TIP : ''}`);
    } else {
      const r = buildTextDocxDiff(track, notes);
      const name = save(r.out, track ? ' (tracked changes, text only)' : ' (clean, text only)');
      set(`Downloaded "${name}": rebuilt from the text, so the original layout (logo, tables, fonts, headers) is not kept. ${r.changes} change${r.changes === 1 ? '' : 's'}${track ? `, each tracked, with ${r.commented} APAI comment${r.commented === 1 ? '' : 's'}. ${WORD_VIEW_TIP}` : ' applied.'}`);
    }
  } catch (err) { set(`Could not build the Word file: ${err.message}`); }
}
function printRemediated() {
  const hl = !($('#remHighlight') && !$('#remHighlight').checked), E = esc;
  const orig = cutHF(String(state.origText || state.text).split('\n')), fin = cutHF(String(finalText()).split('\n'));
  const ops = lineDiff(orig, fin), heads = t => isHeadingText(t) || Object.values(DRAFT_HEADINGS).includes(t.trim());
  let n = 0;
  const html = ops.map(o => {
    if (o.op === 'eq') { const t = orig[o.i]; return t.trim() ? (heads(t) ? `<h3>${E(t)}</h3>` : `<p>${E(t)}</p>`) : ''; }
    n++;
    if (o.op === 'del') return hl ? `<p><del>${E(orig[o.i])}</del></p>` : '';
    if (o.op === 'ins') { const t = fin[o.j]; if (!t.trim()) return ''; const x = hl ? `<mark>${E(t)}</mark>` : E(t); return heads(t) ? `<h3>${x}</h3>` : `<p>${x}</p>`; }
    const r = diffRegion(orig[o.i], fin[o.j]), x = hl ? `${E(orig[o.i].slice(0, r.a))}${r.b > r.a ? `<del>${E(orig[o.i].slice(r.a, r.b))}</del>` : ''}<mark>${E(r.mid)}</mark>${E(orig[o.i].slice(r.b))}` : E(fin[o.j]);
    return heads(fin[o.j]) ? `<h3>${x}</h3>` : `<p>${x}</p>`;
  }).join('');
  const sample = isSample();
  const css = 'body{font:12pt/1.4 Georgia,serif;max-width:720px;margin:24px auto;color:#000}p{white-space:pre-wrap;margin:0 0 8px;tab-size:4}h3{margin:16px 0 6px}mark{background:#fde68a}del{color:#9f1239}.top{font:10pt sans-serif;border:1px solid #999;padding:6px;margin-bottom:16px}.top.s{border:2px solid #b45309;background:#fef3c7}';
  const head = `<div class="top${sample ? ' s' : ''}">${sample ? 'SAMPLE DATA - NOT A CLIENT DOCUMENT. ' : ''}Remediated ${E(state.A.docType)} (text only, produced by APAI ${new Date().toLocaleString('en-AU')}). ${n} change${n === 1 ? '' : 's'} compared with the uploaded document${hl ? ', highlighted' : ''}. Review every change before issue.</div>`;
  const fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;left:-9999px;width:800px;height:600px;'; document.body.appendChild(fr);
  fr.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>${E(remName())}</title><style>${css}</style></head><body>${head}${html}</body></html>`;
  fr.onload = () => { fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 60000); };
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-remact]'); if (!b || b.disabled) return;
  const a = b.dataset.remact; if (a === 'print') printRemediated(); else downloadRemediated(a === 'docx' || a === 'tdocx');
});

/* ---------- The APAI shield: red until a client document is audited with no critical or major issues left ---------- */
let scanTransitionBusy = false;
function shieldSvgMarkup() {
  const src = document.getElementById('apaiShield');
  return src ? src.outerHTML.replace('id="apaiShield"', 'aria-hidden="true"') : '';
}
function playScanCompletion() {
  const hero = document.getElementById('scanHero'), icon = document.getElementById('scanHeroIcon'), card = document.getElementById('scanHeroCard'), target = document.getElementById('shieldWrap');
  if (!hero || !icon || !card || !target || scanTransitionBusy) return;
  scanTransitionBusy = true;
  icon.innerHTML = shieldSvgMarkup();
  const svg = icon.querySelector('svg');
  if (svg) { svg.classList.remove('is-red'); svg.classList.add('is-green'); svg.setAttribute('width','108'); svg.setAttribute('height','126'); }
  hero.classList.remove('leaving','done'); hero.setAttribute('aria-hidden','false'); hero.classList.add('on');
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finish = () => { hero.classList.remove('on','leaving'); hero.classList.add('done'); setTimeout(() => { hero.classList.remove('done'); hero.setAttribute('aria-hidden','true'); scanTransitionBusy = false; }, 460); };
  if (reduced) { setTimeout(finish, 950); return; }
  setTimeout(() => {
    const a = card.getBoundingClientRect(), b = target.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    const bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const sx = a.width ? b.width / a.width : .3;
    hero.style.setProperty('--whoosh-x', `${bx - ax}px`); hero.style.setProperty('--whoosh-y', `${by - ay}px`); hero.style.setProperty('--whoosh-scale', `${Math.max(.12, Math.min(.42, sx))}`);
    hero.classList.add('leaving');
    setTimeout(finish, 820);
  }, 1050);
}
function setShield() {
  const el = document.getElementById('apaiShield'), wrap = document.getElementById('shieldWrap'); if (!el) return;
  const green = !!state.userScanned, was = el.classList.contains('is-green');
  [el, wrap].forEach(x => { if (x) { x.classList.toggle('is-green', green); x.classList.toggle('is-red', !green); } });
  if (green && !was && wrap) { wrap.classList.remove('ignite'); void wrap.offsetWidth; wrap.classList.add('ignite'); setTimeout(() => wrap.classList.remove('ignite'), 1000); playScanCompletion(); }
  const msg = green ? 'Scan complete' : 'Not scanned yet: upload or paste a document and run the scan';
  el.setAttribute('aria-label', msg); el.querySelector('title').textContent = msg;
}
