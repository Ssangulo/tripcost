// Prices one route: tolls + ferries, ready to feed compute() in src/model/cost.js (D-036).
// Pure: the caller passes the loaded datasets. Formulas: docs/METHODS.md → "Route: tolls and ferries".
import { matchStationsDetailed, priceTolls } from './tolls.js';
import { matchFerries, priceFerries, vehicleClassFor } from './ferries.js';
import { timeAt } from './normalize.js';

/**
 * @param route   normalised Route (normalize.js)
 * @param data    { stations: stations.json `stations`, tables: [project tables], crossings: [crossings.json + manual.json crossings] }
 * @param opts    { departure: Date, fuel, tag: boolean, ferryDiscount: 'none'|'tag10'|…, lengthM, motorcycle? }
 * @returns { distanceKm, durationS, tolls, ferries, tollsResult, ferriesResult, gantries, unidentifiedTolls, complete }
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
  // Each ferry is priced on the date the car reaches it (a trip can cross midnight or 1 January).
  const matches = matchFerries(route, data.crossings);
  const ferryOpts = { vehicleClass, fuel: opts.fuel, discount: opts.ferryDiscount ?? 'none' };
  const perLeg = matches.map((m) => {
    const alongM = m.leg?.fromIdx != null ? route.cumM[m.leg.fromIdx] : 0;
    const date = new Date(opts.departure.getTime() + timeAt(route, alongM) * 1000);
    return priceFerries([m], { ...ferryOpts, date });
  });
  const ferriesResult = {
    total: Math.round(perLeg.reduce((s, r) => s + r.total, 0) * 100) / 100,
    unknown: perLeg.reduce((s, r) => s + r.unknown, 0),
    crossings: perLeg.flatMap((r) => r.crossings),
  };
  const unknownTolls = tollsResult.passings.filter((p) => p.basis === 'unknown').length;
  return {
    distanceKm: route.lengthM / 1000,
    durationS: route.durationS,
    tolls: tollsResult.total,
    ferries: ferriesResult.total,
    tollsResult,
    ferriesResult,
    gantries,
    unidentifiedTolls: gantries ? gantries.filter((g) => g.status === 'unmatched').length : null,
    complete: unknownTolls === 0 && ferriesResult.unknown === 0 && vehicleClass != null,
  };
}
