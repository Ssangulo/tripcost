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
import { fromValhalla } from '../model/route/normalize.js';
import { parseTrace, applyTrace } from '../model/route/trace.js';
import { priceRoute } from '../model/route/index.js';

/**
 * @typedef {{ lon: number, lat: number, label?: string }} Place
 * @typedef {{ departure: Date, returnDeparture?: Date, fuel: string, tag: boolean, ferryDiscount?: string,
 *             lengthM?: number, vehicleClass?: string }} PriceOpts
 * @typedef {{ dir: 'out'|'back', tripIdx: number, trip: object, routeKey: string, route: object,
 *             priced: object, timing: 'maneuver'|'edge', gantryCheck: 'pending'|'ok'|'unavailable' }} Alt
 * @typedef {{ from: Place, to: Place, out: Alt[], back: Alt[], backError?: string,
 *             returnDepartureAssumed: boolean, done: boolean }} Plan
 */

/** Departure used to price the way back: the caller's, or (assumed, and said so) arrival of route 1. */
function backDeparture(priceOpts, out) {
  if (priceOpts.returnDeparture) return { date: priceOpts.returnDeparture, assumed: false };
  const first = out[0];
  return { date: new Date(priceOpts.departure.getTime() + (first ? first.route.durationS * 1000 : 0)), assumed: true };
}

function price(alt, data, priceOpts, backDate) {
  const departure = alt.dir === 'back' ? backDate : priceOpts.departure;
  return priceRoute(alt.route, data, { ...priceOpts, departure });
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

const snapshot = (plan) => ({ ...plan, out: plan.out.map((a) => ({ ...a })), back: plan.back.map((a) => ({ ...a })) });
const isAbort = (err) => err?.code === 'aborted' || err?.name === 'AbortError';

/**
 * planTrip({ from, to, withReturn, valhalla, data, priceOpts, onUpdate, signal, alternates }) -> Promise<Plan>
 * valhalla = createValhalla(...) (src/route/valhalla.js); data = loadRouteData(...) (src/route/data.js).
 * onUpdate(plan) is called after every step with a fresh snapshot (safe to keep or diff).
 */
export async function planTrip({ from, to, withReturn = true, valhalla, data, priceOpts, onUpdate = () => {}, signal, alternates = 2 }) {
  const plan = { from, to, out: [], back: [], returnDepartureAssumed: false, done: false };
  let backDate = null;
  const emit = () => onUpdate(snapshot(plan));
  const priceAll = () => {
    const b = backDeparture(priceOpts, plan.out);
    backDate = b.date;
    plan.returnDepartureAssumed = withReturn && b.assumed;
    for (const alt of [...plan.out, ...plan.back]) alt.priced = price(alt, data, priceOpts, backDate);
  };

  // 1. The way out. A failure here is the caller's error state.
  plan.out = makeAlts('out', await valhalla.routes(from, to, { alternates, signal }));
  priceAll();
  emit();

  // 2. The way back, as its own route (D-035).
  if (withReturn) {
    try {
      plan.back = makeAlts('back', await valhalla.routes(to, from, { alternates, signal }));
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
      const legs = await valhalla.trace(alt.trip, { signal, key: `${alt.routeKey}#${alt.tripIdx}` });
      const parsed = parseTrace(legs, alt.trip);
      const route = applyTrace(alt.route, parsed);
      alt.route = route;
      alt.timing = route.timing;
      alt.gantryCheck = route.gantryCheck ?? (parsed.ok ? 'ok' : 'unavailable');
    } catch (err) {
      if (isAbort(err)) throw err;
      alt.gantryCheck = 'unavailable';
    }
    alt.priced = price(alt, data, priceOpts, backDate);
    emit();
  }

  plan.done = true;
  emit();
  return snapshot(plan);
}

/** Reprices a plan for new price options (departure, fuel, tag, ferry discount): no network. */
export function reprice(plan, data, priceOpts) {
  const next = snapshot(plan);
  const b = backDeparture(priceOpts, next.out);
  next.returnDepartureAssumed = next.back.length > 0 && b.assumed;
  for (const alt of [...next.out, ...next.back]) alt.priced = price(alt, data, priceOpts, b.date);
  return next;
}
