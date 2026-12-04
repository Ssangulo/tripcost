// Toll gantries as a second toll signal (D-046, extends D-043): src/model/route/tolls.js
// matchStationsDetailed + priceRoute. OpenStreetMap toll_gantry nodes along the route (Valhalla
// /trace_attributes, recorded in tests/fixtures/routes/<id>/trace.json) either confirm a station we
// already match, rescue one only the link check rejected, or stay a warning. No network.
//
// 1. Without gantries the passings are exactly matchStations' (R1 unchanged), on every fixture trip of
//    both routers; with the recorded gantries no fixture passing is removed.
// 2. On every traced fixture trip the gantry status table equals meta.json `expected.gantries`
//    (hand-maintained: every rescued station, unmatched gantry and ferry-terminal gantry carries a
//    verified explanation; UPDATE_SNAPSHOTS does not touch it).
// 3. Synthetic cases for each rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cumulativeM, decodePolyline, haversineM } from '../src/model/route/geo.js';
import { fromValhalla, fromVegvesenV2 } from '../src/model/route/normalize.js';
import {
  matchStations, matchStationsDetailed, directionCheck, priceTolls,
  GANTRY_ALONG_M, GANTRY_IGNORE_M, FERRY_TERMINAL_M, IGNORED_GANTRIES,
} from '../src/model/route/tolls.js';
import { priceRoute } from '../src/model/route/index.js';
import { tracedRouteIds, loadTraced } from './helpers/trace-fixture.js';

const ROOT = new URL('../', import.meta.url);
const FIX = new URL('fixtures/routes/', import.meta.url);
const read = (u) => JSON.parse(readFileSync(u, 'utf8'));
const stations = read(new URL('data/tolls/stations.json', ROOT)).stations;
const tables = ['bergen', 'kristiansand', 'nord-jaeren', 'oslo', 'trondheim'].map((t) =>
  read(new URL(`data/tolls/projects/${t}.json`, ROOT)));
const crossings = [
  ...read(new URL('data/ferries/crossings.json', ROOT)).crossings,
  ...read(new URL('data/ferries/manual.json', ROOT)).crossings,
];
const DATA = { stations, tables, crossings };
const SNAP_DEPARTURE = '2026-12-08T11:00:00+01:00';
const STATUSES = ['explained', 'rescued', 'in-ferry', 'ignored', 'unmatched'];
const IDS = [
  'trondheim-oslo', 'oslo-trondheim', 'stavanger-bergen', 'bergen-sogndal', 'oslo-inbound', 'oslo-outbound',
  'bergen-ring-in', 'bergen-ring-out', 'trondheim-cordons', 'kristiansand-stavanger', 'bodo-moskenes',
  'moss-horten', 'no-toll',
];

/**
 * The gantries of one traced trip, as applyTrace sets route.gantries: a toll_gantry end node at
 * edges[].end_shape_index. Indices refer to the trace's own shape; where that differs from the
 * request's (a re-snapped vertex) the point is located on the route and must coincide with a vertex.
 */
function gantriesOf(route, trip, traceLegs) {
  assert.equal(traceLegs.length, 1, 'single-leg fixture trips');
  const leg = traceLegs[0];
  const traceShape = leg.shape === trip.legs[0].shape ? null : decodePolyline(leg.shape, 6);
  return leg.edges.filter((e) => e.end_node.type === 'toll_gantry').map((e) => {
    let idx = e.end_shape_index;
    if (traceShape) {
      const p = traceShape[idx];
      let best = 0;
      route.coords.forEach((c, i) => { if (haversineM(c, p) < haversineM(route.coords[best], p)) best = i; });
      assert.ok(haversineM(route.coords[best], p) < 1, 'trace gantry vertex lies on the route');
      idx = best;
    }
    return { idx, alongM: route.cumM[idx], lonlat: route.coords[idx] };
  });
}
const departureOf = (meta) => new Date(meta.expected?.departure || SNAP_DEPARTURE);

