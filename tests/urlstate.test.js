// Links: inputs ⇄ query string, incl. pre-D-067 links that carried `season=winter`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PARAMS, defaultNodes, paramsFor, powertrainOf, defaultsFrom, seasonNodes } from '../src/model/defaults.js';
import { POWERTRAINS } from '../src/model/energy.js';
import { compute } from '../src/model/cost.js';
import { valuesFromQuery, writeValues, changedKeys, pickFromQuery, writePick, carOfQuery, NO_CAR } from '../src/ui/urlstate.js';
import { blankCar } from '../src/model/car.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const car = read('data/cars/passat_b6_bkc.json');
const country = read('data/countries/no.json');
const nodes = defaultNodes(car, country);
const q = (s) => new URLSearchParams(s);

test('no parameters: every input at its default, nothing written back', () => {
  const v = valuesFromQuery(q(''), PARAMS, nodes, car);
  for (const p of PARAMS) assert.equal(v[p.key], nodes[p.key].value, p.key);
  assert.equal(writeValues(q(''), PARAMS, nodes, v).toString(), '');
  assert.deepEqual(changedKeys(PARAMS, nodes, v), []);
});

test('an old season=winter link opens at the car\'s winter consumption and is rewritten without season', () => {
  const v = valuesFromQuery(q('season=winter&distanceKm=320'), PARAMS, nodes, car);
  assert.equal(v.consumptionL100, car.context.consumptionWinter.value);
  assert.equal(v.distanceKm, 320);
  const out = writeValues(q(''), PARAMS, nodes, v);
  assert.equal(out.get('consumptionL100'), String(car.context.consumptionWinter.value));
  assert.equal(out.has('season'), false);
  assert.deepEqual(changedKeys(PARAMS, nodes, v), ['distanceKm', 'consumptionL100']);
});

test('a link that sets consumption itself wins over season=winter; season=summer is ignored', () => {
  assert.equal(valuesFromQuery(q('season=winter&consumptionL100=7.2'), PARAMS, nodes, car).consumptionL100, 7.2);
  assert.equal(valuesFromQuery(q('season=summer'), PARAMS, nodes, car).consumptionL100, nodes.consumptionL100.value);
});

test('bools, bad numbers and empty values', () => {
  const v = valuesFromQuery(q('diy=1&roundTrip=0&tolls=abc&parking=-5&ferries='), PARAMS, nodes, car);
  assert.equal(v.diy, true);
  assert.equal(v.roundTrip, false);
  assert.equal(v.tolls, nodes.tolls.value);
  assert.equal(v.parking, nodes.parking.value);
  assert.equal(v.ferries, nodes.ferries.value);
  assert.equal(writeValues(q(''), PARAMS, nodes, v).get('diy'), '1');
});

/* ---------------- powertrains (EV_PLAN V1) ---------------- */

const node = (value) => ({ value, source: { kind: 'assumption', text: 'test car' }, low: value, high: value });
// A made-up car in the V1 car shape (no catalogue yet): BEV and PHEV share the electric block.
const electric = { kwh100: { summer: node(18), winter: node(23) }, batteryKwh: node(60) };
const bevCar = { ...car, id: 'test-bev', powertrain: 'bev', fuel: null, consumption: null, electric };
const phevCar = { ...car, id: 'test-phev', powertrain: 'phev', fuel: 'petrol', consumption: node(6.5), electric };

test('every input names the powertrains that use it; energy inputs stay out of petrol/diesel', () => {
  for (const p of PARAMS) {
    assert.ok(p.powertrains.length && p.powertrains.every((x) => POWERTRAINS.includes(x)), p.key);
  }
  const ice = paramsFor('ice').map((p) => p.key);
  assert.deepEqual(paramsFor('hev').map((p) => p.key), ice);
  for (const k of ['season', 'kwh100', 'elHome', 'elFast', 'plugIn', 'destCharge']) assert.ok(!ice.includes(k), k);
  const bevKeys = paramsFor('bev').map((p) => p.key);
  for (const k of ['consumptionL100', 'fuelPrice', 'plugIn', 'phevShare']) assert.ok(!bevKeys.includes(k), k);
  const phevKeys = paramsFor('phev').map((p) => p.key);
  for (const k of ['consumptionL100', 'fuelPrice', 'kwh100', 'elHome', 'plugIn', 'phevShare']) assert.ok(phevKeys.includes(k), k);
  assert.equal(powertrainOf(car), 'ice');
});

