/* APAI | js/theme.js
 * Owns: light / dark theme, applied before the page paints. Loaded in <head>.
 */
// Theme: your saved choice, otherwise your computer's light/dark setting
  (function () { var t = null; try { t = localStorage.getItem('apa:theme'); } catch (e) {}
    if (t !== 'light' && t !== 'dark') t = window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    // Glass is on unless you tick "Reduce visual effects" (Windows "reduce animations" only stops the motion)
    var fx = null; try { fx = localStorage.getItem('apa:fx'); } catch (e) {}
    if (fx === 'low') document.documentElement.setAttribute('data-fx', 'low'); })();
