// Prints a readable receipt of tolls and ferries for one recorded reference route, for checking the
// pricing engine by eye against vegvesen.no/trafikk. No network.
//   node scripts/route-receipt.mjs trondheim-oslo [--alt=0] [--at=2026-12-11T16:00] [--fuel=diesel] [--tag] [--discount=none] [--trace]
// --at is Oslo local time. --trace applies the recorded Valhalla trace (trace.json): per-edge timing
// (D-045) and the toll-gantry check (D-046), as the live page does once a trace arrives.
// Long routes (E4) live in tests/fixtures/long-routes/ and are found there by id; their trace covers
// only the part inside Norway, and tolls outside Norway are one "price unknown" line (D-098).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { norwayTest } from '../src/model/route/geo.js';
import { fromValhalla } from '../src/model/route/normalize.js';
import { priceRoute } from '../src/model/route/index.js';
import { parseTrace, applyTrace } from '../src/model/route/trace.js';
import { loadTraced, tripsOfFixture } from '../tests/helpers/trace-fixture.js';

const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const args = Object.fromEntries(process.argv.slice(3).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? true];
}));
const id = process.argv[2];
if (!id) {
  console.log(`usage: node scripts/route-receipt.mjs <id> [options]\nids: ${['routes', 'long-routes'].flatMap((d) => readdirSync(new URL(`tests/fixtures/${d}/`, root)).filter((f) => !f.includes('.'))).join(', ')}`);
  process.exit(2);
}

/** Oslo wall-clock "YYYY-MM-DDTHH:MM" → Date (tries both CET and CEST offsets). */
function osloTime(s) {
  for (const off of ['+01:00', '+02:00']) {
    const d = new Date(`${s}:00${off}`);
    const back = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo', dateStyle: 'short', timeStyle: 'short' }).format(d).replace(' ', 'T');
    if (back === s) return d;
  }
  throw new Error(`not a valid Oslo time: ${s}`);
}
const fmtTime = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Oslo', weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
const kr = (x) => (x == null ? 'unknown' : `${x.toFixed(2)} kr`);

const long = !existsSync(new URL(`tests/fixtures/routes/${id}/`, root));
const v = read(`tests/fixtures/${long ? 'long-routes' : 'routes'}/${id}/valhalla.json`);
const trips = tripsOfFixture(v);
const trip = trips[Number(args.alt || 0)];
let route = fromValhalla(trip);
if (args.trace) {
  const { traceLegs, pieces } = loadTraced(id, { long })[Number(args.alt || 0)];
  route = applyTrace(route, parseTrace(traceLegs, trip, pieces));
}
const departure = osloTime(args.at || '2026-12-08T11:00');
const car = read('data/cars/passat_b6_bkc.json');
const projects = readdirSync(new URL('data/tolls/projects/', root)).filter((f) => f.endsWith('.json')).map((f) => read(`data/tolls/projects/${f}`));
const data = {
  stations: read('data/tolls/stations.json').stations,
  tables: projects,
  crossings: [...read('data/ferries/crossings.json').crossings, ...read('data/ferries/manual.json').crossings],
  inNorway: norwayTest(read('data/countries/no-land-border.json')),
};
const r = priceRoute(route, data, {
  departure, fuel: args.fuel || car.fuel, tag: !!args.tag, ferryDiscount: args.discount || 'none', lengthM: car.lengthM.value,
});

console.log(`${id} (route ${args.alt || 0} of ${trips.length}): ${r.distanceKm.toFixed(1)} km (${r.drivenKm.toFixed(1)} on the road, ${r.sailedKm.toFixed(1)} by ferry), ${(r.durationS / 3600).toFixed(2)} h, departs ${fmtTime(departure)}, ${args.fuel || car.fuel}${args.tag ? ', AutoPASS tag' : ''}`);
console.log('\nTolls');
for (const p of r.tollsResult.passings) {
  const what = p.charged === false ? `0 (${p.reason})` : kr(p.price);
  console.log(`  ${fmtTime(p.time)}  ${String(p.name ?? p.stationId).padEnd(42).slice(0, 42)} ${what.padStart(18)}  ${p.basis}${p.rush ? ', rush' : ''}${p.flags.length ? `  [${p.flags.join(', ')}]` : ''}`);
}
if (r.tollsAbroad) console.log(`  Tolls outside Norway: not included (price unknown; ${r.tollsAbroad.count} toll maneuver(s), first at km ${(r.tollsAbroad.alongM / 1000).toFixed(1)})`);
console.log(`  total ${kr(r.tolls)}${r.tollsAbroad ? ' + tolls outside Norway (unknown)' : ''}`);
console.log('\nFerries');
for (const c of r.ferriesResult.crossings) {
  console.log(`  ${String(c.name ?? c.legName).padEnd(50).slice(0, 50)} ${kr(c.price).padStart(12)}  ${c.basis}${c.tollIncluded ? ', toll included' : ''}${c.flags.length ? `  [${c.flags.join(', ')}]` : ''}`);
}
console.log(`  total ${kr(r.ferries)}`);
if (args.trace) {
  console.log(`\nTrace: timing ${route.timing}${route.timingReason ? ` (${route.timingReason}: ${route.timingDetail})` : ''}`);
  console.log(`Toll gantries (OpenStreetMap): ${r.gantries == null ? 'not checked' : `${r.gantries.length}, ${r.unidentifiedTolls} unidentified`}`);
  for (const g of r.gantries || []) {
    console.log(`  km ${(g.alongM / 1000).toFixed(1).padStart(6)}  ${g.status.padEnd(10)} ${g.reason || ''}${g.stationId ? ` (station ${g.stationId})` : ''}`);
  }
}
console.log(`\nComplete: ${r.complete ? 'yes' : 'NO (some prices unknown, left out of the totals)'}`);
