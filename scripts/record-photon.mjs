// Records Photon geocoding answers for tests/route-geocode.test.js (E3, D-096).
//
// Run by hand, never in CI:   node scripts/record-photon.mjs [--force]
//
// Saves each answer unmodified as tests/fixtures/geocode/photon/<name>.json:
//   { recorded, url, status, body }
// The URLs are built by src/route/photon.js itself (bias at Trondheim, the Europe bbox from
// data/countries/europe.json), so the fixtures match what the page sends.
// Politeness: one request at a time, ≥ 1.5 s between requests, at most 20 per run.
// Data: © OpenStreetMap contributors, ODbL 1.0 (see tests/fixtures/geocode/README.md).
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPoliteFetch } from './lib/polite-fetch.mjs';
import { photonSearchUrl, photonReverseUrl, DEFAULT_BIAS } from '../src/route/photon.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tests', 'fixtures', 'geocode', 'photon');
const polite = createPoliteFetch({ minGapMs: 1500, maxRequests: 20 });

const europe = JSON.parse(await readFile(join(ROOT, 'data', 'countries', 'europe.json'), 'utf8'));
const search = (q, lang = 'en') => photonSearchUrl(q, { lang, bias: DEFAULT_BIAS, bbox: europe.bbox.value });

export const CASES = [
  // A city whose English name differs from the local one, and that shares its name with Norwegian streams.
  ['sevilla', search('Sevilla')],
  // The same with local names (the nb and es UI).
  ['sevilla-default', search('Sevilla', 'default')],
  // A Norwegian city with namesakes in the Netherlands and Germany.
  ['bergen', search('Bergen')],
  // A city abroad, the Trondheim–Hamburg test route's end.
  ['hamburg', search('Hamburg')],
  // A street address abroad.
  ['rue-de-rivoli-1-paris', search('Rue de Rivoli 1 Paris')],
  // A Norwegian address: every hit is in Norway, so all are dropped.
  ['kongens-gate-1-trondheim', search('Kongens gate 1 Trondheim')],
  // A typo: Kartverket's prefix search finds nothing, so its fuzzy retry must still run.
  ['lillehamer', search('Lillehamer')],
  // A map click in Hamburg (Kartverket finds nothing there).
  ['reverse-hamburg', photonReverseUrl(9.99302, 53.55034, { lang: 'en' })],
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
    console.log(`${name}: HTTP ${status}, ${body.features?.length} hit(s)`);
  }
  console.log(`${polite.count()} request(s) made.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
