/* APAI | js/ui/documents.js
 * Owns: Document intake: PDF, OCR, Markdown view, source documents and SOA data extraction.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- PDF reading (PDF.js, downloaded on first use) ---------- */
const PDFJS_BASES = ['https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/', 'https://cdn.jsdelivr.net/npm/pdfjs-dist@5.6.205/legacy/build/'];
let pdfLibP = null;
function loadPdfJs() {
  if (!pdfLibP) pdfLibP = (async () => {
    for (const base of PDFJS_BASES) {
      try { const lib = await import(base + 'pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs'; return lib; } catch (_) { /* try next */ }
    }
    pdfLibP = null;
    throw new Error('the PDF reader could not be downloaded (an internet connection is needed the first time)');
  })();
  return pdfLibP;
}
async function parsePdf(buf) {
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
  const lines = [], pages = []; let chars = 0;
  for (let p = 1; p <= pdf.numPages; p++) {
    const tc = await (await pdf.getPage(p)).getTextContent();
    const rows = [];
    for (const it of tc.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let row = rows.find(r => Math.abs(r.y - y) < 3); if (!row) { row = { y, items: [] }; rows.push(row); }
      row.items.push({ x, s: it.str, w: it.width || 0 });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x);
      let line = '', end = null;
      for (const it of r.items) {
        if (end !== null) { const gap = it.x - end; if (gap > 18) line += '\t'; else if (gap > 1.5 && !/\s$/.test(line) && !/^\s/.test(it.s)) line += ' '; }
        line += it.s; end = it.x + it.w;
      }
      line = line.replace(/[ \u00a0]+/g, ' ').trimEnd();
      if (line.trim()) { lines.push(line); pages.push(p); chars += line.length; }
    }
    lines.push(''); pages.push(p);
  }
  return { text: lines.join('\n'), meta: { pageOfLine: pages, pageSource: 'the PDF page numbers', pdf: { pageCount: pdf.numPages, scanned: chars < pdf.numPages * 40 } } };
}
/* ---------- v96: OCR for scanned PDFs and images (Tesseract.js, downloaded on first use; the document itself never leaves this device) ---------- */
const TESS_LANG = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int';
const TESS_BASES = [
  { lib: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/', core: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/', lang: TESS_LANG },
  { lib: 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/', core: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5/', lang: TESS_LANG }
];
const OCR_MAX_PAGES = 30;
let ocrWorkerP = null;
const ocrNote = msg => { state.srcStatus = msg; try { render(); } catch (_) { /* the page may not be drawn yet */ } };
function loadScriptOnce(url) {
  return new Promise((res, rej) => {
    if (window.Tesseract) return res();
    const s = document.createElement('script'); s.src = url; s.async = true; s.onload = () => res(); s.onerror = () => rej(new Error('script download failed')); document.head.appendChild(s);
  });
}
function getOcrWorker() {
  if (!ocrWorkerP) ocrWorkerP = (async () => {
    for (const b of TESS_BASES) {
      try {
        await loadScriptOnce(b.lib + 'tesseract.min.js');
        const w = await window.Tesseract.createWorker('eng', 1, { workerPath: b.lib + 'worker.min.js', corePath: b.core, langPath: b.lang, gzip: true });
        await w.setParameters({ preserve_interword_spaces: '1' });
        return w;
      } catch (_) { /* try the next source */ }
    }
    ocrWorkerP = null;
    throw new Error('the OCR reader could not be downloaded (an internet connection is needed the first time)');
  })();
  return ocrWorkerP;
}
// Word boxes -> lines of text. Words on the same row are one line; a wide gap becomes a tab, so tables keep their columns (the same layout the PDF reader produces).
function ocrWordsToLines(words) {
  const ws = (words || []).filter(w => w && String(w.text || '').trim() && w.bbox).map(w => ({ t: String(w.text).trim(), x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1, c: typeof w.confidence === 'number' ? w.confidence : 100 }));
  if (!ws.length) return [];
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 0; };
  const mh = med(ws.map(w => w.y1 - w.y0)) || 12, cws = ws.filter(w => w.t.length >= 3).map(w => (w.x1 - w.x0) / w.t.length), cw = med(cws) || mh * 0.5;
  ws.sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
  const rows = [];
  for (const w of ws) {
    const cy = (w.y0 + w.y1) / 2, last = rows[rows.length - 1];
    if (last && Math.abs(last.cy - cy) < mh * 0.6) { last.ws.push(w); last.cy = last.ws.reduce((a, x) => a + (x.y0 + x.y1) / 2, 0) / last.ws.length; }
    else rows.push({ cy, ws: [w] });
  }
  const gapTab = Math.max(cw * 2.6, mh * 1.6);
  return rows.map(r => {
    r.ws.sort((a, b) => a.x0 - b.x0);
    let line = '', prev = null;
    for (const w of r.ws) {
      if (prev) { const gap = w.x0 - prev.x1; line += gap > gapTab ? '\t' : (gap > cw * 0.25 ? ' ' : ''); }
      line += w.t; prev = w;
    }
    const conf = r.ws.reduce((a, w) => a + w.c, 0) / r.ws.length, weak = r.ws.filter(w => w.c < 55 && /\d/.test(w.t)).length;
    return { text: line.replace(/[ \u00a0]+\t/g, '\t').trimEnd(), conf: Math.round(conf), weak, x: r.ws[0].x0 };
  }).filter(l => l.text.trim());
}
// pages: [[lines of page 1], [lines of page 2] …] -> the same { text, meta } shape every other reader returns
function ocrPagesToDoc(pages, extra = {}) {
  const lines = [], pageOf = [], low = []; let sum = 0, n = 0;
  pages.forEach((pl, pi) => {
    pl.forEach(l => { lines.push(l.text); pageOf.push(pi + 1); sum += l.conf; n++; if (l.conf < 75 || l.weak) low.push({ line: lines.length, page: pi + 1, conf: l.conf, text: l.text.slice(0, 140) }); });
    lines.push(''); pageOf.push(pi + 1);
  });
  return { text: lines.join('\n'), meta: { pageOfLine: pageOf, pageSource: 'the scanned page numbers', ocr: { pages: pages.length, avg: n ? Math.round(sum / n) : 0, low }, ...extra } };
}
async function ocrCanvas(canvas) {
  const w = await getOcrWorker(), r = await w.recognize(canvas), d = r.data || {};
  const words = d.words || (d.blocks || []).flatMap(b => (b.paragraphs || []).flatMap(p => (p.lines || []).flatMap(l => l.words || [])));
  return ocrWordsToLines(words);
}
function canvasFromBitmap(bm, maxW = 3000, minW = 1600) {
  let sc = 1; if (bm.width < minW) sc = Math.min(2.5, minW / bm.width); if (bm.width * sc > maxW) sc = maxW / bm.width;
  const c = document.createElement('canvas'); c.width = Math.round(bm.width * sc); c.height = Math.round(bm.height * sc);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); try { g.filter = 'grayscale(1) contrast(1.15)'; } catch (_) { /* older browsers */ }
  g.drawImage(bm, 0, 0, c.width, c.height); return c;
}
async function ocrImageFile(f) {
  ocrNote(`Reading ${f.name} with OCR (the first time also downloads the reader)…`);
  const bm = await createImageBitmap(f, { imageOrientation: 'from-image' }).catch(() => { throw new Error('this image format cannot be opened by the browser (use PNG, JPG or WebP; convert iPhone HEIC photos first)'); });
  const lines = await ocrCanvas(canvasFromBitmap(bm));
  if (!lines.length) throw new Error('no text could be read from the image');
  const doc = ocrPagesToDoc([lines], { fileName: f.name });
  return { ...doc, info: `Image read by OCR, average confidence ${doc.meta.ocr.avg}%${doc.meta.ocr.low.length ? `, ${doc.meta.ocr.low.length} line${doc.meta.ocr.low.length > 1 ? 's' : ''} to check` : ''}. Check the converted text before relying on it` };
}
async function ocrPdfBuffer(buf, name) {
  const lib = await loadPdfJs(), pdf = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise, total = Math.min(pdf.numPages, OCR_MAX_PAGES), pages = [];
  for (let p = 1; p <= total; p++) {
    ocrNote(`Reading ${name} with OCR: page ${p} of ${total}${p === 1 ? ' (the first time also downloads the reader)' : ''}…`);
    const page = await pdf.getPage(p), vp0 = page.getViewport({ scale: 1 }), scale = Math.min(3.2, Math.max(1.6, 2200 / vp0.width)), vp = page.getViewport({ scale });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    pages.push(await ocrCanvas(c));
  }
  const doc = ocrPagesToDoc(pages, { fileName: name, pdf: { pageCount: pdf.numPages, scanned: true, ocr: true } });
  doc.info = `PDF, ${pdf.numPages} page${pdf.numPages > 1 ? 's' : ''}, scanned: read by OCR${pdf.numPages > total ? ` (first ${total} pages only)` : ''}, average confidence ${doc.meta.ocr.avg}%${doc.meta.ocr.low.length ? `, ${doc.meta.ocr.low.length} line${doc.meta.ocr.low.length > 1 ? 's' : ''} to check` : ''}. Check the converted text before relying on it`;
  return doc;
}

