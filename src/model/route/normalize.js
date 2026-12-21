// Turns a routing provider's response into the provider-independent Route that the pricing engine
// reads (D-002: a new router only needs a new adapter here). Pure functions, no fetch.
//
// Route = {
//   coords: [[lon, lat], …]   full line, WGS84
//   cumM:   [0, …]            cumulative metres at each vertex
//   cumS:   [0, …]            cumulative seconds at each vertex (a maneuver's time is spread over its
//                             vertices in proportion to length, assumption A-19)
//   ferries: [{ fromIdx, toIdx, name, start: [lon, lat], end: [lon, lat] }]
//   tollSpans: [{ fromIdx, toIdx }]   maneuvers the router flags `toll` (E4: tolls abroad, D-098);
//                                     absent on routers that give no such flag
//   lengthM, durationS, source: 'valhalla' | 'vegvesen-v2'
// }
import { decodePolyline, cumulativeM, utm33ToWgs84 } from './geo.js';

/** Spread `seconds` over vertices from..to of the line, in proportion to segment length (cumS[from] must be set). Shared with trace.js. */
export function spreadTime(cumM, cumS, from, to, seconds) {
  const len = cumM[to] - cumM[from];
  for (let i = from + 1; i <= to; i++) {
    const share = len > 0 ? (cumM[i] - cumM[from]) / len : (i - from) / Math.max(1, to - from);
    cumS[i] = cumS[from] + seconds * share;
  }
}

/**
 * Valhalla /route `trip` (the main trip or one of `alternates[].trip`).
 * Legs are joined into one line (each leg starts where the previous ended; the duplicate vertex is
 * dropped). A ferry is a maneuver of type 28 ("Take the … Ferry"); its shape covers the sailing.
 */
export function fromValhalla(trip) {
  const coords = [];
  const spans = []; // [fromIdx, toIdx, seconds, maneuver]
  for (const leg of trip.legs) {
    const shape = decodePolyline(leg.shape, 6);
    const offset = coords.length === 0 ? 0 : coords.length - 1;
    coords.push(...(coords.length === 0 ? shape : shape.slice(1)));
    for (const m of leg.maneuvers) {
      if (m.end_shape_index > m.begin_shape_index) {
        spans.push([offset + m.begin_shape_index, offset + m.end_shape_index, m.time || 0, m]);
      }
    }
  }
  const cumM = cumulativeM(coords);
  const cumS = new Array(coords.length).fill(0);
  let last = 0;
  for (const [from, to, seconds] of spans) {
    // Fill any gap (shouldn't happen) by carrying the last time forward.
    for (let i = last + 1; i <= from; i++) cumS[i] = cumS[last];
    spreadTime(cumM, cumS, from, to, seconds);
    last = to;
  }
  for (let i = last + 1; i < coords.length; i++) cumS[i] = cumS[last];

  const tollSpans = spans.filter(([, , , m]) => m.toll === true && m.type !== 28).map(([from, to]) => ({ fromIdx: from, toIdx: to }));
  const ferries = spans
    .filter(([, , , m]) => m.type === 28)
    .map(([from, to, , m]) => ({
      fromIdx: from,
      toIdx: to,
      name: (m.street_names || [])[0] || null,
      start: coords[from],
      end: coords[to],
    }));

  return {
    coords,
    cumM,
    cumS,
    ferries,
    tollSpans,
    lengthM: cumM[cumM.length - 1],
    durationS: cumS[cumS.length - 1],
    source: 'valhalla',
  };
}

/**
 * Joins the Valhalla trips of a long route's pieces (E4, D-097: an OSRM sketch cut into pieces, each
 * routed by Valhalla) into ONE ordinary trip, so everything downstream reads it like any other.
 * Each piece starts at the point where the previous one ended (the same cut point, with the same
 * heading), so its legs are simply appended: fromValhalla already joins legs (dropping each later
 * leg's first, duplicate vertex), which shifts every maneuver's shape indices. Summary: sums of
 * time, length and cost; has_toll / has_ferry / has_highway OR'd; the box spans all pieces.
 */
export function stitchTrips(trips) {
  if (!Array.isArray(trips) || trips.length === 0) throw new TypeError('stitchTrips: at least one trip');
  if (trips.length === 1) return trips[0];
  const sums = ['time', 'length', 'cost'];
  const ors = ['has_toll', 'has_ferry', 'has_highway', 'has_time_restrictions'];
  const summary = {};
  for (const k of sums) {
    if (trips.every((t) => Number.isFinite(t.summary?.[k]))) summary[k] = trips.reduce((s, t) => s + t.summary[k], 0);
  }
  for (const k of ors) {
    if (trips.some((t) => t.summary && k in t.summary)) summary[k] = trips.some((t) => t.summary?.[k] === true);
  }
  const box = ['min_lat', 'min_lon', 'max_lat', 'max_lon'];
  if (trips.every((t) => box.every((k) => Number.isFinite(t.summary?.[k])))) {
    summary.min_lat = Math.min(...trips.map((t) => t.summary.min_lat));
    summary.min_lon = Math.min(...trips.map((t) => t.summary.min_lon));
    summary.max_lat = Math.max(...trips.map((t) => t.summary.max_lat));
    summary.max_lon = Math.max(...trips.map((t) => t.summary.max_lon));
  }
  return { legs: trips.flatMap((t) => t.legs), summary, pieces: trips.length };
}

/**
 * Statens vegvesen route API v2 (open endpoint), one `routes.features[i]` and its total time in
 * seconds. Geometry is UTM33 (EPSG:25833). Used by the reference tests to run our matcher on
 * Vegvesen's own line. Time is spread evenly by length; ferries are not extracted.
 */
export function fromVegvesenV2(feature, durationS) {
  const coords = feature.geometry.paths.flat().map(([e, n]) => utm33ToWgs84(e, n));
  const dedup = coords.filter((c, i) => i === 0 || c[0] !== coords[i - 1][0] || c[1] !== coords[i - 1][1]);
  const cumM = cumulativeM(dedup);
  const total = cumM[cumM.length - 1];
  const cumS = cumM.map((m) => (total > 0 ? (durationS * m) / total : 0));
  return { coords: dedup, cumM, cumS, ferries: [], lengthM: total, durationS, source: 'vegvesen-v2' };
}

/**
 * Metres sailed: the line's segments inside a ferry span, each segment counted once even when two
 * spans overlap or touch (T3, D-145). The route length minus this is the distance driven, which is what
 * energy, tyres, wear and ownership per km use; the full line stays for the map, matching and time.
 */
export function sailedM(route) {
  const segs = new Set();
  for (const { fromIdx, toIdx } of route.ferries ?? []) {
    for (let i = fromIdx; i < toIdx; i++) segs.add(i);
  }
  let m = 0;
  for (const i of segs) m += route.cumM[i + 1] - route.cumM[i];
  return m;
}

/** Seconds from departure at a distance along the route (linear between vertices). */
export function timeAt(route, alongM) {
  const { cumM, cumS } = route;
  if (alongM <= 0) return 0;
  if (alongM >= cumM[cumM.length - 1]) return cumS[cumS.length - 1];
  let lo = 0;
  let hi = cumM.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cumM[mid] <= alongM) lo = mid;
    else hi = mid;
  }
  const seg = cumM[hi] - cumM[lo];
  return cumS[lo] + (seg > 0 ? ((alongM - cumM[lo]) / seg) * (cumS[hi] - cumS[lo]) : 0);
}
