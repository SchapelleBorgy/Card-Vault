// Daily eBay Australia price job. Runs in GitHub Actions (see .github/workflows/daily.yml).
// Reads data/watchlist.json, writes data/ebay-au.json. Does nothing harmful without keys.
import { readFile, writeFile } from 'node:fs/promises';

const ID = process.env.EBAY_CLIENT_ID, SECRET = process.env.EBAY_CLIENT_SECRET;
const OUT = 'data/ebay-au.json';
const CATEGORY = '183454'; // CCG Individual Cards
const GRADED = /\b(psa|bgs|cgc|beckett|tag|sgc|ace|graded|slab)\b/i;
const JUNK = /\b(proxy|custom|orica|fake|lot|bundle|choose|pick|digital|code card|replica|metal)\b/i;

const median = a => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

async function token(scope) {
  const r = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(`${ID}:${SECRET}`).toString('base64') },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope }),
  });
  if (!r.ok) return null;
  return (await r.json()).access_token;
}

async function get(url, tok) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + tok, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_AU', 'Accept-Language': 'en-AU' } });
  if (!r.ok) { const t = await r.text(); throw Object.assign(new Error(`${r.status} ${t.slice(0, 200)}`), { status: r.status }); }
  return r.json();
}

// eBay's ungraded card condition (descriptor 40001) to the app's condition codes.
function condOf(descs) {
  for (const d of descs || []) {
    if (d.name !== '40001' && !/card condition/i.test(d.name || '')) continue;
    for (const v of d.values || []) {
      const t = `${v.content || ''} ${v.value || ''}`;
      if (/400010|near mint/i.test(t)) return 'NM';
      if (/400015|400011|lightly|excellent/i.test(t)) return 'LP';
      if (/400016|400012|moderately|very good/i.test(t)) return 'MP';
      if (/400017|400013|heavily|poor/i.test(t)) return 'HP';
    }
  }
  return null;
}
function condFromTitle(t) {
  if (/\b(damaged|dmg|creased|heavily played)\b/i.test(t)) return 'HP';
  if (/\b(moderately played|mp)\b/i.test(t)) return 'MP';
  if (/\b(lightly played|lp|played)\b/i.test(t)) return 'LP';
  if (/\b(nm|near mint|mint|m\/nm|pack fresh)\b/i.test(t)) return 'NM';
  return null;
}
function trim(ok) {
  if (ok.length < 4) return ok;
  const m = median(ok.map(r => r.price));
  return ok.filter(r => r.price >= m * 0.5 && r.price <= m * 2);
}
function query(w) {
  const num = w.total ? `${w.number}/${w.total}` : w.number;
  return [w.name, num, w.grade !== 'Raw' ? w.grade : ''].filter(Boolean).join(' ');
}

// Keep only listings that are really this card, then drop price outliers.
function clean(rows, w) {
  const graded = w.grade !== 'Raw';
  const gradeRe = graded ? new RegExp('\\b' + w.grade.replace(/\s+/, '\\s*').replace('.', '\\.') + '\\b', 'i') : null;
  const numRe = new RegExp('(^|\\D)0*' + String(w.number).replace(/^0+/, '').replace(/[^\w]/g, '') + '(\\D|$)', 'i');
  let ok = rows.filter(r => r.title && r.price > 0 && numRe.test(r.title) && !JUNK.test(r.title)
    && (graded ? gradeRe.test(r.title) : !GRADED.test(r.title)));
  if (ok.length >= 4) {
    const m = median(ok.map(r => r.price));
    ok = ok.filter(r => r.price >= m * 0.5 && r.price <= m * 2);
  }
  return ok;
}

