// Edge timing and toll-gantry nodes from Valhalla /trace_attributes (phase R2, D-045, amends A-19).
// Pure functions, no fetch, no DOM.
//
//   tracePieces(route, trip, { inNorway }) -> [{ fromIdx, toIdx, shape }]   what to send (E4)
//   parseTrace(responses, trip, pieces?) -> { ok, reason?, detail?, shapeOk, routeVertices?, traceTotalS, summaryS,
//                                       legs: [{ nodeTimes: [[shapeIdx, s]], gantries: [{ idx }] }] }
//   applyTrace(route, parsed)      -> Route & { timing: 'edge'|'maneuver', timingReason?,
//                                               gantries: [{ idx, alongM, lonlat }], gantryCheck }
//
// Why: fromValhalla (normalize.js) spreads each maneuver's time over its vertices by length (A-19),
// so a toll station inside a long maneuver gets an interpolated time. /trace_attributes on the route's
// own shape (shape_match 'edge_walk') returns the cumulative time at the end node of EVERY edge, which
// is what the router itself computed. Within an edge, time is still spread by length (spreadTime).
//
// Indices: `shapeIdx` and `idx` are ROUTE indices (into route.coords), offset across legs exactly as
// fromValhalla joins them: each later leg drops its first vertex (the duplicate join vertex), so its
// offset is the number of route vertices so far minus 1. Times are shifted by the earlier legs' totals.
//
// Edge timing is accepted only if ALL hold (else ok:false, the maneuver timing stays):
//   1. shape: the answer's leg shape decodes to the same vertex count as the request's, every vertex
//      within SHAPE_TOL_M (not byte equality: the server re-encodes the snapped first/last vertex up to
//      1e-6° off, e.g. bodo-moskenes and both no-toll trips);
//   2. edges: begin at index 0, each edge begins where the previous ended, end ≥ begin, the last ends at
//      the leg's last vertex; node times are finite and never decrease;
//   3. total: |trace total − trip.summary.time| ≤ max(TOTAL_TOL_S, TOTAL_TOL_REL × summary), per route.
// Times are never rescaled: an answer that disagrees with the summary is rejected, not stretched.
//
// Pieces (E4, D-097): one /trace_attributes call per PIECE of the route. By default a piece is a leg.
// A route that leaves Norway is traced only where it runs inside Norway (D-046 is about Norwegian
// tolls; foreign gantries would only raise false warnings), and no piece is longer than
// MAX_TRACE_POINTS (FOSSGIS refuses more than 16,000 shape points, error 153). A partial trace
// (not every vertex covered) keeps the maneuver timing, reason 'partial', but its gantries count
// (`gantryCheck: 'ok'`): the check then covers the Norwegian part, which is all it is for.
// Gantries (end_node.type 'toll_gantry', idx = the edge's end_shape_index) are positions on the line, so
// they are kept whenever check 1 passed, even if the timing is rejected (`gantryCheck: 'ok'`).
import { decodePolyline, encodePolyline, haversineM } from './geo.js';
import { spreadTime } from './normalize.js';

/** Max distance between a request vertex and the answer's vertex, metres (check 1). */
export const SHAPE_TOL_M = 1;
/** Absolute tolerance trace total vs summary time, seconds (check 3). */
export const TOTAL_TOL_S = 2;
/** Relative tolerance trace total vs summary time (check 3). */
export const TOTAL_TOL_REL = 0.005;

/** FOSSGIS refuses a trace shape over 16,000 points (error 153, checked live 2026-12-11). */
export const MAX_TRACE_POINTS = 15000;
/** Two runs inside Norway closer than this along the route are traced as one (roads along the border). */
export const RUN_JOIN_M = 5000;

const fail = (reason, detail, extra) => ({ ok: false, reason, detail, ...extra });

