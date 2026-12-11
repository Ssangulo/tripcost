// Long routes and pricing abroad (phase E4, D-097, D-098). No network: the OSRM sketch, the Valhalla
// pieces and the Norway-only traces come from tests/fixtures/long-routes/ (scripts/record-long-routes.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sketchesOf, cutSketch, osrmUrl, createOsrm, MAX_PIECE_M, LONG_ROUTE_M } from '../src/route/osrm.js';
import { fetchRoutes, planTrip } from '../src/route/plan.js';
import { routeBody, routeKey } from '../src/route/valhalla.js';
import { httpError } from '../src/route/http.js';
import { loadRouteData } from '../src/route/data.js';
import { fromValhalla, stitchTrips } from '../src/model/route/normalize.js';
import { tracePieces, parseTrace, applyTrace, MAX_TRACE_POINTS } from '../src/model/route/trace.js';
import { priceRoute, tollsAbroad } from '../src/model/route/index.js';
import { haversineM, encodePolyline } from '../src/model/route/geo.js';
import { items, sumTags } from '../src/ui/routeview.js';
import { loadTraced, tripsOfFixture } from './helpers/trace-fixture.js';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const DATA = await loadRouteData({ readJson });
const LONG = (id, f) => readJson(`tests/fixtures/long-routes/${id}/${f}`);
const MADRID = { osrm: LONG('trondheim-madrid', 'osrm.json'), valhalla: LONG('trondheim-madrid', 'valhalla.json'), meta: LONG('trondheim-madrid', 'meta.json') };
const HAMBURG = { valhalla: LONG('trondheim-hamburg', 'valhalla.json'), meta: LONG('trondheim-hamburg', 'meta.json') };
const TRONDHEIM = MADRID.meta.from;
const MADRID_PT = MADRID.meta.to;
const OPTS = { departure: new Date('2026-12-08T11:00:00+01:00'), fuel: 'diesel', tag: false, ferryDiscount: 'none', vehicleClass: 'AP1' };
const err = (code) => Object.assign(new Error(code), { code });

/** Fakes with the real clients' API, serving the Madrid fixture by request. */
function fakes({ failPiece = () => null } = {}) {
  const calls = [];
  const pieces = new Map();
  for (const s of MADRID.valhalla.sketches) {
    const pts = [TRONDHEIM, ...s.cuts, MADRID_PT];
    s.pieces.forEach((trip, k) => pieces.set(routeKey(pts[k], pts[k + 1], { alternates: 0 }), { trip, k }));
  }
  const valhalla = {
    async routes(from, to, { alternates }) {
      const key = routeKey(from, to, { alternates });
      calls.push(`route:${alternates}`);
      const hit = pieces.get(key);
      if (!hit) throw err('too-far');
      const f = failPiece(hit.k, key);
      if (f) throw err(f);
      return { key, trips: [hit.trip] };
    },
    async trace(trip, { shapes }) {
      calls.push(`trace:${shapes.length}`);
      throw err('timeout');
    },
  };
  const osrm = {
    async sketches(from) {
      calls.push('osrm');
      if (from.lat < 50) throw err('unavailable'); // the way back is not recorded
      return sketchesOf(MADRID.osrm);
    },
  };
  return { valhalla, osrm, calls };
}

// ---------------------------------------------------------------- the sketch and its cuts

test('sketchesOf: two OSRM sketches with their steps; ferries marked by the step mode', () => {
  const sk = sketchesOf(MADRID.osrm);
  assert.equal(sk.length, 2);
  for (const s of sk) {
    assert.equal(s.coords.length, s.vertexStep.length);
    assert.ok(Math.abs(s.cumM.at(-1) - s.distanceM) / s.distanceM < 0.01, 'joined steps ≈ OSRM distance');
  }
  assert.throws(() => sketchesOf({ code: 'NoRoute', message: 'x' }), { code: 'no-route' });
  assert.throws(() => sketchesOf({ code: 'Ok', routes: [] }), { code: 'bad-response' });
});

