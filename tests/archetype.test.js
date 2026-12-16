// Archetype mapping (EV_PLAN V5, D-122 to D-124): group × kerb-mass band → wear and tyre table.
// The rule is tested on small synthetic tables; tests/archetype-data.test.js checks the real ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupOf, bandOf, archetypeFor, archetypeFields, engineBand } from '../src/model/archetype.js';
import { carFromVersion } from '../src/model/car.js';
import { carFromPlate, decodePc, encodePc } from '../src/model/plate.js';
import { wearNodes } from '../src/model/defaults.js';

const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const ref = read('data/cars/passat_b6_bkc.json');
const gap = read('data/catalogue/gap.json');
const classes = read('data/archetypes/classes.json');
const fx = (n) => read(`tests/fixtures/plate/${n}.json`);

const src = (kind = 'typical') => ({ kind, text: 'test' });
const nd = (value, unit, kind = 'typical') => ({ value, low: value * 0.8, high: value * 1.2, unit, source: src(kind) });
const km = (id, iv, parts, h) => ({ id, what: id, basis: 'km', intervalKm: nd(iv, 'km', 'estimate'), parts: nd(parts, 'NOK'), labourHours: nd(h, 'h') });
const tyres = (p) => ({ setPrice: nd(p, 'NOK'), setLifeKm: { value: 40000, low: 25000, high: 55000, unit: 'km', source: src('assumption') } });
const chassisBand = (k) => ({ car: `chassis ${k}`, items: [km('front-pads', 40000, 800 * k, 0.5), km('shock-absorbers-front', 100000, 1500 * k, 2)], tyres: tyres(5000 * k) });
const engine = (k) => ({ car: `engine ${k}`, items: [km('oil-service', 15000, 1000 * k, 0.75)] });
const tables = (regen = { value: 1.5, low: 1.2, high: 2, unit: 'x', source: src('estimate') }) => ({
  classes: { ...classes, regen: { hev: regen, phev: regen, bev: regen } },
  chassis: { bands: { S: chassisBand(1), M: chassisBand(2), L: chassisBand(3), XL: chassisBand(4) } },
  powertrain: {
    groups: Object.fromEntries(['petrol', 'diesel', 'hev', 'phev', 'bev'].map((g) => [g, {
      notCounted: [{ id: 'x', what: 'x', reason: 'test' }],
      bands: { S: engine(1), M: engine(2), L: engine(3), XL: { sameAs: 'L' } },
    }])),
  },
});

test('group: hybrids and electric cars by powertrain, the rest by fuel', () => {
  assert.equal(groupOf('ice', 'petrol'), 'petrol');
  assert.equal(groupOf('ice', 'diesel'), 'diesel');
  assert.equal(groupOf('hev', 'petrol'), 'hev');
  assert.equal(groupOf('hev', 'diesel'), 'hev');
  assert.equal(groupOf('phev', 'petrol'), 'phev');
  assert.equal(groupOf('bev', null), 'bev');
  assert.equal(groupOf(undefined, undefined), 'petrol');
});

test('bands: [min, max) on kerb mass, shared by every powertrain; no mass → null (D-122)', () => {
  const cases = [[700, 'S'], [1149, 'S'], [1150, 'M'], [1449, 'M'], [1450, 'L'], [1799, 'L'], [1800, 'XL'], [3200, 'XL']];
  for (const [kg, b] of cases) assert.equal(bandOf(kg, classes), b, `${kg} kg`);
  for (const kg of [null, undefined, 0, -5, NaN, '1500']) assert.equal(bandOf(kg, classes), null, String(kg));
  assert.deepEqual(classes.cutoffs.value, classes.bands.slice(1).map((b) => b.minKg));
  for (let i = 1; i < classes.bands.length; i += 1) assert.equal(classes.bands[i].minKg, classes.bands[i - 1].maxKg);
});

test('fallback band for every group, and the shares behind it sum to 1', () => {
  for (const g of ['petrol', 'diesel', 'hev', 'phev', 'bev']) {
    assert.ok(classes.bands.some((b) => b.id === classes.fallbackBand[g]), g);
    const s = Object.values(classes.shares[g]).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(s - 1) < 0.015, `${g} shares sum ${s}`);
  }
  const a = archetypeFor({ powertrain: 'bev', fuel: null, kg: null }, tables());
  assert.deepEqual([a.band, a.massKnown, a.massKg], ['XL', false, null]);
});