/** Route-index range of every leg, joined as fromValhalla joins them. */
function legRanges(trip) {
  const out = [];
  let offset = 0;
  for (const leg of trip.legs) {
    const n = decodePolyline(leg.shape, 6).length;
    out.push({ fromIdx: offset, toIdx: offset + n - 1, shape: leg.shape });
    offset += n - 1;
  }
  return out;
}

/** Split [fromIdx, toIdx] into ranges of at most MAX_TRACE_POINTS vertices that share their ends. */
function chunk(fromIdx, toIdx) {
  const out = [];
  for (let a = fromIdx; a < toIdx; a += MAX_TRACE_POINTS - 1) out.push([a, Math.min(toIdx, a + MAX_TRACE_POINTS - 1)]);
  return out.length ? out : [[fromIdx, toIdx]];
}

/**
 * What to trace (E4). A route wholly inside Norway (or with no `inNorway` test) sends its legs, as
 * before, each split if over MAX_TRACE_POINTS. A route that leaves Norway sends its runs inside Norway
 * (runs less than RUN_JOIN_M apart are joined), each split the same way; one that never enters Norway
 * sends nothing ([]). Each piece: { fromIdx, toIdx, shape } with route indices and its encoded line.
 */
export function tracePieces(route, trip, { inNorway } = {}) {
  const legs = legRanges(trip);
  const n = route.coords.length;
  const inside = typeof inNorway === 'function' ? route.coords.map((c) => inNorway(c)) : null;
  const slice = (a, b) => encodePolyline(route.coords.slice(a, b + 1), 6);
  if (!inside || inside.every(Boolean)) {
    return legs.flatMap((l) => {
      if (l.toIdx - l.fromIdx + 1 <= MAX_TRACE_POINTS) return [l];
      return chunk(l.fromIdx, l.toIdx).map(([a, b]) => ({ fromIdx: a, toIdx: b, shape: slice(a, b) }));
    });
  }
  const runs = [];
  for (let i = 0; i < n; i++) {
    if (!inside[i]) continue;
    let j = i;
    while (j + 1 < n && inside[j + 1]) j++;
    const last = runs[runs.length - 1];
    if (last && route.cumM[i] - route.cumM[last[1]] < RUN_JOIN_M) last[1] = j;
    else runs.push([i, j]);
    i = j;
  }
  return runs
    .filter(([a, b]) => b > a)
    .flatMap(([a, b]) => chunk(a, b))
    .map(([a, b]) => ({ fromIdx: a, toIdx: b, shape: slice(a, b) }));
}

/**
 * Check 1 for one piece: { detail } when the shapes disagree, else { dupTail } where dupTail says the
 * answer repeats the request's last vertex once more (the server does so when a piece ends inside an
 * edge, e.g. a long route's Norwegian part ending on the Svinesund bridge; seen live 2026-12-11).
 */
function shapeCheck(requestShape, answerShape) {
  if (typeof answerShape !== 'string' || answerShape.length === 0) return { detail: 'answer has no shape' };
  const a = decodePolyline(requestShape, 6);
  let b = decodePolyline(answerShape, 6);
  const dupTail = b.length === a.length + 1 && a.length > 0 && haversineM(b[b.length - 1], a[a.length - 1]) <= SHAPE_TOL_M;
  if (dupTail) b = b.slice(0, -1);
  if (a.length !== b.length) return { detail: `${b.length} vertices in the answer vs ${a.length} requested` };
  for (let i = 0; i < a.length; i++) {
    const d = haversineM(a[i], b[i]);
    if (!(d <= SHAPE_TOL_M)) return { detail: `vertex ${i} is ${d.toFixed(2)} m off` };
  }
  return { dupTail };
}

/** Edges with shape indices clamped to the request's last vertex (only after a repeated last vertex). */
const clampEdges = (edges, lastIdx) => (Array.isArray(edges) ? edges.map((e) => ({
  ...e,
  begin_shape_index: Math.min(e?.begin_shape_index, lastIdx),
  end_shape_index: Math.min(e?.end_shape_index, lastIdx),
})) : edges);

