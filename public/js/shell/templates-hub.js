/* APAI | js/shell/templates-hub.js
 * Owns: Templates hub, side panel and save feedback.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ============================== v98: Templates hub ============================== */
// One place for a practice's SOA / ROA template, fact find, advice development worksheet, advice summary, licensee pack, logo and details, with a list of practices and a list of
// advisers for each. Files are read once (exact formatting from the Word file's own XML, meaning from the rules and, when External AI is on, a checked second reading),
// then saved as a practice that can be exported as one ZIP or JSON file and imported on any computer. Client details and API keys are never part of a saved practice.
const PRAC_STORE = 'apa:practices';
const HUB_SLOTS = [['soa', 'SOA / ROA template', 'Word (.docx), blank or completed'], ['factfind', 'Fact find', 'Word (.docx) or PDF'], ['adw', 'Advice development worksheet', 'Word (.docx)'],
  ['summary', 'Advice summary', 'Word (.docx)'], ['licensee', 'Licensee pack', 'JSON rule pack, Word or PDF']];
const HUB_KEYS = HUB_SLOTS.map(x => x[0]);
const HUB_FIELD_TARGETS = ['client names', 'adviser', 'AR number', 'AFSL', 'licensee', 'practice name', 'ABN', 'address', 'phone', 'email', 'advice date', 'document type', 'none'];
const HUB_CONTACT = ['phone', 'email', 'web', 'addr1', 'addr2'];