/* ---------- v96: Markdown view of any converted document ---------- */
function toMarkdown(text, pageOfLine) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/\u00a0/g, ' ').replace(/\u2028/g, ' ').replace(/[ ]+$/g, ''));
  const out = [], esc = s => String(s).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
  const paged = Array.isArray(pageOfLine) && pageOfLine.length === lines.length;
  let i = 0, lastPage = null, firstHead = true;
  const isTab = l => l.includes('\t') && l.split('\t').filter(c => c.trim()).length >= 2;
  const bulletRe = /^\s*[•·▪◦●\-–*]\s+/, glyph = s => s.replace(/^\s*☐\s*/, '[ ] ').replace(/^\s*[☒☑]\s*/, '[x] ');
  const para = [];
  const flush = () => { if (para.length) { out.push(para.join(' ')); out.push(''); para.length = 0; } };
  while (i < lines.length) {
    const l = lines[i];
    if (paged && pageOfLine[i] !== lastPage) { if (lastPage !== null && out.length) { flush(); out.push('---', ''); } lastPage = pageOfLine[i]; out.push(`<!-- page ${lastPage} -->`, ''); }
    if (!l.trim()) { flush(); i++; continue; }
    if (isTab(l)) {                                   // a run of tab-separated lines is a table
      flush(); const rows = [];
      while (i < lines.length && lines[i].trim() && isTab(lines[i]) && !(paged && pageOfLine[i] !== lastPage)) { rows.push(lines[i].split('\t').map(c => c.trim())); i++; }
      const cols = Math.max(...rows.map(r => r.length)), norm = rows.map(r => { const c = r.slice(); while (c.length < cols) c.push(''); return c.map(esc); });
      const keep = norm[0].map((_, k) => norm.some(r => r[k] !== '')), nk = norm.map(r => r.filter((_, k) => keep[k])); norm.length = 0; nk.forEach(r => norm.push(r));
      const first = norm[0], numeric = first.some(c => /\$|\d{3}/.test(c)), header = numeric ? first.map((_, k) => `Column ${k + 1}`) : first, body = numeric ? norm : norm.slice(1);
      out.push(`| ${header.join(' | ')} |`, `| ${header.map(() => '---').join(' | ')} |`); body.forEach(r => out.push(`| ${r.join(' | ')} |`)); out.push(''); continue;
    }
    const t = l.trim(), next = lines[i + 1] || '', words = t.split(/\s+/).length;
    const headLike = words <= 9 && !/[.,;:!?]$/.test(t) && !/\$|\d{4,}/.test(t) && /^[A-Z0-9]/.test(t) && !bulletRe.test(t) && (i === 0 || !lines[i - 1].trim() || /^[A-Z][A-Z\s&/-]+$/.test(t));
    if (headLike && (firstHead || /^[A-Z][A-Z0-9\s&/,'’-]{3,}$/.test(t) || (next.trim() === '' || isTab(next) || bulletRe.test(next)))) { flush(); out.push(`${firstHead ? '#' : '##'} ${esc(t)}`, ''); firstHead = false; i++; continue; }
    if (bulletRe.test(l)) { flush(); out.push(`- ${glyph(l.replace(bulletRe, ''))}`); i++; if (!bulletRe.test(lines[i] || '')) out.push(''); continue; }
    if (/^\s*[☐☒☑]/.test(l)) { flush(); out.push(`- ${glyph(l)}`); i++; if (!/^\s*[☐☒☑]/.test(lines[i] || '')) out.push(''); continue; }
    if (para.length && /^[a-z(]/.test(t) && !/[.!?:]$/.test(para[para.length - 1])) { para[para.length - 1] += ' ' + t; i++; continue; }   // a line that continues the previous sentence
    flush(); para.push(t); i++;
  }
  flush();
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
/* ---------- v96: converted-text preview, editing and Markdown export ---------- */
function mdFileName(n) { return String(n || 'document').replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[^\w .-]+/g, '').trim() + '.md'; }
function saveTextFile(text, name, mime) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime || 'text/markdown;charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
function previewHtml() {
  const pv = state.preview; if (!pv) return '';
  const d = state.sources.find(x => x.id === pv.id); if (!d) { state.preview = null; return ''; }
  const draft = pv.draft != null ? pv.draft : d.text, dirty = pv.draft != null && pv.draft !== d.text, o = d.meta && d.meta.ocr;
  const tabs = [['text', 'Converted text'], ['md', 'Markdown']].concat(o && o.low.length ? [['low', `Lines to check (${o.low.length})`]] : []);
  let body = '';
  if (pv.tab === 'md') {
    body = `<div class="actions" style="margin:6px 0"><button class="btn" data-pcopy="1">Copy Markdown</button><button class="btn" data-pdl="1">Download .md</button><small class="note">Built from the text on the left tab${dirty ? ', including your unsaved edits' : ''}. Tables become Markdown tables.</small></div><textarea readonly rows="16" style="width:100%;font-family:ui-monospace,Consolas,monospace;font-size:12px" aria-label="Markdown view">${esc(toMarkdown(draft, dirty ? null : d.meta && d.meta.pageOfLine))}</textarea>`;
  } else if (pv.tab === 'low') {
    body = `<p class="note" style="margin:6px 0">The OCR reader was less sure of these lines (or of numbers in them). Check them against the original, then fix them on the Converted text tab.</p><table class="facts" style="width:100%"><thead><tr><th>Page</th><th>Confidence</th><th>Text read</th></tr></thead><tbody>${o.low.map(l => `<tr><td>${l.page}</td><td>${l.conf}%</td><td>${esc(l.text)}</td></tr>`).join('')}</tbody></table>`;
  } else {
    body = `<p class="note" style="margin:6px 0">This is exactly what the tool reads for facts${o ? `. Scanned page read by OCR, average confidence ${o.avg}%` : ''}. Tabs separate table columns. Correct anything misread, then apply.</p><textarea data-pdraft="1" rows="16" style="width:100%;font-family:ui-monospace,Consolas,monospace;font-size:12px;white-space:pre" wrap="off" aria-label="Converted text">${esc(draft)}</textarea><div class="actions" style="margin-top:6px"><button class="btn" data-papply="1"${dirty ? '' : ' disabled'}>Apply edits and re-read facts</button><button class="xbtn" data-prevert="1"${dirty ? '' : ' disabled'}>Discard edits</button></div>`;
  }
  return `<div class="fcard" id="srcPreview"><div class="actions" style="justify-content:space-between"><h3 style="margin:0">${esc(d.name)}</h3><button class="xbtn" data-pclose="1">Close</button></div><div class="actions" role="tablist" style="margin:6px 0">${tabs.map(([k, l]) => `<button class="xbtn" role="tab" aria-selected="${pv.tab === k}" data-ptab="${k}"${pv.tab === k ? ' style="font-weight:700;text-decoration:underline"' : ''}>${esc(l)}</button>`).join('')}</div>${body}</div>`;
}
function previewClick(t) {
  const pv = state.preview;
  if (t.dataset.view) { state.preview = pv && pv.id === t.dataset.view ? null : { id: t.dataset.view, tab: 'text', draft: null }; renderSources(); return true; }
  if (!pv) return false;
  const d = state.sources.find(x => x.id === pv.id);
  if (t.dataset.pclose) { state.preview = null; renderSources(); return true; }
  if (t.dataset.ptab) { pv.tab = t.dataset.ptab; renderSources(); return true; }
  if (t.dataset.prevert) { pv.draft = null; renderSources(); return true; }
  if (t.dataset.pcopy && d) { const md = toMarkdown(pv.draft != null ? pv.draft : d.text, pv.draft != null ? null : d.meta && d.meta.pageOfLine); (navigator.clipboard ? navigator.clipboard.writeText(md) : Promise.reject()).then(() => { state.srcStatus = 'Markdown copied.'; }, () => { const ta = $('#srcPreview textarea'); if (ta) { ta.select(); document.execCommand && document.execCommand('copy'); } state.srcStatus = 'Markdown copied.'; }).finally(renderSources); return true; }
  if (t.dataset.pdl && d) { saveTextFile(toMarkdown(pv.draft != null ? pv.draft : d.text, pv.draft != null ? null : d.meta && d.meta.pageOfLine), mdFileName(d.name)); return true; }
  if (t.dataset.papply && d && pv.draft != null) {
    const before = d.text.split('\n').length; d.text = pv.draft;
    if (d.meta && d.meta.pageOfLine && pv.draft.split('\n').length !== before) { d.meta = { ...d.meta, pageOfLine: null }; }
    d.meta = { ...d.meta, edited: true }; if (!/edited by you/.test(d.info)) d.info += ' (text edited by you)';
    d.type = classifyDoc(d.name, d.text); delete state.aiFacts[d.id]; delete state.aiProg[d.id]; pv.draft = null;
    state.srcStatus = 'Edits applied. The facts were read again from the corrected text.'; runAudit(); return true;
  }
  return false;
}
async function readAnyFile(f) {
  if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name) || /^image\//.test(f.type || '')) return await ocrImageFile(f);
  if (/\.docx$/i.test(f.name)) { const r = await parseDocx(await f.arrayBuffer()); r.meta.fileName = f.name; const d = r.meta.docx;
    return { ...r, info: `Word, ${d.pageCount} page${d.pageCount > 1 ? 's' : ''}${d.tracked ? `, ${d.tracked} tracked changes` : ''}${d.comments ? `, ${d.comments} comments` : ''}` }; }
  if (/\.pdf$/i.test(f.name)) { const buf = await f.arrayBuffer(); const r = await parsePdf(buf.slice(0)); r.meta.fileName = f.name; const d = r.meta.pdf;
    if (d.scanned) { try { return await ocrPdfBuffer(buf, f.name); } catch (e) { d.ocrError = e.message; } }
    return { ...r, info: `PDF, ${d.pageCount} page${d.pageCount > 1 ? 's' : ''}${d.scanned ? '. Looks scanned: little or no text could be read (OCR failed: ' + (d.ocrError || 'not available') + ')' : ''}` }; }
  if (/\.doc$/i.test(f.name)) throw new Error('old .doc files are not supported. Save it as .docx or PDF first');
  const t = await f.text();
  return { text: t, meta: { fileName: f.name }, info: `Text, ${t.split('\n').length} lines` };
}

/* ---------- Step 1: source documents ---------- */
const SAMPLE_FACTFIND = `CONFIDENTIAL FACT FIND
Personal details
Name\tRobert Taylor
Date of birth\t14/02/1972
Relationship status\tMarried
Dependants\t2
Occupation\tOperations Manager
Employer\tCoastal Logistics Pty Ltd
Gross annual salary\t$152,000
Target retirement age\t67

Superannuation
AustralianSuper balance $538,900 as at 30 June 2026
Insurance held inside AustralianSuper: Life cover $750,000 and TPD $500,000

Liabilities
Home loan $310,000 with Westpac

Goals and objectives
- Retire at 67 with an income of $80,000 a year
- Pay off the home loan before retirement
- Make sure Karen and the children are protected if something happens

Risk profile result: Balanced (70% growth)`;
const SAMPLE_REQUEST = `SOA REQUEST - PARAPLANNING INSTRUCTIONS
Client: Robert Taylor
Advice required:
- Rollover AustralianSuper to Macquarie Wrap
- Salary sacrifice $15,000 p.a.
- Review insurance needs
- Estate planning: binding death benefit nomination
Ongoing advice fee: $3,500 p.a.`;
Object.assign(state, { sources: [], factEdits: {}, factRemoved: new Set(), aiFacts: {}, aiProg: {}, F: null, srcStatus: '', readClock: { totalMs: 0, runStart: null, cur: null }, aiSummary: null, listEdits: {}, manualFacts: {} });
let srcSeq = 0;
const srcText = s => !s ? '' : `${s.doc}${s.page ? `, page ${s.page}` : ''}${s.ai ? ' (External AI)' : ''}${s.evidence ? `: ${s.evidence}` : ''}`;
function computeFacts() { state.F = state.sources.length ? resolveFacts(state.sources, state.settings, { edits: state.factEdits, removed: state.factRemoved, ai: state.aiFacts, listEdits: state.listEdits, manual: state.manualFacts }) : null; }
const FIELD_HINT = { name: 'first and last name, e.g. Linda Miller', dob: 'dd/mm/yyyy, e.g. 14/02/1972', age: 'a number, e.g. 56', marital: 'Married, Single, De facto, Divorced, Separated or Widowed', dependants: 'a number, e.g. 2',
  occupation: 'e.g. Operations Manager', salary: 'e.g. $152,000', retireAge: 'e.g. 67', riskProfile: 'e.g. Balanced, or 70% growth' };
function addSource(name, text, meta, info) {
  state.sources.push({ id: 'd' + (++srcSeq), name, type: classifyDoc(name, text), text, meta: meta || {}, info: info || '' });
}
function rawOf(f) { return f.key === 'salary' ? fmt$(f.value) : f.key === 'riskProfile' ? f.display.replace(/, licensee default\)$/, ')') : String(f.value); }
function renderSources() {
  const b = $('#srcBody'), F = state.F;
  const docsDone = state.sources.filter(d => state.aiProg[d.id] && state.aiProg[d.id].complete).length;
  const started = state.sources.some(d => state.aiProg[d.id] && state.aiProg[d.id].done > 0);
  const allRead = state.sources.length > 0 && docsDone === state.sources.length;
  $('#srcAi').disabled = !state.sources.length || (!!AI.task && AI.task !== 'facts') || (allRead && AI.task !== 'facts');
  $('#srcAi').textContent = AI.task === 'facts' ? 'Stop extraction' : !geminiReady() ? 'Set up External AI extraction'
    : allRead ? 'All documents read by AI' : started ? `Resume extraction (${docsDone} of ${state.sources.length} documents done)` : 'Extract facts with External AI';
  if (!state.sources.length || !F) { b.innerHTML = `<p class="note">No source documents yet, so the SOA is only checked against itself. Add the fact find and SOA request to check facts, scope and instructions.${state.srcStatus ? ' ' + esc(state.srcStatus) : ''}</p>`; return; }
  const sel = (d) => `<select data-doctype="${d.id}" aria-label="Document type for ${esc(d.name)}">${DOC_TYPES.map(([k, l]) => `<option value="${k}"${k === d.type ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  // Each list item is editable; its key is the item's original signature, so corrections survive re-reading
  const inp = (x, field, val, cls, label) => `<input type="text" data-ledit="${esc(x.sig)}|${field}" value="${esc(val)}" aria-label="${esc(label)}" class="${cls}${x.invalid && x.invalid.includes(field) ? ' invalid' : ''}"${x.invalid && x.invalid.includes(field) ? ' title="Not understood: enter an amount such as $538,900"' : ''}>`;
  const list = (title, key, items, cells, addCells, cap) => `<div class="fcard"><h3>${esc(title)}${cap && items.length > cap ? ` <small style="font-weight:400">(${items.length})</small>` : ''}</h3><div class="lstack">${items.filter((x, ix) => !cap || state.showAll[key] || ix < cap).map(x => x.placeholder
      ? `<div class="litem ph"><div class="lrow2"><div class="lmain">${x.cells}</div><span class="xspace"></span></div><small class="lsrc">${esc(x.srcLabel)}</small></div>`
      : `<div class="litem"><div class="lrow2"><div class="lmain">${cells(x)}</div><button class="xbtn" data-rmfact="${esc(x.sig)}" title="Exclude this item" aria-label="Exclude">×</button></div><small class="lsrc">${x._person ? esc(x._person) + ' · ' : ''}${x._detail ? esc(x._detail) + ' · ' : ''}${esc(srcText(x.src))}${x.note ? ` <span class="warnflag">${esc(x.note)}</span>` : ''}</small></div>`).join('')}
      ${cap && items.length > cap ? `<div class="litem"><button class="linkbtn" data-showall="${key}">${state.showAll[key] ? 'Show fewer' : 'Show all ' + items.length}</button></div>` : ''}
      ${addCells ? `<div class="litem add" data-addrow="${key}"><div class="lrow2"><div class="lmain">${addCells}</div><button class="xbtn" data-addlist="${key}">Add</button></div><small class="lsrc">Add an item the documents missed</small></div>` : ''}</div></div>`;
  const ai = (name, ph, cls) => `<input type="text" data-add="${name}" placeholder="${esc(ph)}" class="${cls}" aria-label="${esc(ph)}">`;
  const norm = t => t.toLowerCase().replace(/\W+/g, ' ').trim();
  b.innerHTML = `<div class="srcgrid">
    ${state.srcStatus ? `<p class="live" id="srcStatusLine">${esc(state.srcStatus)}</p>` : ''}
    <p class="live" id="srcTimer">${esc(timerText())}</p>
    <div id="srcProg">${progHtml('facts')}${progHtml('summary')}</div>
    ${AI.task ? '' : nextLine(geminiReady() && state.sources.some(d => !(state.aiProg[d.id] && state.aiProg[d.id].complete)) ? 'check the client facts below. For long or unstructured documents, extract facts with the External AI.' : 'check the client facts below, then audit the SOA (Step 2).', 'Audit SOA / ROA', 'audit')}
    <div class="scroll"><table class="facts"><thead><tr><th>Document</th><th>Type</th><th style="min-width:230px">AI reading progress</th><th></th></tr></thead><tbody>
      ${state.sources.map(d => `<tr><td><b>${esc(d.name)}</b><small>${esc(d.info)}</small></td><td>${sel(d)}${typeNoteHtml(d)}</td><td data-prog="${d.id}">${progCell(d)}</td>
        <td>${state.aiProg[d.id] && AI.task !== 'facts' ? `<button class="xbtn" data-reread="${d.id}" title="Discard this document's AI results and read it again">Re-read</button> ` : ''}<button class="xbtn" data-view="${d.id}" title="See the text the tool reads from this document, edit it, or view it as Markdown">${state.preview && state.preview.id === d.id ? 'Hide text' : 'View text'}</button> <button class="xbtn" data-rmdoc="${d.id}">Remove</button></td></tr>`).join('')}</tbody></table></div>
    ${previewHtml()}
    <div><div class="actions" style="justify-content:space-between"><h3 style="margin:0">Client summary</h3>
        <button class="btn" id="aiSumBtn"${AI.task && AI.task !== 'summary' ? ' disabled' : ''}>${AI.task === 'summary' ? 'Stop' : !geminiReady() ? 'Set up External AI summary' : state.aiSummary && state.aiSummary.text ? 'Rewrite summary with External AI' : 'Write summary with External AI'}</button></div>
      <p class="summary" style="margin-top:6px">${esc(F.summary)}</p>
      ${state.aiSummary ? `<p class="summary" style="margin-top:8px"><b>External AI summary${state.aiSummary.basis ? ` (${esc(state.aiSummary.basis)})` : ''}:</b> <span id="aiSummaryText">${state.aiSummary.busy ? 'Starting…' : esc(state.aiSummary.text)}</span></p>` : ''}
    </div>
    ${readSourcesHtml()}
    ${aiFoundHtml()}
    ${F.fields.length ? `<div><h3>Client facts (edit any value; the SOA is checked against what you see here)</h3><div class="scroll"><table class="facts">
      <thead><tr><th>Fact</th><th>Person</th><th>Value</th><th>Source</th></tr></thead><tbody>
      ${F.fields.map(f => `<tr><td>${esc(f.label)}</td><td>${esc(f.person || '')}</td>
        <td><input type="text" data-edit="${esc(f.editKey)}" value="${esc(f.edited || f.invalid ? state.factEdits[f.editKey] : rawOf(f))}" aria-label="${esc(f.label)}"${f.invalid ? ' class="invalid"' : ''}>${f.invalid ? `<small class="warnflag">Not understood, so the original value is still used. Enter ${esc(FIELD_HINT[f.key])}.</small>` : ''}</td>
        <td><small>${esc(srcText(f.src))}</small>${f.note ? `<br><small>${esc(f.note)}</small>` : ''}${f.conflicts.length ? `<br><span class="warnflag">Other documents say ${esc(f.conflicts.map(c => `${c.display} (${srcText(c.src)})`).join('; '))}</span>` : ''}</td></tr>`).join('')}
      ${F.pendingInvalid.map(f => `<tr><td>${esc(f.label)}</td><td>${esc(f.person || '')}</td><td><input type="text" data-edit="${esc(f.editKey)}" value="${esc(state.factEdits[f.editKey])}" class="invalid" aria-label="${esc(f.label)}"><small class="warnflag">Not understood, so it is not used yet. Enter ${esc(FIELD_HINT[f.key])}.</small></td><td><small>Added by you</small></td></tr>`).join('')}
      </tbody></table></div></div>` : '<p class="note">No labelled client details were found. Add them below, try "Extract facts with External AI", or check the document types.</p>'}
    <div class="actions" style="gap:6px"><span class="live">Add a missing fact:</span>
      <select id="addFactKey" aria-label="Fact">${FACT_FIELDS.map(fd => `<option value="${fd.key}">${esc(fd.label)}</option>`).join('')}</select>
      <select id="addFactPerson" aria-label="Person"><option value="">Whole household</option>${F.persons.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select>
      <input type="text" id="addFactValue" placeholder="Value" aria-label="Value" style="width:180px">
      <button class="xbtn" id="addFactBtn">Add</button></div>
    <div class="fband"><h2>Assets and cover</h2><div class="fflow">
      ${list('Super and investments', 'funds', F.funds.map(f => ({ ...f, _person: f.owner || null })), x => `${inp(x, 'fund', x.fund, 'nm', 'Fund')}${inp(x, 'balance', fmt$(x.balance), 'amt', 'Balance')}`, `${ai('fund', 'Fund name', 'nm')}${ai('balance', 'Balance', 'amt')}`)}
      ${list('Existing insurance', 'insurance', insuranceRows(F).map(r => r.placeholder
        ? { placeholder: true, cells: `<input type="text" class="ty" readonly value="${esc(r.type)}" aria-label="Cover type"><input type="text" class="nm" readonly value="${esc(r.person || '')}" aria-label="Owner"><input type="text" class="amt" data-phins="${esc(r.type)}|${esc(r.person || '')}" value="$0" aria-label="Sum insured for ${esc(r.type)}${r.person ? ' ' + esc(r.person) : ''}">`, srcLabel: `${r.person ? r.person + ' · ' : ''}Not found in the documents, shown as $0. Confirm with the client.` }
        : { ...r.item, _person: r.person || r.item.owner || null }), x => `${inp(x, 'type', x.type, 'ty', 'Cover type')}${inp(x, 'fund', x.fund || '', 'nm', 'Held in')}${inp(x, 'amount', fmt$(x.amount), 'amt', 'Amount')}`, `${ai('type', 'Life, TPD…', 'ty')}${ai('fund', 'Held in (optional)', 'nm')}${ai('amount', 'Amount', 'amt')}`)}
      ${list('Other assets (lifestyle, cash, investments)', 'assets', (F.assets || []).map(f => ({ ...f, _person: f.owner || null, _detail: f.category || '' })), x => `${inp(x, 'type', x.type, 'nm', 'Asset')}${inp(x, 'amount', fmt$(x.amount), 'amt', 'Value')}`, `${ai('type', 'e.g. Cash at bank', 'nm')}${ai('amount', 'Value', 'amt')}`)}
      ${list('Debts', 'liabilities', F.liabilities.map(f => ({ ...f, _person: f.owner || null, _detail: [f.rate ? f.rate + '%' : '', f.loanType || '', f.deductible || '', f.repayment ? fmt$(f.repayment) + (f.repaymentPer ? ' per ' + f.repaymentPer : '') + ' repayment' : ''].filter(Boolean).join(' · ') })), x => `${inp(x, 'type', x.type, 'nm', 'Debt')}${inp(x, 'amount', fmt$(x.amount), 'amt', 'Amount')}`, `${ai('type', 'e.g. Home loan', 'nm')}${ai('amount', 'Amount', 'amt')}`)}
    </div></div>
    <div class="fband"><h2>Cash flow</h2><div class="fflow">
      ${list('Income', 'incomes', (F.incomes || []).map(f => ({ ...f, _person: f.owner || null, _detail: [f.category || '', f.per && f.per !== 'year' ? fmt$(annualOf(f)) + ' a year' : ''].filter(Boolean).join(' · ') })), x => `${inp(x, 'type', x.type, 'nm', 'Income')}${inp(x, 'per', x.per || '', 'per', 'Period')}${inp(x, 'amount', fmt$(x.amount), 'amt', 'Amount')}`, `${ai('type', 'e.g. Age Pension', 'nm')}${ai('per', 'week / fortnight / month / year', 'per')}${ai('amount', 'Amount', 'amt')}`)}
      ${list('Expenses', 'expenses', (F.expenses || []).map(f => ({ ...f, _person: f.owner || null, _detail: [f.category || '', f.per && f.per !== 'year' ? fmt$(annualOf(f)) + ' a year' : '', f.debtService ? 'loan repayment' : ''].filter(Boolean).join(' · ') })), x => `${inp(x, 'type', x.type, 'nm', 'Expense')}${inp(x, 'per', x.per || '', 'per', 'Period')}${inp(x, 'amount', fmt$(x.amount), 'amt', 'Amount')}`, `${ai('type', 'e.g. Living expenses', 'nm')}${ai('per', 'week / fortnight / month / year', 'per')}${ai('amount', 'Amount', 'amt')}`)}
    </div></div>
    ${(F.checks || []).length ? `<div class="fband"><h2>Totals check</h2><div class="fflow"><div class="fcard"><div class="lstack">${F.checks.map(c => `<div class="litem"><small class="lsrc">${c.ok ? '✔' : '⚠'} ${esc(c.label)}: the document states ${fmt$(c.stated)}, the rows read add up to ${fmt$(c.computed)}${c.ok ? '.' : '. <span class="warnflag">These do not agree, so check the document or an item may have been missed.</span>'}</small></div>`).join('')}</div></div></div></div>` : ''}
    <div class="fband"><h2>Goals and advice</h2><div class="fflow">
      ${list('Goals and objectives', 'objectives', F.objectives, x => `<textarea data-ledit="${esc(x.sig)}|text" rows="2" class="full" aria-label="Goal" style="min-height:0;padding:4px 8px;font:13px/1.4 var(--sans)">${esc(x.text)}</textarea>`, `<textarea data-add="text" rows="2" class="full" placeholder="e.g. Retire at 65" aria-label="Goal to add" style="min-height:0;padding:4px 8px;font:13px/1.4 var(--sans)"></textarea>`, 6)}
      ${F.areas.length ? list('Advice requested', 'areas', F.areas.map(x => ({ ...x, sig: `area|${x.area}` })), x => esc(x.area), null) : ''}
      ${Object.keys(F.amounts).length ? list("Adviser's instructions", 'amounts', Object.entries(F.amounts).map(([k, v]) => ({ ...v, k })), x => `<span style="flex:1 1 auto">${esc(x.label)}</span>${inp(x, 'value', fmt$(x.value), 'amt', x.label)}`, null) : ''}
    </div></div>
    ${state.factRemoved.size ? `<p class="note">${state.factRemoved.size} item${state.factRemoved.size > 1 ? 's' : ''} excluded. <button class="linkbtn" id="srcRestore">Restore</button></p>` : ''}
  </div>`;
  const rs = $('#srcRestore'); if (rs) rs.onclick = () => { state.factRemoved.clear(); runAudit(); };
  const sb = $('#aiSumBtn'); if (sb) sb.onclick = aiSummarise;
}
$('#srcBody').addEventListener('change', e => {
  const t = e.target;
  // Redraw after the browser finishes moving focus, so the edited box isn't removed mid-event
  if (t.dataset.doctype) { const d = state.sources.find(x => x.id === t.dataset.doctype); if (d) { const was = d.type; d.type = t.value; d.typeLocked = true; d.typeNote = null; if (was !== d.type && state.aiProg[d.id]) { delete state.aiFacts[d.id]; delete state.aiProg[d.id]; state.srcStatus = 'The document type was changed, so it will be read again with the rules for its new type. Click the AI button to read it.'; } } setTimeout(runAudit, 0); }
  if (t.dataset.edit) { state.factEdits[t.dataset.edit] = t.value; setTimeout(runAudit, 0); }
  if (t.dataset.phins) {   // a $0 placeholder row was given a real sum insured
    const [typ, who] = t.dataset.phins.split('|'), m = moneyOf('$' + String(t.value).replace(/^\$/, ''));
    if (m && m > 0) { (state.manualFacts.insurance = state.manualFacts.insurance || []).push({ type: typ, amount: m, fund: null, owner: who || null, sig: `man|insurance|${Date.now().toString(36)}` }); state.srcStatus = 'Added. The SOA is now checked against it.'; setTimeout(runAudit, 0); }
  }
  if (t.dataset.ledit) { const i = t.dataset.ledit.lastIndexOf('|'), sig = t.dataset.ledit.slice(0, i), field = t.dataset.ledit.slice(i + 1); (state.listEdits[sig] = state.listEdits[sig] || {})[field] = t.value; setTimeout(runAudit, 0); }
});
$('#srcBody').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (previewClick(t)) return;
  if (t.dataset.typeact) { typeAct(t.dataset.typeact, t.dataset.typedoc); return; }
  if (t.dataset.rmdoc) { if (AI.task === 'facts') aiStop(); state.sources = state.sources.filter(d => d.id !== t.dataset.rmdoc); delete state.aiFacts[t.dataset.rmdoc]; delete state.aiProg[t.dataset.rmdoc]; runAudit(); }
  if (t.dataset.reread) { delete state.aiFacts[t.dataset.reread]; delete state.aiProg[t.dataset.reread]; state.srcStatus = 'AI results for that document were cleared. Click the AI button to read it again.'; runAudit(); }
  if (t.dataset.showall) { state.showAll[t.dataset.showall] = !state.showAll[t.dataset.showall]; renderSources(); return; }
  if (t.dataset.rmfact) { state.factRemoved.add(t.dataset.rmfact); runAudit(); }
  if (t.id === 'addFactBtn') { const k = $('#addFactKey').value, pn = $('#addFactPerson').value, v = $('#addFactValue').value.trim(); if (v) { state.factEdits[`${k}|${pn}`] = v; runAudit(); } }
  if (t.dataset.addlist) {
    const row = t.closest('[data-addrow]'), get = n => (row.querySelector(`[data-add="${n}"]`) || {}).value || '', key = t.dataset.addlist;
    const perNorm = v => /week/i.test(v) ? 'week' : /fortnight/i.test(v) ? 'fortnight' : /month/i.test(v) ? 'month' : /year|annum|annual|p\.?a/i.test(v) ? 'year' : null;
    const sig = `man|${key}|${Date.now().toString(36)}`;
    const item = key === 'funds' ? { fund: get('fund').trim(), balance: moneyOf('$' + get('balance').replace(/^\$/, '')) } : key === 'insurance' ? { type: get('type').trim(), amount: moneyOf('$' + get('amount').replace(/^\$/, '')), fund: get('fund').trim() || null }
      : key === 'liabilities' || key === 'assets' ? { type: get('type').trim(), amount: moneyOf('$' + get('amount').replace(/^\$/, '')) }
      : key === 'incomes' || key === 'expenses' ? { type: get('type').trim(), amount: moneyOf('$' + get('amount').replace(/^\$/, '')), per: perNorm(get('per')) } : { text: get('text').trim() };
    const ok = key === 'funds' ? item.fund && item.balance : key === 'objectives' ? item.text.length >= 4 : item.type && item.amount;
    if (!ok) { state.srcStatus = key === 'objectives' ? 'Enter the goal before adding it.' : 'Enter a name and an amount such as $538,900 before adding.'; render(); return; }
    (state.manualFacts[key] = state.manualFacts[key] || []).push({ ...item, sig }); state.srcStatus = 'Added. The SOA is now checked against it.'; runAudit();
  }
});
$('#srcBody').addEventListener('input', e => { const t = e.target; if (t && t.dataset && t.dataset.pdraft && state.preview) { state.preview.draft = t.value; const a = $('#srcPreview [data-papply]'), r = $('#srcPreview [data-prevert]'); const d = state.sources.find(x => x.id === state.preview.id), dirty = d && t.value !== d.text; if (a) a.disabled = !dirty; if (r) r.disabled = !dirty; } });
$('#srcInput').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  const errs = [];
  for (const f of files) {
    state.srcStatus = `Reading ${f.name}…`; render();
    try { const r = await readAnyFile(f); addSource(f.name, r.text, r.meta, r.info); }
    catch (err) { errs.push(`${f.name}: ${err.message}`); }
  }
  state.srcStatus = errs.length ? `Could not read ${errs.join('; ')}.` : `Added ${files.length} document${files.length > 1 ? 's' : ''}. Check each document type and the facts below.`;
  runAudit();
};
$('#srcSample').onclick = () => {
  addSource('Sample fact find - Robert Taylor.txt', SAMPLE_FACTFIND, {}, 'Sample text');
  addSource('Sample SOA request - Robert Taylor.txt', SAMPLE_REQUEST, {}, 'Sample text');
  state.srcStatus = 'Loaded the sample fact find and SOA request. They contain deliberate differences from the sample SOA.'; runAudit();
};
$('#srcClear').onclick = () => { if (AI.task === 'facts' || AI.task === 'summary') aiStop(); Object.assign(state, { sources: [], factEdits: {}, factRemoved: new Set(), aiFacts: {}, aiProg: {}, srcStatus: '', readClock: { totalMs: 0, runStart: null, cur: null }, aiSummary: null, listEdits: {}, manualFacts: {} }); runAudit(); };

