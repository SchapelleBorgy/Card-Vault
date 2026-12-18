{
'use strict';
const API = 'https://api.pokemontcg.io/v2/cards';
const FX_URLS = ['https://api.frankfurter.dev/v1/latest?base=USD&symbols=AUD,EUR', 'https://api.frankfurter.app/latest?from=USD&to=AUD,EUR'];
const DAY = 864e5, STALE = 20 * 3600e3;
const COND = { NM: 1, LP: 0.85, MP: 0.7, HP: 0.5, DMG: 0.35 };
const COND_NAMES = { NM: 'Near Mint', LP: 'Lightly Played', MP: 'Moderately Played', HP: 'Heavily Played', DMG: 'Damaged' };
const GRADES = ['Raw', 'PSA 10', 'PSA 9', 'PSA 8', 'BGS 10', 'BGS 9.5', 'CGC 10', 'CGC 9.5', 'CGC 9', 'TAG 10', 'Other graded'];
const VARIANT_NAMES = { normal: 'Normal', holofoil: 'Holo', reverseHolofoil: 'Reverse holo', '1stEditionHolofoil': '1st Ed holo', '1stEditionNormal': '1st Ed', unlimitedHolofoil: 'Unlimited holo', unlimited: 'Unlimited', '1stEdition': '1st Ed' };

const TYPE = { Fire: '#f0592a', Water: '#2f8fe6', Grass: '#3fae49', Lightning: '#f5c400', Psychic: '#b05bd6', Fighting: '#c2672e', Darkness: '#3b4a5a', Metal: '#8d9aa6', Dragon: '#c9a227', Fairy: '#ec6fae', Colorless: '#b9b2a2' };
const tcol = c => TYPE[c?.types?.[0]] || (c?.supertype === 'Trainer' ? '#7a8b99' : c?.supertype === 'Energy' ? '#f5c400' : TYPE.Colorless);
const tname = c => c?.types?.[0] || c?.supertype || '';
const $ = s => document.querySelector(s);
// Card pictures: pokemontcg.io first, then the other size, then TCGdex, then a drawn placeholder.
const cimg = (c, opts = {}) => `<img${opts.lazy === false ? '' : ' loading="lazy"'} referrerpolicy="no-referrer" decoding="async" src="${esc(httpsUrl(opts.large ? (c.imgL || c.img) : (c.img || c.imgL)) || placeholder(c.name))}" alt="${esc(opts.alt ?? c.name ?? '')}" data-cid="${esc(c.id || '')}" data-name="${esc(c.name || '')}" data-num="${esc(c.number || '')}" data-step="0">`;
function placeholder(name) {
  const t = String(name || 'Card').replace(/[<>&"']/g, '').slice(0, 22);
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 63 88"><rect width="63" height="88" rx="4" fill="#2a75bb"/><rect x="3" y="3" width="57" height="82" rx="3" fill="none" stroke="#ffcb05" stroke-width="2"/><circle cx="31.5" cy="38" r="12" fill="#fff" stroke="#1b1b1b" stroke-width="2"/><path d="M19.5 38a12 12 0 0 1 24 0z" fill="#e3350d" stroke="#1b1b1b" stroke-width="2"/><circle cx="31.5" cy="38" r="3.5" fill="#fff" stroke="#1b1b1b" stroke-width="2"/><text x="31.5" y="66" font-family="sans-serif" font-size="5" font-weight="700" fill="#fff" text-anchor="middle">${t}</text><text x="31.5" y="74" font-family="sans-serif" font-size="3.6" fill="#ffcb05" text-anchor="middle">picture unavailable</text></svg>`);
}
const tcgdexMemo = {};
async function tcgdexImage(cid, name, num) {
  const k = name + '|' + num;
  if (!(k in tcgdexMemo)) tcgdexMemo[k] = (async () => {
    try {
      const r = await fetch('https://api.tcgdex.net/v2/en/cards?' + new URLSearchParams({ name: 'eq:' + name, localId: 'eq:' + num }));
      if (!r.ok) return null;
      const list = await r.json();
      const hit = (Array.isArray(list) ? list : []).filter(x => x.image);
      const best = hit.find(x => x.id === cid) || hit.find(x => cid && x.id.replace(/\./g, 'pt').replace(/(\D)0+(\d)/, '$1$2') === cid) || hit[0];
      return best ? best.image + '/high.webp' : null;
    } catch { return null; }
  })();
  return tcgdexMemo[k];
}
document.addEventListener('error', async e => {
  const im = e.target;
  if (!(im instanceof HTMLImageElement) || !im.dataset.step) return;
  const step = +im.dataset.step, d = im.dataset, c = S.cache[d.cid]?.c;
  im.dataset.step = step + 1;
  if (step === 0 && c) {
    const alt = im.src === c.img ? c.imgL : c.img;
    if (httpsUrl(alt) && alt !== im.src) { im.src = alt; return; }
    im.dataset.step = 2;
  }
  if (step <= 1 && d.name && d.num) {
    im.dataset.step = 2;
    const u = await tcgdexImage(d.cid, d.name, d.num);
    if (httpsUrl(u)) { im.src = u; return; }
  }
  im.dataset.step = 9;
  im.src = placeholder(d.name);
}, true);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const aud = n => n == null || isNaN(n) ? '–' : n.toLocaleString('en-AU', { style: 'currency', currency: 'AUD' });
const num = v => { const n = parseFloat(v); return isNaN(n) ? null : n; };
const median = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const ago = t => { if (!t) return 'never'; const d = Math.round((Date.now() - t) / DAY); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const httpsUrl = u => typeof u === 'string' && u.startsWith('https://') ? u : '';

function load(k, d) { try { const v = localStorage.getItem('cv.' + k); return v ? JSON.parse(v) : d; } catch { return d; } }
function save(k, v) { try { localStorage.setItem('cv.' + k, JSON.stringify(v)); } catch (e) { console.warn('save failed', e); } }

const S = {
  settings: Object.assign({ method: 'ebay-first', key: '', importPct: 0 }, load('settings', {})),
  coll: load('collection', []),
  cache: load('cards', {}),
  fx: load('fx', null),
  ebay: null,
  results: [], page: 1, lastQ: null, range: load('range', 3), hist: null,
  lhist: load('hist', {}), phist: load('phist', {}), ihist: load('ihist', {}),
  binders: load('binders', []), binder: '',
};

/* ---------- data sources ---------- */
async function api(params) {
  const u = API + '?' + new URLSearchParams(params);
  const h = S.settings.key ? { 'X-Api-Key': S.settings.key } : {};
  const r = await fetch(u, { headers: h });
  if (!r.ok) throw new Error('Card API answered ' + r.status + (r.status === 429 ? ' (daily limit reached, add a free API key in Settings)' : ''));
  return r.json();
}

async function loadFx(force) {
  if (!force && S.fx && Date.now() - S.fx.fetchedAt < 12 * 3600e3) return S.fx;
  for (const u of FX_URLS) {
    try {
      const r = await fetch(u); if (!r.ok) continue;
      const j = await r.json();
      if (!j.rates || !j.rates.AUD || !j.rates.EUR) continue;
      S.fx = { usd: j.rates.AUD, eur: j.rates.AUD / j.rates.EUR, date: j.date, fetchedAt: Date.now() };
      save('fx', S.fx); return S.fx;
    } catch (e) { console.warn('fx', u, e); }
  }
  // Backup: the exchange rate saved by our daily job.
  try {
    const j = await (await fetch(HBASE + 'fx.json')).json(), a = (j.aud || []).filter(Boolean);
    if (a.length) { const usd = a[a.length - 1] / 1e4; S.fx = { usd, eur: usd * 1.08, date: 'daily job rate', fetchedAt: Date.now() }; save('fx', S.fx); return S.fx; }
  } catch { /* fall through */ }
  if (!S.fx) S.fx = { usd: 1.55, eur: 1.68, date: 'fallback estimate', fetchedAt: 0 };
  return S.fx;
}

async function loadHistory() {
  try { const r = await fetch('data/history.json', { cache: 'no-cache' }); if (r.ok) S.hist = await r.json(); } catch { /* optional */ }
}
function localDay() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
// Remember today's AUD price for a card in this browser, once a day, so graphs fill in even without the GitHub job.
function recordLocal(c) {
  if (!c?.tcg?.prices || !S.fx || !S.fx.fetchedAt) return;
  const day = localDay(), h = (S.lhist[c.id] ||= {});
  for (const [v, p] of Object.entries(c.tcg.prices)) { const usd = p.market ?? p.mid; if (usd != null) (h[v] ||= {})[day] = +(usd * S.fx.usd).toFixed(2); }
  const t = c.cm?.prices?.trendPrice; if (t != null) (h.cm ||= {})[day] = +(t * S.fx.eur).toFixed(2);
  for (const k of Object.keys(h)) { const ks = Object.keys(h[k]).sort(); for (const old of ks.slice(0, Math.max(0, ks.length - 400))) delete h[k][old]; }
  save('hist', S.lhist);
}
// Full price history for every card lives on the repo's `history` branch (built daily by GitHub Actions).
const HBASE = (() => {
  const m = location.hostname.match(/^([\w-]+)\.github\.io$/), repo = location.pathname.split('/')[1];
  return `https://raw.githubusercontent.com/${m && repo ? m[1] + '/' + repo : 'SchapelleBorgy/Card-Vault'}/history/h/`;
})();
const setIdOf = id => id.slice(0, id.lastIndexOf('-'));
S.sets = {}; S.fxh = null;
const loading = {};
function ensureSets(ids, then) {
  const need = [...new Set(ids)].filter(sid => sid && !(sid in S.sets) && !loading[sid]);
  if (!need.length && S.fxh) return;
  const jobs = need.map(sid => (loading[sid] = fetch(HBASE + 'sets/' + encodeURIComponent(sid) + '.json').then(r => r.ok ? r.json() : null).catch(() => null).then(j => { S.sets[sid] = j; })));
  if (!S.fxh && !loading.fx) jobs.push(loading.fx = fetch(HBASE + 'fx.json').then(r => r.ok ? r.json() : null).catch(() => null).then(j => { S.fxh = j || { start: null, aud: [] }; }));
  if (jobs.length) Promise.all(jobs).then(then);
}
// Promise form: resolves once the price history for these sets (and exchange rates) has loaded.
function setsReady(sids) {
  ensureSets(sids, () => {});
  return Promise.all([...new Set(sids)].map(sid => loading[sid]).concat(loading.fx || []).filter(Boolean));
}
function bigSeries(id, key) {
  const st = S.sets[setIdOf(id)], arr = st?.c?.[id]?.[key];
  if (!arr || !S.fxh) return [];
  const out = [], t0 = Date.parse(st.start), f0 = S.fxh.start ? Date.parse(S.fxh.start) : null;
  for (let k = 0; k < arr.length; k++) {
    if (arr[k] == null) continue;
    const t = t0 + k * DAY, fi = f0 != null ? Math.round((t - f0) / DAY) : -1;
    const rate = (S.fxh.aud[Math.min(Math.max(fi, 0), S.fxh.aud.length - 1)] || 0) / 1e4 || S.fx?.usd || 1.55;
    out.push([new Date(t).toISOString().slice(0, 10), +(arr[k] / 100 * rate).toFixed(2)]);
  }
  return out;
}
function series(id, key) {
  const m = new Map(bigSeries(id, key));
  for (const [d, v] of S.hist?.cards?.[id]?.[key] || []) if (!m.has(d)) m.set(d, v);
  for (const [d, v] of Object.entries(S.lhist[id]?.[key] || {})) if (!m.has(d)) m.set(d, v);
  return [...m].map(([d, v]) => [new Date(d + 'T12:00:00'), v]).sort((a, b) => a[0] - b[0]);
}
const RANGES = [[1, '1M'], [3, '3M'], [6, '6M'], [12, '12M']];
function rangeBtns() { return `<div class="ranges" role="group" aria-label="Time range">${RANGES.map(([m, l]) => `<button type="button" class="rng${m === S.range ? ' on' : ''}" data-range="${m}" aria-pressed="${m === S.range}">${l}</button>`).join('')}</div>`; }
function inRange(pts) { const from = new Date(); from.setMonth(from.getMonth() - S.range); return pts.filter(p => p[0] >= from); }
function changeLine(pts) {
  if (pts.length < 2) return '';
  const a = pts[0][1], b = pts[pts.length - 1][1], d = b - a, pc = a ? d / a * 100 : 0;
  return `<span class="${d >= 0 ? 'good' : 'bad'} chg">${d >= 0 ? '▲' : '▼'} ${aud(Math.abs(d))} (${Math.abs(pc).toFixed(1)}%)</span> <span class="muted small">over ${S.range === 12 ? '12 months' : S.range + (S.range === 1 ? ' month' : ' months')}</span>`;
}
// Stock-style line chart, drawn at the element's real width, with a hover crosshair.
function drawChart(el, pts) {
  el._pts = pts;
  const W = el.clientWidth || 600, H = 200, L = 50, R = 12, T = 12, B = 26;
  if (pts.length < 2) {
    el.innerHTML = `<div class="nochart">${pts.length ? `One price so far: ${aud(pts[0][1])} on ${pts[0][0].toLocaleDateString('en-AU')}.` : 'No price history yet.'} The graph fills in a little more each day.</div>`;
    return;
  }
  const xs = pts.map(p => +p[0]), ys = pts.map(p => p[1]);
  let lo = Math.min(...ys), hi = Math.max(...ys); if (hi === lo) { hi += 1; lo = Math.max(0, lo - 1); }
  const pad = (hi - lo) * 0.12; lo = Math.max(0, lo - pad); hi += pad;
  const x0 = xs[0], x1 = xs[xs.length - 1];
  const X = t => L + (t - x0) / (x1 - x0 || 1) * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + X(+p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join('');
  const ticks = [lo, (lo + hi) / 2, hi];
  const fmt = d => d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  const up = ys[ys.length - 1] >= ys[0];
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Price from ${aud(ys[0])} to ${aud(ys[ys.length - 1])}">
    ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" class="ax">${esc(v >= 1000 ? '$' + (v / 1000).toFixed(v >= 1e4 ? 0 : 1) + 'k' : v >= 10 ? '$' + Math.round(v) : '$' + v.toFixed(2))}</text>`).join('')}
    <path d="${line}L${X(x1)},${H - B}L${X(x0)},${H - B}Z" class="area ${up ? 'up' : 'down'}"/>
    <path d="${line}" class="ln ${up ? 'up' : 'down'}"/>
    <circle cx="${X(x1)}" cy="${Y(ys[ys.length - 1])}" r="4.5" class="dot ${up ? 'up' : 'down'}"/>
    <text x="${L}" y="${H - 6}" class="ax">${esc(fmt(pts[0][0]))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end" class="ax">${esc(fmt(pts[pts.length - 1][0]))}</text>
    <line class="xh" y1="${T}" y2="${H - B}" x1="-10" x2="-10"/><circle class="hd" r="5" cx="-10" cy="-10"/>
  </svg><div class="tip" hidden></div>`;
  const svg = el.querySelector('svg'), xh = el.querySelector('.xh'), hd = el.querySelector('.hd'), tip = el.querySelector('.tip');
  const move = e => {
    const r = svg.getBoundingClientRect(), mx = e.clientX - r.left;
    let best = 0; for (let i = 1; i < pts.length; i++) if (Math.abs(X(+pts[i][0]) - mx) < Math.abs(X(+pts[best][0]) - mx)) best = i;
    const p = pts[best], px = X(+p[0]), py = Y(p[1]);
    xh.setAttribute('x1', px); xh.setAttribute('x2', px); hd.setAttribute('cx', px); hd.setAttribute('cy', py);
    tip.hidden = false; tip.textContent = `${p[0].toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}  ${aud(p[1])}`;
    tip.style.left = Math.min(Math.max(px - 70, 0), W - 150) + 'px'; tip.style.top = Math.max(py - 44, 0) + 'px';
  };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', () => { tip.hidden = true; xh.setAttribute('x1', -10); xh.setAttribute('x2', -10); hd.setAttribute('cx', -10); });
}
const chartRO = new ResizeObserver(es => { for (const e of es) if (e.target._pts) drawChart(e.target, e.target._pts); });

async function loadEbayFeed() {
  try { const r = await fetch('data/ebay-au.json', { cache: 'no-cache' }); if (r.ok) S.ebay = await r.json(); } catch { /* optional */ }
}

function cacheCards(cards) {
  const now = Date.now();
  for (const c of cards) S.cache[c.id] = { c: slim(c), t: now };
  save('cards', S.cache);
}
function slim(c) {
  return { id: c.id, name: c.name, number: c.number, rarity: c.rarity, supertype: c.supertype, types: c.types || [],
    set: { id: c.set?.id, name: c.set?.name, series: c.set?.series, total: c.set?.printedTotal, date: c.set?.releaseDate },
    img: c.images?.small, imgL: c.images?.large, tcg: c.tcgplayer || null, cm: c.cardmarket || null };
}

/* ---------- extra cards (TCGplayer-only: promos, newest releases) ---------- */
const XSUB = { 'Normal': 'normal', 'Holofoil': 'holofoil', 'Reverse Holofoil': 'reverseHolofoil', '1st Edition Holofoil': '1stEditionHolofoil', '1st Edition': '1stEditionNormal', 'Unlimited': 'unlimited', 'Unlimited Holofoil': 'unlimitedHolofoil' };
let extrasP = null;
function loadExtras() {
  return extrasP ||= fetch(HBASE + 'extra.json').then(r => r.ok ? r.json() : { cards: [] }).catch(() => ({ cards: [] })).then(j => j.cards || []);
}
// Extra cards that are really a card we already have: the same card under a
// slightly different set name, or a straight reprint (Prize Pack, deck
// exclusives) that looks the same in search. Variants in brackets stay.
let xUniqP = null;
function uniqueExtras() {
  return xUniqP ||= Promise.all([loadIndex(), loadExtras()]).then(([idx, xs]) => {
    const nb = n => String(n).split('/')[0].replace(/^0+(?=\w)/, '').toLowerCase();
    const ns = t => t.toLowerCase().replace(/^(sv|swsh|sm|xy|me|bw|hgss|dp|pl|ex|pop)\s*\d*\s*[:-]\s*/, '')
      .replace(/\b(promos?|collection|cards?|black star|the|and)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).join(' ');
    const main = new Map();
    for (const r of idx) { const k = r.name.toLowerCase() + '|' + nb(r.number); if (!main.has(k)) main.set(k, new Set()); main.get(k).add(ns(r.set)); }
    const REPRINT = /^(prize pack series cards|deck exclusives)$/i;
    return xs.filter(x => {
      const sets = main.get(x.name.toLowerCase() + '|' + nb(x.number));
      if (!sets) return true;
      return !(sets.has(ns(x.set)) || REPRINT.test(x.set));
    });
  });
}
function extraToCard(x) {
  const prices = {};
  for (const [k, v] of Object.entries(x.prices || {})) prices[XSUB[k] || k] = { market: v };
  return { id: x.id, name: x.name, number: x.number, rarity: x.rarity, supertype: '', types: [],
    set: { id: x.setId, name: x.set, total: x.total, date: (x.date || '').replace(/-/g, '/') },
    img: httpsUrl(x.img), imgL: httpsUrl(x.img) ? x.img.replace(/_\d+w\.jpg$/, '_400w.jpg') : '', tcg: { url: httpsUrl(x.url), updatedAt: '', prices }, cm: null };
}
// Load cards by id from whichever source has them.
async function fetchCardsById(ids) {
  const xs = ids.filter(id => id.startsWith('tcgp-')), main = ids.filter(id => !id.startsWith('tcgp-'));
  if (xs.length) {
    const all = await loadExtras(), want = new Set(xs), now = Date.now();
    for (const x of all) if (want.has(x.id)) S.cache[x.id] = { c: extraToCard(x), t: now };
    save('cards', S.cache);
    xs.forEach(id => S.cache[id] && recordLocal(S.cache[id].c));
  }
  if (!main.length) return;
  // 1. Our own daily TCGplayer prices (GitHub history branch): always available, no rate limits.
  const [idx] = await Promise.all([loadIndex(), setsReady(main.map(setIdOf))]);
  const byId = new Map(idx.map(x => [x.id, x])), now = Date.now();
  for (const id of main) {
    const x = byId.get(id); if (!x) continue;
    const st = S.sets[setIdOf(id)], h = st?.c?.[id], prices = {};
    let day = '';
    for (const [v, arr] of Object.entries(h || {})) {
      for (let k = arr.length - 1; k >= 0; k--) if (arr[k] != null) { prices[v] = { market: arr[k] / 100 }; if (!day) day = new Date(Date.parse(st.start) + k * DAY).toISOString().slice(0, 10); break; }
    }
    const prev = S.cache[id]?.c;
    const c = { ...stubCard(x), ...(prev && prev.cm ? { cm: prev.cm, imgL: prev.imgL } : {}) };
    c.tcg = { url: `https://prices.pokemontcg.io/tcgplayer/${id}`, updatedAt: day.replace(/-/g, '/'), prices };
    S.cache[id] = { c, t: now };
    recordLocal(c);
  }
  save('cards', S.cache);
  // 2. The card API adds Cardmarket prices and big images when it answers; it's optional.
  try {
    for (let i = 0; i < main.length; i += 40) {
      const chunk = main.slice(i, i + 40);
      const j = await Promise.race([api({ q: chunk.map(id => `id:"${id}"`).join(' OR '), pageSize: 250 }), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 8000))]);
      for (const c of j.data || []) {
        const ours = S.cache[c.id]?.c, slimmed = slim(c);
        // Keep our TCGplayer prices when the API has none.
        if (ours?.tcg?.prices && Object.keys(ours.tcg.prices).length && !Object.keys(slimmed.tcg?.prices || {}).length) slimmed.tcg = ours.tcg;
        S.cache[c.id] = { c: slimmed, t: now };
      }
      save('cards', S.cache);
    }
  } catch (e) { console.warn('Card API unavailable, using stored prices', e.message); }
}
function matchExtras(all, text, set, limit = 60) {
  let t = text.replace(/["\\]/g, '').trim().toLowerCase(), num = null;
  const nm = t.match(/(?:^|\s)#?([a-z]{0,4}\d+[a-z]?)(?:\/\s*[a-z]{0,4}\d+)?\s*$/);
  if (nm && t.replace(nm[0], '').trim()) { num = nm[1].replace(/^0+(?=\w)/, ''); t = t.replace(nm[0], '').trim(); }
  const words = t.split(/\s+/).filter(Boolean), st = set.trim().toLowerCase();
  return all.filter(x => words.every(w => x.name.toLowerCase().includes(w))
    && (!num || String(x.number).replace(/^0+(?=\w)/, '').toLowerCase() === num)
    && (!st || x.set.toLowerCase().includes(st))).sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, limit);
}

async function refreshCollection(force, list = S.coll) {
  const ids = [...new Set(list.map(i => i.cardId))].filter(id => force || !S.cache[id] || Date.now() - S.cache[id].t > STALE);
  if (!ids.length) return 0;
  status(`Updating prices for ${ids.length} card${ids.length > 1 ? 's' : ''}…`);
  await fetchCardsById(ids);
  save('lastRefresh', Date.now());
  return ids.length;
}

/* ---------- pricing ---------- */
function variantsOf(c) { return c?.tcg?.prices ? Object.keys(c.tcg.prices) : []; }
function defaultVariant(c) {
  const v = variantsOf(c);
  return ['holofoil', 'normal', '1stEditionHolofoil', 'unlimitedHolofoil', 'reverseHolofoil'].find(x => v.includes(x)) || v[0] || 'normal';
}
function tcgUsd(c, variant) { const p = c?.tcg?.prices?.[variant] || c?.tcg?.prices?.[defaultVariant(c)]; return p ? (p.market ?? p.mid ?? null) : null; }
function cmEur(c, variant) { const p = c?.cm?.prices; if (!p) return null; return variant === 'reverseHolofoil' ? (p.reverseHoloTrend ?? p.trendPrice ?? null) : (p.trendPrice ?? p.averageSellPrice ?? null); }
function ebayFeedFor(item) {
  const it = S.ebay?.items || {};
  if (item.grade && item.grade !== 'Raw') { const f = it[item.cardId + '|' + item.grade]; return f ? { ...f, scale: 1 } : null; }
  // Raw: use listings in the same condition when there are enough, otherwise all raw listings scaled for condition.
  const cond = item.cond || 'NM', look = cond === 'DMG' ? 'HP' : cond;
  const exact = it[`${item.cardId}|Raw|${look}`];
  if (exact) return { ...exact, cond: look, scale: cond === 'DMG' ? COND.DMG / COND.HP : 1 };
  const any = it[`${item.cardId}|Raw`];
  return any ? { ...any, cond: null, scale: COND[cond] ?? 1 } : null;
}

function priceItem(item) {
  const c = S.cache[item.cardId]?.c;
  const fx = S.fx || { usd: 1.55, eur: 1.68 };
  const raw = !item.grade || item.grade === 'Raw';
  const cm0 = raw ? (COND[item.cond] ?? 1) : 1;
  const m = cm0 * (1 + (num(S.settings.importPct) || 0) / 100);
  const u = tcgUsd(c, item.variant), e = cmEur(c, item.variant);
  const feed = ebayFeedFor(item);
  const src = {
    tcg: u != null ? u * fx.usd * m : null,
    cm: e != null ? e * fx.eur * m : null,
    ebay: num(item.ebay) ?? (feed && feed.kind === 'sold' ? feed.median * feed.scale : null),
    ebayAsk: feed && feed.kind === 'asking' ? feed.median * feed.scale : null,
    collectr: num(item.collectr),
  };
  // TCGplayer and Cardmarket prices are for raw cards, so they don't count toward a graded card's value.
  const pool = raw ? { tcg: src.tcg, cm: src.cm, ebay: src.ebay, collectr: src.collectr } : { ebay: src.ebay, collectr: src.collectr };
  const rest = (skip) => median(Object.entries(pool).filter(([k]) => k !== skip).map(([, v]) => v));
  let est;
  switch (S.settings.method) {
    case 'median': est = median(Object.values(pool)); break;
    case 'tcgplayer': est = pool.tcg ?? rest('tcg'); break;
    case 'collectr': est = pool.collectr ?? rest('collectr'); break;
    default: est = pool.ebay ?? rest('ebay');
  }
  if (est == null && !raw) est = src.ebayAsk ?? null;
  return { est, src, raw, feed, card: c };
}

/* ---------- search ---------- */
function buildQuery(text, set) {
  const parts = [];
  let t = text.replace(/["\\]/g, '').trim();
  const nm = t.match(/(?:^|\s)#?([A-Za-z]{0,4}\d+[a-z]?)(?:\/\s*[A-Za-z]{0,4}\d+)?\s*$/);
  if (nm && t.replace(nm[0], '').trim()) { parts.push(`number:"${nm[1]}"`); t = t.replace(nm[0], '').trim(); }
  // Match the words anywhere in the name, so "Charizard" also finds Mega Charizard X ex, Dark Charizard,
  // Lance's Charizard, Radiant Charizard and so on.
  if (t) parts.push(...t.split(/\s+/).filter(Boolean).map(w => `name:"*${w}*"`));
  const st = set.replace(/["\\]/g, '').trim();
  if (st) parts.push(`set.name:"*${st}*"`);
  return parts.join(' ');
}

// Search runs on a local index of every card (fast, and works even when the card API is slow),
// then loads prices for just the cards on screen.
let indexP = null;
function loadIndex() {
  return indexP ||= fetch('data/index.json').then(r => r.ok ? r.json() : []).catch(() => []).then(rows => rows.map(r => ({
    id: r[0], name: r[1], number: r[2], setId: r[3], set: r[4], total: r[5], date: (r[6] || '').replace(/\//g, '-'), img: r[7], rarity: r[8] || '', type: r[9] || '' })));
}
function stubCard(x) {
  return { id: x.id, name: x.name, number: x.number, rarity: x.rarity || '', supertype: TYPE[x.type] ? 'Pokémon' : x.type || '', types: TYPE[x.type] ? [x.type] : [],
    set: { id: x.setId, name: x.set, total: x.total, date: x.date }, img: httpsUrl(x.img), imgL: httpsUrl(x.img).replace(/\.png$/, '_hires.png'), tcg: null, cm: null };
}
async function search(page = 1, preset = null) {
  const text = $('#q').value, set = $('#qset').value;
  if (!preset && !text.trim() && !set.trim()) return;
  if (page === 1 && !preset) $('#scanmsg').hidden = true;
  const box = $('#results');
  if (page === 1) {
    box.innerHTML = ''; S.results = [];
    $('#smore').innerHTML = '<span class="muted">Searching…</span>';
    const run = S.searchRun = (S.searchRun || 0) + 1;
    const [idx, xs] = await Promise.all([loadIndex(), uniqueExtras()]);
    if (run !== S.searchRun) return;
    // Whole-word matches first ("Mew" before "Mewtwo"), then newest first.
    const ws = text.toLowerCase().replace(/[^\w\s'-]/g, ' ').split(/\s+/).filter(w => w && !/\d/.test(w)).map(w => new RegExp('(^|[^a-z])' + w.replace(/[^a-z0-9]/g, '') + '([^a-z]|$)', 'i'));
    const score = x => ws.every(r => r.test(x.name)) ? 0 : 1;
    const seen = new Set();
    if (preset) S.hits = preset; else S.hits = [...matchExtras(idx, text, set, 5000), ...matchExtras(xs, text, set, 5000)].filter(x => !seen.has(x.id) && seen.add(x.id))
      .sort((a, b) => score(a) - score(b) || (b.date || '').localeCompare(a.date || '') || String(a.number).localeCompare(String(b.number), undefined, { numeric: true }));
  }
  if (page > 1 && S.loadingMore) return;
  const run = S.searchRun;
  S.page = page; S.loadingMore = page > 1;
  const pageHits = (S.hits || []).slice((page - 1) * 36, page * 36);
  const now = Date.now();
  const need = pageHits.filter(x => !S.cache[x.id] || now - S.cache[x.id].t > STALE).map(x => x.id);
  let err = null;
  try { if (need.length) await fetchCardsById(need); } catch (e) { err = e; }
  if (pageHits.some(x => !Object.keys(S.cache[x.id]?.c?.tcg?.prices || {}).length) && !err) err = null;
  // Anything the price source didn't return still shows, just without prices.
  S.loadingMore = false;
  if (run !== S.searchRun) return;   // a newer search started while this one loaded
  for (const x of pageHits) if (!S.cache[x.id]) S.cache[x.id] = { c: x.id.startsWith('tcgp-') ? extraToCard(x) : stubCard(x), t: 0 };
  S.results = [...new Set([...S.results, ...pageHits.map(x => x.id)])];
  if (page === 1) S.sel = S.results[0] || null;
  renderResults();
  const total = (S.hits || []).length, more = total > page * 36;
  $('#smore').innerHTML = !total ? '<span class="muted">No cards found. Try fewer words, or leave out the set.</span>'
    : `${err ? `<span class="bad small">Prices couldn't load right now (${esc(err.message)}). </span>` : ''}${more ? `<button class="ghost" id="more" type="button">Show more (${total - page * 36} left)</button>` : `<span class="muted small">${total} cards</span>`}`;
}

function renderDetail() {
  const box = $('#detail');
  const c = S.sel && S.cache[S.sel]?.c;
  if (!c) { box.hidden = true; box.innerHTML = ''; return; }
  const fx = S.fx || { usd: 1.55, eur: 1.68 };
  const mine = S.coll.filter(i => i.cardId === c.id);
  const n = mine.reduce((a, i) => a + (+i.qty || 1), 0);
  const kinds = [...new Set(mine.map(i => i.grade && i.grade !== 'Raw' ? i.grade : (COND_NAMES[i.cond] || 'Near Mint')))];
  const val = mine.reduce((a, i) => a + (priceItem(i).est ?? 0) * (+i.qty || 1), 0);
  const tp = c.tcg?.prices || {}, cm = c.cm?.prices;
  const feeds = S.ebay?.items ? Object.entries(S.ebay.items).filter(([k]) => k.startsWith(c.id + '|')) : [];
  const rows = [
    ...Object.entries(tp).map(([k, v]) => [`TCGplayer ${VARIANT_NAMES[k] || k}`, v.market != null ? v.market * fx.usd : null, v.market != null ? `US$${v.market}` : '']),
    ...(cm ? [['Cardmarket trend', cm.trendPrice != null ? cm.trendPrice * fx.eur : null, cm.trendPrice != null ? `€${cm.trendPrice}` : ''],
             ['Cardmarket 30-day average', cm.avg30 != null ? cm.avg30 * fx.eur : null, '']] : []),
    ...feeds.map(([k, f]) => [`eBay AU ${f.kind === 'sold' ? 'sold' : 'asking'} (${k.split('|')[1]})`, f.median, `${f.count} listings`]),
  ];
  const main = tcgUsd(c, defaultVariant(c));
  box.hidden = false;
  box.style.setProperty('--t', tcol(c));
  box.innerHTML = `
    ${cimg(c, { large: true, lazy: false })}
    <div class="dinfo">
      <div class="${n ? 'own yes' : 'own no'}">${n
        ? `In your collection: ${n} ${n > 1 ? 'copies' : 'copy'} (${esc(kinds.join(', '))}), worth about ${aud(val)}`
        : 'Not in your collection yet'}</div>
      <h2>${esc(c.name)}</h2>
      <div class="muted">${esc(c.set.name)} · ${esc(c.number)}${c.set.total ? '/' + esc(c.set.total) : ''}${c.rarity ? ' · ' + esc(c.rarity) : ''}</div>
      <div class="big">${main != null ? aud(main * fx.usd) : '<span class="muted small">No TCGplayer price</span>'}<span class="muted small"> TCGplayer market, AUD</span></div>
      ${rows.length ? `<table class="ptable"><tbody>${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${aud(r[1])} <span class="muted">${esc(r[2])}</span></td></tr>`).join('')}</tbody></table>` : ''}
      <div class="links">
        <a href="${esc(ebayUrl(c, 'Raw'))}" target="_blank" rel="noopener">eBay AU sold listings</a>
        ${httpsUrl(c.tcg?.url) ? `<a href="${esc(c.tcg.url)}" target="_blank" rel="noopener">TCGplayer</a>` : ''}
        ${httpsUrl(c.cm?.url) ? `<a href="${esc(c.cm.url)}" target="_blank" rel="noopener">Cardmarket</a>` : ''}
      </div>
      <button class="primary" type="button" data-add="${esc(c.id)}">${n ? 'Add another copy' : 'Add to collection'}</button>
    </div>
    <div class="trend">
      <div class="thd"><h3>Price trend</h3>${rangeBtns()}</div>
      <div class="muted small">TCGplayer ${esc(VARIANT_NAMES[defaultVariant(c)] || defaultVariant(c))} market price in AUD${cm ? ` · Cardmarket averages: 30 days ${aud(cm.avg30 != null ? cm.avg30 * fx.eur : null)}, 7 days ${aud(cm.avg7 != null ? cm.avg7 * fx.eur : null)}, 1 day ${aud(cm.avg1 != null ? cm.avg1 * fx.eur : null)}` : ''}</div>
      <div id="dchg"></div>
      <div class="chart" id="dchart"></div>
    </div>`;
  recordLocal(c);
  ensureSets([setIdOf(c.id)], () => { if (S.sel === c.id) renderDetail(); });
  const pts = inRange(series(c.id, defaultVariant(c)));
  $('#dchg').innerHTML = changeLine(pts);
  const ch = $('#dchart'); drawChart(ch, pts); chartRO.observe(ch);
}

function renderResults() {
  renderDetail();
  const fx = S.fx || { usd: 1.55 };
  $('#results').innerHTML = S.results.map(id => {
    const c = S.cache[id]?.c; if (!c) return '';
    const u = tcgUsd(c, defaultVariant(c));
    const owned = S.coll.filter(i => i.cardId === id).reduce((a, i) => a + (+i.qty || 1), 0);
    return `<article class="tile${id === S.sel ? ' sel' : ''}" style="--t:${tcol(c)}" data-pick="${esc(id)}" tabindex="0" aria-label="Show ${esc(c.name)} details">
      <div class="thead"><span class="nm">${esc(c.name)}</span>${tname(c) ? `<span class="energy" title="${esc(tname(c))}">${esc(tname(c))}</span>` : ''}</div>
      ${cimg(c)}
      <div class="muted small">${esc(c.set.name)} · ${esc(c.number)}${c.set.total ? '/' + esc(c.set.total) : ''}${c.rarity ? ' · ' + esc(c.rarity) : ''}</div>
      <div class="px">${u != null ? aud(u * fx.usd) : '<span class="muted small">No TCGplayer price</span>'}</div>
      <div class="small ${owned ? 'good' : 'muted'}">${owned ? '✔ In your collection (' + owned + ')' : 'Not in your collection'}</div>
      <button class="add" type="button" data-add="${esc(id)}">Add to collection</button>
    </article>`;
  }).join('');
}

/* ---------- daily change ---------- */
const pricesReady = () => !!(load('lastRefresh', 0) && S.fx?.fetchedAt);
// Change in one copy's value since the last earlier day we know about.
function dayDelta(i, est) {
  if (est == null) return null;
  const today = localDay();
  const h = S.ihist[i.id] || {};
  const prev = Object.keys(h).filter(d => d < today).sort().pop();
  if (prev) return { d: est - h[prev], since: prev, pct: h[prev] ? (est - h[prev]) / h[prev] * 100 : 0 };
  const raw = !i.grade || i.grade === 'Raw';
  if (!raw) return null;
  const pts = series(i.cardId, i.variant || defaultVariant(S.cache[i.cardId]?.c));
  const past = pts.filter(p => p[0] < new Date(today + 'T00:00:00'));
  if (!past.length || !pts.length) return null;
  const last = pts[pts.length - 1][1], before = past[past.length - 1][1];
  if (!before || last === undefined || pts[pts.length - 1][0] <= past[past.length - 1][0]) return null;
  const pct = (last - before) / before * 100;
  return { d: est - est / (1 + pct / 100), since: localDayOf(past[past.length - 1][0]), pct };
}
function localDayOf(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
const sinceTxt = d => { const days = Math.round((new Date(localDay() + 'T12:00:00') - new Date(d + 'T12:00:00')) / DAY); return days <= 1 ? 'since yesterday' : `over ${days} days`; };
const moveTxt = (d, pct) => `${d >= 0.005 ? '▲' : d <= -0.005 ? '▼' : '■'} ${aud(Math.abs(d))}${pct != null ? ` (${Math.abs(pct).toFixed(1)}%)` : ''}`;
const moveCls = d => d >= 0.005 ? 'good' : d <= -0.005 ? 'bad' : 'muted';

// Collection value over time: each card's value today, moved back in time with its TCGplayer price history.
// Graded cards and cards with no history count at today's value.
function portfolioSeries(all) {
  const per = all.map(r => {
    const raw = !r.i.grade || r.i.grade === 'Raw';
    const pts = raw ? series(r.i.cardId, r.i.variant || defaultVariant(r.p.card)) : [];
    return { r, pts, q: +r.i.qty || 1 };
  });
  const withH = per.filter(x => x.pts.length >= 2 && x.r.p.est != null);
  if (!withH.length) return null;
  const first = Math.min(...withH.map(x => +x.pts[0][0]));
  const out = [];
  const idx = withH.map(() => 0);
  for (let t = first; t <= Date.now(); t += DAY) {
    let v = 0;
    for (const x of per) {
      const est = x.r.p.est ?? 0;
      const k = withH.indexOf(x);
      if (k < 0) { v += est * x.q; continue; }
      const pts = x.pts; while (idx[k] + 1 < pts.length && +pts[idx[k] + 1][0] <= t) idx[k]++;
      const now = pts[pts.length - 1][1], then = +pts[idx[k]][0] <= t ? pts[idx[k]][1] : pts[0][1];
      v += now ? est * then / now * x.q : est * x.q;
    }
    out.push([new Date(t), +v.toFixed(2)]);
  }
  return out;
}

/* ---------- collection ---------- */
function persist() { save('collection', S.coll); $('#count').textContent = S.coll.reduce((a, i) => a + (+i.qty || 1), 0); }

function fullList() { return FB.viewing ? (FB.others[FB.viewing] || []) : S.coll; }
function viewBinders() { return FB.viewing ? (FB.people.find(p => p.uid === FB.viewing)?.binders || []) : S.binders; }
function viewList() { const all = fullList(); return S.binder ? all.filter(i => (i.binders || []).includes(S.binder)) : all; }
function renderCollection() {
  if (S.binder && !viewBinders().some(b => b.id === S.binder)) S.binder = '';
  const vbase = viewList(), mineView = !FB.viewing;
  const L = vbase.filter(condMatch);
  renderPeople(); renderBinders(); renderCondFilters(vbase);
  const f = $('#cfilter').value.toLowerCase().trim();
  const rows = L.map(i => ({ i, p: priceItem(i) }))
    .filter(({ i, p }) => !f || [p.card?.name, p.card?.set?.name, i.notes, i.grade].join(' ').toLowerCase().includes(f));
  const by = $('#csort').value;
  const qty = i => +i.qty || 1;
  for (const r of rows) r.dd = dayDelta(r.i, r.p.est);
  rows.sort((a, b) => by === 'name' ? (a.p.card?.name || '').localeCompare(b.p.card?.name || '')
    : by === 'set' ? (b.p.card?.set?.date || '').localeCompare(a.p.card?.set?.date || '') || (parseInt(a.p.card?.number) - parseInt(b.p.card?.number))
    : by === 'added' ? b.i.added - a.i.added
    : by === 'cond' ? (isRaw(a.i) - isRaw(b.i)) || String(a.i.grade || '').localeCompare(String(b.i.grade || '')) || Object.keys(COND).indexOf(a.i.cond || 'NM') - Object.keys(COND).indexOf(b.i.cond || 'NM')
    : by === 'move' ? Math.abs((b.dd?.d ?? 0) * qty(b.i)) - Math.abs((a.dd?.d ?? 0) * qty(a.i))
    : by === 'gain' ? ((b.p.est ?? 0) - (num(b.i.cost) ?? b.p.est ?? 0)) * qty(b.i) - ((a.p.est ?? 0) - (num(a.i.cost) ?? a.p.est ?? 0)) * qty(a.i)
    : (b.p.est ?? 0) * qty(b.i) - (a.p.est ?? 0) * qty(a.i));

  let tv = 0, tc = 0, tq = 0, costed = 0;
  for (const { i, p } of L.map(i => ({ i, p: priceItem(i) }))) {
    tv += (p.est ?? 0) * qty(i); tq += qty(i);
    if (num(i.cost) != null) { tc += num(i.cost) * qty(i); costed += (p.est ?? 0) * qty(i); }
  }
  $('#tval').textContent = aud(tv); $('#tcost').textContent = aud(tc); $('#tqty').textContent = tq;
  const g = costed - tc; const ge = $('#tgain'); ge.textContent = (g >= 0 ? '+' : '') + aud(g); ge.className = g >= 0 ? 'good' : 'bad';
  if (!mineView) { $('#tcost').textContent = 'Private'; ge.textContent = 'Private'; ge.className = 'muted'; }

  // Daily change: only cards that have a price from an earlier day count, so newly added cards don't look like gains.
  const all = L.map(i => { const p = priceItem(i); return { i, p, dd: dayDelta(i, p.est) }; });
  const moved = all.filter(r => r.dd);
  const td = moved.reduce((a, r) => a + r.dd.d * qty(r.i), 0);
  const base = moved.reduce((a, r) => a + ((r.p.est ?? 0) - r.dd.d) * qty(r.i), 0);
  const oldest = moved.map(r => r.dd.since).sort()[0];
  $('#tday').innerHTML = moved.length ? `<span class="${moveCls(td)}">${moveTxt(td, base ? td / base * 100 : null)}</span> <span class="small">${esc(sinceTxt(oldest))}</span>` : '<span class="small">Daily change shows from tomorrow</span>';
  const ups = moved.filter(r => r.dd.d >= 0.005).sort((a, b) => b.dd.d * qty(b.i) - a.dd.d * qty(a.i)).slice(0, 3);
  const downs = moved.filter(r => r.dd.d <= -0.005).sort((a, b) => a.dd.d * qty(a.i) - b.dd.d * qty(b.i)).slice(0, 3);
  const mv = r => `<li><span>${esc(r.p.card?.name || r.i.name)}${r.i.grade && r.i.grade !== 'Raw' ? ' · ' + esc(r.i.grade) : ''}${qty(r.i) > 1 ? ' ×' + qty(r.i) : ''}</span><b class="${moveCls(r.dd.d)}">${moveTxt(r.dd.d * qty(r.i), r.dd.pct)}</b></li>`;
  $('#movers').hidden = !moved.length;
  $('#movers').innerHTML = `<div><h3>Biggest risers</h3>${ups.length ? `<ul>${ups.map(mv).join('')}</ul>` : '<p class="muted small">None today.</p>'}</div><div><h3>Biggest fallers</h3>${downs.length ? `<ul>${downs.map(mv).join('')}</ul>` : '<p class="muted small">None today.</p>'}</div>`;
  if (mineView && S.coll.length && tv > 0 && pricesReady()) {
    if (!S.binder) { S.phist[localDay()] = +tv.toFixed(2); save('phist', S.phist); }
    const day = localDay();
    for (const r of all) if (r.p.est != null) { const h = (S.ihist[r.i.id] ||= {}); h[day] = +r.p.est.toFixed(2); const ks = Object.keys(h).sort(); for (const k of ks.slice(0, Math.max(0, ks.length - 400))) delete h[k]; }
    const ids = new Set(S.coll.map(i => i.id)); for (const k of Object.keys(S.ihist)) if (!ids.has(k)) delete S.ihist[k];
    save('ihist', S.ihist);
  }
  ensureSets(L.map(i => setIdOf(i.cardId)), () => { if (!$('#v-collection').hidden) renderCollection(); });
  const ppts = inRange(portfolioSeries(all) || Object.entries(mineView && !S.binder ? S.phist : {}).map(([d, v]) => [new Date(d + 'T12:00:00'), v]).sort((a, b) => a[0] - b[0]));
  $('#pchg').innerHTML = changeLine(ppts);
  $('#pranges').innerHTML = rangeBtns();
  const pc = $('#pchart'); drawChart(pc, ppts); chartRO.observe(pc);
  $('#clist').innerHTML = rows.length ? rows.map(({ i, p, dd }) => {
    const c = p.card || { name: i.name, set: { name: i.setName }, number: i.number, img: i.img };
    const s = p.src;
    const ebayAge = i.ebay ? ago(i.ebayAt) : p.feed ? ago(Date.parse(S.ebay?.updated)) : '';
    const colAge = i.collectr ? ago(i.collectrAt) : '';
    const old = t => t && Date.now() - t > 30 * DAY;
    return `<article class="item" style="--t:${tcol(p.card)}">
      ${cimg({ ...c, id: i.cardId }, { alt: '' })}
      <div>
        <div><b>${esc(c.name)}</b> <span class="muted small">${esc(c.set?.name)} · ${esc(c.number)}</span></div>
        <div class="small muted"><span class="cbadge ${p.raw ? 'c-' + esc(i.cond || 'NM') : 'graded'}">${p.raw ? esc(COND_NAMES[i.cond] || 'Near Mint') : esc(i.grade)}</span> ${esc(VARIANT_NAMES[i.variant] || i.variant || '')} · qty ${qty(i)}</div>
        ${!mineView ? '' : num(i.cost) != null ? (() => { const g = p.est != null ? (p.est - num(i.cost)) * qty(i) : null, pc = num(i.cost) ? ((p.est ?? 0) - num(i.cost)) / num(i.cost) * 100 : 0; return `<div class="small">Paid ${aud(num(i.cost))}${qty(i) > 1 ? ' each' : ''}${i.bought ? ' on ' + esc(new Date(i.bought + 'T12:00:00').toLocaleDateString('en-AU')) : ''}${g != null ? ` · <b class="${g >= 0 ? 'good' : 'bad'}">${g >= 0 ? '▲ +' : '▼ −'}${aud(Math.abs(g))} (${Math.abs(pc).toFixed(1)}%)</b>` : ''}</div>`; })() : `<div class="small muted">Price paid not set · <button class="linkbtn" type="button" data-edit="${esc(i.id)}">add it</button></div>`}
        <div class="srcs">
          <span>TCGplayer <b>${aud(s.tcg)}</b></span>
          <span>Cardmarket <b>${aud(s.cm)}</b></span>
          <span class="${old(i.ebayAt) ? 'stale' : ''}">eBay AU sold <b>${aud(s.ebay)}</b>${ebayAge ? ' (' + esc(ebayAge) + ')' : ''}</span>
          ${s.ebayAsk != null ? `<span>eBay AU asking${p.feed?.cond ? ' (' + esc(p.feed.cond) + ')' : p.feed && p.raw ? ' (all conditions, adjusted)' : ''} <b>${aud(s.ebayAsk)}</b></span>` : ''}
          <span class="${old(i.collectrAt) ? 'stale' : ''}">Collectr <b>${aud(s.collectr)}</b>${colAge ? ' (' + esc(colAge) + ')' : ''}</span>
        </div>
      </div>
      <div class="val"><strong>${aud(p.est)}</strong>${dd ? `<span class="small ${moveCls(dd.d)} dmove">${moveTxt(dd.d, dd.pct)} ${dd.since && sinceTxt(dd.since) === 'since yesterday' ? 'today' : ''}</span>` : ''}${qty(i) > 1 ? `<span class="small muted">${aud((p.est ?? 0) * qty(i))} total</span><br>` : ''}${mineView ? `<button class="ghost" type="button" data-edit="${esc(i.id)}">Edit</button>` : ''}</div>
    </article>`;
  }).join('') : `<p class="muted">${L.length ? 'Nothing matches that filter.' : mineView ? 'Your collection is empty. Search for a card and add it, or tap one of these to start.</p><div class="emptyfan">' + FAVS.map(f => `<button type="button" class="fcard" data-fav="${esc(f[0])}">${decoImg(f)}</button>`).join('') + '</div><p>' : 'Nothing in this collection yet.'}</p>`;
  const lr = load('lastRefresh', 0);
  status(`Prices last updated ${ago(lr)}${S.fx?.date ? ' · exchange rate ' + (S.fx.usd || 0).toFixed(4) + ' AUD per USD (' + S.fx.date + ')' : ''}${S.ebay?.updated ? ' · eBay AU feed ' + ago(Date.parse(S.ebay.updated)) : ''}`);
}
function status(t) { $('#cstatus').textContent = t; }


/* ---------- card scanner: reads the name and number on the phone, then matches the card list ---------- */
let ocrP = null, camStream = null, scanning = false;
function ocrWorker() {
  return ocrP ||= new Promise((res, rej) => {
    if (window.Tesseract) return res();
    const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@7/dist/tesseract.min.js';
    sc.onload = res; sc.onerror = () => rej(new Error('Could not load the text reader. Check your connection.'));
    document.head.appendChild(sc);
  }).then(() => Tesseract.createWorker('eng')).catch(e => { ocrP = null; throw e; });
}
async function openScanner() {
  const d = $('#scan');
  $('#scanstate').textContent = 'Fill the frame with the card, flat and in good light, then tap Scan.';
  d.showModal();
  ocrWorker().catch(() => {});            // start loading the reader while the camera opens
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    $('#scanvid').srcObject = camStream; $('#scango').hidden = false;
  } catch {
    $('#scango').hidden = true;
    $('#scanstate').textContent = "The camera isn't available here. Tap \"Use a photo\" to take or pick a picture of the card instead.";
  }
}
function stopCamera() { if (camStream) camStream.getTracks().forEach(t => t.stop()); camStream = null; $('#scanvid').srcObject = null; }
function closeScanner() { $('#scan').close(); }
// Crop a region (fractions of the card) to a big, high-contrast grey canvas for reading.
function region(src, box, fx, fy, fw, fh) {
  const sx = box.x + box.w * fx, sy = box.y + box.h * fy, sw = box.w * fw, sh = box.h * fh;
  const scale = Math.min(3, Math.max(1, 1400 / sw));
  const c = document.createElement('canvas'); c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.6)';
  g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}
async function scanSource(src, w, h, fromCamera) {
  if (scanning) return; scanning = true;
  const st = $('#scanstate');
  try {
    st.textContent = 'Reading the card…';
    // On the camera the card sits inside the on-screen frame; a photo is assumed to be mostly card.
    let box;
    if (fromCamera) {
      const v = $('#scanvid'), f = document.querySelector('.scanframe').getBoundingClientRect(), r = v.getBoundingClientRect();
      const k = Math.max(r.width / w, r.height / h), ox = (w * k - r.width) / 2, oy = (h * k - r.height) / 2;   // object-fit: cover
      box = { x: (f.left - r.left + ox) / k, y: (f.top - r.top + oy) / k, w: f.width / k, h: f.height / k };
    } else {
      const cw = Math.min(w, h * 63 / 88), ch = cw * 88 / 63;
      box = { x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch };
    }
    const wk = await ocrWorker();
    const [top, bottom] = [region(src, box, 0, 0, 1, 0.16), region(src, box, 0, 0.84, 1, 0.16)];
    const nameText = (await wk.recognize(top)).data.text, numText = (await wk.recognize(bottom)).data.text;
    let res = await matchScan(nameText, numText);
    if (!res.hits.length && !fromCamera) {   // photo with lots of background: read the whole thing
      const all = (await wk.recognize(region(src, { x: 0, y: 0, w, h }, 0, 0, 1, 1))).data.text;
      res = await matchScan(all, all);
    }
    if (!res.hits.length) { st.textContent = "Couldn't make out the card. Try again closer, flatter and with less glare, or search by name."; return; }
    closeScanner();
    $('#q').value = res.label; $('#qset').value = '';
    const m = $('#scanmsg'); m.hidden = false;
    m.textContent = res.exact ? `Scanned: ${res.label}. Best match first; tap another if it's a different version.` : `Scanned: best guesses for "${res.label}". Tap the right one.`;
    location.hash = '#search';
    await search(1, res.hits);
  } catch (e) {
    st.textContent = 'Scan failed: ' + e.message;
  } finally { scanning = false; }
}
const STOPW = /\b(basic|stage\s*[12i]+|stage|evolves?\s+from|hp|v\s*union|trainer|item|supporter|stadium|tool|energy\s+card|pokemon|pokémon|tera|mega\s+evolution\s+ex)\b/gi;
function cleanName(t) { return t.replace(STOPW, ' ').replace(/\d+/g, ' ').replace(/[^A-Za-z'\.\- é]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase(); }
function tri(s) { const t = '  ' + s + ' ', o = new Map(); for (let i = 0; i < t.length - 2; i++) { const g = t.slice(i, i + 3); o.set(g, (o.get(g) || 0) + 1); } return o; }
function simText(a, b) {          // how much of the card's name appears in what was read (0 to 1)
  const A = tri(a), B = tri(b); let n = 0, tot = 0;
  for (const [g, c] of B) { tot += c; n += Math.min(c, A.get(g) || 0); }
  return tot ? n / tot : 0;
}
function readNumber(t) {
  const s = t.replace(/[Oo](?=\d)|(?<=\d)[Oo]/g, '0').replace(/[Il|](?=\d{1,2}\b)/g, '1');
  let m = s.match(/\b([A-Z]{0,3}\d{1,3}[a-z]?)\s*\/\s*([A-Z]{0,3}\d{1,3})\b/i);
  if (m) return { num: m[1], total: m[2] };
  m = s.match(/\b([A-Z]{0,3}\d{1,3})\s*\//i);          // total cut off or unreadable
  if (m) return { num: m[1], total: null };
  m = s.match(/\b(SWSH|SVP|SM|XY|BW|HGSS|DP|SV|MEP)\s*-?\s*(\d{1,3})\b/i);
  if (m) return { num: m[1].toUpperCase() + m[2].padStart(m[1].toUpperCase() === 'SVP' || m[1].toUpperCase() === 'MEP' ? 3 : 2, '0'), total: null, promo: true };
  return null;
}
async function matchScan(nameText, numText) {
  const [idx, xs] = await Promise.all([loadIndex(), uniqueExtras()]);
  const all = [...idx, ...xs];
  const name = cleanName(nameText), n = readNumber(numText);
  const z = v => String(v ?? '').replace(/^0+(?=\w)/, '').toUpperCase().replace(/\s/g, '');
  const score = x => simText(name, x.name.toLowerCase().replace(/\s*\(.*\)/, ''));
  let pool = [];
  if (n) {
    pool = all.filter(x => z(x.number) === z(n.num) && (!n.total || z(x.total) === z(n.total) || !x.total));
    if (!pool.length && n.total) pool = all.filter(x => z(x.number) === z(n.num));
  }
  let ranked;
  if (pool.length) {
    ranked = pool.map(x => [x, score(x) + (n.total && z(x.total) === z(n.total) ? 0.3 : 0)]).sort((a, b) => b[1] - a[1]);
    const best = ranked[0][1];
    if (name.length >= 3 && best < 0.35) ranked = null;   // number read wrong: fall back to the name
    else ranked = ranked.filter(r => r[1] >= best - 0.25).slice(0, 12);
  }
  const byNumber = pool.length ? pool : null;
  if (!ranked) {
    if (name.length < 3) return { hits: [] };
    // Name only: every printing of the closest name, newest first.
    const names = new Map();
    for (const x of all) { const k = x.name.toLowerCase().replace(/\s*\(.*\)/, ''); if (!names.has(k)) names.set(k, simText(name, k) * Math.min(1, k.length / Math.max(4, name.length))); }
    const top = [...names].sort((a, b) => b[1] - a[1])[0];
    if (!top || top[1] < 0.5) return byNumber ? { hits: byNumber.slice(0, 12), label: byNumber[0].name, exact: false } : { hits: [] };
    const hits = all.filter(x => x.name.toLowerCase().replace(/\s*\(.*\)/, '') === top[0])
      .sort((a, b) => a.id.startsWith('tcgp-') - b.id.startsWith('tcgp-') || (b.date || '').localeCompare(a.date || ''));
    return { hits, label: hits[0].name.replace(/\s*\(.*\)/, ''), exact: false };
  }
  const b = ranked[0][0];
  return { hits: ranked.map(r => r[0]), label: `${b.name.replace(/\s*\(.*\)|\s+-\s+\w+$/g, '')} ${b.number}${b.total ? '/' + b.total : ''}`, exact: true };
}

/* ---------- add / edit dialog ---------- */
function ebayUrl(c, grade) {
  const q = [c.name, c.number + (c.set?.total ? '/' + c.set.total : ''), grade && grade !== 'Raw' ? grade : ''].filter(Boolean).join(' ');
  return 'https://www.ebay.com.au/sch/i.html?' + new URLSearchParams({ _nkw: q, LH_Sold: 1, LH_Complete: 1, LH_PrefLoc: 1, _sacat: 183454 });
}

function openDialog(item, cardId) {
  const isNew = !item;
  const c = S.cache[cardId || item.cardId]?.c;
  if (!c) return;
  item = item || { id: uid(), cardId: c.id, variant: defaultVariant(c), cond: 'NM', grade: 'Raw', qty: 1, added: Date.now() };
  const vs = variantsOf(c).length ? variantsOf(c) : ['normal'];
  const fx = S.fx || { usd: 1.55, eur: 1.68 };
  const tp = c.tcg?.prices || {};
  const rowsT = Object.entries(tp).map(([k, v]) => `<tr><td>TCGplayer ${esc(VARIANT_NAMES[k] || k)} market</td><td>${aud(v.market != null ? v.market * fx.usd : null)} <span class="muted">(US$${esc(v.market ?? '–')})</span></td></tr>`).join('');
  const cm = c.cm?.prices;
  const rowsC = cm ? `<tr><td>Cardmarket trend</td><td>${aud(cm.trendPrice != null ? cm.trendPrice * fx.eur : null)} <span class="muted">(€${esc(cm.trendPrice ?? '–')})</span></td></tr><tr><td>Cardmarket 30-day average</td><td>${aud(cm.avg30 != null ? cm.avg30 * fx.eur : null)}</td></tr>` : '';
  const f = $('#dform');
  f.innerHTML = `
    <div class="dhead">${cimg(c, { alt: '', lazy: false })}
      <div><h3>${esc(c.name)}</h3><div class="muted small">${esc(c.set.name)} · ${esc(c.number)}${c.set.total ? '/' + esc(c.set.total) : ''} · ${esc(c.rarity || '')}</div>
      <div class="links">
        ${httpsUrl(c.tcg?.url) ? `<a href="${esc(c.tcg.url)}" target="_blank" rel="noopener">TCGplayer</a>` : ''}
        <a href="${esc(ebayUrl(c, item.grade))}" target="_blank" rel="noopener" id="ebl">eBay AU sold listings</a>
        ${httpsUrl(c.cm?.url) ? `<a href="${esc(c.cm.url)}" target="_blank" rel="noopener">Cardmarket</a>` : ''}
      </div>
      <div class="muted small">TCGplayer updated ${esc(c.tcg?.updatedAt || '–')}</div></div></div>
    <table class="ptable"><tbody>${rowsT}${rowsC}</tbody></table>
    <div class="paid">
      <label class="field"><b>Price I paid (AUD, per card)</b><input name="cost" type="number" min="0" step="0.01" inputmode="decimal" placeholder="e.g. 45.00" value="${esc(item.cost ?? '')}"></label>
      <label class="field"><b>Date bought</b><input name="bought" type="date" value="${esc(item.bought ?? '')}"></label>
      <div class="pl" id="pl" aria-live="polite"></div>
    </div>
    <div class="two">
      <label class="field">Print<select name="variant">${vs.map(v => `<option value="${esc(v)}"${v === item.variant ? ' selected' : ''}>${esc(VARIANT_NAMES[v] || v)}</option>`).join('')}</select></label>
      <label class="field">Grading<select name="grade">${GRADES.map(g => `<option${g === item.grade ? ' selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <label class="field">Condition (raw cards)<select name="cond">${Object.keys(COND).map(k => `<option value="${k}"${k === item.cond ? ' selected' : ''}>${COND_NAMES[k]}</option>`).join('')}</select></label>
      <label class="field">Quantity<input name="qty" type="number" min="1" step="1" value="${esc(item.qty || 1)}"></label>
      <label class="field">eBay AU sold price (AUD)<input name="ebay" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Median of recent solds" value="${esc(item.ebay ?? '')}"></label>
      <label class="field">Collectr value (AUD)<input name="collectr" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(item.collectr ?? '')}"></label>
      <label class="field">Notes<input name="notes" type="text" value="${esc(item.notes ?? '')}"></label>
    </div>
    <fieldset class="bsel"><legend>Binders</legend>
      ${S.binders.map(b => `<label class="chk"><input type="checkbox" name="binder" value="${esc(b.id)}"${(item.binders || (isNew && S.binder ? [S.binder] : [])).includes(b.id) ? ' checked' : ''}> ${esc(b.name)}</label>`).join('')}
      <input name="newbinder" type="text" placeholder="${S.binders.length ? 'Or start a new binder…' : 'Put it in a new binder, e.g. National Dex'}" aria-label="New binder name">
    </fieldset>
    <p class="muted small">Leave the eBay box empty to use the daily eBay feed, if you've set it up. A typed value wins over the feed.</p>
    <div class="dact">
      ${isNew ? '<span></span>' : '<button class="del" type="button" id="dl">Remove</button>'}
      <span class="row gap"><button class="ghost" value="cancel" formnovalidate>Cancel</button><button class="primary" value="ok" id="dok">${isNew ? 'Add' : 'Save'}</button></span>
    </div>`;
  const dlg = $('#dlg');
  f.grade.addEventListener('change', () => { $('#ebl').href = ebayUrl(c, f.grade.value); });
  const del = $('#dl');
  if (del) del.addEventListener('click', () => { removeItem(item.id); dlg.close(); renderCollection(); renderResults(); });
  dlg.onclose = () => {
    if (dlg.returnValue !== 'ok') return;
    const fd = new FormData(f), now = Date.now();
    const next = { ...item, variant: fd.get('variant'), grade: fd.get('grade'), cond: fd.get('cond'), qty: Math.max(1, parseInt(fd.get('qty')) || 1),
      cost: num(fd.get('cost')), bought: fd.get('bought') || '', notes: fd.get('notes') || '', name: c.name, setName: c.set.name, number: c.number, img: c.img };
    const eb = num(fd.get('ebay')), co = num(fd.get('collectr'));
    if (eb !== num(item.ebay)) { next.ebay = eb; next.ebayAt = eb != null ? now : null; }
    if (co !== num(item.collectr)) { next.collectr = co; next.collectrAt = co != null ? now : null; }
    next.binders = fd.getAll('binder');
    const nb = String(fd.get('newbinder') || '').trim();
    if (nb) { const b = S.binders.find(x => x.name.toLowerCase() === nb.toLowerCase()) || addBinder(nb); if (!next.binders.includes(b.id)) next.binders.push(b.id); }
    saveItem(next); renderCollection(); renderResults(); if (!$('#v-sets').hidden) renderSets();
  };
  const plUpdate = () => {
    const fd = new FormData(f);
    const tmp = { ...item, variant: fd.get('variant'), grade: fd.get('grade'), cond: fd.get('cond'), ebay: fd.get('ebay'), collectr: fd.get('collectr') };
    const est = priceItem(tmp).est, cost = num(fd.get('cost')), q = Math.max(1, parseInt(fd.get('qty')) || 1);
    const el = $('#pl');
    if (cost == null) { el.innerHTML = `<span class="muted">Worth about <b>${aud(est)}</b> each now. Enter what you paid to track your profit.</span>`; return; }
    if (est == null) { el.innerHTML = '<span class="muted">No current price to compare with yet.</span>'; return; }
    const g = (est - cost) * q, pc = cost ? (est - cost) / cost * 100 : 0;
    el.innerHTML = `Worth <b>${aud(est)}</b> each now · <b class="${g >= 0 ? 'good' : 'bad'}">${g >= 0 ? '▲ +' : '▼ −'}${aud(Math.abs(g))} (${Math.abs(pc).toFixed(1)}%)</b>${q > 1 ? ' on ' + q + ' copies' : ''}`;
  };
  f.addEventListener('input', plUpdate); plUpdate();
  dlg.returnValue = '';
  dlg.showModal();
}

/* ---------- export / import ---------- */
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function msg(t, bad) { const m = $('#setmsg'); m.textContent = t; m.className = 'small ' + (bad ? 'bad' : 'good'); }

/* ---------- views & events ---------- */
function show(v) {
  for (const b of document.querySelectorAll('.tab')) b.classList.toggle('on', b.dataset.view === v);
  for (const s of document.querySelectorAll('.view')) s.hidden = s.id !== 'v-' + v;
  if (v === 'collection') renderCollection();
  if (v === 'sets') renderSets();
  if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v);
}
for (const b of document.querySelectorAll('.tab')) b.addEventListener('click', () => show(b.dataset.view));
window.addEventListener('hashchange', () => show(location.hash.slice(1) || 'search'));

$('#sform').addEventListener('submit', e => { e.preventDefault(); search(1); });
$('#scanbtn').addEventListener('click', openScanner);
$('#scanclose').addEventListener('click', closeScanner);
$('#scan').addEventListener('close', stopCamera);
$('#scango').addEventListener('click', () => { const v = $('#scanvid'); if (v.videoWidth) scanSource(v, v.videoWidth, v.videoHeight, true); });
$('#scanfile').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const img = new Image();
  img.onload = () => { scanSource(img, img.naturalWidth, img.naturalHeight, false); URL.revokeObjectURL(img.src); };
  img.src = URL.createObjectURL(f); e.target.value = '';
});
$('#smore').addEventListener('click', e => { if (e.target.id === 'more') search(S.page + 1); });
const pick = id => { S.sel = id; renderResults(); $('#detail').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
$('#results').addEventListener('click', e => { const id = e.target.dataset?.add; if (id) return openDialog(null, id); const t = e.target.closest('[data-pick]'); if (t) pick(t.dataset.pick); });
$('#results').addEventListener('keydown', e => { const t = e.target.closest('[data-pick]'); if (t && (e.key === 'Enter' || e.key === ' ') && !e.target.dataset?.add) { e.preventDefault(); pick(t.dataset.pick); } });
$('#detail').addEventListener('click', e => { const id = e.target.dataset?.add; if (id) openDialog(null, id); });
$('#clist').addEventListener('click', e => { const id = e.target.dataset?.edit; if (id) openDialog(S.coll.find(i => i.id === id)); });
$('#cfilter').addEventListener('input', renderCollection);
$('#csort').addEventListener('change', renderCollection);
$('#refresh').addEventListener('click', async () => {
  try { await loadFx(true); await loadEbayFeed(); await refreshCollection(true); } catch (e) { status(e.message); return; }
  renderCollection();
});

const sm = $('#s-method'), sk = $('#s-key'), si = $('#s-import');
sm.value = S.settings.method; sk.value = S.settings.key; si.value = S.settings.importPct;
const saveSettings = () => { S.settings = { method: sm.value, key: sk.value.trim(), importPct: num(si.value) || 0 }; save('settings', S.settings); msg('Settings saved.'); };
for (const el of [sm, sk, si]) el.addEventListener('change', saveSettings);

$('#exp').addEventListener('click', () => download(`card-vault-${today()}.json`, JSON.stringify({ version: 1, exported: new Date().toISOString(), collection: S.coll }, null, 2), 'application/json'));
$('#expcsv').addEventListener('click', () => {
  const h = ['Name', 'Set', 'Number', 'Print', 'Grade', 'Condition', 'Qty', 'Paid AUD', 'Date bought', 'TCGplayer AUD', 'Cardmarket AUD', 'eBay AU AUD', 'Collectr AUD', 'Estimate AUD', 'Notes'];
  const q = v => { const s = v == null ? '' : typeof v === 'number' ? v.toFixed(2) : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lines = S.coll.map(i => { const p = priceItem(i), c = p.card || {}; return [c.name || i.name, c.set?.name || i.setName, c.number || i.number, VARIANT_NAMES[i.variant] || i.variant, i.grade, i.cond, i.qty, num(i.cost), i.bought || '', p.src.tcg, p.src.cm, p.src.ebay, p.src.collectr, p.est, i.notes].map(q).join(','); });
  download(`card-vault-${today()}.csv`, [h.join(','), ...lines].join('\n'), 'text/csv');
});
$('#expwatch').addEventListener('click', async () => {
  const seen = new Set(), list = [];
  for (const i of S.coll) {
    const k = i.cardId + '|' + (i.grade || 'Raw'); if (seen.has(k)) continue; seen.add(k);
    const c = S.cache[i.cardId]?.c || {};
    list.push({ cardId: i.cardId, grade: i.grade || 'Raw', name: c.name || i.name, number: c.number || i.number, total: c.set?.total || null, set: c.set?.name || i.setName });
  }
  const text = JSON.stringify(list, null, 2);
  try { await navigator.clipboard.writeText(text); msg(`Copied ${list.length} cards. Paste them into data/watchlist.json in your GitHub repo.`); }
  catch { download('watchlist.json', text, 'application/json'); msg('Downloaded watchlist.json. Upload it to the data folder of your GitHub repo.'); }
});
$('#imp').addEventListener('change', async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const j = JSON.parse(await file.text());
    const items = Array.isArray(j) ? j : j.collection;
    if (!Array.isArray(items)) throw new Error('That file has no collection in it.');
    const have = new Set(S.coll.map(i => i.id)); let added = 0;
    for (const it of items) if (it && typeof it.cardId === 'string' && !have.has(it.id)) { saveItem({ ...it, id: String(it.id || uid()) }); added++; } msg(`Imported ${added} new entries.`);
    await refreshCollection(false).catch(() => {});
  } catch (err) { msg(err.message, true); }
  e.target.value = '';
});

document.addEventListener('click', e => {
  const b = e.target.closest('[data-range]'); if (!b) return;
  S.range = +b.dataset.range; save('range', S.range);
  if (!$('#v-collection').hidden) renderCollection(); else renderDetail();
});


/* ---------- family sharing (Firebase, optional) ---------- */
// Each person signs in with Google. Their cards live at users/{uid}/items/{itemId}; family members can read each
// other's, and only the owner can write. Who counts as family is set in the Firestore rules (see README).
const FB = { on: false, user: null, viewing: null, people: [], others: {}, unsub: [], otherUnsub: null };
const FBV = '13.4.0';
const clean = o => JSON.parse(JSON.stringify(o));
function saveItem(item) {
  const ix = S.coll.findIndex(x => x.id === item.id);
  if (ix >= 0) S.coll[ix] = item; else S.coll.push(item);
  persist();
  if (FB.user) FB.fs.setDoc(FB.fs.doc(FB.db, 'users', FB.user.uid, 'items', item.id), clean(item)).catch(e => cloudMsg('Could not save to the cloud: ' + e.message, true));
}
// Share which cards are owned (card and grade only, no prices or names of people) so the daily eBay job
// prices everyone's cards without anyone copying a watchlist.
let watchTimer = null, lastWatch = '';
function pushWatch() {
  if (!FB.user) return;
  clearTimeout(watchTimer);
  watchTimer = setTimeout(() => {
    const seen = new Set(), list = [];
    for (const i of S.coll) {
      const k = i.cardId + '|' + (i.grade || 'Raw'); if (seen.has(k)) continue; seen.add(k);
      const c = S.cache[i.cardId]?.c || {};
      list.push({ cardId: i.cardId, grade: i.grade || 'Raw', name: c.name || i.name || '', number: c.number || i.number || '', total: c.set?.total || null });
    }
    const json = JSON.stringify(list);
    if (json === lastWatch) return;
    lastWatch = json;
    FB.fs.setDoc(FB.fs.doc(FB.db, 'watch', FB.user.uid), { list: json, updated: FB.fs.serverTimestamp() })
      .catch(e => console.warn('watchlist', e.message));
  }, 3000);
}
function removeItem(id) {
  S.coll = S.coll.filter(x => x.id !== id); persist();
  if (FB.user) FB.fs.deleteDoc(FB.fs.doc(FB.db, 'users', FB.user.uid, 'items', id)).catch(e => cloudMsg('Could not delete from the cloud: ' + e.message, true));
}
function notListed() {
  const u = FB.user || {};
  return `Access denied for ${u.email || 'this account'}${u.emailVerified === false ? ' (Google reports this email as not verified)' : ''}. This exact address must be in the Firestore rules list, in lower case.`;
}
function cloudMsg(t, bad) { const m = $('#cloudmsg'); if (m) { m.textContent = t; m.className = 'small ' + (bad ? 'bad' : 'muted'); } }

async function cloudInit() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey) { renderAccount(); return; }
  try {
    const base = `https://www.gstatic.com/firebasejs/${FBV}/`;
    const [app, auth, fs] = await Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => import(base + f)));
    const a = app.initializeApp(cfg);
    Object.assign(FB, { on: true, auth: auth.getAuth(a), A: auth, fs, db: fs.getFirestore(a) });
    auth.getRedirectResult(FB.auth).catch(() => {});
    auth.onAuthStateChanged(FB.auth, onUser);
  } catch (e) { console.warn('Firebase', e); FB.on = false; cloudMsg('Family sharing could not load: ' + e.message, true); }
  renderAccount();
}
async function signIn() {
  const p = new FB.A.GoogleAuthProvider();
  try { await FB.A.signInWithPopup(FB.auth, p); }
  catch (e) {
    if (/popup-blocked|operation-not-supported/.test(e.code || '')) return FB.A.signInWithRedirect(FB.auth, p);
    if (!/popup-closed|cancelled-popup/.test(e.code || '')) cloudMsg('Sign-in failed: ' + e.message, true);
  }
}
function onUser(u) {
  FB.unsub.forEach(f => f()); FB.unsub = []; if (FB.otherUnsub) FB.otherUnsub(); FB.otherUnsub = null;
  FB.user = u; FB.viewing = null; FB.people = []; FB.others = {};
  renderAccount();
  if (!u) { if (!$('#v-collection').hidden) renderCollection(); return; }
  const { doc, setDoc, collection, onSnapshot, writeBatch, serverTimestamp } = FB.fs;
  setDoc(doc(FB.db, 'users', u.uid), { name: u.displayName || 'Collector', updated: serverTimestamp() }, { merge: true })
    .catch(e => cloudMsg(/permission/i.test(e.message) ? notListed() : e.message, true));
  let first = true;
  FB.unsub.push(onSnapshot(collection(FB.db, 'users', u.uid, 'items'), async snap => {
    if (first && snap.metadata.fromCache) return;
    const cloud = snap.docs.map(d => d.data());
    if (first) {
      first = false;
      // First sign-in on this device: send up any cards that are only here.
      if (load('cloudUid', '') !== u.uid) {
        const have = new Set(cloud.map(i => i.id)), extra = S.coll.filter(i => !have.has(i.id));
        if (extra.length) {
          const b = writeBatch(FB.db); extra.slice(0, 450).forEach(i => b.set(doc(FB.db, 'users', u.uid, 'items', i.id), clean(i)));
          await b.commit().then(() => cloudMsg(`Uploaded ${extra.length} cards from this device.`)).catch(e => cloudMsg(e.message, true));
          cloud.push(...extra);
        }
        save('cloudUid', u.uid);
      }
    }
    S.coll = cloud; persist(); pushWatch();
    await refreshCollection(false).catch(() => {});
    if (!$('#v-collection').hidden) renderCollection();
    renderResults();
  }, e => cloudMsg(/permission/i.test(e.message) ? notListed() : e.message, true)));
  FB.unsub.push(onSnapshot(collection(FB.db, 'users'), snap => {
    const parse = v => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
    FB.people = snap.docs.map(d => ({ uid: d.id, name: d.data().name || 'Collector', binders: parse(d.data().binders) })).sort((a, b) => a.name.localeCompare(b.name));
    const me = snap.docs.find(d => d.id === u.uid)?.data();
    if (me && me.binders != null) {
      const cloud = parse(me.binders), ids = new Set(cloud.map(b => b.id)), extra = S.binders.filter(b => !ids.has(b.id));
      S.binders = [...cloud, ...extra]; save('binders', S.binders);
      if (extra.length) saveBinders();
    } else if (S.binders.length) saveBinders();
    if (!$('#v-collection').hidden) renderCollection();
    if (!$('#v-collection').hidden) renderPeople();
  }, () => {}));
}
function viewPerson(uid) {
  if (FB.otherUnsub) { FB.otherUnsub(); FB.otherUnsub = null; }
  FB.viewing = uid && uid !== FB.user?.uid ? uid : null;
  if (FB.viewing) {
    const { collection, onSnapshot } = FB.fs;
    FB.otherUnsub = onSnapshot(collection(FB.db, 'users', FB.viewing, 'items'), async snap => {
      FB.others[uid] = snap.docs.map(d => d.data());
      renderCollection();
      await refreshCollection(false, FB.others[uid]).catch(() => {});
      if (FB.viewing === uid) renderCollection();
    }, e => cloudMsg(e.message, true));
  }
  renderCollection();
}
function renderPeople() {
  const box = $('#people'); if (!box) return;
  if (!FB.user) {
    box.innerHTML = FB.on ? '<span class="muted small">Sign in to sync your collection and see your family\'s.</span> <button class="ghost" type="button" data-signin>Sign in with Google</button>' : '';
    return;
  }
  const me = FB.user.uid;
  const ppl = [{ uid: me, name: 'My collection' }, ...FB.people.filter(p => p.uid !== me)];
  box.innerHTML = `<div class="ranges people" role="group" aria-label="Whose collection">${ppl.map(p => `<button type="button" class="rng${(FB.viewing || me) === p.uid ? ' on' : ''}" data-person="${esc(p.uid)}">${esc(p.name)}</button>`).join('')}</div>`;
}
function renderAccount() {
  const box = $('#account'); if (!box) return;
  if (!window.FIREBASE_CONFIG?.apiKey) { box.innerHTML = '<p class="muted small">Not set up yet. See "Family sharing" in the README.</p>'; return; }
  if (!FB.on) { box.innerHTML = '<p class="muted small">Loading…</p>'; return; }
  box.innerHTML = FB.user
    ? `<p>Signed in as <b>${esc(FB.user.displayName || 'you')}</b> (${esc(FB.user.email || 'no email')}). Your collection syncs to all your devices and your family can see it (but not what you paid).</p><button class="ghost" type="button" data-signout>Sign out</button>`
    : `<p class="small">Sign in with Google to keep your collection on every device and see your family's collections.</p><button class="primary" type="button" data-signin>Sign in with Google</button>`;
  if (!$('#v-collection').hidden) renderPeople();
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-signin]')) signIn();
  else if (e.target.closest('[data-signout]')) FB.A.signOut(FB.auth);
  else { const b = e.target.closest('[data-person]'); if (b) viewPerson(b.dataset.person); }
});

const PARADE = [["pl3-42","https://images.pokemontcg.io/pl3/42.png","Sandslash"],["sv10-199","https://images.pokemontcg.io/sv10/199.png","Team Rocket's Weezing"],["ecard2-27","https://images.pokemontcg.io/ecard2/27.png","Parasect"],["ecard3-H24","https://images.pokemontcg.io/ecard3/H24.png","Poliwrath"],["sv3pt5-179","https://images.pokemontcg.io/sv3pt5/179.png","Mr. Mime"],["sv3pt5-171","https://images.pokemontcg.io/sv3pt5/171.png","Wartortle"],["sv3pt5-124","https://images.pokemontcg.io/sv3pt5/124.png","Jynx ex"],["ecard2-H26","https://images.pokemontcg.io/ecard2/H26.png","Tentacruel"],["pl4-SH11","https://images.pokemontcg.io/pl4/SH11.png","Ponyta"],["base1-9","https://images.pokemontcg.io/base1/9.png","Magneton"],["me55-154","https://images.scrydex.com/pokemon/me55-154/small","Gengar ex"],["swsh4-131","https://images.pokemontcg.io/swsh4/131.png","Snorlax"],["sv3-207","https://images.pokemontcg.io/sv3/207.png","Pidgey"],["sv6pt5-67","https://images.pokemontcg.io/sv6pt5/67.png","Horsea"],["neo2-11","https://images.pokemontcg.io/neo2/11.png","Smeargle"],["neo1-7","https://images.pokemontcg.io/neo1/7.png","Jumpluff"],["hgss1-30","https://images.pokemontcg.io/hgss1/30.png","Smoochum"],["swsh7-19","https://images.pokemontcg.io/swsh7/19.png","Entei"],["ex10-32","https://images.pokemontcg.io/ex10/32.png","Stantler"],["sv4-208","https://images.pokemontcg.io/sv4/208.png","Steelix"],["sv10-230","https://images.pokemontcg.io/sv10/230.png","Ethan's Ho-Oh ex"],["swsh10-126","https://images.pokemontcg.io/swsh10/126.png","Miltank"],["sv7-144","https://images.pokemontcg.io/sv7/144.png","Ledian"],["ex1-103","https://images.pokemontcg.io/ex1/103.png","Sneasel ex"],["ecard3-H22","https://images.pokemontcg.io/ecard3/H22.png","Piloswine"],["col1-15","https://images.pokemontcg.io/col1/15.png","Lugia"],["me2-102","https://images.pokemontcg.io/me2/102.png","Paldean Wooper"],["sv3-204","https://images.pokemontcg.io/sv3/204.png","Houndour"],["me2pt5-243","https://images.scrydex.com/pokemon/me2pt5-243/small","Mightyena"],["ex3-6","https://images.pokemontcg.io/ex3/6.png","Grumpig"],["sv4-253","https://images.pokemontcg.io/sv4/253.png","Altaria ex"],["dv1-6","https://images.pokemontcg.io/dv1/6.png","Bagon"],["me2pt5-220","https://images.scrydex.com/pokemon/me2pt5-220/small","Dustox"],["me1-180","https://images.pokemontcg.io/me1/180.png","Mega Absol ex"],["sv1-212","https://images.pokemontcg.io/sv1/212.png","Kirlia"],["me6-138","https://images.scrydex.com/pokemon/me6-138/small","Mega Rayquaza ex"],["ex8-6","https://images.pokemontcg.io/ex8/6.png","Crawdaunt"],["sv10-195","https://images.pokemontcg.io/sv10/195.png","Clamperl"],["ex8-3","https://images.pokemontcg.io/ex8/3.png","Breloom"],["me2pt5-219","https://images.scrydex.com/pokemon/me2pt5-219/small","Beautifly"],["me2pt5-234","https://images.scrydex.com/pokemon/me2pt5-234/small","Banette"],["ex14-7","https://images.pokemontcg.io/ex14/7.png","Luvdisc"],["sv2-212","https://images.pokemontcg.io/sv2/212.png","Mismagius"],["swsh5-8","https://images.pokemontcg.io/swsh5/8.png","Cherrim"],["pl4-6","https://images.pokemontcg.io/pl4/6.png","Mothim"],["sv1-208","https://images.pokemontcg.io/sv1/208.png","Pachirisu"],["sv5-164","https://images.pokemontcg.io/sv5/164.png","Grotle"],["dp6-9","https://images.pokemontcg.io/dp6/9.png","Mamoswine"],["me1-140","https://images.pokemontcg.io/me1/140.png","Snover"],["me5-93","https://images.scrydex.com/pokemon/me5-93/small","Bastiodon"],["pl4-SH12","https://images.pokemontcg.io/pl4/SH12.png","Shinx"],["sv4-189","https://images.pokemontcg.io/sv4/189.png","Mantyke"],["me5-116","https://images.scrydex.com/pokemon/me5-116/small","Mega Darkrai ex"],["swsh12tg-TG12","https://images.pokemontcg.io/swsh12tg/TG12.png","Kricketune V"],["dp1-36","https://images.pokemontcg.io/dp1/36.png","Purugly"],["dp7-11","https://images.pokemontcg.io/dp7/11.png","Torterra"],["zsv10pt5-87","https://images.pokemontcg.io/zsv10pt5/87.png","Snivy"],["zsv10pt5-166","https://images.pokemontcg.io/zsv10pt5/166.png","Zekrom ex"],["zsv10pt5-147","https://images.pokemontcg.io/zsv10pt5/147.png","Haxorus"],["sv4-204","https://images.pokemontcg.io/sv4/204.png","Garbodor"],["zsv10pt5-111","https://images.pokemontcg.io/zsv10pt5/111.png","Cryogonal"],["rsv10pt5-133","https://images.pokemontcg.io/rsv10pt5/133.png","Mienfoo"],["rsv10pt5-148","https://images.pokemontcg.io/rsv10pt5/148.png","Ferroseed"],["rsv10pt5-127","https://images.pokemontcg.io/rsv10pt5/127.png","Roggenrola"],["rsv10pt5-88","https://images.pokemontcg.io/rsv10pt5/88.png","Swadloon"],["zsv10pt5-94","https://images.pokemontcg.io/zsv10pt5/94.png","Karrablast"],["rsv10pt5-97","https://images.pokemontcg.io/rsv10pt5/97.png","Pignite"],["zsv10pt5-114","https://images.pokemontcg.io/zsv10pt5/114.png","Eelektrik"],["me2pt5-273","https://images.scrydex.com/pokemon/me2pt5-273/small","Mega Emboar ex"],["rsv10pt5-152","https://images.pokemontcg.io/rsv10pt5/152.png","Patrat"],["me4-88","https://images.scrydex.com/pokemon/me4-88/small","Froakie"],["me55-148","https://images.scrydex.com/pokemon/me55-148/small","Greninja ex"],["me2pt5-236","https://images.scrydex.com/pokemon/me2pt5-236/small","Slurpuff"],["xy6-48","https://images.pokemontcg.io/xy6/48.png","Klefki"],["swsh2-147","https://images.pokemontcg.io/swsh2/147.png","Diggersby"],["me4-91","https://images.scrydex.com/pokemon/me4-91/small","Xerneas"],["me4-87","https://images.scrydex.com/pokemon/me4-87/small","Chespin"],["sv8-193","https://images.pokemontcg.io/sv8/193.png","Vivillon"],["me2pt5-237","https://images.scrydex.com/pokemon/me2pt5-237/small","Hop's Trevenant"],["me3-89","https://images.scrydex.com/pokemon/me3-89/small","Spewpa"],["xy1-114","https://images.pokemontcg.io/xy1/114.png","Furfrou"],["sv2-199","https://images.pokemontcg.io/sv2/199.png","Fletchinder"],["me2pt5-242","https://images.scrydex.com/pokemon/me2pt5-242/small","Carbink"],["me55-153","https://images.scrydex.com/pokemon/me55-153/small","Sylveon ex"],["me5-88","https://images.scrydex.com/pokemon/me5-88/small","Primarina"],["sm12-104","https://images.pokemontcg.io/sm12/104.png","Blacephalon"],["sm1-65","https://images.pokemontcg.io/sm1/65.png","Cosmoem"],["sm12-62","https://images.pokemontcg.io/sm12/62.png","Wishiwashi"],["swsh35-8","https://images.pokemontcg.io/swsh35/8.png","Incineroar V"],["sv4-191","https://images.pokemontcg.io/sv4/191.png","Wimpod"],["sv5-175","https://images.pokemontcg.io/sv5/175.png","Mudsdale"],["sm10-19","https://images.pokemontcg.io/sm10/19.png","Kartana"],["cel25-13","https://images.pokemontcg.io/cel25/13.png","Cosmog"],["sm12-20","https://images.pokemontcg.io/sm12/20.png","Decidueye"],["sv8-200","https://images.pokemontcg.io/sv8/200.png","Bruxish"],["sm1-15","https://images.pokemontcg.io/sm1/15.png","Lurantis-GX"],["me5-94","https://images.scrydex.com/pokemon/me5-94/small","Toucannon"],["sv6pt5-65","https://images.pokemontcg.io/sv6pt5/65.png","Tapu Bulu"],["swsh11-45","https://images.pokemontcg.io/swsh11/45.png","Hisuian Basculegion"],["me5-117","https://images.scrydex.com/pokemon/me5-117/small","Morpeko ex"],["sv10-205","https://images.pokemontcg.io/sv10/205.png","Arven's Greedent"],["swsh11-81","https://images.pokemontcg.io/swsh11/81.png","Spectrier"],["sv8-211","https://images.pokemontcg.io/sv8/211.png","Appletun"],["swsh45-56","https://images.pokemontcg.io/swsh45/56.png","Indeedee"],["me2pt5-287","https://images.scrydex.com/pokemon/me2pt5-287/small","Marnie's Grimmsnarl ex"],["sv10-198","https://images.pokemontcg.io/sv10/198.png","Team Rocket's Orbeetle"],["swsh35-20","https://images.pokemontcg.io/swsh35/20.png","Hatterene"],["swsh3-116","https://images.pokemontcg.io/swsh3/116.png","Eternatus V"],["swsh1-14","https://images.pokemontcg.io/swsh1/14.png","Rillaboom"],["swsh7-16","https://images.pokemontcg.io/swsh7/16.png","Eldegoss"],["swsh2-95","https://images.pokemontcg.io/swsh2/95.png","Galarian Sirfetch'd"],["me5-92","https://images.scrydex.com/pokemon/me5-92/small","Thievul"],["sv2-258","https://images.pokemontcg.io/sv2/258.png","Skeledirge ex"],["sv6-170","https://images.pokemontcg.io/sv6/170.png","Dipplin"],["sv1-200","https://images.pokemontcg.io/sv1/200.png","Dolliv"],["sv8pt5-152","https://images.pokemontcg.io/sv8pt5/152.png","Wellspring Mask Ogerpon ex"],["sv2-229","https://images.pokemontcg.io/sv2/229.png","Dudunsparce"],["sv6-171","https://images.pokemontcg.io/sv6/171.png","Poltchageist"],["me1-145","https://images.pokemontcg.io/me1/145.png","Houndstone"],["me2pt5-231","https://images.scrydex.com/pokemon/me2pt5-231/small","Iono's Wattrel"],["me55-147","https://images.scrydex.com/pokemon/me55-147/small","Fuecoco ex"],["sv6pt5-91","https://images.pokemontcg.io/sv6pt5/91.png","Munkidori ex"],["sv4pt5-224","https://images.pokemontcg.io/sv4pt5/224.png","Wugtrio"],["sv6pt5-90","https://images.pokemontcg.io/sv6pt5/90.png","Okidogi ex"],["sv1-207","https://images.pokemontcg.io/sv1/207.png","Dondozo"],["sv2-262","https://images.pokemontcg.io/sv2/262.png","Tinkaton ex"]];
// James's favourites, shown as a fanned hand of cards on the search page.
const FAVS = [
  ['me55-154', 'https://images.scrydex.com/pokemon/me55-154/large', 'Gengar ex'],
  ['me2pt5-284', 'https://images.scrydex.com/pokemon/me2pt5-284/large', 'Mega Gengar ex'],
  ['me2-125', 'https://images.pokemontcg.io/me2/125_hires.png', 'Mega Charizard X ex'],
  ['swsh12-186', 'https://images.pokemontcg.io/swsh12/186_hires.png', 'Lugia V'],
  ['me55-151', 'https://images.scrydex.com/pokemon/me55-151/large', 'Mewtwo ex'],
];
const decoImg = ([id, url, name], cls = '') => `<img class="${cls}" src="${esc(url)}" alt="${esc(name)}" title="${esc(name)}" loading="lazy" referrerpolicy="no-referrer" decoding="async" data-deco="${esc(id)}" onerror="this.remove()">`;
function renderDeco() {
  const fan = $('#fan');
  if (fan) fan.innerHTML = FAVS.map((f, k) => `<button type="button" class="fcard" style="--k:${k - 2}" data-fav="${esc(f[0])}" aria-label="Show ${esc(f[2])}">${decoImg(f)}</button>`).join('');
  // A different parade of Pokemon from every generation each visit.
  const pick = [...PARADE].sort(() => Math.random() - 0.5).slice(0, 36);
  const rows = [pick.slice(0, 18), pick.slice(18)];
  const band = $('#parade');
  if (band) band.innerHTML = rows.map((r, k) => `<div class="prow${k ? ' rev' : ''}"><div class="ptrack">${[...r, ...r].map(p => decoImg(p)).join('')}</div></div>`).join('');
}
async function showCard(id) {
  show('search');
  try {
    if (!S.cache[id]) await fetchCardsById([id]);
    if (!S.results.includes(id)) S.results.unshift(id);
    S.sel = id; renderResults();
    $('#detail').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  } catch (e) { $('#smore').innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
}
document.addEventListener('click', e => {
  const f = e.target.closest('[data-fav]'); if (f) return showCard(f.dataset.fav);
  const d = e.target.closest('#parade [data-deco]'); if (d) showCard(d.dataset.deco);
});


/* ---------- binders (sub-collections) ---------- */
// A binder is a named group inside your collection. A card can be in several binders; "All cards" is the whole portfolio.
function saveBinders() {
  save('binders', S.binders);
  if (FB.user) FB.fs.setDoc(FB.fs.doc(FB.db, 'users', FB.user.uid), { binders: JSON.stringify(S.binders) }, { merge: true }).catch(e => cloudMsg(e.message, true));
}
function addBinder(name) { const b = { id: 'b' + uid(), name: name.slice(0, 40) }; S.binders.push(b); saveBinders(); return b; }
function renderBinders() {
  const box = $('#binders'); if (!box) return;
  const L = fullList(), bs = viewBinders(), mine = !FB.viewing;
  const count = id => L.filter(i => !id || (i.binders || []).includes(id)).reduce((a, i) => a + (+i.qty || 1), 0);
  const cur = bs.find(b => b.id === S.binder);
  box.innerHTML = `<div class="btabs">
      <button type="button" class="btab${!S.binder ? ' on' : ''}" data-binder="">All cards <span>${count('')}</span></button>
      ${bs.map(b => `<button type="button" class="btab${S.binder === b.id ? ' on' : ''}" data-binder="${esc(b.id)}">${esc(b.name)} <span>${count(b.id)}</span></button>`).join('')}
      ${mine ? '<button type="button" class="btab add" data-newbinder>+ New binder</button>' : ''}
    </div>
    <form class="bform" id="bform" hidden><input name="n" type="text" maxlength="40" placeholder="Binder name, e.g. National Dex" aria-label="Binder name"><button class="primary" type="submit">Create</button><button class="ghost" type="button" data-bcancel>Cancel</button></form>
    ${mine && cur ? `<div class="bmeta"><span class="muted small">Showing only the "${esc(cur.name)}" binder. Totals and the graph cover just these cards. Cards you add while here go into it.</span>
      <button class="linkbtn" type="button" data-brename>Rename</button> <button class="linkbtn" type="button" data-bdelete>Delete binder</button></div>` : ''}`;
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-binder]');
  if (t) { S.binder = t.dataset.binder; renderCollection(); return; }
  if (e.target.closest('[data-newbinder]')) { const f = $('#bform'); f.hidden = false; f.dataset.mode = 'new'; f.n.value = ''; f.n.focus(); return; }
  if (e.target.closest('[data-bcancel]')) { $('#bform').hidden = true; return; }
  if (e.target.closest('[data-brename]')) { const f = $('#bform'); f.hidden = false; f.dataset.mode = 'rename'; f.n.value = S.binders.find(b => b.id === S.binder)?.name || ''; f.querySelector('.primary').textContent = 'Rename'; f.n.focus(); return; }
  const del = e.target.closest('[data-bdelete]');
  if (del) {
    if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Tap again to delete (cards stay in All cards)'; return; }
    const id = S.binder; S.binders = S.binders.filter(b => b.id !== id); saveBinders();
    for (const i of S.coll.filter(i => (i.binders || []).includes(id))) saveItem({ ...i, binders: i.binders.filter(x => x !== id) });
    S.binder = ''; renderCollection();
  }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'bform') return;
  e.preventDefault();
  const name = e.target.n.value.trim(); if (!name) return;
  if (e.target.dataset.mode === 'rename') { const b = S.binders.find(x => x.id === S.binder); if (b) { b.name = name.slice(0, 40); saveBinders(); } }
  else S.binder = (S.binders.find(x => x.name.toLowerCase() === name.toLowerCase()) || addBinder(name)).id;
  renderCollection();
});


/* ---------- set checklists ---------- */
S.setIndex = null; S.setCards = {}; S.openSet = null;
async function loadSetIndex() {
  if (S.setIndex) return S.setIndex;
  try { const r = await fetch('data/sets.json'); S.setIndex = r.ok ? await r.json() : []; } catch { S.setIndex = []; }
  return S.setIndex;
}
async function loadSetCards(id) {
  if (!S.setCards[id]) { try { const r = await fetch('data/sets/' + encodeURIComponent(id) + '.json'); S.setCards[id] = r.ok ? await r.json() : []; } catch { S.setCards[id] = []; } }
  return S.setCards[id];
}
function ownedIds() { const m = new Map(); for (const i of S.coll) m.set(i.cardId, (m.get(i.cardId) || 0) + (+i.qty || 1)); return m; }
// A card counts toward the main set when its number is within the printed total; secret rares count toward the master set.
const inMain = (num, printed) => { const n = parseInt(String(num).replace(/^\D+/, ''), 10); return /^\d+$/.test(String(num)) && n <= printed; };
function setStats(s, owned) {
  const got = [...owned.keys()].filter(id => setIdOf(id) === s.id);
  const cards = S.setCards[s.id];
  let main = null;
  if (cards) main = cards.filter(c => owned.has(c[0]) && inMain(c[2], s.printed)).length;
  return { have: got.length, main, pct: s.total ? got.length / s.total * 100 : 0 };
}
const bar = (pct, cls = '') => `<div class="pbar ${cls}" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${Math.min(100, pct).toFixed(1)}%"></span></div>`;
async function renderSets() {
  const idx = await loadSetIndex(), owned = ownedIds();
  if (S.openSet) return renderSetView(S.openSet);
  $('#setlist').hidden = false; $('#setview').hidden = true;
  const f = $('#sfilter').value.toLowerCase().trim(), started = $('#sstarted').checked;
  const rows = idx.map(s => ({ s, st: setStats(s, owned) })).filter(({ s, st }) => (!f || (s.name + ' ' + s.series).toLowerCase().includes(f)) && (!started || st.have));
  const startedN = idx.filter(s => setStats(s, owned).have).length, done = idx.filter(s => { const st = setStats(s, owned); return st.have && st.have >= s.total; }).length;
  $('#setsum').innerHTML = `<div><strong>${idx.length}</strong><span class="muted small">English sets</span></div><div><strong>${startedN}</strong><span class="muted small">started</span></div><div><strong>${done}</strong><span class="muted small">master sets complete</span></div><div><strong>${owned.size}</strong><span class="muted small">different cards owned</span></div>`;
  const groups = [];
  for (const r of rows) { let g = groups.find(x => x.name === r.s.series); if (!g) groups.push(g = { name: r.s.series, rows: [] }); g.rows.push(r); }
  $('#sgroups').innerHTML = groups.length ? groups.map(g => `<h2 class="series">${esc(g.name)}</h2><div class="sgrid">${g.rows.map(({ s, st }) => `
    <button type="button" class="setcard${st.have ? ' started' : ''}${st.have >= s.total ? ' done' : ''}" data-set="${esc(s.id)}">
      <span class="slogo">${httpsUrl(s.logo) ? `<img src="${esc(s.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>
      <span class="sname">${esc(s.name)}</span>
      <span class="muted small">${esc((s.date || '').slice(0, 4))} · ${s.printed} cards${s.total > s.printed ? ` + ${s.total - s.printed} secret` : ''}</span>
      ${bar(st.pct, st.have >= s.total ? 'full' : '')}
      <span class="small"><b>${st.have}</b> / ${s.total} (${st.pct.toFixed(0)}%)</span>
    </button>`).join('')}</div>`).join('') : '<p class="muted">No sets match.</p>';
}
async function renderSetView(id) {
  const s = (await loadSetIndex()).find(x => x.id === id); if (!s) { S.openSet = null; return renderSets(); }
  $('#setlist').hidden = true; const box = $('#setview'); box.hidden = false;
  box.innerHTML = '<p class="muted">Loading checklist…</p>';
  const cards = await loadSetCards(id), owned = ownedIds();
  const have = cards.filter(c => owned.has(c[0])).length, mainHave = cards.filter(c => owned.has(c[0]) && inMain(c[2], s.printed)).length;
  const mode = S.setMode || 'all';
  const show = cards.filter(c => mode === 'all' || (mode === 'have' ? owned.has(c[0]) : !owned.has(c[0])));
  box.innerHTML = `
    <button class="ghost" type="button" data-setback>← All sets</button>
    <div class="shead">
      ${httpsUrl(s.logo) ? `<img src="${esc(s.logo)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
      <div><h2>${esc(s.name)}</h2><div class="muted small">${esc(s.series)} · released ${esc(s.date || '')}</div></div>
    </div>
    <div class="sprog">
      <div><span class="small">Main set</span>${bar(mainHave / s.printed * 100, mainHave >= s.printed ? 'full' : '')}<b>${mainHave} / ${s.printed}</b></div>
      <div><span class="small">Master set (with secret rares)</span>${bar(have / s.total * 100, have >= s.total ? 'full' : '')}<b>${have} / ${s.total}</b></div>
    </div>
    <div class="ranges" role="group" aria-label="Show">${[['all', 'All'], ['need', 'Missing'], ['have', 'Owned']].map(([k, l]) => `<button type="button" class="rng${mode === k ? ' on' : ''}" data-smode="${k}">${l}</button>`).join('')}</div>
    <div class="cgrid">${show.map(c => { const n = owned.get(c[0]); return `
      <button type="button" class="ccell${n ? ' own' : ''}" data-ccard="${esc(c[0])}" style="--t:${TYPE[c[5]] || '#b9b2a2'}" title="${esc(c[1])} ${esc(c[2])}">
        <img src="${esc(httpsUrl(c[4]))}" alt="${esc(c[1])}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">
        <span class="cnum">#${esc(c[2])}</span>${n ? `<span class="tick" aria-label="owned">✓${n > 1 ? ' ×' + n : ''}</span>` : ''}
        <span class="cname">${esc(c[1])}</span>
      </button>`; }).join('')}</div>`;
}
document.addEventListener('click', e => {
  const s = e.target.closest('[data-set]'); if (s) { S.openSet = s.dataset.set; renderSets(); scrollTo(0, 0); return; }
  if (e.target.closest('[data-setback]')) { S.openSet = null; renderSets(); return; }
  const m = e.target.closest('[data-smode]'); if (m) { S.setMode = m.dataset.smode; renderSetView(S.openSet); return; }
  const c = e.target.closest('[data-ccard]');
  if (c) {
    const id = c.dataset.ccard, mine = S.coll.find(i => i.cardId === id);
    (async () => {
      try { if (!S.cache[id]) await fetchCardsById([id]); } catch (err) { console.warn(err); }
      if (!S.cache[id]) return;
      openDialog(mine || null, id);
    })();
  }
});
$('#sfilter').addEventListener('input', () => renderSets());
$('#sstarted').addEventListener('change', () => renderSets());


/* ---------- condition / grading filter ---------- */
S.cf = { kind: 'all', cond: '', co: '' };
const isRaw = i => !i.grade || i.grade === 'Raw';
const company = g => String(g || '').split(' ')[0];
function condMatch(i) {
  const f = S.cf;
  if (f.kind === 'raw') return isRaw(i) && (!f.cond || (i.cond || 'NM') === f.cond);
  if (f.kind === 'graded') return !isRaw(i) && (!f.co || company(i.grade) === f.co);
  return true;
}
function renderCondFilters(base) {
  const box = $('#cfilters'); if (!box) return;
  const q = i => +i.qty || 1, sum = (a) => a.reduce((t, i) => t + q(i), 0), val = a => a.reduce((t, i) => t + (priceItem(i).est ?? 0) * q(i), 0);
  const raw = base.filter(isRaw), graded = base.filter(i => !isRaw(i));
  const chip = (attr, v, on, label, n) => `<button type="button" class="rng${on ? ' on' : ''}" ${attr}="${esc(v)}">${esc(label)} <span class="cn">${n}</span></button>`;
  const conds = Object.keys(COND).filter(k => raw.some(i => (i.cond || 'NM') === k));
  const cos = [...new Set(graded.map(i => company(i.grade)))].sort();
  box.innerHTML = `
    <div class="ranges kinds" role="group" aria-label="Raw or graded">
      ${chip('data-ckind', 'all', S.cf.kind === 'all', 'All', sum(base))}
      ${chip('data-ckind', 'raw', S.cf.kind === 'raw', 'Raw', sum(raw))}
      ${chip('data-ckind', 'graded', S.cf.kind === 'graded', 'Graded', sum(graded))}
    </div>
    ${S.cf.kind === 'raw' && conds.length ? `<div class="ranges sub" role="group" aria-label="Condition">${chip('data-ccond', '', !S.cf.cond, 'Any condition', sum(raw))}${conds.map(k => chip('data-ccond', k, S.cf.cond === k, COND_NAMES[k], sum(raw.filter(i => (i.cond || 'NM') === k)))).join('')}</div>` : ''}
    ${S.cf.kind === 'graded' && cos.length ? `<div class="ranges sub" role="group" aria-label="Grading company">${chip('data-cco', '', !S.cf.co, 'Any company', sum(graded))}${cos.map(k => chip('data-cco', k, S.cf.co === k, k, sum(graded.filter(i => company(i.grade) === k)))).join('')}</div>` : ''}
    <div class="split small"><span><b>Raw</b> ${sum(raw)} cards · ${aud(val(raw))}</span><span><b>Graded</b> ${sum(graded)} cards · ${aud(val(graded))}</span></div>`;
}
document.addEventListener('click', e => {
  const k = e.target.closest('[data-ckind]'); if (k) { S.cf = { kind: k.dataset.ckind, cond: '', co: '' }; renderCollection(); return; }
  const c = e.target.closest('[data-ccond]'); if (c) { S.cf.cond = c.dataset.ccond; renderCollection(); return; }
  const o = e.target.closest('[data-cco]'); if (o) { S.cf.co = o.dataset.cco; renderCollection(); }
});

/* ---------- start ---------- */
persist();
renderDeco();
show(location.hash.slice(1) || 'search');
(async () => {
  await Promise.all([loadFx(false), loadEbayFeed(), loadHistory()]);
  $('#fxline').textContent = `Prices in AUD at ${S.fx.usd.toFixed(4)} AUD per USD (${S.fx.date}).`;
  try { await refreshCollection(false); } catch (e) { status(e.message); }
  if (!$('#v-collection').hidden) renderCollection();
  renderResults();
})();
cloudInit();
}
