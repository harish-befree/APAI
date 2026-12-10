/* APAI | js/ui/tbc-highlight.js
 * Owns: [TBC] and assumed values highlighted everywhere.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ============================== v80: [TBC] and assumed values highlighted in yellow everywhere ============================== */
const HLTBC = (() => {
  const RE = /\[TBC[^\]]*\]/g, stage = () => document.querySelector('main.stage') || document.body;
  let busy = false, timer = 0, obs = null;
  function marks(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.includes('[TBC') && n.parentElement && !n.parentElement.closest('mark,textarea,script,style,option,.hlback,.docpage,select') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    const list = []; while (w.nextNode()) list.push(w.currentNode);
    list.forEach(n => { const f = document.createDocumentFragment(); let last = 0, t = n.nodeValue; t.replace(RE, (m, i) => { f.appendChild(document.createTextNode(t.slice(last, i))); const k = document.createElement('mark'); k.className = 'tbc'; k.textContent = m; f.appendChild(k); last = i + m.length; return m; }); f.appendChild(document.createTextNode(t.slice(last))); n.parentNode.replaceChild(f, n); });
  }
  function inputs(root) { root.querySelectorAll('input[type="text"]').forEach(i => i.classList.toggle('hastbc', /\[TBC/.test(i.value))); }
  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function paint(ta) { const b = ta._hl; if (!b) return; b.innerHTML = esc(ta.value).replace(RE, m => `<mark class="tbc">${m}</mark>`) + '\n'; b.scrollTop = ta.scrollTop; }
  function areas(root) {
    root.querySelectorAll('textarea').forEach(ta => {
      if (!ta._hl && !ta.parentElement.classList.contains('hlwrap') && ta.matches('[data-gsec-text]')) {
        const cs0 = getComputedStyle(ta), cs = { color: cs0.color, backgroundColor: cs0.backgroundColor, borderRadius: cs0.borderRadius, font: cs0.font, lineHeight: cs0.lineHeight, letterSpacing: cs0.letterSpacing, paddingTop: cs0.paddingTop, paddingRight: cs0.paddingRight, paddingBottom: cs0.paddingBottom, paddingLeft: cs0.paddingLeft, borderTopWidth: cs0.borderTopWidth, borderLeftWidth: cs0.borderLeftWidth, borderRightWidth: cs0.borderRightWidth, borderBottomWidth: cs0.borderBottomWidth, tabSize: cs0.tabSize }, wrap = document.createElement('div'), back = document.createElement('div');
        wrap.className = 'hlwrap'; back.className = 'hlback'; ta.parentNode.insertBefore(wrap, ta); wrap.appendChild(back); wrap.appendChild(ta);
        ['font', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderLeftWidth', 'borderRightWidth', 'borderBottomWidth', 'borderRadius', 'tabSize'].forEach(k => { back.style[k] = cs[k]; });
        back.style.borderStyle = 'solid'; back.style.borderColor = 'transparent'; 
        ta._hl = back; ta.addEventListener('scroll', () => { back.scrollTop = ta.scrollTop; }); ta.addEventListener('input', () => paint(ta));
      }
      if (ta._hl) { ta._hl.style.height = ta.offsetHeight + 'px'; paint(ta); }
    });
  }
  function run() { if (busy) return; busy = true; if (obs) obs.disconnect(); try { const r = stage(); marks(r); inputs(r); areas(r); } catch (e) { /* cosmetic */ } busy = false; if (obs) obs.observe(stage(), { childList: true, subtree: true, characterData: true }); }
  const later = () => { clearTimeout(timer); timer = setTimeout(run, 80); };
  obs = new MutationObserver(later); obs.observe(stage(), { childList: true, subtree: true, characterData: true });
  document.addEventListener('input', e => { const t = e.target; if (t && t.matches && t.matches('input[type="text"]')) t.classList.toggle('hastbc', /\[TBC/.test(t.value)); }, true);
  setTimeout(run, 300);
  return { run };
})();
