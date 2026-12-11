// Geometry and route normalisation (src/model/route/geo.js, normalize.js). No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodePolyline, haversineM, bearingDeg, angleDiff, utm33ToWgs84, cumulativeM, segmentsNear, pointToSegment,
} from '../src/model/route/geo.js';
import { fromValhalla, fromVegvesenV2, timeAt } from '../src/model/route/normalize.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} (±${tol})`);

/** Encoder for building synthetic Valhalla shapes (inverse of decodePolyline). */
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

test('decodePolyline: Google reference example (precision 5)', () => {
  const pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5);
  assert.deepEqual(pts, [[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]]);
});

test('decodePolyline round-trips precision 6', () => {
  const c = [[10.395161, 63.430838], [10.4, 63.42], [5.507195, 61.104619]];
  assert.deepEqual(decodePolyline(encode(c)), c);
});

test('haversine: one degree of latitude ≈ 111.195 km; Oslo S–Trondheim S ≈ 392 km', () => {
  near(haversineM([10, 60], [10, 61]), 111195, 5);
  near(haversineM([10.7528, 59.9111], [10.3990, 63.4366]) / 1000, 392, 3);
});

test('bearings and angle differences', () => {
  near(bearingDeg([10, 60], [10, 61]), 0, 1e-9, 'north');
  near(bearingDeg([10, 60], [10, 59]), 180, 1e-9, 'south');
  near(bearingDeg([10, 60], [10.01, 60]), 90, 0.01, 'east');
  assert.equal(angleDiff(350, 10), 20);
  assert.equal(angleDiff(10, 350), 20);
  assert.equal(angleDiff(0, 180), 180);
  assert.equal(angleDiff(725, 5), 0);
});

test('utm33ToWgs84: central meridian, Oslo S, western Norway (negative easting)', () => {
  // On the central meridian N = k0 × meridian arc; the GRS80/WGS84 arc to 60° is 6 654 072.82 m.
  const [lon, lat] = utm33ToWgs84(500000, 0.9996 * 6654072.82);
  near(lon, 15, 1e-9, 'central meridian');
  near(lat, 60, 1e-5, 'latitude 60° (≈1 m)');
  // Oslo S (59.9111 N, 10.7528 E); UTM33 ≈ E 262 574, N 6 649 130.
  const oslo = utm33ToWgs84(262574, 6649130);
  assert.ok(haversineM(oslo, [10.7528, 59.9111]) < 30, `Oslo S off by ${haversineM(oslo, [10.7528, 59.9111])} m`);
  // Bergen sentrum lies west of zone 33's edge: negative easting in the national grid.
  const bergen = utm33ToWgs84(-32117, 6734202);
  assert.ok(haversineM(bergen, [5.3221, 60.3913]) < 100, `Bergen off by ${haversineM(bergen, [5.3221, 60.3913])} m`);
});

test('pointToSegment and segmentsNear find hits within the tolerance only, in route order', () => {
  const coords = [[10, 60], [10, 60.01], [10, 60.02]]; // ~1.1 km each, heading north
  const route = { coords, cumM: cumulativeM(coords) };
  const off20 = [10 + 20 / (111320 * Math.cos((60.005 * Math.PI) / 180)), 60.005];
  const d = pointToSegment(off20, coords[0], coords[1]);
  near(d.distM, 20, 0.5);
  near(d.t, 0.5, 0.01);
  const hits = segmentsNear(route, off20, 30);
  assert.equal(hits.length, 1);
  near(hits[0].alongM, route.cumM[1] / 2, 2);
  near(hits[0].bearing, 0, 0.01);
  assert.equal(segmentsNear(route, [10.001, 60.005], 30).length, 0, '~56 m away is not a hit');
  // A point at the shared vertex touches both segments.
  assert.equal(segmentsNear(route, [10, 60.01], 30).length, 2);
});