// Keep only the lines likely to hold facts (labels, amounts, dates, goals, advice items, headings), with any bullet lists under goal/advice headings
const FOCUS_RE = /\$|\d{1,3},\d{3}|\d[\d.]*\s*%|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b(?:age|aged|born|birth|retire\w*|goals?|objectives?|priorit\w*|risk|profile|insur\w*|cover|super\w*|fund|balance|loan|mortgage|debt|salary|income|wage|dependa?nts?|children|married|single|de facto|partner|spouse|recommend\w*|advice|request\w*|strateg\w*|instruct\w*|scope|occupation|employer|name|fee|contribut\w*|pension|smoker|health)\b/i;
function focusForAi(text) {
  const lines = String(text).split('\n'), keep = [];
  let inList = false;
  for (const l of lines) {
    const t = l.trim();
    if (!t) { inList = false; continue; }
    const head = t.length <= 80 && !/[.!?]$/.test(t) && (OBJ_HEAD.test(t) || REQ_HEAD.test(t));
    if (head) inList = true;
    if (head || FOCUS_RE.test(t) || l.includes('\t') || /^[^:]{2,40}:\s*\S/.test(t) || isHeadingText(t) || (inList && /^(?:[-•*–]|\d{1,2}[.)]\s)/.test(t))) keep.push(t.length > 400 ? t.slice(0, 400) : t);
  }
  const out = keep.join('\n');
  return out.length < text.length * 0.9 ? out : text;
}
// Recover the complete fields from a reply that was cut off part-way (e.g. when you press Stop)
function repairJson(t) {
  const a = String(t || '').indexOf('{'); if (a < 0) return null;
  t = t.slice(a);
  try { return JSON.parse(t); } catch { /* repair below */ }
  for (let end = t.length, tries = 0; end > 1 && tries < 600; end--) {
    if (!/[\]}"\deln]/.test(t[end - 1])) continue;
    if (/[\d.]/.test(t[end - 1]) && (end >= t.length || /[\d.eE+-]/.test(t[end]))) continue;   // a number that may have been cut off: never keep it
    tries++;
    const cand = t.slice(0, end).replace(/,\s*$/, '');
    const stack = []; let inStr = false, escp = false;
    for (const c of cand) {
      if (inStr) { if (escp) escp = false; else if (c === '\\') escp = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === '{' || c === '[') stack.push(c); else if (c === '}' || c === ']') stack.pop();
    }
    if (inStr) continue;
    try { return JSON.parse(cand + stack.reverse().map(c => c === '{' ? '}' : ']').join('')); } catch { /* try a shorter cut */ }
  }
  return null;
}
const fmtDur = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` : `${Math.floor(s / 3600)}h ${String(Math.floor(s / 60) % 60).padStart(2, '0')}m`; };
// Per-document progress, by characters read (parts can differ in size)
function docProgress(d) {
  const p = state.aiProg[d.id]; if (!p) return null;
  const lens = p.lens || Array(p.total).fill(1), tot = lens.reduce((a, b) => a + b, 0) || 1;
  const doneChars = lens.slice(0, p.done).reduce((a, b) => a + b, 0);
  const cur = state.readClock.cur, now = cur && cur.docId === d.id, live = now ? Date.now() - cur.partStart : 0;
  return { pct: p.complete ? 100 : Math.floor(100 * doneChars / tot), ms: (p.ms || 0) + live, part: p.done, total: p.total, reading: !!now, complete: p.complete, salvaged: p.salvaged };
}
function readTotals() {
  const c = state.readClock, run = c.runStart ? Date.now() - c.runStart : 0;
  let doneChars = 0, doneMs = 0, remaining = 0, allChars = 0;
  for (const d of state.sources) {
    const p = state.aiProg[d.id];
    if (p && p.lens) { const dc = p.lens.slice(0, p.done).reduce((a, b) => a + b, 0), tc = p.lens.reduce((a, b) => a + b, 0); doneChars += dc; doneMs += p.ms || 0; remaining += p.complete ? 0 : tc - dc; allChars += tc; }
    else { const n = (state.settings.aiFocus === false ? d.text : focusForAi(d.text)).length; remaining += n; allChars += n; }
  }
  return { total: c.totalMs + run, run, pct: allChars ? Math.floor(100 * doneChars / allChars) : 0, eta: doneChars > 0 && remaining > 0 ? doneMs / doneChars * remaining : null };
}
function progCell(d) {
  const p = docProgress(d);
  if (!p) return '<small>Rules only. Not read by the AI yet.</small>';
  return `<div class="bar" aria-hidden="true"><i style="width:${p.pct}%"></i></div>
    <small>${p.complete ? '100% read by the AI' : `${p.pct}% read (${p.part} of ${p.total} part${p.total > 1 ? 's' : ''})${p.reading ? `, reading part ${p.part + 1} now` : ''}`}, ${fmtDur(p.ms)}${p.salvaged && !p.complete ? '. Partial answer from the interrupted part kept' : ''}</small>`;
}
function timerText() {
  const t = readTotals();
  if (!t.total && !AI.task) return '';
  return `AI reading time: ${fmtDur(t.total)} in total${state.readClock.runStart ? `, ${fmtDur(t.run)} this run` : ''}. ${t.pct}% of all documents read${t.eta !== null && state.sources.some(d => !(state.aiProg[d.id] && state.aiProg[d.id].complete)) ? `, about ${fmtDur(t.eta)} left at the current speed` : ''}.`;
}
function updateReadClock() {
  const el = $('#srcTimer'); if (el) el.textContent = timerText();
  document.querySelectorAll('[data-prog]').forEach(td => { const d = state.sources.find(x => x.id === td.dataset.prog); if (d) td.innerHTML = progCell(d); });
}
// What the AI has extracted so far, per document (shown even if extraction was stopped)
// Who found what: the on-device parser (rules) versus the External AI, so the reader can see what the AI reading added
function readSourcesHtml() {
  const F = state.F; if (!F || !state.sources.length) return '';
  const items = [...(F.fields || []), ...(F.funds || []), ...(F.insurance || []), ...(F.liabilities || []), ...(F.objectives || []), ...(F.requested || [])];
  const ai = items.filter(x => x.src && x.src.ai).length, rules = items.filter(x => x.src && !x.src.ai).length, you = items.length - ai - rules;
  const docsDone = state.sources.filter(d => state.aiProg[d.id] && state.aiProg[d.id].complete).length;
  const partial = state.sources.filter(d => state.aiProg[d.id] && !state.aiProg[d.id].complete && state.aiProg[d.id].done > 0).length;
  const t = readTotals();
  const aiState = !docsDone && !partial ? 'External AI has not read any document yet' : `External AI fully read ${docsDone} of ${state.sources.length} document${state.sources.length > 1 ? 's' : ''}${partial ? `, ${partial} partly` : ''} (${t.pct}% of all text)`;
  return `<div class="readsrc"><h3>Where the facts came from</h3><div class="actions" style="gap:8px;flex-wrap:wrap">
    <span class="pill">On this device (parser): <b>${rules}</b></span>
    <span class="pill ai">External AI: <b>${ai}</b> ${ai === 1 ? 'fact' : 'facts'} added or corrected</span>
    ${you ? `<span class="pill">Added by you: <b>${you}</b></span>` : ''}
    <small class="note">${esc(aiState)}. Every fact's Source column says which one found it; "(External AI)" marks the AI's evidence.</small></div></div>`;
}
function aiFoundHtml() {
  const rows = [];
  for (const d of state.sources) {
    const j = state.aiFacts[d.id]; if (!j || !Object.keys(j).length) continue;
    const bits = [];
    (j.clients || []).forEach(c => bits.push([c.name, c.dob && `born ${c.dob}`, c.age && `age ${c.age}`, c.occupation, c.salary && `salary ${fmt$(c.salary)}`, c.retirementAge && `retire at ${c.retirementAge}`].filter(Boolean).join(', ')));
    if (j.maritalStatus) bits.push(j.maritalStatus);
    if (j.dependants) bits.push(`${j.dependants} dependant${j.dependants > 1 ? 's' : ''}`);
    if (j.riskProfile && (j.riskProfile.name || j.riskProfile.growth)) bits.push(`risk profile ${[j.riskProfile.name, j.riskProfile.growth && j.riskProfile.growth + '% growth'].filter(Boolean).join(' ')}`);
    (j.superFunds || []).forEach(f => f && f.fund && bits.push(`${f.fund}${f.account ? ' [' + f.account + ']' : ''}${f.owner ? ' (' + f.owner + ')' : ''}${f.balance ? ' ' + fmt$(f.balance) : ''}`));
    (j.insurance || []).forEach(f => f && f.amount && bits.push(`${f.type || 'cover'} ${fmt$(f.amount)}${f.fund ? ' in ' + f.fund : ''}`));
    (j.liabilities || []).forEach(f => f && f.type && bits.push(`${f.type}${f.amount ? ' ' + fmt$(f.amount) : ''}`));
    const txt = o => typeof o === 'string' ? o : (o && (o.text || o.goal || o.objective || o.area || o.advice)) || '';
    (j.objectives || []).forEach(o => txt(o) && bits.push(`goal: ${txt(o)}`));
    (j.requestedAdvice || []).forEach(o => txt(o) && bits.push(`advice requested: ${txt(o)}`));
    Object.entries(j.requestedAmounts || {}).forEach(([k, v]) => v && bits.push(`instruction ${k}: ${fmt$(v)}`));
    if (bits.length) rows.push(`<li><b>${esc(d.name)}:</b> ${esc(bits.filter(Boolean).join('; '))}</li>`);
  }
  return rows.length ? `<div><h3>What the External AI has found so far</h3><ul class="manual">${rows.join('')}</ul></div>` : '';
}
// Split long text at paragraph breaks into pieces that fit the context size
function splitForAi(text, max) {
  if (text.length <= max) return [text];
  const out = []; let cur = '';
  for (const para of text.split(/\n{2,}/)) {
    if (cur && cur.length + para.length + 2 > max) { out.push(cur); cur = ''; }
    if (para.length > max) { for (let i = 0; i < para.length; i += max) out.push(para.slice(i, i + max)); continue; }
    cur += (cur ? '\n\n' : '') + para;
  }
  if (cur) out.push(cur);
  return out;
}
// Combine extractions from several parts of one document: first value found wins, lists are joined
function mergeAiFacts(a, b) {
  if (!b || typeof b !== 'object') return a;
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v === null || v === undefined || v === '' || v === 0) continue;
    if (k === 'clients' && Array.isArray(v)) {            // same person from several parts: fill in their details rather than listing them twice
      const list = (Array.isArray(out[k]) ? out[k] : []).map(c => ({ ...c }));
      for (const c of v) { if (!c || typeof c !== 'object') continue;
        // the same person again: by name, or a nameless entry whose date of birth matches, or a nameless entry in a document with one named client
        let hit = c.name && list.find(x => x.name && x.name.toLowerCase() === String(c.name).toLowerCase());
        if (!hit && !c.name) hit = (c.dob && list.find(x => x.dob === c.dob)) || (list.filter(x => x.name).length === 1 && !c.dob ? list.find(x => x.name) : null) || (list.length === 1 && !list[0].name ? list[0] : null);
        if (!hit && c.name && c.dob) hit = list.find(x => !x.name && x.dob === c.dob);
        if (hit) { for (const [ck, cv] of Object.entries(c)) if (cv && !hit[ck]) hit[ck] = cv; } else list.push({ ...c }); }
      out[k] = list;
    } else if (Array.isArray(v)) {
      // the same item reported from several pages (different evidence phrases) is one item
      const sig = x => { if (!x || typeof x !== 'object') return String(x).toLowerCase().replace(/\W+/g, ' ').trim();
        const n = y => String(y || '').toLowerCase().replace(/\W+/g, ' ').trim(), a = y => Math.round(+String(y || 0).replace(/[^\d.]/g, '') || 0);
        if (x.text !== undefined) return n(x.text); if (x.fund !== undefined) return `f|${n(x.fund)}|${n(x.owner)}|${n(x.account)}|${a(x.balance)}`;
        if (x.type !== undefined && x.amount !== undefined) return `${n(x.type)}|${n(x.fund)}|${n(x.owner)}|${a(x.amount)}`; return JSON.stringify(x); };
      out[k] = [...new Map([...(Array.isArray(out[k]) ? out[k] : []), ...v].map(x => [sig(x), x])).values()];
    }
    else if (typeof v === 'object') out[k] = mergeAiFacts(out[k] && typeof out[k] === 'object' ? out[k] : {}, v);
    else if (out[k] === undefined || out[k] === '' || out[k] === 0) out[k] = v;
  }
  return out;
}
const AI_FACT_SYSTEM = `You are the reconciliation engine inside APAI, an Australian financial advice document auditor.
You receive a SOURCE EXCERPT and CANDIDATE FACTS extracted deterministically by code.
Inspect the source and CONFIRM supported candidates, CORRECT candidates when the source clearly proves the parser is wrong, and ADD facts clearly present in the source but missed by the parser.
Never invent, infer or estimate. Never change a figure merely because another figure looks plausible. Use the exact source figure and preserve dates where stated.
Keep different people, accounts, products and owners separate. Do not merge individual, partner or joint facts. If multiple balances exist for the same product, use account identifiers and dates where available; otherwise keep distinct evidence rather than guessing.
A candidate fact without source support in this excerpt must not be repeated as confirmed. Every returned financial item should include a short evidence phrase from the source and a page number if the excerpt contains one.
The deterministic parser is fallible. You have permission to override it when the source supports the correction.
Amounts are plain numbers in dollars. Dates are dd/mm/yyyy. Keep replies compact.
Reply JSON only using this schema:
{"clients":[{"name":"","dob":"","age":0,"occupation":"","salary":0,"retirementAge":0,"evidence":"","page":0}],"maritalStatus":"","dependants":0,"riskProfile":{"name":"","growth":0},"superFunds":[{"fund":"","balance":0,"owner":"","account":"","asAt":"","evidence":"","page":0}],"insurance":[{"type":"life|tpd|income protection|trauma","amount":0,"fund":"","owner":"","evidence":"","page":0}],"liabilities":[{"type":"","amount":0,"owner":"","evidence":"","page":0}],"income":[{"type":"","amount":0,"per":"week|fortnight|month|year","owner":"","evidence":"","page":0}],"expenses":[{"type":"","amount":0,"per":"week|fortnight|month|year","owner":"","evidence":"","page":0}],"objectives":[{"text":"","evidence":"","page":0}],"requestedAdvice":[{"text":"","evidence":"","page":0}],"requestedAmounts":{"salarySacrifice":0,"ncc":0,"rollover":0,"life":0,"tpd":0,"ip":0,"fee":0,"drawdown":0},"requestedPeriods":{"fee":"month|year"}}`;
// Narrower instructions per document type: the model answers a smaller question, so it stops reporting premiums as cover or proposed loans as debts
const AI_TYPE_RULES = {
  quote: `THIS DOCUMENT IS AN INSURER QUOTE OR ILLUSTRATION FOR ONE OR TWO PEOPLE.