/** Check 2 for one leg: null when edges are contiguous and times monotonic, else [reason, detail]. */
function edgeProblem(edges, lastIdx) {
  if (!Array.isArray(edges) || edges.length === 0) return ['edges-invalid', 'answer has no edges'];
  let prevEnd = 0;
  let prevT = 0;
  for (let k = 0; k < edges.length; k++) {
    const e = edges[k];
    const b = e?.begin_shape_index;
    const end = e?.end_shape_index;
    const t = e?.end_node?.elapsed_time;
    if (!Number.isInteger(b) || !Number.isInteger(end)) return ['edges-invalid', `edge ${k} has no shape indices`];
    if (b !== prevEnd || end < b) return ['edges-invalid', `edge ${k} spans ${b}–${end} after an edge ending at ${prevEnd}`];
    if (!Number.isFinite(t)) return ['times-invalid', `edge ${k} has no elapsed time`];
    if (t < prevT) return ['times-invalid', `time goes back at edge ${k} (${t} s after ${prevT} s)`];
    prevEnd = end;
    prevT = t;
  }
  if (prevEnd !== lastIdx) return ['edges-invalid', `edges end at vertex ${prevEnd}, the leg at ${lastIdx}`];
  return null;
}

/**
 * Read the /trace_attributes answers of one trip (one per piece, in order; pieces default to the legs)
 * against the trip that was traced. See the file header for the checks. `shapeOk` says whether gantry
 * positions can be trusted.
 */
export function parseTrace(legResponses, trip, pieces) {
  const summaryS = trip?.summary?.time;
  const base = { shapeOk: false, traceTotalS: null, summaryS: summaryS ?? null, legs: [] };
  if (!trip || !Array.isArray(trip.legs)) return fail('leg-count', 'no trip', base);
  const ranges = legRanges(trip);
  const routeVertices = ranges.length ? ranges[ranges.length - 1].toIdx + 1 : 0;
  pieces ??= ranges;
  if (!Array.isArray(legResponses) || legResponses.length !== pieces.length) {
    return fail('leg-count', `${legResponses?.length ?? 0} trace answers for ${pieces.length} pieces`, base);
  }
  // Check 1 first, over every piece: gantry positions depend on it alone.
  const dupTail = [];
  for (let i = 0; i < pieces.length; i++) {
    const c = shapeCheck(pieces[i].shape, legResponses[i]?.shape);
    if (c.detail) return fail('shape-mismatch', `${pieces === ranges ? 'leg' : 'piece'} ${i}: ${c.detail}`, base);
    dupTail.push(c.dupTail);
  }
  const full = pieces.length > 0 && pieces[0].fromIdx === 0 && pieces[pieces.length - 1].toIdx === routeVertices - 1
    && pieces.every((p, i) => i === 0 || p.fromIdx === pieces[i - 1].toIdx);
  const legs = [];
  let tOffset = 0; // seconds at this piece's first vertex (meaningful only for a full trace)
  let edgeIssue = null;
  for (let i = 0; i < pieces.length; i++) {
    const { fromIdx: offset, toIdx } = pieces[i];
    const edges = dupTail[i] ? clampEdges(legResponses[i].edges, toIdx - offset) : legResponses[i].edges;
    const problem = edgeProblem(edges, toIdx - offset);
    if (problem && !edgeIssue) edgeIssue = [problem[0], `${pieces === ranges ? 'leg' : 'piece'} ${i}: ${problem[1]}`];
    const nodeTimes = [[offset, tOffset]];
    const gantries = [];
    for (const e of Array.isArray(edges) ? edges : []) {
      const idx = offset + e.end_shape_index;
      nodeTimes.push([idx, tOffset + e.end_node?.elapsed_time]);
      if (e.end_node?.type === 'toll_gantry') gantries.push({ idx });
    }
    legs.push({ nodeTimes, gantries });
    tOffset = nodeTimes[nodeTimes.length - 1][1];
  }
  const out = { ...base, shapeOk: true, routeVertices, legs };
  if (!full) {
    const covered = pieces.reduce((s, p) => s + p.toIdx - p.fromIdx + 1, 0);
    return fail('partial', `traced ${pieces.length} piece(s), ${covered} of ${routeVertices} vertices (inside Norway only)`, out);
  }
  if (edgeIssue) return fail(edgeIssue[0], edgeIssue[1], out);
  out.traceTotalS = tOffset;
  if (!Number.isFinite(summaryS)) return fail('total-mismatch', 'trip has no summary time', out);
  const tol = Math.max(TOTAL_TOL_S, TOTAL_TOL_REL * summaryS);
  const diff = tOffset - summaryS;
  if (Math.abs(diff) > tol) {
    return fail('total-mismatch', `trace ${tOffset.toFixed(3)} s vs summary ${summaryS.toFixed(3)} s (${diff > 0 ? '+' : ''}${diff.toFixed(3)} s, limit ±${tol.toFixed(3)} s)`, out);
  }
  return { ok: true, ...out };
}

