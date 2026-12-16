// Trip energy by powertrain (EV_PLAN V1; formulas in docs/METHODS.md "Energy by powertrain").
// Pure functions only: no DOM, no fetch. Money in the country's currency, distances in km.
//
// Powertrains: 'ice' (petrol/diesel) and 'hev' (self-charging hybrid: its official figure already
// includes the hybrid system) burn fuel only; 'bev' runs on electricity only, home-charged battery
// first, then fast charging (D-107); 'phev' runs on its battery as far as the departure charge
// reaches (D-110), then on fuel at its empty-battery consumption.

import { easterSunday, addDays, osloParts } from './route/calendar.js';

export const POWERTRAINS = ['ice', 'hev', 'phev', 'bev'];

/** null or a non-finite number counts as 0 (a `missing` input, D-079; METHODS "Source kinds"). */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

/**
 * Season of a day (D-105, D-106): 'winter' inside the legal studded-tyre season used for A-28
 * (1 November to the first Sunday after Easter Monday = Easter Sunday + 7, both inclusive),
 * otherwise 'summer'. Takes 'YYYY-MM-DD' (a calendar day) or a Date / timestamp (read as
 * Europe/Oslo clock time). Nordland, Troms and Finnmark have a longer season; not modelled (A-28).
 */
export function seasonOf(day) {
  const ymd = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}/.test(day) ? day.slice(0, 10) : osloParts(day).ymd;
  const year = +ymd.slice(0, 4);
  if (ymd.slice(5) >= '11-01') return 'winter';
  return ymd <= addDays(easterSunday(year), 7) ? 'winter' : 'summer';
}

/** PHEV battery charge at departure, 0–1 (D-110): daily = full, rarely = empty, sometimes = share. */
export function departureCharge({ plugIn = 'sometimes', phevShare } = {}) {
  if (plugIn === 'daily') return 1;
  if (plugIn === 'rarely') return 0;
  return Math.min(1, Math.max(0, num(phevShare)));
}

/**
 * Km the battery covers between two charge levels: usable energy × share ÷ consumption.
 * batteryKwh = energy from the mains for one full usable charge (D-115); share in 0–1.
 */
export function electricKm({ batteryKwh, kwh100, share }) {
  const k = num(kwh100);
  return k > 0 ? (num(batteryKwh) * Math.max(0, num(share)) / k) * 100 : 0;
}

/**
 * The legs of a trip, in km. One-way: [km]. Round trip: the route's [out, back] (`legKm`, V7) when
 * they add up to `km` (±0.05 km), else two equal halves (a typed distance, or no route).
 */
export function legsOf(km, roundTrip, legKm) {
  if (!roundTrip) return [km];
  if (Array.isArray(legKm) && legKm.length === 2 && legKm.every((x) => typeof x === 'number' && x >= 0)
    && Math.abs(legKm[0] + legKm[1] - km) <= 0.05) return [...legKm];
  return [km / 2, km / 2];
}

/**
 * Km driven on the battery charged before leaving. Round trip without charging at the
 * destination: one battery for both legs; with it (`destCharge`), each leg starts again on its
 * own battery (D-107, D-131).
 */
function batteryKm(km, legs, budgetKm, destCharge) {
  if (destCharge && legs.length > 1) return legs.reduce((s, leg) => s + Math.min(leg, budgetKm), 0);
  return Math.min(km, budgetKm);
}

/**
 * Energy and its cost for `km` driven (already doubled for a round trip). `p.legKm` (optional):
 * a route's [out, back] km, so each leg of a round trip spends its own battery (legsOf).
 * Returns { fuelL, fuelCost, electricKm, homeKwh, homeCost, fastKwh, fastCost, cost }.
 * ICE/HEV: fuel only, `cost` computed exactly as fuelPerKm × km (the reference result to the øre).
 */
export function tripEnergy(p, km) {
  const pt = p.powertrain ?? 'ice';
  const legs = legsOf(km, p.roundTrip, p.legKm);
  const fuelPerKm = (num(p.consumptionL100) / 100) * num(p.fuelPrice);
  const out = { fuelL: 0, fuelCost: 0, electricKm: 0, homeKwh: 0, homeCost: 0, fastKwh: 0, fastCost: 0, cost: 0 };
  if (pt === 'bev') {
    const kwhPerKm = num(p.kwh100) / 100;
    const budget = electricKm({ batteryKwh: p.batteryKwh, kwh100: p.kwh100, share: num(p.chargeStart) - num(p.chargeReserve) });
    const homeKm = batteryKm(km, legs, budget, p.destCharge);
    out.electricKm = km;
    out.homeKwh = homeKm * kwhPerKm;
    out.fastKwh = (km - homeKm) * kwhPerKm;
  } else if (pt === 'phev') {
    const budget = electricKm({ batteryKwh: p.batteryKwh, kwh100: p.kwh100, share: departureCharge(p) });
    out.electricKm = batteryKm(km, legs, budget, p.destCharge);
    out.homeKwh = out.electricKm * (num(p.kwh100) / 100);
    out.fuelL = (km - out.electricKm) * (num(p.consumptionL100) / 100);
    out.fuelCost = (km - out.electricKm) * fuelPerKm;
  } else {
    out.fuelL = km * (num(p.consumptionL100) / 100);
    out.fuelCost = fuelPerKm * km;
  }
  out.homeCost = out.homeKwh * num(p.elHome);
  out.fastCost = out.fastKwh * num(p.elFast);
  out.cost = out.fuelCost + out.homeCost + out.fastCost;
  return out;
}
