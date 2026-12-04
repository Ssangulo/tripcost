// Edge timing from /trace_attributes (src/model/route/trace.js, D-045). Recorded fixtures, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tracedRouteIds, loadTraced } from './helpers/trace-fixture.js';
import { decodePolyline } from '../src/model/route/geo.js';
import { fromValhalla, timeAt } from '../src/model/route/normalize.js';
import { parseTrace, applyTrace } from '../src/model/route/trace.js';
import { matchStations } from '../src/model/route/tolls.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} (±${tol})`);
const clone = (x) => JSON.parse(JSON.stringify(x));

/** Encoder for synthetic Valhalla shapes (inverse of decodePolyline), as in route-geo.test.js. */
function encode(coords, precision = 6) {
  const f = 10 ** precision;
  let out = '';
  let pLat = 0;
  let pLon = 0;
  const enc = (v) => {
    let x = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (x >= 0x20) { s += String.fromCharCode((0x20 | (x & 0x1f)) + 63); x >>= 5; }
    return s + String.fromCharCode(x + 63);
  };
  for (const [lon, lat] of coords) {
    const la = Math.round(lat * f);
    const lo = Math.round(lon * f);
    out += enc(la - pLat) + enc(lo - pLon);
    pLat = la;
    pLon = lo;
  }
  return out;
}

/** Every fixture trip with its route and parsed trace. */
const CASES = tracedRouteIds().flatMap((id) =>
  loadTraced(id).map(({ tripIdx, trip, traceLegs }) => ({ id, tripIdx, trip, traceLegs })),
);
/** The one recorded trip whose trace total disagrees with its summary (+27.4 s, 1.7 %; see report). */
const EXPECT_FALLBACK = new Set(['no-toll#0']);

test('fixtures: 13 traced routes, 23 trips', () => {
  assert.equal(new Set(CASES.map((c) => c.id)).size, 13);
  assert.equal(CASES.length, 23);
});

for (const { id, tripIdx, trip, traceLegs } of CASES) {
  test(`${id} trip ${tripIdx}: parse + apply trace`, () => {
    const route = fromValhalla(trip);
    const before = clone(route);
    const cumSRef = route.cumS;
    const parsed = parseTrace(traceLegs, trip);
    const out = applyTrace(route, parsed);

    // Input untouched; line shared by reference.
    assert.deepEqual(clone(route), before, 'input route not mutated');
    assert.equal(route.cumS, cumSRef);
    assert.notEqual(out, route);
    assert.equal(out.coords, route.coords, 'coords shared');
    assert.equal(out.cumM, route.cumM, 'cumM shared');
    assert.equal(out.ferries, route.ferries, 'ferries shared');
    assert.equal(out.durationS, route.durationS, 'durationS stays the summary value');

    // Shape check passes on every recorded trip (incl. the 1e-6° re-encoded end vertices).
    assert.equal(parsed.shapeOk, true, parsed.detail);
    assert.equal(out.gantryCheck, 'ok');
    const nGantryNodes = traceLegs.flatMap((l) => l.edges).filter((e) => e.end_node.type === 'toll_gantry').length;
    assert.equal(out.gantries.length, nGantryNodes, 'one gantry per toll_gantry node');
    for (const g of out.gantries) {
      assert.equal(g.alongM, route.cumM[g.idx]);
      assert.equal(g.lonlat, route.coords[g.idx]);
    }

    if (EXPECT_FALLBACK.has(`${id}#${tripIdx}`)) {
      assert.equal(parsed.ok, false);
      assert.equal(parsed.reason, 'total-mismatch');
      assert.equal(out.timing, 'maneuver');
      assert.equal(out.timingReason, 'total-mismatch');
      assert.match(out.timingDetail, /trace 1597\.187 s vs summary 1569\.769 s/);
      assert.equal(out.cumS, route.cumS, 'maneuver timing kept');
      return;
    }
    assert.equal(parsed.ok, true, `${parsed.reason}: ${parsed.detail}`);
    assert.equal(out.timing, 'edge');
    assert.equal(out.timingReason, undefined);
    assert.notEqual(out.cumS, route.cumS);
    assert.equal(out.cumS.length, route.coords.length);
    assert.equal(out.cumS[0], 0);
    for (let i = 1; i < out.cumS.length; i++) assert.ok(out.cumS[i] >= out.cumS[i - 1], `cumS decreases at ${i}`);
    // Every edge end node carries exactly the router's elapsed time.
    for (const leg of parsed.legs) for (const [idx, s] of leg.nodeTimes) near(out.cumS[idx], s, 1e-9, `node ${idx}`);
    near(out.cumS[out.cumS.length - 1], parsed.traceTotalS, 1e-9);
    near(parsed.traceTotalS, trip.summary.time, Math.max(2, 0.005 * trip.summary.time));
    // Ferry legs: the edge time across a ferry equals the type-28 maneuver time (incl. Valhalla's penalty).
    for (const f of route.ferries) {
      near(out.cumS[f.toIdx] - out.cumS[f.fromIdx], route.cumS[f.toIdx] - route.cumS[f.fromIdx], 0.5, `ferry ${f.name}`);
    }
  });
}