Return only: clients (name, dob, age, occupation exactly as the quote states it, policy owner in evidence) and insurance (the SUM INSURED for life, TPD, trauma, and the monthly BENEFIT for income protection).
Premiums, commissions, fees, stamp duty and loadings are NOT cover: never put them in insurance. Cover quoted here is proposed, not existing.
Leave superFunds, liabilities, objectives, requestedAdvice and requestedAmounts empty. If the quote is for one named person, every fact belongs to that person.`,
  factfind: `THIS DOCUMENT IS A FACT FIND.
Existing insurance means cover the clients hold today. Contents, jewellery, vehicles, "Life Style" assets and premiums are not insurance.
Liabilities: the OUTSTANDING BALANCE only (not the repayment, rate or limit). Centrelink, Age Pension and other payments received are INCOME, never liabilities. Income: every regular receipt (Age Pension, pension drawdown, rent, interest, part-time wages) with its period (week, fortnight, month or year). Expenses: living expenses and each budget category with its period. Super funds: the fund BALANCE only (not contributions or SG). Date of birth stays in the format written; tell me if it looks month-first (06/24/1980) in the evidence.
Names: assemble the full legal name from Given Name(s) and Surname. Keep Client 1 and Client 2 separate.`,
  request: `THIS DOCUMENT IS THE ADVISER'S SOA REQUEST OR ADVICE BRIEF.
