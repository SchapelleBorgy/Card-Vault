// Daily price snapshot for cards in data/watchlist.json, so the app can draw 1 to 12 month trend graphs.
// Writes data/history.json: { updated, cards: { cardId: { variant: [[YYYY-MM-DD, AUD], ...], cm: [...] } } }
import { readFile, writeFile } from 'node:fs/promises';

const KEY = process.env.POKEMONTCG_API_KEY || '';
const OUT = 'data/history.json';
const MAX_DAYS = 400;
const today = new Date().toISOString().slice(0, 10);

async function fx() {
  for (const u of ['https://api.frankfurter.dev/v1/latest?base=USD&symbols=AUD,EUR', 'https://api.frankfurter.app/latest?from=USD&to=AUD,EUR']) {
    try { const r = await fetch(u); if (r.ok) { const j = await r.json(); if (j.rates?.AUD && j.rates?.EUR) return { usd: j.rates.AUD, eur: j.rates.AUD / j.rates.EUR }; } } catch {}
  }
  throw new Error('No exchange rate available today.');
}

async function main() {
  const watch = JSON.parse(await readFile('data/watchlist.json', 'utf8').catch(() => '[]'));
  const ids = [...new Set(watch.map(w => w.cardId).filter(Boolean))];
  if (!ids.length) { console.log('data/watchlist.json is empty. Skipping price history.'); return; }
  let hist = { cards: {} };
  try { hist = JSON.parse(await readFile(OUT, 'utf8')); hist.cards ||= {}; } catch {}
  const rate = await fx();
  const put = (id, key, val) => {
    if (val == null || isNaN(val)) return;
    const arr = ((hist.cards[id] ||= {})[key] ||= []);
    const v = +val.toFixed(2);
    if (arr.length && arr[arr.length - 1][0] === today) arr[arr.length - 1][1] = v; else arr.push([today, v]);
    if (arr.length > MAX_DAYS) arr.splice(0, arr.length - MAX_DAYS);
  };
  for (let i = 0; i < ids.length; i += 40) {
    const chunk = ids.slice(i, i + 40);
    const u = 'https://api.pokemontcg.io/v2/cards?' + new URLSearchParams({ q: chunk.map(id => `id:"${id}"`).join(' OR '), pageSize: '250' });
    const r = await fetch(u, { headers: KEY ? { 'X-Api-Key': KEY } : {} });
    if (!r.ok) { console.log(`Card API answered ${r.status}; keeping existing history for this batch.`); continue; }
    for (const c of (await r.json()).data || []) {
      for (const [variant, p] of Object.entries(c.tcgplayer?.prices || {})) put(c.id, variant, (p.market ?? p.mid) != null ? (p.market ?? p.mid) * rate.usd : null);
      const t = c.cardmarket?.prices?.trendPrice;
      put(c.id, 'cm', t != null ? t * rate.eur : null);
    }
  }
  hist.updated = new Date().toISOString();
  await writeFile(OUT, JSON.stringify(hist) + '\n');
  console.log(`Saved today's prices for ${ids.length} cards.`);
}
main().catch(e => { console.error(e); process.exit(1); });