// ---- 1. Without gantries nothing changes ---------------------------------------------------------
test('gantries: no trace → passings exactly matchStations\' and gantries null (every fixture trip, both routers)', () => {
  for (const id of IDS) {
    const meta = read(new URL(`${id}/meta.json`, FIX));
    const v = read(new URL(`${id}/valhalla.json`, FIX));
    const g = read(new URL(`${id}/vegvesen-v2.json`, FIX));
    const routes = [
      ...[v.trip, ...(v.alternates || []).map((a) => a.trip)].map((t) => fromValhalla(t)),
      ...g.routes.features.map((f, i) => fromVegvesenV2(f, g.directions[i].summary.totalTime * 60)),
    ];
    const departure = departureOf(meta);
    routes.forEach((route, i) => {
      const base = matchStations(route, stations, { departure });
      const det = matchStationsDetailed(route, stations, { departure });
      assert.equal(det.gantries, null, `${id} route ${i}`);
      assert.deepEqual(det.passings, base, `${id} route ${i}`);
      const empty = matchStationsDetailed({ ...route, gantries: [] }, stations, { departure });
      assert.deepEqual(empty.gantries, [], `${id} route ${i}`);
      assert.deepEqual(empty.passings, base, `${id} route ${i}`);
      // trace.js marks an untrustworthy trace gantryCheck 'unavailable' with gantries []: not checked.
      const unchecked = matchStationsDetailed({ ...route, gantries: [], gantryCheck: 'unavailable' }, stations, { departure });
      assert.equal(unchecked.gantries, null, `${id} route ${i}`);
      assert.deepEqual(unchecked.passings, base, `${id} route ${i}`);
    });
  }
});

// ---- 2. Recorded gantries on the reference routes ------------------------------------------------
for (const id of tracedRouteIds()) {
  test(`gantries: ${id} status table matches meta.json expected.gantries`, () => {
    const meta = read(new URL(`${id}/meta.json`, FIX));
    const exp = meta.expected?.gantries?.trips;
    assert.ok(exp, `${id}/meta.json has no expected.gantries.trips`);
    const traced = loadTraced(id);
    assert.equal(exp.length, traced.length, 'one expected entry per Valhalla trip');
    const departure = departureOf(meta);
    for (const { tripIdx, trip, traceLegs } of traced) {
      const label = `${id} trip ${tripIdx}`;
      const route = fromValhalla(trip);
      const gantries = gantriesOf(route, trip, traceLegs);
      const base = matchStations(route, stations, { departure });
      const det = matchStationsDetailed({ ...route, gantries }, stations, { departure });
      const e = exp[tripIdx];

      assert.equal(det.gantries.length, gantries.length, `${label}: one status per gantry`);
      const counts = Object.fromEntries(STATUSES.map((s) => [s, det.gantries.filter((g) => g.status === s).length]));
      assert.deepEqual(counts, e.counts, `${label}: gantry counts by status`);

      // Rescued stations: exactly the listed ones, each with an explanation.
      const rescued = det.gantries.filter((g) => g.status === 'rescued').map((g) => g.stationId).sort((a, b) => a - b);
      assert.deepEqual(rescued, e.rescued.map((r) => r.stationId).sort((a, b) => a - b), `${label}: rescued stations`);
      // Unmatched and ferry-terminal gantries: exactly the listed points (±2 m), each explained.
      const samePoints = (got, want, what) => {
        assert.equal(got.length, want.length, `${label}: ${what}`);
        for (const g of got) {
          assert.ok(want.some((w) => haversineM(w.lonlat, g.lonlat) <= 2), `${label}: ${what} gantry at ${g.lonlat} not listed`);
        }
      };
      samePoints(det.gantries.filter((g) => g.status === 'unmatched'), e.unmatched, 'unmatched');
      samePoints(det.gantries.filter((g) => g.reason === 'ferry-terminal'), e.ferryTerminal, 'ferry-terminal');
      for (const x of [...e.rescued, ...e.unmatched, ...e.ferryTerminal]) {
        assert.ok(typeof x.reason === 'string' && x.reason.length > 20, `${label}: every listed gantry carries a verified reason`);
      }

      // Every explained gantry names a station hit within GANTRY_ALONG_M along the route.
      for (const g of det.gantries.filter((x) => x.status === 'explained')) {
        assert.ok(Number.isInteger(g.stationId) && g.reason, `${label}: explained gantry at ${g.alongM} names its station`);
      }
      // A gantry never removes a toll: every R1 passing is still there, and nothing else is unless rescued.
      const ids = (ps) => ps.map((p) => p.stationId);
      const added = det.passings.filter((p) => p.flags.includes('rescued-by-gantry'));
      assert.deepEqual(ids(det.passings.filter((p) => !added.includes(p))), ids(base), `${label}: R1 passings kept`);
    }
  });
}

