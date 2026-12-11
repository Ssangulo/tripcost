// Records the long-route fixtures (phase E4, D-097) in tests/fixtures/long-routes/<id>/, through the
// page's own code path (src/route/plan.js fetchRoutes with the real Valhalla and OSRM clients), so
// the requests are exactly the ones the live page sends.
//
// Run by hand, never in CI:   node scripts/record-long-routes.mjs [--force] [id …]
//
// Per route (one direction):
//   valhalla.json  a short trip (one request): { trip, alternates } as tests/fixtures/routes;
//                  a long trip: { sketches: [{ cuts, pieces: [trip…] }] }, every piece as Valhalla
//                  answered it (trimmed like the reference routes), so a test can replay fetchRoutes
//   osrm.json      long trips only: the OSRM answer trimmed to routes[].{distance, duration,
//                  legs[].steps[].{geometry, mode, distance, maneuver.type}}
//   trace.json     /trace_attributes of each joined trip's runs inside Norway (trace.js tracePieces):
//                  { recorded, trips: [{ pieces: [{ fromIdx, toIdx, shapeSame, shape?, edges }] }] },
//                  edges compact as in tests/fixtures/routes (scripts/record-traces.mjs)
//   meta.json      the points, date, purpose and what came back
//
// Politeness: one request at a time, ≥ 1.5 s between requests to a host, at most 40 per run.
import { mkdir, writeFile, access, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPoliteFetch } from './lib/polite-fetch.mjs';
import { trimValhallaTrip, stable } from './record-reference-routes.mjs';
import { createValhalla, routeKey, TRACE_ATTRIBUTES } from '../src/route/valhalla.js';
import { createOsrm, sketchesOf, cutSketch } from '../src/route/osrm.js';
import { fetchRoutes } from '../src/route/plan.js';
import { fromValhalla, stitchTrips } from '../src/model/route/normalize.js';
import { tracePieces } from '../src/model/route/trace.js';
import { norwayTest } from '../src/model/route/geo.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tests', 'fixtures', 'long-routes');
const polite = createPoliteFetch({ minGapMs: 1500, maxRequests: 40 });
const inNorway = norwayTest(JSON.parse(await readFile(join(ROOT, 'data', 'countries', 'no-land-border.json'), 'utf8')));

const P = {
  trondheim: { name: 'Trondheim, Torvet', lat: 63.43049, lon: 10.39506 },
  hamburg: { name: 'Hamburg, Rathausmarkt', lat: 53.55073, lon: 9.99302 },
  madrid: { name: 'Madrid, Puerta del Sol', lat: 40.41689, lon: -3.70358 },
};

export const LONG_ROUTES = [
  { id: 'trondheim-hamburg', from: P.trondheim, to: P.hamburg, purpose: 'Under the long-route threshold: one Valhalla request with alternatives, as before E4. Leaves Norway at Svinesund: the trace covers only the Norwegian part; tolls in Sweden/Denmark (Øresund or Storebælt) give the "Tolls outside Norway" line.' },
  { id: 'trondheim-madrid', from: P.trondheim, to: P.madrid, purpose: 'Over Valhalla\'s 1,500 km limit: one OSRM request (2 sketches), each cut into pieces routed by Valhalla and joined (D-097). Norwegian tolls as on a Trondheim–Svinesund run, plus foreign tolls (D-098).' },
];

// The page's queue API on top of the polite fetch (GET for OSRM, POST for Valhalla). Every answer
// is logged so the raw OSRM answer can be stored.
const log = [];
const queue = {
  async request(url, init = {}) {
    const res = await polite.fetchJson(url, init);
    log.push({ url, body: init.body ? JSON.parse(init.body) : null, res });
    return res;
  },
};
const valhalla = createValhalla({ queue });
const osrm = createOsrm({ queue });

function trimOsrm(res) {
  return {
    code: res.code,
    routes: res.routes.map((r) => ({
      distance: r.distance,
      duration: r.duration,
      legs: r.legs.map((l) => ({
        steps: l.steps.map((s) => ({ geometry: s.geometry, mode: s.mode, distance: s.distance, maneuver: { type: s.maneuver?.type } })),
      })),
    })),
  };
}

function trimEdges(answer, shape) {
  const shapeSame = answer.shape === shape;
  return {
    shapeSame,
    ...(shapeSame ? {} : { shape: answer.shape }),
    edges: answer.edges.map((e) => [
      e.begin_shape_index, e.end_shape_index,
      Math.round((e.end_node?.elapsed_time ?? NaN) * 1000) / 1000,
      e.use || '', e.toll ? 1 : 0,
      e.end_node?.type === 'street_intersection' ? '' : (e.end_node?.type || ''),
    ]),
  };
}