/** Gantry records on the route line. */
function gantriesOn(route, parsed) {
  return parsed.legs
    .flatMap((l) => l.gantries)
    .filter(({ idx }) => Number.isInteger(idx) && idx >= 0 && idx < route.coords.length)
    .map(({ idx }) => ({ idx, alongM: route.cumM[idx], lonlat: route.coords[idx] }));
}

/**
 * A NEW route with edge timing when `parsed.ok`, else the maneuver timing with the reason. Never
 * mutates `route`; shares `coords`, `cumM` and `ferries` by reference (the geo.js segment index is keyed
 * on route.coords, so it is shared too). `durationS` stays the summary value either way.
 *   timing:      'edge' | 'maneuver'
 *   timingReason: why edge timing was not used ('no-trace', 'route-mismatch', or a parseTrace reason;
 *                 detail in timingDetail)
 *   gantries:    [{ idx, alongM, lonlat }] toll_gantry nodes on the line, in route order
 *   gantryCheck: 'ok' = the trace's shape matched, so `gantries` is the complete list (it may be empty);
 *                'unavailable' = no trustworthy trace, `gantries` is [] and means "not checked"
 * `parsed` may be null/undefined (the trace request failed): maneuver timing, reason 'no-trace'.
 */
export function applyTrace(route, parsed) {
  const fallback = (reason, detail, gantries = null) => ({
    ...route,
    timing: 'maneuver',
    timingReason: reason,
    ...(detail ? { timingDetail: detail } : {}),
    gantries: gantries || [],
    gantryCheck: gantries ? 'ok' : 'unavailable',
  });
  if (!parsed) return fallback('no-trace', 'no trace answer');
  if (parsed.shapeOk && parsed.routeVertices !== route.coords.length) {
    return fallback('route-mismatch', `traced line has ${parsed.routeVertices} vertices, the route ${route.coords.length}`);
  }
  if (!parsed.ok) return fallback(parsed.reason, parsed.detail, parsed.shapeOk ? gantriesOn(route, parsed) : null);

  const { cumM } = route;
  const cumS = new Array(route.coords.length);
  cumS[0] = 0;
  let prev = 0;
  for (const leg of parsed.legs) {
    for (const [idx, s] of leg.nodeTimes) {
      if (idx === prev) {
        cumS[idx] = s; // leg start / zero-length edge: same vertex, same (non-decreasing) time
        continue;
      }
      spreadTime(cumM, cumS, prev, idx, s - cumS[prev]);
      prev = idx;
    }
  }
  return { ...route, cumS, timing: 'edge', gantries: gantriesOn(route, parsed), gantryCheck: 'ok' };
}
