// Plans a trip from the route: fetches the alternatives (and the way back, D-035), prices each one at
// once, then refines each with Valhalla's per-edge timing and toll gantries (D-045, D-046) as the
// traces arrive. Progressive (D-047): the first prices are ready after the /route calls (~1–2 s);
// the traces follow one per second (FOSSGIS limit, D-030/D-044) in the order the user is most
// likely to look at: the first route out, its way back, then the other alternatives.
//
// A failed trace never fails the plan: that alternative keeps its maneuver timing and reports
// gantryCheck 'unavailable'. A failed way back keeps the way out (backError). Only a failed way out
// rejects. `signal` cancels everything still pending.
//
// Changing departure, fuel, tag or ferry discount does not need the network: reprice().
//
// Ferry waits (Tursum T13, D-159): planTrip times every route by the router alone. reprice() with a
// `sailingFor` puts the known waits in each route's clock (model/route/departures.js withWaits), so
// later tolls, the next ferry, the arrival and a way back that leaves on arrival all move with them.
// alt.route is then the moved copy and alt.base the router's own; a later reprice starts from the base.
//
// One toll clock across both legs (Tursum T4, D-146): every way out × way back pair is also priced
// together (model/route/index.js pricePair) into plan.pairs['i:j'] = { out, back }; the page reads the
// selected pair for the receipt and pairs each card with the selected other leg (ui/routeview.js).
// When the way back leaves on arrival (priceOpts.returnOnArrival), a pair's way back follows that
// pair's own way out: its passings move by the difference in arrival.
//
// Long trips (E4, D-097): when From→To is over LONG_ROUTE_M in a straight line, one OSRM request gives
// up to 2 sketches; each is cut (osrm.js cutSketch) into pieces that Valhalla routes one by one
// (`alternates: 0`, a heading on both sides of each cut) and the pieces are joined (stitchTrips). A
// sketch whose piece fails is dropped; when every sketch fails the trip fails ('too-far', or the
// network error that stopped it). The way back is split on its own. `onProgress({ dir, done, total })`
// counts these requests so the page can say "Planning a long route… 3/7".
//
// Traces (E4): only the route's runs inside Norway are traced (trace.js tracePieces), so long traces
// stay under the server's point limit and foreign gantries never become D-046 warnings. A route that
// never enters Norway sends no trace and is 'ok' with no gantries.
import { fromValhalla, stitchTrips } from '../model/route/normalize.js';
import { parseTrace, applyTrace, tracePieces } from '../model/route/trace.js';
import { priceRoute, pricePair } from '../model/route/index.js';
import { haversineM } from '../model/route/geo.js';
import { timeAt } from '../model/route/normalize.js';
import { withWaits } from '../model/route/departures.js';
import { LONG_ROUTE_M, cutSketch } from './osrm.js';
import { RouteError } from './http.js';
import { routeKey } from './valhalla.js';

/**
 * @typedef {{ lon: number, lat: number, label?: string }} Place
 * @typedef {{ departure: Date, returnDeparture?: Date, fuel: string, tag: boolean, ferryDiscount?: string,
 *             lengthM?: number, vehicleClass?: string }} PriceOpts
 * @typedef {{ dir: 'out'|'back', tripIdx: number, trip: object, routeKey: string, route: object,
 *             priced: object, timing: 'maneuver'|'edge', gantryCheck: 'pending'|'ok'|'unavailable' }} Alt
 * @typedef {{ from: Place, to: Place, out: Alt[], back: Alt[], backError?: string,
 *             returnDepartureAssumed: boolean, done: boolean, pairs: Object<string, {out, back}>|null }} Plan
 *   PriceOpts.returnOnArrival: the way back leaves when the way out arrives (default: when no
 *   returnDeparture is given); returnDeparture is then the selected way out's arrival.
 */

/** Departure used to price the way back: the caller's, or (assumed, and said so) arrival of route 1. */
function backDeparture(priceOpts, out) {
  if (priceOpts.returnDeparture) return { date: priceOpts.returnDeparture, assumed: false };
  const first = out[0];
  return { date: new Date(priceOpts.departure.getTime() + (first ? first.route.durationS * 1000 : 0)), assumed: true };
}

/**
 * An alternative on the clock of `departure`, with the waits `sailingFor` knows; without it, on the
 * router's own clock again. The quays come from its priced crossings, which do not depend on the time.
 */
function timed(alt, departure, sailingFor) {
  const base = alt.base ?? alt.route;
  if (!sailingFor || !base.ferries?.length) return { ...alt, base, route: base };
  const quays = alt.priced.ferriesResult.crossings.map((c) => c.quays);
  return { ...alt, base, route: withWaits(base, departure, (i, arrival) => (quays[i] ? sailingFor(quays[i], arrival) : null)) };
}

