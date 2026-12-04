// Test helper: load a reference route and its recorded trace (scripts/record-traces.mjs) and expand
// the compact trace back into Valhalla's /trace_attributes answer format, so the code under test
// reads exactly what the live server returns.
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const FIX = new URL('../fixtures/routes/', import.meta.url);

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

/**
 * loadTraced(id) -> [{ tripIdx, trip, traceLegs }] for every trip of the route:
 * trip = the stored Valhalla trip (as fromValhalla takes it), traceLegs = one answer per leg.
 */
export function loadTraced(id) {
  const v = JSON.parse(readFileSync(new URL(`${id}/valhalla.json`, FIX), 'utf8'));
  const t = JSON.parse(readFileSync(new URL(`${id}/trace.json`, FIX), 'utf8'));
  const trips = [v.trip, ...(v.alternates || []).map((a) => a.trip)];
  if (trips.length !== t.trips.length) throw new Error(`${id}: ${trips.length} trips but ${t.trips.length} traces`);
  return trips.map((trip, tripIdx) => ({
    tripIdx,
    trip,
    traceLegs: t.trips[tripIdx].legs.map((leg, i) => expandLeg(leg, trip.legs[i].shape)),
  }));
}