test('cutSketch: pieces ≤ 1,300 km by road, never cut on a ferry, the same cuts as recorded', () => {
  sketchesOf(MADRID.osrm).forEach((s, i) => {
    const cuts = cutSketch(s);
    assert.deepEqual(cuts, MADRID.valhalla.sketches[i].cuts);
    const marks = [0, ...cuts.map((c) => c.alongM), s.cumM.at(-1)];
    for (let k = 1; k < marks.length; k++) assert.ok(marks[k] - marks[k - 1] <= MAX_PIECE_M, `piece ${k} of sketch ${i}`);
    const pts = [TRONDHEIM, ...cuts, MADRID_PT].map((p) => [p.lon, p.lat]);
    for (let k = 1; k < pts.length; k++) assert.ok(haversineM(pts[k - 1], pts[k]) <= LONG_ROUTE_M);
    for (const c of cuts) {
      assert.equal(s.steps[s.vertexStep[c.idx]].mode, 'driving');
      assert.ok(Number.isInteger(c.heading) && c.heading >= 0 && c.heading < 360);
    }
  });
});

test('cutSketch: a ferry at the target moves the cut onto a road', () => {
  // A straight line north, 2,000 km, sailing from 950 to 1,050 km: the 1,000 km target lies on the ferry.
  const n = 2001;
  const coords = Array.from({ length: n }, (_, i) => [10, 40 + (i * 1000) / 111195]);
  const steps = [
    { mode: 'driving', type: 'depart', fromIdx: 0, toIdx: 950 },
    { mode: 'ferry', type: 'notification', fromIdx: 950, toIdx: 1050 },
    { mode: 'driving', type: 'turn', fromIdx: 1050, toIdx: n - 1 },
  ];
  const vertexStep = coords.map((_, i) => (i <= 950 ? 0 : i <= 1050 ? 1 : 2));
  const cumM = coords.map((_, i) => i * 1000);
  const sketch = { coords, cumM, vertexStep, steps: steps.map((s) => ({ ...s, distanceM: cumM[s.toIdx] - cumM[s.fromIdx] })) };
  const cuts = cutSketch(sketch);
  assert.equal(cuts.length, 1);
  assert.notEqual(vertexStep[cuts[0].idx], 1);
  assert.ok(Math.abs(cuts[0].alongM - 1e6) <= 60e3);
  assert.ok(cuts[0].heading === 0);
  // A sketch with no road near any target cannot be cut.
  const allFerry = { ...sketch, vertexStep: coords.map(() => 1) };
  assert.throws(() => cutSketch(allFerry), { code: 'too-far' });
  // A short sketch needs no cut.
  assert.deepEqual(cutSketch({ ...sketch, cumM: cumM.map((m) => m / 4) }), []);
});

test('osrmUrl and createOsrm: one GET, coordinates rounded, alternatives and steps, cached', async () => {
  const urls = [];
  const queue = { request: async (url, init) => (urls.push([url, init.method]), MADRID.osrm) };
  const osrm = createOsrm({ queue });
  const a = await osrm.sketches(TRONDHEIM, MADRID_PT);
  const b = await osrm.sketches(TRONDHEIM, MADRID_PT);
  assert.equal(a, b);
  assert.equal(urls.length, 1);
  assert.equal(urls[0][1], 'GET');
  assert.equal(urls[0][0], osrmUrl('https://routing.openstreetmap.de', TRONDHEIM, MADRID_PT));
  assert.match(urls[0][0], /routed-car\/route\/v1\/driving\/10\.39506,63\.43049;-3\.70358,40\.41689\?alternatives=1&steps=true&overview=false&geometries=polyline6$/);
});

test('OSRM error answers map to route error codes', () => {
  assert.equal(httpError(400, JSON.stringify({ code: 'NoRoute', message: 'Impossible route' })).code, 'no-route');
  assert.equal(httpError(400, JSON.stringify({ code: 'NoSegment', message: 'x' })).code, 'bad-location');
  assert.equal(httpError(400, JSON.stringify({ code: 'toString' })).code, 'bad-response');
});

test('Valhalla: a heading goes into the request and the cache key', () => {
  const cut = { lon: 10.5, lat: 59.1, heading: 183.4 };
  const body = routeBody(TRONDHEIM, cut, { alternates: 0 });
  assert.deepEqual(body.locations[1], { lat: 59.1, lon: 10.5, heading: 183, heading_tolerance: 45 });
  assert.equal('heading' in body.locations[0], false);
  assert.notEqual(routeKey(TRONDHEIM, cut), routeKey(TRONDHEIM, { lon: 10.5, lat: 59.1 }));
});

