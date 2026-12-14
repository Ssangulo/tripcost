// Trip cost model. Pure functions only: no DOM, no fetch. Formulas are documented in docs/METHODS.md.
// All money is in the country's currency; all distances in km.

import { tripEnergy } from './energy.js';

/** Fuel cost per km. consumption in L/100 km, price per litre. */
export const fuelPerKm = ({ consumptionL100, fuelPrice }) => (consumptionL100 / 100) * fuelPrice;

/** Tyre cost per km: one set's price spread over the km it lasts. */
export const tyresPerKm = ({ tyreSetPrice, tyreSetLifeKm }) =>
  tyreSetLifeKm > 0 ? tyreSetPrice / tyreSetLifeKm : 0;

/**
 * Wear & maintenance per km (D-007, D-013).
 * With a component table: sum over items of (parts + labour hours x rate) / interval km.
 * Without one (Phase 1 interim): parts per km + labour hours per 1000 km x rate / 1000.
 */
export function wearPerKm({ wearItems = [], wearPartsPerKm = 0, wearLabourHoursPer1000Km = 0, labourRate }) {
  if (wearItems.length > 0) {
    return wearItems.reduce(
      (sum, it) => sum + (it.partsCost + it.labourHours * labourRate) / it.intervalKm,
      0,
    );
  }
  return wearPartsPerKm + (wearLabourHoursPer1000Km * labourRate) / 1000;
}

/**
 * Fixed ownership costs per year (D-008: kept apart from the marginal cost). Service due by time
 * only (brake fluid, coolant, D-075) adds its parts plus labour at the current rate; both inputs
 * are optional, so older callers get the same result.
 */
export const ownershipPerYear = (p) =>
  p.insurancePerYear + p.depreciationPerYear + p.otherPerYear
  + (p.servicePartsPerYear || 0) + (p.serviceHoursPerYear ? p.serviceHoursPerYear * labourRate(p) : 0);

/** Fixed ownership costs spread over the km driven per year. */
export const ownershipPerKm = (p) => (p.annualKm > 0 ? ownershipPerYear(p) / p.annualKm : 0);

/** Effective labour rate: DIY switch uses the DIY rate, otherwise the workshop rate (D-007). */
export const labourRate = ({ diy, workshopRate, diyRate }) => (diy ? diyRate : workshopRate);

/**
 * Full point calculation for one set of inputs.
 * Returns per-km rates, trip amounts by component, marginal total, total incl. ownership, per person.
 * `p.powertrain` ('ice' | 'hev' | 'phev' | 'bev', default 'ice') picks the energy path
 * (src/model/energy.js). The `fuel` slot is the energy slot: fuel plus electricity; `energy` holds
 * the breakdown (litres, kWh at home and at fast chargers, and their costs). Petrol, diesel and
 * HEV keep the original arithmetic, so their result is unchanged to the last digit.
 */
export function compute(p) {
  const km = p.distanceKm * (p.roundTrip ? 2 : 1);
  const rate = labourRate(p);
  const energy = tripEnergy(p, km);
  const electric = p.powertrain === 'bev' || p.powertrain === 'phev';
  const perKm = {
    fuel: electric ? (km > 0 ? energy.cost / km : 0) : fuelPerKm(p),
    tyres: tyresPerKm(p),
    wear: wearPerKm({ ...p, labourRate: rate }),
  };
  const extras = (p.tolls || 0) + (p.ferries || 0) + (p.parking || 0);
  const trip = {
    fuel: electric ? energy.cost : perKm.fuel * km,
    tyres: perKm.tyres * km,
    wear: perKm.wear * km,
    extras,
  };
  const marginal = trip.fuel + trip.tyres + trip.wear + trip.extras;
  const ownPerKm = ownershipPerKm(p);
  const ownership = ownPerKm * km;
  const people = Math.max(1, Math.round(p.passengers || 1));
  return {
    km,
    labourRate: rate,
    perKm: { ...perKm, marginal: perKm.fuel + perKm.tyres + perKm.wear, ownership: ownPerKm },
    trip,
    marginal,
    ownership,
    total: marginal + ownership,
    people,
    perPerson: { marginal: marginal / people, total: (marginal + ownership) / people },
    fuelOnly: trip.fuel,
    energy,
  };
}

/**
 * Low-high range from the inputs that are estimates (D-012).
 * `bounds` maps an input name to [low, high]. Every corner of the box is evaluated (2^n, n is small),
 * so the range is exact even where inputs interact (e.g. parts x labour), and works whichever
 * direction an input pushes the cost (a longer tyre life lowers it).
 */
export function range(p, bounds) {
  const keys = Object.keys(bounds);
  let lo = { marginal: Infinity, total: Infinity };
  let hi = { marginal: -Infinity, total: -Infinity };
  for (let mask = 0; mask < 1 << keys.length; mask++) {
    const q = { ...p };
    keys.forEach((k, i) => { q[k] = bounds[k][(mask >> i) & 1]; });
    const r = compute(q);
    lo = { marginal: Math.min(lo.marginal, r.marginal), total: Math.min(lo.total, r.total) };
    hi = { marginal: Math.max(hi.marginal, r.marginal), total: Math.max(hi.total, r.total) };
  }
  return { low: lo, high: hi };
}

/**
 * Bounds that follow the user's value: a default with documented low/high keeps the same
 * relative spread when the user moves it (low/default and high/default).
 */
export function relativeBounds(value, def) {
  if (def.low === undefined || def.high === undefined) return null;
  if (def.value === 0) return [def.low, def.high];
  return [value * (def.low / def.value), value * (def.high / def.value)];
}