test('gantries: trondheim-oslo — E6 Lodalen (73 m from its matched NVDB object) is explained by the charged station', () => {
  const [{ trip, traceLegs }] = loadTraced('trondheim-oslo');
  const route = fromValhalla(trip);
  const gantries = gantriesOf(route, trip, traceLegs);
  const det = matchStationsDetailed({ ...route, gantries }, stations, { departure: new Date(SNAP_DEPARTURE) });
  const lodalen = det.gantries.find((g) => g.stationId === 1004721907);
  assert.ok(lodalen, 'the Lodalen gantry is explained by the charged object 1004721907');
  assert.equal(lodalen.status, 'explained');
  assert.equal(lodalen.reason, 'accepted');
  const p = det.passings.find((x) => x.stationId === 1004721907);
  assert.ok(Math.abs(p.alongM - lodalen.alongM) > 50 && Math.abs(p.alongM - lodalen.alongM) <= GANTRY_ALONG_M);
});

test('gantries: priceRoute on a traced fixture — same price as without the trace, gantries exposed', () => {
  const [{ trip, traceLegs }] = loadTraced('stavanger-bergen');
  const route = fromValhalla(trip);
  const opts = { fuel: 'diesel', tag: false, vehicleClass: 'AP1', ferryDiscount: 'none', departure: new Date(SNAP_DEPARTURE) };
  const without = priceRoute(route, DATA, opts);
  const withG = priceRoute({ ...route, gantries: gantriesOf(route, trip, traceLegs) }, DATA, opts);
  assert.equal(without.gantries, null);
  assert.equal(without.unidentifiedTolls, null);
  assert.equal(withG.tolls, without.tolls);
  assert.equal(withG.ferries, without.ferries);
  assert.equal(withG.complete, without.complete);
  assert.equal(withG.gantries.length, 5);
  assert.equal(withG.unidentifiedTolls, 0, 'the Mortavika ferry check-in gantry is not a warning');
});

// ---- 3. Synthetic cases ----------------------------------------------------------------------------
const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
/** Point at distance d (m) and bearing b (deg) from [lon, lat] on a sphere. */
function dest([lon, lat], b, d) {
  const φ1 = rad(lat);
  const δ = d / R;
  const θ = rad(b);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 = rad(lon) + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return [deg(λ2), deg(φ2)];
}
/** Straight line of `len` m from p at bearing b, a vertex every 10 m (so gantries can sit on vertices). */
function straight(p, b, len) {
  const out = [];
  for (let d = 0; d <= len; d += 10) out.push(dest(p, b, d));
  return out;
}
function route(coords, { speed = 20, ferries = [], gantryAtM } = {}) {
  const cumM = cumulativeM(coords);
  const r = { coords, cumM, cumS: cumM.map((m) => m / speed), ferries, lengthM: cumM.at(-1), durationS: cumM.at(-1) / speed, source: 'test' };
  if (gantryAtM) {
    r.gantries = gantryAtM.map((m) => {
      const idx = cumM.findIndex((x) => x >= m - 0.5);
      return { idx, alongM: cumM[idx], lonlat: coords[idx] };
    });
  }
  return r;
}
const P0 = [10.5, 61.5]; // inland, away from every real station
const east = straight(P0, 90, 2000);
const at = (m, north = 0) => dest(dest(P0, 90, m), 0, north);
let nextId = 5000;
/** A made-up station on an east–west road; o.linkNorth moves its link point north (6 m = a parallel ramp). */
function station(o = {}) {
  const [lon, lat] = o.at || at(1000);
  const [llon, llat] = o.linkAt || [lon, lat];
  return {
    id: o.id ?? nextId++,
    name: o.name ?? 'Test',
    project: 'Test',
    operatorId: 1,
    type: o.type ?? 'autopass',
    lat,
    lon,
    link: { lat: llat, lon: llon, level: o.level ?? 'carriageway' },
    road: 'Ev0',
    prices: { small: o.price ?? 20, large: 50, smallEv: null },
    rush: null,
    hourRule: o.hourRule ?? null,
    direction: { kind: 'both', chargedHeading: null, method: 'test', ...(o.direction || {}), axisHeading: o.axis ?? 90 },
    url: null,
    validFrom: o.validFrom ?? '2020-01-01',
    validTo: o.validTo ?? null,
  };
}
const DEP = new Date('2026-12-02T10:00:00Z');
const DIESEL = { fuel: 'diesel', tag: false };
const detailed = (r, list) => matchStationsDetailed(r, list, { departure: DEP });
/** A station whose point is ON the route but whose link point lies `off` m north: link-rejected (> 4 m). */
const linkMiss = (m, off = 8, o = {}) => station({ at: at(m), linkAt: at(m, off), ...o });

