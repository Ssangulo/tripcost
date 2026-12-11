// Long routes (phase E4, D-097, amends D-030). FOSSGIS Valhalla refuses a request whose straight-line
// distance is over 1,500 km (error 154, 'too-far'). For those trips FOSSGIS OSRM (same operator, same
// 1 request per second, no toll data) draws a SKETCH of the route; the sketch is cut into pieces
// short enough for Valhalla, each piece is routed by Valhalla (src/route/plan.js) and the pieces are
// joined (normalize.js stitchTrips). OSRM only decides where the cuts go; every km, second and toll
// flag the page shows comes from Valhalla.
//
//   createOsrm({ queue, baseUrl, cacheSize }) -> { sketches(from, to, { signal }) -> Promise<Sketch[]> }
//   sketchesOf(osrmAnswer) -> Sketch[]          pure
//   cutSketch(sketch, { maxPieceM }) -> Cut[]   pure
//
//   Sketch = { coords: [[lon, lat]…], cumM: [m…], vertexStep: [stepIdx…],
//              steps: [{ mode, type, distanceM, fromIdx, toIdx }], distanceM, durationS }
//   Cut    = { lon, lat, heading, idx, alongM }   a vertex of the sketch, with the direction of travel
//
// Requests go through the same serial queue as Valhalla (http.js), so the 1 req/s limit holds across
// both servers. One request per direction: `alternatives=1` (up to 2 sketches), `steps=true` (the step
// mode says where the ferries are), `overview=false` (the steps carry the geometry).
import { RouteError } from './http.js';
import { decodePolyline, cumulativeM, bearingDeg, haversineM } from '../model/route/geo.js';
import { roundPoint, createLru } from './valhalla.js';

export const OSRM_TIMEOUT_MS = 20000;
/** Straight-line From→To above which a trip is planned as a long route (Valhalla's limit is 1,500 km). */
export const LONG_ROUTE_M = 1400e3;
/** Longest piece, by road along the sketch. Road ≥ straight line, so a piece always stays far below Valhalla's limit. */
export const MAX_PIECE_M = 1300e3;
/** A cut is looked for within this distance of its target, along the sketch. */
export const CUT_WINDOW_M = 60e3;
/** A cut vertex sits in a driving step at least this long, and at least CUT_EDGE_M from its ends. */
export const CUT_STEP_MIN_M = 2000;
export const CUT_EDGE_M = 500;
/** Step maneuver types that never take a cut (a heading there is not the road's). */
const NO_CUT_TYPES = new Set(['roundabout', 'rotary', 'exit roundabout', 'exit rotary', 'roundabout turn']);

/** Route URL of FOSSGIS OSRM's car profile (coordinates rounded like Valhalla's, 5 decimals). */
export function osrmUrl(base, from, to) {
  const a = roundPoint(from);
  const b = roundPoint(to);
  return `${base}/routed-car/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?alternatives=1&steps=true&overview=false&geometries=polyline6`;
}

/** Sketches of an OSRM /route answer. Throws a RouteError when it carries none. */
export function sketchesOf(res) {
  if (!res || res.code !== 'Ok' || !Array.isArray(res.routes) || res.routes.length === 0) {
    const code = res?.code === 'NoRoute' ? 'no-route' : res?.code === 'NoSegment' ? 'bad-location' : 'bad-response';
    throw new RouteError(code, res?.message || 'Sketch router answer has no route');
  }
  return res.routes.map((r) => {
    const coords = [];
    const vertexStep = [];
    const steps = [];
    for (const leg of r.legs || []) {
      for (const st of leg.steps || []) {
        const pts = decodePolyline(st.geometry || '', 6);
        if (pts.length === 0) continue;
        const join = coords.length > 0 ? 1 : 0; // each step starts where the previous one ended
        const fromIdx = coords.length - join;
        for (let i = join; i < pts.length; i++) {
          coords.push(pts[i]);
          vertexStep.push(steps.length);
        }
        steps.push({ mode: st.mode, type: st.maneuver?.type ?? null, distanceM: st.distance ?? 0, fromIdx, toIdx: coords.length - 1 });
      }
    }
    if (coords.length < 2) throw new RouteError('bad-response', 'Sketch has no geometry');
    return { coords, cumM: cumulativeM(coords), vertexStep, steps, distanceM: r.distance, durationS: r.duration };
  });
}