// ---- the saved heavy parts (Word package of each template) live in IndexedDB; the light profile lives in localStorage
const PIDB = (() => {
  const mem = new Map(); let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => { try { const r = indexedDB.open('apai-practices', 1); r.onupgradeneeded = () => r.result.createObjectStore('pkg'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
  const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('pkg', mode), q = fn(t.objectStore('pkg')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }));
  return {
    async get(k) { try { const v = await tx('readonly', s => s.get(k)); return v === undefined ? (mem.get(k) || null) : v; } catch (e) { return mem.get(k) || null; } },
    async put(k, v) { mem.set(k, v); try { await tx('readwrite', s => s.put(v, k)); } catch (e) { /* kept for this session only */ } },
    async del(k) { mem.delete(k); try { await tx('readwrite', s => s.delete(k)); } catch (e) { /* nothing to delete */ } },
  };
})();

// ---- reading practice details from text
const hubAbnOk = d => { d = String(d).replace(/\D/g, ''); if (d.length !== 11) return false; const w = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19], x = d.split('').map(Number); x[0] -= 1; return x.reduce((a, v, i) => a + v * w[i], 0) % 89 === 0; };
const hubFmtAbn = d => String(d).replace(/\D/g, '').replace(/^(\d{2})(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3 $4');
const HUB_STREET = 'Street|St|Road|Rd|Avenue|Ave|Drive|Dr|Court|Ct|Place|Pl|Lane|Ln|Parade|Pde|Boulevard|Blvd|Highway|Hwy|Terrace|Tce|Square|Sq|Way|Close|Crescent|Cres';
function hubCompany(line) {
  const m = /([A-Za-z0-9&'’.,() \-]{2,90}?\b(?:Pty\.? ?Ltd\.?|Limited|Ltd\.?|Pty))(?![A-Za-z])/.exec(line); if (!m) return '';
  const words = m[1].replace(/[,]+/g, ' ').split(/\s+/).filter(Boolean), keep = [];
  for (let i = words.length - 1; i >= 0; i--) { const w = words[i]; if (/^(?:Pty\.?|Ltd\.?|Limited)$/i.test(w) || /^[A-Z0-9&(][\w&'’.()\-]*$/.test(w) || (/^(?:and|of|for)$/.test(w) && i > 0 && /^[A-Z]/.test(words[i - 1]))) keep.unshift(w); else break; }
  const s = keep.join(' ').trim(); return keep.length >= 2 && !/^(?:Pty|Ltd|Limited)/i.test(s) ? s : '';
}
function hubScan(text, o = {}) {
  const t = String(text || ''), out = [], add = (k, v, ok = true) => { v = String(v || '').replace(/\s+/g, ' ').trim(); if (v) out.push({ k, v, ok }); };
  for (const m of t.matchAll(/\bABN\b[:\s#.]*((?:\d[  ]?){11})(?!\d)/gi)) { const d = m[1].replace(/\D/g, ''); add('abn', hubFmtAbn(d), hubAbnOk(d)); }
  for (const m of t.matchAll(/\b(?:AFSL|AFS Licen[cs]e)(?:\s*(?:No\.?|Number|#))?[:\s#.]*(\d{6})(?!\d)/gi)) add('afsl', m[1]);
  for (const line of t.split('\n')) { if (/\b(?:ABN|AFSL|AFS Licen[cs]e)\b/i.test(line) || /\b(?:Pty\.? ?Ltd|Limited)\b/.test(line) && o.contacts) { const c = hubCompany(line); if (c) add('name', c); } }
  if (o.contacts) {
    for (const m of t.matchAll(/(?:\+61[  ]?\d|\(0\d\)|\b0\d)[  ]?\d{4}[  ]?\d{4}\b|\b1[38]00[  ]?\d{3}[  ]?\d{3}\b/g)) add('phone', m[0]);
    for (const m of t.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) add('email', m[0].toLowerCase());
    for (const m of t.matchAll(/\b(?:https?:\/\/)?www\.[\w-]+(?:\.[\w-]+)+(?:\/\S*)?/gi)) add('web', m[0].replace(/[.,;)]+$/, ''));
    for (const line of t.split('\n')) {
      const a = new RegExp(`\\b(?:(?:Level|Suite|Unit|Shop|Floor|Lvl)\\s*\\d+[A-Za-z]?,?\\s*)?\\d{1,5}[A-Za-z]?(?:-\\d{1,5})?\\s+[A-Z][A-Za-z'’ -]{1,40}?\\s(?:${HUB_STREET})\\b\\.?`).exec(line); if (a) add('addr1', a[0]);
      const b = /((?:[A-Z][A-Za-z'’-]+ ){0,3}[A-Z][A-Za-z'’-]+)\s+(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\s+(\d{4})\b/.exec(line);
      if (b) { let w = b[1].split(' '); const si = w.findIndex(x => new RegExp(`^(?:${HUB_STREET})$`).test(x)); if (si >= 0) w = w.slice(si + 1); if (w.length) add('addr2', `${w.join(' ')} ${b[2]} ${b[3]}`); }
    }
  }
  return out;
}
function hubAdvisers(text, notNames) {
  const t = String(text || ''), out = [], seen = new Map(), N = '((?:(?:Dr|Mr|Mrs|Ms|Miss)\\.?\\s+)?[A-Z][a-z\'’-]+(?:\\s+[A-Z][a-z\'’-]+){1,3})', AR = '(?:Authori[sz]ed Representative|\\bAR\\b)(?:\\s*(?:No\\.?|Number|#))?[:\\s#.]*(\\d{5,9})\\b';
  const push = (raw, ar) => { const name = cleanPersonName(raw); if (!name || notNames.has(name.toLowerCase())) return; const k = name.toLowerCase(); if (seen.has(k)) { if (ar && !seen.get(k).ar) seen.get(k).ar = ar; return; } const o = { name, ar: ar || '' }; seen.set(k, o); out.push(o); };
  for (const m of t.matchAll(new RegExp(`(?:Prepared by|Your (?:financial )?advis[eo]r|Adviser name|(?:Financial |Senior )?(?:Adviser|Advisor|Planner))\\s*[:\\-–]?\\s*${N}`, 'g'))) { const win = t.slice(m.index, m.index + m[0].length + 260); push(m[1], (new RegExp(AR, 'i').exec(win) || [])[1]); }
  for (const m of t.matchAll(new RegExp(`${N},?\\s+${AR}`, 'g'))) push(m[1], m[2]);
  return out;
}
const hubStrings = (o, fn) => { if (typeof o === 'string') return fn(o); if (Array.isArray(o)) return o.map(x => hubStrings(x, fn)); if (o && typeof o === 'object') { const r = {}; for (const k of Object.keys(o)) r[k] = hubStrings(o[k], fn); return r; } return o; };
const hubSafeName = s => String(s || 'practice').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'practice';

// ---- exact formatting from the Word file's XML (never guessed by AI)
async function tplFormat(buf) {
  const zip = await readZip(buf), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', parse = x => new DOMParser().parseFromString(x, 'application/xml');
  const attr = (el, n) => el ? (el.getAttributeNS(W, n) ?? el.getAttribute('w:' + n)) : null, kids = (el, n) => el ? Array.from(el.children).filter(c => c.localName === n) : [], first = (el, n) => kids(el, n)[0];
  const num = v => v == null || v === '' || isNaN(+v) ? null : +v, mm = tw => tw == null ? null : Math.round(tw / 56.693 * 10) / 10;
  const docXml = await zip.read('word/document.xml'); if (!docXml) throw new Error('word/document.xml not found. Is this a Word .docx file?');
  const doc = parse(docXml), body = doc.getElementsByTagNameNS(W, 'body')[0], sps = doc.getElementsByTagNameNS(W, 'sectPr'), sp = sps[sps.length - 1];
  const pgSz = sp ? first(sp, 'pgSz') : null, pgMar = sp ? first(sp, 'pgMar') : null, wTw = num(attr(pgSz, 'w')), hTw = num(attr(pgSz, 'h'));
  const page = { size: wTw && hTw ? (Math.abs(Math.min(wTw, hTw) - 11906) < 80 && Math.abs(Math.max(wTw, hTw) - 16838) < 80 ? 'A4' : Math.abs(Math.min(wTw, hTw) - 12240) < 80 && Math.abs(Math.max(wTw, hTw) - 15840) < 80 ? 'Letter' : 'Custom') : null,
    orient: wTw && hTw && wTw > hTw ? 'landscape' : 'portrait', margins: pgMar ? { top: mm(num(attr(pgMar, 'top'))), right: mm(num(attr(pgMar, 'right'))), bottom: mm(num(attr(pgMar, 'bottom'))), left: mm(num(attr(pgMar, 'left'))), header: mm(num(attr(pgMar, 'header'))), footer: mm(num(attr(pgMar, 'footer'))) } : null };
  const sx = await zip.read('word/styles.xml'), sdoc = sx ? parse(sx) : null, styles = {};
  if (sdoc) Array.from(sdoc.getElementsByTagNameNS(W, 'style')).forEach(st => { styles[attr(st, 'styleId')] = st; });
  const spacingOf = ppr => { const s = ppr ? first(ppr, 'spacing') : null; if (!s) return {}; const line = num(attr(s, 'line')), b = num(attr(s, 'before')), a = num(attr(s, 'after')); return { beforePt: b == null ? null : b / 20, afterPt: a == null ? null : a / 20, line: line != null && (attr(s, 'lineRule') || 'auto') === 'auto' ? Math.round(line / 240 * 100) / 100 : null }; };
  const rOf = rpr => { if (!rpr) return {}; const f = first(rpr, 'rFonts'), sz = first(rpr, 'sz'), c = first(rpr, 'color'); return { font: f ? (attr(f, 'ascii') || attr(f, 'hAnsi')) : null, sizePt: sz ? num(attr(sz, 'val')) / 2 : null, bold: !!first(rpr, 'b'), color: c && !/^auto$/i.test(attr(c, 'val')) ? attr(c, 'val') : null }; };
  const dd = sdoc ? first(sdoc.documentElement, 'docDefaults') : null, defP = dd ? spacingOf(first(first(dd, 'pPrDefault'), 'pPr')) : {}, defR = dd ? rOf(first(first(dd, 'rPrDefault'), 'rPr')) : {};
  const styleInfo = id => { const st = styles[id]; return st ? { ...spacingOf(first(st, 'pPr')), ...rOf(first(st, 'rPr')) } : null; };
  const byName = n => Object.keys(styles).find(id => { const nm = attr(first(styles[id], 'name'), 'val'); return nm && nm.toLowerCase() === n; });
  const nid = byName('normal'), normal = nid ? styleInfo(nid) : {};
  let font = normal.font || defR.font || null; if (!font || /theme/i.test(font)) { const th = await zip.read('word/theme/theme1.xml'), m = th ? /<a:minorFont>\s*<a:latin typeface="([^"]+)"/.exec(th) : null; font = m ? m[1] : (font || null); }
  const bodyF = { font, sizePt: normal.sizePt ?? defR.sizePt ?? null, line: normal.line ?? defP.line ?? null, beforePt: normal.beforePt ?? defP.beforePt ?? null, afterPt: normal.afterPt ?? defP.afterPt ?? null };
  const headings = [1, 2, 3].map(l => { const id = byName('heading ' + l), si = id ? styleInfo(id) : null; return si ? { level: l, ...si } : null; }).filter(Boolean);
  const tables = Array.from(body.children).filter(c => c.localName === 'tbl').slice(0, 4).map(t => {
    const grid = kids(first(t, 'tblGrid'), 'gridCol').map(g => num(attr(g, 'w')) || 0), tot = grid.reduce((a, b) => a + b, 0) || 1, tp = first(t, 'tblPr'), tr = kids(t, 'tr')[0], tc = tr ? kids(tr, 'tc')[0] : null, shd = tc ? first(first(tc, 'tcPr'), 'shd') : null, sid = tp ? first(tp, 'tblStyle') : null;
    return { cols: grid.length, widthsPct: grid.map(g => Math.round(g / tot * 100)), style: sid ? attr(sid, 'val') : null, headerFill: shd && attr(shd, 'fill') && !/^auto$/i.test(attr(shd, 'fill')) ? attr(shd, 'fill') : null, borders: !!(tp && first(tp, 'tblBorders')), rows: kids(t, 'tr').length };
  });
  const paraTexts = x => Array.from(parse(x).getElementsByTagNameNS(W, 'p')).map(p => Array.from(p.getElementsByTagNameNS(W, 't')).map(t => t.textContent).join('')).filter(s => s.trim());
  const names = Object.keys(zip.files), hf = [], hfLines = [];
  for (const n of names.filter(n => /^word\/(?:header|footer)\d*\.xml$/.test(n)).sort()) { const x = await zip.read(n) || ''; hf.push({ part: n.replace('word/', ''), image: /<w:drawing|<w:pict/.test(x) }); hfLines.push(...paraTexts(x)); }
  const ser = new XMLSerializer(), coverPage = Array.from(body.children).slice(0, 25).some(b => /w:type="page"|<w:sectPr/.test(ser.serializeToString(b)));
  const frontLines = Array.from(body.getElementsByTagNameNS(W, 'p')).slice(0, 80).map(p => Array.from(p.getElementsByTagNameNS(W, 't')).map(t => t.textContent).join('')).filter(s => s.trim());
  return { format: { page, body: bodyF, headings, tables, images: names.filter(n => /^word\/media\//.test(n)).length, headerFooter: hf, coverPage }, hfText: hfLines.join('\n'), frontText: frontLines.join('\n') };
}
const hubFmtSummary = f => { if (!f) return 'Formatting is not available from this file type.'; const b = f.body || {}, pg = f.page || {}, m = pg.margins, h1 = (f.headings || []).find(x => x.level === 1);
  return [pg.size ? `${pg.size} ${pg.orient}` : '', m ? `margins ${m.top}/${m.right}/${m.bottom}/${m.left} mm (top/right/bottom/left)` : '', b.font ? `body ${b.font}${b.sizePt ? ' ' + b.sizePt + ' pt' : ''}${b.line ? ', ' + b.line + ' line spacing' : ''}${b.afterPt != null ? ', ' + b.afterPt + ' pt after' : ''}` : '',
    h1 ? `Heading 1 ${h1.font || ''} ${h1.sizePt ? h1.sizePt + ' pt' : ''}${h1.color ? ' #' + h1.color : ''}${h1.beforePt != null ? ', ' + h1.beforePt + ' pt before' : ''}${h1.afterPt != null ? ' / ' + h1.afterPt + ' pt after' : ''}`.replace(/\s+/g, ' ') : '',
    f.tables && f.tables.length ? `${f.tables.length} table${f.tables.length === 1 ? '' : 's'} read (${f.tables.map(t => t.cols + ' columns' + (t.headerFill ? ', header #' + t.headerFill : '')).join('; ')})` : '', f.coverPage ? 'cover page' : '', f.images ? `${f.images} image${f.images === 1 ? '' : 's'}` : ''].filter(Boolean); };


// ---- the saved practices
const PR = (() => {
  let S = null;
  const load = () => { try { S = JSON.parse(localStorage.getItem(PRAC_STORE) || 'null'); } catch (e) { S = null; } if (!S || !Array.isArray(S.list)) S = { v: 1, activeId: null, list: [] }; return S; };
  const get = () => S || load();
  const save = () => { try { localStorage.setItem(PRAC_STORE, JSON.stringify(get())); return true; } catch (e) { return false; } };
  const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const blank = name => ({ id: newId(), name: name || 'New practice', details: {}, auto: {}, srcOf: {}, logo: null, logoW: 0, logoH: 0, advisers: [], slots: {}, created: Date.now() });
  const cur = () => { const s = get(); return s.list.find(p => p.id === s.activeId) || s.list[0] || null; };
  const orderedAdvisers = p => p ? p.advisers.slice().sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0)) : [];
  const uniqueName = (n, skipId) => { const s = get(); let name = n, i = 2; while (s.list.some(p => p.id !== skipId && p.name.toLowerCase() === name.toLowerCase())) name = `${n} (${i++})`; return name; };
  return { get, save, blank, cur, newId, orderedAdvisers, uniqueName };
})();
const hubKey = (p, k) => p.id + ':' + k;
const hubSlotLabel = k => (HUB_SLOTS.find(x => x[0] === k) || [, k])[1];

// the light profile of a learned Word template (the heavy package stays in IndexedDB)
function hubLight(k, rec, fmt, fileName) {
  const secs = rec.sections.map(s => ({ title: s.title, level: s.level, role: k === 'soa' ? s.role : 'fixed', fixedCount: s.fixed.length, fixedStart: (s.fixed[0] || '').slice(0, 160), fields: s.fields, tables: s.tables }));
  const letter = rec.sections.find(s => s.role === 'letter' || s.title === 'Opening page');
  return { fileName, kind: 'docx', learnedAt: new Date().toISOString(), docClass: k, sections: secs, fields: rec.fields, fieldMap: Object.fromEntries(rec.fields.map(f => [f, tplFieldTarget(f) || 'none'])),
    styles: rec.styles, accent: rec.accent, headerFooter: rec.headerFooter, redacted: rec.redacted, format: fmt ? fmt.format : null,
    coverLetter: { present: !!letter, heading: letter ? letter.title : '', paragraphs: letter ? letter.fixed.length : 0, fields: letter ? letter.fields : [] }, found: { fields: [], advisers: [] }, status: 'check', ai: false, notes: [] };
}

// ---- candidates found in the documents already loaded, shown beside each field
const HUB = { cands: { fields: {}, advisers: [] }, busy: false, msg: '', unsorted: [], aiBusy: false };
function hubCollect() {
  const c = { fields: {}, advisers: [] }, p = PR.cur(); if (!p) return c;
  const clientBlob = normQ((state.sources || []).filter(d => d.type === 'factfind').map(d => d.text).join(' ')), clientNames = new Set(((state.F && state.F.persons) || []).map(x => String(x).toLowerCase()));
  const addField = (x, src) => { (c.fields[x.k] = c.fields[x.k] || []); if (!c.fields[x.k].some(y => normQ(y.v) === normQ(x.v))) c.fields[x.k].push({ v: x.v, ok: x.ok !== false, src }); };
  const addAdv = (a, src) => { const ex = c.advisers.find(y => y.name.toLowerCase() === a.name.toLowerCase()); if (ex) { if (a.ar && !ex.ar) ex.ar = a.ar; } else c.advisers.push({ ...a, src }); };
  const feed = (text, src, contacts) => { for (const x of hubScan(text, { contacts })) { if (HUB_CONTACT.includes(x.k) && clientBlob && clientBlob.includes(normQ(x.v))) continue; addField(x, src); } for (const a of hubAdvisers(text, clientNames)) addAdv(a, src); };
  if (typeof isSample === 'function' && !isSample() && state.text) feed(String(state.text).slice(0, 4500) + '\n' + String(state.text).slice(-2000), `the SOA / ROA${state.docName ? ' “' + state.docName + '”' : ''}`, false);
  for (const d of state.sources || []) { if (d.type === 'soa' || d.type === 'request') feed(String(d.text).slice(0, 3500), `“${d.name}”`, false); else if (d.type === 'factfind') feed(String(d.text).slice(0, 1200), `“${d.name}”`, false); }
  for (const k of HUB_KEYS) { const s = p.slots[k]; if (!s || !s.found) continue; for (const x of s.found.fields || []) addField(x, `${hubSlotLabel(k)} “${s.fileName}”`); for (const a of s.found.advisers || []) addAdv(a, `${hubSlotLabel(k)} “${s.fileName}”`); }
  return c;
}
// fill what is still blank; a value you typed is never replaced
function hubApply(p, c) {
  let changed = false;
  for (const [k] of PRAC_FIELDS) {
    const list = c.fields[k] || []; if (p.details[k] || !list.length) continue;
    const best = list.find(x => x.ok) || null; if (!best) continue;
    p.details[k] = best.v; p.auto[k] = true; p.srcOf[k] = best.src; changed = true;
  }
  for (const a of c.advisers) {
    const ex = p.advisers.find(x => x.name.toLowerCase() === a.name.toLowerCase());
    if (ex) { if (!ex.ar && a.ar) { ex.ar = a.ar; ex.arAuto = true; changed = true; } continue; }
    p.advisers.push({ id: PR.newId(), name: a.name, title: '', ar: a.ar || '', phone: '', email: '', isDefault: !p.advisers.length, auto: true, src: a.src }); changed = true;
  }
  return changed;
}
function hubPushLight(p) {   // the cover letter, the cover page and the adviser lookups read these stores
  const o = {}; PRAC_FIELDS.forEach(([k]) => { o[k] = p.details[k] || ''; });
  if (p.logo) { o.logo = p.logo; o.logoW = p.logoW; o.logoH = p.logoH; }
  practiceSave(o);
  const all = new Set(PR.get().list.flatMap(x => x.advisers.map(a => a.name.toLowerCase())));
  const pushed = new Set((state.settings.hubPushed || []).map(x => String(x).toLowerCase())), extras = String(state.settings.practicePeople || '').split(/[,;\n]/).map(x => x.trim()).filter(x => x && !all.has(x.toLowerCase()) && !pushed.has(x.toLowerCase()));
  const names = PR.orderedAdvisers(p).map(a => a.name).filter(Boolean); state.settings.hubPushed = names;
  state.settings.practicePeople = [...names, ...extras].join(', ');
  store.set('apa:settings', state.settings);
}
async function hubPushHeavy(p) {   // the SOA template and licensee pack of the active practice
  const s = p.slots.soa;
  if (s && s.status === 'confirmed') { const h = await PIDB.get(hubKey(p, 'soa')); if (h) { h.enabled = s.enabled !== false; TPL.set(h); } else TPL.remove(); } else TPL.remove();
  const l = p.slots.licensee;
  if (l && l.kind === 'pack' && l.pack) { try { applyLicenseePack(l.pack); } catch (e) { /* a pack that cannot be applied is left out */ } } else if (state.settings.licensee) state.settings.licensee = null;
  store.set('apa:settings', state.settings);
}
async function hubActivate(id) {
  const S = PR.get(), p = S.list.find(x => x.id === id); if (!p) return;
  S.activeId = id; PR.save(); hubPushLight(p); await hubPushHeavy(p);
  HUB.cands = hubCollect(); if (hubApply(p, HUB.cands)) { PR.save(); hubPushLight(p); }
  try { runAudit(); } catch (e) { /* the audit runs again on the next edit */ }
}

// ---- External AI: a second, checked reading
const HUB_ROLES = TPL_ROLES.map(r => r[0]);
const HUB_CLASS_SYSTEM = `You sort one file from an Australian financial advice practice into the right slot by reading its name, title and opening text.
Slots: soa (Statement of Advice or Record of Advice, template or completed), factfind (fact find, client data form, review questionnaire), adw (advice development worksheet), summary (advice summary or advice overview), licensee (licensee pack: rules, disclosures, FSG, licence details), other.
Judge by title and purpose, not by words the document merely contains.
Reply with JSON only: {"slot":"soa|factfind|adw|summary|licensee|other","confidence":"high|medium|low","quote":"the title or phrase (under 20 words) copied word for word from the file name or text that shows the slot"}`;
const HUB_MAP_SYSTEM = `You read the structure of one Word template from an Australian financial advice practice and map it for software that builds documents in the same layout.
You receive the template's headings in order (each with the opening words of its fixed wording, the [fields] in it and its table column headings) and the slot the user chose.
For every heading return a role from this list: ${HUB_ROLES.join(', ')}. Use each role at most once, except "fixed" and "skip". Use "fixed" for headings whose wording stays as it is. If the slot is not soa, use "fixed" for every heading.
For every [field] return what data fills it, from this list: ${HUB_FIELD_TARGETS.join(', ')}. Use "none" when nothing matches.
Say whether there is a cover letter (give its heading, or "Opening page") and whether there is a separate cover page.
Reply with JSON only: {"slot":"soa|factfind|adw|summary|licensee|other","confidence":"high|medium|low","quote":"the title or heading word for word that shows the slot","sections":[{"i":0,"role":"...","reason":"under 15 words"}],"fields":[{"name":"...","target":"..."}],"coverLetter":{"present":true,"heading":""},"coverPage":true}`;
const HUB_READ_SYSTEM = `You read parts of Australian financial advice documents (a template, a cover letter, a licensee pack) and pick out the details of the advice PRACTICE and its advisers. Never return a client's details.
Copy every value word for word from the text. Leave a value empty if it is not there.
Reply with JSON only: {"practice":{"name":"","abn":"","afsl":"","addr1":"","addr2":"","phone":"","email":"","web":""},"advisers":[{"name":"","title":"","ar":"","phone":"","email":""}]}`;
const hubAiOpts = signal => ({ signal, maxTokens: 3000, ...(claudeOn() && writeOpts().model ? { model: writeOpts().model } : {}) });
async function hubAiClassify(name, head) {
  if (!geminiReady()) return null;
  try { const j = repairJson(await aiComplete(HUB_CLASS_SYSTEM, `File name: ${name}\n\nOPENING TEXT:\n${String(head).slice(0, 2500)}`, { maxTokens: 300 })) || {};
    const slot = String(j.slot || '').toLowerCase(), q = String(j.quote || '').trim();
    return HUB_KEYS.includes(slot) ? { slot, conf: String(j.confidence || '').toLowerCase(), quoted: evidenceOk(q, name + ' ' + head), quote: q } : null; } catch (e) { return null; }
}
function hubRuleClass(name, head) {
  const n = String(name).toLowerCase(), h = String(head).slice(0, 700).toLowerCase(), sc = { soa: 0, factfind: 0, adw: 0, summary: 0, licensee: 0 };
  const T = { adw: /advice development|development worksheet|\badw\b|advice worksheet/, summary: /advice summary|summary of advice|soa summary|advice overview|summary of recommendations/, factfind: /fact ?find|client data form|questionnaire|discovery|personal financial profile|client profile form/,
    licensee: /licen[cs]ee|\bafsl\b|disclosure pack|compliance pack|rule pack|financial services guide|\bfsg\b/, soa: /statement of advice|record of advice|\bsoa\b|\broa\b|advice document/ };
  for (const k of Object.keys(T)) { if (T[k].test(n)) sc[k] += 3; if (T[k].test(h)) sc[k] += 2; }
  const best = Object.entries(sc).sort((a, b) => b[1] - a[1]); return best[0][1] >= 2 && best[0][1] > best[1][1] ? best[0][0] : null;
}
async function hubAiMap(k, light) {
  const input = { slot: k, fileName: light.fileName, sections: light.sections.map((s, i) => ({ i, title: s.title, level: s.level, fixedStart: s.fixedStart, fields: s.fields, tables: (s.tables || []).slice(0, 3) })), headerFooter: light.headerFooter };
  const j = repairJson(await aiComplete(HUB_MAP_SYSTEM, JSON.stringify(input), hubAiOpts()));
  if (!j || !Array.isArray(j.sections)) throw new Error('the AI did not return a usable mapping');
  const notes = [], used = new Set(light.sections.filter(s => s.role !== 'fixed' && s.role !== 'skip').map(s => s.role));
  let diff = 0;
  for (const r of j.sections) {
    const s = light.sections[+r.i]; if (!s || !HUB_ROLES.includes(r.role)) continue;
    s.aiRole = r.role; s.aiReason = String(r.reason || '').slice(0, 120);
    if (k !== 'soa') continue;
    if (s.role === 'fixed' && r.role !== 'fixed' && r.role !== 'skip' && !used.has(r.role)) { s.role = r.role; used.add(r.role); s.byAi = true; }
    else if (s.role !== r.role) diff++;
  }
  for (const f of j.fields || []) if (f && light.fields.includes(f.name) && HUB_FIELD_TARGETS.includes(f.target)) light.fieldMap[f.name] = f.target;
  if (j.coverLetter && typeof j.coverLetter.present === 'boolean') light.coverLetter.aiPresent = j.coverLetter.present;
  if (typeof j.coverPage === 'boolean') light.coverPageAi = j.coverPage;
  const slot = String(j.slot || '').toLowerCase(), quoted = evidenceOk(j.quote, light.sections.map(s => s.title).join(' ') + ' ' + light.fileName + ' ' + light.headerFooter);
  if (HUB_KEYS.includes(slot) && slot !== k && String(j.confidence).toLowerCase() === 'high' && quoted) notes.push(`The AI thinks this file is a ${hubSlotLabel(slot)}, not a ${hubSlotLabel(k)}. Check it is in the right slot.`);
  if (diff) notes.push(`The AI would use a different role for ${diff} heading${diff === 1 ? '' : 's'}; they are marked “AI suggests” below.`);
  light.ai = true; light.aiDiff = diff; light.notes = notes;
  return light;
}
// every detail the AI returns must appear word for word in the text it was given
async function hubAiRead(texts) {
  const body = texts.map(t => `[${t.src}]\n${t.text.slice(0, 2500)}`).join('\n\n'), hay = normQ(body), digits = s => String(s).replace(/\D/g, '');
  const j = repairJson(await aiComplete(HUB_READ_SYSTEM, body, { maxTokens: 1500 })) || {}, c = { fields: {}, advisers: [] }, src = 'External AI reading';
  const inText = (k, v) => ['abn', 'afsl', 'ar', 'phone'].includes(k) ? !!digits(v) && body.replace(/\D/g, '').includes(digits(v)) : hay.includes(normQ(v));
  for (const [k, v] of Object.entries(j.practice || {})) { if (!PRAC_FIELDS.some(f => f[0] === k) || typeof v !== 'string' || !v.trim() || !inText(k, v)) continue; const val = k === 'abn' ? hubFmtAbn(v) : v.trim(); (c.fields[k] = c.fields[k] || []).push({ v: val, ok: k === 'abn' ? hubAbnOk(val) : true, src }); }
  const names = new Set(((state.F && state.F.persons) || []).map(x => String(x).toLowerCase()));
  for (const a of j.advisers || []) { const name = cleanPersonName(a && a.name); if (!name || names.has(name.toLowerCase()) || !inText('name', a.name)) continue; c.advisers.push({ name, ar: a.ar && inText('ar', a.ar) ? digits(a.ar) : '', src }); }
  return c;
}
function hubMergeCands(into, from) {
  for (const [k, list] of Object.entries(from.fields)) { into.fields[k] = into.fields[k] || []; for (const x of list) if (!into.fields[k].some(y => normQ(y.v) === normQ(x.v))) into.fields[k].push(x); }
  for (const a of from.advisers) { const ex = into.advisers.find(y => y.name.toLowerCase() === a.name.toLowerCase()); if (ex) { if (a.ar && !ex.ar) ex.ar = a.ar; } else into.advisers.push(a); }
}


// ---- learning a file into a slot
async function hubReadFile(f) {
  const ext = (f.name.match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
  if (ext === 'docx') {
    const buf = await f.arrayBuffer(), zip = await readZip(buf.slice(0)), x = await zip.read('word/document.xml');
    if (!x) throw new Error('this is not a valid Word (.docx) file');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', ps = Array.from(new DOMParser().parseFromString(x, 'application/xml').getElementsByTagNameNS(W, 'p')).slice(0, 60);
    return { ext, buf, head: ps.map(p => Array.from(p.getElementsByTagNameNS(W, 't')).map(t => t.textContent).join('')).filter(s => s.trim()).join('\n') };
  }
  if (ext === 'pdf') { const r = await readAnyFile(f); return { ext, head: String(r.text || '').slice(0, 3000), text: String(r.text || '') }; }
  return { ext, head: '' };
}
const hubDedupe = list => { const seen = new Set(); return list.filter(x => { const k = x.k + '|' + normQ(x.v); if (seen.has(k)) return false; seen.add(k); return true; }); };
async function hubLearnDoc(k, f, rd) {
  const p = PR.cur(), old = p.slots[k];
  if (old && old.status === 'confirmed' && !confirm(`Replace the saved ${hubSlotLabel(k)} “${old.fileName}” with “${f.name}”?`)) return `${f.name}: kept the existing ${hubSlotLabel(k)}.`;
  let light, heavy = null, hf = '';
  if (rd.ext === 'docx') {
    const rec = await TPL.learn(rd.buf, f.name), fmt = await tplFormat(rd.buf);
    light = hubLight(k, rec, fmt, f.name); heavy = { ...rec, name: String(f.name).replace(/\.docx$/i, '') }; hf = fmt.hfText;
    light.found.fields = hubDedupe([...hubScan(fmt.hfText, { contacts: true }), ...hubScan(fmt.frontText, { contacts: false })]);
    light.found.advisers = hubAdvisers(fmt.hfText + '\n' + fmt.frontText, new Set());
    light.frontText = fmt.frontText;
  } else {
    const lines = rd.text.split('\n').map(s => s.trim()).filter(Boolean), heads = lines.filter(l => l.length >= 4 && l.length <= 70 && !/[.,;:]$/.test(l) && /^[A-Z0-9]/.test(l)).slice(0, 60);
    light = { fileName: f.name, kind: 'pdf', learnedAt: new Date().toISOString(), docClass: k, sections: heads.map(t => ({ title: tplScrub(t), level: 1, role: 'fixed', fixedCount: 0, fixedStart: '', fields: [], tables: [] })), fields: [], fieldMap: {}, styles: null, headerFooter: '', redacted: 0, format: null,
      coverLetter: { present: false, heading: '', paragraphs: 0, fields: [] }, found: { fields: hubDedupe(hubScan(rd.text.slice(0, 4000), { contacts: false })), advisers: hubAdvisers(rd.text.slice(0, 4000), new Set()) }, status: 'check', ai: false, notes: ['PDF: headings and wording only. Fonts, spacing and tables cannot be read from a PDF.'] };
  }
  if (geminiReady() && light.sections.length) {
    try {
      await hubAiMap(k, light);
      const front = (light.frontText || '') ; delete light.frontText;
      const texts = [{ src: `${hubSlotLabel(k)} “${f.name}”`, text: (hf ? hf + '\n' : '') + front.slice(0, 2200) }];
      if (texts[0].text.trim()) { const c = await hubAiRead(texts), hfN = normQ(hf); for (const [key, list] of Object.entries(c.fields)) for (const x of list) { if (HUB_CONTACT.includes(key) && !hfN.includes(normQ(x.v))) continue; light.found.fields.push({ k: key, v: x.v, ok: x.ok }); } for (const a of c.advisers) if (!light.found.advisers.some(y => y.name.toLowerCase() === a.name.toLowerCase())) light.found.advisers.push({ name: a.name, ar: a.ar }); light.found.fields = hubDedupe(light.found.fields); }
    } catch (e) { light.notes.push(`The AI reading did not finish (${e.message}). The rule-based reading is kept.`); }
  } else { light.notes.push('Read by rules only. Turn on External AI for a second, checked reading.'); }
  delete light.frontText;
  p.slots[k] = light; PR.save();
  if (heavy) await PIDB.put(hubKey(p, k), heavy); else await PIDB.del(hubKey(p, k));
  if (k === 'soa') await hubPushHeavy(p);
  return `${f.name}: read as ${hubSlotLabel(k)} (${light.sections.length} heading${light.sections.length === 1 ? '' : 's'}, ${light.fields.length} field${light.fields.length === 1 ? '' : 's'}). Check it below, then confirm.`;
}
async function hubLearnPack(f, o) {
  const p = PR.cur(); if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('the file is not a rule pack');
  const found = { fields: [], advisers: [] }; if (typeof o.name === 'string' && o.name && !/^your licensee$/i.test(o.name)) found.fields.push({ k: 'name', v: o.name, ok: true });
  for (const key of ['afsl', 'abn']) if (typeof o[key] === 'string' || typeof o[key] === 'number') found.fields.push(...hubScan(`${key.toUpperCase()} ${o[key]}`, {}));
  p.slots.licensee = { fileName: f.name, kind: 'pack', learnedAt: new Date().toISOString(), docClass: 'licensee', pack: o, summary: licenseePackSummary(o), sections: [], fields: [], found, status: 'confirmed', ai: false, notes: [] };
  PR.save(); await hubPushHeavy(p); try { runAudit(); } catch (e) { /* runs again on the next edit */ }
  return `${f.name}: licensee rule pack loaded. ${p.slots.licensee.summary}`;
}
function hubLogoFromFile(file) {
  return new Promise((res, rej) => {
    if (!/^image\/(png|jpeg)$/.test(file.type)) return rej(new Error('please use a PNG or JPG logo'));
    if (file.size > 4 * 1024 * 1024) return rej(new Error('the logo is over 4 MB'));
    const fr = new FileReader(); fr.onerror = () => rej(new Error('the image could not be read'));
    fr.onload = () => { const im = new Image(); im.onerror = () => rej(new Error('the image could not be opened')); im.onload = () => {
      const sc = Math.min(1, 700 / im.naturalWidth), w = Math.max(1, Math.round(im.naturalWidth * sc)), h = Math.max(1, Math.round(im.naturalHeight * sc)), c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'), png = file.type === 'image/png'; if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); } g.drawImage(im, 0, 0, w, h);
      res({ logo: c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.92), w, h }); }; im.src = fr.result; };
    fr.readAsDataURL(file);
  });
}
async function hubRoute(f, forced) {
  const ext = (f.name.match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase(), p = PR.cur();
  if (ext === 'zip') return await hubImport(f);
  if (ext === 'json') {
    let o; try { o = JSON.parse(await f.text()); } catch (e) { throw new Error('not a valid JSON file'); }
    if (o && o.format === 'apai-practice') return await hubImportPayload(o);
    if (forced && forced !== 'licensee') throw new Error('a JSON file can only go in the Licensee pack slot');
    return await hubLearnPack(f, o);
  }
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') { const r = await hubLogoFromFile(f); p.logo = r.logo; p.logoW = r.w; p.logoH = r.h; PR.save(); hubPushLight(p); return `${f.name}: saved as the practice logo.`; }
  if (ext !== 'docx' && ext !== 'pdf') throw new Error('not a supported file type (use Word, PDF, JSON, ZIP, PNG or JPG)');
  const rd = await hubReadFile(f); let slot = forced, note = '';
  if (!slot) {
    const rule = hubRuleClass(f.name, rd.head), ai = await hubAiClassify(f.name, rd.head);
    if (ai && ai.conf === 'high' && ai.quoted) slot = ai.slot; else slot = rule || (ai && ai.quoted ? ai.slot : null);
    if (ai && rule && ai.slot !== rule && !(ai.conf === 'high' && ai.quoted)) note = ' The file name and the AI disagreed on the slot, so please check it.';
  }
  if (!slot) { HUB.unsorted.push({ id: PR.newId(), name: f.name, file: f }); return `${f.name}: could not tell which slot it belongs in. Choose one below.`; }
  if (slot === 'soa' && rd.ext === 'pdf') throw new Error('the SOA template must be a Word (.docx) file, because a PDF cannot carry fonts, spacing and tables');
  if (rd.ext === 'pdf' && (slot === 'adw' || slot === 'summary')) throw new Error(`the ${hubSlotLabel(slot)} must be a Word (.docx) file`);
  return (await hubLearnDoc(slot, f, rd)) + note;
}
async function hubHandleFiles(files, forced) {
  if (HUB.busy) return; HUB.busy = true; const notes = [], t0 = PR.cur(); HUB.msg = ''; hubRender();
  if (!t0 && !files.every(f => /\.(zip|json)$/i.test(f.name) && !forced)) hubEnsure();
  for (const f of files) {
    HUB.msg = `Reading ${f.name}…`; hubRender();
    try { notes.push(await hubRoute(f, forced)); } catch (e) { notes.push(`${f.name}: ${e.message}.`.replace(/\.\.$/, '.')); }
  }
  const p = PR.cur();
  if (p) { HUB.cands = hubCollect(); if (hubApply(p, HUB.cands)) { PR.save(); hubPushLight(p); } }
  HUB.busy = false; HUB.msg = notes.join(' '); hubRender();
}

// ---- export and import
async function hubSha(u8) { try { const d = await crypto.subtle.digest('SHA-256', u8); return Array.from(new Uint8Array(d)).map(b => b.toString(16).padStart(2, '0')).join(''); } catch (e) { return textHash(Array.from(u8.slice(0, 2e5)).join(',')); } }
const hubDataUrlBytes = u => { const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(u || ''); return m ? { ext: m[1] === 'png' ? 'png' : 'jpg', bytes: tplB64u8(m[2]) } : null; };
async function hubBuildPayload(p) {
  const pr = JSON.parse(JSON.stringify(p)), packages = {}; let removed = 0;
  for (const k of HUB_KEYS) { const h = await PIDB.get(hubKey(p, k)); if (h) packages[k] = JSON.parse(JSON.stringify(h)); }
  // second guard: personal details found in the template wording are replaced before anything leaves the browser (the practice's own details and advisers are kept)
  const guard = s => { if (tplPii(s)) { removed++; return tplScrubKeep(s); } return s; };
  for (const k of Object.keys(pr.slots || {})) { const s = pr.slots[k]; if (!s) continue; for (const key of ['sections', 'headerFooter', 'coverLetter', 'notes']) if (s[key] !== undefined) s[key] = hubStrings(s[key], guard); }
  for (const h of Object.values(packages)) { if (h.sections) h.sections = hubStrings(h.sections, guard); if (typeof h.headerFooter === 'string') h.headerFooter = guard(h.headerFooter); }
  delete pr.id; delete pr.created;
  const payload = { format: 'apai-practice', version: 1, app: 'APAI', exportedAt: new Date().toISOString(), note: 'Practice details, adviser details, template structures and formatting. No client information and no API keys.', practice: pr, packages };
  const json = JSON.stringify(payload), keys = [state.settings.aiKey, state.settings.claudeKey].filter(x => x && String(x).length > 12);
  if (keys.some(x => json.includes(x))) throw new Error('an API key was found in the export, so it was stopped');
  return { payload, json, removed };
}
function hubDownload(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1500); }
async function hubExport(asZip) {
  const p = PR.cur(); if (!p) return; const { payload, json, removed } = await hubBuildPayload(p), base = hubSafeName(p.name) + ' - APAI practice';
  if (!asZip) { hubDownload(new Blob([json], { type: 'application/json' }), base + '.json'); return `Exported “${p.name}” as JSON.${removed ? ` ${removed} piece${removed === 1 ? '' : 's'} of wording that looked personal ${removed === 1 ? 'was' : 'were'} replaced.` : ''}`; }
  const enc = new TextEncoder(), pj = enc.encode(json), entries = [];
  const manifest = { format: 'apai-practice-zip', version: 1, name: p.name, exportedAt: payload.exportedAt, files: { 'practice.json': await hubSha(pj) } };
  entries.push({ name: 'manifest.json', data: enc.encode(JSON.stringify(manifest, null, 2)) }, { name: 'practice.json', data: pj });
  const lg = hubDataUrlBytes(p.logo); if (lg) entries.push({ name: 'logo.' + lg.ext, data: lg.bytes });
  entries.push({ name: 'README.txt', data: enc.encode(`APAI practice file for ${p.name}\r\n\r\nImport it in APAI: Templates > Import a practice. It holds the practice details, the advisers, the learned template structures and formatting, and the licensee rule pack.\r\nIt holds no client information and no API keys.\r\n`) });
  const blob = await writeZip(entries); hubDownload(new Blob([blob], { type: 'application/zip' }), base + '.zip');
  return `Exported “${p.name}” as a ZIP.${removed ? ` ${removed} piece${removed === 1 ? '' : 's'} of wording that looked personal ${removed === 1 ? 'was' : 'were'} replaced.` : ''}`;
}
const hubStr = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
function hubSanitize(src) {   // an imported file is untrusted: only the known fields are kept
  const p = PR.blank(hubStr(src.name, 80) || 'Imported practice'); const d = src.details && typeof src.details === 'object' ? src.details : {};
  PRAC_FIELDS.forEach(([k]) => { p.details[k] = hubStr(d[k], 200); });
  if (/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(src.logo || '') && src.logo.length < 6e6) { p.logo = src.logo; p.logoW = +src.logoW || 0; p.logoH = +src.logoH || 0; }
  p.advisers = (Array.isArray(src.advisers) ? src.advisers : []).slice(0, 60).map(a => ({ id: PR.newId(), name: hubStr(a && a.name, 80), title: hubStr(a && a.title, 80), ar: hubStr(a && a.ar, 20), phone: hubStr(a && a.phone, 30), email: hubStr(a && a.email, 80), isDefault: !!(a && a.isDefault) })).filter(a => a.name);
  if (p.advisers.length && !p.advisers.some(a => a.isDefault)) p.advisers[0].isDefault = true;
  const sl = src.slots && typeof src.slots === 'object' ? src.slots : {};
  for (const k of HUB_KEYS) { const s = sl[k]; if (!s || typeof s !== 'object') continue; const o = JSON.parse(JSON.stringify(s)); delete o.frontText; o.status = s.status === 'confirmed' ? 'confirmed' : 'check'; p.slots[k] = o; }
  return p;
}
async function hubImportPayload(o) {
  if (!o || o.format !== 'apai-practice' || !o.practice) throw new Error('this is not an APAI practice file');
  if ((+o.version || 0) > 1) throw new Error('this file was made by a newer version of APAI');
  const S = PR.get(), np = hubSanitize(o.practice), exist = S.list.find(x => x.name.toLowerCase() === np.name.toLowerCase());
  let p;
  if (exist && confirm(`A practice called “${np.name}” is already saved. OK replaces it with the imported one. Cancel keeps both and adds the import as a copy.`)) { np.id = exist.id; S.list[S.list.indexOf(exist)] = np; p = np; }
  else { np.name = PR.uniqueName(exist ? np.name + ' (imported)' : np.name); S.list.push(np); p = np; }
  PR.save();
  const pk = o.packages && typeof o.packages === 'object' ? o.packages : {};
  for (const k of HUB_KEYS) { const h = pk[k]; if (h && Array.isArray(h.sections) && h.parts && typeof h.parts === 'object' && typeof h.root === 'string') await PIDB.put(hubKey(p, k), h); else if (p.slots[k] && p.slots[k].kind === 'docx') { p.slots[k].status = 'check'; p.slots[k].notes = [...(p.slots[k].notes || []), 'The Word package for this template was not in the file. Upload the template again.']; } }
  PR.save(); await hubActivate(p.id);
  return `Imported “${p.name}” and made it the active practice. ${HUB_KEYS.filter(k => p.slots[k]).length} of ${HUB_KEYS.length} template slots, ${p.advisers.length} adviser${p.advisers.length === 1 ? '' : 's'}.`;
}
async function hubImport(f) {
  if (/\.zip$/i.test(f.name)) {
    const zip = await readZip(await f.arrayBuffer()), txt = await zip.read('practice.json'); if (!txt) throw new Error('practice.json was not found in the ZIP, so this is not an APAI practice file');
    const mf = await zip.read('manifest.json'); let warn = '';
    if (mf) { try { const m = JSON.parse(mf), want = m.files && m.files['practice.json'], got = await hubSha(new TextEncoder().encode(txt)); if (want && want !== got && !confirm('The file’s checksum does not match, so it may have been changed after it was exported. Import it anyway?')) throw new Error('import cancelled'); } catch (e) { if (e.message === 'import cancelled') throw e; warn = ' (the manifest could not be checked)'; } }
    let o; try { o = JSON.parse(txt); } catch (e) { throw new Error('practice.json is not valid'); }
    return (await hubImportPayload(o)) + warn;
  }
  let o; try { o = JSON.parse(await f.text()); } catch (e) { throw new Error('not a valid JSON file'); }
  return await hubImportPayload(o);
}


// ---- the page
const hubEnsure = () => { const S = PR.get(); if (!S.list.length) { const p = PR.blank('My practice'); S.list.push(p); S.activeId = p.id; PR.save(); } return PR.cur(); };
const hubChip = s => !s ? '<span class="hub-chip off">Not added</span>' : s.status === 'confirmed' ? '<span class="hub-chip ok">✓ Confirmed</span>' : '<mark class="tbc">[TBC: check and confirm]</mark>';
HUB.open = {};
function hubField(p, c, k, l, ph) {
  const v = p.details[k] || '', all = c.fields[k] || [], alts = all.filter(x => normQ(x.v) !== normQ(v));
  let flag = '';
  if (v && p.auto[k]) flag += `<small class="hub-src"><mark class="tbc">[TBC: confirm]</mark> from ${esc(p.srcOf[k] || 'your documents')}</small>`;
  if (k === 'abn' && v && !hubAbnOk(v)) flag += '<small class="warnflag">This ABN does not pass the ATO check-digit test.</small>';
  if (k === 'afsl' && v && !/^\d{6}$/.test(v.trim())) flag += '<small class="warnflag">An AFSL number has 6 digits.</small>';
  const chips = alts.slice(0, 3).map(x => `<button type="button" class="linkbtn" data-huse="${k}|${all.indexOf(x)}">Also found: “${esc(x.v)}” (${esc(x.src)})${x.ok === false ? ', but it fails the check' : ''}. Use it</button>`).join('');
  return `<label>${esc(l)}<input type="text" data-hf="${k}" value="${esc(v)}" placeholder="${esc(ph)}">${flag}${chips}</label>`;
}
function hubDetailsHtml(p, c) {
  return `<div class="card hub-card"><div class="hub-sh"><h3>Practice details and logo</h3>${geminiReady() ? `<button class="btn" data-hact="airead"${HUB.aiBusy ? ' disabled' : ''}>${HUB.aiBusy ? 'Reading…' : 'Read details with External AI'}</button>` : ''}</div>
    <div class="hub-b"><p class="note">Details already found in your documents are filled in and tagged with where they came from. A yellow [TBC: confirm] means it was found, not typed by you. A value you type is never replaced. Anything left blank stays a yellow [TBC] in the SOA cover letter.</p>
    <div class="pracgrid">${PRAC_FIELDS.map(([k, l, ph]) => hubField(p, c, k, l, ph)).join('')}</div>
    <div class="pracLogo"><div class="pracPrev">${p.logo ? `<img src="${p.logo}" alt="Practice logo" style="max-height:70px;max-width:240px">` : '<span class="note">No logo yet. Drop a PNG or JPG above, or choose one here.</span>'}</div>
      <div class="actions"><label class="btn" for="hubLogoIn">${p.logo ? 'Replace logo' : 'Choose a logo'}</label><input type="file" id="hubLogoIn" accept="image/png,image/jpeg" class="hidden">${p.logo ? '<button class="btn utility" data-hact="rmlogo">Remove logo</button>' : ''}</div></div></div></div>`;
}
function hubAdvisersHtml(p) {
  const rows = p.advisers.map(a => `<tr>
    <td><input type="text" data-had="${a.id}|name" value="${esc(a.name)}" aria-label="Adviser name">${a.auto ? `<small class="hub-src"><mark class="tbc">[TBC: confirm]</mark> from ${esc(a.src || 'your documents')} <button type="button" class="linkbtn" data-hact="confadv" data-id="${a.id}">Confirm</button></small>` : ''}</td>
    <td><input type="text" data-had="${a.id}|title" value="${esc(a.title)}" placeholder="e.g. Senior Financial Adviser" aria-label="Title"></td>
    <td><input type="text" data-had="${a.id}|ar" value="${esc(a.ar)}" placeholder="AR number" aria-label="AR number">${a.ar && !/^\d{5,9}$/.test(a.ar.trim()) ? '<small class="warnflag">An AR number is usually 5 to 9 digits.</small>' : ''}${a.arAuto ? '<small class="hub-src"><mark class="tbc">[TBC: confirm]</mark></small>' : ''}</td>
    <td><input type="text" data-had="${a.id}|phone" value="${esc(a.phone)}" aria-label="Phone"></td>
    <td><input type="text" data-had="${a.id}|email" value="${esc(a.email)}" aria-label="Email"></td>
    <td style="text-align:center"><input type="radio" name="hubdef" data-hdef="${a.id}"${a.isDefault ? ' checked' : ''} aria-label="Default adviser for ${esc(a.name)}"></td>
    <td><button type="button" class="xbtn" data-hact="rmadv" data-id="${a.id}">Remove</button></td></tr>`).join('');
  return `<div class="card hub-card"><div class="hub-sh"><h3>Advisers (${p.advisers.length})</h3><button class="btn" data-hact="addadv">Add an adviser</button></div>
    <div class="hub-b"><p class="note">Each adviser's AR number fills the SOA cover page and sign-off when that adviser is named in the request. The default adviser is used when none is named. Advisers found in your documents are added automatically and tagged.</p>
    ${p.advisers.length ? `<div class="scroll"><table class="facts hub-tbl" style="width:100%"><thead><tr><th>Name</th><th>Title</th><th>AR number</th><th>Phone</th><th>Email</th><th>Default</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="note">No advisers yet. Add one, or drop a template or SOA that names them.</p>'}</div></div>`;
}
function hubSlotHtml(p, k, label, hint) {
  const s = p.slots[k], accept = k === 'licensee' ? '.json,.docx,.pdf' : k === 'factfind' ? '.docx,.pdf' : '.docx';
  const pick = t => `<label class="btn${s ? ' utility' : ''}" for="hubIn_${k}">${t}</label><input type="file" id="hubIn_${k}" data-hubslot="${k}" accept="${accept}" class="hidden">`;
  const head = `<div class="hub-sh"><h3>${esc(label)}</h3>${hubChip(s)}</div>`;
  if (!s) return `<div class="card hub-card" id="hubslot-${k}">${head}<div class="hub-b"><p class="note">${esc(hint)}. Drop it in the box above, or choose it here.</p><div class="actions">${pick('Choose a file')}</div></div></div>`;
  const btns = `<div class="actions" style="margin-top:10px">${s.status !== 'confirmed' ? `<button class="btn primary" data-hact="confirm" data-slot="${k}">Confirm</button>` : ''}${pick('Replace')}<button class="btn utility" data-hact="rmslot" data-slot="${k}">Remove</button></div>`;
  if (s.kind === 'pack') return `<div class="card hub-card" id="hubslot-${k}">${head}<div class="hub-b"><p><b>${esc(s.fileName)}</b> <small class="note">learned ${esc(new Date(s.learnedAt).toLocaleDateString('en-AU'))}</small></p><p class="note">${esc(s.summary || '')}</p><p class="note">The rule pack applies to every audit while this practice is active.</p>${btns}</div></div>`;
  const nf = s.fields || [], miss = k === 'soa' ? TPL_REQUIRED.filter(r => !s.sections.some(x => x.role === r)) : [];
  const sw = s.accent ? `<span class="tag"><span class="swatch" style="background:#${esc(s.accent)}"></span>Accent #${esc(s.accent)}</span>` : '';
  const tags = [`${s.sections.length} heading${s.sections.length === 1 ? '' : 's'}`, `${nf.length} field${nf.length === 1 ? '' : 's'}`, s.styles && s.styles.font ? `Font ${s.styles.font} ${s.styles.size} pt` : '', s.redacted ? `${s.redacted} paragraph${s.redacted === 1 ? '' : 's'} with client details left out` : '', s.ai ? 'Checked by External AI' : 'Rules only'].filter(Boolean).map(t => `<span class="tag">${esc(t)}</span>`).join(' ');
  const roleCell = (x, i) => k !== 'soa' ? `<small>heading level ${x.level}</small>` : `<select data-hubrole="${k}|${i}" aria-label="Used for">${TPL_ROLES.map(([rk, rl]) => `<option value="${rk}"${rk === x.role ? ' selected' : ''}>${esc(rl)}</option>`).join('')}</select>${x.byAi ? '<small class="note">set by the AI</small>' : ''}${x.aiRole && x.aiRole !== x.role ? `<small class="hub-src"><mark class="tbc">AI suggests</mark> ${esc((TPL_ROLES.find(r => r[0] === x.aiRole) || [, x.aiRole])[1])}${x.aiReason ? ' – ' + esc(x.aiReason) : ''} <button type="button" class="linkbtn" data-hact="aiuse" data-slot="${k}" data-i="${i}">Use it</button></small>` : ''}`;
  const map = s.sections.length ? `<div class="scroll"><table class="facts hub-tbl" style="width:100%"><thead><tr><th>Heading in the file</th><th>${k === 'soa' ? 'Used for' : 'Level'}</th><th>Fields</th><th>Tables</th></tr></thead><tbody>${s.sections.map((x, i) => `<tr><td><b>${esc(x.title)}</b>${x.fixedCount ? `<small>${x.fixedCount} fixed paragraph${x.fixedCount === 1 ? '' : 's'} kept</small>` : ''}</td><td>${roleCell(x, i)}</td><td>${x.fields && x.fields.length ? x.fields.map(f => `<span class="tag">[${esc(f)}]</span>`).join(' ') : '<small>none</small>'}</td><td>${x.tables && x.tables.length ? x.tables.map(t => `<small>${esc(t.join(' | '))}</small>`).join('<br>') : '<small>none</small>'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">No headings were found.</p>';
  const fmap = nf.length ? `<h4 class="hub-h4">Fields and what fills them</h4><div class="scroll"><table class="facts hub-tbl" style="width:100%"><thead><tr><th>Field in the file</th><th>Filled with</th></tr></thead><tbody>${nf.map(f => `<tr><td>[${esc(f)}]</td><td><select data-hubmap="${k}|${esc(f)}" aria-label="Filled with">${HUB_FIELD_TARGETS.map(t => `<option${t === ((s.fieldMap || {})[f] || 'none') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>` : '';
  const fmt = hubFmtSummary(s.format), cl = s.coverLetter || {};
  return `<div class="card hub-card" id="hubslot-${k}">${head}<div class="hub-b"><p><b>${esc(s.fileName)}</b> <small class="note">learned ${esc(new Date(s.learnedAt).toLocaleDateString('en-AU'))}</small></p><div class="tplmeta">${tags} ${sw}</div>
    ${(s.notes || []).map(n => `<p class="note">${esc(n)}</p>`).join('')}
    ${k === 'soa' && s.status !== 'confirmed' ? '<p class="note">Generated SOAs use the built-in layout until you confirm this template.</p>' : ''}
    ${miss.length ? `<p class="note">Not in this template, so each generated SOA adds them at the end marked [TBC]: ${miss.map(r => esc((TPL_ROLES.find(x => x[0] === r) || [, r])[1])).join(', ')}.</p>` : ''}
    <details data-hopen="${k}"${HUB.open[k] ? ' open' : ''}><summary>What was read: headings, cover letter, fonts, spacing, tables</summary>
      <p style="margin:8px 0 4px"><b>Cover letter:</b> ${cl.present ? `found${cl.heading ? ' (“' + esc(cl.heading) + '”)' : ''}, ${cl.paragraphs} paragraph${cl.paragraphs === 1 ? '' : 's'} of fixed wording kept${cl.fields && cl.fields.length ? ', fields ' + cl.fields.map(f => '[' + esc(f) + ']').join(' ') : ''}` : 'none found'}${s.coverPageAi === true || (s.format && s.format.coverPage) ? ' · cover page found' : ''}</p>
      <p style="margin:4px 0"><b>Formatting read from the file:</b></p>${Array.isArray(fmt) ? `<ul class="hub-fmt">${fmt.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p class="note">${esc(fmt)}</p>`}
      ${map}${fmap}</details>${btns}</div></div>`;
}
function hubRender() {
  const el = document.getElementById('tplHubBody'); if (!el) return;
  const S = PR.get(), p = PR.cur(), c = HUB.cands, msg = document.getElementById('tplHubMsg'); if (msg) msg.textContent = HUB.msg || '';
  const bar = `<div class="hub-bar"><label class="f" style="min-width:240px;flex:1 1 240px">Practice<select id="hubPrac"${S.list.length ? '' : ' disabled'}>${S.list.length ? S.list.map(x => `<option value="${x.id}"${p && x.id === p.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('') : '<option>No practice yet</option>'}</select></label>
    <div class="actions"><button class="btn" data-hact="newprac">New practice</button>${p ? '<button class="btn" data-hact="renprac">Rename</button><button class="btn" data-hact="delprac">Delete</button>' : ''}
    <button class="btn primary" data-hact="export-zip"${p ? '' : ' disabled'}>Export ZIP</button><button class="btn" data-hact="export-json"${p ? '' : ' disabled'}>Export JSON</button><label class="btn" for="hubImportIn">Import a practice</label><input type="file" id="hubImportIn" accept=".zip,.json" class="hidden"></div></div>`;
  const unsorted = HUB.unsorted.length ? `<div class="card hub-card"><div class="hub-sh"><h3>Files to sort (${HUB.unsorted.length})</h3></div><div class="hub-b"><p class="note">These could not be placed with confidence. Choose the slot for each.</p>${HUB.unsorted.map(u => `<div class="actions" style="margin:6px 0"><b>${esc(u.name)}</b><select data-hunsel="${u.id}" aria-label="Slot for ${esc(u.name)}">${HUB_SLOTS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select><button class="btn" data-hact="unsorted-go" data-id="${u.id}">Add</button><button class="btn utility" data-hact="unsorted-drop" data-id="${u.id}">Skip</button></div>`).join('')}</div></div>` : '';
  if (!p) { el.innerHTML = bar + unsorted + '<div class="callout know"><b class="h">Start here</b><p>Drop your SOA template, fact find, advice development worksheet, advice summary, licensee pack and logo in the box above. APAI sorts them, reads their headings, cover letter, fonts, spacing and tables, and fills in the practice details it finds. Or click New practice.</p></div>'; hubRail(); return; }
  const ready = HUB_KEYS.filter(k => p.slots[k] && p.slots[k].status === 'confirmed').length;
  el.innerHTML = bar + `<p class="note" style="margin:8px 0">${ready} of ${HUB_KEYS.length} template slots confirmed for “${esc(p.name)}”. Export the practice when you are happy with it, and import it on any computer to use it straight away.</p>` + unsorted + hubDetailsHtml(p, c) + hubAdvisersHtml(p) + '<div class="hub-slots">' + HUB_SLOTS.map(([k, l, h]) => hubSlotHtml(p, k, l, h)).join('') + '</div>';
  hubRail();
}
function hubRail() { const el = document.querySelector('[data-small="templates"]'); if (!el) return; const p = PR.cur(); el.textContent = p ? `${p.name} · ${HUB_KEYS.filter(k => p.slots[k] && p.slots[k].status === 'confirmed').length} of ${HUB_KEYS.length} confirmed` : 'practices · advisers · SOA, fact find, ADW'; }
function hubRefresh() { HUB.cands = hubCollect(); const p = PR.cur(); if (p && hubApply(p, HUB.cands)) { PR.save(); hubPushLight(p); } hubRender(); }
async function hubRunAiRead() {
  const p = PR.cur(); if (!p || HUB.aiBusy) return; HUB.aiBusy = true; HUB.msg = 'Reading practice details with External AI…'; hubRender();
  try {
    const texts = []; if (typeof isSample === 'function' && !isSample() && state.text) texts.push({ src: 'the SOA / ROA', text: String(state.text).slice(0, 3000) });
    for (const d of state.sources || []) if (d.type === 'soa' || d.type === 'request') texts.push({ src: `“${d.name}”`, text: String(d.text).slice(0, 3000) });
    if (!texts.length) throw new Error('there is no SOA or SOA request loaded to read. Drop a template, or add source documents first');
    const c = await hubAiRead(texts.slice(0, 4)); HUB_CONTACT.forEach(k => { delete c.fields[k]; });   // contact details in a document body may be the client's
    HUB.cands = hubCollect(); hubMergeCands(HUB.cands, c);
    const had = Object.keys(p.details).filter(k => p.details[k]).length, hadA = p.advisers.length; if (hubApply(p, HUB.cands)) { PR.save(); hubPushLight(p); }
    HUB.msg = `The AI read ${texts.length} document${texts.length === 1 ? '' : 's'}. ${Object.keys(p.details).filter(k => p.details[k]).length - had} new detail${Object.keys(p.details).filter(k => p.details[k]).length - had === 1 ? '' : 's'} and ${p.advisers.length - hadA} new adviser${p.advisers.length - hadA === 1 ? '' : 's'} filled in. Each one was found word for word in the text.`;
  } catch (e) { HUB.msg = `The AI reading stopped: ${e.message}.`; }
  HUB.aiBusy = false; hubRender();
}
async function hubConfirm(k) {
  const p = PR.cur(), s = p && p.slots[k]; if (!s) return; s.status = 'confirmed'; s.confirmedAt = new Date().toISOString();
  if (k === 'soa' && s.kind === 'docx') { const h = await PIDB.get(hubKey(p, 'soa')); if (h) { h.sections.forEach((x, i) => { if (s.sections[i]) x.role = s.sections[i].role; }); h.enabled = true; await PIDB.put(hubKey(p, 'soa'), h); } }
  PR.save(); await hubPushHeavy(p); hubRender();
}
function hubWire() {
  const win = document.getElementById('tplHubWin'); if (!win) return;
  win.addEventListener('toggle', e => { const d = e.target; if (d && d.dataset && d.dataset.hopen) HUB.open[d.dataset.hopen] = d.open; }, true);
  win.addEventListener('click', async e => {
    const u = e.target.closest('[data-huse]'); const p = PR.cur();
    if (u && p) { const [k, i] = u.dataset.huse.split('|'), x = (HUB.cands.fields[k] || [])[+i]; if (x) { p.details[k] = x.v; p.auto[k] = false; delete p.srcOf[k]; PR.save(); hubPushLight(p); hubRender(); } return; }
    const t = e.target.closest('[data-hact]'); if (!t) return; const act = t.dataset.hact, id = t.dataset.id, k = t.dataset.slot;
    try {
      if (act === 'newprac') { const n = prompt('Name of the new practice?'); if (!n || !n.trim()) return; const np = PR.blank(PR.uniqueName(n.trim().slice(0, 80))); PR.get().list.push(np); PR.save(); await hubActivate(np.id); HUB.msg = ''; hubRender(); }
      else if (act === 'renprac' && p) { const n = prompt('Practice name', p.name); if (!n || !n.trim()) return; p.name = PR.uniqueName(n.trim().slice(0, 80), p.id); PR.save(); hubRender(); }
      else if (act === 'delprac' && p) { if (!confirm(`Delete the practice “${p.name}”, its advisers and its saved templates? This cannot be undone. Export it first if you may need it.`)) return;
        for (const kk of HUB_KEYS) await PIDB.del(hubKey(p, kk)); const S = PR.get(); S.list = S.list.filter(x => x.id !== p.id); S.activeId = S.list[0] ? S.list[0].id : null; PR.save();
        if (S.list[0]) await hubActivate(S.list[0].id); else { practiceSave({}); TPL.remove(); state.settings.licensee = null; store.set('apa:settings', state.settings); } HUB.msg = ''; hubRender(); }
      else if (act === 'export-zip' || act === 'export-json') { HUB.msg = 'Preparing the file…'; hubRender(); HUB.msg = await hubExport(act === 'export-zip'); hubRender(); }
      else if (act === 'airead') await hubRunAiRead();
      else if (act === 'confirm') await hubConfirm(k);
      else if (act === 'rmslot' && p) { if (!confirm(`Remove the saved ${hubSlotLabel(k)}?`)) return; delete p.slots[k]; await PIDB.del(hubKey(p, k)); PR.save(); await hubPushHeavy(p); hubRender(); }
      else if (act === 'aiuse' && p) { const s = p.slots[k], x = s && s.sections[+t.dataset.i]; if (x && x.aiRole) { if (x.aiRole !== 'fixed' && x.aiRole !== 'skip') s.sections.forEach((y, j) => { if (j !== +t.dataset.i && y.role === x.aiRole) y.role = 'fixed'; }); x.role = x.aiRole; x.byAi = true; s.status = 'check'; PR.save(); if (k === 'soa') await hubPushHeavy(p); hubRender(); } }
      else if (act === 'addadv' && p) { p.advisers.push({ id: PR.newId(), name: 'New adviser', title: '', ar: '', phone: '', email: '', isDefault: !p.advisers.length }); PR.save(); hubPushLight(p); hubRender(); }
      else if (act === 'rmadv' && p) { const a = p.advisers.find(x => x.id === id); if (a && confirm(`Remove ${a.name}?`)) { p.advisers = p.advisers.filter(x => x.id !== id); if (p.advisers.length && !p.advisers.some(x => x.isDefault)) p.advisers[0].isDefault = true; PR.save(); hubPushLight(p); hubRender(); } }
      else if (act === 'confadv' && p) { const a = p.advisers.find(x => x.id === id); if (a) { a.auto = false; a.arAuto = false; PR.save(); hubRender(); } }
      else if (act === 'rmlogo' && p) { p.logo = null; p.logoW = 0; p.logoH = 0; PR.save(); hubPushLight(p); practiceSave((() => { const o = practiceLoad(); delete o.logo; delete o.logoW; delete o.logoH; return o; })()); hubRender(); }
      else if (act === 'unsorted-go') { const u2 = HUB.unsorted.find(x => x.id === id), sel = win.querySelector(`[data-hunsel="${id}"]`); if (u2 && sel) { HUB.unsorted = HUB.unsorted.filter(x => x.id !== id); await hubHandleFiles([u2.file], sel.value); } }
      else if (act === 'unsorted-drop') { HUB.unsorted = HUB.unsorted.filter(x => x.id !== id); hubRender(); }
    } catch (err) { HUB.msg = `${err.message}.`.replace(/\.\.$/, '.'); HUB.busy = false; hubRender(); }
  });
  win.addEventListener('input', e => {
    const p = PR.cur(), t = e.target; if (!p || !t.dataset) return;
    if (t.dataset.hf) { p.details[t.dataset.hf] = t.value.trim(); p.auto[t.dataset.hf] = false; PR.save(); hubPushLight(p); }
    else if (t.dataset.had) { const [id, f] = t.dataset.had.split('|'), a = p.advisers.find(x => x.id === id); if (a) { a[f] = t.value; if (f === 'name' || f === 'ar') { a.auto = f === 'name' ? false : a.auto; if (f === 'ar') a.arAuto = false; } PR.save(); hubPushLight(p); } }
  });
  win.addEventListener('change', async e => {
    const p = PR.cur(), t = e.target; if (!t) return;
    try {
      if (t.id === 'hubPrac') { await hubActivate(t.value); HUB.msg = ''; hubRender(); }
      else if (t.id === 'hubImportIn') { const f = t.files[0]; t.value = ''; if (f) await hubHandleFiles([f]); }
      else if (t.id === 'hubLogoIn') { const f = t.files[0]; t.value = ''; if (f && p) { const r = await hubLogoFromFile(f); p.logo = r.logo; p.logoW = r.w; p.logoH = r.h; PR.save(); hubPushLight(p); hubRender(); } }
      else if (t.dataset && t.dataset.hubslot) { const f = t.files[0]; t.value = ''; if (f) await hubHandleFiles([f], t.dataset.hubslot); }
      else if (t.dataset && t.dataset.hf && p) hubRender();
      else if (t.dataset && t.dataset.had && p) hubRender();
      else if (t.dataset && t.dataset.hdef && p) { p.advisers.forEach(a => { a.isDefault = a.id === t.dataset.hdef; }); PR.save(); hubPushLight(p); hubRender(); }
      else if (t.dataset && t.dataset.hubrole && p) { const [k, i] = t.dataset.hubrole.split('|'), s = p.slots[k]; if (s) { const r = t.value; if (r !== 'fixed' && r !== 'skip') s.sections.forEach((x, j) => { if (j !== +i && x.role === r) x.role = 'fixed'; }); s.sections[+i].role = r; s.sections[+i].byAi = false; s.status = 'check'; PR.save(); if (k === 'soa') await hubPushHeavy(p); hubRender(); } }
      else if (t.dataset && t.dataset.hubmap && p) { const j = t.dataset.hubmap.indexOf('|'), k = t.dataset.hubmap.slice(0, j), f = t.dataset.hubmap.slice(j + 1), s = p.slots[k]; if (s) { s.fieldMap = s.fieldMap || {}; s.fieldMap[f] = t.value; s.status = 'check'; PR.save(); if (k === 'soa') await hubPushHeavy(p); hubRender(); } }
    } catch (err) { HUB.msg = `${err.message}.`.replace(/\.\.$/, '.'); HUB.busy = false; hubRender(); }
  });
  const dropIn = document.getElementById('tplHubInput');
  if (dropIn) dropIn.addEventListener('change', async () => { const fs = Array.from(dropIn.files); dropIn.value = ''; if (fs.length) await hubHandleFiles(fs); });
}
async function hubBoot() {
  const S = PR.get();
  if (!S.list.length) {
    const old = practiceLoad(), t = TPL.get(), lic = state.settings.licensee, pp = String(state.settings.practicePeople || '').trim();
    if (Object.values(old).some(v => v) || t || lic || pp) {
      const p = PR.blank(old.name || 'My practice'); PRAC_FIELDS.forEach(([k]) => { p.details[k] = old[k] || ''; }); if (old.logo) { p.logo = old.logo; p.logoW = old.logoW || 0; p.logoH = old.logoH || 0; }
      pp.split(/[,;\n]/).map(x => cleanPersonName(x.trim())).filter(Boolean).forEach((n, i) => p.advisers.push({ id: PR.newId(), name: n, title: '', ar: '', phone: '', email: '', isDefault: i === 0 }));
      if (t && t.sections) { const sl = hubLight('soa', t, null, t.fileName || t.name || 'SOA template'); sl.status = 'confirmed'; sl.enabled = t.enabled !== false; sl.notes = ['Carried over from the earlier “Learn a template” setting.']; p.slots.soa = sl; await PIDB.put(hubKey(p, 'soa'), t); }
      if (lic) p.slots.licensee = { fileName: lic.name ? String(lic.name) : 'Licensee rule pack', kind: 'pack', learnedAt: new Date().toISOString(), docClass: 'licensee', pack: lic, summary: licenseePackSummary(lic), sections: [], fields: [], found: { fields: [], advisers: [] }, status: 'confirmed', ai: false, notes: [] };
      S.list.push(p); S.activeId = p.id; PR.save();
    }
  }
  const p = PR.cur(); if (p && p.slots.soa && p.slots.soa.status === 'confirmed' && p.slots.soa.kind === 'docx' && !TPL.active() && p.slots.soa.enabled !== false) await hubPushHeavy(p);
  hubRail();
}
const TPLHUB = { render: hubRender, enter() { hubRefresh(); }, rail: hubRail, flash(k) { hubRefresh(); const el = document.getElementById('hubslot-' + (k || 'soa')); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('hl'); setTimeout(() => el.classList.remove('hl'), 2500); } } };
hubWire(); hubBoot().catch(e => console.warn('Templates hub start-up', e));

/* ---------- Side panel: minimise to icons ---------- */
const RAILMIN = (() => {
  const app = document.getElementById('app'), tg = document.getElementById('railTg'), rail = document.getElementById('rail'); if (!app || !tg || !rail) return {};
  const titles = () => rail.querySelectorAll('.mod').forEach(a => { const t = a.querySelector('.t'); if (t) a.title = (t.firstChild ? t.firstChild.textContent : t.textContent).trim(); });
  const apply = min => { app.classList.toggle('rail-min', !!min); tg.setAttribute('aria-expanded', String(!min)); const l = min ? 'Expand the side panel' : 'Minimise the side panel'; tg.title = l; tg.setAttribute('aria-label', l); const u = tg.querySelector('use'); if (u) u.setAttribute('href', min ? '#i-chr' : '#i-chl'); };
  titles(); apply(!!store.get('apa:railMin'));
  tg.addEventListener('click', () => { const min = !app.classList.contains('rail-min'); apply(min); store.set('apa:railMin', min); });
  const pv = document.getElementById('privacy'); if (pv) new MutationObserver(() => { pv.title = pv.textContent.trim(); }).observe(pv, { childList: true, characterData: true, subtree: true });
  return { apply, titles };
})();
/* ---------- Save feedback ---------- */
const TOAST = (() => {
  let el = null, t1 = 0, t2 = 0;
  const mk = () => { if (!el) { el = document.createElement('div'); el.className = 'apai-toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); } return el; };
  const saved = msg => { const e = mk(); clearTimeout(t1); clearTimeout(t2); e.className = 'apai-toast on'; e.innerHTML = '<span class="spn"></span>Saving'; t1 = setTimeout(() => { e.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-check"/></svg>' + esc(msg || 'Saved'); e.classList.add('ok'); t2 = setTimeout(() => e.classList.remove('on'), 2600); }, 650); };
  return { saved };
})();
