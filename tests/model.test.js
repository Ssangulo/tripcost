import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  fuelPerKm, tyresPerKm, wearPerKm, ownershipPerKm, compute, range, relativeBounds,
} from '../src/model/cost.js';
import { defaultsFrom, serviceInputs } from '../src/model/defaults.js';
import { carFiles } from '../scripts/sources.mjs';
import { FROZEN_COUNTRY } from './helpers/frozen-prices.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const car = read('data/cars/passat_b6_bkc.json');
const country = read('data/countries/no.json');
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('fuel: 300 km x 6.0 L/100 km x 22 NOK/L = 396 NOK', () => {
  close(fuelPerKm({ consumptionL100: 6.0, fuelPrice: 22 }) * 300, 396);
});

test('tyres: 6000 NOK / 40000 km = 0.15 NOK/km; zero life gives 0, not Infinity', () => {
  close(tyresPerKm({ tyreSetPrice: 6000, tyreSetLifeKm: 40000 }), 0.15);
  assert.equal(tyresPerKm({ tyreSetPrice: 6000, tyreSetLifeKm: 0 }), 0);
});

test('wear interim: 0.50 + 0.3 h/1000 km x 1300 = 0.89 NOK/km; DIY at 0 = 0.50', () => {
  close(wearPerKm({ wearPartsPerKm: 0.5, wearLabourHoursPer1000Km: 0.3, labourRate: 1300 }), 0.89);
  close(wearPerKm({ wearPartsPerKm: 0.5, wearLabourHoursPer1000Km: 0.3, labourRate: 0 }), 0.5);
});

test('wear table: (parts + hours x rate) / interval, summed', () => {
  const wearItems = [
    { partsCost: 600, labourHours: 1, intervalKm: 15000 }, // (600 + 1300) / 15000
    { partsCost: 3000, labourHours: 4, intervalKm: 120000 }, // (3000 + 5200) / 120000
  ];
  close(wearPerKm({ wearItems, labourRate: 1300 }), 1900 / 15000 + 8200 / 120000);
});

test('ownership: (8000 + 1000 + 0) / 13500 per km', () => {
  close(ownershipPerKm({ insurancePerYear: 8000, depreciationPerYear: 1000, otherPerYear: 0, annualKm: 13500 }), 9000 / 13500);
});

const base = {
  distanceKm: 100, roundTrip: false, passengers: 1,
  consumptionL100: 6, fuelPrice: 20, tyreSetPrice: 6000, tyreSetLifeKm: 40000,
  wearPartsPerKm: 0.5, wearLabourHoursPer1000Km: 0.3, diy: false, workshopRate: 1300, diyRate: 0,
  tolls: 50, ferries: 0, parking: 10,
  insurancePerYear: 8000, depreciationPerYear: 1000, otherPerYear: 0, annualKm: 13500,
};

test('compute: hand-checked trip of 100 km', () => {
  const r = compute(base);
  close(r.trip.fuel, 120); // 100 x 0.06 x 20
  close(r.trip.tyres, 15); // 100 x 0.15
  close(r.trip.wear, 89); // 100 x 0.89
  close(r.trip.extras, 60);
  close(r.marginal, 284);
  close(r.ownership, 100 * 9000 / 13500);
  close(r.total, 284 + 100 * 9000 / 13500);
});

test('compute: round trip doubles distance costs but not the fixed extras', () => {
  const r = compute({ ...base, roundTrip: true });
  close(r.km, 200);
  close(r.marginal, 2 * (120 + 15 + 89) + 60);
});

test('compute: DIY switch uses the DIY rate; passengers split evenly', () => {
  const r = compute({ ...base, diy: true, diyRate: 200, passengers: 4 });
  close(r.perKm.wear, 0.5 + 0.3 * 200 / 1000);
  close(r.perPerson.marginal, r.marginal / 4);
});

test('range: brackets the point value and follows direction (longer tyre life = cheaper)', () => {
  const r = range(base, { tyreSetLifeKm: [25000, 55000], wearPartsPerKm: [0.25, 1.0] });
  const pt = compute(base);
  assert.ok(r.low.marginal <= pt.marginal && pt.marginal <= r.high.marginal);
  close(r.low.marginal, compute({ ...base, tyreSetLifeKm: 55000, wearPartsPerKm: 0.25 }).marginal);
  close(r.high.marginal, compute({ ...base, tyreSetLifeKm: 25000, wearPartsPerKm: 1.0 }).marginal);
});

test('relativeBounds keeps the documented relative spread', () => {
  assert.deepEqual(relativeBounds(80000, { value: 40000, low: 25000, high: 55000 }), [50000, 110000]);
  assert.equal(relativeBounds(5, { value: 5 }), null);
});

test('data: every number in the car and country files carries a source', () => {
  const walk = (node, path) => {
    if (node && typeof node === 'object' && 'value' in node) {
      assert.ok(node.source?.kind, `${path}: value without source.kind`);
      assert.match(node.source.kind, /^(owner|official|published|estimate|typical|assumption|placeholder|missing)$/, path);
      assert.ok(node.source.text, `${path}: source without text`);
      if (node.source.kind === 'missing') assert.equal(node.value, null, `${path}: missing must have value null`);
      if (['estimate', 'typical', 'assumption', 'placeholder'].includes(node.source.kind)) {
        assert.ok(node.low !== undefined && node.high !== undefined, `${path}: estimate without low/high`);
      }
      return;
    }
    if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
  };
  for (const f of carFiles()) walk(read(f), f);
  walk(country, 'country');
});

test('reference car: the default 500 km trip is unchanged to the øre by the powertrain model (V1)', () => {
  // Golden values from compute() before EV_PLAN V1 (commit d3c7f85), the page's own inputs,
  // at the October 2026 pump price.
  const p = { ...defaultsFrom(car, FROZEN_COUNTRY), ...serviceInputs(car), distanceKm: 500 };
  const one = compute(p);
  assert.equal(one.marginal.toFixed(2), '1189.19');
  assert.equal(one.total.toFixed(2), '1666.68');
  assert.equal(one.trip.fuel.toFixed(2), '831.43');
  const back = compute({ ...p, roundTrip: true });
  assert.equal(back.marginal.toFixed(2), '2378.37');
  assert.equal(back.total.toFixed(2), '3333.37');
  assert.deepEqual(compute({ ...p, powertrain: 'ice' }), one);
});

test('defaults: reference car produces a sane trip (Trondheim-Oslo ~ 500 km)', () => {
  const p = { ...defaultsFrom(car, country), distanceKm: 500 };
  const r = compute(p);
  close(r.trip.fuel, 500 * (car.consumption.value / 100) * country.fuelPrice.diesel.value, 1e-6);
  assert.ok(r.marginal > r.fuelOnly, 'true cost must exceed fuel only');
});