/** Can vertex i take a cut? In a long driving step, away from its ends, not on a roundabout or ferry. */
function cuttable(sketch, i) {
  if (i <= 0 || i >= sketch.coords.length - 1) return false;
  const st = sketch.steps[sketch.vertexStep[i]];
  if (!st || st.mode !== 'driving' || NO_CUT_TYPES.has(st.type)) return false;
  const stepLen = sketch.cumM[st.toIdx] - sketch.cumM[st.fromIdx];
  if (stepLen < CUT_STEP_MIN_M) return false;
  const along = sketch.cumM[i];
  if (along - sketch.cumM[st.fromIdx] < CUT_EDGE_M || sketch.cumM[st.toIdx] - along < CUT_EDGE_M) return false;
  return haversineM(sketch.coords[i], sketch.coords[i + 1]) > 1; // a real segment gives a heading
}

/**
 * Cut points of a sketch: n = ceil(length / maxPieceM) pieces of about equal road length, each cut at
 * the cuttable vertex nearest its target (within CUT_WINDOW_M). If a piece would still exceed
 * maxPieceM by road, one more piece is tried. Returns [] for a sketch that needs no cut. Throws
 * 'too-far' when no set of cuts works (e.g. a long ferry where a cut must go).
 */
export function cutSketch(sketch, { maxPieceM = MAX_PIECE_M } = {}) {
  const total = sketch.cumM[sketch.cumM.length - 1];
  for (let n = Math.ceil(total / maxPieceM); n <= Math.ceil(total / maxPieceM) + 3; n++) {
    if (n <= 1) return [];
    const cuts = [];
    let ok = true;
    let lo = 1;
    for (let k = 1; k < n && ok; k++) {
      const target = (total * k) / n;
      let best = -1;
      let bestD = Infinity;
      for (let i = lo; i < sketch.coords.length - 1; i++) {
        const d = Math.abs(sketch.cumM[i] - target);
        if (sketch.cumM[i] > target + CUT_WINDOW_M) break;
        if (d <= CUT_WINDOW_M && d < bestD && cuttable(sketch, i)) [best, bestD] = [i, d];
      }
      if (best < 0) ok = false;
      else {
        const [lon, lat] = sketch.coords[best];
        cuts.push({ lon, lat, heading: Math.round(bearingDeg(sketch.coords[best], sketch.coords[best + 1])), idx: best, alongM: sketch.cumM[best] });
        lo = best + 1;
      }
    }
    if (!ok) continue;
    const marks = [0, ...cuts.map((c) => c.alongM), total];
    if (marks.every((m, k) => k === 0 || m - marks[k - 1] <= maxPieceM)) return cuts;
  }
  throw new RouteError('too-far', 'No way to cut the route into pieces short enough');
}

export function createOsrm({ queue, baseUrl = 'https://routing.openstreetmap.de', cacheSize = 10 } = {}) {
  if (!queue || typeof queue.request !== 'function') throw new TypeError('createOsrm: options.queue is required');
  const base = baseUrl.replace(/\/+$/, '');
  const cache = createLru(cacheSize);

  async function sketches(from, to, { signal } = {}) {
    const url = osrmUrl(base, from, to);
    const hit = cache.get(url);
    if (hit) return hit;
    const res = await queue.request(url, { method: 'GET' }, { signal, timeoutMs: OSRM_TIMEOUT_MS, retry: true });
    const out = sketchesOf(res);
    cache.set(url, out);
    return out;
  }

  return { sketches };
}