// Cards from everyone's collections, shared by the app in Firestore (watch/{uid}, readable without signing in).
async function familyWatch() {
  const key = process.env.FIREBASE_API_KEY, project = process.env.FIREBASE_PROJECT_ID;
  if (!key || !project) return [];
  try {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/watch?pageSize=300&key=${key}`);
    if (!r.ok) { console.log(`Family watchlist: ${r.status} (check the Firestore rules allow reading /watch)`); return []; }
    const out = [];
    for (const d of (await r.json()).documents || []) { try { out.push(...JSON.parse(d.fields?.list?.stringValue || '[]')); } catch {} }
    console.log(`Family watchlist: ${out.length} entries from Firestore`);
    return out;
  } catch (e) { console.log('Family watchlist unavailable: ' + e.message); return []; }
}

async function main() {
  const own = JSON.parse(await readFile('data/watchlist.json', 'utf8').catch(() => '[]'));
  const seen = new Set(), watch = [];
  for (const w of [...own, ...(await familyWatch())]) {
    if (!w?.cardId || !w.name || !w.number) continue;
    const k = `${w.cardId}|${w.grade || 'Raw'}`; if (seen.has(k)) continue; seen.add(k);
    watch.push({ ...w, grade: w.grade || 'Raw' });
  }
  let prev = {}; try { prev = JSON.parse(await readFile(OUT, 'utf8')).items || {}; } catch {}
  if (!ID || !SECRET) { console.log('No EBAY_CLIENT_ID / EBAY_CLIENT_SECRET secrets yet. Skipping eBay.'); return; }
  if (!watch.length) { console.log('data/watchlist.json is empty. Skipping eBay.'); return; }

  const insightsTok = await token('https://api.ebay.com/oauth/api_scope/buy.marketplace.insights');
  const browseTok = await token('https://api.ebay.com/oauth/api_scope');
  if (!browseTok) throw new Error('eBay rejected the client id / secret.');
  let canSold = !!insightsTok;
  console.log(canSold ? 'Marketplace Insights access: yes (sold prices).' : 'Marketplace Insights access: no. Using live AU listings (asking prices) instead.');

  const items = { ...prev };
  const budget = { lookups: 3500 };
  // One search per card and grade. Raw cards are then split by eBay's own card condition field
  // (Near Mint or Better, Lightly Played, Moderately Played, Heavily Played), with the listing title as a fallback.
  const jobs = new Map();
  for (const w of watch) { const k = `${w.cardId}|${w.grade || 'Raw'}`; if (!jobs.has(k)) jobs.set(k, w); }
  const save = (key, ok, kind, q, extra = {}) => {
    const ps = ok.map(r => r.price);
    items[key] = { median: +median(ps).toFixed(2), low: Math.min(...ps), high: Math.max(...ps), count: ok.length, kind, query: q, ...extra };
  };
  for (const [key, w] of jobs) {
    const q = query(w), raw = (w.grade || 'Raw') === 'Raw';
    try {
      let rows = [], kind = 'asking';
      if (canSold) {
        try {
          const j = await get('https://api.ebay.com/buy/marketplace_insights/v1_beta/item_sales/search?' + new URLSearchParams({ q, category_ids: CATEGORY, limit: '100', filter: 'itemLocationCountry:AU' }), insightsTok);
          rows = (j.itemSales || []).filter(s => s.lastSoldPrice?.currency === 'AUD').map(s => ({ id: s.itemId, title: s.title, price: +s.lastSoldPrice.value, date: s.lastSoldDate, cond: condOf(s.conditionDescriptors) }));
          kind = 'sold';
        } catch (e) { if (e.status === 403) { canSold = false; console.log('Insights refused (403). Falling back to listings.'); } else throw e; }
      }
      if (!canSold) {
        const filter = `itemLocationCountry:AU,priceCurrency:AUD,buyingOptions:{FIXED_PRICE},conditionIds:{${raw ? 4000 : 2750}}`;
        const j = await get('https://api.ebay.com/buy/browse/v1/item_summary/search?' + new URLSearchParams({ q, category_ids: CATEGORY, limit: '100', filter }), browseTok);
        rows = (j.itemSummaries || []).map(s => ({ id: s.itemId, title: s.title, price: +s.price?.value, cond: condOf(s.conditionDescriptors) }));
        kind = 'asking';
      }
      let ok = clean(rows, w);
      if (raw && ok.length) {
        // Look up each listing's card condition where the search result didn't include it.
        // One call per listing, capped so a big collection stays inside eBay's 5,000 calls a day.
        const need = ok.filter(r => !r.cond && r.id && kind === 'asking').slice(0, 25);
        for (const r of need) {
          if (budget.lookups <= 0) break;
          budget.lookups--;
          try { const it = await get('https://api.ebay.com/buy/browse/v1/item/' + encodeURIComponent(r.id), browseTok); r.cond = condOf(it.conditionDescriptors); }
          catch (e) { if (e.status === 403 || e.status === 429) { budget.lookups = 0; console.log(`  condition lookups stopped: ${e.status}`); } }
          await new Promise(res => setTimeout(res, 80));
        }
        for (const r of ok) if (!r.cond) r.cond = condFromTitle(r.title);
        save(`${w.cardId}|Raw`, ok, kind, q, { mix: true });
        const counts = [];
        for (const c of ['NM', 'LP', 'MP', 'HP']) {
          const sub = trim(ok.filter(r => r.cond === c));
          if (sub.length >= 3) save(`${w.cardId}|Raw|${c}`, sub, kind, q); else delete items[`${w.cardId}|Raw|${c}`];
          counts.push(`${c} ${sub.length}`);
        }
        console.log(`${q}: ${ok.length} usable of ${rows.length} (${kind}) · ${counts.join(', ')}`);
      } else {
        if (ok.length) save(key, ok, kind, q);
        console.log(`${q}: ${ok.length} usable of ${rows.length} (${kind})`);
      }
    } catch (e) { console.log(`${q}: failed, keeping yesterday's value. ${e.message}`); }
    await new Promise(r => setTimeout(r, 300));
  }
  await writeFile(OUT, JSON.stringify({ updated: new Date().toISOString(), items }, null, 1) + '\n');
}

main().catch(e => { console.error(e); process.exit(1); });