test('bodo-moskenes and no-toll trip 1: answer shape differs at an end vertex by ~1e-6°, still accepted', () => {
  for (const [id, idx] of [['bodo-moskenes', 0], ['no-toll', 1]]) {
    const { trip, traceLegs } = loadTraced(id)[idx];
    assert.notEqual(traceLegs[0].shape, trip.legs[0].shape, `${id}: not byte-identical`);
    const parsed = parseTrace(traceLegs, trip);
    assert.equal(parsed.ok, true, `${id}: ${parsed.detail}`);
  }
});

function oneCase(id = 'trondheim-cordons', idx = 0) {
  const { trip, traceLegs } = loadTraced(id)[idx];
  return { trip, traceLegs: clone(traceLegs) };
}

test('tampered shape (one vertex moved ~11 m) falls back, gantries unavailable', () => {
  const { trip, traceLegs } = oneCase();
  const pts = decodePolyline(traceLegs[0].shape);
  pts[100] = [pts[100][0], pts[100][1] + 0.0001];
  traceLegs[0].shape = encode(pts);
  const parsed = parseTrace(traceLegs, trip);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.shapeOk, false);
  assert.equal(parsed.reason, 'shape-mismatch');
  assert.match(parsed.detail, /vertex 100 is 11\.\d+ m off/);
  const route = fromValhalla(trip);
  const out = applyTrace(route, parsed);
  assert.equal(out.timing, 'maneuver');
  assert.equal(out.timingReason, 'shape-mismatch');
  assert.equal(out.cumS, route.cumS);
  assert.deepEqual(out.gantries, []);
  assert.equal(out.gantryCheck, 'unavailable');
});

test('answer with a different vertex count or no shape falls back', () => {
  const { trip, traceLegs } = oneCase();
  const pts = decodePolyline(traceLegs[0].shape);
  traceLegs[0].shape = encode(pts.slice(0, -1));
  assert.match(parseTrace(traceLegs, trip).detail, /457 vertices in the answer vs 458 requested/);
  delete traceLegs[0].shape;
  assert.equal(parseTrace(traceLegs, trip).reason, 'shape-mismatch');
});

test('time going backwards falls back; gantry positions are still trusted', () => {
  const { trip, traceLegs } = oneCase();
  traceLegs[0].edges[50].end_node.elapsed_time = traceLegs[0].edges[48].end_node.elapsed_time - 1;
  const parsed = parseTrace(traceLegs, trip);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.reason, 'times-invalid');
  assert.equal(parsed.shapeOk, true);
  const out = applyTrace(fromValhalla(trip), parsed);
  assert.equal(out.timing, 'maneuver');
  assert.equal(out.timingReason, 'times-invalid');
  assert.equal(out.gantryCheck, 'ok');
  assert.equal(out.gantries.length, 2);
});

