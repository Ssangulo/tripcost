// One receipt for every output (Tursum T5). Pure: no DOM, no strings. The hero, the receipt list,
// the mini bar, the route cards, the share text and the PNG card all read their figures from here,
// so they cannot disagree. Formulas: docs/METHODS.md "The receipt".

import { compute } from './cost.js';

/** The amounts a receipt can lead with (D-008, D-139). Ownership is never one of them: it sits beside. */
export const BASES = ['expenses', 'withWear'];

/** The components each basis counts, in the receipt's order (fixed colour slots). */
export const COMPONENTS_OF = { expenses: ['fuel', 'extras'], withWear: ['fuel', 'tyres', 'wear', 'extras'] };

/**
 * p: compute() inputs. ctx (all optional):
 * - unknown: { tolls, ferries, abroad, back }: items the route could not price (left out of the sums,
 *   never counted as 0, D-033, D-053, D-098); tolls/ferries are counts, abroad a flag; back: a return
 *   trip has no way back yet, so its tolls and ferries are missing: 'failed' or 'pending' (T6, A10);
 * - overrides: the route fields the user typed over (D-054); a typed tolls/ferries/distance figure
 *   replaces the route's, so the route's unknown items and sea km no longer apply to it;
 * - sailedKm: the trip's km by ferry, both legs (display only, D-145);
 * - energyMissing: what a missing official figure leaves out (D-115, D-134): 'electric' (a BEV's
 *   electricity) or 'other' (a plug-in's battery); false/absent when the energy is all counted;
 * - basis: 'withWear' (default, D-008) or 'expenses' (energy + tolls + ferries + parking, D-139); the
 *   switch shows for every trip, solo too (D-156). Which side a trip starts on is the app's choice.
 *
 * Returns { model (compute() as is), km, sailedKm, people, basis, parts, extras, totals, total,
 * components, perPerson, perKmDriven, runningPerKm, energyRatio, missing, complete }.
 * - total = totals[basis]; perPerson[b] = totals[b] / people; components = COMPONENTS_OF[basis].
 * - perKmDriven = total ÷ driven km (the all-in rate, A4), null without a distance.
 * - runningPerKm = energy, tyres and wear per km (no fees in it).
 * - energyRatio = total ÷ energy cost, null when the energy is 0 or missing (A5), or on expenses only:
 *   the ratio says what the trip costs beyond the pump, which expenses leave out (D-157).
 */
export function receipt(p, ctx = {}) {
  const r = compute(p);
  const own = new Set(ctx.overrides ?? []);
  const u = ctx.unknown ?? {};
  const missing = {
    tolls: own.has('tolls') ? 0 : Math.max(0, u.tolls || 0),
    ferries: own.has('ferries') ? 0 : Math.max(0, u.ferries || 0),
    abroad: !own.has('tolls') && !!u.abroad,
    // Typing over both fees replaces what the way back would have added (D-054).
    back: u.back && !(own.has('tolls') && own.has('ferries')) ? (u.back === 'pending' ? 'pending' : 'failed') : false,
    energy: ctx.energyMissing ? (ctx.energyMissing === 'other' ? 'other' : 'electric') : false,
  };
  const complete = missing.tolls === 0 && missing.ferries === 0 && !missing.abroad && !missing.back && !missing.energy;
  const basis = BASES.includes(ctx.basis) ? ctx.basis : 'withWear';
  const totals = {
    expenses: r.trip.fuel + r.trip.extras,
    withWear: r.marginal,
    ownership: r.ownership,
    withOwnership: r.total,
  };
  const total = totals[basis];
  const per = (x) => x / r.people;
  return {
    model: r,
    km: r.km,
    sailedKm: own.has('distanceKm') ? 0 : Math.max(0, ctx.sailedKm || 0),
    people: r.people,
    basis,
    components: COMPONENTS_OF[basis],
    parts: { ...r.trip },
    extras: { tolls: p.tolls || 0, ferries: p.ferries || 0, parking: p.parking || 0 },
    totals,
    total,
    perPerson: { expenses: per(totals.expenses), withWear: per(totals.withWear), withOwnership: per(totals.withOwnership) },
    perKmDriven: r.km > 0 ? total / r.km : null,
    runningPerKm: r.perKm.marginal,
    energyRatio: basis === 'withWear' && r.trip.fuel > 0 && !missing.energy ? total / r.trip.fuel : null,
    missing,
    complete,
  };
}