test('gantries: tolerances and the ignore list are sourced constants', () => {
  assert.equal(GANTRY_ALONG_M, 100);
  assert.equal(GANTRY_IGNORE_M, 30);
  assert.equal(FERRY_TERMINAL_M, 500);
  assert.ok(Array.isArray(IGNORED_GANTRIES));
  for (const g of IGNORED_GANTRIES) {
    assert.ok(Array.isArray(g.lonlat) && g.lonlat.length === 2, 'lonlat');
    assert.ok(g.reason && g.source && /^\d{4}-\d{2}-\d{2}$/.test(g.checked), 'reason, source and checked date');
  }
});

test('gantries: directionCheck holds the same rules as matching', () => {
  const hit = { bearing: 90 };
  assert.equal(directionCheck(station({ direction: { kind: 'with', chargedHeading: 150 } }), hit).ok, true); // 60°
  const free = directionCheck(station({ direction: { kind: 'with', chargedHeading: 270 } }), hit);
  assert.deepEqual([free.ok, free.reason, free.headingDiff], [false, 'free-direction', 180]);
  const cross = directionCheck(station({ axis: 0 }), hit);
  assert.deepEqual([cross.ok, cross.reason, cross.axisDiff], [false, 'off-axis', 90]);
  assert.deepEqual(directionCheck(station({ direction: { kind: 'unknown' } }), hit).flags, ['direction-unknown']);
});

test('gantries: a link-rejected station with a gantry 30 m away and nothing else is rescued and priced', () => {
  const s = linkMiss(1000);
  assert.deepEqual(matchStations(route(east), [s], { departure: DEP }), [], 'R1 rejects it (link 8 m off)');
  const r = route(east, { gantryAtM: [1030] });
  const det = detailed(r, [s]);
  assert.deepEqual(det.gantries.map((g) => [g.status, g.stationId]), [['rescued', s.id]]);
  assert.equal(det.passings.length, 1);
  const p = det.passings[0];
  assert.equal(p.stationId, s.id);
  assert.ok(p.flags.includes('rescued-by-gantry'));
  assert.ok(Math.abs(p.alongM - 1000) < 1, 'the passing sits at the station, not at the gantry');
  assert.ok(Math.abs(p.linkDistM - 8) < 0.5, 'the measured link distance is kept for the record');
  const priced = priceTolls(det.passings, [], DIESEL);
  assert.equal(priced.total, 20);
  assert.equal(priced.flags.rescuedByGantry, 1);
  // Beyond GANTRY_ALONG_M: no rescue, the gantry is a warning.
  const far = detailed(route(east, { gantryAtM: [1110] }), [s]);
  assert.deepEqual(far.gantries.map((g) => g.status), ['unmatched']);
  assert.deepEqual(far.passings, []);
});

test('gantries: a ramp station next to an accepted main-line station is NOT rescued (explained)', () => {
  const main = station({ at: at(1000) });
  const ramp = linkMiss(1020, 12); // on-ramp: point 20 m on, link 12 m off, parallel → passes direction
  const det = detailed(route(east, { gantryAtM: [1010] }), [main, ramp]);
  assert.deepEqual(det.gantries.map((g) => [g.status, g.stationId, g.reason]), [['explained', main.id, 'accepted']]);
  assert.deepEqual(det.passings.map((p) => p.stationId), [main.id]);
  assert.equal(priceTolls(det.passings, [], DIESEL).total, 20, 'charged once');
});

test('gantries: a gantry at a one-way station driven in the free direction is explained, nothing added', () => {
  const westOnly = station({ direction: { kind: 'with', chargedHeading: 270 } });
  // Also on the other carriageway (link-rejected) and one-way: still not rescued.
  const otherCarriageway = linkMiss(1000, 10, { direction: { kind: 'with', chargedHeading: 270 } });
  for (const list of [[westOnly], [otherCarriageway]]) {
    const det = detailed(route(east, { gantryAtM: [1000] }), list);
    assert.deepEqual(det.gantries.map((g) => [g.status, g.reason]), [['explained', 'free-direction']]);
    assert.deepEqual(det.passings, []);
  }
});

