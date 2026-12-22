// Ferry departures (Tursum T12, D-158): what the timetable's answer means for a car that reaches the
// quay at an estimated time. Pure: no fetch, no DOM, no text. The lookup is src/route/departures.js.
// Nothing here changes a price or a travel time (the wait moves the timeline in T13).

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

/**
 * What to show for one crossing.
 * answer: parseDepartures' result; arrival: Date the car reaches the quay (estimate); now: Date;
 * afterFerry: an earlier ferry's wait is not in `arrival`; stale: the answer is an old one that could
 * not be refreshed.
 * -> { state, departures (≤ SHOWN, at or after arrival), waitMin, missedWaitMin, notes }
 *   missedWaitMin: the wait for the second departure, set only when the first is tight.
 *   notes (why the times are uncertain, in this order): 'stale', 'past', 'far', 'after-ferry'.
 */
export function departureView(answer, { arrival, now, afterFerry = false, stale = false }) {
  const none = (state) => ({ state, departures: [], waitMin: null, missedWaitMin: null, notes: [] });
  if (answer.state !== 'ok') return none(answer.state);
  // Whole minutes, as the timetable: arriving at 14:15:40 still counts for 14:15 (flagged as tight).
  const from = Math.floor(arrival.getTime() / 60e3) * 60e3;
  const departures = answer.departures.filter((d) => d.time.getTime() >= from).slice(0, SHOWN);
  if (!departures.length) return none('none');
  const wait = (d) => Math.max(0, minutes(d.time.getTime() - from));
  const waitMin = wait(departures[0]);
  const notes = [];
  if (stale) notes.push('stale');
  if (departures[0].time < now) notes.push('past');
  if (arrival.getTime() - now.getTime() > FAR_DAYS * 86400e3) notes.push('far');
  if (afterFerry) notes.push('after-ferry');
  return { state: 'ok', departures, waitMin, missedWaitMin: waitMin <= TIGHT_MIN && departures[1] ? wait(departures[1]) : null, notes };
}
