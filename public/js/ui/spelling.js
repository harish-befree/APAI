/* APAI | js/ui/spelling.js
 * Owns: Spelling dictionary (background worker).
 * Boundary: classic script, loaded in a fixed order by js/loader.js. Top-level names
 * are shared with the other files, so this file may use anything from files loaded
 * before it, and nothing from files after it while it is loading.
 */
"use strict";

/* ---------- Spelling dictionary (background worker) ---------- */
const SPELL = { status: 'off', name: null, cache: new Map(), worker: null, seq: 0, waiting: new Map(), dict: null, error: null };
const WORKER_SRC = `let dict=null;
const PRE=['under','over','out','re','non','pre','co','sub','super','un','mis','inter','multi','semi','post','counter','cross','self','anti','de','dis'];
const SUF=[['ies','y'],['es',''],['s',''],['ied','y'],['ed',''],['ed','e'],['ing',''],['ing','e'],['ability','able'],['ably','able'],['able',''],['able','e'],['ible',''],
 ['isations','ise'],['isation','ise'],['izations','ize'],['ization','ize'],['ations','ate'],['ation','ate'],['ness',''],['ments',''],['ment',''],['ers',''],['er',''],['ly',''],['ity',''],['ised',''],['ise',''],['ising',''],['al','']];
const has=w=>dict.check(w)||dict.check(w.toLowerCase());
function stem(w){for(const [a,b] of SUF){if(w.endsWith(a)&&w.length-a.length>=3){const r=w.slice(0,-a.length);if(has(r+b))return true;if(/(.)\\1$/.test(r)&&has(r.slice(0,-1)))return true;}}return false;}
function known(w){w=w.toLowerCase();if(has(w)||stem(w))return true;
 for(const p of PRE)if(w.startsWith(p)&&w.length-p.length>=4){const r=w.slice(p.length).replace(/^-/,'');if(has(r)||stem(r))return true;}
 for(let i=3;i<=w.length-3;i++){const a=w.slice(0,i),b=w.slice(i);if(has(a)&&(has(b)||stem(b)))return true;}
 return false;}
function dl(a,b){const m=a.length,n=b.length,d=[];for(let i=0;i<=m;i++){d[i]=[i];}for(let j=0;j<=n;j++)d[0][j]=j;
 for(let i=1;i<=m;i++)for(let j=1;j<=n;j++){const c=a[i-1]===b[j-1]?0:1;d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+c);
  if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);}return d[m][n];}
function judge(words){const res={};let n=0;
 for(const w of words){if(known(w)){res[w]={bad:false};continue;}
  if(n++>=60){res[w]={bad:false,uncertain:true,sugg:[]};continue;}
  let sg=[];try{sg=dict.suggest(w.toLowerCase(),8);}catch(_){}
  const lim=w.length<=5?1:2,seen=new Set();
  sg=sg.filter(x=>/^[a-z' -]+$/i.test(x)).filter(x=>{const k=x.toLowerCase();if(k===w.toLowerCase()||seen.has(k))return false;seen.add(k);return dl(k,w.toLowerCase())<=lim;}).slice(0,3);
  res[w]=sg.length?{bad:true,sugg:sg}:{bad:false,uncertain:true,sugg:[]};}
 return res;}
self.onmessage=async e=>{const m=e.data;
 if(m.type==='init'){try{for(const u of m.typo){try{importScripts(u);if(self.Typo)break;}catch(_){}}
   if(!self.Typo)throw new Error('spell-check library could not be downloaded');
   for(const d of m.dicts){try{const [a,w]=await Promise.all([d.aff,d.dic].map(u=>fetch(u).then(r=>{if(!r.ok)throw new Error(r.status);return r.text();})));
     dict=new Typo('en',a,w);postMessage({type:'ready',name:d.name});return;}catch(_){}}
   throw new Error('no dictionary could be downloaded');}catch(err){postMessage({type:'error',message:String(err&&err.message||err)});}}
 if(m.type==='check')postMessage({type:'result',id:m.id,res:judge(m.words)});};`;
function spellInit() {
  if (!state.settings.spellOn || SPELL.status === 'loading' || SPELL.status === 'ready') return;
  SPELL.status = 'loading'; SPELL.error = null; render();
  try {
    SPELL.worker = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })));
    SPELL.worker.onmessage = e => {
      const m = e.data;
      if (m.type === 'ready') { SPELL.status = 'ready'; SPELL.name = m.name; runAudit(); }
      else if (m.type === 'error') { SPELL.status = 'error'; SPELL.error = m.message; render(); }
      else if (m.type === 'result') { const cb = SPELL.waiting.get(m.id); SPELL.waiting.delete(m.id); if (cb) cb(m.res); }
    };
    SPELL.worker.onerror = () => { SPELL.status = 'error'; SPELL.error = 'background worker failed to start'; render(); };
    SPELL.worker.postMessage({ type: 'init', typo: TYPO_URLS, dicts: DICTS });
  } catch (err) { SPELL.status = 'error'; SPELL.error = 'background workers are blocked in this browser'; render(); }
}
function spellCheck(words) {
  const need = words.filter(w => !SPELL.cache.has(w));
  if (SPELL.status !== 'ready' || !need.length) return Promise.resolve(false);
  return new Promise(res => {
    const id = ++SPELL.seq;
    SPELL.waiting.set(id, r => { for (const [w, v] of Object.entries(r)) SPELL.cache.set(w, v); res(true); });
    SPELL.worker.postMessage({ type: 'check', id, words: need });
  });
}
const spellCtx = () => SPELL.status === 'ready' ? { spell: w => SPELL.cache.get(w), spellName: SPELL.name } : {};
