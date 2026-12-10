/* APAI | js/generate/template-learn.js
 * Owns: Learn a template from an example SOA.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ============================ v79: learn a template ============================ */
// One Word template is read once: its headings, order, tables, fields, fixed wording, fonts and styles are kept. Client names, amounts, dates, addresses and
// identifiers found in the file are never stored. Generated SOAs are then built inside the template's own package (styles, header, footer, logo).
const TPL_ROLES = [['cover', 'Cover page / title'], ['letter', 'Cover letter'], ['summary', 'Executive summary and goals'], ['scope', 'About this advice (scope)'], ['about', 'About you'], ['risk', 'Your risk profile'],
  ['recs', 'Recommendations / strategies'], ['replacement', 'Replacement of products'], ['review', 'Reviewing your advice'], ['fees', 'Costs of our advice'], ['conflicts', 'Relationship disclosure'],
  ['important', 'Important information'], ['next', 'Next steps'], ['atp', 'Authority to proceed'], ['fixed', 'Keep as fixed text only'], ['skip', 'Do not use']];
const TPL_REQUIRED = ['summary', 'scope', 'about', 'risk', 'recs', 'fees', 'conflicts', 'important', 'next', 'atp'];
const TPL_ROLE_RE = [['letter', /cover letter|^dear\b/i], ['cover', /^(?:statement|record) of advice|^(?:soa|roa)\b|^cover(?: page)?$|^title\b/i],
  ['summary', /executive summary|summary of (?:our |the )?advice|advice summary|\bgoals?\b|objectives|reasons? for (?:seeking )?advice/i],
  ['scope', /about this advice|\bscope\b|what (?:we|our advice) (?:will )?cover|advice (?:we|i) (?:are |am )?provid/i],
  ['about', /about you|your (?:personal |current |financial )?(?:situation|circumstances|details|position|profile)|client (?:details|profile)|what you told us/i],
  ['risk', /risk profile|investment profile|risk tolerance|attitude to risk/i], ['replacement', /replace|switch|product comparison|comparison of/i],
  ['recs', /recommend|strateg|our advice to you|wealth strategy/i], ['conflicts', /conflict|relationship disclosure|disclosure of (?:interests|relationship)|remuneration and (?:other )?benefits/i],
  ['fees', /cost|\bfees?\b|remuneration|charges/i], ['review', /review|ongoing|monitor|future consideration/i], ['next', /next steps|how to proceed|what happens next|implementing/i],
  ['atp', /authority to proceed|authori[sz]ation|acknowledg|acceptance|sign(?:ing)? off/i], ['important', /important information|disclaimer|limitations?|general information|privacy|complaints|additional information/i]];