requestedAmounts are the adviser's instructions (cover amounts, ongoing fee, contributions): give the number as written and, in requestedPeriods, the period it is stated for (month, fortnight, year).
Retirement ages here are the ages to be modelled. Existing cover is cover described as already held; premiums and commissions are not cover.
Other clients' names pasted from another file are not part of this advice: do not return them as clients.`,
  needs: `THIS DOCUMENT IS A NEEDS ANALYSIS.
Liabilities: existing debts only. Items labelled Proposed, New, Final expenses, Funeral or Shortfall are needs, not liabilities: do not return them.
Insurance: the amounts the needs analysis says are required, which are proposed rather than existing cover.`,
};
const aiFactSystemFor = d => { const t = /quote|illustration|proposal/i.test(`${d.name} ${d.type}`) ? 'quote' : /needs[ -]analysis/i.test(d.name) ? 'needs' : d.type === 'factfind' ? 'factfind' : d.type === 'request' ? 'request' : null; return t ? AI_FACT_SYSTEM + '\nDOCUMENT-SPECIFIC RULES:\n' + AI_TYPE_RULES[t] : AI_FACT_SYSTEM; };
// v98: the AI reads each document's title and headings before extraction and says what it is. It re-types a document only when it is confident and the quoted title is really in the document; your own choice is never overridden.
const AI_TYPE_SYSTEM = `You classify one document from an Australian financial advice practice by reading its title, headings and opening text.
Types: factfind (client fact find, client data form, review questionnaire), request (the adviser's SOA request, advice brief or paraplanner instructions), risk (risk profile questionnaire), super (super or investment statement, member statement, valuation), insurance (insurance quote, illustration, proposal or policy schedule), income (payslip, tax return, notice of assessment or other ATO document), soa (Statement of Advice or Record of Advice), other.
Judge a document by its title and purpose, not by words it merely contains: a fact find has an insurance section, an SOA discusses fees and super, and neither is an insurance quote or a statement.
Reply with JSON only: {"type":"factfind|request|risk|super|insurance|income|soa|other","confidence":"high|medium|low","quote":"the exact title, heading or phrase (under 20 words) copied word for word from the document that shows its type"}`;
const docTypeLabel = k => (DOC_TYPES.find(x => x[0] === k) || [, k])[1];
async function aiTypeCheck(d, signal) {
  if (d.typeChecked || d.typeLocked) return;
  try {
    const txt = String(d.text || ''), heads = txt.split('\n').filter(l => { const t = l.trim(); return t.length >= 4 && t.length <= 70 && !/[.,;]$/.test(t) && /^[A-Z0-9]/.test(t); }).slice(0, 40).join('\n');
    const out = await aiComplete(AI_TYPE_SYSTEM, `File name: ${d.name}\nCurrent label: ${d.type}\n\nOPENING TEXT:\n${txt.slice(0, 3000)}\n\nHEADINGS FOUND:\n${heads}`, { signal, maxTokens: 300 });
    const j = repairJson(out) || {}, ty = String(j.type || '').toLowerCase().trim(), conf = String(j.confidence || '').toLowerCase().trim(), q = String(j.quote || '').trim();
    d.typeChecked = true;
    if (!DOC_TYPES.some(x => x[0] === ty) || ty === d.type) return;
    const quoted = evidenceOk(q, d.name + ' ' + txt);
    if (conf === 'high' && quoted) { d.typeNote = { kind: 'auto', from: d.type, to: ty, quote: q }; d.type = ty; }
    else d.typeNote = { kind: 'flag', suggest: ty, quote: quoted ? q : '', conf };
  } catch (e) { if (e && (e.stopped || e.name === 'AbortError')) throw e; /* a failed type check never blocks the reading */ }
}
const typeNoteHtml = d => { const n = d.typeNote; if (!n) return '';
  const q = n.quote ? ` “${esc(n.quote)}”` : '';
  return n.kind === 'auto' ? `<small class="typenote"><mark class="tbc">Re-typed by AI</mark> was ${esc(docTypeLabel(n.from))}, now ${esc(docTypeLabel(n.to))}.${q} <button class="linkbtn" data-typeact="undo" data-typedoc="${d.id}">Undo</button></small>`
    : `<small class="typenote"><mark class="tbc">[TBC]</mark> The AI thinks this is a ${esc(docTypeLabel(n.suggest))}.${q} <button class="linkbtn" data-typeact="accept" data-typedoc="${d.id}">Use it</button> <button class="linkbtn" data-typeact="keep" data-typedoc="${d.id}">Keep ${esc(docTypeLabel(d.type))}</button></small>`; };
