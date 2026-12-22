// Prices one route: tolls + ferries, ready to feed compute() in src/model/cost.js (D-036).
// Pure: the caller passes the loaded datasets. Formulas: docs/METHODS.md → "Route: tolls and ferries".
import { matchStationsDetailed, priceTolls, tollSummary } from './tolls.js';
import { matchFerries, priceFerries, vehicleClassFor } from './ferries.js';
import { sailedM } from './normalize.js';

/**
 * Toll maneuvers outside Norway (E4, D-098). Foreign tolls are not priced; the router's `toll` flag on
 * a maneuver (route.tollSpans) tells that the route passes one:
 *   - a toll maneuver wholly inside Norway: never (Norwegian tolls come from NVDB);
 *   - wholly outside Norway: yes;
 *   - crossing the border: yes, unless a Norwegian toll explains the flag, i.e. a matched passing or a
 *     traced toll gantry lies inside the maneuver (`norwegianTollsM`, metres along the route). Measured
 *     on Trondheim–Madrid: one maneuver runs 288 km from Oslo to Gothenburg, flagged by Oslo's tolls,
 *     with no toll edge in Sweden; its midpoint (the plan's first rule) lies in Sweden.
 * Returns null when none (or when the route or the data cannot tell), else { count, alongM, lonlat }
 * where alongM/lonlat are where the first one leaves Norway (or starts, if it starts abroad).
 */
export function tollsAbroad(route, inNorway, norwegianTollsM = []) {
  if (typeof inNorway !== 'function' || !Array.isArray(route.tollSpans)) return null;
  const abroad = [];
  for (const { fromIdx, toIdx } of route.tollSpans) {
    let firstOut = -1;
    let anyIn = false;
    for (let i = fromIdx; i <= toIdx; i++) {
      if (inNorway(route.coords[i])) anyIn = true;
      else if (firstOut < 0) firstOut = i;
    }
    if (firstOut < 0) continue;
    if (anyIn) {
      const [a, b] = [route.cumM[fromIdx], route.cumM[toIdx]];
      if (norwegianTollsM.some((m) => m >= a && m <= b)) continue;
    }
    abroad.push({ alongM: route.cumM[firstOut], lonlat: route.coords[firstOut] });
  }
  return abroad.length ? { count: abroad.length, alongM: abroad[0].alongM, lonlat: abroad[0].lonlat } : null;
}

/**
 * @param route   normalised Route (normalize.js)
 * @param data    { stations: stations.json `stations`, tables: [project tables], crossings: [crossings.json + manual.json crossings],
 *                  inNorway?: (lonlat) -> boolean (src/route/data.js; without it no toll counts as abroad) }
 * @param opts    { departure: Date, fuel, tag: boolean, ferryDiscount: 'none'|'tag10'|…, lengthM, motorcycle? }
 * @returns { distanceKm, drivenKm, sailedKm, durationS, tolls, ferries, tollsResult, tollPassings, ferriesResult, tollsAbroad, gantries, unidentifiedTolls, complete }
 *   tollPassings: the matched passings before pricing (timestamped), for pricePair.
 *   distanceKm: the whole line (road + sea): the map, finding an alternative again, time.
 *   drivenKm / sailedKm: the line split into road and sea (normalize.js sailedM; D-145, sailing is not
 *   driving): drivenKm is what the per-km costs use (energy, tyres, wear, ownership).
 *   tollsAbroad: null, or { count, alongM, lonlat } when the route passes tolls outside Norway (D-098):
 *   their price is unknown, so `complete` is false and the card's toll total carries the tag (D-053).
 *   tolls/ferries are the amounts for compute(); `complete` is false when any price is unknown
 *   (unknown prices are left out of the sums, never counted as 0, and must be shown as such).
 *   gantries: the toll-gantry check (D-046, tolls.js matchStationsDetailed), null when the route
 *   carries no trace (route.gantries absent); unidentifiedTolls = its 'unmatched' count (null without a
 *   trace): possible tolls we cannot identify, shown as a warning. They never change the price or
 *   `complete`.
 */