test('archetype = band chassis items + group engine items; sameAs followed; tyres from the band', () => {
  const t = tables();
  const a = archetypeFor({ powertrain: 'ice', fuel: 'diesel', kg: 1900 }, t);
  assert.equal(a.id, 'diesel-XL');
  assert.deepEqual(a.items.map((i) => i.id), ['front-pads', 'shock-absorbers-front', 'oil-service']);
  assert.equal(a.items[2].parts.value, 3000); // XL engine = L's
  assert.equal(engineBand(t.powertrain, 'diesel', 'XL').band, 'L');
  assert.equal(a.tyres.setPrice.value, 20000);
  assert.equal(a.status, 'complete');
  assert.equal(a.notCounted.length, 1);
});

test('regeneration stretches brake intervals of hybrids and electric cars only, bounds with bounds', () => {
  const t = tables();
  const ice = archetypeFor({ powertrain: 'ice', fuel: 'petrol', kg: 1200 }, t);
  const bev = archetypeFor({ powertrain: 'bev', fuel: null, kg: 1200 }, t);
  const pads = (a) => a.items.find((i) => i.id === 'front-pads').intervalKm;
  assert.equal(pads(ice).value, 40000);
  assert.deepEqual([pads(bev).value, pads(bev).low, pads(bev).high], [60000, 38400, 96000]); // 40,000 × 1.5; 32,000 × 1.2; 48,000 × 2
  assert.equal(pads(bev).source.kind, 'estimate');
  assert.match(pads(bev).source.text, /A-50/);
  const shocks = (a) => a.items.find((i) => i.id === 'shock-absorbers-front').intervalKm.value;
  assert.equal(shocks(bev), shocks(ice));
  // The source table is never changed by the stretch.
  assert.equal(t.chassis.bands.M.items[0].intervalKm.value, 40000);
});

test('discs take their own factor where one is given (electric cars: ×1.0, D-124); pads keep the group factor', () => {
  const t = tables();
  t.chassis.bands.M.items.push(km('front-discs', 80000, 1600, 0.5));
  t.classes = { ...t.classes, discItems: ['front-discs', 'rear-discs'], regenDiscs: { bev: { value: 1, low: 1, high: 3.4, unit: 'x', source: src('estimate') } } };
  const bev = archetypeFor({ powertrain: 'bev', fuel: null, kg: 1200 }, t);
  const hev = archetypeFor({ powertrain: 'hev', fuel: 'petrol', kg: 1200 }, t);
  const iv = (a, id) => a.items.find((i) => i.id === id).intervalKm;
  assert.equal(iv(bev, 'front-pads').value, 60000);
  assert.deepEqual([iv(bev, 'front-discs').value, iv(bev, 'front-discs').high], [80000, Math.round(80000 * 1.2 * 3.4)]);
  assert.equal(iv(hev, 'front-discs').value, 120000); // no disc override for hybrids: the group factor
});

test("a group's own tyre life replaces the band's (electric cars, D-125); the price stays the band's", () => {
  const t = tables();
  t.powertrain.groups.bev.tyreLifeKm = { value: 33300, low: 30400, high: 40000, unit: 'km', source: src('estimate') };
  const bev = archetypeFor({ powertrain: 'bev', fuel: null, kg: 1600 }, t);
  const ice = archetypeFor({ powertrain: 'ice', fuel: 'petrol', kg: 1600 }, t);
  assert.equal(bev.tyres.setLifeKm.value, 33300);
  assert.equal(bev.tyres.setPrice.value, ice.tyres.setPrice.value);
  assert.equal(ice.tyres.setLifeKm.value, 40000);
  assert.equal(t.chassis.bands.L.tyres.setLifeKm.value, 40000); // the table itself is not changed
});

test('chassis items left out of the count join the group list', () => {
  const t = tables();
  t.chassis.notCounted = [{ id: 'top-mounts', what: 'Strut top mounts', reason: 'test' }];
  assert.deepEqual(archetypeFor({ powertrain: 'ice', fuel: 'diesel', kg: 1300 }, t).notCounted.map((n) => n.id), ['top-mounts', 'x']);
});

