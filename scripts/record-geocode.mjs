// Records Kartverket geocoding answers for tests/route-geocode.test.js (R2, D-048).
//
// Run by hand, never in CI:   node scripts/record-geocode.mjs [--force]
//
// Saves each answer unmodified as tests/fixtures/geocode/<name>.json:
//   { recorded, url, status, body }
// The query parameters are those src/route/geocode.js sends, minus `filtrer` (the fixtures keep every
// field, so the client can change which fields it asks for without re-recording).
// Politeness: one request at a time, ≥ 1.5 s between requests to a host, at most 40 per run.
// Licence: Kartverket, CC BY 4.0 (see tests/fixtures/geocode/README.md).
import { writeFile, mkdir, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPoliteFetch } from './lib/polite-fetch.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tests', 'fixtures', 'geocode');
const ADDR = 'https://ws.geonorge.no/adresser/v1';
const NAMES = 'https://api.kartverket.no/stedsnavn/v1';
const polite = createPoliteFetch({ minGapMs: 1500, maxRequests: 40 });

const q = (o) => new URLSearchParams(o).toString();
const addr = (sok, extra = {}) => `${ADDR}/sok?${q({ sok, treffPerSide: 10, utkoordsys: 4258, ...extra })}`;
const names = (sok, extra = {}) => `${NAMES}/navn?${q({ sok, treffPerSide: 10, utkoordsys: 4258, ...extra })}`;

export const CASES = [
  // Autocomplete prefix: a town that shares its name with a fjord, a river, farms …
  ['addresses-steinkj', addr('Steinkj*')],
  ['places-steinkj', names('Steinkj*')],
  // A full street address.
  ['addresses-kongens-gate-1-trondheim', addr('Kongens gate 1 Trondheim*')],
  ['places-kongens-gate-1-trondheim', names('Kongens gate 1 Trondheim*')],
  // A big city: one town among many farms and streets with the same name.
  ['addresses-bergen', addr('Bergen*')],
  ['places-bergen', names('Bergen*')],
  // Two letters (the minimum length).
  ['addresses-al', addr('Ål*')],
  ['places-al', names('Ål*')],
  // …where the prefix search's top 10 misses the town of Ål: an exact query and a 50-hit page.
  ['places-al-exact', names('Ål')],
  ['places-al-50', names('Ål*', { treffPerSide: 50 })],
  // A typo: the prefix search finds nothing, the fuzzy retry finds the town.
  ['addresses-lillehamer', addr('Lillehamer*')],
  ['places-lillehamer', names('Lillehamer*')],
  ['addresses-lillehamer-fuzzy', addr('Lillehamer', { fuzzy: true })],
  ['places-lillehamer-fuzzy', names('Lillehamer', { fuzzy: true })],
  // Nothing at all, even fuzzy.
  ['addresses-empty', addr('xqzvw*')],
  ['places-empty', names('xqzvw*')],
  ['addresses-empty-fuzzy', addr('xqzvw', { fuzzy: true })],
  ['places-empty-fuzzy', names('xqzvw', { fuzzy: true })],
  // E3 (D-096): places abroad, merged with Photon (scripts/record-photon.mjs). Asked for as many hits
  // as the client asks (ADDRESS_HITS 20, PLACE_HITS 50). Kartverket has Norwegian namesakes for both.
  ['addresses-hamburg', addr('Hamburg*', { treffPerSide: 20 })],
  ['places-hamburg', names('Hamburg*', { treffPerSide: 50 })],
  ['addresses-sevilla', addr('Sevilla*', { treffPerSide: 20 })],
  ['places-sevilla', names('Sevilla*', { treffPerSide: 50 })],
  // Reverse lookups (R3 map clicks): Trondheim centre, and a point in a fjord with no address near.
  ['reverse-addresses-trondheim', `${ADDR}/punktsok?${q({ lat: 63.4301, lon: 10.4008, radius: 200, koordsys: 4258, utkoordsys: 4258, treffPerSide: 5 })}`],
  ['reverse-places-trondheim', `${NAMES}/punkt?${q({ nord: 63.4301, ost: 10.4008, radius: 500, koordsys: 4258, utkoordsys: 4258, treffPerSide: 5 })}`],
  ['reverse-addresses-fjord', `${ADDR}/punktsok?${q({ lat: 63.55, lon: 10.55, radius: 200, koordsys: 4258, utkoordsys: 4258, treffPerSide: 5 })}`],
  ['reverse-places-fjord', `${NAMES}/punkt?${q({ nord: 63.55, ost: 10.55, radius: 500, koordsys: 4258, utkoordsys: 4258, treffPerSide: 5 })}`],
];

const exists = (p) => access(p).then(() => true, () => false);

async function main() {
  const force = process.argv.includes('--force');
  await mkdir(OUT, { recursive: true });
  for (const [name, url] of CASES) {
    const out = join(OUT, `${name}.json`);
    if (!force && await exists(out)) { console.log(`${name}: exists, skipped`); continue; }
    const { status, body } = await polite.fetchJson(url, {}, { allowError: true });
    await writeFile(out, JSON.stringify({ recorded: new Date().toISOString().slice(0, 10), url, status, body }, null, 2) + '\n');
    const hits = body.adresser?.length ?? body.navn?.length;
    console.log(`${name}: HTTP ${status}, ${hits} hit(s)`);
  }
  console.log(`${polite.count()} request(s) made.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