test('reference car: every new input is a null node, nothing in a link, result unchanged', () => {
  for (const k of ['season', 'kwh100', 'batteryKwh', 'elHome', 'elFast', 'plugIn', 'phevShare', 'destCharge']) {
    assert.equal(nodes[k].value, null, k);
    assert.equal(nodes[k].source.kind, 'missing', k);
  }
});

test('BEV defaults: the season comes from the trip date (or is given) and picks the consumption', () => {
  const summer = defaultNodes(bevCar, country, { date: '2026-07-01' });
  assert.equal(summer.season.value, 'summer');
  assert.equal(summer.kwh100.value, 18);
  const winter = defaultNodes(bevCar, country, { date: '2026-12-01' });
  assert.equal(winter.season.value, 'winter');
  assert.equal(winter.kwh100.value, 23);
  assert.equal(defaultNodes(bevCar, country, { date: '2026-12-01', season: 'summer' }).kwh100.value, 18);
  assert.equal(summer.batteryKwh.value, 60);
  assert.equal(summer.consumptionL100.value, null); // no fuel for a BEV, and no crash on fuel: null
  assert.equal(summer.fuelPrice.value, null);
  assert.equal(summer.elHome.source.kind, 'official'); // V2: SSB 09387
  assert.equal(summer.elFast.source.kind, 'estimate');
  const r = compute({ ...defaultsFrom(bevCar, country, { date: '2026-07-01' }), powertrain: 'bev', distanceKm: 100 });
  assert.ok(Number.isFinite(r.marginal));
  assert.ok(Math.abs(r.trip.fuel - 18 * 1.23) < 1e-9, `${r.trip.fuel}`); // 18 kWh, all at home
});

test('BEV and PHEV trips with the real Norwegian defaults (V2)', () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
  const e = country.energy;
  // BEV, 500 km in summer: 60 kWh × (1.00 − 0.15) = 51 kWh at home = 283.3 km; 216.7 km × 0.18 = 39 kWh fast.
  const bev = compute({ ...defaultsFrom(bevCar, country, { date: '2026-07-01' }), powertrain: 'bev', distanceKm: 500 });
  close(bev.energy.homeKwh, 51);
  close(bev.energy.fastKwh, 39);
  close(bev.trip.fuel, 51 * e.electricityPrice.home.value + 39 * e.electricityPrice.fast.value); // 306.09
  // PHEV 'sometimes', 300 km in summer: 55 % of 60 kWh = 33 kWh = 183.3 km electric, the rest on petrol.
  const phev = compute({ ...defaultsFrom(phevCar, country, { date: '2026-07-01' }), powertrain: 'phev', distanceKm: 300 });
  close(phev.energy.electricKm, 33 / 0.18);
  close(phev.trip.fuel, 33 * 1.23 + (300 - 33 / 0.18) * 0.065 * country.fuelPrice.petrol95.value);
});

test('choice inputs in links: short codes in and out; unknown codes keep the default', () => {
  const pn = defaultNodes(phevCar, country, { date: '2026-07-01' });
  assert.equal(pn.plugIn.value, 'sometimes');
  assert.equal(pn.fuelPrice.value, country.fuelPrice.petrol95.value);
  const v = valuesFromQuery(q('season=w&plugIn=rarely&destCharge=1&kwh100=21.5'), PARAMS, pn, phevCar);
  assert.equal(v.season, 'winter');
  assert.equal(v.plugIn, 'rarely');
  assert.equal(v.destCharge, true);
  assert.equal(v.kwh100, 21.5);
  const out = writeValues(q(''), PARAMS, pn, v);
  assert.equal(out.toString(), 'season=w&kwh100=21.5&destCharge=1&plugIn=rarely');
  for (const bad of ['season=winter', 'season=x', 'plugIn=never']) {
    const b = valuesFromQuery(q(bad), PARAMS, pn, phevCar);
    assert.equal(b.season, 'summer', bad);
    assert.equal(b.plugIn, 'sometimes', bad);
    assert.equal(writeValues(q(''), PARAMS, pn, b).toString(), '', bad);
  }
  assert.equal(valuesFromQuery(q('season=s'), PARAMS, defaultNodes(bevCar, country, { date: '2026-12-01' }), bevCar).season, 'summer');
});

