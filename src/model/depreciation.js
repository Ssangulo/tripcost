// What a car loses in value per year (D-163, D-164, METHODS.md). Pure: no DOM, no fetch.
//
// value now     = Dutch list price as new × nokPerEur[group][age]     (A-57)
//                 no list price: the typical value of its group and kerb-mass band at that age
// loss this year = value now × (1 / keep[group][age] − 1)             (A-58)
//
// Age = this year − the year first registered. keep[a] is the share of the value left over the year that
// ends at age a, so a car from this year loses the step down from its new price, and a car from last
// year the step after that. `curves` = data/depreciation.json, `classes` = data/archetypes/classes.json.

import { groupOf, bandOf } from './archetype.js';

const at = (xs, a) => xs[Math.min(a, xs.length - 1)];

/** A curve's figure at an age; past its end, the last figure carried on down the loss curve. */
function valueAt(xs, keep, age) {
  let v = at(xs, age);
  for (let a = xs.length; a <= age; a += 1) v *= at(keep, a);
  return v;
}

const round100 = (x) => Math.round(x / 100) * 100;

/**
 * `car` = { powertrain, fuel, kg, year, eur } → { value, now, low, high, basis: 'price' | 'typical' }
 * in NOK (value = the loss per year, now = the car's value), or null without a year.
 * low/high: the spread of single cars around the estimate and the spread between years, combined.
 */
export function yearlyLoss(car, curves, classes, thisYear) {
  if (!curves || !(car.year > 1900)) return null;
  const group = groupOf(car.powertrain, car.fuel);
  const g = curves.groups[group];
  const age = Math.max(0, thisYear - car.year);
  const priced = car.eur > 0;
  const band = bandOf(car.kg, classes) ?? classes.fallbackBand[group];
  const now = priced ? car.eur * valueAt(g.nokPerEur, g.keep, age) : valueAt(curves.typical[group][band], g.keep, age);
  const loss = (keep) => 1 / at(keep, age) - 1;
  const mid = loss(g.keep);
  const err = priced ? g.valueError : curves.typicalError[group];
  const spread = (other) => Math.exp(Math.sign(other - mid) * Math.hypot(err, Math.log(other / mid)));
  return {
    value: round100(now * mid),
    now: Math.round(now / 1000) * 1000,
    low: round100(now * mid * spread(loss(g.keepHigh))),
    high: round100(now * mid * spread(loss(g.keepLow))),
    basis: priced ? 'price' : 'typical',
  };
}

/** The data node for a car's depreciationPerYear, or null when nothing can be estimated. */
export function depreciationNode(car, dep) {
  const r = dep && yearlyLoss(car, dep.curves, dep.classes, dep.thisYear);
  if (!r) return null;
  const { ref, date } = dep.curves.source.value;
  return {
    value: r.value, low: r.low, high: r.high, unit: 'NOK/yr',
    source: {
      kind: 'estimate', ref, date,
      text: `[A-57] [A-58] ${r.basis === 'price' ? `Dutch list price ${car.eur} EUR` : 'Typical value of its group and mass band'}, worth about ${r.now} NOK now, × the loss at its age. Fix: docs/ASSUMPTIONS.md.`,
      note: { key: `depreciation.${r.basis}` },
    },
  };
}

const words = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The catalogue's make file for a register make: "TESLA MOTORS" → "Tesla", "SKODA" → "Škoda"; null if none. */
export function makeFileFor(make, index) {
  const m = words(make);
  if (!m) return null;
  const [iMake, iFile] = ['make', 'makeFile'].map((c) => index.columns.indexOf(c));
  let best = null;
  for (const r of index.rows) {
    const x = words(r[iMake]);
    if ((m === x || m.startsWith(`${x} `)) && (!best || x.length > best.x.length)) best = { x, file: r[iFile] };
  }
  return best?.file ?? null;
}

/**
 * The Dutch list price of a looked-up car, from its make's catalogue file: the registered-cars-weighted
 * median of the versions with the same powertrain and fuel and nearly the same power, engine and mass,
 * in its year (or the year beside it). Versions of the named model come first; when the register's model
 * name is a type ("320D", "C 220 D"), the same drivetrain and mass in the same make decide. null = no match.
 */
export function listPriceOf(car, makeData) {
  if (!makeData || !(car.year > 1900)) return null;
  const col = Object.fromEntries(makeData.columns.map((c, i) => [c, i]));
  const name = ` ${words(car.model)} `;
  const bev = car.powertrain === 'bev';
  const close = (a, b, d) => !a || !b || Math.abs(a - b) <= d;
  for (const year of [car.year, car.year - 1, car.year + 1]) {
    const hits = [];
    for (const m of Object.values(makeData.models)) {
      const named = name.includes(` ${words(m.name)} `);
      for (const r of m.years[year] ?? []) {
        const v = (c) => r[col[c]];
        if (!v('eur') || v('pt') !== car.powertrain || (!bev && v('fuel') !== car.fuel)) continue;
        if (!close(v('kg'), car.kg, named ? 150 : 60) || !close(v('cc'), car.cc, 15)) continue;
        if (!bev && !close(v('kW'), car.kW, 2)) continue;
        // Without the model's name, power and mass must both be known: they carry the match.
        if (!named && (!car.kg || !car.kW || !v('kW') || Math.abs(v('kW') - car.kW) > 2)) continue;
        hits.push({ named, eur: v('eur'), n: v('n'), off: car.kg && v('kg') ? Math.abs(v('kg') - car.kg) : 0 });
      }
    }
    let c = hits.some((x) => x.named) ? hits.filter((x) => x.named) : hits;
    if (!c.length) continue;
    // Battery sizes differ mostly in mass: keep the nearest.
    if (bev) { const near = Math.min(...c.map((x) => x.off)); c = c.filter((x) => x.off <= near + 60); }
    c.sort((a, b) => a.eur - b.eur);
    let left = c.reduce((s, x) => s + x.n, 0) / 2;
    for (const x of c) { left -= x.n; if (left <= 0) return x.eur; }
  }
  return null;
}
