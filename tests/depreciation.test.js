// A car's yearly loss in value (D-163, D-164): src/model/depreciation.js on the published curves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { yearlyLoss, depreciationNode, listPriceOf, makeFileFor } from '../src/model/depreciation.js';
import { carFromVersion, blankCar } from '../src/model/car.js';
import { carFromPlate, encodePc, decodePc } from '../src/model/plate.js';
import { PARAM, PARAMS, defaultsFrom } from '../src/model/defaults.js';
import { compute, ownershipPerYear } from '../src/model/cost.js';

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const curves = json('data/depreciation.json');
const classes = json('data/archetypes/classes.json');
const index = json('data/catalogue/index.json');
const ref = json('data/cars/passat_b6_bkc.json');
const no = json('data/countries/no.json');
const gap = json('data/catalogue/gap.json');
const arch = { classes, chassis: json('data/archetypes/chassis.json'), powertrain: json('data/archetypes/powertrain.json') };
const dep = { curves, classes, thisYear: 2026 };
const loss = (car, thisYear = 2026) => yearlyLoss({ powertrain: 'ice', fuel: 'petrol', kg: 1300, eur: 30000, year: 2020, ...car }, curves, classes, thisYear);

test('a priced car: value × the loss at its age, inside its range', () => {
  const g = curves.groups.petrol;
  const r = loss({});
  assert.equal(r.basis, 'price');
  assert.equal(r.value, Math.round((30000 * g.nokPerEur[6] * (1 / g.keep[6] - 1)) / 100) * 100);
  assert.ok(r.low < r.value && r.value < r.high);
});

test('the value never rises with age; every group, priced or not, gives a figure from new to 40 years', () => {
  for (const [powertrain, fuel] of [['ice', 'petrol'], ['ice', 'diesel'], ['hev', 'petrol'], ['phev', 'petrol'], ['bev', null]]) {
    for (const eur of [30000, null]) {
      for (const kg of [900, 1300, 1600, 2200, null]) {
        let prev = Infinity;
        for (let year = 2026; year >= 1986; year--) {
          const r = loss({ powertrain, fuel, eur, kg, year });
          assert.ok(r.now <= prev, `${powertrain} ${fuel} ${eur} ${kg} ${year}`);
          assert.ok(r.value >= 0 && r.low <= r.value && r.value <= r.high, `${year}: ${JSON.stringify(r)}`);
          prev = r.now;
        }
      }
    }
  }
});

test('the first year costs more than the second; an old car loses little; a year ahead counts as new', () => {
  assert.ok(loss({ year: 2026 }).value > loss({ year: 2025 }).value);
  assert.ok(loss({ year: 2000 }).value < 3000);
  assert.deepEqual(loss({ year: 2027 }), loss({ year: 2026 }));
});

test('no list price: the size class decides, tagged typical; no year or no curves: nothing', () => {
  const small = loss({ eur: null, kg: 1000 });
  assert.equal(small.basis, 'typical');
  assert.ok(loss({ eur: null, kg: 2000 }).value > small.value);
  assert.equal(loss({ year: null }), null);
  assert.equal(yearlyLoss({ powertrain: 'bev', year: 2020 }, null, classes, 2026), null);
  assert.equal(depreciationNode({ powertrain: 'bev', year: 2020 }, null), null);
});

