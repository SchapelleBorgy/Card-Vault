// Builds data/sets.json (every English set) and data/sets/<setId>.json (its cards) from the Pokemon TCG API's
// open data repo. Used by the Sets tab checklist. Run: node scripts/sets.mjs <path to pokemon-tcg-data checkout>
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
const src = process.argv[2];
const sets = JSON.parse(await readFile(`${src}/sets/en.json`, 'utf8'));
await rm('data/sets', { recursive: true, force: true });
await mkdir('data/sets', { recursive: true });
const out = [], index = [];
for (const s of sets) {
  let cards = [];
  try { cards = JSON.parse(await readFile(`${src}/cards/en/${s.id}.json`, 'utf8')); } catch { continue; }
  const num = n => { const m = String(n).match(/\d+/); return m ? +m[0] : 9999; };
  cards.sort((a, b) => num(a.number) - num(b.number) || String(a.number).localeCompare(String(b.number)));
  await writeFile(`data/sets/${s.id}.json`, JSON.stringify(cards.map(c => [c.id, c.name, c.number, c.rarity || '', c.images?.small || '', (c.types || [])[0] || c.supertype || ''])));
  for (const c of cards) index.push([c.id, c.name, c.number, s.id, s.name, s.printedTotal || cards.length, s.releaseDate, c.images?.small || '', c.rarity || '', (c.types || [])[0] || c.supertype || '']);
  out.push({ id: s.id, name: s.name, series: s.series, printed: s.printedTotal || cards.length, total: cards.length, date: s.releaseDate, logo: s.images?.logo || '', symbol: s.images?.symbol || '' });
}
out.sort((a, b) => b.date.localeCompare(a.date));
await writeFile('data/sets.json', JSON.stringify(out));
await writeFile('data/index.json', JSON.stringify(index));
console.log(`${out.length} sets, ${out.reduce((a, s) => a + s.total, 0)} cards`);