// ---------------------------------------------------------------- stitching

test('stitchTrips: legs appended, maneuver indices shifted by fromValhalla, summary summed', () => {
  const { pieces } = MADRID.valhalla.sketches[0];
  const stitched = stitchTrips(pieces);
  const parts = pieces.map(fromValhalla);
  const route = fromValhalla(stitched);
  assert.equal(route.coords.length, parts.reduce((n, p) => n + p.coords.length, 0) - (parts.length - 1));
  assert.ok(Math.abs(route.lengthM - parts.reduce((s, p) => s + p.lengthM, 0)) < 50, 'seams add no length');
  assert.ok(Math.abs(stitched.summary.length - pieces.reduce((s, p) => s + p.summary.length, 0)) < 1e-9);
  assert.equal(stitched.summary.time, pieces.reduce((s, p) => s + p.summary.time, 0));
  assert.equal(stitched.summary.has_toll, true);
  // The second piece's first toll span sits exactly where it sits in that piece, shifted.
  const shift = parts[0].coords.length - 1;
  assert.deepEqual(route.tollSpans.find((t) => t.fromIdx >= shift), { fromIdx: parts[1].tollSpans[0].fromIdx + shift, toIdx: parts[1].tollSpans[0].toIdx + shift });
  // Seams: each piece starts where the previous ended (snapped to the same edge, same heading).
  for (let k = 1; k < parts.length; k++) assert.ok(haversineM(parts[k - 1].coords.at(-1), parts[k].coords[0]) < 5);
  assert.equal(stitchTrips([pieces[0]]), pieces[0]);
  assert.throws(() => stitchTrips([]), TypeError);
});

// ---------------------------------------------------------------- fetching

test('fetchRoutes: a long trip = 1 OSRM + one Valhalla request per piece; km close to OSRM\'s', async () => {
  const { valhalla, osrm, calls } = fakes();
  const progress = [];
  const r = await fetchRoutes(TRONDHEIM, MADRID_PT, { valhalla, osrm, alternates: 2, onProgress: (p) => progress.push(`${p.done}/${p.total}`) });
  assert.deepEqual(calls, ['osrm', ...Array(3 + 4).fill('route:0')]);
  assert.deepEqual(progress, ['0/1', '1/8', '2/8', '3/8', '4/8', '5/8', '6/8', '7/8', '8/8']);
  assert.equal(r.trips.length, 2);
  assert.match(r.key, /^long:/);
  const sk = sketchesOf(MADRID.osrm);
  // Route 1 within 2 % of its sketch (recorded: 3,707 vs 3,708 km). Between two cuts Valhalla picks
  // its own road, so the alternative may come out shorter than OSRM's (recorded: 3,795 vs 3,936 km).
  r.trips.forEach((t, i) => {
    const km = fromValhalla(t).lengthM / 1000;
    assert.ok(Math.abs(km - sk[i].distanceM / 1000) / (sk[i].distanceM / 1000) < (i === 0 ? 0.02 : 0.05), `trip ${i}: ${km} km`);
  });
});

test('fetchRoutes: a sketch whose piece fails is dropped; all failing = too-far, or the network error', async () => {
  const one = fakes({ failPiece: (k, key) => (key.includes('alt0') && k === 3 ? 'no-route' : null) }); // only sketch 2 has a 4th piece
  const r = await fetchRoutes(TRONDHEIM, MADRID_PT, { ...one, alternates: 2 });
  assert.equal(r.trips.length, 1);
  const none = fakes({ failPiece: (k) => (k === 1 ? 'no-route' : null) });
  await assert.rejects(fetchRoutes(TRONDHEIM, MADRID_PT, { ...none, alternates: 2 }), { code: 'too-far' });
  const offline = fakes({ failPiece: () => 'offline' });
  await assert.rejects(fetchRoutes(TRONDHEIM, MADRID_PT, { ...offline, alternates: 2 }), { code: 'offline' });
  const aborted = fakes({ failPiece: () => 'aborted' });
  await assert.rejects(fetchRoutes(TRONDHEIM, MADRID_PT, { ...aborted, alternates: 2 }), { code: 'aborted' });
});