test('fromValhalla joins legs, spreads maneuver time by length, finds ferries (type 28)', () => {
  const leg1 = [[5.0, 60.0], [5.0, 60.01], [5.0, 60.02]];
  const leg2 = [[5.0, 60.02], [5.0, 60.03], [5.0, 60.05]];
  const trip = {
    legs: [
      { shape: encode(leg1), maneuvers: [{ type: 1, begin_shape_index: 0, end_shape_index: 2, time: 100 }, { type: 4, begin_shape_index: 2, end_shape_index: 2, time: 0 }] },
      {
        shape: encode(leg2),
        maneuvers: [
          { type: 28, begin_shape_index: 0, end_shape_index: 1, time: 600, street_names: ['A - B', 'E 39'] },
          { type: 29, begin_shape_index: 1, end_shape_index: 2, time: 60 },
          { type: 4, begin_shape_index: 2, end_shape_index: 2, time: 0 },
        ],
      },
    ],
  };
  const r = fromValhalla(trip);
  assert.equal(r.coords.length, 5, 'duplicate join vertex dropped');
  near(r.durationS, 760, 1e-9);
  near(r.cumS[1], 50, 1e-6, 'half of the first maneuver');
  near(r.cumS[3], 700, 1e-6, 'after the ferry');
  assert.equal(r.ferries.length, 1);
  assert.deepEqual([r.ferries[0].fromIdx, r.ferries[0].toIdx, r.ferries[0].name], [2, 3, 'A - B']);
  near(timeAt(r, r.cumM[1]), 50, 1e-6);
  near(timeAt(r, r.lengthM + 10), 760, 1e-9);
  near(timeAt(r, -5), 0, 0);
});

test('fromVegvesenV2 converts UTM33 paths and spreads time evenly', () => {
  const feature = { geometry: { paths: [[[262574, 6649130], [262574, 6650130], [262574, 6650130], [262574, 6651130]]] } };
  const r = fromVegvesenV2(feature, 120);
  assert.equal(r.coords.length, 3, 'repeated vertex removed');
  near(r.lengthM, 2000, 5);
  near(timeAt(r, r.lengthM / 2), 60, 0.5);
  assert.equal(r.source, 'vegvesen-v2');
});

// ---------------------------------------------------------------- Norway test (E4, D-097)
import { norwayTest, encodePolyline } from '../src/model/route/geo.js';
import { readFileSync } from 'node:fs';

const BORDER = JSON.parse(readFileSync(new URL('../data/countries/no-land-border.json', import.meta.url), 'utf8'));
const inNorway = norwayTest(BORDER);

test('inNorway: places on both sides of the border', () => {
  const yes = {
    Oslo: [10.7500, 59.9111],
    'Svinesund, Norwegian side': [11.2797, 59.1044],
    Kirkenes: [30.0450, 69.7270],
    Narvik: [17.4270, 68.4380],
    Karasjok: [25.5100, 69.4700],
    'Skagerrak off Kristiansand (sea counts as Norway)': [8.0, 57.95],
    'Skjærhalden, Hvaler': [11.035, 59.025],
  };
  const no = {
    'Svinesund, Swedish side': [11.2646, 59.0897],
    Kiruna: [20.2250, 67.8560],
    Haparanda: [24.1370, 65.8360],
    'Nikel (Russia)': [30.2200, 69.4100],
    Stockholm: [18.07, 59.33],
    'Gulf of Bothnia (sea)': [20.5, 63.0],
    'Uddevalla bridge, over Swedish water': [11.84, 58.33],
    Hamburg: [9.9937, 53.5511],
    Svalbard: [15.6, 78.2],
  };
  for (const [name, p] of Object.entries(yes)) assert.equal(inNorway(p), true, name);
  for (const [name, p] of Object.entries(no)) assert.equal(inNorway(p), false, name);
});

test('encodePolyline is the lossless inverse of decodePolyline', () => {
  const pts = [[10.39506, 63.43049], [10.395061, 63.430489], [-3.70379, 40.41678], [0, 0]];
  assert.deepEqual(decodePolyline(encodePolyline(pts, 6), 6), pts);
  assert.equal(encodePolyline(pts, 6), encode(pts, 6));
});
