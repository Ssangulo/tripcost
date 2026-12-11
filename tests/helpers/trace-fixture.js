// Test helper: load a reference route and its recorded trace (scripts/record-traces.mjs) and expand
// the compact trace back into Valhalla's /trace_attributes answer format, so the code under test
// reads exactly what the live server returns.
import { readFileSync, readdirSync, existsSync } from 'node:fs';

import { stitchTrips, fromValhalla } from '../../src/model/route/normalize.js';
import { encodePolyline } from '../../src/model/route/geo.js';

const FIX = new URL('../fixtures/routes/', import.meta.url);
/** Long routes (E4, scripts/record-long-routes.mjs): traced in pieces inside Norway. */
export const LONG_FIX = new URL('../fixtures/long-routes/', import.meta.url);

/** All reference-route ids that have a trace.json. */
export function tracedRouteIds() {
  return readdirSync(FIX, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(new URL(`${d.name}/trace.json`, FIX)))
    .map((d) => d.name)
    .sort();
}

/** Valhalla answer for one leg, from one compact leg record + the request's leg shape. */
export function expandLeg(leg, requestShape) {
  return {
    shape: leg.shapeSame ? requestShape : leg.shape,
    edges: leg.edges.map(([b, e, t, use, toll, type]) => ({
      begin_shape_index: b,
      end_shape_index: e,
      ...(use ? { use } : {}),
      toll: toll === 1,
      end_node: { elapsed_time: t, type: type || 'street_intersection' },
    })),
  };
}

/** Trips of a stored valhalla.json: { trip, alternates } or, for a long route, its sketches' pieces joined. */
export function tripsOfFixture(v) {
  if (v.sketches) return v.sketches.map((s) => stitchTrips(s.pieces));
  return [v.trip, ...(v.alternates || []).map((a) => a.trip)];
}

/**
 * loadTraced(id, { long }) -> [{ tripIdx, trip, traceLegs, pieces }] for every trip of the route:
 * trip = the stored Valhalla trip (as fromValhalla takes it; a long route's pieces joined),
 * traceLegs = one answer per traced piece, pieces = [{ fromIdx, toIdx, shape }] for parseTrace, or
 * undefined when the pieces are the legs. `long` reads tests/fixtures/long-routes/.
 */
export function loadTraced(id, { long = false } = {}) {
  const dir = long ? LONG_FIX : FIX;
  const v = JSON.parse(readFileSync(new URL(`${id}/valhalla.json`, dir), 'utf8'));
  const t = JSON.parse(readFileSync(new URL(`${id}/trace.json`, dir), 'utf8'));
  const trips = tripsOfFixture(v);
  if (trips.length !== t.trips.length) throw new Error(`${id}: ${trips.length} trips but ${t.trips.length} traces`);
  return trips.map((trip, tripIdx) => {
    const rec = t.trips[tripIdx];
    if (!rec.pieces) return { tripIdx, trip, traceLegs: rec.legs.map((leg, i) => expandLeg(leg, trip.legs[i].shape)), pieces: undefined };
    const coords = fromValhalla(trip).coords;
    const pieces = rec.pieces.map((p) => ({ fromIdx: p.fromIdx, toIdx: p.toIdx, shape: encodePolyline(coords.slice(p.fromIdx, p.toIdx + 1), 6) }));
    return { tripIdx, trip, traceLegs: rec.pieces.map((p, i) => expandLeg(p, pieces[i].shape)), pieces };
  });
}