test('picked car links: car + yr + v; old car + yr links (picker=1) open with the version to choose', () => {
  assert.equal(pickFromQuery(q('lang=en')), null);
  assert.deepEqual(pickFromQuery(q('picker=1&car=toyota-corolla&yr=2019')), { id: 'toyota-corolla', year: 2019, v: null });
  assert.deepEqual(pickFromQuery(q('car=tesla-model-3&yr=2023&v=bev-saloon')), { id: 'tesla-model-3', year: 2023, v: 'bev-saloon' });
  assert.deepEqual(pickFromQuery(q('car=x&yr=abc')), { id: 'x', year: null, v: null });
  const back = (p) => writePick(new URLSearchParams(), p).toString();
  assert.equal(back({ id: 'tesla-model-3', year: 2023, v: 'bev-saloon' }), 'car=tesla-model-3&yr=2023&v=bev-saloon');
  assert.equal(back({ id: 'toyota-corolla', year: null, v: 'x' }), 'car=toyota-corolla', 'no version without a year');
  assert.equal(back(null), '');
});

test('a chosen season moves the electricity use, not the season default (D-105, D-106)', () => {
  const ctx = { date: '2026-12-01' };
  const n = seasonNodes(bevCar, country, 'summer', ctx);
  assert.equal(n.season.value, 'winter', 'the date default stays, so the link writes season=s');
  assert.equal(n.kwh100.value, 18);
  assert.equal(seasonNodes(bevCar, country, 'winter', ctx).kwh100.value, 23);
  assert.equal(seasonNodes(bevCar, country, null, ctx).kwh100.value, 23);
  assert.deepEqual(seasonNodes(car, country, 'summer'), defaultNodes(car, country), 'petrol/diesel: unchanged');
  const vals = { ...defaultsFrom(bevCar, country, ctx), season: 'summer', kwh100: 18 };
  assert.equal(writeValues(new URLSearchParams(), PARAMS, n, vals).toString(), 'season=s');
});

test('which car a link opens with (D-135): old links without a car keep the reference car', () => {
  const of = (s) => carOfQuery(new URLSearchParams(s));
  assert.equal(of(''), 'none', 'a first visit: no car');
  assert.equal(of(`lang=nb&car=${NO_CAR}&distanceKm=300`), 'none', 'a link written with no car');
  assert.equal(of('lang=nb'), 'reference', 'every link before D-135 carries lang');
  assert.equal(of('lang=en&distanceKm=300&from=a&to=b'), 'reference');
  assert.equal(of('lang=en&car=volkswagen-golf&yr=2015'), 'pick');
  assert.equal(of('lang=en&pc=abc&car=x'), 'plate', 'a plate link wins');
  assert.equal(of('cur=EUR'), 'none', 'no lang: not a shared link');
});

test('no car yet (D-135): car figures empty, general ones kept, nothing in a link, no invented cost', () => {
  const blank = blankCar(car);
  const nodes = defaultNodes(blank, country);
  for (const k of ['consumptionL100', 'tyreSetPrice', 'tyreSetLifeKm', 'wearPartsPerKm', 'wearLabourHoursPer1000Km', 'insurancePerYear', 'depreciationPerYear', 'otherPerYear', 'annualKm']) {
    assert.equal(nodes[k].value, null, k);
    assert.equal(nodes[k].source.kind, 'missing', k);
  }
  assert.equal(nodes.fuelPrice.value, country.fuelPrice.petrol95.value, 'the country fuel price stays');
  assert.equal(nodes.workshopRate.value, country.labourRate.workshop.value);
  assert.equal(nodes.distanceKm.value, 500);
  const values = valuesFromQuery(new URLSearchParams(''), PARAMS, nodes, blank);
  assert.equal([...writeValues(new URLSearchParams(), PARAMS, nodes, values).keys()].length, 0);
  const r = compute({ ...values, powertrain: 'ice' });
  assert.equal(r.marginal, 0, 'nothing is counted that the user has not entered');
  // The user enters a consumption: only fuel is counted; it round-trips through a link.
  values.consumptionL100 = 7;
  const q = writeValues(new URLSearchParams(), PARAMS, nodes, values);
  assert.equal(q.get('consumptionL100'), '7');
  assert.equal(valuesFromQuery(q, PARAMS, nodes, blank).consumptionL100, 7);
  const r2 = compute({ ...values, powertrain: 'ice' });
  assert.ok(Math.abs(r2.marginal - 500 * 0.07 * country.fuelPrice.petrol95.value) < 1e-9);
  assert.deepEqual(changedKeys(PARAMS, nodes, values), ['consumptionL100']);
});