function typeAct(act, id) {
  const d = state.sources.find(x => x.id === id); if (!d || !d.typeNote) return; const n = d.typeNote;
  if (act === 'undo') d.type = n.from; else if (act === 'accept') d.type = n.suggest;
  d.typeLocked = true; d.typeNote = null;
  if (act !== 'keep') { delete state.aiFacts[d.id]; delete state.aiProg[d.id]; state.srcStatus = 'The document type was changed, so it will be read again with the rules for its new type. Click the AI button to read it.'; }
  runAudit();
}
$('#srcAi').onclick = async () => { try { await srcAiRun(); } finally { if (AI.task === 'facts') { aiEnd(); state.srcStatus = state.srcStatus || 'The reading stopped unexpectedly. Click "Resume extraction" to continue.'; runAudit(); } } };
async function srcAiRun() {
  if (AI.task === 'facts') { aiStop(); return; }
  if (AI.task) return;
  if (!geminiReady()) { fillSettings(); setDlg.showModal(); $('#aiProvider').focus(); return; }
  const todo = state.sources.filter(d => !(state.aiProg[d.id] && state.aiProg[d.id].complete));
  let autoSummary = false;
  if (!todo.length) { state.srcStatus = 'All documents have already been read by the External AI.'; render(); return; }
  const signal = aiBegin('facts'); setProg('facts', { label: 'Reading source documents' });
  const clock = state.readClock; clock.runStart = Date.now();
  let n = 0, cur = null;
  try {
    for (const d of todo) {
      n++;
      if (!(state.aiProg[d.id] && state.aiProg[d.id].done)) { state.srcStatus = `External AI checking what ${d.name} is…`; renderSources(); await aiTypeCheck(d, signal); }
      const label = (DOC_TYPES.find(x => x[0] === d.type) || [, 'document'])[1];
      const pieces = splitForAi(state.settings.aiFocus === false ? d.text : focusForAi(d.text), aiBudget().doc);
      let pr = state.aiProg[d.id];
      if (!pr || pr.total !== pieces.length) { pr = state.aiProg[d.id] = { total: pieces.length, done: 0, complete: false, ms: 0 }; delete state.aiFacts[d.id]; }   // settings changed: read this document afresh
      pr.lens = pieces.map(x => x.length);
      for (let k = pr.done; k < pieces.length; k++) {
        const msg = `External AI reading ${d.name} (document ${n} of ${todo.length}${pieces.length > 1 ? `, part ${k + 1} of ${pieces.length}` : ''})`;
        state.srcStatus = msg + '…';
        cur = clock.cur = { docId: d.id, k, partStart: Date.now() };
        renderSources();
        const rbCandidate = extractDocFacts(d, state.settings);
        const candidate = {
          clients: rbCandidate.persons.map(name => ({ name })),
          facts: rbCandidate.obs.map(o => ({ key: o.key, value: o.value, person: o.person, page: o.src.page })),
          superFunds: rbCandidate.funds.map(f => ({ fund: f.fund, balance: f.balance, page: f.src.page })),
          insurance: rbCandidate.insurance.map(f => ({ type: f.type, amount: f.amount, fund: f.fund, page: f.src.page })),
          liabilities: rbCandidate.liabilities.map(f => ({ type: f.type, amount: f.amount, page: f.src.page })),
          income: (rbCandidate.incomes || []).map(f => ({ type: f.type, amount: f.amount, per: f.per, page: f.src.page })),
          expenses: (rbCandidate.expenses || []).map(f => ({ type: f.type, amount: f.amount, per: f.per, page: f.src.page })),
          objectives: rbCandidate.objectives.map(o => ({ text: o.text, page: o.src.page })),
          requestedAdvice: rbCandidate.requested.map(o => ({ text: o.text, page: o.src.page })),
          requestedAmounts: Object.fromEntries(Object.entries(rbCandidate.amounts).map(([key, v]) => [key, v.value]))
        };
        const out = await aiComplete(aiFactSystemFor(d), `Document type: ${label}
File name: ${d.name}${pieces.length > 1 ? `
This is part ${k + 1} of ${pieces.length} of the document.` : ''}

CANDIDATE FACTS EXTRACTED BY CODE:
${JSON.stringify(candidate)}

SOURCE EXCERPT:
${pieces[k]}`,
          { signal, onTick: t => { const el = $('#srcStatusLine'); if (el) el.textContent = tickText(msg, t); updateReadClock(); } });
        const parsed = repairJson(out);
        state.aiFacts[d.id] = parsed ? mergeAiFacts(state.aiFacts[d.id] || {}, parsed) : (state.aiFacts[d.id] || {});
        pr.ms = (pr.ms || 0) + (Date.now() - cur.partStart); pr.done = k + 1; pr.salvaged = false;
        cur = clock.cur = null;
        runAudit();                                   // update the summary and fact table with what has been read so far
      }
      pr.complete = true;
    }
    state.srcStatus = `External AI read ${todo.length} document${todo.length > 1 ? 's' : ''}. The AI reconciled source-backed facts: it can correct parser errors and add facts the parser missed. AI evidence is marked "(External AI)".`;
    autoSummary = state.sources.every(d => state.aiProg[d.id] && state.aiProg[d.id].complete) && !(state.aiSummary && state.aiSummary.text);
  } catch (err) {
    let kept = '';
    if (cur) {
      const pr = state.aiProg[cur.docId];
      pr.ms = (pr.ms || 0) + (Date.now() - cur.partStart);
      let salv = null; try { salv = err.partial ? repairJson(err.partial) : null; } catch (e) { salv = null; }   // keep what the AI had already written for the interrupted part
      if (salv && Object.keys(salv).length) { state.aiFacts[cur.docId] = mergeAiFacts(state.aiFacts[cur.docId] || {}, salv); pr.salvaged = true; kept = ' Facts from the part that was being read were kept (that part will be read again in full when you resume).'; }
    }
    const parts = Object.values(state.aiProg).reduce((a, p) => a + (p.done || 0), 0);
    state.srcStatus = `${err.stopped ? 'Stopped' : `External AI extraction stopped: ${err.message}`}. The summary below includes everything read so far (${parts} complete part${parts === 1 ? '' : 's'}).${kept} Click "Resume extraction" to continue from where it stopped.`;
  }
  clock.totalMs += Date.now() - (clock.runStart || Date.now()); clock.runStart = null; clock.cur = null;
  aiEnd();
  runAudit();
  if (autoSummary && geminiReady()) { state.srcStatus += ' Writing the client summary with the External AI (1 request)…'; render(); setTimeout(() => aiSummarise(), 300); }   // the summary follows the reading automatically
}
/* ---------- SOA data extraction and authority cross-check ---------- */
function soaPageForLine(i) {
  const m = state.meta, lines = String(state.text || '').split('\n');
  return m && Array.isArray(m.pageOfLine) && m.pageOfLine.length === lines.length ? (m.pageOfLine[i] ?? null) : null;
}
function soaCandidateData(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [], seen = new Set();
  const add = (type, value, line, context = '') => {
    const v = String(value || '').trim(); if (!v) return;
    const key = `${type}|${v.toLowerCase()}|${line}`; if (seen.has(key)) return; seen.add(key);
    out.push({ type, value: v, line: line + 1, page: soaPageForLine(line), context: context.trim().slice(0, 420) });
  };
  const money = /(?:\$\s?\d[\d,]*(?:\.\d{1,2})?|\b\d[\d,]*(?:\.\d{1,2})?\s*(?:million|m|thousand|k)\b)/gi;
  const pct = /\b\d{1,3}(?:\.\d+)?\s*%\s*(?:p\.?a\.?|per annum|pa)?/gi;
  const dates = /\b(?:\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}|(?:1 July|30 June)\s+\d{4})\b/gi;
  const ages = /\b(?:age|aged)\s*\d{1,3}\b/gi;
  const capWords = /\b(?:concessional|non[- ]concessional|contribution|transfer balance|pension|drawdown|preservation|super guarantee|SG|cap|threshold|tax rate|Medicare levy|Division 293|bring[- ]forward|carry[- ]forward)\b[^\n]{0,180}/gi;
  const productWords = /\b(?:MyNorth|North|BT|Netwealth|Hub24|TAL|NEOS|Zurich|OnePath|Pension|Super|superannuation|wrap|platform|insurance|managed portfolio|ETF|account[- ]based pension)\b[^\n]{0,140}/gi;
  const recommendation = /\b(?:we|I)\s+(?:strongly\s+)?(?:recommend|recommendation|advise|suggest)\b[^\n]{0,260}/gi;
  lines.forEach((raw, i) => {
    const t = raw.trim(); if (!t) return;
    let m;
    while ((m = money.exec(t))) add('amount', m[0], i, t);
    while ((m = pct.exec(t))) add('percentage', m[0], i, t);
    while ((m = dates.exec(t))) add('date', m[0], i, t);
    while ((m = ages.exec(t))) add('age', m[0], i, t);
    while ((m = capWords.exec(t))) add('legislative_or_threshold_claim', m[0], i, t);
    while ((m = productWords.exec(t))) add('product_or_provider_claim', m[0], i, t);
    while ((m = recommendation.exec(t))) add('recommendation_claim', m[0], i, t);
  });
  return out.slice(0, 700);
}
const SOA_DATA_SYSTEM = `You are the SOA data extraction and reconciliation engine inside APAI, an Australian financial advice document auditor.
You receive the original SOA text and candidate claims extracted by code. Extract the material facts, figures, recommendations, products, fees, assumptions and legislative/statutory claims actually stated in the SOA.
The code is fallible. You may correct a candidate only when the supplied SOA text proves the correction. You may add material data that the code missed. Never invent, infer or update a value from memory. Preserve the exact wording/value and date where stated.
Keep client facts, recommendations, product facts and legislative claims separate. Every returned item must contain evidence copied briefly (under 15 words) from the supplied SOA and a page number when available. Report each item once; skip empty sections and immaterial detail.
Return JSON only:
{"document":{"date":"","type":"SOA|ROA|unknown"},"clients":[{"name":"","age":0,"dob":"","evidence":"","page":0}],"facts":[{"category":"income|super|pension|insurance|debt|risk|goal|other","label":"","value":"","owner":"","asAt":"","evidence":"","page":0}],"recommendations":[{"strategy":"","product":"","amount":"","frequency":"","evidence":"","page":0}],"fees":[{"type":"","amount":"","percentage":"","frequency":"","product":"","evidence":"","page":0}],"claims":[{"category":"ATO cap|tax|threshold|legislative rule|product feature|product fee|other","claim":"","value":"","effectiveDate":"","evidence":"","page":0}],"assumptions":[{"claim":"","evidence":"","page":0}],"replacementTransactions":[{"from":"","to":"","amount":"","evidence":"","page":0}]}`;
function soaDataSummary(d) {
  if (!d) return '';
  const bits = [];
  (d.facts || []).forEach(x => bits.push(`${x.category}: ${x.label}=${x.value}${x.owner ? ` (${x.owner})` : ''}${x.asAt ? ` as at ${x.asAt}` : ''}`));
  (d.recommendations || []).forEach(x => bits.push(`recommendation: ${x.strategy}${x.product ? ` -> ${x.product}` : ''}${x.amount ? ` ${x.amount}` : ''}`));
  (d.fees || []).forEach(x => bits.push(`fee: ${x.type}${x.amount ? ` ${x.amount}` : ''}${x.percentage ? ` ${x.percentage}` : ''}`));
  (d.claims || []).forEach(x => bits.push(`claim: ${x.category}: ${x.claim}${x.value ? ` [${x.value}]` : ''}`));
  (d.assumptions || []).forEach(x => bits.push(`assumption: ${x.claim}`));
  return bits.join('\n');
}
// Compact code candidates for one part of the SOA: only lines inside that part, no repeated context (the part's text is sent anyway)
function soaCandidatesFor(candidates, fromLine, toLine, maxChars) {
  const out = []; let used = 0;
  for (const c of candidates) {
    if (c.line < fromLine || c.line > toLine) continue;
    const s = `L${c.line}${c.page ? ` p${c.page}` : ''} ${c.type}: ${c.value}`.slice(0, 160);
    if (used + s.length + 1 > maxChars) break;
    out.push(s); used += s.length + 1;
  }
  return out.join('\n');
}
// Extraction progress is kept in this tab's sessionStorage: it survives a reload or a timeout, and is cleared when the tab is closed

function textHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + ':' + s.length; }
function loadSoaRun(key) {
  if (state.soaRun && state.soaRun.key === key) return state.soaRun;
  try { const r = JSON.parse(sessionStorage.getItem('apai.soaRun') || 'null'); return r && r.key === key && Array.isArray(r.done) && r.merged ? r : null; } catch { return null; }
}
function saveSoaRun(run) { try { if (run) sessionStorage.setItem('apai.soaRun', JSON.stringify({ ...run, savedAt: new Date().toISOString() })); else sessionStorage.removeItem('apai.soaRun'); } catch { /* storage full or blocked: progress stays in memory only */ } }
function soaRunKeyNow() { return `${textHash(String(state.text || ''))}|${+state.settings.aiCtx || 8192}|${state.settings.aiModel}`; }
function savedSoaRunForText() { if (!state.text || !state.text.trim()) return null; const r = loadSoaRun(soaRunKeyNow()); return r && r.total && r.done.length ? r : null; }
async function extractSoaData() {
  if (AI.task === 'soaFacts') { aiStop(); return; }
  if (AI.task) return;
  if (!state.text || !state.text.trim()) { state.soaDataStatus = 'Load or paste an SOA / ROA first.'; render(); return; }
  if (!geminiReady()) { fillSettings(); setDlg.showModal(); $('#aiProvider').focus(); return; }
  const signal = aiBegin('soaFacts');
  const candidates = soaCandidateData(state.text);
  const ctx = +state.settings.aiCtx || 8192;
  // Token budget: system prompt ~800, answer up to maxTokens, the rest split 80/20 between SOA text and code candidates (about 3 characters per token)
  const maxTokens = Math.max(1024, Math.min(4096, Math.floor(ctx * 0.3)));
  const room = Math.max(3000, (ctx - 800 - maxTokens) * 3);
  const docChars = Math.max(3000, Math.floor(room * 0.8)), candChars = Math.max(800, Math.floor(room * 0.2));
  const pieces = splitForAi(state.text, docChars);
  const runKey = soaRunKeyNow();
  const resume = loadSoaRun(runKey);
  const run = state.soaRun = resume || { total: pieces.length, key: runKey, done: [], merged: { document: {}, clients: [], facts: [], recommendations: [], fees: [], claims: [], assumptions: [], replacementTransactions: [] } };
  // line range of each part, so each part gets only its own candidates
  let pos = 0;
  const ranges = pieces.map(pc => { let at = state.text.indexOf(pc.slice(0, 200), pos); if (at < 0) at = pos; const from = state.text.slice(0, at).split('\n').length; pos = at + pc.length; return [from, from + pc.split('\n').length - 1]; });
  state.soaAiProgress = { pct: 0, status: resume ? `Resuming SOA data extraction (${run.done.length} of ${pieces.length} parts already done)` : 'Preparing SOA data extraction' };
  state.soaDataStatus = 'External AI is extracting SOA data from the document…'; render();
  const slow = [];
  try {
    for (let i = 0; i < pieces.length; i++) {
      run.total = pieces.length;
      if (run.done.includes(i)) continue;
      state.soaAiProgress = { pct: Math.floor(i / pieces.length * 100), status: `Reading SOA part ${i + 1} of ${pieces.length}` }; render();
      const cand = soaCandidatesFor(candidates, ranges[i][0], ranges[i][1], candChars);
      try {
        const out = await aiComplete(SOA_DATA_SYSTEM, `SOA PART ${i + 1} OF ${pieces.length}\n\nCANDIDATE CLAIMS EXTRACTED BY CODE (L=line, p=page):\n${cand || '(none)'}\n\nSOURCE SOA TEXT:\n${pieces[i]}`, { signal, maxTokens, onTick: t => { state.soaAiProgress = { pct: Math.floor((i / pieces.length) * 100), status: tickText(`External AI reading SOA part ${i + 1} of ${pieces.length}`, t) }; renderSoaCard(); } });
        const parsed = repairJson(out);
        if (parsed) run.merged = mergeAiFacts(run.merged, parsed);
        run.done.push(i); saveSoaRun(run);
        state.soaData = { ...run.merged, sourceDocument: state.docName || 'pasted SOA / ROA' };
      } catch (err) {
        if (err.stopped) throw err;
        const part = err.partial ? repairJson(err.partial) : null;
        if (part) { run.merged = mergeAiFacts(run.merged, part); saveSoaRun(run); }
        if (!err.partial) throw err;            // no words at all: the server is too slow for this setup, stop rather than wait on every part
        slow.push(i + 1);                       // it was answering: keep what it wrote and carry on with the next part
      }
    }
    const merged = { ...run.merged };
    merged.extractedAt = new Date().toISOString();
    merged.model = state.settings.aiModel;
    merged.sourceDocument = state.docName || 'pasted SOA / ROA';
    state.soaData = merged;
    state.soaCrossChecks = [];
    state.soaDataStatus = `SOA data extracted with External AI: ${(merged.facts || []).length} facts, ${(merged.recommendations || []).length} recommendations and ${(merged.claims || []).length} claims saved for cross-verification.` + (slow.length ? ` Part${slow.length > 1 ? 's' : ''} ${slow.join(', ')} ran out of time, so only what the AI had written so far was kept; run extraction again to retry ${slow.length > 1 ? 'them' : 'it'}.` : '');
    if (!slow.length) { state.soaRun = null; saveSoaRun(null); }
  } catch (err) {
    if (run.merged) state.soaData = { ...run.merged, sourceDocument: state.docName || 'pasted SOA / ROA' };
    saveSoaRun(run);
    const left = pieces.length - run.done.length;
    state.soaDataStatus = err.stopped ? `SOA data extraction stopped. ${run.done.length} of ${pieces.length} parts are saved; run extraction again to continue from part ${pieces.findIndex((_, k) => !run.done.includes(k)) + 1}.` : `SOA data extraction stopped: ${err.message}.${run.done.length ? ` ${run.done.length} of ${pieces.length} parts are saved; running it again continues with the remaining ${left}.` : ''}`;
  }
  state.soaAiProgress = null; aiEnd(); render();
}
const SOA_CHECK_SYSTEM = `You are the verification engine inside APAI. Assess claims extracted from an Australian SOA against the CURRENT RATES and REFERENCE PASSAGES supplied by APAI.
Only identify a discrepancy when the supplied authority actually supports it. Do not use your training knowledge to fill gaps. A current ATO rate/cap supplied by APAI is authoritative for statutory figures; user reference passages are authoritative for their covered product/process content.
Classify each result as confirmed_mismatch, potentially_outdated, supported, or authority_not_found. A discrepancy is not automatically a breach. Explain what should be verified and preserve the SOA evidence.
Pay particular attention to contribution caps, transfer balance cap, pension drawdown rates, tax rates/thresholds, super guarantee, product fees/features, assumptions, and values that appear to have lapsed or become outdated.
Reply JSON only: {"checks":[{"status":"confirmed_mismatch|potentially_outdated|supported|authority_not_found","category":"","claim":"","soaValue":"","authorityValue":"","reason":"","action":"","evidence":"","page":0,"reference":""}]}`;
async function crossCheckSoaData() {
  if (AI.task === 'soaCheck') { aiStop(); return; }
  if (AI.task) return;
  if (!state.soaData) { state.soaDataStatus = 'Extract the SOA data first.'; render(); return; }
  if (!geminiReady()) { state.soaDataStatus = 'External AI is currently off. Set up External AI in Rates & settings before cross-checking.'; render(); fillSettings(); setDlg.showModal(); $('#aiProvider').focus(); return; }
  const signal = aiBegin('soaCheck'); setProg('soaCheck', { label: 'Cross-checking SOA data' });
  state.soaDataStatus = 'Cross-checking saved SOA data against current ATO rates and the Reference Library…'; render();
  try {
    const q = soaDataSummary(state.soaData);
    const ref = libBlock(q, aiBudget().ref + 2500);
    const prompt = `${ratesBlock()}\n\n${ref.text || 'REFERENCE PASSAGES: none matched.'}\n\nSAVED SOA DATA:\n${JSON.stringify(state.soaData)}\n\nCheck only claims for which the current rates or reference passages provide meaningful authority.`;
    const out = await aiComplete(SOA_CHECK_SYSTEM, prompt, { signal, onTick: t => { state.soaDataStatus = tickText('External AI is cross-checking SOA data', t); renderSoaCard(); } });
    const parsed = repairJson(out);
    state.soaCrossChecks = parsed && Array.isArray(parsed.checks) ? parsed.checks : [];
    const issues = state.soaCrossChecks.filter(x => x.status === 'confirmed_mismatch' || x.status === 'potentially_outdated');
    state.soaDataStatus = `SOA cross-check complete: ${state.soaCrossChecks.length} checks recorded, ${issues.length} item${issues.length === 1 ? '' : 's'} need verification before remediation.`;
  } catch (err) { state.soaDataStatus = err.stopped ? 'Cross-check stopped. Saved SOA data remains available.' : `SOA cross-check stopped: ${err.message}`; }
  aiEnd(); render();
}
function renderSoaData() {
  const b = $('#soaDataPanel'); if (!b) return;
  const d = state.soaData, checks = state.soaCrossChecks || [];
  if (!d && !state.soaDataStatus && !state.soaAiProgress) { b.innerHTML = ''; return; }
  const issues = checks.filter(x => x.status === 'confirmed_mismatch' || x.status === 'potentially_outdated');
  b.innerHTML = `${state.soaDataStatus ? `<p class="live">${esc(state.soaDataStatus)}</p>` : ''}
    ${state.soaAiProgress ? `<div class="bar" aria-hidden="true"><i style="width:${state.soaAiProgress.pct}%"></i></div><small>${esc(state.soaAiProgress.status)}</small>` : ''}
    ${d ? `<div class="soa-ai-summary"><b>Saved SOA data</b><span>${(d.facts || []).length} facts</span><span>${(d.recommendations || []).length} recommendations</span><span>${(d.claims || []).length} claims</span><span>${(d.fees || []).length} fees</span>${d.extractedAt ? `<small>Extracted ${esc(new Date(d.extractedAt).toLocaleString('en-AU'))}</small>` : ''}</div>` : ''}
    ${checks.length ? `<div class="scroll"><table class="facts"><thead><tr><th>Status</th><th>Category</th><th>SOA claim</th><th>Authority / expected</th><th>Reason / action</th><th>Page</th></tr></thead><tbody>${checks.map(x => `<tr><td><b>${esc(String(x.status || '').replace(/_/g,' '))}</b></td><td>${esc(x.category || '')}</td><td>${esc(x.claim || x.soaValue || '')}</td><td>${esc(x.authorityValue || x.reference || 'Not found')}</td><td>${esc([x.reason, x.action].filter(Boolean).join(' '))}</td><td>${esc(x.page || '')}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${issues.length ? `<p class="note"><b>${issues.length} item${issues.length === 1 ? '' : 's'} need verification.</b> These are verification leads, not automatic breaches. Confirm the underlying source before applying remediation.</p>` : ''}`;
}

// Narrative client summary from whatever has been read so far
const SUMMARY_SYSTEM = `You write a short factual client summary for an Australian paraplanner, using only the FACTS given.
Cover, in this order and only where known: who the client is (age, work, family), income and financial position (super, insurance, debts), risk profile, goals, and the advice requested and adviser instructions.
Then add one sentence starting "Not yet known:" listing important facts that are missing. Do not invent anything. Australian English, under 180 words.
Reply with JSON only: {"summary":"..."}`;
async function aiSummarise() {
  if (AI.task === 'summary') { aiStop(); return; }
  if (AI.task || !state.F) return;
  if (!geminiReady()) { fillSettings(); setDlg.showModal(); $('#aiProvider').focus(); return; }
  const F = state.F, signal = aiBegin('summary');
  const read = state.sources.filter(d => state.aiProg[d.id] && state.aiProg[d.id].complete).length;
  const facts = `FACTS (rule-based extraction plus External AI, from ${state.sources.length} document${state.sources.length > 1 ? 's' : ''}; ${read} fully read by the AI):
${F.fields.map(f => `- ${f.label}${f.person ? ` (${f.person})` : ''}: ${f.display}`).join('\n')}
- Super and investments: ${F.funds.map(f => `${f.fund} ${fmt$(f.balance)}`).join('; ') || 'none found'}
- Existing insurance: ${F.insurance.map(i => `${i.type} ${fmt$(i.amount)}${i.fund ? ' in ' + i.fund : ''}`).join('; ') || 'none found'}
- Debts: ${F.liabilities.map(l => `${l.type} ${fmt$(l.amount)}`).join('; ') || 'none found'}
- Goals: ${F.objectives.map(o => o.text).join('; ') || 'none found'}
- Advice requested: ${F.areas.map(a => a.area).join(', ') || 'none found'}
- Adviser instructions: ${Object.values(F.amounts).map(a => `${a.label} ${fmt$(a.value)}`).join(', ') || 'none found'}`;
  state.aiSummary = { text: null, busy: true }; setProg('summary', { label: 'Writing the client summary' }); renderSources();
  try {
    const out = await aiComplete(SUMMARY_SYSTEM, facts, { signal, ...writeOpts(), onTick: t => { const el = $('#aiSummaryText'); if (el) el.textContent = tickText('External AI writing the summary', t); } });
    let txt = out; try { txt = (repairJson(out) || {}).summary || out; } catch { /* plain text */ }
    state.aiSummary = { text: String(txt).trim(), at: new Date(), basis: `${read} of ${state.sources.length} document${state.sources.length > 1 ? 's' : ''} fully read by the AI` };
  } catch (err) {
    const part = err.partial ? ((repairJson(err.partial) || {}).summary || '') : '';
    state.aiSummary = { text: part ? part + ' …' : (err.stopped ? 'Stopped before the summary was written.' : `Could not write the summary: ${err.message}.`), at: new Date(), basis: 'interrupted' };
  }
  aiEnd(); renderSources();
}
{ const _s = aiSummarise; aiSummarise = async function () { try { await _s.apply(this, arguments); } finally { if (AI.task === 'summary') { aiEnd(); renderSources(); } } }; }
