// Ferry departures (Tursum T12, D-158): what the timetable's answer means for a car that reaches the
// quay at an estimated time, and (T13, D-159) the route's clock with those waits in it. Pure: no fetch,
// no DOM, no text. The lookup is src/route/departures.js.

/** Entur submodes that take cars. A passenger boat between the same quays is never a departure. */
export const CAR_FERRY_SUBMODES = ['localCarFerry', 'regionalCarFerry', 'nationalCarFerry', 'internationalCarFerry', 'highSpeedVehicleService'];
/** Departures shown per crossing. */
export const SHOWN = 3;
/** A wait this short is easily lost to traffic or the queue on the quay: the next one is named too (A-56). */
export const TIGHT_MIN = 5;
/** Travel further ahead than this may meet another timetable (A-56). */
export const FAR_DAYS = 14;

/**
 * An answer of Entur's journey planner -> { state: 'ok'|'none'|'no-timetable', departures: [{ time, arrive }] }.
 * Only a pattern that is ONE direct car-ferry leg between exactly these two stop places counts: the planner
 * also offers passenger boats, walks to a nearby quay and changes of boat, none of which a car can use as
 * the crossing on its route. Sorted, each time once.
 * - 'none': the planner knows the connection, but nothing sails in the searched hours;
 * - 'no-timetable': no car ferry between these quays in the timetable (or an unknown quay).
 * An answer without `data.trip` throws (the caller shows a failed lookup, never "no departures").
 */
export function parseDepartures(body, { from, to }) {
  const trip = body?.data?.trip;
  if (!trip || !Array.isArray(trip.tripPatterns)) throw new TypeError('departures: answer without data.trip.tripPatterns');
  const byTime = new Map();
  for (const { legs } of trip.tripPatterns) {
    if (legs?.length !== 1) continue;
    const [leg] = legs;
    if (leg.mode !== 'water' || !CAR_FERRY_SUBMODES.includes(leg.transportSubmode)) continue;
    if (leg.fromPlace?.quay?.stopPlace?.id !== from || leg.toPlace?.quay?.stopPlace?.id !== to) continue;
    const time = new Date(leg.expectedStartTime);
    const arrive = new Date(leg.expectedEndTime);
    if (Number.isNaN(time.getTime()) || Number.isNaN(arrive.getTime())) continue;
    if (!byTime.has(time.getTime())) byTime.set(time.getTime(), { time, arrive });
  }
  const departures = [...byTime.values()].sort((a, b) => a.time - b.time);
  if (departures.length) return { state: 'ok', departures };
  const inWindow = (trip.routingErrors ?? []).some((e) => e.code === 'noTransitConnectionInSearchWindow');
  return { state: inWindow ? 'none' : 'no-timetable', departures: [] };
}

const minutes = (ms) => Math.floor(ms / 60e3);
// Whole minutes, as the timetable: arriving at 14:15:40 still counts for 14:15 (flagged as tight).
const minuteOf = (date) => Math.floor(date.getTime() / 60e3) * 60e3;

/** The departures of an answer that a car reaching the quay at `arrival` can take, in order. */
export const departuresFrom = (answer, arrival) => (answer?.departures ?? []).filter((d) => d.time.getTime() >= minuteOf(arrival));

/** Whole minutes from the arrival at the quay to a departure. */
export const waitMinutes = (departure, arrival) => Math.max(0, minutes(departure.time.getTime() - minuteOf(arrival)));

/**
 * The route's clock with its ferries sailing by the timetable (T13, D-159).
 * sailingAt(i, arrival) -> { time, arrive } | null: the sailing the car takes at ferry i when it reaches the
 * quay at `arrival` (a Date that already holds the earlier ferries' waits); null = not known, and then
 * the router's own crossing time stays and nothing is added.
 * -> a copy of the route with cumS and durationS moved (the line itself is shared, so the toll matching does
 * not change) and waits[i] = { waitS, waitMin } | null. At a ferry's first vertex cumS is the arrival at
 * the quay; after it, the sailing's own times.
 */
export function withWaits(route, departure, sailingAt) {
  const { cumM, ferries = [] } = route;
  const cumS = route.cumS.slice();
  const waits = [];
  let shift = 0; // seconds everything from `next` on is later than the router says
  let next = 0; // first vertex not yet moved
  const moveTo = (idx) => { for (; next <= idx; next++) cumS[next] = route.cumS[next] + shift; };
  for (const [i, { fromIdx, toIdx }] of ferries.entries()) {
    if (fromIdx < next - 1) { waits.push(null); continue; } // overlaps the ferry before it: one sailing, already counted
    if (fromIdx >= next) moveTo(fromIdx);
    const arrival = new Date(departure.getTime() + cumS[fromIdx] * 1000);
    const sailing = sailingAt(i, arrival);
    if (!sailing) { waits.push(null); continue; }
    const waitS = Math.max(0, (sailing.time - arrival) / 1000);
    const crossingS = Math.max(0, (sailing.arrive - sailing.time) / 1000);
    const len = cumM[toIdx] - cumM[fromIdx];
    for (let k = fromIdx + 1; k <= toIdx; k++) {
      cumS[k] = cumS[fromIdx] + waitS + crossingS * (len > 0 ? (cumM[k] - cumM[fromIdx]) / len : 1);
    }
    shift = cumS[toIdx] - route.cumS[toIdx];
    next = toIdx + 1;
    waits.push({ waitS, waitMin: waitMinutes(sailing, arrival) });
  }
  moveTo(cumS.length - 1);
  return { ...route, cumS, durationS: route.durationS + shift, waits };
}

/**
 * What to show for one crossing.
 * answer: parseDepartures' result; arrival: Date the car reaches the quay (estimate); now: Date;
 * afterFerry: an earlier ferry's wait is not known, so it is not in `arrival`; stale: the answer is an old one that could
 * not be refreshed.
 * -> { state, departures (≤ SHOWN, at or after arrival), waitMin, missedWaitMin, notes }
 *   missedWaitMin: the wait for the second departure, set only when the first is tight.
 *   notes (why the times are uncertain, in this order): 'stale', 'past', 'far', 'after-ferry'.
 */
export function departureView(answer, { arrival, now, afterFerry = false, stale = false }) {
  const none = (state) => ({ state, departures: [], waitMin: null, missedWaitMin: null, notes: [] });
  if (answer.state !== 'ok') return none(answer.state);
  const departures = departuresFrom(answer, arrival).slice(0, SHOWN);
  if (!departures.length) return none('none');
  const wait = (d) => waitMinutes(d, arrival);
  const waitMin = wait(departures[0]);
  const notes = [];
  if (stale) notes.push('stale');
  if (departures[0].time < now) notes.push('past');
  if (arrival.getTime() - now.getTime() > FAR_DAYS * 86400e3) notes.push('far');
  if (afterFerry) notes.push('after-ferry');
  return { state: 'ok', departures, waitMin, missedWaitMin: waitMin <= TIGHT_MIN && departures[1] ? wait(departures[1]) : null, notes };
}