test('non-contiguous edges and wrong leg count fall back', () => {
  const { trip, traceLegs } = oneCase();
  const gap = clone(traceLegs);
  gap[0].edges.splice(10, 1);
  assert.equal(parseTrace(gap, trip).reason, 'edges-invalid');
  const short = clone(traceLegs);
  short[0].edges.pop();
  assert.match(parseTrace(short, trip).detail, /edges end at vertex/);
  assert.equal(parseTrace([], trip).reason, 'leg-count');
  const out = applyTrace(fromValhalla(trip), parseTrace([], trip));
  assert.equal(out.gantryCheck, 'unavailable');
});

test('no trace at all (request failed) keeps maneuver timing', () => {
  const { trip } = oneCase();
  const route = fromValhalla(trip);
  const out = applyTrace(route, null);
  assert.equal(out.timing, 'maneuver');
  assert.equal(out.timingReason, 'no-trace');
  assert.equal(out.cumS, route.cumS);
  assert.deepEqual(out.gantries, []);
  assert.equal(out.gantryCheck, 'unavailable');
});

test('a trace of another route is rejected (route-mismatch)', () => {
  const a = oneCase('trondheim-cordons', 0);
  const b = oneCase('trondheim-cordons', 1);
  const out = applyTrace(fromValhalla(b.trip), parseTrace(a.traceLegs, a.trip));
  assert.equal(out.timing, 'maneuver');
  assert.equal(out.timingReason, 'route-mismatch');
});

test('multi-leg synthetic trip: indices offset like fromValhalla, times shifted by earlier legs', () => {
  const leg1 = [[5.0, 60.0], [5.0, 60.01], [5.0, 60.02]];
  const leg2 = [[5.0, 60.02], [5.0, 60.03], [5.0, 60.04], [5.0, 60.06]];
  const trip = {
    summary: { time: 400 },
    legs: [
      { shape: encode(leg1), maneuvers: [{ type: 1, begin_shape_index: 0, end_shape_index: 2, time: 100 }, { type: 4, begin_shape_index: 2, end_shape_index: 2, time: 0 }] },
      { shape: encode(leg2), maneuvers: [{ type: 1, begin_shape_index: 0, end_shape_index: 3, time: 300 }, { type: 4, begin_shape_index: 3, end_shape_index: 3, time: 0 }] },
    ],
  };
  const edge = (b, e, t, type = 'street_intersection') => ({ begin_shape_index: b, end_shape_index: e, end_node: { elapsed_time: t, type } });
  const traceLegs = [
    { shape: trip.legs[0].shape, edges: [edge(0, 1, 80), edge(1, 2, 100)] },
    { shape: trip.legs[1].shape, edges: [edge(0, 1, 50, 'toll_gantry'), edge(1, 3, 300)] },
  ];
  const parsed = parseTrace(traceLegs, trip);
  assert.equal(parsed.ok, true, parsed.detail);
  assert.deepEqual(parsed.legs[0].nodeTimes, [[0, 0], [1, 80], [2, 100]]);
  assert.deepEqual(parsed.legs[1].nodeTimes, [[2, 100], [3, 150], [5, 400]]);
  assert.deepEqual(parsed.legs[1].gantries, [{ idx: 3 }]);
  const route = fromValhalla(trip);
  assert.equal(route.coords.length, 6);
  const out = applyTrace(route, parsed);
  assert.equal(out.timing, 'edge');
  assert.deepEqual([0, 1, 2, 3, 5].map((i) => out.cumS[i]), [0, 80, 100, 150, 400]);
  // Vertex 4 lies a third of the way (by length) from 3 to 5.
  near(out.cumS[4], 150 + 250 * (route.cumM[4] - route.cumM[3]) / (route.cumM[5] - route.cumM[3]), 1e-9);
  assert.deepEqual(out.gantries, [{ idx: 3, alongM: route.cumM[3], lonlat: route.coords[3] }]);
  // Maneuver timing would have put vertex 1 at 50 s; the edge says 80 s.
  near(route.cumS[1], 50, 1e-6);
});