export function priceRoute(route, data, opts) {
  const { passings, gantries } = matchStationsDetailed(route, data.stations, { departure: opts.departure });
  const tollsResult = priceTolls(passings, data.tables, { fuel: opts.fuel, tag: opts.tag });
  const vehicleClass = opts.vehicleClass ?? vehicleClassFor(opts.lengthM, { motorcycle: opts.motorcycle });
  // Each ferry is priced on the date it sails (a trip can cross midnight or 1 January): when the car
  // reaches the quay, plus the wait when it is known (route.waits, T13).
  const matches = matchFerries(route, data.crossings);
  const ferryOpts = { vehicleClass, fuel: opts.fuel, discount: opts.ferryDiscount ?? 'none' };
  const perLeg = matches.map((m, i) => {
    const quayS = m.leg?.fromIdx != null ? route.cumS[m.leg.fromIdx] : 0;
    const date = new Date(opts.departure.getTime() + (quayS + (route.waits?.[i]?.waitS ?? 0)) * 1000);
    return priceFerries([m], { ...ferryOpts, date });
  });
  const ferriesResult = {
    total: Math.round(perLeg.reduce((s, r) => s + r.total, 0) * 100) / 100,
    unknown: perLeg.reduce((s, r) => s + r.unknown, 0),
    crossings: perLeg.flatMap((r) => r.crossings),
  };
  const unknownTolls = tollsResult.passings.filter((p) => p.basis === 'unknown').length;
  const norwegianTollsM = [...tollsResult.passings.map((p) => p.alongM), ...(gantries ?? []).map((g) => g.alongM)];
  const abroad = tollsAbroad(route, data.inNorway, norwegianTollsM);
  const sailed = sailedM(route);
  return {
    distanceKm: route.lengthM / 1000,
    drivenKm: Math.max(0, route.lengthM - sailed) / 1000,
    sailedKm: sailed / 1000,
    durationS: route.durationS,
    tolls: tollsResult.total,
    ferries: ferriesResult.total,
    tollsResult,
    tollPassings: passings,
    ferriesResult,
    tollsAbroad: abroad,
    gantries,
    unidentifiedTolls: gantries ? gantries.filter((g) => g.status === 'unmatched').length : null,
    complete: unknownTolls === 0 && !abroad && ferriesResult.unknown === 0 && vehicleClass != null,
  };
}

/**
 * One toll clock across both legs (Tursum T4, D-146; amends how D-035 prices tolls): the way out's
 * and the way back's timestamped passings are priced together by one priceTolls call, so an hour-rule
 * window opened on the way out also covers the way back, then each passing goes back to its leg.
 * The legs stay their own routes (D-035); ferries and everything else are unchanged.
 *
 * @param out, back   priceRoute results (with tollPassings)
 * @param tables      the city toll tables (data.tables)
 * @param opts        { fuel, tag } as for priceRoute
 * @param backShiftMs moves the way back's passings in time: when the way back leaves on arrival and
 *                    this pair's way out is not the one the way back was priced after (plan.js).
 * @returns { out, back }: copies of the two results with `tolls` and `tollsResult` from the joint
 *          pricing (each passing keeps `leg`). `complete` is unchanged: an unknown price stays unknown.
 */
export function pricePair(out, back, tables, opts, { backShiftMs = 0 } = {}) {
  const legOf = (priced, leg, shift) => (priced.tollPassings ?? []).map((p) => ({
    ...p, leg, time: shift ? new Date(p.time.getTime() + shift) : p.time,
  }));
  const joint = priceTolls([...legOf(out, 'out', 0), ...legOf(back, 'back', backShiftMs)], tables, { fuel: opts.fuel, tag: opts.tag });
  const part = (priced, leg) => {
    const passings = joint.passings.filter((p) => p.leg === leg);
    const tollsResult = { ...tollSummary(passings), passings };
    return { ...priced, tolls: tollsResult.total, tollsResult };
  };
  return { out: part(out, 'out'), back: part(back, 'back') };
}