test('a picked car carries the estimate; the trip cost is the same with and without it (D-008)', () => {
  const v = { pt: 'ice', fuel: 'petrol', L100: 5, L100Basis: 'wltp', n: 10, kg: 1300, eur: 30000 };
  const meta = { make: 'X', model: 'Y', year: 2020, id: 'z' };
  const [plain, est] = [carFromVersion(v, meta, ref, gap, arch), carFromVersion(v, meta, ref, gap, arch, dep)];
  const node = est.ownership.depreciationPerYear;
  assert.equal(node.source.kind, 'estimate');
  assert.equal(node.value, loss({}).value);
  assert.equal(plain.ownership.depreciationPerYear.value, null, 'never the reference car\'s');
  assert.equal(est.ownership.annualKm.value, null, 'km per year still starts empty (D-137)');
  const trip = (c) => compute({ ...defaultsFrom(c, no), km: 500 }).trip;
  assert.deepEqual(trip(est), trip(plain));
  assert.equal(ownershipPerYear({ ...defaultsFrom(est, no), insurancePerYear: 0, otherPerYear: 0 }), node.value);
  assert.equal(blankCar(ref).ownership.depreciationPerYear.value, null, 'a first visit stays empty (D-135)');
});

test('the slider reaches the dearest estimates', () => {
  assert.ok(PARAMS.includes(PARAM.depreciationPerYear));
  assert.ok(loss({ eur: 130000, year: 2026 }).value < PARAM.depreciationPerYear.max);
});

test('make files by register name', () => {
  assert.equal(makeFileFor('TESLA MOTORS', index), 'tesla.json');
  assert.equal(makeFileFor('SKODA', index), 'skoda.json');
  assert.equal(makeFileFor('MERCEDES-BENZ', index), 'mercedes-benz.json');
  assert.equal(makeFileFor('FOO', index), null);
  assert.equal(makeFileFor(null, index), null);
});

test('list price of a looked-up car: by model name, else by the same drivetrain and mass', () => {
  const make = { columns: ['v', 'pt', 'fuel', 'kW', 'cc', 'n', 'kg', 'eur'], models: {
    golf: { name: 'Golf', years: { 2020: [['a', 'ice', 'petrol', 110, 1498, 50, 1250, 30000], ['b', 'ice', 'petrol', 180, 1984, 9, 1350, 45000]] } },
    'golf-plus': { name: 'Golf Plus', years: { 2020: [['c', 'ice', 'petrol', 110, 1498, 900, 1260, 24000]] } },
    'id-3': { name: 'ID.3', years: { 2021: [['d', 'bev', null, 150, null, 40, 1700, 38000], ['e', 'bev', null, 150, null, 10, 1850, 46000]] } },
  } };
  const p = (car) => listPriceOf({ powertrain: 'ice', fuel: 'petrol', kW: 110, cc: 1498, kg: 1255, year: 2020, model: 'GOLF', ...car }, make);
  assert.equal(p({}), 30000);
  assert.equal(p({ model: '1K' }), 24000, 'a type name: the same engine and mass in the make');
  assert.equal(p({ year: 2021 }), 30000, 'the year beside it');
  assert.equal(p({ year: 2015 }), null);
  assert.equal(p({ fuel: 'diesel' }), null);
  assert.equal(p({ model: 'X', kg: null }), null, 'neither name nor mass: no guess');
  const ev = { powertrain: 'bev', fuel: null, kW: null, cc: null, year: 2021, model: 'ID.3 PRO' };
  assert.equal(p({ ...ev, kg: 1690 }), 38000);
  assert.equal(p({ ...ev, kg: 1840 }), 46000, 'the bigger battery');
  assert.equal(listPriceOf({ model: 'GOLF', year: 2020 }, null), null);
});

test('a looked-up car and its shared link give the same estimate (D-102)', () => {
  for (const f of ['passat-bkc', 'bev-nedc', 'bev-wltp', 'hev', 'phev']) {
    const trim = json(`tests/fixtures/plate/${f}.json`);
    const file = makeFileFor(trim.make, index);
    const d = { ...dep, makeData: file && json(`data/catalogue/makes/${file}`) };
    const [a, b] = [carFromPlate(trim, ref, gap, arch, d), carFromPlate(decodePc(encodePc(trim)), ref, gap, arch, d)]
      .map((c) => c.ownership.depreciationPerYear);
    assert.equal(a.source.kind, 'estimate', f);
    assert.equal(a.value, b.value, f);
  }
});