test('a real trip split into two legs gives the same edge timing as the one-leg trip', () => {
  const { trip, traceLegs } = loadTraced('trondheim-oslo')[0];
  const coords = decodePolyline(trip.legs[0].shape);
  const edges = traceLegs[0].edges;
  // Split at a maneuver boundary near the middle that is also an edge end.
  const ends = new Set(edges.map((e) => e.end_shape_index));
  const k = trip.legs[0].maneuvers.map((m) => m.begin_shape_index).find((i) => i > coords.length / 2 && ends.has(i));
  const kTime = edges.find((e) => e.end_shape_index === k).end_node.elapsed_time;
  const mans = trip.legs[0].maneuvers;
  const split = {
    summary: trip.summary,
    legs: [
      { shape: encode(coords.slice(0, k + 1)), maneuvers: [...mans.filter((m) => m.end_shape_index <= k), { type: 4, begin_shape_index: k, end_shape_index: k, time: 0 }] },
      { shape: encode(coords.slice(k)), maneuvers: mans.filter((m) => m.begin_shape_index >= k).map((m) => ({ ...m, begin_shape_index: m.begin_shape_index - k, end_shape_index: m.end_shape_index - k })) },
    ],
  };
  const splitTrace = [
    { shape: split.legs[0].shape, edges: edges.filter((e) => e.end_shape_index <= k) },
    {
      shape: split.legs[1].shape,
      edges: edges
        .filter((e) => e.begin_shape_index >= k)
        .map((e) => ({ ...e, begin_shape_index: e.begin_shape_index - k, end_shape_index: e.end_shape_index - k, end_node: { ...e.end_node, elapsed_time: e.end_node.elapsed_time - kTime } })),
    },
  ];
  const one = applyTrace(fromValhalla(trip), parseTrace(traceLegs, trip));
  const parsed2 = parseTrace(splitTrace, split);
  assert.equal(parsed2.ok, true, parsed2.detail);
  const two = applyTrace(fromValhalla(split), parsed2);
  assert.equal(two.coords.length, one.coords.length);
  assert.equal(two.timing, 'edge');
  for (let i = 0; i < one.cumS.length; i++) near(two.cumS[i], one.cumS[i], 1e-6, `vertex ${i}`);
  assert.deepEqual(two.gantries.map((g) => g.idx), one.gantries.map((g) => g.idx));
});

// Evidence for A-19 (not an assertion beyond sanity): how far maneuver-spread time is from the
// router's edge time, at any vertex and at the toll stations the engine matches.
test('A-19 evidence: maneuver-spread vs edge time, per trip', (t) => {
  const stations = JSON.parse(readFileSync(new URL('../data/tolls/stations.json', import.meta.url), 'utf8')).stations;
  const departure = new Date('2026-12-08T11:00:00+01:00');
  const rows = [];
  for (const { id, tripIdx, trip, traceLegs } of CASES) {
    const route = fromValhalla(trip);
    const parsed = parseTrace(traceLegs, trip);
    const edge = applyTrace(route, { ...parsed, ok: parsed.shapeOk }); // evidence only: force edge timing
    let maxAll = 0;
    let atAll = 0;
    for (let i = 0; i < route.cumS.length; i++) {
      const d = edge.cumS[i] - route.cumS[i];
      if (Math.abs(d) > Math.abs(maxAll)) [maxAll, atAll] = [d, i];
    }
    const passings = matchStations(route, stations, { departure });
    let maxToll = 0;
    for (const p of passings) {
      const d = timeAt(edge, p.alongM) - timeAt(route, p.alongM);
      if (Math.abs(d) > Math.abs(maxToll)) maxToll = d;
    }
    rows.push({ trip: `${id}#${tripIdx}`, ok: parsed.ok, maxAll, atKm: route.cumM[atAll] / 1000, tolls: passings.length, maxToll });
    assert.ok(Math.abs(maxAll) < 600, `${id}#${tripIdx}: implausible shift`);
  }
  t.diagnostic('trip | edge timing | max shift any vertex (s) @ km | toll passings | max shift at a toll (s)');
  for (const r of rows) {
    t.diagnostic(`${r.trip} | ${r.ok ? 'edge' : 'FALLBACK'} | ${r.maxAll.toFixed(1)} @ ${r.atKm.toFixed(1)} | ${r.tolls} | ${r.maxToll.toFixed(1)}`);
  }
});