function serialiseTrace(doc) {
  const piece = (p) => `      {"fromIdx": ${p.fromIdx}, "toIdx": ${p.toIdx}, "shapeSame": ${p.shapeSame}, ${p.shape ? `"shape": ${JSON.stringify(p.shape)}, ` : ''}"edges": [\n${p.edges.map((e) => `        ${JSON.stringify(e)}`).join(',\n')}\n      ]}`;
  const trips = doc.trips.map((t) => `    {"pieces": [${t.pieces.length ? `\n${t.pieces.map(piece).join(',\n')}\n    ` : ''}]}`);
  return `{\n  "recorded": ${JSON.stringify(doc.recorded)},\n  "trips": [\n${trips.join(',\n')}\n  ]\n}\n`;
}

const exists = (p) => access(p).then(() => true, () => false);

async function record(r, force) {
  const dir = join(OUT, r.id);
  if (!force && (await exists(join(dir, 'valhalla.json')))) { console.log(`${r.id}: exists, skipped`); return; }
  log.length = 0;
  const { trips } = await fetchRoutes(r.from, r.to, { valhalla, osrm, alternates: 2, onProgress: (p) => process.stdout.write(`\r${r.id}: ${p.done}/${p.total}  `) });
  process.stdout.write('\n');
  await mkdir(dir, { recursive: true });
  const osrmRaw = log.find((x) => x.url.includes('/routed-car/'))?.res;
  let valhallaDoc;
  if (osrmRaw) {
    const sketches = sketchesOf(osrmRaw);
    valhallaDoc = {
      sketches: sketches.map((sk) => {
        const cuts = cutSketch(sk);
        const pts = [r.from, ...cuts, r.to];
        const pieces = [];
        for (let k = 0; k < pts.length - 1; k++) {
          const hit = log.find((x) => x.body?.locations && routeKey(...x.body.locations, { alternates: 0 }) === routeKey(pts[k], pts[k + 1], { alternates: 0 }));
          if (!hit) throw new Error(`${r.id}: no recorded answer for piece ${k}`);
          pieces.push(trimValhallaTrip(hit.res.trip));
        }
        return { cuts, pieces };
      }),
    };
    await writeFile(join(dir, 'osrm.json'), JSON.stringify(trimOsrm(osrmRaw)) + '\n');
  } else {
    const res = log.find((x) => x.url.endsWith('/route')).res;
    valhallaDoc = { trip: trimValhallaTrip(res.trip), alternates: (res.alternates || []).map((a) => ({ trip: trimValhallaTrip(a.trip) })) };
  }
  await writeFile(join(dir, 'valhalla.json'), stable(valhallaDoc));

  // Traces of the joined trips, as the page sends them (inside Norway only).
  const joined = valhallaDoc.sketches
    ? valhallaDoc.sketches.map((s) => stitchTrips(s.pieces))
    : [valhallaDoc.trip, ...valhallaDoc.alternates.map((a) => a.trip)];
  const doc = { recorded: new Date().toISOString().slice(0, 10), trips: [] };
  for (const trip of joined) {
    const route = fromValhalla(trip);
    const pieces = tracePieces(route, trip, { inNorway });
    const out = [];
    for (const p of pieces) {
      const ans = await polite.fetchJson('https://valhalla1.openstreetmap.de/trace_attributes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ encoded_polyline: p.shape, shape_match: 'edge_walk', costing: 'auto', id: 'tripcost', filters: { attributes: TRACE_ATTRIBUTES, action: 'include' } }),
      });
      out.push({ fromIdx: p.fromIdx, toIdx: p.toIdx, ...trimEdges(ans, p.shape) });
    }
    doc.trips.push({ pieces: out });
    console.log(`${r.id} trip ${doc.trips.length - 1}: ${(route.lengthM / 1000).toFixed(1)} km, ${route.coords.length} vertices, ${pieces.length} Norway piece(s) of ${pieces.map((p) => p.toIdx - p.fromIdx + 1).join('+')} vertices, gantries ${out.reduce((n, p) => n + p.edges.filter((e) => e[5] === 'toll_gantry').length, 0)}`);
  }
  await writeFile(join(dir, 'trace.json'), serialiseTrace(doc));

  const meta = {
    id: r.id,
    from: r.from,
    to: r.to,
    recorded: doc.recorded,
    purpose: r.purpose,
    recordedSummary: {
      valhallaKm: joined.map((t) => Math.round(t.summary.length * 10) / 10),
      ...(osrmRaw ? { osrmKm: osrmRaw.routes.map((x) => Math.round(x.distance / 100) / 10), pieces: valhallaDoc.sketches.map((s) => s.pieces.length) } : {}),
    },
  };
  await writeFile(join(dir, 'meta.json'), stable(meta));
  console.log(`${r.id}: ${JSON.stringify(meta.recordedSummary)}`);
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const only = args.filter((a) => !a.startsWith('--'));
  for (const r of LONG_ROUTES) {
    if (only.length && !only.includes(r.id)) continue;
    await record(r, force);
  }
  console.log(`${polite.count()} request(s) made.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
