// Records Valhalla /trace_attributes answers for the stored reference routes (R2: per-edge timing,
// A-19, and toll-gantry nodes, the second toll signal of D-046). Also records three Valhalla error
// answers for the client's error mapping.
//
// Run by hand, never in CI:   node scripts/record-traces.mjs [--force] [id …]
//
// Each trip (trip + alternates) of tests/fixtures/routes/<id>/valhalla.json is traced leg by leg
// with shape_match 'edge_walk' on the stored leg shape, so the routes are NOT re-recorded and the R1
// snapshots stay put. Output: tests/fixtures/routes/<id>/trace.json, trimmed to what the code reads:
//   { recorded, trips: [ { legs: [ { shapeSame, shape?, edges: [[b, e, t, use, toll, nodeType], …] } ] } ] }
//   shape = the answer's polyline, stored only when it is not byte-identical to the request's.
//   b/e = edge.begin/end_shape_index, t = end_node.elapsed_time (s), use = edge.use, toll = 0|1,
//   nodeType = end_node.type, '' for a plain street_intersection.
// tests/helpers/trace-fixture.js turns this back into Valhalla's answer format.
//
// Politeness: one request at a time, ≥ 1.5 s between requests to a host, at most 40 per run.
import { readFile, writeFile, readdir, access, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPoliteFetch } from './lib/polite-fetch.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROUTES = join(ROOT, 'tests', 'fixtures', 'routes');
const ERRORS = join(ROOT, 'tests', 'fixtures', 'valhalla-errors');
const BASE = 'https://valhalla1.openstreetmap.de';
const polite = createPoliteFetch({ minGapMs: 1500, maxRequests: 40 });

export const TRACE_ATTRIBUTES = [
  'edge.use', 'edge.toll', 'edge.begin_shape_index', 'edge.end_shape_index',
  'node.elapsed_time', 'node.type', 'shape',
];

const exists = (p) => access(p).then(() => true, () => false);
const post = (path, body, opts) => polite.fetchJson(`${BASE}${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}, opts);

function trimLeg(answer, shape) {
  const shapeSame = answer.shape === shape;
  return {
    shapeSame,
    ...(shapeSame ? {} : { shape: answer.shape }), // kept only when it differs (e.g. a re-snapped end vertex)
    edges: answer.edges.map((e) => [
      e.begin_shape_index, e.end_shape_index,
      Math.round((e.end_node?.elapsed_time ?? NaN) * 1000) / 1000,
      e.use || '', e.toll ? 1 : 0,
      e.end_node?.type === 'street_intersection' ? '' : (e.end_node?.type || ''),
    ]),
  };
}

/** One edge per line: diffable and about half the size of stable(). */
function serialise(doc) {
  const trips = doc.trips.map((trip) => `    {"legs": [\n${trip.legs.map((leg) =>
    `      {"shapeSame": ${leg.shapeSame}, ${leg.shape ? `"shape": ${JSON.stringify(leg.shape)}, ` : ''}"edges": [\n${leg.edges.map((e) => `        ${JSON.stringify(e)}`).join(',\n')}\n      ]}`,
  ).join(',\n')}\n    ]}`);
  return `{\n  "recorded": ${JSON.stringify(doc.recorded)},\n  "trips": [\n${trips.join(',\n')}\n  ]\n}\n`;
}

async function traceRoute(id, force) {
  const out = join(ROUTES, id, 'trace.json');
  if (!force && await exists(out)) { console.log(`${id}: trace.json exists, skipped`); return; }
  const v = JSON.parse(await readFile(join(ROUTES, id, 'valhalla.json'), 'utf8'));
  const trips = [v.trip, ...(v.alternates || []).map((a) => a.trip)];
  const doc = { recorded: new Date().toISOString().slice(0, 10), trips: [] };
  for (const trip of trips) {
    const legs = [];
    for (const leg of trip.legs) {
      const answer = await post('/trace_attributes', {
        encoded_polyline: leg.shape, shape_match: 'edge_walk', costing: 'auto',
        filters: { attributes: TRACE_ATTRIBUTES, action: 'include' },
      });
      legs.push(trimLeg(answer, leg.shape));
    }
    doc.trips.push({ legs });
    const last = legs.at(-1).edges.at(-1);
    console.log(`${id} trip ${doc.trips.length - 1}: ${legs.reduce((n, l) => n + l.edges.length, 0)} edges, ` +
      `trace ${last?.[2]} s vs summary ${trip.summary.time} s, shapeSame ${legs.every((l) => l.shapeSame)}, ` +
      `gantries ${legs.reduce((n, l) => n + l.edges.filter((e) => e[5] === 'toll_gantry').length, 0)}`);
  }
  await writeFile(out, serialise(doc));
}

async function recordErrors(force) {
  await mkdir(ERRORS, { recursive: true });
  const cases = [
    // Longyearbyen → Barentsburg (Svalbard): both on roads, no road or ferry connects them (442).
    { file: 'no-route.json', body: { locations: [{ lat: 78.2232, lon: 15.6267 }, { lat: 78.0648, lon: 14.2335 }], costing: 'auto' } },
    // Longyearbyen → Oslo: over the server's 1,500 km limit (154), checked before any path search.
    { file: 'too-far.json', body: { locations: [{ lat: 78.2232, lon: 15.6267 }, { lat: 59.9139, lon: 10.7522 }], costing: 'auto' } },
    // A point in the Norwegian Sea, far from any road.
    { file: 'no-edges.json', body: { locations: [{ lat: 66.0, lon: 2.0 }, { lat: 59.9139, lon: 10.7522 }], costing: 'auto' } },
  ];
  for (const c of cases) {
    const out = join(ERRORS, c.file);
    if (!force && await exists(out)) { console.log(`${c.file}: exists, skipped`); continue; }
    const { status, body } = await post('/route', { ...c.body, units: 'kilometers', id: 'tripcost' }, { allowError: true });
    await writeFile(out, JSON.stringify({ recorded: new Date().toISOString().slice(0, 10), request: c.body, status, body }, null, 2) + '\n');
    console.log(`${c.file}: HTTP ${status} ${JSON.stringify(body).slice(0, 120)}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const only = args.filter((a) => !a.startsWith('--'));
  const ids = only.length ? only : (await readdir(ROUTES, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  for (const id of ids) {
    try { await traceRoute(id, force); } catch (err) {
      console.error(`${id}: FAILED: ${err.message}`);
      if (/request cap/.test(err.message)) break;
    }
  }
  if (!only.length) await recordErrors(force);
  console.log(`${polite.count()} request(s) made.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