test('gantries: stations not in operation, ferry collection points and crossings explain a gantry', () => {
  const ended = station({ validTo: '2025-01-01' });
  const ferry = station({ type: 'ferry' });
  const crossing = linkMiss(1000, 10, { axis: 0 });
  const cases = [[ended, 'not-in-operation'], [ferry, 'ferry-collection-point'], [crossing, 'off-axis']];
  for (const [s, reason] of cases) {
    const det = detailed(route(east, { gantryAtM: [1000] }), [s]);
    assert.deepEqual(det.gantries.map((g) => [g.status, g.reason]), [['explained', reason]], reason);
    assert.deepEqual(det.passings, []);
  }
});

test('gantries: a rescued passing respects the direction rules (the charged direction only)', () => {
  const eastOnly = linkMiss(1000, 8, { direction: { kind: 'with', chargedHeading: 90 } });
  const there = detailed(route(east, { gantryAtM: [1000] }), [eastOnly]);
  assert.deepEqual(there.passings.map((p) => p.stationId), [eastOnly.id]);
  const back = detailed(route([...east].reverse(), { gantryAtM: [1000] }), [eastOnly]);
  assert.deepEqual(back.gantries.map((g) => g.status), ['explained']);
  assert.deepEqual(back.passings, []);
});

test('gantries: one station per gantry — the nearest along the route, then the nearest to the route', () => {
  const a = linkMiss(1040, 8); // 40 m from the gantry
  const b = linkMiss(980, 8); // 20 m from the gantry: wins
  const det = detailed(route(east, { gantryAtM: [1000] }), [a, b]);
  assert.deepEqual(det.gantries.map((g) => [g.status, g.stationId]), [['rescued', b.id]]);
  assert.deepEqual(det.passings.map((p) => p.stationId), [b.id]);
  // Same distance along (to the metre): the one closer to the route.
  const c = station({ at: at(1020, 12), linkAt: at(1020, 20) });
  const d = station({ at: at(980, 5), linkAt: at(980, 20) });
  const tie = detailed(route(east, { gantryAtM: [1000] }), [c, d]);
  assert.deepEqual(tie.passings.map((p) => p.stationId), [d.id]);
  // Two gantries 20 m apart at one station (one per carriageway node): one rescue, the second explained.
  const two = detailed(route(east, { gantryAtM: [990, 1010] }), [b]);
  assert.deepEqual(two.gantries.map((g) => [g.status, g.reason ?? null]), [['rescued', null], ['explained', 'rescued']]);
  assert.equal(two.passings.length, 1);
});

test('gantries: a link-rejected pass of a station charged elsewhere on the route is explained, not charged again', () => {
  // Out and back on a divided road: the station's link is the eastbound carriageway (exact), the way
  // back runs 8 m north. East it is accepted; west it is link-rejected and explained, never rescued.
  const s = station({ at: at(1000, 4), linkAt: at(1000) });
  const out = straight(P0, 90, 2000);
  const back = straight(dest(dest(P0, 90, 2000), 0, 8), 270, 2000);
  const r = route([...out, ...back]);
  const backAt = r.cumM[out.length] + 1000;
  const det = detailed({ ...r, gantries: route([...out, ...back], { gantryAtM: [1000, backAt] }).gantries }, [s]);
  assert.deepEqual(det.gantries.map((g) => [g.status, g.reason]), [['explained', 'accepted'], ['explained', 'link-accepted-elsewhere']]);
  assert.equal(det.passings.length, 1);
});

test('gantries: rescued passings cluster with accepted ones (CLUSTER_GAP_M) instead of charging twice', () => {
  // The accepted station is 120 m from the gantry (too far to explain it), the rescued one 80 m from it,
  // and the two stations lie 40 m apart: one charging point, the accepted one kept.
  const accepted = station({ at: at(1130) });
  const rescued = linkMiss(1090, 8);
  const det = detailed(route(east, { gantryAtM: [1010] }), [accepted, rescued]);
  assert.deepEqual(det.gantries.map((g) => [g.status, g.stationId]), [['rescued', rescued.id]]);
  assert.deepEqual(det.passings.map((p) => p.stationId), [accepted.id]);
  assert.deepEqual(det.passings[0].collapsed.map((c) => c.stationId), [rescued.id]);
  // Even when the accepted one lies further from its link point (a 'road'-level link 10 m off).
  const roadLevel = station({ at: at(1130), linkAt: at(1130, 10), level: 'road' });
  const det2 = detailed(route(east, { gantryAtM: [1010] }), [roadLevel, linkMiss(1090, 6)]);
  assert.deepEqual(det2.passings.map((p) => p.stationId), [roadLevel.id]);
});