test('fetchRoutes: a short trip is unchanged (one Valhalla request with alternatives, no OSRM)', async () => {
  const calls = [];
  const valhalla = { routes: async (f, t, o) => (calls.push(o.alternates), { key: 'k', trips: [] }) };
  const osrm = { sketches: async () => calls.push('osrm') };
  await fetchRoutes(TRONDHEIM, HAMBURG.meta.to, { valhalla, osrm, alternates: 2 });
  assert.deepEqual(calls, [2]);
  // Without an OSRM client a long trip goes to Valhalla as before (and fails 'too-far' there).
  await fetchRoutes(TRONDHEIM, MADRID_PT, { valhalla, alternates: 2 });
  assert.deepEqual(calls, [2, 2]);
});

test('planTrip: progress on a long trip, traces sent only for the part inside Norway', async () => {
  const { valhalla, osrm, calls } = fakes();
  const progress = [];
  const plan = await planTrip({ from: TRONDHEIM, to: MADRID_PT, withReturn: true, valhalla, osrm, data: DATA, priceOpts: OPTS, onProgress: (p) => progress.push(p.dir) });
  assert.equal(plan.out.length, 2);
  assert.equal(plan.backError, 'unavailable');
  assert.ok(progress.includes('out') && progress.includes('back'));
  assert.deepEqual(calls.filter((c) => c.startsWith('trace')), ['trace:1', 'trace:1']);
  for (const a of plan.out) assert.equal(a.priced.complete, false);
});

// ---------------------------------------------------------------- traces inside Norway

test('tracePieces: a Norwegian route sends its legs; a route abroad sends its Norwegian run only', () => {
  const [oslo] = loadTraced('trondheim-oslo');
  const r = fromValhalla(oslo.trip);
  assert.deepEqual(tracePieces(r, oslo.trip, { inNorway: DATA.inNorway }).map((p) => p.shape), oslo.trip.legs.map((l) => l.shape));
  assert.deepEqual(tracePieces(r, oslo.trip).map((p) => p.shape), oslo.trip.legs.map((l) => l.shape));

  const trip = tripsOfFixture(HAMBURG.valhalla)[0];
  const route = fromValhalla(trip);
  const pieces = tracePieces(route, trip, { inNorway: DATA.inNorway });
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].fromIdx, 0);
  const end = route.coords[pieces[0].toIdx];
  assert.ok(end[1] > 59 && end[1] < 59.2 && end[0] > 11 && end[0] < 11.4, `ends at the Svinesund border: ${end}`);
  assert.ok(pieces[0].toIdx + 1 <= MAX_TRACE_POINTS);

  // Never in Norway: nothing to trace.
  const abroad = { coords: route.coords.slice(-50), cumM: route.cumM.slice(-50) };
  assert.deepEqual(tracePieces(abroad, { legs: [{ shape: encodePolyline(abroad.coords) }] }, { inNorway: DATA.inNorway }), []);
});

test('tracePieces: a long Norwegian line is split into pieces under the server limit that share their ends', () => {
  const coords = Array.from({ length: 40000 }, (_, i) => [10 + i * 1e-5, 63]);
  const trip = { legs: [{ shape: encodePolyline(coords) }] };
  const pieces = tracePieces({ coords, cumM: coords.map((_, i) => i) }, trip, { inNorway: () => true });
  assert.equal(pieces.length, 3);
  assert.deepEqual(pieces.map((p) => [p.fromIdx, p.toIdx]), [[0, 14999], [14999, 29998], [29998, 39999]]);
});

test('parseTrace: a partial trace keeps maneuver timing but its gantries count; a repeated last vertex is accepted', () => {
  for (const id of ['trondheim-hamburg', 'trondheim-madrid']) {
    for (const t of loadTraced(id, { long: true })) {
      const parsed = parseTrace(t.traceLegs, t.trip, t.pieces);
      assert.equal(parsed.reason, 'partial', `${id} ${t.tripIdx}: ${parsed.detail}`);
      assert.equal(parsed.shapeOk, true);
      const route = applyTrace(fromValhalla(t.trip), parsed);
      assert.equal(route.timing, 'maneuver');
      assert.equal(route.gantryCheck, 'ok');
      assert.ok(route.gantries.length > 0);
      for (const g of route.gantries) assert.equal(DATA.inNorway(g.lonlat), true);
    }
  }
  // The recorded Svinesund answers repeat the last vertex once.
  const [t] = loadTraced('trondheim-hamburg', { long: true });
  assert.equal(t.traceLegs[0].shape === t.pieces[0].shape, false);
  // A route that never enters Norway: no pieces, checked and clean.
  const none = applyTrace(fromValhalla(t.trip), parseTrace([], t.trip, []));
  assert.deepEqual([none.gantryCheck, none.gantries.length, none.timing], ['ok', 0, 'maneuver']);
});

