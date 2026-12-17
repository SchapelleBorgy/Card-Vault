// Price history for every English Pokemon card, kept on the `history` branch (one commit, so the repo doesn't grow).
//
// Daily: today's TCGplayer market price for every card, from tcgcsv.com (a free daily mirror of TCGplayer prices).
// Backfill: BACKFILL_DAYS=N downloads tcgcsv's daily archives for the past N days (available back to Feb 2024),
// once. Archives already stored are never downloaded again, as tcgcsv asks.
//
// Output, in $HDIR (default hist/h):
//   meta.json            { start, updated, filled: [dates] }
//   map.json             { pokemontcgCardId: tcgplayerProductId }
//   fx.json              { start, aud: [AUD per USD x 10000, one per day] }
//   sets/<setId>.json    { start, c: { cardId: { variant: [USD cents or null, one per day] } } }
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const HDIR = process.env.HDIR || 'hist/h';
const KEY = process.env.POKEMONTCG_API_KEY || '';
const BACKFILL = Math.min(parseInt(process.env.BACKFILL_DAYS || '0') || 0, 395);
const KEEP = 400;
const UA = 'CardVault/1.0 (personal collection tracker)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DAY = 864e5;
const iso = d => new Date(d).toISOString().slice(0, 10);
const dayIdx = (start, d) => Math.round((Date.parse(d) - Date.parse(start)) / DAY);

const SUB = { 'Normal': 'normal', 'Holofoil': 'holofoil', 'Reverse Holofoil': 'reverseHolofoil', '1st Edition Holofoil': '1stEditionHolofoil',
  '1st Edition': '1stEditionNormal', '1st Edition Normal': '1stEditionNormal', 'Unlimited': 'unlimited', 'Unlimited Holofoil': 'unlimitedHolofoil' };
const subKey = s => SUB[s] || s.replace(/\s+(\w)/g, (_, c) => c.toUpperCase()).replace(/^\w/, c => c.toLowerCase());

async function getJson(url, opts = {}, tries = 5) {
  for (let t = 1; ; t++) {
    try {
      const r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, ...(opts.headers || {}) } });
      if (r.ok) return r.json();
      if (r.status === 404) return null;
      throw new Error(`${r.status} ${url}`);
    } catch (e) {
      if (t >= tries) throw e;
      await sleep(2000 * t);
    }
  }
}
const readJson = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };

// ---------- 1. every English card ----------
// The card list comes from the Pokemon TCG API's own open data repo on GitHub (reliable, one download),
// topped up with the newest cards from the API itself when it answers.
async function allCards() {
  const dir = '/tmp/ptcg-data';
  await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
  const r = await fetch('https://codeload.github.com/PokemonTCG/pokemon-tcg-data/tar.gz/refs/heads/master', { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error('Could not download card data: ' + r.status);
  await writeFile(`${dir}.tgz`, Buffer.from(await r.arrayBuffer()));
  execFileSync('tar', ['-xzf', `${dir}.tgz`, '-C', dir, '--strip-components=1']);
  const sets = new Map((await readJson(`${dir}/sets/en.json`, [])).map(s => [s.id, s]));
  const out = new Map();
  for (const f of await readdir(`${dir}/cards/en`)) {
    const sid = f.replace(/\.json$/, '');
    for (const c of await readJson(`${dir}/cards/en/${f}`, [])) out.set(c.id, { id: c.id, name: c.name, number: c.number, set: { id: sid, name: sets.get(sid)?.name } });
  }
  console.log(`Cards from data repo: ${out.size}`);
  try {
    for (let page = 1; page <= 4; page++) {
      const j = await getJson('https://api.pokemontcg.io/v2/cards?' + new URLSearchParams({ page, pageSize: 100, orderBy: '-set.releaseDate', select: 'id,name,number,set' }),
        { headers: KEY ? { 'X-Api-Key': KEY } : {} }, 3);
      let added = 0;
      for (const c of j?.data || []) if (!out.has(c.id)) { out.set(c.id, { id: c.id, name: c.name, number: c.number, set: { id: c.set.id, name: c.set.name } }); added++; }
      if (!added) break;
      await sleep(2100);
    }
  } catch (e) { console.log('Newest-cards top-up skipped: ' + e.message); }
  for (const c of out.values()) c.tcgplayer = { url: `https://prices.pokemontcg.io/tcgplayer/${c.id}` };
  console.log(`Cards: ${out.size}`);
  return [...out.values()];
}

// ---------- 2. card -> TCGplayer product id ----------
async function resolveProduct(url) {
  let u = url;
  for (let hop = 0; hop < 4 && u; hop++) {
    const m = u.match(/tcgplayer\.com\/product\/(\d+)/i);
    if (m) return +m[1];
    try {
      const r = await fetch(u, { redirect: 'manual', headers: { 'User-Agent': UA } });
      const loc = r.headers.get('location');
      if (!loc) return null;
      u = new URL(loc, u).href;
    } catch { return null; }
  }
  return null;
}
async function buildMap(cards, map) {
  const todo = cards.filter(c => !(c.id in map) && c.tcgplayer?.url);
  console.log(`Matching ${todo.length} new cards to TCGplayer products…`);
  let i = 0, found = 0;
  const worker = async () => {
    while (i < todo.length) {
      const c = todo[i++];
      const pid = await resolveProduct(c.tcgplayer.url);
      if (pid) { map[c.id] = pid; found++; }
      await sleep(120);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`Matched ${found} by link.`);
}

// ---------- 3. tcgcsv: groups, today's prices, products for fallback matching ----------
async function tcgcsvToday() {
  const groups = (await getJson('https://tcgcsv.com/tcgplayer/3/groups'))?.results || [];
  const price = new Map(), groupOf = new Map();
  for (const g of groups) {
    const j = await getJson(`https://tcgcsv.com/tcgplayer/3/${g.groupId}/prices`);
    for (const p of j?.results || []) {
      groupOf.set(p.productId, g.groupId);
      if (p.marketPrice != null) (price.get(p.productId) || price.set(p.productId, {}).get(p.productId))[p.subTypeName] = p.marketPrice;
    }
    await sleep(110);
  }
  let date = iso(Date.now());
  try { const t = await (await fetch('https://tcgcsv.com/last-updated.txt', { headers: { 'User-Agent': UA } })).text(); const d = new Date(t.trim()); if (!isNaN(d)) date = iso(d); } catch {}
  console.log(`tcgcsv: ${groups.length} groups, ${price.size} priced products, dated ${date}`);
  return { price, groupOf, date, groups };
}
// Cards TCGplayer lists that the Pokemon TCG data doesn't have (promos, brand-new sets): every single card
// (a product with a card number) whose product isn't matched to a known card.
async function buildExtras(today, map) {
  const mapped = new Set(Object.values(map));
  const extras = [];
  for (const g of today.groups) {
    const prods = (await getJson(`https://tcgcsv.com/tcgplayer/3/${g.groupId}/products`))?.results || [];
    await sleep(110);
    for (const p of prods) {
      const num = (p.extendedData || []).find(e => e.name === 'Number')?.value;
      if (!num || mapped.has(p.productId)) continue;
      const prices = today.price.get(p.productId) || {};
      const rarity = (p.extendedData || []).find(e => e.name === 'Rarity')?.value || '';
      const name = String(p.name).replace(/\s*-\s*[\w/]+\s*$/, '').trim();
      extras.push({ id: `tcgp-${g.groupId}-${p.productId}`, pid: p.productId, name, number: String(num).split('/')[0], total: String(num).split('/')[1] || null,
        rarity, set: g.name, setId: `tcgp-${g.groupId}`, date: (g.publishedOn || '').slice(0, 10), img: p.imageUrl || '', url: p.url || '', prices });
    }
  }
  console.log(`Extra cards from TCGplayer not in the main database: ${extras.length}`);
  return extras;
}
const normNum = s => String(s || '').split('/')[0].trim().replace(/^0+(?=\w)/, '').toLowerCase();
async function fallbackMatch(cards, map, groupOf) {
  const bySet = new Map();
  for (const c of cards) (bySet.get(c.set.id) || bySet.set(c.set.id, []).get(c.set.id)).push(c);
  const productsCache = new Map();
  let found = 0;
  for (const [, list] of bySet) {
    const missing = list.filter(c => !(c.id in map));
    if (!missing.length) continue;
    const groups = new Set(list.filter(c => map[c.id]).map(c => groupOf.get(map[c.id])).filter(Boolean));
    if (!groups.size) continue;
    const prods = [];
    for (const g of groups) {
      if (!productsCache.has(g)) { productsCache.set(g, (await getJson(`https://tcgcsv.com/tcgplayer/3/${g}/products`))?.results || []); await sleep(110); }
      prods.push(...productsCache.get(g));
    }
    const taken = new Set(Object.values(map));
    for (const c of missing) {
      const first = c.name.toLowerCase().split(/\s+/)[0];
      const hit = prods.find(p => !taken.has(p.productId)
        && normNum((p.extendedData || []).find(e => e.name === 'Number')?.value) === normNum(c.number)
        && p.name.toLowerCase().includes(first));
      if (hit) { map[c.id] = hit.productId; taken.add(hit.productId); found++; }
    }
  }
  console.log(`Matched ${found} more by set and card number.`);
}

// ---------- 4. archives ----------
async function archiveDay(date) {
  const tmp = `/tmp/arch-${date}`;
  const file = `${tmp}.7z`;
  let r;
  for (let t = 1; ; t++) {
    r = await fetch(`https://tcgcsv.com/archive/tcgplayer/prices-${date}.ppmd.7z`, { headers: { 'User-Agent': UA } });
    if (r.status !== 429 || t > 6) break;
    // Throttled: tcgcsv blocks for about 10 minutes, so back off and try again.
    const wait = (parseInt(r.headers.get('retry-after')) || 120 * t) * 1000;
    console.log(`Archive ${date}: throttled, waiting ${Math.round(wait / 1000)}s`);
    await sleep(Math.min(wait, 660e3));
  }
  if (!r.ok) { console.log(`Archive ${date}: ${r.status}`); return r.status === 429 ? 'stop' : null; }
  await writeFile(file, Buffer.from(await r.arrayBuffer()));
  execFileSync('7z', ['x', '-y', `-o${tmp}`, file], { stdio: 'ignore' });
  const base = path.join(tmp, date, '3');
  const price = new Map();
  if (existsSync(base)) for (const g of await readdir(base)) {
    const f = path.join(base, g, 'prices');
    const j = await readJson(f, null);
    for (const p of j?.results || []) if (p.marketPrice != null) (price.get(p.productId) || price.set(p.productId, {}).get(p.productId))[p.subTypeName] = p.marketPrice;
  }
  await rm(tmp, { recursive: true, force: true }); await rm(file, { force: true });
  return price;
}

// ---------- 5. exchange rates ----------
async function fxSeries(start, end) {
  for (const base of ['https://api.frankfurter.dev/v1/', 'https://api.frankfurter.app/']) {
    const j = await getJson(`${base}${start}..${end}?from=USD&to=AUD`).catch(() => null);
    if (j?.rates) return j.rates;
  }
  return {};
}

async function main() {
  await mkdir(path.join(HDIR, 'sets'), { recursive: true });
  const meta = await readJson(path.join(HDIR, 'meta.json'), {});
  const map = await readJson(path.join(HDIR, 'map.json'), {});
  const filled = new Set(meta.filled || []);

  const cards = await allCards();
  const setOf = new Map(cards.map(c => [c.id, c.set.id]));
  await buildMap(cards, map);
  const today = await tcgcsvToday();
  await fallbackMatch(cards, map, today.groupOf);
  const extras = await buildExtras(today, map);
  for (const x of extras) setOf.set(x.id, x.setId);
  console.log(`Cards matched to TCGplayer: ${Object.keys(map).length} of ${cards.length}`);

  // Day grid: from start (oldest kept day) to today.
  const wanted = [];
  for (let k = BACKFILL; k >= 1; k--) wanted.push(iso(Date.parse(today.date) - k * DAY));
  let start = meta.start || today.date;
  if (wanted.length && wanted[0] < start) start = wanted[0];
  if (dayIdx(start, today.date) >= KEEP) start = iso(Date.parse(today.date) - (KEEP - 1) * DAY);
  const len = dayIdx(start, today.date) + 1;

  // Load existing set files, re-aligned to the new start.
  const sets = new Map();
  for (const f of await readdir(path.join(HDIR, 'sets')).catch(() => [])) {
    const j = await readJson(path.join(HDIR, 'sets', f), null); if (!j) continue;
    const shift = dayIdx(j.start, start);
    for (const id in j.c) for (const v in j.c[id]) {
      const arr = j.c[id][v];
      j.c[id][v] = shift >= 0 ? arr.slice(shift) : Array(-shift).fill(null).concat(arr);
    }
    sets.set(f.replace(/\.json$/, ''), j.c);
  }
  const put = (cardId, sub, idx, usd) => {
    if (idx < 0 || idx >= len || usd == null) return;
    const sid = setOf.get(cardId) || cardId.slice(0, cardId.lastIndexOf('-'));
    const c = sets.get(sid) || sets.set(sid, {}).get(sid);
    const arr = ((c[cardId] ||= {})[subKey(sub)] ||= []);
    while (arr.length < idx) arr.push(null);
    arr[idx] = Math.round(usd * 100);
  };
  const byProduct = new Map();
  for (const [id, pid] of Object.entries(map)) (byProduct.get(pid) || byProduct.set(pid, []).get(pid)).push(id);
  for (const x of extras) (byProduct.get(x.pid) || byProduct.set(x.pid, []).get(x.pid)).push(x.id);
  const apply = (date, price) => {
    const idx = dayIdx(start, date);
    for (const [pid, subs] of price) for (const id of byProduct.get(pid) || []) for (const [s, v] of Object.entries(subs)) put(id, s, idx, v);
    filled.add(date);
  };

  apply(today.date, today.price);
  let got = 0;
  for (const d of wanted) {
    if (filled.has(d) || d < start) continue;
    try {
      const p = await archiveDay(d);
      if (p === 'stop') { console.log('Still throttled; the rest will be filled on the next run.'); break; }
      if (p) { apply(d, p); got++; console.log(`Archive ${d}: ${p.size} products`); }
    } catch (e) { console.log(`Archive ${d} failed: ${e.message}`); }
    await sleep(2500);
  }
  if (BACKFILL) console.log(`Backfilled ${got} days.`);

  // Exchange rates for every day, carried forward over weekends and holidays.
  const rates = await fxSeries(start, today.date);
  const aud = []; let last = null;
  for (let k = 0; k < len; k++) { const d = iso(Date.parse(start) + k * DAY); if (rates[d]?.AUD) last = rates[d].AUD; aud.push(last != null ? Math.round(last * 1e4) : null); }
  const firstKnown = aud.find(x => x != null); for (let k = 0; k < len && aud[k] == null; k++) aud[k] = firstKnown ?? null;

  await rm(path.join(HDIR, 'sets'), { recursive: true, force: true });
  await mkdir(path.join(HDIR, 'sets'), { recursive: true });
  let files = 0;
  for (const [sid, c] of sets) {
    for (const id in c) for (const v in c[id]) { const a = c[id][v]; a.length = Math.min(a.length, len); if (!a.some(x => x != null)) delete c[id][v]; }
    for (const id in c) if (!Object.keys(c[id]).length) delete c[id];
    if (!Object.keys(c).length) continue;
    await writeFile(path.join(HDIR, 'sets', `${sid}.json`), JSON.stringify({ start, c })); files++;
  }
  await writeFile(path.join(HDIR, 'fx.json'), JSON.stringify({ start, aud }));
  await writeFile(path.join(HDIR, 'map.json'), JSON.stringify(map));
  await writeFile(path.join(HDIR, 'extra.json'), JSON.stringify({ date: today.date, cards: extras.map(({ pid, ...x }) => x) }));
  await writeFile(path.join(HDIR, 'meta.json'), JSON.stringify({ start, updated: new Date().toISOString(), days: len, cards: Object.keys(map).length, filled: [...filled].filter(d => d >= start).sort() }));
  console.log(`Wrote ${files} set files covering ${len} days from ${start}.`);
}
main().catch(e => { console.error(e); process.exit(1); });