const TPL_FIELD_RE = /\[[^\]\n]{2,40}\]|\{\{[^}\n]{2,40}\}\}|<<[^>\n]{2,40}>>|«[^»\n]{2,40}»/g;
const TPL_PII = [['email', /[\w.+-]+@[\w-]+\.[\w.-]+/], ['phone', /(?:\+?61|\b0)[ \d()-]{8,14}\d/], ['identifier', /\b(?:AFSL|ABN|ACN|AR|Licen[cs]e)(?:\s*(?:No\.?|Number|#))?\s*:?\s*\d[\d ]{4,13}\d\b|\b\d{2} \d{3} \d{3} \d{3}\b/i],
  ['amount', /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|million))?/i],
  ['date', /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?\s+\d{4}\b|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}\b/i],
  ['address', /\b\d{1,5}\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+(?:Street|St|Road|Rd|Avenue|Ave|Drive|Dr|Court|Ct|Place|Pl|Lane|Ln|Parade|Pde|Boulevard|Blvd)\b|\b(?:NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\s+\d{4}\b/]];
const tplHasName = t => { for (const m of String(t).matchAll(/\b([A-Z][a-z]{2,})(?:\s+[A-Z][a-z'’-]{2,})?/g)) { const w = m[1].toLowerCase(); if (GIVEN_NAMES.has(w) && !COMMON_WORDS.has(w) && !NAME_STOP.has(w) && !ORG_NOUNS.has(w)) return true; } return false; };
// scrub everything except the template's own [fields]
const tplScrubKeep = t => String(t).split(new RegExp('(' + TPL_FIELD_RE.source + ')', 'g')).map((x, i) => i % 2 ? x : tplScrub(x)).join('');
const tplPii = t => { const hit = TPL_PII.find(([, re]) => re.test(t)); return hit ? hit[0] : tplHasName(t) ? 'name' : null; };
const tplScrub = t => { let x = String(t); for (const [k, re] of TPL_PII) x = x.replace(new RegExp(re.source, re.flags.includes('i') ? 'gi' : 'g'), `[${k}]`); return x.replace(/\b([A-Z][a-z]{2,})(?:\s+[A-Z][a-z'’-]{2,})?/g, (m, a) => { const w = a.toLowerCase(); return GIVEN_NAMES.has(w) && !COMMON_WORDS.has(w) && !NAME_STOP.has(w) && !ORG_NOUNS.has(w) ? '[client name]' : m; }); };
const tplU8b64 = u => { let b = ''; for (let i = 0; i < u.length; i += 0x8000) b += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(b); };
const tplB64u8 = b => { const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const tplFieldTarget = n => /client|customer|insured|member/i.test(n) ? 'client names' : /adviser|advisor|planner|author|prepared by/i.test(n) ? 'adviser' : /\bAR\b|authori[sz]ed rep/i.test(n) ? 'AR number' : /afsl|licen[cs]e number/i.test(n) ? 'AFSL' : /licensee|dealer|practice|company|entity|firm/i.test(n) ? 'licensee' : /doc(?:ument)? type|soa|roa/i.test(n) ? 'document type' : /date/i.test(n) ? 'advice date' : null;
const TPL = (() => {
  const KEY = 'apa:tpl'; let T = null, memOnly = false;
  try { T = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { T = null; }
  const persist = () => { memOnly = false; try { if (T) localStorage.setItem(KEY, JSON.stringify(T)); else localStorage.removeItem(KEY); } catch (e) { memOnly = !!T; } return !memOnly; };
  const roleOf = (title, used) => { const hit = TPL_ROLE_RE.find(([, re]) => re.test(title)); const r = hit ? hit[0] : 'fixed'; return r !== 'fixed' && used.has(r) ? 'fixed' : r; };
  async function learn(buf, fileName) {
    const zip = await readZip(buf), docXml = await zip.read('word/document.xml');
    if (!docXml) throw new Error('word/document.xml not found. Is this a Word .docx file?');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', parse = x => new DOMParser().parseFromString(x, 'application/xml');
    const attr = (el, n) => el ? (el.getAttributeNS(W, n) ?? el.getAttribute('w:' + n)) : null, kids = (el, n) => el ? Array.from(el.children).filter(c => c.localName === n) : [], first = (el, n) => kids(el, n)[0];
    const stylesXml = (await zip.read('word/styles.xml')) || '', sdoc = stylesXml ? parse(stylesXml) : null, styles = {};
    if (sdoc) Array.from(sdoc.getElementsByTagNameNS(W, 'style')).forEach(st => { const id = attr(st, 'styleId'); styles[id] = { id, name: String(attr(first(st, 'name'), 'val') || id), type: attr(st, 'type'), el: st }; });
    const byName = (...ns) => { const x = Object.values(styles).find(t => t.type === 'paragraph' && ns.includes(t.name.toLowerCase())); return x ? x.id : null; };
    const styleMap = { h1: byName('heading 1'), h2: byName('heading 2'), h3: byName('heading 3'), title: byName('title'), bullet: byName('list bullet', 'bullet', 'dot bullet') || Object.values(styles).filter(t => t.type === 'paragraph' && /bullet/i.test(t.name)).map(t => t.id)[0] || null,
      tableText: byName('table text', 'table paragraph', 'tabletext'), bodyText: byName('body text', 'bodytext') };
    const lvlOf = id => { const nm = id && styles[id] ? styles[id].name.toLowerCase() : ''; const m = /^heading ([1-9])$/.exec(nm); return m ? +m[1] : nm === 'title' ? 0 : null; };
    const rpr = el => { const r = first(el, 'rPr'); if (!r) return {}; const f = first(r, 'rFonts'), sz = first(r, 'sz'), c = first(r, 'color'); return { font: f ? (attr(f, 'ascii') || attr(f, 'hAnsi')) : null, size: sz ? +attr(sz, 'val') / 2 : null, color: c && attr(c, 'val') !== 'auto' ? attr(c, 'val') : null, bold: !!first(r, 'b') }; };
    const dd = sdoc ? first(first(sdoc.documentElement, 'docDefaults'), 'rPrDefault') : null, dr = dd ? rpr(dd) : {};
    let font = dr.font; if (!font || /theme/i.test(font)) { const th = await zip.read('word/theme/theme1.xml'); const m = th ? /<a:minorFont>\s*<a:latin typeface="([^"]+)"/.exec(th) : null; font = m ? m[1] : (dr.font || 'Calibri'); }
    const h1s = styleMap.h1 ? rpr(styles[styleMap.h1].el) : {}, bodyS = styles.Normal ? rpr(styles.Normal.el) : {}; if (bodyS.font) font = bodyS.font;
    const doc = parse(docXml), bodyEl = doc.getElementsByTagNameNS(W, 'body')[0];
    const paraText = p => { let t = ''; const walk = n => { for (const c of Array.from(n.childNodes)) { if (c.nodeType !== 1) continue; if (c.localName === 't') t += c.textContent; else if (c.localName === 'tab') t += ' '; else if (c.localName === 'fldSimple') { const m = /MERGEFIELD\s+"?([^"\\]+?)"?\s*(?:\\|$)/i.exec(attr(c, 'instr') || ''); t += m ? `«${m[1].trim()}»` : c.textContent; } else if (c.localName !== 'pPr') walk(c); } }; walk(p); return t.replace(/\s+/g, ' ').trim(); };
    const items = []; let pageBreaks = (docXml.match(/w:br [^>]*w:type="page"/g) || []).length;
    for (const el of Array.from(bodyEl.children)) {
      if (el.localName === 'p') { const ppr = first(el, 'pPr'), sid = ppr ? attr(first(ppr, 'pStyle'), 'val') : null, runsB = kids(el, 'r').filter(r => (first(r, 't') || {}).textContent && (first(r, 't').textContent.trim())); const ol = ppr ? first(ppr, 'outlineLvl') : null;
        let lv = lvlOf(sid); if (lv === null && ol) lv = +attr(ol, 'val') + 1; items.push({ k: 'p', text: paraText(el), sid, lv, allBold: runsB.length > 0 && runsB.every(r => { const rp = first(r, 'rPr'); return !!(rp && first(rp, 'b')); }) }); }
      else if (el.localName === 'tbl') { const tr = kids(el, 'tr')[0], cells = tr ? kids(tr, 'tc') : [], fills = cells.map(c => { const tc = first(c, 'tcPr'), sh = tc ? first(tc, 'shd') : null; return sh ? attr(sh, 'fill') : null; });
        items.push({ k: 't', headers: cells.map(c => Array.from(c.getElementsByTagNameNS(W, 'p')).map(paraText).join(' ').trim()), fills }); }
    }
    if (!items.some(i => i.k === 'p' && i.lv !== null && i.lv <= 2 && i.text)) items.forEach(i => { if (i.k === 'p' && i.allBold && i.text.length >= 3 && i.text.length <= 60 && !/[.:;,]$/.test(i.text)) i.lv = 1; });
    const secs = []; let cur = null, redacted = 0; const used = new Set();
    const open = (title, lv) => { const t = tplScrub(title); cur = { title: t, level: lv, role: 'fixed', fixed: [], tables: [], fields: [] }; secs.push(cur); };
    for (const it of items) {
      if (it.k === 'p') {
        if (!it.text) continue;
        if (it.lv !== null && it.lv <= 2) { open(it.text, it.lv); continue; }
        if (!cur) open('Opening page', 0);
        const f = it.text.match(TPL_FIELD_RE) || []; f.forEach(x => { const n = x.replace(/^\[|\]$|^\{\{|\}\}$|^<<|>>$|^«|»$/g, '').trim(); if (!cur.fields.includes(n)) cur.fields.push(n); });
        if (it.text.length < 25 || it.lv !== null) continue;
        if (!f.length && tplPii(it.text)) { redacted++; continue; }
        if (cur.fixed.length < 10 && it.text.length <= 900) cur.fixed.push(f.length ? tplScrubKeep(it.text) : it.text);
      } else { if (!cur) open('Opening page', 0); const hd = it.headers.filter(Boolean); if (hd.length && !hd.some(h => !h.match(TPL_FIELD_RE) && tplPii(h))) cur.tables.push(hd.slice(0, 8)); else if (hd.length) redacted++; }
    }
    secs.forEach(sc => { sc.role = sc.title === 'Opening page' ? 'cover' : roleOf(sc.title, used); if (sc.role !== 'fixed') used.add(sc.role); });
    const cnt = {}; items.filter(i => i.k === 't').forEach(t => t.fills.forEach(f => { if (f && !/^(auto|FFFFFF)$/i.test(f)) cnt[f] = (cnt[f] || 0) + 1; }));
    const accent = (Object.entries(cnt).sort((a, b) => b[1] - a[1])[0] || [])[0] || h1s.color || '404040';
    const hf = []; for (const n of Object.keys(zip.files)) if (/^word\/(?:header|footer)\d*\.xml$/.test(n)) { const x = await zip.read(n); hf.push(String(x).replace(/<w:p[ >][\s\S]*?<\/w:p>/g, m => (m.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('') + ' ')); }
    const hfText = tplScrub(hf.join(' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 300);
    const root = (/^[\s\S]*?<w:document\b[^>]*>/.exec(docXml) || [''])[0];
    const sp = kids(bodyEl, 'sectPr').pop(); const sect = sp ? new XMLSerializer().serializeToString(sp).replace(/\sxmlns(?::\w+)?="[^"]*"/g, '') : '';
    const parts = {}; for (const n of Object.keys(zip.files)) { if (n === 'word/document.xml' || /\/$/.test(n)) continue; const u = await zip.bytes(n); if (u) parts[n] = tplU8b64(u); }
    const size = Object.values(parts).reduce((a, b) => a + b.length, 0);
    return { name: String(fileName || 'Template').replace(/\.docx$/i, ''), fileName, learnedAt: new Date().toISOString(), enabled: true, sections: secs, styleMap, styles: { font, size: bodyS.size || dr.size || 11, h1Font: h1s.font || font, h1Color: h1s.color || null, accent }, accent,
      breaks: pageBreaks >= 2, redacted, headerFooter: hfText, root, sect, parts, size, fields: [...new Set(secs.flatMap(x => x.fields))] };
  }
  return {
    get: () => T, active: () => (T && T.enabled !== false && T.root ? T : null), memOnly: () => memOnly, learn,
    set(t) { T = t; return persist(); }, remove() { T = null; persist(); }, save() { return persist(); },
    parts() { const o = {}; for (const [k, v] of Object.entries(T.parts || {})) o[k] = tplB64u8(v); return o; },
    missing(t) { t = t || T; return t ? TPL_REQUIRED.filter(r => !t.sections.some(x => x.role === r)) : []; },
  };
})();

// Word body XML -> HTML for the Live preview: the same content the Word file has, so what is read here is what is downloaded
function docxToHtml(docXml, tpl) {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', doc = new DOMParser().parseFromString(docXml, 'application/xml'), body = doc.getElementsByTagNameNS(W, 'body')[0];
  if (!body) return '<p>The preview could not be built.</p>';
  const attr = (el, n) => el ? (el.getAttributeNS(W, n) ?? el.getAttribute('w:' + n)) : null, kids = (el, n) => el ? Array.from(el.children).filter(c => c.localName === n) : [], first = (el, n) => kids(el, n)[0];
  const E = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const sm = tpl ? tpl.styleMap : {}, accent = '#' + ((tpl && tpl.accent) || '404040');
  const kind = id => { if (!id) return 'p'; if (/^(?:TOCHeader)$/.test(id)) return 'hide'; if (id === sm.title || /MajorTitle|^Title$/.test(id)) return 'title'; if (id === sm.h1 || /^(?:Heading1|NonTOC1)$/.test(id)) return 'h1'; if (id === sm.h2 || /^(?:Heading2|DRAFTSectionHeading2)$/.test(id)) return 'h2'; if (id === sm.h3 || /^(?:NonTOC2|Heading3|DRAFTParagraphHeading)$/.test(id)) return 'h3'; if ((sm.bullet && id === sm.bullet) || /bullet/i.test(id)) return 'li'; return 'p'; };
  const run = r => { let h = ''; for (const c of Array.from(r.children)) { if (c.localName === 't') h += E(c.textContent); else if (c.localName === 'tab') h += '&emsp;'; else if (c.localName === 'br') h += attr(c, 'type') === 'page' ? '<span class="pbk"></span>' : '<br>'; else if (c.localName === 'drawing') { const bl = c.getElementsByTagNameNS('*', 'blip')[0], id = bl && (bl.getAttribute('r:embed') || bl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')), src = id && soaDocx.media && soaDocx.media[id]; if (src) { const ex = c.getElementsByTagNameNS('*', 'extent')[0], cx = ex ? +ex.getAttribute('cx') : 0, wpx = cx ? Math.round(cx / 9525) : 0; h += `<img class="d-img" src="${src}" alt="" style="${wpx ? `width:${wpx}px;` : ''}max-width:100%;height:auto">`; } } } if (!h) return ''; const rp = first(r, 'rPr'), st = []; if (rp) { if (first(rp, 'b')) st.push('font-weight:700'); if (first(rp, 'i')) st.push('font-style:italic'); const c = first(rp, 'color'); if (c && attr(c, 'val') && attr(c, 'val') !== 'auto') st.push('color:#' + attr(c, 'val')); } return st.length ? `<span style="${st.join(';')}">${h}</span>` : h; };
  const para = (p, inCell) => { const ppr = first(p, 'pPr'), id = ppr ? attr(first(ppr, 'pStyle'), 'val') : null; let k = kind(id); if (k === 'hide') return ''; const inner = kids(p, 'r').map(run).join(''), jc = ppr ? attr(first(ppr, 'jc'), 'val') : null; const txt = inner.replace(/<[^>]+>/g, '').trim();
    const rp = ppr ? first(ppr, 'rPr') : null; if (rp && first(rp, 'b') && k === 'p' && !inCell && txt.length < 70 && /sz/.test(new XMLSerializer().serializeToString(rp))) k = 'h2';
    const st = jc === 'center' ? ' style="text-align:center"' : ''; if (!txt && !inner.includes('pbk') && !inner.includes('<img')) return inCell ? '' : '<div class="gap"></div>';
    return k === 'li' ? `<div class="li"${st}>•&nbsp;${inner}</div>` : `<${k === 'p' ? 'p' : k}${st} class="d-${k}">${inner}</${k === 'p' ? 'p' : k}>`; };
  const tbl = t => { const rows = kids(t, 'tr'); if (rows.length === 1 && kids(rows[0], 'tc').length === 2) { const c2 = kids(rows[0], 'tc')[1], ps = kids(c2, 'p'); if (ps[0] && kind(attr(first(first(ps[0], 'pPr'), 'pStyle'), 'val')) === 'h1') return para(ps[0]).replace(/^<[^>]*>/, '<h1 class="d-h1 banner">'); }
    return '<table class="d-t">' + rows.map((tr, ri) => '<tr>' + kids(tr, 'tc').map(tc => { const tp = first(tc, 'tcPr'), sh = tp ? first(tp, 'shd') : null, fill = sh && attr(sh, 'fill') && !/^(auto|FFFFFF)$/i.test(attr(sh, 'fill')) ? '#' + attr(sh, 'fill') : null; const inner = Array.from(tc.children).map(x => x.localName === 'p' ? para(x, true) : x.localName === 'tbl' ? tbl(x) : '').join('');
      const lum = fill ? (parseInt(fill.slice(1, 3), 16) * 0.3 + parseInt(fill.slice(3, 5), 16) * 0.59 + parseInt(fill.slice(5, 7), 16) * 0.11) : 0;
      return `<td${fill ? ` style="background:${fill};color:${lum > 170 ? '#1b1b1b' : '#fff'};font-weight:${lum > 170 ? 600 : 700}"` : ''}>${inner || '&nbsp;'}</td>`; }).join('') + '</tr>').join('') + '</table>'; };
  let out = ''; for (const el of Array.from(body.children)) { if (el.localName === 'p') out += para(el); else if (el.localName === 'tbl') out += tbl(el); }
  const font = tpl && tpl.styles ? tpl.styles.font : 'Arial';
  return `<div class="docpage" style="--acc:${accent};font-family:'${E(font)}',Arial,sans-serif">${out}</div>`;
}

function soaDocx(G, plan, F, opts = {}) {
  const tpl = opts.plain ? null : TPL.active();
  const X = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // every [TBC: …] is highlighted yellow with black text, so the adviser can find what is still open
  const runs = (t, rPr = '') => String(t).split('\n').map((line, i) => `${i ? '<w:r><w:br/></w:r>' : ''}${line.split(/(\[TBC[^\]]*\])/).filter(x => x !== '').map(x => /^\[TBC/.test(x) ? `<w:r><w:rPr>${rPr.replace(/<w:color [^>]*\/>/g, '')}<w:color w:val="000000"/><w:highlight w:val="yellow"/></w:rPr><w:t xml:space="preserve">${X(x)}</w:t></w:r>` : `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${X(x)}</w:t></w:r>`).join('') || '<w:r><w:t xml:space="preserve"></w:t></w:r>'}`).join('');
  const P = (t, style, o = {}) => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${o.keep ? '<w:keepNext/>' : ''}${o.before !== undefined || o.after !== undefined ? `<w:spacing${o.before !== undefined ? ` w:before="${o.before}"` : ''}${o.after !== undefined ? ` w:after="${o.after}"` : ''}/>` : ''}${o.center ? '<w:jc w:val="center"/>' : ''}${o.rPr ? `<w:rPr>${o.rPr}</w:rPr>` : ''}</w:pPr>${runs(t, o.rPr || '')}</w:p>`;
  const B = '<w:b/>', GREY = '<w:b/><w:color w:val="404040"/>';
  const H2 = t => P(t, 'Heading2', tpl && !tpl.styleMap.h2 ? { rPr: '<w:b/><w:sz w:val="26"/>' } : {});
  const Sub = t => P(t, 'NonTOC2', tpl && !tpl.styleMap.h3 ? { rPr: '<w:b/>' } : {});
  const Bul = t => tpl && !tpl.styleMap.bullet ? P('• ' + t) : P(t, 'DotBullet');
  const MK = k => '\u0001' + k;
  const Body = t => P(t, null, { after: 120 });
  const Spacer = () => P('', '4ptSpacer');
  const PageBreak = () => '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  const WHITE = '<w:tcBorders><w:top w:val="single" w:sz="24" w:space="0" w:color="FFFFFF"/><w:left w:val="single" w:sz="24" w:space="0" w:color="FFFFFF"/><w:bottom w:val="single" w:sz="24" w:space="0" w:color="FFFFFF"/><w:right w:val="single" w:sz="24" w:space="0" w:color="FFFFFF"/></w:tcBorders>';
  const LINE = '<w:tcBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="DDDDDD"/></w:tcBorders>';
  const cellText = (t, style) => String(t ?? '').split('\n').filter((l, i, a) => l.trim() || a.length === 1).map(l => /^- /.test(l) ? Bul(l.slice(2)) : P(l, style || (/^\[TBC/.test(l) ? null : 'TableText'))).join('') || P('', 'TableText');
  // section banner: icon + title, with the near-invisible TOC entry the template uses for its contents page
  const KitBanner = title => `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="0"/></w:tblPr><w:tblGrid><w:gridCol w:w="859"/><w:gridCol w:w="8779"/></w:tblGrid><w:tr><w:trPr><w:trHeight w:val="606"/></w:trPr><w:tc><w:tcPr><w:tcW w:w="436" w:type="pct"/><w:tcBorders><w:bottom w:val="single" w:sz="18" w:space="0" w:color="404040"/></w:tcBorders></w:tcPr><w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="408305" cy="359410"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="1" name="section icon"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="section icon"/><pic:cNvPicPr><a:picLocks noChangeAspect="1" noChangeArrowheads="1"/></pic:cNvPicPr></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId17"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr bwMode="auto"><a:xfrm><a:off x="0" y="0"/><a:ext cx="408305" cy="359410"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:tc><w:tc><w:tcPr><w:tcW w:w="4564" w:type="pct"/><w:tcBorders><w:bottom w:val="single" w:sz="18" w:space="0" w:color="404040"/></w:tcBorders><w:vAlign w:val="center"/></w:tcPr>${P(title, 'NonTOC1')}</w:tc></w:tr></w:tbl>${P(title, 'TOCHeader')}`;
  const Banner = title => tpl ? `\u0002${title}\u0003` : KitBanner(title);
  // data table: dark header row, light rules between rows
  const Tbl = (headers, rows, widths) => {
    const n = headers.length, w = widths || headers.map(() => Math.floor(5000 / n));
    const tc = (t, i, head, tot) => `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="pct"/>${head ? WHITE + '<w:shd w:val="clear" w:color="auto" w:fill="404040"/>' : LINE + (tot ? '<w:shd w:val="clear" w:color="auto" w:fill="EDEDED"/>' : '')}<w:vAlign w:val="center"/></w:tcPr>${head ? P(t, i ? 'TableHeaderCentered' : 'TableHeader-White', { rPr: '<w:b/><w:color w:val="FFFFFF"/>' }) : tot ? P(t, 'TableText', { rPr: '<w:b/>' }) : cellText(t, i ? null : 'TableText')}</w:tc>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="0"/></w:tblPr><w:tblGrid>${w.map(x => `<w:gridCol w:w="${Math.round(x * 9638 / 5000)}"/>`).join('')}</w:tblGrid><w:tr><w:trPr><w:trHeight w:val="340"/><w:tblHeader/></w:trPr>${headers.map((h, i) => tc(h, i, true)).join('')}</w:tr>${rows.map(r => { const tot = /^(?:Total\b|Net position$)/i.test(String(r[0] || '')); return `<w:tr><w:trPr><w:trHeight w:val="340"/></w:trPr>${r.map((c, i) => tc(c, i, false, tot)).join('')}</w:tr>`; }).join('')}</w:tbl>${Spacer()}`;
  };
  // the "Why this benefits you / Things you should consider / Alternatives considered" boxes
  const Label = (label, items) => `<w:tbl><w:tblPr><w:tblW w:w="9854" w:type="dxa"/><w:tblInd w:w="-108" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="0"/></w:tblPr><w:tblGrid><w:gridCol w:w="1750"/><w:gridCol w:w="8104"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="1750" w:type="dxa"/></w:tcPr>${P(label, null, { before: 120, rPr: GREY })}</w:tc><w:tc><w:tcPr><w:tcW w:w="8104" w:type="dxa"/></w:tcPr>${(items.length ? items : ['[TBC: to be completed by the adviser]']).map(t => P(t, 'DotBullet', { before: 120 })).join('')}</w:tc></w:tr></w:tbl>${Spacer()}`;
  // flow chart: Today -> Recommended action -> After advice, one row per recommendation, in shaded blocks joined by arrows
  const Flow = rows => {
    const bd = '<w:tcBorders><w:top w:val="single" w:sz="24" w:space="0" w:color="FFFFFF"/><w:bottom w:val="single" w:sz="24" w:space="0" w:color="FFFFFF"/><w:left w:val="single" w:sz="6" w:space="0" w:color="FFFFFF"/><w:right w:val="single" w:sz="6" w:space="0" w:color="FFFFFF"/></w:tcBorders>';
    const W5 = [1350, 250, 1800, 250, 1350];
    const tc = (t, i, fill, rPr) => `<w:tc><w:tcPr><w:tcW w:w="${W5[i]}" w:type="pct"/>${bd}${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${P(t, null, { rPr, center: !fill || i % 2 === 1, after: 40 })}</w:tc>`;
    const arrow = i => tc('▶', i, null, '<w:b/><w:color w:val="0A6F7B"/>');
    const head = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${tc('Today', 0, '404040', '<w:b/><w:color w:val="FFFFFF"/>')}${tc('', 1, null, '')}${tc('Recommended action', 2, '404040', '<w:b/><w:color w:val="FFFFFF"/>')}${tc('', 3, null, '')}${tc('After advice', 4, '404040', '<w:b/><w:color w:val="FFFFFF"/>')}</w:tr>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="0"/></w:tblPr><w:tblGrid>${W5.map(x => `<w:gridCol w:w="${Math.round(x * 9638 / 5000)}"/>`).join('')}</w:tblGrid>${head}${rows.map(r => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${tc(r.today, 0, 'EDEDED', '')}${arrow(1)}${tc(r.action, 2, 'DCEBEE', '<w:b/>')}${arrow(3)}${tc(r.after, 4, 'E3F1E3', '')}</w:tr>`).join('')}</w:tbl>`;
  };
  /* ---- read the editable draft sections back into structure ---- */
  const S = G.sections, lines = k => String(S[k] || '').split('\n').slice(1).map(l => l.trim()).filter(Boolean);
  const bullets = arr => arr.filter(l => /^- /.test(l)).map(l => l.slice(2));
  const prose = arr => arr.filter(l => !/^- /.test(l));
  const recBlocks = k => { const out = { why: '', benefits: [], risks: [], costs: [], alternatives: [], replacement: [] }; let cur = null; const map = { [DRAFT_HEADINGS.why]: 'why', [DRAFT_HEADINGS.benefits]: 'benefits', [DRAFT_HEADINGS.risks]: 'risks', [DRAFT_HEADINGS.costs]: 'costs', [DRAFT_HEADINGS.alternatives]: 'alternatives', [DRAFT_HEADINGS.replacement]: 'replacement' };
    String(S[k] || '').split('\n').slice(2).forEach(l => { l = l.trim(); if (!l) return; if (map[l]) { cur = map[l]; return; } if (!cur) return; if (cur === 'why') out.why += (out.why ? ' ' : '') + l; else out[cur].push(l.replace(/^- /, '')); });
    return out; };
  const nm = F && F.persons.length ? F.persons : (plan.clientNames && plan.clientNames.length ? plan.clientNames : ['[TBC: client name]']), first = n => String(n).split(' ')[0], both = nm.length > 1 ? `${first(nm[0])} and ${first(nm[1])}` : first(nm[0]);
  const alias = {};   // fact find labels such as "Client 1" / "Client 2" map, in order, to the client names in the plan
  { const fp = F ? [...new Set(F.fields.map(f => f.person).filter(Boolean))] : [], pn = (plan.clientNames || []).filter(x => x && !/^\[TBC/.test(x)); if (!(F && F.persons.length) && fp.length && fp.every(x => /^client \d$/i.test(x)) && pn.length) pn.forEach((n, i) => { if (fp[i]) alias[n] = fp[i]; }); }
  const samePerson = (a, b) => a === b || alias[b] === a || alias[a] === b || (a && b && !/\d/.test(a + b) && String(a).split(' ')[0].toLowerCase() === String(b).split(' ')[0].toLowerCase());
  const fld = (key, p) => F ? F.fields.find(f => f.key === key && (p === undefined || p === null || !f.person || samePerson(f.person, p))) : null;
  const disp = (key, p) => { const f = fld(key, p); if (f) return f.display;
    if (key === 'age') { const d = fld('dob', p), m = d && /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(d.display || ''); if (m) { const t = new Date(), by = +m[3]; let a = t.getFullYear() - by; if (t.getMonth() + 1 < +m[2] || (t.getMonth() + 1 === +m[2] && t.getDate() < +m[1])) a--; if (a > 0 && a < 120) return String(a); } }
    return '[TBC]'; };
  const docType = plan.docType === 'ROA' ? 'Record of Advice' : 'Statement of Advice', short = plan.docType === 'ROA' ? 'RoA' : 'SoA';
  const today = plan.date || new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
  const adviser = plan.adviser || '[TBC: adviser name]', ar = plan.ar || '[TBC: AR number]', lic = plan.licensee || '[TBC: licensee and AFSL]';
  const fee$ = v => v ? fmt$(+v) : '[TBC]';
  const body = [];
  /* cover letter and cover page, as per the practice's cover letter sample */
  const DB = t => P(t, 'DRAFTBodyText');
  const prac = practiceLoad(), lic0 = plan.licensee || '';
  const entity = lic0 ? lic0.replace(/\s*(?:AFSL|ABN).*$/i, '') : (prac.name || '[TBC: entity name]');
  const afsl = (lic0.match(/AFSL\s*(\d+)/i) || [])[1] || prac.afsl || '[TBC: AFSL number]';
  const abnTxt = (lic0.match(/ABN\s*([\d ]+\d)/i) || [])[1] || prac.abn;
  const abnLine = abnTxt ? `ABN ${abnTxt}` : '[TBC: ABN]';
  const pAddr1 = prac.addr1 || '[TBC: address line 1]', pAddr2 = prac.addr2 || '[TBC: address line 2]';
  const contactLine = [prac.phone, prac.email, prac.web].filter(Boolean).join('  |  ');
  const logoXml = prac.logo && /^data:image\/(png|jpeg);base64,/.test(prac.logo) ? (() => {
    const ratio = (prac.logoW || 1) / (prac.logoH || 1); let hE = 731520, wE = Math.round(hE * ratio); if (wE > 2011680) { wE = 2011680; hE = Math.round(wE / ratio); }
    return `<w:p><w:pPr><w:pStyle w:val="DRAFTBodyText"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${wE}" cy="${hE}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="90" name="Practice logo"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="90" name="Practice logo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId90"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${wE}" cy="${hE}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`; })() : '';
  const picture = tpl ? '' : `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="0"/></w:tblPr><w:tblGrid><w:gridCol w:w="9638"/></w:tblGrid><w:tr><w:trPr><w:trHeight w:hRule="exact" w:val="6236"/><w:jc w:val="center"/></w:trPr><w:tc><w:tcPr><w:tcW w:w="9638" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="DRAFTBodyText"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="5972175" cy="3784600"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="2" name="Cover picture"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="2" name="Cover picture"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId18"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="5972175" cy="3784600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:tc></w:tr></w:tbl>`;
  body.push(MK('letter'), logoXml || P('[TBC: practice logo]', 'DRAFTBodyText', { rPr: '<w:color w:val="7F7F7F"/>' }), ...(prac.name || pAddr1 !== '[TBC: address line 1]' ? [prac.name ? P(prac.name, 'DRAFTBodyText', { rPr: B }) : '', ...(prac.addr1 ? [DB(prac.addr1)] : []), ...(prac.addr2 ? [DB(prac.addr2)] : []), ...(contactLine ? [DB(contactLine)] : [])] : []), DB(''), DB(today), DB(''), DB(`${nm.join(' & ')},`), DB('[TBC: address line 1]'), DB('[TBC: address line 2]'), DB(''), DB(`Dear ${both},`), DB(''),
    DB(`It’s our pleasure to work with you to achieve your goals. Enclosed is a copy of your ${docType} (${plan.docType}) which details our analysis and my advice to you.`),
    DB(`Please read the ${plan.docType} thoroughly and if you have any queries or believe that relevant information may have been overlooked or misinterpreted, please contact me before proceeding.`),
    DB(`Our advice is current for 30 days from the date of this ${docType}. You may have already instructed us to proceed with some or all of our recommendations. For any other recommendations, you should confirm with us before acting on them. We can provide you further advice verbally or in writing.`),
    DB('I would be pleased to assist you in the implementation of this advice, including the completion and lodgement of relevant application forms and associated documentation.'),
    DB('Thank you for the opportunity to be of service to you.'), DB(''), DB(''), DB('Yours sincerely,'), DB(''), P(adviser, 'DRAFTBodyText', { rPr: B }), DB(`Financial Planner and Authorised Representative of ${entity}`), DB(''));
  body.push(MK('cover'), P(plan.docType === 'ROA' ? 'Record Of Advice (ROA)' : 'Statement Of Advice (SOA)', 'DRAFTMajorTitle'), P(`Prepared for ${nm.join(' & ')}`, 'DRAFTSectionHeading2'), DB(`On ${today}`), picture,
    P(`Prepared by ${adviser}`, 'DRAFTSectionHeading2'), P(entity, 'DRAFTParagraphHeading'), DB(abnLine), P(`Authorised Representative of ${entity}`, 'DRAFTParagraphHeading'), DB(`Authorised Representative No. ${ar}`), DB('Australian Financial Services Licensee and Australian Credit Licensee'), DB(`Licence No: ${afsl}`), DB(pAddr1), DB(pAddr2), ...(contactLine ? [DB(contactLine)] : []), DB(''), PageBreak());
  /* executive summary */
  body.push(MK('summary'), Banner('Executive summary'), H2('Reasons for seeking advice'));
  const goals = F && F.objectives.length ? F.objectives.map(o => o.text) : (plan.goals && plan.goals.length ? plan.goals : ['[TBC: the client\'s goals in their own words]']);
  body.push(P(`${both}, you asked us for advice on ${plan.scope.length ? plan.scope.join(', ').toLowerCase() : '[TBC: advice areas]'}. The goals you told us about are:`), ...goals.map(Bul), Spacer(), H2('Advice summary'));
  plan.recs.forEach((r, i) => { const rb = recBlocks('rec' + (i + 1)); body.push(P(`${r.person ? r.person + '’s goal' : both + '’s goal'}`, null, { rPr: B, keep: true }), P(r.goal || '[TBC: the goal this recommendation serves]', 'CommentText'), P('Our recommendation and benefits:', null, { keep: true }), Bul(rb.why || GEN.toYou(r.text)), ...rb.benefits.slice(0, 2).map(Bul), Spacer()); });
  body.push(PageBreak());
  /* about this advice */
  body.push(MK('scope'), Banner('About this advice'), P('We agreed that our advice would cover the following areas:'));
  plan.scope.forEach(a => { const recs = plan.recs.filter(r => r.area === a); body.push(Tbl([a, 'Advice considerations'], (recs.length ? recs.map(r => ['Recommendation', GEN.toYou(r.text)]) : [['Consideration', '[TBC: what was considered in this area]']]), [1835, 3165])); });
  const asked = F && F.areas ? F.areas.map(a => a.area) : [];
  body.push(Sub('What our advice doesn’t cover'), P(`This ${docType} does not address the following:`), Tbl(EXCL_HEAD, exclusionRows(plan, F), EXCL_W));
  prose(lines('scope')).slice(1).forEach(l => body.push(P(l)));
  body.push(PageBreak());
  /* about you */
  body.push(MK('about'), Banner('About you'));
  const fPeople = F ? [...new Set(F.fields.map(f => f.person).filter(Boolean))] : [], pNames = (plan.clientNames || []).filter(x => x && !/^\[TBC/.test(x));
  const people = F && F.persons.length ? F.persons : (fPeople.length && fPeople.every(x => /^client \d$/i.test(x)) && pNames.length ? pNames : fPeople.length ? fPeople : pNames.length ? pNames : [null]);
  const row = (label, key) => [label, ...people.map(p => disp(key, p))];
  body.push(Tbl(['Personal information', ...people.map(p => p ? first(p) : 'Client')], [row('Date of birth', 'dob'), row('Age', 'age'), row('Relationship status', 'marital'), row('Dependants', 'dependants'), row('Occupation', 'occupation'), row('Target retirement age', 'retireAge'), row('Risk profile', 'riskProfile')], people.length > 1 ? [1673, 1641, 1686] : [2500, 2500]));
  const ownerOf = x => x.owner ? first(x.owner) : (people.length === 1 && people[0] ? first(people[0]) : 'Joint'), amtOf = x => x.per ? `${fmt$(annualOf(x))} (${fmt$(x.amount)} per ${x.per})` : `${fmt$(x.amount)} [TBC: period]`;
  // income, expenses, investments and super, liabilities and net position, each with a total row (shared by the SOA and the advice development worksheet)
  const posTables = Head => {
    const o = [], sal = people.map(p => { const x = fld('salary', p); return x ? { p, x } : null; }).filter(Boolean), inc = F ? (F.incomes || []).filter(x => !x.salary) : [], exp = F ? (F.expenses || []) : [];   // salary rows are listed once, from the salary fact
    const incRows = sal.map(({ p, x }) => ['Salary', p ? first(p) : 'Client', x.display]).concat(inc.map(x => [x.type, ownerOf(x), amtOf(x)]));
    const incTot = sal.reduce((a, { x }) => a + (+x.value || 0), 0) + inc.reduce((a, x) => a + annualOf(x), 0);
    o.push(Head('Income'), Tbl(['Income', 'Owner', 'Annual amount'], incRows.length ? incRows.concat([['Total income', '', fmt$(incTot)]]) : [['[TBC: from the fact find]', '', '']], [2500, 1250, 1250]));
    const expTot = exp.reduce((a, x) => a + annualOf(x), 0);
    o.push(Head('Expenses'), Tbl(['Expenses', 'Owner', 'Annual amount'], exp.length ? exp.map(x => [x.type, ownerOf(x), amtOf(x)]).concat([['Total expenses', '', fmt$(expTot)]]) : [['Living expenses', 'Joint', '[TBC: from the fact find]']], [2500, 1250, 1250]));
    const funds = F ? F.funds : [], libs = F ? (F.liabilities || []) : [], assets = funds.reduce((a, f) => a + (+f.balance || 0), 0), debts = libs.reduce((a, l) => a + (+(l.balance || l.amount) || 0), 0);
    o.push(Head('Investments and superannuation'), funds.length ? Tbl(['Description', 'Owner', 'Value'], funds.map(f => [f.fund, f.owner ? first(f.owner) : (people.length === 1 && people[0] ? first(people[0]) : '[TBC]'), fmt$(f.balance)]).concat([['Total investments and superannuation', '', fmt$(assets)]]), [2500, 1250, 1250]) : P('[TBC: superannuation and investment accounts from the statements]'));
    const oAssets = F ? (F.assets || []) : [], oTot = oAssets.reduce((a, x) => a + (+x.amount || 0), 0);
    if (oAssets.length) o.push(Head('Other assets'), Tbl(['Asset', 'Owner', 'Value'], oAssets.map(x => [x.type + (x.category ? ` (${x.category})` : ''), ownerOf(x), fmt$(x.amount)]).concat([['Total other assets', '', fmt$(oTot)]]), [2500, 1250, 1250]));
    o.push(Head('Liabilities'), libs.length ? Tbl(['Type', 'Owner', 'Balance'], libs.map(l => [l.type + (l.rate ? ` (${l.rate}%)` : ''), l.owner ? first(l.owner) : (people.length === 1 && people[0] ? first(people[0]) : 'Joint'), fmt$(l.balance || l.amount || 0)]).concat([['Total liabilities', '', fmt$(debts)]]), [2500, 1250, 1250]) : P('You have advised us that you have no liabilities. [TBC: confirm]'));
    if (funds.length || oAssets.length) o.push(Head('Net position'), Tbl(['Net position', '', 'Amount'], [['Total assets', '', fmt$(assets + oTot)], ['Total liabilities', '', fmt$(debts)], ['Net position', '', fmt$(assets + oTot - debts)]], [2500, 1250, 1250]));
    return o;
  };
  body.push(...posTables(t => t === 'Expenses' ? '' : H2(t === 'Income' ? 'Income and expenses' : t)));
  body.push(H2('Personal risk insurance'), F ? Tbl(['Cover', 'Owner / fund', 'Sum insured'], insuranceRows(F).map(r => r.placeholder ? [`${r.type}${r.person && people.length > 1 ? ' - ' + first(r.person) : ''}`, r.person ? first(r.person) : '', '$0 (none recorded) [TBC: confirm]'] : [`${r.item.type || 'Cover'}${r.person && people.length > 1 ? ' - ' + first(r.person) : ''}`, r.item.fund || (r.person ? first(r.person) : '[TBC]'), r.item.amount ? fmt$(r.item.amount) : '[TBC]']), [2500, 1250, 1250]) : P('[TBC: existing insurance, or confirm that there is none]'));
  prose(lines('about')).slice(0, 1).forEach(l => body.push(P(l)));
  body.push(PageBreak());
  /* risk profile */
  body.push(MK('risk'), Banner('Your risk profile'));
  people.forEach(p => { const rp = fld('riskProfile', p); const name = rp && rp.value ? rp.value.name : null, g = rp && rp.value ? rp.value.growth : null; body.push(Sub(`${name || '[TBC: risk profile]'}${p ? ' - ' + first(p) : ''}`), P('Profile characteristics', null, { rPr: B }), P(name ? `Your responses to our risk profile questionnaire place you in the ${name} profile${g !== null && g !== undefined ? `, which targets about ${g}% growth assets and ${100 - g}% defensive assets` : ''}.` : '[TBC: profile characteristics from the questionnaire]'), P('Investment strategy and timeframe', null, { rPr: B }), P('[TBC: recommended minimum investment timeframe for this profile]'), Spacer()); });
  body.push(PageBreak());
  /* wealth strategy recommendations */
  body.push(MK('recs'), Banner('Wealth strategy recommendations'), Sub('Your strategy at a glance'), Flow(flowRows(plan, F)), Spacer());
  plan.recs.forEach((r, i) => { const rb = recBlocks('rec' + (i + 1)); body.push(H2(GEN.recTitle(r)), P(rb.why || GEN.toYou(r.text), 'CommentText'), Label('Why this benefits you', rb.benefits), Label('Things you should consider', rb.risks), Label('Costs', rb.costs), Label('Alternatives considered', rb.alternatives)); if (rb.replacement.length || r.replaces) body.push(Label('What you give up', rb.replacement)); body.push(Spacer()); });
  body.push(PageBreak());
  /* replacement of products */
  const reps = plan.recs.filter(r => r.replaces);
  if (reps.length) { body.push(MK('replacement'), Banner('Replacement of wealth products')); reps.forEach(r => body.push(Sub(`Comparison of existing and recommended products – ${r.person || both}`), Tbl(['Product name', r.replaces, r.product || '[TBC: recommended product]'], [['Administration and investment fees (a year)', '[TBC]', '[TBC]'], ['Insurance held', '[TBC: cover, premium, whether it can be replaced]', '[TBC]'], ['Benefits that cannot be bought again', '[TBC]', '–'], ['Exit and transaction costs', '[TBC]', '–'], ['Tax consequences of the change', '[TBC]', '–']], [1835, 1582, 1583]))); body.push(P('Do not close any existing account until the new account is open and any insurance you want to keep is in place.'), PageBreak()); }
  if (reps.length) body.push(MK('alternatives'), Banner('Alternative products considered'), P('Where we recommend changing products, we also looked at the alternatives below and explain why they were not recommended.'), Tbl(['Recommendation', 'Alternative product', 'Features and benefits', 'Why it was not recommended', 'Owner'], altTableRows(plan), [1000, 800, 1500, 1000, 700]), P('Product features are summarised from public information and must be checked against the current Product Disclosure Statement and Target Market Determination before this document is issued.'), PageBreak());
  /* reviewing */
  body.push(MK('review'), Banner('Reviewing your advice'), H2('Future considerations'), P('Your circumstances, the law and markets will change. We recommend you review this advice with us [TBC: review frequency, e.g. annually] and whenever your circumstances change materially.'), PageBreak());
  /* costs */
  const f = plan.fees, gst = g => g === 'Excluding GST' ? 'plus GST' : 'including GST';
  body.push(MK('fees'), Banner('Costs of our advice'), Sub('Initial advice'), Tbl(['Fee', 'Amount', 'GST', 'How it is paid', 'Paid by'], [['Initial advice fee', fee$(f.initial), gst(f.initialGst), f.initialMethod, f.initialPayer]], [1400, 900, 900, 1000, 800]),
    Sub('Adviser service'), Tbl(['Fee', 'Amount (a year)', 'GST', 'How it is paid', 'Paid by'], [['Ongoing advice fee', fee$(f.ongoing), gst(f.ongoingGst), f.ongoingMethod, f.ongoingPayer]], [1400, 900, 900, 1000, 800]),
    Sub('Financial adviser remuneration'), P('[TBC: how the adviser is remunerated by the licensee, and any commissions or other benefits]'), Sub('Product costs'), P('[TBC: administration, investment and other fees for each recommended product, in percentages and dollars]'));
  prose(lines('fees')).filter(l => /deducted from a product/i.test(l)).forEach(l => body.push(P(l)));
  body.push(PageBreak());
  /* relationship disclosure + important information */
  body.push(MK('conflicts'), Banner('Relationship disclosure'), ...prose(lines('conflicts')).map(l => P(l)), PageBreak());
  body.push(MK('important'), Banner('Important information'), Sub('Limited information'), P('Our advice is based on the information you provided. If any of it is incomplete or inaccurate, our advice may not be appropriate for you.'), Sub('Best interest'), P('We have acted in your best interests in preparing this advice and have given priority to your interests where any conflict exists.'), Sub('Cooling off period'), P('Most financial products carry a 14-day cooling-off period from the earlier of confirmation of the product or five days after it is issued. [TBC: confirm for each recommended product]'), Sub('Product Disclosure Statements'), P('Please read the Product Disclosure Statement for each recommended product before you decide to proceed.'), Sub('Projections and risks'), ...prose(lines('risks')).map(l => P(l)), PageBreak());
  /* next steps */
  const steps = lines('next').filter(l => /^\d+\./.test(l)).map(l => l.replace(/^\d+\.\s*/, ''));
  body.push(MK('next'), Banner('Next steps'), Tbl(['Step', 'Action required'], (steps.length ? steps : ['Read this document', 'Sign the Authority to Proceed', 'We implement and confirm each step']).map((s, i) => [String(i + 1), s]), [800, 4200]), ...prose(lines('next')).filter(l => !/^\d+\./.test(l)).map(l => P(l)), PageBreak());
  /* authority to proceed */
  body.push(MK('atp'), Banner('Authority to proceed'), P(`I / We, ${nm.join(' and ')}, have read and understood this ${docType} dated ${today}, including the fees and costs, and authorise ${adviser} to implement the recommendations as set out.`), Sub('Variations to the advice and consents'), Tbl(['Recommendation amendments (if any)'], [['[TBC]']], [5000]), Tbl(['Signed', 'Name', 'Date'], nm.map(n => ['', n, '']).concat([['', adviser + ' (Adviser)', '']]), [1700, 1900, 1400]), ...prose(lines('sign')).slice(0, 1).map(l => P(l)));
  if (opts.custom) { body.length = 0; body.push(...opts.custom({ P, H2, Sub, Bul, Body, Tbl, Label, Banner, Spacer, PageBreak, Flow, DB, MK, B, nm, both, first, today, adviser, ar, entity, afsl, docType, people, disp, fld, ownerOf, amtOf, recBlocks, fee$, gst, posTables })); }
  const sect = '<w:sectPr><w:headerReference w:type="default" r:id="rId10"/><w:footerReference w:type="default" r:id="rId11"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="567" w:right="1134" w:bottom="851" w:left="1134" w:header="284" w:footer="284" w:gutter="0"/><w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr>';
  const segs = {}, headEls = []; let curSeg = null;
  for (const x of body) { if (typeof x === 'string' && x.charCodeAt(0) === 1) { curSeg = x.slice(1); segs[curSeg] = []; continue; } (curSeg ? segs[curSeg] : headEls).push(x); }
  let bodyXml, tplNotes = [];
  if (tpl && opts.custom) {
    const m = tpl.styleMap, SM2 = id => ({ Heading1: m.h1, NonTOC1: m.h1, Heading2: m.h2, DRAFTSectionHeading2: m.h2, NonTOC2: m.h3, DRAFTParagraphHeading: m.h3, DRAFTMajorTitle: m.title || m.h1, DotBullet: m.bullet, TableText: m.tableText, DRAFTBodyText: m.bodyText, CommentText: m.bodyText })[id] || null;
    const H1c = t => P(t, 'Heading1', Object.assign({ keep: true }, m.h1 ? {} : { rPr: `<w:b/><w:sz w:val="32"/><w:color w:val="${tpl.accent}"/>` }));
    bodyXml = headEls.join('').replace(/\u0002([^\u0003]*)\u0003/g, (x, t) => H1c(t)).replace(/<w:pStyle w:val="([^"]+)"\/>/g, (x, id) => { const t = SM2(id); return t ? `<w:pStyle w:val="${t}"/>` : ''; }).replace(/w:fill="404040"/g, `w:fill="${tpl.accent}"`);
  } else if (tpl) {
    try {
      const SM = id => { const m = tpl.styleMap; return ({ Heading1: m.h1, NonTOC1: m.h1, Heading2: m.h2, DRAFTSectionHeading2: m.h2, NonTOC2: m.h3, DRAFTParagraphHeading: m.h3, DRAFTMajorTitle: m.title || m.h1, DotBullet: m.bullet, TableText: m.tableText, DRAFTBodyText: m.bodyText, CommentText: m.bodyText })[id] || null; };
      const fv = n => /client|customer|insured|member/i.test(n) ? nm.join(' and ') : /adviser|advisor|planner|author|prepared by/i.test(n) ? adviser : /\bAR\b|authori[sz]ed rep/i.test(n) ? ar : /afsl|licen[cs]e number/i.test(n) ? afsl : /licensee|dealer|practice|company|entity|firm/i.test(n) ? entity : /doc(?:ument)? type|soa|roa/i.test(n) ? docType : /date/i.test(n) ? today : null;
      const fill = t => t.replace(TPL_FIELD_RE, m => { const n = m.replace(/^\[|\]$|^\{\{|\}\}$|^<<|>>$|^«|»$/g, '').trim(); return fv(n) || `[TBC: ${n}]`; });
      const H1 = t => P(t, 'Heading1', Object.assign({ keep: true }, tpl.styleMap.h1 ? {} : { rPr: `<w:b/><w:sz w:val="32"/><w:color w:val="${tpl.accent}"/>` }));
      const PB = PageBreak(), out = [], used = new Set(), titleOf = x => (/^\u0002([\s\S]*)\u0003$/.exec(x) || [])[1];
      const seg = (role, title, fixed, flag) => { const a = segs[role].filter(x => role === 'cover' || role === 'letter' || tpl.breaks || x !== PB), bi = a.findIndex(x => x.charCodeAt(0) === 2);
        if (bi >= 0) a.splice(bi, 1, H1(title || titleOf(a[bi])), ...(flag ? [P(flag, null, { rPr: '<w:i/>' })] : []), ...(fixed || []).map(t => Body(fill(t)))); return a; };
      tpl.sections.forEach(sc => {
        if (sc.role === 'skip') return;
        if (sc.role !== 'fixed' && segs[sc.role] && !used.has(sc.role)) { used.add(sc.role); out.push(...seg(sc.role, sc.role === 'cover' || sc.role === 'letter' ? null : sc.title, sc.role === 'cover' || sc.role === 'letter' ? [] : sc.fixed)); }
        else if (sc.title !== 'Opening page' && (sc.role === 'fixed' || !segs[sc.role])) out.push(H1(sc.title), ...sc.fixed.map(t => Body(fill(t))));
      });
      if (!used.has('cover') && segs.cover) out.unshift(...seg('cover'));
      const lbl = { summary: 'Executive summary', scope: 'About this advice', about: 'About you', risk: 'Your risk profile', recs: 'Wealth strategy recommendations', fees: 'Costs of our advice', conflicts: 'Relationship disclosure', important: 'Important information', next: 'Next steps', atp: 'Authority to proceed' };
      for (const r of [...TPL_REQUIRED, 'replacement', 'alternatives', 'review']) if (segs[r] && !used.has(r)) { used.add(r); if (TPL_REQUIRED.includes(r)) tplNotes.push(lbl[r]); out.push(...seg(r, null, [], TPL_REQUIRED.includes(r) ? '[TBC: this section is not in your template. It is added to meet RG 175; move or remove it as you prefer.]' : null)); }
      bodyXml = [...headEls, ...out].join('').replace(/<w:pStyle w:val="([^"]+)"\/>/g, (m, id) => { const t = SM(id); return t ? `<w:pStyle w:val="${t}"/>` : ''; }).replace(/w:fill="404040"/g, `w:fill="${tpl.accent}"`);
    } catch (e) { console.warn('template build failed, standard layout used', e); return soaDocx(G, plan, F, { ...opts, plain: true }); }
  } else bodyXml = [...headEls, ...Object.values(segs).flat()].join('');
  const useTpl = !!tpl, docXml = useTpl ? `${tpl.root}<w:body>${bodyXml}${tpl.sect || '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>'}</w:body></w:document>` : `${SOA_DOC_ROOT}<w:body>${bodyXml}${sect}</w:body></w:document>`;
  soaDocx.last = { docXml, tpl: useTpl ? tpl.name : null, notes: tplNotes };
  soaDocx.media = Object.assign({}, useTpl ? {} : { rId17: 'data:image/png;base64,' + SOA_KIT['word/media/image3.png'], rId18: 'data:image/jpeg;base64,' + SOA_KIT['word/media/cover.jpg'] }, logoXml ? { rId90: prac.logo } : {});
  const te = new TextEncoder(), b64 = s => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const files = {
    '[Content_Types].xml': te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/><Override PartName="/word/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`),
    '_rels/.rels': te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
    'word/_rels/document.xml.rels': te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rId11" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/><Relationship Id="rId17" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image3.png"/><Relationship Id="rId18" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/cover.jpg"/></Relationships>`),
    'word/document.xml': te.encode(docXml),
  };
  if (useTpl) { const tp = TPL.parts(); for (const k of Object.keys(files)) delete files[k]; Object.assign(files, tp); files['word/document.xml'] = te.encode(docXml); } else for (const [k, v] of Object.entries(SOA_KIT)) files[k] = b64(v);
  if (logoXml) {
    const jpg = /^data:image\/jpeg/.test(prac.logo), ext = jpg ? 'jpg' : 'png', td = new TextDecoder();
    files['word/media/practice-logo.' + ext] = b64(prac.logo.split(',')[1]);
    let rels = td.decode(files['word/_rels/document.xml.rels'] || te.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>'));
    rels = rels.replace('</Relationships>', `<Relationship Id="rId90" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/practice-logo.${ext}"/></Relationships>`); files['word/_rels/document.xml.rels'] = te.encode(rels);
    let ct = td.decode(files['[Content_Types].xml']); if (!new RegExp(`Extension="${ext}"`, 'i').test(ct)) { ct = ct.replace(/<Types[^>]*>/, m => m + `<Default Extension="${ext}" ContentType="image/${jpg ? 'jpeg' : 'png'}"/>`); files['[Content_Types].xml'] = te.encode(ct); }
  }
  return new Blob([storeZip(files)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