test('a missing regen factor leaves a hybrid table incomplete, so the placeholder stays (D-080)', () => {
  const t = tables({ value: null, source: { kind: 'missing', text: 'x' } });
  assert.equal(archetypeFor({ powertrain: 'hev', fuel: 'petrol', kg: 1200 }, t).status, 'partial');
  assert.equal(archetypeFor({ powertrain: 'ice', fuel: 'petrol', kg: 1200 }, t).status, 'complete');
  const f = archetypeFields({ powertrain: 'hev', fuel: 'petrol', kg: 1200 }, t, ref);
  assert.equal(f.wearPending, true);
  assert.equal(f.wear.interim.partsPerKm.source.kind, 'placeholder');
  assert.equal(f.archetype.status, 'partial');
  assert.equal(f.tyres.setPrice.value, 10000); // band tyres do not wait for the wear table
});

test('no tables: the tagged placeholder and the reference tyres, as before V5', () => {
  const f = archetypeFields({ powertrain: 'ice', fuel: 'diesel', kg: 1500 }, null, ref);
  assert.equal(f.wearPending, true);
  assert.equal(f.archetype, null);
  assert.equal(f.tyres, ref.tyres);
  assert.equal(wearNodes({ wear: f.wear }).partsPerKm.source.kind, 'placeholder');
});

test('a picked catalogue version gets its archetype from its median kerb mass', () => {
  const v = { pt: 'ice', fuel: 'diesel', kW: 110, cc: 1968, body: 'estate', n: 500, L100: 4.5, L100Basis: 'wltp', kg: 1530, cm: 470, ym: '2019-06' };
  const car = carFromVersion(v, { make: 'Volkswagen', model: 'Passat', year: 2019, id: 'x' }, ref, gap, tables());
  assert.equal(car.wearPending, false);
  assert.deepEqual([car.archetype.id, car.archetype.massKg, car.archetype.massKnown], ['diesel-L', 1530, true]);
  assert.equal(wearNodes(car).status, 'complete');
  assert.equal(wearNodes(car).partsPerKm.source.kind, 'typical');
  assert.equal(car.tyres.setPrice.value, 15000);
  // Old call without tables: unchanged behaviour.
  assert.equal(carFromVersion(v, { make: 'Volkswagen', model: 'Passat', year: 2019 }, ref, gap).wearPending, true);
});

test('a looked-up car gets its archetype from the plate kerb mass; the reference model keeps its table and tyres', () => {
  const t = tables();
  const hev = carFromPlate(fx('hev'), ref, gap, t);
  assert.equal(hev.archetype.id, 'hev-S'); // Yaris 2022: 1,131 kg
  assert.equal(hev.wearPending, false);
  const phev = carFromPlate(fx('phev'), ref, gap, t);
  assert.equal(phev.archetype.id, 'phev-XL'); // RAV4 plug-in: 1,928 kg
  const bev = carFromPlate(fx('bev-nedc'), ref, gap, t);
  assert.equal(bev.archetype.id, 'bev-L'); // B 250 e: 1,650 kg
  const passat = carFromPlate(fx('passat-bkc'), ref, gap, t);
  assert.equal(passat.referenceModel, true);
  assert.equal(passat.archetype, null);
  assert.equal(passat.wear, ref.wear);
  assert.equal(passat.tyres, ref.tyres);
});

test('pc links: v3 carries the kerb mass (same archetype); v2 falls back to the group band', () => {
  const t = tables();
  const trim = fx('phev');
  const orig = carFromPlate(trim, ref, gap, t);
  const back = carFromPlate(decodePc(orig.pc), ref, gap, t);
  assert.deepEqual(back.archetype, orig.archetype);
  assert.deepEqual(back.wear, orig.wear);
  const v3 = encodePc(trim);
  const v2 = `2${v3.slice(1, v3.lastIndexOf('~'))}`;
  const old = carFromPlate(decodePc(v2), ref, gap, t);
  assert.deepEqual([old.archetype.band, old.archetype.massKnown], [classes.fallbackBand.phev, false]);
  assert.equal(old.wearPending, false);
});