test('gantries: a rescued passing takes part in the hour rule like any other', () => {
  const hr = { group: 'g1', minutes: 60, rule: 'first' };
  const first = station({ at: at(500), hourRule: hr });
  const second = linkMiss(1500, 8, { hourRule: hr, price: 30 });
  const det = detailed(route(east, { gantryAtM: [1500] }), [first, second]);
  const priced = priceTolls(det.passings, [], DIESEL);
  assert.deepEqual(priced.passings.map((p) => [p.stationId, p.charged, p.reason]), [[first.id, true, null], [second.id, false, 'hour-rule']]);
  assert.equal(priced.total, 20);
});

test('gantries: a gantry inside a ferry leg is skipped; one just before a ferry is its check-in', () => {
  const coords = straight(P0, 90, 2000);
  const ferry = { fromIdx: 100, toIdx: 200, name: 'Test ferry', start: coords[100], end: coords[200] };
  const r = route(coords, { ferries: [ferry], gantryAtM: [600, 1500] });
  const det = detailed(r, []);
  assert.deepEqual(det.gantries.map((g) => [g.status, g.reason ?? null]), [['in-ferry', 'ferry-terminal'], ['in-ferry', null]]);
  // More than FERRY_TERMINAL_M before the ferry, or after it: a warning.
  const far = detailed(route(coords, { ferries: [ferry], gantryAtM: [400] }), []);
  assert.deepEqual(far.gantries.map((g) => g.status), ['unmatched']);
  // A link-rejected station at the terminal is still rescued: the ferry rule never hides one.
  const s = linkMiss(900, 8);
  const resc = detailed(route(coords, { ferries: [ferry], gantryAtM: [900] }), [s]);
  assert.deepEqual(resc.gantries.map((g) => g.status), ['rescued']);
});

test('gantries: the ignore list (±30 m) turns a verified stale gantry into "ignored"', () => {
  const r = route(east, { gantryAtM: [1000] });
  const g = r.gantries[0];
  const entry = { lonlat: dest(g.lonlat, 0, 25), reason: 'test: toll project ended', source: 'test', checked: '2026-12-04' };
  IGNORED_GANTRIES.push(entry);
  try {
    assert.deepEqual(detailed(r, []).gantries.map((x) => [x.status, x.reason]), [['ignored', entry.reason]]);
    // It never hides a known station, and it never rescues one.
    const s = station({ at: at(1000) });
    assert.deepEqual(detailed(r, [s]).gantries.map((x) => x.status), ['explained']);
    const miss = linkMiss(1000, 8);
    const det = detailed(r, [miss]);
    assert.deepEqual(det.gantries.map((x) => x.status), ['ignored']);
    assert.deepEqual(det.passings, []);
    entry.lonlat = dest(g.lonlat, 0, 35); // outside ±30 m
    assert.deepEqual(detailed(r, []).gantries.map((x) => x.status), ['unmatched']);
  } finally {
    IGNORED_GANTRIES.pop();
  }
});

test('gantries: priceRoute exposes gantries and unidentifiedTolls; `complete` is unaffected by unmatched gantries', () => {
  const s = station({ at: at(500) });
  const data = { stations: [s], tables: [], crossings: [] };
  const opts = { departure: DEP, fuel: 'diesel', tag: false, vehicleClass: 'AP1' };
  const plain = priceRoute(route(east), data, opts);
  assert.equal(plain.gantries, null);
  assert.equal(plain.unidentifiedTolls, null);
  const r = route(east, { gantryAtM: [500, 1500] });
  const res = priceRoute(r, data, opts);
  assert.deepEqual(res.gantries.map((g) => g.status), ['explained', 'unmatched']);
  assert.equal(res.unidentifiedTolls, 1);
  assert.equal(res.complete, plain.complete);
  assert.equal(res.complete, true);
  assert.equal(res.tolls, plain.tolls);
  // A rescue is priced through priceRoute.
  const withRescue = priceRoute(r, { ...data, stations: [s, linkMiss(1500, 8)] }, opts);
  assert.equal(withRescue.unidentifiedTolls, 0);
  assert.equal(withRescue.tolls, plain.tolls + 20);
});
