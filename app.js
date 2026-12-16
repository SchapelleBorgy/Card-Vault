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
  results: [], page: 1, lastQ: null,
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
  if (!S.fx) S.fx = { usd: 1.55, eur: 1.68, date: 'fallback estimate', fetchedAt: 0 };
  return S.fx;
}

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

async function refreshCollection(force) {
  const ids = [...new Set(S.coll.map(i => i.cardId))].filter(id => force || !S.cache[id] || Date.now() - S.cache[id].t > STALE);
  if (!ids.length) return 0;
  status(`Updating prices for ${ids.length} card${ids.length > 1 ? 's' : ''}…`);
  let done = 0;
  for (let i = 0; i < ids.length; i += 40) {
    const chunk = ids.slice(i, i + 40);
    const j = await api({ q: chunk.map(id => `id:"${id}"`).join(' OR '), pageSize: 250 });
    cacheCards(j.data || []); done += chunk.length;
    status(`Updated ${done} of ${ids.length}…`);
  }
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
  const k = item.cardId + '|' + (item.grade || 'Raw');
  return S.ebay?.items?.[k] || null;
}

function priceItem(item) {
  const c = S.cache[item.cardId]?.c;
  const fx = S.fx || { usd: 1.55, eur: 1.68 };
  const raw = !item.grade || item.grade === 'Raw';
  const m = (raw ? (COND[item.cond] ?? 1) : 1) * (1 + (num(S.settings.importPct) || 0) / 100);
  const u = tcgUsd(c, item.variant), e = cmEur(c, item.variant);
  const feed = ebayFeedFor(item);
  const src = {
    tcg: u != null ? u * fx.usd * m : null,
    cm: e != null ? e * fx.eur * m : null,
    ebay: num(item.ebay) ?? (feed && feed.kind === 'sold' ? feed.median : null),
    ebayAsk: feed && feed.kind === 'asking' ? feed.median : null,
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
  if (t) parts.push(`name:"${t}*"`);
  const st = set.replace(/["\\]/g, '').trim();
  if (st) parts.push(`set.name:"*${st}*"`);
  return parts.join(' ');
}

async function search(page = 1) {
  const text = $('#q').value, set = $('#qset').value;
  if (!text.trim() && !set.trim()) return;
  const q = buildQuery(text, set);
  S.lastQ = q; S.page = page;
  const box = $('#results');
  if (page === 1) { box.innerHTML = ''; S.results = []; }
  $('#smore').innerHTML = '<span class="muted">Searching…</span>';
  try {
    const j = await api({ q, pageSize: 36, page, orderBy: '-set.releaseDate' });
    const cards = j.data || [];
    cacheCards(cards);
    S.results.push(...cards.map(c => c.id));
    if (page === 1) S.sel = S.results[0] || null;
    renderResults();
    const more = j.totalCount > page * 36;
    $('#smore').innerHTML = !S.results.length ? '<span class="muted">No cards found. Try fewer words, or leave out the set.</span>'
      : more ? '<button class="ghost" id="more" type="button">Show more</button>' : `<span class="muted small">${S.results.length} cards</span>`;
  } catch (e) { $('#smore').innerHTML = `<span class="bad">${esc(e.message)}</span>`; }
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
    <img src="${esc(httpsUrl(c.imgL || c.img))}" alt="${esc(c.name)}">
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
    </div>`;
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
      <img loading="lazy" src="${esc(httpsUrl(c.img))}" alt="${esc(c.name)}">
      <div class="muted small">${esc(c.set.name)} · ${esc(c.number)}${c.set.total ? '/' + esc(c.set.total) : ''}${c.rarity ? ' · ' + esc(c.rarity) : ''}</div>
      <div class="px">${u != null ? aud(u * fx.usd) : '<span class="muted small">No TCGplayer price</span>'}</div>
      <div class="small ${owned ? 'good' : 'muted'}">${owned ? '✔ In your collection (' + owned + ')' : 'Not in your collection'}</div>
      <button class="add" type="button" data-add="${esc(id)}">Add to collection</button>
    </article>`;
  }).join('');
}

/* ---------- collection ---------- */
function persist() { save('collection', S.coll); $('#count').textContent = S.coll.reduce((a, i) => a + (+i.qty || 1), 0); }

function renderCollection() {
  const f = $('#cfilter').value.toLowerCase().trim();
  const rows = S.coll.map(i => ({ i, p: priceItem(i) }))
    .filter(({ i, p }) => !f || [p.card?.name, p.card?.set?.name, i.notes, i.grade].join(' ').toLowerCase().includes(f));
  const by = $('#csort').value;
  const qty = i => +i.qty || 1;
  rows.sort((a, b) => by === 'name' ? (a.p.card?.name || '').localeCompare(b.p.card?.name || '')
    : by === 'set' ? (b.p.card?.set?.date || '').localeCompare(a.p.card?.set?.date || '') || (parseInt(a.p.card?.number) - parseInt(b.p.card?.number))
    : by === 'added' ? b.i.added - a.i.added
    : by === 'gain' ? ((b.p.est ?? 0) - (num(b.i.cost) ?? b.p.est ?? 0)) * qty(b.i) - ((a.p.est ?? 0) - (num(a.i.cost) ?? a.p.est ?? 0)) * qty(a.i)
    : (b.p.est ?? 0) * qty(b.i) - (a.p.est ?? 0) * qty(a.i));

  let tv = 0, tc = 0, tq = 0, costed = 0;
  for (const { i, p } of S.coll.map(i => ({ i, p: priceItem(i) }))) {
    tv += (p.est ?? 0) * qty(i); tq += qty(i);
    if (num(i.cost) != null) { tc += num(i.cost) * qty(i); costed += (p.est ?? 0) * qty(i); }
  }
  $('#tval').textContent = aud(tv); $('#tcost').textContent = aud(tc); $('#tqty').textContent = tq;
  const g = costed - tc; const ge = $('#tgain'); ge.textContent = (g >= 0 ? '+' : '') + aud(g); ge.className = g >= 0 ? 'good' : 'bad';

  $('#clist').innerHTML = rows.length ? rows.map(({ i, p }) => {
    const c = p.card || { name: i.name, set: { name: i.setName }, number: i.number, img: i.img };
    const s = p.src;
    const ebayAge = i.ebay ? ago(i.ebayAt) : p.feed ? ago(Date.parse(S.ebay?.updated)) : '';
    const colAge = i.collectr ? ago(i.collectrAt) : '';
    const old = t => t && Date.now() - t > 30 * DAY;
    return `<article class="item" style="--t:${tcol(p.card)}">
      <img loading="lazy" src="${esc(httpsUrl(c.img))}" alt="">
      <div>
        <div><b>${esc(c.name)}</b> <span class="muted small">${esc(c.set?.name)} · ${esc(c.number)}</span></div>
        <div class="small muted">${esc(VARIANT_NAMES[i.variant] || i.variant || '')} · ${p.raw ? esc(COND_NAMES[i.cond] || 'Near Mint') : '<b>' + esc(i.grade) + '</b>'} · qty ${qty(i)}${num(i.cost) != null ? ' · paid ' + aud(num(i.cost)) : ''}</div>
        <div class="srcs">
          <span>TCGplayer <b>${aud(s.tcg)}</b></span>
          <span>Cardmarket <b>${aud(s.cm)}</b></span>
          <span class="${old(i.ebayAt) ? 'stale' : ''}">eBay AU sold <b>${aud(s.ebay)}</b>${ebayAge ? ' (' + esc(ebayAge) + ')' : ''}</span>
          ${s.ebayAsk != null ? `<span>eBay AU asking <b>${aud(s.ebayAsk)}</b></span>` : ''}
          <span class="${old(i.collectrAt) ? 'stale' : ''}">Collectr <b>${aud(s.collectr)}</b>${colAge ? ' (' + esc(colAge) + ')' : ''}</span>
        </div>
      </div>
      <div class="val"><strong>${aud(p.est)}</strong>${qty(i) > 1 ? `<span class="small muted">${aud((p.est ?? 0) * qty(i))} total</span><br>` : ''}<button class="ghost" type="button" data-edit="${esc(i.id)}">Edit</button></div>
    </article>`;
  }).join('') : `<p class="muted">${S.coll.length ? 'Nothing matches that filter.' : 'Your collection is empty. Search for a card and add it.'}</p>`;
  const lr = load('lastRefresh', 0);
  status(`Prices last updated ${ago(lr)}${S.fx?.date ? ' · exchange rate ' + (S.fx.usd || 0).toFixed(4) + ' AUD per USD (' + S.fx.date + ')' : ''}${S.ebay?.updated ? ' · eBay AU feed ' + ago(Date.parse(S.ebay.updated)) : ''}`);
}
function status(t) { $('#cstatus').textContent = t; }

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
    <div class="dhead"><img src="${esc(httpsUrl(c.img))}" alt="">
      <div><h3>${esc(c.name)}</h3><div class="muted small">${esc(c.set.name)} · ${esc(c.number)}${c.set.total ? '/' + esc(c.set.total) : ''} · ${esc(c.rarity || '')}</div>
      <div class="links">
        ${httpsUrl(c.tcg?.url) ? `<a href="${esc(c.tcg.url)}" target="_blank" rel="noopener">TCGplayer</a>` : ''}
        <a href="${esc(ebayUrl(c, item.grade))}" target="_blank" rel="noopener" id="ebl">eBay AU sold listings</a>
        ${httpsUrl(c.cm?.url) ? `<a href="${esc(c.cm.url)}" target="_blank" rel="noopener">Cardmarket</a>` : ''}
      </div>
      <div class="muted small">TCGplayer updated ${esc(c.tcg?.updatedAt || '–')}</div></div></div>
    <table class="ptable"><tbody>${rowsT}${rowsC}</tbody></table>
    <div class="two">
      <label class="field">Print<select name="variant">${vs.map(v => `<option value="${esc(v)}"${v === item.variant ? ' selected' : ''}>${esc(VARIANT_NAMES[v] || v)}</option>`).join('')}</select></label>
      <label class="field">Grading<select name="grade">${GRADES.map(g => `<option${g === item.grade ? ' selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <label class="field">Condition (raw cards)<select name="cond">${Object.keys(COND).map(k => `<option value="${k}"${k === item.cond ? ' selected' : ''}>${COND_NAMES[k]}</option>`).join('')}</select></label>
      <label class="field">Quantity<input name="qty" type="number" min="1" step="1" value="${esc(item.qty || 1)}"></label>
      <label class="field">I paid, per card (AUD)<input name="cost" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(item.cost ?? '')}"></label>
      <label class="field">eBay AU sold price (AUD)<input name="ebay" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Median of recent solds" value="${esc(item.ebay ?? '')}"></label>
      <label class="field">Collectr value (AUD)<input name="collectr" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(item.collectr ?? '')}"></label>
      <label class="field">Notes<input name="notes" type="text" value="${esc(item.notes ?? '')}"></label>
    </div>
    <p class="muted small">Leave the eBay box empty to use the daily eBay feed, if you've set it up. A typed value wins over the feed.</p>
    <div class="dact">
      ${isNew ? '<span></span>' : '<button class="del" type="button" id="dl">Remove</button>'}
      <span class="row gap"><button class="ghost" value="cancel" formnovalidate>Cancel</button><button class="primary" value="ok" id="dok">${isNew ? 'Add' : 'Save'}</button></span>
    </div>`;
  const dlg = $('#dlg');
  f.grade.addEventListener('change', () => { $('#ebl').href = ebayUrl(c, f.grade.value); });
  const del = $('#dl');
  if (del) del.addEventListener('click', () => { S.coll = S.coll.filter(x => x.id !== item.id); persist(); dlg.close(); renderCollection(); renderResults(); });
  dlg.onclose = () => {
    if (dlg.returnValue !== 'ok') return;
    const fd = new FormData(f), now = Date.now();
    const next = { ...item, variant: fd.get('variant'), grade: fd.get('grade'), cond: fd.get('cond'), qty: Math.max(1, parseInt(fd.get('qty')) || 1),
      cost: num(fd.get('cost')), notes: fd.get('notes') || '', name: c.name, setName: c.set.name, number: c.number, img: c.img };
    const eb = num(fd.get('ebay')), co = num(fd.get('collectr'));
    if (eb !== num(item.ebay)) { next.ebay = eb; next.ebayAt = eb != null ? now : null; }
    if (co !== num(item.collectr)) { next.collectr = co; next.collectrAt = co != null ? now : null; }
    const ix = S.coll.findIndex(x => x.id === item.id);
    if (ix >= 0) S.coll[ix] = next; else S.coll.push(next);
    persist(); renderCollection(); renderResults();
  };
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
  if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v);
}
for (const b of document.querySelectorAll('.tab')) b.addEventListener('click', () => show(b.dataset.view));
window.addEventListener('hashchange', () => show(location.hash.slice(1) || 'search'));

$('#sform').addEventListener('submit', e => { e.preventDefault(); search(1); });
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
  const h = ['Name', 'Set', 'Number', 'Print', 'Grade', 'Condition', 'Qty', 'Paid AUD', 'TCGplayer AUD', 'Cardmarket AUD', 'eBay AU AUD', 'Collectr AUD', 'Estimate AUD', 'Notes'];
  const q = v => { const s = v == null ? '' : typeof v === 'number' ? v.toFixed(2) : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lines = S.coll.map(i => { const p = priceItem(i), c = p.card || {}; return [c.name || i.name, c.set?.name || i.setName, c.number || i.number, VARIANT_NAMES[i.variant] || i.variant, i.grade, i.cond, i.qty, num(i.cost), p.src.tcg, p.src.cm, p.src.ebay, p.src.collectr, p.est, i.notes].map(q).join(','); });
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
    for (const it of items) if (it && typeof it.cardId === 'string' && !have.has(it.id)) { S.coll.push({ ...it, id: it.id || uid() }); added++; }
    persist(); msg(`Imported ${added} new entries.`);
    await refreshCollection(false).catch(() => {});
  } catch (err) { msg(err.message, true); }
  e.target.value = '';
});

/* ---------- start ---------- */
persist();
show(location.hash.slice(1) || 'search');
(async () => {
  await Promise.all([loadFx(false), loadEbayFeed()]);
  $('#fxline').textContent = `Prices in AUD at ${S.fx.usd.toFixed(4)} AUD per USD (${S.fx.date}).`;
  try { await refreshCollection(false); } catch (e) { status(e.message); }
  if (!$('#v-collection').hidden) renderCollection();
  renderResults();
})();
}