// ---------------------------------------------------------------- tolls abroad

test('Trondheim–Madrid: the Norwegian tolls as far as Oslo, plus one "Tolls outside Norway" line', () => {
  const [t] = loadTraced('trondheim-madrid', { long: true });
  const route = applyTrace(fromValhalla(t.trip), parseTrace(t.traceLegs, t.trip, t.pieces));
  const pr = priceRoute(route, DATA, OPTS);
  const [oslo] = loadTraced('trondheim-oslo');
  const ref = priceRoute(applyTrace(fromValhalla(oslo.trip), parseTrace(oslo.traceLegs, oslo.trip)), DATA, OPTS);
  assert.equal(pr.tolls, ref.tolls);
  assert.ok(pr.tollsAbroad);
  assert.equal(DATA.inNorway(pr.tollsAbroad.lonlat), false);
  assert.ok(pr.tollsAbroad.alongM > 700e3, 'the first one is past the border, not the Oslo→Gothenburg maneuver');
  assert.equal(pr.complete, false);
  const alt = { route, priced: pr };
  const its = items(alt, { departure: OPTS.departure });
  const line = its.filter((x) => x.kind === 'toll-abroad');
  assert.equal(line.length, 1);
  assert.deepEqual([line[0].price, line[0].counted, line[0].tags, line[0].lonlat], [null, false, ['unknown'], null]);
  assert.deepEqual(sumTags(alt).tolls, ['unknown']);
});

test('tollsAbroad: inside Norway never; abroad always; across the border unless a Norwegian toll explains it', () => {
  const inNorway = ([lon]) => lon < 0;
  const coords = Array.from({ length: 21 }, (_, i) => [i - 10, 60]);
  const cumM = coords.map((_, i) => i * 1000);
  const r = (spans) => ({ coords, cumM, tollSpans: spans });
  assert.equal(tollsAbroad(r([{ fromIdx: 0, toIdx: 5 }]), inNorway), null);
  assert.deepEqual(tollsAbroad(r([{ fromIdx: 12, toIdx: 15 }]), inNorway), { count: 1, alongM: 12000, lonlat: [2, 60] });
  assert.deepEqual(tollsAbroad(r([{ fromIdx: 5, toIdx: 15 }]), inNorway), { count: 1, alongM: 10000, lonlat: [0, 60] });
  assert.equal(tollsAbroad(r([{ fromIdx: 5, toIdx: 15 }]), inNorway, [6000]), null);
  assert.equal(tollsAbroad(r([{ fromIdx: 12, toIdx: 15 }]), inNorway, [13000]).count, 1, 'a Norwegian toll cannot explain a span wholly abroad');
  assert.equal(tollsAbroad(r([{ fromIdx: 12, toIdx: 15 }]), undefined), null);
  assert.equal(tollsAbroad({ coords, cumM }, inNorway), null);
});

test('routes inside Norway carry no foreign-toll line', () => {
  for (const id of ['trondheim-oslo', 'stavanger-bergen', 'bergen-sogndal', 'kristiansand-stavanger']) {
    for (const t of loadTraced(id)) {
      const pr = priceRoute(fromValhalla(t.trip), DATA, OPTS);
      assert.equal(pr.tollsAbroad, null, `${id} ${t.tripIdx}`);
    }
  }
});

test('Trondheim–Hamburg: the ferry route has no foreign toll, the bridge routes do', () => {
  const lines = loadTraced('trondheim-hamburg', { long: true }).map((t) => {
    const route = applyTrace(fromValhalla(t.trip), parseTrace(t.traceLegs, t.trip, t.pieces));
    return !!priceRoute(route, DATA, OPTS).tollsAbroad;
  });
  assert.deepEqual(lines, [true, false, true]);
});