function price(alt, data, priceOpts, backDate) {
  const departure = alt.dir === 'back' ? backDate : priceOpts.departure;
  return priceRoute(alt.route, data, { ...priceOpts, departure });
}

/**
 * plan.pairs: each way out × way back priced on one toll clock (D-146), keyed 'outIdx:backIdx';
 * null without a way back. backDate: the departure the way back was priced with. With `sailingFor`, a way
 * back with ferries that leaves at another time meets other sailings, so its passings are timed anew.
 */
function pairAll(plan, data, priceOpts, backDate, sailingFor = null) {
  if (!plan.back.length || !plan.out.length) {
    plan.pairs = null;
    return;
  }
  const onArrival = priceOpts.returnOnArrival ?? !priceOpts.returnDeparture;
  const pairs = {};
  plan.out.forEach((o, i) => {
    const shift = onArrival ? priceOpts.departure.getTime() + o.route.durationS * 1000 - backDate.getTime() : 0;
    plan.back.forEach((b, j) => {
      if (shift && sailingFor && b.route.ferries.length) {
        const leaves = new Date(backDate.getTime() + shift);
        const { route } = timed(b, leaves, sailingFor);
        const tollPassings = b.priced.tollPassings.map((p) => ({ ...p, time: new Date(leaves.getTime() + Math.round(timeAt(route, p.alongM) * 1000)) }));
        pairs[`${i}:${j}`] = pricePair(o.priced, { ...b.priced, tollPassings }, data.tables, priceOpts);
      } else pairs[`${i}:${j}`] = pricePair(o.priced, b.priced, data.tables, priceOpts, { backShiftMs: shift });
    });
  });
  plan.pairs = pairs;
}

function makeAlts(dir, { key, trips }) {
  return trips.map((trip, tripIdx) => ({
    dir, tripIdx, trip, routeKey: key, route: fromValhalla(trip), priced: null, timing: 'maneuver', gantryCheck: 'pending',
  }));
}

/** Trace order: out[0], back[0], out[1], back[1], … */
function traceOrder(plan) {
  const order = [];
  for (let i = 0; i < Math.max(plan.out.length, plan.back.length); i++) {
    if (plan.out[i]) order.push(plan.out[i]);
    if (plan.back[i]) order.push(plan.back[i]);
  }
  return order;
}

/** Two trips this close in length and time are the same route found twice (two sketches, one road). */
const SAME_TRIP_REL = 0.002;
const sameTrip = (a, b) => ['length', 'time'].every((k) => Math.abs(a.summary[k] - b.summary[k]) <= SAME_TRIP_REL * Math.max(a.summary[k], b.summary[k]));
/** Errors that say the network stopped a long trip, rather than the route: shown as they are. */
const NETWORK = new Set(['offline', 'timeout', 'rate-limited', 'unavailable']);

/**
 * { key, trips } for one direction: Valhalla's own alternatives, or for a long trip the stitched
 * pieces of each OSRM sketch (see the file header).
 */
export async function fetchRoutes(from, to, { valhalla, osrm, alternates, signal, onProgress = () => {} }) {
  const straight = haversineM([from.lon, from.lat], [to.lon, to.lat]);
  if (!osrm || straight <= LONG_ROUTE_M) return valhalla.routes(from, to, { alternates, signal });
  let done = 0;
  let total = 1;
  onProgress({ done, total });
  const sketches = await osrm.sketches(from, to, { signal });
  done = 1;
  let lastErr = null;
  const cutsOf = sketches.map((sk) => {
    try {
      return cutSketch(sk);
    } catch (err) {
      lastErr = err;
      return null;
    }
  }).filter(Boolean);
  total = 1 + cutsOf.reduce((n, cuts) => n + cuts.length + 1, 0);
  onProgress({ done, total });
  const trips = [];
  for (const cuts of cutsOf) {
    const points = [from, ...cuts.map(({ lon, lat, heading }) => ({ lon, lat, heading })), to];
    const pieces = [];
    for (let k = 0; k < points.length - 1; k++) {
      if (pieces.length === k) {
        try {
          pieces.push((await valhalla.routes(points[k], points[k + 1], { alternates: 0, signal })).trips[0]);
        } catch (err) {
          if (isAbort(err)) throw err;
          lastErr = err;
        }
      }
      done++;
      onProgress({ done, total });
    }
    if (pieces.length !== points.length - 1) continue;
    const trip = stitchTrips(pieces);
    if (!trips.some((t) => sameTrip(t, trip))) trips.push(trip);
  }
  if (!trips.length) {
    if (lastErr && NETWORK.has(lastErr.code)) throw lastErr;
    throw new RouteError('too-far', lastErr?.message || 'No piece of the long route could be routed');
  }
  return { key: `long:${routeKey(from, to, { alternates })}`, trips };
}

