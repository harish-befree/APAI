/* APAI | js/engine/docx-reader.js
 * Owns: Reads Word (.docx) files into text.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ============================ WORD (.docx) READER ============================ */
async function readZip(buf) {
  const dv = new DataView(buf); let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This file is not a valid .docx (zip) file.');
  const count = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
  const files = {}; let p = cdOff;
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    files[new TextDecoder().decode(new Uint8Array(buf, p + 46, nlen))] = { method, csize, lho };
    p += 46 + nlen + elen + clen;
  }
  return {
    files,
    async bytes(name) {
      const f = files[name]; if (!f) return null;
      const off = f.lho + 30 + dv.getUint16(f.lho + 26, true) + dv.getUint16(f.lho + 28, true), data = new Uint8Array(buf, off, f.csize);
      if (f.method === 0) return new Uint8Array(data);
      if (f.method === 8) return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      throw new Error('Unsupported compression in .docx');
    },
    async read(name) {
      const f = files[name]; if (!f) return null;
      const off = f.lho + 30 + dv.getUint16(f.lho + 26, true) + dv.getUint16(f.lho + 28, true);
      const data = new Uint8Array(buf, off, f.csize);
      if (f.method === 0) return new TextDecoder().decode(data);
      if (f.method === 8) return new TextDecoder().decode(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      throw new Error('Unsupported compression in .docx');
    },
  };
}
async function parseDocx(buf) {
  const zip = await readZip(buf);
  const docXml = await zip.read('word/document.xml');
  if (!docXml) throw new Error('word/document.xml not found. Is this a Word .docx file?');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const parse = x => new DOMParser().parseFromString(x, 'application/xml');
  const attr = (el, n) => el ? (el.getAttributeNS(W, n) ?? el.getAttribute('w:' + n)) : null;
  const kids = (el, n) => Array.from(el.childNodes).filter(c => c.nodeType === 1 && c.localName === n);
  const doc = parse(docXml);
  const pIdx = new Map(Array.from(doc.getElementsByTagNameNS(W, 'p')).map((p, i) => [p, i]));
  const headingStyles = new Set(['Heading1', 'Heading2', 'Heading3', 'Heading4', 'Title', 'Subtitle']), boldStyles = new Set();
  const stylesXml = await zip.read('word/styles.xml');
  if (stylesXml) {
    const info = {};
    for (const el of parse(stylesXml).getElementsByTagNameNS(W, 'style')) {
      const bEl = el.getElementsByTagNameNS(W, 'b')[0];
      info[attr(el, 'styleId')] = { nm: attr(el.getElementsByTagNameNS(W, 'name')[0], 'val') || '', based: attr(el.getElementsByTagNameNS(W, 'basedOn')[0], 'val'),
        outline: el.getElementsByTagNameNS(W, 'outlineLvl').length > 0, bold: !!bEl && !/^(?:0|false)$/.test(attr(bEl, 'val') || '') };
    }
    const isH = (id, d = 0) => { const x = info[id]; if (!x || d > 8 || /toc|contents|char$/i.test(x.nm)) return false; return /heading|title/i.test(x.nm) || x.outline || isH(x.based, d + 1); };
    for (const id in info) { if (isH(id)) headingStyles.add(id); if (info[id].bold) boldStyles.add(id); }
  }
  const hasRendered = doc.getElementsByTagNameNS(W, 'lastRenderedPageBreak').length > 0;
  // Word only saves rendered page breaks for the part of the document it had paginated when the file was saved. Past the last saved break,
  // fall back to explicit page breaks and section breaks so page numbers keep advancing instead of sticking on the last rendered page.
  const lrpb = Array.from(doc.getElementsByTagNameNS(W, 'lastRenderedPageBreak'));
  let renderedEnd = -1; for (const b of lrpb) { let p = b; while (p && p.localName !== 'p') p = p.parentNode; if (p && pIdx.get(p) > renderedEnd) renderedEnd = pIdx.get(p); }
  let estMode = !hasRendered;
  const SKIP = new Set(['pPr', 'rPr', 'del', 'moveFrom', 'instrText', 'delText', 'drawing', 'pict', 'AlternateContent', 'object', 'footnoteReference', 'endnoteReference', 'commentReference']);
  const walkRuns = (node, acc) => {
    for (const n of node.childNodes) {
      if (n.nodeType !== 1 || SKIP.has(n.localName)) continue;
      const ln = n.localName;
      if (ln === 't') {
        acc.text += n.textContent;
        const r = n.parentNode, rPr = r && r.localName === 'r' ? kids(r, 'rPr')[0] : null, b = rPr ? kids(rPr, 'b')[0] : null;
        const len = n.textContent.trim().length; acc.chars = (acc.chars || 0) + len;
        if (b) { if (!/^(?:0|false)$/.test(attr(b, 'val') || '')) acc.bold = (acc.bold || 0) + len; } else acc.inherit = (acc.inherit || 0) + len;
      }
      else if (ln === 'tab') acc.text += '\t';
      else if (ln === 'noBreakHyphen') acc.text += '-';
      else if (ln === 'br') { const ty = attr(n, 'type'); if (ty === 'page') { if (acc.est) { if (acc.text.trim()) acc.post++; else acc.pre++; } } else acc.text += ' '; }
      else if (ln === 'lastRenderedPageBreak') { if (acc.text.trim()) acc.post++; else acc.pre++; }
      else walkRuns(n, acc);
    }
  };
  const out = []; let phys = 1, sec = 0; const secStart = [];
  const doPara = p => {
    if (hasRendered && pIdx.get(p) > renderedEnd) estMode = true;
    const acc = { text: '', pre: 0, post: 0, est: estMode };
    walkRuns(p, acc);
    const pPr = kids(p, 'pPr')[0];
    let heading = false, sectPr = null;
    if (!pPr && acc.chars > 0 && (acc.bold || 0) >= acc.chars) { const t = acc.text.trim(); if (t.length >= 3 && t.length <= 90 && !/[.,;:!?]$/.test(t) && !ADDRESS_RE.test(t) && !/%|\$\d/.test(t)) heading = true; }
    if (pPr) {
      const ps = kids(pPr, 'pStyle')[0]; if (ps && headingStyles.has(attr(ps, 'val'))) heading = true;
      const styleBold = ps && boldStyles.has(attr(ps, 'val')), t = acc.text.trim();
      const allBold = acc.chars > 0 && (acc.bold || 0) + (styleBold ? acc.inherit || 0 : 0) >= acc.chars;
      if (allBold && t.length >= 3 && t.length <= 90 && !/[.,;:!?]$/.test(t) && !ADDRESS_RE.test(t) && !/%|\$\d/.test(t) && !/^(?:Client|Adviser|Date|Prepared)/i.test(t)) heading = true;
      if (kids(pPr, 'outlineLvl').length) heading = true;
      const pbb = kids(pPr, 'pageBreakBefore')[0]; if (acc.est && pbb && !/^(?:0|false)$/.test(attr(pbb, 'val') || '')) acc.pre++;
      sectPr = kids(pPr, 'sectPr')[0] || null;
    }
    return { acc, heading, sectPr };
  };
  const endSection = sp => {
    const pn = sp && kids(sp, 'pgNumType')[0]; const s = pn ? attr(pn, 'start') : null;
    secStart[sec] = s !== null && s !== '' ? +s : null;
    const ty = sp && kids(sp, 'type')[0];
    if (estMode && (ty ? attr(ty, 'val') : 'nextPage') !== 'continuous') phys++;
    sec++;
  };
  const walkBody = el => {
    for (const n of el.childNodes) {
      if (n.nodeType !== 1) continue;
      if (n.localName === 'p') {
        const r = doPara(n); phys += r.acc.pre;
        out.push({ text: r.acc.text.replace(/[ \u00a0]+/g, ' ').replace(/\t+/g, '\t').trimEnd(), phys, sec, heading: r.heading && !!r.acc.text.trim(), paras: [[pIdx.get(n)]] });
        phys += r.acc.post; if (r.sectPr) endSection(r.sectPr);
      } else if (n.localName === 'tbl') {
        for (const tr of kids(n, 'tr')) {
          const cells = [], cellP = []; let rowPhys = null;
          for (const tc of kids(tr, 'tc')) {
            const parts = []; cellP.push(Array.from(tc.getElementsByTagNameNS(W, 'p')).map(q => pIdx.get(q)));
            for (const p of tc.getElementsByTagNameNS(W, 'p')) { const r = doPara(p); phys += r.acc.pre; if (rowPhys === null) rowPhys = phys; parts.push(r.acc.text.replace(/\s+/g, ' ').trim()); phys += r.acc.post; }
            cells.push(parts.filter(Boolean).join('\u2028'));   // paragraph break inside a cell: keeps names, sentences and figures from running together
          }
          out.push({ text: cells.join('\t'), phys: rowPhys ?? phys, sec, heading: false, paras: cellP, row: true });
        }
        out.push({ text: '', phys, sec, heading: false });
      } else if (n.localName === 'sdt') { const c = kids(n, 'sdtContent')[0]; if (c) walkBody(c); }
      else if (n.localName === 'customXml') walkBody(n);
      else if (n.localName === 'sectPr') { const pn = kids(n, 'pgNumType')[0]; const s = pn ? attr(pn, 'start') : null; secStart[sec] = s !== null && s !== '' ? +s : null; }
    }
  };
  walkBody(doc.getElementsByTagNameNS(W, 'body')[0]);
  // Displayed page number = physical page adjusted for any section that restarts numbering
  const firstPhys = []; out.forEach(o => { if (firstPhys[o.sec] === undefined) firstPhys[o.sec] = o.phys; });
  const offsets = []; let off = 0;
  for (let s = 0; s <= sec; s++) { if (secStart[s] !== null && secStart[s] !== undefined && firstPhys[s] !== undefined) off = secStart[s] - firstPhys[s]; offsets[s] = off; }
  const lineParas = out.map(o => o.paras ? { c: o.paras, row: !!o.row } : null);
  const lines = out.map(o => o.text), pages = out.map(o => o.phys + (offsets[o.sec] || 0));
  const headingLines = out.map((o, i) => o.heading ? i : -1).filter(i => i >= 0);
  // Header/footer and document-title text (often carries a previous client's name)
  const hf = [];
  for (const name of Object.keys(zip.files).filter(n => /^word\/(?:header|footer)\d*\.xml$/.test(n)).sort()) {
    const x = parse(await zip.read(name));
    for (const p of x.getElementsByTagNameNS(W, 'p')) { const acc = { text: '', pre: 0, post: 0 }; walkRuns(p, acc); const t = acc.text.replace(/\s+/g, ' ').trim(); if (t && !hf.includes(t)) hf.push(t); }
  }
  const core = await zip.read('docProps/core.xml');
  if (core) { const cx = parse(core); for (const tag of ['title', 'subject']) { const el = cx.getElementsByTagNameNS('*', tag)[0]; const t = el && el.textContent.trim(); if (t) hf.push(`Document ${tag}: ${t}`); } }
  let hfStart;
  if (hf.length) { hfStart = lines.length; lines.push('WORD HEADER AND FOOTER TEXT'); pages.push(null); headingLines.push(hfStart); hf.forEach(t => { lines.push(t); pages.push(null); lineParas.push(null); }); lineParas[hfStart] = null; }
  const commentsXml = await zip.read('word/comments.xml');
  const comments = commentsXml ? parse(commentsXml).getElementsByTagNameNS(W, 'comment').length : 0;
  const tracked = ['ins', 'del', 'moveFrom', 'moveTo'].reduce((a, t) => a + doc.getElementsByTagNameNS(W, t).length, 0);
  const pageCount = Math.max(1, ...pages.filter(p => p !== null));
  return {
    text: lines.join('\n'), buf,
    meta: { lineParas, pageOfLine: pages, pageSource: hasRendered ? (renderedEnd < pIdx.size - 1 && estMode ? "Word's saved page layout, then page and section breaks (estimated) for the rest" : "Word's saved page layout") : 'page and section breaks in the Word file (estimated)', headingLines, hfStart, docx: { comments, tracked, pageCount, hasRendered } },
  };
}
