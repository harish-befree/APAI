/* APAI | js/shell/practice.js
 * Owns: Practice details and logo.
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ============================== v84: practice details and logo (prefill the SOA cover letter and cover page) ============================== */
const PRAC_KEY = 'apa:practice';
const PRAC_FIELDS = [['name', 'Practice / licensee name', 'e.g. Example Wealth Pty Ltd'], ['abn', 'ABN', 'e.g. 12 345 678 901'], ['afsl', 'AFSL number', 'e.g. 234567'], ['addr1', 'Address line 1', 'e.g. Level 5, 100 Example Street'], ['addr2', 'Address line 2', 'e.g. Sydney NSW 2000'], ['phone', 'Phone', ''], ['email', 'Email', ''], ['web', 'Website', '']];
function practiceLoad() { try { const o = JSON.parse(localStorage.getItem(PRAC_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
function practiceSave(o) { try { localStorage.setItem(PRAC_KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
const PRACUI = (() => {
  const msg = t => { const m = document.getElementById('pracMsg'); if (m) m.textContent = t || ''; };
  function render() {
    const el = document.getElementById('pracBody'); if (!el) return; const o = practiceLoad();
    el.innerHTML = `<p class="note">These details prefill the practice placeholders in the SOA / ROA cover letter and cover page (logo, practice name, ABN, AFSL and address). They are saved only in this browser. Anything left blank stays as a yellow [TBC] for the adviser to complete.</p>
      <div class="pracgrid">${PRAC_FIELDS.map(([k, l, ph]) => `<label>${esc(l)}<input type="text" data-prac="${k}" value="${esc(o[k] || '')}" placeholder="${esc(ph)}"></label>`).join('')}</div>
      <div class="pracLogo"><div class="pracPrev">${o.logo ? `<img src="${o.logo}" alt="Practice logo" style="max-height:70px;max-width:240px">` : '<span class="note">No logo uploaded</span>'}</div>
        <div class="actions"><label class="btn" style="cursor:pointer">Upload logo (PNG or JPG)<input type="file" id="pracFile" accept="image/png,image/jpeg" style="display:none"></label>${o.logo ? '<button class="btn utility" data-pracclear="1">Remove logo</button>' : ''}<span class="live" id="pracMsg" role="status"></span></div></div>`;
  }
  function loadLogo(file) {
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) { msg('Please choose a PNG or JPG image.'); return; }
    if (file.size > 4 * 1024 * 1024) { msg('That image is over 4 MB. Please use a smaller file.'); return; }
    const fr = new FileReader();
    fr.onerror = () => msg('The image could not be read.');
    fr.onload = () => { const im = new Image(); im.onerror = () => msg('The image could not be opened.'); im.onload = () => {
      const maxW = 700, sc = Math.min(1, maxW / im.naturalWidth), w = Math.max(1, Math.round(im.naturalWidth * sc)), h = Math.max(1, Math.round(im.naturalHeight * sc));
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      const png = file.type === 'image/png'; if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); } g.drawImage(im, 0, 0, w, h);
      const o = practiceLoad(); o.logo = c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.92); o.logoW = w; o.logoH = h;
      if (!practiceSave(o)) { msg('The logo could not be saved (browser storage is full).'); return; } render(); msg('Logo saved.'); }; im.src = fr.result; };
    fr.readAsDataURL(file);
  }
  const host = document.getElementById('pracBody');
  if (host) {
    host.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.prac; if (!k) return; const o = practiceLoad(); o[k] = e.target.value.trim(); practiceSave(o); });
    host.addEventListener('change', e => { if (e.target.id === 'pracFile') loadLogo(e.target.files[0]); });
    host.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.pracclear) { const o = practiceLoad(); delete o.logo; delete o.logoW; delete o.logoH; practiceSave(o); render(); } });
  }
  return { render };
})();

/* ---------- Templates hub: practices, advisers and template files in one place ---------- */