const snapshot = (plan) => ({ ...plan, out: plan.out.map((a) => ({ ...a })), back: plan.back.map((a) => ({ ...a })) });
const isAbort = (err) => err?.code === 'aborted' || err?.name === 'AbortError';

/**
 * planTrip({ from, to, withReturn, valhalla, osrm, data, priceOpts, onUpdate, onProgress, signal, alternates }) -> Promise<Plan>
 * valhalla = createValhalla(...) (src/route/valhalla.js); osrm = createOsrm(...) (src/route/osrm.js;
 * without it a long trip fails 'too-far' as before); data = loadRouteData(...) (src/route/data.js).
 * onUpdate(plan) is called after every step with a fresh snapshot (safe to keep or diff).
 * onProgress({ dir, done, total }) is called only on long trips (see the file header).
 */
export async function planTrip({
  from, to, withReturn = true, valhalla, osrm = null, data, priceOpts, onUpdate = () => {}, onProgress = () => {}, signal, alternates = 2,
}) {
  const plan = { from, to, out: [], back: [], returnDepartureAssumed: false, done: false, pairs: null };
  let backDate = null;
  const emit = () => onUpdate(snapshot(plan));
  const priceAll = () => {
    const b = backDeparture(priceOpts, plan.out);
    backDate = b.date;
    plan.returnDepartureAssumed = withReturn && b.assumed;
    for (const alt of [...plan.out, ...plan.back]) alt.priced = price(alt, data, priceOpts, backDate);
    pairAll(plan, data, priceOpts, backDate);
  };

  // 1. The way out. A failure here is the caller's error state.
  const fetchOpts = (dir) => ({ valhalla, osrm, alternates, signal, onProgress: (p) => onProgress({ dir, ...p }) });
  plan.out = makeAlts('out', await fetchRoutes(from, to, fetchOpts('out')));
  priceAll();
  emit();

  // 2. The way back, as its own route (D-035).
  if (withReturn) {
    try {
      plan.back = makeAlts('back', await fetchRoutes(to, from, fetchOpts('back')));
      priceAll();
    } catch (err) {
      if (isAbort(err)) throw err;
      plan.backError = err.code || 'unavailable';
    }
    emit();
  }

  // 3. Traces, one alternative at a time, repricing each as it lands.
  for (const alt of traceOrder(plan)) {
    try {
      const pieces = tracePieces(alt.route, alt.trip, { inNorway: data.inNorway });
      const answers = pieces.length
        ? await valhalla.trace(alt.trip, { signal, key: `${alt.routeKey}#${alt.tripIdx}`, shapes: pieces.map((p) => p.shape) })
        : [];
      const parsed = parseTrace(answers, alt.trip, pieces);
      const route = applyTrace(alt.route, parsed);
      alt.route = route;
      alt.timing = route.timing;
      alt.gantryCheck = route.gantryCheck ?? (parsed.ok ? 'ok' : 'unavailable');
    } catch (err) {
      if (isAbort(err)) throw err;
      alt.gantryCheck = 'unavailable';
    }
    alt.priced = price(alt, data, priceOpts, backDate);
    pairAll(plan, data, priceOpts, backDate);
    emit();
  }

  plan.done = true;
  emit();
  return snapshot(plan);
}

/**
 * Reprices a plan for new price options (departure, fuel, tag, ferry discount): no network.
 * sailingFor({ from, to }, arrival: Date) -> { time, arrive } | null: the ferry a car reaching the quay at
 * `arrival` takes, when its timetable is known (D-159); without it no wait is counted.
 * outIdx: the selected way out. When the way back leaves on arrival, it then leaves when that way out
 * arrives with its waits, whatever returnDeparture says.
 */
export function reprice(plan, data, priceOpts, { sailingFor = null, outIdx = null } = {}) {
  const next = snapshot(plan);
  next.out = next.out.map((alt) => timed(alt, priceOpts.departure, sailingFor));
  const chosen = priceOpts.returnOnArrival && outIdx != null ? next.out[outIdx] : null;
  const b = chosen
    ? { date: new Date(priceOpts.departure.getTime() + chosen.route.durationS * 1000), assumed: false }
    : backDeparture(priceOpts, next.out);
  next.returnDepartureAssumed = next.back.length > 0 && b.assumed;
  next.back = next.back.map((alt) => timed(alt, b.date, sailingFor));
  for (const alt of [...next.out, ...next.back]) alt.priced = price(alt, data, priceOpts, b.date);
  pairAll(next, data, priceOpts, b.date, sailingFor);
  return next;
}
