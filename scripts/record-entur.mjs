// Records Entur journey planner answers for tests/route-departures.test.js (Tursum T12, D-158).
//
// Run by hand, never in CI:   node scripts/record-entur.mjs [--force]
//
// Saves each answer unmodified as tests/fixtures/entur/<name>.json:
//   { recorded, stop: { from, to, arrival }, status, body }
// The request is built by src/route/departures.js itself, so the fixtures match what the page sends.
// The times are fixed days near the recording: Entur only holds the published timetable, so change
// them (and the tests' expected times) before using --force later.
// Politeness: one request at a time, ≥ 1.5 s between requests. Data: Entur, NLOD (tests/fixtures/entur/README.md).
import { writeFile, mkdir, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPoliteFetch } from './lib/polite-fetch.mjs';
import { departuresRequest } from '../src/route/departures.js';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures', 'entur');
const id = (n) => `NSR:StopPlace:${n}`;

export const CASES = [
  // The two ferries of Stavanger–Bergen, left at 11:00 on 29 December 2026.
  ['mortavika-arsvagen', id(58652), id(57913), '2026-12-29T10:50:00Z'],
  ['sandvikvag-halhjem', id(30297), id(29088), '2026-12-29T12:30:00Z'],
  // The same two, left at 10:24: their waits push Bergen's toll ring into the rush hour (T13).
  ['mortavika-arsvagen-1102', id(58652), id(57913), '2026-12-29T10:02:00Z'],
  ['sandvikvag-halhjem-1324', id(30297), id(29088), '2026-12-29T12:24:00Z'],
  // Few sailings a day; the next one is on another day.
  ['bodo-moskenes', id(49735), id(47301), '2026-12-29T18:00:00Z'],
  // Not in the AutoPASS list (manual.json).
  ['moss-horten', id(58092), id(18699), '2026-12-29T10:00:00Z'],
  // Beyond the published timetable.
  ['moss-horten-2027-08', id(58092), id(18699), '2027-08-10T10:00:00Z'],
  // Only passenger boats (and walks) between these quays.
  ['onoy-selvaer', null, null, '2026-12-29T10:00:00Z', '1087:Onøy-Selvær'],
  // A connection with nothing in the search window when sampled.
  ['balestrand-dragsvik', null, null, '2026-12-29T10:00:00Z', '1046:Balestrand-Dragsvik'],
  // A quay id Entur does not know.
  ['unknown-quay', id(99999999), id(18699), '2026-12-29T10:00:00Z'],
];

const exists = (p) => access(p).then(() => true, () => false);

async function main() {
  const { readFile } = await import('node:fs/promises');
  const { crossings } = JSON.parse(await readFile(join(OUT, '../../../data/ferries/crossings.json'), 'utf8'));
  const polite = createPoliteFetch({ minGapMs: 1500, maxRequests: 20 });
  await mkdir(OUT, { recursive: true });
  for (const [name, f, t, at, crossingId] of CASES) {
    const out = join(OUT, `${name}.json`);
    if (!process.argv.includes('--force') && await exists(out)) { console.log(`${name}: exists, skipped`); continue; }
    const c = crossingId ? crossings.find((x) => x.id === crossingId) : null;
    const stop = { from: f ?? c.from.nsr, to: t ?? c.to.nsr, arrival: new Date(at) };
    const { url, init } = departuresRequest(stop);
    const { status, body } = await polite.fetchJson(url, init, { allowError: true });
    await writeFile(out, `${JSON.stringify({ recorded: new Date().toISOString().slice(0, 10), stop, status, body }, null, 1)}\n`);
    const trip = body.data?.trip;
    console.log(`${name}: HTTP ${status}, ${JSON.stringify(body.errors ?? trip?.routingErrors)}, ${trip?.tripPatterns.map((p) => p.legs.map((l) => `${l.transportSubmode ?? l.mode} ${l.expectedStartTime.slice(5, 16)}`).join('+')).join(' | ')}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
